/* ============================================================
   migration-180 — 러닝노트 「📊 정밀 분석」 (20261219k · 179 다음 · 다시 실행해도 안전 · 함수 sub-view 다시 배포)

   1) _deep_stat(data, old, 해, 오늘) — 학생 한 명의 그해 「과제 낸 날」 · 「최장 연속」
      러닝노트 YearSum.compute · NoteStats.doneDays 와 같은 셈(지난 반 기록 old + 지금 기록 · 같은 날은 지금 기록 · 같은 기록 안에서는 뒤의 것)
        낸 날 = 그해 1월 1일 ~ 오늘 · 평일(월 ~ 금) · 정시(onTime) 또는 늦게(late)
        연속 = 그 날들을 차례로 — 토 · 일 · 면제 · 날짜 칸 없는 날은 건너뜀 · 안 낸 날에서 끊김 · 오늘 아직은 건너뜀
   2) deep_peer — 해마다 한 줄 · 저장된 앱 기록이 있는 모든 학생의 두 숫자(서버만 · 6시간마다 새로)
   3) hub_deep(코드, 해) — 그 학생 링크로만
        peer  — 다른 학생들의 두 숫자 목록(이름 · 번호 없이 숫자만 · 그 학생 자신은 뺌 → 화면이 자기 숫자를 넣어 순위를 셈)
        files — 그해 미리보기 사진 목록(id · 날짜 · 과제 이름 · 크기만 · 숨긴 사진 뺌 · 빼곡함 · 점수 없음)
        scene — 「순간 포착」 사진 두 장(지문 장악 · 오답정리)
                주간 우수자(king-pick) 판단이 있으면 그 사진(받은 상 먼저 · 판단 점수 높은 것) · 없으면 앱 점수가 가장 높은 날의 사진 중 가장 빼곡한 것
   4) hub_deep_rows(코드, id 목록) — 그 학생 사진만 · 서명 주소는 함수 sub-view { action: 'deep' } 가 붙임
   ============================================================ */

/* 1. 한 학생 · 한 해 */
create or replace function public._deep_stat(p_data jsonb, p_old jsonb, p_year integer, p_today date)
returns jsonb language plpgsql immutable set search_path = public as $$
declare a date := make_date(p_year, 1, 1); z date := least(make_date(p_year, 12, 31), p_today);
        r record; run integer := 0; best integer := 0; tot integer := 0;
