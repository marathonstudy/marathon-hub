-- ============================================================
--  migration-155-db-load.sql — 20261211c · 154 다음 · 여러 번 실행해도 됨 · 함수 배포 없음
--  슈파베이스 과부하 줄이기(12-11 13시 DB 멈춤 · NANO) — 결과는 그대로 · 덜 읽고 덜 다시 셈
--   ① app_records 에 반 목록 칸(cls · cls_old) — 큰 기록(data · old jsonb)을 열지 않고 반 목록만 읽게(트리거가 저장할 때 채움 · 한 번 채워 넣기)
--   ② 학생 통계 트리거(online_stats_rec)는 기록(data · old · fetched_at)이 바뀔 때만 — 차례 표시(next_try)만 바꿀 때 _online_calc 를 돌리지 않음
--   ③ app_sync_due — 차례가 될 수 있는 학생만 먼저 거르고(가장 짧은 간격 30분) 그 학생만 반 · 온라인 · 최종본 검사 · 한 번에 40명까지 · 겹쳐 돌면 둘째는 빈손(잠금)
--   ④ award_due — 지난달 셈이 저장 안 됐을 때 매분 전체 학생을 다시 읽지 않음: 30분에 한 번 · 그달 3번까지(그다음은 코치룸 [다시 계산])
--   ⑤ share_past_due · share_past_save · _online_class_meta · _online_sync_frozen — 반 목록 칸으로(같은 결과) · 부를 반이 없으면 3시간 쉼
--   ⑥ 실시간(supabase_realtime) — 코치룸이 듣지 않는 표는 뺌(sync.js TABLES 만 남김)
-- ============================================================

/* ---------- 0. 잠금 · 쉬는 시각 표 ---------- */
create table if not exists public.sync_gate (
  key text primary key,
  at  timestamptz not null default now()
);
alter table public.sync_gate enable row level security;
revoke all on public.sync_gate from anon, authenticated;

create table if not exists public.award_try (
  month date primary key,
  tries integer not null default 0,
  at    timestamptz
);
alter table public.award_try enable row level security;
revoke all on public.award_try from anon, authenticated;

/* ---------- 1. 반 목록 칸 ---------- */
alter table public.app_records add column if not exists cls jsonb not null default '[]'::jsonb;
alter table public.app_records add column if not exists cls_old jsonb not null default '[]'::jsonb;

create or replace function public._app_rec_cls()
returns trigger language plpgsql set search_path = public as $$
begin
  new.cls := case when jsonb_typeof(new.data -> 'classes') = 'array' then new.data -> 'classes' else '[]'::jsonb end;
  new.cls_old := case when jsonb_typeof(new.old) = 'object' and jsonb_typeof(new.old -> 'classes') = 'array' then new.old -> 'classes' else '[]'::jsonb end;
  return new;
end;
$$;
revoke all on function public._app_rec_cls() from public, anon, authenticated;
drop trigger if exists app_rec_cls on public.app_records;
create trigger app_rec_cls before insert or update of data, old on public.app_records
  for each row execute function public._app_rec_cls();

/* ---------- 2. 학생 통계 트리거 — 기록이 바뀔 때만(차례 표시 · 실패 표시만 바뀌면 다시 셈하지 않음 · 날이 바뀐 셈은 원래대로 화면이 부를 때) ---------- */
drop trigger if exists online_stats_rec on public.app_records;
create trigger online_stats_rec after insert or update of data, old, fetched_at on public.app_records
  for each row execute function public._online_stats_rec_trg();

/* 한 번 채워 넣기 — 반 목록 칸만(위 트리거는 cls 만 바꿀 때 돌지 않음) */
update public.app_records a
   set cls = case when jsonb_typeof(a.data -> 'classes') = 'array' then a.data -> 'classes' else '[]'::jsonb end,
       cls_old = case when jsonb_typeof(a.old) = 'object' and jsonb_typeof(a.old -> 'classes') = 'array' then a.old -> 'classes' else '[]'::jsonb end
 where a.cls is distinct from (case when jsonb_typeof(a.data -> 'classes') = 'array' then a.data -> 'classes' else '[]'::jsonb end)
    or a.cls_old is distinct from (case when jsonb_typeof(a.old) = 'object' and jsonb_typeof(a.old -> 'classes') = 'array' then a.old -> 'classes' else '[]'::jsonb end);

