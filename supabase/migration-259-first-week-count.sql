-- ============================================================
--  migration-259 — 첫 주 셈 시작일 · 첫 과제일 · 첫 수업 복습테스트 (20261229n)
--
--  실행: 258 다음에 Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다.
--    맨 아래 확인 줄이 모두 true 면 된다(학생 이름 · 번호는 나오지 않음). 함수 배포는 없다.
--
--  1) 과제일 · 셈 시작일 — 규칙 한 곳(반 이름을 보지 않음 · 러닝노트 · 코치룸 AppWeek.hwDayOf · countFrom 과 같은 판단)
--     _cls_hw_day(반, 날): 규칙이 켜진 반(대전 — 수업 다음 날부터 5일)은 수업 요일 · 수업 전날 빼고 / 반 과제 요일을 정했으면 그 요일 / 아니면 월 ~ 금
--     _cls_cnt_from(반, 날): 그 날이 그 반 수업 요일이면서 과제일이면(화요일 밤 줌 수업 · 월 ~ 금 과제) 다음 날 · 아니면 그 날
--     _cnt_start(학생): 개강 기준일(_hub_open_day · 학생 시작일 · 첫 수업일 중 늦은 날)이 밀리면 그 다음 날 · 아니면 학생 시작일 그대로
--       → 대전(월 수업 · 화 ~ 토) · 목동 · 여의도(토 수업) · 반포(일 수업)는 수업일이 과제일이 아니라 지금 값 그대로
--  2) 「첫 수업 레포트예요 · 과제는 X부터」의 X = 셈 시작일부터 첫 과제일(반 과제 요일) — 현강 묶음의 「과제 시작 요일」(hg_members.task_dow)은
--     자료 · 공지 경고(_hg_task_warn)에만 쓴다 · hub_open · staff_hub_open 에 count(셈 시작일)도 실음
--  3) 셈 시작일을 보내는 목록 — 과제 알림 · 주간 노트(_hws_students) · 수업 전 알림(pre_remind_due) · 월간 루틴 우수자(award_due) · 반 한눈에(class_glance_data)
--     의 startOn 을 _cnt_start 로(다른 반은 같은 값) · 학생 시작일(students.start_on) 자체는 그대로(레포트 대상 · 신입 표시)
--  4) 복습테스트 「미응시 · 결석」 — 결석 기본값(review_default_absent · 작성 화면을 열 때)이 안 본 시험 · 출석한 학생에게도 「결석」을 넣던 것
--     _rv_held(시험): 그 반에서 한 명이라도 낸 시험 = 본 시험 · 아무도 안 냈으면 아직 안 본 시험(줌 반 첫 수업처럼)
--       (반 첫 수업일 · 학생 시작일로 가르지 않음 — 네 현강 반은 겨울 첫 수업(12/26 ~ 12/28)에도 복습테스트를 봄 · 새 학생도 그날 볼 수 있음)
--     · 결석 기본값: 안 본 시험 · 그 주 출결이 출석 · 지각인 학생은 넣지 않음(출석했는데 안 냈으면 「미응시」) · 누가 내면 다음에 열 때 들어감(예전 그대로)
--     · 레포트 미응시 줄(review_week_scores 의 missing): 안 본 시험은 없음 · 코치룸 「안 낸 시험」 목록 · 학생 입력 칸은 그대로(점수를 넣으면 본 시험이 됨)
--     · 출결을 출석 · 지각으로 넣으면 그 주 「결석」 기본값(auto)만 풂(직접 고른 값 · 낸 점수는 그대로) — 기록 review_auto_undo
--     · 지금 있는 것: 최근 2주 안 본 시험(아무도 안 냄)에 들어간 「결석」 기본값(auto)만 풂(기록 review_auto_undo · why 'unheld') — 본 시험의 결석생 · 보강 · 직접 고른 미응시는 그대로
--     · 공개된 레포트는 공개 순간 내용 그대로 — 다시 공개해야 줄이 빠진다
--
--  되돌리기: 화면은 git revert. DB 는 244 의 _hub_task_from · _hub_open_of, 257 의 _hws_students · pre_remind_due, 256 의 award_due,
--    138 의 class_glance_data, 048 의 review_default_absent · 030 의 review_week_scores 를 다시 실행하고
--    drop trigger entries_zrv_attend on public.entries; 풀린 기본값은
--    insert into public.review_absences (test_id, student_id, class_name, reason, memo, set_by, set_at, auto)
--      select test_id, student_id, class_name, reason, '', '기본값', coalesce(set_at, now()), true from public.review_auto_undo on conflict do nothing;
-- ============================================================


