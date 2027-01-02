-- ============================================================
--  마라톤 코치룸 — 수업 시작 전에 올린 필기 = 「보강 · 복습 필기」 (migration-268-note-pre-class.sql · 20270102b)
--
--  실행 방법
--    267 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run. (여러 번 실행해도 안전하다)
--    함수 배포는 필요 없다(note-photo 함수는 photo_list 가 주는 칸을 그대로 넘긴다).
--
--  왜: 한 학생이 수업 시작 50분 전에 지난주 보강 필기 9장을 올렸는데, 「내 필기」 날짜 칸 처음 값이 오늘(가장 최근 수업일)이라
--      그날 수업 필기로 저장됐다 → 「끝나기 10분 전 필기 알림」에서 「이미 냄」으로 빠졌다.
--
--  규칙 한 곳 — _np_pre(반, 수업 날짜, 올린 시각):
--    그날 수업 필기 = 그 수업 날짜 · 반 수업 시작 시각(classes.start_time) 이후에 올린 사진만.
--    같은 날 시작 시각 전에 올린 사진 = 「보강 · 복습 필기」(pre_class) → 바로 앞 수업일(review_of · _np_review_of)에 붙여 따로 보인다.
--    시작 시각이 없는 반(온라인 반 등)은 예전 그대로(모두 그날 수업 필기).
--    사진 줄마다 표시만 둔다: pre_class(수업 시작 전에 올림) · review_of(붙일 수업 날짜)
--      — 올릴 때 · 수업 날짜를 바로잡을 때 트리거가 이 규칙으로 정한다(다른 데서 직접 바꿀 수 없음).
--
--  이 기준을 쓰는 곳 (모두 이 표시만 본다):
--    · 필기 알림(note_remind_prepare → _note_students · note_status) — 그날 수업 필기만 「냄」
--    · 코치룸 오늘(coach_today photos_week · photos_prev) · 복습 주기(coach_cycle photos_cur · photos_prev) — 수업 필기 장수만
--    · 러닝노트 · 학생 「내 필기」 · 레포트 「오늘 수업 필기」(photo_list) — pre_class · review_of 를 같이 줌 → 화면이 「보강 · 복습 필기」로 따로
--    · 코치룸 필기 노트(admin/photo.js) · 필기 코멘트(note-comment.js) · 미리보기(preview.js) — 같은 표시로 나눠 셈
--    지문 장악 · 오답정리왕(king-*)은 앱 숙제 사진 · 점수를 써서 필기 사진과 상관없음(그대로).
--
--  지우는 것 없음 · 사진 파일 · 저장 경로(path) · 수업 날짜(lesson_date) · 올린 날(uploaded_on) · 올린 시각(created_at) 그대로.
--  새 칸 두 개(pre_class · review_of)만 채운다. 학생 정보 출력 없음(맨 아래 숫자만).
--  되돌리기: drop trigger zz_note_photos_pre on public.note_photos; update public.note_photos set pre_class = false, review_of = null;
--           그리고 049(_note_students) · 156(coach_today) · 063(coach_cycle) · 258(photo_list · _photo_lesson_info) 다시 실행
-- ============================================================

/* ---------- 0. 실행 전 모습(맨 아래 확인 줄 — 사진 기록이 그대로인지) ---------- */
drop table if exists _np268;
create temp table _np268 as
  select count(*) as n,
         md5(coalesce(string_agg(id::text || '|' || path || '|' || lesson_date::text || '|' || uploaded_on::text || '|' || created_at::text || '|' || bytes::text, ',' order by id), '')) as h
    from public.note_photos;

/* ---------- 1. 표시 칸 ---------- */
alter table public.note_photos add column if not exists pre_class boolean not null default false;   -- 수업 시작 전에 올림 = 보강 · 복습 필기
alter table public.note_photos add column if not exists review_of date;                              -- 붙일 수업 날짜(바로 앞 수업일)

/* ---------- 2. 규칙 한 곳 ---------- */
create or replace function public._np_pre(p_class text, p_lesson date, p_at timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select (p_at at time zone 'Asia/Seoul')::date = p_lesson and (p_at at time zone 'Asia/Seoul')::time < c.start_time
      from public.classes c
     where c.name = btrim(coalesce(p_class, '')) and c.start_time is not null
     limit 1), false);
$$;
revoke all on function public._np_pre(text, date, timestamptz) from public, anon, authenticated;

/* 붙일 수업 날짜 — 그 반의 바로 앞 수업일(60일 안 · 수업일 규칙 한 곳 _cls_lesson_days) · 없으면 null(그 날짜 그대로 보임) */
create or replace function public._np_review_of(p_class text, p_lesson date)
returns date language sql stable security definer set search_path = public as $$
  select max(d) from public._cls_lesson_days(p_class, p_lesson - 60, p_lesson - 1) d;
$$;
revoke all on function public._np_review_of(text, date) from public, anon, authenticated;

