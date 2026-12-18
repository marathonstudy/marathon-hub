-- ============================================================
--  migration-173-weekly-best.sql — 20261218j · 172 다음(099 · 100 · 101 · 107 · 118 을 먼저 실행) · 여러 번 실행해도 됨
--  그다음 함수 king-pick 다시 배포(이번 주 우수자 보고서 계산) · sms-send 다시 배포(축하 문자 purpose "king")
--  「이번 주 우수자 보고서」 — 온라인 월별 마라톤 반마다 매주 오답정리왕 1 · 지문장악왕 1 (AI 보고서 → 사람 승인 · 앱 변경 없음)
--   기존 「이번 주 왕 뽑기」(king_weeks · king-pick · 099 · 101 · 118)를 넓힌다 — 현강 반(수업 전 주 · 수업일 기준) 동작은 그대로
--
--  1. king_weeks 넓히기
--     report(보고서 줄 · lesson_day = 토요일 · 기간 = 그 주 월 ~ 금) · spares(예비 2명) · 종류 question(우수 질문 · 칸만 미리)
--     status skip(「이번 주 없음」) · 축하 문자 시험 · 보냄 기록(sms_test_at · sms_at · sms_by · sms_n)
--     sub_files.ink — 미리보기 잉크 면적(0 ~ 1 · 코치룸 PDF 대표 쪽 고르기 inkOf 와 같은 셈 · king-pick 이 한 번만 재서 남김)
--  2. 관리 대상 반 판단(_king_live) — 코치룸 NoteStats.clsManaged · clsMonths 와 같은 규칙(이름에 「마라톤」 + N월 · N-M월 · 썸머 · 윈터)
--  3. king_due — 현강 반은 그대로 · 온라인 반은 토요일 0시(KST)가 지나면 그 주(월 ~ 금) 보고서(관리 대상 · 이달 반 · 보관 안 한 반)
--     예전 온라인 길(월요일 · 월 ~ 일 · kings_on 스위치)은 쓰지 않는다(이미 만든 줄은 그대로 보임)
--  4. king_report_inputs · king_ink_set · king_report_save — 서버(king-pick)만
--  5. 학생 기준 수상 이력 — 보기 king_awards(직원) · _king_last(마지막 수상 · 횟수 · 두 상 합쳐서 · 반이 바뀌어도)
--  6. 코치룸 — king_list(+ report · spares · 문자 기록 · 문구) · king_pick(반만 더한 학생도 · 같은 주 두 상 막음) · king_skip · king_class_students
--     king_sms_tpl_set(⚙ 축하 문자 문구) · king_sms_mark(시험 발송 · 보냄 기록) · king_sms_check(sms-send 가 부름 — 승인 · 시험 먼저 · 밤 막음)
--  7. 러닝노트 — hub_king_mine(링크 · 그 학생 것만 · 승인된 수상 기록만) · staff_king_mine(코치룸 미리보기)
--  문자는 자동으로 보내지 않는다(코치룸 [축하 문자 보내기]만) · 학생 기록 · 앱은 바꾸지 않는다
-- ============================================================

/* ---------- 1. 표 넓히기 ---------- */
alter table public.king_weeks add column if not exists report      boolean not null default false;
alter table public.king_weeks add column if not exists spares      jsonb not null default '[]'::jsonb;
alter table public.king_weeks add column if not exists sms_test_at timestamptz;
alter table public.king_weeks add column if not exists sms_at      timestamptz;
alter table public.king_weeks add column if not exists sms_by      text not null default '';
alter table public.king_weeks add column if not exists sms_n       integer not null default 0;
alter table public.king_weeks drop constraint if exists king_weeks_kind;
alter table public.king_weeks add constraint king_weeks_kind check (kind in ('wrong', 'text', 'question'));
alter table public.king_weeks drop constraint if exists king_weeks_status;
alter table public.king_weeks add constraint king_weeks_status check (status in ('open', 'picked', 'none', 'skip'));
create index if not exists king_weeks_report_idx on public.king_weeks (lesson_day) where report;