-- ------------------------------------------------------------
--  1. 과제일 · 셈 시작일 (규칙 한 곳)
-- ------------------------------------------------------------
create or replace function public._cls_hw_dayof(p_dow smallint, p_hw smallint[], p_day date)
returns boolean language sql immutable set search_path = public as $$
  select case when p_day is null then null
              when public._cls_hw_rule(p_dow, p_hw) is not null
                then extract(dow from p_day)::int not in (public._cls_hw_rule(p_dow, p_hw), (public._cls_hw_rule(p_dow, p_hw) + 6) % 7)
              when public._cls_hw_key(p_hw) <> '' then extract(dow from p_day)::smallint = any(p_hw)
              else extract(dow from p_day)::int between 1 and 5 end;
$$;
revoke all on function public._cls_hw_dayof(smallint, smallint[], date) from public, anon, authenticated;

create or replace function public._cls_hw_day(p_class text, p_day date)
returns boolean language sql stable security definer set search_path = public as $$
  select public._cls_hw_dayof(c.lesson_dow, c.hw_dows, p_day) from public.classes c where c.name = p_class;
$$;
revoke all on function public._cls_hw_day(text, date) from public, anon, authenticated;

/* 그 날이 그 반 수업 요일이면서 과제일이면 다음 날(수업이 밤이라 그날 과제는 세지 않음) · 아니면 그 날 */
create or replace function public._cls_cnt_dayof(p_dow smallint, p_hw smallint[], p_day date)
returns date language sql immutable set search_path = public as $$
  select case when p_day is not null and p_dow is not null and extract(dow from p_day)::int = p_dow
                   and coalesce(public._cls_hw_dayof(p_dow, p_hw, p_day), false) then p_day + 1 else p_day end;
$$;
revoke all on function public._cls_cnt_dayof(smallint, smallint[], date) from public, anon, authenticated;

create or replace function public._cls_cnt_from(p_class text, p_day date)
returns date language sql stable security definer set search_path = public as $$
  select public._cls_cnt_dayof(c.lesson_dow, c.hw_dows, p_day) from public.classes c where c.name = p_class;
$$;
revoke all on function public._cls_cnt_from(text, date) from public, anon, authenticated;

/* 학생 셈 시작일 — 밀리는 반(수업일이 과제일)만 개강 기준일 다음 날 · 그 밖은 학생 시작일 그대로(null 이면 null) */
create or replace function public._cnt_start(p_student uuid)
returns date language plpgsql stable security definer set search_path = public as $$
declare st date; cn text; d date; c date;
begin
  select x.start_on, x.class_name into st, cn from public.students x where x.id = p_student;
  if not found then return null; end if;
  d := public._hub_open_day(p_student);
  if d is null then return st; end if;
  c := public._cls_cnt_from(cn, d);
  if c is not null and c > d then return c; end if;
  return st;
end;
$$;
revoke all on function public._cnt_start(uuid) from public, anon, authenticated;


