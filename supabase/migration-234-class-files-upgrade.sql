-- ============================================================
--  migration-234-class-files-upgrade.sql — 배부 자료 업그레이드 · 알림장 대체 (20261227k)
--
--  ★ 실행 순서 — ① git push → ② 이 SQL (233 다음) → ③ move-week-notes-1228.sql (12/28 주 알림장 옮기기 · 한 번)
--    배포할 함수 없음. 여러 번 실행해도 안전. 맨 아래 「확인」 줄이 모두 true 여야 한다.
--
--  1. class_files(레포트 ① 작성의 「배부 자료 · 과제 파일」) 칸 더하기 — 표 구조는 그대로, 칼럼만
--       descr 설명(300자) · pages 쪽수(60자) · cover 표지 사진(그림 글자 data:image/… 300KB 까지 · 사람이 고른 표지)
--       sort 같은 때 넣은 자료의 순서 · path 는 비어도 됨 = 「실물 자료」(파일 없이 사진 + 이름 + 설명 · ext '' · bytes 0)
--       꼬리표(kind) — required 필수 과제 · optional 선택 과제 그대로 + book 수업(정규 교재) · gift 기타
--         예전 material(배부 자료)은 화면에서 「기타」로 보인다 (값은 그대로 · 모르는 값도 기타 — 절대 필수로 안 보임)
--       PDF 첫 장 그림(thumb_path · migration-029)은 그대로 · 표지 사진(cover)이 있으면 그것이 먼저
--  2. classes.contact — 반 문의처 한 칼럼 (233 week_notes.contact 와 같은 방식 · 300자)
--       현강 반(여의도 공날 · 목동 PGA · 반포 송림 · 대전 온율) 중 빈 반은 「김종현 선생님 … · 조연우 수석조교 …」로 채움
--       비어 있으면 화면이 지금 연구소 문구 · 고치기는 class_contact_set(반, 글) — 직원만
--  3. _weekly_of — 학생 · 학부모 화면 자료에 descr · pages · file(파일 있음) · cover(표지 있음) · 맨 위 contact
--     hub_file_covers(링크 코드, 자료 id 들) — 표지 그림은 개인 · 반 링크로만 (그 반 자료만 · 40개까지 · 공개 주소 없음)
--  4. class_file_library() — 「📂 보관함에서 꺼내기」: 지금까지 올린 자료를 이름 하나에 하나씩 · 최근 순서 (직원만 · 새 표 없음)
--  5. course_sync — 과정 자료를 반으로 복사할 때 설명 · 쪽수 · 표지 · 순서도 함께
--  6. _upd_fan — 「레포트 업데이트 문자」 기록을 한 묶음 안에서만 끌 수 있게(app.upd_quiet = '1') — 옮기기 SQL 전용
--       화면에서 자료를 더하고 지우는 것은 예전과 같다 (이미 보낸 레포트만 업데이트 문자 대상 · 073)
-- ============================================================

alter table public.class_files add column if not exists descr text not null default '';
alter table public.class_files add column if not exists pages text not null default '';
alter table public.class_files add column if not exists cover text not null default '';
alter table public.class_files add column if not exists sort  integer not null default 0;
alter table public.class_files alter column path drop not null;

alter table public.class_files drop constraint if exists class_files_kind_check;
alter table public.class_files add constraint class_files_kind_check check (kind in ('material', 'required', 'optional', 'book', 'gift'));
alter table public.class_files drop constraint if exists class_files_ext_check;
alter table public.class_files add constraint class_files_ext_check check (
  (path is not null and ext in ('pdf', 'hwp', 'hwpx', 'doc', 'docx', 'ppt', 'pptx', 'xlsx', 'jpg', 'jpeg', 'png'))
  or (path is null and ext = ''));
alter table public.class_files drop constraint if exists class_files_bytes_check;
alter table public.class_files add constraint class_files_bytes_check check (
  (path is not null and bytes between 1 and 20971520) or (path is null and bytes = 0));
alter table public.class_files drop constraint if exists class_files_descr_check;
alter table public.class_files add constraint class_files_descr_check check (char_length(descr) <= 300 and char_length(pages) <= 60);
alter table public.class_files drop constraint if exists class_files_cover_check;
alter table public.class_files add constraint class_files_cover_check check (
  cover = '' or (cover ~ '^data:image/(jpeg|png|svg\+xml);base64,[A-Za-z0-9+/=]+$' and length(cover) <= 300000));

