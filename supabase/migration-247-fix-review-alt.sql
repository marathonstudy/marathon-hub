-- ============================================================
--  migration-247 — 긴급: 복습테스트 「record "new" has no field "alt_of"」 고치기 (20261228o · 246 다음 · 239 를 실행했으면 바로 실행)
--
--  실행: Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄 1~3 true · 4 '없음' · 5 채운 수 · 6 대전 온율 회차 1 영상 1개.
--  원인: migration-239 의 복습테스트 묶음 트리거 함수(_hg_rtest_before · _hg_rtest_after — 트리거 review_tests_zhg_before · review_tests_zhg)가
--        review_tests.alt_of 칸을 읽는데, 이 칸을 만드는 migration-063(대체 시험)이 운영 DB 에는 실행되지 않았다 → 복습테스트 설정을 넣거나 고치면 오류.
--  고침: 칸을 직접 읽지 않고 줄을 jsonb 로 바꿔 'alt_of' 값을 본다 — 칸이 없으면 늘 null(= 대체 시험 아님) · 063 을 나중에 실행해도 그대로 맞게 동작
--        4반 묶음 동작은 그대로: 새 시험은 같은 회차 다른 반의 문항 수 · 끔을 따름 / 고친 시험 이름 · 문항 수 · 끔은 같은 회차 다른 반에(그 반에서 아무도 안 냈을 때만)
--  1) 복습테스트: 칸 · 표 · 줄은 바꾸지 않는다 (함수 두 개만 다시 정의 · 확인용 함수 하나)
--  2) 빈틈 채우기: 묶음의 공통 영상 · 자료 · 공지 · 요약이 일부 반에만 있으면 빠진 반의 그 회차 주에 채움(지우거나 바꾸는 줄 없음 · 더하기만)
--     · 앞으로 묶음에 반을 넣을 때도 채움(hg_members 트리거) · 채운 수는 hg_fill_log 표에 · 확인 줄 5 · 6
--
--  되돌리기: 239 의 두 함수 정의로 돌아가면 같은 오류가 다시 나므로, 문제가 있으면 트리거만 끈다:
--    drop trigger if exists review_tests_zhg_before on public.review_tests; drop trigger if exists review_tests_zhg on public.review_tests;
-- ============================================================

/* 대체 시험인지 — 칸이 없으면 false */
create or replace function public._rt_is_alt(r jsonb) returns boolean language sql immutable as $$
  select coalesce(r ->> 'alt_of', '') <> '';
$$;

/* 복습테스트 — 새로 생기는 시험은 같은 회차 다른 반의 설정(문항 수 · 끔)을 따른다 (239 그대로 · alt_of 칸을 직접 읽지 않음) */
create or replace function public._hg_rtest_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; t public.review_tests;
begin
  if public._hg_quiet() or public._rt_is_alt(to_jsonb(new)) then return new; end if;
  g := public._hg_gid(new.class_name); n := public._hg_no(new.class_name, new.week_start);
  if g is null or n is null then return new; end if;
  select x.* into t from public.review_tests x join public.hg_members m on m.class_name = x.class_name and m.group_id = g
   where x.class_name <> new.class_name and x.test_name = new.test_name and not public._rt_is_alt(to_jsonb(x))
     and x.week_start = public._hg_week(x.class_name, n)
   order by x.updated_at desc limit 1;
  if found then new.q_count := t.q_count; new.off := t.off; end if;
  return new;
end;
$$;

/* 고친 설정 · 더한 시험 → 같은 회차 다른 반 (그 반에서 아무도 안 냈을 때만 바꿈) — 239 그대로 · alt_of 칸을 직접 읽지 않음 */
create or replace function public._hg_rtest_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; m record; w date; b date; made boolean; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_quiet() or public._rt_is_alt(to_jsonb(new)) then return null; end if;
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
       where x.class_name = m.class_name and x.week_start = w and x.test_name = old.test_name and not public._rt_is_alt(to_jsonb(x))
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

/* 트리거는 239 그대로(같은 이름 · 같은 함수) — 없으면 다시 건다 */
drop trigger if exists review_tests_zhg_before on public.review_tests;
create trigger review_tests_zhg_before before insert on public.review_tests
  for each row execute function public._hg_rtest_before();
drop trigger if exists review_tests_zhg on public.review_tests;
create trigger review_tests_zhg after insert or update on public.review_tests
  for each row execute function public._hg_rtest_after();

