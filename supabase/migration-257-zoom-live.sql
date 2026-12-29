-- ============================================================
--  migration-257 — 새 현강 반 「전국 줌 라이브」 · 반마다 과제 요일 · 자정에 끝나는 수업 (20261229l)
--
--  실행 방법
--    256 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run. 여러 번 실행해도 안전하다.
--    맨 아래 확인 줄이 모두 true 면 된다(학생 이름 · 번호는 나오지 않음).
--  학생 명단은 넣지 않는다 · 학생 · 앱 기록 · 보낸 문자 · 기프티콘 · 받은 도전 과제는 바꾸지 않는다 · 실제로 보내지 않는다 · 앱은 건드리지 않는다.
--  함수 배포: note-remind (수업 전 예고 · 과제 현황 · 퍼펙트 배지 — 반 과제 요일) · achieve (vendor app-week.js 같은 복사본)
--
--  1. 반마다 과제 요일 — classes.hw_dows (0 = 일 … 6 = 토 · 비면 자동 = 예전 그대로)
--     규칙 한 곳: _cls_hw_rule(수업 요일, 과제 요일) — 러닝노트 assets/app-week.js AppWeek.ruleOf 와 같은 판단 · 반 이름을 보지 않음
--       자동(비어 있음)            : 평일 수업이면 「평일 수업 반」 규칙(수업 다음 날부터 5일 과제 · 수업 전날 주말 · 253) · 토 · 일 수업이면 기본(월 ~ 금 과제 · 토 · 일 주말)
--       수업 다음 날부터 5일        : 「평일 수업 반」 규칙 (대전 월요일 수업 = 화 ~ 토)
--       월 ~ 금 (또는 그 밖 모양)   : 기본 셈 — 수업 요일이 평일이어도 토요일은 과제일이 아님 (화요일 줌 수업 · 수업일도 과제일)
--     _hy_rest_dow(학생) 가 이 규칙을 따름 → 학생 카드 · 레포트 「연속」 · 루틴 % · 도전 과제(ach_take dow) · note-remind 가 같이 바뀜
--     지금 반들은 비어 있음(자동) = 숫자 · 화면 그대로. 코치룸 반 관리 → 반 설정에서 「과제 요일」로 바꿀 수 있다(class_hw_set).
--  2. 자정에 끝나는 수업 — 끝 시각 24:00 저장(날짜가 넘어가지 않음 · 수업일 · 출결 · 레포트 = 시작한 날 · 화요일)
--     class_create · class_meta_set 이 끝 시각 24:00 을 받음 · 필기 · 복습 알림 시간창을 초로 비교(24:00 + 10분이 00:10 으로 돌아가던 것)
--     수업 전 알림(시작 몇 시간 전)은 그대로 — 22:00 시작이면 그날 20:00(2시간 전) · 밤 발송 규칙은 바꾸지 않음
--  3. 반 「전국 줌 라이브」 — 화요일 22:00 ~ 24:00 · 첫 수업 2026-12-29 · 현강(온라인 아님) · 과제 요일 월 ~ 금
--     연락처 문구 · 복습 테스트 이름 · 운영 스위치(필기 · 수업 전 · 칭찬 · 업데이트 문자 · 발송 · 시간 · 상담 · 모고) · 종강일은 지금 현강 반들에서 가장 많은 값 그대로
--     앱 반 연결 — 주말 수업 현강 반들이 모두 같이 가진 앱 반(반포 · 여의도 · 목동과 같은 과제 반) · 반 이름을 적지 않고 고름 · 앱 쪽은 바꾸지 않음
--     축하금 · 환급 — 현강 반은 원래 표시하지 않음(구간 · 환급은 온라인 반만) · 따로 막지 않음
--     현강 묶음(자료 같이 올리기)은 넣지 않음 — 회차 번호는 코치룸 묶음 설정에서 원장님이 넣는다
--
--  되돌리기: 화면은 git revert. DB 는 delete from public.classes where name = '전국 줌 라이브' and not exists (select 1 from public.students where class_name = '전국 줌 라이브');
--            그리고 253 의 _hy_rest_dow · 256 의 _hws_students · 056 의 pre_remind_due · 237 의 _weekly_of · 230 의 _note_prepare · 222 의 _hm_time · 049 의 class_meta_set 다시 실행
--            (hw_dows 칸은 남아도 비어 있으면 예전과 같음)
-- ============================================================