alter table public.classes add column if not exists contact text not null default '';
alter table public.classes drop constraint if exists classes_contact_check;
alter table public.classes add constraint classes_contact_check check (char_length(contact) <= 300);

update public.classes c set contact = '김종현 선생님 010-7200-9055 · 조연우 수석조교 010-2392-0848'
 where btrim(c.contact) = '' and (
  (c.name ~ '여의도' and c.name ~ '공날') or (c.name ~* '목동' and c.name ~* 'pga') or (c.name ~ '반포' and c.name ~ '송림') or (c.name ~ '대전' and c.name ~ '온율'));

/* 반 문의처 고치기 — 직원만 · 앞뒤 공백 정리 · 빈 글이면 화면이 연구소 문구 */
create or replace function public.class_contact_set(p_name text, p_contact text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare t text := btrim(coalesce(p_contact, ''));
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if char_length(t) > 300 then raise exception '문의처는 300자까지예요'; end if;
  update public.classes set contact = t where name = btrim(coalesce(p_name, ''));
  if not found then raise exception '반을 찾지 못했습니다.'; end if;
  return jsonb_build_object('ok', true, 'contact', t);
end;
$$;
revoke all on function public.class_contact_set(text, text) from public, anon;
grant execute on function public.class_contact_set(text, text) to authenticated;

/* 학생 · 학부모 화면 자료 — 046 과 같고 자료 줄에 descr · pages · file · cover, 맨 위에 contact 만 더했다 */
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
                                              'descr', f.descr, 'pages', f.pages, 'file', f.path is not null, 'cover', f.cover <> '')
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