/* 올릴 때 · 수업 날짜를 바로잡을 때만 정함(숨기기 같은 다른 고침은 그대로 둠 · 시작 시각을 나중에 바꿔도 예전 사진은 그대로)
   app.np_fill = '1' 이면(아래 3번 한 번 채우기) 다시 정함 */
create or replace function public._np_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.lesson_date is not distinct from old.lesson_date and new.class_name is not distinct from old.class_name
     and coalesce(current_setting('app.np_fill', true), '') <> '1' then
    new.pre_class := old.pre_class; new.review_of := old.review_of;
    return new;
  end if;
  new.pre_class := public._np_pre(new.class_name, new.lesson_date, new.created_at);
  new.review_of := case when new.pre_class then public._np_review_of(new.class_name, new.lesson_date) end;
  return new;
end;
$$;
revoke all on function public._np_stamp() from public, anon, authenticated;
drop trigger if exists zz_note_photos_pre on public.note_photos;
create trigger zz_note_photos_pre before insert or update on public.note_photos
  for each row execute function public._np_stamp();                       -- 이름 zz — 반 따라가기(_class_follow) · 기록 도장(note_photos_stamp) 뒤에

/* ---------- 3. 이미 올라온 사진에 한 번 채우기(표시 칸만 · 사진 · 날짜 그대로) ---------- */
drop table if exists _np268b;
create temp table _np268b as select id, student_id, lesson_date, hidden_at from public.note_photos where pre_class;   -- 실행 전 이미 표시된 것(다시 실행할 때)
select set_config('app.np_fill', '1', false);
update public.note_photos p set pre_class = true
 where public._np_pre(p.class_name, p.lesson_date, p.created_at) is distinct from p.pre_class
    or (p.pre_class and p.review_of is distinct from public._np_review_of(p.class_name, p.lesson_date));
select set_config('app.np_fill', '', false);

/* ---------- 4. 필기 알림 · 제출 현황 — 그날 수업 필기만 「냄」 (049 그대로 + not pre_class) ---------- */
create or replace function public._note_students(p_class text, p_day date)
returns table (id uuid, name text, phone text, code text, done boolean, absent boolean)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.name, regexp_replace(coalesce(s.student_phone, ''), '\D', '', 'g'), l.student_code,
         exists (select 1 from public.note_photos p where p.student_id = s.id and p.lesson_date = p_day and p.hidden_at is null and not p.pre_class),   /* 268 — 수업 시작 전 사진(보강 · 복습)은 그날 필기 아님 */
         exists (select 1 from public.entries e where e.student_id = s.id and e.week_start = p_day - (extract(isodow from p_day)::int - 1) and e.attend_status = 'absent')
    from public.students s left join public.student_links l on l.student_id = s.id
   where not s.archived and btrim(s.class_name) = btrim(coalesce(p_class, ''))
     and (s.start_on is null or s.start_on <= p_day)
     and (s.left_on is null or s.left_on >= p_day)
   order by s.name;
$$;
revoke all on function public._note_students(text, date) from public, anon, authenticated;

/* ---------- 5. 코치룸 오늘 · 복습 주기 — 수업 필기 장수만(표시 한 줄씩 · 모양이 다르면 고치지 않고 멈춤) ---------- */
do $do$
declare
  sig regprocedure; def text; cnt int;
  a1 text := 'ph.hidden_at is null';
  b1 text := 'ph.hidden_at is null and not ph.pre_class /* 268 */';
  a2 text := 'n.hidden_at is null and n.lesson_date between';
  b2 text := 'n.hidden_at is null and not n.pre_class /* 268 */ and n.lesson_date between';
begin
  sig := 'public.coach_today()'::regprocedure; def := pg_get_functiondef(sig);
  if position('not ph.pre_class /* 268 */' in def) = 0 then
    cnt := (length(def) - length(replace(def, a1, ''))) / length(a1);
    if cnt <> 2 then raise exception '268 — coach_today 모양이 예상과 달라요(%) (고치지 않음)', cnt; end if;
    execute replace(def, a1, b1);
  end if;
  sig := 'public.coach_cycle(jsonb)'::regprocedure; def := pg_get_functiondef(sig);
  if position('not n.pre_class /* 268 */' in def) = 0 then
    cnt := (length(def) - length(replace(def, a2, ''))) / length(a2);
    if cnt <> 2 then raise exception '268 — coach_cycle 모양이 예상과 달라요(%) (고치지 않음)', cnt; end if;
    execute replace(def, a2, b2);
  end if;
end
$do$;