-- ------------------------------------------------------------
--  1. 반마다 과제 요일
-- ------------------------------------------------------------
alter table public.classes add column if not exists hw_dows smallint[];
alter table public.classes drop constraint if exists classes_hw_dows_check;
alter table public.classes add constraint classes_hw_dows_check
  check (hw_dows is null or (cardinality(hw_dows) <= 7 and hw_dows <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]));

/* 과제 요일 모양 → 글자 열쇠('12345' · '23456' …) */
create or replace function public._cls_hw_key(p_hw smallint[])
returns text language sql immutable set search_path = public as $$
  select coalesce((select string_agg(x::text, '' order by x) from (select distinct x from unnest(coalesce(p_hw, '{}'::smallint[])) x where x between 0 and 6) q), '');
$$;
revoke all on function public._cls_hw_key(smallint[]) from public, anon, authenticated;

/* 규칙 한 곳 — 「평일 수업 반」 규칙을 쓸 수업 요일(1 ~ 5) 또는 null(기본 셈) (AppWeek.ruleOf 와 같은 판단) */
create or replace function public._cls_hw_rule(p_dow smallint, p_hw smallint[])
returns integer language sql immutable set search_path = public as $$
  select case when p_dow is null or p_dow not between 1 and 5 then null
              when public._cls_hw_key(p_hw) = '' then p_dow::int                                     -- 자동 = 예전 그대로
              when public._cls_hw_key(p_hw) = (select string_agg(((p_dow + i) % 7)::text, '' order by (p_dow + i) % 7) from generate_series(1, 5) i)
              then p_dow::int                                                                         -- 수업 다음 날부터 5일
              else null end;                                                                          -- 월 ~ 금 · 그 밖 = 기본 셈
$$;
revoke all on function public._cls_hw_rule(smallint, smallint[]) from public, anon, authenticated;

/* 그 학생 현강 반 규칙 — 253 과 같은 반 고르기(지금 반 먼저 · 함께 듣는 반 · 보관 · 체험 · 온라인 빼고 · 평일 수업 반) + 그 반 과제 요일 */
create or replace function public._hy_rest_dow(p_sid uuid)
returns integer language sql stable security definer set search_path = public as $$
  select public._cls_hw_rule(x.lesson_dow, x.hw_dows)
    from (select c.lesson_dow, c.hw_dows
            from public.students s
            join public.classes c on coalesce(c.kind, '') <> 'online' and not coalesce(c.archived, false)
                                 and (c.name = s.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name))
           where s.id = p_sid and c.lesson_dow between 1 and 5 and public._cls_kind(c.name) <> 'trial'
           order by (c.name = s.class_name) desc, c.name
           limit 1) x;
$$;
revoke all on function public._hy_rest_dow(uuid) from public, anon, authenticated;

