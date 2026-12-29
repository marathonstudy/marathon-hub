-- ============================================================
--  마라톤 코치룸 — 셈 반 규칙을 도전 과제 · 주간 노트 · 노트 알림 · 루틴 우수자까지 (migration-256-count-class-more.sql · 20261229i)
--
--  실행 방법
--    253 → 254 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run. (255 와 순서 상관없음)
--  여러 번 실행해도 안전하다. 학생 · 앱 기록(app_records) 원본 · 보낸 문자 · 기프티콘은 바꾸지 않는다. 문자 · 알림톡을 보내지 않는다.
--
--  왜: 254 로 루틴 % · 주간 우수자는 셈 반(국어 마라톤) 달력만 세게 됐지만, 아직 합친 달력(data.calendar · lite.calendar)을 그대로 읽는 곳이 남았다
--      → 문법 특강을 같이 듣는 현강 학생은 특강 날짜가 섞여 과제일이 어긋남.
--  규칙 한 곳: 화면 assets/app-cls.js AppCls.view(data, online) = SQL _mh_cnt_s(학생, 기록)
--    · 반 이름에 「특강」이 있는 반은 셈에서 뺀다(254 _mh_cnt 그대로) · 온라인 반 학생(_is_online_student)은 기록 그대로(구간 · 환급 · 축하금 · 도전 과제 · 노트 알림 숫자 그대로)
--  바뀌는 곳 (모두 예전 함수 본문 그대로 + 아래 한 줄씩):
--    1. _mh_cnt_s 새 함수 — 온라인 학생이면 그대로 · 아니면 _mh_cnt
--    2. _routine_pct_all (254) · king_report_inputs (254) — _mh_cnt → _mh_cnt_s (온라인 학생 값은 254 전과 같게)
--    3. _ch_days (199 도전 과제 · 그 주 낸 날) — 앱 기록 · 앱 달력을 _mh_cnt_s 로
--    4. week_note_view (233 주간 노트 · 날마다 제출 ✓) — lite.calendar 를 _mh_cnt_s 로 (lite 에 반 정보 · 반별 달력이 실림 · app-sync 20261229i 배포 뒤 다음 동기화부터)
--    5. ach_take (253 달성 목표 achieve) · _hws_students (069 수업 전 과제 현황 note-remind) — 학생 줄에 onl(온라인 반 학생) 더함 → 함수가 AppCls.view(data, onl)
--    6. award_due (155 월간 루틴 우수자 note-remind) — rec 에 반 정보(classes · susCls · cals) · onl 더함 → 함수가 AppCls.view(rec, onl)
--  셈 기준(바뀌지 않음 · 화면과 같음): 현강 과제 수 = 국어 마라톤 반 달력의 1일 1지문 · 주말 어휘 · 문법 서랍장(특강)은 과제일로 세지 않음 · 평일 수업 반(대전 월)은 화 ~ 토 과제일(253) · 현강은 축하금 · 환급 없음
--  함수 배포(코드): app-sync(lite 반 정보) · achieve · note-remind — 이 SQL 전에 배포해도 된다(onl 이 없으면 예전처럼 셈 반 고르기 · 반 정보가 없으면 기록 그대로)
--  되돌리기: 254(_routine_pct_all · king_report_inputs) · 199(_ch_days) · 233(week_note_view) · 253(ach_take) · 069(_hws_students) · 155(award_due) 다시 실행
-- ============================================================

/* ---------- 1. 규칙 한 곳(SQL) — 온라인 반 학생은 그대로 ---------- */
create or replace function public._mh_cnt_s(p_sid uuid, d jsonb)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when p_sid is null or public._is_online_student(p_sid) then d else public._mh_cnt(d) end;
$$;
revoke all on function public._mh_cnt_s(uuid, jsonb) from public, anon, authenticated;

