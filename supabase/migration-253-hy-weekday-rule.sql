-- ============================================================
--  마라톤 코치룸 — 평일 수업 현강 반(대전) 요일 규칙 · 서버 셈 (migration-253-hy-weekday-rule.sql · 20261229e)
--
--  실행 방법
--    251 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run.
--  여러 번 실행해도 안전하다. 학생 · 앱 기록 · 보낸 문자 · 기프티콘은 바꾸지 않는다. 실제로 보내지 않는다.
--  함수 배포: note-remind (수업 전 예고 · 과제 현황 · 주간 퍼펙트 배지 셈) · achieve (정시 연속 · 주말 복습 — ach_take 의 dow 를 씀) — 같은 조건
--
--  규칙(러닝노트 assets/app-week.js AppWeek.restClass 와 같은 조건 · 반 요일을 적지 않음)
--    그 학생 현강 반(온라인 반 아님)의 정해 둔 수업 요일(classes.lesson_dow)이 월 ~ 금이면 켬 — 그 밖(토 · 일 수업 · 온라인 · 모름)은 꺼짐 = 예전 셈 그대로
--    켜지면: 주말(세지 않는 날) = 수업 전날 하루(월요일 수업 → 일요일) · 토요일은 과제일 · 수업 요일의 강 번호 0 평일 = 쉬는 날(끊지도 늘리지도 않음)
--  바뀌는 곳: 학생 카드 · 레포트 「연속」 · 「지금까지 낸 날」 · 「최근 4주 정시」 · 상위 N% (_routine_pct_all — 현강 학생만 · 온라인 학생 값은 그대로)
--  예전 3인자 함수(_note_streak · _routine_done · _routine_rate4)는 그대로 둠 — 온라인 요약표 트리거(146) · 다른 곳은 예전 그대로
--  되돌리기: 236 의 _routine_pct_all 다시 실행 → select public._routine_pct_all() (새 함수는 남아도 쓰는 곳 없음)
-- ============================================================

/* ---------- 규칙 한 곳 ---------- */
/* 그 학생 현강 반의 평일 수업 요일(1 ~ 5) — 없으면 null. 지금 반(class_name) 먼저 · 함께 듣는 반(class_members) 다음 · 보관 · 체험 반 빼고 */
create or replace function public._hy_rest_dow(p_sid uuid)
returns integer language sql stable security definer set search_path = public as $$
  select c.lesson_dow::int
    from public.students s
    join public.classes c on coalesce(c.kind, '') <> 'online' and not coalesce(c.archived, false)
                         and (c.name = s.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name))
   where s.id = p_sid and c.lesson_dow between 1 and 5 and public._cls_kind(c.name) <> 'trial'
   order by (c.name = s.class_name) desc, c.name
   limit 1;
$$;
revoke all on function public._hy_rest_dow(uuid) from public, anon, authenticated;

/* 주말(세지 않는 날) — p_dow null = 토 · 일(예전) · 평일 수업 요일이면 그 전날 하루 */
create or replace function public._hw_wk(p_dt date, p_dow integer)
returns boolean language sql immutable set search_path = public as $$
  select case when p_dow between 1 and 5 then extract(dow from p_dt)::int = (p_dow + 6) % 7
              else extract(isodow from p_dt) in (6, 7) end;
$$;
revoke all on function public._hw_wk(date, integer) from public, anon, authenticated;

/* 날짜 칸 합치기 + 쉬는 날 빼기 — 148 _routine_cal 과 같은 순서 · 규칙이 켜지면 강 번호 0 평일(조교가 고친 칸 · 기록으로 생긴 칸 아님 · 그 기록에 강 번호가 있을 때)을 합치기 전에 뺌
   (러닝노트 note-stats.js putOf · AppWeek.restDay 와 같음) */