begin
  if z < a then return jsonb_build_object('d', 0, 's', 0); end if;
  for r in
    select distinct on (q.d) q.d, q.st from (
      select (e ->> 'date')::date as d, coalesce(e ->> 'status', '') as st, 1 as src, o as ord
        from jsonb_array_elements(case when jsonb_typeof(p_old -> 'calendar') = 'array' then p_old -> 'calendar' else '[]'::jsonb end) with ordinality x(e, o)
       where jsonb_typeof(e) = 'object' and (e ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$'
      union all
      select (e ->> 'date')::date, coalesce(e ->> 'status', ''), 2, o
        from jsonb_array_elements(case when jsonb_typeof(p_data -> 'calendar') = 'array' then p_data -> 'calendar' else '[]'::jsonb end) with ordinality x(e, o)
       where jsonb_typeof(e) = 'object' and (e ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$'
    ) q
    where q.d between a and z
    order by q.d, q.src desc, q.ord desc
  loop
    if extract(isodow from r.d) >= 6 or r.st = 'exempt' then continue; end if;
    if r.st in ('onTime', 'late') then
      tot := tot + 1; run := run + 1; if run > best then best := run; end if;
    elsif r.d <> p_today then
      run := 0;
    end if;
  end loop;
  return jsonb_build_object('d', tot, 's', best);
end;
$$;
revoke all on function public._deep_stat(jsonb, jsonb, integer, date) from public, anon, authenticated;

/* 2. 모든 학생 — 해마다 한 줄 · 6시간마다 새로 */
create table if not exists public.deep_peer (
  year  integer primary key check (year between 2020 and 2100),
  at    timestamptz not null default now(),
  rows  jsonb not null default '[]'::jsonb
);
alter table public.deep_peer enable row level security;
revoke all on public.deep_peer from anon, authenticated;

create or replace function public._deep_peer(p_year integer)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare r public.deep_peer; t date := (now() at time zone 'Asia/Seoul')::date; v jsonb;
begin
  select * into r from public.deep_peer where year = p_year;
  if found and r.at > now() - interval '6 hours' then return r.rows; end if;
  select coalesce(jsonb_agg(jsonb_build_object('sid', q.sid, 'd', (q.x ->> 'd')::int, 's', (q.x ->> 's')::int)), '[]'::jsonb) into v
    from (select a.student_id as sid, public._deep_stat(a.data, case when jsonb_typeof(a.old) = 'object' then a.old else null end, p_year, t) as x
            from public.app_records a where a.data is not null) q
   where (q.x ->> 'd')::int > 0;
  insert into public.deep_peer(year, at, rows) values (p_year, now(), v)
  on conflict (year) do update set at = excluded.at, rows = excluded.rows;
  return v;
end;
$$;
revoke all on function public._deep_peer(integer) from public, anon, authenticated;

/* 숨긴 사진(코치룸 「숨김」)인지 */
create or replace function public._deep_hidden(p_sid uuid, p_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.online_marks m where m.student_id = p_sid and m.kind = 'photo' and m.ref = p_id::text and m.state = 'hide');
$$;
revoke all on function public._deep_hidden(uuid, bigint) from public, anon, authenticated;

/* 「순간 포착」 한 장 — p_kind text(지문 장악) · wrong(오답정리) · p_not 은 이미 고른 사진 */
create or replace function public._deep_scene(p_sid uuid, p_year integer, p_kind text, p_not bigint)
returns bigint language plpgsql stable security definer set search_path = public as $$
declare a date := make_date(p_year, 1, 1); z date := make_date(p_year, 12, 31); fid bigint; d date; rec public.app_records; k text := case when p_kind = 'wrong' then 'wa' else 'tc' end;
begin
  /* ① 주간 우수자 판단 — 받은 상 먼저 · 판단 점수 높은 것 · 최근 */
  select (c ->> 'fid')::bigint into fid
    from public.king_weeks w cross join lateral jsonb_array_elements(coalesce(w.candidates, '[]'::jsonb) || coalesce(w.spares, '[]'::jsonb)) c
   where w.kind = p_kind and c ->> 'sid' = p_sid::text and (c ->> 'fid') ~ '^\d{1,18}$' and w.lesson_day between a and z + 7
     and (c ->> 'fid')::bigint is distinct from p_not
     and exists (select 1 from public.sub_files f where f.id = (c ->> 'fid')::bigint and f.student_id = p_sid and f.status = 'ok' and f.path <> '')
     and not public._deep_hidden(p_sid, (c ->> 'fid')::bigint)
   order by (w.status = 'picked' and w.picked = p_sid) desc,
            case when (c ->> 'ai') ~ '^\d+(\.\d+)?$' then (c ->> 'ai')::numeric end desc nulls last, w.lesson_day desc
   limit 1;
  if fid is not null then return fid; end if;
  /* ② 앱 점수가 가장 높은 날(사진이 있는 날) → 그날 사진 중 가장 빼곡한 것 */
  select * into rec from public.app_records where student_id = p_sid;
  if found and rec.data is not null then
    select q.day into d from (
      select ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date as day, (h ->> k)::numeric as sc, h ->> 'submittedAt' as at
        from jsonb_array_elements(case when jsonb_typeof(rec.data -> 'history') = 'array' then rec.data -> 'history' else '[]'::jsonb end
                               || case when jsonb_typeof(rec.old -> 'history') = 'array' then rec.old -> 'history' else '[]'::jsonb end) h
       where jsonb_typeof(h) = 'object' and (h ->> k) ~ '^\d+(\.\d+)?$' and (h ->> 'submittedAt') ~ '^\d{4}-\d{2}-\d{2}T'
    ) q
    where q.day between a and z
      and exists (select 1 from public.sub_files f where f.student_id = p_sid and f.sub_day = q.day and f.status = 'ok' and f.path <> '' and f.id is distinct from p_not
                     and not public._deep_hidden(p_sid, f.id))
    order by q.sc desc, q.at desc limit 1;
    if d is not null then
      select f.id into fid from public.sub_files f
       where f.student_id = p_sid and f.sub_day = d and f.status = 'ok' and f.path <> '' and f.id is distinct from p_not and not public._deep_hidden(p_sid, f.id)
       order by f.ink desc nulls last, f.sub_at desc limit 1;
      if fid is not null then return fid; end if;
    end if;
  end if;
  /* ③ 앱 점수가 없으면 그해 가장 빼곡한 사진 */
  select f.id into fid from public.sub_files f
   where f.student_id = p_sid and f.sub_day between a and z and f.status = 'ok' and f.path <> '' and f.ink is not null and f.id is distinct from p_not
     and not public._deep_hidden(p_sid, f.id)
   order by f.ink desc, f.sub_at desc limit 1;
  return fid;
end;
$$;
revoke all on function public._deep_scene(uuid, integer, text, bigint) from public, anon, authenticated;

/* 3. 러닝노트 — 그 학생 링크로만 */
create or replace function public.hub_deep(p_code text, p_year integer)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare s record; pr jsonb; t bigint; w bigint;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  pr := public._deep_peer(p_year);
  t := public._deep_scene(s.id, p_year, 'text', null);
  w := public._deep_scene(s.id, p_year, 'wrong', t);
  return jsonb_build_object('ok', true, 'year', p_year,
    'peer', jsonb_build_object(
      'days', coalesce((select jsonb_agg((e ->> 'd')::int order by (e ->> 'd')::int desc) from jsonb_array_elements(pr) e where e ->> 'sid' <> s.id::text), '[]'::jsonb),
      'streak', coalesce((select jsonb_agg((e ->> 's')::int order by (e ->> 's')::int desc) from jsonb_array_elements(pr) e where e ->> 'sid' <> s.id::text), '[]'::jsonb)),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'day', f.sub_day, 'title', f.title, 'w', f.w, 'h', f.h) order by f.sub_at desc, f.id desc)
                         from (select * from public.sub_files f
                                where f.student_id = s.id and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
                                  and f.status = 'ok' and f.path <> '' and not public._deep_hidden(s.id, f.id)
                                order by f.sub_at desc limit 600) f), '[]'::jsonb),
    'scene', jsonb_build_object('text', t, 'wrong', w));
