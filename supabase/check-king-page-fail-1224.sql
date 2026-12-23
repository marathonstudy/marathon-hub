/* ============================================================
   check-king-page-fail-1224 — 12/19 주 새 방식(v6) 다시 판정 결과 · 이름 없이 숫자만
   migration-203 실행 뒤 · 코치룸 「다시 판정」 진행이 그 반 끝난 뒤 실행
   1 반마다 페이지 종류 수 · D 비율 · 판정 실패 페이지 · 새 판정(v6) 학생 수 — D 가 일부만이면 정상 → king-page-redo-rest-1224.sql
   2 반마다 AI 비용(12/24 이후) · 부른 수 · 실패 · 판정 실패 페이지가 있던 답 수
   3 최근 AI 답 모양 5개(학생 정보 없음 · 이름표 수 · 사진 칸 모양)
   4 다시 판정 차례 · 다시 확인 전 칸(보류 그대로)
   ============================================================ */

/* 1 페이지 종류(학생마다 한 번 · 지문장악 줄 기준 — 두 상 줄은 같은 페이지 목록) */
select e.class_name as 반,
       count(*) filter (where coalesce((e.cand ->> 'v')::int, 0) >= 6) as v6_학생,
       count(*) as 근거_학생,
       coalesce(sum((e.cand -> 'kc' ->> 'a')::int), 0) as a_지문장악,
       coalesce(sum((e.cand -> 'kc' ->> 'b')::int), 0) as b_오답정리,
       coalesce(sum((e.cand -> 'kc' ->> 'c')::int), 0) as c_풀이만,
       coalesce(sum((e.cand -> 'kc' ->> 'd')::int), 0) as d_빈_판별불가,
       coalesce(sum((e.cand -> 'kc' ->> 'f')::int), 0) as 판정실패,
       round(100.0 * coalesce(sum((e.cand -> 'kc' ->> 'd')::int), 0)
             / nullif(coalesce(sum((e.cand -> 'kc' ->> 'a')::int + (e.cand -> 'kc' ->> 'b')::int + (e.cand -> 'kc' ->> 'c')::int + (e.cand -> 'kc' ->> 'd')::int), 0), 0), 1) as d_비율_퍼센트
  from public.king_evidence e
 where e.lesson_day = date '2026-12-19' and e.kind = 'text' and coalesce((e.cand ->> 'v')::int, 0) >= 6
 group by e.class_name
 order by e.class_name;

/* 2 비용 · 부른 수 */
select r.class_name as 반, count(*) as ai_부름, count(*) filter (where not r.ok) as 실패,
       count(*) filter (where r.err like '판정 실패 페이지%') as 판정실패_있던_답,
       round(sum(r.cost)::numeric, 4) as 비용_달러, sum(r.in_tok) as 입력_토큰, sum(r.out_tok) as 출력_토큰
  from public.king_ai_runs r
 where r.sat = date '2026-12-19' and r.at >= timestamptz '2026-12-24 00:00+09' and r.kind in ('thumb', 'pdf', 'big')
 group by rollup (r.class_name)
 order by r.class_name nulls last;

/* 3 최근 AI 답 모양(학생 정보 없음) */
select r.class_name as 반, r.kind, r.imgs as 사진, r.ok, r.err,
       r.raw ->> 'labels' as 이름표,
       jsonb_array_length(case when jsonb_typeof(r.raw -> 'ans' -> 'photos') = 'array' then r.raw -> 'ans' -> 'photos' else '[]'::jsonb end) as 답_사진칸,
       left(coalesce((r.raw -> 'ans' -> 'photos' -> 0)::text, (r.raw -> 'ans')::text, ''), 200) as 첫_사진_답
  from public.king_ai_runs r
 where r.sat = date '2026-12-19' and r.raw is not null
 order by r.at desc
 limit 5;

/* 4 차례 · 보류 */
select '다시 판정 차례(반 · 누가 · 끝)' as what, coalesce(string_agg(class_name || ' · ' || asked_by || ' · ' || (done_at is not null)::text, ' / ' order by class_name), '') as v
  from public.king_redo where sat = date '2026-12-19'
union all select '다시 확인 전 칸(발송 보류)', count(*)::text from public.king_weeks where lesson_day = date '2026-12-19' and report and recheck is not null;
