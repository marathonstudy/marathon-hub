-- ============================================================
--  마라톤 코치룸 — 러닝노트 자동 점검 (migration-149-note-check.sql · 20261207b)
--
--  실행 방법
--    148 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run.
--  여러 번 실행해도 안전하다. 학생 · 앱 기록 · 반은 바꾸지 않는다(점검 결과 표만 새로 만든다). 문자 · 알림톡 없음 · AI 없음 · 앱 호출 없음.
--
--  무엇을 — 학생마다 러닝노트 화면끼리 숫자 · 상태가 어긋나는지(assets/note-check.js · note-stats.js 같은 함수로) 매일 확인
--  언제 — ① 매일 밤 00:40(한국 시간 · 명단 맞추기 다음) 함수 note-check  ② 코치룸 「온라인 반 가져오기」 직후  ③ 코치룸 「러닝노트 점검 돌리기」 버튼
--  기록 — 경고가 있는 학생만(학생 id · 항목 코드 · 숫자) · 이름 · 전화 · 글 · 사진은 남기지 않음 · 코치룸에서만 봄(직원)
--         마지막 점검 요약(몇 명 봤는지 · 경고 수)은 app_settings 'note_check_last' 한 줄(덮어씀)
--         연속 일수 하루 전 값(하루 만에 크게 줄었는지 보려고) — note_check_streak 학생마다 한 줄(덮어씀)
--  밤 점검은 함수 note-check(supabase/functions/note-check/index.ts)를 배포해야 돈다 — 배포 전에는 ② ③ 만
--  되돌리기: select cron.unschedule('note-check-night'); drop table public.note_check_warns, public.note_check_runs, public.note_check_streak;
-- ============================================================