/* ---------- 2. 루틴 상위 % — 254 그대로 + 온라인 학생은 기록 그대로 ---------- */
create or replace function public._routine_pct_all(p_today date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, (now() at time zone 'Asia/Seoul')::date); n int := 0;
begin
  delete from public.online_routine_pct;
  with base as (
    select s.id as sid, public._is_online_student(s.id) as onl, public._mh_cnt_s(s.id, r.data) as d,         /* 254 — 셈 반 기록만(특강 반 뺌) · 256 — 온라인 반 학생은 그대로 */ case when jsonb_typeof(r.old) = 'object' then r.old end as o,
           public._hy_rest_dow(s.id) as dw                                    /* 253 — 평일 수업 현강 반이면 그 요일 · 아니면 null(예전 셈) */
      from public.students s
      join public.app_records r on r.student_id = s.id and jsonb_typeof(r.data) = 'object'
     where not s.archived
       and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c
                    where jsonb_typeof(c) = 'object' and coalesce(c ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
                      and (c ->> 'date')::date between t - 21 and t + 31 and coalesce(public._onum(c -> 'order'), 0) > 0)   /* 지금 듣는 학생 — 최근 3주 안 과제 날짜 칸 */
  ), pop as (
    select b.sid,
           case when b.onl then x.streak_me::numeric else public._note_streak(b.d, b.o, t, b.dw)::numeric end as sk,   /* 온라인 = 요약표(146 이어 센 값) · 현강 = 같은 규칙 함수 */
           public._routine_rate4(b.d, b.o, t, case when b.onl then null else b.dw end) as rt,              /* 148 — 최근 4주 정시 제출(과제 10개 미만은 null · 비교에서 빠짐) */
           public._routine_done(b.d, b.o, t, case when b.onl then null else b.dw end)::numeric as dn       /* 148 — 지금까지 낸 날(주중 · 지난 반 기록까지) */
      from base b
      left join public.online_student_stats x on x.student_id = b.sid and x.has_rec
     where (b.onl and x.student_id is not null)                              /* 온라인 — 147 그대로(요약표 계산된 학생) */
        or (not b.onl and public._routine_student(b.sid))                    /* 236 — 지금 듣는 현강 학생 */
  ), ranked as (
    /* 그 값 이상인 학생 수(동점 포함 · range 는 같은 값을 함께 셈) · 항목마다 값이 있는 학생 수 · 순위(동점 같은 순위) */
    select sid, sk, rt, dn,
           count(sk) over (order by sk desc nulls last range between unbounded preceding and current row) as sk_ge, count(sk) over () as sk_n, rank() over (order by sk desc nulls last) as sk_r,
           count(rt) over (order by rt desc nulls last range between unbounded preceding and current row) as rt_ge, count(rt) over () as rt_n, rank() over (order by rt desc nulls last) as rt_r,
           count(dn) over (order by dn desc nulls last range between unbounded preceding and current row) as dn_ge, count(dn) over () as dn_n, rank() over (order by dn desc nulls last) as dn_r,
           count(*) over () as pop_n
      from pop
  ), pct as (
    select sid, pop_n, sk_r, sk_n, rt_r, rt_n, dn_r, dn_n,
           public._routine_p(sk_ge::int, sk_n::int, sk) as sp, public._routine_p(rt_ge::int, rt_n::int, rt) as rp, public._routine_p(dn_ge::int, dn_n::int, dn) as dp
      from ranked
  ), top as (
    /* 상위 10% 안 — 퍼센트가 있고(30 안) 순위 ≤ max(1, round(인원 × 0.1)) 일 때만 */
    select p.*,
           (p.sp <= 30 and p.sk_r <= greatest(1, round(p.sk_n * 0.1))) as sk_t,
           (p.rp <= 30 and p.rt_r <= greatest(1, round(p.rt_n * 0.1))) as rt_t,
           (p.dp <= 30 and p.dn_r <= greatest(1, round(p.dn_n * 0.1))) as dn_t
      from pct p
  ), ins as (
    insert into public.online_routine_pct (student_id, calc_day, streak_p, rate_p, done_p, streak_r, rate_r, done_r, streak_n, rate_n, done_n, updated_at)
    select sid, t, case when sp <= 30 then sp end, case when rp <= 30 then rp end, case when dp <= 30 then dp end,
           case when sk_t then sk_r end, case when rt_t then rt_r end, case when dn_t then dn_r end,
           case when sk_t then sk_n end, case when rt_t then rt_n end, case when dn_t then dn_n end, now()
      from top where sp <= 30 or rp <= 30 or dp <= 30
    returning 1
  )
  select coalesce((select max(pop_n) from pct), 0) into n;
  insert into public.online_routine_meta (id, calc_day, pop, updated_at) values (1, t, n, now())
  on conflict (id) do update set calc_day = excluded.calc_day, pop = excluded.pop, updated_at = now();
  return n;
