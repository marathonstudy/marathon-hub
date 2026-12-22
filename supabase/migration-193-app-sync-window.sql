-- ============================================================
--  migration-193-app-sync-window.sql — 20261222h · 192 다음 · 여러 번 실행해도 됨
--  앱 기록 받기 구조 개편(방법 A) — 함수 app-sync 와 같이 배포
--
--  왜 — app-sync 가 학생마다 1년 치를 매번 다시 받고(학생당 125KB) · 한 번에 기록 · 사진 · 옛 기록 · 노트 · 명단을 다 해서
--       546(WORKER_RESOURCE_LIMIT)이 잦고 학생이 24시간 넘게 밀림
--  바뀐 것
--   ① 받을 차례(app_sync_due) — 가장 오래 안 받은 학생 먼저(처음인 학생 맨 앞 · 지금 반을 앞에 두지 않음) · 진행 중인 반 30분 규칙 그대로
--      · 그 밖 학생은 24시간 → 2시간마다(1030명 한 바퀴 2시간) · 종강만 남은 학생 7일 그대로 · 한 번에 120명(200까지)
--      · 밤 1 ~ 6시에도 받음(함수가 60일 창으로 빠진 것 보정) · night 표시는 그대로 돌려줌
--   ② 함수용 — app_sync_has(저장본 있는 학생) · app_sync_prev(저장본 · 제출물 목록 — 최근 것만 받아 합칠 때)
--   ③ 일 나누기 — 예약 'app-sync'(5분 · 기록만) · 새 예약 'app-sync-side'(5분 · :02 · 사진 · 사진 공유 · 옛 기록 · 노트 · 명단 · 연결)
--   ④ 감시 — app_sync_watch(): 24시간 넘게 못 받은 학생이 20명 넘으면 원장 알림(app_sync_alert · 하루 1번 · 8 ~ 21시) · 예약 'app-sync-watch'(30분)
--   ⑧ next_try NULL — 예전에는 받고 나면 NULL(표시 없음)이라 시간 규칙만 봤고, 결산 전용(7일) · 최종본 멈춤(freeze)으로 잡힌 학생은
--      앱에서 12월 반을 듣는데도 멈춤 → NULL 이면 언제나 받을 차례 · 받으면 다음 차례 시각을 적음(app_sync_save) ·
--      앱 기록에 지금 진행 중인 반(app_records.cls)이 있으면 코치룸 반 이름과 상관없이 「지금 반」(1시간)
--   ⑩ 주간 우수자 — king_week_stale: 그 주 금요일 밤 12시 뒤에 받은 기록이 없는 학생 → 「기록 미반영」 표시(king_weeks.stale) · 받기 맨 앞(sync_rush)
--   ⑤ 따라잡기 — 실패 이유 없이 남은 「나중에 받기」 표시를 풀고 받기 함수를 바로 한 번 부름(함수를 먼저 배포한 뒤 이 SQL 실행)
--  학생 이름 · 번호는 어디에도 남기지 않음 · 지우는 것은 예약 다시 만들기(같은 이름)뿐
-- ============================================================

/* ---------- ① 받을 차례 ---------- */
/* 193 ⑧ — 앱 기록상 지금 진행 중인 반이 있는지(받은 data.classes = app_records.cls · 월별 반은 그 달 1일 ~ 말일)
   코치룸 반 이름이 지난 반(최종본 · 결산 전용)으로 남아 있어도 앱에서 12월 반을 듣는 학생은 「지금 반」으로 본다 */
