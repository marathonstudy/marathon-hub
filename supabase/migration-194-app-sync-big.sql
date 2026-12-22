/* ============================================================
   migration-194 — 앱 기록 받기 후속 (20261222i · 193 다음 · 다시 실행해도 안전)
   현상: 저장본이 큰 지금 반 학생이 뽑힌 회차는 기록(app_sync_runs) 없이 사라지고, 학생은 next_try +10분만 남음
   원인(함수 쪽): 193 부터 저장본이 있는 학생은 10명씩 저장본 전체를 읽어(app_sync_prev) 합친 뒤 10명 전체를 한 번에 저장(app_sync_save)
         저장본이 큰 학생이 모이면 → 읽기 · 합치기 메모리와 한 번에 보내는 양이 커지고, 저장 한 번이 시간 초과 · 크기 초과로 실패하면
         함수가 그 오류를 잡지 않아 회차 전체가 끝 기록(app_sync_runs) 없이 끝남 → 뽑힌 학생은 next_try +10분만 남음(어느 쪽이었는지는 기록이 없어 194 뒤 cron_start 로 확인)
   ① _parts_keep_list — 새 줄이 모두 영역 정보를 가졌으면 훑지 않음 · 필요할 때만 옛 줄을 한 번 모아 짝 맞춤 · 결과는 예전과 같음
   ② 저장본을 통째로 주고받지 않음 — app_sync_prev_cut(학생, 자를 날) 은 그 날 뒤 과제만 · 저장 때 그 앞 과제는 DB 안에서 붙임(_app_hist_splice)
   ③ 뽑혔는데 끝내지 못한 횟수(app_records.sync_try) — 받으면 0 · 1번 이상이면 함수가 한 명씩 따로(회차가 죽어도 다른 학생은 저장됨)
      3번 넘게 못 끝낸 학생은 같은 차례 안에서 뒤로(굶지는 않음 — 자리가 남으면 뽑힘)
   ④ 순서 — 「기록 미반영」(주간 우수자) → 지금 반 · 온라인 진행 중 → 가장 오래 안 받은 순 → 종강(결산 전용)만 남은 학생은 맨 뒤
   ⑤ 빈 기록 다시 받기(app_stale_due) 시간 초과 — 학생마다 날짜 × 과제 줄을 다시 훑던 것(_note_stale_kinds)을 한 번 모아 세기로 · 3초 넘으면 거기까지
   함수 app-sync 다시 배포(먼저 배포해도 됨 — 194 전에는 예전처럼 통째로 받음)
   ============================================================ */

/* ---------- ① 영역 정보 지키기 — 줄 수만큼만 ---------- */
create or replace function public._parts_keep_list(p_new jsonb, p_old jsonb)
returns jsonb language sql immutable as $$
  select case
    when jsonb_typeof(p_new) <> 'array' or jsonb_typeof(p_old) <> 'array' or p_old is null then p_new
    /* 새 줄이 모두 영역 정보를 가졌거나(보통) 저장본에 영역 정보가 없으면 그대로 — 훑지 않음 */
    when not exists (select 1 from jsonb_array_elements(p_new) h where coalesce(jsonb_typeof(h -> 'parts'), '') <> 'array' or h -> 'parts' = '[]'::jsonb) then p_new
    when not exists (select 1 from jsonb_array_elements(p_old) o where jsonb_typeof(o -> 'parts') = 'array') then p_new
    else coalesce((
      with o as (
        select distinct on (z.k) z.k, z.parts
          from (select (y.o ->> 'submittedAt') || '|' || coalesce(y.o ->> 'title', '') k, y.o -> 'parts' parts, y.j
                  from jsonb_array_elements(p_old) with ordinality y(o, j)
                 where y.o ->> 'submittedAt' is not null
                   and jsonb_typeof(y.o -> 'parts') = 'array'
                   and exists (select 1 from jsonb_array_elements(y.o -> 'parts') p where coalesce(p ->> 'k', '') ~ '^\d{1,9}$' and (p ->> 'k')::int > 0)) z
         order by z.k, z.j
      )
      select jsonb_agg(case when jsonb_typeof(x.h -> 'parts') = 'array' and x.h -> 'parts' <> '[]'::jsonb then x.h
                            when o.k is null then x.h
                            else x.h || jsonb_build_object('parts', o.parts) end order by x.i)
        from jsonb_array_elements(p_new) with ordinality x(h, i)
        left join o on x.h ->> 'submittedAt' is not null and o.k = (x.h ->> 'submittedAt') || '|' || coalesce(x.h ->> 'title', '')
    ), '[]'::jsonb) end;
$$;
revoke all on function public._parts_keep_list(jsonb, jsonb) from public, anon, authenticated;

