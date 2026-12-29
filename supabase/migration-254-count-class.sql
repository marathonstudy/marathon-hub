-- ============================================================
--  마라톤 코치룸 — 앱 반이 둘 이상인 학생의 셈 반 (migration-254-count-class.sql · 20261229h)
--
--  실행 방법
--    253 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run.
--  여러 번 실행해도 안전하다. 학생 · 앱 기록(app_records) 원본 · 보낸 문자 · 기프티콘은 바꾸지 않는다. 실제로 보내지 않는다.
--
--  왜: 현강 학생은 앱에서 「국어 마라톤」 반 + 「문법 특강」 반 두 반. 서버 app-sync 가 두 반을 합칠 때 반마다 강 번호를 1000씩 띄우고(off)
--      달력은 날짜마다 한 칸만 남겨(낸 쪽 · 같으면 먼저 정렬된 반) 학생마다 다른 반 달력이 셈에 들어갔다(강 번호 1001 = 둘째 반 1강).
--  규칙(화면 assets/app-cls.js AppCls.view 와 같음 · 한 규칙):
--    반 이름에 「특강」이 있는 반은 과제 셈에서 뺀다 · 반이 하나 · 특강뿐 · 특강 없음 → 기록 그대로(온라인 학생 · 반 하나 현강 학생 값 그대로)
--    반별 달력(data.cals · app-sync 20261229h 부터 저장)이 있으면 셈 반 달력 · 없는 날은 합친 달력에서 특강 강 번호 칸을 뺀 것
--    과제 기록(history)도 강 번호로 셈 반 것만
--  바뀌는 곳: 루틴 상위 % (_routine_pct_all — 연속 · 지금까지 낸 날 · 최근 4주 정시) · 주간 우수자 입력(king_report_inputs — 그 주 날짜 칸 · 과제)
--  되돌리기: 253 의 _routine_pct_all · 200 의 king_report_inputs 다시 실행 (_mh_cnt 는 남아도 쓰는 곳 없음)
-- ============================================================

/* ---------- 규칙 한 곳(SQL) ---------- */
/* 강 번호 → 그 반 띄움 값(off) — off 보다 작은 것 중 가장 큰 off · 0 이하 null */
create or replace function public._mh_off(p_order numeric, p_offs numeric[])
returns numeric language sql immutable set search_path = public as $$
  select case when coalesce(p_order, 0) > 0 then (select max(o) from unnest(p_offs) o where o < p_order) end;
$$;
revoke all on function public._mh_off(numeric, numeric[]) from public, anon, authenticated;