create or replace function public._app_cls_open(p_cls jsonb, p_day date)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(bool_or(
           coalesce(m ->> 'openDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and (m ->> 'openDate')::date <= p_day
       and coalesce(m ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and (m ->> 'closeDate')::date >= p_day
       and coalesce(m ->> 'sus', '') in ('', '0')), false)
    from jsonb_array_elements(case when jsonb_typeof(p_cls) = 'array' then p_cls else '[]'::jsonb end) c
    cross join lateral (select public._mh_meta(c) m) x
   where jsonb_typeof(c) = 'object';
$$;
revoke all on function public._app_cls_open(jsonb, date) from public, anon, authenticated;

create or replace function public._app_sync_cand(p_now timestamptz)
returns table (id uuid, share text, uid bigint, start_on date, fill boolean, fetched_at timestamptz, next_try timestamptz,
               fail text, ye boolean, cur boolean, wk boolean, late1h boolean, ok boolean)
language sql stable security definer set search_path = public as $$
  with cur as materialized (
    select public._cn_key(c.cn) k, bool_or(c.wk) wk
      from public._app_cur_classes((p_now at time zone 'Asia/Seoul')::date) c
     group by 1
  ), pre as materialized (
    select s.id, l.app_share_code share, l.app_user_id uid, s.start_on, (l.app_user_id is not null and l.app_fill_at is null) fill,
           r.fetched_at, r.next_try, coalesce(r.fail_reason, '') fail, coalesce(s.yearend_only, false) ye, public._cn_key(s.class_name) k,
           (r.student_id is not null and public._app_cls_open(r.cls, (p_now at time zone 'Asia/Seoul')::date)) appcur
      from public.students s
      join public.student_links l on l.student_id = s.id and (coalesce(l.app_share_code, '') <> '' or l.app_user_id is not null)
      left join public.app_records r on r.student_id = s.id
     where not s.archived
  ), mem as materialized (
    select p.id, c.wk from pre p join cur c on c.k = p.k
    union all
    select m.student_id, c.wk
      from public.class_members m join cur c on c.k = public._cn_key(m.class_name)
     where m.student_id in (select id from pre)
  ), agg as materialized (
    select m.id, bool_or(m.wk) wk from mem m group by m.id
  ), b as materialized (
    select p.*, (a.id is not null or p.appcur) cur, coalesce(a.wk, false) wk,
           (p.next_try is not null and p.next_try > p_now and not (p.fail = '' and p.next_try > p_now + interval '10 minutes')) waiting,
           /* 193 — 그 밖 학생 24시간 → 2시간(한 바퀴 2시간 · 최근 14일만 받아 가벼움) */
           (p.fetched_at is null or p.fetched_at <= p_now - (case when a.id is not null and a.wk then interval '30 minutes'
                                                                 when a.id is not null or p.appcur then interval '1 hour'
                                                                 when p.ye then interval '7 days'
                                                                 else interval '2 hours' end)) timeok
      from pre p left join agg a on a.id = p.id
  )
  select b.id, b.share, b.uid, b.start_on, b.fill, b.fetched_at, b.next_try, b.fail, b.ye, b.cur, b.wk,
         (b.cur and (b.fetched_at is null or b.fetched_at <= p_now - interval '1 hour')) late1h,
         case when b.waiting then false
              when b.next_try is null then true                                  /* 193 ⑧ — 다음 차례 표시가 없으면(NULL) 언제나 「지금 받을 차례」 */
              when not (b.timeok or (b.next_try is not null and b.next_try <= p_now)) then false
              when b.cur then true
              when coalesce((public._online_b_conf() ->> 'freeze')::boolean, false) then not public._online_sync_frozen(b.id)
              else true end ok
    from b;
$$;

create or replace function public.app_sync_due(p_now timestamptz default now(), p_limit integer default 120)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
  kst timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  night boolean := extract(hour from (coalesce(p_now, now()) at time zone 'Asia/Seoul')) >= 1 and extract(hour from (coalesce(p_now, now()) at time zone 'Asia/Seoul')) < 6;
  lim int := least(200, greatest(1, coalesce(p_limit, 120)));
  out jsonb; nums jsonb; t0 timestamptz := clock_timestamp();
begin
  perform set_config('lock_timeout', '20s', true);
  begin
    perform pg_advisory_xact_lock(hashtext('app_sync_due'));
  exception when lock_not_available then
    insert into public.app_sync_due_log (at, info) values (nw, jsonb_build_object('busy', true, 'night', night));
    return jsonb_build_object('night', night, 'busy', true, 'students', '[]'::jsonb);
  end;
  perform set_config('lock_timeout', '0', true);
  with c as materialized (
    select * from public._app_sync_cand(nw)
  ), pick as materialized (
    /* 193 — 가장 오래 안 받은 학생 먼저(처음인 학생 맨 앞) · 받은 시각이 같으면 지금 반 먼저
       진행 중인 반 30분 · 지금 반 1시간 · 그 밖 2시간 간격은 「받을 때가 됐는지」(_app_sync_cand ok)만 정함 */
    select c.* from c left join public.app_records rr on rr.student_id = c.id where c.ok
     order by (rr.sync_rush is not null) desc, (c.fetched_at is null) desc, c.fetched_at nulls first, c.cur desc, c.id      /* ⑩ 주간 우수자 「기록 미반영」 먼저 */
     limit lim
  ), mark as (
    insert into public.app_records (student_id, next_try)
    select p.id, nw + interval '10 minutes' from pick p
    on conflict (student_id) do update set next_try = excluded.next_try
    returning student_id
  ), st as (
    select count(*) n, count(*) filter (where c.cur) cur, count(*) filter (where c.late1h) late1h,
           count(*) filter (where c.late1h and not c.ok) blocked, count(*) filter (where c.ok) okn,
           count(*) filter (where c.fetched_at is null or c.fetched_at <= nw - interval '24 hours') late24
      from c
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'share', p.share, 'uid', p.uid, 'start', p.start_on, 'fill', p.fill,
                                                       'online', public._online_only(p.id))), '[]'::jsonb)
            from pick p join mark m on m.student_id = p.id),
         (select jsonb_build_object('cand', st.n, 'cur', st.cur, 'cur_late1h', st.late1h, 'cur_blocked', st.blocked, 'ok', st.okn, 'late24', st.late24) from st)
    into out, nums;
  insert into public.app_sync_due_log (at, info)
  values (nw, nums || jsonb_build_object('picked', jsonb_array_length(out), 'lim', lim, 'night', night, 'ms', round(extract(epoch from clock_timestamp() - t0) * 1000)));
  delete from public.app_sync_due_log where at < now() - interval '3 days';
  return jsonb_build_object('night', night, 'students', out);
