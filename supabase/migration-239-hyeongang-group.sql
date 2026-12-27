-- ============================================================
--  migration-239 — 현강 묶음 (20261228c)
--    어느 반에 올려도 묶음의 모든 반에 같은 수업 자료 · 「이 반만」 · 관리자에게만 「이 반 자료가 아닐 수 있어요」
--
--  실행: 238 다음에 Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다.
--        맨 아래 확인 줄이 모두 true 면 된다. 반 × 자료 정리표는 check-239-hg-table.sql (읽기만).
--  함수 배포: hg-text (PDF 앞 3쪽 글자 읽기 · 경고 검사용) — npx supabase functions deploy hg-text --no-verify-jwt
--
--  묶음(hg_groups) · 묶음에 든 반(hg_members) — 반은 묶음 하나에만
--    회차 = 그 반 첫 수업일(first_date)이 든 주부터 매주 하나 · 휴강(class_weeks.canceled)인 주는 건너뛴다(그 반만 한 주 밀림)
--    → 대전(월)처럼 주차(week_start)가 다른 반보다 한 주 뒤여도 같은 회차끼리 맞춘다
--  같이 묶는 것(반 + 주차로 넣는 수업 자료)
--    · 배부 자료 class_files — 줄은 반마다 · 파일은 하나(같은 path) · hg_key 가 같은 줄끼리 이름 · 꼬리표 · 설명 · 쪽수 · 표지 · 순서를 맞춘다
--    · 수업 영상 lesson_videos(반 전체용만 · 보강 제외) — 같은 방법
--    · 수업 내용 week_common.lessons · 확정한 회차 요약 lesson_summaries · 확정한 복습 노트 review_notes
--    · 복습테스트 설정 review_tests(시험 이름 · 문항 수 · 끔 · 아무도 안 냈을 때만)
--  묶지 않는 것: 출결 · 집중도 · 코멘트(week_common.comment 포함) · 레포트 발행 · 필기 사진 · 점수 · 학생 기록 · 문자 · 반 공지
--  「이 반만」(hg_local) 줄은 다른 반에서 고치거나 지워도 그대로 · [다시 공통으로] 때 이 반 전용 파일은 지우지 않고 보관(class_file_parked → 보관함)
--  경고(관리자 화면만) — 다른 반의 「알아볼 이름」(hg_members.words) · 수업 요일+시각 · 그 회차 수업 날짜가 자료 이름 · 설명 · PDF 앞 3쪽에 있으면
--    자기 반 것은 빼고 · 처음 올린 반(hg_origin)은 빼고 · [공통 맞음](hg_ok)은 파일 · 이름 · 설명이 그대로일 때만 유지
--  지키는 것: _weekly_stamp(파일 칸 못 고침) 그대로 — 휴강으로 회차가 밀릴 때만 week_start 를 옮길 수 있게(app.hg_move) · 238(파일 있으면 받기) 그대로
--  학생 · 학부모 화면 함수는 바꾸지 않는다(새 칸을 내보내지 않음)
--
--  되돌리기: 화면은 git revert 로. DB 는 아래를 실행하면 묶음이 꺼진다(자료 줄 · 파일은 그대로 남음)
--    drop trigger if exists class_files_zhg on public.class_files; drop trigger if exists class_files_zhg_after on public.class_files;
--    drop trigger if exists lesson_videos_zhg on public.lesson_videos; drop trigger if exists lesson_videos_zhg_after on public.lesson_videos;
--    drop trigger if exists lesson_summaries_zhg on public.lesson_summaries; drop trigger if exists review_notes_zhg on public.review_notes;
--    drop trigger if exists week_common_zhg on public.week_common; drop trigger if exists review_tests_zhg on public.review_tests;
--    drop trigger if exists review_tests_zhg_before on public.review_tests; drop trigger if exists class_weeks_zhg on public.class_weeks;
-- ============================================================


-- ------------------------------------------------------------
--  1. 표 · 칸
-- ------------------------------------------------------------
create table if not exists public.hg_groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_by  text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint hg_groups_name_check check (name = btrim(name) and length(name) between 1 and 40)
);
create unique index if not exists hg_groups_name_key on public.hg_groups (name);

create table if not exists public.hg_members (
  class_name  text primary key references public.classes(name) on update cascade on delete cascade,
  group_id    uuid not null references public.hg_groups(id) on delete cascade,
  first_date  date not null,                        -- 이 반 첫 수업일 (first_no 회차)
  first_no    integer not null default 1,
  words       text[] not null default '{}',         -- 알아볼 이름 (학원 · 지역) — 다른 반 자료에서 찾으면 경고
  sort        smallint not null default 0,
  updated_by  text not null default '',
  updated_at  timestamptz not null default now(),
  constraint hg_members_no_check check (first_no between 1 and 999)
);
create index if not exists hg_members_group_idx on public.hg_members (group_id);

/* [다시 공통으로] 때 이 반 전용 파일 — 지우지 않고 보관(보관함에 보임) */
create table if not exists public.class_file_parked (
  id          uuid primary key default gen_random_uuid(),
  class_name  text not null,
  week_start  date not null,
  kind        text not null default 'gift',
  name        text not null,
  descr       text not null default '',
  ext         text not null default '',
  mime        text not null default '',
  bytes       bigint not null default 0,
  orig_name   text not null default '',
  path        text not null,
  thumb_path  text,
  parked_by   text not null default '',
  parked_at   timestamptz not null default now()
);
create unique index if not exists class_file_parked_path_key on public.class_file_parked (path);

alter table public.class_files add column if not exists hg_key    uuid;
alter table public.class_files add column if not exists hg_local  boolean not null default false;
alter table public.class_files add column if not exists hg_no     integer;
alter table public.class_files add column if not exists hg_origin text not null default '';
alter table public.class_files add column if not exists hg_from   text not null default '';
alter table public.class_files add column if not exists hg_act    text not null default '';
alter table public.class_files add column if not exists hg_at     timestamptz;
alter table public.class_files add column if not exists hg_ok     text;
alter table public.class_files add column if not exists pdf_text  text;      -- PDF 앞 3쪽 글자(hg-text) · '' = 글자 없음(사진뿐)
create index if not exists class_files_hg_key_idx on public.class_files (hg_key) where hg_key is not null;

alter table public.lesson_videos add column if not exists hg_key    uuid;
alter table public.lesson_videos add column if not exists hg_local  boolean not null default false;
alter table public.lesson_videos add column if not exists hg_no     integer;
alter table public.lesson_videos add column if not exists hg_origin text not null default '';
alter table public.lesson_videos add column if not exists hg_from   text not null default '';
alter table public.lesson_videos add column if not exists hg_act    text not null default '';
alter table public.lesson_videos add column if not exists hg_at     timestamptz;
create index if not exists lesson_videos_hg_key_idx on public.lesson_videos (hg_key) where hg_key is not null;

alter table public.lesson_summaries add column if not exists hg_local boolean not null default false;
alter table public.lesson_summaries add column if not exists hg_from  text not null default '';
alter table public.review_notes     add column if not exists hg_local boolean not null default false;
alter table public.review_notes     add column if not exists hg_from  text not null default '';

/* 묶음 자료는 반마다 줄이 있고 파일은 하나 — 같은 path 여러 줄 허용(묶음 줄만) */
drop index if exists public.class_files_path_src_key;
create unique index if not exists class_files_path_src_key2 on public.class_files (path) where course_src is null and hg_key is null;

