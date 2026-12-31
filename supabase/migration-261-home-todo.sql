-- ============================================================
--  마라톤 코치룸 — 러닝노트 홈 확정안 (migration-261-home-todo.sql · 20261231f)
--
--  실행 방법
--    260 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run.
--  여러 번 실행해도 안전하다. 학생 · 앱 기록(app_records) 원본 · 보낸 문자 · 기프티콘 · 환급 · 완주 판정은 바꾸지 않는다. 문자 · 알림톡을 보내지 않는다.
--
--  1. 루틴 「상위 n%」 — 현강 학생은 현강 전체(모든 현강 반 · 온라인 학생 뺌)를 한 묶음으로 비교
--     · 온라인 학생 값은 256 그대로(같은 집단 · 같은 셈) · 계산 항목(연속 · 최근 4주 정시 · 낸 날)도 그대로 · 저장 표 online_routine_pct 그대로
--     · 「인원」(online_routine_meta.pop)은 예전처럼 전체 인원
--  2. 「다음 수업까지 할 일」 선택 과제 체크 — 학생이 직접 체크(학생 링크만) · 학부모 링크는 보기만
--     · 새 표 hub_task_checks(학생 · 배부 자료 id) · 함수 hub_task_checks(코드) 읽기 · hub_task_check(코드, 자료 id, 켬/끔) 쓰기
--     · 이 SQL 전에는 러닝노트가 체크칸만 숨김(화면은 그대로)
--  되돌리기: 256 의 _routine_pct_all 다시 실행 → select public._routine_pct_all() · drop function hub_task_check · hub_task_checks · drop table hub_task_checks
-- ============================================================

/* ---------- 1. 루틴 상위 % — 256 그대로 + 현강 학생은 현강끼리 ---------- */
create or replace function public._routine_pct_all(p_today date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, (now() at time zone 'Asia/Seoul')::date); n int := 0;
begin
  delete from public.online_routine_pct;
  with base as (
    select s.id as sid, public._is_online_student(s.id) as onl, public._mh_cnt_s(s.id, r.data) as d,         /* 254 — 셈 반 기록만(특강 반 뺌) · 256 — 온라인 반 학생은 그대로 */ case when jsonb_typeof(r.old) = 'object' then r.old end as o,
           public._hy_rest_dow(s.id) as dw                                    /* 253 — 평일 수업 현강 반이면 그 요일 · 아니면 null(예전 셈) */
      from public.students s
      join public.app_records r on r.student_id = s.id and jsonb_typeof(r.data) = 'object'
     where not s.archived
       and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c
                    where jsonb_typeof(c) = 'object' and coalesce(c ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
                      and (c ->> 'date')::date between t - 21 and t + 31 and coalesce(public._onum(c -> 'order'), 0) > 0)   /* 지금 듣는 학생 — 최근 3주 안 과제 날짜 칸 */
  ), pop as (
    select b.sid, b.onl,
           case when b.onl then x.streak_me::numeric else public._note_streak(b.d, b.o, t, b.dw)::numeric end as sk,   /* 온라인 = 요약표(146 이어 센 값) · 현강 = 같은 규칙 함수 */
           public._routine_rate4(b.d, b.o, t, case when b.onl then null else b.dw end) as rt,              /* 148 — 최근 4주 정시 제출(과제 10개 미만은 null · 비교에서 빠짐) */
           public._routine_done(b.d, b.o, t, case when b.onl then null else b.dw end)::numeric as dn       /* 148 — 지금까지 낸 날(주중 · 지난 반 기록까지) */
      from base b
      left join public.online_student_stats x on x.student_id = b.sid and x.has_rec
     where (b.onl and x.student_id is not null)                              /* 온라인 — 147 그대로(요약표 계산된 학생) */
        or (not b.onl and public._routine_student(b.sid))                    /* 236 — 지금 듣는 현강 학생 */
  ), ranked_all as (
    /* 그 값 이상인 학생 수(동점 포함 · range 는 같은 값을 함께 셈) · 항목마다 값이 있는 학생 수 · 순위(동점 같은 순위)
       261 — 온라인 학생은 지금 그대로(온라인 + 현강 한 집단) · 현강 학생은 아래 ranked_hy(현강 학생만 한 집단) */
    select sid, onl, sk, rt, dn,
           count(sk) over (order by sk desc nulls last range between unbounded preceding and current row) as sk_ge, count(sk) over () as sk_n, rank() over (order by sk desc nulls last) as sk_r,
           count(rt) over (order by rt desc nulls last range between unbounded preceding and current row) as rt_ge, count(rt) over () as rt_n, rank() over (order by rt desc nulls last) as rt_r,
           count(dn) over (order by dn desc nulls last range between unbounded preceding and current row) as dn_ge, count(dn) over () as dn_n, rank() over (order by dn desc nulls last) as dn_r,
           count(*) over () as pop_n
      from pop
  ), ranked_hy as (
    /* 261 — 현강 전체(모든 현강 반 · 온라인 학생 뺌)를 한 묶음으로 같은 셈 */
    select sid, onl, sk, rt, dn,
           count(sk) over (order by sk desc nulls last range between unbounded preceding and current row) as sk_ge, count(sk) over () as sk_n, rank() over (order by sk desc nulls last) as sk_r,
           count(rt) over (order by rt desc nulls last range between unbounded preceding and current row) as rt_ge, count(rt) over () as rt_n, rank() over (order by rt desc nulls last) as rt_r,
           count(dn) over (order by dn desc nulls last range between unbounded preceding and current row) as dn_ge, count(dn) over () as dn_n, rank() over (order by dn desc nulls last) as dn_r,
           count(*) over () as pop_n
      from pop where not onl
  ), ranked as (
    select * from ranked_all where onl
    union all
    select * from ranked_hy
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
  select coalesce((select max(pop_n) from ranked_all), 0) into n;
  insert into public.online_routine_meta (id, calc_day, pop, updated_at) values (1, t, n, now())
  on conflict (id) do update set calc_day = excluded.calc_day, pop = excluded.pop, updated_at = now();
  return n;
end;
$$;
revoke all on function public._routine_pct_all(date) from public, anon, authenticated;

/* ---------- 2. 선택 과제 체크 (학생이 직접) ---------- */
create table if not exists public.hub_task_checks (
  student_id uuid not null references public.students(id) on delete cascade,
  file_id    uuid not null references public.class_files(id) on delete cascade,
  checked_at timestamptz not null default now(),
  primary key (student_id, file_id)
);
alter table public.hub_task_checks enable row level security;
revoke all on public.hub_task_checks from public, anon, authenticated;

/* 읽기 — 학생 · 학부모 링크 모두 · 그 학생 것만 · [{ id, at }] */
create or replace function public.hub_task_checks(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  return jsonb_build_object('ok', true, 'can', public._hub_role(p_code) = 'student', 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.file_id, 'at', c.checked_at) order by c.checked_at)
      from public.hub_task_checks c where c.student_id = s.id), '[]'::jsonb));
