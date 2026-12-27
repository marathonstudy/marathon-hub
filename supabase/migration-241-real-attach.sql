-- ============================================================
--  migration-241 — 실물 카드에 파일 붙이기 · [파일 빼기] (20261228e)
--
--  실행: 240 다음에 Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--  · 「파일 없음 · 실물로 나눠 준 자료」 줄에 파일을 붙인다 — 파일 칸은 고칠 수 없으므로(_weekly_stamp) 같은 id 로 새 줄을 넣고 옛 줄을 지운다
--    (꼬리표 · 이름 · 설명 · 쪽수 · 순서 · 표지 · 만든 시각 그대로 → 화면에서는 한 번에 바뀐 것처럼)
--  · 현강 묶음(239): 공통 자료면 묶음의 공통 줄 모두(묶음 열쇠 그대로 · 관리자 경고 다시 검사) · 「이 반만」이면 그 반만
--  · [파일 빼기] = 실물로 되돌리기 — 파일은 지우지 않고 보관함(class_file_parked)으로
--  · 보관함 파일 · 학생 화면 함수 · 238(파일 있으면 받기) 규칙은 그대로
--
--  되돌리기: 화면은 git revert. DB 는 함수 두 개(class_file_attach · class_file_detach)가 더해진 것뿐이고
--    _weekly_stamp 는 「app.file_keep」 표시가 있을 때만 만든 시각을 지키는 것이 더해졌다(표시 없으면 예전과 같음)
-- ============================================================


-- ------------------------------------------------------------
--  1. _weekly_stamp — 239 그대로 + 붙이기 · 빼기 때만(app.file_keep) 만든 사람 · 시각을 지킨다(순서 유지)
-- ------------------------------------------------------------
create or replace function public._weekly_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare mv boolean := coalesce(current_setting('app.hg_move', true), '') = '1';
        kp boolean := coalesce(current_setting('app.file_keep', true), '') = '1';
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
    if not (kp and new.created_at is not null) then
      new.created_by := lower(coalesce(auth.jwt() ->> 'email', ''));
      new.created_name := coalesce(public._staff_name(), '');
      new.created_at := now();
    end if;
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
--  2. 바꿀 줄 — 공통 묶음 자료면 묶음의 공통 줄 모두 · 아니면 그 줄만
-- ------------------------------------------------------------
create or replace function public._file_swap_rows(f public.class_files)
returns setof public.class_files language sql stable security definer set search_path = public as $$
  select x.* from public.class_files x
   where x.id = f.id
      or (f.hg_key is not null and not f.hg_local and public._hg_gid(f.class_name) is not null
          and x.hg_key = f.hg_key and not x.hg_local and x.course_src is null
          and x.class_name in (select m.class_name from public.hg_members m where m.group_id = public._hg_gid(f.class_name)));
$$;

/* 한 줄을 같은 id 로 바꿔 넣기 — p_file 이 null 이면 실물로 */
create or replace function public._file_swap_one(t public.class_files, p_file jsonb, p_by text, p_act text)
returns public.class_files language plpgsql volatile security definer set search_path = public as $$
declare nf public.class_files;
begin
  delete from public.class_files where id = t.id;
  /* 모든 칸을 그대로 옮기고 파일 칸 · 첫 장 그림 · 읽은 글자 · 경고 확인만 바꾼다 */
  insert into public.class_files
  select (jsonb_populate_record(null::public.class_files, to_jsonb(t) || jsonb_build_object(
            'orig_name', case when p_file is null then '' else left(coalesce(p_file ->> 'orig_name', ''), 200) end,
            'ext',       case when p_file is null then '' else lower(coalesce(p_file ->> 'ext', '')) end,
            'mime',      case when p_file is null then '' else coalesce(p_file ->> 'mime', '') end,
            'bytes',     case when p_file is null then 0 else coalesce((p_file ->> 'bytes')::bigint, 0) end,
            'path',      case when p_file is null then null else btrim(p_file ->> 'path') end,
            'thumb_path', null, 'thumb_bytes', 0, 'pdf_open', true, 'pdf_text', null, 'hg_ok', null,
            'hg_from', case when t.hg_key is null then to_jsonb(t.hg_from) else to_jsonb(p_by) end,
            'hg_act',  case when t.hg_key is null then to_jsonb(t.hg_act) else to_jsonb(p_act) end,
            'hg_at',   case when t.hg_key is null then to_jsonb(t.hg_at) else to_jsonb(now()) end))).*
  returning * into nf;
  return nf;
end;
$$;


