-- ============================================================
--  migration-169-app-sync-heal.sql — 20261218c · 168 다음 · 여러 번 실행해도 됨 · 함수(edge) 배포 없음
--  앱 기록 받기 자동 복구 + 스스로 못 고칠 때만 원장 문자
--
--  10분마다(:03 · :13 …) app_sync_heal():
--   ① 5분 예약 'app-sync' 가 없거나 꺼져 있으면 → 원래 설정(5분 · 167 과 같은 명령)으로 다시 만듦
--   ② 최근 받기가 밀린 학생을 못 고름(app_sync_due_log 최근 30분 · 3번 중 2번 이상: 지금 반 1시간 밀림 > 0 인데 picked 0 · 또는 busy)
--      또는 낮인데 20분 넘게 받기 부름이 없음 → 실패 이유 없이 남은 「나중에 받기」 표시 풀기 · 오래 남은 잠금 정리 · app-sync 바로 한 번 더 부름
--   ③ 지금 반 밀린 학생(고를 수 있는)이 40명 넘으면 한 번에 80명 · 40명 이하가 되면 40명으로 되돌림(app_settings 'app_sync' cap)
--   ④ 한 학생이 계속 실패하면 그 학생만 10분 → 30분 → 2시간 뒤 다시(만료 expired 는 24시간 그대로) — 다른 학생은 그대로 고름
--   ⑤ 한 일은 app_sync_heal_log 에 숫자 · 코드만(학생 이름 · 번호 없음 · 3일)
--  원장 문자(스스로 못 고친 경우만) — 1시간 넘게 ㉠ 받기 함수가 돌지 않음(응답 오류 · 시간 초과 → 기록 없음) 또는 앱 서버가 모두 실패
--      ㉡ 지금 반 학생 10명 이상이 6시간 넘게 밀림 → 원장 시험 번호(_copy_phone · 코치룸 「내 시험 번호」 · 원장 계정)로 1통
--      · 하루 1통 · 풀리면 「해결됨」 1통 · 21시 ~ 08시는 보류 → 08시 넘어 아직 문제면 1통 · 새벽 1 ~ 7시(받기 쉬는 시간)는 판단 안 함
--      · 발송은 note-remind 매분 「사본」 길(copy_due → 솔라피 → copy_record · 064)에 한 줄 얹음 — 광고 아님 · 학생 · 학부모에게는 안 감
--  새 것 — app_sync_heal() · app_sync_alert_test() · app_sync_heal_log · app_sync_heal_state · app_sync_alert · _app_sync_cap()
--         · _app_sync_schedule() · _app_sync_kick() · 예약 'app-sync-heal' · app_records 실패 간격 트리거
--  바꾼 것 — app_sync_due · app_sync_due_peek(한 번에 받는 인원 cap) · app_sync_late(최근 자동 복구) · copy_due(감싸기) · copy_record(알림 결과)
-- ============================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

/* ---------- 0. 표 ---------- */
create table if not exists public.app_sync_heal_log (
  id   bigserial primary key,
  at   timestamptz not null default now(),
  info jsonb not null default '{}'::jsonb
);
create index if not exists app_sync_heal_log_at_idx on public.app_sync_heal_log (at);
alter table public.app_sync_heal_log enable row level security;
drop policy if exists app_sync_heal_log_staff_read on public.app_sync_heal_log;
create policy app_sync_heal_log_staff_read on public.app_sync_heal_log for select to authenticated using (public.is_staff());
revoke all on public.app_sync_heal_log from anon;
revoke insert, update, delete on public.app_sync_heal_log from authenticated;

create table if not exists public.app_sync_heal_state (
  id            int primary key default 1 check (id = 1),
  problem_since timestamptz,
  why           text not null default '',
  alerted       boolean not null default false,
  alert_day     date,
  updated_at    timestamptz not null default now()
);
insert into public.app_sync_heal_state (id) values (1) on conflict (id) do nothing;
alter table public.app_sync_heal_state enable row level security;
revoke all on public.app_sync_heal_state from anon, authenticated;

