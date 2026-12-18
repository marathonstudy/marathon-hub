/* ============================================================
   migration-181 — 「📊 정밀 분석」 빠르게 (20261219l · 180 다음 · 다시 실행해도 안전)

   고친 까닭 — 180 의 hub_deep 은 화면을 열 때 「모든 학생의 1년 기록」을 처음부터 다시 세었다(6시간 저장 전 첫 계산).
     그 계산이 손님(anon) 시간 한도 3초를 넘어 취소되면 저장도 함께 취소 → 다음에 열어도 또 처음부터 → 늘 실패.
     사진 · 장면도 같은 함수 안에 있어 함께 실패했다.
   이제
     1) deep_peer_refresh(해) — 모든 학생 숫자를 미리 세어 deep_peer 에 저장 · 서버 예약(6시간마다 · 17분)
        이 파일 끝에서 지금 바로 한 번 채움
     2) hub_deep_peer(코드, 해) — 저장된 표를 읽기만(계산 없음) · 표가 아직 없으면 { ok:false, why:'wait' }
     3) hub_deep_photos(코드, 해) — 사진 목록 · 장면(그 학생 몫만) — 순위와 따로 부름
     4) hub_deep — 예전 화면(캐시 20261219k)용 · 위 두 개를 합쳐 읽기만
     5) _deep_bench() — 실제 서버 처리 시간(ms)만 · 학생 정보 없음 · 직원 SQL 창에서만
   ============================================================ */

/* 1. 모든 학생 숫자 — 미리 세어 저장 (예약 · 이 파일 끝) */
create or replace function public.deep_peer_refresh(p_year integer)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; v jsonb; n integer;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return 0; end if;
  select coalesce(jsonb_agg(jsonb_build_object('sid', q.sid, 'd', (q.x ->> 'd')::int, 's', (q.x ->> 's')::int)), '[]'::jsonb), count(*) into v, n
    from (select a.student_id as sid, public._deep_stat(a.data, case when jsonb_typeof(a.old) = 'object' then a.old else null end, p_year, t) as x
            from public.app_records a where a.data is not null) q
   where (q.x ->> 'd')::int > 0;
  insert into public.deep_peer(year, at, rows) values (p_year, now(), v)
  on conflict (year) do update set at = excluded.at, rows = excluded.rows;
  return n;
end;
$$;
revoke all on function public.deep_peer_refresh(integer) from public, anon, authenticated;

/* 180 의 _deep_peer — 이제 읽기만(계산 없음 · 없으면 빈 목록) */
create or replace function public._deep_peer(p_year integer)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select rows from public.deep_peer where year = p_year), '[]'::jsonb);
$$;
revoke all on function public._deep_peer(integer) from public, anon, authenticated;

/* 2. 전체 속 위치 — 읽기만 · 나 빼고 숫자만 */
create or replace function public.hub_deep_peer(p_code text, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; r public.deep_peer;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  select * into r from public.deep_peer where year = p_year;
  if not found then return jsonb_build_object('ok', false, 'why', 'wait'); end if;
  return jsonb_build_object('ok', true, 'year', p_year, 'at', r.at,
    'days', coalesce((select jsonb_agg((e ->> 'd')::int order by (e ->> 'd')::int desc) from jsonb_array_elements(r.rows) e where e ->> 'sid' <> s.id::text), '[]'::jsonb),
    'streak', coalesce((select jsonb_agg((e ->> 's')::int order by (e ->> 's')::int desc) from jsonb_array_elements(r.rows) e where e ->> 'sid' <> s.id::text), '[]'::jsonb));
end;
$$;
revoke all on function public.hub_deep_peer(text, integer) from public;
grant execute on function public.hub_deep_peer(text, integer) to anon, authenticated, service_role;

/* 3. 사진 · 장면 — 그 학생 몫만 (순위와 따로) */
create or replace function public.hub_deep_photos(p_code text, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; t bigint; w bigint;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  t := public._deep_scene(s.id, p_year, 'text', null);
  w := public._deep_scene(s.id, p_year, 'wrong', t);
  return jsonb_build_object('ok', true, 'year', p_year,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'day', f.sub_day, 'title', f.title, 'w', f.w, 'h', f.h) order by f.sub_at desc, f.id desc)
                         from (select f.* from public.sub_files f
                                where f.student_id = s.id and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
                                  and f.status = 'ok' and f.path <> ''
                                  and not exists (select 1 from public.online_marks m where m.student_id = s.id and m.kind = 'photo' and m.state = 'hide' and m.ref = f.id::text)
                                order by f.sub_at desc limit 600) f), '[]'::jsonb),
    'scene', jsonb_build_object('text', t, 'wrong', w));