alter table public.hg_groups enable row level security;
alter table public.hg_members enable row level security;
alter table public.class_file_parked enable row level security;
drop policy if exists hg_groups_staff_read on public.hg_groups;
drop policy if exists hg_members_staff_read on public.hg_members;
drop policy if exists class_file_parked_staff_read on public.class_file_parked;
create policy hg_groups_staff_read on public.hg_groups for select to authenticated using (public.is_staff());
create policy hg_members_staff_read on public.hg_members for select to authenticated using (public.is_staff());
create policy class_file_parked_staff_read on public.class_file_parked for select to authenticated using (public.is_staff());
/* 쓰기는 아래 함수만 */


-- ------------------------------------------------------------
--  2. 회차 계산
-- ------------------------------------------------------------
create or replace function public._hg_quiet() returns boolean language sql stable as $$
  select coalesce(current_setting('app.hg_quiet', true), '') = '1';
$$;
create or replace function public._hg_gid(p_class text) returns uuid language sql stable security definer set search_path = public as $$
  select group_id from public.hg_members where class_name = p_class;
$$;
create or replace function public._hg_off(p_class text, p_week date) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_weeks where class_name = p_class and week_start = p_week and canceled);
$$;

/* 그 반 그 주 = 몇 회차 (휴강 주 · 첫 수업 앞 · 묶음 밖이면 null) */
create or replace function public._hg_no(p_class text, p_week date)
returns integer language plpgsql stable security definer set search_path = public as $$
declare m public.hg_members; w date; n integer;
begin
  select * into m from public.hg_members where class_name = p_class;
  if not found or p_week is null then return null; end if;
  w := public._monday(m.first_date);
  if p_week < w or (p_week - w) % 7 <> 0 or public._hg_off(p_class, p_week) then return null; end if;
  select count(*) into n from generate_series(w::timestamp, (p_week - 7)::timestamp, interval '7 days') g
   where not public._hg_off(p_class, g::date);
  return m.first_no + n;
end;
$$;

/* 그 반 n 회차 = 어느 주 (월요일) */
create or replace function public._hg_week(p_class text, p_no integer)
returns date language plpgsql stable security definer set search_path = public as $$
declare m public.hg_members; w date; k integer; i integer := 0;
begin
  select * into m from public.hg_members where class_name = p_class;
  if not found or p_no is null or p_no < m.first_no then return null; end if;
  w := public._monday(m.first_date); k := m.first_no;
  loop
    if not public._hg_off(p_class, w) then
      if k = p_no then return w; end if;
      k := k + 1;
    end if;
    w := w + 7; i := i + 1;
    if i > 520 then return null; end if;
  end loop;
end;
$$;

/* 그 반 그 주 수업 날짜 (그 주만 바꾼 날 > 수업 요일) */
create or replace function public._hg_date(p_class text, p_week date)
returns date language sql stable security definer set search_path = public as $$
  select coalesce(
    (select w.lesson_date from public.class_weeks w where w.class_name = p_class and w.week_start = p_week and not w.canceled),
    (select p_week + ((c.lesson_dow + 6) % 7) from public.classes c where c.name = p_class and c.lesson_dow is not null));
$$;


-- ------------------------------------------------------------
--  3. _weekly_stamp — 011 그대로 + 휴강으로 회차가 밀릴 때(app.hg_move)만 week_start 를 옮길 수 있게
--     (파일 칸 path · bytes · ext · mime · orig_name 은 여전히 못 고침)
-- ------------------------------------------------------------
create or replace function public._weekly_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare mv boolean := coalesce(current_setting('app.hg_move', true), '') = '1';
begin
  if tg_table_name = 'class_weeks' then
    new.class_name := btrim(new.class_name);
    new.note := btrim(coalesce(new.note, ''));
    if new.canceled then new.lesson_date := null; end if;
    new.updated_by := coalesce(public._staff_name(), '');
    new.updated_at := now();
    return new;
  end if;

  if tg_table_name = 'lesson_videos' then
    new.class_name := btrim(new.class_name);
    new.title := btrim(coalesce(new.title, ''));
    new.url := btrim(new.url);
    if new.part <> 'makeup' then new.student_ids := '{}'; end if;
    if tg_op = 'INSERT' then
      new.created_by := coalesce(public._staff_name(), '');
      new.created_at := now();
    else
      new.id := old.id; new.created_by := old.created_by; new.created_at := old.created_at;
      if coalesce(current_setting('app.class_rename', true), '') <> '1' then
        new.class_name := old.class_name;
        if not mv then new.week_start := old.week_start; end if;
      end if;
    end if;
    new.updated_by := coalesce(public._staff_name(), '');
    new.updated_at := now();
    return new;
  end if;

  /* class_files — 보이는 이름 · 분류만 고칠 수 있다 */
  new.name := btrim(new.name);
  if tg_op = 'INSERT' then
    new.class_name := btrim(new.class_name);
    new.ext := lower(new.ext);
    new.created_by := lower(coalesce(auth.jwt() ->> 'email', ''));
    new.created_name := coalesce(public._staff_name(), '');
    new.created_at := now();
  else
    new.id := old.id; new.orig_name := old.orig_name; new.ext := old.ext;
    if not mv then new.week_start := old.week_start; end if;
    new.mime := old.mime; new.bytes := old.bytes; new.path := old.path;
    new.created_by := old.created_by; new.created_name := old.created_name; new.created_at := old.created_at;
    if coalesce(current_setting('app.class_rename', true), '') <> '1' then new.class_name := old.class_name; end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;


-- ------------------------------------------------------------
--  4. 배부 자료 — 반 사이 맞추기
-- ------------------------------------------------------------
/* 넣기 전 · 고치기 전 — 묶음 열쇠 · 회차 · 누가 어디서 */
create or replace function public._hg_file_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public._hg_quiet() then return new; end if;
  if tg_op = 'UPDATE' then
    new.hg_key := old.hg_key; new.hg_local := old.hg_local; new.hg_no := old.hg_no; new.hg_origin := old.hg_origin;
    new.hg_ok := old.hg_ok; new.pdf_text := old.pdf_text;
    if old.hg_key is not null and (new.name, new.kind, new.descr, new.pages, new.cover) is distinct from (old.name, old.kind, old.descr, old.pages, old.cover) then
      new.hg_from := new.class_name; new.hg_act := case when new.hg_local then '이 반만 고침' else '고침' end; new.hg_at := now();
    else
      new.hg_from := old.hg_from; new.hg_act := old.hg_act; new.hg_at := old.hg_at;
    end if;
    return new;
  end if;
  new.hg_ok := null; new.pdf_text := null;
  if new.course_src is not null or public._hg_gid(btrim(new.class_name)) is null then
    new.hg_key := null; new.hg_local := false; new.hg_no := null; new.hg_origin := ''; new.hg_from := ''; new.hg_act := ''; new.hg_at := null;
    return new;
  end if;
  new.hg_key := coalesce(new.hg_key, gen_random_uuid());
  new.hg_no := public._hg_no(btrim(new.class_name), new.week_start);
  new.hg_origin := btrim(new.class_name); new.hg_from := btrim(new.class_name);
  new.hg_act := case when new.hg_local then '이 반만' else '올림' end; new.hg_at := now();
  return new;
end;
$$;