/* ---------- 6. 학생 「내 필기」 · 레포트 — 표시를 같이 줌 · 붙인 날짜(review_of)로도 찾음 (258 그대로 + 아래) ---------- */
create or replace function public._photo_lesson_info(p_class text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public._cls_has_sched(p_class) then jsonb_build_object('sched', false)
         else jsonb_build_object(
           'sched', true,
           'today', (now() at time zone 'Asia/Seoul')::date,
           'last', public._cls_lesson_last(p_class, (now() at time zone 'Asia/Seoul')::date, 120),
           'days', coalesce((select jsonb_agg(d order by d desc)
                               from public._cls_lesson_days(p_class, (now() at time zone 'Asia/Seoul')::date - 120, (now() at time zone 'Asia/Seoul')::date) d), '[]'::jsonb))
         end
         || jsonb_build_object('start', (select to_char(c.start_time, 'HH24:MI') from public.classes c where c.name = btrim(coalesce(p_class, '')) and c.start_time is not null limit 1));   /* 268 — 수업 시작 시각(화면: 시작 전이면 「보강 · 복습 필기」로 들어간다고 알림) */
$$;
revoke all on function public._photo_lesson_info(text) from public, anon, authenticated;

create or replace function public.photo_list(p_code text, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  g jsonb := public.photo_gate(p_code);
  sid uuid;
begin
  if not (g ->> 'ok')::boolean then return g; end if;
  sid := (g ->> 'student_id')::uuid;
  return jsonb_build_object(
    'ok', true,
    'total', (select count(*) from public.note_photos where student_id = sid and hidden_at is null),
    'days',  (select count(distinct lesson_date) from public.note_photos where student_id = sid and hidden_at is null and not pre_class),   /* 268 — 수업 필기가 있는 수업 수 */
    'today_count', g -> 'today_count',
    'limit', g -> 'limit',
    'lesson', public._photo_lesson_info(coalesce(g ->> 'class_name', '')),      /* 258 — 수업 날짜 처음 값 · 수업 없는 날 알림 · 268 시작 시각 */
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.path, 'lesson_date', p.lesson_date,
                                          'width', p.width, 'height', p.height,
                                          'pre_class', p.pre_class, 'review_of', p.review_of)     /* 268 — 보강 · 복습 필기 표시 · 붙일 수업 날짜 */
                       order by p.lesson_date desc, p.created_at)
      from public.note_photos p
      where p.student_id = sid and p.hidden_at is null
        and (((p_from is null or p.lesson_date >= p_from) and (p_to is null or p.lesson_date <= p_to))
             or (p.review_of is not null and (p_from is null or p.review_of >= p_from) and (p_to is null or p.review_of <= p_to)))   /* 268 — 그 수업에 붙은 보강 · 복습 필기도 */
    ), '[]'::jsonb)
  );
end;
$$;

/* ---------- 확인 ---------- */
select '1. 표시 칸 · 규칙 함수 · 트리거' as "확인",
       (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'note_photos' and column_name = 'pre_class')
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'note_photos' and column_name = 'review_of')
        and exists (select 1 from pg_trigger where tgname = 'zz_note_photos_pre'))::text as "값"
union all select '2. 사진 기록(파일 경로 · 수업 날짜 · 올린 날 · 시각 · 크기) 그대로',
       ((select n from _np268) = (select count(*) from public.note_photos)
        and (select h from _np268) = (select md5(coalesce(string_agg(id::text || '|' || path || '|' || lesson_date::text || '|' || uploaded_on::text || '|' || created_at::text || '|' || bytes::text, ',' order by id), '')) from public.note_photos))::text
union all select '3. 표시가 규칙과 같음(다른 줄 0)',
       (not exists (select 1 from public.note_photos p where p.pre_class is distinct from public._np_pre(p.class_name, p.lesson_date, p.created_at)))::text
union all select '4. 필기 알림 · 코치룸 오늘 · 복습 주기가 새 기준',
       (position('not p.pre_class' in pg_get_functiondef('public._note_students(text, date)'::regprocedure)) > 0
        and position('not ph.pre_class /* 268 */' in pg_get_functiondef('public.coach_today()'::regprocedure)) > 0
        and position('not n.pre_class /* 268 */' in pg_get_functiondef('public.coach_cycle(jsonb)'::regprocedure)) > 0)::text
union all select '5. 보강 · 복습 필기로 나뉜 사진(장)', (select count(*) from public.note_photos where pre_class)::text
union all select '6. 그 학생 수(명)', (select count(distinct student_id) from public.note_photos where pre_class)::text
union all select '7. 그중 숨긴 사진 빼고(장)', (select count(*) from public.note_photos where pre_class and hidden_at is null)::text
union all select '8. 그날 수업 필기가 0장이 된 (학생 · 수업일) 수 — 예전엔 「냄」 · 이제 「안 냄」',
       (select count(*) from (select distinct p.student_id, p.lesson_date from public.note_photos p where p.pre_class and p.hidden_at is null) x
         where not exists (select 1 from public.note_photos q where q.student_id = x.student_id and q.lesson_date = x.lesson_date and q.hidden_at is null and not q.pre_class))::text
union all select '9. 붙일 수업 날짜를 못 찾은 사진(그 날짜 그대로 보임 · 장)', (select count(*) from public.note_photos where pre_class and review_of is null)::text
union all select '10. 이번 실행에서 새로 나뉜 사진(장)', (select count(*) from public.note_photos p where p.pre_class and not exists (select 1 from _np268b b where b.id = p.id))::text;
