-- ============================================================
--  migration-240 — 현강 묶음에 반 공지도 (20261228d)
--
--  실행: 239 다음에 Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--  반 공지(class_notices · 반 · 주마다 한 줄)를 배부 자료와 같은 방식으로 묶는다
--    · 어느 반에서 쓰거나 고치거나 지워도 묶음의 모든 반 그 회차 주에 (대전은 그 반 수업 주) · 기본 공통
--    · 「이 반만」(hg_local) 공지는 다른 반이 고치거나 지워도 그대로 · [다시 공통으로] 때 이 반 글은 지우지 않고 보관(class_notice_parked)
--    · 휴강이면 그 반만 회차가 한 주 밀림(공지도 다음 수업 주로) · 그 주에 이미 공지가 있으면 옮기지 않음
--    · 관리자 경고 — 제목 · 본문 · 자료 이름에 다른 반의 알아볼 이름 · 요일+시각 · 그 회차 수업 날짜 → 그 반 코치룸에만(「확인 필요 n개」에 합산)
--    · 지금 있는 공지 — 같은 회차에 같은 제목 · 같은 본문이면 공통으로 잇고 다르면 각 반 「이 반만」(지우지 않음)
--  학생 · 학부모 화면 함수(class_notice_get · _notices_of)는 그대로(새 칸을 내보내지 않음)
--
--  되돌리기: 화면은 git revert. DB 는
--    drop trigger if exists class_notices_zhg on public.class_notices; drop trigger if exists class_notices_zhg_after on public.class_notices;
--    (공지 줄은 그대로 남음)
-- ============================================================


-- ------------------------------------------------------------
--  1. 칸 · 보관 표
-- ------------------------------------------------------------
alter table public.class_notices add column if not exists hg_key    uuid;
alter table public.class_notices add column if not exists hg_local  boolean not null default false;
alter table public.class_notices add column if not exists hg_no     integer;
alter table public.class_notices add column if not exists hg_origin text not null default '';
alter table public.class_notices add column if not exists hg_from   text not null default '';
alter table public.class_notices add column if not exists hg_act    text not null default '';
alter table public.class_notices add column if not exists hg_at     timestamptz;
alter table public.class_notices add column if not exists hg_ok     text;
create index if not exists class_notices_hg_key_idx on public.class_notices (hg_key) where hg_key is not null;

create table if not exists public.class_notice_parked (
  id          uuid primary key default gen_random_uuid(),
  notice_id   uuid,
  class_name  text not null,
  week_start  date not null,
  body        jsonb not null default '{}'::jsonb,
  parked_by   text not null default '',
  parked_at   timestamptz not null default now()
);
alter table public.class_notice_parked enable row level security;
drop policy if exists class_notice_parked_staff_read on public.class_notice_parked;
create policy class_notice_parked_staff_read on public.class_notice_parked for select to authenticated using (public.is_staff());


-- ------------------------------------------------------------
--  2. 글 · 표시 · 경고 도구
-- ------------------------------------------------------------
create or replace function public._hg_notice_text(n public.class_notices) returns text language sql immutable as $$
  select concat_ws(' ', n.title, n.special, n.curriculum, n.literature, n.reading, n.homework, n.notes,
    (select string_agg(coalesce(x ->> 'name', '') || ' ' || coalesce(x ->> 'title', ''), ' ')
       from jsonb_array_elements(coalesce(n.materials, '[]'::jsonb) || coalesce(n.videos, '[]'::jsonb)) x));
$$;
create or replace function public._hg_notice_sig(n public.class_notices) returns text language sql immutable as $$
  select md5(concat_ws('|', n.title, n.special, n.curriculum, n.literature, n.reading, n.homework, n.notes, n.materials::text, n.videos::text));
$$;
create or replace function public._hg_notice_name(n public.class_notices) returns text language sql immutable as $$
  select left(coalesce(nullif(btrim(n.title), ''), nullif(btrim(n.special), ''), nullif(btrim(n.curriculum), ''), '반 공지'), 40);
$$;