/* ---------- ② 저장본 앞부분 붙이기 ---------- */
/* 함수가 보낸 data 에 _cut(자른 날)이 있으면: 저장본 과제 중 _cut 앞 것(같은 숙제가 새로 오지 않은 것)을 앞에 붙이고 최근 2000줄 · recent 다시 */
create or replace function public._app_hist_key(h jsonb)
returns text language sql immutable as $$
  select case when coalesce(h ->> 'id', '') ~ '^\d{1,18}$' and (h ->> 'id')::numeric > 0 then 'i' || ((h ->> 'id')::numeric)::text
              else 't' || coalesce(h ->> 'submittedAt', '') || '|' || coalesce(h ->> 'title', '') end;
$$;
revoke all on function public._app_hist_key(jsonb) from public, anon, authenticated;

create or replace function public._app_hist_splice(p_new jsonb, p_old jsonb)
returns jsonb language plpgsql immutable as $$
declare cut text; h jsonb; n int;
begin
  if jsonb_typeof(p_new) <> 'object' or not (p_new ? '_cut') then return p_new; end if;
  cut := p_new ->> '_cut';
  if jsonb_typeof(p_old) <> 'object' or jsonb_typeof(p_old -> 'history') <> 'array' or coalesce(cut, '') = ''
     or jsonb_typeof(p_new -> 'history') <> 'array' then
    return p_new - '_cut';
  end if;
  with nk as (
    select public._app_hist_key(x) k from jsonb_array_elements(p_new -> 'history') x
  ), keep as (
    select y.o, y.j from jsonb_array_elements(p_old -> 'history') with ordinality y(o, j)
     where coalesce(y.o ->> 'submittedAt', '') < cut
       and not exists (select 1 from nk where nk.k = public._app_hist_key(y.o))
  ), allh as (
    select o, j, 0 g from keep
    union all
    select x, i, 1 from jsonb_array_elements(p_new -> 'history') with ordinality z(x, i)
  ), num as (
    select o, row_number() over (order by g, j) rn, count(*) over () cnt from allh
  )
  select coalesce(jsonb_agg(o order by rn) filter (where rn > cnt - 2000), '[]'::jsonb) into h from num;
  n := jsonb_array_length(h);
  return (p_new - '_cut') || jsonb_build_object('history', h,
    'recent', coalesce((select jsonb_agg(e order by i desc) from jsonb_array_elements(h) with ordinality q(e, i) where i > n - 10), '[]'::jsonb));
end;
$$;
revoke all on function public._app_hist_splice(jsonb, jsonb) from public, anon, authenticated;

/* 합칠 저장본 — p_cut 이 있으면 그 날 뒤 과제만(recent 빼고) · 없으면 예전처럼 통째로 · 한 번에 20명까지 */

create or replace function public.app_sync_prev_cut(p_ids uuid[], p_cut text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.student_id, 'cut', p_cut, 'subs', coalesce(r.subs, '[]'::jsonb),
           'data', case when coalesce(p_cut, '') = '' or jsonb_typeof(r.data -> 'history') <> 'array' then r.data
                        else (r.data - 'recent') || jsonb_build_object('history',
                               coalesce((select jsonb_agg(h order by i) from jsonb_array_elements(r.data -> 'history') with ordinality x(h, i)
                                          where coalesce(h ->> 'submittedAt', '') >= p_cut), '[]'::jsonb),
                               'histN', jsonb_array_length(r.data -> 'history')) end)), '[]'::jsonb)
    from public.app_records r
   where r.student_id = any((coalesce(p_ids, '{}'))[1:20]) and r.data is not null;
$$;
revoke all on function public.app_sync_prev_cut(uuid[], text) from public, anon, authenticated;
grant execute on function public.app_sync_prev_cut(uuid[], text) to service_role;

/* ---------- ③ 끝내지 못한 횟수 ---------- */
alter table public.app_records add column if not exists sync_try integer not null default 0;