end;
$$;
revoke all on function public.hub_deep(text, integer) from public;
grant execute on function public.hub_deep(text, integer) to anon, authenticated, service_role;

/* 4. 서명할 사진 — 그 학생 것만 · 한 번에 40장까지 (함수 sub-view 만) */
create or replace function public.hub_deep_rows(p_code text, p_ids bigint[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived or p_ids is null then return null; end if;
  return coalesce((select jsonb_agg(public._sub_row(f, false)) from public.sub_files f
                    where f.student_id = s.id and f.id = any (p_ids[1:40]) and f.status = 'ok' and not public._deep_hidden(s.id, f.id)), '[]'::jsonb);
end;
$$;
revoke all on function public.hub_deep_rows(text, bigint[]) from public, anon, authenticated;
grant execute on function public.hub_deep_rows(text, bigint[]) to service_role;

/* 확인 — 모두 true */
select '1 한 학생 셈(_deep_stat)' as what, (public._deep_stat('{"calendar":[{"date":"2026-03-02","status":"onTime"},{"date":"2026-03-03","status":"late"},{"date":"2026-03-04","status":"none"},{"date":"2026-03-05","status":"onTime"}]}'::jsonb, null, 2026, '2026-03-10') = '{"d":3,"s":2}'::jsonb)::text as ok
union all select '2 러닝노트 hub_deep(손님 부를 수 있음)', has_function_privilege('anon', 'public.hub_deep(text, integer)', 'execute')::text
union all select '3 사진 서명 목록은 서버만(hub_deep_rows)', (not has_function_privilege('anon', 'public.hub_deep_rows(text, bigint[])', 'execute'))::text
union all select '4 모든 학생 숫자 표는 서버만(deep_peer)', (not has_table_privilege('anon', 'public.deep_peer', 'select'))::text
union all select '5 179 먼저', (to_regclass('public.king_sends') is not null)::text;

notify pgrst, 'reload schema';