end;
$$;
revoke all on function public.hub_deep_photos(text, integer) from public;
grant execute on function public.hub_deep_photos(text, integer) to anon, authenticated, service_role;

/* 4. 예전 화면(20261219k)용 — 위 두 개를 합쳐 읽기만 */
create or replace function public.hub_deep(p_code text, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare ph jsonb; pr jsonb;
begin
  ph := public.hub_deep_photos(p_code, p_year);
  if ph is null then return null; end if;
  pr := public.hub_deep_peer(p_code, p_year);
  return ph || jsonb_build_object('peer', case when pr ->> 'ok' = 'true' then jsonb_build_object('days', pr -> 'days', 'streak', pr -> 'streak') else jsonb_build_object('days', '[]'::jsonb, 'streak', '[]'::jsonb) end);
end;
$$;
revoke all on function public.hub_deep(text, integer) from public;
grant execute on function public.hub_deep(text, integer) to anon, authenticated, service_role;

/* 장면 찾기 빠르게 — 주간 우수자 후보를 종류 · 날짜로 좁힘 */
create index if not exists king_weeks_kind_day_idx on public.king_weeks (kind, lesson_day);

/* 5. 실제 서버 처리 시간(ms)만 — 사진이 가장 많은 학생 한 명으로(학생 정보는 내보내지 않음) */
create or replace function public._deep_bench()
returns table (what text, ms numeric) language plpgsql volatile security definer set search_path = public as $$
declare y integer := extract(year from (now() at time zone 'Asia/Seoul'))::int; c text; t0 timestamptz; x jsonb; n integer;
begin
  select l.hub_code into c from public.student_links l join public.students s on s.id = l.student_id
   where l.hub_code is not null and not s.archived
   order by (select count(*) from public.sub_files f where f.student_id = l.student_id and f.sub_day >= make_date(y, 1, 1)) desc limit 1;
  t0 := clock_timestamp(); n := public.deep_peer_refresh(y);
  what := '모든 학생 숫자 미리 세기(예약 · ' || n || '명)'; ms := round(extract(epoch from clock_timestamp() - t0) * 1000, 1); return next;
  if c is null then return; end if;
  t0 := clock_timestamp(); x := public.hub_deep_peer(c, y);
  what := '전체 속 위치 읽기(hub_deep_peer)'; ms := round(extract(epoch from clock_timestamp() - t0) * 1000, 1); return next;
  t0 := clock_timestamp(); x := public.hub_deep_photos(c, y);
  what := '사진 · 장면(hub_deep_photos · 사진 ' || jsonb_array_length(x -> 'files') || '장)'; ms := round(extract(epoch from clock_timestamp() - t0) * 1000, 1); return next;
  t0 := clock_timestamp(); x := public.hub_deep(c, y);
  what := '예전 화면용 합친 것(hub_deep)'; ms := round(extract(epoch from clock_timestamp() - t0) * 1000, 1); return next;
end;
$$;
revoke all on function public._deep_bench() from public, anon, authenticated;

/* 예약 — 6시간마다(0 · 6 · 12 · 18시 17분 UTC) 그해 숫자 다시 세기 */
do $$ begin
  if exists (select 1 from cron.job where jobname = 'deep-peer') then perform cron.unschedule('deep-peer'); end if;
end $$;
select cron.schedule('deep-peer', '17 */6 * * *', $job$ select public.deep_peer_refresh(extract(year from (now() at time zone 'Asia/Seoul'))::int); $job$);

/* 확인 — 아래 표: 1 ~ 5 는 ok = true · 그다음 줄들은 실제 처리 시간(ms) */
select '1 예약(deep-peer)' as what, (exists (select 1 from cron.job where jobname = 'deep-peer'))::text as ok
union all select '2 손님 — 위치 읽기 · 사진 부를 수 있음', (has_function_privilege('anon', 'public.hub_deep_peer(text, integer)', 'execute') and has_function_privilege('anon', 'public.hub_deep_photos(text, integer)', 'execute'))::text
union all select '3 다시 세기 · 시간 재기는 서버만', (not has_function_privilege('anon', 'public.deep_peer_refresh(integer)', 'execute') and not has_function_privilege('anon', 'public._deep_bench()', 'execute'))::text
union all select '4 180 먼저', (to_regprocedure('public._deep_stat(jsonb, jsonb, integer, date)') is not null)::text
union all select '5 화면에서 세지 않음(_deep_peer 읽기만)', (position('_deep_stat' in pg_get_functiondef('public._deep_peer(integer)'::regprocedure)) = 0)::text
union all select * from (select b.what, b.ms::text || ' ms' from public._deep_bench() b) z;

notify pgrst, 'reload schema';
