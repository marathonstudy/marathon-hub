/* ============================================================
   migration-214 — 달성 목표: 정시 연속 어긋남 + 계산 속도 (20261225e · 213 다음 · 다시 실행해도 안전)
   원인(12/25 확인 · 32명 계산 뒤 「정시 연속 최고 > 제출 수」 2명 · 「정시 5일 연속」 2025-12 달성):
     과제 제출 · 100점은 과제 기록(옛 기록은 2026-01-01부터 받음)으로 세는데
     정시 연속 · 주말 복습은 앱 날짜 칸 전부(지금 반이 2025년에 시작했으면 2025년 칸까지)로 셈 → 두 기간 · 두 기록이 어긋남
     같은 날짜 칸이 두 번 온 기록은 두 날로 셀 수 있었고 · 집계 중(wait) 칸을 「안 낸 날」로 봄(기존 「연속 제출」은 건너뜀)
   고침:
   ① 모든 목표가 같은 기간 — 설정 표 rules.from(처음 2026-01-01) 부터 · 함수 achieve(같은 날은 한 칸 · 집계 중 건너뜀 · 기존 「연속 제출」과 같은 날 고르기)
      월간 배지(그 달 1일) · 우수자 도전 · 수상도 같은 기간 · 저장할 때 기간 앞 날짜는 받지 않음
   ② 이번 한 번만 — 잘못 센 달성 기록 바로잡기: 달성 기록이 있거나 수업 중인 학생 전체를 「다시 계산」 표시(ach_due.redo)
      다시 계산한 학생은 새 값과 다른 달성(없어졌거나 날짜가 다름)만 지우고 새로 넣음 · 맞는 것은 그대로 · 원장이 취소한 기록은 건드리지 않음
      (ach_once 에 '214-redo' 가 있으면 다시 실행해도 또 하지 않음)
   ③ 계산 속도 — 예약을 10초마다(10분 중 8분째에만 부름 · 동기화 0 · 2 · 3분 · pdf-cover 1 · 4분과 안 겹침 → 회차당 6번)
      한 요청 안에서 학생 몇 명씩 여러 번 · 잰 계산 시간 1초 · 걸린 시간 7초 안(546 막기) · 앞 요청이 아직 안 끝났으면 부르지 않음
      한 요청 최대: 밤 60 · 낮 40 · 저녁 20명 → 1,000명 약 1 ~ 3시간(학생 한 명 계산 시간에 따라 · 확인 SQL 에 남은 시간)
      10초 예약을 못 쓰는 곳이면 213 처럼 10분마다 8분째
   학생 정보 · 키 · 번호 없음 · 앱(Replit) 그대로 · 공개 단계(stage)는 그대로
   순서: 함수 achieve 다시 배포 → 이 SQL
   ============================================================ */

/* ---------- 설정 표 — 기간 시작(rules.from) 한 곳 ---------- */
update public.ach_conf set rules = rules || '{"from": "2026-01-01"}'::jsonb, updated_at = now()
 where id = 1 and not (rules ? 'from');
create or replace function public._ach_from()
returns date language sql stable security definer set search_path = public as $$
  select coalesce((select case when (rules ->> 'from') ~ '^\d{4}-\d{2}-\d{2}$' then (rules ->> 'from')::date end from public.ach_conf where id = 1), date '2026-01-01')
$$;
revoke all on function public._ach_from() from public, anon, authenticated;