/* 코치룸 반 설정 — 과제 요일 바꾸기(직원만) · p_mode: 'auto'(비움 · 예전 그대로) · 'week'(월 ~ 금) · 'after'(수업 다음 날부터 5일 · 평일 수업 반만) */
create or replace function public.class_hw_set(p_class text, p_mode text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.classes; v smallint[];
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into c from public.classes where name = btrim(coalesce(p_class, ''));
  if not found then raise exception '그 반을 찾지 못했습니다.'; end if;
  if coalesce(c.kind, '') = 'online' then raise exception '온라인 반은 과제 요일을 바꾸지 않습니다(앱 달력 그대로).'; end if;
  if p_mode = 'auto' then v := null;
  elsif p_mode = 'week' then v := array[1, 2, 3, 4, 5]::smallint[];
  elsif p_mode = 'after' then
    if c.lesson_dow is null or c.lesson_dow not between 1 and 5 then raise exception '「수업 다음 날부터 5일」은 평일 수업 반만 고를 수 있어요.'; end if;
    v := (select array_agg(((c.lesson_dow + i) % 7)::smallint order by (c.lesson_dow + i) % 7) from generate_series(1, 5) i);
  else raise exception '과제 요일을 골라 주세요.'; end if;
  update public.classes set hw_dows = v where name = c.name;
  return jsonb_build_object('ok', true, 'hw', to_jsonb(v), 'rule', public._cls_hw_rule(c.lesson_dow, v));
end;
$$;
revoke all on function public.class_hw_set(text, text) from public, anon;
grant execute on function public.class_hw_set(text, text) to authenticated;


-- ------------------------------------------------------------
--  2. 자정에 끝나는 수업
-- ------------------------------------------------------------
/* 시각 → 초 (24:00 = 86400 · 자정을 넘지 않는 비교) */
create or replace function public._hm_sec(p time)
returns integer language sql immutable set search_path = public as $$
  select case when p is null then null else extract(epoch from p)::int end;
$$;
revoke all on function public._hm_sec(time) from public, anon, authenticated;

create or replace function public._hm_time(p text, p_what text)
returns time language plpgsql immutable as $$
begin
  if coalesce(btrim(p), '') = '' then return null; end if;
  if btrim(p) = '24:00' and p_what like '끝%' then return time '24:00'; end if;   /* 257 — 자정에 끝나는 수업(끝 시각만) */
  if btrim(p) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '% 은 18:30 처럼 적어 주세요.', p_what; end if;
  return btrim(p)::time;
end;
$$;

create or replace function public.class_meta_set(p_class text, p_start text, p_end text, p_end_on date, p_staff text[], p_remind boolean, p_min integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.classes;
  st time; en time;
  ss text[];
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into c from public.classes where name = btrim(coalesce(p_class, ''));
  if not found then raise exception '그 반을 찾지 못했습니다.'; end if;
  if coalesce(btrim(p_start), '') <> '' and btrim(p_start) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '시작 시각은 18:30 처럼 적어 주세요.'; end if;
  if coalesce(btrim(p_end), '') <> '' and btrim(p_end) !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$' then raise exception '끝 시각은 22:00 처럼 적어 주세요 (자정은 24:00).'; end if;   /* 257 — 24:00 */
  st := nullif(btrim(coalesce(p_start, '')), '')::time;
  en := nullif(btrim(coalesce(p_end, '')), '')::time;
  if st is not null and en is not null and en <= st then raise exception '끝 시각은 시작 시각보다 뒤여야 합니다.'; end if;
  if coalesce(p_min, 5) not between 1 and 60 then raise exception '「끝나기 몇 분 전」은 1~60분으로 정해 주세요.'; end if;
  select coalesce(array_agg(distinct s.email), '{}') into ss from public.staff s where s.email = any(coalesce(p_staff, '{}'));
  update public.classes
     set start_time = st, end_time = en, end_on = p_end_on, staff_emails = ss,
         note_remind = coalesce(p_remind, false), remind_min = coalesce(p_min, 5)
   where name = c.name;
  return jsonb_build_object('ok', true, 'staff', to_jsonb(ss));
end;
$$;

/* 필기 · 복습 알림 시간창 — 초로 비교(24:00 + 10분이 00:10 으로 돌아가 자정에 끝나는 반은 안 나가던 것) */
do $do$
declare
  sig regprocedure := 'public._note_prepare(timestamptz, text, boolean, text, text)'::regprocedure;
  def text := pg_get_functiondef(sig);
  a1 text := $a$t >= k.end_time - make_interval(mins => k.remind_min) and t < k.end_time + interval '10 minutes'$a$;
  b1 text := $a$public._hm_sec(t) >= public._hm_sec(k.end_time) - k.remind_min * 60 and public._hm_sec(t) < public._hm_sec(k.end_time) + 600 /* 257 자정 */$a$;
  cnt int;
begin
  if position('/* 257 자정 */' in def) > 0 then return; end if;
  cnt := (length(def) - length(replace(def, a1, ''))) / length(a1);
  if cnt <> 1 then raise exception '257 — _note_prepare 모양이 예상과 달라요 (고치지 않음)'; end if;
  execute replace(def, a1, b1);
end
$do$;
revoke all on function public._note_prepare(timestamptz, text, boolean, text, text) from public, anon, authenticated;


-- ------------------------------------------------------------
--  3. 화면 · 알림에 반 과제 요일
-- ------------------------------------------------------------
create or replace function public._weekly_of(p_class text, p_student uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with c as (
    select * from public.classes where name = btrim(coalesce(p_class, '')) limit 1
  ),
  wk as (
    select week_start from (
      select week_start from public.lesson_videos v
      where v.class_name = btrim(coalesce(p_class, ''))
        and (cardinality(v.student_ids) = 0 or (p_student is not null and p_student = any(v.student_ids)))
      union
      select week_start from public.class_files f where f.class_name = btrim(coalesce(p_class, ''))
      union
      select week_start from public.lesson_summaries s where s.class_name = btrim(coalesce(p_class, '')) and s.confirmed is not null
    ) u order by week_start desc limit 26
  )
  select jsonb_build_object(
    'contact', coalesce((select btrim(c.contact) from c), ''),
    'schedule', (
      select jsonb_build_object(
        'dow', c.lesson_dow, 'extra', to_jsonb(c.extra_dows), 'first', c.first_lesson,
        'hw', case when cardinality(coalesce(c.hw_dows, '{}')) > 0 then to_jsonb(c.hw_dows) end,   /* 257 — 반 과제 요일(비면 자동) */
        'weeks', coalesce((
          select jsonb_agg(jsonb_build_object('week_start', w.week_start, 'lesson_date', w.lesson_date,
                                              'canceled', w.canceled, 'note', w.note) order by w.week_start desc)
          from (select * from public.class_weeks x where x.class_name = c.name order by x.week_start desc limit 60) w
        ), '[]'::jsonb))
      from c where c.lesson_dow is not null
    ),
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'week_start', wk.week_start,
        'lessons', (select s.confirmed from public.lesson_summaries s
                    where s.class_name = btrim(coalesce(p_class, '')) and s.week_start = wk.week_start),
        'keywords', coalesce((select s.keywords from public.lesson_summaries s
                    where s.class_name = btrim(coalesce(p_class, '')) and s.week_start = wk.week_start and s.confirmed is not null), '[]'::jsonb),
        'videos', coalesce((
          select jsonb_agg(jsonb_build_object('part', v.part, 'title', v.title, 'url', v.url,
                                              'personal', cardinality(v.student_ids) > 0)
                           order by case v.part when 'full' then 0 when '1' then 1 when '2' then 2 else 3 end, v.sort, v.created_at)
          from public.lesson_videos v
          where v.class_name = btrim(coalesce(p_class, '')) and v.week_start = wk.week_start
            and (cardinality(v.student_ids) = 0 or (p_student is not null and p_student = any(v.student_ids)))
        ), '[]'::jsonb),
        'files', coalesce((
          select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind, 'ext', f.ext, 'bytes', f.bytes,
                                              'descr', f.descr, 'pages', f.pages, 'file', f.path is not null, 'cover', f.cover <> '',
                                              'open', f.path is not null and f.pdf_open)
                           order by f.created_at, f.sort, f.name)
          from public.class_files f
          where f.class_name = btrim(coalesce(p_class, '')) and f.week_start = wk.week_start
        ), '[]'::jsonb)
      ) order by wk.week_start desc)
      from wk
    ), '[]'::jsonb)
  );
