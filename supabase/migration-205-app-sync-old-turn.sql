/* ============================================================
   migration-205 — 20261224d 앱 기록 받기 — 끝난 반 학생 밀림(굶주림) · 경고 문자 기준
   현상: 지금 반 276명은 1시간 안에 모두 받음(정상) · 끝난 반 학생 26명은 다음 차례(next_try 12/19 ~ 12/23)가 지났는데도 못 받음(가장 오래 12/04)
   원인: 받을 차례(app_sync_due · 194) 순서가 「지금 반 먼저」 → 받기 함수는 목록 앞부터 시간 안에서만 받음 → 지금 반 학생이 매 회차 자리를 다 써서
         끝난 반 학생은 목록 뒤에서 늘 시간이 끝남 · 경고 문자(app_sync_watch · late24)는 이 학생들까지 세어 「24시간 넘게 못 받은 학생 26명」
   ① 받을 차례 — 회차마다 끝난 반(지금 반이 아닌) 학생 몫 OLD_N(3명) 보장: 받을 때가 됐고(ok) 20시간 넘게 못 받은 학생 중 가장 오래된 순 → 목록 맨 앞
      (5분마다 3명 = 한 시간 36명 · 끝난 반은 하루 한 번 정도) · 나머지 자리는 예전 순서 그대로(기록 미반영 → 지금 반 → …) · 지금 반 1시간 안 받기는 그대로
      · 돌려주는 목록 순서를 고정(예전에는 jsonb_agg 순서가 정해지지 않았음)
   ② 끝난 반 밀림 — _app_sync_old(): 끝난 반 학생 수 · 다음 차례(next_try)가 지난 학생 수 · 2일 넘게 밀린 학생 수(마지막 받기 + 하루(결산 전용은 7일) 보다 2일 넘게) · 가장 오래 받은 날
   ③ 경고 문자(app_sync_watch) — 「N시간 넘게 못 받음」은 지금 반 학생만 · 끝난 반은 2일 넘게 밀린 학생만 따로 한 줄(같은 문자 둘째 줄 · 지금 반 경고가 없으면 끝난 반만 한 번)
      · 하루 한 번 이하(종류마다) · 8 ~ 21시 · 학생 이름 · 번호 없음
   ④ 코치룸 동기화 상태(app_sync_late) — old(끝난 반 학생 수) · old_due(다음 차례 지난 수) · old_late(2일 넘게 밀림) · old_oldest(가장 오래 받은 날) 추가 · 지금 반 숫자는 그대로
   ⑤ 지금 밀린 끝난 반 학생 — 다음 차례를 지금으로 · 끝내지 못한 횟수 0 → 다음 회차부터 앞에서 받음(이 SQL 을 실행할 때 한 번)
   함수 배포 없음(SQL 만) · 화면 캐시 20261224d · 두 번 실행해도 됨 · 지우는 것 없음
   ============================================================ */