/* 원장에게 갈 문자 줄(글에 학생 이름 · 번호 없음) — 'wait' → 'sending'(copy_due) → 'ok' / 'fail'(copy_record) */
create table if not exists public.app_sync_alert (
  id       uuid primary key default gen_random_uuid(),
  at       timestamptz not null default now(),
  kind     text not null default '',            -- fail · ok · test
  text     text not null default '',
  status   text not null default 'wait',
  tries    int not null default 0,
  error    text not null default '',
  sent_at  timestamptz
);
create index if not exists app_sync_alert_status_idx on public.app_sync_alert (status, at);
alter table public.app_sync_alert enable row level security;
drop policy if exists app_sync_alert_staff_read on public.app_sync_alert;
create policy app_sync_alert_staff_read on public.app_sync_alert for select to authenticated using (public.is_staff());
revoke all on public.app_sync_alert from anon;
revoke insert, update, delete on public.app_sync_alert from authenticated;

/* ---------- 1. 한 번에 받는 인원 — 40(보통) · 80(따라잡는 중) ---------- */
create or replace function public._app_sync_cap()
returns int language sql stable security definer set search_path = public as $$
  select case when coalesce((select (value ->> 'cap')::int from public.app_settings where key = 'app_sync'), 40) >= 80 then 80 else 40 end;
$$;
revoke all on function public._app_sync_cap() from public, anon, authenticated;

/* ---------- 2. 받을 차례 — 168 그대로 · 인원만 cap(받기 함수가 60을 넘기면 40 또는 80) ---------- */
create or replace function public.app_sync_due(p_now timestamptz default now(), p_limit integer default 60)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
  kst timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  lim int := greatest(1, case when coalesce(p_limit, 60) >= 40 then public._app_sync_cap() else p_limit end);
  out jsonb; nums jsonb; t0 timestamptz := clock_timestamp();
begin
  if extract(hour from kst) >= 1 and extract(hour from kst) < 6 then
    insert into public.app_sync_due_log (at, info) values (nw, jsonb_build_object('night', true));
    return jsonb_build_object('night', true, 'students', '[]'::jsonb);
  end if;
  perform set_config('lock_timeout', '20s', true);
  begin
    perform pg_advisory_xact_lock(hashtext('app_sync_due'));
  exception when lock_not_available then
    insert into public.app_sync_due_log (at, info) values (nw, jsonb_build_object('busy', true));
    return jsonb_build_object('night', false, 'busy', true, 'students', '[]'::jsonb);
  end;
  perform set_config('lock_timeout', '0', true);
  with c as materialized (
    select * from public._app_sync_cand(nw)
  ), pick as materialized (
    select * from c where c.ok
     order by c.cur desc, (c.fetched_at is null) desc, c.fetched_at nulls first, c.id
     limit lim
  ), mark as (
    insert into public.app_records (student_id, next_try)
    select p.id, nw + interval '10 minutes' from pick p
    on conflict (student_id) do update set next_try = excluded.next_try
    returning student_id
  ), st as (
    select count(*) n, count(*) filter (where c.cur) cur, count(*) filter (where c.late1h) late1h,
           count(*) filter (where c.late1h and not c.ok) blocked, count(*) filter (where c.ok) okn
      from c
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'share', p.share, 'uid', p.uid, 'start', p.start_on, 'fill', p.fill,
                                                       'online', public._online_only(p.id))), '[]'::jsonb)
            from pick p join mark m on m.student_id = p.id),
         (select jsonb_build_object('cand', st.n, 'cur', st.cur, 'cur_late1h', st.late1h, 'cur_blocked', st.blocked, 'ok', st.okn) from st)
    into out, nums;
  insert into public.app_sync_due_log (at, info)          /* 169 — 부른 시각(p_now · 평소 now()) */
  values (nw, nums || jsonb_build_object('picked', jsonb_array_length(out), 'lim', lim, 'ms', round(extract(epoch from clock_timestamp() - t0) * 1000)));
  delete from public.app_sync_due_log where at < now() - interval '3 days';
  return jsonb_build_object('night', false, 'students', out);
end;
$$;
revoke all on function public.app_sync_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.app_sync_due(timestamptz, integer) to service_role;