end;
$$;
revoke all on function public.app_sync_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.app_sync_due(timestamptz, integer) to service_role;

/* ---------- ⑧ 저장 — 받은 뒤 next_try 를 비우지(NULL) 않고 「다음 차례 시각」을 적음 ---------- */
/* 예전(108)은 받으면 next_try = NULL → 그 뒤엔 시간 규칙만 봐서, 결산 전용(7일) · 최종본 멈춤(freeze)으로 잡힌 학생은
   앱에서 12월 반을 듣고 있어도 다시 받지 않았음. 이제 NULL = 「지금 받을 차례」 · 받으면 다음 차례 시각(진행 중 30분 · 지금 반 1시간 · 결산 전용 7일 · 그 밖 2시간) */
create or replace function public._app_sync_gap(p_sid uuid, p_cur text[], p_wk text[], p_cls jsonb)
returns interval language sql stable security definer set search_path = public as $$
  with k as (
    select public._cn_key(s.class_name) k, coalesce(s.yearend_only, false) ye from public.students s where s.id = p_sid
  ), m as (
    select public._cn_key(x.class_name) k from public.class_members x where x.student_id = p_sid
    union select k.k from k
  )
  select case when exists (select 1 from m where m.k = any(coalesce(p_wk, '{}'))) then interval '30 minutes'
              when exists (select 1 from m where m.k = any(coalesce(p_cur, '{}')))
                or public._app_cls_open(p_cls, (now() at time zone 'Asia/Seoul')::date) then interval '1 hour'
              when coalesce((select k.ye from k), false) then interval '7 days'
              else interval '2 hours' end;
$$;
revoke all on function public._app_sync_gap(uuid, text[], text[], jsonb) from public, anon, authenticated;

