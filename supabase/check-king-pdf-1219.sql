-- ============================================================
--  check-king-pdf-1219.sql — 주간 우수자 12/14 ~ 18 주(토 12/19) PDF 포함 다시 판정 전후 비교 · 읽기만 · 반 · 상 이름과 숫자만(학생 이름 없음)
--  순서
--   1) migration-195 실행 → 그때 결과가 king_snap_pdf_1219 에 남음(처음 한 번만)
--   2) 함수 sub-view · king-pick 다시 배포
--   3) 코치룸 「오늘」 온라인 탭 → 🏆 이번 주 우수자 보고서 → 「📄 이번 주 PDF …」 줄의 [PDF 쪽 만들고 다시 판정](원장 · 이 창을 닫지 말 것 · 몇 분)
--      승인된 줄 · 축하 문자 보낸 줄은 바뀌지 않음(king_report_save)
--   4) 이 SQL 실행
--  칸: 반 · 상 · 상태(지금) · 1순위 바뀜 · 후보 · 예비 중 바뀐 수 · PDF 제출 후보 수(지금) · 다시 계산 시각
--  맨 아래 한 줄: 그 주 PDF 수 · 쪽 그림 만든 PDF · 못 연 PDF · 쪽 줄 수 · 뺀 쪽(인쇄만 · 빈 쪽)
-- ============================================================
select k.class_name as "반",
       case k.kind when 'wrong' then '오답정리왕' when 'text' then '지문장악왕' else k.kind end as "상",
       k.status as "상태",
       case when k.status in ('picked', 'skip') then '승인됨 — 그대로'
            when s.class_name is null then '비교할 예전 결과 없음'
            when coalesce(k.candidates -> 0 ->> 'sid', '') is distinct from s.top_sid then '바뀜'
            else '같음' end as "1순위",
       (select count(*) from jsonb_array_elements_text(coalesce((select jsonb_agg(c ->> 'sid') from jsonb_array_elements(coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)) c), '[]'::jsonb)) x
         where not (coalesce(s.sids, '[]'::jsonb) ? x)) as "후보 바뀐 수",
       (select count(*) from jsonb_array_elements(coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)) c where (c ->> 'pdf') = 'true') as "PDF 제출 후보",
       to_char(k.calc_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') as "다시 계산 시각"
  from public.king_weeks k
  left join public.king_snap_pdf_1219 s on s.class_name = k.class_name and s.kind = k.kind
 where k.lesson_day = date '2026-12-19' and k.report
union all
select '(전체 PDF)', 'PDF ' || count(*) filter (where f.kind = 'pdf') || '개',
       '쪽 만듦 ' || count(*) filter (where f.kind = 'pdf' and f.pg_state = 'ok'),
       '못 연 PDF ' || count(*) filter (where f.kind = 'pdf' and (f.pg_state = 'fail' or (f.pg_state = '' and f.pg_tries >= 3))),
       count(*) filter (where f.kind = 'page'),
       coalesce(sum((f.pg_n ->> 'print')::int) filter (where f.kind = 'pdf'), 0) + coalesce(sum((f.pg_n ->> 'empty')::int) filter (where f.kind = 'pdf'), 0),
       '쪽 줄 · 뺀 쪽 수'
  from public.sub_files f
 where f.sub_day between date '2026-12-14' and date '2026-12-18' and f.kind in ('pdf', 'page')
 order by 1, 2;
