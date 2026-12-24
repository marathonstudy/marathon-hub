-- ============================================================
--  check-app-sync-1224.sql — 앱 기록 받기 확인 (migration-205 · 20261224d 뒤) · 읽기만 · 숫자만(이름 · 번호 없음)
--  Supabase SQL Editor 에 붙여 넣고 실행 · 결과 표 한 개
--   1 · 2  지금 반 학생 수 · 그중 1시간 넘게 못 받은 학생
--   3 · 4  지금 반 24시간 · 48시간 넘게 못 받은 학생(경고 문자가 세는 숫자)
--   5      끝난 반 학생 수(지금 반이 아닌 학생 · 결산 전용 포함)
--   6      끝난 반 다음 차례(next_try)가 지난 학생 수
--   7      끝난 반 2일 넘게 밀린 학생 수(마지막 받기 + 하루 · 결산 전용은 7일 보다 2일 넘게)
--   8      끝난 반 가장 오래 받은 날(가장 오래 밀린 날)
--   9      끝난 반 다음 차례 지난 학생 중 가장 오래된 다음 차례
--   10     지난 1시간 회차마다 끝난 반 몫으로 앞에 넣은 학생 수(합 · 205 app_sync_due_log old_pick)
--   11     지난 24시간 끝난 반 학생 중 받은 학생 수
--   12     오늘 보낸 경고 문자(종류 · 몇 개)
-- ============================================================
with c as (
  select * from public._app_sync_cand(now())
), o as (
  select public._app_sync_old(now()) j
), lg as (
  select coalesce(sum((info ->> 'old_pick')::int), 0) n from public.app_sync_due_log where at > now() - interval '1 hour' and info ? 'old_pick'
), al as (
  select coalesce(string_agg(kind || ' ' || n, ' · ' order by kind), '') v
    from (select kind, count(*) n from public.app_sync_alert where (at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date group by kind) z
)
select '1 지금 반 학생 수' as what, (select count(*) from c where cur)::text as v
union all select '2 지금 반 1시간 넘게 못 받음', (select count(*) from c where cur and (fetched_at is null or fetched_at <= now() - interval '1 hour'))::text
union all select '3 지금 반 24시간 넘게 못 받음', (select count(*) from c where cur and (fetched_at is null or fetched_at <= now() - interval '24 hours'))::text
union all select '4 지금 반 48시간 넘게 못 받음', (select count(*) from c where cur and (fetched_at is null or fetched_at <= now() - interval '48 hours'))::text
union all select '5 끝난 반 학생 수', (select j ->> 'old' from o)
union all select '6 끝난 반 다음 차례 지난 학생 수', (select j ->> 'old_due' from o)
union all select '7 끝난 반 2일 넘게 밀린 학생 수', (select j ->> 'old_late' from o)
union all select '8 끝난 반 가장 오래 받은 날', coalesce((select j ->> 'old_oldest' from o), '')
union all select '9 끝난 반 가장 오래된 다음 차례', coalesce((select to_char(min(next_try) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') from c where not cur and next_try <= now()), '')
union all select '10 지난 1시간 끝난 반 몫으로 앞에 넣은 수', (select n from lg)::text
union all select '11 지난 24시간 받은 끝난 반 학생 수', (select count(*) from c where not cur and fetched_at > now() - interval '24 hours')::text
union all select '12 오늘 경고 문자', (select v from al);