/* 저장 — 193 과 같고: 붙이기(_app_hist_splice) 뒤 영역 정보 지키기 · 받으면 sync_try 0 */
create or replace function public.app_sync_save(p_results jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; sid uuid; okn int := 0; bad int := 0; why text; uf text; u bigint;
        ck text[]; wk text[]; gap interval; od jsonb; nd jsonb;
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
      select a.data into od from public.app_records a where a.student_id = sid;
      nd := public._app_hist_splice(r -> 'data', od);
      insert into public.app_records (student_id, data, lite, fetched_at, fail_reason, fail_at, fail_count, next_try, updated_at, src, user_fail, user_fail_at, sync_try)
      values (sid, nd, r -> 'lite', now(), '', null, 0, now() + gap, now(), left(coalesce(r ->> 'src', ''), 10), uf, case when uf <> '' then now() end, 0)
      on conflict (student_id) do update set data = public._parts_keep(excluded.data, od), lite = excluded.lite, fetched_at = now(),
        fail_reason = '', fail_at = null, fail_count = 0, next_try = excluded.next_try, sync_rush = null, sync_try = 0, updated_at = now(),
        src = excluded.src, user_fail = excluded.user_fail, user_fail_at = coalesce(excluded.user_fail_at, case when excluded.user_fail = '' then null else public.app_records.user_fail_at end);
      okn := okn + 1;
    else
      why := left(coalesce(r ->> 'reason', 'upstream'), 40);
      insert into public.app_records (student_id, fail_reason, fail_at, fail_count, next_try, updated_at, user_fail, user_fail_at, sync_try)
      values (sid, why, now(), 1, now() + case when why = 'expired' then interval '24 hours' else interval '5 minutes' end, now(), uf, case when uf <> '' then now() end, 0)
      on conflict (student_id) do update set fail_reason = why, fail_at = now(), fail_count = public.app_records.fail_count + 1, sync_try = 0,
        next_try = now() + case when why = 'expired' then interval '24 hours'
                                else least(interval '30 minutes', interval '5 minutes' * power(2, least(public.app_records.fail_count, 4))) end,
        updated_at = now(), user_fail = case when uf <> '' then uf else public.app_records.user_fail end,
        user_fail_at = case when uf <> '' then now() else public.app_records.user_fail_at end;
      bad := bad + 1;
    end if;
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

/* ---------- ④ 받을 차례 — 순서 · 끝내지 못한 횟수 ---------- */
create or replace function public.app_sync_due(p_now timestamptz default now(), p_limit integer default 120)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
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
    /* 194 — 「기록 미반영」 → 지금 반 · 온라인 진행 중(cur) → 종강(결산 전용)만 남은 학생은 뒤 → 가장 오래 안 받은 순
       3번 넘게 못 끝낸 학생은 같은 무리 안에서 뒤로(자리가 남으면 뽑힘) */
    select c.*, coalesce(rr.sync_try, 0) tries from c left join public.app_records rr on rr.student_id = c.id where c.ok
     order by (rr.sync_rush is not null) desc, c.cur desc, (c.ye and not c.cur) asc, (coalesce(rr.sync_try, 0) > 3) asc,
              (c.fetched_at is null) desc, c.fetched_at nulls first, c.id
     limit lim
  ), mark as (
    insert into public.app_records (student_id, next_try, sync_try)
    select p.id, nw + interval '10 minutes', 1 from pick p
    on conflict (student_id) do update set next_try = excluded.next_try, sync_try = least(public.app_records.sync_try + 1, 99)
    returning student_id
  ), st as (
    select count(*) n, count(*) filter (where c.cur) cur, count(*) filter (where c.late1h) late1h,
           count(*) filter (where c.late1h and not c.ok) blocked, count(*) filter (where c.ok) okn,
           count(*) filter (where c.fetched_at is null or c.fetched_at <= nw - interval '24 hours') late24
      from c
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'share', p.share, 'uid', p.uid, 'start', p.start_on, 'fill', p.fill,
                                                       'online', public._online_only(p.id), 'try', p.tries, 'cur', p.cur)), '[]'::jsonb)
            from pick p join mark m on m.student_id = p.id),
         (select jsonb_build_object('cand', st.n, 'cur', st.cur, 'cur_late1h', st.late1h, 'cur_blocked', st.blocked, 'ok', st.okn, 'late24', st.late24,
                                    'retry', (select count(*) from pick where tries > 0)) from st)
    into out, nums;
  insert into public.app_sync_due_log (at, info)
  values (nw, nums || jsonb_build_object('picked', jsonb_array_length(out), 'lim', lim, 'night', night, 'ms', round(extract(epoch from clock_timestamp() - t0) * 1000)));
  delete from public.app_sync_due_log where at < now() - interval '3 days';
  return jsonb_build_object('night', night, 'students', out);
end;
$$;
revoke all on function public.app_sync_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.app_sync_due(timestamptz, integer) to service_role;