/* 확인용 — 복습테스트 설정 한 줄을 가짜로 넣고 · 고치고 · 지운 뒤 모두 되돌린다(하위 트랜잭션 롤백) · 오류가 나면 그 글을 돌려줌 */
create or replace function public._mig247_try()
returns text language plpgsql security definer set search_path = public as $$
declare c text; wk date := date '2099-01-05'; v_id uuid; msg text := 'ok';
begin
  select class_name into c from public.hg_members order by sort, class_name limit 1;       -- 묶음 반이 있으면 묶음 트리거까지 지나가게
  c := coalesce(c, '__247 확인__');
  begin
    insert into public.review_tests (class_name, week_start, lesson_date, q_count, test_name, sort_no, extra, off)
    values (c, wk, wk, 10, '__247 확인 시험__', 99, true, false) returning review_tests.id into v_id;
    update public.review_tests set q_count = 11, off = true where review_tests.id = v_id;
    delete from public.review_tests where review_tests.id = v_id;
    raise exception using errcode = 'P0247', message = 'mig247-rollback';
  exception
    when sqlstate 'P0247' then msg := 'ok';                -- 일부러 되돌림 (가짜 줄 · 다른 반에 퍼진 줄 모두 사라짐)
    when others then msg := sqlerrm;
  end;
  return msg;
end;
$$;
revoke all on function public._mig247_try() from public, anon, authenticated;


/* ============================================================
   2) 공통 자료가 묶음 일부 반에만 있는 빈틈 채우기 (20261228o)
      묶음의 공통(이 반만 아님) 수업 영상 · 배부 자료 · 반 공지 · 확정한 수업 요약 중 같은 회차에 일부 반에만 있는 것 → 빠진 반의 그 회차 주에 채움
      · 그 반에 같은 자리 자료가 이미 있으면 채우지 않음 — 영상: 같은 영상 ID 또는 같은 차시의 「이 반만」 영상 / 자료: 같은 이름 + 꼬리표 /
        공지: 그 주 공지가 이미 있음 / 요약: 확정본이 있거나 「이 반만」
      · 「이 반만」 자료(오리엔테이션 등)는 건드리지 않음 · 파일은 하나(같은 보관 파일을 가리킴) · 채운 줄은 공통(같은 묶음 열쇠)
      · 채우는 동안 반 사이 맞추기 트리거는 쉼(app.hg_quiet) — 246 겹침 막기와 부딪히지 않음 · 채운 수는 hg_fill_log 에
      · 앞으로 묶음에 반을 넣거나 첫 수업일을 바꾸면 같은 채우기가 돈다(hg_members 트리거)
   ============================================================ */
create table if not exists public.hg_fill_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  group_id   uuid,
  class_name text,
  why        text not null default '',
  videos     integer not null default 0,
  files      integer not null default 0,
  notices    integer not null default 0,
  summaries  integer not null default 0
);
alter table public.hg_fill_log enable row level security;
revoke all on public.hg_fill_log from anon, authenticated;

