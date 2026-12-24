/* ============================================================
   migration-213 — 러닝노트 달성 목표 (20261225d · 212 다음 · 다시 실행해도 안전)
   무엇:
   ① 달성 목표(단계형) — 숫자 기준은 설정 표 ach_conf.rules 한 곳
      과제 제출 1 · 10 · 30 · 50 · 100 · 200 · 300개 / 정시 연속(주말 · 과제 없던 날 · 면제는 건너뜀) 5 · 10 · 20 · 30 · 60일
      월간 배지 첫 배지 · 2 · 3 · 6 · 12달 연속 / 오답정리 100점 5 · 20 · 50회 / 지문 장악 100점 5 · 20 · 50회
      한 달 정답률 70 · 80 · 90%(끝난 달 · 그 달 문항 min_q 이상) / 우수자 도전 첫 참여 · 첫 수상 · 3회 수상 / 주말 복습 제출 4 · 12회
   ② 계산은 서버에서 저장 — 함수 achieve(예약)가 학생 몇 명씩 · 화면과 같은 JS(app-week · ability · note-stats)로 제출 수 · 정시 · 100점 · 정답률 · 주말
      월간 배지 · 우수자는 이 SQL 이 이미 있는 계산(_badge_box 의 months · king_weeks + _king_shown · king_challenges)으로
      새 앱 기록이 들어오면 그 학생만(ach_due · app_records 트리거) · 하루 두 번(한국 3:08 · 13:08) 수업 중 학생 전체 · 예약 10분마다 8분째(동기화 0 · 2 · 3분 · pdf-cover 1 · 4분과 안 겹침)
      달성 날짜(그 수를 처음 넘은 날) 저장 · 한 번 달성한 것은 유지(다음 계산이 지우지 않음) · 원장만 코치룸에서 잘못된 달성 취소(ach_cancel · 되살리기도)
   ③ 공개 단계 ach_conf.stage — 처음 'staff'(코치룸만) · 'public' 이면 학생 · 학부모 화면(hub_achieve)에 보임
      바꾸기: update public.ach_conf set stage = 'public' where id = 1;
   ④ 화면은 저장된 결과만 읽음(hub_achieve · staff_achieve) — 페이지 열 때 1년 치 계산 없음
   학생 정보 · 키 · 번호 없음 · 지우는 문장은 계산 대기 줄 정리만 · 앱(Replit) 그대로
   순서: 함수 achieve 새로 배포 → 이 SQL(끝에 수업 중 학생 전체를 계산 대기 줄에 넣음)
   ============================================================ */

/* ---------- 설정 표 — 공개 단계 · 숫자 기준 한 곳 ---------- */
create table if not exists public.ach_conf (
  id         integer primary key default 1 check (id = 1),
  stage      text not null default 'staff' check (stage in ('staff', 'public')),
  rules      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.ach_conf enable row level security;
revoke all on table public.ach_conf from public, anon, authenticated;
insert into public.ach_conf (id, stage, rules) values (1, 'staff', '{
  "sub":      {"levels": [1, 10, 30, 50, 100, 200, 300], "unit": "개"},
  "ontime":   {"levels": [5, 10, 20, 30, 60], "unit": "일"},
  "month":    {"levels": [1, 2, 3, 6, 12], "unit": "달"},
  "wa100":    {"levels": [5, 20, 50], "unit": "회"},
  "tc100":    {"levels": [5, 20, 50], "unit": "회"},
  "rate":     {"levels": [70, 80, 90], "unit": "%", "min_q": 30},
  "king_try": {"levels": [1], "unit": "회"},
  "king_win": {"levels": [1, 3], "unit": "회"},
  "wkend":    {"levels": [4, 12], "unit": "회"}
}'::jsonb) on conflict (id) do nothing;

/* 분류 순서(화면 순서) */
create or replace function public._ach_cats()
returns table (cat text, o integer) language sql immutable as $$
  select * from (values ('sub', 1), ('ontime', 2), ('month', 3), ('wa100', 4), ('tc100', 5), ('rate', 6), ('king_try', 7), ('king_win', 8), ('wkend', 9)) v(cat, o)
$$;
create or replace function public._ach_rules()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select rules from public.ach_conf where id = 1), '{}'::jsonb)
$$;
/* 이름(달성한 것) · 할 일(곧 달성) — 비유 없이 「무엇을 몇 번」 */
create or replace function public._ach_label(p_cat text, p_n integer)
returns text language sql immutable as $$
  select case p_cat
    when 'sub' then '과제 ' || p_n || '개 제출'
    when 'ontime' then '정시 제출 ' || p_n || '일 연속'
    when 'month' then case when p_n = 1 then '월간 배지 첫 획득' else '월간 배지 ' || p_n || '달 연속' end
    when 'wa100' then '오답정리 100점 ' || p_n || '회'
    when 'tc100' then '지문 장악 100점 ' || p_n || '회'
    when 'rate' then '한 달 정답률 ' || p_n || '%'
    when 'king_try' then case when p_n = 1 then '우수자 도전 첫 참여' else '우수자 도전 ' || p_n || '회' end
    when 'king_win' then case when p_n = 1 then '우수자 첫 수상' else '우수자 ' || p_n || '회 수상' end
    when 'wkend' then '주말 복습 ' || p_n || '회 제출'
    else p_cat || ' ' || p_n end
