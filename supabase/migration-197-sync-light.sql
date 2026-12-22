/* ============================================================
   migration-197 — 동기화 후속 2 (20261222l · 196 다음 · 다시 실행해도 안전)
   ① 회차 기록(fn_runs) — 함수 · 일(job) · 시작 · 지금 단계 · 끝 · 메모리(MB)
      app-sync(cron · side) · sub-view(미리보기 n1 · n2) 가 시작할 때 한 줄 · 단계마다 고침 · 끝나면 done_at
      끝 기록 없이 3분 넘은 줄 = 중간에 죽은 회차(546 WORKER_RESOURCE_LIMIT 등) → 어느 함수 · 어느 단계였는지
      3일 지나면 지움(시작할 때 가끔)
   ② 546 시각 → 그 앞 150초 안에 시작한 예약(함수 부르는 것) — _fn546_guess(시간) · 확인 SQL 28
   ③ 저장 — 바뀐 게 없으면 다시 쓰지 않음: 합친 기록(data) · 가벼운 기록(lite)이 저장본과 같으면 그 칸은 그대로(디스크에 새로 안 씀)
      받은 시각 · 다음 차례 · 실패 지우기는 그대로 고침 · 결과에 same(건너뛴 수)
   함수 app-sync · sub-view 다시 배포(먼저 배포해도 됨 — 197 전에는 기록만 조용히 건너뜀)
   ============================================================ */

/* ---------- ① 회차 기록 ---------- */
create table if not exists public.fn_runs (
  id        bigserial primary key,
  fn        text not null,
  job       text not null default '',
  at        timestamptz not null default now(),
  stage     text not null default 'start',
  stage_at  timestamptz not null default now(),
  done_at   timestamptz,
  mem_mb    integer,
  peak_mb   integer,
  info      jsonb not null default '{}'::jsonb
);
create index if not exists fn_runs_at on public.fn_runs (at);
alter table public.fn_runs enable row level security;
revoke all on public.fn_runs from public, anon, authenticated;