create table if not exists public.note_check_runs (
  id     bigserial primary key,
  at     timestamptz not null default now(),
  trig   text not null check (trig in ('night', 'import', 'button')),
  n      integer not null default 0,
  warn   integer not null default 0,
  counts jsonb not null default '{}'::jsonb,
  ms     integer,
  ver    text
);
create table if not exists public.note_check_warns (
  run_id     bigint not null references public.note_check_runs(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  codes      text[] not null,
  info       jsonb not null default '{}'::jsonb,
  primary key (run_id, student_id)
);
create table if not exists public.note_check_streak (
  student_id uuid primary key references public.students(id) on delete cascade,
  day        date not null,
  streak     integer not null
);
alter table public.note_check_runs enable row level security;
alter table public.note_check_warns enable row level security;
alter table public.note_check_streak enable row level security;
revoke all on public.note_check_runs, public.note_check_warns, public.note_check_streak from anon, authenticated;

/* 그 학생 지금 달 온라인 반(앱 반 번호 있는 반)의 앱 명단 토큰 */
create or replace function public._note_check_tok(p_sid uuid, p_uid bigint, p_m integer)
returns table (token text) language sql stable security definer set search_path = public as $$
  select a.token from public.students s
    join public.classes c on c.kind = 'online' and not coalesce(c.archived, false) and c.app_class_id is not null
                         and (c.name = s.class_name or exists (select 1 from public.class_members mm where mm.student_id = s.id and mm.class_name = c.name))
                         and coalesce(substring(c.name from '(?:^|[^0-9])([0-9]{1,2})\s*월')::int, p_m) = p_m
    join public.app_roster_share a on a.app_class_id = c.app_class_id and a.uid = p_uid
   where s.id = p_sid;
$$;
revoke all on function public._note_check_tok(uuid, bigint, integer) from public, anon, authenticated;

/* 점검할 학생 — 지금 온라인 반 학생 · 앱 기록이 있는 학생만 · 학생 id 순서로 p_after 다음 p_limit 명
   한 줄 { id, data, old, prev{day,streak}, srv{day,streak}, share, cls[지금 달 온라인 반 이름] } — 이름 · 전화는 넣지 않는다 */
create or replace function public._note_check_targets(p_after uuid, p_limit integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; m int := extract(month from (now() at time zone 'Asia/Seoul'))::int;
begin
  return coalesce((
    select jsonb_agg(j order by sid) from (
      select s.id as sid, jsonb_build_object(
        'id', s.id, 'data', r.data, 'old', case when jsonb_typeof(r.old) = 'object' then r.old end,
        'prev', (select jsonb_build_object('day', k.day, 'streak', k.streak) from public.note_check_streak k where k.student_id = s.id),
        'srv', (select jsonb_build_object('day', x.calc_day, 'streak', x.streak_me) from public.online_student_stats x where x.student_id = s.id),
        'cls', coalesce((select jsonb_agg(c.name order by c.name) from public.classes c
                          where c.kind = 'online' and not coalesce(c.archived, false)
                            and (c.name = s.class_name or exists (select 1 from public.class_members mm where mm.student_id = s.id and mm.class_name = c.name))
                            and coalesce(substring(c.name from '(?:^|[^0-9])([0-9]{1,2})\s*월')::int, m) = m), '[]'::jsonb),
        'share', (
          /* 공유 토큰 — 비었으면 false · 지금 달 반의 앱 명단 토큰(app_roster_share · 142)을 받아 두었으면 그중 하나와 같아야 true · 받아 둔 것이 없으면 있기만 하면 true */
          select case
            when coalesce(l.app_share_code, '') = '' then false
            when l.app_user_id is null or not exists (select 1 from public._note_check_tok(s.id, l.app_user_id, m)) then true
            else exists (select 1 from public._note_check_tok(s.id, l.app_user_id, m) k where k.token = l.app_share_code)
          end from public.student_links l where l.student_id = s.id)
      ) as j
        from public.students s join public.app_records r on r.student_id = s.id
       where not s.archived and r.data is not null and public._is_online_student(s.id)
         and (p_after is null or s.id > p_after)
       order by s.id
       limit greatest(1, least(coalesce(p_limit, 30), 60))
    ) z), '[]'::jsonb);
end;
$$;
revoke all on function public._note_check_targets(uuid, integer) from public, anon, authenticated;

/* 결과 저장 — p_sum { n, counts{code: 명}, ms, ver } · p_rows [{ id, codes[], info{} }](경고 있는 학생만) · p_streaks [{ id, streak }](오늘 연속 · 다음 날 비교용)
   경고가 없으면 점검 기록(runs · warns)은 남기지 않고 마지막 요약 한 줄만 · 30일 지난 기록은 지움 */
create or replace function public._note_check_save(p_trig text, p_sum jsonb, p_rows jsonb, p_streaks jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid bigint; nw int := 0; t date := (now() at time zone 'Asia/Seoul')::date; e jsonb;
begin
  if p_trig not in ('night', 'import', 'button') then return jsonb_build_object('ok', false, 'reason', 'trig'); end if;
  nw := coalesce(jsonb_array_length(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end), 0);
  if nw > 0 then
    insert into public.note_check_runs (trig, n, warn, counts, ms, ver)
    values (p_trig, coalesce((p_sum ->> 'n')::int, 0), nw, coalesce(p_sum -> 'counts', '{}'::jsonb), (p_sum ->> 'ms')::int, left(coalesce(p_sum ->> 'ver', ''), 20))
    returning id into rid;
    for e in select * from jsonb_array_elements(p_rows) limit 2000 loop
      if coalesce(e ->> 'id', '') !~ '^[0-9a-f-]{36}$' or not exists (select 1 from public.students where id = (e ->> 'id')::uuid) then continue; end if;
      insert into public.note_check_warns (run_id, student_id, codes, info)
      values (rid, (e ->> 'id')::uuid,
              array(select left(x, 12) from jsonb_array_elements_text(case when jsonb_typeof(e -> 'codes') = 'array' then e -> 'codes' else '[]'::jsonb end) x limit 20),
              case when jsonb_typeof(e -> 'info') = 'object' and length((e -> 'info')::text) < 2000 then e -> 'info' else '{}'::jsonb end)
      on conflict do nothing;
    end loop;
  end if;
  for e in select * from jsonb_array_elements(case when jsonb_typeof(p_streaks) = 'array' then p_streaks else '[]'::jsonb end) limit 5000 loop
    if coalesce(e ->> 'id', '') !~ '^[0-9a-f-]{36}$' or coalesce(e ->> 'streak', '') !~ '^\d{1,4}$' then continue; end if;
    if not exists (select 1 from public.students where id = (e ->> 'id')::uuid) then continue; end if;
    /* 하루 전 값을 남긴다 — 같은 날 여러 번 돌면 처음 값(그날 아침 기준) 그대로 */
    insert into public.note_check_streak (student_id, day, streak) values ((e ->> 'id')::uuid, t, (e ->> 'streak')::int)
    on conflict (student_id) do update set day = excluded.day, streak = excluded.streak where public.note_check_streak.day < excluded.day;
  end loop;
  insert into public.app_settings (key, value)
  values ('note_check_last', jsonb_build_object('at', now(), 'trig', p_trig, 'n', coalesce((p_sum ->> 'n')::int, 0), 'warn', nw,
                                                'counts', coalesce(p_sum -> 'counts', '{}'::jsonb), 'ms', (p_sum ->> 'ms')::int, 'run', rid, 'err', left(coalesce(p_sum ->> 'err', ''), 60)))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  delete from public.note_check_runs where at < now() - interval '30 days';
  return jsonb_build_object('ok', true, 'run', rid, 'warn', nw);
end;
$$;
revoke all on function public._note_check_save(text, jsonb, jsonb, jsonb) from public, anon, authenticated;

/* 서버(함수 note-check · 밤) */
create or replace function public.note_check_targets(p_after uuid default null, p_limit integer default 30)
returns jsonb language sql stable security definer set search_path = public as $$ select public._note_check_targets(p_after, p_limit); $$;
create or replace function public.note_check_save(p_trig text, p_sum jsonb, p_rows jsonb, p_streaks jsonb)
returns jsonb language sql security definer set search_path = public as $$ select public._note_check_save(p_trig, p_sum, p_rows, p_streaks); $$;
revoke all on function public.note_check_targets(uuid, integer) from public, anon, authenticated;
revoke all on function public.note_check_save(text, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.note_check_targets(uuid, integer) to service_role;
grant execute on function public.note_check_save(text, jsonb, jsonb, jsonb) to service_role;

/* 코치룸(직원) — 버튼 · 가져오기 직후 */
create or replace function public.note_check_targets_staff(p_after uuid default null, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return public._note_check_targets(p_after, p_limit);
end;
$$;
create or replace function public.note_check_save_staff(p_trig text, p_sum jsonb, p_rows jsonb, p_streaks jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  if p_trig not in ('import', 'button') then return jsonb_build_object('ok', false, 'reason', 'trig'); end if;
  return public._note_check_save(p_trig, p_sum, p_rows, p_streaks);
end;
$$;
/* 코치룸에서 보기 — 마지막 요약 + 가장 최근 경고 기록(학생 이름은 화면에만) */
create or replace function public.note_check_view_staff()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare last jsonb; rid bigint;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select value into last from public.app_settings where key = 'note_check_last';
  select id into rid from public.note_check_runs order by at desc limit 1;
  return jsonb_build_object('last', last,
    'run', (select jsonb_build_object('id', r.id, 'at', r.at, 'trig', r.trig, 'n', r.n, 'warn', r.warn, 'counts', r.counts) from public.note_check_runs r where r.id = rid),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', w.student_id, 'name', s.name, 'cls', s.class_name, 'codes', w.codes, 'info', w.info) order by s.name)
                        from public.note_check_warns w join public.students s on s.id = w.student_id where w.run_id = rid), '[]'::jsonb));
end;
$$;
revoke all on function public.note_check_targets_staff(uuid, integer) from public, anon;
revoke all on function public.note_check_save_staff(text, jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.note_check_view_staff() from public, anon;
grant execute on function public.note_check_targets_staff(uuid, integer) to authenticated;
grant execute on function public.note_check_save_staff(text, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.note_check_view_staff() to authenticated;

/* ① 매일 밤 00:40(한국 시간 · UTC 15:40) — 명단 맞추기(자정 첫 5분 자동 실행) 다음 · 함수 note-check 를 배포해야 돈다 */
do $$
begin
  if exists (select 1 from cron.job where jobname = 'note-check-night') then perform cron.unschedule('note-check-night'); end if;
end;
$$;
select cron.schedule('note-check-night', '40 15 * * *', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/note-check',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"night"}'::jsonb,
    timeout_milliseconds := 90000
  );
$job$);

/* ---------- 확인 — 모두 true ---------- */
select '1 표 3개' as what, (to_regclass('public.note_check_runs') is not null and to_regclass('public.note_check_warns') is not null and to_regclass('public.note_check_streak') is not null)::text as ok
union all select '2 직원 함수', (to_regprocedure('public.note_check_targets_staff(uuid,integer)') is not null and to_regprocedure('public.note_check_view_staff()') is not null)::text
union all select '3 밤 예약', (exists (select 1 from cron.job where jobname = 'note-check-night' and schedule = '40 15 * * *'))::text
union all select '4 점검 대상(온라인 · 앱 기록 있는 학생 수 · 숫자만)', (select count(*) from public.students s join public.app_records r on r.student_id = s.id where not s.archived and r.data is not null and public._is_online_student(s.id))::text;
