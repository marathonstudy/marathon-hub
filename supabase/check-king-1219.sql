-- ============================================================
--  check-king-1219.sql — 주간 우수자 12/14 ~ 18 주(토 12/19) 「다시 계산」 전후 비교 · 읽기만 · 반 · 상 이름과 숫자만(학생 이름 없음)
--  순서
--   1) migration-193 실행 → 그때 결과가 king_snap_1219 에 남음(처음 한 번만)
--   2) 앱 기록 받기가 따라잡을 때까지 기다림 — check-app-sync-1222.sql 1번(24시간 넘게 못 받은 학생)이 0 가까이 · 아래 「미반영」이 0
--   3) 코치룸 주간 우수자 → 12/19 주 각 반 [후보 다시 계산](원장) — 승인된 줄 · 축하 문자 보낸 줄은 바뀌지 않음(king_report_save)
--   4) 이 SQL 실행
--  칸: 반 · 상 · 상태(지금) · 1순위 바뀜 · 후보 · 예비 중 바뀐 수 · 기록 미반영(마지막 계산 때)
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
       coalesce((k.stale ->> 'n')::int, 0) as "기록 미반영",
       to_char(k.calc_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') as "다시 계산 시각"
  from public.king_weeks k
  left join public.king_snap_1219 s on s.class_name = k.class_name and s.kind = k.kind
 where k.lesson_day = date '2026-12-19' and k.report
 order by k.class_name, k.kind;
