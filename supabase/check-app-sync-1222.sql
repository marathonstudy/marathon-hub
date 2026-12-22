-- ============================================================
--  check-app-sync-1222.sql — 앱 기록 받기 확인 (migration-193 · 20261222h 뒤) · 읽기만 · 숫자만(이름 · 번호 없음)
--  Supabase SQL Editor 에 붙여 넣고 실행 · 결과 표 한 개
--   1 · 2  24시간 · 48시간 넘게 못 받은 학생(종강만 남은 학생 빼고)
--   3 · 4  546(WORKER_RESOURCE_LIMIT) 개수 — 함수 응답 기록(net._http_response · pg_net 은 보통 6시간만 남김)
--   5 · 6  학생당 평균 받은 KB — 기록 받기(cron) 1시간 · 24시간(193 함수가 남기는 kb · kbPer)
--   7 · 8  회차당 시간(초) — 기록 받기(cron) · 곁일(side) 지난 1시간 평균
--   9 · 10 지난 1시간 회차 수 · 받은 학생 수(기록 받기)
--   11     한 바퀴 걸리는 시간 추정(분) — 대상 학생 수 ÷ 지난 1시간 받은 학생 수 × 60
--   12~15  ⑧ 앱에서 지금 반을 듣는데 코치룸 반 이름으로는 「지금 반」이 아닌 학생 — 그중 결산 전용 · 최종본 멈춤 · 다음 차례 표시 없음(NULL)
-- ============================================================
with c as (
  select * from public._app_sync_cand(now()) where not ye
), runs as (
  select at, kind, summary from public.app_sync_runs where at > now() - interval '24 hours'
), dz as (
  select s.id, coalesce(s.yearend_only, false) ye, r.next_try, r.fetched_at,
         public._online_sync_frozen(s.id) fz,
         exists (select 1 from public._app_cur_classes((now() at time zone 'Asia/Seoul')::date) k
                  where public._cn_key(k.cn) = public._cn_key(s.class_name)
                     or exists (select 1 from public.class_members m where m.student_id = s.id and public._cn_key(m.class_name) = public._cn_key(k.cn))) hubcur
    from public.students s join public.app_records r on r.student_id = s.id
   where not s.archived and public._app_cls_open(r.cls, (now() at time zone 'Asia/Seoul')::date)
), r1 as (
  select * from runs where at > now() - interval '1 hour'
), resp as (
  select
    (select count(*) from net._http_response x where x.created > now() - interval '24 hours' and x.status_code = 546) n546,
    (select count(*) from net._http_response x where x.created > now() - interval '1 hour' and x.status_code = 546) n546h
)
select 1 as no, '24시간 넘게 못 받은 학생' as what, (select count(*) from c where fetched_at is null or fetched_at <= now() - interval '24 hours')::text as v
union all select 2, '48시간 넘게 못 받은 학생', (select count(*) from c where fetched_at is null or fetched_at <= now() - interval '48 hours')::text
union all select 3, '546 개수 — 지난 24시간(pg_net 이 남긴 만큼 · 보통 6시간)', coalesce((select n546::text from resp), '-1')
union all select 4, '546 개수 — 지난 1시간', coalesce((select n546h::text from resp), '-1')
union all select 5, '학생당 평균 받은 KB — 1시간', coalesce((select round(sum(coalesce((summary ->> 'kb')::numeric, 0)) / nullif(sum(coalesce((summary ->> 'win')::int, 0) + coalesce((summary ->> 'full')::int, 0)), 0), 1)::text from r1 where kind = 'cron'), '-')
union all select 6, '학생당 평균 받은 KB — 24시간', coalesce((select round(sum(coalesce((summary ->> 'kb')::numeric, 0)) / nullif(sum(coalesce((summary ->> 'win')::int, 0) + coalesce((summary ->> 'full')::int, 0)), 0), 1)::text from runs where kind = 'cron'), '-')
union all select 7, '회차당 시간(초) — 기록 받기 1시간', coalesce((select round(avg((summary ->> 'ms')::numeric) / 1000, 1)::text from r1 where kind = 'cron' and summary ? 'ms'), '-')
union all select 8, '회차당 시간(초) — 곁일 1시간', coalesce((select round(avg((summary ->> 'ms')::numeric) / 1000, 1)::text from r1 where kind = 'side' and summary ? 'ms'), '-')
union all select 9, '기록 받기 회차 수 — 1시간', (select count(*) from r1 where kind = 'cron')::text
union all select 10, '받은 학생 수 — 1시간(최근만 · 처음부터)', coalesce((select sum(coalesce((summary ->> 'win')::int, 0))::text || ' · ' || sum(coalesce((summary ->> 'full')::int, 0))::text from r1 where kind = 'cron'), '0 · 0')
union all select 11, '한 바퀴 걸리는 시간 추정(분)', coalesce((select round((select count(*) from c) * 60.0 / nullif(sum(coalesce((summary ->> 'saved')::int, 0)), 0))::text from r1 where kind = 'cron'), '-')
union all select 12, '⑧ 앱 지금 반인데 코치룸 반으로는 지금 반 아님(24시간 넘게 못 받음)', (select count(*) from dz where not hubcur and (fetched_at is null or fetched_at <= now() - interval '24 hours'))::text
union all select 13, '⑧ └ 그중 결산 전용(7일 간격이던 학생)', (select count(*) from dz where not hubcur and ye and (fetched_at is null or fetched_at <= now() - interval '24 hours'))::text
union all select 14, '⑧ └ 그중 최종본 멈춤(freeze)', (select count(*) from dz where not hubcur and fz and (fetched_at is null or fetched_at <= now() - interval '24 hours'))::text
union all select 15, '⑧ 다음 차례 표시 없음(NULL) 학생 — 193 뒤에는 곧 받음', (select count(*) from public.app_records r join public.students s on s.id = r.student_id where not s.archived and r.next_try is null)::text
union all select 16, '194 · 중간에 죽은 회차 — 6시간(시작 표시 cron_start 수 − 그 뒤 끝 기록 cron 수)', coalesce((select (count(*) filter (where kind = 'cron_start') - count(*) filter (where kind = 'cron' and at >= (select min(x.at) from runs x where x.kind = 'cron_start' and x.at > now() - interval '6 hours')))::text from runs where at > now() - interval '6 hours'), '-')
union all select 17, '194 · 뽑혔는데 2번 넘게 못 끝낸 학생(sync_try ≥ 2)', (select count(*) from public.app_records r where coalesce((to_jsonb(r) ->> 'sync_try')::int, 0) >= 2)::text
union all select 18, '194 · 저장본 1MB 넘는 학생(압축 크기)', (select count(*) from public.app_records r where pg_column_size(r.data) > 1048576)::text
union all select 19, '194 · 지금 반 · 온라인 진행 중인데 6시간 넘게 못 받은 학생', (select count(*) from public._app_sync_cand(now()) x where x.cur and (x.fetched_at is null or x.fetched_at < now() - interval '6 hours'))::text
union all select 20, '196 · 옛 기록 「month」에 멈춘 학생(전체 · 그중 지금 반)', (select count(*)::text || ' · ' || count(*) filter (where exists (select 1 from public._app_sync_cand(now()) x where x.id = r.student_id and x.cur))::text
                     from public.app_records r join public.students s on s.id = r.student_id where not s.archived and r.old_status = 'month' and r.old_at is null)
