-- ============================================================
--  check-king-flow-1224.sql — 우수자 발송 흐름 확인 (migration-206 · 20261224e 뒤) · 읽기만 · 학생 이름 · 번호 없음(반 이름 · 숫자만)
--  Supabase SQL Editor 에 붙여 넣고 실행 · 3주 안의 주 · 반마다 한 줄
--   주          선정 토요일
--   class       반
--   검수        조교 검수 완료 칸 수 / 칸 수(오답정리왕 · 지문장악왕 · 이번 주 없음 포함)
--   검수 완료    두 칸 모두 끝났는지
--   시험 문자    ok(원장 시험 번호로 나감) · wait(곧 나감) · card(카드 기다림) · busy(보내는 중) · fail(실패 — [발송하기]로) · none(사진 있는 수상자 없음)
--   자동 발송 예정  한국 시각(자동 스위치가 꺼져 있으면 빈칸 → [발송하기]로만)
--   보류        [보류] 중인지
--   발송하기     [발송하기]를 누른 시각(한국)
--   보냄        보낸 수상자 수 / 사진 있는 수상자 수
-- ============================================================
with w as (
  select distinct k.lesson_day sat, k.class_name cls
    from public.king_weeks k
   where k.report and k.kind in ('wrong', 'text') and k.lesson_day >= (now() at time zone 'Asia/Seoul')::date - 21
), f as (
  select w.sat, w.cls, public._king_flow(w.sat, w.cls, now()) j from w
)
select f.sat as "주",
       f.cls as "class",
       (f.j ->> 'rev') || '/' || (f.j ->> 'n') as "검수",
       (f.j ->> 'ready') as "검수 완료",
       (f.j ->> 'test') as "시험 문자",
       coalesce(to_char((f.j ->> 'due')::timestamptz at time zone 'Asia/Seoul', 'MM/DD HH24:MI'), '') as "자동 발송 예정",
       (f.j ->> 'hold') as "보류",
       coalesce(to_char((f.j ->> 'go_at')::timestamptz at time zone 'Asia/Seoul', 'MM/DD HH24:MI'), '') as "발송하기",
       (f.j ->> 'done') || '/' || (f.j ->> 'photo') as "보냄"
  from f
 order by f.sat desc, f.cls;
