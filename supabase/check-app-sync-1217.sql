-- ============================================================
--  check-app-sync-1217.sql — 앱 기록 받기 점검 (읽기만 · select 만 · 이름 · 번호 · 링크 안 나옴 · 숫자만)
--  Supabase SQL Editor 에 붙여 넣고 [Run] — 칸마다 따로 돌려도 됨
-- ============================================================

-- A. 5분 예약이 있는지 · 켜져 있는지
select jobid, jobname, schedule, active from cron.job where jobname = 'app-sync';

-- B. 예약이 실제로 돈 횟수 (최근 48시간 · 한 시간마다 · 결과별)
select date_trunc('hour', d.start_time) as 시각_utc, d.status, count(*) as 횟수
  from cron.job_run_details d join cron.job j on j.jobid = d.jobid
 where j.jobname = 'app-sync' and d.start_time > now() - interval '48 hours'
 group by 1, 2 order by 1 desc, 2;

-- C. 함수 응답 (pg_net 은 최근 6시간만 남김) — 상태 코드 · 시간 초과 · 오류 글 앞부분
select status_code, timed_out, left(coalesce(error_msg, ''), 80) as 오류, count(*) as 횟수, max(created) as 마지막
  from net._http_response
 where created > now() - interval '6 hours'
 group by 1, 2, 3 order by 횟수 desc;

-- D. 함수가 끝까지 돌아 남긴 기록 (app_sync_runs · 최근 48시간 · 한 시간마다)
--    5분마다 돌면 한 시간에 cron 12번 · due = 고른 학생 · saved = 받은 학생 · left = 시간이 모자라 다음으로 미룬 학생
select date_trunc('hour', at) as 시각_utc, kind, count(*) as 횟수,
       sum(coalesce((summary ->> 'due')::int, 0)) as 고름, sum(coalesce((summary ->> 'saved')::int, 0)) as 받음,
       sum(coalesce((summary ->> 'failed')::int, 0)) as 실패, sum(coalesce((summary ->> 'left')::int, 0)) as 미룸,
       count(*) filter (where (summary ->> 'night')::boolean) as 밤쉼, round(avg(coalesce((summary ->> 'ms')::int, 0)) / 1000.0, 1) as 평균초
  from public.app_sync_runs
 where at > now() - interval '48 hours'
 group by 1, 2 order by 1 desc, 2;

-- E. 앱 요청 시간 (app_hub_calls · 최근 24시간) — 시간 초과 · 거절이 많은지
select kind, ok, reason, count(*) as 횟수, round(avg(ms)) as 평균ms, max(ms) as 최대ms
  from public.app_hub_calls where at > now() - interval '24 hours'
 group by 1, 2, 3 order by 횟수 desc;

-- F. 지금 반 학생 갱신 상태 (167 실행 뒤 · 숫자만) — 직원 화면과 같은 값은 select public.app_sync_late(); (코치룸 로그인 상태에서만)
with cur as (select cn from public._app_cur_classes((now() at time zone 'Asia/Seoul')::date)),
st as (
  select distinct s.id, public._online_only(s.id) as onl
    from public.students s
    join public.student_links l on l.student_id = s.id and (l.app_share_code <> '' or l.app_user_id is not null)
   where not s.archived and not coalesce(s.yearend_only, false)
     and (s.class_name in (select cn from cur)
       or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name in (select cn from cur)))
)
select case when st.onl then '온라인만' else '현강 포함' end as 구분, count(*) as 학생,
       count(*) filter (where r.fetched_at > now() - interval '1 hour') as "1시간 안",
       count(*) filter (where r.fetched_at is null or r.fetched_at < now() - interval '6 hours') as "6시간 넘음",
       count(*) filter (where r.fetched_at is null or r.fetched_at < now() - interval '24 hours') as "24시간 넘음",
       count(*) filter (where r.next_try is not null) as "차례 표시"
  from st left join public.app_records r on r.student_id = st.id
 group by 1 order by 1;

-- G. 문의 2건 — 앱 사용자 1984 · 1218 의 마지막 받은 시각 · 12/15 · 12/16 과제 칸 상태 (이름 없음)
select l.app_user_id as 앱번호, r.fetched_at, r.subs_at, r.next_try, r.fail_reason,
       (select c ->> 'status' from jsonb_array_elements(coalesce(r.data -> 'calendar', '[]'::jsonb)) c where c ->> 'date' = '2026-12-15' limit 1) as "12/15",
       (select c ->> 'status' from jsonb_array_elements(coalesce(r.data -> 'calendar', '[]'::jsonb)) c where c ->> 'date' = '2026-12-16' limit 1) as "12/16"
  from public.student_links l join public.app_records r on r.student_id = l.student_id
 where l.app_user_id in (1984, 1218)
 order by 1;