union all select 21, '196 · 옛 기록 저장 실패로 쉬는 학생(old_err 「저장」)', (select count(*) from public.app_records r where r.old_at is null and r.old_err like '저장%')::text
union all select 22, '196 · 옛 기록 6시간 안에 끝난 학생(ok · empty)', (select count(*) from public.app_records r where r.old_at > now() - interval '6 hours')::text
union all select 23, '196 · 곁일 1시간 — 옛 기록 저장 실패 · 남김(left) 합', coalesce((select sum(coalesce((summary -> 'old' ->> 'saveErr')::int, 0))::text || ' · ' || sum(coalesce((summary -> 'old' ->> 'left')::int, 0))::text from r1 where kind = 'side'), '0 · 0')
union all select 24, '196 · 미리보기 남은 사진', (select count(*) from public.sub_files where status = 'wait' and kind = 'image')::text
union all select 25, '196 · 미리보기 1시간에 만든 수 · 회차 평균 응답(ms)', coalesce((select sum(coalesce((summary ->> 'made')::int, 0))::text || ' · ' || coalesce(round(avg((summary ->> 'avg')::numeric))::text, '-') from r1 where kind = 'thumb'), '0 · -')
union all select 26, '196 · 미리보기 속도 줄임 — 6시간 횟수 · 지금 배수', (select count(*) from runs where kind = 'thumb_slow' and at > now() - interval '6 hours')::text || ' · ' || coalesce((public.thumb_speed_get() ->> 'factor'), '-')
union all select 27, '196 · 미리보기 설정(낮 · 밤 장수 · 밤 시각)', coalesce((select (value ->> 'day_cap') || ' · ' || (value ->> 'night_cap') || ' · ' || (value ->> 'night_from') || '~' || (value ->> 'night_to') || '시' from public.app_settings where key = 'thumb_speed'), '-')
union all select 28, '197 · 546 시각(한국) → 그 앞 150초 안에 시작한 예약 [죽은 회차 함수:일@단계]', coalesce(public._fn546_guess(24), '-')
union all select 29, '197 · 24시간 죽은 회차(끝 기록 없이 3분 넘음) — 함수:일@단계 × 수', coalesce((select string_agg(k || ' × ' || n, ' · ' order by n desc) from (
                     select fn || ':' || regexp_replace(job, '\d+$', '') || '@' || regexp_replace(stage, '\s.*$', '') k, count(*) n from public.fn_runs
                      where done_at is null and at > now() - interval '24 hours' and at < now() - interval '3 minutes' group by 1) z), '없음')