$$;
create or replace function public._ach_act(p_cat text, p_n integer)
returns text language sql immutable as $$
  select case p_cat
    when 'sub' then p_n || '개 제출하기'
    when 'ontime' then '정시 제출 ' || p_n || '일 연속 하기'
    when 'month' then case when p_n = 1 then '월간 배지 받기' else '월간 배지 ' || p_n || '달 연속 받기' end
    when 'wa100' then '오답정리 100점 ' || p_n || '회 받기'
    when 'tc100' then '지문 장악 100점 ' || p_n || '회 받기'
    when 'rate' then '한 달 정답률 ' || p_n || '% 넘기기'
    when 'king_try' then case when p_n = 1 then '우수자 도전하기' else '우수자 ' || p_n || '회 도전하기' end
    when 'king_win' then case when p_n = 1 then '우수자 수상하기' else '우수자 ' || p_n || '회 수상하기' end
    when 'wkend' then '주말 복습 ' || p_n || '회 제출하기'
    else p_cat || ' ' || p_n end
$$;
/* 목표 목록 — 설정 표에서 */
create or replace function public._ach_goals()
returns table (cat text, n integer, key text, ord integer, label text, act text, unit text)
language sql stable security definer set search_path = public as $$
  select c.cat, l.v::int, c.cat || '_' || l.v, c.o * 100 + l.i::int, public._ach_label(c.cat, l.v::int), public._ach_act(c.cat, l.v::int),
         coalesce(public._ach_rules() -> c.cat ->> 'unit', '')
    from public._ach_cats() c
    cross join lateral jsonb_array_elements_text(case when jsonb_typeof(public._ach_rules() -> c.cat -> 'levels') = 'array' then public._ach_rules() -> c.cat -> 'levels' else '[]'::jsonb end) with ordinality l(v, i)
   where l.v ~ '^\d{1,4}$' and l.v::int > 0
$$;
revoke all on function public._ach_goals() from public, anon, authenticated;
revoke all on function public._ach_rules() from public, anon, authenticated;