end;
$$;
revoke all on function public._routine_pct_all(date) from public, anon, authenticated;

/* ---------- 2. 주간 우수자 입력 — 254 그대로 + 온라인 학생은 기록 그대로 ---------- */
create or replace function public.king_report_inputs(p_class text, p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('from', p_sat - 5, 'to', p_sat - 1, 'students', coalesce((
    select jsonb_agg(jsonb_build_object(
      'sid', s.id,
      'subs', coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(r.subs, '[]'::jsonb)) x
                         where coalesce(x ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T'
                           and ((x ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'cal', coalesce((select jsonb_agg(jsonb_build_object('date', c ->> 'date', 'status', c ->> 'status'))
                         from jsonb_array_elements(case when jsonb_typeof(public._mh_cnt_s(s.id, r.data) -> 'calendar') = 'array' then public._mh_cnt_s(s.id, r.data) -> 'calendar' else '[]'::jsonb end) c
                        where coalesce(c ->> 'date', '') between (p_sat - 5)::text and (p_sat - 1)::text), '[]'::jsonb),
      'hist', coalesce((select jsonb_agg(jsonb_build_object('at', h ->> 'submittedAt', 'late', coalesce((h ->> 'late')::boolean, false),
                                                            'wa', h -> 'wa', 'tc', h -> 'tc', 'g', coalesce((h ->> 'g')::int, 0), 'rj', coalesce((h ->> 'rj')::int, 0)))
                         from jsonb_array_elements(case when jsonb_typeof(public._mh_cnt_s(s.id, r.data) -> 'history') = 'array' then public._mh_cnt_s(s.id, r.data) -> 'history' else '[]'::jsonb end) h
                        where coalesce(h ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T'
                          and ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'thumbs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'ink', f.ink, 'kind', f.kind, 'src', f.src, 'day', f.sub_day, 'pg', f.pg, 'par', f.parent_id)
                                           order by f.sub_at desc, coalesce(f.pg_hand, 0) desc, f.ink desc nulls last, f.id)
                           from public.sub_files f
                          where f.student_id = s.id and f.sub_day between p_sat - 5 and p_sat - 1
                            and not (f.kind = 'pdf' and exists (select 1 from public.sub_files g where g.parent_id = f.id))), '[]'::jsonb),
      'pdfs', (select count(*) from public.sub_files f where f.student_id = s.id and f.kind = 'pdf' and f.sub_day between p_sat - 5 and p_sat - 1),
      'docs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'src', f.src, 'day', f.sub_day,
                                                          'pages', case when coalesce(f.pg_n ->> 'pages', '') ~ '^\d{1,5}$' then (f.pg_n ->> 'pages')::int end,
                                                          'has_pg', exists (select 1 from public.sub_files g where g.parent_id = f.id))
                                       order by f.sub_at desc, f.id)
                         from public.sub_files f
                        where f.student_id = s.id and f.kind = 'pdf' and f.sub_day between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'award', public._king_last(s.id, p_sat)))
      from public.students s left join public.app_records r on r.student_id = s.id
     where not s.archived
       and (s.class_name = p_class or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = p_class))), '[]'::jsonb));
$$;
revoke all on function public.king_report_inputs(text, date) from public, anon, authenticated;
grant execute on function public.king_report_inputs(text, date) to service_role;

