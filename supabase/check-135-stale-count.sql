-- ============================================================
--  check-135-stale-count.sql — 읽기만 (아무것도 바꾸지 않음) · migration-135 를 먼저 실행한 뒤
--  온라인 학생 중 러닝노트 지문 목록에 「기록 다시 받는 중」이 나오는 학생 수 · 이유별 (최근 62일 · 어제까지)
--  이름 · 번호는 나오지 않는다 — 숫자만
--    nohist  — 앱 날짜 칸(강 번호 있음)은 있는데 그 강의 과제 기록이 없음      → 다시 받으면 채워질 수 있음
--    notitle — 기록은 있는데 제목이 빔(예전에 받아 둔 기록)                     → 다시 받으면 채워질 수 있음
--    fewer   — 앱이 알려 준 숙제 수(hwTotal)보다 기록이 적음                    → 다시 받으면 채워질 수 있음
--    nocal   — 평일인데 그 학생 앱 기록에 그날 칸 자체가 없음(첫 기록 뒤 · 어제까지) → 다시 받아도 그대로(앱이 안 줌) — 화면 글자만 숨김
--    (nocal 은 대략 값 — 반 달력의 주말 숙제 · 앱 반 기간은 안 봄)
-- ============================================================
with today as (select (now() at time zone 'Asia/Seoul')::date d),
on_students as (
  select s.id, r.data
    from public.students s
    join public.app_records r on r.student_id = s.id and r.data is not null
   where not s.archived
     and (exists (select 1 from public.classes c where c.name = s.class_name and c.kind = 'online')
       or exists (select 1 from public.class_members m join public.classes c on c.name = m.class_name where m.student_id = s.id and c.kind = 'online'))
),
k as (
  select o.id, public._note_stale_kinds(o.data, (select d from today)) k,
         (select count(*) from generate_series(
             greatest((select d from today) - 62,
                      coalesce((select min((c ->> 'date')::date) from jsonb_array_elements(case when jsonb_typeof(o.data -> 'calendar') = 'array' then o.data -> 'calendar' else '[]'::jsonb end) c
                                 where c ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$'), (select d from today))),
             (select d from today) - 1, interval '1 day') g
           where extract(isodow from g) < 6
             and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(o.data -> 'calendar') = 'array' then o.data -> 'calendar' else '[]'::jsonb end) c
                              where c ->> 'date' = to_char(g, 'YYYY-MM-DD'))) nocal
    from on_students o
)
select '온라인 학생(기록 있음)' as what, count(*)::text as n from k
union all select '「기록 다시 받는 중」이 하나라도 나오는 학생', count(*) filter (where (k ->> 'nohist')::int + (k ->> 'notitle')::int + (k ->> 'fewer')::int + nocal > 0)::text from k
union all select ' ㄴ nohist 강 기록 없음 — 학생 수 · 줄 수', count(*) filter (where (k ->> 'nohist')::int > 0) || ' · ' || coalesce(sum((k ->> 'nohist')::int), 0) from k
union all select ' ㄴ notitle 제목 빈 예전 기록 — 학생 수 · 줄 수', count(*) filter (where (k ->> 'notitle')::int > 0) || ' · ' || coalesce(sum((k ->> 'notitle')::int), 0) from k
union all select ' ㄴ fewer 숙제 수보다 기록 적음 — 학생 수 · 날 수', count(*) filter (where (k ->> 'fewer')::int > 0) || ' · ' || coalesce(sum((k ->> 'fewer')::int), 0) from k
union all select ' ㄴ nocal 그날 앱 칸 없음(다시 받아도 그대로) — 학생 수 · 날 수', count(*) filter (where nocal > 0) || ' · ' || coalesce(sum(nocal), 0) from k;

-- 문자 · 알림톡 문구 틀(코치룸에 저장된 sms_templates)에 예전 번호 · 서명이 남아 있는지 — 제목만 (고치지 않음)
--   여기 나오는 틀이 카카오 승인 알림톡 템플릿이면 「템플릿 재승인 필요」 · 일반 문자 틀이면 코치룸 문구 틀에서 직접 고치면 됨
select title as "예전 번호 · 서명이 든 문구 틀"
  from public.sms_templates
 where body ~ '7200.?9055|01072009055|김종현 ?T ?드림|김종현 ?T';
