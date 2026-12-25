-- ============================================================
--  마라톤 코치룸 — 현강 정규반 1년 · 앱 반 이어 붙이기 · 반 배정 (migration-222-hyeongang.sql · 20261226b)
--
--  ★ 실행 순서 — ① git push → ② 이 SQL → ③ 함수 app-sync 다시 배포 → ④ supabase/check-hyeongang-1226.sql
--  여러 번 실행해도 안전하다. 학생 · 기록은 지우지 않는다. 실제 문자 · 알림 없음(새 반은 자동 발송 꺼짐).
--
--  1. 새 반 만들기(class_create) — 학생 0명이어도 · 이름 · 현강/온라인 · 요일 · 시작 · 끝 시간 · 개강일 · 종강일 · 연결할 앱 반
--     만든 반은 classes 표에 바로(「오늘」 · 작성 · 출석부 · 수업일 계산은 classes 의 요일 · 첫 수업일을 읽는다)
--     자동 발송 꺼짐(필기 알림 · 수업 전 알림 · 레포트 자동 업데이트) · 복습 시험 기본 「복습 TEST, 선택과목(언매) TEST」
--  2. 앱 반 이어 붙이기(class_app_links) — 코치룸 반 하나에 앱 반 여러 개를 기간별로(예: 12/23~3/31 윈터 → 4월부터 다음 앱 반)
--     앱 기록은 학생 단위로 받으므로(app-sync) 연결된 모든 앱 반 기록이 한 학생 기록에 그대로 합쳐진다 · 이 표는 「어느 앱 반이 이 반 학생인지」(명단 · 배정)에 쓴다
--  3. 「지금 반」 — 코치룸 종강일이 적힌 현강 반은 코치룸 종강일 기준(앱 반 이름 「윈터」 · 앱 반 기간 끝남과 상관없음)
--     수강 중(_hub_enrolled)은 이미 코치룸 종강일 기준 · 동기화 지금 반(_app_cur_classes)도 같은 기준으로(개강 일주일 전부터 · 수업 없는 주에도)
--  4. 반 배정(app_assign_queue) — 앱 반 명단에 있는데 코치룸에 없는 학생
--     이름이 같은 학생이 그 앱 반에 이어진 코치룸 반에 한 명 있으면 → 자동 연결
--     이어진 코치룸 반이 하나뿐이면(예: [현장·대전] → 대전 온율) → 그 반 학생으로 자동
--     여럿이면(예: [현장] 윈터 → 여의도 공날 · 목동 PGA · 반포 송림) → 「반 배정 필요」(코치룸 「오늘」 · 조교도 배정)
--     배정 전 학생은 students 에 없으므로 어느 반 발송 · 우수자 · 레포트에도 들어가지 않는다
--     보관된 반(작년 목동반 · 반포반 등) · 퇴원 학생에 이름 + 번호가 같은 학생이 있으면 「작년 기록 이어 붙이기」 제안
--  5. 현강 정규반 4개(1년 수능 정규반 · 종강 2027-11-14) — 여의도 공날(있으면 시간 · 기간 · 앱 연결만) · 목동 PGA · 반포 송림 · 대전 온율
-- ============================================================

/* ---------- 1. 앱 반 이어 붙이기 표 ---------- */
create table if not exists public.class_app_links (
  id           bigserial primary key,
  class_name   text not null references public.classes (name) on update cascade on delete cascade,
  app_class_id bigint,                                   -- 앱 반 번호(모르면 비움 · 앱 기록에 같은 이름 반이 보이면 채움)
  app_title    text not null default '',                 -- 앱 반 이름
  from_d       date,                                     -- 이 날부터(비면 처음부터)
  to_d         date,                                     -- 이 날까지(비면 다음 앱 반이 붙을 때까지)
  created_by   text not null default '',
  created_at   timestamptz not null default now(),
  constraint class_app_links_what check (app_class_id is not null or app_title <> ''),
  constraint class_app_links_span check (from_d is null or to_d is null or from_d <= to_d),
  constraint class_app_links_title_len check (char_length(app_title) <= 120)
);
create unique index if not exists class_app_links_uq on public.class_app_links (class_name, coalesce(app_class_id, 0), app_title, coalesce(from_d, '1900-01-01'::date));
create index if not exists class_app_links_app on public.class_app_links (app_class_id);
alter table public.class_app_links enable row level security;
revoke all on public.class_app_links from anon, authenticated;

