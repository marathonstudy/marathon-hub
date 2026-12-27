-- ============================================================
--  migration-244 — 개강 기준일 · 학생별 코멘트(AI 초안 → 직원 확정) (20261228k)
--
--  실행: 243 다음에 Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--
--  1) 개강 기준일 — 모든 반 공통 · 한 곳(_hub_open_day)
--     그 반 첫 수업일(현강 묶음 hg_members.first_date → 없으면 반 first_lesson) · 학생 수강 시작일(students.start_on)이 더 늦으면 그 날
--     · hub_start_on(236)도 이 값을 쓴다(묶음 첫 수업일까지 봄) · 온라인 반은 예전처럼 없음
--     · hub_open(코드) / staff_hub_open(학생) → { start: 개강 기준일, task: 그 반 첫 과제 시작일(242 _hg_task_start 규칙) }
--       러닝노트 · 코치룸 미리보기가 개강 전 주를 숨기고 「과제는 12/28(월)부터 시작해요」에 쓴다 (화면 규칙만 · 발행된 레포트는 그대로)
--  2) 학생별 코멘트 — AI 초안(note_comments.draft · 학생 · 학부모에게 안 보임) → 직원이 고쳐 [확정]
--     · 확정한 글은 코치룸이 학생 입력의 「코멘트」 칸(entries.comment)에 넣어 레포트에 나간다 · 여기에는 누가 · 언제 확정했는지
--     · 초안 글은 이름 자리표 「{이름}」 그대로(화면이 진짜 이름으로 바꿈) · AI 에 보낸 자료 원문은 저장하지 않음
--     · 월 상한(app_settings 'ai_comment' monthly_cap · 기본 400회 · 실패는 안 셈) · 사용 기록 nc_usage
--     · 함수 note-comment(Edge Function)가 부른 직원의 토큰으로 nc_begin → Claude → nc_finish
--  3) 예전 반 공통 코멘트 — 이미 발행된 레포트의 코멘트가 반 공통 글이면 화면에서만 숨김(hub_cmt_hide · 글은 그대로)
--
--  되돌리기: 화면은 git revert. DB 는 표 2개(note_comments · nc_usage)와 함수가 더해지고 hub_start_on 이 묶음 첫 수업일도 보는 것뿐
--           (236 의 hub_start_on 을 다시 실행하면 원래대로)
-- ============================================================


-- ------------------------------------------------------------
--  1. 개강 기준일
-- ------------------------------------------------------------
create or replace function public._hub_open_day(p_student uuid)
returns date language plpgsql stable security definer set search_path = public as $$
declare st date; fl date; k text; cn text;
begin
  select x.start_on, x.class_name into st, cn from public.students x where x.id = p_student;
  if not found then return null; end if;
  select coalesce(c.kind, '') into k from public.classes c where c.name = cn;
  if not found or k = 'online' then return null; end if;
  select coalesce((select m.first_date from public.hg_members m where m.class_name = cn), c.first_lesson) into fl
    from public.classes c where c.name = cn;
  if st is null then return fl; end if;
  if fl is null then return st; end if;
  return greatest(st, fl);
end;
$$;
revoke all on function public._hub_open_day(uuid) from public, anon, authenticated;

/* 그 날이 든 주의 그 반 과제 시작일 (242 규칙 · 수업 다음 날 · 토 · 일 수업이면 다음 월요일 · 반 관리 요일) — 개강 기준일보다 앞이면 다음 주 */
create or replace function public._hub_task_from(p_class text, p_open date)
returns date language plpgsql stable security definer set search_path = public as $$
declare t date;
begin
  if p_open is null or to_regprocedure('public._hg_task_start(text, date)') is null then return null; end if;
  t := public._hg_task_start(p_class, date_trunc('week', p_open)::date);
  if t is not null and t < p_open then t := public._hg_task_start(p_class, date_trunc('week', p_open)::date + 7); end if;
  return t;
end;
$$;
revoke all on function public._hub_task_from(text, date) from public, anon, authenticated;

