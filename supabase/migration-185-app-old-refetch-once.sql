-- migration-185 — 옛 기록(수강 시작 전 · app_records.old) 한 번 다시 받기 (184 다음에 실행)
--
-- 왜: 앱이 이제 학생 메시지 · 잘한 점 · 발전하고 싶은 점 · 쌤 피드백을 보냄. 184 로 지금 기록(data)은 다시 받았지만,
--     수강 시작 전 옛 기록은 「한 번만 받는」 방식이라 고치기 전 내용 그대로(이 4칸이 비어 있음).
-- 방법: 코치룸 완주증 화면의 [지금 다시 받기](116 finish_old_redo)와 똑같은 표시만 함 — 함수 · 코드 · 예약은 그대로.
--   · 표시 = app_records 의 받은 달(old_month) · 끝 표시(old_at) · 연속 실패(old_fails)를 비우고 old_rush = 지금
--     → 기존 5분 예약(app-sync runOldMonths · app_old_due2)이 이 학생들을 맨 앞에 두고 1월부터 한 달씩 다시 받음.
--   · 바꿔 끼우기: 달마다 새로 다 받은 뒤에 그 달(app_old_parts 한 줄)만 통째로 바꾸고 옛 기록(old)을 다시 합침(106 app_old_month_save).
--     아직 안 받은 달은 예전 것 그대로 → 다시 받는 동안 화면에서 옛 기록이 사라지지 않음.
--   · 실패하면(앱 응답 실패 · 열쇠 문제) 그 달은 바꾸지 않고 기존 기록 그대로 · 실패 쉼(10분 → 6시간)도 기존 규칙 그대로.
--   · 앱 서버 몰림 방지: 기존 제한 그대로 — 학생 1명 × 한 달씩 · 요청 사이 0.25초 · 분당 28회 · 함수 시간 안에서만(낮엔 평소 받기가 먼저).
--   · 학생 기록 · 달별 기록은 지우지 않음. 완주증 칭호 · 한마디 · 확정 · 공개도 건드리지 않음. 문자 · 알림톡 없음.
-- 대상: 지금 수강 중(183 _deep_active) · 앱 학생 번호(app_user_id) 있음 · 옛 기록 기간이 있음(지금 기록이 2026-01-01 뒤에 시작).
-- 두 번 실행해도 괜찮음: 처음 실행한 시각을 app_settings 'app_oldredo_185' 에 한 번만 적고,
--   그 뒤에 이미 표시한 학생(old_rush 가 그 시각 뒤)은 다시 처음부터 하지 않음(받는 중인 학생이 1월로 되돌아가지 않게).

/* 1. 처음 실행한 시각 — 한 번만 */
insert into public.app_settings (key, value)
values ('app_oldredo_185', jsonb_build_object('at', now(), 'why', '옛 기록에 앱 글 칸(메시지 · 잘한 점 · 발전하고 싶은 점 · 쌤 피드백) 채우기 — 한 번 다시 받기'))
on conflict (key) do nothing;

/* 2. 표시 — 116 finish_old_redo 와 같은 칸만 바꿈 */
with t as (select (value ->> 'at')::timestamptz at0 from public.app_settings where key = 'app_oldredo_185')
update public.app_records r
   set old_at = null, old_month = null, old_fails = 0, old_status = '', old_err = '', old_rush = now()
  from public.students s
  join public.student_links l on l.student_id = s.id and l.app_user_id is not null, t
 where r.student_id = s.id
   and not s.archived
   and public._deep_active(s.id)
   and coalesce(public._data_first(r.data), s.start_on) > date '2026-01-01'          -- 옛 기록 기간이 있는 학생만
   and (r.old_rush is null or r.old_rush < t.at0);                                   -- 이번에 이미 표시한 학생은 그대로

