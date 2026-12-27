-- ============================================================
--  migration-237 — D-day 문자 「보낼 반만 고르기」 (classes_on) · 첫 발송 안전장치 (20261228a)
--
--  실행 순서: migration-236 다음 · 이 파일 하나 · 맨 아래 확인 줄이 모두 true
--  바뀌는 것
--    1. dday_cfg.classes_on (보낼 반) — 기본 비어 있음 = 아무 반에도 보내지 않음 · 새 반이 생겨도 저절로 켜지지 않음
--       예전 classes_off(끌 반)는 그대로 두지만 더는 쓰지 않음(되돌리기용)
--    2. 받는 학생(_dday_targets) = 보낼 반에 든 재원 학생 본인 · 학생별 「받지 않기」(students_off) · 번호 없음 빼기는 그대로 · 학부모 없음
--    3. 첫 발송 안전장치 — 이 파일이 처음 들어갈 때 한 번 「일시정지」로 바꿈
--       원장이 코치룸 D-day 문자 → [시험 발송](원장 번호 1통) 확인 → 보낼 반 고르기 → [다시 시작]
--       (다시 실행해도 다시 멈추지 않음 · classes_on 칸이 없을 때만 멈춤)
--    4. dday_status 에 보낼 반 · 반마다 학생 수(받을 n명 · 전체 n명) 더함
--    5. 배부 자료 「PDF 학생에게 공개」 (class_files.pdf_open · 기본 꺼짐) — 처음 한 번 현강 4개 반 12/21 · 12/28 주 파일만 켜짐
--       꺼진 파일은 받기 관문(class_file_gate)이 막음 — 화면만 숨기는 게 아님 · class-file 함수는 다시 배포할 필요 없음
--       표지 사진 · 첫 장 그림은 그대로 보임 · 학생 화면 자료에 open 더함(_weekly_of)
--  되돌리기: 코치룸 화면은 git revert 로 예전 「끌 반」 화면 · DB 는 _dday_targets 를 migration-094 모양으로 다시 만들면 됨
--  학생 이름 · 번호 없음 · 문자를 보내지 않음
-- ============================================================

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'dday_cfg' and column_name = 'classes_on') then
    alter table public.dday_cfg add column classes_on text[] not null default '{}';
    update public.dday_cfg set paused = true, updated_by = 'migration-237', updated_at = now() where id = 1;   /* 첫 발송 안전장치 */
  end if;
end $$;

/* 받는 학생 — 재원 · 이름 있음 · 보낼 반(classes_on)에 듦 · 받지 않는 학생 빼고 (237) */
create or replace function public._dday_targets()
returns table (id uuid, name text, class_name text, grade text, phone text)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, coalesce(s.class_name, ''), coalesce(s.grade, ''), regexp_replace(coalesce(s.student_phone, ''), '\D', '', 'g')
    from public.students s, public.dday_cfg c
   where c.id = 1 and not s.archived and btrim(coalesce(s.name, '')) <> ''
     and btrim(coalesce(s.class_name, '')) <> '' and coalesce(s.class_name, '') = any(c.classes_on)
     and not (s.id = any(c.students_off))
   order by s.class_name, s.name;
$$;
revoke all on function public._dday_targets() from public, anon, authenticated;