/* 다시 계산 표시 · 한 번만 한 일 · 보낸 요청 */
alter table public.ach_due add column if not exists redo boolean not null default false;
create table if not exists public.ach_once (tag text primary key, at timestamptz not null default now());
create table if not exists public.ach_runs (req bigint primary key, at timestamptz not null default now());
do $$ declare t text; begin
  foreach t in array array['ach_once', 'ach_runs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;

/* ---------- 서버에 이미 있는 계산 — 같은 기간(rules.from 부터) ---------- */
create or replace function public._ach_server(p_sid uuid, p_today date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare R jsonb := public._ach_rules(); f date := public._ach_from(); ms text[]; run int := 0; best int := 0; prev date; d date; hits jsonb := '{}'::jsonb;
        lv jsonb; x text; cur int := 0; tr date[]; wn date[]; k int;
begin
  select coalesce(array_agg(m order by m), '{}') into ms from jsonb_array_elements_text(coalesce(public._badge_box(p_sid) -> 'months', '[]'::jsonb)) m
   where m ~ '^\d{4}-\d{2}$' and (m || '-01')::date >= date_trunc('month', f)::date;
  lv := coalesce(R -> 'month' -> 'levels', '[]'::jsonb);
  foreach x in array ms loop
    d := (x || '-01')::date;
    run := case when prev is not null and d = (prev + interval '1 month')::date then run + 1 else 1 end;
    prev := d; best := greatest(best, run);
    for k in select v::int from jsonb_array_elements_text(lv) v where v ~ '^\d{1,4}$' loop
      if run >= k and not hits ? ('month_' || k) then hits := hits || jsonb_build_object('month_' || k, to_char((d + interval '1 month - 1 day')::date, 'YYYY-MM-DD')); end if;
    end loop;
  end loop;
  cur := case when prev is not null and prev >= (date_trunc('month', p_today) - interval '1 month')::date then run else 0 end;
  select coalesce(array_agg(((c.created_at at time zone 'Asia/Seoul')::date) order by c.created_at), '{}') into tr
    from public.king_challenges c where c.student_id = p_sid and c.canceled_at is null and (c.created_at at time zone 'Asia/Seoul')::date >= f;
  select coalesce(array_agg(k2.lesson_day order by k2.lesson_day), '{}') into wn
    from public.king_weeks k2 where k2.picked = p_sid and k2.status = 'picked' and k2.lesson_day >= f and public._king_shown(k2.id);
  for k in select v::int from jsonb_array_elements_text(coalesce(R -> 'king_try' -> 'levels', '[]'::jsonb)) v where v ~ '^\d{1,4}$' loop
    if coalesce(array_length(tr, 1), 0) >= k then hits := hits || jsonb_build_object('king_try_' || k, to_char(tr[k], 'YYYY-MM-DD')); end if;
  end loop;
  for k in select v::int from jsonb_array_elements_text(coalesce(R -> 'king_win' -> 'levels', '[]'::jsonb)) v where v ~ '^\d{1,4}$' loop
    if coalesce(array_length(wn, 1), 0) >= k then hits := hits || jsonb_build_object('king_win_' || k, to_char(wn[k], 'YYYY-MM-DD')); end if;
  end loop;
  return jsonb_build_object('v', jsonb_build_object('month_best', best, 'month_cur', cur, 'month_n', coalesce(array_length(ms, 1), 0),
                                                    'king_try', coalesce(array_length(tr, 1), 0), 'king_win', coalesce(array_length(wn, 1), 0)),
                            'hits', hits);
end;
$$;
revoke all on function public._ach_server(uuid, date) from public, anon, authenticated;

/* ---------- 결과 저장 — 기간 안 날짜만 · 다시 계산 표시가 있으면 새 값과 다른 달성만 바로잡음 ---------- */
create or replace function public.ach_save(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; sid uuid; t date := (now() at time zone 'Asia/Seoul')::date; f date := public._ach_from(); sv jsonb; v jsonb; h jsonb; js jsonb; n int := 0; c int;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then return 0; end if;
  for r in select * from jsonb_array_elements(p_rows) limit 40 loop
    if (r ->> 'sid') !~ '^[0-9a-f-]{36}$' then continue; end if;
    sid := (r ->> 'sid')::uuid;
    if not exists (select 1 from public.students where id = sid) then continue; end if;
    if r ? 'err' then
      insert into public.ach_metrics (student_id, err, at) values (sid, left(r ->> 'err', 120), now())
      on conflict (student_id) do update set err = excluded.err, at = now();
      update public.ach_due set taken_at = null where student_id = sid;
      continue;
    end if;
    /* JS 가 센 것 — 그 분류 키만 · 날짜 모양 · 기간 시작부터 오늘까지 */
    js := '{}'::jsonb;
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into js
      from jsonb_each(case when jsonb_typeof(r -> 'hits') = 'object' then r -> 'hits' else '{}'::jsonb end) e
     where e.key ~ '^(sub|ontime|wa100|tc100|rate|wkend)_\d{1,4}$' and jsonb_typeof(e.value) = 'string'
       and (e.value #>> '{}') ~ '^\d{4}-\d{2}-\d{2}$' and (e.value #>> '{}')::date between f and t;
    v := '{}'::jsonb;
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v
      from jsonb_each(case when jsonb_typeof(r -> 'v') = 'object' then r -> 'v' else '{}'::jsonb end) e
     where e.key in ('sub', 'ontime_best', 'ontime_cur', 'wa100', 'tc100', 'rate_best', 'rate_months', 'wkend') and jsonb_typeof(e.value) = 'number';
    sv := public._ach_server(sid, t);
    v := v || coalesce(sv -> 'v', '{}'::jsonb);
    h := js || coalesce(sv -> 'hits', '{}'::jsonb);
    insert into public.ach_metrics (student_id, m, hits, at, err) values (sid, v, h, now(), '')
    on conflict (student_id) do update set m = excluded.m, hits = excluded.hits, at = now(), err = '';
    /* 이번 한 번 다시 계산(214) — 새 값과 다른 달성만 지움(맞는 것 · 원장이 취소한 것은 그대로) */
    if exists (select 1 from public.ach_due where student_id = sid and redo) then
      delete from public.ach_done d where d.student_id = sid and d.canceled_at is null
         and (not (h ? d.key) or (h ->> d.key)::date is distinct from d.got_on);
      update public.ach_due set redo = false where student_id = sid;
    end if;
    /* 새로 달성 — 한 번 달성한 것은 그대로(지우지 않음 · 취소한 것은 다시 넣지 않음) */
    insert into public.ach_done (student_id, key, cat, n, got_on)
    select sid, g.key, g.cat, g.n, (h ->> g.key)::date from public._ach_goals() g where h ? g.key
    on conflict (student_id, key) do nothing;
    get diagnostics c = row_count; n := n + c;
    delete from public.ach_due where student_id = sid and due_at <= coalesce(taken_at, now()) and not redo;
    update public.ach_due set taken_at = null where student_id = sid;
  end loop;
  return n;
end;
$$;
revoke all on function public.ach_save(jsonb) from public, anon, authenticated;
grant execute on function public.ach_save(jsonb) to service_role;

/* ---------- 예약 — 10초마다 · 10분 중 8분째에만 · 앞 요청이 끝났을 때만 · 한 요청 최대 몇 명 ---------- */
create or replace function public._ach_n(p_now timestamptz default now())
returns integer language sql immutable as $$
  select case when extract(hour from k) >= 23 or extract(hour from k) < 7 then 60
              when extract(hour from k) >= 18 then 20 else 40 end
  from (select p_now at time zone 'Asia/Seoul' as k) x
$$;
/* 앞 요청(1분 안)이 아직 답이 없으면 true — 겹쳐 돌지 않게 */
create or replace function public._ach_busy(p_now timestamptz default now())
returns boolean language plpgsql stable security definer set search_path = public as $$
declare q bigint; got boolean;
begin
  select req into q from public.ach_runs where at > p_now - interval '1 minute' order by at desc limit 1;
  if q is null or to_regclass('net._http_response') is null then return false; end if;
  execute 'select exists (select 1 from net._http_response where id = $1)' into got using q;
  return not got;
exception when others then return false;
end;
$$;
revoke all on function public._ach_busy(timestamptz) from public, anon, authenticated;
create or replace function public.achieve_cron(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare q bigint;
begin
  if extract(minute from (p_now at time zone 'Asia/Seoul'))::int % 10 <> 8 then return 0; end if;
  if not exists (select 1 from public.ach_due d where d.due_at <= p_now and (d.taken_at is null or d.taken_at < p_now - interval '10 minutes')) then return 0; end if;
  if public._ach_busy(p_now) then return 0; end if;
  delete from public.ach_runs where at < p_now - interval '1 day';
  q := net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/achieve',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := jsonb_build_object('n', public._ach_n(p_now)), timeout_milliseconds := 30000);
  insert into public.ach_runs (req, at) values (q, p_now) on conflict (req) do update set at = excluded.at;
  return 1;
end;
$$;
revoke all on function public.achieve_cron(timestamptz) from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'achieve') then perform cron.unschedule('achieve'); end if;
  begin
    perform cron.schedule('achieve', '10 seconds', $job$ select public.achieve_cron(); $job$);
  exception when others then
    perform cron.schedule('achieve', '8-58/10 * * * *', $job$ select public.achieve_cron(); $job$);
  end;
end $$;

/* ---------- 이번 한 번만 — 잘못 센 달성 바로잡기(다시 계산 표시) ---------- */
do $$ begin
  if exists (select 1 from public.ach_once where tag = '214-redo') then return; end if;
  insert into public.ach_once (tag) values ('214-redo');
  perform public.ach_mark_all();
  insert into public.ach_due (student_id, due_at)
  select distinct d.student_id, now() from public.ach_done d where d.canceled_at is null
  on conflict (student_id) do nothing;
  update public.ach_due set redo = true, tries = 0, taken_at = null;
end $$;

notify pgrst, 'reload schema';

/* ---------- 확인(숫자만) ---------- */
select 1 as no, '기간 시작(설정 표 · 2026-01-01 이면 1)' as what, (case when public._ach_from() = date '2026-01-01' then 1 else 0 end) as v
union all select 2, '다시 계산 남은 학생', (select count(*)::int from public.ach_due where redo)
union all select 3, '예약 achieve(10초 또는 10분)', (select count(*)::int from cron.job where jobname = 'achieve')
union all select 4, '한 요청 최대(지금 시간대)', public._ach_n()
union all select 5, '공개 단계(0 코치룸만 · 그대로)', (select case when stage = 'public' then 1 else 0 end from public.ach_conf where id = 1)
order by no;
