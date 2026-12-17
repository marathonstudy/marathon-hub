-- ============================================================
--  migration-168-app-sync-due-fix.sql — 20261218a · 167 다음 · 여러 번 실행해도 됨 · 함수(edge) 배포 없음
--  긴급 — 5분 자동 받기가 「받을 학생 0명」(due 0)으로 끝나 지금 반 학생 49명이 하루 넘게 갱신 안 되던 것
--
--  찾은 것 — app_sync_due(167) 가 빈손을 돌려주는 길
--   ① 잠금 — pg_try_advisory_xact_lock 이 잡혀 있으면(다른 부름이 아직 같은 거래 안 · 예: SQL 편집기에서 여러 문장을
--      한 번에 돌리는 동안 app_sync_due 를 부름) 기다리지 않고 {busy:true, students:[]} → 받기 함수(app-sync)는
--      busy 를 버리고 「due 0」만 남김(이유가 안 보임). → 168: 잠금을 기다림(최대 20초) · 그래도 못 잡으면 busy · 기록 남김
--   ② 「10분 뒤 다시」 표시(next_try) — 고를 때 붙이는 표시가 실패 이유 없이 미래에 남으면 그 학생은 계속 빠짐
--      → 168: 실패 이유가 없는데 10분보다 더 미래인 표시는 무시(실패한 학생은 예전처럼 기다림)
--   ③ 결산 전용(yearend_only) 간격 7일이 「지금 반」보다 먼저 판정 → 168: 지금 반이면 지금 반 간격(30분 · 1시간)
--   ④ 반 이름 비교 — 학생 반 이름과 지금 반 이름을 글자 그대로만 비교 → 168: 공백 · 대괄호 · 괄호 · 가운뎃점 · 대소문자 차이 무시
--   ⑤ 지금 반 학생은 최종본 제외(freeze) 검사를 하지 않음(지금 반은 최종본이 없는 반)
--   주의 — app_sync_due 는 학생 목록을 jsonb 한 줄로 돌려줌: select count(*) from app_sync_due(…) 는 늘 1 이고,
--          부를 때마다 뽑힌 학생에게 「10분 뒤」 표시를 남김 → 숫자 확인은 새 app_sync_due_peek()(표시 없음 · 세기만)
--
--  고침 — 지금 반 학생 중 마지막으로 받은 지 1시간(이번 주 수업 있는 현강 30분) 넘은 학생은 반드시 차례 ·
--         지금 반 먼저 · 가장 오래된 순 · 한 번에 40명 · 밤 1~6시 쉼 · 퇴원 학생 안 받음 · 실패 학생 다시 시도 — 그대로
--  새 것 — _cn_key(반 이름 열쇠) · _app_sync_cand(후보 한 곳) · app_sync_due_peek(세기만) · app_sync_due_log(부를 때마다 숫자만 · 3일)
-- ============================================================

/* ---------- 1. 반 이름 열쇠 — 공백 · 대괄호 · 괄호 · 가운뎃점 · 대소문자 무시 ---------- */
create or replace function public._cn_key(p text)
returns text language sql immutable set search_path = public as $$
  select lower(regexp_replace(coalesce(p, ''), '[[:space:]\[\]()·]+', '', 'g'));
$$;
revoke all on function public._cn_key(text) from public, anon, authenticated;

/* ---------- 2. 부를 때마다 숫자만 남김(학생 이름 · 번호 없음 · 3일) ---------- */
create table if not exists public.app_sync_due_log (
  id   bigserial primary key,
  at   timestamptz not null default now(),
  info jsonb not null default '{}'::jsonb
);
create index if not exists app_sync_due_log_at_idx on public.app_sync_due_log (at);
alter table public.app_sync_due_log enable row level security;
drop policy if exists app_sync_due_log_staff_read on public.app_sync_due_log;
create policy app_sync_due_log_staff_read on public.app_sync_due_log for select to authenticated using (public.is_staff());
revoke all on public.app_sync_due_log from anon;
revoke insert, update, delete on public.app_sync_due_log from authenticated;

/* ---------- 3. 받을 후보 — 한 곳(고르기 · 세기 · 늦음 표시가 같이 씀) ---------- */
create or replace function public._app_sync_cand(p_now timestamptz)
returns table (id uuid, share text, uid bigint, start_on date, fill boolean, fetched_at timestamptz, next_try timestamptz,
               fail text, ye boolean, cur boolean, wk boolean, late1h boolean, ok boolean)
