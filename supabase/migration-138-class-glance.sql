-- ============================================================
--  migration-138-class-glance.sql — 20261203e · 137 다음 · 여러 번 실행해도 안전 · 그다음 함수 app-sync 다시 배포
--  C — 반 한눈에 · 제출률 일지 · 학생 한마디 · 홍보/시연 모드 — 스위치 네 개(기본 꺼짐) · 기록은 136 의 online_final_log
--
--  스위치 app_settings 'class_c' = { glance, daylog, notes, promo }
--    glance — 코치룸 반 화면 [📊 반 한눈에] (강사 · 조교만) · 숫자는 기존 계산 그대로(AppWeek · 반 현황 요약)
--    daylog — 매일 밤 12시 마감 직후(00:05) 반마다 그날 확정 숫자 한 줄 · 저장한 날은 다시 계산하지 않음
--    notes  — 💬 학생 한마디: app-sync 가 앱 허브 전용 통로(/api/hub/submission-notes · 리플릿 작업 뒤)로 제출별 학생 글을 받아 둠
--             코치룸 카드 · 「어제의 학생 한마디」 · 러닝노트 DAY 상세(그 학생 본인 · 학부모 링크만)
--    promo  — 📸 홍보 캡처(4:5 PNG · 이름 · 인원수 없이 퍼센트와 누적 숫자만) · 시연 모드(이름 「학생 A·B…」)
--  학생 · 학부모 화면 · 문자 · 알림톡에는 반 비교 · 순위가 나가지 않는다 (이 SQL 은 아무것도 보내지 않는다)
-- ============================================================

/* ---------- 1. 설정 ---------- */
insert into public.app_settings (key, value)
values ('class_c', jsonb_build_object('glance', false, 'daylog', false, 'notes', false, 'promo', false))
on conflict (key) do nothing;

create or replace function public._class_c_conf()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'glance', coalesce((v ->> 'glance')::boolean, false),
    'daylog', coalesce((v ->> 'daylog')::boolean, false),
    'notes',  coalesce((v ->> 'notes')::boolean, false),
    'promo',  coalesce((v ->> 'promo')::boolean, false))
  from (select coalesce((select value from public.app_settings where key = 'class_c'), '{}'::jsonb) v) x;
$$;
revoke all on function public._class_c_conf() from public, anon, authenticated;

/* 반 학생 — 반 카드 · 오늘 제출 분모와 같은 명단(124 의 _online_roster · 퇴원 빼고 · 같은 이름 겹침 정리) · 현강 · 온라인 공통 */
create or replace function public._class_now(p_class text)
returns setof uuid language sql stable security definer set search_path = public as $$
  select * from public._online_roster(p_class);
$$;
revoke all on function public._class_now(text) from public, anon, authenticated;

/* ---------- 2. 반 한눈에 — 학생마다 앱 기록(화면이 AppWeek 로 계산 · 새 계산식 없음) + 반 현황 요약 줄 ---------- */
create or replace function public.class_glance_data(p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb; meta jsonb := null; k public.classes;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  if not (public._class_c_conf() ->> 'glance')::boolean then return jsonb_build_object('off', true); end if;
  select * into k from public.classes where name = p_class;
  if to_regprocedure('public._online_class_meta(text)') is not null and k.kind = 'online' then execute 'select public._online_class_meta($1)' into meta using p_class; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.name, 'grade', coalesce(s.grade, ''), 'start_on', s.start_on, 'fetched', r.fetched_at,
           'data', jsonb_build_object(
             'calendar', coalesce(r.data -> 'calendar', '[]'::jsonb), 'lectures', coalesce(r.data -> 'lectures', '[]'::jsonb),
             'classes', coalesce(r.data -> 'classes', '[]'::jsonb), 'startOn', s.start_on,
             'history', coalesce((select jsonb_agg(h)
                                   from jsonb_array_elements(case when jsonb_typeof(r.data -> 'history') = 'array' then r.data -> 'history' else '[]'::jsonb end) h
                                  where coalesce(h ->> 'submittedAt', '') >= to_char(now() - interval '75 days', 'YYYY-MM-DD')), '[]'::jsonb)),
           'stat', case when x.student_id is null then null else jsonb_build_object('streak', x.streak, 'miss_run', x.miss_run, 'risk', x.risk, 'risk_sec', x.risk_sec,
                       'today', x.today_kind, 'secs', x.app_secs, 'calc_day', x.calc_day) end
         ) order by s.name), '[]'::jsonb)
    into out
    from public._class_now(p_class) c(id)
    join public.students s on s.id = c.id
    left join public.app_records r on r.student_id = s.id
    left join public.online_student_stats x on x.student_id = s.id;
  return jsonb_build_object('class', p_class, 'kind', coalesce(k.kind, ''), 'end_on', k.end_on, 'first_lesson', k.first_lesson, 'meta', meta, 'students', out, 'at', now());
