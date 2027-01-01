/* ============================================================
   migration-265 — 덤 반(체험반 · 조건달성형 반) 규칙으로 옛 기록 한 번 다시 받기 (20270101f · 264 다음 · 다시 실행해도 안전)

   왜: 함수 app-sync 가 학생이 들어 있는 앱 반을 모두 합칠 때, 체험반(「[체험마라톤 …]」 · 2028년까지 열림)과
       조건달성형 반(앱 openType completion — 약점 정복 · 문법 서랍장 특강 같은 반)이 날마다 「안 낸 날」(none) 칸을 만들어
       1월 반 학생의 12/28 ~ 31 이 ✕ · 「이번 주 과제 0/4일」이 되었다.
       20270101f 함수부터 덤 반은 「낸 날」 칸 · 제출 기록 · 강의만 합치고 「안 낸 날」 칸 · 숙제 수 · 「지금 반」 후보에서 뺀다(app-sync auxCls 한 곳).
   이 SQL 이 하는 일: 옛 기록(수강 시작 전 달 · app_records.old)은 「한 번만 받는」 방식이라 예전 칸이 남는다 →
       덤 반 + 정규 반을 같이 가진 학생만 185 와 같은 표시(받은 달 · 끝 표시 · 연속 실패 비움 · old_rush = 지금)
       → 5분 예약(runOldMonths)이 1월부터 한 달씩 다시 받아 그 달만 바꿔 끼움(아직 안 받은 달은 예전 것 그대로 · 실패하면 그대로).
   지금 기록(app_records.data)은 이 SQL 이 아니라 새 함수가 알아서 다시 받음(ax 표시가 없는 대상 학생만 수강 시작일부터 한 번 · 저장본과 합침).
   순서: ① 함수 app-sync 배포 → ② 이 SQL. 배포 전에 실행하면 아무것도 표시하지 않음(확인 1번 false · 배포 뒤 다시 실행).
   지우는 문장 없음 · 주간 배지(hw_weeks) · 도전 과제 · 기프티콘 · 학생 · 앱 기록 원본 · 사진은 건드리지 않음 · 문자 · 알림톡 없음.
   되돌리기: 표시만 한 것이라 되돌릴 것 없음(다시 받은 옛 기록은 예전 함수로 다시 받으면 예전 모양).
   ============================================================ */

/* ---------- 1. 처음 표시한 시각 — 새 함수가 한 번이라도 저장한 뒤에만(ax) · 한 번만 ---------- */
insert into public.app_settings (key, value)
select 'app_oldredo_265', jsonb_build_object('at', now(), 'why', '덤 반(체험 · 조건달성형) 「안 낸 날」 칸 빼기 — 옛 기록 한 번 다시 받기')
 where exists (select 1 from public.app_records r where r.data ? 'ax')
on conflict (key) do nothing;

/* ---------- 2. 표시 — 덤 반 + 정규 반(정지 아닌 반)을 같이 가진 지금 수강 중 학생 · 앱 학생 번호 있음 · 옛 기록 기간 있음 ---------- */
with t as (select (value ->> 'at')::timestamptz at0 from public.app_settings where key = 'app_oldredo_265'),
tg as (
  select r.student_id
    from public.app_records r
    join public.students s on s.id = r.student_id
    join public.student_links l on l.student_id = s.id and l.app_user_id is not null
   where not s.archived
     and public._deep_active(s.id)
     and coalesce(public._data_first(r.data), s.start_on) > date '2026-01-01'
     and jsonb_typeof(r.data -> 'classes') = 'array'
     and exists (select 1 from jsonb_array_elements(r.data -> 'classes') c
                  where jsonb_typeof(c) = 'object' and coalesce(c ->> 'sus', '') not in ('1', 'true')
                    and (coalesce(c ->> 'title', c ->> 'classTitle', '') ~ '체험' or lower(coalesce(c ->> 'openType', '')) = 'completion'))
     and exists (select 1 from jsonb_array_elements(r.data -> 'classes') c
                  where jsonb_typeof(c) = 'object' and coalesce(c ->> 'sus', '') not in ('1', 'true')
                    and not (coalesce(c ->> 'title', c ->> 'classTitle', '') ~ '체험' or lower(coalesce(c ->> 'openType', '')) = 'completion'))
)
update public.app_records r
   set old_at = null, old_month = null, old_fails = 0, old_status = '', old_err = '', old_rush = now()
  from tg, t
 where r.student_id = tg.student_id
   and (r.old_rush is null or r.old_rush < t.at0);                                  -- 이번에 이미 표시한 학생은 그대로(받는 중인 학생이 1월로 되돌아가지 않게)

-- ============================================================
--  확인 — 1 ~ 3 은 모두 true · 4 ~ 6 은 숫자(명)
-- ============================================================
with t as (select (value ->> 'at')::timestamptz at0 from public.app_settings where key = 'app_oldredo_265'),
aux as (
  select r.student_id, r.data, r.old_rush, r.old_at
    from public.app_records r
    join public.students s on s.id = r.student_id
    join public.student_links l on l.student_id = s.id and l.app_user_id is not null
   where not s.archived and public._deep_active(s.id)
     and jsonb_typeof(r.data -> 'classes') = 'array'
     and exists (select 1 from jsonb_array_elements(r.data -> 'classes') c
                  where jsonb_typeof(c) = 'object' and coalesce(c ->> 'sus', '') not in ('1', 'true')
                    and (coalesce(c ->> 'title', c ->> 'classTitle', '') ~ '체험' or lower(coalesce(c ->> 'openType', '')) = 'completion'))
     and exists (select 1 from jsonb_array_elements(r.data -> 'classes') c
                  where jsonb_typeof(c) = 'object' and coalesce(c ->> 'sus', '') not in ('1', 'true')
                    and not (coalesce(c ->> 'title', c ->> 'classTitle', '') ~ '체험' or lower(coalesce(c ->> 'openType', '')) = 'completion'))
     and coalesce(public._data_first(r.data), s.start_on) > date '2026-01-01'
)
select '1 함수 app-sync 새 판 배포됨(덤 반 규칙 표시 ax 로 저장된 기록이 있음)' as what, (exists (select 1 from public.app_records r where r.data ? 'ax'))::text as ok
union all select '2 옛 기록 다시 받기 표시 시각 있음(app_oldredo_265)', (exists (select 1 from t))::text
union all select '3 대상 학생 모두 다시 받을 차례로 표시됨(표시 시각 뒤 old_rush)',
                 (exists (select 1 from t) and not exists (select 1 from aux, t where aux.old_rush is null or aux.old_rush < t.at0))::text
union all select '4 대상 학생 — 덤 반 + 정규 반 · 수강 중 · 앱 번호 · 옛 기록 기간 있음(명)', (select count(*) from aux)::text
union all select '5 그중 옛 기록 다시 받기 끝난 학생(명 · 5분 예약이 한 달씩 받음)', (select count(*) from aux, t where aux.old_at >= t.at0)::text
union all select '6 지금 기록이 아직 예전 규칙인 학생(명 · 다음 5분 예약에서 수강 시작일부터 한 번 다시 받음)', (select count(*) from aux where not (aux.data ? 'ax'))::text;
