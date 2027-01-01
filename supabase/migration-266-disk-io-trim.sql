/* ============================================================
   migration-266 — 디스크 I/O 줄이기: 저장된 앱 기록의 먼 미래 빈 칸 빼기 · 예약 작업 실행 기록(cron.job_run_details) 정리 (20270101g · 265 다음 · 다시 실행해도 안전)

   왜: Supabase 디스크 I/O 예산이 거의 바닥(Micro · DB 약 564MB · 캐시 적중률 약 67%).
     ① app_records — 앱이 반 종료일(체험 · 조건달성형 반은 2028-10-31)까지 날마다 「안 낸 날」(none) 칸을 줘서 학생마다
        합친 달력(data.calendar) · 반별 달력(data.cals) · 가벼운 기록(lite)에 2년 가까운 빈 칸이 저장됨 → 5분 예약이 읽을 때마다 큰 기록을 읽음
        함수 app-sync(20270101g)부터 저장할 때 오늘 + 62일 뒤 none 칸은 뺌 · 이 SQL 은 이미 저장된 것을 같은 규칙으로 한 번 줄임
        (낸 칸 · 62일 안 칸은 그대로 — 이번 달 · 다음 달 「남은 숙제」 · 주말 어휘 칸이 앞으로 올 강 번호를 읽음)
     ② cron.job_run_details — 예약 작업이 돌 때마다 한 줄씩 쌓이는데 지우는 곳이 없었음(1분마다 도는 작업만 하루 수천 줄)
        → 3일 지난 줄 지움 + 매일 새벽 한 번 지우는 예약(cron-log-clean)
   순서: 함수 app-sync 배포 뒤에 실행(배포 전이면 ①은 다음 받기 때 다시 커짐 — 해는 없음).
   지우는 것: 먼 미래 「안 낸 날」 칸(앱이 다시 주면 62일 안에 들어올 때 다시 생김) · 3일 지난 예약 실행 기록. 학생 · 제출 기록 · 사진 · 주간 배지 · 도전 과제 · 기프티콘은 안 건드림 · 문자 · 알림톡 없음.
   되돌리기: 필요 없음(빠진 칸은 앱에서 다시 받으면 생김) · 예약을 멈추려면 select cron.unschedule('cron-log-clean');
   실행 뒤(따로 한 줄씩 · 트랜잭션 밖): vacuum (analyze) public.app_records;  — 지운 자리를 다시 씀(표 파일 크기는 그대로 · 더 안 커짐)
   ============================================================ */

/* ---------- ① 먼 미래 빈 칸 빼기 — 규칙 한 곳(app-sync trimFut 과 같음: 날짜 > 오늘(한국) + 62일 이고 onTime · late 가 아닌 칸) ---------- */
create or replace function public._cal_trim_fut(a jsonb, lim text)
returns jsonb language sql immutable as $$
  select case when jsonb_typeof(a) <> 'array' then a
              else coalesce((select jsonb_agg(c order by i) from jsonb_array_elements(a) with ordinality x(c, i)
                              where not (coalesce(c ->> 'date', '') > lim and coalesce(c ->> 'status', '') not in ('onTime', 'late'))), '[]'::jsonb) end;
$$;
create or replace function public._rec_trim_fut(d jsonb, lim text)
returns jsonb language sql immutable as $$
  select case when jsonb_typeof(d) <> 'object' then d
              else d
                || case when jsonb_typeof(d -> 'calendar') = 'array' then jsonb_build_object('calendar', public._cal_trim_fut(d -> 'calendar', lim)) else '{}'::jsonb end
                || case when jsonb_typeof(d -> 'cals') = 'array' then jsonb_build_object('cals',
                     (select coalesce(jsonb_agg(case when jsonb_typeof(x) = 'object' and jsonb_typeof(x -> 'cal') = 'array'
                                                     then x || jsonb_build_object('cal', public._cal_trim_fut(x -> 'cal', lim)) else x end order by i), '[]'::jsonb)
                        from jsonb_array_elements(d -> 'cals') with ordinality y(x, i))) else '{}'::jsonb end end;