/* 앱 반 이름 → 번호(앱 기록 · 온라인 반 기간에 보인 것) */
create or replace function public._app_title_id(p_title text)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(
    (select q.app_class_id::bigint from public.online_class_period q where q.title = p_title and q.app_class_id ~ '^\d{1,15}$' limit 1),
    (select (c ->> 'id')::bigint from public.app_records r
       cross join lateral jsonb_array_elements(case when jsonb_typeof(r.cls) = 'array' then r.cls else '[]'::jsonb end) c
      where jsonb_typeof(c) = 'object' and c ->> 'title' = p_title and coalesce(c ->> 'id', '') ~ '^\d{1,15}$' limit 1));
$$;
revoke all on function public._app_title_id(text) from public, anon, authenticated;

/* 번호 빈 줄 채우기(이름으로) */
create or replace function public._cls_link_fill()
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.class_app_links l set app_class_id = public._app_title_id(l.app_title)
   where l.app_class_id is null and l.app_title <> '' and public._app_title_id(l.app_title) is not null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public._cls_link_fill() from public, anon, authenticated;

/* 그 반에 이어진 앱 반들(시작 순) */
create or replace function public._cls_apps(p_class text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('lid', l.id, 'id', l.app_class_id, 'title', l.app_title,
                    'from', to_char(l.from_d, 'YYYY-MM-DD'), 'to', to_char(l.to_d, 'YYYY-MM-DD')))
                  order by l.from_d nulls first, l.id), '[]'::jsonb)
    from public.class_app_links l where l.class_name = p_class;
$$;
revoke all on function public._cls_apps(text) from public, anon, authenticated;

/* 그 앱 반이 그날 이어진 코치룸 반(보관 반 빼고 · 이름 순) — 번호가 같거나(번호 있을 때) 이름이 같거나 */
create or replace function public._app_link_classes(p_app bigint, p_title text, p_day date)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct l.class_name order by l.class_name), '{}')
    from public.class_app_links l join public.classes k on k.name = l.class_name
   where not coalesce(k.archived, false)
     and ((p_app is not null and l.app_class_id = p_app) or (coalesce(p_title, '') <> '' and l.app_title = p_title))
     and (l.from_d is null or l.from_d <= p_day + 14)
     and (l.to_d is null or l.to_d >= p_day - 1)
     and (k.end_on is null or k.end_on >= p_day);
$$;
revoke all on function public._app_link_classes(bigint, text, date) from public, anon, authenticated;

/* ---------- 2. 새 반 만들기 · 앱 반 잇기 (운영진) ---------- */
create or replace function public._hm_time(p text, p_what text)
returns time language plpgsql immutable as $$
begin
  if coalesce(btrim(p), '') = '' then return null; end if;
  if btrim(p) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '% 은 18:30 처럼 적어 주세요.', p_what; end if;
  return btrim(p)::time;
end;
$$;

