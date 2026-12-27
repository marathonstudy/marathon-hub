-- ============================================================
--  migration-242 — 현강 묶음 경고: 날짜 검사 → 「과제 시작일」 검사 (20261228f)
--
--  실행: 241 다음에 Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--  · 반마다 과제 시작일 — 기본: 수업 다음 날, 수업이 토 · 일이면 다음 월요일 (토 → 월 · 일 → 월 · 월 → 화)
--    반 관리에서 반마다 「과제 시작 요일」을 바꿀 수 있다(hg_members.task_dow · 비우면 자동) · 휴강으로 회차가 밀리면 같이 밀림
--  · 경고(배부 자료 · 반 공지): 「그 회차 수업 날짜」 검사는 뺀다
--    대신 과제 기간 「M/D ~ M/D」 「M.D ~ M.D」 「M월 D일 ~」 의 시작일이 그 반의 그 회차 과제 시작일과 다르면 그 반에만 경고
--    (기간 없는 날짜 하나는 경고하지 않음 · 처음 올린 반도 검사 · 그 반 과제 시작일 ±14일 안의 기간만 봄)
--  · 그대로: 다른 반의 알아볼 이름 · 요일+시각 검사(처음 올린 반은 빼고)
--  · 실행하면 지금 자료 · 공지를 다시 검사 — 이미 [공통 맞음] 한 것도 과제 시작일이 다르면 경고가 다시 뜬다
--
--  되돌리기: 화면은 git revert. DB 는 239 · 240 의 _hg_terms · _hg_warn · _hg_warn_text · hg_member_set · hg_get · hg_status 를 다시 실행
--    (task_dow 칸은 남아도 쓰이지 않음)
-- ============================================================


-- ------------------------------------------------------------
--  1. 반마다 과제 시작 요일 (비우면 자동)
-- ------------------------------------------------------------
alter table public.hg_members add column if not exists task_dow smallint;
alter table public.hg_members drop constraint if exists hg_members_task_dow_check;
alter table public.hg_members add constraint hg_members_task_dow_check check (task_dow is null or task_dow between 0 and 6);


-- ------------------------------------------------------------
--  2. 과제 시작일 (그 반 · 그 주) — 정규 수업 요일 기준 (0 = 일 … 6 = 토)
-- ------------------------------------------------------------
create or replace function public._hg_task_dow(p_class text)
returns smallint language sql stable security definer set search_path = public as $$
  select coalesce(m.task_dow, case when c.lesson_dow is null then null when c.lesson_dow in (6, 0) then 1 else (c.lesson_dow + 1) % 7 end)::smallint
    from public.classes c left join public.hg_members m on m.class_name = c.name where c.name = p_class;
$$;
create or replace function public._hg_task_start(p_class text, p_week date)
returns date language sql stable security definer set search_path = public as $$
  select case when p_week is null or c.lesson_dow is null then null
              else (p_week + ((c.lesson_dow + 6) % 7))
                   + (((public._hg_task_dow(p_class) - c.lesson_dow + 6) % 7) + 1) end
    from public.classes c where c.name = p_class;
$$;
create or replace function public._hg_md(d date) returns text language sql immutable as $$
  select extract(month from d)::int || '/' || extract(day from d)::int || '(' || (array['일','월','화','수','목','금','토'])[extract(dow from d)::int + 1] || ')';
$$;

/* 과제 기간 시작일 찾기 → 그 반 과제 시작일과 다르면 경고 글 (같은 것이 하나라도 있으면 경고 없음) */
create or replace function public._hg_task_warn(p_class text, p_week date, p_text text)
returns text language plpgsql stable security definer set search_path = public as $$
declare ex date := public._hg_task_start(p_class, p_week); txt text := public._hg_norm(p_text); r text[]; d date; best date; y int; dd date; first date;
begin
  if ex is null or txt = '' then return null; end if;
  for r in
    select x from regexp_matches(txt, '(?<![0-9./])([0-9]{1,2})[/.]([0-9]{1,2})(?:\([월화수목금토일]\))?[~∼～–-][0-9]{1,2}[/.][0-9]{1,2}', 'g') as x
    union all
    select x from regexp_matches(txt, '(?<![0-9])([0-9]{1,2})월([0-9]{1,2})일(?:\([월화수목금토일]\))?[~∼～–-]', 'g') as x
  loop
    best := null;
    for y in extract(year from ex)::int - 1 .. extract(year from ex)::int + 1 loop
      begin dd := make_date(y, r[1]::int, r[2]::int); exception when others then dd := null; end;
      if dd is not null and (best is null or abs(dd - ex) < abs(best - ex)) then best := dd; end if;
    end loop;
    continue when best is null or abs(best - ex) > 14;
    if best = ex then return null; end if;
    if first is null then first := best; end if;
  end loop;
  if first is null then return null; end if;
  return '과제 시작일이 이 반과 달라요 — ' || public._hg_md(first) || ' 시작 · 이 반은 ' || public._hg_md(ex) || '부터';
