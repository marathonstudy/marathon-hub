/* ============================================================
   check-io-20270101 — 디스크 I/O 점검(읽기만 · 아무것도 바꾸지 않음 · 학생 이름 · 번호 안 나옴)
   SQL 편집기에서 묶음(①~⑥)을 하나씩 실행해 결과 표를 보면 됨
   ============================================================ */

-- ① 가장 큰 표 15개(표 + 색인 + TOAST · MB)
select n.nspname || '.' || c.relname as 표, pg_total_relation_size(c.oid) / 1048576 as 전체_mb,
       pg_relation_size(c.oid) / 1048576 as 본표_mb, coalesce(pg_total_relation_size(c.reltoastrelid), 0) / 1048576 as toast_mb,
       c.reltuples::bigint as 줄수_어림
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where c.relkind = 'r' and n.nspname not in ('pg_catalog', 'information_schema')
 order by pg_total_relation_size(c.oid) desc limit 15;

-- ② 표마다 읽기 · 쓰기 · 죽은 줄(디스크에서 읽은 블록 = heap_blks_read · 캐시에서 = heap_blks_hit)
select s.schemaname || '.' || s.relname as 표, io.heap_blks_read + coalesce(io.toast_blks_read, 0) as 디스크_읽기_블록,
       io.heap_blks_hit + coalesce(io.toast_blks_hit, 0) as 캐시_읽기_블록,
       s.n_tup_ins as 넣기, s.n_tup_upd as 고치기, s.n_tup_del as 지우기, s.n_dead_tup as 죽은줄, s.last_autovacuum as 마지막_자동청소
  from pg_stat_user_tables s join pg_statio_user_tables io on io.relid = s.relid
 order by io.heap_blks_read + coalesce(io.toast_blks_read, 0) desc limit 15;

-- ③ 가장 많이 디스크를 읽은 문장 15개(pg_stat_statements · 문장 앞 120자만)
select left(regexp_replace(query, '\s+', ' ', 'g'), 120) as 문장, calls as 횟수, shared_blks_read as 디스크_읽기_블록,
       shared_blks_hit as 캐시_읽기_블록, shared_blks_written + shared_blks_dirtied as 쓰기_블록, round(total_exec_time::numeric / 1000) as 총초
  from extensions.pg_stat_statements
 order by shared_blks_read desc limit 15;

-- ④ 예약 작업 — 최근 하루 도는 횟수 · 평균 시간 · 실행 기록 표에 쌓인 줄
select j.jobname as 작업, j.schedule as 주기, count(d.*) as 하루_횟수,
       round(avg(extract(epoch from d.end_time - d.start_time))::numeric, 2) as 평균초,
       (select count(*) from cron.job_run_details x where x.jobid = j.jobid) as 쌓인_기록줄
  from cron.job j left join cron.job_run_details d on d.jobid = j.jobid and d.start_time > now() - interval '1 day'
 group by j.jobid, j.jobname, j.schedule order by 하루_횟수 desc;

-- ⑤ 앱 기록(app_records) — 학생당 크기 · 먼 미래(오늘 + 62일 뒤) 빈 칸 수 · 새 규칙 표시(ax) 붙은 학생 수
with l as (select to_char((now() at time zone 'Asia/Seoul')::date + 62, 'YYYY-MM-DD') lim)
select count(*) as 학생수,
       round(avg(pg_column_size(data)) / 1024.0, 1) as data_평균kb, round(max(pg_column_size(data)) / 1024.0, 1) as data_최대kb,
       round(avg(pg_column_size(lite)) / 1024.0, 1) as lite_평균kb, round(avg(pg_column_size(old)) / 1024.0, 1) as old_평균kb,
       sum((select count(*) from jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]' end) c
             where c ->> 'date' > l.lim and coalesce(c ->> 'status', '') not in ('onTime', 'late'))) as 먼미래_빈칸,
       count(*) filter (where r.data ? 'ax') as 새규칙_ax_학생수,
       max(r.fetched_at) at time zone 'Asia/Seoul' as 마지막_받은_시각
  from public.app_records r, l;

-- ⑥ 캐시 적중률(%) — 표 · 색인
select round(100.0 * sum(heap_blks_hit) / nullif(sum(heap_blks_hit) + sum(heap_blks_read), 0), 1) as 표_적중률,
       round(100.0 * sum(idx_blks_hit) / nullif(sum(idx_blks_hit) + sum(idx_blks_read), 0), 1) as 색인_적중률
  from pg_statio_user_tables;