/* 설정 저장 — classes_on 더함 (나머지는 094 그대로) */
create or replace function public.dday_cfg_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me text := lower(coalesce(auth.jwt() ->> 'email', '')); snd text;
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  if p ? 'send_time' and coalesce(p ->> 'send_time', '') !~ '^([01]\d|2[0-1]):[0-5]\d$' then return jsonb_build_object('ok', false, 'reason', 'time', 'message', '보내는 시각은 00:00 ~ 21:59 사이로 적어 주세요.'); end if;
  if p ? 'tpl' and (btrim(coalesce(p ->> 'tpl', '')) = '' or char_length(p ->> 'tpl') > 300) then return jsonb_build_object('ok', false, 'reason', 'tpl', 'message', '문자 모양을 적어 주세요.'); end if;
  if p ? 'sender' then
    snd := regexp_replace(coalesce(p ->> 'sender', ''), '\D', '', 'g');
    if snd <> '' and snd !~ '^0\d{8,10}$' then return jsonb_build_object('ok', false, 'reason', 'sender', 'message', '발신번호를 확인해 주세요.'); end if;
  end if;
  update public.dday_cfg set
    send_time = case when p ? 'send_time' then (p ->> 'send_time')::time else send_time end,
    tpl = case when p ? 'tpl' then btrim(p ->> 'tpl') else tpl end,
    paused = case when p ? 'paused' then coalesce((p ->> 'paused')::boolean, paused) else paused end,
    sender = case when p ? 'sender' then snd else sender end,
    sender_state = case when p ? 'sender' and snd is distinct from sender then 'unknown' else sender_state end,
    sender_checked = case when p ? 'sender' and snd is distinct from sender then null else sender_checked end,
    classes_off = case when jsonb_typeof(p -> 'classes_off') = 'array' then array(select jsonb_array_elements_text(p -> 'classes_off')) else classes_off end,
    classes_on = case when jsonb_typeof(p -> 'classes_on') = 'array'
                      then array(select distinct btrim(x) from jsonb_array_elements_text(p -> 'classes_on') x where btrim(x) <> '') else classes_on end,
    students_off = case when jsonb_typeof(p -> 'students_off') = 'array' then array(select (x)::uuid from jsonb_array_elements_text(p -> 'students_off') x where x ~ '^[0-9a-f-]{36}$') else students_off end,
    updated_by = me, updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.dday_cfg_save(jsonb) from public, anon;
grant execute on function public.dday_cfg_save(jsonb) to authenticated;

/* 상태 — 094 그대로 + classes_on · 반마다 학생 수(class_counts: 반 · 전체 · 받을 수) (237) */
create or replace function public.dday_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.dday_cfg; d0 date := public._dday_kst(now());
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  select * into c from public.dday_cfg where id = 1;
  return jsonb_build_object('ok', true,
    'cfg', jsonb_build_object('send_time', to_char(c.send_time, 'HH24:MI'), 'tpl', c.tpl, 'paused', c.paused, 'sender', c.sender,
                              'sender_state', c.sender_state, 'sender_checked', c.sender_checked, 'classes_off', to_jsonb(c.classes_off),
                              'classes_on', to_jsonb(c.classes_on), 'students_off', to_jsonb(c.students_off), 'cycle', c.cycle),
    'today', d0,
    'today_run', (select to_jsonb(r) from public.dday_runs r where r.day = d0),
    'today_sent', (select count(*) from public.dday_log g where g.day = d0 and g.ok),
    'today_failed', (select count(*) from public.dday_log g where g.day = d0 and g.ok is false),
    'days', coalesce((select jsonb_agg(x order by x.day desc) from (
        select g.day, count(*) filter (where g.ok) sent, count(*) filter (where g.ok is false) failed,
               coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'error', g.error)) filter (where g.ok is false), '[]'::jsonb) fails
          from public.dday_log g left join public.students s on s.id = g.student_id
         where g.day >= d0 - 30 group by g.day) x), '[]'::jsonb),
    'nophone', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'class', t.class_name)) from public._dday_targets() t where not public._phone_ok(t.phone)), '[]'::jsonb),
    'class_counts', coalesce((select jsonb_agg(jsonb_build_object('class', k.cn, 'all', k.n_all, 'recv', k.n_recv) order by k.cn) from (
        select btrim(s.class_name) cn, count(*) n_all,
               count(*) filter (where not (s.id = any(c.students_off)) and public._phone_ok(regexp_replace(coalesce(s.student_phone, ''), '\D', '', 'g'))) n_recv
          from public.students s
         where not s.archived and btrim(coalesce(s.name, '')) <> '' and btrim(coalesce(s.class_name, '')) <> ''
         group by btrim(s.class_name)) k), '[]'::jsonb),
    'quotes', jsonb_build_object('all', (select count(*) from public.dday_quotes), 'on', (select count(*) from public.dday_quotes where on_),
                                 'left', (select count(*) from public.dday_quotes where on_ and used_cycle < c.cycle)));
