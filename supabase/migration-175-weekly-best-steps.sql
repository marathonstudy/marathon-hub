/* ============================================================
   migration-175 — 이번 주 우수자 보고서 단계형 계산 (20261219a · 174 다음 · 다시 실행해도 안전)
   king-pick 이 한 번에 반 전체 사진을 풀다 계산 한도(WORKER_RESOURCE_LIMIT)를 넘던 것 →
   한 번 부를 때 학생 2명씩만 사진(작은 미리보기 3장)을 보고, 남은 학생 수를 남겨 이어 부름
   · sub_files.ink — 음수 표시 허용(-2 계산 중 · -1 실패) · 계산 중에 함수가 죽으면 다음 단계가 실패로 보고 넘어감
   · king_ai_cache — 반 · 토요일 · 학생마다 AI 결과(점수 · 근거 · 본 미리보기 번호) · 서버만
   · king_weeks.calc_left — 아직 사진을 못 본 학생 수 · 0 보다 크면 15분 예약이 이어서
   함수 king-pick 도 다시 배포
   ============================================================ */

/* 1. 잉크 — 음수 표시(-2 계산 중 · -1 실패)도 받음 */
create or replace function public.king_ink_set(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) loop
    if coalesce(r ->> 'id', '') !~ '^\d+$' or coalesce(r ->> 'ink', '') !~ '^-?[0-9.]+$' then continue; end if;
    update public.sub_files set ink = least(1, greatest(-2, (r ->> 'ink')::real)) where id = (r ->> 'id')::bigint;
    if found then n := n + 1; end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.king_ink_set(jsonb) from public, anon, authenticated;
grant execute on function public.king_ink_set(jsonb) to service_role;

/* 2. AI 결과 보관 — 서버만(직원 · 학생 화면 없음) */
create table if not exists public.king_ai_cache (
  class_name text not null,
  lesson_day date not null,
  student_id uuid not null references public.students(id) on delete cascade,
  result     jsonb not null default '{}'::jsonb,
  cost       numeric not null default 0,
  at         timestamptz not null default now(),
  primary key (class_name, lesson_day, student_id)
);
alter table public.king_ai_cache enable row level security;
revoke all on table public.king_ai_cache from public, anon, authenticated;

create or replace function public.king_ai_get(p_class text, p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(c.student_id::text, c.result), '{}'::jsonb)
    from public.king_ai_cache c where c.class_name = p_class and c.lesson_day = p_sat;
$$;
revoke all on function public.king_ai_get(text, date) from public, anon, authenticated;
grant execute on function public.king_ai_get(text, date) to service_role;

create or replace function public.king_ai_put(p_class text, p_sat date, p_student uuid, p_result jsonb, p_cost numeric default 0)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if btrim(coalesce(p_class, '')) = '' or p_sat is null or p_student is null or jsonb_typeof(p_result) <> 'object' then return false; end if;
  insert into public.king_ai_cache as c (class_name, lesson_day, student_id, result, cost, at)
  values (p_class, p_sat, p_student, p_result, greatest(0, coalesce(p_cost, 0)), now())
  on conflict (class_name, lesson_day, student_id) do update set result = excluded.result, cost = c.cost + excluded.cost, at = now();
  return true;
end;
$$;
revoke all on function public.king_ai_put(text, date, uuid, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.king_ai_put(text, date, uuid, jsonb, numeric) to service_role;

/* 3. 남은 학생 수 — 0 보다 크면 15분 예약이 이어서(승인 안 된 줄만 바꿈) */
alter table public.king_weeks add column if not exists calc_left integer not null default 0;

create or replace function public.king_report_left(p_class text, p_sat date, p_left integer)
returns boolean language sql security definer set search_path = public as $$
  update public.king_weeks set calc_left = greatest(0, least(coalesce(p_left, 0), 1000))
   where class_name = p_class and lesson_day = p_sat and report and status in ('open', 'none');
  select true;
$$;
revoke all on function public.king_report_left(text, date, integer) from public, anon, authenticated;
grant execute on function public.king_report_left(text, date, integer) to service_role;

/* 4. 자동 실행 — 174 + 아직 사진을 다 못 본 반(calc_left > 0)도 이어서 */
create or replace function public.king_due(p_now timestamptz default now(), p_limit integer default 3)
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (select (p_now at time zone 'Asia/Seoul')::date as t),
  sat as (select case when extract(isodow from t)::int >= 6 then t - (extract(isodow from t)::int - 6) end as s from d),
  hyun as (
    select distinct w.class_name, w.lesson_day from public.hw_weeks w, d
     where btrim(coalesce(w.class_name, '')) <> ''
       and w.lesson_day between d.t - 6 and d.t
       and not exists (select 1 from public.classes c where c.name = w.class_name and coalesce(c.kind, '') = 'online')
       and not exists (select 1 from public.king_weeks k where k.class_name = w.class_name and k.lesson_day = w.lesson_day)),
  onl as (
    select c.name as class_name, sat.s as lesson_day from public.classes c, sat
     where sat.s is not null and coalesce(c.kind, '') = 'online' and not coalesce(c.archived, false)
       and public._king_live(c.name, sat.s - 1)
       and (not exists (select 1 from public.king_weeks k where k.class_name = c.name and k.lesson_day = sat.s)
            or exists (select 1 from public.king_weeks k where k.class_name = c.name and k.lesson_day = sat.s and k.report
                         and k.status in ('open', 'none') and coalesce(k.sms_n, 0) = 0
                         and (k.calc_at < (sat.s::timestamp at time zone 'Asia/Seoul') or k.calc_left > 0)))),
  x as (select class_name, lesson_day, false as report from hyun union all select class_name, lesson_day, true from onl)
  select case when not (public._king_cfg() ->> 'on')::boolean then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('class', y.class_name, 'lesson', y.lesson_day, 'report', y.report) order by y.lesson_day, y.class_name)
      from (select * from x order by lesson_day, class_name limit greatest(1, least(p_limit, 10))) y), '[]'::jsonb) end;
$$;
revoke all on function public.king_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.king_due(timestamptz, integer) to service_role;

/* 확인 — 모두 true */
select '1 잉크 음수 표시' as what, (position('greatest(-2' in pg_get_functiondef('public.king_ink_set(jsonb)'::regprocedure)) > 0)::text as ok
union all select '2 AI 결과 보관', (to_regclass('public.king_ai_cache') is not null and to_regprocedure('public.king_ai_put(text, date, uuid, jsonb, numeric)') is not null)::text
union all select '3 남은 학생 수', (exists (select 1 from information_schema.columns where table_name = 'king_weeks' and column_name = 'calc_left'))::text
union all select '4 이어서 자동', (position('calc_left > 0' in pg_get_functiondef('public.king_due(timestamptz, integer)'::regprocedure)) > 0)::text
union all select '5 174 먼저', (to_regprocedure('public.king_report_targets(date)') is not null)::text;

notify pgrst, 'reload schema';
