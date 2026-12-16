-- ============================================================
-- migration-163 — 결산 알림톡 「지금 수강 중 학생 보기」 (20261216d)
--   지금 수강 중(이번 달 · 다음 달 반)이라 빠지던 학생도 원장이 직접 체크한 학생만 결산 알림톡을 보낼 수 있게
--   · yearend_rate — ③ 결산 숫자 셈 때 함께 저장하는 정시 제출률 · 정답률(학생 · 해마다 한 줄 · 이름 · 번호 없음)
--       yearend_rate_save(해, 줄) · yearend_rate_get(해, 학생 id) — 직원만
--   · yearend_pick — 「수강 중 직접 선택」 기록(보내기 직전에 남김 · 보낸 기록에 「수강 중 직접 선택」으로 보임)
--       yearend_pick_put(해, 학생 id) · yearend_pick_batches(해) — 보낸 묶음마다 직접 고른 학생 — 직원만
--   · yearend_good_get / set — ⚙ 「기록 좋은 학생」 기준(처음 낸 날 20일 · 정시 제출률 60% · app_settings 'yearend')
--   기존 표 · 함수(yearend_prepare · kakao-send 등)는 그대로 — 발송 함수 배포 없음
--   두 번 실행해도 됨
-- ============================================================

create table if not exists public.yearend_rate (
  student_id uuid not null references public.students(id) on delete cascade,
  year       integer not null,
  on_time    integer not null default 0,           -- 정시로 낸 평일 수
  due        integer not null default 0,           -- 숙제가 있던 평일 수(면제 · 오늘 빼고)
  rate       integer,                              -- 그해 정답률(%) · 없으면 null
  at         timestamptz not null default now(),
  primary key (student_id, year)
);
alter table public.yearend_rate enable row level security;
revoke all on public.yearend_rate from anon, authenticated;

create table if not exists public.yearend_pick (
  id         uuid primary key default gen_random_uuid(),
  year       integer not null,
  student_id uuid not null references public.students(id) on delete cascade,
  created_by text not null default '',
  at         timestamptz not null default now()
);
create index if not exists yearend_pick_student on public.yearend_pick (student_id, year, at);
alter table public.yearend_pick enable row level security;
revoke all on public.yearend_pick from anon, authenticated;