-- ------------------------------------------------------------
--  2. 첫 과제일 · 개강 정보(count 더함)
-- ------------------------------------------------------------
/* 셈 시작일부터 그 반 첫 과제일 (2주 안) — 반 수업 요일을 모르면 없음(예전 그대로) */
create or replace function public._hub_task_from(p_class text, p_open date)
returns date language plpgsql stable security definer set search_path = public as $$
declare dw smallint; hw smallint[]; s date; i int;
begin
  if p_open is null then return null; end if;
  select c.lesson_dow, c.hw_dows into dw, hw from public.classes c where c.name = p_class;
  if dw is null then return null; end if;
  s := public._cls_cnt_dayof(dw, hw, p_open);
  for i in 0 .. 13 loop
    if coalesce(public._cls_hw_dayof(dw, hw, s + i), false) then return s + i; end if;
  end loop;
  return null;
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
  return jsonb_build_object('start', d, 'task', public._hub_task_from(cn, d), 'count', public._cnt_start(p_student));
end;
$$;
revoke all on function public._hub_open_of(uuid) from public, anon, authenticated;


-- ------------------------------------------------------------
--  3. 셈 시작일을 보내는 목록 (startOn 한 줄만 바뀜)
-- ------------------------------------------------------------
create or replace function public._hws_students(p_class text, p_day date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.name,
           'share', coalesce(nullif(l.app_share_code, ''), ''),
           'startOn', coalesce(public._cnt_start(st.id)::text, ''),        /* 259 셈 시작일 */
           'fix', coalesce((select jsonb_object_agg(f.day::text, f.status)
                              from (select distinct on (h.day) h.day, h.status from public.hw_fixes h
                                     where h.student_id = s.id and h.day >= p_day - 21 and h.day < p_day
                                     order by h.day, h.id desc) f
                             where f.status <> 'app'), '{}'::jsonb),
           'rec', r.lite,                                           /* lite — 반이 둘 이상이면 반 정보 · 반별 달력도 실림(app-sync 20261229i) */
           'onl', public._is_online_student(s.id),
           'dow', public._hy_rest_dow(s.id)) order by s.name)                 /* 257 — 그 학생 현강 반 규칙(반 과제 요일 반영 · null = 기본 셈) */          /* 256 — 온라인 반 학생은 기록 그대로 */, '[]'::jsonb)
    from public._note_students(p_class, p_day) s
    join public.students st on st.id = s.id
    left join public.student_links l on l.student_id = s.id
    left join public.app_records r on r.student_id = s.id and r.lite is not null;
$$;
revoke all on function public._hws_students(text, date) from public, anon, authenticated;

create or replace function public.pre_remind_due(p_now timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare d date := (coalesce(p_now, now()) at time zone 'Asia/Seoul')::date;
begin
  return jsonb_build_object('ok', true, 'day', d, 'classes', coalesce((
    select jsonb_agg(jsonb_build_object(
             'name', c.name, 'start', to_char(c.start_time, 'HH24:MI'), 'hours', c.pre_hours,
             'students', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'id', s.id, 'name', s.name,
                        'share', coalesce(nullif(l.app_share_code, ''), ''),
                        'startOn', coalesce(public._cnt_start(st.id)::text, ''),        /* 259 셈 시작일 */
                        'fix', coalesce((select jsonb_object_agg(f.day::text, f.status)
                                           from (select distinct on (h.day) h.day, h.status from public.hw_fixes h
                                                  where h.student_id = s.id and h.day >= d - 21 and h.day < d
                                                  order by h.day, h.id desc) f
                                          where f.status <> 'app'), '{}'::jsonb),
                        'dow', public._hy_rest_dow(s.id)) order by s.name)   /* 257 — 그 학생 현강 반 규칙 */
                 from public._pre_students(c.name, d) s
                 join public.students st on st.id = s.id
                 left join public.student_links l on l.student_id = s.id), '[]'::jsonb)) order by c.name)
      from public._pre_due_classes(coalesce(p_now, now())) c), '[]'::jsonb));
end;
$$;
revoke all on function public.pre_remind_due(timestamptz) from public, anon, authenticated;
grant execute on function public.pre_remind_due(timestamptz) to service_role;