end;
$$;
revoke all on function public.class_glance_data(text) from public, anon;
grant execute on function public.class_glance_data(text) to authenticated;

/* ---------- 3. 💬 학생 한마디 — 제출별 학생 글 (앱 허브 전용 통로 · 리플릿 작업 뒤) ---------- */
create table if not exists public.sub_notes (
  submission_id   bigint primary key,
  student_id      uuid not null references public.students(id) on delete cascade,
  app_class_id    text not null default '',
  lecture_item_id bigint,
  sub_at          timestamptz,
  sub_day         date,
  category        text not null default '',
  message         text not null default '',
  self_praise     text not null default '',
  improvement     text not null default '',
  quiz_answer     text not null default '',
  cat_results     jsonb,
  correct         integer,
  total           integer,
  mins            integer,
  secs            integer,
  wa              integer,
  tc              integer,
  has_fb          boolean not null default false,
  files           jsonb not null default '[]'::jsonb,
  is_q            boolean not null default false,
  q_set           boolean,
  fetched_at      timestamptz not null default now()
);
create index if not exists sub_notes_day_idx on public.sub_notes (sub_day, student_id);
alter table public.sub_notes enable row level security;
revoke all on public.sub_notes from anon, authenticated;

/* 숫자 칸 — 없으면 null 그대로(「채점 전」과 0점을 나누려고 · _onum 은 없으면 0) */
create or replace function public._nnum(v jsonb)
returns integer language sql immutable as $$
  select case when jsonb_typeof(v) = 'number' then round((v #>> '{}')::numeric)::int
              when jsonb_typeof(v) = 'string' and btrim(v #>> '{}') ~ '^-?\d{1,9}(\.\d+)?$' then round(btrim(v #>> '{}')::numeric)::int end;
$$;

/* 질문 글 — 물음표 · 「선생님」 「어떻게」 「추천」 「궁금」 (직원이 켜고 끔 q_set) */
create or replace function public._note_is_q(m text, im text)
returns boolean language sql immutable as $$
  select coalesce(m, '') ~ '[?？]|선생님|어떻게|추천|궁금' or coalesce(im, '') ~ '[?？]|선생님|어떻게|추천|궁금';
$$;

/* app-sync 가 부름 — 받을 학생(앱 userId 연결 · 스위치 notes 켜짐 · 한 시간에 한 번) */
create table if not exists public.sub_notes_try (
  student_id uuid primary key references public.students(id) on delete cascade,
  tried_at   timestamptz not null default now()
);
alter table public.sub_notes_try enable row level security;
revoke all on public.sub_notes_try from anon, authenticated;

create or replace function public.app_notes_due(p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  if not (public._class_c_conf() ->> 'notes')::boolean then return '[]'::jsonb; end if;
  with pick as (
    select s.id, l.app_user_id uid from public.students s join public.student_links l on l.student_id = s.id
     where not s.archived and l.app_user_id is not null
       and not exists (select 1 from public.sub_notes_try t where t.student_id = s.id and t.tried_at > now() - interval '1 hour')
     order by (select t.tried_at from public.sub_notes_try t where t.student_id = s.id) nulls first, s.id
     limit greatest(1, least(coalesce(p_limit, 50), 50))
  ), mark as (
    insert into public.sub_notes_try (student_id, tried_at) select id, now() from pick
    on conflict (student_id) do update set tried_at = excluded.tried_at returning 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'uid', uid)), '[]'::jsonb) into out from pick where (select count(*) from mark) >= 0;
  return out;
end;
$$;
revoke all on function public.app_notes_due(integer) from public, anon, authenticated;
grant execute on function public.app_notes_due(integer) to service_role;

/* 저장 — 앱 userId 로 허브 학생을 찾음(이름 · 번호는 저장 안 함) · 글은 2,000자까지 */
create or replace function public.app_notes_save(p_rows jsonb, p_origin text default '')
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; sid uuid; n int := 0; at timestamptz;
begin
  /* 앱 주소(https://… 만 · 열쇠 없음) — 코치룸 [앱에서 답변하기 ↗] 링크용 */
  if coalesce(p_origin, '') ~ '^https://[A-Za-z0-9.-]+(:\d+)?$' then
    insert into public.app_settings (key, value) values ('app_origin', to_jsonb(p_origin))
    on conflict (key) do update set value = excluded.value where public.app_settings.value is distinct from excluded.value;
  end if;
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) loop
    if coalesce(r ->> 'submissionId', '') !~ '^\d{1,15}$' or coalesce(r ->> 'userId', '') !~ '^\d{1,15}$' then continue; end if;
    select l.student_id into sid from public.student_links l join public.students s on s.id = l.student_id
     where l.app_user_id = (r ->> 'userId')::bigint and not s.archived order by s.id limit 1;
    if sid is null then continue; end if;
    at := case when coalesce(r ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}' then (r ->> 'submittedAt')::timestamptz end;
    insert into public.sub_notes as x (submission_id, student_id, app_class_id, lecture_item_id, sub_at, sub_day, category, message, self_praise, improvement, quiz_answer,
                                       cat_results, correct, total, mins, secs, wa, tc, has_fb, files, is_q, fetched_at)
    values ((r ->> 'submissionId')::bigint, sid, left(coalesce(r ->> 'classId', ''), 20),
            case when coalesce(r ->> 'lectureItemId', '') ~ '^\d{1,15}$' then (r ->> 'lectureItemId')::bigint end,
            at, (at at time zone 'Asia/Seoul')::date, left(coalesce(r ->> 'category', ''), 60),
            left(btrim(coalesce(r ->> 'message', '')), 2000), left(btrim(coalesce(r ->> 'selfPraise', '')), 2000), left(btrim(coalesce(r ->> 'improvement', '')), 2000),
            left(btrim(coalesce(r ->> 'quizAnswer', '')), 2000),
            case when jsonb_typeof(r -> 'categoryResults') = 'array' then r -> 'categoryResults'
                 when jsonb_typeof(r -> 'categoryResults') = 'string' and (r ->> 'categoryResults') ~ '^\s*\[' then (r ->> 'categoryResults')::jsonb end,
            public._nnum(r -> 'correctCount'), public._nnum(r -> 'correctTotal'), public._nnum(r -> 'solvingTimeMinutes'), public._nnum(r -> 'solvingTimeSeconds'),
            public._nnum(r -> 'wrongAnswerScore'), public._nnum(r -> 'textComprehensionScore'),
            coalesce((r ->> 'hasTeacherFeedback')::boolean, coalesce(r ->> 'teacherFeedback', '') <> ''),
            case when jsonb_typeof(r -> 'files') = 'array' then r -> 'files'
                 when jsonb_typeof(r -> 'files') = 'string' and (r ->> 'files') ~ '^\s*\[' then (r ->> 'files')::jsonb else '[]'::jsonb end,
            public._note_is_q(r ->> 'message', r ->> 'improvement'), now())
    on conflict (submission_id) do update set student_id = excluded.student_id, app_class_id = excluded.app_class_id, lecture_item_id = excluded.lecture_item_id,
      sub_at = excluded.sub_at, sub_day = excluded.sub_day, category = excluded.category, message = excluded.message, self_praise = excluded.self_praise,
      improvement = excluded.improvement, quiz_answer = excluded.quiz_answer, cat_results = excluded.cat_results, correct = excluded.correct, total = excluded.total,
      mins = excluded.mins, secs = excluded.secs, wa = excluded.wa, tc = excluded.tc, has_fb = excluded.has_fb, files = excluded.files, is_q = excluded.is_q, fetched_at = now();
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.app_notes_save(jsonb, text) from public, anon, authenticated;
grant execute on function public.app_notes_save(jsonb, text) to service_role;

/* 서버(app-sync) 기록 — 종류 · 수만 */
create or replace function public.class_c_note(p_kind text, p_n integer default 1)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('notes_run', 'notes_saved', 'notes_noapi', 'notes_err', 'notes_fail') or coalesce(p_n, 0) <= 0 then return; end if;
  perform public._online_final_add(p_kind, least(p_n, 100000));
end;
$$;
revoke all on function public.class_c_note(text, integer) from public, anon, authenticated;
grant execute on function public.class_c_note(text, integer) to service_role;

/* 코치룸 카드 — 그 반(또는 전체 반) 그 날 · 학생 이름 · 반은 직원 화면에만 */
create or replace function public.sub_notes_day(p_class text, p_day date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare rows jsonb; n_all int; n_sub int; n_w int;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  with who as (
    select s.id, s.name, coalesce(s.class_name, '') cls from public.students s
     where not s.archived and (coalesce(p_class, '') = '' or s.id in (select public._class_now(p_class)))
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', n.submission_id, 'sid', w.id, 'name', w.name, 'class', case when coalesce(p_class, '') = '' then w.cls else p_class end,
           'at', n.sub_at, 'cat', n.category, 'msg', n.message, 'sp', n.self_praise, 'im', n.improvement, 'qa', n.quiz_answer, 'cr', n.cat_results,
           'correct', n.correct, 'total', n.total, 'mins', n.mins, 'secs', n.secs, 'wa', n.wa, 'tc', n.tc, 'fb', n.has_fb, 'files', n.files,
           'q', coalesce(n.q_set, n.is_q), 'item', n.lecture_item_id, 'app_class', n.app_class_id) order by n.sub_at), '[]'::jsonb),
         count(distinct w.id) filter (where n.message <> '' or n.self_praise <> '' or n.improvement <> ''),
         count(distinct w.id)
    into rows, n_w, n_sub
    from public.sub_notes n join who w on w.id = n.student_id where n.sub_day = p_day;
  select count(*) into n_all from public.students s where not s.archived and (coalesce(p_class, '') = '' or s.id in (select public._class_now(p_class)));
  return jsonb_build_object('day', p_day, 'cards', rows, 'wrote', n_w, 'submitted', n_sub, 'n', n_all, 'on', (public._class_c_conf() ->> 'notes')::boolean,
                            'app', coalesce((select value #>> '{}' from public.app_settings where key = 'app_origin'), ''),
                            'ever', exists (select 1 from public.sub_notes));
end;
$$;
revoke all on function public.sub_notes_day(text, date) from public, anon;
grant execute on function public.sub_notes_day(text, date) to authenticated;

/* 질문 표시 켜고 끄기 (원장 · 조교) */
create or replace function public.sub_note_q_set(p_id bigint, p_q boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 바꿀 수 있습니다.'; end if;
  update public.sub_notes set q_set = p_q where submission_id = p_id;
  return jsonb_build_object('ok', found);
end;
$$;
revoke all on function public.sub_note_q_set(bigint, boolean) from public, anon;
grant execute on function public.sub_note_q_set(bigint, boolean) to authenticated;

/* 날짜별 글 참여율 (글 쓴 학생 ÷ 그날 낸 학생) — 막대 */
create or replace function public.sub_notes_days(p_class text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('d', d, 'wrote', w, 'sub', s) order by d) from (
    select n.sub_day d, count(distinct n.student_id) filter (where n.message <> '' or n.self_praise <> '' or n.improvement <> '') w, count(distinct n.student_id) s
      from public.sub_notes n
     where n.sub_day between p_from and least(p_to, p_from + 62)
       and (coalesce(p_class, '') = '' or n.student_id in (select public._class_now(p_class)))
     group by 1) q), '[]'::jsonb);
end;
$$;
revoke all on function public.sub_notes_days(text, date, date) from public, anon;
grant execute on function public.sub_notes_days(text, date, date) to authenticated;

/* 「어제의 학생 한마디」 — 반마다 글 참여율 · 질문 · 답변 안 한 질문 (화면 안에서만 · 보내지 않음) */
create or replace function public.sub_notes_yday()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare y date := (now() at time zone 'Asia/Seoul')::date - 1;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  if not (public._class_c_conf() ->> 'notes')::boolean then return jsonb_build_object('off', true); end if;
  return jsonb_build_object('day', y, 'classes', coalesce((select jsonb_agg(x order by x ->> 'class') from (
    select jsonb_build_object('class', k.name,
             'n', (select count(*) from public._class_now(k.name)),
             'sub', count(distinct n.student_id),
             'wrote', count(distinct n.student_id) filter (where n.message <> '' or n.self_praise <> '' or n.improvement <> ''),
             'q', count(*) filter (where coalesce(n.q_set, n.is_q)),
             'q_open', count(*) filter (where coalesce(n.q_set, n.is_q) and not n.has_fb)) x
      from public.classes k
      join public.sub_notes n on n.sub_day = y and n.student_id in (select public._class_now(k.name))
     where not k.archived
     group by k.name) q), '[]'::jsonb));
end;
$$;
revoke all on function public.sub_notes_yday() from public, anon;
grant execute on function public.sub_notes_yday() to authenticated;

/* 러닝노트 DAY 상세 — 그 학생 링크로만 · 그 학생 본인 글만 (다른 학생 글 · 질문 표시 · 반 없음) */
create or replace function public.hub_sub_notes(p_code text, p_day date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  if not (public._class_c_conf() ->> 'notes')::boolean then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('at', n.sub_at, 'cat', n.category, 'msg', n.message, 'sp', n.self_praise, 'im', n.improvement, 'qa', n.quiz_answer,
           'cr', n.cat_results, 'correct', n.correct, 'total', n.total, 'mins', n.mins, 'secs', n.secs, 'wa', n.wa, 'tc', n.tc) order by n.sub_at)
    from public.sub_notes n where n.student_id = s.id and n.sub_day = p_day), '[]'::jsonb);