create or replace function public._routine_cal(p_d jsonb, p_o jsonb, p_dow integer)
returns table (dt date, st text) language sql immutable set search_path = public as $$
  select distinct on (z.v ->> 'date') (z.v ->> 'date')::date, coalesce(z.v ->> 'status', '')
    from (select 1 as src, e.pos, e.v, p_o as w from jsonb_array_elements(case when jsonb_typeof(p_o -> 'calendar') = 'array' then p_o -> 'calendar' else '[]'::jsonb end) with ordinality e(v, pos)
          union all
          select 2, e.pos, e.v, p_d from jsonb_array_elements(case when jsonb_typeof(p_d -> 'calendar') = 'array' then p_d -> 'calendar' else '[]'::jsonb end) with ordinality e(v, pos)) z
   where jsonb_typeof(z.v) = 'object' and coalesce(z.v ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
     and not (p_dow between 1 and 5
              and not public._hw_wk((z.v ->> 'date')::date, p_dow)
              and coalesce(public._onum(z.v -> 'order'), 0) <= 0
              and coalesce(z.v ->> 'fixed', '') not in ('1', 'true')
              and coalesce(z.v ->> 'fromHistory', '') not in ('1', 'true')
              and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(z.w -> 'calendar') = 'array' then z.w -> 'calendar' else '[]'::jsonb end) q
                           where jsonb_typeof(q) = 'object' and coalesce(public._onum(q -> 'order'), 0) > 0))
   order by z.v ->> 'date', z.src desc, z.pos desc;
$$;
revoke all on function public._routine_cal(jsonb, jsonb, integer) from public, anon, authenticated;

/* 연속 제출 — 146 과 같은 규칙 + 반 요일 (p_dow null 이면 146 과 같은 값) */
create or replace function public._note_streak(p_d jsonb, p_o jsonb, p_t date, p_dow integer)
returns integer language plpgsql immutable set search_path = public as $$
declare r record; n int := 0;
begin
  if p_t is null then return 0; end if;
  if p_dow is null or not (p_dow between 1 and 5) then return public._note_streak(p_d, p_o, p_t); end if;
  for r in select c.dt, c.st from public._routine_cal(p_d, p_o, p_dow) c where c.dt <= p_t order by c.dt desc loop
    if public._hw_wk(r.dt, p_dow) or r.st = 'exempt' then continue; end if;
    if r.st in ('onTime', 'late') then n := n + 1;
    elsif r.dt = p_t then continue;
    else exit;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public._note_streak(jsonb, jsonb, date, integer) from public, anon, authenticated;

/* 지금까지 낸 날 · 최근 4주 정시 — 148 과 같은 규칙 + 반 요일 (p_dow null 이면 148 과 같은 값) */
create or replace function public._routine_done(p_d jsonb, p_o jsonb, p_t date, p_dow integer)
returns integer language sql immutable set search_path = public as $$
  select case when p_dow between 1 and 5 then
           (select count(*)::int from public._routine_cal(p_d, p_o, p_dow) c
             where c.dt <= p_t and not public._hw_wk(c.dt, p_dow) and c.st in ('onTime', 'late'))
         else public._routine_done(p_d, p_o, p_t) end;
$$;
revoke all on function public._routine_done(jsonb, jsonb, date, integer) from public, anon, authenticated;

create or replace function public._routine_rate4(p_d jsonb, p_o jsonb, p_t date, p_dow integer)
returns numeric language sql immutable set search_path = public as $$
  select case when p_dow between 1 and 5 then
           (select case when count(*) >= 10 then round(count(*) filter (where c.st = 'onTime')::numeric * 100 / count(*), 4) end
              from public._routine_cal(p_d, p_o, p_dow) c
             where c.dt between p_t - 27 and p_t and not public._hw_wk(c.dt, p_dow) and c.st <> 'exempt'
               and (c.dt < p_t or c.st in ('onTime', 'late')))
         else public._routine_rate4(p_d, p_o, p_t) end;
$$;
revoke all on function public._routine_rate4(jsonb, jsonb, date, integer) from public, anon, authenticated;

