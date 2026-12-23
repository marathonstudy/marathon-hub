-- ============================================================
--  check-king-pdf-1219.sql — 주간 우수자 12/14 ~ 18 주(토 12/19) PDF 포함 · 큰 사진 다시 판정 전후 비교 · 읽기만 · 반 · 상 이름과 숫자만(학생 이름 없음)
--  순서 (20261223a · migration-200 뒤)
--   1) migration-195 를 실행했을 때 그 주 결과가 king_snap_pdf_1219 에 남아 있음(처음 한 번만 · 이미 있음)
--   2) migration-200 실행 → 함수 king-pick · king-card 다시 배포
--   3) 코치룸 「오늘」 온라인 탭 → 🏆 이번 주 우수자 보고서(12/19 주) → [PDF 포함 다시 판정](원장)
--      서버가 2분마다 한 반씩(창을 닫아도 계속) · PDF 는 앱에서 받아 문서 그대로 · 1차 앞 5명은 큰 사진으로 다시
--      승인된 줄 · 축하 문자 보낸 줄은 바뀌지 않음(king_report_save) — 「1순위」 칸에 「승인됨 — 그대로」
--   4) 보고서의 「🔁 PDF 포함 다시 판정 n/n반 끝」이 되면 이 SQL 실행
--  칸: 반 · 상 · 상태(지금) · 1순위 바뀜 · 후보 · 예비 중 바뀐 수 · PDF 제출 후보 수(지금) · 다시 계산 시각
--  아래: (판정) 반마다 새 판정(v4) 학생 · PDF 그대로 본 학생 · 큰 사진 학생 · PDF 받기 실패 학생 / (비용) 그 주 AI 부른 수 · 쓴 돈 · PDF 1개 평균 · 큰 사진 1명 평균
--        (PDF) 그 주 PDF 수 · 쪽 그림 만든 PDF(선택 기능) · 다시 판정 진행
-- ============================================================
select k.class_name as "반",
       case k.kind when 'wrong' then '오답정리왕' when 'text' then '지문장악왕' else k.kind end as "상",
       k.status as "상태",
       case when k.status in ('picked', 'skip') or coalesce(k.sms_n, 0) > 0 then '승인됨 — 그대로'
            when s.class_name is null then '비교할 예전 결과 없음'
            when coalesce(k.candidates -> 0 ->> 'sid', '') is distinct from s.top_sid then '바뀜'
            else '같음' end as "1순위",
       (select count(*) from jsonb_array_elements_text(coalesce((select jsonb_agg(c ->> 'sid') from jsonb_array_elements(coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)) c), '[]'::jsonb)) x
         where not (coalesce(s.sids, '[]'::jsonb) ? x))::text as "후보 바뀐 수",
       (select count(*) from jsonb_array_elements(coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)) c where (c ->> 'pdf') = 'true')::text as "PDF 제출 후보",
       to_char(k.calc_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') as "다시 계산 시각"
  from public.king_weeks k
  left join public.king_snap_pdf_1219 s on s.class_name = k.class_name and s.kind = k.kind
 where k.lesson_day = date '2026-12-19' and k.report
union all
select a.class_name, '(판정)',
       '새 판정 ' || count(*) filter (where (a.result -> 'r' ->> 'v') = '4') || '명',
       'PDF 그대로 ' || count(*) filter (where coalesce((a.result -> 'r' -> 'pdfInfo' ->> 'n')::int, 0) > 0) || '명',
       '큰 사진 ' || count(*) filter (where (a.result -> 'r' ->> 'big') = 'true') || '명',
       'PDF 받기 실패 ' || count(*) filter (where jsonb_array_length(coalesce(a.result -> 'r' -> 'pdfErr', '[]'::jsonb)) > 0) || '명',
       '실패 ' || count(*) filter (where (a.result ->> 'fail') = 'true') || ' · 다시 볼 것 ' || count(*) filter (where (a.result ->> 'stale') = 'true')
  from public.king_ai_cache a
 where a.lesson_day = date '2026-12-19'
 group by a.class_name
union all
select '(비용)', 'AI ' || count(*) || '번',
       '쓴 돈 $' || round(coalesce(sum(cost), 0), 4),
       '미리보기 ' || count(*) filter (where kind = 'thumb') || ' · PDF 포함 ' || count(*) filter (where kind = 'pdf') || ' · 큰 사진 ' || count(*) filter (where kind = 'big'),
       'PDF 받기 실패 ' || count(*) filter (where kind = 'pdf_get') || ' · 앞쪽만 ' || count(*) filter (where cut),
       'PDF 1개 평균 $' || coalesce(round((avg(cost) filter (where kind = 'pdf' and ok) - coalesce(avg(cost) filter (where kind = 'thumb' and ok), 0)) / nullif(avg(nullif(docs, 0)) filter (where kind = 'pdf' and ok), 0), 5)::text, '–'),
       '큰 사진 1명 평균 $' || coalesce(round(avg(cost) filter (where kind = 'big' and ok), 5)::text, '–')
  from public.king_ai_runs where sat = date '2026-12-19'
union all
select '(PDF)', 'PDF ' || count(*) filter (where f.kind = 'pdf') || '개',
       '쪽 그림(선택) ' || count(*) filter (where f.kind = 'pdf' and f.pg_state = 'ok'),
       '쪽 줄 ' || count(*) filter (where f.kind = 'page'),
       '다시 판정 ' || (select count(*) filter (where done_at is not null) || '/' || count(*) || '반 끝' from public.king_redo where sat = date '2026-12-19'),
       '', ''
  from public.sub_files f
 where f.sub_day between date '2026-12-14' and date '2026-12-18' and f.kind in ('pdf', 'page')
 order by 1, 2;