end;
$$;


-- ------------------------------------------------------------
--  3. 경고 규칙
-- ------------------------------------------------------------
/* 알아볼 말 — 239 그대로에서 「그 회차 수업 날짜」만 뺌 (p_date 는 받기만) */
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
    foreach x in array tm loop
      t := case when h >= 12 then '오후' else '오전' end || x; show := case when h >= 12 then '오후 ' else '오전 ' end || x; return next;
    end loop;
    if h >= 13 then
      t := lpad(h::text, 2, '0') || ':' || lpad(mi::text, 2, '0'); show := t; return next;
      t := h || '시' || case when mi > 0 then mi || '분' else '' end; show := t; return next;
    end if;
  end if;
end;
$$;

/* 한 반 · 한 글 — ① 과제 시작일(처음 올린 반도) ② 다른 반 알아볼 이름 · 요일+시각(처음 올린 반 · 자기 반 말 빼고) */
create or replace function public._hg_warn_text(p_class text, p_origin text, p_no integer, p_week date, p_text text)
returns text language plpgsql stable security definer set search_path = public as $$
declare g uuid; txt text; own text[]; m record; z record; tw text;
begin
  if p_no is null then return null; end if;
  g := public._hg_gid(p_class);
  if g is null then return null; end if;
  tw := public._hg_task_warn(p_class, p_week, p_text);
  if tw is not null then return tw; end if;
  if p_class = p_origin then return null; end if;
  txt := public._hg_norm(p_text);
  select coalesce(array_agg(o.t), '{}') into own from public._hg_terms(p_class, null) o;
  for m in select class_name from public.hg_members where group_id = g and class_name <> p_class order by sort, class_name loop
    for z in select * from public._hg_terms(m.class_name, null) loop
      if z.t <> '' and not (z.t = any(own)) and position(z.t in txt) > 0 then return z.show; end if;
    end loop;
  end loop;
  return null;
end;
$$;

create or replace function public._hg_warn(f public.class_files)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if f.hg_key is null or f.hg_local or f.hg_no is null then return null; end if;
  if f.hg_ok is not null and f.hg_ok = public._hg_sig(f) then return null; end if;
  return public._hg_warn_text(f.class_name, f.hg_origin, f.hg_no, f.week_start,
                              coalesce(f.name, '') || ' ' || coalesce(f.descr, '') || ' ' || coalesce(f.pdf_text, ''));
end;
$$;


-- ------------------------------------------------------------
--  4. 반 관리 — 과제 시작 요일 (p_task: null = 그대로 · 'auto' = 자동 · '0'~'6' = 일~토)
-- ------------------------------------------------------------
drop function if exists public.hg_member_set(uuid, text, boolean, date, integer, text[]);
create or replace function public.hg_member_set(p_group uuid, p_class text, p_on boolean, p_first date default null, p_first_no integer default 1,
                                                p_words text[] default null, p_task text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare td smallint;
begin
  if not public.is_teacher() then raise exception '원장 · 선생님만 할 수 있습니다.'; end if;
  if not p_on then
    delete from public.hg_members where class_name = p_class and group_id = p_group;
    return jsonb_build_object('ok', true);
  end if;
  if p_first is null then raise exception '첫 수업일을 넣어 주세요.'; end if;
  if exists (select 1 from public.hg_members where class_name = p_class and group_id <> p_group) then raise exception '이 반은 다른 묶음에 들어 있습니다.'; end if;
  if p_task is not null and p_task <> 'auto' and p_task !~ '^[0-6]$' then raise exception '과제 시작 요일이 올바르지 않습니다.'; end if;
  td := case when p_task ~ '^[0-6]$' then p_task::smallint else null end;
  insert into public.hg_members (class_name, group_id, first_date, first_no, words, task_dow, updated_by)
  values (p_class, p_group, p_first, greatest(coalesce(p_first_no, 1), 1), coalesce(p_words, '{}'), td, coalesce(public._staff_name(), ''))
  on conflict (class_name) do update set first_date = excluded.first_date, first_no = excluded.first_no,
    words = coalesce(p_words, public.hg_members.words),
    task_dow = case when p_task is null then public.hg_members.task_dow else excluded.task_dow end,
    updated_by = excluded.updated_by, updated_at = now();
  perform public._hg_realign(p_class);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.hg_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return jsonb_build_object('groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name,
      'members', coalesce((select jsonb_agg(jsonb_build_object('cls', m.class_name, 'first', m.first_date, 'first_no', m.first_no, 'words', to_jsonb(m.words),
                                 'dow', c.lesson_dow, 'time', to_char(c.start_time, 'HH24:MI'), 'task', m.task_dow,
                                 'task_auto', case when c.lesson_dow is null then null when c.lesson_dow in (6, 0) then 1 else (c.lesson_dow + 1) % 7 end)
                                 order by m.sort, m.first_date, m.class_name)
                             from public.hg_members m left join public.classes c on c.name = m.class_name where m.group_id = g.id), '[]'::jsonb))
      order by g.created_at) from public.hg_groups g), '[]'::jsonb));