create or replace function public._mh_cnt(d jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  cl jsonb; offs numeric[]; cnt numeric[]; sp numeric[]; cov text[]; cal jsonb; hist jsonb;
begin
  if d is null or jsonb_typeof(d) <> 'object' or jsonb_typeof(d -> 'classes') <> 'array' then return d; end if;
  select coalesce(jsonb_agg(c), '[]'::jsonb) into cl
    from jsonb_array_elements(d -> 'classes') c
   where jsonb_typeof(c) = 'object' and coalesce(c ->> 'sus', '') not in ('1', 'true') and coalesce(c ->> 'off', '') ~ '^\d+(\.\d+)?$';
  if jsonb_array_length(cl) < 2 then return d; end if;
  select array_agg((c ->> 'off')::numeric) filter (where coalesce(c ->> 'title', '') !~ '특강'),
         array_agg((c ->> 'off')::numeric) filter (where coalesce(c ->> 'title', '') ~ '특강')
    into cnt, sp from jsonb_array_elements(cl) c;
  if cnt is null or sp is null then return d; end if;
  select array_agg(distinct o order by o) into offs from (
    select (c ->> 'off')::numeric o from jsonb_array_elements(cl) c
    union all
    select (c ->> 'off')::numeric from jsonb_array_elements(case when jsonb_typeof(d -> 'susCls') = 'array' then d -> 'susCls' else '[]'::jsonb end) c
     where coalesce(c ->> 'off', '') ~ '^\d+(\.\d+)?$') z;
  /* 반별 달력이 덮는 날 */
  select coalesce(array_agg(distinct q ->> 'date'), '{}') into cov
    from jsonb_array_elements(case when jsonb_typeof(d -> 'cals') = 'array' then d -> 'cals' else '[]'::jsonb end) x,
         jsonb_array_elements(case when jsonb_typeof(x -> 'cal') = 'array' then x -> 'cal' else '[]'::jsonb end) q;
  /* 셈 반 달력 = 반별 달력(셈 반 · 날짜마다 낸 쪽) + 덮지 않는 날의 합친 달력(특강 강 번호 칸 뺌) */
  select coalesce(jsonb_agg(v order by v ->> 'date'), '[]'::jsonb) into cal from (
    select distinct on (z.v ->> 'date') z.v from (
      select q as v, case q ->> 'status' when 'onTime' then 3 when 'late' then 2 when 'none' then 1 else 0 end as rk
        from jsonb_array_elements(case when jsonb_typeof(d -> 'cals') = 'array' then d -> 'cals' else '[]'::jsonb end) x,
             jsonb_array_elements(case when jsonb_typeof(x -> 'cal') = 'array' then x -> 'cal' else '[]'::jsonb end) q
       where coalesce(x ->> 'off', '') ~ '^\d+(\.\d+)?$' and (x ->> 'off')::numeric = any (cnt) and jsonb_typeof(q) = 'object'
      union all
      select c, 0 from jsonb_array_elements(case when jsonb_typeof(d -> 'calendar') = 'array' then d -> 'calendar' else '[]'::jsonb end) c
       where jsonb_typeof(c) = 'object' and not ((c ->> 'date') = any (cov))
         and (coalesce(public._onum(c -> 'order'), 0) <= 0 or public._mh_off(public._onum(c -> 'order'), offs) = any (cnt) or coalesce(c ->> 'fixed', '') in ('1', 'true'))
    ) z order by z.v ->> 'date', z.rk desc
  ) y;
  select coalesce(jsonb_agg(h), '[]'::jsonb) into hist
    from jsonb_array_elements(case when jsonb_typeof(d -> 'history') = 'array' then d -> 'history' else '[]'::jsonb end) h
   where coalesce(public._onum(h -> 'order'), 0) <= 0 or public._mh_off(public._onum(h -> 'order'), offs) = any (cnt);
  return d || jsonb_build_object('calendar', cal, 'history', hist);
end;
$$;
revoke all on function public._mh_cnt(jsonb) from public, anon, authenticated;

/* ---------- 루틴 상위 % — 253 그대로 + 셈 반 기록만 ---------- */
create or replace function public._routine_pct_all(p_today date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, (now() at time zone 'Asia/Seoul')::date); n int := 0;
begin
  delete from public.online_routine_pct;
  with base as (
    select s.id as sid, public._is_online_student(s.id) as onl, public._mh_cnt(r.data) as d,                 /* 254 — 셈 반 기록만(특강 반 뺌) */ case when jsonb_typeof(r.old) = 'object' then r.old end as o,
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

/* ---------- 주간 우수자 입력 — 200 그대로 + 셈 반 기록만 ---------- */
create or replace function public.king_report_inputs(p_class text, p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('from', p_sat - 5, 'to', p_sat - 1, 'students', coalesce((
    select jsonb_agg(jsonb_build_object(
      'sid', s.id,
      'subs', coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(r.subs, '[]'::jsonb)) x
                         where coalesce(x ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T'
                           and ((x ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'cal', coalesce((select jsonb_agg(jsonb_build_object('date', c ->> 'date', 'status', c ->> 'status'))
                         from jsonb_array_elements(case when jsonb_typeof(public._mh_cnt(r.data) -> 'calendar') = 'array' then public._mh_cnt(r.data) -> 'calendar' else '[]'::jsonb end) c
                        where coalesce(c ->> 'date', '') between (p_sat - 5)::text and (p_sat - 1)::text), '[]'::jsonb),
      'hist', coalesce((select jsonb_agg(jsonb_build_object('at', h ->> 'submittedAt', 'late', coalesce((h ->> 'late')::boolean, false),
                                                            'wa', h -> 'wa', 'tc', h -> 'tc', 'g', coalesce((h ->> 'g')::int, 0), 'rj', coalesce((h ->> 'rj')::int, 0)))
                         from jsonb_array_elements(case when jsonb_typeof(public._mh_cnt(r.data) -> 'history') = 'array' then public._mh_cnt(r.data) -> 'history' else '[]'::jsonb end) h
                        where coalesce(h ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T'
                          and ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'thumbs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'ink', f.ink, 'kind', f.kind, 'src', f.src, 'day', f.sub_day, 'pg', f.pg, 'par', f.parent_id)
                                           order by f.sub_at desc, coalesce(f.pg_hand, 0) desc, f.ink desc nulls last, f.id)
                           from public.sub_files f
                          where f.student_id = s.id and f.sub_day between p_sat - 5 and p_sat - 1
                            and not (f.kind = 'pdf' and exists (select 1 from public.sub_files g where g.parent_id = f.id))), '[]'::jsonb),
      'pdfs', (select count(*) from public.sub_files f where f.student_id = s.id and f.kind = 'pdf' and f.sub_day between p_sat - 5 and p_sat - 1),
      'docs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'src', f.src, 'day', f.sub_day,
                                                          'pages', case when coalesce(f.pg_n ->> 'pages', '') ~ '^\d{1,5}$' then (f.pg_n ->> 'pages')::int end,
                                                          'has_pg', exists (select 1 from public.sub_files g where g.parent_id = f.id))
                                       order by f.sub_at desc, f.id)
                         from public.sub_files f
                        where f.student_id = s.id and f.kind = 'pdf' and f.sub_day between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'award', public._king_last(s.id, p_sat)))
      from public.students s left join public.app_records r on r.student_id = s.id
     where not s.archived
       and (s.class_name = p_class or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = p_class))), '[]'::jsonb));
$$;
revoke all on function public.king_report_inputs(text, date) from public, anon, authenticated;
grant execute on function public.king_report_inputs(text, date) to service_role;

select public._routine_pct_all();

/* ---------- 확인 ---------- */
select '254 셈 반 규칙' as what,
       (to_regprocedure('public._mh_cnt(jsonb)') is not null
        and pg_get_functiondef('public._routine_pct_all(date)'::regprocedure) ~ '_mh_cnt'
        and pg_get_functiondef('public.king_report_inputs(text, date)'::regprocedure) ~ '_mh_cnt'
        and public._mh_cnt('{"classes":[{"off":0,"title":"마라톤"},{"off":1000,"title":"문법 특강"}],"calendar":[{"date":"2026-12-28","order":1001,"status":"onTime"},{"date":"2026-12-29","order":3,"status":"none"}],"history":[{"order":1001},{"order":3}]}'::jsonb) -> 'calendar' = '[{"date":"2026-12-29","order":3,"status":"none"}]'::jsonb
        and public._mh_cnt('{"classes":[{"off":0,"title":"12월 마라톤"}],"calendar":[{"date":"2026-12-28","order":5}]}'::jsonb) = '{"classes":[{"off":0,"title":"12월 마라톤"}],"calendar":[{"date":"2026-12-28","order":5}]}'::jsonb) as ok;