create or replace function public.app_sync_save(p_results jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; sid uuid; okn int := 0; bad int := 0; why text; uf text; u bigint;
        ck text[]; wk text[]; gap interval;
begin
  select coalesce(array_agg(public._cn_key(c.cn)), '{}'), coalesce(array_agg(public._cn_key(c.cn)) filter (where c.wk), '{}')
    into ck, wk from public._app_cur_classes((now() at time zone 'Asia/Seoul')::date) c;
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) loop
    if coalesce(r ->> 'id', '') !~ '^[0-9a-f-]{36}$' then continue; end if;
    sid := (r ->> 'id')::uuid;
    if not exists (select 1 from public.students where id = sid) then continue; end if;
    uf := left(coalesce(r ->> 'user_fail', ''), 40);
    if coalesce((r ->> 'ok')::boolean, false) then
      gap := public._app_sync_gap(sid, ck, wk, case when jsonb_typeof(r -> 'data' -> 'classes') = 'array' then r -> 'data' -> 'classes' else '[]'::jsonb end);
      insert into public.app_records (student_id, data, lite, fetched_at, fail_reason, fail_at, fail_count, next_try, updated_at, src, user_fail, user_fail_at)
      values (sid, r -> 'data', r -> 'lite', now(), '', null, 0, now() + gap, now(), left(coalesce(r ->> 'src', ''), 10), uf, case when uf <> '' then now() end)
      on conflict (student_id) do update set data = public._parts_keep(excluded.data, public.app_records.data), lite = excluded.lite, fetched_at = now(),
        fail_reason = '', fail_at = null, fail_count = 0, next_try = excluded.next_try, sync_rush = null, updated_at = now(),
        src = excluded.src, user_fail = excluded.user_fail, user_fail_at = coalesce(excluded.user_fail_at, case when excluded.user_fail = '' then null else public.app_records.user_fail_at end);
      okn := okn + 1;
    else
      why := left(coalesce(r ->> 'reason', 'upstream'), 40);
      insert into public.app_records (student_id, fail_reason, fail_at, fail_count, next_try, updated_at, user_fail, user_fail_at)
      values (sid, why, now(), 1, now() + case when why = 'expired' then interval '24 hours' else interval '5 minutes' end, now(), uf, case when uf <> '' then now() end)
      on conflict (student_id) do update set fail_reason = why, fail_at = now(), fail_count = public.app_records.fail_count + 1,
        next_try = now() + case when why = 'expired' then interval '24 hours'
                                else least(interval '30 minutes', interval '5 minutes' * power(2, least(public.app_records.fail_count, 4))) end,
        updated_at = now(), user_fail = case when uf <> '' then uf else public.app_records.user_fail end,
        user_fail_at = case when uf <> '' then now() else public.app_records.user_fail_at end;
      bad := bad + 1;
    end if;
    /* 공유 응답의 앱 학생 id — 아직 연결 안 된 학생이고 다른 학생이 쓰지 않을 때만 (108 그대로) */
    if coalesce(r ->> 'uid', '') ~ '^\d{1,18}$' then
      u := (r ->> 'uid')::bigint;
      update public.student_links l set app_user_id = u, app_user_by = 'share', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
       where l.student_id = sid and l.app_user_id is null
         and not exists (select 1 from public.student_links o where o.app_user_id = u and o.student_id <> sid);
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'saved', okn, 'failed', bad);
end;
$$;
revoke all on function public.app_sync_save(jsonb) from public, anon, authenticated;
grant execute on function public.app_sync_save(jsonb) to service_role;

/* ---------- ② 함수용 — 저장본 ---------- */
/* 저장본(data)이 있는 학생 — 있으면 최근 것만 받아 합치고, 없으면 처음 한 번만 수강 시작일부터 */
create or replace function public.app_sync_has(p_ids uuid[])
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(r.student_id), '{}')
    from public.app_records r
   where r.student_id = any(coalesce(p_ids, '{}')) and r.data is not null and jsonb_typeof(r.data -> 'history') = 'array';
$$;
revoke all on function public.app_sync_has(uuid[]) from public, anon, authenticated;
grant execute on function public.app_sync_has(uuid[]) to service_role;

/* 합칠 저장본 — 한 번에 20명까지(한 묶음) · data 와 제출물 목록(subs)만 */
create or replace function public.app_sync_prev(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.student_id, 'data', r.data, 'subs', coalesce(r.subs, '[]'::jsonb))), '[]'::jsonb)
    from public.app_records r
   where r.student_id = any((coalesce(p_ids, '{}'))[1:20]) and r.data is not null;
$$;
revoke all on function public.app_sync_prev(uuid[]) from public, anon, authenticated;
grant execute on function public.app_sync_prev(uuid[]) to service_role;