end;
$$;
revoke all on function public.hub_sub_notes(text, date) from public;
grant execute on function public.hub_sub_notes(text, date) to anon, authenticated;

/* ---------- 4. 📈 제출률 일지 — 그날 확정본 (다시 계산하지 않음) ---------- */
create table if not exists public.class_day_log (
  class_name text not null,
  day        date not null,
  n          integer not null default 0,
  done       integer not null default 0,
  ontime     integer not null default 0,
  late       integer not null default 0,
  miss       integer not null default 0,
  vid_n      integer not null default 0,
  vid_done   integer not null default 0,
  rate       integer,
  note_sub   integer not null default 0,
  note_w     integer not null default 0,
  late_made  boolean not null default false,
  made_at    timestamptz not null default now(),
  primary key (class_name, day)
);
alter table public.class_day_log enable row level security;
revoke all on public.class_day_log from anon, authenticated;

/* 그날 숫자 — 앱 날짜 칸(강 번호가 있는 날 = 그날 과제) 그대로 · 정시 · 늦게 · 영상(그 강 영상을 다 열어 봄) · 학생 글 */
create or replace function public._class_day_calc(p_class text, p_day date)
returns jsonb language sql stable security definer set search_path = public as $$
  with st as (
    select r.student_id, r.data from public._class_now(p_class) c(id) join public.app_records r on r.student_id = c.id where r.data is not null
  ), cal as (
    select st.student_id, st.data, (select v from jsonb_array_elements(case when jsonb_typeof(st.data -> 'calendar') = 'array' then st.data -> 'calendar' else '[]'::jsonb end) v
                                     where v ->> 'date' = to_char(p_day, 'YYYY-MM-DD') and public._onum(v -> 'order') > 0 limit 1) c
      from st
  ), d as (
    select cal.student_id, cal.c ->> 'status' s,
           (select l from jsonb_array_elements(case when jsonb_typeof(cal.data -> 'lectures') = 'array' then cal.data -> 'lectures' else '[]'::jsonb end) l
             where public._onum(l -> 'order') = public._onum(cal.c -> 'order') limit 1) l
      from cal where cal.c is not null
  )
  select jsonb_build_object(
    'n', count(*), 'done', count(*) filter (where s in ('onTime', 'late')), 'ontime', count(*) filter (where s = 'onTime'), 'late', count(*) filter (where s = 'late'),
    'miss', count(*) filter (where s is null or s not in ('onTime', 'late', 'exempt')),
    'vid_n', count(*) filter (where public._onum(l -> 'videosTotal') > 0),
    'vid_done', count(*) filter (where public._onum(l -> 'videosTotal') > 0 and public._onum(l -> 'videosDone') >= public._onum(l -> 'videosTotal')),
    'note_sub', (select count(distinct n.student_id) from public.sub_notes n where n.sub_day = p_day and n.student_id in (select public._class_now(p_class))),
    'note_w', (select count(distinct n.student_id) from public.sub_notes n where n.sub_day = p_day and n.student_id in (select public._class_now(p_class))
                 and (n.message <> '' or n.self_praise <> '' or n.improvement <> '')))
  from d;