end;
$$;
revoke all on function public.dday_status() from public, anon;
grant execute on function public.dday_status() to authenticated;


-- ============================================================
--  5. 배부 자료 「PDF 학생에게 공개」 (class_files.pdf_open) — 20261228a
--     새로 올리는 파일 · 보관함 · 지난주 불러오기 · 과정 복사 = 기본 꺼짐
--     이 칸이 처음 생길 때 한 번 — 현강 4개 반(여의도 공날 · 목동 PGA · 반포 송림 · 대전 온율) 12/21 · 12/28 주에 이미 올라간 파일만 켜짐
--     꺼진 파일은 서버에서 막음: class_file_gate(학생 · 학부모 · 반 링크로 받기)가 「파일 없음」 · 표지 · 첫 장 그림은 그대로 보임
--     학생 화면 자료에 open(받을 수 있음) 더함 · 배부용 인쇄본은 그대로
-- ============================================================
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'class_files' and column_name = 'pdf_open') then
    alter table public.class_files add column pdf_open boolean not null default false;
    update public.class_files set pdf_open = true
     where path is not null
       and class_name in ('여의도 공날', '목동 PGA', '반포 송림', '대전 온율')
       and week_start in (date '2026-12-21', date '2026-12-28');
  end if;
end $$;

/* 링크로 이 자료를 볼 수 있나(그 반 · 재원) — 예전 class_file_gate 그대로 · 표지 · 첫 장 그림용 */
create or replace function public._class_file_see(p_code text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare f public.class_files; s record; c text;
begin
  if p_code is null or p_code !~ '^[A-Za-z0-9]{16,64}$' or p_id is null then
    return jsonb_build_object('ok', false, 'reason', 'notfound');
  end if;
  select * into f from public.class_files where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'nofile'); end if;
  select * into s from public._hub_student(p_code);
  if found then
    if s.archived then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
    if btrim(coalesce(s.class_name, '')) <> f.class_name then return jsonb_build_object('ok', false, 'reason', 'nofile'); end if;
  else
    select class_name into c from public.class_codes where code = p_code;
    if c is null then return jsonb_build_object('ok', false, 'reason', 'notfound'); end if;
    if c <> f.class_name then return jsonb_build_object('ok', false, 'reason', 'nofile'); end if;
  end if;
  return jsonb_build_object('ok', true, 'path', f.path, 'name', f.name, 'ext', f.ext, 'open', f.path is not null and f.pdf_open);
end;
$$;
revoke all on function public._class_file_see(text, uuid) from public, anon, authenticated;