/* 같은 묶음의 다른 반에 같은 자료 줄 (파일은 하나 · 이미 있으면 건너뜀) */
create or replace function public._hg_file_spread(r public.class_files)
returns integer language plpgsql security definer set search_path = public as $$
declare g uuid := public._hg_gid(r.class_name); m record; w date; n integer := 0; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if g is null or r.hg_key is null or r.hg_no is null or r.hg_local then return 0; end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = g and class_name <> r.class_name loop
    w := public._hg_week(m.class_name, r.hg_no);
    continue when w is null;
    continue when exists (select 1 from public.class_files x where x.hg_key = r.hg_key and x.class_name = m.class_name);
    insert into public.class_files (class_name, week_start, kind, name, orig_name, ext, mime, bytes, path, thumb_path, thumb_bytes,
                                    descr, pages, cover, sort, pdf_open, hg_key, hg_local, hg_no, hg_origin, hg_from, hg_act, hg_at, pdf_text)
    values (m.class_name, w, r.kind, r.name, r.orig_name, r.ext, r.mime, r.bytes, r.path, r.thumb_path, r.thumb_bytes,
            r.descr, r.pages, r.cover, r.sort, true, r.hg_key, false, r.hg_no, r.hg_origin, r.hg_from, r.hg_act, r.hg_at, r.pdf_text);
    n := n + 1;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  return n;
end;
$$;

create or replace function public._hg_file_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_quiet() then return null; end if;
  if tg_op = 'INSERT' then
    perform public._hg_file_spread(new);
    return null;
  end if;
  if tg_op = 'UPDATE' then
    if new.hg_key is null or new.hg_local then return null; end if;
    g := public._hg_gid(new.class_name);
    if g is null then return null; end if;
    if (new.name, new.kind, new.descr, new.pages, new.cover, new.sort, new.thumb_path, new.thumb_bytes)
       is not distinct from (old.name, old.kind, old.descr, old.pages, old.cover, old.sort, old.thumb_path, old.thumb_bytes) then return null; end if;
    perform set_config('app.hg_quiet', '1', true);
    update public.class_files f set name = new.name, kind = new.kind, descr = new.descr, pages = new.pages, cover = new.cover, sort = new.sort,
           thumb_path = new.thumb_path, thumb_bytes = new.thumb_bytes, hg_from = new.hg_from, hg_act = new.hg_act, hg_at = new.hg_at
     where f.hg_key = new.hg_key and f.id <> new.id and not f.hg_local
       and f.class_name in (select class_name from public.hg_members where group_id = g);
    perform set_config('app.hg_quiet', q, true);
    return null;
  end if;
  /* DELETE — 공통 줄을 지우면 다른 반의 공통 줄도 (이 반만 줄은 그대로) · 파일은 화면이 남은 줄이 없을 때만 지운다 */
  if old.hg_key is null or old.hg_local then return null; end if;
  g := public._hg_gid(old.class_name);
  if g is null then return null; end if;
  perform set_config('app.hg_quiet', '1', true);
  delete from public.class_files f where f.hg_key = old.hg_key and not f.hg_local
     and f.class_name in (select class_name from public.hg_members where group_id = g);
  perform set_config('app.hg_quiet', q, true);
  return null;
end;
$$;

drop trigger if exists class_files_zhg on public.class_files;
create trigger class_files_zhg before insert or update on public.class_files
  for each row execute function public._hg_file_before();
drop trigger if exists class_files_zhg_after on public.class_files;
create trigger class_files_zhg_after after insert or update or delete on public.class_files
  for each row execute function public._hg_file_after();


-- ------------------------------------------------------------
--  5. 수업 영상 — 같은 방법 (보강 · 학생 고른 영상 · 과정 복사본은 빼고)
-- ------------------------------------------------------------
create or replace function public._hg_video_before()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public._hg_quiet() then return new; end if;
  if tg_op = 'UPDATE' then
    new.hg_key := old.hg_key; new.hg_local := old.hg_local; new.hg_no := old.hg_no; new.hg_origin := old.hg_origin;
    if old.hg_key is not null and (new.part, new.title, new.url) is distinct from (old.part, old.title, old.url) then
      new.hg_from := new.class_name; new.hg_act := case when new.hg_local then '이 반만 고침' else '고침' end; new.hg_at := now();
    else
      new.hg_from := old.hg_from; new.hg_act := old.hg_act; new.hg_at := old.hg_at;
    end if;
    return new;
  end if;
  if new.course_src is not null or new.part = 'makeup' or public._hg_gid(btrim(new.class_name)) is null then
    new.hg_key := null; new.hg_local := false; new.hg_no := null; new.hg_origin := ''; new.hg_from := ''; new.hg_act := ''; new.hg_at := null;
    return new;
  end if;
  new.hg_key := coalesce(new.hg_key, gen_random_uuid());
  new.hg_no := public._hg_no(btrim(new.class_name), new.week_start);
  new.hg_origin := btrim(new.class_name); new.hg_from := btrim(new.class_name);
  new.hg_act := case when new.hg_local then '이 반만' else '올림' end; new.hg_at := now();
  return new;
end;
$$;

create or replace function public._hg_video_spread(r public.lesson_videos)
returns integer language plpgsql security definer set search_path = public as $$
declare g uuid := public._hg_gid(r.class_name); m record; w date; n integer := 0; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if g is null or r.hg_key is null or r.hg_no is null or r.hg_local or r.part = 'makeup' then return 0; end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = g and class_name <> r.class_name loop
    w := public._hg_week(m.class_name, r.hg_no);
    continue when w is null;
    continue when exists (select 1 from public.lesson_videos x where x.hg_key = r.hg_key and x.class_name = m.class_name);
    insert into public.lesson_videos (class_name, week_start, part, title, url, sort, hg_key, hg_local, hg_no, hg_origin, hg_from, hg_act, hg_at)
    values (m.class_name, w, r.part, r.title, r.url, r.sort, r.hg_key, false, r.hg_no, r.hg_origin, r.hg_from, r.hg_act, r.hg_at);
    n := n + 1;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  return n;
end;
$$;

create or replace function public._hg_video_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_quiet() then return null; end if;
  if tg_op = 'INSERT' then perform public._hg_video_spread(new); return null; end if;
  if tg_op = 'UPDATE' then
    if new.hg_key is null or new.hg_local then return null; end if;
    g := public._hg_gid(new.class_name);
    if g is null or (new.part, new.title, new.url, new.sort) is not distinct from (old.part, old.title, old.url, old.sort) then return null; end if;
    perform set_config('app.hg_quiet', '1', true);
    update public.lesson_videos v set part = new.part, title = new.title, url = new.url, sort = new.sort,
           hg_from = new.hg_from, hg_act = new.hg_act, hg_at = new.hg_at
     where v.hg_key = new.hg_key and v.id <> new.id and not v.hg_local
       and v.class_name in (select class_name from public.hg_members where group_id = g);
    perform set_config('app.hg_quiet', q, true);
    return null;
  end if;
  if old.hg_key is null or old.hg_local then return null; end if;
  g := public._hg_gid(old.class_name);
  if g is null then return null; end if;
  perform set_config('app.hg_quiet', '1', true);
  delete from public.lesson_videos v where v.hg_key = old.hg_key and not v.hg_local
     and v.class_name in (select class_name from public.hg_members where group_id = g);
  perform set_config('app.hg_quiet', q, true);
  return null;
end;
$$;

drop trigger if exists lesson_videos_zhg on public.lesson_videos;
create trigger lesson_videos_zhg before insert or update on public.lesson_videos
  for each row execute function public._hg_video_before();
drop trigger if exists lesson_videos_zhg_after on public.lesson_videos;
create trigger lesson_videos_zhg_after after insert or update or delete on public.lesson_videos
  for each row execute function public._hg_video_after();