create or replace function public.yearend_rate_save(p_year integer, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n int := 0; e jsonb; sid uuid;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  if p_year is null or p_year < 2020 or p_year > 2100 or jsonb_typeof(p_rows) <> 'array' then return 0; end if;
  for e in select * from jsonb_array_elements(p_rows) limit 500 loop
    if coalesce(e ->> 'id', '') !~* '^[0-9a-f-]{36}$' then continue; end if;
    sid := (e ->> 'id')::uuid;
    if not exists (select 1 from public.students where id = sid) then continue; end if;
    insert into public.yearend_rate (student_id, year, on_time, due, rate, at)
    values (sid, p_year,
            greatest(0, least(400, coalesce((e ->> 'on')::int, 0))),
            greatest(0, least(400, coalesce((e ->> 'due')::int, 0))),
            case when (e ->> 'rate') ~ '^\d{1,3}$' then least(100, (e ->> 'rate')::int) else null end, now())
    on conflict (student_id, year) do update set on_time = excluded.on_time, due = excluded.due, rate = excluded.rate, at = now();
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.yearend_rate_save(integer, jsonb) from public, anon;
grant execute on function public.yearend_rate_save(integer, jsonb) to authenticated;

create or replace function public.yearend_rate_get(p_year integer, p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return coalesce((select jsonb_object_agg(r.student_id::text, jsonb_build_object('on', r.on_time, 'due', r.due, 'rate', r.rate, 'at', r.at))
                     from public.yearend_rate r where r.year = p_year and r.student_id = any(coalesce(p_ids, '{}'))), '{}'::jsonb);
end;
$$;
revoke all on function public.yearend_rate_get(integer, uuid[]) from public, anon;
grant execute on function public.yearend_rate_get(integer, uuid[]) to authenticated;

create or replace function public.yearend_pick_put(p_year integer, p_ids uuid[])
returns integer language plpgsql security definer set search_path = public as $$
declare n int; me text := lower(coalesce(auth.jwt() ->> 'email', ''));     -- 보낸 기록(yearend_log.created_by)과 같은 값
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  if p_year is null or p_year < 2020 or p_year > 2100 then raise exception 'year'; end if;
  if cardinality(coalesce(p_ids, '{}')) > 500 then raise exception 'max'; end if;
  insert into public.yearend_pick (year, student_id, created_by)
  select p_year, x, me from unnest(coalesce(p_ids, '{}')) x where exists (select 1 from public.students where id = x);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.yearend_pick_put(integer, uuid[]) from public, anon;
grant execute on function public.yearend_pick_put(integer, uuid[]) to authenticated;

-- 보낸 묶음(시험 아님 · 알림톡)마다 「수강 중 직접 선택」 학생 — 같은 직원이 보내기 직전 15분 안에 남긴 기록
create or replace function public.yearend_pick_batches(p_year integer default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return coalesce((
    select jsonb_object_agg(b, ids) from (
      select g.batch_id::text b, jsonb_agg(distinct g.student_id) ids
        from public.yearend_log g
       where (p_year is null or g.year = p_year) and not g.test and g.channel = 'kt' and g.student_id is not null
         and exists (select 1 from public.yearend_pick k where k.student_id = g.student_id and k.year = g.year and k.created_by = g.created_by
                        and k.at <= g.created_at and k.at > g.created_at - interval '15 minutes')
       group by g.batch_id) q), '{}'::jsonb);
end;
$$;
revoke all on function public.yearend_pick_batches(integer) from public, anon;
grant execute on function public.yearend_pick_batches(integer) to authenticated;

create or replace function public.yearend_good_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; d text; o text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select value into v from public.app_settings where key = 'yearend';
  d := v ->> 'good_days'; o := v ->> 'good_on';
  return jsonb_build_object('days', case when d ~ '^\d{1,3}$' then least(250, d::int) else 20 end,
                            'on', case when o ~ '^\d{1,3}$' then least(100, o::int) else 60 end);
end;
$$;
revoke all on function public.yearend_good_get() from public, anon;
grant execute on function public.yearend_good_get() to authenticated;

create or replace function public.yearend_good_set(p_days integer, p_on integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d int := greatest(0, least(250, coalesce(p_days, 20))); o int := greatest(0, least(100, coalesce(p_on, 60)));
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  insert into public.app_settings (key, value) values ('yearend', jsonb_build_object('good_days', d, 'good_on', o))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb) || jsonb_build_object('good_days', d, 'good_on', o);
  return jsonb_build_object('days', d, 'on', o);
end;
$$;
revoke all on function public.yearend_good_set(integer, integer) from public, anon;
grant execute on function public.yearend_good_set(integer, integer) to authenticated;

-- 확인
select '1 정시 · 정답률 표' as what, (to_regclass('public.yearend_rate') is not null and to_regclass('public.yearend_pick') is not null)::text as ok
union all select '2 직원 함수', (to_regprocedure('public.yearend_rate_save(integer,jsonb)') is not null and to_regprocedure('public.yearend_rate_get(integer,uuid[])') is not null
                                and to_regprocedure('public.yearend_pick_put(integer,uuid[])') is not null and to_regprocedure('public.yearend_pick_batches(integer)') is not null
                                and to_regprocedure('public.yearend_good_get()') is not null and to_regprocedure('public.yearend_good_set(integer,integer)') is not null)::text
union all select '3 발송 함수 그대로', (to_regprocedure('public.yearend_prepare(integer,text,jsonb,boolean,text)') is not null)::text;