$$;
revoke all on function public._class_day_calc(text, date) from public, anon, authenticated;

/* 하루치 저장 — 이미 있으면 그대로 */
create or replace function public._class_day_make(p_day date, p_late boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare k record; v jsonb; n int := 0;
begin
  for k in select name from public.classes where not archived loop
    begin
      if exists (select 1 from public.class_day_log where class_name = k.name and day = p_day) then continue; end if;
      v := public._class_day_calc(k.name, p_day);
      if coalesce((v ->> 'n')::int, 0) = 0 then continue; end if;
      insert into public.class_day_log (class_name, day, n, done, ontime, late, miss, vid_n, vid_done, rate, note_sub, note_w, late_made)
      values (k.name, p_day, (v ->> 'n')::int, (v ->> 'done')::int, (v ->> 'ontime')::int, (v ->> 'late')::int, (v ->> 'miss')::int,
              (v ->> 'vid_n')::int, (v ->> 'vid_done')::int, round((v ->> 'done')::numeric * 100 / (v ->> 'n')::int), (v ->> 'note_sub')::int, (v ->> 'note_w')::int, p_late)
      on conflict (class_name, day) do nothing;
      n := n + 1;
    exception when others then perform public._online_final_add('daylog_err', 1);
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public._class_day_make(date, boolean) from public, anon, authenticated;

/* 매일 00:05(KST) — 어제 하루 확정 (스위치 daylog) */
create or replace function public.class_day_log_auto()
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (public._class_c_conf() ->> 'daylog')::boolean then return 0; end if;
  n := public._class_day_make((now() at time zone 'Asia/Seoul')::date - 1, false);
  if n > 0 then perform public._online_final_add('daylog_made', n); end if;
  return n;
end;
$$;
revoke all on function public.class_day_log_auto() from public, anon, authenticated;

do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'class-day-log') then perform cron.unschedule('class-day-log'); end if;
    perform cron.schedule('class-day-log', '5 15 * * *', 'select public.class_day_log_auto()');
  end if;