/* 표지 그림 — 링크로 볼 수 있는 자료(class_file_gate)만 · 40개까지 */
create or replace function public.hub_file_covers(p_code text, p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i uuid; g jsonb; cv text; out jsonb := '[]'::jsonb;
begin
  if p_code is null or p_code !~ '^[A-Za-z0-9]{16,64}$' or p_ids is null then return '[]'::jsonb; end if;
  foreach i in array p_ids[1:40] loop
    g := public.class_file_gate(p_code, i);
    if coalesce((g ->> 'ok')::boolean, false) is not true then continue; end if;
    select cover into cv from public.class_files where id = i;
    if coalesce(cv, '') <> '' then out := out || jsonb_build_object('id', i, 'cover', cv); end if;
  end loop;
  return out;
end;
$$;
revoke all on function public.hub_file_covers(text, uuid[]) from public;
grant execute on function public.hub_file_covers(text, uuid[]) to anon, authenticated;

/* 📂 보관함 — 지금까지 올린 자료(과정 복사 줄 빼고)를 이름 하나에 하나씩 · 가장 최근 것 · 최근 순서 · 직원만 */
create or replace function public.class_file_library(p_limit integer default 60)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n int := least(greatest(coalesce(p_limit, 60), 1), 200);
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.at desc)
    from (
      select * from (
        select distinct on (lower(btrim(f.name)))
               f.id, f.kind, f.name, f.descr, f.pages, f.cover, f.ext, f.mime, f.bytes, f.orig_name,
               f.path, f.thumb_path, f.thumb_bytes, f.path is not null as has_file,
               f.week_start as week, f.class_name as class, greatest(f.updated_at, f.created_at) as at
          from public.class_files f
         where f.course_src is null and btrim(f.name) <> ''
         order by lower(btrim(f.name)), greatest(f.updated_at, f.created_at) desc, f.week_start desc
      ) d order by d.at desc limit n
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.class_file_library(integer) from public, anon;
grant execute on function public.class_file_library(integer) to authenticated;

/* 과정 → 반 복사 — 033 과 같고 자료 줄에 설명 · 쪽수 · 표지 · 순서만 더했다 */
create or replace function public.course_sync(p_course uuid, p_no integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  c public.courses;
  k text;
  kw date;
  src public.week_common;
  sm public.lesson_summaries;
  m record;
  lead text;
  lead_week date;
  t record;
  n integer := 0;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into c from public.courses where id = p_course;
  if not found then raise exception '과정을 찾지 못했습니다.'; end if;
  k := public._course_key(c.name);
  kw := public._monday(public._course_round_start(c, p_no));
  select * into src from public.week_common where class_name = k and week_start = kw;
  select * into sm from public.lesson_summaries where class_name = k and week_start = kw;

  for m in select * from public._course_member_dates(p_course, p_no) order by lesson_date, class_name loop
    n := n + 1;
    if lead is null then lead := m.class_name; lead_week := m.week_start; end if;

    /* 반 공통 — 수업 내용 · 코멘트 (이 반에서 직접 고친 칸은 그대로) */
    if src.id is not null then
      insert into public.week_common (week_start, class_name) values (m.week_start, m.class_name)
      on conflict (week_start, class_name) do nothing;
      update public.week_common w set
        lessons = case when w.local ? 'lessons' then w.lessons else src.lessons end,
        comment = case when w.local ? 'comment' then w.comment else src.comment end
       where w.class_name = m.class_name and w.week_start = m.week_start
         and ((not w.local ? 'lessons' and w.lessons is distinct from src.lessons)
           or (not w.local ? 'comment' and w.comment is distinct from src.comment));
    end if;

    /* 확정된 수업 요약 — 이 반이 따로 확정한 것은 그대로 */
    if sm.class_name is not null and sm.confirmed is not null then
      insert into public.lesson_summaries (class_name, week_start, status, confirmed, confirmed_by, confirmed_at, from_course)
      values (m.class_name, m.week_start, 'confirmed', sm.confirmed, sm.confirmed_by, sm.confirmed_at, true)
      on conflict (class_name, week_start) do update set confirmed = excluded.confirmed, confirmed_by = excluded.confirmed_by,
        confirmed_at = excluded.confirmed_at, status = 'confirmed', updated_at = now()
      where public.lesson_summaries.from_course and public.lesson_summaries.confirmed is distinct from excluded.confirmed;
    end if;

    /* 수업 영상 — 과정 영상 (반 전체용만) 복사 · 고친 제목 · 순서 맞추기 · 과정에서 지운 것은 함께 빠진다(외래키) */
    update public.lesson_videos v set part = s.part, title = s.title, url = s.url, sort = s.sort, updated_at = now()
      from public.lesson_videos s
     where v.course_src = s.id and v.class_name = m.class_name and v.week_start = m.week_start
       and (v.part, v.title, v.url, v.sort) is distinct from (s.part, s.title, s.url, s.sort);
    insert into public.lesson_videos (class_name, week_start, part, title, url, sort, created_by, updated_by, course_src)
    select m.class_name, m.week_start, s.part, s.title, s.url, s.sort, s.created_by, s.updated_by, s.id
      from public.lesson_videos s
     where s.class_name = k and s.week_start = kw and cardinality(s.student_ids) = 0
       and not exists (select 1 from public.lesson_videos v where v.course_src = s.id and v.class_name = m.class_name and v.week_start = m.week_start);

    /* 자료 · 과제 파일 — 같은 보관 파일을 가리키는 줄만 더한다 (파일은 하나) */
    update public.class_files f set name = s.name, kind = s.kind, thumb_path = s.thumb_path, thumb_bytes = s.thumb_bytes,
           descr = s.descr, pages = s.pages, cover = s.cover, sort = s.sort, updated_at = now()
      from public.class_files s
     where f.course_src = s.id and f.class_name = m.class_name and f.week_start = m.week_start
       and (f.name, f.kind, f.thumb_path, f.descr, f.pages, f.cover, f.sort) is distinct from (s.name, s.kind, s.thumb_path, s.descr, s.pages, s.cover, s.sort);
    insert into public.class_files (class_name, week_start, kind, name, orig_name, ext, mime, bytes, path, created_by, created_name, thumb_path, thumb_bytes, course_src, descr, pages, cover, sort)
    select m.class_name, m.week_start, s.kind, s.name, s.orig_name, s.ext, s.mime, s.bytes, s.path, s.created_by, s.created_name, s.thumb_path, s.thumb_bytes, s.id, s.descr, s.pages, s.cover, s.sort
      from public.class_files s
     where s.class_name = k and s.week_start = kw
       and not exists (select 1 from public.class_files f where f.course_src = s.id and f.class_name = m.class_name and f.week_start = m.week_start);
  end loop;

  /* 복습테스트 — 첫 반(가장 이른 수업일)의 시험 목록을 다른 반에 맞춘다. 마감은 반마다 그 반 수업일 */
  if lead is not null then
    perform public._review_ensure_all(lead, lead_week);
    for m in select * from public._course_member_dates(p_course, p_no) where class_name <> lead loop
      perform public._review_ensure_all(m.class_name, m.week_start);
      for t in select * from public.review_tests where class_name = lead and week_start = lead_week loop
        insert into public.review_tests (class_name, week_start, lesson_date, q_count, test_name, sort_no, extra, off)
        values (m.class_name, m.week_start, m.lesson_date, t.q_count, t.test_name, t.sort_no, true, t.off)
        on conflict (class_name, week_start, test_name) do nothing;
        update public.review_tests x set off = t.off, updated_at = now()
         where x.class_name = m.class_name and x.week_start = m.week_start and x.test_name = t.test_name and x.off <> t.off
           and not exists (select 1 from public.review_submissions s where s.test_id = x.id);
      end loop;
      /* 첫 반에 없는 시험은 끈다 (아무도 안 냈을 때만) */
      update public.review_tests x set off = true, updated_at = now()
       where x.class_name = m.class_name and x.week_start = m.week_start and not x.off
         and not exists (select 1 from public.review_tests y where y.class_name = lead and y.week_start = lead_week and y.test_name = x.test_name)
         and not exists (select 1 from public.review_submissions s where s.test_id = x.id);
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'classes', n, 'key', k, 'week', kw);
end;
$$;

/* 업데이트 문자 기록 — 073 과 같고 맨 앞 「이번 묶음은 알리지 않음」만 더했다 */
create or replace function public._upd_fan(p_class text, p_week date, p_kind text, p_ref text, p_op text, p_size integer, p_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  /* 20261227k — 옮기기 · 정리 SQL 이 한 묶음(begin … commit) 안에서만 켠다. 화면 저장에는 영향 없음 */
  if coalesce(current_setting('app.upd_quiet', true), '') = '1' then return; end if;
  insert into public.report_upd_ev (week_start, student_id, class_name, kind, ref, op, size)
  select p_week, s.id, s.class_name, p_kind, coalesce(p_ref, ''), p_op, coalesce(p_size, 0)
    from public.students s join public.sent t on t.student_id = s.id and t.week_start = p_week
   where s.class_name = p_class and not s.archived
     and (cardinality(coalesce(p_ids, '{}')) = 0 or s.id = any(p_ids));
end;
$$;
revoke all on function public._upd_fan(text, date, text, text, text, integer, uuid[]) from public, anon, authenticated;


-- ============================================================
--  확인 — 아홉 줄 모두 true
-- ============================================================
select 1 as no, '배부 자료 새 칸(설명 · 쪽수 · 표지 · 순서)' as what,
       ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'class_files' and column_name in ('descr', 'pages', 'cover', 'sort')) = 4) as ok