create or replace function public.award_due(p_now timestamptz, p_month date default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  k timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  m date := coalesce(date_trunc('month', p_month)::date, public._award_prev(p_now));
  e date := (m + interval '1 month')::date - 1;
  t int;
begin
  if p_month is null and (k < date_trunc('month', k) + interval '8 hours' or exists (select 1 from public.award_runs r where r.month = m)) then
    return jsonb_build_object('ok', true, 'month', null, 'students', '[]'::jsonb);
  end if;
  if p_month is null then
    /* 155 — 셈이 저장되지 않으면(함수 시간 초과 등) 매분 전체를 다시 읽던 것을 막음 */
    insert into public.award_try as w (month, tries, at) values (m, 1, coalesce(p_now, now()))
    on conflict (month) do update set tries = w.tries + 1, at = excluded.at
     where w.tries < 3 and w.at <= coalesce(p_now, now()) - interval '30 minutes'
    returning tries into t;
    if t is null then return jsonb_build_object('ok', true, 'month', null, 'wait', true, 'students', '[]'::jsonb); end if;
  end if;
  return jsonb_build_object('ok', true, 'month', m, 'from', m, 'to', e, 'prev', (m - interval '1 month')::date, 'students', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'name', s.name, 'class', s.class_name,
             'share', coalesce(nullif(l.app_share_code, ''), ''),
             'startOn', coalesce(public._cnt_start(s.id)::text, ''),        /* 259 셈 시작일 */
             'fix', coalesce((select jsonb_object_agg(f.day::text, f.status)
                                from (select distinct on (h.day) h.day, h.status from public.hw_fixes h
                                       where h.student_id = s.id and h.day >= (m - interval '1 month')::date and h.day <= e
                                       order by h.day, h.id desc) f
                               where f.status <> 'app'), '{}'::jsonb),
             'rec', case when r.data is not null then jsonb_build_object('calendar', coalesce(r.data -> 'calendar', '[]'::jsonb), 'history', coalesce(r.data -> 'history', '[]'::jsonb))
                      || jsonb_strip_nulls(jsonb_build_object('classes', r.data -> 'classes', 'susCls', r.data -> 'susCls', 'cals', r.data -> 'cals')) end,   /* 256 — 셈 반 고르기용 반 정보(AppCls.view) */
             'onl', public._is_online_student(s.id)
           ) order by s.class_name, s.name)
      from public.students s
      left join public.student_links l on l.student_id = s.id
      left join public.app_records r on r.student_id = s.id
     where not s.archived and btrim(coalesce(s.class_name, '')) <> ''
       and (s.start_on is null or s.start_on <= e)
       and (s.left_on is null or s.left_on >= m)), '[]'::jsonb));
end;
$$;
revoke all on function public.award_due(timestamptz, date) from public, anon, authenticated;
grant execute on function public.award_due(timestamptz, date) to service_role;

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
             'classes', coalesce(r.data -> 'classes', '[]'::jsonb), 'startOn', public._cnt_start(s.id),        /* 259 셈 시작일 */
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


-- ------------------------------------------------------------
--  4. 복습테스트 — 안 본 시험 · 출석 학생 「결석」 기본값
-- ------------------------------------------------------------
create or replace function public._rv_held(p_test uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.review_submissions s where s.test_id = p_test);
$$;
revoke all on function public._rv_held(uuid) from public, anon, authenticated;

create table if not exists public.review_auto_undo (
  id          bigserial primary key,
  test_id     uuid not null,
  student_id  uuid not null,
  class_name  text not null default '',
  reason      text not null default '',
  why         text not null default '',          -- 'unheld' 아무도 안 낸 시험 · 'attend' 출결 출석 · 지각
  set_at      timestamptz,
  at          timestamptz not null default now()
);
alter table public.review_auto_undo enable row level security;
revoke all on table public.review_auto_undo from public, anon, authenticated;
revoke all on sequence public.review_auto_undo_id_seq from public, anon, authenticated;