/* ---------- ② 끝난 반 밀림 ---------- */
create or replace function public._app_sync_old(p_now timestamptz default now())
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'old', count(*),
           'old_due', count(*) filter (where c.next_try is null or c.next_try <= p_now),
           'old_late', count(*) filter (where c.fetched_at is null
                                           or c.fetched_at + (case when c.ye then interval '7 days' else interval '1 day' end) <= p_now - interval '2 days'),
           'old_oldest', to_char(min(c.fetched_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD'),
           'old_never', count(*) filter (where c.fetched_at is null))
    from public._app_sync_cand(p_now) c
   where not c.cur;
$$;
revoke all on function public._app_sync_old(timestamptz) from public, anon, authenticated;

/* ---------- ① 받을 차례 — 끝난 반 몫 보장 ---------- */
create or replace function public.app_sync_due(p_now timestamptz default now(), p_limit integer default 120)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
  night boolean := extract(hour from (coalesce(p_now, now()) at time zone 'Asia/Seoul')) >= 1 and extract(hour from (coalesce(p_now, now()) at time zone 'Asia/Seoul')) < 6;
  lim int := least(200, greatest(1, coalesce(p_limit, 120)));
  old_n int := least(3, greatest(1, coalesce(p_limit, 120)));      /* 205 — 끝난 반 몫(회차마다) */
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
  ), base as materialized (
    select c.*, coalesce(rr.sync_try, 0) tries, (rr.sync_rush is not null) rush
      from c left join public.app_records rr on rr.student_id = c.id where c.ok
  ), res as materialized (
    /* 205 — 끝난 반(지금 반 아님) 학생 몫: 20시간 넘게 못 받은 학생 중 가장 오래된 순(3번 넘게 못 끝낸 학생은 뒤) */
    select b.id from base b
     where not b.cur and not b.rush and (b.fetched_at is null or b.fetched_at <= nw - interval '20 hours')
     order by (b.tries > 3) asc, (b.fetched_at is null) desc, b.fetched_at nulls first, b.id
     limit old_n
  ), pick as materialized (
    /* 194 순서 그대로 — 「기록 미반영」 → 지금 반 · 온라인 진행 중(cur) → 종강(결산 전용)만 남은 학생은 뒤 → 가장 오래 안 받은 순
       205 — 끝난 반 몫(res)은 맨 앞(받기 함수는 목록 앞부터 시간 안에서 받음) */
    select b.*, (r.id is not null) reserved,
           row_number() over (order by (r.id is not null) desc, b.rush desc, b.cur desc, (b.ye and not b.cur) asc, (b.tries > 3) asc,
                                       (b.fetched_at is null) desc, b.fetched_at nulls first, b.id) ord
      from base b left join res r on r.id = b.id
     order by ord
     limit lim
  ), mark as (
    insert into public.app_records (student_id, next_try, sync_try)
    select p.id, nw + interval '10 minutes', 1 from pick p
    on conflict (student_id) do update set next_try = excluded.next_try, sync_try = least(public.app_records.sync_try + 1, 99)
    returning student_id
  ), st as (
    select count(*) n, count(*) filter (where c.cur) cur, count(*) filter (where c.late1h) late1h,
           count(*) filter (where c.late1h and not c.ok) blocked, count(*) filter (where c.ok) okn,
           count(*) filter (where c.cur and (c.fetched_at is null or c.fetched_at <= nw - interval '24 hours')) late24,
           count(*) filter (where not c.cur and (c.fetched_at is null or c.fetched_at <= nw - interval '24 hours')) old_late24
      from c
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'share', p.share, 'uid', p.uid, 'start', p.start_on, 'fill', p.fill,
                                                       'online', public._online_only(p.id), 'try', p.tries, 'cur', p.cur) order by p.ord), '[]'::jsonb)
            from pick p join mark m on m.student_id = p.id),
         (select jsonb_build_object('cand', st.n, 'cur', st.cur, 'cur_late1h', st.late1h, 'cur_blocked', st.blocked, 'ok', st.okn, 'late24', st.late24,
                                    'old_late24', st.old_late24, 'old_pick', (select count(*) from pick where reserved),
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

/* ---------- ③ 경고 문자 — 지금 반만 「N시간」 · 끝난 반은 2일 넘게 밀린 학생만 한 줄 ---------- */
create or replace function public.app_sync_watch(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
  kst timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  hr int := extract(hour from (coalesce(p_now, now()) at time zone 'Asia/Seoul'))::int;
  n24 int := 0; n48 int := 0; o jsonb; ol int := 0; od text := ''; sent boolean := false; why text := ''; oline text := '';
begin
  select count(*) filter (where c.fetched_at is null or c.fetched_at <= nw - interval '24 hours'),
         count(*) filter (where c.fetched_at is null or c.fetched_at <= nw - interval '48 hours')
    into n24, n48
    from public._app_sync_cand(nw) c
   where c.cur;      /* 205 — 지금 반 학생만(예전: 결산 전용이 아닌 학생 전부 → 끝난 반 학생까지 셈) */
  o := public._app_sync_old(nw);
  ol := coalesce((o ->> 'old_late')::int, 0);
  od := coalesce(o ->> 'old_oldest', '');
  if ol > 0 then oline := '끝난 반 학생 ' || ol || '명 앱 기록 2일 넘게 밀림' || case when od ~ '^\d{4}-\d{2}-\d{2}$' then '(가장 오래 ' || ltrim(substr(od, 6, 2), '0') || '/' || ltrim(substr(od, 9, 2), '0') || ')' else '' end; end if;
  if n24 <= 20 and ol = 0 then why := 'ok';
  elsif hr < 8 or hr >= 21 then why := 'hold';
  elsif public._copy_phone() is null then why := 'nophone';
  elsif n24 > 20 then
    if exists (select 1 from public.app_sync_alert a where a.kind = 'late24' and (a.at at time zone 'Asia/Seoul')::date = kst::date) then why := 'today';
    else
      insert into public.app_sync_alert (at, kind, text)
      values (nw, 'late24', '[마라톤 러닝노트] 지금 반 학생 중 앱 기록 24시간 넘게 못 받은 학생 ' || n24 || '명(48시간 넘게 ' || n48 || '명)'
                            || case when oline <> '' then E'\n' || oline else '' end || ' · 코치룸 확인');
      sent := true; why := 'sent';
    end if;
  elsif exists (select 1 from public.app_sync_alert a where a.kind in ('late24', 'late_old') and (a.at at time zone 'Asia/Seoul')::date = kst::date) then why := 'today_old';
  else
    insert into public.app_sync_alert (at, kind, text) values (nw, 'late_old', '[마라톤 러닝노트] ' || oline || ' · 코치룸 확인');
    sent := true; why := 'sent_old';
  end if;
  insert into public.app_sync_heal_log (at, info) values (nw, jsonb_build_object('watch', why, 'late24', n24, 'late48', n48, 'old_late', ol));
  return jsonb_build_object('late24', n24, 'late48', n48, 'old_late', ol, 'old_oldest', nullif(od, ''), 'sent', sent, 'why', why);
end;
$$;
revoke all on function public.app_sync_watch(timestamptz) from public, anon, authenticated;

/* ---------- ④ 코치룸 동기화 상태 — 187 그대로 + 끝난 반 ---------- */
create or replace function public.app_sync_late()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n6 int; n24 int; tot int; nb int; lc timestamptz; r1 int; job boolean; h record; pg jsonb; o jsonb;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  select count(*),
         count(*) filter (where b.id is null and (c.fetched_at is null or c.fetched_at < now() - interval '6 hours')),
         count(*) filter (where b.id is null and (c.fetched_at is null or c.fetched_at < now() - interval '24 hours')),
         count(*) filter (where b.id is not null)
    into tot, n6, n24, nb
    from public._app_sync_cand(now()) c
    left join (select distinct x.id from public._bulk_ids() x) b on b.id = c.id
   where c.cur and not c.ye;
  select max(at), count(*) filter (where at > now() - interval '1 hour') into lc, r1 from public.app_sync_runs where kind = 'cron';
  begin
    select exists (select 1 from cron.job where jobname = 'app-sync' and active) into job;
  exception when others then job := null;
  end;
  select l.at, l.info -> 'did' did into h from public.app_sync_heal_log l
   where l.at > now() - interval '24 hours' and jsonb_array_length(coalesce(l.info -> 'did', '[]'::jsonb)) > 0
   order by l.at desc limit 1;
  begin pg := public._photo_progress(); exception when others then pg := null; end;
  begin o := public._app_sync_old(now()); exception when others then o := '{}'::jsonb; end;
  return jsonb_build_object('cur', tot, 'late6', n6, 'late24', n24, 'bulk', nb, 'last_cron', lc, 'cron_1h', r1, 'job', job,
                            'heal_at', h.at, 'heal', coalesce(h.did, '[]'::jsonb), 'cap', public._app_sync_cap(), 'photo', pg)
         || coalesce(o, '{}'::jsonb);
end;
$$;
revoke all on function public.app_sync_late() from public, anon;
grant execute on function public.app_sync_late() to authenticated;

/* ---------- ⑤ 지금 밀린 끝난 반 학생 — 바로 차례에 ---------- */
update public.app_records r
   set next_try = now() - interval '1 second', sync_try = 0
  from public._app_sync_cand(now()) c
 where c.id = r.student_id and not c.cur
   and (c.fetched_at is null or c.fetched_at <= now() - interval '24 hours')
   and (r.next_try is null or r.next_try <= now() or coalesce(r.sync_try, 0) > 3);

/* 확인 — 1 · 2 · 3 true · 4 끝난 반 다음 차례 지난 학생 수 · 5 가장 오래 받은 날 */
select '1 받을 차례 — 끝난 반 몫' as what, (position('old_n' in pg_get_functiondef('public.app_sync_due(timestamptz, integer)'::regprocedure)) > 0)::text as v
union all select '2 경고 문자 — 지금 반만 · 끝난 반 한 줄', (position('late_old' in pg_get_functiondef('public.app_sync_watch(timestamptz)'::regprocedure)) > 0)::text
union all select '3 코치룸 상태 — 끝난 반', (position('_app_sync_old' in pg_get_functiondef('public.app_sync_late()'::regprocedure)) > 0)::text
union all select '4 끝난 반 다음 차례 지난 학생 수', (public._app_sync_old(now()) ->> 'old_due')
union all select '5 끝난 반 가장 오래 받은 날', coalesce(public._app_sync_old(now()) ->> 'old_oldest', '');

notify pgrst, 'reload schema';