/* 파일 받기 관문(class-file 함수가 부름) — 볼 수 있고 · 파일이 있고 · 「학생에게 공개」 켜진 것만 */
create or replace function public.class_file_gate(p_code text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g jsonb;
begin
  g := public._class_file_see(p_code, p_id);
  if coalesce((g ->> 'ok')::boolean, false) is not true then return g; end if;
  if coalesce((g ->> 'open')::boolean, false) is not true then return jsonb_build_object('ok', false, 'reason', 'nofile'); end if;
  return jsonb_build_object('ok', true, 'path', g ->> 'path', 'name', g ->> 'name', 'ext', g ->> 'ext');
end;
$$;
revoke all on function public.class_file_gate(text, uuid) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.class_file_gate(text, uuid) to service_role';
  end if;
end $$;

/* 첫 장 그림(029) — 볼 수 있는 자료면(공개 꺼져도) 그대로 */
create or replace function public.class_file_thumbs(p_code text, p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i uuid; g jsonb; tp text; out jsonb := '[]'::jsonb;
begin
  if p_code is null or p_code !~ '^[A-Za-z0-9]{16,64}$' or p_ids is null then return '[]'::jsonb; end if;
  foreach i in array p_ids[1:60] loop
    g := public._class_file_see(p_code, i);
    if coalesce((g ->> 'ok')::boolean, false) is not true then continue; end if;
    select thumb_path into tp from public.class_files where id = i;
    if tp is not null then out := out || jsonb_build_object('id', i, 'path', tp); end if;
  end loop;
  return out;
end;
$$;
revoke all on function public.class_file_thumbs(text, uuid[]) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.class_file_thumbs(text, uuid[]) to service_role';
  end if;
end $$;

/* 표지 사진(234) — 볼 수 있는 자료면(공개 꺼져도) 그대로 */
create or replace function public.hub_file_covers(p_code text, p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i uuid; g jsonb; cv text; out jsonb := '[]'::jsonb;
begin
  if p_code is null or p_code !~ '^[A-Za-z0-9]{16,64}$' or p_ids is null then return '[]'::jsonb; end if;
  foreach i in array p_ids[1:40] loop
    g := public._class_file_see(p_code, i);
    if coalesce((g ->> 'ok')::boolean, false) is not true then continue; end if;
    select cover into cv from public.class_files where id = i;
    if coalesce(cv, '') <> '' then out := out || jsonb_build_object('id', i, 'cover', cv); end if;
  end loop;
  return out;
end;
$$;
revoke all on function public.hub_file_covers(text, uuid[]) from public;
grant execute on function public.hub_file_covers(text, uuid[]) to anon, authenticated;

/* 학생 · 학부모 화면 자료(234 그대로) + open = 파일이 있고 「학생에게 공개」 켜짐 */
create or replace function public._weekly_of(p_class text, p_student uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with c as (
    select * from public.classes where name = btrim(coalesce(p_class, '')) limit 1
  ),
  wk as (
    select week_start from (
      select week_start from public.lesson_videos v
      where v.class_name = btrim(coalesce(p_class, ''))
        and (cardinality(v.student_ids) = 0 or (p_student is not null and p_student = any(v.student_ids)))
      union
      select week_start from public.class_files f where f.class_name = btrim(coalesce(p_class, ''))
      union
      select week_start from public.lesson_summaries s where s.class_name = btrim(coalesce(p_class, '')) and s.confirmed is not null
    ) u order by week_start desc limit 26
  )
  select jsonb_build_object(
    'contact', coalesce((select btrim(c.contact) from c), ''),
    'schedule', (
      select jsonb_build_object(
        'dow', c.lesson_dow, 'extra', to_jsonb(c.extra_dows), 'first', c.first_lesson,
        'weeks', coalesce((
          select jsonb_agg(jsonb_build_object('week_start', w.week_start, 'lesson_date', w.lesson_date,
                                              'canceled', w.canceled, 'note', w.note) order by w.week_start desc)
          from (select * from public.class_weeks x where x.class_name = c.name order by x.week_start desc limit 60) w
        ), '[]'::jsonb))
      from c where c.lesson_dow is not null
    ),
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'week_start', wk.week_start,
        'lessons', (select s.confirmed from public.lesson_summaries s
                    where s.class_name = btrim(coalesce(p_class, '')) and s.week_start = wk.week_start),
        'keywords', coalesce((select s.keywords from public.lesson_summaries s
                    where s.class_name = btrim(coalesce(p_class, '')) and s.week_start = wk.week_start and s.confirmed is not null), '[]'::jsonb),
        'videos', coalesce((
          select jsonb_agg(jsonb_build_object('part', v.part, 'title', v.title, 'url', v.url,
                                              'personal', cardinality(v.student_ids) > 0)
                           order by case v.part when 'full' then 0 when '1' then 1 when '2' then 2 else 3 end, v.sort, v.created_at)
          from public.lesson_videos v
          where v.class_name = btrim(coalesce(p_class, '')) and v.week_start = wk.week_start
            and (cardinality(v.student_ids) = 0 or (p_student is not null and p_student = any(v.student_ids)))
        ), '[]'::jsonb),
        'files', coalesce((
          select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind, 'ext', f.ext, 'bytes', f.bytes,
                                              'descr', f.descr, 'pages', f.pages, 'file', f.path is not null, 'cover', f.cover <> '',
                                              'open', f.path is not null and f.pdf_open)
                           order by f.created_at, f.sort, f.name)
          from public.class_files f
          where f.class_name = btrim(coalesce(p_class, '')) and f.week_start = wk.week_start
        ), '[]'::jsonb)
      ) order by wk.week_start desc)
      from wk
    ), '[]'::jsonb)
  );