create or replace function public.app_sync_due_peek(p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; cap int := public._app_sync_cap();
begin
  if not (public.is_staff() or session_user in ('postgres', 'supabase_admin')
          or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role') then
    raise exception '직원만 볼 수 있습니다.';
  end if;
  select jsonb_build_object(
           'due_next', least(cap, count(*) filter (where c.ok)),
           'cap', cap,
           'ok', count(*) filter (where c.ok),
           'cur', count(*) filter (where c.cur),
           'cur_late1h', count(*) filter (where c.late1h),
           'cur_late1h_ok', count(*) filter (where c.late1h and c.ok),
           'cur_blocked', count(*) filter (where c.late1h and not c.ok),
           'cur_late6h', count(*) filter (where c.cur and (c.fetched_at is null or c.fetched_at <= coalesce(p_now, now()) - interval '6 hours')),
           'cur_late24h', count(*) filter (where c.cur and (c.fetched_at is null or c.fetched_at <= coalesce(p_now, now()) - interval '24 hours')))
    into v
    from public._app_sync_cand(coalesce(p_now, now())) c;
  return v;
end;
$$;
revoke all on function public.app_sync_due_peek(timestamptz) from public, anon;
grant execute on function public.app_sync_due_peek(timestamptz) to authenticated, service_role;

/* ---------- 3. ④ 한 학생 연속 실패 — 그 학생만 10분 → 30분 → 2시간 (만료는 24시간 그대로) ---------- */
create or replace function public._app_rec_backoff()
returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(new.fail_reason, '') not in ('', 'expired')
     and coalesce(new.fail_count, 0) > coalesce(case when tg_op = 'UPDATE' then old.fail_count end, 0) then
    new.next_try := coalesce(new.fail_at, now()) + case when new.fail_count <= 1 then interval '10 minutes'
                                                        when new.fail_count = 2 then interval '30 minutes'
                                                        else interval '2 hours' end;
  end if;
  return new;
end;
$$;
drop trigger if exists app_records_backoff on public.app_records;
create trigger app_records_backoff before insert or update on public.app_records
  for each row execute function public._app_rec_backoff();

/* ---------- 4. 예약 다시 걸기 · 바로 한 번 부르기 (167 과 같은 주소 · 같은 열쇠 자리 — 열쇠 값은 DB 안에서만) ---------- */
create or replace function public._app_sync_schedule()
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from cron.job where jobname = 'app-sync') then perform cron.unschedule('app-sync'); end if;
  perform cron.schedule('app-sync', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/app-sync',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 150000
  );
$job$);
end;
$$;
revoke all on function public._app_sync_schedule() from public, anon, authenticated;

create or replace function public._app_sync_kick()
returns void language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/app-sync',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 150000);
end;
$$;
revoke all on function public._app_sync_kick() from public, anon, authenticated;