create or replace function public.review_default_absent(p_class text, p_week date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  n int := 0;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  with tests as (
    select * from public.review_tests
     where class_name = btrim(coalesce(p_class, '')) and week_start = p_week and not off and lesson_date < today
       and public._rv_held(id)                                              -- 259 반에서 아무도 안 낸 시험은 기본값 없음
  ),
  who as (
    select st.id from public.students st
     where not st.archived and btrim(st.class_name) = btrim(coalesce(p_class, ''))
       and exists (select 1 from tests)
       and (st.start_on is null or st.start_on <= (select min(lesson_date) from tests))
       and not exists (select 1 from public.entries e where e.student_id = st.id and e.week_start = p_week and e.attend_status in ('attend', 'late'))   -- 259 출석 · 지각 — 「결석」 아님(안 냈으면 「미응시」)
       and not exists (select 1 from public.review_submissions x join tests t on t.id = x.test_id where x.student_id = st.id)
       and not exists (select 1 from public.review_absences a join tests t on t.id = a.test_id where a.student_id = st.id)
  ),
  ins as (
    insert into public.review_absences (test_id, student_id, class_name, reason, memo, set_by, set_at, auto)
    select t.id, w.id, t.class_name, 'absent', '', '기본값', now(), true from tests t cross join who w
    on conflict (test_id, student_id) do nothing
    returning 1
  )
  select count(*) into n from ins;
  return jsonb_build_object('ok', true, 'set', n);
end;
$$;

create or replace function public.review_week_scores(p_week date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.sort_no, x.test_name) from (
      select t.sort_no, t.test_name,
             jsonb_build_object('student_id', s.student_id, 'round_no', t.round_no, 'test_name', t.test_name,
                                'label', public._review_label(t.lesson_date, t.test_name), 'lesson_date', t.lesson_date, 'sort_no', t.sort_no,
                                'status', 'submitted', 'edited', s.status = 'confirmed',
                                'correct', s.correct, 'q_count', s.q_count, 'score', s.score) as j
        from public.review_submissions s join public.review_tests t on t.id = s.test_id
       where t.week_start = p_week and not t.off
      union all
      select t.sort_no, t.test_name,
             jsonb_build_object('student_id', a.student_id, 'round_no', t.round_no, 'test_name', t.test_name,
                                'label', public._review_label(t.lesson_date, t.test_name), 'lesson_date', t.lesson_date, 'sort_no', t.sort_no,
                                'status', 'absent', 'reason', a.reason, 'reason_label', public._review_absent_label(a.reason))
        from public.review_absences a join public.review_tests t on t.id = a.test_id
       where t.week_start = p_week and not t.off
         and not exists (select 1 from public.review_submissions s where s.test_id = a.test_id and s.student_id = a.student_id)
      union all
      /* 낸 것도 미응시 사유도 없는 시험 — 수업일이 지났거나 오늘인 것만 (레포트에는 「미응시」로 · 030) */
      select t.sort_no, t.test_name,
             jsonb_build_object('student_id', st.id, 'round_no', t.round_no, 'test_name', t.test_name,
                                'label', public._review_label(t.lesson_date, t.test_name), 'lesson_date', t.lesson_date, 'sort_no', t.sort_no,
                                'status', 'missing')
        from public.review_tests t join public.students st on st.class_name = t.class_name and not st.archived
       where t.week_start = p_week and not t.off
         and t.lesson_date <= (now() at time zone 'Asia/Seoul')::date
         and public._rv_held(t.id)                                          -- 259 반에서 아무도 안 낸 시험 — 미응시 줄 없음
         and not exists (select 1 from public.review_submissions s where s.test_id = t.id and s.student_id = st.id)
         and not exists (select 1 from public.review_absences a where a.test_id = t.id and a.student_id = st.id)
    ) x), '[]'::jsonb);