-- ------------------------------------------------------------
--  6. 수업 내용 · 확정한 회차 요약 · 확정한 복습 노트 · 복습테스트 설정
-- ------------------------------------------------------------
create or replace function public._hg_sum_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; m record; w date; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_quiet() or new.hg_local then return null; end if;
  if tg_op = 'UPDATE' and new.confirmed is not distinct from old.confirmed then return null; end if;
  if tg_op = 'INSERT' and new.confirmed is null then return null; end if;
  g := public._hg_gid(new.class_name); n := public._hg_no(new.class_name, new.week_start);
  if g is null or n is null then return null; end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = g and class_name <> new.class_name loop
    w := public._hg_week(m.class_name, n);
    continue when w is null;
    if new.confirmed is not null then
      insert into public.lesson_summaries (class_name, week_start, status, confirmed, confirmed_by, confirmed_at, hg_from)
      values (m.class_name, w, 'confirmed', new.confirmed, new.confirmed_by, new.confirmed_at, new.class_name)
      on conflict (class_name, week_start) do update set confirmed = excluded.confirmed, confirmed_by = excluded.confirmed_by,
             confirmed_at = excluded.confirmed_at, status = 'confirmed', hg_from = excluded.hg_from, updated_at = now()
       where not public.lesson_summaries.hg_local and public.lesson_summaries.confirmed is distinct from excluded.confirmed;
    else
      update public.lesson_summaries s set confirmed = null, confirmed_by = '', confirmed_at = null, status = 'draft', hg_from = new.class_name, updated_at = now()
       where s.class_name = m.class_name and s.week_start = w and not s.hg_local and s.confirmed is not null;
    end if;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  return null;
end;
$$;
drop trigger if exists lesson_summaries_zhg on public.lesson_summaries;
create trigger lesson_summaries_zhg after insert or update on public.lesson_summaries
  for each row execute function public._hg_sum_after();

create or replace function public._hg_rnote_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; m record; w date; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_quiet() or new.hg_local then return null; end if;
  if tg_op = 'UPDATE' and new.confirmed is not distinct from old.confirmed then return null; end if;
  if tg_op = 'INSERT' and new.confirmed is null then return null; end if;
  g := public._hg_gid(new.class_name); n := public._hg_no(new.class_name, new.week_start);
  if g is null or n is null then return null; end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = g and class_name <> new.class_name loop
    w := public._hg_week(m.class_name, n);
    continue when w is null;
    if new.confirmed is not null then
      insert into public.review_notes (class_name, week_start, lesson_date, status, confirmed, confirmed_by, confirmed_at, hg_from)
      values (m.class_name, w, public._hg_date(m.class_name, w), 'confirmed', new.confirmed, new.confirmed_by, new.confirmed_at, new.class_name)
      on conflict (class_name, week_start) do update set confirmed = excluded.confirmed, confirmed_by = excluded.confirmed_by,
             confirmed_at = excluded.confirmed_at, status = 'confirmed', hg_from = excluded.hg_from, updated_at = now()
       where not public.review_notes.hg_local and public.review_notes.confirmed is distinct from excluded.confirmed;
    else
      update public.review_notes s set confirmed = null, confirmed_by = '', confirmed_at = null, status = 'draft', hg_from = new.class_name, updated_at = now()
       where s.class_name = m.class_name and s.week_start = w and not s.hg_local and s.confirmed is not null;
    end if;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  return null;
end;
$$;
drop trigger if exists review_notes_zhg on public.review_notes;
create trigger review_notes_zhg after insert or update on public.review_notes
  for each row execute function public._hg_rnote_after();

/* 수업 내용(week_common.lessons) — 코멘트는 묶지 않음 · 이 반에서 직접 고친 칸(local ? 'lessons')은 그대로 · 빈 내용은 퍼뜨리지 않음 */
create or replace function public._hg_lessons_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; m record; w date; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_quiet() or coalesce(new.local, '[]'::jsonb) ? 'lessons' then return null; end if;
  if tg_op = 'UPDATE' and new.lessons is not distinct from old.lessons then return null; end if;
  if not exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(new.lessons) = 'array' then new.lessons else '[]'::jsonb end) x
                  where btrim(x) <> '') then return null; end if;
  g := public._hg_gid(new.class_name); n := public._hg_no(new.class_name, new.week_start);
  if g is null or n is null then return null; end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = g and class_name <> new.class_name loop
    w := public._hg_week(m.class_name, n);
    continue when w is null;
    insert into public.week_common (week_start, class_name, lessons) values (w, m.class_name, new.lessons)
    on conflict (week_start, class_name) do update set lessons = excluded.lessons
     where not coalesce(public.week_common.local, '[]'::jsonb) ? 'lessons' and public.week_common.lessons is distinct from excluded.lessons;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  return null;
end;
$$;
drop trigger if exists week_common_zhg on public.week_common;
create trigger week_common_zhg after insert or update on public.week_common
  for each row execute function public._hg_lessons_after();

/* 복습테스트 — 새로 생기는 시험은 같은 회차 다른 반의 설정(문항 수 · 끔)을 따른다 */
create or replace function public._hg_rtest_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; t public.review_tests;
begin
  if public._hg_quiet() or new.alt_of is not null then return new; end if;
  g := public._hg_gid(new.class_name); n := public._hg_no(new.class_name, new.week_start);
  if g is null or n is null then return new; end if;
  select x.* into t from public.review_tests x join public.hg_members m on m.class_name = x.class_name and m.group_id = g
   where x.class_name <> new.class_name and x.test_name = new.test_name and x.alt_of is null
     and x.week_start = public._hg_week(x.class_name, n)
   order by x.updated_at desc limit 1;
  if found then new.q_count := t.q_count; new.off := t.off; end if;
  return new;
end;
$$;
drop trigger if exists review_tests_zhg_before on public.review_tests;
create trigger review_tests_zhg_before before insert on public.review_tests
  for each row execute function public._hg_rtest_before();

/* 고친 설정 · 더한 시험 → 같은 회차 다른 반 (그 반에서 아무도 안 냈을 때만 바꿈) */
create or replace function public._hg_rtest_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; m record; w date; b date; made boolean; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_quiet() or new.alt_of is not null then return null; end if;
  if tg_op = 'UPDATE' and (new.q_count, new.off, new.test_name) is not distinct from (old.q_count, old.off, old.test_name) then return null; end if;
  g := public._hg_gid(new.class_name); n := public._hg_no(new.class_name, new.week_start);
  if g is null or n is null then return null; end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = g and class_name <> new.class_name loop
    w := public._hg_week(m.class_name, n);
    continue when w is null;
    b := public._lesson_base(m.class_name, w);
    continue when b is null;
    made := false;
    if tg_op = 'INSERT' then
      if not exists (select 1 from public.review_tests x where x.class_name = m.class_name and x.week_start = w and x.test_name = new.test_name) then
        insert into public.review_tests (class_name, week_start, lesson_date, q_count, test_name, sort_no, extra, off)
        values (m.class_name, w, b, new.q_count, new.test_name, new.sort_no, new.extra, new.off) on conflict do nothing;
        made := true;
      end if;
    else
      update public.review_tests x set q_count = new.q_count, off = new.off, test_name = new.test_name, updated_at = now()
       where x.class_name = m.class_name and x.week_start = w and x.test_name = old.test_name and x.alt_of is null
         and not exists (select 1 from public.review_submissions s where s.test_id = x.id)
         and not exists (select 1 from public.review_tests y where y.class_name = m.class_name and y.week_start = w
                          and y.test_name = new.test_name and y.id <> x.id);
    end if;
    if made then perform public._review_renumber(m.class_name); end if;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  return null;