/* ---------- 5. 자동 점검 ---------- */
create or replace function public.app_sync_heal(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
  kst timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  hr int := extract(hour from (coalesce(p_now, now()) at time zone 'Asia/Seoul'))::int;
  rest boolean;                        -- 새벽 1 ~ 7시 — 받기 쉬는 시간(+1시간) · 판단 안 함
  day_ok boolean;                      -- 8 ~ 21시 — 문자 보내는 시간
  did text[] := '{}';
  pk jsonb; late1 int := 0; lateok int := 0; late6 int := 0;
  stuck int := 0; seen int := 0; nun int := 0; nkill int := 0;
  cap0 int := public._app_sync_cap(); cap1 int;
  st public.app_sync_heal_state;
  lastrun timestamptz; runs1h int := 0; saved1h int := 0; failed1h int := 0;
  pa boolean := false; pb boolean := false; pc boolean := false; prob boolean; why text := ''; ph boolean;
  r record;
begin
  rest := hr >= 1 and hr < 7;
  day_ok := hr >= 8 and hr < 21;
  ph := public._copy_phone() is not null;

  /* ① 5분 예약 */
  begin
    if not exists (select 1 from cron.job where jobname = 'app-sync' and coalesce(active, true)) then
      perform public._app_sync_schedule(); did := did || 'cron'::text;
    end if;
  exception when others then did := did || 'cron_err'::text;
  end;

  if not rest then
    pk := public.app_sync_due_peek(nw);
    late1 := coalesce((pk ->> 'cur_late1h')::int, 0);
    lateok := coalesce((pk ->> 'cur_late1h_ok')::int, 0);
    late6 := coalesce((pk ->> 'cur_late6h')::int, 0);

    /* ② 받기가 밀린 학생을 못 고름 */
    select count(*) filter (where coalesce((x.info ->> 'busy')::boolean, false)
                               or (coalesce((x.info ->> 'cur_late1h')::int, 0) > 0 and coalesce((x.info ->> 'picked')::int, -1) = 0)),
           count(*)
      into stuck, seen
      from (select l.info from public.app_sync_due_log l where l.at > nw - interval '30 minutes' and l.at <= nw order by l.at desc limit 3) x;
    if stuck >= 2 or (seen = 0 and lateok > 0) then
      update public.app_records a set next_try = null
        from public._app_sync_cand(nw) c
       where c.id = a.student_id and c.cur and c.late1h and coalesce(a.fail_reason, '') = '' and a.next_try > nw;
      get diagnostics nun = row_count;
      begin
        for r in select distinct l.pid from pg_locks l join pg_stat_activity a on a.pid = l.pid
                  where l.locktype = 'advisory' and l.granted and l.objid = (hashtext('app_sync_due')::bigint & 4294967295)::oid
                    and l.pid <> pg_backend_pid() and a.state like 'idle in transaction%'
                    and coalesce(a.state_change, a.xact_start) < nw - interval '2 minutes' loop
          perform pg_terminate_backend(r.pid); nkill := nkill + 1;
        end loop;
      exception when others then nkill := -1;
      end;
      begin
        perform public._app_sync_kick(); did := did || 'kick'::text;
      exception when others then did := did || 'kick_err'::text;
      end;
      if nun > 0 then did := did || 'unmark'::text; end if;
      if nkill > 0 then did := did || 'unlock'::text; end if;
    end if;

    /* ③ 한 번에 받는 인원 */
    cap1 := case when lateok > 40 then 80 else 40 end;
    if cap1 <> cap0 then
      insert into public.app_settings (key, value) values ('app_sync', jsonb_build_object('cap', cap1))
      on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb) || jsonb_build_object('cap', cap1), updated_at = now();
      did := did || ('cap' || cap1)::text;
    end if;

    /* 스스로 못 고친 것 — ㉠ 함수가 1시간 넘게 안 돎 · ㉡ 앱 서버가 1시간 동안 모두 실패 · ㉢ 지금 반 10명 이상 6시간 넘게 밀림 */
    select max(at) into lastrun from public.app_sync_runs where kind = 'cron' and at <= nw;
    select count(*), coalesce(sum(coalesce((summary ->> 'saved')::int, 0)), 0), coalesce(sum(coalesce((summary ->> 'failed')::int, 0)), 0)
      into runs1h, saved1h, failed1h
      from public.app_sync_runs where kind = 'cron' and at > nw - interval '1 hour' and at <= nw;
    pa := lastrun is null or lastrun < nw - interval '1 hour';
    pb := not pa and runs1h > 0 and saved1h = 0 and failed1h > 0;
    pc := late6 >= 10;
  end if;
  prob := pa or pb or pc;
  why := case when pa then '함수 오류' when pb then '앱 서버 응답 없음' when pc then '기타' else '' end;

  select * into st from public.app_sync_heal_state where id = 1 for update;
  if not found then insert into public.app_sync_heal_state (id) values (1) returning * into st; end if;
  st.problem_since := case when prob then coalesce(st.problem_since, nw) else null end;
  if prob then st.why := why; end if;

  if prob and st.problem_since <= nw - interval '1 hour' and not st.alerted
     and st.alert_day is distinct from kst::date then
    if not day_ok then did := did || 'hold'::text;
    elsif not ph then did := did || 'nophone'::text;
    else
      insert into public.app_sync_alert (kind, text)
      values ('fail', '[마라톤 러닝노트] 앱 기록 자동 복구 실패 · 밀림 ' || late1 || '명 · 원인 추정: ' || why || ' · 코치룸 확인');
      st.alerted := true; st.alert_day := kst::date; did := did || 'alert'::text;
    end if;
  elsif st.alerted and not prob and not rest then
    if not day_ok then did := did || 'hold_ok'::text;
    else
      if ph then
        insert into public.app_sync_alert (kind, text)
        values ('ok', '[마라톤 러닝노트] 앱 기록 받기 해결됨 · 밀림 ' || late1 || '명 · 코치룸 확인');
        did := did || 'alert_ok'::text;
      end if;
      st.alerted := false;
    end if;
  end if;
  update public.app_sync_heal_state set problem_since = st.problem_since, why = st.why, alerted = st.alerted, alert_day = st.alert_day, updated_at = now() where id = 1;

  insert into public.app_sync_heal_log (at, info)
  values (nw, jsonb_build_object('did', to_jsonb(did), 'late1h', late1, 'late1h_ok', lateok, 'late6h', late6, 'stuck', stuck, 'unmark', nun, 'unlock', nkill,
                                 'cap', public._app_sync_cap(), 'prob', prob, 'why', why, 'rest', rest));
  delete from public.app_sync_heal_log where at < now() - interval '3 days';
  delete from public.app_sync_alert where at < now() - interval '30 days';
  return jsonb_build_object('did', to_jsonb(did), 'late1h', late1, 'late6h', late6, 'cap', public._app_sync_cap(), 'prob', prob, 'why', why, 'phone', ph);