$$;
revoke all on function public._weekly_of(text, uuid) from public, anon, authenticated;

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
                        'startOn', coalesce(st.start_on::text, ''),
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


-- ------------------------------------------------------------
--  4. 반 「전국 줌 라이브」 (학생 명단 없음)
-- ------------------------------------------------------------
do $$
declare nm text := '전국 줌 라이브';
begin
  if not exists (select 1 from public.classes where name = nm) then
    /* 본 = 지금 현강 반(온라인 아님 · 보관 아님 · 수업 요일 있음 · 종강 안 함 · 체험 아님) — 반 이름을 적지 않음 */
    insert into public.classes (name, created_by, kind, lesson_dow, first_lesson, sched_by, sched_at, start_time, end_time, end_on, hw_dows,
                                review_names, review_q, contact, note_remind, remind_min, pre_remind, pre_hours, pre_praise, upd_auto,
                                send_on, use_time, use_consult, use_mogo, kings_on, finish_race, staff_emails)
    select nm, 'migration-257', '', 2, date '2026-12-29', 'migration-257', now(), time '22:00', time '24:00',
           h.end_on, array[1, 2, 3, 4, 5]::smallint[],
           coalesce(h.review_names, array['복습 TEST', '선택과목(언매) TEST']), coalesce(h.review_q, 20), coalesce(h.contact, ''),
           coalesce(h.note_remind, false), coalesce(h.remind_min, 5), coalesce(h.pre_remind, false), coalesce(h.pre_hours, 2), coalesce(h.pre_praise, true),
           coalesce(h.upd_auto, false), coalesce(h.send_on, true), coalesce(h.use_time, true), coalesce(h.use_consult, true), coalesce(h.use_mogo, true),
           coalesce(h.kings_on, false), coalesce(h.finish_race, true), coalesce(h.staff_emails, '{}')
      from (select mode() within group (order by k.end_on) as end_on,
                   mode() within group (order by k.review_names) as review_names,
                   mode() within group (order by k.review_q) as review_q,
                   mode() within group (order by k.contact) filter (where btrim(coalesce(k.contact, '')) <> '') as contact,
                   mode() within group (order by k.note_remind) as note_remind,
                   mode() within group (order by k.remind_min) as remind_min,
                   mode() within group (order by k.pre_remind) as pre_remind,
                   mode() within group (order by k.pre_hours) as pre_hours,
                   mode() within group (order by k.pre_praise) as pre_praise,
                   mode() within group (order by k.upd_auto) as upd_auto,
                   mode() within group (order by k.send_on) as send_on,
                   mode() within group (order by k.use_time) as use_time,
                   mode() within group (order by k.use_consult) as use_consult,
                   mode() within group (order by k.use_mogo) as use_mogo,
                   mode() within group (order by k.kings_on) as kings_on,
                   mode() within group (order by k.finish_race) as finish_race,
                   mode() within group (order by k.staff_emails) as staff_emails
              from public.classes k
             where coalesce(k.kind, '') <> 'online' and not coalesce(k.archived, false) and k.lesson_dow is not null and k.name <> nm
               and (k.end_on is null or k.end_on >= date '2026-12-29') and public._cls_kind(k.name) <> 'trial') h;
  end if;
  /* 앱 반 연결 — 주말 수업 현강 반들이 모두 같이 가진 앱 반 · 이미 있으면 그대로 */
  insert into public.class_app_links (class_name, app_class_id, app_title, from_d, created_by)
  select nm, l.app_class_id, l.app_title, null, 'migration-257'
    from public.class_app_links l
    join public.classes k on k.name = l.class_name
   where coalesce(k.kind, '') <> 'online' and not coalesce(k.archived, false) and k.lesson_dow in (0, 6) and k.name <> nm
     and (k.end_on is null or k.end_on >= date '2026-12-29') and public._cls_kind(k.name) <> 'trial'
     and (l.to_d is null or l.to_d >= date '2026-12-29')
     and not exists (select 1 from public.class_app_links x where x.class_name = nm)
   group by l.app_class_id, l.app_title
  having count(distinct k.name) >= 2
     and count(distinct k.name) = (select count(*) from public.classes k2
                                    where coalesce(k2.kind, '') <> 'online' and not coalesce(k2.archived, false) and k2.lesson_dow in (0, 6) and k2.name <> nm
                                      and (k2.end_on is null or k2.end_on >= date '2026-12-29') and public._cls_kind(k2.name) <> 'trial');
  update public.classes c set app_class_id = l.app_class_id
    from public.class_app_links l
   where c.name = nm and l.class_name = nm and l.app_class_id is not null and c.app_class_id is null;
