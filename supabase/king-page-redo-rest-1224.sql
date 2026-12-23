/* ============================================================
   king-page-redo-rest-1224 — 12/19 주 나머지 반 다시 판정(새 방식 v6)
   migration-203 이 먼저 한 반만 다시 판정 → check-king-page-fail-1224.sql 로 그 반 D 비율 · 판정 실패가 정상인지 본 뒤에 실행
   이번 주 6칸 발송 보류(recheck)는 그대로 · 근거 표 · 학생 원본은 지우지 않음 · 두 번 실행해도 됨
   ============================================================ */
update public.king_ai_cache c set result = c.result || '{"stale": true}'::jsonb
 where c.lesson_day = date '2026-12-19' and coalesce(c.result -> 'r' ->> 'v', '') <> '6'
   and not exists (select 1 from public.king_redo r where r.sat = date '2026-12-19' and r.class_name = c.class_name and r.asked_by in ('migration-203', 'redo-rest-1224'));
insert into public.king_redo as r (sat, class_name, asked_at, asked_by, steps, lock_until, done_at, last, mode)
select distinct date '2026-12-19', k.class_name, now(), 'redo-rest-1224', 0, null::timestamptz, null::timestamptz, '{}'::jsonb, 'judge'
  from public.king_weeks k
 where k.lesson_day = date '2026-12-19' and k.report
   and not exists (select 1 from public.king_redo x where x.sat = date '2026-12-19' and x.class_name = k.class_name and x.asked_by in ('migration-203', 'redo-rest-1224'))
on conflict (sat, class_name) do update set asked_at = now(), asked_by = 'redo-rest-1224', steps = 0, lock_until = null, done_at = null, last = '{}'::jsonb, mode = 'judge';
select class_name as 반, asked_by as 누가, done_at is not null as 끝 from public.king_redo where sat = date '2026-12-19' order by class_name;