end;
$$;
revoke all on function public.app_sync_heal(timestamptz) from public, anon, authenticated;

/* 알림 시험 문자 1통 — 원장 시험 번호로(다음 1분 안 · note-remind 사본 길) · SQL 편집기 또는 원장 계정 */
create or replace function public.app_sync_alert_test()
returns jsonb language plpgsql security definer set search_path = public as $$
declare ph boolean := public._copy_phone() is not null;
begin
  if not (session_user in ('postgres', 'supabase_admin')
          or exists (select 1 from public.staff s where lower(s.email) = lower(coalesce(auth.jwt() ->> 'email', '')) and s.role = 'teacher' and s.active)) then
    raise exception '원장 계정 또는 SQL 편집기에서만 할 수 있습니다.';
  end if;
  if not ph then
    return jsonb_build_object('ok', false, 'why', '원장 시험 번호 없음 — 코치룸 문자 발송 → 연결 상태에서 「내 시험 번호」를 넣어 주세요');
  end if;
  insert into public.app_sync_alert (kind, text) values ('test', '[마라톤 러닝노트] 앱 기록 자동 복구 알림 시험 · 코치룸 확인');
  return jsonb_build_object('ok', true, 'note', '1분 안에 원장 시험 번호로 1통(note-remind 사본 길)');
end;
$$;
revoke all on function public.app_sync_alert_test() from public, anon;
grant execute on function public.app_sync_alert_test() to authenticated;

/* ---------- 6. 원장 문자 — 「사본」 길(copy_due → note-remind → copy_record)에 얹기 ---------- */
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = '_copy_due_base') then
    alter function public.copy_due(timestamptz) rename to _copy_due_base;
  end if;
end;
$$;
revoke all on function public._copy_due_base(timestamptz) from public, anon, authenticated;

create or replace function public.copy_due(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; ph text; msgs jsonb;
begin
  v := public._copy_due_base(p_now);
  begin
    update public.app_sync_alert set status = 'wait' where status = 'sending' and sent_at is null and at < now() - interval '15 minutes' and tries < 3;
    update public.app_sync_alert set status = 'drop' where status in ('wait', 'sending') and at < now() - interval '1 day';
    if not exists (select 1 from public.app_sync_alert where status = 'wait') then return v; end if;
    ph := coalesce(nullif(v ->> 'to', ''), public._copy_phone());
    if coalesce(ph, '') = '' then return v; end if;
    with q as (
      update public.app_sync_alert a set status = 'sending', tries = a.tries + 1
       where a.id in (select id from public.app_sync_alert where status = 'wait' order by at limit 3)
      returning a.id, a.text
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'text', q.text, 'kind', 'LMS')), '[]'::jsonb) into msgs from q;
    return (v - 'to' - 'messages') || jsonb_build_object('to', ph, 'messages', coalesce(v -> 'messages', '[]'::jsonb) || msgs);
  exception when others then return v;
  end;