end $$;

notify pgrst, 'reload schema';


-- ============================================================
--  확인 — 모두 true (학생 이름 · 번호는 나오지 않음)
-- ============================================================
select 1 as n, '반 과제 요일 칸(classes.hw_dows · 비면 자동)' as what,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'classes' and column_name = 'hw_dows')::text as ok
union all select 2, '규칙 한 곳 — 자동 월요일 수업 = 켬(1) · 화 ~ 토 = 켬 · 월 ~ 금 = 꺼짐 · 토요일 수업 = 꺼짐',
       (public._cls_hw_rule(1::smallint, null) = 1 and public._cls_hw_rule(1::smallint, array[2, 3, 4, 5, 6]::smallint[]) = 1
        and public._cls_hw_rule(2::smallint, array[1, 2, 3, 4, 5]::smallint[]) is null and public._cls_hw_rule(6::smallint, null) is null)::text
union all select 3, '지금 반들 과제 요일 그대로(새 반 말고 hw_dows 비어 있음 ' || (select count(*) from public.classes where name <> '전국 줌 라이브' and hw_dows is null) || '개)',
       (not exists (select 1 from public.classes where name <> '전국 줌 라이브' and hw_dows is not null))::text
union all select 4, '반 「전국 줌 라이브」 — 화 22:00 ~ 24:00 · 첫 수업 12/29 · 현강 · 월 ~ 금 과제',
       exists (select 1 from public.classes where name = '전국 줌 라이브' and coalesce(kind, '') = '' and lesson_dow = 2 and first_lesson = date '2026-12-29'
                 and to_char(start_time, 'HH24:MI') = '22:00' and to_char(end_time, 'HH24:MI') = '24:00' and public._cls_hw_key(hw_dows) = '12345' and not archived)::text
