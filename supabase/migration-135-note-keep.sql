-- ============================================================
--  migration-135-note-keep.sql — 20261203b · 134 다음 · 여러 번 실행해도 안전 · 그다음 함수 app-sync 다시 배포
--  러닝노트 끊기 싫게 만들기 — 스위치 다섯 개(기본 꺼짐) · 오류 기록 · 빈 기록 하루 한 번 다시 받기
--
--  스위치 app_settings 'note_keep' = { level, start, keep, stale, exit }
--    level — 홈 레벨 카드 「레벨은 이렇게 올라요」 펼치기 (game.js 규칙 그대로 꺼내 보여 줌)
--    start — 이름 아래 「마라톤 시작 N일째 · 첫 기록 2026.11.3」 (앱 기록상 첫 제출일 · 이전 기록 포함)
--    keep  — 「지금까지 쌓은 것」 한 줄 · 오늘 내면 🔥N+1일 · 다음 레벨 · 다음 주간 배지까지 남은 양
--    stale — 학생 · 학부모 화면의 지문 목록에서 「기록 다시 받는 중」 글자를 숨김(날짜와 「제출 · 미제출」만)
--            + 함수 app-sync 가 하루 한 번 빈 기록(제목 · 숙제 수가 빈 온라인 학생)을 다시 받음 · 직원 [다시 받기]는 그대로
--    exit  — 학부모 링크는 맨 아래 나가기 줄을 숨김 · 학생 링크는 「이 기기에서 나가기」 한 줄(작은 글씨) · 기능은 그대로
--  러닝노트가 읽는 것: hub_note_flags() — 켜짐/꺼짐 다섯 개뿐(이름 · 번호 · 기록 없음)
--  오류 기록 note_keep_log — 날짜 · 종류 · 횟수 · 마지막 시각만 (이름 · 번호 · 학생 id 없음)
--  문자 · 알림톡: 이 SQL 은 아무것도 보내지 않는다
-- ============================================================

/* ---------- 1. 설정 (기본 모두 꺼짐) ---------- */
insert into public.app_settings (key, value)
values ('note_keep', jsonb_build_object('level', false, 'start', false, 'keep', false, 'stale', false, 'exit', false))
on conflict (key) do nothing;

create or replace function public._note_keep_conf()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'level', coalesce((v ->> 'level')::boolean, false),
    'start', coalesce((v ->> 'start')::boolean, false),
    'keep',  coalesce((v ->> 'keep')::boolean, false),
    'stale', coalesce((v ->> 'stale')::boolean, false),
    'exit',  coalesce((v ->> 'exit')::boolean, false))
  from (select coalesce((select value from public.app_settings where key = 'note_keep'), '{}'::jsonb) v) x;
$$;
revoke all on function public._note_keep_conf() from public, anon, authenticated;

/* 러닝노트(학생 · 학부모 · 미리보기)가 읽는 켜짐/꺼짐 — 다섯 개 참/거짓뿐 */
create or replace function public.hub_note_flags()
returns jsonb language sql stable security definer set search_path = public as $$
  select public._note_keep_conf();
$$;
revoke all on function public.hub_note_flags() from public;
grant execute on function public.hub_note_flags() to anon, authenticated;

/* ---------- 2. 오류 기록 ---------- */
create table if not exists public.note_keep_log (
  day     date not null,
  kind    text not null,
  n       integer not null default 0,
  last_at timestamptz not null default now(),
  primary key (day, kind)
);
alter table public.note_keep_log enable row level security;
revoke all on public.note_keep_log from anon, authenticated;

/* 종류 — 서버(app-sync): stale_run(하루 한 번 확인) · stale_due(다시 받을 학생 수) · stale_ok · stale_fail · stale_err · skip_off
          화면(러닝노트): ui_level · ui_start · ui_keep · ui_stale · ui_exit (그 칸을 그리다 오류 → 그 칸만 빼고 예전 화면) */