/* ---------- ④ 감시 — 24시간 넘게 못 받은 학생 20명 넘으면 하루 1번 ---------- */
create or replace function public.app_sync_watch(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
  kst timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  hr int := extract(hour from (coalesce(p_now, now()) at time zone 'Asia/Seoul'))::int;
  n24 int := 0; n48 int := 0; sent boolean := false; why text := '';
begin
  select count(*) filter (where c.fetched_at is null or c.fetched_at <= nw - interval '24 hours'),
         count(*) filter (where c.fetched_at is null or c.fetched_at <= nw - interval '48 hours')
    into n24, n48
    from public._app_sync_cand(nw) c
   where not c.ye;
  if n24 <= 20 then why := 'ok';
  elsif hr < 8 or hr >= 21 then why := 'hold';
  elsif exists (select 1 from public.app_sync_alert a where a.kind = 'late24' and (a.at at time zone 'Asia/Seoul')::date = kst::date) then why := 'today';
  elsif public._copy_phone() is null then why := 'nophone';
  else
    insert into public.app_sync_alert (at, kind, text)
    values (nw, 'late24', '[마라톤 러닝노트] 앱 기록 24시간 넘게 못 받은 학생 ' || n24 || '명(48시간 넘게 ' || n48 || '명) · 코치룸 확인');
    sent := true; why := 'sent';
  end if;
  insert into public.app_sync_heal_log (at, info) values (nw, jsonb_build_object('watch', why, 'late24', n24, 'late48', n48));
  return jsonb_build_object('late24', n24, 'late48', n48, 'sent', sent, 'why', why);
end;
$$;
revoke all on function public.app_sync_watch(timestamptz) from public, anon, authenticated;

/* ---------- ⑩ 주간 우수자 — 「기록 미반영」 학생 먼저 받기 ---------- */
/* 주간 우수자 후보를 계산할 때 — 그 주 금요일 밤 12시(= 토요일 0시 · 한국) 뒤에 받은 앱 기록이 없는 학생
   · 그 학생들은 앱 기록 받기에서 맨 앞(app_records.sync_rush) · 받기를 바로 한 번 부름
   · king_weeks.stale = { n, ids, at } (아직 승인 안 된 줄만 · 승인된 줄은 그대로) · 코치룸 「⚠ 기록 미반영 n명」 · 후보 줄 ⚠ */
alter table public.app_records add column if not exists sync_rush timestamptz;
alter table public.king_weeks add column if not exists stale jsonb not null default '{}'::jsonb;

create or replace function public.king_week_stale(p_class text, p_sat date, p_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare cut timestamptz; ids uuid[]; fresh int := 0;
begin
  if p_sat is null then return jsonb_build_object('n', 0, 'ids', '[]'::jsonb); end if;
  cut := (p_sat::timestamp) at time zone 'Asia/Seoul';                       -- 금요일 밤 12시(토 0시 · 한국)
  select coalesce(array_agg(s.id), '{}') into ids
    from public.students s left join public.app_records r on r.student_id = s.id
   where s.id = any(coalesce(p_ids, '{}')) and (r.fetched_at is null or r.fetched_at < cut);
  /* 먼저 받기 — 실패로 쉬는 중이 아니면 차례 표시를 비움(NULL = 지금 차례) */
  with up as (
    update public.app_records r set sync_rush = coalesce(r.sync_rush, now()),
           next_try = case when coalesce(r.fail_reason, '') = '' then null else r.next_try end
     where r.student_id = any(ids) and r.sync_rush is null
    returning 1
  ) select count(*) into fresh from up;
  insert into public.app_records (student_id, sync_rush)
  select x, now() from unnest(ids) x where not exists (select 1 from public.app_records r where r.student_id = x)
  on conflict (student_id) do nothing;
  if fresh > 0 then
    begin perform public._app_sync_kick(); exception when others then null; end;
  end if;
  update public.king_weeks set stale = jsonb_build_object('n', coalesce(array_length(ids, 1), 0), 'ids', to_jsonb(ids), 'at', now())
   where class_name = p_class and lesson_day = p_sat and report and status in ('open', 'none');
  return jsonb_build_object('n', coalesce(array_length(ids, 1), 0), 'ids', to_jsonb(ids), 'rushed', fresh);
end;
$$;
revoke all on function public.king_week_stale(text, date, uuid[]) from public, anon, authenticated;
grant execute on function public.king_week_stale(text, date, uuid[]) to service_role;

/* ---------- ⑩ 12/14 ~ 18 주(토 12/19) 지금 결과 남겨 두기 — 동기화가 따라잡은 뒤 [후보 다시 계산] 결과와 비교(check-king-1219.sql) ---------- */
/* 학생 id 만(이름 없음) · 처음 실행할 때 한 번만 담음(다시 실행해도 그대로) */
create table if not exists public.king_snap_1219 (
  class_name text not null,
  kind       text not null,
  status     text not null default '',
  top_sid    text not null default '',
  sids       jsonb not null default '[]'::jsonb,
  taken_at   timestamptz not null default now(),
  primary key (class_name, kind)
);
alter table public.king_snap_1219 enable row level security;
revoke all on public.king_snap_1219 from anon, authenticated;
insert into public.king_snap_1219 (class_name, kind, status, top_sid, sids)
select k.class_name, k.kind, k.status, coalesce(k.candidates -> 0 ->> 'sid', ''),
       coalesce((select jsonb_agg(c ->> 'sid') from jsonb_array_elements(coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)) c), '[]'::jsonb)
  from public.king_weeks k
 where k.lesson_day = date '2026-12-19' and k.report
on conflict (class_name, kind) do nothing;

/* ---------- ③ 예약 — 기록(5분) · 곁일(5분 · :02) · 감시(30분) ---------- */
do $$
begin
  if exists (select 1 from cron.job where jobname = 'app-sync-side') then perform cron.unschedule('app-sync-side'); end if;
  if exists (select 1 from cron.job where jobname = 'app-sync-watch') then perform cron.unschedule('app-sync-watch'); end if;
end;
$$;
select cron.schedule('app-sync-side', '2-59/5 * * * *', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/app-sync',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"cron","job":"side"}'::jsonb,
    timeout_milliseconds := 150000
  );
$job$);
select cron.schedule('app-sync-watch', '17,47 * * * *', $job$ select public.app_sync_watch(); $job$);
/* 기록 예약 — 없거나 꺼져 있으면 다시(167 과 같은 명령 · 기록만 함) */
do $$
begin
  if not exists (select 1 from cron.job where jobname = 'app-sync') then perform public._app_sync_schedule(); end if;