end;
$$;
revoke all on function public.hub_task_checks(text) from public;
grant execute on function public.hub_task_checks(text) to anon, authenticated;

/* 쓰기 — 학생 링크만(학부모 링크 · 전환 기간 학부모 쓰기도 안 됨) · 그 학생 반(또는 같이 듣는 반)의 「선택」 자료만 */
create or replace function public.hub_task_check(p_code text, p_file uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return jsonb_build_object('ok', false, 'message', '링크를 확인해 주세요'); end if;
  if public._hub_role(p_code) is distinct from 'student' then return jsonb_build_object('ok', false, 'message', '학생 링크에서만 체크할 수 있어요'); end if;
  if not exists (select 1 from public.class_files f
                  where f.id = p_file and f.kind = 'optional'
                    and (f.class_name = s.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = f.class_name))) then
    return jsonb_build_object('ok', false, 'message', '체크할 수 없는 자료예요');
  end if;
  if coalesce(p_on, false) then
    insert into public.hub_task_checks (student_id, file_id) values (s.id, p_file) on conflict do nothing;
  else
    delete from public.hub_task_checks where student_id = s.id and file_id = p_file;
  end if;
  return jsonb_build_object('ok', true, 'on', coalesce(p_on, false));
end;
$$;
revoke all on function public.hub_task_check(text, uuid, boolean) from public;
grant execute on function public.hub_task_check(text, uuid, boolean) to anon, authenticated;

select public._routine_pct_all() as "루틴 퍼센트 다시 셈(현강은 현강끼리)",
       (select count(*) from public.hub_task_checks) as "선택 과제 체크 표(새로 만들면 0)";