union all select 2, '실물 자료(파일 없이) 받음', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'class_files' and column_name = 'path' and is_nullable = 'YES')
union all select 3, '꼬리표 넷(수업 · 필수 · 선택 · 기타)', (position('gift' in (select pg_get_constraintdef(oid) from pg_constraint where conname = 'class_files_kind_check')) > 0)
union all select 4, '반 문의처 칸', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'classes' and column_name = 'contact')
union all select 5, '학생 화면 자료에 설명 · 문의처', (position('descr' in pg_get_functiondef('public._weekly_of(text, uuid)'::regprocedure)) > 0
                                              and position('contact' in pg_get_functiondef('public._weekly_of(text, uuid)'::regprocedure)) > 0)
union all select 6, '표지는 링크로만(anon 은 함수로만 · 표는 RLS)', has_function_privilege('anon', 'public.hub_file_covers(text, uuid[])', 'execute')
                                              and (select relrowsecurity from pg_class where oid = 'public.class_files'::regclass)
union all select 7, '보관함은 직원만', not has_function_privilege('anon', 'public.class_file_library(integer)', 'execute')
union all select 8, '과정 복사에 설명 · 표지', (position('s.descr' in pg_get_functiondef('public.course_sync(uuid, integer)'::regprocedure)) > 0)
union all select 9, '옮기기 때 업데이트 문자 기록 끄기', (position('upd_quiet' in pg_get_functiondef('public._upd_fan(text, date, text, text, text, integer, uuid[])'::regprocedure)) > 0);

-- 현강 반 문의처 (0 이어야 함 — 빈 현강 반이 없음)
select count(*) as "문의처 빈 현강 반" from public.classes c where not c.archived and btrim(c.contact) = '' and (
  (c.name ~ '여의도' and c.name ~ '공날') or (c.name ~* '목동' and c.name ~* 'pga') or (c.name ~ '반포' and c.name ~ '송림') or (c.name ~ '대전' and c.name ~ '온율'));
