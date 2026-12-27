-- ============================================================
--  migration-243 — 배부 자료 카드: 끌어다 놓으면 「파일 바꾸기」 (20261228h)
--
--  실행: 242 다음에 Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--  · 파일이 있는 카드의 파일을 바꾼다 — 파일 칸은 고칠 수 없으므로(_weekly_stamp) 241 붙이기처럼 같은 id · 같은 만든 시각으로 새 줄 넣고 옛 줄 지움
--    (꼬리표 · 이름 · 설명 · 쪽수 · 순서 · 사진 표지 그대로 · 첫 장 그림은 새 파일로 다시)
--  · p_scope: 'all'  = 「n반 공통」 카드 → 묶음의 공통 줄 모두 새 파일
--             'local' = 이 반만 — 공통 카드였으면 이 반이 「이 반만」이 되고 이 반만 바뀜
--    「이 반만」 카드 · 묶음 밖 카드는 언제나 그 줄만
--  · 바뀐 옛 파일은 지우지 않는다 — 다른 줄이 더 쓰지 않으면 보관함(class_file_parked)에 남김
--  · 실물 카드(파일 없음)는 241 class_file_attach 그대로
--  · hg_status 에 'same'(이 반만 자료 중 파일이 아직 다른 반과 같은 것) 을 더함 — 코치룸 표시용
--
--  되돌리기: 화면은 git revert. DB 는 함수 class_file_swap 이 더해지고 hg_status 에 칸 하나가 더해진 것뿐(242 hg_status 를 다시 실행하면 원래대로)
-- ============================================================


-- ------------------------------------------------------------
--  1. 파일 바꾸기
-- ------------------------------------------------------------
create or replace function public.class_file_swap(p_id uuid, p_file jsonb, p_scope text default 'all')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare f public.class_files; t public.class_files; nf public.class_files; out jsonb := '[]'::jsonb; ids uuid[]; olds text[]; o text;
        q text := coalesce(current_setting('app.hg_quiet', true), ''); pth text := btrim(coalesce(p_file ->> 'path', ''));
        b bigint := coalesce((p_file ->> 'bytes')::bigint, 0); e text := lower(coalesce(p_file ->> 'ext', '')); loc boolean := false;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into f from public.class_files where id = p_id;
  if not found then raise exception '자료를 찾지 못했습니다.'; end if;
  if f.course_src is not null then raise exception '과정 공통 자료는 과정 화면에서 고칩니다.'; end if;
  if f.path is null then raise exception '파일이 없는 자료입니다 — [파일 붙이기]를 써 주세요.'; end if;
  if coalesce(p_scope, 'all') not in ('all', 'local') then raise exception '바꿀 범위가 올바르지 않습니다.'; end if;
  if pth = '' or pth !~ ('^' || f.week_start::text || '/[^/]+$') then raise exception '새 파일 위치가 올바르지 않습니다.'; end if;
  if b < 1 or b > 20971520 then raise exception '파일 크기가 올바르지 않습니다(20MB 까지).'; end if;
  if e !~ '^(pdf|hwp|hwpx|doc|docx|ppt|pptx|xlsx|jpg|jpeg|png)$' then raise exception '올릴 수 없는 형식입니다.'; end if;
  /* 바꿀 줄 — 공통 카드 + 'all' 이면 묶음의 공통 줄 모두 · 그 밖은 이 줄만 */
  if f.hg_key is not null and not f.hg_local and coalesce(p_scope, 'all') = 'all' then
    select array_agg(x.id), array_agg(distinct x.path) into ids, olds from public._file_swap_rows(f) x where x.path is not null;
  else
    ids := array[f.id]; olds := array[f.path];
    loc := f.hg_key is not null and not f.hg_local;     /* 공통 카드를 이 반만 바꿈 → 이 반은 「이 반만」 */
  end if;
  perform set_config('app.hg_quiet', '1', true);
  perform set_config('app.file_keep', '1', true);
  for t in select * from public.class_files where id = any(ids) order by class_name loop
    if loc then t.hg_local := true; end if;
    nf := public._file_swap_one(t, p_file, f.class_name, case when loc or t.hg_local then '이 반만 파일 바꿈' else '파일 바꿈' end);
    out := out || to_jsonb(nf);
  end loop;
  /* 옛 파일 — 더 쓰는 줄이 없으면 보관함에 (지우지 않음) */
  foreach o in array coalesce(olds, '{}') loop
    if o is not null and o <> pth and not exists (select 1 from public.class_files x where x.path = o) then
      insert into public.class_file_parked (class_name, week_start, kind, name, descr, ext, mime, bytes, orig_name, path, thumb_path, parked_by)
      values (f.class_name, f.week_start, f.kind, f.name, f.descr, f.ext, f.mime, f.bytes, f.orig_name, o,
              case when o = f.path then f.thumb_path else null end, coalesce(public._staff_name(), ''))
      on conflict (path) do nothing;
    end if;
  end loop;
  perform set_config('app.file_keep', '', true);
  perform set_config('app.hg_quiet', q, true);
  return out;
end;
$$;

revoke all on function public.class_file_swap(uuid, jsonb, text) from public, anon;
grant execute on function public.class_file_swap(uuid, jsonb, text) to authenticated;


-- ------------------------------------------------------------
--  2. 묶음 한 줄 — 242 그대로 + 'same'
-- ------------------------------------------------------------
create or replace function public.hg_status(p_class text, p_week date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g public.hg_groups; me public.hg_members; n integer; mem jsonb := '[]'::jsonb; warns jsonb := '[]'::jsonb; todo integer := 0;
        m record; w date; f public.class_files; c public.class_notices; wd text; same jsonb;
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
  /* 이 반 「이 반만」 자료 중 파일이 아직 다른 반과 같은 것 (20261228h · 표시 「아직 다른 반과 같은 파일」) */
  select coalesce(jsonb_agg(x.id), '[]'::jsonb) into same from public.class_files x
   where x.class_name = p_class and x.week_start = p_week and x.hg_key is not null and x.hg_local and x.path is not null
     and exists (select 1 from public.class_files y where y.hg_key = x.hg_key and y.id <> x.id and y.path = x.path);
  return jsonb_build_object('ok', true, 'member', true, 'same', same, 'group', jsonb_build_object('id', g.id, 'name', g.name), 'no', n,
    'canceled', public._hg_off(p_class, p_week), 'members', mem, 'warns', warns, 'todo', todo);
end;
$$;
revoke all on function public.hg_status(text, date) from public, anon;
grant execute on function public.hg_status(text, date) to authenticated;


-- ------------------------------------------------------------
--  확인 (모두 true 면 끝)
-- ------------------------------------------------------------
select 1 as n, '파일 바꾸기 함수' as what, to_regprocedure('public.class_file_swap(uuid, jsonb, text)') is not null as ok
union all
select 2, '파일 칸은 여전히 못 고침(stamp)', (select prosrc from pg_proc where proname = '_weekly_stamp' and pronamespace = 'public'::regnamespace) like '%new.path := old.path%'
union all
select 3, '묶음 한 줄에 same 칸', (select prosrc from pg_proc where proname = 'hg_status' and pronamespace = 'public'::regnamespace) like '%''same''%'
union all
select 4, '학생(anon)은 못 부름', not has_function_privilege('anon', 'public.class_file_swap(uuid, jsonb, text)', 'execute');
