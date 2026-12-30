-- ============================================================
--  migration-260 — 복습테스트: 반마다 「없음」 · 반 첫 수업은 기본 시험 끔 · 현강 묶음에 들어간 반 시험도 묶음 공통으로 (20261231a · 259 다음)
--
--  실행: Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--  함수 다시 배포 없음(필기 알림 note-remind 는 서버 규칙 _note_review_left → _review_tests_on → _review_ensure_all 을 그대로 읽음).
--  학생 · 제출 · 사진 · 보낸 문자는 바꾸지 않는다 · 시험 줄은 지우지 않는다 · 실제로 보내지 않는다.
--
--  1) 반마다 「복습테스트 없음」 — classes.review_names 를 0개로 둘 수 있음(class_review_names_set 0 ~ 5개)
--     · 0개인 반은 수업일마다 기본 시험이 저절로 생기지 않음(_review_ensure_all) → 필기 알림 문구 「복습테스트 기록」이 안 붙음
--       (_note_review_left 가 켜진 시험이 없으면 null) · 코치룸 · 러닝노트 · 레포트 · QR 은 켜진 시험만 보여 줌(예전 그대로)
--     · 「없음」으로 바꾸는 순간 오늘 이후 수업일의 그 반 기본 시험(낸 학생 없음 · 원장이 더한 시험 아님)은 지우지 않고 「이번 주 빼기」(off)
--       + 「이 반만」(hg_local · 묶음 다른 반에는 번지지 않음) · 표시 auto_off = 'none'
--     · 다시 시험 이름을 넣으면 그 표시가 있는 줄(낸 학생 없음 · 오늘 이후)만 되살림 — 손으로 끈 주는 그대로
--     · 묶음의 다른 반이 시험을 만들어도 「없음」 반에는 시험을 만들지 않음(_hg_rtest_after)
--  2) 반 첫 수업 — classes.first_lesson 이 있는 반의 첫 수업 주(_rv_first_week · 휴강 주는 건너뜀)에 새로 생기는 기본 시험은 「끔」 + 「이 반만」
--     (표시 auto_off = 'first' · 묶음 다른 반에 끔이 번지지 않음 · 공통 값으로 덮이지 않음)
--     · 원장이 「+ 시험 추가」로 넣은 시험(extra) · 이미 있는 시험 · 낸 학생이 있는 시험은 그대로
--     · 코치룸에서 그 주 시험을 다시 켜면 그대로 켜짐(손으로 바꾸면 표시를 지움)
--     · first_lesson 이 비어 있는 예전 반은 첫 수업이 이미 지나 새로 생길 시험이 없음 → 규칙 없음(예전 그대로)
--  3) 현강 묶음에 들어간 반 — 영상 · 배부 자료 · 공지처럼 복습테스트도 같은 회차 · 같은 순서의 묶음 공통 시험 열쇠(hg_key)로 이음
--     · 묶음에 반을 넣거나 첫 수업일 · 회차를 바꾸면(hg_members 트리거) 그 반의 열쇠 없는 시험을 이음(_hg_fill_rtests)
--     · 오늘 이후 · 낸 학생 없음 · 첫 수업 주 아님 · 「이 반만」 아님이면 공통 값(이름 · 문항 수 · 빼기)도 맞춤 · 지난 시험은 열쇠만
--     · 이 파일을 실행할 때 지금 묶음 모두 한 번 이음(다시 실행하면 이을 것이 없어 0)
--  온라인 반 — 수업 요일이 없어 복습테스트가 없음(예전 그대로) · 과정(course) 반도 수업 요일이 없으면 그대로
--  되돌리기: 화면은 git revert. DB 는 249 의 _review_ensure_all · _hg_rtest_before · _hg_rtest_after, 247 의 _hg_member_fill,
--            025 의 class_review_names_set 을 다시 실행(auto_off 칸은 남아도 읽는 곳 없음)
-- ============================================================

