-- ============================================================
--  migration-258 — 필기 사진 수업 날짜 · 수업 영상 줌 녹화 링크 (20261229m)
--
--  [필기 사진 수업 날짜]
--    문제: 러닝노트 「수업 필기 올리기」의 수업 날짜 처음 값이 오늘이라, 다음 날 올리면 수업이 없는 날로 저장됐다
--          (토요일 수업을 일요일에 · 월요일 수업을 화요일에 · 화 22:00 ~ 24:00 수업을 자정 넘어).
--          또 트리거(_photo_stamp)가 lesson_date 고치기를 늘 옛 값으로 되돌려, DB 에서 바로잡아도 그대로 돌아갔다.
--    규칙 한 곳 — _cls_lesson_days(반, 시작, 끝) : 그 반 수업일 목록
--          (수업 요일 · 추가 요일 · 첫 수업 · 종강일 · 그 주 휴강 · 그 주만 바꾼 날 — 러닝노트 Lesson.of 와 같은 셈)
--          _cls_lesson_on · _cls_lesson_last · _cls_lesson_near 는 모두 이것만 쓴다.
--    · photo_list  — 'lesson' { sched, last(오늘까지 가장 최근 수업일), days(최근 120일 수업일) } 를 같이 준다 → 화면 처음 값
--    · photo_lesson(code, date) — 올리기 전에 그 날이 수업일인지 · 아니면 가장 가까운 수업일(오늘까지)
--    · photo_add   — 미래 날짜 · 그 반 수업일이 아닌 날은 막음(reason 'not_lesson' · suggest 가장 가까운 수업일).
--                    수업 요일이 없는 반(온라인 반 등)은 예전 그대로(오늘이나 지난 날 · 400일 안)
--    · _photo_stamp — lesson_date 를 바꿀 수 있게(그 반 수업일 · 오늘이나 지난 날만 · 아니면 막음). uploaded_on · 경로(path)는 그대로
--    · 이미 잘못 들어간 필기 바로잡기 — photo_redate_log 에 옛 날짜 · 새 날짜를 남기고 옮김(되돌릴 수 있음)
--        ① 반 「전국 줌 라이브」의 2026-12-30 필기 → 2026-12-29 (요청한 것)
--        ② 다른 반 — 그 반 수업일이 아닌 날로 저장됐고, 그 날이 올린 날과 같은(처음 값 오늘을 그대로 쓴) 필기만
--           → 3일 안의 가장 가까운 지난 수업일로. 3일 안에 수업일이 없으면 옮기지 않고 확인 줄에 숫자만 보임
--        사진 파일 · 저장 경로(path) · 올린 날(uploaded_on)은 바꾸지 않는다
--
--  [수업 영상 줌 녹화 링크]
--    lesson_videos.url — 유튜브 주소만 받던 검사(lesson_videos_url_check)를 _vid_url_ok 한 곳으로:
--      유튜브(youtube.com · youtu.be · 300자) 또는 줌 녹화 공유 링크(https://*.zoom.us/rec/share/… · rec/play/… · 600자)
--
--  지우는 것 없음 · 학생 정보 없음 · 사진 파일 그대로 · 다른 표 그대로.
--  되돌리기: 옮긴 필기는 update note_photos p set lesson_date = l.old_date from photo_redate_log l where l.photo_id = p.id;
-- ============================================================

/* ---------- 1. 수업일 — 규칙 한 곳 ---------- */
create or replace function public._cls_lesson_days(p_class text, p_from date, p_to date)
returns setof date
language sql
stable
security definer
set search_path = public
as $$
  select d::date
    from public.classes c
   cross join generate_series(greatest(p_from, coalesce(c.first_lesson, p_from)), least(p_to, coalesce(c.end_on, p_to)), interval '1 day') d
    left join public.class_weeks o on o.class_name = c.name and o.week_start = d::date - (extract(isodow from d)::int - 1)
   where c.name = btrim(coalesce(p_class, '')) and c.lesson_dow is not null
     and p_from is not null and p_to is not null
     and not coalesce(o.canceled, false)
     and ((case when o.lesson_date is not null then d::date = o.lesson_date else extract(dow from d)::int = c.lesson_dow end)
          or extract(dow from d)::int = any(coalesce(c.extra_dows, '{}'::smallint[])))
   order by 1;
$$;

/* 수업 요일을 정한 반인가 (아니면 날짜 검사 없이 예전 그대로) */
create or replace function public._cls_has_sched(p_class text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c where c.name = btrim(coalesce(p_class, '')) and c.lesson_dow is not null);
$$;

create or replace function public._cls_lesson_on(p_class text, p_day date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public._cls_lesson_days(p_class, p_day, p_day));
$$;

/* p_day 까지(그날 포함) 가장 최근 수업일 — p_back 일 안 */
create or replace function public._cls_lesson_last(p_class text, p_day date, p_back integer default 120)
returns date language sql stable security definer set search_path = public as $$
  select max(d) from public._cls_lesson_days(p_class, p_day - greatest(coalesce(p_back, 120), 0), p_day) d;
$$;

/* p_day 에 가장 가까운 수업일(p_max 까지 · 같으면 앞날) */
create or replace function public._cls_lesson_near(p_class text, p_day date, p_max date)
returns date language sql stable security definer set search_path = public as $$
  select d from public._cls_lesson_days(p_class, p_day - 120, least(p_day + 120, p_max)) d
   order by abs(d - p_day), d limit 1;
$$;

/* 화면에 줄 것 — sched · last(오늘까지 가장 최근) · days(최근 120일) */
create or replace function public._photo_lesson_info(p_class text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public._cls_has_sched(p_class) then jsonb_build_object('sched', false)
         else jsonb_build_object(
           'sched', true,
           'today', (now() at time zone 'Asia/Seoul')::date,
           'last', public._cls_lesson_last(p_class, (now() at time zone 'Asia/Seoul')::date, 120),
           'days', coalesce((select jsonb_agg(d order by d desc)
                               from public._cls_lesson_days(p_class, (now() at time zone 'Asia/Seoul')::date - 120, (now() at time zone 'Asia/Seoul')::date) d), '[]'::jsonb))
         end;
$$;

revoke all on function public._cls_lesson_days(text, date, date) from public, anon, authenticated;
revoke all on function public._cls_has_sched(text) from public, anon, authenticated;
revoke all on function public._cls_lesson_on(text, date) from public, anon, authenticated;
revoke all on function public._cls_lesson_last(text, date, integer) from public, anon, authenticated;
revoke all on function public._cls_lesson_near(text, date, date) from public, anon, authenticated;
revoke all on function public._photo_lesson_info(text) from public, anon, authenticated;

/* ---------- 2. 올리기 전 확인 — 그 날이 수업일인지 · 아니면 가장 가까운 수업일 ---------- */
create or replace function public.photo_lesson(p_code text, p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  g jsonb := public.photo_gate(p_code);
  cls text;
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if not (g ->> 'ok')::boolean then return g; end if;
  cls := coalesce(g ->> 'class_name', '');
  if p_date is null or p_date > today then
    return jsonb_build_object('ok', false, 'reason', 'date', 'suggest', public._cls_lesson_last(cls, today, 120));
  end if;
  if not public._cls_has_sched(cls) or public._cls_lesson_on(cls, p_date) then return jsonb_build_object('ok', true); end if;
  return jsonb_build_object('ok', false, 'reason', 'not_lesson', 'suggest', public._cls_lesson_near(cls, p_date, today));
end;
$$;
revoke all on function public.photo_lesson(text, date) from public, anon, authenticated;
grant execute on function public.photo_lesson(text, date) to service_role;

/* ---------- 3. photo_add — 그 반 수업일만 (015 그대로 + 수업일 검사) ---------- */
create or replace function public.photo_add(
  p_code text, p_lesson_date date, p_path text, p_bytes integer, p_width integer, p_height integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  g jsonb := public.photo_gate(p_code);
  sid uuid;
  cls text;
  today date := (now() at time zone 'Asia/Seoul')::date;
  n integer;
  row public.note_photos;
begin
  if not (g ->> 'ok')::boolean then return g; end if;
  if not (g ->> 'can_write')::boolean then return jsonb_build_object('ok', false, 'reason', 'parent'); end if;
  sid := (g ->> 'student_id')::uuid;
  cls := coalesce(g ->> 'class_name', '');
  if p_lesson_date is null or p_lesson_date > today or p_lesson_date < today - 400 then
    return jsonb_build_object('ok', false, 'reason', 'date');
  end if;
  /* 258 — 그 반 수업일이 아닌 날은 막음(수업 요일 없는 반은 예전 그대로) */
  if public._cls_has_sched(cls) and not public._cls_lesson_on(cls, p_lesson_date) then
    return jsonb_build_object('ok', false, 'reason', 'not_lesson', 'suggest', public._cls_lesson_near(cls, p_lesson_date, today));
  end if;
  if p_path is null or position(sid::text || '/' in p_path) <> 1 or p_path !~ '\.jpg$' then
    return jsonb_build_object('ok', false, 'reason', 'path');
  end if;
  perform pg_advisory_xact_lock(hashtext('note_photos:' || sid::text));
  select count(*) into n from public.note_photos where student_id = sid and uploaded_on = today;
  if n >= 10 then return jsonb_build_object('ok', false, 'reason', 'limit'); end if;
  insert into public.note_photos (student_id, class_name, lesson_date, uploaded_on, path, bytes, width, height)
  values (sid, cls, p_lesson_date, today, p_path, p_bytes, p_width, p_height)
  returning * into row;
  return jsonb_build_object('ok', true, 'id', row.id, 'today_count', n + 1);
end;
$$;

/* ---------- 4. photo_list — 006 그대로 + lesson ---------- */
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
    'days',  (select count(distinct lesson_date) from public.note_photos where student_id = sid and hidden_at is null),
    'today_count', g -> 'today_count',
    'limit', g -> 'limit',
    'lesson', public._photo_lesson_info(coalesce(g ->> 'class_name', '')),      /* 258 — 수업 날짜 처음 값 · 수업 없는 날 알림 */
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.path, 'lesson_date', p.lesson_date,
                                          'width', p.width, 'height', p.height)
                       order by p.lesson_date desc, p.created_at)
      from public.note_photos p
      where p.student_id = sid and p.hidden_at is null
        and (p_from is null or p.lesson_date >= p_from)
        and (p_to is null or p.lesson_date <= p_to)
    ), '[]'::jsonb)
  );