/* ---------- 루틴 퍼센트 — 236 그대로 + 현강 학생은 그 반 요일로 셈 (온라인 학생 값은 그대로) ---------- */
create or replace function public._routine_pct_all(p_today date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, (now() at time zone 'Asia/Seoul')::date); n int := 0;
begin
  delete from public.online_routine_pct;
  with base as (
    select s.id as sid, public._is_online_student(s.id) as onl, r.data as d, case when jsonb_typeof(r.old) = 'object' then r.old end as o,
           public._hy_rest_dow(s.id) as dw                                    /* 253 — 평일 수업 현강 반이면 그 요일 · 아니면 null(예전 셈) */
      from public.students s
      join public.app_records r on r.student_id = s.id and jsonb_typeof(r.data) = 'object'
     where not s.archived
       and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c
                    where jsonb_typeof(c) = 'object' and coalesce(c ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
                      and (c ->> 'date')::date between t - 21 and t + 31 and coalesce(public._onum(c -> 'order'), 0) > 0)   /* 지금 듣는 학생 — 최근 3주 안 과제 날짜 칸 */
  ), pop as (
    select b.sid,
           case when b.onl then x.streak_me::numeric else public._note_streak(b.d, b.o, t, b.dw)::numeric end as sk,   /* 온라인 = 요약표(146 이어 센 값) · 현강 = 같은 규칙 함수 */
           public._routine_rate4(b.d, b.o, t, case when b.onl then null else b.dw end) as rt,              /* 148 — 최근 4주 정시 제출(과제 10개 미만은 null · 비교에서 빠짐) */
           public._routine_done(b.d, b.o, t, case when b.onl then null else b.dw end)::numeric as dn       /* 148 — 지금까지 낸 날(주중 · 지난 반 기록까지) */
      from base b
      left join public.online_student_stats x on x.student_id = b.sid and x.has_rec
     where (b.onl and x.student_id is not null)                              /* 온라인 — 147 그대로(요약표 계산된 학생) */
        or (not b.onl and public._routine_student(b.sid))                    /* 236 — 지금 듣는 현강 학생 */
  ), ranked as (
    /* 그 값 이상인 학생 수(동점 포함 · range 는 같은 값을 함께 셈) · 항목마다 값이 있는 학생 수 · 순위(동점 같은 순위) */
    select sid, sk, rt, dn,
           count(sk) over (order by sk desc nulls last range between unbounded preceding and current row) as sk_ge, count(sk) over () as sk_n, rank() over (order by sk desc nulls last) as sk_r,
           count(rt) over (order by rt desc nulls last range between unbounded preceding and current row) as rt_ge, count(rt) over () as rt_n, rank() over (order by rt desc nulls last) as rt_r,
           count(dn) over (order by dn desc nulls last range between unbounded preceding and current row) as dn_ge, count(dn) over () as dn_n, rank() over (order by dn desc nulls last) as dn_r,
           count(*) over () as pop_n
      from pop
  ), pct as (
    select sid, pop_n, sk_r, sk_n, rt_r, rt_n, dn_r, dn_n,
           public._routine_p(sk_ge::int, sk_n::int, sk) as sp, public._routine_p(rt_ge::int, rt_n::int, rt) as rp, public._routine_p(dn_ge::int, dn_n::int, dn) as dp
      from ranked
  ), top as (
    /* 상위 10% 안 — 퍼센트가 있고(30 안) 순위 ≤ max(1, round(인원 × 0.1)) 일 때만 */
    select p.*,
           (p.sp <= 30 and p.sk_r <= greatest(1, round(p.sk_n * 0.1))) as sk_t,
           (p.rp <= 30 and p.rt_r <= greatest(1, round(p.rt_n * 0.1))) as rt_t,
           (p.dp <= 30 and p.dn_r <= greatest(1, round(p.dn_n * 0.1))) as dn_t
      from pct p
  ), ins as (
    insert into public.online_routine_pct (student_id, calc_day, streak_p, rate_p, done_p, streak_r, rate_r, done_r, streak_n, rate_n, done_n, updated_at)
    select sid, t, case when sp <= 30 then sp end, case when rp <= 30 then rp end, case when dp <= 30 then dp end,
           case when sk_t then sk_r end, case when rt_t then rt_r end, case when dn_t then dn_r end,
           case when sk_t then sk_n end, case when rt_t then rt_n end, case when dn_t then dn_n end, now()
      from top where sp <= 30 or rp <= 30 or dp <= 30
    returning 1
  )
  select coalesce((select max(pop_n) from pct), 0) into n;
  insert into public.online_routine_meta (id, calc_day, pop, updated_at) values (1, t, n, now())
  on conflict (id) do update set calc_day = excluded.calc_day, pop = excluded.pop, updated_at = now();
  return n;
end;
$$;
revoke all on function public._routine_pct_all(date) from public, anon, authenticated;