create or replace function public._hub_open_of(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d date; cn text;
begin
  d := public._hub_open_day(p_student);
  if d is null then return null; end if;
  select class_name into cn from public.students where id = p_student;
  return jsonb_build_object('start', d, 'task', public._hub_task_from(cn, d));
end;
$$;
revoke all on function public._hub_open_of(uuid) from public, anon, authenticated;

/* 236 hub_start_on — 같은 값(묶음 첫 수업일까지) */
create or replace function public.hub_start_on(p_code text)
returns date language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  return public._hub_open_day(s.id);
end;
$$;
revoke all on function public.hub_start_on(text) from public;
grant execute on function public.hub_start_on(text) to anon, authenticated;

create or replace function public.hub_open(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  return public._hub_open_of(s.id);
end;
$$;
revoke all on function public.hub_open(text) from public;
grant execute on function public.hub_open(text) to anon, authenticated;

create or replace function public.staff_hub_open(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return public._hub_open_of(p_student);
end;
$$;
revoke all on function public.staff_hub_open(uuid) from public, anon;
grant execute on function public.staff_hub_open(uuid) to authenticated;


-- ------------------------------------------------------------
--  2. 학생별 코멘트 — 초안 · 확정 기록
-- ------------------------------------------------------------
create table if not exists public.note_comments (
  week_start    date not null,
  student_id    uuid not null references public.students(id) on delete cascade,
  class_name    text not null default '',
  draft         text not null default '',          -- AI 초안 (이름 자리 「{이름}」 · 학생 · 학부모에게 안 보임)
  draft_at      timestamptz,
  draft_by      text not null default '',
  status        text not null default 'empty',     -- empty · draft · confirmed
  confirmed     text not null default '',          -- 확정한 글 (레포트에는 entries.comment 로 나감)
  confirmed_by  text not null default '',
  confirmed_at  timestamptz,
  updated_at    timestamptz not null default now(),
  primary key (week_start, student_id),
  constraint note_comments_status_check check (status in ('empty', 'draft', 'confirmed')),
  constraint note_comments_len_check check (length(draft) <= 2000 and length(confirmed) <= 3000)
);
create index if not exists note_comments_class_idx on public.note_comments (class_name, week_start);
alter table public.note_comments enable row level security;
revoke all on public.note_comments from anon, authenticated;

create table if not exists public.nc_usage (
  id             bigint generated always as identity primary key,
  at             timestamptz not null default now(),
  by_email       text not null default '',
  by_name        text not null default '',
  class_name     text not null default '',
  week_start     date,
  student_id     uuid,
  status         text not null default 'started',   -- started · ok · failed (실패는 상한에 안 셈)
  model          text not null default '',
  input_tokens   integer not null default 0,
  output_tokens  integer not null default 0,
  cost_usd       numeric(10, 4) not null default 0,
  error          text not null default '',
  finished_at    timestamptz,
  constraint nc_usage_status_check check (status in ('started', 'ok', 'failed'))
);
create index if not exists nc_usage_at_idx on public.nc_usage (at);
alter table public.nc_usage enable row level security;
revoke all on public.nc_usage from anon, authenticated;

create or replace function public._nc_cap()
returns integer language sql stable security definer set search_path = public as $$
  select coalesce((select (value ->> 'monthly_cap')::int from public.app_settings where key = 'ai_comment'), 400);
$$;
create or replace function public._nc_used()
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from public.nc_usage
   where at >= (date_trunc('month', now() at time zone 'Asia/Seoul')) at time zone 'Asia/Seoul'
     and (status = 'ok' or (status = 'started' and at > now() - interval '10 minutes'));
$$;
revoke all on function public._nc_cap() from public, anon, authenticated;
revoke all on function public._nc_used() from public, anon, authenticated;

/* 함수 note-comment 가 부름 — 직원 · 상한 · 이미 확정이면 건너뜀 */
create or replace function public.nc_begin(p_class text, p_week date, p_student uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cap int; used int; nid bigint;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if p_week is null or p_student is null then raise exception '반 · 주차 · 학생을 골라 주세요.'; end if;
  if exists (select 1 from public.note_comments where week_start = p_week and student_id = p_student and status = 'confirmed') then
    return jsonb_build_object('ok', false, 'reason', 'confirmed');
  end if;
  perform pg_advisory_xact_lock(hashtext('marathon-ai-comment'));
  cap := public._nc_cap(); used := public._nc_used();
  if used >= cap then return jsonb_build_object('ok', false, 'reason', 'cap', 'used', used, 'cap', cap); end if;
  insert into public.nc_usage (by_email, by_name, class_name, week_start, student_id)
  values (lower(coalesce(auth.jwt() ->> 'email', '')), coalesce(public._staff_name(), ''), btrim(coalesce(p_class, '')), p_week, p_student)
  returning id into nid;
  return jsonb_build_object('ok', true, 'usage_id', nid, 'used', used + 1, 'cap', cap);
end;
$$;

create or replace function public.nc_finish(p_usage bigint, p_ok boolean, p_draft text, p_model text,
                                            p_in integer, p_out integer, p_cost numeric, p_error text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.nc_usage; d text := btrim(coalesce(p_draft, '')); r public.note_comments;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into u from public.nc_usage where id = p_usage for update;
  if not found or u.status <> 'started' or u.by_email <> lower(coalesce(auth.jwt() ->> 'email', '')) then
    raise exception '초안 기록을 찾을 수 없습니다.';
  end if;
  if not coalesce(p_ok, false) or d = '' or length(d) > 2000 then
    update public.nc_usage set status = 'failed', error = left(coalesce(nullif(p_error, ''), case when d = '' then 'empty' else 'long' end), 300),
           model = coalesce(p_model, ''), input_tokens = greatest(0, coalesce(p_in, 0)), output_tokens = greatest(0, coalesce(p_out, 0)),
           cost_usd = greatest(0, coalesce(p_cost, 0)), finished_at = now() where id = p_usage;
    return jsonb_build_object('ok', false);
  end if;
  update public.nc_usage set status = 'ok', model = coalesce(p_model, ''), input_tokens = greatest(0, coalesce(p_in, 0)),
         output_tokens = greatest(0, coalesce(p_out, 0)), cost_usd = greatest(0, coalesce(p_cost, 0)), finished_at = now() where id = p_usage;
  insert into public.note_comments (week_start, student_id, class_name, draft, draft_at, draft_by, status)
  values (u.week_start, u.student_id, u.class_name, d, now(), u.by_name, 'draft')
  on conflict (week_start, student_id) do update
     set draft = excluded.draft, draft_at = now(), draft_by = excluded.draft_by, class_name = excluded.class_name,
         status = case when public.note_comments.status = 'confirmed' then 'confirmed' else 'draft' end, updated_at = now()
  returning * into r;
  return jsonb_build_object('ok', true, 'draft', r.draft, 'status', r.status);
end;
$$;

/* 코치룸 — 그 반 그 주 학생들 초안 · 확정 · 이번 달 횟수 */
create or replace function public.nc_status(p_class text, p_week date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return jsonb_build_object(
    'cap', public._nc_cap(), 'used', public._nc_used(),
    'cost_usd', coalesce((select sum(cost_usd) from public.nc_usage where at >= (date_trunc('month', now() at time zone 'Asia/Seoul')) at time zone 'Asia/Seoul'), 0),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('sid', n.student_id, 'draft', n.draft, 'draft_at', n.draft_at, 'draft_by', n.draft_by,
                                                          'status', n.status, 'confirmed', n.confirmed, 'by', n.confirmed_by, 'at', n.confirmed_at))
                        from public.note_comments n
                       where n.week_start = p_week
                         and (n.class_name = btrim(coalesce(p_class, '')) or exists (select 1 from public.students s where s.id = n.student_id and s.class_name = btrim(coalesce(p_class, ''))))),
                     '[]'::jsonb));
end;
$$;

/* [확정] — 누가 · 언제 (글은 코치룸이 학생 입력 코멘트 칸에도 넣는다) · 빈 글이면 확정 풀기 */
create or replace function public.nc_confirm(p_week date, p_student uuid, p_text text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t text := btrim(coalesce(p_text, '')); cn text; who text := coalesce(public._staff_name(), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if p_week is null or p_student is null then raise exception '주차 · 학생을 골라 주세요.'; end if;
  if length(t) > 3000 then raise exception '코멘트가 너무 깁니다 (3000자까지).'; end if;
  select class_name into cn from public.students where id = p_student;
  if not found then raise exception '학생을 찾을 수 없습니다.'; end if;
  insert into public.note_comments (week_start, student_id, class_name, status, confirmed, confirmed_by, confirmed_at)
  values (p_week, p_student, coalesce(cn, ''), case when t = '' then 'empty' else 'confirmed' end, t, case when t = '' then '' else who end, case when t = '' then null else now() end)
  on conflict (week_start, student_id) do update
     set status = case when t <> '' then 'confirmed' when public.note_comments.draft <> '' then 'draft' else 'empty' end,
         confirmed = t, confirmed_by = case when t = '' then '' else who end, confirmed_at = case when t = '' then null else now() end, updated_at = now();
  return jsonb_build_object('ok', true, 'status', case when t = '' then 'open' else 'confirmed' end, 'by', who, 'at', now());
end;
$$;

/* 월 상한 바꾸기 — 선생님만 (0 ~ 2000) */
create or replace function public.nc_cap_set(p_cap integer)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._need_teacher();
  if p_cap is null or p_cap < 0 or p_cap > 2000 then raise exception '월 상한은 0 ~ 2000 회로 정해 주세요.'; end if;
  insert into public.app_settings (key, value) values ('ai_comment', jsonb_build_object('monthly_cap', p_cap))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb) || jsonb_build_object('monthly_cap', p_cap), updated_at = now();
  return jsonb_build_object('ok', true, 'cap', p_cap);
end;
$$;

revoke all on function public.nc_begin(text, date, uuid) from public, anon;
revoke all on function public.nc_finish(bigint, boolean, text, text, integer, integer, numeric, text) from public, anon;
revoke all on function public.nc_status(text, date) from public, anon;
revoke all on function public.nc_confirm(date, uuid, text) from public, anon;
revoke all on function public.nc_cap_set(integer) from public, anon;
grant execute on function public.nc_begin(text, date, uuid) to authenticated;
grant execute on function public.nc_finish(bigint, boolean, text, text, integer, integer, numeric, text) to authenticated;
grant execute on function public.nc_status(text, date) to authenticated;
grant execute on function public.nc_confirm(date, uuid, text) to authenticated;
grant execute on function public.nc_cap_set(integer) to authenticated;


-- ------------------------------------------------------------
--  3. 예전 반 공통 코멘트 — 화면에서만 숨김
--     새로 공개하는 레포트는 commentSrc 'student' (학생별 코멘트만) · 그 칸이 없는 예전 레포트의 코멘트가
--     그 무렵 반 공통 코멘트(+ 이 반만 한 줄)와 같으면 숨김 대상
-- ------------------------------------------------------------
create or replace function public._rep_cmt_common(p_student uuid, p_week date)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare rd jsonb; rc text;
begin
  select report_data into rd from public.published where student_id = p_student and week_start = p_week order by updated_at desc limit 1;
  if rd is null or rd ? 'commentSrc' then return false; end if;
  rc := btrim(coalesce(rd ->> 'comment', ''));
  if rc = '' then return false; end if;
  return exists (
    select 1 from public.week_common w
     where w.week_start between p_week - 42 and p_week + 7
       and ((btrim(w.comment) <> '' and (rc = btrim(w.comment) or left(rc, length(btrim(w.comment)) + 1) = btrim(w.comment) || E'\n'))
            or (btrim(coalesce(w.extra, '')) <> '' and rc = btrim(w.extra))));
end;
$$;
revoke all on function public._rep_cmt_common(uuid, date) from public, anon, authenticated;

create or replace function public.hub_cmt_hide(p_code text, p_week date)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return false; end if;
  return public._rep_cmt_common(s.id, p_week);
end;
$$;
revoke all on function public.hub_cmt_hide(text, date) from public;
grant execute on function public.hub_cmt_hide(text, date) to anon, authenticated;

create or replace function public.staff_cmt_hide(p_student uuid, p_week date)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return public._rep_cmt_common(p_student, p_week);
end;
$$;
revoke all on function public.staff_cmt_hide(uuid, date) from public, anon;
grant execute on function public.staff_cmt_hide(uuid, date) to authenticated;


-- ------------------------------------------------------------
--  확인 (모두 true 면 끝)
-- ------------------------------------------------------------
select 1 as n, '개강 기준일 함수(hub_open · staff_hub_open)' as what,
       (to_regprocedure('public.hub_open(text)') is not null and to_regprocedure('public.staff_hub_open(uuid)') is not null) as ok
union all select 2, 'hub_start_on 이 묶음 첫 수업일도 봄', position('_hub_open_day' in pg_get_functiondef('public.hub_start_on(text)'::regprocedure)) > 0
union all select 3, '코멘트 표 · 사용 기록 표(학생 · 직원 직접 못 읽음)',
       (to_regclass('public.note_comments') is not null and to_regclass('public.nc_usage') is not null
        and not has_table_privilege('anon', 'public.note_comments', 'select') and not has_table_privilege('authenticated', 'public.note_comments', 'select'))
union all select 4, '코멘트 함수 — 직원만(anon 못 부름)',
       (to_regprocedure('public.nc_begin(text, date, uuid)') is not null and to_regprocedure('public.nc_confirm(date, uuid, text)') is not null
        and not has_function_privilege('anon', 'public.nc_begin(text, date, uuid)', 'execute')
        and not has_function_privilege('anon', 'public.nc_confirm(date, uuid, text)', 'execute')
        and not has_function_privilege('anon', 'public.nc_status(text, date)', 'execute'))
union all select 5, '월 상한 기본 400회(설정 없으면)', (public._nc_cap() >= 0 and coalesce((select (value ->> 'monthly_cap')::int from public.app_settings where key = 'ai_comment'), 400) = public._nc_cap())
union all select 6, '예전 반 공통 코멘트 숨김 판정(hub_cmt_hide)', to_regprocedure('public.hub_cmt_hide(text, date)') is not null
union all select 7, '발행된 레포트 글은 그대로(지우는 것 없음)', to_regclass('public.published') is not null
order by 1;