union all select 30, '197 · 6시간 학생 1명당 KB — 앱 응답(창 · 처음 · 영역 채우기) / 저장본 읽기 / 저장 보내기', coalesce((select
                     round(avg((summary ->> 'kbPer')::numeric), 1)::text || ' = 창 ' || coalesce(round(avg((summary ->> 'kbWin')::numeric) filter (where (summary ->> 'win')::int > 0), 1)::text, '-')
                     || ' · 처음 ' || coalesce(round(avg((summary ->> 'kbFull')::numeric) filter (where (summary ->> 'full')::int > 0), 1)::text, '-')
                     || ' · 영역 ' || coalesce(round(avg((summary ->> 'kbParts')::numeric), 1)::text, '-')
                     || ' / 읽기 ' || coalesce(round(avg((summary ->> 'prevKb')::numeric) filter (where (summary ->> 'win')::int > 0), 1)::text, '-')
                     || ' / 저장 ' || coalesce(round(avg((summary ->> 'saveKb')::numeric), 1)::text, '-')
                     from runs where kind = 'cron' and at > now() - interval '6 hours' and summary ? 'kbWin'), '-')
union all select 31, '197 · 6시간 앱이 범위를 무시한 학생(wide) / 창 학생 · 범위 안만 반영(light) · 칸별 KB(달력 · 강의 · 과제 · 나머지)', coalesce((select
                     sum((summary ->> 'wide')::int)::text || ' / ' || sum((summary ->> 'win')::int)::text || ' · ' || sum((summary ->> 'light')::int)::text
                     || ' · ' || coalesce(round(avg((summary -> 'partKb' ->> 'cal')::numeric), 1)::text, '-') || ' · ' || coalesce(round(avg((summary -> 'partKb' ->> 'lec')::numeric), 1)::text, '-')
                     || ' · ' || coalesce(round(avg((summary -> 'partKb' ->> 'hw')::numeric), 1)::text, '-') || ' · ' || coalesce(round(avg((summary -> 'partKb' ->> 'other')::numeric), 1)::text, '-')
                     from runs where kind = 'cron' and at > now() - interval '6 hours' and summary ? 'wide'), '-')
union all select 32, '197 · 6시간 바뀐 게 없어 저장 건너뜀 / 저장', coalesce((select sum((summary ->> 'same')::int)::text || ' / ' || sum((summary ->> 'saved')::int)::text
                     from runs where kind = 'cron' and at > now() - interval '6 hours' and summary ? 'same'), '-')
order by no;