/* 다른 반 말 찾기 (자기 반 · 처음 쓴 반 빼고) — 239 의 _hg_warn 과 같은 기준 */
create or replace function public._hg_warn_text(p_class text, p_origin text, p_no integer, p_week date, p_text text)
returns text language plpgsql stable security definer set search_path = public as $$
declare g uuid; txt text; own text[]; m record; z record;
begin
  if p_no is null or p_class = p_origin then return null; end if;
  g := public._hg_gid(p_class);
  if g is null then return null; end if;
  txt := public._hg_norm(p_text);
  select coalesce(array_agg(o.t), '{}') into own from public._hg_terms(p_class, public._hg_date(p_class, p_week)) o;
  for m in select class_name from public.hg_members where group_id = g and class_name <> p_class order by sort, class_name loop
    for z in select * from public._hg_terms(m.class_name, public._hg_date(m.class_name, public._hg_week(m.class_name, p_no))) loop
      if z.t <> '' and not (z.t = any(own)) and position(z.t in txt) > 0 then return z.show; end if;
    end loop;
  end loop;
  return null;
end;
$$;
create or replace function public._hg_warn_notice(n public.class_notices)
returns text language sql stable security definer set search_path = public as $$
  select case when n.hg_key is null or n.hg_local or (n.hg_ok is not null and n.hg_ok = public._hg_notice_sig(n)) then null
              else public._hg_warn_text(n.class_name, n.hg_origin, n.hg_no, n.week_start, public._hg_notice_text(n)) end;
$$;


-- ------------------------------------------------------------
--  3. 반 사이 맞추기 (트리거)
-- ------------------------------------------------------------
create or replace function public._hg_notice_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public._hg_quiet() then return new; end if;
  if tg_op = 'UPDATE' then
    new.hg_key := old.hg_key; new.hg_local := old.hg_local; new.hg_no := old.hg_no; new.hg_origin := old.hg_origin; new.hg_ok := old.hg_ok;
    if old.hg_key is not null and public._hg_notice_sig(new) is distinct from public._hg_notice_sig(old) then
      new.hg_from := new.class_name; new.hg_act := case when new.hg_local then '이 반만 고침' else '고침' end; new.hg_at := now();
    else
      new.hg_from := old.hg_from; new.hg_act := old.hg_act; new.hg_at := old.hg_at;
    end if;
    return new;
  end if;
  new.hg_ok := null;
  if public._hg_gid(btrim(new.class_name)) is null then
    new.hg_key := null; new.hg_local := false; new.hg_no := null; new.hg_origin := ''; new.hg_from := ''; new.hg_act := ''; new.hg_at := null;
    return new;
  end if;
  new.hg_key := coalesce(new.hg_key, gen_random_uuid());
  new.hg_no := public._hg_no(btrim(new.class_name), new.week_start);
  new.hg_origin := btrim(new.class_name); new.hg_from := btrim(new.class_name);
  new.hg_act := case when new.hg_local then '이 반만' else '씀' end; new.hg_at := now();
  return new;
end;
$$;

/* 다른 반 그 회차 주에 같은 공지 — 그 주에 「이 반만」 공지가 있으면 그대로 · 다른 공지(공통 · 묶음 전)면 이 공지로 바꿈 */
create or replace function public._hg_notice_spread(r public.class_notices)
returns integer language plpgsql security definer set search_path = public as $$
declare g uuid := public._hg_gid(r.class_name); m record; w date; x public.class_notices; n integer := 0; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if g is null or r.hg_key is null or r.hg_no is null or r.hg_local then return 0; end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = g and class_name <> r.class_name loop
    w := public._hg_week(m.class_name, r.hg_no);
    continue when w is null;
    select * into x from public.class_notices where class_name = m.class_name and week_start = w;
    if found then
      continue when x.hg_local or x.hg_key = r.hg_key;
      update public.class_notices set bundle_id = r.bundle_id, title = r.title, curriculum = r.curriculum, literature = r.literature, reading = r.reading,
             homework = r.homework, notes = r.notes, special = r.special, materials = r.materials, videos = r.videos, visible = r.visible,
             updated_by = r.updated_by, hg_key = r.hg_key, hg_local = false, hg_no = r.hg_no, hg_origin = r.hg_origin,
             hg_from = r.hg_from, hg_act = r.hg_act, hg_at = r.hg_at, hg_ok = null
       where id = x.id;
    else
      insert into public.class_notices (bundle_id, class_name, week_start, title, curriculum, literature, reading, homework, notes, special, materials, videos, visible,
                                        updated_by, hg_key, hg_local, hg_no, hg_origin, hg_from, hg_act, hg_at)
      values (r.bundle_id, m.class_name, w, r.title, r.curriculum, r.literature, r.reading, r.homework, r.notes, r.special, r.materials, r.videos, r.visible,
              r.updated_by, r.hg_key, false, r.hg_no, r.hg_origin, r.hg_from, r.hg_act, r.hg_at);
    end if;
    n := n + 1;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  return n;