-- ------------------------------------------------------------
--  3. 화면 함수 (직원만)
-- ------------------------------------------------------------
/* 실물 줄에 파일 붙이기 — 파일은 화면이 먼저 보관함(class-files/<주>/…)에 올린다 */
create or replace function public.class_file_attach(p_id uuid, p_file jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare f public.class_files; t public.class_files; nf public.class_files; out jsonb := '[]'::jsonb;
        q text := coalesce(current_setting('app.hg_quiet', true), ''); pth text := btrim(coalesce(p_file ->> 'path', ''));
        b bigint := coalesce((p_file ->> 'bytes')::bigint, 0); e text := lower(coalesce(p_file ->> 'ext', ''));
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into f from public.class_files where id = p_id;
  if not found then raise exception '자료를 찾지 못했습니다.'; end if;
  if f.course_src is not null then raise exception '과정 공통 자료는 과정 화면에서 고칩니다.'; end if;
  if f.path is not null then raise exception '이미 파일이 있는 자료입니다.'; end if;
  if pth = '' or pth !~ ('^' || f.week_start::text || '/[^/]+$') then raise exception '새 파일 위치가 올바르지 않습니다.'; end if;
  if b < 1 or b > 20971520 then raise exception '파일 크기가 올바르지 않습니다(20MB 까지).'; end if;
  if e !~ '^(pdf|hwp|hwpx|doc|docx|ppt|pptx|xlsx|jpg|jpeg|png)$' then raise exception '올릴 수 없는 형식입니다.'; end if;
  perform set_config('app.hg_quiet', '1', true);
  perform set_config('app.file_keep', '1', true);
  for t in select * from public._file_swap_rows(f) where path is null order by class_name loop
    nf := public._file_swap_one(t, p_file, f.class_name, '파일 붙임');
    out := out || to_jsonb(nf);
  end loop;
  perform set_config('app.file_keep', '', true);
  perform set_config('app.hg_quiet', q, true);
  return out;
end;
$$;

/* [파일 빼기] — 실물로 되돌린다 · 파일(첫 장 그림 포함)은 지우지 않고 보관함에 보관 */
create or replace function public.class_file_detach(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare f public.class_files; t public.class_files; nf public.class_files; out jsonb := '[]'::jsonb; ids uuid[];
        q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into f from public.class_files where id = p_id;
  if not found then raise exception '자료를 찾지 못했습니다.'; end if;
  if f.course_src is not null then raise exception '과정 공통 자료는 과정 화면에서 고칩니다.'; end if;
  if f.path is null then raise exception '파일이 없는 자료입니다.'; end if;
  select array_agg(id) into ids from public._file_swap_rows(f) where path = f.path;
  /* 다른 줄이 이 파일을 쓰지 않으면 보관함에 남긴다 (보관함 목록 · 지난 파일 정리에서 지키는 표) */
  if not exists (select 1 from public.class_files x where x.path = f.path and not (x.id = any(ids))) then
    insert into public.class_file_parked (class_name, week_start, kind, name, descr, ext, mime, bytes, orig_name, path, thumb_path, parked_by)
    values (f.class_name, f.week_start, f.kind, f.name, f.descr, f.ext, f.mime, f.bytes, f.orig_name, f.path, f.thumb_path, coalesce(public._staff_name(), ''))
    on conflict (path) do nothing;
  end if;
  perform set_config('app.hg_quiet', '1', true);
  perform set_config('app.file_keep', '1', true);
  for t in select * from public.class_files where id = any(ids) order by class_name loop
    nf := public._file_swap_one(t, null, f.class_name, '파일 뺌');
    out := out || to_jsonb(nf);
  end loop;
  perform set_config('app.file_keep', '', true);
  perform set_config('app.hg_quiet', q, true);
  return out;
end;
$$;

revoke all on function public._file_swap_rows(public.class_files) from public, anon, authenticated;
revoke all on function public._file_swap_one(public.class_files, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.class_file_attach(uuid, jsonb) from public, anon;
revoke all on function public.class_file_detach(uuid) from public, anon;
grant execute on function public.class_file_attach(uuid, jsonb) to authenticated;
grant execute on function public.class_file_detach(uuid) to authenticated;


-- ------------------------------------------------------------
--  확인 (모두 true 면 끝)
-- ------------------------------------------------------------
select 1 as n, '붙이기 · 빼기 함수' as what, to_regprocedure('public.class_file_attach(uuid, jsonb)') is not null and to_regprocedure('public.class_file_detach(uuid)') is not null as ok
union all
select 2, '파일 칸은 여전히 못 고침(stamp) · 만든 시각 지키기는 표시 있을 때만',
       (select prosrc from pg_proc where proname = '_weekly_stamp' and pronamespace = 'public'::regnamespace) like '%new.path := old.path%'
   and (select prosrc from pg_proc where proname = '_weekly_stamp' and pronamespace = 'public'::regnamespace) like '%app.file_keep%'
union all
select 3, '보관함 표 그대로(파일 빼기 때 보관)', to_regclass('public.class_file_parked') is not null
union all
select 4, '학생(anon)은 못 부름', not has_function_privilege('anon', 'public.class_file_attach(uuid, jsonb)', 'execute')
       and not has_function_privilege('anon', 'public.class_file_detach(uuid)', 'execute');