end;
$$;

/* ---------- 5. _photo_stamp — 수업 날짜는 고칠 수 있게(그 반 수업일 · 오늘이나 지난 날만) · 나머지는 245 그대로 ---------- */
create or replace function public._photo_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.id := old.id;
  if coalesce(current_setting('app.student_merge', true), '') <> '1' then new.student_id := old.student_id; end if;   /* 245 — 학생 합치기 · 취소 때만 */
  if coalesce(current_setting('app.class_rename', true), '') <> '1' then new.class_name := old.class_name; end if;
  /* 258 — 수업 날짜 바로잡기(예전에는 늘 옛 값으로 되돌림) · 미래 · 그 반 수업일이 아닌 날은 막음 */
  if new.lesson_date is distinct from old.lesson_date then
    if new.lesson_date is null or new.lesson_date > (now() at time zone 'Asia/Seoul')::date
       or (public._cls_has_sched(new.class_name) and not public._cls_lesson_on(new.class_name, new.lesson_date)) then
      raise exception '필기 수업 날짜는 그 반 수업일(오늘이나 지난 날)만 고를 수 있습니다.';
    end if;
  end if;
  new.uploaded_on := old.uploaded_on; new.path := old.path;
  new.bytes := old.bytes; new.width := old.width; new.height := old.height; new.created_at := old.created_at;
  if new.hidden_at is not null and old.hidden_at is null then
    new.hidden_at := now(); new.hidden_by := public._staff_name();
  elsif new.hidden_at is null then
    new.hidden_by := null;
  else
    new.hidden_at := old.hidden_at; new.hidden_by := old.hidden_by;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