/* ---------- 3. 도전 과제 — 그 주 낸 날짜(199 그대로 + 셈 반 기록만) ---------- */
create or replace function public._ch_days(p_sid uuid, p_sat date, p_now timestamptz default now())
returns date[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct d order by d), '{}') from (
    select f.sub_day as d from public.sub_files f where f.student_id = p_sid and f.sub_day between p_sat - 5 and p_sat - 1
    union all
    select ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date
      from public.app_records r, jsonb_array_elements(case when jsonb_typeof(public._mh_cnt_s(p_sid, r.data) -> 'history') = 'array' then public._mh_cnt_s(p_sid, r.data) -> 'history' else '[]'::jsonb end) h
     where r.student_id = p_sid and coalesce(h ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T' and coalesce((h ->> 'rj')::int, 0) = 0
    union all
    select (c ->> 'date')::date
      from public.app_records r, jsonb_array_elements(case when jsonb_typeof(public._mh_cnt_s(p_sid, r.data) -> 'calendar') = 'array' then public._mh_cnt_s(p_sid, r.data) -> 'calendar' else '[]'::jsonb end) c
     where r.student_id = p_sid and coalesce(c ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and c ->> 'status' in ('onTime', 'late')
  ) x where d between p_sat - 5 and least(p_sat - 1, (p_now at time zone 'Asia/Seoul')::date);
$$;
revoke all on function public._ch_days(uuid, date, timestamptz) from public, anon, authenticated;

/* ---------- 4. 주간 노트 — 날마다 제출(233 그대로 + 셈 반 달력만) ---------- */
create or replace function public.week_note_view(p_code text, p_week date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  sid uuid; cls text;
  today date := (now() at time zone 'Asia/Seoul')::date;
  wk date;
  n public.week_notes;
  k public.classes;
  cal jsonb; st jsonb := '{}'::jsonb; dy jsonb; d1 date; d2 date; dd date; hit text; has boolean;
  nx date;
begin
  select h.id, h.class_name into sid, cls from public._hub_student(p_code) h limit 1;
  if sid is null then return jsonb_build_object('ok', false, 'reason', 'code'); end if;
  wk := coalesce(p_week, today);
  wk := wk - (extract(isodow from wk)::int - 1);
  select * into n from public.week_notes w where w.class_name = cls and w.week = wk and w.published;
  if n.id is null then return jsonb_build_object('ok', true, 'none', true, 'week', wk); end if;
  select * into k from public.classes c where c.name = cls;
  /* 다음 수업 — 보고 있는 주(월 ~ 일) 안의 첫 수업 · 그 주에 없으면 그 주 다음 첫 수업(2주 안) · 기준 요일 + 추가 요일 · 반 기간 안 (232) */
  if k.name is not null and k.lesson_dow is not null then
    select min(x::date) into nx from generate_series(wk, wk + 20, interval '1 day') x
     where (extract(dow from x)::int = k.lesson_dow or extract(dow from x)::int = any(coalesce(k.extra_dows, '{}'::smallint[])))
       and (k.first_lesson is null or x::date >= k.first_lesson) and (k.end_on is null or x::date <= k.end_on);
  end if;
  /* 날마다 제출 — 앱 기록(lite.calendar) · 그날 앱 과제가 있으면 낸 것 ✓(done) / 아직(todo) · 미래 · 과제 없는 날은 빈칸 */
  select coalesce(public._mh_cnt_s(sid, r.lite) -> 'calendar', '[]'::jsonb) into cal from public.app_records r where r.student_id = sid;   /* 256 — 셈 반 달력만(문법 특강 날짜 뺌 · lite 의 반 정보) */
  cal := coalesce(cal, '[]'::jsonb);
  for dy in select * from jsonb_array_elements(n.days) loop
    d1 := (dy ->> 'd')::date;
    d2 := coalesce(nullif(dy ->> 'd2', '')::date, d1);
    if d1 > today then continue; end if;
    hit := ''; has := false;
    for dd in select x::date from generate_series(d1, least(d2, today), interval '1 day') x loop
      if exists (select 1 from jsonb_array_elements(cal) c where c ->> 'date' = dd::text) then
        has := true;
        if exists (select 1 from jsonb_array_elements(cal) c where c ->> 'date' = dd::text and c ->> 'status' in ('onTime', 'late')) then hit := 'done'; end if;
      end if;
    end loop;
    if has then st := st || jsonb_build_object(dy ->> 'd', case when hit = 'done' then 'done' else 'todo' end); end if;
  end loop;
  return jsonb_build_object('ok', true, 'week', wk, 'to', wk + 6, 'today', today, 'class', cls,
    'head', n.head, 'notice', n.notice, 'contact', coalesce(n.contact, ''),
    'items', coalesce((select jsonb_agg(i order by o) from jsonb_array_elements(n.items) with ordinality e(i, o) where btrim(coalesce(i ->> 'name', '')) <> ''), '[]'::jsonb),
    'days', n.days, 'status', st,
    'next', case when nx is null then null else jsonb_build_object('d', nx, 'start', to_char(k.start_time, 'HH24:MI'), 'end', to_char(k.end_time, 'HH24:MI')) end);
end $$;
revoke all on function public.week_note_view(text, date) from public;
grant execute on function public.week_note_view(text, date) to anon, authenticated;

/* ---------- 5. 달성 목표 · 수업 전 과제 현황 — 학생 줄에 onl ---------- */
create or replace function public.ach_take(p_limit integer default 8)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rows jsonb;
begin
  delete from public.ach_due where tries >= 5;                                              /* 5번 안 되면 다음 하루 두 번 계산 때 다시 */
  with p as (
    select d.student_id from public.ach_due d
     where d.due_at <= now() and (d.taken_at is null or d.taken_at < now() - interval '10 minutes')
     order by d.due_at limit least(greatest(coalesce(p_limit, 8), 1), 30)
     for update skip locked
  ), m as (
    update public.ach_due d set taken_at = now(), tries = d.tries + 1 from p where d.student_id = p.student_id returning d.student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('sid', m.student_id, 'data', a.data,
                                               'old', case when jsonb_typeof(a.old) = 'object' then a.old end,
                                               'fix', coalesce(public._hw_fix_view(m.student_id), '{}'::jsonb),
                                               'dow', public._hy_rest_dow(m.student_id),                              /* 253 — 평일 수업 현강 반 요일(없으면 null · 예전 셈) */
                                               'onl', public._is_online_student(m.student_id))), '[]'::jsonb)   /* 256 — 온라인 반 학생은 기록 그대로(AppCls.view(data, onl)) */
    into rows from m left join public.app_records a on a.student_id = m.student_id;
  return jsonb_build_object('today', to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'), 'rules', public._ach_rules(), 'rows', rows);
end;
$$;
revoke all on function public.ach_take(integer) from public, anon, authenticated;
grant execute on function public.ach_take(integer) to service_role;

create or replace function public._hws_students(p_class text, p_day date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.name,
           'share', coalesce(nullif(l.app_share_code, ''), ''),
           'startOn', coalesce(st.start_on::text, ''),
           'fix', coalesce((select jsonb_object_agg(f.day::text, f.status)
                              from (select distinct on (h.day) h.day, h.status from public.hw_fixes h
                                     where h.student_id = s.id and h.day >= p_day - 21 and h.day < p_day
                                     order by h.day, h.id desc) f
                             where f.status <> 'app'), '{}'::jsonb),
           'rec', r.lite,                                           /* lite — 반이 둘 이상이면 반 정보 · 반별 달력도 실림(app-sync 20261229i) */
           'onl', public._is_online_student(s.id)) order by s.name)          /* 256 — 온라인 반 학생은 기록 그대로 */, '[]'::jsonb)
    from public._note_students(p_class, p_day) s
    join public.students st on st.id = s.id
    left join public.student_links l on l.student_id = s.id
    left join public.app_records r on r.student_id = s.id and r.lite is not null;
$$;
revoke all on function public._hws_students(text, date) from public, anon, authenticated;

/* ---------- 6. 월간 루틴 우수자 — rec 에 반 정보 · onl ---------- */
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
             'startOn', coalesce(s.start_on::text, ''),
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

/* 다시 셈 (현강 두 반 학생 숫자만 바뀜 · 온라인 학생은 254 전 값) */
select public._routine_pct_all();

/* ---------- 확인 — ok 가 모두 true ---------- */
select 1 as n, '두 반(국어 마라톤 + 문법 특강) 현강 기록 — 특강 칸(강 번호 1001) 빠짐' as what,
       (select count(*) from jsonb_array_elements(public._mh_cnt('{"classes":[{"title":"국어 마라톤","off":0},{"title":"문법 특강","off":1000}],"calendar":[{"date":"2026-12-28","order":1001,"status":"onTime"},{"date":"2026-12-29","order":41,"status":"none"}],"history":[{"order":1001,"submittedAt":"2026-12-28T01:00:00Z"}]}'::jsonb) -> 'calendar')) = 1
       and jsonb_array_length(public._mh_cnt('{"classes":[{"title":"국어 마라톤","off":0},{"title":"문법 특강","off":1000}],"calendar":[],"history":[{"order":1001,"submittedAt":"2026-12-28T01:00:00Z"}]}'::jsonb) -> 'history') = 0 as ok
union all select 2, '학생 모름(null) · 반 하나 기록은 그대로',
       public._mh_cnt_s(null, '{"classes":[{"title":"국어 마라톤","off":0},{"title":"문법 특강","off":1000}],"calendar":[{"date":"2026-12-28","order":1001,"status":"onTime"}]}'::jsonb)
         = '{"classes":[{"title":"국어 마라톤","off":0},{"title":"문법 특강","off":1000}],"calendar":[{"date":"2026-12-28","order":1001,"status":"onTime"}]}'::jsonb
       and public._mh_cnt('{"classes":[{"title":"국어 마라톤","off":0}],"calendar":[{"date":"2026-12-28","order":1,"status":"onTime"}]}'::jsonb)
         = '{"classes":[{"title":"국어 마라톤","off":0}],"calendar":[{"date":"2026-12-28","order":1,"status":"onTime"}]}'::jsonb
union all select 3, '온라인 반 학생은 기록 그대로 (지금 온라인 학생 한 명으로 · 없으면 true)',
       coalesce((select public._mh_cnt_s(s.id, '{"classes":[{"title":"국어 마라톤","off":0},{"title":"문법 특강","off":1000}],"calendar":[{"date":"2026-12-28","order":1001,"status":"onTime"}]}'::jsonb)
                          = '{"classes":[{"title":"국어 마라톤","off":0},{"title":"문법 특강","off":1000}],"calendar":[{"date":"2026-12-28","order":1001,"status":"onTime"}]}'::jsonb
                   from public.students s where not s.archived and public._is_online_student(s.id) limit 1), true)
union all select 4, '루틴 % · 주간 우수자 · 도전 과제 · 주간 노트가 _mh_cnt_s 를 씀',
       pg_get_functiondef('public._routine_pct_all(date)'::regprocedure) ~ '_mh_cnt_s\(s\.id'
       and pg_get_functiondef('public.king_report_inputs(text, date)'::regprocedure) ~ '_mh_cnt_s\(s\.id'
       and pg_get_functiondef('public._ch_days(uuid, date, timestamptz)'::regprocedure) ~ '_mh_cnt_s\(p_sid'
       and pg_get_functiondef('public.week_note_view(text, date)'::regprocedure) ~ '_mh_cnt_s\(sid, r\.lite\)'
union all select 5, '달성 목표 · 과제 현황 · 루틴 우수자 학생 줄에 onl · 루틴 우수자 rec 에 반 정보',
       pg_get_functiondef('public.ach_take(integer)'::regprocedure) ~ '''onl'', public\._is_online_student'
       and pg_get_functiondef('public._hws_students(text, date)'::regprocedure) ~ '''onl'', public\._is_online_student'
       and pg_get_functiondef('public.award_due(timestamptz, date)'::regprocedure) ~ '''classes'', r\.data'
union all select 6, '손님(anon) · 로그인 학생이 못 부름(_mh_cnt_s · ach_take · award_due) · 주간 노트는 그대로 열림',
       not has_function_privilege('anon', 'public._mh_cnt_s(uuid, jsonb)', 'execute') and not has_function_privilege('authenticated', 'public._mh_cnt_s(uuid, jsonb)', 'execute')
       and not has_function_privilege('authenticated', 'public.ach_take(integer)', 'execute') and not has_function_privilege('anon', 'public.award_due(timestamptz, date)', 'execute')
       and has_function_privilege('anon', 'public.week_note_view(text, date)', 'execute');