/* ---------- 0. 칸 — 규칙이 끈 시험 표시 ('none' = 반 복습테스트 없음 · 'first' = 반 첫 수업) ---------- */
alter table public.review_tests add column if not exists auto_off text;
alter table public.review_tests drop constraint if exists review_tests_auto_off_check;
alter table public.review_tests add constraint review_tests_auto_off_check check (auto_off is null or auto_off in ('none', 'first'));

/* ---------- 1. 반 첫 수업 주 (월요일) — 규칙 한 곳 · first_lesson 없으면 null ---------- */
create or replace function public._rv_first_week(p_class text)
returns date language plpgsql stable security definer set search_path = public as $$
declare c public.classes; w date; i int := 0;
begin
  select * into c from public.classes where name = btrim(coalesce(p_class, ''));
  if not found or c.lesson_dow is null or c.first_lesson is null then return null; end if;
  w := public._monday(c.first_lesson);
  loop
    if public._lesson_base(c.name, w) is not null then return w; end if;
    w := w + 7; i := i + 1;
    if i > 26 then return null; end if;
  end loop;
end;
$$;
revoke all on function public._rv_first_week(text) from public, anon, authenticated;

/* 그 반은 복습테스트가 없는가 (기본 시험 0개) */
create or replace function public._rv_none(p_class text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select cardinality(coalesce(c.review_names, '{}')) = 0 from public.classes c where c.name = btrim(coalesce(p_class, ''))), false);
$$;
revoke all on function public._rv_none(text) from public, anon, authenticated;

/* ---------- 2. 새 주 시험 만들기 — 249 그대로 + 0개 반은 안 만듦(원래도 0번 돎) + 첫 수업 주는 「끔 · 이 반만」 ---------- */
create or replace function public._review_ensure_all(p_class text, p_week date)
returns setof public.review_tests
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.classes;
  b date;
  names text[];
  i int;
  made boolean := false;
  grp boolean;
  first boolean;
begin
  select * into c from public.classes where name = btrim(coalesce(p_class, ''));
  if not found or c.lesson_dow is null then return; end if;
  b := public._lesson_base(c.name, p_week);
  if b is null then return; end if;
  grp := public._hg_gid(c.name) is not null;
  first := p_week = public._rv_first_week(c.name);                              /* 260 첫 수업 */
  names := case when b >= public._review2_from() then coalesce(c.review_names, '{}') else array['복습 TEST'] end;
  for i in 1 .. coalesce(array_length(names, 1), 0) loop
    if not exists (select 1 from public.review_tests where class_name = c.name and week_start = p_week
                    and (test_name = names[i] or (grp and sort_no = i and not extra))) then
      if first then
        insert into public.review_tests (class_name, week_start, lesson_date, q_count, test_name, sort_no, off, hg_local, auto_off, updated_by)
        values (c.name, p_week, b, c.review_q, names[i], i, true, true, 'first', '첫 수업') on conflict do nothing;
      else
        insert into public.review_tests (class_name, week_start, lesson_date, q_count, test_name, sort_no)
        values (c.name, p_week, b, c.review_q, names[i], i) on conflict do nothing;
      end if;
      made := true;
    end if;
  end loop;
  update public.review_tests t set lesson_date = b, updated_at = now()
   where t.class_name = c.name and t.week_start = p_week and t.lesson_date <> b
     and not exists (select 1 from public.review_submissions s where s.test_id = t.id);
  if made then perform public._review_renumber(c.name); end if;
  return query select * from public.review_tests where class_name = c.name and week_start = p_week order by sort_no, test_name;
end;
$$;