end;
$$;

/* 묶음 한 줄 — 240 그대로 + 반마다 그 회차 과제 시작일 */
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
      'task', case when w is null then null else public._hg_task_start(m.class_name, w) end,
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

revoke all on function public._hg_task_dow(text) from public, anon, authenticated;
revoke all on function public._hg_task_start(text, date) from public, anon, authenticated;
revoke all on function public._hg_task_warn(text, date, text) from public, anon, authenticated;
revoke all on function public._hg_warn_text(text, text, integer, date, text) from public, anon, authenticated;
revoke all on function public.hg_member_set(uuid, text, boolean, date, integer, text[], text) from public, anon;
revoke all on function public.hg_get() from public, anon;
revoke all on function public.hg_status(text, date) from public, anon;
grant execute on function public.hg_member_set(uuid, text, boolean, date, integer, text[], text) to authenticated;
grant execute on function public.hg_get() to authenticated;
grant execute on function public.hg_status(text, date) to authenticated;


-- ------------------------------------------------------------
--  5. 지금 자료 · 공지 다시 검사 — [공통 맞음] 했어도 과제 시작일이 다르면 경고가 다시 뜨게 (확인 표시만 지움)
-- ------------------------------------------------------------
do $$
declare q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  perform set_config('app.hg_quiet', '1', true);
  update public.class_files f set hg_ok = null
   where f.hg_ok is not null and f.hg_key is not null and not f.hg_local and f.hg_no is not null
     and public._hg_task_warn(f.class_name, f.week_start, coalesce(f.name, '') || ' ' || coalesce(f.descr, '') || ' ' || coalesce(f.pdf_text, '')) is not null;
  update public.class_notices c set hg_ok = null
   where c.hg_ok is not null and c.hg_key is not null and not c.hg_local and c.hg_no is not null
     and public._hg_task_warn(c.class_name, c.week_start, public._hg_notice_text(c)) is not null;
  perform set_config('app.hg_quiet', q, true);
end;
$$;


-- ------------------------------------------------------------
--  확인 (모두 true 면 끝)
-- ------------------------------------------------------------
select 1 as n, '과제 시작 요일 칸' as what, exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'hg_members' and column_name = 'task_dow') as ok
union all
select 2, '과제 시작일 기본 규칙 (토 → 월 · 일 → 월 · 월 → 화)',
       not exists (select 1 from public.hg_members m join public.classes c on c.name = m.class_name
                    where m.task_dow is null and c.lesson_dow is not null
                      and extract(dow from public._hg_task_start(m.class_name, date '2026-12-21'))::int <> case when c.lesson_dow in (6, 0) then 1 else (c.lesson_dow + 1) % 7 end)
union all
select 3, '수업 날짜 검사 빠짐 · 과제 기간 검사 있음',
       (select prosrc from pg_proc where proname = '_hg_terms' and pronamespace = 'public'::regnamespace) not like '%p_date is not null%'
   and (select prosrc from pg_proc where proname = '_hg_warn_text' and pronamespace = 'public'::regnamespace) like '%_hg_task_warn%'
union all
select 4, '반 관리 함수 하나만(옛 모양 없음)', (select count(*) from pg_proc where proname = 'hg_member_set' and pronamespace = 'public'::regnamespace) = 1
union all
select 5, '학생(anon)은 못 부름', not has_function_privilege('anon', 'public.hg_status(text, date)', 'execute')
       and not has_function_privilege('anon', 'public.hg_member_set(uuid, text, boolean, date, integer, text[], text)', 'execute');
