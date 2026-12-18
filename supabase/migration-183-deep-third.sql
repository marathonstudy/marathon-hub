/* ============================================================
   migration-183 — 「📊 정밀 분석」 3차 (20261219n · 182 다음에 실행 · 다시 실행해도 안전 · 지우는 문장 없음 · 학생 원본 사진은 건드리지 않음)

   1. 빼곡함(dense) — sub_files.dense 0 ~ 100 · 보정본에서 종이를 칸(가로 · 세로 약 40칸)으로 나눠 필기가 있는 칸의 비율
        색 펜 · 형광펜 칸 1 · 연필 · 회색 손글씨 칸 0.8 · 검은 인쇄 글자만 있는 칸 0.35 로 셈(코치룸 브라우저 scan.js · 사진마다 한 번)
      deep_scan_dense(id, 값) — 서버만(함수 sub-view scan_put)
      _deep_scene_list — 순간 포착 사진 = 빼곡함 높은 순(없으면 예전 잉크 값 → 주간 우수자 판단 → 앱 점수) · 초점 나간 사진은 그대로 뺌
      hub_deep_photos — 사진마다 n(빼곡함 · 없으면 잉크 값 × 100)
   2. hub_deep_share_many(코드, ref 목록, 켬) — 「내가 쓴 글 모두 부모님께도 보여 주기」 · 학생 링크만 · 저장 방식은 182 그대로(글마다 한 줄)
   3. 전체 속 위치 — deep_peer 에 학생마다 오답정리 · 필기 점수 평균(wa · tc · 그해 5번 이상 받은 학생만) · hub_deep_peer 가 나 빼고 숫자만
   4. hub_deep_more(코드, 해) — 풀이 시간 권장값(설정 deep_time_cfg · 독서 12분 · 문학 7분) · 수강 중 여부 · 주간 우수자로 뽑힌 주 · 지금 처방
        수강 중 = 학생이 보관되지 않았고 · 그 학생 반(class_name)이 보관되지 않았고 · 끝나는 날(end_on)이 없거나 오늘 이후이고
                  · 반 이름에 「n월」이 있으면 이번 달 또는 다음 달 반
   5. 처방 고정 — deep_rx(학생마다 한 줄 · 시작일 · 처방 목록) · hub_deep_rx_set(코드, 목록)
        저장된 처방이 없거나 시작일에서 8주(56일)가 지났을 때만 새로 저장 · 아니면 저장된 것을 그대로 돌려줌
   확인 표 — 1 ~ 5 ok · 사진 하루 평균 · 밀린 미분류 · 보정본 용량 추정(숫자만)
   ============================================================ */

/* ---------- 1. 빼곡함 ---------- */
alter table public.sub_files add column if not exists dense real;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sub_files_dense_chk') then
    alter table public.sub_files add constraint sub_files_dense_chk check (dense is null or dense between 0 and 100);
  end if;
end $$;

create or replace function public.deep_scan_dense(p_id bigint, p_dense real)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_dense is null or p_dense < 0 or p_dense > 100 then return false; end if;
  update public.sub_files set dense = round(p_dense::numeric, 2)::real where id = p_id;
  return found;
end;
$$;
revoke all on function public.deep_scan_dense(bigint, real) from public, anon, authenticated;
grant execute on function public.deep_scan_dense(bigint, real) to service_role;