end;
$$;
drop trigger if exists review_tests_zhg on public.review_tests;
create trigger review_tests_zhg after insert or update on public.review_tests
  for each row execute function public._hg_rtest_after();


-- ------------------------------------------------------------
--  7. 휴강 → 그 반만 회차가 한 주 밀림 (자료 줄 week_start 를 새 회차 주로 옮김 · 비어 있던 칸은 그대로)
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
  perform set_config('app.hg_move', '', true);
  perform set_config('app.hg_quiet', q, true);
  return n;
end;
$$;

create or replace function public._hg_weeks_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare c text := case when tg_op = 'DELETE' then old.class_name else new.class_name end;
begin
  if public._hg_quiet() then return null; end if;
  if tg_op = 'UPDATE' and new.canceled is not distinct from old.canceled then return null; end if;
  perform public._hg_realign(c);
  return null;
end;
$$;
drop trigger if exists class_weeks_zhg on public.class_weeks;
create trigger class_weeks_zhg after insert or update or delete on public.class_weeks
  for each row execute function public._hg_weeks_after();


-- ------------------------------------------------------------
--  8. 경고 — 「이 반 자료가 아닐 수 있어요」 (관리자 화면만)
-- ------------------------------------------------------------
create or replace function public._hg_norm(t text) returns text language sql immutable as $$
  select lower(regexp_replace(coalesce(t, ''), '\s+', '', 'g'));
$$;

/* 그 반을 알아볼 말 — (찾을 글자 · 보일 글자) : 알아볼 이름 · 요일+시각 · 시각 · 그 수업 날짜 */
create or replace function public._hg_terms(p_class text, p_date date)
returns table (t text, show text)
language plpgsql stable security definer set search_path = public as $$
declare c public.classes; m public.hg_members; h int; mi int; h12 int; dn text; ds text[]; tm text[] := '{}'; x text; d text;
begin
  select * into m from public.hg_members where class_name = p_class;
  if found then
    foreach x in array m.words loop
      if btrim(x) <> '' then t := public._hg_norm(x); show := btrim(x); return next; end if;
    end loop;
  end if;
  select * into c from public.classes where name = p_class;
  if found and c.start_time is not null then
    h := extract(hour from c.start_time)::int; mi := extract(minute from c.start_time)::int;
    h12 := case when h > 12 then h - 12 when h = 0 then 12 else h end;
    tm := array[h12 || ':' || lpad(mi::text, 2, '0'), h12 || '시' || case when mi > 0 then mi || '분' else '' end]
          || case when mi = 30 then array[h12 || '시반'] else '{}'::text[] end;
    /* 요일 + 시각 (먼저 — 찾은 말을 가장 또렷하게 보여 줌) */
    if c.lesson_dow is not null then
      dn := (array['일','월','화','수','목','금','토'])[c.lesson_dow + 1];
      ds := array[dn || '요일', dn];
      foreach d in array ds loop
        foreach x in array (array[lpad(h::text, 2, '0') || ':' || lpad(mi::text, 2, '0'), h || '시' || case when mi > 0 then mi || '분' else '' end] || tm) loop
          t := d || case when h >= 12 then '오후' else '오전' end || x; show := d || ' ' || case when h >= 12 then '오후 ' else '오전 ' end || x; return next;
          t := d || x; show := d || ' ' || x; return next;
        end loop;
      end loop;
    end if;
    /* 시각만 — 오후 시각의 24시 표기 · 오전/오후 붙인 것 */
    foreach x in array tm loop
      t := case when h >= 12 then '오후' else '오전' end || x; show := case when h >= 12 then '오후 ' else '오전 ' end || x; return next;
    end loop;
    if h >= 13 then
      t := lpad(h::text, 2, '0') || ':' || lpad(mi::text, 2, '0'); show := t; return next;
      t := h || '시' || case when mi > 0 then mi || '분' else '' end; show := t; return next;
    end if;
  end if;
  if p_date is not null then
    t := extract(month from p_date)::int || '/' || extract(day from p_date)::int; show := t; return next;
    t := extract(month from p_date)::int || '월' || extract(day from p_date)::int || '일'; show := extract(month from p_date)::int || '월 ' || extract(day from p_date)::int || '일'; return next;
  end if;
end;
$$;

create or replace function public._hg_sig(f public.class_files) returns text language sql immutable as $$
  select md5(coalesce(f.path, '') || '|' || coalesce(f.name, '') || '|' || coalesce(f.descr, ''));
$$;

/* 그 반 줄에서 찾은 다른 반 말 (없으면 null) */
create or replace function public._hg_warn(f public.class_files)
returns text language plpgsql stable security definer set search_path = public as $$
declare g uuid; txt text; own text[]; m record; z record;
begin
  if f.hg_key is null or f.hg_local or f.hg_no is null or f.class_name = f.hg_origin then return null; end if;
  if f.hg_ok is not null and f.hg_ok = public._hg_sig(f) then return null; end if;
  g := public._hg_gid(f.class_name);
  if g is null then return null; end if;
  txt := public._hg_norm(coalesce(f.name, '') || ' ' || coalesce(f.descr, '') || ' ' || coalesce(f.pdf_text, ''));
  select coalesce(array_agg(o.t), '{}') into own from public._hg_terms(f.class_name, public._hg_date(f.class_name, f.week_start)) o;
  for m in select class_name from public.hg_members where group_id = g and class_name <> f.class_name order by sort, class_name loop
    for z in select * from public._hg_terms(m.class_name, public._hg_date(m.class_name, public._hg_week(m.class_name, f.hg_no))) loop
      if z.t <> '' and not (z.t = any(own)) and position(z.t in txt) > 0 then return z.show; end if;
    end loop;
  end loop;
  return null;
end;
$$;


-- ------------------------------------------------------------
--  9. 화면 함수 (직원만)
-- ------------------------------------------------------------
/* 묶음 한 줄 — 회차 · 반마다 그 회차 주 · 공통 n · 이 반만 n · 확인 필요 · 이 반 자료마다 경고 */
create or replace function public.hg_status(p_class text, p_week date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g public.hg_groups; me public.hg_members; n integer; mem jsonb := '[]'::jsonb; warns jsonb := '[]'::jsonb; todo integer := 0;
        m record; w date; f public.class_files; wd text;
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
      'videos', (select count(*) from public.lesson_videos v where v.class_name = m.class_name and v.week_start = w and v.hg_key is not null));
    if w is not null then
      for f in select * from public.class_files x where x.class_name = m.class_name and x.week_start = w and x.hg_key is not null order by x.created_at loop
        wd := public._hg_warn(f);
        if wd is not null then warns := warns || jsonb_build_object('cls', m.class_name, 'week', w, 'id', f.id, 'name', f.name, 'word', wd); end if;
        if f.ext = 'pdf' and f.path is not null and f.pdf_text is null then todo := todo + 1; end if;
      end loop;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'member', true, 'group', jsonb_build_object('id', g.id, 'name', g.name), 'no', n,
    'canceled', public._hg_off(p_class, p_week), 'members', mem, 'warns', warns, 'todo', todo);
end;
$$;