end;
$$;

create or replace function public._hg_notice_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_quiet() then return null; end if;
  if tg_op = 'INSERT' then perform public._hg_notice_spread(new); return null; end if;
  if tg_op = 'UPDATE' then
    if new.hg_key is null or new.hg_local then return null; end if;
    g := public._hg_gid(new.class_name);
    if g is null or (public._hg_notice_sig(new) is not distinct from public._hg_notice_sig(old) and new.visible is not distinct from old.visible) then return null; end if;
    perform set_config('app.hg_quiet', '1', true);
    update public.class_notices c set title = new.title, curriculum = new.curriculum, literature = new.literature, reading = new.reading,
           homework = new.homework, notes = new.notes, special = new.special, materials = new.materials, videos = new.videos, visible = new.visible,
           updated_by = new.updated_by, hg_from = new.hg_from, hg_act = new.hg_act, hg_at = new.hg_at
     where c.hg_key = new.hg_key and c.id <> new.id and not c.hg_local
       and c.class_name in (select class_name from public.hg_members where group_id = g);
    perform set_config('app.hg_quiet', q, true);
    perform public._hg_notice_spread(new);   /* 아직 없는 반 · 그 회차 다른 공통 공지 반에도 */
    return null;
  end if;
  if old.hg_key is null or old.hg_local then return null; end if;
  g := public._hg_gid(old.class_name);
  if g is null then return null; end if;
  perform set_config('app.hg_quiet', '1', true);
  delete from public.class_notices c where c.hg_key = old.hg_key and not c.hg_local
     and c.class_name in (select class_name from public.hg_members where group_id = g);
  perform set_config('app.hg_quiet', q, true);
  return null;
end;
$$;

drop trigger if exists class_notices_zhg on public.class_notices;
create trigger class_notices_zhg before insert or update on public.class_notices
  for each row execute function public._hg_notice_before();
drop trigger if exists class_notices_zhg_after on public.class_notices;
create trigger class_notices_zhg_after after insert or update or delete on public.class_notices
  for each row execute function public._hg_notice_after();


-- ------------------------------------------------------------
--  4. 휴강 → 공지도 그 반 새 회차 주로 (239 그대로 + 공지 · 그 주에 공지가 있으면 옮기지 않음)
-- ------------------------------------------------------------
create or replace function public._hg_realign(p_class text)
returns integer language plpgsql security definer set search_path = public as $$
declare r record; w date; n integer := 0; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_gid(p_class) is null then return 0; end if;
  perform set_config('app.hg_quiet', '1', true);
  perform set_config('app.hg_move', '1', true);
  for r in select id, hg_no, week_start from public.class_files where class_name = p_class and hg_no is not null loop
    w := public._hg_week(p_class, r.hg_no);
    if w is not null and w <> r.week_start then update public.class_files set week_start = w where id = r.id; n := n + 1; end if;
  end loop;
  for r in select id, hg_no, week_start from public.lesson_videos where class_name = p_class and hg_no is not null loop
    w := public._hg_week(p_class, r.hg_no);
    if w is not null and w <> r.week_start then update public.lesson_videos set week_start = w where id = r.id; n := n + 1; end if;
  end loop;
  /* 공지 — (반, 주) 하나뿐이라 뒤로 미는 것은 늦은 주부터 · 당기는 것은 이른 주부터 */
  for r in select id, hg_no, week_start from public.class_notices where class_name = p_class and hg_no is not null order by week_start desc loop
    w := public._hg_week(p_class, r.hg_no);
    if w is not null and w > r.week_start and not exists (select 1 from public.class_notices x where x.class_name = p_class and x.week_start = w) then
      update public.class_notices set week_start = w where id = r.id; n := n + 1;
    end if;
  end loop;
  for r in select id, hg_no, week_start from public.class_notices where class_name = p_class and hg_no is not null order by week_start loop
    w := public._hg_week(p_class, r.hg_no);
    if w is not null and w < r.week_start and not exists (select 1 from public.class_notices x where x.class_name = p_class and x.week_start = w) then
      update public.class_notices set week_start = w where id = r.id; n := n + 1;
    end if;
  end loop;
  perform set_config('app.hg_move', '', true);
  perform set_config('app.hg_quiet', q, true);
  return n;