/* 장면 후보 — 종류가 맞고 초점이 괜찮은 사진 · 서로 다른 날 · 빼곡함 → 잉크 → 주간 우수자 판단 → 앱 점수 순 (182 를 고침) */
create or replace function public._deep_scene_list(p_sid uuid, p_year integer, p_kind text)
returns jsonb language sql stable security definer set search_path = public as $$
  with k as (
    select (c ->> 'fid')::bigint fid, bool_or(w.status = 'picked' and w.picked = p_sid) pk,
           max(case when (c ->> 'ai') ~ '^\d+(\.\d+)?$' then (c ->> 'ai')::numeric end) ai
      from public.king_weeks w cross join lateral jsonb_array_elements(coalesce(w.candidates, '[]'::jsonb) || coalesce(w.spares, '[]'::jsonb)) c
     where w.kind = p_kind and c ->> 'sid' = p_sid::text and (c ->> 'fid') ~ '^\d{1,18}$'
       and w.lesson_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31) + 7
     group by 1
  ), sc as (
    select ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date d, max((h ->> (case when p_kind = 'wrong' then 'wa' else 'tc' end))::numeric) v
      from public.app_records a,
           jsonb_array_elements(coalesce(case when jsonb_typeof(a.data -> 'history') = 'array' then a.data -> 'history' end, '[]'::jsonb)
                                || coalesce(case when jsonb_typeof(a.old -> 'history') = 'array' then a.old -> 'history' end, '[]'::jsonb)) h
     where a.student_id = p_sid and (h ->> 'submittedAt') ~ '^\d{4}-\d{2}-\d{2}T' and (h ->> (case when p_kind = 'wrong' then 'wa' else 'tc' end)) ~ '^\d+(\.\d+)?$'
     group by 1
  ), f as (
    select distinct on (f.sub_day) f.id, f.sub_day, coalesce(k.pk, false) pk, k.ai, sc.v, f.dense, f.ink, f.sub_at
      from public.sub_files f left join k on k.fid = f.id left join sc on sc.d = f.sub_day
     where f.student_id = p_sid and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
       and f.status = 'ok' and f.path <> '' and f.cls in (p_kind, 'both') and coalesce(f.blur, 100) >= 12
       and not public._deep_hidden(p_sid, f.id)
     order by f.sub_day, f.dense desc nulls last, f.ink desc nulls last, coalesce(k.pk, false) desc, k.ai desc nulls last, f.sub_at desc
  )
  select coalesce(jsonb_agg(id order by dense desc nulls last, ink desc nulls last, pk desc, ai desc nulls last, v desc nulls last, sub_at desc), '[]'::jsonb)
    from (select * from f order by dense desc nulls last, ink desc nulls last, pk desc, ai desc nulls last, v desc nulls last, sub_at desc limit 12) z;
$$;
revoke all on function public._deep_scene_list(uuid, integer, text) from public, anon, authenticated;

/* 사진 목록 — 182 + 사진마다 n(빼곡함 0 ~ 100 · 없으면 잉크 값 × 100 · 둘 다 없으면 없음) */
create or replace function public.hub_deep_photos(p_code text, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; st jsonb; sw jsonb;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  st := public._deep_scene_list(s.id, p_year, 'text');
  sw := public._deep_scene_list(s.id, p_year, 'wrong');
  return jsonb_build_object('ok', true, 'year', p_year,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'day', f.sub_day, 'title', f.title, 'w', f.w, 'h', f.h)
                                        || case when f.cls is not null then jsonb_build_object('c', f.cls) else '{}'::jsonb end
                                        || case when f.blur is not null and f.blur < 12 then jsonb_build_object('b', 1) else '{}'::jsonb end
                                        || case when f.scan_state = 'ok' then jsonb_build_object('s', 1) else '{}'::jsonb end
                                        || case when f.dense is not null then jsonb_build_object('n', round(f.dense::numeric, 1))
                                                when f.ink is not null and f.ink >= 0 then jsonb_build_object('n', round((f.ink * 100)::numeric, 1)) else '{}'::jsonb end
                                        order by f.sub_at desc, f.id desc)
                         from (select f.* from public.sub_files f
                                where f.student_id = s.id and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
                                  and f.status = 'ok' and f.path <> ''
                                  and not exists (select 1 from public.online_marks m where m.student_id = s.id and m.kind = 'photo' and m.state = 'hide' and m.ref = f.id::text)
                                order by f.sub_at desc limit 600) f), '[]'::jsonb),
    'scene', jsonb_build_object('text', st -> 0, 'wrong', (select e.v from jsonb_array_elements(sw) e(v) where e.v <> coalesce(st -> 0, 'null'::jsonb) limit 1)),
    'scenes', jsonb_build_object('text', st, 'wrong', sw));