/* ---------- 3. 묶음 트리거 — 249 그대로 + 「이 반만」으로 생기는 시험(첫 수업)은 공통 값으로 덮지 않음 · 손으로 켜고 끄면 규칙 표시를 지움 ---------- */
create or replace function public._hg_rtest_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; t public.review_tests;
begin
  if tg_op = 'UPDATE' then
    if new.off is distinct from old.off and new.auto_off is not distinct from old.auto_off then new.auto_off := null; end if;   /* 260 */
    if not public._hg_quiet() and new.hg_key is not null
       and (new.q_count, new.off, new.test_name) is distinct from (old.q_count, old.off, old.test_name) then
      new.hg_from := new.class_name; new.hg_act := '바꿈'; new.hg_at := now();
    end if;
    return new;
  end if;
  if public._rt_is_alt(to_jsonb(new)) then return new; end if;
  g := public._hg_gid(new.class_name); n := public._hg_no(new.class_name, new.week_start);
  if g is null or n is null then return new; end if;
  if new.hg_key is null then
    select x.* into t from public.review_tests x join public.hg_members m on m.class_name = x.class_name and m.group_id = g
     where x.class_name <> new.class_name and x.sort_no = new.sort_no and x.hg_key is not null
       and x.week_start = public._hg_week(x.class_name, n) and not public._rt_is_alt(to_jsonb(x))
       and not exists (select 1 from public.review_tests y where y.class_name = new.class_name and y.week_start = new.week_start and y.hg_key = x.hg_key)
     order by x.hg_local, x.updated_at desc limit 1;
    if t.id is not null then
      new.hg_key := t.hg_key;
      if not t.hg_local and not new.hg_local and not public._hg_quiet() then
        new.q_count := t.q_count; new.off := t.off;
        if not exists (select 1 from public.review_tests y where y.class_name = new.class_name and y.week_start = new.week_start and y.test_name = t.test_name) then
          new.test_name := t.test_name;
        end if;
      end if;
    else
      new.hg_key := gen_random_uuid();
    end if;
  end if;
  new.hg_from := coalesce(new.hg_from, new.class_name); new.hg_act := coalesce(new.hg_act, '올림'); new.hg_at := coalesce(new.hg_at, now());
  return new;
end;
$$;
drop trigger if exists review_tests_zhg_before on public.review_tests;
create trigger review_tests_zhg_before before insert or update on public.review_tests
  for each row execute function public._hg_rtest_before();

/* 공통 시험을 더하거나 고치면 → 같은 회차 다른 반 (249 그대로 + 「없음」 반은 건너뜀 · 그 반 첫 수업 주는 「끔 · 이 반만」으로) */
create or replace function public._hg_rtest_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; m record; w date; b date; made boolean; fst boolean; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_quiet() or public._rt_is_alt(to_jsonb(new)) or new.hg_key is null or new.hg_local then return null; end if;
  if tg_op = 'UPDATE' and ((new.q_count, new.off, new.test_name) is not distinct from (old.q_count, old.off, old.test_name) or old.hg_local) then return null; end if;
  g := public._hg_gid(new.class_name); n := public._hg_no(new.class_name, new.week_start);
  if g is null or n is null then return null; end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = g and class_name <> new.class_name loop
    continue when public._rv_none(m.class_name);                                /* 260 「없음」 반 */
    w := public._hg_week(m.class_name, n);
    continue when w is null;
    b := public._lesson_base(m.class_name, w);
    continue when b is null;
    fst := w = public._rv_first_week(m.class_name);                               /* 260 그 반 첫 수업 */
    made := false;
    if tg_op = 'INSERT' then
      continue when exists (select 1 from public.review_tests x where x.class_name = m.class_name and x.week_start = w and x.hg_key = new.hg_key);
      /* 예전에 따로 생긴 같은 순서 공통 시험(열쇠 없음)은 이어만 둠 */
      update public.review_tests x set hg_key = new.hg_key
       where x.id = (select y.id from public.review_tests y where y.class_name = m.class_name and y.week_start = w and y.sort_no = new.sort_no
                       and y.hg_key is null and not y.hg_local and not public._rt_is_alt(to_jsonb(y)) limit 1);
      continue when found;
      continue when exists (select 1 from public.review_tests x where x.class_name = m.class_name and x.week_start = w and x.test_name = new.test_name);
      if fst then
        insert into public.review_tests (class_name, week_start, lesson_date, q_count, test_name, sort_no, extra, off, hg_key, hg_local, hg_from, hg_act, hg_at, auto_off, updated_by)
        values (m.class_name, w, b, new.q_count, new.test_name, new.sort_no, new.extra, true, new.hg_key, true, new.class_name, '올림', now(), 'first', '첫 수업')
        on conflict do nothing;
      else
        insert into public.review_tests (class_name, week_start, lesson_date, q_count, test_name, sort_no, extra, off, hg_key, hg_local, hg_from, hg_act, hg_at)
        values (m.class_name, w, b, new.q_count, new.test_name, new.sort_no, new.extra, new.off, new.hg_key, false, new.class_name, '올림', now())
        on conflict do nothing;
      end if;
      made := true;
    else
      update public.review_tests x
         set q_count = new.q_count, off = new.off,
             test_name = case when exists (select 1 from public.review_tests y where y.class_name = x.class_name and y.week_start = x.week_start
                                            and y.test_name = new.test_name and y.id <> x.id) then x.test_name else new.test_name end,
             hg_from = new.class_name, hg_act = '바꿈', hg_at = now(), updated_at = now()
       where x.class_name = m.class_name and x.week_start = w and x.hg_key = new.hg_key and not x.hg_local
         and not exists (select 1 from public.review_submissions s where s.test_id = x.id);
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

