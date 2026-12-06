-- ============================================================
--  마라톤 코치룸 — 「지금까지 낸 날」 한 값 · 루틴 「최근 4주 정시 제출」 (migration-148-routine-4w.sql · 20261206c)
--
--  실행 방법
--    147 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run.
--  여러 번 실행해도 안전하다. 학생 · 앱 기록 · 보낸 문자는 바꾸지 않는다(루틴 퍼센트만 다시 셈). 함수 배포는 필요 없다. 실제로 보내지 않는다.
--
--  ① 지금까지 낸 날 — 앱 기록 날짜 칸(지난 반 기록 old + 지금 기록 · 같은 날은 지금 기록) · 주중(월~금) · 오늘까지 · 정시 · 늦게
--     (러닝노트 assets/note-stats.js doneAll 과 같음 · 분석 탭 예전 「누적 제출」과 배지 탭 「지금까지 낸 날」을 이 한 값 · 한 이름으로)
--  ② 루틴 꼬리표 항목 「이번 달 정시 제출률」 → 「최근 4주 정시 제출」
--     오늘 기준 지난 28일(오늘 포함 · 오늘은 냈을 때만) 주중 과제 중 정시 비율 · 면제 빼고 · 과제 10개 미만이면 이 항목 비교에서 빠짐
--     (note-stats.js rate4 와 같음) · 나머지 규칙(30명 · 5% 올림 · 30% 안만 · 그 학생 것만)은 147 그대로
--  되돌리기: 147 의 _routine_pct_all 다시 실행 → select public._routine_pct_all()
-- ============================================================