create index if not exists app_records_next_try_idx on public.app_records (next_try) where next_try is not null;
create index if not exists app_records_fetched_idx on public.app_records (fetched_at);

/* ---------- 3. 반 목록 칸을 쓰는 함수(143 과 같은 글 · 큰 기록 대신 cls · cls_old) ---------- */
create or replace function public._online_sync_frozen(p_sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with mine as (
    select s.class_name as cn from public.students s where s.id = p_sid and coalesce(s.class_name, '') <> ''
    union select m.class_name from public.class_members m where m.student_id = p_sid
  )
  select coalesce((public._online_b_conf() ->> 'freeze')::boolean, false)
     and exists (select 1 from mine)
     and not exists (select 1 from mine x
                      where not exists (select 1 from public.classes k join public.online_class_final f on f.class_name = k.name
                                         where k.name = x.cn and k.kind = 'online'))
     and not exists (select 1 from public.app_records r,
                       jsonb_array_elements(r.cls) c0,
                       lateral (select public._mh_meta(c0) as c) e
                      where r.student_id = p_sid and jsonb_typeof(c0) = 'object'
                        and coalesce(c ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$'
                        and (c ->> 'closeDate')::date >= (now() at time zone 'Asia/Seoul')::date);
$$;
revoke all on function public._online_sync_frozen(uuid) from public, anon, authenticated;

create or replace function public._online_class_meta(p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare aid text; m jsonb; p public.online_class_period;
begin
  select app_class_id::text into aid from public.classes where name = p_class;
  if aid is null then return null; end if;
  select q.x into m from (
    select x from public._online_roster_ever(p_class) r(id)
      join public.app_records a on a.student_id = r.id
      cross join lateral jsonb_array_elements(
        (a.cls || a.cls_old)) x
     where jsonb_typeof(x) = 'object' and coalesce(x ->> 'id', '') = aid
       and coalesce(x ->> 'openDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(x ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$'
     order by a.fetched_at desc nulls last
     limit 1) q;
  m := public._mh_meta(m, p_class);                         /* 143 — 월별 마라톤은 그 달 1일 ~ 말일 */
  if m is not null then
    insert into public.online_class_period as t (class_name, app_class_id, open_d, close_d, title, info, seen_at)
    values (p_class, aid, (m ->> 'openDate')::date, (m ->> 'closeDate')::date, left(coalesce(m ->> 'title', ''), 80),
            jsonb_build_object('off', m -> 'off', 'th', m -> 'refundThreshold', 'has', m -> 'hasSections', 'app_open', m -> 'appOpenDate', 'app_close', m -> 'appCloseDate'), now())
    on conflict (class_name) do update set app_class_id = excluded.app_class_id, open_d = excluded.open_d, close_d = excluded.close_d,
      title = excluded.title, info = excluded.info, seen_at = now();
  end if;
  select * into p from public.online_class_period where class_name = p_class and app_class_id = aid;
  if not found then return jsonb_build_object('app_id', aid); end if;
  return jsonb_build_object('app_id', aid, 'open', to_char(p.open_d, 'YYYY-MM-DD'), 'close', to_char(p.close_d, 'YYYY-MM-DD'), 'title', p.title,
                            'th', p.info -> 'th', 'has', p.info -> 'has', 'off', p.info -> 'off');
end;
$$;
revoke all on function public._online_class_meta(text) from public, anon, authenticated;

create or replace function public.share_past_due(p_limit integer default 3)
returns jsonb language plpgsql security definer set search_path = public as $$
declare dayn int; lim int; out jsonb;
begin
  select coalesce(sum(n), 0) into dayn from public.online_final_log where day = (now() at time zone 'Asia/Seoul')::date and kind = 'share_call';
  lim := least(greatest(coalesce(p_limit, 3), 0), 30 - dayn);
  if lim <= 0 then return '[]'::jsonb; end if;
  if exists (select 1 from public.sync_gate g where g.key = 'share_past_empty' and g.at > now() - interval '3 hours') then return '[]'::jsonb; end if;   /* 155 — 지난번에 부를 반이 없었으면 3시간 쉼 */
  with c as (
    select (x ->> 'id')::bigint as id, max(left(coalesce(x ->> 'title', ''), 80)) as title, count(distinct a.student_id) as k
      from public.app_records a
      join public.student_links l on l.student_id = a.student_id and l.app_user_id is not null
      join public.students s on s.id = a.student_id and not s.archived
      cross join lateral jsonb_array_elements(
        (a.cls || a.cls_old)) x
     where jsonb_typeof(x) = 'object' and coalesce(x ->> 'id', '') ~ '^\d{1,15}$'
     group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title) order by c.k desc, c.id desc), '[]'::jsonb) into out
    from (select * from c
           where not exists (select 1 from public.share_class_seen z where z.app_class_id = c.id
                              and (z.done or z.tries >= 3 or z.last_at > now() - interval '20 hours'))
           order by c.k desc, c.id desc limit lim) c;
  if out = '[]'::jsonb then
    insert into public.sync_gate (key, at) values ('share_past_empty', now()) on conflict (key) do update set at = now();
  end if;
  return out;
end;
$$;
revoke all on function public.share_past_due(integer) from public, anon, authenticated;
grant execute on function public.share_past_due(integer) to service_role;

create or replace function public.share_past_save(p_app_class bigint, p_title text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; v_uid bigint; tok text; x record; n int := 0; ttl text := left(coalesce(p_title, ''), 80); od date;
begin
  if p_app_class is null or p_app_class <= 0 then return jsonb_build_object('ok', false); end if;
  perform public._online_final_add('share_call', 1);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    insert into public.share_class_seen as z (app_class_id, title, tries, last_at) values (p_app_class, ttl, 1, now())
    on conflict (app_class_id) do update set tries = z.tries + 1, last_at = now();
    return jsonb_build_object('ok', false, 'failed', true);
  end if;
  for r in select * from jsonb_array_elements(p_rows) limit 500 loop
    v_uid := case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end;
    tok := btrim(coalesce(r ->> 'share', ''));
    if v_uid is null or v_uid <= 0 or tok !~ '^[A-Za-z0-9_-]{8,128}$' then continue; end if;
    insert into public.app_roster_share (app_class_id, uid, token) values (p_app_class, v_uid, tok)
    on conflict (app_class_id, uid) do update set token = excluded.token, seen_at = now();
    for x in
      select l.student_id, coalesce(l.app_share_code, '') cur, s.class_name,
             (select m from jsonb_array_elements(
                (a.cls || a.cls_old)) m
               where jsonb_typeof(m) = 'object' and m ->> 'id' = p_app_class::text limit 1) as meta
        from public.student_links l
        join public.students s on s.id = l.student_id and not s.archived
        join public.app_records a on a.student_id = l.student_id
       where l.app_user_id = v_uid
    loop
      if x.meta is null or tok = x.cur then continue; end if;                                             /* 그 반을 기록에 가진 학생만 · 지금 쓰는 토큰은 빼고 */
      if exists (select 1 from public.classes k where k.name = x.class_name and k.app_class_id = p_app_class) then continue; end if;   /* 지금 반 */
      od := public._odate(public._mh_meta(x.meta) ->> 'openDate');
      insert into public.student_share_hist as h (student_id, token, label, app_class_id, title, open_d)
      values (x.student_id, tok, left(coalesce((select k.name from public.classes k where k.app_class_id = p_app_class order by k.name limit 1), nullif(ttl, ''), nullif(x.meta ->> 'title', ''), '지난 반'), 80),
              p_app_class, left(coalesce(nullif(x.meta ->> 'title', ''), ttl), 80), od)
      on conflict (student_id, token) do update set app_class_id = coalesce(h.app_class_id, excluded.app_class_id),
        title = case when h.title = '' then excluded.title else h.title end, open_d = coalesce(h.open_d, excluded.open_d);
      n := n + 1;
    end loop;
  end loop;
  insert into public.share_class_seen as z (app_class_id, title, done, tries, n, last_at) values (p_app_class, ttl, true, 0, n, now())
  on conflict (app_class_id) do update set done = true, n = excluded.n, title = excluded.title, last_at = now();
  if n > 0 then perform public._online_final_add('share_past', n); end if;
  return jsonb_build_object('ok', true, 'n', n);
end;
$$;
revoke all on function public.share_past_save(bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.share_past_save(bigint, text, jsonb) to service_role;

/* ---------- 4. 받을 차례(137 을 고침) — 같은 규칙 · 거르는 순서만 ---------- */
create or replace function public.app_sync_due(p_now timestamptz default now(), p_limit integer default 60)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
  kst timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  fz boolean := coalesce((public._online_b_conf() ->> 'freeze')::boolean, false);
  out jsonb;
begin
  if extract(hour from kst) >= 1 and extract(hour from kst) < 6 then
    return jsonb_build_object('night', true, 'students', '[]'::jsonb);
  end if;
  /* 155 — 같은 일이 겹쳐 돌면(5분 자동 + 다른 부름) 둘째는 빈손 */
  if not pg_try_advisory_xact_lock(hashtext('app_sync_due')) then
    return jsonb_build_object('night', false, 'busy', true, 'students', '[]'::jsonb);
  end if;
  with pre as materialized (
    /* 차례가 될 수 있는 학생만(가장 짧은 간격 30분) — 반 · 온라인 · 최종본 검사는 이 학생만 */
    select s.id, coalesce(s.class_name, '') cn, s.start_on, l.app_share_code share, l.app_user_id uid, (l.app_user_id is not null and l.app_fill_at is null) fill, r.fetched_at, r.next_try
      from public.students s
      join public.student_links l on l.student_id = s.id and (l.app_share_code <> '' or l.app_user_id is not null)
      left join public.app_records r on r.student_id = s.id
     where not s.archived
       and case when r.next_try is not null then r.next_try <= nw
                when r.fetched_at is null then true
                else r.fetched_at <= nw - interval '30 minutes' end
  ), act as materialized (
    select c.cn, public._app_class_active(c.cn, kst::date) as on_ from (select distinct cn from pre) c
  ), base as materialized (
    select p.id, p.share, p.uid, p.start_on, p.fill, p.fetched_at, p.next_try, public._online_only(p.id) onl, coalesce(a.on_, false) on_
      from pre p left join act a on a.cn = p.cn
     where not (case when fz then public._online_sync_frozen(p.id) else false end)          /* 137 — 최종본만 남은 학생은 다시 받지 않음(스위치 freeze) */
  ), pick as (
    select * from base b
     where case when b.next_try is not null then b.next_try <= nw
                when b.fetched_at is null then true
                else b.fetched_at <= nw - (case when b.onl then interval '1 hour' when b.on_ then interval '30 minutes' else interval '24 hours' end) end
     order by (b.fetched_at is null) desc, b.onl, b.fetched_at nulls first, b.id
     limit greatest(1, least(40, coalesce(p_limit, 60)))                                     /* 155 — 한 번에 40명까지(나눠 돌기) */
  ), mark as (
    insert into public.app_records (student_id, next_try)
    select id, nw + interval '10 minutes' from pick
    on conflict (student_id) do update set next_try = excluded.next_try
    returning student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'share', p.share, 'uid', p.uid, 'start', p.start_on, 'fill', p.fill, 'online', p.onl)), '[]'::jsonb) into out
    from pick p join mark m on m.student_id = p.id;
  return jsonb_build_object('night', false, 'students', out);
end;
$$;
revoke all on function public.app_sync_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.app_sync_due(timestamptz, integer) to service_role;

/* ---------- 5. 루틴 우수자 셈할 학생(077 을 고침) — 자동은 30분에 한 번 · 그달 3번까지 ---------- */
create or replace function public.award_due(p_now timestamptz, p_month date default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  k timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  m date := coalesce(date_trunc('month', p_month)::date, public._award_prev(p_now));
  e date := (m + interval '1 month')::date - 1;
  t int;
begin
  if p_month is null and (k < date_trunc('month', k) + interval '8 hours' or exists (select 1 from public.award_runs r where r.month = m)) then
    return jsonb_build_object('ok', true, 'month', null, 'students', '[]'::jsonb);
  end if;
  if p_month is null then
    /* 155 — 셈이 저장되지 않으면(함수 시간 초과 등) 매분 전체를 다시 읽던 것을 막음 */
    insert into public.award_try as w (month, tries, at) values (m, 1, coalesce(p_now, now()))
    on conflict (month) do update set tries = w.tries + 1, at = excluded.at
     where w.tries < 3 and w.at <= coalesce(p_now, now()) - interval '30 minutes'
    returning tries into t;
    if t is null then return jsonb_build_object('ok', true, 'month', null, 'wait', true, 'students', '[]'::jsonb); end if;
  end if;
  return jsonb_build_object('ok', true, 'month', m, 'from', m, 'to', e, 'prev', (m - interval '1 month')::date, 'students', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'name', s.name, 'class', s.class_name,
             'share', coalesce(nullif(l.app_share_code, ''), ''),
             'startOn', coalesce(s.start_on::text, ''),
             'fix', coalesce((select jsonb_object_agg(f.day::text, f.status)
                                from (select distinct on (h.day) h.day, h.status from public.hw_fixes h
                                       where h.student_id = s.id and h.day >= (m - interval '1 month')::date and h.day <= e
                                       order by h.day, h.id desc) f
                               where f.status <> 'app'), '{}'::jsonb),
             'rec', case when r.data is not null then jsonb_build_object('calendar', coalesce(r.data -> 'calendar', '[]'::jsonb), 'history', coalesce(r.data -> 'history', '[]'::jsonb)) end
           ) order by s.class_name, s.name)
      from public.students s
      left join public.student_links l on l.student_id = s.id
      left join public.app_records r on r.student_id = s.id
     where not s.archived and btrim(coalesce(s.class_name, '')) <> ''
       and (s.start_on is null or s.start_on <= e)
       and (s.left_on is null or s.left_on >= m)), '[]'::jsonb));
