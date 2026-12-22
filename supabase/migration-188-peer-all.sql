-- migration-188 — 정밀 분석 7차 · 비교 인원 = 올해 함께한 학생 전원 (187 다음 · 다시 실행해도 안전 · 지우는 문장 없음)
-- 1) deep_peer_refresh — 지금까지는 그해 제출일 0인 학생을 뺐음
--    → 앱 기록이 있는(app_records.data 있음) 보관 안 된 학생은 제출일 0 · 연속 0이어도 넣음(= 올해 함께한 학생)
--    → 보관된 학생은 예전처럼 제출일이 있을 때만
--    → 오답정리(wa) · 필기(tc)는 예전처럼 그해 5번 이상 받은 학생만 · 제출일 0인 학생은 넣지 않음
-- 2) 올해 한 번 바로 계산 · 3) 확인 표(숫자만)
-- 학생 이름 · 번호 · 글은 다루지 않음(인원 · 날 수만)

create or replace function public.deep_peer_refresh(p_year integer)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; v jsonb; n integer;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return 0; end if;
  select coalesce(jsonb_agg(jsonb_build_object('sid', q.sid, 'd', coalesce((q.x ->> 'd')::int, 0), 's', coalesce((q.x ->> 's')::int, 0))
                            || case when coalesce((q.x ->> 'd')::int, 0) > 0 and (q.y ->> 'wan')::int >= 5 then jsonb_build_object('wa', (q.y ->> 'wa')::numeric) else '{}'::jsonb end
                            || case when coalesce((q.x ->> 'd')::int, 0) > 0 and (q.y ->> 'tcn')::int >= 5 then jsonb_build_object('tc', (q.y ->> 'tc')::numeric) else '{}'::jsonb end), '[]'::jsonb), count(*) into v, n
    from (select a.student_id as sid, coalesce(st.archived, true) as arch,
                 public._deep_stat(a.data, case when jsonb_typeof(a.old) = 'object' then a.old else null end, p_year, t) as x,
                 public._deep_sc(a.data, case when jsonb_typeof(a.old) = 'object' then a.old else null end, p_year) as y
            from public.app_records a
            left join public.students st on st.id = a.student_id
           where a.data is not null) q
   where coalesce((q.x ->> 'd')::int, 0) > 0 or not q.arch;
  insert into public.deep_peer(year, at, rows) values (p_year, now(), v)
  on conflict (year) do update set at = excluded.at, rows = excluded.rows;
  return n;
end;
$$;
revoke all on function public.deep_peer_refresh(integer) from public, anon, authenticated;

/* 2) 올해 한 번 바로 계산 */
select public.deep_peer_refresh(extract(year from (now() at time zone 'Asia/Seoul'))::int);

/* 3) 확인 표 — 숫자만 */
with r as (select rows from public.deep_peer where year = extract(year from (now() at time zone 'Asia/Seoul'))::int),
     e as (select (x ->> 'd')::int as d, (x ->> 's')::int as s, x ? 'wa' as wa, x ? 'tc' as tc from r, jsonb_array_elements(r.rows) x)
select * from (
  select 1 as no, '전체 인원(올해 함께한 학생)' as what, count(*)::text as v from e
  union all select 2, '제출일 0일 학생 수', count(*) filter (where d = 0)::text from e
  union all select 3, '제출일 중간(일)', coalesce((percentile_disc(0.5) within group (order by d))::text, '-') from e
  union all select 4, '제출일 상위 10%(일)', coalesce((percentile_disc(0.9) within group (order by d))::text, '-') from e
  union all select 5, '최장 연속 중간(일)', coalesce((percentile_disc(0.5) within group (order by s))::text, '-') from e
  union all select 6, '최장 연속 상위 10%(일)', coalesce((percentile_disc(0.9) within group (order by s))::text, '-') from e
  union all select 7, '오답정리(wa) 인원', count(*) filter (where wa)::text from e
  union all select 8, '필기(tc) 인원', count(*) filter (where tc)::text from e
) t order by no;