create or replace function public.fn_run_start(p_fn text, p_job text default '', p_mem integer default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare i bigint;
begin
  insert into public.fn_runs (fn, job, mem_mb, peak_mb)
  values (left(regexp_replace(coalesce(p_fn, ''), '[^a-z_-]', '', 'g'), 20), left(regexp_replace(coalesce(p_job, ''), '[^a-z0-9_-]', '', 'g'), 20),
          case when p_mem between 0 and 100000 then p_mem end, case when p_mem between 0 and 100000 then p_mem end)
  returning id into i;
  if i % 200 = 0 then delete from public.fn_runs where at < now() - interval '3 days'; end if;
  return i;
end;
$$;
revoke all on function public.fn_run_start(text, text, integer) from public, anon, authenticated;
grant execute on function public.fn_run_start(text, text, integer) to service_role;

create or replace function public.fn_run_stage(p_id bigint, p_stage text, p_mem integer default null)
returns void language sql security definer set search_path = public as $$
  update public.fn_runs set stage = left(coalesce(p_stage, ''), 40), stage_at = now(),
         mem_mb = case when p_mem between 0 and 100000 then p_mem else mem_mb end,
         peak_mb = greatest(peak_mb, case when p_mem between 0 and 100000 then p_mem end)
   where id = p_id and done_at is null;
$$;
revoke all on function public.fn_run_stage(bigint, text, integer) from public, anon, authenticated;
grant execute on function public.fn_run_stage(bigint, text, integer) to service_role;

create or replace function public.fn_run_done(p_id bigint, p_info jsonb default '{}'::jsonb, p_mem integer default null)
returns void language sql security definer set search_path = public as $$
  update public.fn_runs set done_at = now(), stage = 'done', stage_at = now(),
         info = case when jsonb_typeof(p_info) = 'object' then p_info else '{}'::jsonb end,
         mem_mb = case when p_mem between 0 and 100000 then p_mem else mem_mb end,
         peak_mb = greatest(peak_mb, case when p_mem between 0 and 100000 then p_mem end)
   where id = p_id;
$$;
revoke all on function public.fn_run_done(bigint, jsonb, integer) from public, anon, authenticated;
grant execute on function public.fn_run_done(bigint, jsonb, integer) to service_role;

/* ---------- ② 546 시각별 함수 추정 — 「한국 시각 → 그 앞 150초 안에 시작한 예약 · 끝 기록 없이 죽은 회차(함수 · 일 · 단계)」 ---------- */
create or replace function public._fn546_guess(p_hours integer default 24)
returns text language plpgsql stable security definer set search_path = public as $$
declare out text := ''; r record; jobs text; dead text;
begin
  if to_regclass('net._http_response') is null then return '-'; end if;
  for r in execute format('select created from net._http_response where status_code = 546 and created > now() - make_interval(hours => %s) order by created', greatest(1, least(coalesce(p_hours, 24), 168))) loop
    jobs := '';
    if to_regclass('cron.job_run_details') is not null then
      execute 'select coalesce(string_agg(distinct j.jobname, ''·''), '''') from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                where d.start_time between $1 - interval ''150 seconds'' and $1 and j.command ilike ''%functions/v1/%'''
        into jobs using r.created;
    end if;
    select coalesce(string_agg(distinct f.fn || case when f.job <> '' then ':' || f.job else '' end || '@' || f.stage, '·'), '')
      into dead from public.fn_runs f where f.done_at is null and f.at between r.created - interval '150 seconds' and r.created + interval '5 seconds';
    out := out || case when out = '' then '' else ' / ' end || to_char(r.created at time zone 'Asia/Seoul', 'MM-DD HH24:MI')
           || ' → ' || coalesce(nullif(jobs, ''), '?') || case when dead <> '' then ' [죽은 회차 ' || dead || ']' else '' end;
  end loop;
  return coalesce(nullif(out, ''), '없음');
end;
$$;
revoke all on function public._fn546_guess(integer) from public, anon, authenticated;

/* ---------- ③ 저장 — 194 와 같고 바뀐 게 없으면 data · lite 를 다시 쓰지 않음 ---------- */
create or replace function public.app_sync_save(p_results jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; sid uuid; okn int := 0; bad int := 0; same int := 0; why text; uf text; u bigint;
        ck text[]; wk text[]; gap interval; od jsonb; ol jsonb; nd jsonb; nl jsonb; had boolean;
begin
  select coalesce(array_agg(public._cn_key(c.cn)), '{}'), coalesce(array_agg(public._cn_key(c.cn)) filter (where c.wk), '{}')
    into ck, wk from public._app_cur_classes((now() at time zone 'Asia/Seoul')::date) c;
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) loop
    if coalesce(r ->> 'id', '') !~ '^[0-9a-f-]{36}$' then continue; end if;
    sid := (r ->> 'id')::uuid;
    if not exists (select 1 from public.students where id = sid) then continue; end if;
    uf := left(coalesce(r ->> 'user_fail', ''), 40);
    if coalesce((r ->> 'ok')::boolean, false) then
      gap := public._app_sync_gap(sid, ck, wk, case when jsonb_typeof(r -> 'data' -> 'classes') = 'array' then r -> 'data' -> 'classes' else '[]'::jsonb end);
      od := null; ol := null;
      select a.data, a.lite, true into od, ol, had from public.app_records a where a.student_id = sid;
      nd := public._app_hist_splice(r -> 'data', od);
      if od is not null then nd := public._parts_keep(nd, od); end if;
      nl := r -> 'lite';
      if od is not null and nd = od and (nl is null or nl = ol) then same := same + 1; end if;
      if coalesce(had, false) then
        update public.app_records a set
               data = case when nd is not distinct from a.data then a.data else nd end,
               lite = case when nl is null or nl is not distinct from a.lite then a.lite else nl end,
               fetched_at = now(), fail_reason = '', fail_at = null, fail_count = 0, next_try = now() + gap, sync_rush = null, sync_try = 0,
               updated_at = case when nd is not distinct from a.data then a.updated_at else now() end,
               src = left(coalesce(r ->> 'src', ''), 10), user_fail = uf,
               user_fail_at = case when uf <> '' then now() else null end
         where a.student_id = sid;
      else
        insert into public.app_records (student_id, data, lite, fetched_at, fail_reason, fail_at, fail_count, next_try, updated_at, src, user_fail, user_fail_at, sync_try)
        values (sid, nd, nl, now(), '', null, 0, now() + gap, now(), left(coalesce(r ->> 'src', ''), 10), uf, case when uf <> '' then now() end, 0)
        on conflict (student_id) do update set data = excluded.data, lite = excluded.lite, fetched_at = now(), fail_reason = '', fail_at = null, fail_count = 0,
          next_try = excluded.next_try, sync_rush = null, sync_try = 0, updated_at = now(), src = excluded.src, user_fail = excluded.user_fail, user_fail_at = excluded.user_fail_at;
      end if;
      had := null;
      okn := okn + 1;
    else
      why := left(coalesce(r ->> 'reason', 'upstream'), 40);
      insert into public.app_records (student_id, fail_reason, fail_at, fail_count, next_try, updated_at, user_fail, user_fail_at, sync_try)
      values (sid, why, now(), 1, now() + case when why = 'expired' then interval '24 hours' else interval '5 minutes' end, now(), uf, case when uf <> '' then now() end, 0)
      on conflict (student_id) do update set fail_reason = why, fail_at = now(), fail_count = public.app_records.fail_count + 1, sync_try = 0,
        next_try = now() + case when why = 'expired' then interval '24 hours'
                                else least(interval '30 minutes', interval '5 minutes' * power(2, least(public.app_records.fail_count, 4))) end,
        updated_at = now(), user_fail = case when uf <> '' then uf else public.app_records.user_fail end,
        user_fail_at = case when uf <> '' then now() else public.app_records.user_fail_at end;
      bad := bad + 1;
    end if;
    if coalesce(r ->> 'uid', '') ~ '^\d{1,18}$' then
      u := (r ->> 'uid')::bigint;
      update public.student_links l set app_user_id = u, app_user_by = 'share', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
       where l.student_id = sid and l.app_user_id is null
         and not exists (select 1 from public.student_links o where o.app_user_id = u and o.student_id <> sid);
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'saved', okn, 'failed', bad, 'same', same);
end;
$$;
revoke all on function public.app_sync_save(jsonb) from public, anon, authenticated;
grant execute on function public.app_sync_save(jsonb) to service_role;

notify pgrst, 'reload schema';

/* 확인 — 1 ~ 3 true · 4 숫자 */
select '1 회차 기록 표 · 함수(fn_runs)' as what, (to_regclass('public.fn_runs') is not null and to_regprocedure('public.fn_run_start(text,text,integer)') is not null and to_regprocedure('public.fn_run_done(bigint,jsonb,integer)') is not null)::text as v
union all select '2 546 시각별 함수 추정', (to_regprocedure('public._fn546_guess(integer)') is not null)::text
union all select '3 저장 — 바뀐 게 없으면 건너뜀', (position('same := same + 1' in pg_get_functiondef('public.app_sync_save(jsonb)'::regprocedure)) > 0)::text
union all select '4 회차 기록 줄 수', (select count(*) from public.fn_runs)::text;