end;
$$;
revoke all on function public.hub_deep_photos(text, integer) from public;
grant execute on function public.hub_deep_photos(text, integer) to anon, authenticated, service_role;

/* ---------- 2. 내가 쓴 글 모두 부모님께도 ---------- */
create or replace function public.hub_deep_share_many(p_code text, p_refs text[], p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; r text; n integer := 0;
begin
  if public._hub_role(p_code) is distinct from 'student' then return jsonb_build_object('ok', false, 'reason', 'role'); end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived or p_refs is null or coalesce(array_length(p_refs, 1), 0) > 3000 then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  foreach r in array p_refs loop
    if coalesce(r, '') !~ '^[0-9A-Za-z:.+\-]{1,60}$' then continue; end if;
    if p_on then insert into public.deep_marks (student_id, kind, ref) values (s.id, 'share', r) on conflict do nothing;
    else delete from public.deep_marks where student_id = s.id and kind = 'share' and ref = r; end if;
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'n', n);
end;
$$;
revoke all on function public.hub_deep_share_many(text, text[], boolean) from public;
grant execute on function public.hub_deep_share_many(text, text[], boolean) to anon, authenticated;

/* ---------- 3. 오답정리 · 필기 점수 — 학생마다 평균(같은 과제는 한 번 · 그해) ---------- */
create or replace function public._deep_sc(p_data jsonb, p_old jsonb, p_year integer)
returns jsonb language sql stable set search_path = public as $$
  with h as (
    select distinct on (public._deep_key(e)) e
      from jsonb_array_elements(coalesce(case when jsonb_typeof(p_data -> 'history') = 'array' then p_data -> 'history' end, '[]'::jsonb)
                                || coalesce(case when jsonb_typeof(p_old -> 'history') = 'array' then p_old -> 'history' end, '[]'::jsonb)) e
     where jsonb_typeof(e) = 'object' and (e ->> 'submittedAt') ~ '^\d{4}-\d{2}-\d{2}T'
       and extract(year from ((e ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')) = p_year
     order by public._deep_key(e)
  )
  select jsonb_build_object(
    'wa', (select round(avg((e ->> 'wa')::numeric), 1) from h where (e ->> 'wa') ~ '^\d+(\.\d+)?$'),
    'wan', (select count(*) from h where (e ->> 'wa') ~ '^\d+(\.\d+)?$'),
    'tc', (select round(avg((e ->> 'tc')::numeric), 1) from h where (e ->> 'tc') ~ '^\d+(\.\d+)?$'),
    'tcn', (select count(*) from h where (e ->> 'tc') ~ '^\d+(\.\d+)?$'));
$$;
revoke all on function public._deep_sc(jsonb, jsonb, integer) from public, anon, authenticated;

create or replace function public.deep_peer_refresh(p_year integer)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; v jsonb; n integer;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return 0; end if;
  select coalesce(jsonb_agg(jsonb_build_object('sid', q.sid, 'd', (q.x ->> 'd')::int, 's', (q.x ->> 's')::int)
                            || case when (q.y ->> 'wan')::int >= 5 then jsonb_build_object('wa', (q.y ->> 'wa')::numeric) else '{}'::jsonb end
                            || case when (q.y ->> 'tcn')::int >= 5 then jsonb_build_object('tc', (q.y ->> 'tc')::numeric) else '{}'::jsonb end), '[]'::jsonb), count(*) into v, n
    from (select a.student_id as sid,
                 public._deep_stat(a.data, case when jsonb_typeof(a.old) = 'object' then a.old else null end, p_year, t) as x,
                 public._deep_sc(a.data, case when jsonb_typeof(a.old) = 'object' then a.old else null end, p_year) as y
            from public.app_records a where a.data is not null) q
   where (q.x ->> 'd')::int > 0;
  insert into public.deep_peer(year, at, rows) values (p_year, now(), v)
  on conflict (year) do update set at = excluded.at, rows = excluded.rows;
  return n;
end;
$$;
revoke all on function public.deep_peer_refresh(integer) from public, anon, authenticated;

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
    'streak', coalesce((select jsonb_agg((e ->> 's')::int order by (e ->> 's')::int desc) from jsonb_array_elements(r.rows) e where e ->> 'sid' <> s.id::text), '[]'::jsonb),
    'wa', coalesce((select jsonb_agg((e ->> 'wa')::numeric order by (e ->> 'wa')::numeric desc) from jsonb_array_elements(r.rows) e where e ->> 'sid' <> s.id::text and e ? 'wa'), '[]'::jsonb),
    'tc', coalesce((select jsonb_agg((e ->> 'tc')::numeric order by (e ->> 'tc')::numeric desc) from jsonb_array_elements(r.rows) e where e ->> 'sid' <> s.id::text and e ? 'tc'), '[]'::jsonb));
end;
$$;
revoke all on function public.hub_deep_peer(text, integer) from public;
grant execute on function public.hub_deep_peer(text, integer) to anon, authenticated, service_role;

/* ---------- 4 · 5. 수강 중 · 우수자 · 처방 고정 ---------- */
insert into public.app_settings (key, value) values ('deep_time_cfg', '{"read": 12, "lit": 7}'::jsonb) on conflict (key) do nothing;

create table if not exists public.deep_rx (
  student_id uuid primary key references public.students(id) on delete cascade,
  started    date not null,
  picks      jsonb not null default '[]'::jsonb,
  made_at    timestamptz not null default now()
);
alter table public.deep_rx enable row level security;
revoke all on public.deep_rx from anon, authenticated;

create or replace function public._deep_active(p_sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with t as (select (now() at time zone 'Asia/Seoul')::date d)
  select exists (
    select 1 from public.students st join public.classes k on k.name = st.class_name, t
     where st.id = p_sid and not st.archived and not coalesce(k.archived, false)
       and (k.end_on is null or k.end_on >= t.d)
       and (k.name !~ '\d{1,2}(-\d+)?월'
            or substring(k.name from '(\d{1,2})(?:-\d+)?월')::int in (extract(month from t.d)::int, extract(month from (t.d + interval '1 month'))::int)));
$$;
revoke all on function public._deep_active(uuid) from public, anon, authenticated;

create or replace function public._deep_picks_ok(p jsonb)
returns boolean language sql immutable as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) between 1 and 3
     and not exists (select 1 from jsonb_array_elements(p) e
                      where jsonb_typeof(e) <> 'object' or coalesce(e ->> 'kind', '') not in ('low', 'drop', 'second', 'routine', 'keep')
                         or length(coalesce(e ->> 'k', '')) > 20);
$$;

create or replace function public.hub_deep_more(p_code text, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; cfg jsonb; rx public.deep_rx;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  select value into cfg from public.app_settings where key = 'deep_time_cfg';
  select * into rx from public.deep_rx where student_id = s.id;
  return jsonb_build_object('ok', true,
    'cfg', jsonb_build_object('read', coalesce(case when (cfg ->> 'read') ~ '^\d+(\.\d+)?$' then (cfg ->> 'read')::numeric end, 12),
                              'lit', coalesce(case when (cfg ->> 'lit') ~ '^\d+(\.\d+)?$' then (cfg ->> 'lit')::numeric end, 7)),
    'active', public._deep_active(s.id),
    'kings', coalesce((select jsonb_agg(jsonb_build_object('f', w.period_from, 't', w.period_to, 'k', w.kind) order by w.period_from)
                         from public.king_weeks w
                        where w.status = 'picked' and w.picked = s.id and w.period_to between make_date(p_year, 1, 1) and make_date(p_year, 12, 31) + 7), '[]'::jsonb),
    'rx', case when rx.student_id is null then null else jsonb_build_object('start', rx.started, 'picks', rx.picks) end);
end;
$$;
revoke all on function public.hub_deep_more(text, integer) from public;
grant execute on function public.hub_deep_more(text, integer) to anon, authenticated;

create or replace function public.hub_deep_rx_set(p_code text, p_picks jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; rx public.deep_rx; t date := (now() at time zone 'Asia/Seoul')::date;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived or not public._deep_picks_ok(p_picks) then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  select * into rx from public.deep_rx where student_id = s.id for update;
  if found and rx.started > t - 56 then return jsonb_build_object('ok', true, 'start', rx.started, 'picks', rx.picks, 'kept', true); end if;
  insert into public.deep_rx (student_id, started, picks, made_at) values (s.id, t, p_picks, now())
  on conflict (student_id) do update set started = excluded.started, picks = excluded.picks, made_at = now();
  return jsonb_build_object('ok', true, 'start', t, 'picks', p_picks, 'kept', false);
end;
$$;
revoke all on function public.hub_deep_rx_set(text, jsonb) from public;
grant execute on function public.hub_deep_rx_set(text, jsonb) to anon, authenticated;

/* 오답정리 · 필기 점수 순위 — 지금 바로 한 번 새로(예약은 181 그대로 6시간마다) */
select public.deep_peer_refresh(extract(year from (now() at time zone 'Asia/Seoul'))::int);

notify pgrst, 'reload schema';

/* ---------- 확인 — 1 ~ 5 는 ok = true · 그 아래는 숫자(학생 이름 · 번호 없음) ---------- */
select '1 빼곡함 칸 · 순간 포착 순서' as what, (exists (select 1 from information_schema.columns where table_name = 'sub_files' and column_name = 'dense')
                                                and to_regprocedure('public.deep_scan_dense(bigint, real)') is not null)::text as ok
union all select '2 내 글 모두 보이기', (to_regprocedure('public.hub_deep_share_many(text, text[], boolean)') is not null)::text
union all select '3 오답정리 · 필기 점수 순위', (to_regprocedure('public._deep_sc(jsonb, jsonb, integer)') is not null
                                               and exists (select 1 from public.deep_peer where year = extract(year from (now() at time zone 'Asia/Seoul'))::int))::text
union all select '4 수강 중 · 우수자 · 풀이 시간 권장값', (to_regprocedure('public.hub_deep_more(text, integer)') is not null
                                                     and exists (select 1 from public.app_settings where key = 'deep_time_cfg'))::text
union all select '5 처방 고정(8주)', (to_regclass('public.deep_rx') is not null and to_regprocedure('public.hub_deep_rx_set(text, jsonb)') is not null)::text
union all select '점수 순위에 든 학생(오답정리 · 필기)', (select '오답정리 ' || count(*) filter (where e ? 'wa') || '명 · 필기 ' || count(*) filter (where e ? 'tc') || '명'
                                                     from public.deep_peer p, jsonb_array_elements(p.rows) e where p.year = extract(year from (now() at time zone 'Asia/Seoul'))::int)
union all select '수강 중 학생', (select count(*)::text || '명' from public.students st where not st.archived and public._deep_active(st.id))
union all select '사진 하루 평균(최근 30일)', (select round(count(*) / 30.0, 1)::text || '장' from public.sub_files where sub_day > (now() at time zone 'Asia/Seoul')::date - 30 and status = 'ok')
union all select '밀린 미분류 사진(올해)', (select count(*)::text || '장' from public.sub_files where status = 'ok' and path <> '' and cls is null
                                                                     and sub_day >= make_date(extract(year from now())::int, 1, 1))
union all select '보정본 용량(지금 · 올해 모두 하면 추정)', (select coalesce(round(sum(o.size) / 1048576.0), 0)::text || 'MB · 추정 '
                                                              || round((select count(*) from public.sub_files where status = 'ok' and path <> '' and cls in ('text', 'wrong', 'both')
                                                                                                         and sub_day >= make_date(extract(year from now())::int, 1, 1)) * 0.6)::text || 'MB(장당 0.6MB)'
                                                         from (select (metadata ->> 'size')::bigint size from storage.objects where bucket_id = 'sub-scan') o);
