-- ============================================================
--  마라톤 코치룸 — 📷 출석부 사진으로 채우기 (migration-223-attend-photo.sql · 20261226c)
--
--  ★ 실행 순서 — ① git push → ② 이 SQL → ③ 함수 attend-photo 배포(npx supabase functions deploy attend-photo --no-verify-jwt)
--  여러 번 실행해도 안전하다. 학생 · 출결은 바꾸지 않는다(저장은 화면에서 직원이 [이대로 저장] — 출석 체크와 같은 길 entry_patch).
--
--  1. attend_photo_roster(반, 날짜) — 함수 attend-photo 가 그 반 그날 명단을 직접 읽음(운영진만 · 이름 · 학생 id)
--  2. attend_photo_runs — 사진 판정 기록: 반 · 날짜 · 사진 수 · 판정 수 · 토큰 · 비용만(학생 이름 · 읽은 글자 · 사진 없음)
--     사진은 함수 메모리에서만 쓰고 버림 — 저장소 · DB 어디에도 남기지 않는다
--  3. AI 비용 표시(king_cost_week · 우수자 보고서 「💰 AI 비용(추정)」)에 출석부 판정 건수 · 이번 주 비용 · 사진 1장 평균을 같이(att)
-- ============================================================

create table if not exists public.attend_photo_runs (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  class_name  text not null default '',
  lesson_date date,
  photos      smallint not null default 0,
  failed      smallint not null default 0,
  attend      smallint not null default 0,
  late        smallint not null default 0,
  absent      smallint not null default 0,
  unknown     smallint not null default 0,
  check_n     smallint not null default 0,
  extra       smallint not null default 0,
  in_tok      integer not null default 0,
  out_tok     integer not null default 0,
  cost        numeric not null default 0,
  ok          boolean not null default true,
  err         text not null default '',
  by_email    text not null default ''
);
create index if not exists attend_photo_runs_at on public.attend_photo_runs (at);
alter table public.attend_photo_runs enable row level security;
revoke all on public.attend_photo_runs from anon, authenticated;

/* 그 반 그날 명단(출석 체크 창과 같은 학생 — 그 반 재원 · 수강 시작 뒤 · 퇴원 전) */
create or replace function public.attend_photo_roster(p_class text, p_date date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('sid', s.id, 'name', s.name) order by s.name)
                     from public.students s
                    where not s.archived and btrim(s.class_name) = btrim(coalesce(p_class, ''))
                      and (s.start_on is null or s.start_on <= p_date + 6)
                      and (s.left_on is null or s.left_on >= p_date)), '[]'::jsonb);
end;
$$;
revoke all on function public.attend_photo_roster(text, date) from public, anon;
grant execute on function public.attend_photo_roster(text, date) to authenticated, service_role;

/* 판정 기록 한 줄(함수 attend-photo 가 직원 로그인으로) — 숫자만 */
create or replace function public.attend_photo_log(p_row jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int := 0;
  function_ok boolean := public.is_staff();
begin
  if not function_ok then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  insert into public.attend_photo_runs (class_name, lesson_date, photos, failed, attend, late, absent, unknown, check_n, extra, in_tok, out_tok, cost, ok, err, by_email)
  values (left(coalesce(p_row ->> 'class', ''), 60),
          case when coalesce(p_row ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p_row ->> 'date')::date end,
          least(20, greatest(0, coalesce((p_row ->> 'photos')::int, 0))), least(20, greatest(0, coalesce((p_row ->> 'failed')::int, 0))),
          least(500, greatest(0, coalesce((p_row ->> 'attend')::int, 0))), least(500, greatest(0, coalesce((p_row ->> 'late')::int, 0))),
          least(500, greatest(0, coalesce((p_row ->> 'absent')::int, 0))), least(500, greatest(0, coalesce((p_row ->> 'unknown')::int, 0))),
          least(500, greatest(0, coalesce((p_row ->> 'check')::int, 0))), least(500, greatest(0, coalesce((p_row ->> 'extra')::int, 0))),
          greatest(0, coalesce((p_row ->> 'in_tok')::int, 0)), greatest(0, coalesce((p_row ->> 'out_tok')::int, 0)),
          least(10, greatest(0, coalesce((p_row ->> 'cost')::numeric, 0))), coalesce((p_row ->> 'ok')::boolean, true),
          left(regexp_replace(coalesce(p_row ->> 'err', ''), '[^a-z0-9_]', '', 'gi'), 20), coalesce(auth.jwt() ->> 'email', ''));
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n = 1);
end;
$$;
revoke all on function public.attend_photo_log(jsonb) from public, anon;
grant execute on function public.attend_photo_log(jsonb) to authenticated, service_role;

/* 출석부 판정 비용 — 그 주(p_sat 앞 7일) 건수 · 사진 · 비용 · 사진 1장 평균(28일) */
create or replace function public._att_cost(p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'runs', (select count(*) from public.attend_photo_runs where at >= (p_sat - 6)::timestamp at time zone 'Asia/Seoul' and at < (p_sat + 1)::timestamp at time zone 'Asia/Seoul'),
    'photos', (select coalesce(sum(photos), 0) from public.attend_photo_runs where at >= (p_sat - 6)::timestamp at time zone 'Asia/Seoul' and at < (p_sat + 1)::timestamp at time zone 'Asia/Seoul'),
    'spent', (select round(coalesce(sum(cost), 0), 4) from public.attend_photo_runs where at >= (p_sat - 6)::timestamp at time zone 'Asia/Seoul' and at < (p_sat + 1)::timestamp at time zone 'Asia/Seoul'),
    'avg_photo', (select round(sum(cost) / nullif(sum(photos), 0), 5) from public.attend_photo_runs where at > now() - interval '28 days'));
$$;
revoke all on function public._att_cost(date) from public, anon, authenticated;

/* king_cost_week(200) 결과에 att 더함 */
do $$
declare src text; fix text;
begin
  select pg_get_functiondef('public.king_cost_week(date)'::regprocedure) into src;
  if position('_att_cost' in src) > 0 then return; end if;
  fix := replace(src, '''runs'', r);', '''runs'', r, ''att'', public._att_cost(p_sat));');
  if fix = src then raise exception 'king_cost_week 끝 줄을 찾지 못했습니다'; end if;
  execute fix;
end $$;

notify pgrst, 'reload schema';

/* ---------- 확인 — 모두 true ---------- */
select 1 as no, '판정 기록 표(이름 · 사진 칸 없음)' as what,
       exists (select 1 from information_schema.tables where table_name = 'attend_photo_runs')
       and not exists (select 1 from information_schema.columns where table_name = 'attend_photo_runs' and column_name in ('name', 'student_id', 'student_name', 'photo', 'image', 'read_text', 'url')) as ok
union all select 2, '명단 함수 손님 못 부름', not has_function_privilege('anon', 'public.attend_photo_roster(text, date)', 'execute')
union all select 3, 'AI 비용에 출석부', position('_att_cost' in pg_get_functiondef('public.king_cost_week(date)'::regprocedure)) > 0
union all select 4, '사진 보관 표 없음', not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name like 'attend%' and data_type = 'bytea');