$$;
revoke all on function public._weekly_of(text, uuid) from public, anon, authenticated;

-- ============================================================
--  확인 — 모두 true (학생 이름 · 번호는 나오지 않음 · 숫자만)
-- ============================================================
select 1 as n, '보낼 반 칸(classes_on)' as what,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'dday_cfg' and column_name = 'classes_on')::text as ok
union all select 2, '보낼 반 ' || coalesce(array_length((select classes_on from public.dday_cfg where id = 1), 1), 0) || '개 (처음엔 0개 = 아무 반에도 안 보냄)', 'true'
union all select 3, '받는 학생 = 보낼 반 학생만 (지금 ' || (select count(*) from public._dday_targets()) || '명)',
       (not exists (select 1 from public._dday_targets() t, public.dday_cfg c where c.id = 1 and not (t.class_name = any(c.classes_on))))::text
union all select 4, '일시정지 중(처음 실행 직후) — 원장 시험 발송 확인 뒤 코치룸에서 [다시 시작]', (select paused from public.dday_cfg where id = 1)::text
union all select 5, '설정 저장 · 상태 함수(classes_on · class_counts)',
       (position('classes_on' in pg_get_functiondef('public.dday_cfg_save(jsonb)'::regprocedure)) > 0
        and position('class_counts' in pg_get_functiondef('public.dday_status()'::regprocedure)) > 0)::text
union all select 6, '익명은 못 부름', (not has_function_privilege('anon', 'public.dday_status()', 'execute') and not has_function_privilege('anon', 'public.dday_cfg_save(jsonb)', 'execute'))::text
union all select 11, '배부 자료 「학생에게 공개」 칸(pdf_open · 기본 꺼짐)',
       (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'class_files' and column_name = 'pdf_open' and column_default = 'false'))::text
union all select 12, '공개 켜진 파일 ' || (select count(*) from public.class_files where pdf_open) || '개 — 현강 4개 반 12/21 · 12/28 주에 이미 올라간 파일',
       (not exists (select 1 from public.class_files where pdf_open and path is null))::text
union all select 13, '받기 관문 — 공개 꺼진 파일은 막음 · 표지 · 첫 장 그림은 그대로',
       (position('open' in pg_get_functiondef('public.class_file_gate(text, uuid)'::regprocedure)) > 0
        and position('_class_file_see' in pg_get_functiondef('public.hub_file_covers(text, uuid[])'::regprocedure)) > 0
        and position('_class_file_see' in pg_get_functiondef('public.class_file_thumbs(text, uuid[])'::regprocedure)) > 0)::text
union all select 14, '학생 화면 자료에 open', (position('''open''' in pg_get_functiondef('public._weekly_of(text, uuid)'::regprocedure)) > 0)::text
union all select 15, '익명 · 로그인은 받기 관문을 직접 못 부름', (not has_function_privilege('anon', 'public.class_file_gate(text, uuid)', 'execute') and not has_function_privilege('authenticated', 'public._class_file_see(text, uuid)', 'execute'))::text
order by 1;