create or replace function public.class_app_link_add(p_class text, p_app bigint, p_title text, p_from date, p_to date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t text := left(btrim(regexp_replace(coalesce(p_title, ''), '[[:cntrl:]]', '', 'g')), 120); nid bigint; k public.classes;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into k from public.classes where name = btrim(coalesce(p_class, ''));
  if not found then raise exception '그 반을 찾지 못했습니다.'; end if;
  if p_app is null and t = '' then raise exception '앱 반을 골라 주세요.'; end if;
  if p_app is not null and p_app <= 0 then raise exception '앱 반 번호가 이상합니다.'; end if;
  if p_from is not null and p_to is not null and p_to < p_from then raise exception '끝나는 날이 시작일보다 앞입니다.'; end if;
  if exists (select 1 from public.class_app_links l where l.class_name = k.name and coalesce(l.app_class_id, 0) = coalesce(p_app, 0) and l.app_title = t
                and l.from_d is not distinct from p_from) then
    return jsonb_build_object('ok', true, 'same', true, 'apps', public._cls_apps(k.name));
  end if;
  /* 앞 앱 반(끝나는 날 비어 있고 더 일찍 시작)은 새 앱 반 시작 전날까지 */
  if p_from is not null then
    update public.class_app_links l set to_d = p_from - 1
     where l.class_name = k.name and l.to_d is null and (l.from_d is null or l.from_d < p_from);
  end if;
  insert into public.class_app_links (class_name, app_class_id, app_title, from_d, to_d, created_by)
  values (k.name, p_app, t, p_from, p_to, coalesce(auth.jwt() ->> 'email', ''))
  returning id into nid;
  perform public._cls_link_fill();
  /* 지금 이어진 앱 반 번호는 반 칸(app_class_id)에도 — 명단으로 앱 연결 채우기(182 app_roster_link)가 같은 번호를 본다 */
  update public.classes c set app_class_id = x.app_class_id
    from (select l.app_class_id from public.class_app_links l
           where l.class_name = k.name and l.app_class_id is not null
             and (l.from_d is null or l.from_d <= (now() at time zone 'Asia/Seoul')::date + 14)
           order by l.from_d desc nulls last, l.id desc limit 1) x
   where c.name = k.name and c.app_class_id is distinct from x.app_class_id;
  return jsonb_build_object('ok', true, 'id', nid, 'apps', public._cls_apps(k.name));
end;
$$;
revoke all on function public.class_app_link_add(text, bigint, text, date, date) from public, anon;
grant execute on function public.class_app_link_add(text, bigint, text, date, date) to authenticated;

create or replace function public.class_app_link_del(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cn text;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  delete from public.class_app_links where id = p_id returning class_name into cn;
  if cn is null then raise exception '그 연결을 찾지 못했습니다.'; end if;
  return jsonb_build_object('ok', true, 'apps', public._cls_apps(cn));
end;
$$;
revoke all on function public.class_app_link_del(bigint) from public, anon;
grant execute on function public.class_app_link_del(bigint) to authenticated;

/* 반마다 이어진 앱 반(반 관리 화면) */
create or replace function public.class_app_links_get()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  perform public._cls_link_fill();
  return coalesce((select jsonb_object_agg(x.class_name, public._cls_apps(x.class_name))
                     from (select distinct class_name from public.class_app_links) x), '{}'::jsonb);
end;
$$;
revoke all on function public.class_app_links_get() from public, anon;
grant execute on function public.class_app_links_get() to authenticated;

create or replace function public.class_create(p_name text, p_kind text, p_dow integer, p_start text, p_end text,
                                               p_first date, p_end_on date, p_app bigint default null, p_app_title text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nm text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  kd text := case when coalesce(p_kind, '') = 'online' then 'online' else '' end;
  st time := public._hm_time(p_start, '시작 시각');
  en time := public._hm_time(p_end, '끝 시각');
  lk jsonb := null;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if nm = '' or char_length(nm) > 30 then raise exception '반 이름은 1 ~ 30자로 적어 주세요.'; end if;
  if nm = '(반 없음)' then raise exception '그 이름은 쓸 수 없습니다.'; end if;
  if exists (select 1 from public.classes where name = nm) then
    raise exception '‘%’ 반이 이미 있습니다%. 다른 이름을 적어 주세요.', nm, case when (select archived from public.classes where name = nm) then ' (보관된 반)' else '' end;
  end if;
  if p_dow is not null and p_dow not between 0 and 6 then raise exception '요일을 골라 주세요.'; end if;
  if st is not null and en is not null and en <= st then raise exception '끝 시각은 시작 시각보다 뒤여야 합니다.'; end if;
  if p_first is not null and p_end_on is not null and p_end_on < p_first then raise exception '종강일이 개강일보다 앞입니다.'; end if;
  if p_dow is not null and p_first is not null and extract(dow from p_first)::int <> p_dow then raise exception '개강일 요일이 수업 요일과 다릅니다.'; end if;
  insert into public.classes (name, created_by, kind, lesson_dow, first_lesson, sched_by, sched_at, start_time, end_time, end_on,
                              review_names, note_remind, pre_remind, upd_auto, send_on)
  values (nm, coalesce(auth.jwt() ->> 'email', ''), kd, p_dow, p_first, case when p_dow is not null then coalesce(auth.jwt() ->> 'email', '') end,
          case when p_dow is not null then now() end, st, en, p_end_on,
          array['복습 TEST', '선택과목(언매) TEST'], false, false, false, kd <> 'online');
  if p_app is not null or coalesce(btrim(p_app_title), '') <> '' then
    lk := public.class_app_link_add(nm, p_app, p_app_title, null, null);
  end if;
  return jsonb_build_object('ok', true, 'name', nm, 'apps', public._cls_apps(nm));
end;
$$;
revoke all on function public.class_create(text, text, integer, text, text, date, date, bigint, text) from public, anon;
grant execute on function public.class_create(text, text, integer, text, text, date, date, bigint, text) to authenticated;

/* ---------- 3. 「지금 반」 — 코치룸 종강일이 적힌 현강 반은 코치룸 종강일 기준 ---------- */
/* 219 _app_cur_classes + 종강일이 적힌 현강 반: 개강 일주일 전 ~ 종강일 내내 지금 반(수업 없는 주 · 앱 반 기간 끝남과 상관없이) */
create or replace function public._app_cur_classes(p_day date)
returns table (cn text, wk boolean)
language sql stable security definer set search_path = public as $$
  select k.name, a.w
    from public.classes k
    cross join lateral (select case when coalesce(k.kind, '') <> 'online' then public._app_class_active(k.name, p_day) else false end as w) a
   where not coalesce(k.archived, false)
     and (public._cls_end(k.name, k.end_on) is null or public._cls_end(k.name, k.end_on) >= p_day)
     and case when coalesce(k.kind, '') = 'online'
              then not exists (select 1 from public.online_class_final f where f.class_name = k.name)
              when k.end_on is not null and k.lesson_dow is not null
              then k.first_lesson is null or k.first_lesson <= p_day + 7
              else a.w or public._app_class_active(k.name, p_day - 7) end;
$$;
revoke all on function public._app_cur_classes(date) from public, anon, authenticated;

/* 화면 반 정보(_cls_span · 219) + 이어진 앱 반(apps) */
create or replace function public._cls_span(p_name text, p_end_on date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object('end', to_char(public._cls_end(p_name, p_end_on), 'YYYY-MM-DD'),
                                              'from', (select to_char(q.open_d, 'YYYY-MM-DD') from public.online_class_period q where q.class_name = p_name),
                                              'apps', (select nullif(public._cls_apps(p_name), '[]'::jsonb))));
$$;
revoke all on function public._cls_span(text, date) from public, anon, authenticated;

/* 반이 그날 「지금 반」인지(확인 SQL · 화면 같은 기준) */
create or replace function public._cls_live(p_name text, p_day date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public._app_cur_classes(p_day) x where x.cn = p_name);
$$;
revoke all on function public._cls_live(text, date) from public, anon, authenticated;

/* 다음 수업일(오늘 포함 · 6주 안) */
create or replace function public._cls_next_lesson(p_name text, p_day date)
returns date language sql stable security definer set search_path = public as $$
  select min(d)::date from generate_series(p_day, p_day + 42, interval '1 day') d where public._note_lesson_today(p_name, d::date);
$$;
revoke all on function public._cls_next_lesson(text, date) from public, anon, authenticated;

/* ---------- 4. 반 배정 ---------- */
create table if not exists public.app_assign_queue (
  uid          bigint primary key,                       -- 앱 학생번호
  name         text not null,
  grade        text not null default '',
  phone        text not null default '',                 -- 숫자만
  parent       text not null default '',
  app_class_id bigint,
  app_title    text not null default '',
  cands        text[] not null default '{}',             -- 고를 수 있는 코치룸 반
  prev         uuid,                                     -- 작년 기록(보관 반 · 퇴원 학생 중 이름 + 번호 같은 학생)
  state        text not null default 'wait' check (state in ('wait', 'done', 'skip')),
  done_class   text,
  done_by      text,
  done_at      timestamptz,
  seen_at      timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
alter table public.app_assign_queue enable row level security;
revoke all on public.app_assign_queue from anon, authenticated;

/* 작년 기록 — 보관된 반 학생이거나 퇴원 학생 · 이름 + 번호(학생 · 학부모 번호 중 하나) 같음 · 아직 앱 학생번호가 다르지 않음 */
create or replace function public._assign_prev(p_name text, p_phone text, p_parent text)
returns uuid language sql stable security definer set search_path = public as $$
  select s.id from public.students s
    left join public.classes k on k.name = s.class_name
    left join public.student_links l on l.student_id = s.id
   where public._name_key(s.name) = public._name_key(p_name)
     and (s.archived or coalesce(k.archived, false))
     and l.app_user_id is null
     and ((public._digits(p_phone) <> '' and public._digits(p_phone) in (public._digits(s.student_phone), public._digits(s.parent_phone)))
       or (public._digits(p_parent) <> '' and public._digits(p_parent) in (public._digits(s.student_phone), public._digits(s.parent_phone))))
   order by s.updated_at desc limit 1;
$$;
revoke all on function public._assign_prev(text, text, text) from public, anon, authenticated;

/* 앱 반 명단 p_rows [{ uid, name, grade, phone, parent }] → 연결 · 자동 배정 · 배정 대기 (함수 app-sync · 서버만) */
create or replace function public.app_assign_save(p_app_class bigint, p_title text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r jsonb; xu bigint; nm text; cls text[]; same uuid[]; nid uuid; today date := (now() at time zone 'Asia/Seoul')::date;
  n_have int := 0; n_link int := 0; n_new int := 0; n_wait int := 0;
begin
  perform public._cls_link_fill();
  cls := public._app_link_classes(p_app_class, p_title, today);
  if coalesce(array_length(cls, 1), 0) = 0 then return jsonb_build_object('ok', false, 'reason', 'class'); end if;
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) limit 500 loop
    xu := case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end;
    nm := left(btrim(coalesce(r ->> 'name', '')), 40);
    if xu is null or xu <= 0 or nm = '' then continue; end if;
    /* 이미 코치룸 학생(보관 포함) → 그대로 · 기다리던 줄은 끝 */
    if exists (select 1 from public.student_links l where l.app_user_id = xu) then
      n_have := n_have + 1;
      update public.app_assign_queue set state = 'done', done_at = coalesce(done_at, now()) where app_assign_queue.uid = xu and state = 'wait';
      continue;
    end if;
    if exists (select 1 from public.app_assign_queue q where q.uid = xu and q.state <> 'wait') then continue; end if;   /* 배정 안 함 · 끝난 줄은 다시 묻지 않음 */
    /* 이어진 코치룸 반에 이름이 같고 앱 연결이 빈 재원 학생이 한 명 → 그 학생에 연결 */
    select array_agg(s.id) into same from public.students s left join public.student_links l on l.student_id = s.id
     where not s.archived and s.class_name = any(cls) and l.app_user_id is null and public._name_key(s.name) = public._name_key(nm);
    if coalesce(array_length(same, 1), 0) = 1 then
      insert into public.student_links (student_id) values (same[1]) on conflict (student_id) do nothing;
      update public.student_links set app_user_id = xu, app_user_by = 'assign', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
       where student_id = same[1];
      delete from public.app_assign_queue q where q.uid = xu;
      n_link := n_link + 1;
      continue;
    end if;
    /* 이어진 코치룸 반이 하나뿐 · 같은 이름이 없음 → 그 반 학생으로 */
    if array_length(cls, 1) = 1 and coalesce(array_length(same, 1), 0) = 0 and public._assign_prev(nm, r ->> 'phone', r ->> 'parent') is null then
      begin
        insert into public.students (name, grade, class_name, student_phone, parent_phone, start_on)
        values (nm, left(coalesce(r ->> 'grade', ''), 10), cls[1], public._digits(r ->> 'phone'), public._digits(r ->> 'parent'), today)
        returning id into nid;
        insert into public.student_links (student_id) values (nid) on conflict (student_id) do nothing;
        update public.student_links set app_user_id = xu, app_user_by = 'assign', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
         where student_id = nid;
        delete from public.app_assign_queue q where q.uid = xu;
        n_new := n_new + 1;
      exception when others then null;
      end;
      continue;
    end if;
    /* 반 배정 필요 */
    insert into public.app_assign_queue as q (uid, name, grade, phone, parent, app_class_id, app_title, cands, prev, seen_at)
    values (xu, nm, left(coalesce(r ->> 'grade', ''), 10), public._digits(r ->> 'phone'), public._digits(r ->> 'parent'), p_app_class, left(coalesce(p_title, ''), 120), cls,
            public._assign_prev(nm, r ->> 'phone', r ->> 'parent'), now())
    on conflict (uid) do update set name = excluded.name, grade = excluded.grade, phone = excluded.phone, parent = excluded.parent,
       app_class_id = excluded.app_class_id, app_title = excluded.app_title, cands = excluded.cands, prev = excluded.prev, seen_at = now()
     where q.state = 'wait';
    n_wait := n_wait + 1;
  end loop;
  return jsonb_build_object('ok', true, 'have', n_have, 'linked', n_link, 'created', n_new, 'wait', n_wait);
end;
$$;
revoke all on function public.app_assign_save(bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.app_assign_save(bigint, text, jsonb) to service_role;

/* 명단을 볼 앱 반(함수 app-sync · 한 시간에 한 번) — 지금 이어진 앱 반 번호 · 이름 */
create or replace function public.app_assign_due()
returns jsonb language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; last timestamptz;
begin
  select (value ->> 'at')::timestamptz into last from public.app_settings where key = 'app_assign_run';
  if last is not null and last > now() - interval '55 minutes' then return '[]'::jsonb; end if;
  insert into public.app_settings (key, value) values ('app_assign_run', jsonb_build_object('at', now()))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  perform public._cls_link_fill();
  return coalesce((select jsonb_agg(distinct jsonb_build_object('id', l.app_class_id, 'title', l.app_title))
                     from public.class_app_links l join public.classes k on k.name = l.class_name
                    where l.app_class_id is not null and not coalesce(k.archived, false)
                      and (l.from_d is null or l.from_d <= today + 14) and (l.to_d is null or l.to_d >= today - 1)
                      and (k.end_on is null or k.end_on >= today)), '[]'::jsonb);
end;
$$;
revoke all on function public.app_assign_due() from public, anon, authenticated;
grant execute on function public.app_assign_due() to service_role;

/* 「오늘」 반 배정 필요 목록(운영진 · 조교 포함) */
create or replace function public.app_assign_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  return jsonb_build_object('ok', true,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('uid', q.uid, 'name', q.name, 'grade', q.grade,
                         'tail', right(coalesce(nullif(q.phone, ''), q.parent), 4), 'app', q.app_title,
                         'cands', (select coalesce(jsonb_agg(c order by c), '[]'::jsonb) from unnest(q.cands) c
                                    where exists (select 1 from public.classes k where k.name = c and not coalesce(k.archived, false))),
                         'prev', case when p.id is not null then jsonb_build_object('id', p.id, 'cls', p.class_name, 'left', p.archived) end,
                         'seen', q.seen_at) order by q.created_at, q.uid)
                        from public.app_assign_queue q left join public.students p on p.id = q.prev
                       where q.state = 'wait'), '[]'::jsonb),
    'apps', coalesce((select jsonb_agg(distinct l.app_class_id) from public.class_app_links l join public.classes k on k.name = l.class_name
                       where l.app_class_id is not null and not coalesce(k.archived, false) and (k.end_on is null or k.end_on >= (now() at time zone 'Asia/Seoul')::date)), '[]'::jsonb));
end;
$$;
revoke all on function public.app_assign_list() from public, anon;
grant execute on function public.app_assign_list() to authenticated;

/* 배정 — 반을 골라 학생으로(작년 기록을 고르면 그 학생을 이 반으로 옮겨 이어 붙임) · p_class 가 null 이면 「배정 안 함」 */
create or replace function public.app_assign_set(p_uid bigint, p_class text, p_prev uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare q public.app_assign_queue; nid uuid; who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into q from public.app_assign_queue where uid = p_uid for update;
  if not found or q.state <> 'wait' then raise exception '이미 배정했거나 없는 학생입니다. 새로고침해 주세요.'; end if;
  if p_class is null then
    update public.app_assign_queue set state = 'skip', done_by = who, done_at = now() where uid = p_uid;
    return jsonb_build_object('ok', true, 'skip', true);
  end if;
  if not (p_class = any(q.cands)) or not exists (select 1 from public.classes k where k.name = p_class and not coalesce(k.archived, false)) then
    raise exception '그 반에는 배정할 수 없습니다.';
  end if;
  if exists (select 1 from public.student_links l where l.app_user_id = p_uid) then
    update public.app_assign_queue set state = 'done', done_by = who, done_at = now() where uid = p_uid;
    raise exception '이미 코치룸 학생에 연결된 앱 학생입니다.';
  end if;
  if p_prev is not null then
    if p_prev is distinct from q.prev then raise exception '작년 기록이 바뀌었습니다. 새로고침해 주세요.'; end if;
    update public.students set class_name = p_class, archived = false, left_on = null, updated_at = now() where id = p_prev;
    nid := p_prev;
  else
    insert into public.students (name, grade, class_name, student_phone, parent_phone, start_on)
    values (q.name, q.grade, p_class, q.phone, q.parent, (now() at time zone 'Asia/Seoul')::date)
    returning id into nid;
  end if;
  insert into public.student_links (student_id) values (nid) on conflict (student_id) do nothing;
  update public.student_links set app_user_id = p_uid, app_user_by = 'assign', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
   where student_id = nid;
  update public.app_assign_queue set state = 'done', done_class = p_class, done_by = who, done_at = now() where uid = p_uid;
  return jsonb_build_object('ok', true, 'student', nid, 'prev', p_prev is not null);
end;
$$;
revoke all on function public.app_assign_set(bigint, text, uuid) from public, anon;
grant execute on function public.app_assign_set(bigint, text, uuid) to authenticated;

/* ---------- 5. 현강 정규반 4개 ---------- */
do $$
declare
  r record;
  e date := '2027-11-14';
begin
  for r in select * from (values
      ('여의도 공날', 6, '18:30', '22:00', '2026-12-26'::date, '[현장] 윈터 국어 마라톤'),
      ('목동 PGA',   6, '14:00', '17:30', '2026-12-26'::date, '[현장] 윈터 국어 마라톤'),
      ('반포 송림',   0, '09:30', '13:00', '2026-12-27'::date, '[현장] 윈터 국어 마라톤'),
      ('대전 온율',   1, '18:30', '22:00', '2026-12-28'::date, '[현장·대전] 윈터 국어 마라톤')) v(name, dow, st, en, first, app)
  loop
    if exists (select 1 from public.classes where name = r.name) then
      /* 있는 반(여의도 공날) — 시간 · 기간 · 요일 · 앱 연결만(보관 여부 · 발송 설정 · 복습 시험은 그대로) */
      update public.classes set start_time = r.st::time, end_time = r.en::time, end_on = e,
             lesson_dow = r.dow, first_lesson = least(coalesce(first_lesson, r.first), r.first),   /* 예전 수업이 더 일찍이면 그대로(지난 기록) */
             sched_by = coalesce(sched_by, 'migration-222'), sched_at = coalesce(sched_at, now())
       where name = r.name;
    else
      insert into public.classes (name, created_by, kind, lesson_dow, first_lesson, sched_by, sched_at, start_time, end_time, end_on,
                                  review_names, note_remind, pre_remind, upd_auto)
      values (r.name, 'migration-222', '', r.dow, r.first, 'migration-222', now(), r.st::time, r.en::time, e,
              array['복습 TEST', '선택과목(언매) TEST'], false, false, false);
    end if;
    if not exists (select 1 from public.class_app_links l where l.class_name = r.name and l.app_title = r.app) then
      insert into public.class_app_links (class_name, app_class_id, app_title, from_d, created_by)
      values (r.name, public._app_title_id(r.app), r.app, null, 'migration-222');
    end if;
  end loop;
  perform public._cls_link_fill();
  update public.classes c set app_class_id = l.app_class_id
    from public.class_app_links l
   where l.class_name = c.name and c.name in ('여의도 공날', '목동 PGA', '반포 송림', '대전 온율') and l.app_class_id is not null and c.app_class_id is null;
end $$;

notify pgrst, 'reload schema';

/* ---------- 확인 — 모두 true ---------- */
select 1 as no, '네 반 · 종강 2027-11-14' as what,
       (select count(*) from public.classes where name in ('여의도 공날', '목동 PGA', '반포 송림', '대전 온율') and end_on = '2027-11-14' and lesson_dow is not null and start_time is not null) = 4 as ok
union all select 2, '네 반 앱 반 연결', (select count(distinct class_name) from public.class_app_links where class_name in ('여의도 공날', '목동 PGA', '반포 송림', '대전 온율')) = 4
union all select 3, '새 반 함수 · 배정 함수', exists (select 1 from pg_proc where proname = 'class_create') and exists (select 1 from pg_proc where proname = 'app_assign_set')
union all select 4, '손님은 배정 목록 못 봄', not has_function_privilege('anon', 'public.app_assign_list()', 'execute')
union all select 5, '작년 반 그대로(보관)', not exists (select 1 from public.classes where name in ('목동반', '반포반') and not archived);