end;
$$;


/* 출결을 출석 · 지각으로 넣으면 그 주 「결석」 기본값(auto)만 풂 — 직접 고른 값 · 낸 점수는 그대로 */
create or replace function public._rv_attend_undo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.attend_status, '') not in ('attend', 'late') then return null; end if;
  if tg_op = 'UPDATE' and old.attend_status is not distinct from new.attend_status then return null; end if;
  with del as (
    delete from public.review_absences a using public.review_tests t
     where a.test_id = t.id and a.student_id = new.student_id and a.auto and a.reason = 'absent' and t.week_start = new.week_start
    returning a.test_id, a.student_id, a.class_name, a.reason, a.set_at
  )
  insert into public.review_auto_undo (test_id, student_id, class_name, reason, why, set_at)
  select test_id, student_id, class_name, reason, 'attend', set_at from del;
  return null;
end;
$$;
revoke all on function public._rv_attend_undo() from public, anon, authenticated;
drop trigger if exists entries_zrv_attend on public.entries;
create trigger entries_zrv_attend after insert or update of attend_status on public.entries
  for each row execute function public._rv_attend_undo();

/* 지금 있는 것 — 최근 2주 안 본 시험(반에서 아무도 안 냄)에 들어간 「결석」 기본값(auto)만 풂 (직접 고른 값 · 본 시험 · 그 앞 주는 그대로 · 다시 실행해도 같음) */
with del as (
  delete from public.review_absences a using public.review_tests t
   where a.test_id = t.id and a.auto and a.reason = 'absent'
     and not exists (select 1 from public.review_submissions s where s.test_id = a.test_id and s.student_id = a.student_id)
     and not public._rv_held(t.id) and t.lesson_date >= (now() at time zone 'Asia/Seoul')::date - 14
  returning a.test_id, a.student_id, a.class_name, a.reason, a.set_at
)
insert into public.review_auto_undo (test_id, student_id, class_name, reason, why, set_at)
select test_id, student_id, class_name, reason, 'unheld', set_at from del;

notify pgrst, 'reload schema';


-- ============================================================
--  확인 — 모두 true (학생 이름 · 번호는 나오지 않음)
-- ============================================================
select 1 as n, '과제일 규칙 — 화 수업 · 월 ~ 금 과제: 화 과제일 · 토 아님 / 월 수업 자동: 월 · 일 아님 · 화 · 토 과제일 / 토 수업 자동: 월 ~ 금' as what,
       (public._cls_hw_dayof(2::smallint, array[1, 2, 3, 4, 5]::smallint[], date '2026-12-29') and not public._cls_hw_dayof(2::smallint, array[1, 2, 3, 4, 5]::smallint[], date '2027-01-02')
        and not public._cls_hw_dayof(1::smallint, null, date '2026-12-28') and not public._cls_hw_dayof(1::smallint, null, date '2027-01-03')
        and public._cls_hw_dayof(1::smallint, null, date '2026-12-29') and public._cls_hw_dayof(1::smallint, null, date '2027-01-02')
        and public._cls_hw_dayof(6::smallint, null, date '2026-12-28') and not public._cls_hw_dayof(6::smallint, null, date '2026-12-26'))::text as ok
union all select 2, '셈 시작일 — 화 수업 · 월 ~ 금 과제 반만 첫 수업 다음 날(12/29 → 12/30) · 월 · 토 · 일 수업 반은 그대로',
       (public._cls_cnt_dayof(2::smallint, array[1, 2, 3, 4, 5]::smallint[], date '2026-12-29') = date '2026-12-30'
        and public._cls_cnt_dayof(1::smallint, null, date '2026-12-28') = date '2026-12-28'
        and public._cls_cnt_dayof(6::smallint, null, date '2026-12-26') = date '2026-12-26'
        and public._cls_cnt_dayof(0::smallint, null, date '2026-12-27') = date '2026-12-27')::text