create or replace function public._note_keep_add(p_kind text, p_n integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.note_keep_log (day, kind, n, last_at) values ((now() at time zone 'Asia/Seoul')::date, p_kind, p_n, now())
  on conflict (day, kind) do update set n = least(public.note_keep_log.n + excluded.n, 1000000), last_at = now();
  delete from public.note_keep_log where day < (now() at time zone 'Asia/Seoul')::date - 60;
end;
$$;
revoke all on function public._note_keep_add(text, integer) from public, anon, authenticated;

create or replace function public.note_keep_note(p_kind text, p_n integer default 1)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('stale_run', 'stale_due', 'stale_ok', 'stale_fail', 'stale_err', 'skip_off') or coalesce(p_n, 0) <= 0 then return; end if;
  perform public._note_keep_add(p_kind, least(p_n, 10000));
end;
$$;
revoke all on function public.note_keep_note(text, integer) from public, anon, authenticated;
grant execute on function public.note_keep_note(text, integer) to service_role;

/* 러닝노트 화면 오류 — 종류만 · 한 번에 1 (누가 · 어느 학생인지는 남기지 않는다) */
create or replace function public.hub_note_err(p_kind text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('ui_level', 'ui_start', 'ui_keep', 'ui_stale', 'ui_exit') then return; end if;
  perform public._note_keep_add(p_kind, 1);
end;
$$;
revoke all on function public.hub_note_err(text) from public;
grant execute on function public.hub_note_err(text) to anon, authenticated;

/* ---------- 3. 빈 기록 (지문 목록 「기록 다시 받는 중」이 나오는 이유) ----------
   최근 62일(어제까지) 앱 날짜 칸 중 강 번호가 있는 날마다
     nohist — 그 강의 과제 기록이 하나도 없음
     notitle — 기록은 있는데 제목이 빔(예전에 받아 둔 기록)
     fewer  — 앱이 알려 준 그 강의 숙제 수(lectures.hwTotal)보다 기록이 적음
   이 셋은 다시 받으면 채워질 수 있다. 「그날 앱 날짜 칸 자체가 없음」(nocal)은 다시 받아도 그대로 — 화면 글자만 숨긴다 */
create or replace function public._note_stale_kinds(d jsonb, p_today date)
returns jsonb language sql stable set search_path = public as $$
  with cal as (
    select c ->> 'date' dt, c -> 'order' o
      from jsonb_array_elements(case when jsonb_typeof(d -> 'calendar') = 'array' then d -> 'calendar' else '[]'::jsonb end) c
     where c ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$' and (c ->> 'date')::date >= p_today - 62 and (c ->> 'date')::date < p_today
       and public._onum(c -> 'order') > 0
  ), hist as (
    select h -> 'order' o, coalesce(h ->> 'title', '') t
      from jsonb_array_elements(case when jsonb_typeof(d -> 'history') = 'array' then d -> 'history' else '[]'::jsonb end) h
  ), lec as (
    select l -> 'order' o, public._onum(l -> 'hwTotal') n
      from jsonb_array_elements(case when jsonb_typeof(d -> 'lectures') = 'array' then d -> 'lectures' else '[]'::jsonb end) l
  ), per as (
    select c.dt,
           (select count(*) from hist h where public._onum(h.o) = public._onum(c.o)) hn,
           (select count(*) from hist h where public._onum(h.o) = public._onum(c.o) and btrim(h.t) <> '') tn,
           coalesce((select max(l.n) from lec l where public._onum(l.o) = public._onum(c.o)), 0) ln
      from cal c
  )
  select jsonb_build_object(
    'nohist',  (select count(*) from per where hn = 0),
    'notitle', (select count(*) from per where hn > 0 and tn < hn),
    'fewer',   (select count(*) from per where hn > 0 and ln > hn));
$$;
revoke all on function public._note_stale_kinds(jsonb, date) from public, anon, authenticated;

/* 하루 한 번 다시 받은 학생 — 같은 학생을 같은 날 두 번 받지 않게 (학생 id · 날짜만) */
create table if not exists public.note_stale_try (
  student_id uuid primary key references public.students(id) on delete cascade,
  day        date not null
);
alter table public.note_stale_try enable row level security;
revoke all on public.note_stale_try from anon, authenticated;

/* 함수 app-sync(5분 자동 실행)가 부른다 — 스위치 stale 켜짐일 때만 · 온라인 학생 중 빈 기록(nohist · notitle · fewer)이 있고 오늘 아직 안 받은 학생
   app_sync_targets 와 같은 모양으로 돌려준다(그대로 runList) · 부르는 순간 「오늘 받음」으로 적는다(실패해도 내일 다시) */
create or replace function public.app_stale_due(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; out jsonb; n int;
begin
  if not coalesce((public._note_keep_conf() ->> 'stale')::boolean, false) then return '[]'::jsonb; end if;
  with cand as (
    select s.id, l.app_share_code share, l.app_user_id uid, s.start_on, (l.app_user_id is not null and l.app_fill_at is null) fill,
           public._note_stale_kinds(r.data, today) k
      from public.students s
      join public.student_links l on l.student_id = s.id and (l.app_share_code <> '' or l.app_user_id is not null)
      join public.app_records r on r.student_id = s.id and r.data is not null
     where not s.archived
       and coalesce(r.fail_reason, '') = ''
       and (exists (select 1 from public.classes c where c.name = s.class_name and c.kind = 'online')
         or exists (select 1 from public.class_members m join public.classes c on c.name = m.class_name where m.student_id = s.id and c.kind = 'online'))
       and not exists (select 1 from public.note_stale_try t where t.student_id = s.id and t.day = today)
  ), pick as (
    select * from cand where (k ->> 'nohist')::int + (k ->> 'notitle')::int + (k ->> 'fewer')::int > 0
     order by id limit greatest(1, least(coalesce(p_limit, 10), 30))
  ), mark as (
    insert into public.note_stale_try (student_id, day) select id, today from pick
    on conflict (student_id) do update set day = excluded.day
    returning 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'share', share, 'uid', uid, 'start', start_on, 'fill', fill, 'online', public._online_only(id))), '[]'::jsonb), count(*)
    into out, n from pick where (select count(*) from mark) >= 0;
  if n > 0 then perform public._note_keep_add('stale_due', n); end if;
  return out;
end;
$$;
revoke all on function public.app_stale_due(integer) from public, anon, authenticated;
grant execute on function public.app_stale_due(integer) to service_role;

/* ---------- 4. 코치룸 설정 (직원만) ---------- */
create or replace function public.note_keep_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return public._note_keep_conf() || jsonb_build_object(
    'tried_today', (select count(*) from public.note_stale_try where day = (now() at time zone 'Asia/Seoul')::date));
end;
$$;
revoke all on function public.note_keep_get() from public, anon;
grant execute on function public.note_keep_get() to authenticated;

create or replace function public.note_keep_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if not public.is_staff() then raise exception '직원만 바꿀 수 있습니다.'; end if;
  v := jsonb_build_object(
    'level', coalesce((p ->> 'level')::boolean, false),
    'start', coalesce((p ->> 'start')::boolean, false),
    'keep',  coalesce((p ->> 'keep')::boolean, false),
    'stale', coalesce((p ->> 'stale')::boolean, false),
    'exit',  coalesce((p ->> 'exit')::boolean, false));
  insert into public.app_settings (key, value, updated_at, updated_by) values ('note_keep', v, now(), who)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = who;
  return jsonb_build_object('ok', true) || v;
end;
$$;
revoke all on function public.note_keep_set(jsonb) from public, anon;
grant execute on function public.note_keep_set(jsonb) to authenticated;

create or replace function public.note_keep_log7()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('day', day, 'kind', kind, 'n', n, 'last', last_at) order by day desc, kind)
                     from public.note_keep_log where day >= (now() at time zone 'Asia/Seoul')::date - 6), '[]'::jsonb);
end;
$$;
revoke all on function public.note_keep_log7() from public, anon;
grant execute on function public.note_keep_log7() to authenticated;

/* ---------- 확인 표 ---------- */
select '1 설정 note_keep (기본 모두 꺼짐)' as what, coalesce((select value::text from public.app_settings where key = 'note_keep'), '없음') as ok
union all select '2 러닝노트 hub_note_flags · hub_note_err', (to_regprocedure('public.hub_note_flags()') is not null and to_regprocedure('public.hub_note_err(text)') is not null)::text
union all select '3 오류 기록 표 note_keep_log', (to_regclass('public.note_keep_log') is not null)::text
union all select '4 빈 기록 다시 받기 app_stale_due', (to_regprocedure('public.app_stale_due(integer)') is not null)::text
union all select '5 코치룸 note_keep_get · set · log7', (to_regprocedure('public.note_keep_get()') is not null and to_regprocedure('public.note_keep_set(jsonb)') is not null and to_regprocedure('public.note_keep_log7()') is not null)::text;