end;
$$;
revoke all on function public.copy_due(timestamptz) from public, anon, authenticated;
grant execute on function public.copy_due(timestamptz) to service_role;

/* copy_record — 064 그대로 + 원장 알림 줄 결과 */
create or replace function public.copy_record(p_results jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; ok boolean; cid uuid; n int := 0;
begin
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) loop
    cid := (r ->> 'id')::uuid; ok := coalesce((r ->> 'ok')::boolean, false);
    update public.msg_copy_log set status = case when ok then 'ok' else 'fail' end, error = left(coalesce(r ->> 'error', ''), 200),
           message_id = left(coalesce(r ->> 'message_id', ''), 80), sent_at = now() where id = cid;
    update public.sms_log set copy_state = case when ok then 'sent' else 'fail' end where copy_id = cid;
    update public.kakao_log set copy_state = case when ok then 'sent' else 'fail' end where copy_id = cid;
    delete from public.msg_copy_text t where t.log_id in (select l.id from public.sms_log l where l.copy_id = cid);
    update public.app_sync_alert set status = case when ok then 'ok' else 'fail' end, error = left(coalesce(r ->> 'error', ''), 200), sent_at = now() where id = cid;
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'done', n);
end;
$$;
revoke all on function public.copy_record(jsonb) from public, anon, authenticated;
grant execute on function public.copy_record(jsonb) to service_role;

/* ---------- 7. 코치룸 「오늘」 — 앱 기록 갱신 늦음 + 최근 자동 복구 ---------- */
create or replace function public.app_sync_late()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n6 int; n24 int; tot int; lc timestamptz; r1 int; job boolean; h record;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  select count(*),
         count(*) filter (where c.fetched_at is null or c.fetched_at < now() - interval '6 hours'),
         count(*) filter (where c.fetched_at is null or c.fetched_at < now() - interval '24 hours')
    into tot, n6, n24
    from public._app_sync_cand(now()) c
   where c.cur and not c.ye;
  select max(at), count(*) filter (where at > now() - interval '1 hour') into lc, r1 from public.app_sync_runs where kind = 'cron';
  begin
    select exists (select 1 from cron.job where jobname = 'app-sync' and active) into job;
  exception when others then job := null;
  end;
  select l.at, l.info -> 'did' did into h from public.app_sync_heal_log l
   where l.at > now() - interval '24 hours' and jsonb_array_length(coalesce(l.info -> 'did', '[]'::jsonb)) > 0
   order by l.at desc limit 1;
  return jsonb_build_object('cur', tot, 'late6', n6, 'late24', n24, 'last_cron', lc, 'cron_1h', r1, 'job', job,
                            'heal_at', h.at, 'heal', coalesce(h.did, '[]'::jsonb), 'cap', public._app_sync_cap());
end;
$$;
revoke all on function public.app_sync_late() from public, anon;
grant execute on function public.app_sync_late() to authenticated;

/* ---------- 8. 10분마다 점검 예약(:03 · :13 … — 5분 받기 바로 뒤) ---------- */
do $$
begin
  if exists (select 1 from cron.job where jobname = 'app-sync-heal') then perform cron.unschedule('app-sync-heal'); end if;
end;
$$;
select cron.schedule('app-sync-heal', '3-59/10 * * * *', $job$ select public.app_sync_heal(); $job$);

/* ---------- 확인 ---------- */
select '5분 받기 예약 켜짐' as what, (exists (select 1 from cron.job where jobname = 'app-sync' and active))::text as v
union all select '10분 자동 점검 예약 켜짐', (exists (select 1 from cron.job where jobname = 'app-sync-heal' and active))::text
union all select '원장 시험 번호 있음(없으면 알림 안 감)', (public._copy_phone() is not null)::text
union all select '한 번에 받는 인원', public._app_sync_cap()::text
union all select '사본 길에 얹음(copy_due 감싸기)', (exists (select 1 from pg_proc where proname = '_copy_due_base'))::text
union all select '실패 간격 트리거', (exists (select 1 from pg_trigger where tgname = 'app_records_backoff'))::text;