/* ---------- 계산값 · 달성 · 본 것 · 계산 대기 ---------- */
create table if not exists public.ach_metrics (
  student_id uuid primary key references public.students(id) on delete cascade,
  m          jsonb not null default '{}'::jsonb,     /* 값: sub · ontime_best · ontime_cur · wa100 · tc100 · rate_best · rate_months · wkend · month_best · month_cur · month_n · king_try · king_win */
  hits       jsonb not null default '{}'::jsonb,     /* 목표마다 처음 넘은 날 { sub_100: 'YYYY-MM-DD' } */
  at         timestamptz not null default now(),
  err        text not null default ''
);
create table if not exists public.ach_done (
  id          bigserial primary key,
  student_id  uuid not null references public.students(id) on delete cascade,
  key         text not null,
  cat         text not null,
  n           integer not null,
  got_on      date not null,                         /* 달성 날짜 */
  at          timestamptz not null default now(),    /* 서버가 처음 알아챈 때(축하 화면은 이 뒤 · 본 것 ach_seen 기준) */
  canceled_at timestamptz,
  canceled_by text not null default '',
  constraint ach_done_one unique (student_id, key)
);
create index if not exists ach_done_sid_idx on public.ach_done (student_id, got_on);
create table if not exists public.ach_seen (
  student_id uuid primary key references public.students(id) on delete cascade,
  seen_to    timestamptz not null default now()
);
create table if not exists public.ach_due (
  student_id uuid primary key references public.students(id) on delete cascade,
  due_at     timestamptz not null default now(),
  taken_at   timestamptz,
  tries      integer not null default 0
);
do $$ declare t text; begin
  foreach t in array array['ach_metrics', 'ach_done', 'ach_seen', 'ach_due'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;

/* 새 앱 기록 → 그 학생만 계산 대기 */
create or replace function public._ach_rec_trg()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.data is not distinct from old.data and new.old is not distinct from old.old then return new; end if;
  insert into public.ach_due (student_id, due_at) values (new.student_id, now())
  on conflict (student_id) do update set due_at = now();
  return new;
exception when others then return new;      /* 달성 계산이 앱 기록 저장을 막지 않게 */
end;
$$;
drop trigger if exists app_records_ach on public.app_records;
create trigger app_records_ach after insert or update on public.app_records for each row execute function public._ach_rec_trg();

/* 하루 두 번 — 수업 중(보관 안 된) 학생 중 앱 기록이 있는 학생 전체 */
create or replace function public.ach_mark_all()
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.ach_due (student_id, due_at)
  select a.student_id, now() from public.app_records a join public.students s on s.id = a.student_id
   where not coalesce(s.archived, false) and a.data is not null
  on conflict (student_id) do update set due_at = now(), tries = 0;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.ach_mark_all() from public, anon, authenticated;

/* ---------- 함수 achieve 가 가져감(학생 몇 명 · 앱 기록 · 옛 기록 · 조교가 고친 칸 · 기준 · 오늘) ---------- */
create or replace function public.ach_take(p_limit integer default 8)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rows jsonb;
begin
  delete from public.ach_due where tries >= 5;                                              /* 5번 안 되면 다음 하루 두 번 계산 때 다시 */
  with p as (
    select d.student_id from public.ach_due d
     where d.due_at <= now() and (d.taken_at is null or d.taken_at < now() - interval '10 minutes')
     order by d.due_at limit least(greatest(coalesce(p_limit, 8), 1), 30)
     for update skip locked
  ), m as (
    update public.ach_due d set taken_at = now(), tries = d.tries + 1 from p where d.student_id = p.student_id returning d.student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('sid', m.student_id, 'data', a.data,
                                               'old', case when jsonb_typeof(a.old) = 'object' then a.old end,
                                               'fix', coalesce(public._hw_fix_view(m.student_id), '{}'::jsonb))), '[]'::jsonb)
    into rows from m left join public.app_records a on a.student_id = m.student_id;
  return jsonb_build_object('today', to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'), 'rules', public._ach_rules(), 'rows', rows);
end;
$$;
revoke all on function public.ach_take(integer) from public, anon, authenticated;
grant execute on function public.ach_take(integer) to service_role;

/* 서버에 이미 있는 계산 — 월간 배지(_badge_box months · 완주증 · 루틴 상) · 우수자(_king_shown · 도전) */
create or replace function public._ach_server(p_sid uuid, p_today date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare R jsonb := public._ach_rules(); ms text[]; run int := 0; best int := 0; prev date; d date; hits jsonb := '{}'::jsonb;
        lv jsonb; x text; cur int := 0; tr date[]; wn date[]; k int;
begin
  select coalesce(array_agg(m order by m), '{}') into ms from jsonb_array_elements_text(coalesce(public._badge_box(p_sid) -> 'months', '[]'::jsonb)) m where m ~ '^\d{4}-\d{2}$';
  lv := coalesce(R -> 'month' -> 'levels', '[]'::jsonb);
  foreach x in array ms loop
    d := (x || '-01')::date;
    run := case when prev is not null and d = (prev + interval '1 month')::date then run + 1 else 1 end;
    prev := d; best := greatest(best, run);
    for k in select v::int from jsonb_array_elements_text(lv) v where v ~ '^\d{1,4}$' loop
      if run >= k and not hits ? ('month_' || k) then hits := hits || jsonb_build_object('month_' || k, to_char((d + interval '1 month - 1 day')::date, 'YYYY-MM-DD')); end if;
    end loop;
  end loop;
  /* 지금 이어지는 달 — 마지막 배지가 지난달 또는 이번 달이면 */
  cur := case when prev is not null and prev >= (date_trunc('month', p_today) - interval '1 month')::date then run else 0 end;
  select coalesce(array_agg(((c.created_at at time zone 'Asia/Seoul')::date) order by c.created_at), '{}') into tr
    from public.king_challenges c where c.student_id = p_sid and c.canceled_at is null;
  select coalesce(array_agg(k2.lesson_day order by k2.lesson_day), '{}') into wn
    from public.king_weeks k2 where k2.picked = p_sid and k2.status = 'picked' and public._king_shown(k2.id);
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

/* 결과 저장 — [{ sid, v, hits } | { sid, err }] · 새로 달성한 수 */
create or replace function public.ach_save(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; sid uuid; t date := (now() at time zone 'Asia/Seoul')::date; sv jsonb; v jsonb; h jsonb; js jsonb; n int := 0; c int;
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
    /* JS 가 센 것 — 그 분류 키만 · 날짜 모양 · 오늘까지만 */
    js := '{}'::jsonb;
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into js
      from jsonb_each(case when jsonb_typeof(r -> 'hits') = 'object' then r -> 'hits' else '{}'::jsonb end) e
     where e.key ~ '^(sub|ontime|wa100|tc100|rate|wkend)_\d{1,4}$' and jsonb_typeof(e.value) = 'string'
       and (e.value #>> '{}') ~ '^\d{4}-\d{2}-\d{2}$' and (e.value #>> '{}')::date between date '2020-01-01' and t;
    v := '{}'::jsonb;
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v
      from jsonb_each(case when jsonb_typeof(r -> 'v') = 'object' then r -> 'v' else '{}'::jsonb end) e
     where e.key in ('sub', 'ontime_best', 'ontime_cur', 'wa100', 'tc100', 'rate_best', 'rate_months', 'wkend') and jsonb_typeof(e.value) = 'number';
    sv := public._ach_server(sid, t);
    v := v || coalesce(sv -> 'v', '{}'::jsonb);
    h := js || coalesce(sv -> 'hits', '{}'::jsonb);
    insert into public.ach_metrics (student_id, m, hits, at, err) values (sid, v, h, now(), '')
    on conflict (student_id) do update set m = excluded.m, hits = excluded.hits, at = now(), err = '';
    /* 새로 달성 — 한 번 달성한 것은 그대로(지우지 않음 · 취소한 것은 다시 넣지 않음) */
    insert into public.ach_done (student_id, key, cat, n, got_on)
    select sid, g.key, g.cat, g.n, (h ->> g.key)::date from public._ach_goals() g where h ? g.key
    on conflict (student_id, key) do nothing;
    get diagnostics c = row_count; n := n + c;
    delete from public.ach_due where student_id = sid and due_at <= coalesce(taken_at, now());
    update public.ach_due set taken_at = null where student_id = sid;
  end loop;
  return n;
end;
$$;
revoke all on function public.ach_save(jsonb) from public, anon, authenticated;
grant execute on function public.ach_save(jsonb) to service_role;

/* ---------- 화면에 줄 목록 — 목표마다 달성 여부 · 날짜 · 지금 값 ---------- */
create or replace function public._ach_view(p_sid uuid, p_staff boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare mv jsonb; out jsonb;
begin
  select x.m into mv from public.ach_metrics x where x.student_id = p_sid;
  if mv is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('key', g.key, 'cat', g.cat, 'n', g.n, 'label', g.label, 'act', g.act, 'unit', g.unit,
           'done', d.id is not null and d.canceled_at is null, 'on', case when d.canceled_at is null then d.got_on end,
           'val', coalesce((mv ->> case g.cat when 'ontime' then 'ontime_cur' when 'month' then 'month_cur' when 'rate' then 'rate_best' else g.cat end)::numeric, 0))
           || case when p_staff then jsonb_build_object('canceled', d.canceled_at is not null, 'by', coalesce(d.canceled_by, ''), 'got', d.got_on) else '{}'::jsonb end
           order by g.ord), '[]'::jsonb)
    into out
    from public._ach_goals() g left join public.ach_done d on d.student_id = p_sid and d.key = g.key
   where p_staff or d.canceled_at is null;
  return out;
end;
$$;
revoke all on function public._ach_view(uuid, boolean) from public, anon, authenticated;

/* 학생 · 학부모 — 공개 단계가 public 일 때만 · 계산 전이면 null(칸 숨김) */
create or replace function public.hub_achieve(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; role text; goals jsonb; soon jsonb; seen timestamptz; mon date := date_trunc('week', (now() at time zone 'Asia/Seoul'))::date;
begin
  if coalesce((select stage from public.ach_conf where id = 1), 'staff') <> 'public' then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  role := public._hub_role(p_code);
  goals := public._ach_view(s.id, false);
  if goals is null then return null; end if;
  /* 곧 달성 — 분류마다 아직 못 딴 가장 낮은 단계 · 가까운 순 3개 */
  select coalesce(jsonb_agg(x.j order by x.r desc, x.o), '[]'::jsonb) into soon from (
    select y.j, y.r, y.o from (
      select distinct on (g ->> 'cat') g as j, least((g ->> 'val')::numeric, (g ->> 'n')::numeric) / greatest((g ->> 'n')::numeric, 1) as r, o
        from jsonb_array_elements(goals) with ordinality e(g, o)
       where not (g ->> 'done')::boolean
         and not exists (select 1 from public.ach_done d where d.student_id = s.id and d.key = g ->> 'key' and d.canceled_at is not null)
       order by g ->> 'cat', (g ->> 'n')::int) y
     order by y.r desc, y.o limit 3) x;
  select seen_to into seen from public.ach_seen where student_id = s.id;
  return jsonb_build_object(
    'role', role, 'goals', goals, 'soon', soon,
    'done_n', (select count(*) from jsonb_array_elements(goals) g where (g ->> 'done')::boolean),
    'total', jsonb_array_length(goals),
    'week', coalesce((select jsonb_agg(jsonb_build_object('label', g.label, 'on', d.got_on) order by d.got_on, g.ord)
                        from public.ach_done d join public._ach_goals() g on g.key = d.key
                       where d.student_id = s.id and d.canceled_at is null and d.got_on >= mon), '[]'::jsonb),
    'fresh', case when role = 'student' then coalesce((select jsonb_agg(jsonb_build_object('key', d.key, 'label', g.label, 'on', d.got_on) order by d.got_on, g.ord)
                        from public.ach_done d join public._ach_goals() g on g.key = d.key
                       where d.student_id = s.id and d.canceled_at is null and (seen is null or d.at > seen)), '[]'::jsonb) else '[]'::jsonb end,
    'first', role = 'student' and seen is null,
    'at', (select at from public.ach_metrics where student_id = s.id));
end;
$$;
revoke all on function public.hub_achieve(text) from public;
grant execute on function public.hub_achieve(text) to anon, authenticated;

/* 학생이 축하 화면을 봄 — 학생 링크만 */
create or replace function public.hub_achieve_seen(p_code text)
returns boolean language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if coalesce((select stage from public.ach_conf where id = 1), 'staff') <> 'public' or public._hub_role(p_code) is distinct from 'student' then return false; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return false; end if;
  insert into public.ach_seen (student_id, seen_to) values (s.id, now()) on conflict (student_id) do update set seen_to = now();
  return true;
end;
$$;
revoke all on function public.hub_achieve_seen(text) from public;
grant execute on function public.hub_achieve_seen(text) to anon, authenticated;

/* 코치룸 학생 상세 — 단계와 상관없이 · 취소한 것도(원장만 취소 · 되살리기) */
create or replace function public.staff_achieve(p_sid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return jsonb_build_object('stage', coalesce((select stage from public.ach_conf where id = 1), 'staff'),
                            'goals', public._ach_view(p_sid, true),
                            'at', (select at from public.ach_metrics where student_id = p_sid),
                            'err', (select err from public.ach_metrics where student_id = p_sid),
                            'wait', exists (select 1 from public.ach_due where student_id = p_sid),
                            'can', public._real_teacher());
end;
$$;
revoke all on function public.staff_achieve(uuid) from public, anon;
grant execute on function public.staff_achieve(uuid) to authenticated;

create or replace function public.ach_cancel(p_sid uuid, p_key text, p_cancel boolean default true)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public._real_teacher() then raise exception '원장만 바꿀 수 있습니다.'; end if;
  update public.ach_done set canceled_at = case when coalesce(p_cancel, true) then now() end,
         canceled_by = case when coalesce(p_cancel, true) then lower(coalesce(auth.jwt() ->> 'email', '')) else '' end
   where student_id = p_sid and key = p_key;
  return found;
end;
$$;
revoke all on function public.ach_cancel(uuid, text, boolean) from public, anon;
grant execute on function public.ach_cancel(uuid, text, boolean) to authenticated;

/* ---------- 예약 — 10분마다 8분째 · 시간대별 몇 명 ---------- */
create or replace function public._ach_n(p_now timestamptz default now())
returns integer language sql immutable as $$
  select case when extract(hour from k) >= 23 or extract(hour from k) < 7 then 20
              when extract(hour from k) >= 18 then 4 else 8 end
  from (select p_now at time zone 'Asia/Seoul' as k) x
$$;
create or replace function public.achieve_cron(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.ach_due d where d.due_at <= p_now and (d.taken_at is null or d.taken_at < p_now - interval '10 minutes')) then return 0; end if;
  perform net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/achieve',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := jsonb_build_object('n', public._ach_n(p_now)), timeout_milliseconds := 60000);
  return 1;
end;
$$;
revoke all on function public.achieve_cron(timestamptz) from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'achieve') then perform cron.unschedule('achieve'); end if;
  if exists (select 1 from cron.job where jobname = 'achieve-daily') then perform cron.unschedule('achieve-daily'); end if;
end $$;
select cron.schedule('achieve', '8-58/10 * * * *', $job$ select public.achieve_cron(); $job$);
select cron.schedule('achieve-daily', '8 18,4 * * *', $job$ select public.ach_mark_all(); $job$);   /* 한국 3:08 · 13:08 */

/* 처음 — 수업 중 학생 전체 계산 대기 */
select public.ach_mark_all();

notify pgrst, 'reload schema';

/* ---------- 확인(숫자만) ---------- */
select 1 as no, '표 5개' as what, (select count(*)::int from information_schema.tables where table_schema = 'public' and table_name in ('ach_conf', 'ach_metrics', 'ach_done', 'ach_seen', 'ach_due')) as v
union all select 2, '공개 단계(0 코치룸만 · 1 학생 공개)', (select case when stage = 'public' then 1 else 0 end from public.ach_conf where id = 1)
union all select 3, '목표 수', (select count(*)::int from public._ach_goals())
union all select 4, '계산 대기 학생', (select count(*)::int from public.ach_due)
union all select 5, '예약 achieve · achieve-daily', (select count(*)::int from cron.job where jobname in ('achieve', 'achieve-daily'))
order by no;