end;
$$;

/* ---------- ⑤ 따라잡기 — 실패 이유 없이 남은 「나중에 받기」 표시 풀기 · 바로 한 번 부름 ---------- */
update public.app_records set next_try = null where coalesce(fail_reason, '') = '' and next_try is not null and next_try > now();
select public._app_sync_kick();

/* ---------- 확인 — 숫자만 ---------- */
select 1 as no, '받을 차례 함수' as what, (to_regprocedure('public.app_sync_due(timestamptz,integer)') is not null)::int as v
union all select 2, '저장본 함수 2개', ((to_regprocedure('public.app_sync_has(uuid[])') is not null) and (to_regprocedure('public.app_sync_prev(uuid[])') is not null))::int
union all select 3, '감시 함수', (to_regprocedure('public.app_sync_watch(timestamptz)') is not null)::int
union all select 4, '예약 3개(기록 · 곁일 · 감시)', (select count(*) from cron.job where jobname in ('app-sync', 'app-sync-side', 'app-sync-watch'))::int
union all select 7, '⑧ 저장 · ⑩ 기록 미반영 함수', ((to_regprocedure('public._app_sync_gap(uuid,text[],text[],jsonb)') is not null) and (to_regprocedure('public.king_week_stale(text,date,uuid[])') is not null))::int
union all select 5, '함수용 — 직원은 못 부름', (not has_function_privilege('authenticated', 'public.app_sync_prev(uuid[])', 'execute'))::int
union all select 6, '24시간 넘게 못 받은 학생', (select count(*) from public._app_sync_cand(now()) c where not c.ye and (c.fetched_at is null or c.fetched_at <= now() - interval '24 hours'))::int
order by no;

notify pgrst, 'reload schema';