/* ---------- ⑤ 빈 기록 다시 받기 — 한 번 모아 세기 · 3초 넘으면 거기까지 ---------- */
create or replace function public._note_stale_kinds(d jsonb, p_today date)
returns jsonb language sql stable set search_path = public as $$
  with cal as (
    select public._onum(c -> 'order') o
      from jsonb_array_elements(case when jsonb_typeof(d -> 'calendar') = 'array' then d -> 'calendar' else '[]'::jsonb end) c
     where c ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$' and (c ->> 'date')::date >= p_today - 62 and (c ->> 'date')::date < p_today
       and public._onum(c -> 'order') > 0
  ), hist as (
    select public._onum(h -> 'order') o, count(*) hn, count(*) filter (where btrim(coalesce(h ->> 'title', '')) <> '') tn
      from jsonb_array_elements(case when jsonb_typeof(d -> 'history') = 'array' then d -> 'history' else '[]'::jsonb end) h
     group by 1
  ), lec as (
    select public._onum(l -> 'order') o, max(public._onum(l -> 'hwTotal')) n
      from jsonb_array_elements(case when jsonb_typeof(d -> 'lectures') = 'array' then d -> 'lectures' else '[]'::jsonb end) l
     group by 1
  ), per as (
    select coalesce(h.hn, 0) hn, coalesce(h.tn, 0) tn, coalesce(l.n, 0) ln
      from cal c left join hist h on h.o = c.o left join lec l on l.o = c.o
  )
  select jsonb_build_object(
    'nohist',  (select count(*) from per where hn = 0),
    'notitle', (select count(*) from per where hn > 0 and tn < hn),
    'fewer',   (select count(*) from per where hn > 0 and ln > hn));
$$;
revoke all on function public._note_stale_kinds(jsonb, date) from public, anon, authenticated;

create or replace function public.app_stale_due(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; out jsonb := '[]'::jsonb; n int := 0; lim int := greatest(1, least(coalesce(p_limit, 10), 30));
        c record; k jsonb; t0 timestamptz := clock_timestamp(); seen int := 0;
begin
  if not coalesce((public._note_keep_conf() ->> 'stale')::boolean, false) then return '[]'::jsonb; end if;
  for c in
    select s.id, l.app_share_code share, l.app_user_id uid, s.start_on, (l.app_user_id is not null and l.app_fill_at is null) fill
      from public.students s
      join public.student_links l on l.student_id = s.id and (l.app_share_code <> '' or l.app_user_id is not null)
      join public.app_records r on r.student_id = s.id and r.data is not null
     where not s.archived
       and coalesce(r.fail_reason, '') = ''
       and (exists (select 1 from public.classes cc where cc.name = s.class_name and cc.kind = 'online')
         or exists (select 1 from public.class_members m join public.classes cc on cc.name = m.class_name where m.student_id = s.id and cc.kind = 'online'))
       and not exists (select 1 from public.note_stale_try t where t.student_id = s.id and t.day = today)
     order by s.id
  loop
    exit when n >= lim or clock_timestamp() - t0 > interval '3 seconds';
    seen := seen + 1;
    select public._note_stale_kinds(r.data, today) into k from public.app_records r where r.student_id = c.id;
    if (k ->> 'nohist')::int + (k ->> 'notitle')::int + (k ->> 'fewer')::int > 0 then
      insert into public.note_stale_try (student_id, day) values (c.id, today)
      on conflict (student_id) do update set day = excluded.day;
      out := out || jsonb_build_array(jsonb_build_object('id', c.id, 'share', c.share, 'uid', c.uid, 'start', c.start_on, 'fill', c.fill, 'online', public._online_only(c.id)));
      n := n + 1;
    else
      /* 빈 기록이 없는 학생도 오늘은 다시 보지 않음(다음 차례가 같은 학생을 또 훑지 않게) */
      insert into public.note_stale_try (student_id, day) values (c.id, today)
      on conflict (student_id) do update set day = excluded.day;
    end if;
  end loop;
  if n > 0 then perform public._note_keep_add('stale_due', n); end if;
  return out;
end;
$$;
revoke all on function public.app_stale_due(integer) from public, anon, authenticated;
grant execute on function public.app_stale_due(integer) to service_role;

/* ---------- ⑥ 지금 멈춘 학생 풀기 — 실패 이유 없이 「나중에 받기」만 남은 학생 · 바로 한 번 부름 ---------- */
update public.app_records set next_try = null where coalesce(fail_reason, '') = '' and next_try > now() and fetched_at < now() - interval '6 hours';
select public._app_sync_kick();

/* ---------- 확인 — 숫자만 ---------- */
select '1. sync_try 칸' k, (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'app_records' and column_name = 'sync_try')::text v
union all select '2. 저장본 자르기(app_sync_prev 2칸)', (select count(*) from pg_proc where proname = 'app_sync_prev_cut')::text
union all select '3. 붙이기 함수', (select count(*) from pg_proc where proname = '_app_hist_splice')::text
union all select '4. 지금 반 6시간 넘게 못 받음', (select count(*) from public._app_sync_cand(now()) c where c.cur and (c.fetched_at is null or c.fetched_at < now() - interval '6 hours'))::text;

notify pgrst, 'reload schema';