/* 3. 확인 표 — 숫자만 */
with t as (
  select (select (value ->> 'at')::timestamptz from public.app_settings where key = 'app_oldredo_185') at0
), act as (
  select s.id, l.app_user_id is not null has_uid, r.student_id is not null has_rec,
         coalesce(public._data_first(r.data), s.start_on) cut, r.old_rush, r.old_at, r.old_month, coalesce(r.old_fails, 0) fails
    from public.students s
    left join public.student_links l on l.student_id = s.id
    left join public.app_records r on r.student_id = s.id
   where not s.archived and public._deep_active(s.id)
), m as (
  select a.*,
         coalesce(a.old_rush >= (select at0 from t), false) marked,
         coalesce(a.old_rush >= (select at0 from t) and a.old_at >= (select at0 from t), false) done,
         /* 남은 달 수 = 받은 달 다음 달(없으면 1월) ~ 수강 시작 앞 달 */
         case when a.cut is null or a.cut <= date '2026-01-01' then 0
              else greatest(0, (extract(year from age(date_trunc('month', a.cut - 1), coalesce(a.old_month + interval '1 month', date '2026-01-01'))) * 12
                               + extract(month from age(date_trunc('month', a.cut - 1), coalesce(a.old_month + interval '1 month', date '2026-01-01'))))::int + 1) end left_m
    from act a
), n as (
  select count(*) all_n,
         count(*) filter (where marked and not done) wait_n,
         count(*) filter (where marked and done) done_n,
         count(*) filter (where marked and not done and fails > 0) fail_now,
         count(*) filter (where not coalesce(has_uid, false)) nouid_n,
         count(*) filter (where has_uid and not has_rec) norec_n,
         count(*) filter (where has_uid and has_rec and not coalesce(marked, false) and (cut is null or cut <= date '2026-01-01')) noold_n,
         coalesce(sum(left_m) filter (where marked and not done), 0) months_left
    from m
), cap as (
  /* 한 번 예약(5분)에 받은 달 수 — 최근 7일 기록 중 가장 많이 받은 값(받을 것이 쌓였을 때) · 없으면 15달로 셈(낮 기준 어림) */
  select greatest(15, coalesce((select max((x.summary -> 'old' ->> 'months')::int) from public.app_sync_runs x
                                  where x.kind = 'cron' and x.at > now() - interval '7 days' and coalesce(x.summary -> 'old' ->> 'months', '') ~ '^\d+$'), 0)) per_run
)
select '1 옛 기록 다시 받을 차례로 표시한 학생(아직 다 받지 않음)' as what, (select wait_n from n)::text || '명' as ok
union all select '2 이미 다시 받은 학생(처음 실행 뒤 마지막 달까지 받음)', (select done_n from n)::text || '명'
union all select '3 수강 중 학생 전체', (select all_n from n)::text || '명'
union all select '4 표시 안 함 — 앱 학생 번호 없음(옛 기록 받는 길 없음) · 앱 기록 줄 없음 · 옛 기록 기간 없음(1월부터 지금 반)',
                 (select nouid_n from n)::text || '명 · ' || (select norec_n from n)::text || '명 · ' || (select noold_n from n)::text || '명'
union all select '5 표시한 학생 중 지금 실패해서 쉬는 중(기존 기록 그대로 · 10분 ~ 6시간 뒤 다시)', (select fail_now from n)::text || '명'
union all select '6 남은 요청 수(학생 1명 × 한 달 = 1번)', (select months_left from n)::text || '번'
union all select '7 예상 완료 시간(5분마다 ' || (select per_run from cap)::text || '번 기준 · 새벽 1 ~ 6시는 더 많이 받아 빨라짐)',
                 (ceil((select months_left from n)::numeric / (select per_run from cap))::int * 5)::text || '분쯤 · '
                 || to_char((now() + make_interval(mins => ceil((select months_left from n)::numeric / (select per_run from cap))::int * 5)) at time zone 'Asia/Seoul', 'MM-DD HH24:MI')
                 || ' 무렵(한국 시간)'
union all select '8 처음 실행한 시각(한국 시간)', to_char((select at0 from t) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI');