/* 날짜 칸 합치기 — 지난 반 기록 다음 지금 기록 · 같은 날은 지금 기록(같은 기록 안에서는 뒤의 것) · 146 _note_streak 과 같은 순서 */
create or replace function public._routine_cal(p_d jsonb, p_o jsonb)
returns table (dt date, st text) language sql immutable set search_path = public as $$
  select distinct on (v ->> 'date') (v ->> 'date')::date, coalesce(v ->> 'status', '')
    from (select 1 as src, e.pos, e.v from jsonb_array_elements(case when jsonb_typeof(p_o -> 'calendar') = 'array' then p_o -> 'calendar' else '[]'::jsonb end) with ordinality e(v, pos)
          union all
          select 2, e.pos, e.v from jsonb_array_elements(case when jsonb_typeof(p_d -> 'calendar') = 'array' then p_d -> 'calendar' else '[]'::jsonb end) with ordinality e(v, pos)) z
   where jsonb_typeof(v) = 'object' and coalesce(v ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
   order by v ->> 'date', src desc, pos desc;
$$;
revoke all on function public._routine_cal(jsonb, jsonb) from public, anon, authenticated;

create or replace function public._routine_done(p_d jsonb, p_o jsonb, p_t date)
returns integer language sql immutable set search_path = public as $$
  select count(*)::int from public._routine_cal(p_d, p_o) c
   where c.dt <= p_t and extract(isodow from c.dt) not in (6, 7) and c.st in ('onTime', 'late');
$$;
revoke all on function public._routine_done(jsonb, jsonb, date) from public, anon, authenticated;

create or replace function public._routine_rate4(p_d jsonb, p_o jsonb, p_t date)
returns numeric language sql immutable set search_path = public as $$
  select case when count(*) >= 10 then round(count(*) filter (where c.st = 'onTime')::numeric * 100 / count(*), 4) end
    from public._routine_cal(p_d, p_o) c
   where c.dt between p_t - 27 and p_t and extract(isodow from c.dt) not in (6, 7) and c.st <> 'exempt'
     and (c.dt < p_t or c.st in ('onTime', 'late'));          /* 오늘 아직(마감 전)은 뺌 */
$$;
revoke all on function public._routine_rate4(jsonb, jsonb, date) from public, anon, authenticated;

/* 루틴 퍼센트 — 147 그대로 · 정시 · 낸 날 두 값만 위 함수로 */
create or replace function public._routine_pct_all(p_today date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, (now() at time zone 'Asia/Seoul')::date); n int := 0;
begin
  delete from public.online_routine_pct;
  with pop as (
    select s.id as sid, x.streak_me::numeric as sk,
           public._routine_rate4(r.data, case when jsonb_typeof(r.old) = 'object' then r.old end, t) as rt,              /* 148 — 최근 4주 정시 제출(과제 10개 미만은 null · 비교에서 빠짐) */
           public._routine_done(r.data, case when jsonb_typeof(r.old) = 'object' then r.old end, t)::numeric as dn   /* 148 — 지금까지 낸 날(주중 · 지난 반 기록까지) */
      from public.students s
      join public.online_student_stats x on x.student_id = s.id and x.has_rec
      join public.app_records r on r.student_id = s.id and jsonb_typeof(r.data) = 'object'
     where not s.archived and public._is_online_student(s.id)
       and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c
                    where jsonb_typeof(c) = 'object' and coalesce(c ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
                      and (c ->> 'date')::date between t - 21 and t + 31 and coalesce(public._onum(c -> 'order'), 0) > 0)   /* 지금 듣는 학생 — 최근 3주 안 과제 날짜 칸 */
  ), ranked as (
    /* 그 값 이상인 학생 수(동점 포함 · range 는 같은 값을 함께 셈) · 항목마다 값이 있는 학생 수 */
    select sid, sk, rt, dn,
           count(sk) over (order by sk desc nulls last range between unbounded preceding and current row) as sk_ge, count(sk) over () as sk_n,
           count(rt) over (order by rt desc nulls last range between unbounded preceding and current row) as rt_ge, count(rt) over () as rt_n,
           count(dn) over (order by dn desc nulls last range between unbounded preceding and current row) as dn_ge, count(dn) over () as dn_n,
           count(*) over () as pop_n
      from pop
  ), pct as (
    select sid, pop_n,
           public._routine_p(sk_ge::int, sk_n::int, sk) as sp, public._routine_p(rt_ge::int, rt_n::int, rt) as rp, public._routine_p(dn_ge::int, dn_n::int, dn) as dp
      from ranked
  ), ins as (
    insert into public.online_routine_pct (student_id, calc_day, streak_p, rate_p, done_p, updated_at)
    select sid, t, case when sp <= 30 then sp end, case when rp <= 30 then rp end, case when dp <= 30 then dp end, now()
      from pct where sp <= 30 or rp <= 30 or dp <= 30
    returning 1
  )
  select coalesce((select max(pop_n) from pct), 0) into n;
  insert into public.online_routine_meta (id, calc_day, pop, updated_at) values (1, t, n, now())
  on conflict (id) do update set calc_day = excluded.calc_day, pop = excluded.pop, updated_at = now();
  return n;
end;
$$;
revoke all on function public._routine_pct_all(date) from public, anon, authenticated;

select public._routine_pct_all() as "루틴 퍼센트 다시 셈(집단 명)";

-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '147 이 먼저 있음(online_routine_pct)' as what, (to_regclass('public.online_routine_pct') is not null)::text as ok
union all select '지금까지 낸 날 — 지난 반 + 지금 · 같은 날 한 번 · 토 빼고',
  (public._routine_done('{"calendar":[{"date":"2026-12-01","status":"onTime"},{"date":"2026-12-05","status":"onTime"},{"date":"2026-12-07","status":"late"}]}'::jsonb,
                        '{"calendar":[{"date":"2026-11-30","status":"onTime"},{"date":"2026-12-01","status":"none"}]}'::jsonb, '2026-12-07') = 3)::text
union all select '최근 4주 정시 — 과제 10개 미만이면 빠짐(null)',
  (public._routine_rate4('{"calendar":[{"date":"2026-12-01","status":"onTime"}]}'::jsonb, null, '2026-12-07') is null)::text
union all select '퍼센트 계산이 새 함수를 씀', (position('_routine_rate4' in pg_get_functiondef('public._routine_pct_all(date)'::regprocedure)) > 0)::text
union all select '오늘 계산됨', exists (select 1 from public.online_routine_meta where calc_day = (now() at time zone 'Asia/Seoul')::date)::text;