union all select 5, '새 반 학생 ' || (select count(*) from public.students where class_name = '전국 줌 라이브') || '명 (명단은 넣지 않음)', 'true'
union all select 6, '새 반 복습 테스트 이름 · 연락처 문구 = 현강 반들과 같음',
       (select coalesce(z.review_names = (select mode() within group (order by k.review_names) from public.classes k
                                            where coalesce(k.kind, '') <> 'online' and not k.archived and k.lesson_dow is not null and k.name <> z.name), true)
               and (btrim(z.contact) <> '' or not exists (select 1 from public.classes k where coalesce(k.kind, '') <> 'online' and not k.archived and k.lesson_dow is not null and k.name <> z.name and btrim(coalesce(k.contact, '')) <> ''))
          from public.classes z where z.name = '전국 줌 라이브')::text
union all select 7, '새 반 앱 반 연결 ' || (select count(*) from public.class_app_links where class_name = '전국 줌 라이브') || '개 (주말 현강 반들과 같은 앱 반)', 'true'
union all select 8, '끝 시각 24:00 받기(class_create · class_meta_set) · 필기 알림 시간창 초로 비교',
       (public._hm_time('24:00', '끝 시각') = time '24:00'
        and position('24:00' in pg_get_functiondef('public.class_meta_set(text, text, text, date, text[], boolean, integer)'::regprocedure)) > 0
        and position('257 자정' in pg_get_functiondef('public._note_prepare(timestamptz, text, boolean, text, text)'::regprocedure)) > 0)::text
union all select 9, '학생 · 학부모 화면 반 일정에 과제 요일(hw) · note-remind 학생 목록에 반 규칙(dow)',
       (position('hw_dows' in pg_get_functiondef('public._weekly_of(text, uuid)'::regprocedure)) > 0
        and position('_hy_rest_dow' in pg_get_functiondef('public._hws_students(text, date)'::regprocedure)) > 0
        and position('_hy_rest_dow' in pg_get_functiondef('public.pre_remind_due(timestamptz)'::regprocedure)) > 0)::text
union all select 10, '익명은 과제 요일 바꾸기 · 규칙 함수를 못 부름',
       (not has_function_privilege('anon', 'public.class_hw_set(text, text)', 'execute') and not has_function_privilege('anon', 'public._hy_rest_dow(uuid)', 'execute'))::text
order by 1;