end;
$$;


-- ------------------------------------------------------------
--  5. 화면 함수 (직원만)
-- ------------------------------------------------------------
/* 묶음 한 줄 — 239 그대로 + 반마다 공지 공통 · 이 반만 · 공지 경고(「확인 필요」에 합산 · kind = notice) */
create or replace function public.hg_status(p_class text, p_week date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g public.hg_groups; me public.hg_members; n integer; mem jsonb := '[]'::jsonb; warns jsonb := '[]'::jsonb; todo integer := 0;
        m record; w date; f public.class_files; c public.class_notices; wd text;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  select * into me from public.hg_members where class_name = p_class;
  if not found then return jsonb_build_object('ok', true, 'member', false); end if;
  select * into g from public.hg_groups where id = me.group_id;
  n := public._hg_no(p_class, p_week);
  for m in select * from public.hg_members where group_id = g.id order by sort, first_date, class_name loop
    w := case when n is null then null else public._hg_week(m.class_name, n) end;
    mem := mem || jsonb_build_object('cls', m.class_name, 'week', w, 'date', case when w is null then null else public._hg_date(m.class_name, w) end,
      'canceled', case when w is null then false else public._hg_off(m.class_name, w) end,
      'common', (select count(*) from public.class_files x where x.class_name = m.class_name and x.week_start = w and x.hg_key is not null and not x.hg_local),
      'local', (select count(*) from public.class_files x where x.class_name = m.class_name and x.week_start = w and x.hg_key is not null and x.hg_local),
      'videos', (select count(*) from public.lesson_videos v where v.class_name = m.class_name and v.week_start = w and v.hg_key is not null),
      'notice', (select case when x.hg_key is null then '' when x.hg_local then 'local' else 'common' end
                   from public.class_notices x where x.class_name = m.class_name and x.week_start = w));
    if w is not null then
      for f in select * from public.class_files x where x.class_name = m.class_name and x.week_start = w and x.hg_key is not null order by x.created_at loop
        wd := public._hg_warn(f);
        if wd is not null then warns := warns || jsonb_build_object('kind', 'file', 'cls', m.class_name, 'week', w, 'id', f.id, 'name', f.name, 'word', wd); end if;
        if f.ext = 'pdf' and f.path is not null and f.pdf_text is null then todo := todo + 1; end if;
      end loop;
      for c in select * from public.class_notices x where x.class_name = m.class_name and x.week_start = w and x.hg_key is not null loop
        wd := public._hg_warn_notice(c);
        if wd is not null then warns := warns || jsonb_build_object('kind', 'notice', 'cls', m.class_name, 'week', w, 'id', c.id, 'name', '📢 ' || public._hg_notice_name(c), 'word', wd); end if;
      end loop;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'member', true, 'group', jsonb_build_object('id', g.id, 'name', g.name), 'no', n,
    'canceled', public._hg_off(p_class, p_week), 'members', mem, 'warns', warns, 'todo', todo);
end;
$$;