end;
$$;

create or replace function public.class_day_log_get(p_class text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) - 'class_name' order by x.day) from public.class_day_log x
                    where (coalesce(p_class, '') = '' or x.class_name = p_class) and x.day between p_from and least(p_to, p_from + 400)), '[]'::jsonb);
end;
$$;
revoke all on function public.class_day_log_get(text, date, date) from public, anon;
grant execute on function public.class_day_log_get(text, date, date) to authenticated;

/* ---------- 5. 설정 (직원만) ---------- */
create or replace function public.class_c_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return public._class_c_conf() || jsonb_build_object('notes_n', (select count(*) from public.sub_notes), 'log_days', (select count(distinct day) from public.class_day_log));
end;
$$;
revoke all on function public.class_c_get() from public, anon;
grant execute on function public.class_c_get() to authenticated;

/* 저장 — daylog 를 처음 켜면 지난 30일을 한 번 채움(「늦게 만든 일지」 표시) */
create or replace function public.class_c_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; who text := coalesce(auth.jwt() ->> 'email', ''); was boolean; i int; t date := (now() at time zone 'Asia/Seoul')::date; n int := 0;
begin
  if not public.is_staff() then raise exception '직원만 바꿀 수 있습니다.'; end if;
  was := (public._class_c_conf() ->> 'daylog')::boolean;
  v := jsonb_build_object('glance', coalesce((p ->> 'glance')::boolean, false), 'daylog', coalesce((p ->> 'daylog')::boolean, false),
                          'notes', coalesce((p ->> 'notes')::boolean, false), 'promo', coalesce((p ->> 'promo')::boolean, false));
  insert into public.app_settings (key, value, updated_at, updated_by) values ('class_c', v, now(), who)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = who;
  if (v ->> 'daylog')::boolean and not was and not exists (select 1 from public.class_day_log) then
    for i in reverse 30..1 loop n := n + public._class_day_make(t - i, true); end loop;
    if n > 0 then perform public._online_final_add('daylog_fill', n); end if;
  end if;
  return jsonb_build_object('ok', true, 'filled', n) || v;