/* ---------- 6. 이미 잘못 들어간 필기 바로잡기 (기록을 남기고 옮김 · 다시 돌려도 같음) ---------- */
create table if not exists public.photo_redate_log (
  id         bigint generated always as identity primary key,
  photo_id   uuid not null,
  class_name text not null default '',
  old_date   date not null,
  new_date   date not null,
  why        text not null default '',
  at         timestamptz not null default now()
);
alter table public.photo_redate_log enable row level security;
revoke all on public.photo_redate_log from anon, authenticated;

do $fix$
declare
  r record;
  nd date;
begin
  for r in
    select p.id, p.class_name, p.lesson_date, p.uploaded_on
      from public.note_photos p
     where public._cls_has_sched(p.class_name)
       and not public._cls_lesson_on(p.class_name, p.lesson_date)
     order by p.created_at
  loop
    nd := null;
    if r.class_name = '전국 줌 라이브' and r.lesson_date = date '2026-12-30' then
      nd := date '2026-12-29';                                                  /* ① 요청한 것 */
    elsif r.lesson_date = r.uploaded_on then
      nd := public._cls_lesson_last(r.class_name, r.lesson_date - 1, 2);       /* ② 3일 안 가장 가까운 지난 수업일 */
    end if;
    continue when nd is null or not public._cls_lesson_on(r.class_name, nd);
    insert into public.photo_redate_log (photo_id, class_name, old_date, new_date, why)
    values (r.id, r.class_name, r.lesson_date, nd, case when r.class_name = '전국 줌 라이브' then 'zoom-1230' else 'next-day' end);
    update public.note_photos set lesson_date = nd where id = r.id;
  end loop;