/* 이 반만 바꾸기 — 이 줄만 묶음에서 떼어 낸다(파일 · 이름 · 설명 · 표지를 이 반에서만) */
create or replace function public.hg_file_local(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare f public.class_files; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into f from public.class_files where id = p_id;
  if not found or f.hg_key is null then raise exception '묶음 자료가 아닙니다.'; end if;
  perform set_config('app.hg_quiet', '1', true);
  update public.class_files set hg_local = true, hg_from = f.class_name, hg_act = '이 반만', hg_at = now() where id = p_id returning * into f;
  perform set_config('app.hg_quiet', q, true);
  return to_jsonb(f);
end;
$$;

/* 이 반만 다른 파일로 — 화면이 보관함에 새 파일을 올린 뒤 부른다. 새 줄(이 반만 · 같은 묶음 열쇠)을 넣고 원래 줄은 이 반에서만 뺀다
   원래 줄이 이 반 전용 파일이었으면 그 파일은 보관(지우지 않음) */
create or replace function public.hg_file_replace(p_id uuid, p_file jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare f public.class_files; nf public.class_files; q text := coalesce(current_setting('app.hg_quiet', true), '');
        pth text := btrim(coalesce(p_file ->> 'path', ''));
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into f from public.class_files where id = p_id;
  if not found or f.hg_key is null then raise exception '묶음 자료가 아닙니다.'; end if;
  if pth = '' or pth !~ ('^' || f.week_start::text || '/') then raise exception '새 파일 위치가 올바르지 않습니다.'; end if;
  perform set_config('app.hg_quiet', '1', true);
  if f.hg_local and f.path is not null and not exists (select 1 from public.class_files x where x.path = f.path and x.id <> f.id) then
    insert into public.class_file_parked (class_name, week_start, kind, name, descr, ext, mime, bytes, orig_name, path, thumb_path, parked_by)
    values (f.class_name, f.week_start, f.kind, f.name, f.descr, f.ext, f.mime, f.bytes, f.orig_name, f.path, f.thumb_path, coalesce(public._staff_name(), ''))
    on conflict (path) do nothing;
  end if;
  insert into public.class_files (class_name, week_start, kind, name, orig_name, ext, mime, bytes, path, descr, pages, cover, sort, pdf_open,
                                  hg_key, hg_local, hg_no, hg_origin, hg_from, hg_act, hg_at)
  values (f.class_name, f.week_start, f.kind, f.name, left(coalesce(p_file ->> 'orig_name', ''), 200), lower(coalesce(p_file ->> 'ext', '')),
          coalesce(p_file ->> 'mime', ''), coalesce((p_file ->> 'bytes')::bigint, 0), pth, f.descr, f.pages, f.cover, f.sort, true,
          f.hg_key, true, f.hg_no, f.hg_origin, f.class_name, '이 반만 파일 바꿈', now())
  returning * into nf;
  delete from public.class_files where id = f.id;
  perform set_config('app.hg_quiet', q, true);
  return to_jsonb(nf);
end;
$$;

/* 다시 공통으로 — 같은 묶음의 공통 줄을 이 반에 다시 넣고 이 반만 줄은 뺀다(이 반 전용 파일은 보관) */
create or replace function public.hg_file_common(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare f public.class_files; s public.class_files; nf public.class_files; g uuid; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into f from public.class_files where id = p_id;
  if not found or f.hg_key is null or not f.hg_local then raise exception '「이 반만」 자료가 아닙니다.'; end if;
  g := public._hg_gid(f.class_name);
  select x.* into s from public.class_files x join public.hg_members m on m.class_name = x.class_name and m.group_id = g
   where x.hg_key = f.hg_key and not x.hg_local and x.id <> f.id order by x.updated_at desc limit 1;
  perform set_config('app.hg_quiet', '1', true);
  if s.id is null then
    /* 다른 반도 모두 「이 반만」이면 이 줄이 공통이 된다 */
    update public.class_files set hg_local = false, hg_from = f.class_name, hg_act = '공통으로', hg_at = now() where id = f.id returning * into nf;
    perform set_config('app.hg_quiet', q, true);
    return to_jsonb(nf);
  end if;
  if f.path is not null and f.path is distinct from s.path and not exists (select 1 from public.class_files x where x.path = f.path and x.id <> f.id) then
    insert into public.class_file_parked (class_name, week_start, kind, name, descr, ext, mime, bytes, orig_name, path, thumb_path, parked_by)
    values (f.class_name, f.week_start, f.kind, f.name, f.descr, f.ext, f.mime, f.bytes, f.orig_name, f.path, f.thumb_path, coalesce(public._staff_name(), ''))
    on conflict (path) do nothing;
  end if;
  insert into public.class_files (class_name, week_start, kind, name, orig_name, ext, mime, bytes, path, thumb_path, thumb_bytes, descr, pages, cover, sort, pdf_open,
                                  hg_key, hg_local, hg_no, hg_origin, hg_from, hg_act, hg_at, pdf_text)
  values (f.class_name, f.week_start, s.kind, s.name, s.orig_name, s.ext, s.mime, s.bytes, s.path, s.thumb_path, s.thumb_bytes, s.descr, s.pages, s.cover, s.sort, true,
          s.hg_key, false, s.hg_no, s.hg_origin, f.class_name, '공통으로', now(), s.pdf_text)
  returning * into nf;
  delete from public.class_files where id = f.id;
  perform set_config('app.hg_quiet', q, true);
  return to_jsonb(nf);
end;
$$;

/* [공통 맞음] — 이 반에서 경고 끄기 (파일 · 이름 · 설명이 바뀌면 다시 검사) */
create or replace function public.hg_file_ok(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare f public.class_files; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into f from public.class_files where id = p_id;
  if not found then raise exception '자료를 찾지 못했습니다.'; end if;
  perform set_config('app.hg_quiet', '1', true);
  update public.class_files set hg_ok = public._hg_sig(f) where id = p_id;
  perform set_config('app.hg_quiet', q, true);
  return jsonb_build_object('ok', true);
end;
$$;

/* 수업 영상 이 반만 / 다시 공통으로 */
create or replace function public.hg_video_local(p_id uuid, p_on boolean)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v public.lesson_videos; s public.lesson_videos; g uuid; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into v from public.lesson_videos where id = p_id;
  if not found or v.hg_key is null then raise exception '묶음 영상이 아닙니다.'; end if;
  g := public._hg_gid(v.class_name);
  perform set_config('app.hg_quiet', '1', true);
  if p_on then
    update public.lesson_videos set hg_local = true, hg_from = v.class_name, hg_act = '이 반만', hg_at = now() where id = p_id returning * into v;
  else
    select x.* into s from public.lesson_videos x join public.hg_members m on m.class_name = x.class_name and m.group_id = g
     where x.hg_key = v.hg_key and not x.hg_local and x.id <> v.id order by x.updated_at desc limit 1;
    update public.lesson_videos set hg_local = false, part = coalesce(s.part, v.part), title = coalesce(s.title, v.title), url = coalesce(s.url, v.url),
           sort = coalesce(s.sort, v.sort), hg_from = v.class_name, hg_act = '공통으로', hg_at = now() where id = p_id returning * into v;
  end if;
  perform set_config('app.hg_quiet', q, true);
  return to_jsonb(v);
end;
$$;

/* PDF 글자 — hg-text 함수가 읽어 넣는다(같은 파일을 가리키는 줄 모두) */
create or replace function public.hg_text_todo(p_class text, p_week date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s jsonb; ids uuid[] := '{}'; x jsonb;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  s := public.hg_status(p_class, p_week);
  for x in select * from jsonb_array_elements(coalesce(s -> 'members', '[]'::jsonb)) loop
    ids := ids || array(select f.id from public.class_files f where f.class_name = x ->> 'cls' and f.week_start = (x ->> 'week')::date
                         and f.ext = 'pdf' and f.path is not null and f.pdf_text is null);
  end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'path', d.path, 'bytes', d.bytes))
                     from (select distinct on (f.path) f.id, f.path, f.bytes from public.class_files f where f.id = any(ids) order by f.path) d), '[]'::jsonb);
end;
$$;
create or replace function public.hg_text_set(p_id uuid, p_text text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare pth text; n integer; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select path into pth from public.class_files where id = p_id;
  if pth is null then return jsonb_build_object('ok', false); end if;
  perform set_config('app.hg_quiet', '1', true);
  update public.class_files set pdf_text = left(coalesce(p_text, ''), 6000) where path = pth;
  get diagnostics n = row_count;
  perform set_config('app.hg_quiet', q, true);
  return jsonb_build_object('ok', true, 'rows', n);
end;
$$;

/* 반 관리 — 묶음 · 반 넣고 빼기 · 첫 수업일 · 알아볼 이름 (원장 · 선생님) */
create or replace function public.hg_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return jsonb_build_object('groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name,
      'members', coalesce((select jsonb_agg(jsonb_build_object('cls', m.class_name, 'first', m.first_date, 'first_no', m.first_no, 'words', to_jsonb(m.words),
                                 'dow', c.lesson_dow, 'time', to_char(c.start_time, 'HH24:MI')) order by m.sort, m.first_date, m.class_name)
                             from public.hg_members m left join public.classes c on c.name = m.class_name where m.group_id = g.id), '[]'::jsonb))
      order by g.created_at) from public.hg_groups g), '[]'::jsonb));