alter table public.sub_files add column if not exists ink real;

/* ---------- 2. 관리 대상 반 · 그 날이 반 기간(이름의 달) 안인지 ---------- */
create or replace function public._king_live(p_name text, p_day date)
returns boolean language plpgsql immutable set search_path = public as $$
declare s text := coalesce(p_name, ''); m text[]; a int; b int; d int;
begin
  if p_day is null or s !~ '마라톤' then return false; end if;
  if s ~ '(약점|체험|수능[[:space:]]*특강|수능[[:space:]]*완성|패키지|언어[[:space:]]*와[[:space:]]*매체|언매|음운|내신|수학|과학)' then return false; end if;
  d := extract(month from p_day)::int;
  m := regexp_match(s, '(^|[^0-9])([0-9]{1,2})[[:space:]]*[-~][[:space:]]*([0-9]{1,2})[[:space:]]*월');
  if m is not null then a := m[2]::int; b := m[3]::int;
  else
    m := regexp_match(s, '(^|[^0-9])([0-9]{1,2})[[:space:]]*월');
    if m is not null then a := m[2]::int; b := a; end if;
  end if;
  if a is null or a < 1 or a > 12 or b < 1 or b > 12 then return s ~ '(썸머|윈터)'; end if;
  return case when a <= b then d between a and b else d >= a or d <= b end;
end;
$$;
revoke all on function public._king_live(text, date) from public, anon, authenticated;

/* ---------- 3. 계산할 반 · 기간 ---------- */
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
       and not exists (select 1 from public.king_weeks k where k.class_name = c.name and k.lesson_day = sat.s)),
  x as (select class_name, lesson_day, false as report from hyun union all select class_name, lesson_day, true from onl)
  select case when not (public._king_cfg() ->> 'on')::boolean then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('class', y.class_name, 'lesson', y.lesson_day, 'report', y.report) order by y.lesson_day, y.class_name)
      from (select * from x order by lesson_day, class_name limit greatest(1, least(p_limit, 10))) y), '[]'::jsonb) end;
$$;
revoke all on function public.king_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.king_due(timestamptz, integer) to service_role;

