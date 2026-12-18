/* ============================================================
   migration-174 — 이번 주 우수자 보고서 다시 만들기 (20261218l · 173 다음 · 다시 실행해도 안전)
   · 승인 안 된 초안(open · none)만 새로 계산해 덮어씀 — 승인됨 · 이번 주 없음(축하 문자 보낸 줄은 늘 승인됨)은 후보 · 사진 · 이유까지 그대로
   · 토요일 0시가 지나기 전에 미리 만든 보고서는 토요일 0시 자동 실행이 그날 제출분까지 넣어 다시 만듦(승인 안 된 줄만)
   · 코치룸 [지금 만들기](원장만) — 이번 주 보고서 대상 반 목록 king_report_targets
   함수 king-pick 도 다시 배포(원장 확인 · 대상 반 확인)
   ============================================================ */

/* 1. 저장 — 승인됨 · 이번 주 없음 줄은 아무것도 안 바꿈 */
create or replace function public.king_report_save(p_class text, p_sat date, p_kind text, p_draft jsonb, p_spares jsonb, p_students integer, p_cost numeric)
returns boolean language plpgsql security definer set search_path = public as $$
declare d jsonb; sp jsonb;
begin
  if p_kind not in ('wrong', 'text') or btrim(coalesce(p_class, '')) = '' or p_sat is null then return false; end if;
  d := coalesce((select jsonb_agg(public._king_cand(x)) from (select x from jsonb_array_elements(case when jsonb_typeof(p_draft) = 'array' then p_draft else '[]'::jsonb end) x
                   where coalesce(x ->> 'sid', '') ~ '^[0-9a-f-]{36}$' and exists (select 1 from public.students s where s.id = (x ->> 'sid')::uuid) limit 1) y), '[]'::jsonb);
  sp := coalesce((select jsonb_agg(public._king_cand(x)) from (select x from jsonb_array_elements(case when jsonb_typeof(p_spares) = 'array' then p_spares else '[]'::jsonb end) x
                   where coalesce(x ->> 'sid', '') ~ '^[0-9a-f-]{36}$' and exists (select 1 from public.students s where s.id = (x ->> 'sid')::uuid) limit 2) y), '[]'::jsonb);
  insert into public.king_weeks as k (class_name, lesson_day, period_from, period_to, kind, candidates, spares, status, report, students, cost, calc_at)
  values (p_class, p_sat, p_sat - 5, p_sat - 1, p_kind, d, sp, case when jsonb_array_length(d) = 0 then 'none' else 'open' end, true,
          greatest(0, coalesce(p_students, 0)), greatest(0, coalesce(p_cost, 0)), now())
  on conflict (class_name, lesson_day, kind) do update set candidates = excluded.candidates, spares = excluded.spares, report = true,
    period_from = excluded.period_from, period_to = excluded.period_to, students = excluded.students, cost = k.cost + excluded.cost, calc_at = now(),
    status = excluded.status
   where k.status not in ('picked', 'skip') and coalesce(k.sms_n, 0) = 0 and k.sms_at is null;
  return true;
end;
$$;
revoke all on function public.king_report_save(text, date, text, jsonb, jsonb, integer, numeric) from public, anon, authenticated;
grant execute on function public.king_report_save(text, date, text, jsonb, jsonb, integer, numeric) to service_role;

/* 2. 자동 실행 — 온라인 반은 그 주 줄이 없거나, 토요일 0시(KST) 전에 만든 승인 안 된 줄이 있으면 다시 */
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
                         and k.calc_at < (sat.s::timestamp at time zone 'Asia/Seoul')))),
  x as (select class_name, lesson_day, false as report from hyun union all select class_name, lesson_day, true from onl)
  select case when not (public._king_cfg() ->> 'on')::boolean then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('class', y.class_name, 'lesson', y.lesson_day, 'report', y.report) order by y.lesson_day, y.class_name)
      from (select * from x order by lesson_day, class_name limit greatest(1, least(p_limit, 10))) y), '[]'::jsonb) end;
$$;
revoke all on function public.king_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.king_due(timestamptz, integer) to service_role;

/* 3. [지금 만들기] — 원장만 · 그 토요일 주 보고서 대상 반(이달 관리 대상 온라인 반) · 반마다 학생 수 */
create or replace function public.king_report_targets(p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public._real_teacher() or p_sat is null or extract(isodow from p_sat)::int <> 6 then null else coalesce((
    select jsonb_agg(jsonb_build_object('class', c.name,
             'n', (select count(*) from public.students s where not s.archived
                     and (s.class_name = c.name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name))))
           order by c.name)
      from public.classes c
     where coalesce(c.kind, '') = 'online' and not coalesce(c.archived, false) and public._king_live(c.name, p_sat - 1)), '[]'::jsonb) end;
$$;
revoke all on function public.king_report_targets(date) from public, anon;
grant execute on function public.king_report_targets(date) to authenticated;

/* 확인 — 모두 true */
select '1 저장 — 승인 줄 그대로' as what, (position('k.status not in (''picked'', ''skip'')' in pg_get_functiondef('public.king_report_save(text, date, text, jsonb, jsonb, integer, numeric)'::regprocedure)) > 0)::text as ok
union all select '2 자동 — 토요일 0시 전 초안 다시', (position('calc_at <' in pg_get_functiondef('public.king_due(timestamptz, integer)'::regprocedure)) > 0)::text
union all select '3 지금 만들기 대상 반', (to_regprocedure('public.king_report_targets(date)') is not null)::text
union all select '4 173 먼저', (to_regprocedure('public.king_report_inputs(text, date)') is not null)::text;

notify pgrst, 'reload schema';
