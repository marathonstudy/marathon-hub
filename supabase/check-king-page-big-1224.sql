/* ============================================================
   check-king-page-big-1224 — 12/19 주 v7(큰 사진) 다시 판정 결과 · 이름 없이 숫자만
   migration-204 실행 뒤 · 그 반 다시 판정이 끝난 뒤(4 의 끝 = true) 실행
   1 반마다 페이지 종류 A · B · C · D 빈 페이지 · D 판별 불가 · 판정 실패 · D 비율(빈 + 판별 불가)
   2 반마다 한 명당 비용 · 한 명당 보낸 크기(kb) · 판별 불가 다시 보기(zoom) 수 · 실패
   3 최근 AI 답 모양 5개(학생 정보 없음)
   4 다시 판정 차례 · 다시 확인 전 칸(보류 그대로)
   ============================================================ */

/* 1 페이지 종류(학생마다 한 번 · 지문장악 줄 기준 — 두 상 줄은 같은 페이지 목록) */
select e.class_name as 반, count(*) as v7_학생,
       coalesce(sum((e.cand -> 'kc' ->> 'a')::int), 0) as a_지문장악,
       coalesce(sum((e.cand -> 'kc' ->> 'b')::int), 0) as b_오답정리,
       coalesce(sum((e.cand -> 'kc' ->> 'c')::int), 0) as c_풀이만,
       coalesce(sum((e.cand -> 'kc' ->> 'd')::int), 0) as d_빈페이지,
       coalesce(sum((e.cand -> 'kc' ->> 'u')::int), 0) as d_판별불가,
       coalesce(sum((e.cand -> 'kc' ->> 'f')::int), 0) as 판정실패,
       round(100.0 * coalesce(sum((e.cand -> 'kc' ->> 'd')::int + coalesce((e.cand -> 'kc' ->> 'u')::int, 0)), 0)
             / nullif(coalesce(sum((e.cand -> 'kc' ->> 'a')::int + (e.cand -> 'kc' ->> 'b')::int + (e.cand -> 'kc' ->> 'c')::int + (e.cand -> 'kc' ->> 'd')::int + coalesce((e.cand -> 'kc' ->> 'u')::int, 0)), 0), 0), 1) as d_비율_퍼센트
  from public.king_evidence e
 where e.lesson_day = date '2026-12-19' and e.kind = 'text' and coalesce((e.cand ->> 'v')::int, 0) >= 7
 group by e.class_name
 order by e.class_name;

/* 2 한 명당 비용 · 크기(그 반을 v7 로 다시 판정하라고 한 뒤의 기록만) */
select r.class_name as 반,
       count(distinct r.student_id) filter (where r.kind in ('thumb', 'pdf')) as 판정_학생,
       count(*) filter (where r.kind = 'zoom') as 판별불가_다시보기,
       count(*) filter (where not r.ok) as 실패,
       round(sum(r.cost)::numeric, 4) as 비용_달러,
       round(sum(r.cost)::numeric / nullif(count(distinct r.student_id) filter (where r.kind in ('thumb', 'pdf')), 0), 5) as 한명당_달러,
       round(sum(r.kb)::numeric / nullif(count(distinct r.student_id) filter (where r.kind in ('thumb', 'pdf')), 0)) as 한명당_kb,
       round(avg(r.in_tok) filter (where r.kind in ('thumb', 'pdf'))) as 판정1번_입력토큰
  from public.king_ai_runs r
  join public.king_redo q on q.sat = r.sat and q.class_name = r.class_name and q.asked_by in ('migration-204', 'redo-rest-1224c')
 where r.sat = date '2026-12-19' and r.at >= q.asked_at and r.kind in ('thumb', 'pdf', 'big', 'zoom')
 group by r.class_name
 order by r.class_name;

/* 3 최근 AI 답 모양(학생 정보 없음) */
select r.class_name as 반, r.kind, r.imgs as 사진, r.kb, r.ok, r.err,
       r.raw ->> 'labels' as 이름표,
       left(coalesce((r.raw -> 'ans' -> 'photos' -> 0)::text, (r.raw -> 'ans')::text, ''), 200) as 첫_사진_답
  from public.king_ai_runs r
 where r.sat = date '2026-12-19' and r.raw is not null
 order by r.at desc
 limit 5;

/* 4 차례 · 보류 */
select '다시 판정 차례(반 · 누가 · 끝)' as what, coalesce(string_agg(class_name || ' · ' || asked_by || ' · ' || (done_at is not null)::text, ' / ' order by class_name), '') as v
  from public.king_redo where sat = date '2026-12-19'
union all select '다시 확인 전 칸(발송 보류)', count(*)::text from public.king_weeks where lesson_day = date '2026-12-19' and report and recheck is not null;