/* ---------- 4. 묶음에 들어간 반의 시험 잇기 — 영상 · 자료 · 공지(_hg_fill)와 같은 때 ---------- */
create or replace function public._hg_fill_rtests(p_group uuid, p_class text)
returns integer language plpgsql security definer set search_path = public as $$
declare r public.review_tests; n integer; t public.review_tests; k integer := 0; today date := (now() at time zone 'Asia/Seoul')::date;
        q text := coalesce(current_setting('app.hg_quiet', true), ''); adopt boolean;
begin
  perform set_config('app.hg_quiet', '1', true);
  for r in select x.* from public.review_tests x join public.hg_members m on m.class_name = x.class_name and m.group_id = p_group
            where (p_class is null or x.class_name = p_class) and x.hg_key is null and not public._rt_is_alt(to_jsonb(x)) and not x.extra
            order by x.class_name, x.week_start, x.sort_no loop
    n := public._hg_no(r.class_name, r.week_start);
    continue when n is null;
    t := null;
    select x.* into t from public.review_tests x join public.hg_members m on m.class_name = x.class_name and m.group_id = p_group
     where x.class_name <> r.class_name and x.sort_no = r.sort_no and x.hg_key is not null and not x.extra
       and x.week_start = public._hg_week(x.class_name, n) and not public._rt_is_alt(to_jsonb(x))
       and not exists (select 1 from public.review_tests y where y.class_name = r.class_name and y.week_start = r.week_start and y.hg_key = x.hg_key)
     order by x.hg_local, x.updated_at desc limit 1;
    continue when t.id is null;
    adopt := not t.hg_local and not r.hg_local and r.lesson_date >= today and r.auto_off is null
             and r.week_start is distinct from public._rv_first_week(r.class_name)
             and not exists (select 1 from public.review_submissions s where s.test_id = r.id);
    update public.review_tests x
       set hg_key = t.hg_key,
           q_count = case when adopt then t.q_count else x.q_count end,
           off = case when adopt then t.off else x.off end,
           test_name = case when adopt and not exists (select 1 from public.review_tests y where y.class_name = x.class_name and y.week_start = x.week_start
                                                        and y.test_name = t.test_name and y.id <> x.id) then t.test_name else x.test_name end,
           hg_from = coalesce(x.hg_from, t.class_name), hg_act = coalesce(x.hg_act, '이음'), hg_at = coalesce(x.hg_at, now()), updated_at = now()
     where x.id = r.id;
    k := k + 1;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  return k;
end;
$$;
revoke all on function public._hg_fill_rtests(uuid, text) from public, anon, authenticated;

/* 247 그대로 + 시험 잇기 */
create or replace function public._hg_member_fill()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (new.group_id, new.first_date, new.first_no) is not distinct from (old.group_id, old.first_date, old.first_no) then return null; end if;
  perform public._hg_fill(new.group_id, new.class_name, '반 넣기');
  perform public._hg_fill_rtests(new.group_id, new.class_name);              /* 260 */
  return null;
end;
$$;
drop trigger if exists hg_members_zfill on public.hg_members;
create trigger hg_members_zfill after insert or update on public.hg_members
  for each row execute function public._hg_member_fill();

