/* ============================================================
   check-solve-time-1225.sql — 풀이 시간 저장 확인 (20261225f · 함수 app-sync 다시 배포 · migration-215 뒤)
   숫자만(학생 이름 · 코드 없음) · 읽기만 · SQL Editor 에서 통째로 실행
   좋아지면: ③ 「1분 미만」은 줄고 「1분 이상」은 늘어남(지금 기록은 다음 자동 받기 뒤 · 옛 기록은 215 다시 받기 뒤)
   ============================================================ */

/* ① 학생 수 — 지금 기록 · 옛 기록에 풀이 시간(sec)이 하나라도 있는 학생 */
select 1 as no, '지금 기록에 풀이 시간이 있는 학생' as what,
       count(*) filter (where exists (select 1 from jsonb_array_elements(case when jsonb_typeof(r.data -> 'history') = 'array' then r.data -> 'history' else '[]'::jsonb end) h where (h ->> 'sec') ~ '^\d+(\.\d+)?$'))::int as v
  from public.app_records r join public.students s on s.id = r.student_id where not s.archived
union all select 2, '옛 기록에 풀이 시간이 있는 학생',
       count(*) filter (where exists (select 1 from jsonb_array_elements(case when jsonb_typeof(r.old -> 'history') = 'array' then r.old -> 'history' else '[]'::jsonb end) h where (h ->> 'sec') ~ '^\d+(\.\d+)?$'))::int
  from public.app_records r join public.students s on s.id = r.student_id where not s.archived
union all select 3, '앱 기록이 있는 학생(보관 안 됨)', count(*)::int from public.app_records r join public.students s on s.id = r.student_id where not s.archived
order by no;

/* ② 최근 2주 제출 과제 — 풀이 시간 있음 · 1분 미만(예전 버그 모양) · 1분 이상 (지금 기록) */
with h as (
  select (x ->> 'sec') sec from public.app_records r join public.students s on s.id = r.student_id
   cross join lateral jsonb_array_elements(case when jsonb_typeof(r.data -> 'history') = 'array' then r.data -> 'history' else '[]'::jsonb end) x
   where not s.archived and coalesce(x ->> 'submittedAt', '') >= to_char(now() - interval '14 days', 'YYYY-MM-DD')
)
select count(*)::int as 제출_과제, count(*) filter (where sec ~ '^\d+(\.\d+)?$')::int as 풀이시간_있음,
       count(*) filter (where sec ~ '^\d+(\.\d+)?$' and sec::numeric < 60)::int as 일분_미만,
       count(*) filter (where sec ~ '^\d+(\.\d+)?$' and sec::numeric >= 60)::int as 일분_이상
  from h;

/* ③ 옛 기록 다시 받기(215) 진행 */
with t as (select (select (value ->> 'at')::timestamptz from public.app_settings where key = 'app_oldredo_215') at0)
select count(*) filter (where r.old_rush >= (select at0 from t) and (r.old_at is null or r.old_at < (select at0 from t)))::int as 남음,
       count(*) filter (where r.old_rush >= (select at0 from t) and r.old_at >= (select at0 from t))::int as 끝
  from public.app_records r join public.students s on s.id = r.student_id where not s.archived;