/* 반 공지 화면 — 묶음 공지마다 반 · 회차 · 공통/이 반만 · 누가 어디서 · 경고 (최근 10주) */
create or replace function public.hg_notice_info()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return jsonb_build_object('members', coalesce((select jsonb_agg(jsonb_build_object('cls', m.class_name, 'group', g.name, 'n',
             (select count(*) from public.hg_members y where y.group_id = m.group_id)))
           from public.hg_members m join public.hg_groups g on g.id = m.group_id), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'cls', c.class_name, 'week', c.week_start, 'no', c.hg_no, 'local', c.hg_local,
             'from', c.hg_from, 'act', c.hg_act, 'warn', public._hg_warn_notice(c)))
           from public.class_notices c where c.hg_key is not null and c.week_start >= current_date - 70), '[]'::jsonb));
end;
$$;

/* 저장 전 — 공통으로 쓰면 바뀌게 될 다른 반 공지(그 회차 주에 다른 공지가 있는 반) */
create or replace function public.hg_notice_clash(p_class text, p_week date, p_key uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g uuid := public._hg_gid(p_class); n integer := public._hg_no(p_class, p_week); m record; w date; out jsonb := '[]'::jsonb;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  if g is null or n is null then return out; end if;
  for m in select class_name from public.hg_members where group_id = g and class_name <> p_class order by sort, class_name loop
    w := public._hg_week(m.class_name, n);
    if exists (select 1 from public.class_notices x where x.class_name = m.class_name and x.week_start = w and not x.hg_local
                and x.hg_key is distinct from p_key) then
      out := out || jsonb_build_object('cls', m.class_name, 'week', w);
    end if;
  end loop;
  return out;
end;
$$;

create or replace function public.hg_notice_local(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c public.class_notices; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into c from public.class_notices where id = p_id;
  if not found or c.hg_key is null then raise exception '묶음 공지가 아닙니다.'; end if;
  perform set_config('app.hg_quiet', '1', true);
  update public.class_notices set hg_local = true, bundle_id = gen_random_uuid(), hg_from = c.class_name, hg_act = '이 반만', hg_at = now()
   where id = p_id returning * into c;
  perform set_config('app.hg_quiet', q, true);
  return jsonb_build_object('id', c.id, 'bundle_id', c.bundle_id);
end;
$$;

/* 다시 공통으로 — 이 반 글은 보관(class_notice_parked)하고 공통 공지 내용으로 */
create or replace function public.hg_notice_common(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c public.class_notices; s public.class_notices; g uuid; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into c from public.class_notices where id = p_id;
  if not found or c.hg_key is null or not c.hg_local then raise exception '「이 반만」 공지가 아닙니다.'; end if;
  g := public._hg_gid(c.class_name);
  select x.* into s from public.class_notices x join public.hg_members m on m.class_name = x.class_name and m.group_id = g
   where x.hg_key = c.hg_key and not x.hg_local and x.id <> c.id order by x.updated_at desc limit 1;
  perform set_config('app.hg_quiet', '1', true);
  insert into public.class_notice_parked (notice_id, class_name, week_start, body, parked_by)
  values (c.id, c.class_name, c.week_start, jsonb_build_object('title', c.title, 'special', c.special, 'curriculum', c.curriculum, 'literature', c.literature,
          'reading', c.reading, 'homework', c.homework, 'notes', c.notes, 'materials', c.materials, 'videos', c.videos), coalesce(public._staff_name(), ''));
  if s.id is null then
    update public.class_notices set hg_local = false, hg_from = c.class_name, hg_act = '공통으로', hg_at = now() where id = p_id;
  else
    update public.class_notices set bundle_id = s.bundle_id, title = s.title, curriculum = s.curriculum, literature = s.literature, reading = s.reading,
           homework = s.homework, notes = s.notes, special = s.special, materials = s.materials, videos = s.videos, visible = s.visible,
           hg_local = false, hg_from = c.class_name, hg_act = '공통으로', hg_at = now(), hg_ok = null
     where id = p_id;
  end if;
  perform set_config('app.hg_quiet', q, true);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.hg_notice_ok(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c public.class_notices; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into c from public.class_notices where id = p_id;
  if not found then raise exception '공지를 찾지 못했습니다.'; end if;
  perform set_config('app.hg_quiet', '1', true);
  update public.class_notices set hg_ok = public._hg_notice_sig(c) where id = p_id;
  perform set_config('app.hg_quiet', q, true);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public._hg_warn_text(text, text, integer, date, text) from public, anon, authenticated;
revoke all on function public._hg_warn_notice(public.class_notices) from public, anon, authenticated;
revoke all on function public._hg_notice_spread(public.class_notices) from public, anon, authenticated;
revoke all on function public._hg_realign(text) from public, anon, authenticated;
revoke all on function public.hg_status(text, date) from public, anon;
revoke all on function public.hg_notice_info() from public, anon;
revoke all on function public.hg_notice_clash(text, date, uuid) from public, anon;
revoke all on function public.hg_notice_local(uuid) from public, anon;
revoke all on function public.hg_notice_common(uuid) from public, anon;
revoke all on function public.hg_notice_ok(uuid) from public, anon;
grant execute on function public.hg_status(text, date) to authenticated;
grant execute on function public.hg_notice_info() to authenticated;
grant execute on function public.hg_notice_clash(text, date, uuid) to authenticated;
grant execute on function public.hg_notice_local(uuid) to authenticated;
grant execute on function public.hg_notice_common(uuid) to authenticated;
grant execute on function public.hg_notice_ok(uuid) to authenticated;


-- ------------------------------------------------------------
--  6. 지금 있는 공지 — 같은 회차에 같은 제목 · 같은 본문(2반 이상)이면 공통, 다르면 각 반 「이 반만」 (지우지 않음 · 다시 실행해도 그대로)
-- ------------------------------------------------------------
do $$
declare
  it record; k uuid; best text; o text; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  perform set_config('app.hg_quiet', '1', true);
  for it in
    select x.no, x.gid, array_agg(x.id order by x.updated_at) as ids
      from (select c.id, c.updated_at, m.group_id as gid, public._hg_no(c.class_name, c.week_start) as no
              from public.class_notices c join public.hg_members m on m.class_name = c.class_name
             where c.hg_key is null) x
     where x.no is not null
     group by x.no, x.gid
  loop
    k := gen_random_uuid();
    select s.sig into best from (
      select public._hg_notice_sig(c) as sig, count(distinct c.class_name) as nc, min(c.updated_at) as t0
        from public.class_notices c where c.id = any(it.ids) group by 1) s
     where s.nc >= 2 order by s.nc desc, s.t0 limit 1;
    select c.class_name into o from public.class_notices c where c.id = any(it.ids)
     order by (public._hg_notice_sig(c) = best) desc nulls last, c.updated_at limit 1;
    update public.class_notices c set hg_key = k, hg_no = it.no, hg_local = best is null or public._hg_notice_sig(c) <> best,
           hg_origin = o, hg_from = o, hg_act = '씀', hg_at = now()
     where c.id = any(it.ids);
    best := null;
  end loop;
  perform set_config('app.hg_quiet', q, true);
end;
$$;


-- ------------------------------------------------------------
--  확인 (모두 true 면 끝)
-- ------------------------------------------------------------
select 1 as n, '공지 칸 · 보관 표' as what, (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'class_notices' and column_name = 'hg_key')
       and to_regclass('public.class_notice_parked') is not null) as ok
union all
select 2, '공지 맞추기 트리거 2개', (select count(*) from pg_trigger where not tgisinternal and tgname in ('class_notices_zhg', 'class_notices_zhg_after')) = 2
union all
select 3, '묶음 반 공지는 모두 묶음 열쇠가 있음(회차 밖 주 빼고)',
       not exists (select 1 from public.class_notices c join public.hg_members m on m.class_name = c.class_name
                    where c.hg_key is null and public._hg_no(c.class_name, c.week_start) is not null)
union all
select 4, '학생 공지 함수는 그대로(묶음 칸 없음)',
       (select prosrc from pg_proc where proname = '_notices_of' and pronamespace = 'public'::regnamespace) not like '%hg_%'
union all
select 5, '학생(anon)은 묶음 공지 함수를 못 부름', not has_function_privilege('anon', 'public.hg_notice_info()', 'execute')
       and not has_function_privilege('anon', 'public.hg_notice_common(uuid)', 'execute') and not has_function_privilege('anon', 'public.hg_status(text, date)', 'execute');