end;
$$;
create or replace function public.hg_group_save(p_id uuid, p_name text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare g public.hg_groups;
begin
  if not public.is_teacher() then raise exception '원장 · 선생님만 할 수 있습니다.'; end if;
  if p_id is null then
    insert into public.hg_groups (name, created_by) values (btrim(p_name), coalesce(public._staff_name(), '')) returning * into g;
  else
    update public.hg_groups set name = btrim(p_name), updated_at = now() where id = p_id returning * into g;
  end if;
  return to_jsonb(g);
end;
$$;
create or replace function public.hg_member_set(p_group uuid, p_class text, p_on boolean, p_first date default null, p_first_no integer default 1, p_words text[] default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception '원장 · 선생님만 할 수 있습니다.'; end if;
  if not p_on then
    delete from public.hg_members where class_name = p_class and group_id = p_group;
    return jsonb_build_object('ok', true);
  end if;
  if p_first is null then raise exception '첫 수업일을 넣어 주세요.'; end if;
  if exists (select 1 from public.hg_members where class_name = p_class and group_id <> p_group) then raise exception '이 반은 다른 묶음에 들어 있습니다.'; end if;
  insert into public.hg_members (class_name, group_id, first_date, first_no, words, updated_by)
  values (p_class, p_group, p_first, greatest(coalesce(p_first_no, 1), 1), coalesce(p_words, '{}'), coalesce(public._staff_name(), ''))
  on conflict (class_name) do update set first_date = excluded.first_date, first_no = excluded.first_no,
    words = coalesce(p_words, public.hg_members.words), updated_by = excluded.updated_by, updated_at = now();
  perform public._hg_realign(p_class);
  return jsonb_build_object('ok', true);
end;
$$;

/* 보관함 — 234 그대로 + [다시 공통으로] 때 보관한 이 반 전용 파일 */
create or replace function public.class_file_library(p_limit integer default 60)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n int := least(greatest(coalesce(p_limit, 60), 1), 200);
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.at desc)
    from (
      select * from (
        select distinct on (lower(btrim(u.name))) u.* from (
          select f.id, f.kind, f.name, f.descr, f.pages, f.cover, f.ext, f.mime, f.bytes, f.orig_name,
                 f.path, f.thumb_path, f.thumb_bytes, f.path is not null as has_file,
                 f.week_start as week, f.class_name as class, greatest(f.updated_at, f.created_at) as at
            from public.class_files f
           where f.course_src is null and btrim(f.name) <> ''
          union all
          select p.id, p.kind, p.name, p.descr, '' as pages, '' as cover, p.ext, p.mime, p.bytes, p.orig_name,
                 p.path, p.thumb_path, null::bigint as thumb_bytes, true as has_file,
                 p.week_start as week, p.class_name as class, p.parked_at as at
            from public.class_file_parked p
        ) u
        order by lower(btrim(u.name)), u.at desc, u.week desc
      ) d order by d.at desc limit n
    ) x
  ), '[]'::jsonb);
end;
$$;

revoke all on function public._hg_gid(text) from public, anon, authenticated;
revoke all on function public._hg_off(text, date) from public, anon, authenticated;
revoke all on function public._hg_no(text, date) from public, anon, authenticated;
revoke all on function public._hg_week(text, integer) from public, anon, authenticated;
revoke all on function public._hg_date(text, date) from public, anon, authenticated;
revoke all on function public._hg_terms(text, date) from public, anon, authenticated;
revoke all on function public._hg_warn(public.class_files) from public, anon, authenticated;
revoke all on function public._hg_file_spread(public.class_files) from public, anon, authenticated;
revoke all on function public._hg_video_spread(public.lesson_videos) from public, anon, authenticated;
revoke all on function public._hg_realign(text) from public, anon, authenticated;
revoke all on function public.hg_status(text, date) from public, anon;
revoke all on function public.hg_file_local(uuid) from public, anon;
revoke all on function public.hg_file_replace(uuid, jsonb) from public, anon;
revoke all on function public.hg_file_common(uuid) from public, anon;
revoke all on function public.hg_file_ok(uuid) from public, anon;
revoke all on function public.hg_video_local(uuid, boolean) from public, anon;
revoke all on function public.hg_text_todo(text, date) from public, anon;
revoke all on function public.hg_text_set(uuid, text) from public, anon;
revoke all on function public.hg_get() from public, anon;
revoke all on function public.hg_group_save(uuid, text) from public, anon;
revoke all on function public.hg_member_set(uuid, text, boolean, date, integer, text[]) from public, anon;
revoke all on function public.class_file_library(integer) from public, anon;
grant execute on function public.hg_status(text, date) to authenticated;
grant execute on function public.hg_file_local(uuid) to authenticated;
grant execute on function public.hg_file_replace(uuid, jsonb) to authenticated;
grant execute on function public.hg_file_common(uuid) to authenticated;
grant execute on function public.hg_file_ok(uuid) to authenticated;
grant execute on function public.hg_video_local(uuid, boolean) to authenticated;
grant execute on function public.hg_text_todo(text, date) to authenticated;
grant execute on function public.hg_text_set(uuid, text) to authenticated;
grant execute on function public.hg_get() to authenticated;
grant execute on function public.hg_group_save(uuid, text) to authenticated;
grant execute on function public.hg_member_set(uuid, text, boolean, date, integer, text[]) to authenticated;
grant execute on function public.class_file_library(integer) to authenticated;


-- ------------------------------------------------------------
--  10. 현강 4반 묶음 만들기 + 지금 있는 1회차 자료 정리 (다시 실행해도 그대로)
--      222 가 만든 반 이름 그대로(여의도 공날 · 목동 PGA · 반포 송림 · 대전 온율) — 이름이 바뀌었으면 글자 무늬로 찾는다
--      (한 반만 맞으면 그 반 · 여럿이면 D-day 「보낼 반」(237)에 든 반 · 그래도 여럿이면 건너뜀 → 코치룸 반 관리에서 넣기)
-- ------------------------------------------------------------
do $$
declare
  g uuid;
  spec record;
  pick text;
  cand text[];
  ons text[] := coalesce((select classes_on from public.dday_cfg order by id limit 1), '{}');
  q text := coalesce(current_setting('app.hg_quiet', true), '');
  it record;
  k uuid;
  common_bytes bigint;
