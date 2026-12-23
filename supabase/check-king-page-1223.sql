/* ============================================================
   check-king-page-1223 — 12/14 ~ 18 주(토 12/19) 새 판정(v5 · 페이지마다 A/B/C/D) 확인 · 이름 없이 숫자만
   migration-202 실행 뒤 · 다시 판정 차례가 끝난 뒤(코치룸 「다시 판정」 진행이 끝나면) 실행
   1 반 · 상별 페이지 종류 수(A 지문 장악 · B 오답정리 · C 풀이만 · D 빈 페이지 · 판별 불가) · 새 판정(v5) 학생 수
   2 승인 칸마다 승인 학생의 근거 페이지 종류 · 새 판정 conf · 근거 페이지 이름(「12/18 사진 2」) · 다시 확인 전 여부
   3 새 판정과 승인이 어긋난 칸 수(승인 학생의 새 판정 conf 가 yes 가 아님)
   4 다시 판정 차례 · 선생님이 고친 페이지 수 · 바꾸기 수
   ============================================================ */

/* 1 반 · 상별 페이지 종류 수 */
select e.class_name as 반, case e.kind when 'text' then '지문장악왕' else '오답정리왕' end as 상,
       count(*) as 근거_학생, count(*) filter (where coalesce((e.cand ->> 'v')::int, 0) >= 5) as 새판정_학생,
       count(*) filter (where e.conf = 'yes') as 그상_확인,
       coalesce(sum((e.cand -> 'kc' ->> 'a')::int), 0) as a_지문장악,
       coalesce(sum((e.cand -> 'kc' ->> 'b')::int), 0) as b_오답정리,
       coalesce(sum((e.cand -> 'kc' ->> 'c')::int), 0) as c_풀이만,
       coalesce(sum((e.cand -> 'kc' ->> 'd')::int), 0) as d_빈_판별불가
  from public.king_evidence e
 where e.lesson_day = date '2026-12-19'
 group by e.class_name, e.kind
 order by e.class_name, e.kind desc;

/* 2 승인 학생 근거 페이지 종류(이름 없이) */
select k.class_name as 반, case k.kind when 'text' then '지문장악왕' else '오답정리왕' end as 상, k.status as 상태,
       coalesce((e.cand ->> 'v')::int, 0) as 판정판,
       coalesce(e.conf, '근거 없음') as 새판정_conf,
       coalesce((select string_agg(distinct p ->> 'k', ',') from jsonb_array_elements(case when jsonb_typeof(e.cand -> 'pages') = 'array' then e.cand -> 'pages' else '[]'::jsonb end) p
                  where p ->> 'f' = e.cand ->> 'fid' or (e.cand ->> 'fid' is null and p ->> 'k' = k.kind)), '') as 근거페이지_종류,
       coalesce(e.cand ->> 'evd', '') as 근거페이지,
       coalesce(e.cand -> 'kc', '{}'::jsonb)::text as 종류수,
       (k.recheck is not null) as 다시확인_전,
       public._king_photo(k.pick_ev) as 고정본_사진
  from public.king_weeks k
  left join public.king_evidence e on e.class_name = k.class_name and e.lesson_day = k.lesson_day and e.kind = k.kind and e.student_id = k.picked
 where k.lesson_day = date '2026-12-19' and k.report and k.status = 'picked'
 order by k.class_name, k.kind desc;

/* 3 새 판정과 승인이 어긋난 칸 수 */
select count(*) filter (where coalesce((e.cand ->> 'v')::int, 0) >= 5 and e.conf is distinct from 'yes') as 어긋난_칸,
       count(*) filter (where coalesce((e.cand ->> 'v')::int, 0) >= 5) as 새판정_끝난_승인칸,
       count(*) filter (where e.student_id is null or coalesce((e.cand ->> 'v')::int, 0) < 5) as 아직_새판정_전_승인칸,
       count(*) as 승인칸
  from public.king_weeks k
  left join public.king_evidence e on e.class_name = k.class_name and e.lesson_day = k.lesson_day and e.kind = k.kind and e.student_id = k.picked
 where k.lesson_day = date '2026-12-19' and k.report and k.status = 'picked';

/* 4 다시 판정 차례 · 고친 페이지 · 바꾸기 · 비용 */
select '다시 판정 차례 남은 반' as what, count(*)::text as n from public.king_redo where sat = date '2026-12-19' and done_at is null
union all select '다시 판정 끝난 반', count(*)::text from public.king_redo where sat = date '2026-12-19' and done_at is not null
union all select '다시 확인 전 칸(발송 보류)', count(*)::text from public.king_weeks where lesson_day = date '2026-12-19' and report and recheck is not null
union all select '선생님이 고친 페이지', count(*)::text from public.king_page_fix where lesson_day = date '2026-12-19'
union all select '바꾸기', count(*)::text from public.king_swaps w join public.king_weeks k on k.id = w.week_id where k.lesson_day = date '2026-12-19'
union all select '판정 기억 v5 학생', count(*)::text from public.king_ai_cache where lesson_day = date '2026-12-19' and coalesce(result -> 'r' ->> 'v', '') = '5'
union all select 'AI 비용(12/24 이후 · 달러)', coalesce(round(sum(cost)::numeric, 4), 0)::text from public.king_ai_cache where lesson_day = date '2026-12-19' and at >= timestamptz '2026-12-24 00:00+09';
