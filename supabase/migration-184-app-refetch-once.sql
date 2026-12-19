-- migration-184 — 앱 기록 한 번 몰아서 다시 가져오기 (20261219n 다음 · 183 다음에 실행)
--
-- 왜: 앱(리플릿)이 이제 학생 메시지 · 잘한 점 · 발전하고 싶은 점 · 쌤 피드백을 러닝노트 길로 보냄.
--     그런데 지금 저장된 앱 기록은 앱 게시 전에 가져온 것이라 이 칸들이 비어 있음.
-- 무엇: 지금 수강 중인 학생(183 의 _deep_active 기준) 중 앱이 연결된 학생 전원을 「다시 가져올 차례」로 표시만 함.
--   · 표시 = app_records.next_try 를 지금 시각으로 → 기존 5분 받기(app_sync_due)가 「받을 수 있음」으로 보고 차례대로 가져감.
--     (_app_sync_cand: next_try 가 지금 이전이면 시간 조건과 상관없이 고를 수 있음 · 지금 반 먼저 · 가장 오래전에 받은 순)
--   · 기록(data · old · subs)은 건드리지 않음 — 다시 받으면 받은 값으로 덮어씀(기존 방식 그대로).
--   · fetched_at(마지막으로 받은 시각)도 건드리지 않음 — 받기 늦음 알림(app_sync_heal)이 잘못 울리지 않게.
--   · 5분 예약 · 한 번에 받는 인원(cap) · 받기 함수는 바꾸지 않음. 함수 새로 만들지 않음.
--   · 실패해서 쉬는 중인 학생(fail_reason 있음)은 기존 쉬는 규칙 그대로 둠(건드리지 않음).
-- 두 번 실행해도 괜찮음: 처음 실행한 시각을 app_settings 'app_refetch_184' 에 한 번만 적고,
--   그 시각 뒤에 이미 다시 받은 학생은 다시 표시하지 않음(아직 안 받은 학생만 다시 표시).
-- 한계: 수강 시작일 앞의 옛 기록(app_records.old)은 따로 한 번만 받는 길이라 이번에 다시 받지 않음
--   → 수강 시작일 뒤 기록에만 글 칸이 채워짐.

/* 1. 처음 실행한 시각 — 한 번만 적음 */
insert into public.app_settings (key, value)
values ('app_refetch_184', jsonb_build_object('at', now(), 'why', '앱 글 칸(메시지 · 잘한 점 · 발전하고 싶은 점 · 쌤 피드백) 반영 — 한 번 몰아서 다시 받기'))
on conflict (key) do nothing;

/* 2. 표시 — 수강 중 · 앱 연결 있음 · 실패해서 쉬는 중 아님 · 처음 실행 뒤에 아직 다시 받지 않은 학생 */
update public.app_records r
   set next_try = now()
  from public.students s
  join public.student_links l on l.student_id = s.id and (coalesce(l.app_share_code, '') <> '' or l.app_user_id is not null)
 where r.student_id = s.id
   and not s.archived
   and public._deep_active(s.id)
   and coalesce(r.fail_reason, '') = ''
   and (r.fetched_at is null
        or r.fetched_at < (select (value ->> 'at')::timestamptz from public.app_settings where key = 'app_refetch_184'))
   and (r.next_try is null or r.next_try <= now());      -- 지금 받는 중(10분 표시)인 학생은 그대로 — 곧 받아짐

/* 3. 확인 표 — 숫자만 */
with t as (
  select (select (value ->> 'at')::timestamptz from public.app_settings where key = 'app_refetch_184') at0,
         public._app_sync_cap() cap,
         coalesce((select j.schedule from cron.job j where j.jobname = 'app-sync' limit 1), '') sched
), act as (
  select s.id, r.student_id is not null has_rec, r.fetched_at, coalesce(r.fail_reason, '') fail,
         (coalesce(l.app_share_code, '') <> '' or l.app_user_id is not null) linked
    from public.students s
    left join public.student_links l on l.student_id = s.id
    left join public.app_records r on r.student_id = s.id
   where not s.archived and public._deep_active(s.id)
), n as (
  select count(*) all_n,
         count(*) filter (where linked and has_rec and fail = '' and (fetched_at is null or fetched_at < (select at0 from t))) left_n,
         count(*) filter (where linked and has_rec and fail = '' and fetched_at >= (select at0 from t)) done_n,
         count(*) filter (where linked and not has_rec) norec_n,
         count(*) filter (where linked and has_rec and fail <> '') fail_n,
         count(*) filter (where not coalesce(linked, false)) nolink_n
    from act
), g as (
  select 5 gap                                    -- 받기 예약 5분마다(169 _app_sync_schedule · 바꾸지 않음)
)
select '1 다시 가져올 차례로 표시한 학생(아직 다시 안 받음)' as what, (select left_n from n)::text || '명' as ok
union all select '2 이미 다시 받은 학생(처음 실행 뒤)', (select done_n from n)::text || '명'
union all select '3 수강 중 학생 전체', (select all_n from n)::text || '명'
union all select '4 표시 안 함 — 앱 연결 없음 · 받은 기록 없음(이미 맨 앞 차례) · 실패해서 쉬는 중',
                 (select nolink_n from n)::text || '명 · ' || (select norec_n from n)::text || '명 · ' || (select fail_n from n)::text || '명'
union all select '5 받기 예약 · 한 번에 받는 인원', (select sched from t) || ' · ' || (select cap from t)::text || '명'
union all select '6 예상 완료 시간(다른 지금 반 학생 차례와 나눠 쓰면 조금 더 걸림)',
                 (select ceil((select left_n from n)::numeric / (select cap from t))::int * (select gap from g))::text || '분쯤 · '
                 || to_char((now() + make_interval(mins => ceil((select left_n from n)::numeric / (select cap from t))::int * (select gap from g))) at time zone 'Asia/Seoul', 'MM-DD HH24:MI')
                 || ' 무렵(한국 시간 · 새벽 1 ~ 6시는 받기를 쉬어 그만큼 늦어짐)'
union all select '7 처음 실행한 시각(한국 시간)', to_char((select at0 from t) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI');