language sql stable security definer set search_path = public as $$
  with cur as materialized (
    select public._cn_key(c.cn) k, bool_or(c.wk) wk
      from public._app_cur_classes((p_now at time zone 'Asia/Seoul')::date) c
     group by 1
  ), pre as materialized (
    select s.id, l.app_share_code share, l.app_user_id uid, s.start_on, (l.app_user_id is not null and l.app_fill_at is null) fill,
           r.fetched_at, r.next_try, coalesce(r.fail_reason, '') fail, coalesce(s.yearend_only, false) ye, public._cn_key(s.class_name) k
      from public.students s
      join public.student_links l on l.student_id = s.id and (coalesce(l.app_share_code, '') <> '' or l.app_user_id is not null)
      left join public.app_records r on r.student_id = s.id
     where not s.archived
  ), mem as materialized (
    /* 학생의 반 — 기본 반 + 함께 듣는 반(class_members) */
    select p.id, c.wk from pre p join cur c on c.k = p.k
    union all
    select m.student_id, c.wk
      from public.class_members m join cur c on c.k = public._cn_key(m.class_name)
     where m.student_id in (select id from pre)
  ), agg as materialized (
    select m.id, bool_or(m.wk) wk from mem m group by m.id
  ), b as materialized (
    select p.*, (a.id is not null) cur, coalesce(a.wk, false) wk,
           /* 「10분 뒤 다시」 표시 — 실패 이유 없이 10분보다 더 미래면 남은 표시로 보고 무시 */
           (p.next_try is not null and p.next_try > p_now and not (p.fail = '' and p.next_try > p_now + interval '10 minutes')) waiting,
           (p.fetched_at is null or p.fetched_at <= p_now - (case when a.id is not null and a.wk then interval '30 minutes'
                                                                 when a.id is not null then interval '1 hour'
                                                                 when p.ye then interval '7 days'
                                                                 else interval '24 hours' end)) timeok
      from pre p left join agg a on a.id = p.id
  )
  select b.id, b.share, b.uid, b.start_on, b.fill, b.fetched_at, b.next_try, b.fail, b.ye, b.cur, b.wk,
         (b.cur and (b.fetched_at is null or b.fetched_at <= p_now - interval '1 hour')) late1h,
         case when b.waiting then false
              when not (b.timeok or (b.next_try is not null and b.next_try <= p_now)) then false
              when b.cur then true                                                                  /* 지금 반 — 최종본 검사 없음 */
              when coalesce((public._online_b_conf() ->> 'freeze')::boolean, false) then not public._online_sync_frozen(b.id)
              else true end ok
    from b;
$$;
revoke all on function public._app_sync_cand(timestamptz) from public, anon, authenticated;

/* ---------- 4. 받을 차례 — 지금 반 먼저 · 가장 오래된 순 · 40명 · 잠금은 기다림 ---------- */
create or replace function public.app_sync_due(p_now timestamptz default now(), p_limit integer default 60)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
  kst timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  lim int := greatest(1, least(40, coalesce(p_limit, 60)));
  out jsonb; nums jsonb; t0 timestamptz := clock_timestamp();
begin
  if extract(hour from kst) >= 1 and extract(hour from kst) < 6 then
    insert into public.app_sync_due_log (info) values (jsonb_build_object('night', true));
    return jsonb_build_object('night', true, 'students', '[]'::jsonb);
  end if;
  /* 168 — 같은 일이 겹치면 앞 부름이 끝날 때까지 기다림(최대 20초 · 앞 부름이 붙인 「10분 뒤」 표시를 보고 다른 학생을 고름) */
  perform set_config('lock_timeout', '20s', true);
  begin
    perform pg_advisory_xact_lock(hashtext('app_sync_due'));
  exception when lock_not_available then
    insert into public.app_sync_due_log (info) values (jsonb_build_object('busy', true));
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
  insert into public.app_sync_due_log (info)
  values (nums || jsonb_build_object('picked', jsonb_array_length(out), 'ms', round(extract(epoch from clock_timestamp() - t0) * 1000)));
  delete from public.app_sync_due_log where at < now() - interval '3 days';
  return jsonb_build_object('night', false, 'students', out);
end;
$$;
revoke all on function public.app_sync_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.app_sync_due(timestamptz, integer) to service_role;

/* ---------- 5. 세기만(표시 없음) — 「받을 차례 학생 수」 확인용 · 직원 또는 SQL 편집기 ---------- */
create or replace function public.app_sync_due_peek(p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not (public.is_staff() or session_user in ('postgres', 'supabase_admin')
          or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role') then
    raise exception '직원만 볼 수 있습니다.';
  end if;
  select jsonb_build_object(
           'due_next', least(40, count(*) filter (where c.ok)),                       /* 다음 5분 자동 받기가 고를 수 */
           'ok', count(*) filter (where c.ok),
           'cur', count(*) filter (where c.cur),
           'cur_late1h', count(*) filter (where c.late1h),
           'cur_late1h_ok', count(*) filter (where c.late1h and c.ok),
           'cur_blocked', count(*) filter (where c.late1h and not c.ok),
           'cur_late24h', count(*) filter (where c.cur and (c.fetched_at is null or c.fetched_at <= coalesce(p_now, now()) - interval '24 hours')))
    into v
    from public._app_sync_cand(coalesce(p_now, now())) c;
  return v;
end;
$$;
revoke all on function public.app_sync_due_peek(timestamptz) from public, anon;
grant execute on function public.app_sync_due_peek(timestamptz) to authenticated, service_role;

/* ---------- 6. 코치룸 「앱 기록 갱신 늦음 n명」 — 같은 후보 · 같은 반 이름 비교 ---------- */
create or replace function public.app_sync_late()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n6 int; n24 int; tot int; lc timestamptz; r1 int; job boolean;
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
  return jsonb_build_object('cur', tot, 'late6', n6, 'late24', n24, 'last_cron', lc, 'cron_1h', r1, 'job', job);
end;
$$;
revoke all on function public.app_sync_late() from public, anon;
grant execute on function public.app_sync_late() to authenticated;

/* ---------- 확인 — 표시를 남기지 않음(세기만) ---------- */
with p as (select public.app_sync_due_peek(now()) v)
select '받을 차례 학생 수(다음 5분 · 40 근처)' as what, (v ->> 'due_next') as n from p
union all select '지금 반 학생 수', v ->> 'cur' from p
union all select '지금 반 학생 중 1시간 넘게 밀린 수', v ->> 'cur_late1h' from p
union all select '  그중 이번에 고를 수 있는 수', v ->> 'cur_late1h_ok' from p
union all select '  그중 못 고르는 수(실패 뒤 기다림 · 0 이어야)', v ->> 'cur_blocked' from p
union all select '지금 반 학생 중 24시간 넘게 밀린 수', v ->> 'cur_late24h' from p
union all select '5분 예약 켜짐', (exists (select 1 from cron.job where jobname = 'app-sync' and active))::text;