end
$fix$;

/* ---------- 7. 수업 영상 — 유튜브 또는 줌 녹화 공유 링크 (규칙 한 곳) ---------- */
create or replace function public._vid_url_ok(u text)
returns boolean language sql immutable as $$
  select coalesce(u ~* '^https://([a-z0-9-]+\.)?(youtube\.com|youtu\.be)/[^\s<>"'']+$' and length(u) <= 300, false)
      or coalesce(u ~* '^https://([a-z0-9-]+\.)*zoom\.us/rec/(share|play)/[^\s<>"'']+$' and length(u) <= 600, false);
$$;
alter table public.lesson_videos drop constraint if exists lesson_videos_url_check;
alter table public.lesson_videos add constraint lesson_videos_url_check check (public._vid_url_ok(url));

notify pgrst, 'reload schema';

-- ============================================================
--  확인 — 1 ~ 7 은 true · 8 ~ 10 은 숫자 (학생 이름 · 번호는 나오지 않음)
-- ============================================================
select 1 as n, '수업일 규칙 한 곳(_cls_lesson_days) · 올리기 전 확인(photo_lesson)' as what,
       (exists (select 1 from pg_proc where proname = '_cls_lesson_days') and exists (select 1 from pg_proc where proname = 'photo_lesson'))::text as ok
union all select 2, '익명은 수업일 함수 · 올리기 확인을 못 부름',
       (not has_function_privilege('anon', 'public.photo_lesson(text, date)', 'execute')
        and not has_function_privilege('anon', 'public._cls_lesson_days(text, date, date)', 'execute'))::text
union all select 3, '반 「전국 줌 라이브」 — 12/29(화) 수업일 · 12/30(수) 아님',
       (not exists (select 1 from public.classes where name = '전국 줌 라이브')
        or (public._cls_lesson_on('전국 줌 라이브', date '2026-12-29') and not public._cls_lesson_on('전국 줌 라이브', date '2026-12-30')))::text
union all select 4, '반 「전국 줌 라이브」 2026-12-30 필기 남은 것 없음',
       (not exists (select 1 from public.note_photos where class_name = '전국 줌 라이브' and lesson_date = date '2026-12-30'))::text
union all select 5, '옮긴 필기 — 사진 경로 · 올린 날 그대로(옮긴 기록과 같은 사진 수)',
       ((select count(*) from public.photo_redate_log l join public.note_photos p on p.id = l.photo_id and p.lesson_date = l.new_date
          and p.uploaded_on >= l.new_date) = (select count(*) from public.photo_redate_log))::text
union all select 6, '수업 영상 — 줌 녹화 링크 받음 · 유튜브 그대로 · 다른 주소 막음',
       (public._vid_url_ok('https://us02web.zoom.us/rec/share/AbC-dEf_123.XyZ?startTime=1') and public._vid_url_ok('https://youtu.be/AbCdEf12345')
        and public._vid_url_ok('https://www.youtube.com/watch?v=AbCdEf12345') and not public._vid_url_ok('https://example.com/rec/share/x')
        and not public._vid_url_ok('http://zoom.us/rec/share/x') and not public._vid_url_ok('https://zoom.us/j/123'))::text
union all select 7, '있던 수업 영상 모두 새 검사 통과',
       (not exists (select 1 from public.lesson_videos where not public._vid_url_ok(url)))::text
union all select 8, '옮긴 필기 — 줌 반 12/30 → 12/29 (장)',
       (select count(*)::text from public.photo_redate_log where why = 'zoom-1230')
union all select 9, '옮긴 필기 — 다른 반 다음 날 올림 → 지난 수업일 (장 · 반 수)',
       (select count(*) || '장 · ' || count(distinct class_name) || '반' from public.photo_redate_log where why = 'next-day')
union all select 10, '수업일 아닌 날로 남은 필기(3일 안에 수업일 없음 · 날짜를 직접 고른 것 — 확인만)',
       (select count(*)::text from public.note_photos p where public._cls_has_sched(p.class_name) and not public._cls_lesson_on(p.class_name, p.lesson_date))
order by 1;