/* ---------- 5. 수상 이력 (먼저 — 입력에서 씀) ---------- */
/* 학생 한 명 — 두 상 합쳐서 · 반이 바뀌어도(학생 id) · p_before 앞의 승인된 것만 */
create or replace function public._king_last(p_student uuid, p_before date default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('last', max(k.lesson_day), 'times', count(*))
    from public.king_weeks k
   where k.picked = p_student and k.status = 'picked' and k.kind in ('wrong', 'text')
     and (p_before is null or k.lesson_day < p_before);
$$;
revoke all on function public._king_last(uuid, date) from public, anon, authenticated;

/* 수상 이력 보기 — 직원(king_weeks 읽기 규칙이 그대로 적용) */
drop view if exists public.king_awards;
create view public.king_awards with (security_invoker = true) as
  select k.picked as student_id, k.kind, k.class_name, k.lesson_day, k.period_from, k.period_to, k.report, k.picked_by, k.picked_at, k.auto
    from public.king_weeks k where k.status = 'picked' and k.picked is not null;
revoke all on public.king_awards from anon;
grant select on public.king_awards to authenticated;

/* ---------- 4. 서버(king-pick)만 ---------- */
/* 그 반 학생(반만 더한 학생 포함)마다 그 주 월 ~ 금 — 제출물 주소 · 앱 점수 · 날짜별 제출(정시 · 지각 · 안 냄) · 미리보기(잉크) · 수상 이력
   이름 · 번호는 넘기지 않는다(AI 에도 안 감) */
create or replace function public.king_report_inputs(p_class text, p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('from', p_sat - 5, 'to', p_sat - 1, 'students', coalesce((
    select jsonb_agg(jsonb_build_object(
      'sid', s.id,
      'subs', coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(r.subs, '[]'::jsonb)) x
                         where coalesce(x ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T'
                           and ((x ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'cal', coalesce((select jsonb_agg(jsonb_build_object('date', c ->> 'date', 'status', c ->> 'status'))
                         from jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c
                        where coalesce(c ->> 'date', '') between (p_sat - 5)::text and (p_sat - 1)::text), '[]'::jsonb),
      'hist', coalesce((select jsonb_agg(jsonb_build_object('at', h ->> 'submittedAt', 'late', coalesce((h ->> 'late')::boolean, false),
                                                            'wa', h -> 'wa', 'tc', h -> 'tc', 'g', coalesce((h ->> 'g')::int, 0), 'rj', coalesce((h ->> 'rj')::int, 0)))
                         from jsonb_array_elements(case when jsonb_typeof(r.data -> 'history') = 'array' then r.data -> 'history' else '[]'::jsonb end) h
                        where coalesce(h ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T'
                          and ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'thumbs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'ink', f.ink, 'kind', f.kind, 'src', f.src) order by f.sub_at desc)
                           from public.sub_files f
                          where f.student_id = s.id and f.sub_day between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'award', public._king_last(s.id, p_sat)))
      from public.students s left join public.app_records r on r.student_id = s.id
     where not s.archived
       and (s.class_name = p_class or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = p_class))), '[]'::jsonb));
$$;
revoke all on function public.king_report_inputs(text, date) from public, anon, authenticated;
grant execute on function public.king_report_inputs(text, date) to service_role;

/* 미리보기 잉크 면적 남기기 — [{ id, ink(0 ~ 1) }] */
create or replace function public.king_ink_set(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) loop
    if coalesce(r ->> 'id', '') !~ '^\d+$' or coalesce(r ->> 'ink', '') !~ '^[0-9.]+$' then continue; end if;
    update public.sub_files set ink = least(1, greatest(0, (r ->> 'ink')::real)) where id = (r ->> 'id')::bigint;
    if found then n := n + 1; end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.king_ink_set(jsonb) from public, anon, authenticated;
grant execute on function public.king_ink_set(jsonb) to service_role;

/* 후보 한 명 — 쓸 칸만 · 길이 제한 */
create or replace function public._king_cand(x jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'sid', x ->> 'sid',
    'score', least(100, greatest(0, coalesce((x ->> 'score')::numeric, 0)))::int,
    'why', left(coalesce(x ->> 'why', ''), 160),
    'img', left(coalesce(x ->> 'img', ''), 400),
    'fid', case when coalesce(x ->> 'fid', '') ~ '^\d+$' then (x ->> 'fid')::bigint end,
    'on', case when coalesce(x ->> 'on', '') ~ '^\d+$' then least(5, (x ->> 'on')::int) end,
    'days', case when coalesce(x ->> 'days', '') ~ '^\d+$' then least(5, (x ->> 'days')::int) end,
    'app', case when coalesce(x ->> 'app', '') ~ '^\d+$' then least(100, (x ->> 'app')::int) end,
    'ink', case when coalesce(x ->> 'ink', '') ~ '^\d+$' then least(100, (x ->> 'ink')::int) end,
    'ai', case when coalesce(x ->> 'ai', '') ~ '^\d+$' then least(100, (x ->> 'ai')::int) end,
    'last', case when coalesce(x ->> 'last', '') ~ '^\d{4}-\d{2}-\d{2}$' then x ->> 'last' end,
    'times', least(999, greatest(0, coalesce((x ->> 'times')::int, 0))),
    'flags', coalesce((select jsonb_agg(left(f #>> '{}', 40)) from (select f from jsonb_array_elements(case when jsonb_typeof(x -> 'flags') = 'array' then x -> 'flags' else '[]'::jsonb end) f limit 5) y), '[]'::jsonb));
$$;
revoke all on function public._king_cand(jsonb) from public, anon, authenticated;

/* 보고서 저장 — 반 · 토요일 · 종류마다 초안 1명 + 예비 2명 · 이미 승인 · 「이번 주 없음」이면 상태 · 확정은 그대로(후보만 새로) */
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
    status = case when k.status in ('picked', 'skip') then k.status else excluded.status end;
  return true;
end;
$$;
revoke all on function public.king_report_save(text, date, text, jsonb, jsonb, integer, numeric) from public, anon, authenticated;
grant execute on function public.king_report_save(text, date, text, jsonb, jsonb, integer, numeric) to service_role;

/* ---------- 6. 코치룸 ---------- */
/* 축하 문자 기본 문구 · 읽기 */
create or replace function public._king_sms_tpl()
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim((select value ->> 'tpl' from public.app_settings where key = 'kings_sms')), ''),
    '[마라톤스터디] {이름} 학생, 이번 주 {상이름}으로 선정됐어요! 카카오채널 「JH국어연구소」로 「{상이름} 수상자입니다!」라고 보내 주면 기프티콘을 드려요.');
$$;
revoke all on function public._king_sms_tpl() from public, anon, authenticated;

create or replace function public.king_sms_tpl_set(p_tpl text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t text := left(btrim(coalesce(p_tpl, '')), 300);
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  if t <> '' and position('{이름}' in t) = 0 then return jsonb_build_object('ok', false, 'reason', 'name'); end if;
  insert into public.app_settings (key, value, updated_by) values ('kings_sms', jsonb_build_object('tpl', t), 'coachroom')
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = 'coachroom';
  return jsonb_build_object('ok', true, 'tpl', public._king_sms_tpl());
end;
$$;
revoke all on function public.king_sms_tpl_set(text) from public, anon;
grant execute on function public.king_sms_tpl_set(text) to authenticated;

/* 최근 n일 — 099 그대로 + 보고서 줄(report) · 예비 · 후보마다 지금 수상 이력 · 축하 문자 기록 · 문구 */
create or replace function public.king_list(p_days integer default 21)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else jsonb_build_object(
    'cfg', public._king_cfg(), 'owner', public._real_teacher(), 'sms_tpl', public._king_sms_tpl(),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'class', k.class_name, 'lesson', k.lesson_day, 'from', k.period_from, 'to', k.period_to,
                                                          'kind', k.kind, 'status', k.status, 'auto', k.auto, 'students', k.students, 'cost', k.cost, 'at', k.calc_at,
                                                          'report', k.report, 'sms_test_at', k.sms_test_at, 'sms_at', k.sms_at, 'sms_by', k.sms_by, 'sms_n', k.sms_n,
                                                          'picked', k.picked, 'picked_name', (select s.name from public.students s where s.id = k.picked), 'picked_by', k.picked_by, 'picked_at', k.picked_at,
                                                          'cands', coalesce((select jsonb_agg(c || jsonb_build_object('name', (select s.name from public.students s where s.id = (c ->> 'sid')::uuid)))
                                                                               from jsonb_array_elements(k.candidates) c), '[]'::jsonb),
                                                          'spares', coalesce((select jsonb_agg(c || jsonb_build_object('name', (select s.name from public.students s where s.id = (c ->> 'sid')::uuid)))
                                                                               from jsonb_array_elements(k.spares) c), '[]'::jsonb))
                                         order by k.lesson_day desc, k.class_name, k.kind)
                        from public.king_weeks k where k.lesson_day >= (now() at time zone 'Asia/Seoul')::date - greatest(1, least(p_days, 120))), '[]'::jsonb)) end;
$$;
revoke all on function public.king_list(integer) from public, anon;
grant execute on function public.king_list(integer) to authenticated;

/* 반 학생(반만 더한 학생 포함) — [바꾸기] 고르기용 · 이름과 수상 이력만 */
create or replace function public.king_class_students(p_class text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'award', public._king_last(s.id, null)) order by s.name)
      from public.students s
     where not s.archived
       and (s.class_name = p_class or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = p_class))), '[]'::jsonb) end;
$$;
revoke all on function public.king_class_students(text) from public, anon;
grant execute on function public.king_class_students(text) to authenticated;

/* [승인] · [바꾸기] · [다른 학생으로] — 그 반 학생(반만 더한 학생 포함)만 · 같은 주(같은 lesson_day)에 한 학생 두 상 막음 · p_student null 이면 승인 풀기 */
create or replace function public.king_pick(p_id bigint, p_student uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; who text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select * into k from public.king_weeks where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if p_student is not null and not exists (select 1 from public.students s where s.id = p_student and not s.archived
       and (s.class_name = k.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = k.class_name))) then
    return jsonb_build_object('ok', false, 'reason', 'class');
  end if;
  if p_student is not null and exists (select 1 from public.king_weeks o where o.id <> k.id and o.lesson_day = k.lesson_day and o.status = 'picked' and o.picked = p_student) then
    return jsonb_build_object('ok', false, 'reason', 'dup');
  end if;
  who := coalesce(nullif(btrim(public._staff_name()), ''), '직원');
  update public.king_weeks set status = case when p_student is null then (case when jsonb_array_length(candidates) > 0 then 'open' else 'none' end) else 'picked' end,
         picked = p_student, picked_by = case when p_student is null then '' else who end, picked_at = case when p_student is null then null else now() end, auto = false
   where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_pick(bigint, uuid) from public, anon;
grant execute on function public.king_pick(bigint, uuid) to authenticated;

/* [이번 주 없음] — 켜면 승인 풀고 skip · 끄면 후보로 */
create or replace function public.king_skip(p_id bigint, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; who text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select * into k from public.king_weeks where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  who := coalesce(nullif(btrim(public._staff_name()), ''), '직원');
  update public.king_weeks set status = case when coalesce(p_on, false) then 'skip' when jsonb_array_length(candidates) > 0 then 'open' else 'none' end,
         picked = null, picked_by = case when coalesce(p_on, false) then who else '' end, picked_at = case when coalesce(p_on, false) then now() end, auto = false
   where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_skip(bigint, boolean) from public, anon;
grant execute on function public.king_skip(bigint, boolean) to authenticated;

/* 축하 문자 기록 — p_test true 면 시험 발송(원장 · 내 시험 번호)을 했다는 표시 · false 면 보낸 통 수 */
create or replace function public.king_sms_mark(p_ids bigint[], p_test boolean, p_n integer default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text; n int;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  who := coalesce(nullif(btrim(public._staff_name()), ''), '직원');
  if coalesce(p_test, false) then
    update public.king_weeks set sms_test_at = now() where id = any(coalesce(p_ids, '{}')) and status = 'picked';
  else
    update public.king_weeks set sms_at = now(), sms_by = who, sms_n = sms_n + greatest(0, coalesce(p_n, 0)) where id = any(coalesce(p_ids, '{}')) and status = 'picked';
  end if;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'rows', n);
end;
$$;
revoke all on function public.king_sms_mark(bigint[], boolean, integer) from public, anon;
grant execute on function public.king_sms_mark(bigint[], boolean, integer) to authenticated;

/* sms-send(purpose "king")가 보내기 전에 — 직원 · 모두 승인된 줄 · 그 학생이 승인된 학생 · 시험 발송 24시간 안 · 밤(21시 ~ 8시 KST) 아님 */
create or replace function public.king_sms_check(p_ids bigint[], p_students uuid[], p_test boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare h int := extract(hour from (now() at time zone 'Asia/Seoul'))::int;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  if exists (select 1 from unnest(p_ids) i where not exists (select 1 from public.king_weeks k where k.id = i and k.status = 'picked')) then
    return jsonb_build_object('ok', false, 'reason', 'notpicked');
  end if;
  if exists (select 1 from unnest(coalesce(p_students, '{}')) s where not exists (select 1 from public.king_weeks k where k.id = any(p_ids) and k.picked = s)) then
    return jsonb_build_object('ok', false, 'reason', 'student');
  end if;
  if coalesce(p_test, false) then return jsonb_build_object('ok', true); end if;
  if h >= 21 or h < 8 then return jsonb_build_object('ok', false, 'reason', 'night'); end if;
  if exists (select 1 from public.king_weeks k where k.id = any(p_ids) and (k.sms_test_at is null or k.sms_test_at < now() - interval '24 hours')) then
    return jsonb_build_object('ok', false, 'reason', 'test');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_sms_check(bigint[], uuid[], boolean) from public, anon;
grant execute on function public.king_sms_check(bigint[], uuid[], boolean) to authenticated;

/* ---------- 7. 러닝노트 — 내 수상 기록(승인된 것만 · 점수 · 근거 · 다른 학생 없음) ---------- */
create or replace function public._king_mine(p_student uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_agg(jsonb_build_object('kind', k.kind, 'from', k.period_from, 'to', k.period_to, 'lesson', k.lesson_day, 'report', k.report)
                                    order by k.lesson_day desc, k.kind)
                     from public.king_weeks k where k.picked = p_student and k.status = 'picked' and k.kind in ('wrong', 'text')), '[]'::jsonb);
$$;
revoke all on function public._king_mine(uuid) from public, anon, authenticated;

create or replace function public.hub_king_mine(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  return public._king_mine(s.id);
end;
$$;
revoke all on function public.hub_king_mine(text) from public;
grant execute on function public.hub_king_mine(text) to anon, authenticated;

create or replace function public.staff_king_mine(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return public._king_mine(p_student);
end;
$$;
revoke all on function public.staff_king_mine(uuid) from public, anon;
grant execute on function public.staff_king_mine(uuid) to authenticated;

-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '1 보고서 칸(report · spares · 문자 기록)' as what,
  (select count(*) = 6 from information_schema.columns where table_schema = 'public' and table_name = 'king_weeks'
     and column_name in ('report', 'spares', 'sms_test_at', 'sms_at', 'sms_by', 'sms_n'))::text as ok
union all select '2 종류 우수 질문 · 상태 이번 주 없음', (position('question' in pg_get_constraintdef((select oid from pg_constraint where conname = 'king_weeks_kind')))> 0
                                              and position('skip' in pg_get_constraintdef((select oid from pg_constraint where conname = 'king_weeks_status'))) > 0)::text
union all select '3 관리 대상 반 판단', (public._king_live('12월 국어마라톤', date '2026-12-18') and not public._king_live('11월 국어마라톤', date '2026-12-18')
                                   and not public._king_live('12월 약점 정복 마라톤', date '2026-12-18') and public._king_live('12-1월 윈터 마라톤', date '2027-01-08'))::text
union all select '4 토요일 보고서(king_due)', (position('_king_live' in pg_get_functiondef('public.king_due(timestamptz,integer)'::regprocedure)) > 0)::text
union all select '5 수상 이력 보기', (to_regclass('public.king_awards') is not null)::text
union all select '6 승인 · 이번 주 없음 · 문자', (to_regprocedure('public.king_skip(bigint,boolean)') is not null and to_regprocedure('public.king_sms_check(bigint[],uuid[],boolean)') is not null
                                          and position('dup' in pg_get_functiondef('public.king_pick(bigint,uuid)'::regprocedure)) > 0)::text
union all select '7 러닝노트 내 수상 기록', (to_regprocedure('public.hub_king_mine(text)') is not null)::text
union all select '8 15분마다 예약(king-pick · 099 그대로)', exists (select 1 from cron.job where jobname = 'king-pick')::text;

notify pgrst, 'reload schema';