end;
$$;
revoke all on function public.award_due(timestamptz, date) from public, anon, authenticated;
grant execute on function public.award_due(timestamptz, date) to service_role;

/* ---------- 6. 실시간 — 코치룸(admin/sync.js TABLES)이 듣는 표만 남김 ---------- */
do $$
declare t text;
  keep text[] := array['students', 'student_links', 'entries', 'week_common', 'class_notices', 'published', 'sent',
    'tb_issues', 'tb_bills', 'tb_bill_notices', 'tb_refunds', 'tb_class_dates', 'tb_stock_moves', 'tb_orders',
    'student_cards', 'student_grades', 'student_notes', 'note_photos', 'classes',
    'class_weeks', 'lesson_videos', 'class_files', 'lesson_summaries', 'review_tests', 'review_submissions',
    'report_skips', 'care_checks', 'attend_checks', 'hw_fixes', 'review_notes'];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  for t in select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename <> all(keep) loop
    execute format('alter publication supabase_realtime drop table public.%I', t);
  end loop;
end;
$$;

/* ---------- 확인 — 모두 true ---------- */
select '반 목록 칸' as what, (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_records' and column_name = 'cls'))::text as ok
union all select '반 목록 칸 채움', (not exists (select 1 from public.app_records a where a.cls is distinct from (case when jsonb_typeof(a.data -> 'classes') = 'array' then a.data -> 'classes' else '[]'::jsonb end)))::text
union all select '통계 트리거 — 기록 바뀔 때만', (exists (select 1 from pg_trigger where tgname = 'online_stats_rec' and tgattr::text <> ''))::text
union all select '잠금 표', (to_regclass('public.sync_gate') is not null and to_regclass('public.award_try') is not null)::text;
