-- migration-215 — 풀이 시간 옛 기록 한 번 다시 받기 (20261225f · 214 다음에 실행 · 두 번 실행해도 안전)
--
-- 왜: 정밀 분석 「새로운 소식」 평균 풀이 시간이 「—」. 앱은 풀이 시간을 분 칸(solvingTimeMinutes) + 초 칸(solvingTimeSeconds · 0 ~ 59)으로
--     나눠 저장하는데(총 = 분 × 60 + 초), 동기화(app-sync · app-report)는 초 칸이 있으면 초 칸만 저장(12분 34초 → 34초) →
--     화면은 1분 미만을 빼므로 거의 모든 과제가 「기록 없음」. 함수는 고침(secOf · 분 × 60 + 초).
--     지금 기록(data)은 다음 자동 받기(지금 반 30분 ~ 1시간 · 끝난 반 하루)에 새 값으로 바뀜.
--     수강 시작 전 옛 기록(app_records.old)은 「한 번만 받는」 방식이라 이 SQL 로 한 번 다시 받게 표시.
-- 방법: 185 와 똑같음 — app_records 의 받은 달(old_month) · 끝 표시(old_at) · 연속 실패(old_fails)를 비우고 old_rush = 지금
--   → 기존 5분 예약(app-sync runOldMonths)이 이 학생들을 앞에 두고 1월부터 한 달씩 다시 받음 · 달마다 다 받은 뒤 그 달만 바꿔 끼움
--     (아직 안 받은 달은 예전 것 그대로 → 다시 받는 동안 옛 기록이 사라지지 않음) · 실패하면 그 달은 기존 기록 그대로
--   · 앱 서버 몰림 방지 · 시간 한도는 기존 그대로 · 학생 기록 · 달별 기록은 지우지 않음 · 문자 · 알림톡 없음 · 앱(Replit) 그대로
-- 대상: 지금 수강 중(_deep_active) · 앱 학생 번호 있음 · 옛 기록 기간이 있음(지금 기록이 2026-01-01 뒤에 시작)
-- 두 번 실행: 처음 실행한 시각을 app_settings 'app_oldredo_215' 에 한 번만 적고, 그 뒤 이미 표시한 학생은 다시 처음부터 하지 않음
-- 순서: 함수 app-sync · app-report 다시 배포 → 이 SQL

/* 1. 처음 실행한 시각 — 한 번만 */
insert into public.app_settings (key, value)
values ('app_oldredo_215', jsonb_build_object('at', now(), 'why', '풀이 시간(분 × 60 + 초)으로 옛 기록 다시 받기 — 한 번'))
on conflict (key) do nothing;

/* 2. 표시 — 185 · 116 finish_old_redo 와 같은 칸만 바꿈 */
with t as (select (value ->> 'at')::timestamptz at0 from public.app_settings where key = 'app_oldredo_215')
update public.app_records r
   set old_at = null, old_month = null, old_fails = 0, old_status = '', old_err = '', old_rush = now()
  from public.students s
  join public.student_links l on l.student_id = s.id and l.app_user_id is not null, t
 where r.student_id = s.id
   and not s.archived
   and public._deep_active(s.id)
   and coalesce(public._data_first(r.data), s.start_on) > date '2026-01-01'
   and (r.old_rush is null or r.old_rush < t.at0);

/* 3. 확인 표 — 숫자만 */
with t as (select (select (value ->> 'at')::timestamptz from public.app_settings where key = 'app_oldredo_215') at0),
a as (
  select r.old_rush, r.old_at from public.students s join public.app_records r on r.student_id = s.id
   where not s.archived and public._deep_active(s.id)
)
select 1 as no, '옛 기록 다시 받을 학생(아직)' as what, count(*) filter (where old_rush >= (select at0 from t) and (old_at is null or old_at < (select at0 from t)))::int as v from a
union all select 2, '옛 기록 다시 받은 학생(끝)', count(*) filter (where old_rush >= (select at0 from t) and old_at >= (select at0 from t))::int from a
union all select 3, '수강 중 학생(앱 기록 있음)', count(*)::int from a
order by no;