$$;
revoke all on function public._cal_trim_fut(jsonb, text) from public, anon, authenticated;
revoke all on function public._rec_trim_fut(jsonb, text) from public, anon, authenticated;

/* 줄이기 전 크기(확인 줄 비교용) — 한 번만 적음 */
insert into public.app_settings (key, value)
select 'io_trim_266', jsonb_build_object('at', now(),
         'before_kb', (select coalesce(sum(pg_column_size(data) + coalesce(pg_column_size(lite), 0)), 0) / 1024 from public.app_records),
         'table_mb', pg_total_relation_size('public.app_records') / 1048576)
on conflict (key) do nothing;

with l as (select to_char((now() at time zone 'Asia/Seoul')::date + 62, 'YYYY-MM-DD') lim)
update public.app_records r
   set data = public._rec_trim_fut(r.data, l.lim),
       lite = public._rec_trim_fut(r.lite, l.lim)
  from l
 where (r.data is not null and r.data is distinct from public._rec_trim_fut(r.data, l.lim))
    or (r.lite is not null and r.lite is distinct from public._rec_trim_fut(r.lite, l.lim));
-- updated_at · fetched_at 은 그대로(학생 기록이 바뀐 것이 아님 · 동기화 차례 그대로)

/* ---------- ② 예약 작업 실행 기록 — 3일 지난 줄 지움 + 매일 한 번 ---------- */
do $$
begin
  if to_regclass('cron.job_run_details') is not null then
    execute 'delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval ''3 days''';
  end if;
end $$;
create or replace function public._cron_old_n()
returns bigint language plpgsql stable security definer set search_path = public as $$
declare n bigint := 0;
begin
  if to_regclass('cron.job_run_details') is not null then
    execute 'select count(*) from cron.job_run_details where coalesce(end_time, start_time) < now() - interval ''3 days''' into n;
  end if;
  return n;
end $$;
revoke all on function public._cron_old_n() from public, anon, authenticated;
select cron.schedule('cron-log-clean', '40 19 * * *', $job$
  delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '3 days';
$job$);                                                                              -- 매일 한국 시간 새벽 4:40

-- ============================================================
--  확인 — 1 ~ 3 은 true · 4 ~ 6 은 숫자
-- ============================================================
with l as (select to_char((now() at time zone 'Asia/Seoul')::date + 62, 'YYYY-MM-DD') lim),
s as (select value v from public.app_settings where key = 'io_trim_266')
select '1 저장된 앱 기록에 먼 미래(오늘 + 62일 뒤) 빈 칸 없음' as what,
       (not exists (select 1 from public.app_records r, l where r.data is distinct from public._rec_trim_fut(r.data, l.lim) or r.lite is distinct from public._rec_trim_fut(r.lite, l.lim)))::text as ok
union all select '2 예약 실행 기록 정리 예약(cron-log-clean) 있음', (exists (select 1 from cron.job where jobname = 'cron-log-clean'))::text
union all select '3 3일 지난 예약 실행 기록 없음', (public._cron_old_n() = 0)::text
union all select '4 앱 기록 크기 — 줄이기 전 → 지금(KB · data + lite)',
                 coalesce((select v ->> 'before_kb' from s), '?') || ' → ' || ((select coalesce(sum(pg_column_size(data) + coalesce(pg_column_size(lite), 0)), 0) / 1024 from public.app_records))::text
union all select '5 app_records 표 크기(MB · vacuum 전에는 줄지 않음 — 지운 자리를 다음 저장이 다시 씀)', (pg_total_relation_size('public.app_records') / 1048576)::text
union all select '6 앱 기록 줄 수', (select count(*) from public.app_records)::text;