begin
  insert into public.hg_groups (name, created_by) values ('현강 4반', 'migration-239') on conflict (name) do nothing;
  select id into g from public.hg_groups where name = '현강 4반';

  for spec in select * from (values
      (1, '목동 PGA',   '목동|pga',      date '2026-12-26', 6, time '14:00', array['PGA', '목동']),
      (2, '여의도 공날', '여의도|공날',    date '2026-12-26', 6, time '18:30', array['공날', '공부하기 좋은 날', '여의도']),
      (3, '반포 송림',   '반포|송림',      date '2026-12-27', 0, time '09:30', array['송림', '반포']),
      (4, '대전 온율',   '대전|온율|둔산', date '2026-12-28', 1, time '18:30', array['온율', '대전', '둔산'])
    ) as s(ord, nm, pat, first, dow, at, words) loop
    if exists (select 1 from public.hg_members m join public.hg_groups gg on gg.id = m.group_id
                where gg.id = g and m.sort = spec.ord) then continue; end if;
    cand := array(select c.name from public.classes c where c.name = spec.nm and not exists (select 1 from public.hg_members x where x.class_name = c.name));
    if coalesce(array_length(cand, 1), 0) = 0 then
    cand := array(select c.name from public.classes c where not coalesce(c.archived, false) and c.name ~* spec.pat
                     and not exists (select 1 from public.hg_members x where x.class_name = c.name) order by c.name);
    end if;
    pick := null;
    if array_length(cand, 1) = 1 then pick := cand[1];
    elsif array_length(cand, 1) > 1 then
      cand := array(select x from unnest(cand) x where x = any(ons));
      if array_length(cand, 1) = 1 then pick := cand[1]; end if;
    end if;
    continue when pick is null;
    insert into public.hg_members (class_name, group_id, first_date, first_no, words, sort, updated_by)
    values (pick, g, spec.first, 1, spec.words, spec.ord, 'migration-239') on conflict (class_name) do nothing;
    /* 수업 요일 · 시각이 비어 있을 때만 채운다 */
    update public.classes set lesson_dow = spec.dow where name = pick and lesson_dow is null;
    update public.classes set start_time = spec.at where name = pick and start_time is null;
  end loop;

  /* 1회차에 반마다 따로 들어간 같은 자료(같은 꼬리표 · 같은 이름)를 묶음으로 잇는다
     · 2반 이상에 같은 크기(실물은 실물끼리) → 공통 · 크기가 다른 반 · 한 반에만 있는 자료 → 그 반 「이 반만」
     · 파일 칸은 못 고치므로 이미 올라간 파일은 각자 그대로(지우거나 옮기지 않음) · 빈 반은 비워 둔다 */
  perform set_config('app.hg_quiet', '1', true);
  for it in
    select case when f.kind in ('book', 'required', 'optional') then f.kind else 'gift' end as kk, lower(btrim(f.name)) as nm,
           array_agg(f.id order by f.created_at) as ids
      from public.class_files f join public.hg_members m on m.class_name = f.class_name and m.group_id = g
     where f.hg_key is null and f.course_src is null and f.week_start = public._hg_week(f.class_name, 1)
     group by 1, 2
  loop
    k := gen_random_uuid(); common_bytes := null;
    select x.b into common_bytes from (
      select coalesce(f.bytes, 0) * (case when f.path is null then -1 else 1 end) as b, count(distinct f.class_name) as nc, min(f.created_at) as t0
        from public.class_files f where f.id = any(it.ids) group by 1) x
     where x.nc >= 2 order by x.nc desc, x.t0 limit 1;
    update public.class_files f set hg_key = k, hg_no = 1,
           hg_local = common_bytes is null or coalesce(f.bytes, 0) * (case when f.path is null then -1 else 1 end) <> common_bytes,
           hg_origin = (select y.class_name from public.class_files y where y.id = it.ids[1]),
           hg_from = (select y.class_name from public.class_files y where y.id = it.ids[1]), hg_act = '올림', hg_at = now()
     where f.id = any(it.ids);
  end loop;
  /* 수업 영상 — 같은 주소끼리 */
  for it in
    select v.url, array_agg(v.id order by v.created_at) as ids, count(distinct v.class_name) as nc
      from public.lesson_videos v join public.hg_members m on m.class_name = v.class_name and m.group_id = g
     where v.hg_key is null and v.course_src is null and v.part <> 'makeup' and v.week_start = public._hg_week(v.class_name, 1)
     group by v.url
  loop
    update public.lesson_videos v set hg_key = gen_random_uuid(), hg_no = 1, hg_local = it.nc < 2,
           hg_origin = (select y.class_name from public.lesson_videos y where y.id = it.ids[1]),
           hg_from = (select y.class_name from public.lesson_videos y where y.id = it.ids[1]), hg_act = '올림', hg_at = now()
     where v.id = it.ids[1];
    update public.lesson_videos v set hg_key = (select y.hg_key from public.lesson_videos y where y.id = it.ids[1]), hg_no = 1, hg_local = it.nc < 2,
           hg_origin = (select y.class_name from public.lesson_videos y where y.id = it.ids[1]),
           hg_from = (select y.class_name from public.lesson_videos y where y.id = it.ids[1]), hg_act = '올림', hg_at = now()
     where v.id = any(it.ids[2:]);
  end loop;
  perform set_config('app.hg_quiet', q, true);
end;
$$;


-- ------------------------------------------------------------
--  확인 (모두 true 면 끝) — 반 × 자료 정리표는 check-239-hg-table.sql
-- ------------------------------------------------------------
select 1 as n, '표 · 칸' as what, (to_regclass('public.hg_groups') is not null and to_regclass('public.hg_members') is not null
       and to_regclass('public.class_file_parked') is not null
       and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'class_files' and column_name = 'pdf_text')
       and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'lesson_videos' and column_name = 'hg_key')) as ok
union all
select 2, '현강 4반 묶음에 반 4개', (select count(*) from public.hg_members m join public.hg_groups g on g.id = m.group_id where g.name = '현강 4반') = 4
union all
select 3, '회차 1 — 토 · 일 반은 12/21 주 · 월 반은 12/28 주',
       coalesce((select bool_and(public._hg_week(m.class_name, 1) = case when m.sort = 4 then date '2026-12-28' else date '2026-12-21' end)
                   from public.hg_members m join public.hg_groups g on g.id = m.group_id where g.name = '현강 4반'), false)
union all
select 4, '맞추기 트리거 10개', (select count(*) from pg_trigger where not tgisinternal and tgname in ('class_files_zhg', 'class_files_zhg_after', 'lesson_videos_zhg',
       'lesson_videos_zhg_after', 'lesson_summaries_zhg', 'review_notes_zhg', 'week_common_zhg', 'review_tests_zhg', 'review_tests_zhg_before', 'class_weeks_zhg')) = 10
union all
select 5, '파일 칸 못 고침(_weekly_stamp) · 파일 있으면 받기(238) 그대로',
       (select prosrc from pg_proc where proname = '_weekly_stamp' and pronamespace = 'public'::regnamespace) like '%new.path := old.path%'
       and exists (select 1 from pg_trigger where tgname = 'class_files_pdf_open' and not tgisinternal)
union all
select 6, '학생(anon)은 묶음 함수를 못 부름', not has_function_privilege('anon', 'public.hg_status(text, date)', 'execute')
       and not has_function_privilege('anon', 'public.hg_file_common(uuid)', 'execute')
       and not has_function_privilege('authenticated', 'public._hg_realign(text)', 'execute');