create or replace function public._hg_fill(p_group uuid, p_class text default null, p_why text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare m record; r record; w date; nv integer := 0; nf integer := 0; nn integer := 0; ns integer := 0; nos integer;
        q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if p_group is null then return jsonb_build_object('videos', 0, 'files', 0, 'notices', 0, 'summaries', 0); end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = p_group and (p_class is null or class_name = p_class) loop
    /* 수업 영상 — 공통 영상 열쇠마다 하나(가장 먼저 올린 줄) */
    for r in select distinct on (v.hg_key) v.* from public.lesson_videos v join public.hg_members x on x.class_name = v.class_name and x.group_id = p_group
              where v.hg_key is not null and not v.hg_local and v.hg_no is not null and v.part <> 'makeup' and v.course_src is null and v.class_name <> m.class_name
              order by v.hg_key, v.created_at loop
      w := public._hg_week(m.class_name, r.hg_no);
      continue when w is null;
      continue when exists (select 1 from public.lesson_videos y where y.class_name = m.class_name and y.hg_key = r.hg_key);
      continue when exists (select 1 from public.lesson_videos y where y.class_name = m.class_name and y.week_start = w and y.part <> 'makeup'
                             and (public._vid_key(y.url) = public._vid_key(r.url) or (y.hg_local and y.part = r.part)));
      insert into public.lesson_videos (class_name, week_start, part, title, url, sort, hg_key, hg_local, hg_no, hg_origin, hg_from, hg_act, hg_at)
      values (m.class_name, w, r.part, r.title, r.url, r.sort, r.hg_key, false, r.hg_no, r.hg_origin, r.hg_from, r.hg_act, r.hg_at);
      nv := nv + 1;
    end loop;
    /* 배부 자료 */
    for r in select distinct on (f.hg_key) f.* from public.class_files f join public.hg_members x on x.class_name = f.class_name and x.group_id = p_group
              where f.hg_key is not null and not f.hg_local and f.hg_no is not null and f.course_src is null and f.class_name <> m.class_name
              order by f.hg_key, f.created_at loop
      w := public._hg_week(m.class_name, r.hg_no);
      continue when w is null;
      continue when exists (select 1 from public.class_files y where y.class_name = m.class_name and y.hg_key = r.hg_key);
      continue when exists (select 1 from public.class_files y where y.class_name = m.class_name and y.week_start = w
                             and public._dup_txt(y.name) = public._dup_txt(r.name) and public._dup_kind(y.kind) = public._dup_kind(r.kind));
      insert into public.class_files (class_name, week_start, kind, name, orig_name, ext, mime, bytes, path, thumb_path, thumb_bytes,
                                      descr, pages, cover, sort, pdf_open, hg_key, hg_local, hg_no, hg_origin, hg_from, hg_act, hg_at, pdf_text)
      values (m.class_name, w, r.kind, r.name, r.orig_name, r.ext, r.mime, r.bytes, r.path, r.thumb_path, r.thumb_bytes,
              r.descr, r.pages, r.cover, r.sort, true, r.hg_key, false, r.hg_no, r.hg_origin, r.hg_from, r.hg_act, r.hg_at, r.pdf_text);
      nf := nf + 1;
    end loop;
    /* 반 공지 — 그 주에 공지가 없을 때만 */
    for r in select distinct on (n.hg_key) n.* from public.class_notices n join public.hg_members x on x.class_name = n.class_name and x.group_id = p_group
              where n.hg_key is not null and not n.hg_local and n.hg_no is not null and n.class_name <> m.class_name
              order by n.hg_key, n.updated_at desc loop
      w := public._hg_week(m.class_name, r.hg_no);
      continue when w is null;
      continue when exists (select 1 from public.class_notices y where y.class_name = m.class_name and (y.week_start = w or y.hg_key = r.hg_key));
      insert into public.class_notices (bundle_id, class_name, week_start, title, curriculum, literature, reading, homework, notes, special, materials, videos, visible,
                                        updated_by, hg_key, hg_local, hg_no, hg_origin, hg_from, hg_act, hg_at)
      values (r.bundle_id, m.class_name, w, r.title, r.curriculum, r.literature, r.reading, r.homework, r.notes, r.special, r.materials, r.videos, r.visible,
              r.updated_by, r.hg_key, false, r.hg_no, r.hg_origin, r.hg_from, r.hg_act, r.hg_at);
      nn := nn + 1;
    end loop;
    /* 확정한 수업 요약 — 회차마다 가장 최근 확정본(이 반만 아닌 것) */
    for r in select distinct on (z.no) z.* from (
               select s.*, public._hg_no(s.class_name, s.week_start) as no
                 from public.lesson_summaries s join public.hg_members x on x.class_name = s.class_name and x.group_id = p_group
                where s.confirmed is not null and not s.hg_local and s.class_name <> m.class_name) z
              where z.no is not null order by z.no, z.confirmed_at desc nulls last loop
      w := public._hg_week(m.class_name, r.no);
      continue when w is null;
      continue when exists (select 1 from public.lesson_summaries y where y.class_name = m.class_name and y.week_start = w and (y.confirmed is not null or y.hg_local));
      insert into public.lesson_summaries (class_name, week_start, status, confirmed, confirmed_by, confirmed_at, hg_from)
      values (m.class_name, w, 'confirmed', r.confirmed, r.confirmed_by, r.confirmed_at, r.class_name)
      on conflict (class_name, week_start) do update set confirmed = excluded.confirmed, confirmed_by = excluded.confirmed_by,
             confirmed_at = excluded.confirmed_at, status = 'confirmed', hg_from = excluded.hg_from, updated_at = now()
       where public.lesson_summaries.confirmed is null and not public.lesson_summaries.hg_local;
      get diagnostics nos = row_count;
      ns := ns + nos;
    end loop;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  if nv + nf + nn + ns > 0 or p_why = 'migration-247' then
    insert into public.hg_fill_log (group_id, class_name, why, videos, files, notices, summaries) values (p_group, p_class, p_why, nv, nf, nn, ns);
  end if;
  return jsonb_build_object('videos', nv, 'files', nf, 'notices', nn, 'summaries', ns);
end;
$$;
revoke all on function public._hg_fill(uuid, text, text) from public, anon, authenticated;

/* 앞으로 — 묶음에 반을 넣거나 첫 수업일 · 회차를 바꾸면 그 반의 빈틈을 채움 */
create or replace function public._hg_member_fill()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (new.group_id, new.first_date, new.first_no) is not distinct from (old.group_id, old.first_date, old.first_no) then return null; end if;
  perform public._hg_fill(new.group_id, new.class_name, '반 넣기');
  return null;
end;
$$;
drop trigger if exists hg_members_zfill on public.hg_members;
create trigger hg_members_zfill after insert or update on public.hg_members
  for each row execute function public._hg_member_fill();

/* 지금 있는 빈틈 — 모든 묶음 (다시 실행하면 채울 것이 없어 0) */
do $$
declare g record;
begin
  for g in select id from public.hg_groups loop perform public._hg_fill(g.id, null, 'migration-247'); end loop;
end;
$$;


/* ---------- 확인 ---------- */
select 1 as n, '트리거 함수가 alt_of 칸을 직접 읽지 않음' as what,
       (not exists (select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace
                     where s.nspname = 'public' and p.proname in ('_hg_rtest_before', '_hg_rtest_after')
                       and p.prosrc ~* '\m(new|old|x|y|t)\.alt_of\M'))::text as ok
union all select 2, '트리거 두 개 걸림(review_tests_zhg_before · review_tests_zhg)',
       ((select count(*) from pg_trigger where tgname in ('review_tests_zhg_before', 'review_tests_zhg') and not tgisinternal) = 2)::text
union all select 3, '복습테스트 설정 가짜 한 줄 넣기 · 고치기 · 지우기(롤백) 오류 없음',
       (public._mig247_try() = 'ok')::text
union all select 4, '239~246 함수가 읽는 칸 중 운영에 없는 칸',
       coalesce((select string_agg(t || '.' || c, ', ' order by t, c) from (values
         ('review_tests','id'),('review_tests','class_name'),('review_tests','week_start'),('review_tests','lesson_date'),('review_tests','q_count'),('review_tests','off'),
         ('review_tests','updated_at'),('review_tests','test_name'),('review_tests','sort_no'),('review_tests','extra'),
         ('review_submissions','id'),('review_submissions','test_id'),('review_submissions','student_id'),('review_submissions','class_name'),('review_submissions','q_count'),('review_submissions','updated_at'),
         ('class_files','course_src'),('class_files','thumb_path'),('class_files','thumb_bytes'),('class_files','descr'),('class_files','pages'),('class_files','cover'),('class_files','sort'),('class_files','pdf_open'),
         ('lesson_videos','course_src'),('lesson_videos','part'),('lesson_videos','student_ids'),
         ('class_notices','bundle_id'),('class_notices','special'),('class_notices','materials'),('class_notices','videos'),('class_notices','visible'),
         ('class_weeks','lesson_date'),('class_weeks','canceled'),
         ('classes','archived'),('classes','lesson_dow'),('classes','first_lesson'),('classes','start_time'),('classes','end_on'),('classes','kind'),('classes','app_class_id'),
         ('lesson_summaries','status'),('lesson_summaries','confirmed'),('lesson_summaries','confirmed_by'),('lesson_summaries','confirmed_at'),
         ('review_notes','lesson_date'),('review_notes','status'),('review_notes','confirmed'),('review_notes','confirmed_by'),('review_notes','confirmed_at'),
         ('week_common','lessons'),('week_common','comment'),('week_common','extra'),('week_common','local'),
         ('students','parent_phone2'),('students','left_on'),('students','start_on'),
         ('student_links','student_code'),('student_links','app_user_id'),('student_links','app_user_by'),('student_links','app_user_at'),('student_links','app_link_state'),
         ('student_links','app_link_cands'),('student_links','app_link_tried'),('student_links','app_link_why'),('student_links','app_link_guess'),('student_links','app_link_note'),
         ('app_records','student_id'),('app_records','fetched_at'),('app_records','fail_at'),('app_records','fail_count'),
         ('note_photos','student_id'),('student_notes','student_id')
       ) need(t, c)
       where not exists (select 1 from information_schema.columns ic where ic.table_schema = 'public' and ic.table_name = need.t and ic.column_name = need.c)), '없음')
union all select 5, '빈틈 채운 것 n개(영상 n · 자료 n · 공지 n · 요약 n)',
       (select (sum(videos + files + notices + summaries))::text || '개(영상 ' || sum(videos) || ' · 자료 ' || sum(files) || ' · 공지 ' || sum(notices) || ' · 요약 ' || sum(summaries) || ')'
          from public.hg_fill_log where why = 'migration-247')
union all select 6, '대전 온율 회차 1 공통 수업 영상 n개(1 이면 됨)',
       (select count(*)::text from public.lesson_videos v join public.hg_members m on m.class_name = v.class_name
         where v.class_name ~ '대전|온율' and v.part <> 'makeup' and not v.hg_local and v.week_start = public._hg_week(v.class_name, 1));