/* ---------- 달성 목표(achieve) 학생 줄 — 213 그대로 + dow(그 학생 현강 반 평일 수업 요일) ---------- */
create or replace function public.ach_take(p_limit integer default 8)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rows jsonb;
begin
  delete from public.ach_due where tries >= 5;                                              /* 5번 안 되면 다음 하루 두 번 계산 때 다시 */
  with p as (
    select d.student_id from public.ach_due d
     where d.due_at <= now() and (d.taken_at is null or d.taken_at < now() - interval '10 minutes')
     order by d.due_at limit least(greatest(coalesce(p_limit, 8), 1), 30)
     for update skip locked
  ), m as (
    update public.ach_due d set taken_at = now(), tries = d.tries + 1 from p where d.student_id = p.student_id returning d.student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('sid', m.student_id, 'data', a.data,
                                               'old', case when jsonb_typeof(a.old) = 'object' then a.old end,
                                               'fix', coalesce(public._hw_fix_view(m.student_id), '{}'::jsonb),
                                               'dow', public._hy_rest_dow(m.student_id))), '[]'::jsonb)   /* 253 — 평일 수업 현강 반 요일(없으면 null · 예전 셈) */
    into rows from m left join public.app_records a on a.student_id = m.student_id;
  return jsonb_build_object('today', to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'), 'rules', public._ach_rules(), 'rows', rows);
end;
$$;
revoke all on function public.ach_take(integer) from public, anon, authenticated;
grant execute on function public.ach_take(integer) to service_role;

/* 다시 셈 (현강 학생 숫자만 바뀜) */
select public._routine_pct_all();

/* ---------- 확인 — ok 가 모두 true ---------- */
select 1 as n, '월요일 수업 → 일요일만 주말 · 토요일 과제일 / 토 수업 · null → 토 · 일 주말(예전)' as what,
       (public._hw_wk('2027-01-03', 1) and not public._hw_wk('2027-01-02', 1) and not public._hw_wk('2026-12-28', 1)
        and public._hw_wk('2027-01-02', 6) and public._hw_wk('2027-01-03', 6) and public._hw_wk('2027-01-02', null) and not public._hw_wk('2026-12-31', null)) as ok
union all select 2, '반 요일 없으면(null) 예전 함수와 같은 값',
       public._note_streak('{"calendar":[{"date":"2026-12-28","order":0,"status":"none"},{"date":"2026-12-29","order":40,"status":"onTime"}]}'::jsonb, null, '2026-12-30', null)
         = public._note_streak('{"calendar":[{"date":"2026-12-28","order":0,"status":"none"},{"date":"2026-12-29","order":40,"status":"onTime"}]}'::jsonb, null, '2026-12-30')
       and public._routine_done('{"calendar":[{"date":"2027-01-02","order":44,"status":"onTime"}]}'::jsonb, null, '2027-01-05', null) = 0
union all select 3, '월요일 수업 반 — 월(강 번호 0) 안 끊김 · 토요일 셈 (연속 5 · 낸 날 5)',
       public._note_streak('{"calendar":[{"date":"2026-12-25","order":39,"status":"onTime"},{"date":"2026-12-26","order":40,"status":"onTime"},{"date":"2026-12-28","order":0,"status":"none"},{"date":"2026-12-29","order":41,"status":"onTime"},{"date":"2026-12-30","order":42,"status":"late"},{"date":"2027-01-02","order":45,"status":"onTime"}]}'::jsonb, null, '2027-01-02', 1) = 5
       and public._routine_done('{"calendar":[{"date":"2026-12-25","order":39,"status":"onTime"},{"date":"2026-12-26","order":40,"status":"onTime"},{"date":"2026-12-28","order":0,"status":"none"},{"date":"2026-12-29","order":41,"status":"onTime"},{"date":"2026-12-30","order":42,"status":"late"},{"date":"2027-01-02","order":45,"status":"onTime"}]}'::jsonb, null, '2027-01-02', 1) = 5
union all select 4, '토요일 미제출은 끊음(✕)',
       public._note_streak('{"calendar":[{"date":"2027-01-01","order":44,"status":"onTime"},{"date":"2027-01-02","order":45,"status":"none"},{"date":"2027-01-05","order":46,"status":"onTime"}]}'::jsonb, null, '2027-01-05', 1) = 1
union all select 5, '루틴 퍼센트가 반 요일을 씀 · 온라인 학생은 예전 값',
       pg_get_functiondef('public._routine_pct_all(date)'::regprocedure) ~ '_hy_rest_dow' and pg_get_functiondef('public._routine_pct_all(date)'::regprocedure) ~ 'case when b\.onl then null else b\.dw end'
union all select 6, '손님 · 직원 로그인 모두 못 부름(서버 셈 전용)',
       not has_function_privilege('anon', 'public._hy_rest_dow(uuid)', 'execute') and not has_function_privilege('authenticated', 'public._note_streak(jsonb, jsonb, date, integer)', 'execute')
union all select 7, '달성 목표 학생 줄에 dow · service_role 만',
       pg_get_functiondef('public.ach_take(integer)'::regprocedure) ~ '''dow'', public\._hy_rest_dow' and not has_function_privilege('authenticated', 'public.ach_take(integer)', 'execute');