union all select 3, '지금 반들(과제 요일 안 정한 반) — 셈 시작일 그대로 · 첫 과제일 = 예전 규칙(수업 다음 날 · 토 · 일 수업이면 월요일)',
       (not exists (select 1 from public.classes c
                     where c.hw_dows is null and c.lesson_dow is not null and coalesce(c.kind, '') <> 'online' and not coalesce(c.archived, false)
                       and (public._cls_cnt_from(c.name, date '2026-12-27' + c.lesson_dow) <> date '2026-12-27' + c.lesson_dow
                            or public._hub_task_from(c.name, date '2026-12-27' + c.lesson_dow)
                               <> date '2026-12-27' + c.lesson_dow + case when c.lesson_dow = 6 then 2 when c.lesson_dow = 0 then 1 else 1 end)))::text
union all select 4, '반 「전국 줌 라이브」 첫 과제일 = 12/30(수) (반이 없으면 true)',
       coalesce((select public._hub_task_from(c.name, date '2026-12-29') = date '2026-12-30' from public.classes c where c.name = '전국 줌 라이브'), true)::text
union all select 5, '셈 시작일이 학생 시작일과 다른 학생 ' || (select count(*) from public.students s where not s.archived and public._cnt_start(s.id) is distinct from s.start_on)
                 || '명 — 모두 과제 요일을 정한 반',
       (not exists (select 1 from public.students s join public.classes c on c.name = s.class_name
                     where not s.archived and public._cnt_start(s.id) is distinct from s.start_on and c.hw_dows is null))::text
union all select 6, '목록이 셈 시작일을 씀(과제 알림 · 수업 전 알림 · 루틴 우수자 · 반 한눈에) · 개강 정보에 count',
       (position('_cnt_start' in pg_get_functiondef('public._hws_students(text, date)'::regprocedure)) > 0
        and position('_cnt_start' in pg_get_functiondef('public.pre_remind_due(timestamptz)'::regprocedure)) > 0
        and position('_cnt_start' in pg_get_functiondef('public.award_due(timestamptz, date)'::regprocedure)) > 0
        and position('_cnt_start' in pg_get_functiondef('public.class_glance_data(text)'::regprocedure)) > 0
        and position('''count''' in pg_get_functiondef('public._hub_open_of(uuid)'::regprocedure)) > 0)::text
union all select 7, '복습테스트 — 결석 기본값 · 미응시 줄이 안 본 시험을 뺌 · 출석 학생 기본값 없음 · 출결 트리거',
       (position('_rv_held' in pg_get_functiondef('public.review_default_absent(text, date)'::regprocedure)) > 0
        and position('attend_status' in pg_get_functiondef('public.review_default_absent(text, date)'::regprocedure)) > 0
        and position('_rv_held' in pg_get_functiondef('public.review_week_scores(date)'::regprocedure)) > 0
        and exists (select 1 from pg_trigger where tgname = 'entries_zrv_attend' and not tgisinternal))::text
union all select 8, '안 본 시험 「결석」 기본값 풂 ' || (select count(*) from public.review_auto_undo where why = 'unheld') || '줄 (기록 review_auto_undo · 되돌릴 수 있음)', 'true'
union all select 9, '남은 최근 2주 안 본 시험 「결석」 기본값 0줄',
       (not exists (select 1 from public.review_absences a join public.review_tests t on t.id = a.test_id
                     where a.auto and a.reason = 'absent' and not public._rv_held(t.id) and t.lesson_date >= (now() at time zone 'Asia/Seoul')::date - 14))::text
union all select 10, '익명은 새 함수 · 기록 표를 못 씀',
       (not has_function_privilege('anon', 'public._cnt_start(uuid)', 'execute') and not has_function_privilege('anon', 'public._rv_held(uuid)', 'execute')
        and not has_table_privilege('anon', 'public.review_auto_undo', 'select'))::text
order by 1;