end;
$$;
revoke all on function public.class_c_set(jsonb) from public, anon;
grant execute on function public.class_c_set(jsonb) to authenticated;

/* 화면 오류 — 종류만 */
create or replace function public.class_c_err(p_kind text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then return; end if;
  if p_kind not in ('ui_glance', 'ui_daylog', 'ui_notes', 'ui_promo', 'ui_demo', 'ui_png') then return; end if;
  perform public._online_final_add(p_kind, 1);
end;
$$;
revoke all on function public.class_c_err(text) from public, anon;
grant execute on function public.class_c_err(text) to authenticated;

/* ---------- 확인 표 ---------- */
select '1 설정 class_c (기본 모두 꺼짐)' as what, coalesce((select value::text from public.app_settings where key = 'class_c'), '없음') as ok
union all select '2 136 이 먼저 있음(online_final_log)', (to_regclass('public.online_final_log') is not null)::text
union all select '3 학생 한마디 · 일지 표', (to_regclass('public.sub_notes') is not null and to_regclass('public.class_day_log') is not null)::text
union all select '4 학생 글 표는 직원 · 학생이 직접 못 읽음', (not has_table_privilege('anon', 'public.sub_notes', 'select') and not has_table_privilege('authenticated', 'public.sub_notes', 'select'))::text
union all select '5 함수 — 반 한눈에 · 카드 · 어제 · 일지 · 러닝노트 본인 글', (to_regprocedure('public.class_glance_data(text)') is not null and to_regprocedure('public.sub_notes_day(text,date)') is not null
  and to_regprocedure('public.sub_notes_yday()') is not null and to_regprocedure('public.class_day_log_get(text,date,date)') is not null and to_regprocedure('public.hub_sub_notes(text,date)') is not null)::text;