/* ---------- 5. 반 기본 시험 목록 — 0 ~ 5개 (0개 = 「복습테스트 없음」) ---------- */
create or replace function public.class_review_names_set(p_name text, p_names text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  names text[];
  cname text := btrim(coalesce(p_name, ''));
  was integer;
  today date := (now() at time zone 'Asia/Seoul')::date;
  k integer := 0;
begin
  perform public._need_teacher();
  select coalesce(array_agg(n order by o), '{}') into names
    from (select distinct on (btrim(x)) btrim(x) n, o from unnest(coalesce(p_names, '{}')) with ordinality u(x, o)
           where btrim(coalesce(x, '')) <> '' order by btrim(x), o) z;
  if cardinality(names) > 5 then raise exception '시험은 5개까지 정해 주세요.'; end if;
  if exists (select 1 from unnest(names) n where char_length(n) > 20) then raise exception '시험 이름은 20자까지 적어 주세요.'; end if;
  select cardinality(coalesce(review_names, '{}')) into was from public.classes where name = cname;
  if not found then raise exception '‘%’ 반이 없습니다.', p_name; end if;
  update public.classes set review_names = names where name = cname;
  if cardinality(names) = 0 then
    /* 오늘 이후 기본 시험(낸 학생 없음 · 더한 시험 아님 · 대체 시험 아님) → 지우지 않고 이번 주 빼기 + 이 반만 */
    update public.review_tests t set off = true, hg_local = true, auto_off = 'none', updated_by = '복습테스트 없음', updated_at = now()
     where t.class_name = cname and t.lesson_date >= today and not t.off and not t.extra and not public._rt_is_alt(to_jsonb(t))
       and not exists (select 1 from public.review_submissions s where s.test_id = t.id);
    get diagnostics k = row_count;
  elsif was = 0 then
    /* 다시 켬 — 「없음」으로 꺼 둔 줄만(낸 학생 없음 · 오늘 이후) 되살림 */
    update public.review_tests t set off = false, hg_local = false, auto_off = null, updated_by = '복습테스트 다시', updated_at = now()
     where t.class_name = cname and t.lesson_date >= today and t.auto_off = 'none'
       and not exists (select 1 from public.review_submissions s where s.test_id = t.id);
    get diagnostics k = row_count;
  end if;
  return jsonb_build_object('ok', true, 'name', cname, 'review_names', to_jsonb(names), 'none', cardinality(names) = 0, 'changed', k);
end;
$$;
revoke all on function public.class_review_names_set(text, text[]) from public;
grant execute on function public.class_review_names_set(text, text[]) to authenticated;

/* ---------- 6. 지금 묶음 — 열쇠 없는 시험 한 번 잇기 (다시 실행하면 0) ---------- */
do $$
declare g record;
begin
  for g in select id from public.hg_groups loop perform public._hg_fill_rtests(g.id, null); end loop;
end;
$$;

/* ---------- 확인 ---------- */
select 'review_tests.auto_off 칸' as what, exists (select 1 from information_schema.columns where table_name = 'review_tests' and column_name = 'auto_off')::text as ok
union all select '첫 수업 규칙 _rv_first_week', (to_regprocedure('public._rv_first_week(text)') is not null)::text
union all select '「없음」 0개 허용', (position('5개까지' in pg_get_functiondef('public.class_review_names_set(text, text[])'::regprocedure)) > 0)::text
union all select '새 주 시험 첫 수업 끔', (position('260 첫 수업' in pg_get_functiondef('public._review_ensure_all(text, date)'::regprocedure)) > 0)::text
union all select '묶음 반 넣기 → 시험 잇기', (position('_hg_fill_rtests' in pg_get_functiondef('public._hg_member_fill()'::regprocedure)) > 0)::text
union all select '묶음 반 중 열쇠 없는 시험(지난 · 이을 짝 없는 것 빼고) 수 — 참고', (select count(*) from public.review_tests x join public.hg_members m on m.class_name = x.class_name
                                                         where x.hg_key is null and not x.extra and public._hg_no(x.class_name, x.week_start) is not null)::text;
