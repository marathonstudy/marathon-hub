-- ============================================================
--  migration-231-week-note.sql — 이번 주 알림장 (러닝노트 맨 위 · 학부모 링크도 같은 칸 · 코치룸 편집 · 인쇄본) (20261227g)
--
--  ★ 실행 순서 — ① git push → ② migration-230 (아직이면 221~230 차례로) → ③ 이 SQL  (배포할 함수 없음)
--    여러 번 실행해도 안전(초안은 이미 있으면 그대로). 맨 아래 「확인」 줄이 모두 true 여야 한다.
--
--  1. week_notes — 반 하나 · 주 하나(월요일)에 한 장
--       head 한 줄 머리말 · notice 공지(여러 줄) · items 이번 주 받은 자료 [{ tag must 필수 과제 · opt 선택 과제 · book 정규 교재, name, desc, pages, cover }]
--       days 요일별 스케줄 [{ d 날짜, d2 끝 날짜(이틀짜리 · 없으면 빈칸), genre 갈래, title 지문 제목, source 출처, pages 과제집 쪽수, todo 그날 할 일 }]
--       published — 공개 전에는 학생 · 학부모에게 안 보인다 (코치룸 [공개] 버튼)
--     꼬리표(tag)가 없거나 다른 값이면 저장 안 됨(트리거) · 표지(cover)는 그림 글자(data:image/…) 300KB 까지 · 자료 12개 · 스케줄 14줄까지
--     직원만 읽고 씀(코치룸) · 학생 · 학부모는 아래 함수로 자기 반 · 공개된 것만
--  2. week_note_view(개인 링크 코드) — 그 학생 반의 이번 주(또는 고른 주) 공개 알림장 + 다음 수업 + 날마다 제출 여부(앱 기록 · ✓ / 아직 / 미래 빈칸)
--       표지는 개인 링크로만 보인다(공개 주소 없음) · 원장님이 채울 빈 자료 칸(이름 없음)은 보이지 않는다
--  3. 이번 주(2026-12-28 ~ 2027-01-03) 초안 — 여의도 공날 · 목동 PGA · 반포 송림 (반 이름에 두 낱말이 다 든 반 · 공개하지 않음)
--       필수 과제 「대치_반포_1228-0103_1일_1지문_과제집」(남색 표지 1228 ~ 0103) · 선택 과제 · 정규 교재는 빈 칸(원장님이 채울 칸)
-- ============================================================

create table if not exists public.week_notes (
  id            uuid primary key default gen_random_uuid(),
  class_name    text not null,
  week          date not null,
  head          text not null default '이번 주는 이렇게 달려요',
  notice        text not null default '',
  items         jsonb not null default '[]'::jsonb,
  days          jsonb not null default '[]'::jsonb,
  published     boolean not null default false,
  published_at  timestamptz,
  updated_at    timestamptz not null default now(),
  updated_by    text not null default '',
  constraint week_notes_monday check (extract(isodow from week) = 1),
  constraint week_notes_one unique (class_name, week)
);
create index if not exists week_notes_week on public.week_notes (week);
alter table public.week_notes enable row level security;
drop policy if exists week_notes_staff on public.week_notes;
create policy week_notes_staff on public.week_notes for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.week_notes from anon;

/* 저장할 때 — 꼬리표 꼭 · 개수 · 표지 모양 · 고친 사람 · 공개 때 */
create or replace function public._week_note_check()
returns trigger language plpgsql as $$
declare it jsonb; dy jsonb;
begin
  if jsonb_typeof(new.items) <> 'array' or jsonb_array_length(new.items) > 12 then raise exception '자료는 12개까지예요'; end if;
  if jsonb_typeof(new.days) <> 'array' or jsonb_array_length(new.days) > 14 then raise exception '스케줄은 14줄까지예요'; end if;
  for it in select * from jsonb_array_elements(new.items) loop
    if coalesce(it ->> 'tag', '') not in ('must', 'opt', 'book') then
      raise exception '자료마다 꼬리표(필수 과제 · 선택 과제 · 정규 교재)를 골라 주세요';
    end if;
    if coalesce(it ->> 'cover', '') <> '' and ((it ->> 'cover') !~ '^data:image/(jpeg|png|svg\+xml);base64,' or length(it ->> 'cover') > 300000) then
      raise exception '표지 그림이 너무 크거나 모양이 달라요';
    end if;
  end loop;
  for dy in select * from jsonb_array_elements(new.days) loop
    if coalesce(dy ->> 'd', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '스케줄 날짜를 골라 주세요'; end if;
  end loop;
  new.updated_at := now();
  new.updated_by := coalesce(nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''), new.updated_by, '');
  if new.published and (tg_op = 'INSERT' or not old.published) then new.published_at := now(); end if;
  if not new.published then new.published_at := null; end if;
  return new;
end $$;
drop trigger if exists week_notes_check on public.week_notes;
create trigger week_notes_check before insert or update on public.week_notes for each row execute function public._week_note_check();

/* 학생 · 학부모 — 개인 링크 코드로 그 반 공개 알림장 */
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
  /* 다음 수업 — 오늘부터 2주 안 · 기준 요일 + 추가 요일 · 반 기간 안 */
  if k.name is not null and k.lesson_dow is not null then
    select min(x::date) into nx from generate_series(today, today + 13, interval '1 day') x
     where (extract(dow from x)::int = k.lesson_dow or extract(dow from x)::int = any(coalesce(k.extra_dows, '{}'::smallint[])))
       and (k.first_lesson is null or x::date >= k.first_lesson) and (k.end_on is null or x::date <= k.end_on);
  end if;
  /* 날마다 제출 — 앱 기록(lite.calendar) · 그날 앱 과제가 있으면 낸 것 ✓(done) / 아직(todo) · 미래 · 과제 없는 날은 빈칸 */
  select coalesce(r.lite -> 'calendar', '[]'::jsonb) into cal from public.app_records r where r.student_id = sid;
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
    'head', n.head, 'notice', n.notice,
    'items', coalesce((select jsonb_agg(i order by o) from jsonb_array_elements(n.items) with ordinality e(i, o) where btrim(coalesce(i ->> 'name', '')) <> ''), '[]'::jsonb),
    'days', n.days, 'status', st,
    'next', case when nx is null then null else jsonb_build_object('d', nx, 'start', to_char(k.start_time, 'HH24:MI'), 'end', to_char(k.end_time, 'HH24:MI')) end);
end $$;
revoke all on function public.week_note_view(text, date) from public;
grant execute on function public.week_note_view(text, date) to anon, authenticated;

-- ------------------------------------------------------------
--  3. 이번 주 초안 (공개 안 함 · 이미 있으면 그대로)
-- ------------------------------------------------------------
do $$
declare
  svg text := '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420">'
    || '<rect width="300" height="420" fill="#1F2A5C"/><rect x="18" y="18" width="264" height="384" fill="none" stroke="#C9B8FF" stroke-width="2"/>'
    || '<text x="150" y="120" fill="#C9B8FF" font-family="sans-serif" font-size="22" font-weight="700" text-anchor="middle">1일 1지문 과제집</text>'
    || '<text x="150" y="215" fill="#FFFFFF" font-family="sans-serif" font-size="40" font-weight="800" text-anchor="middle">1228 ~ 0103</text>'
    || '<text x="150" y="370" fill="#C9B8FF" font-family="sans-serif" font-size="18" text-anchor="middle">마라톤국어</text></svg>';
  cover text;
  it jsonb; dys jsonb; c record;
begin
  cover := 'data:image/svg+xml;base64,' || replace(encode(convert_to(svg, 'UTF8'), 'base64'), E'\n', '');
  it := jsonb_build_array(
    jsonb_build_object('tag', 'must', 'name', '대치_반포_1228-0103_1일_1지문_과제집', 'desc', '하루 한 지문 — 날짜에 맞춰 풀고 앱에 인증해 주세요', 'pages', '21 ~ 75쪽', 'cover', cover),
    jsonb_build_object('tag', 'opt', 'name', '', 'desc', '', 'pages', '', 'cover', '', 'fill', true),
    jsonb_build_object('tag', 'book', 'name', '', 'desc', '', 'pages', '', 'cover', '', 'fill', true));
  dys := jsonb_build_array(
    jsonb_build_object('d', '2026-12-28', 'd2', '', 'genre', '사회문화', 'title', '법적 의제', 'source', '2027 수능특강', 'pages', '21쪽', 'todo', '지문 풀고 앱에 인증'),
    jsonb_build_object('d', '2026-12-29', 'd2', '', 'genre', '현대시가', 'title', '이용악 「그리움」 · 이시영 「마음의 고향 2」', 'source', '2021학년도 수능', 'pages', '33쪽', 'todo', '지문 풀고 앱에 인증'),
    jsonb_build_object('d', '2026-12-30', 'd2', '', 'genre', '과학기술', 'title', '정보 통신과 컴퓨터 네트워크', 'source', '2022년 9월 고2 학평', 'pages', '43쪽', 'todo', '지문 풀고 앱에 인증'),
    jsonb_build_object('d', '2026-12-31', 'd2', '', 'genre', '고전소설', 'title', '옹고집전', 'source', '2027 수능특강', 'pages', '55쪽', 'todo', '지문 풀고 앱에 인증'),
    jsonb_build_object('d', '2027-01-01', 'd2', '', 'genre', '사회문화', 'title', '베카리아의 형벌론', 'source', '2022학년도 6월 모평', 'pages', '65쪽', 'todo', '지문 풀고 앱에 인증'),
    jsonb_build_object('d', '2027-01-02', 'd2', '2027-01-03', 'genre', '어휘', 'title', '어휘 마라톤 TEST 1', 'source', '', 'pages', '75쪽', 'todo', '주말 어휘 마라톤 — 테스트 보고 앱에 인증'));
  for c in
    select k.name from public.classes k
     where not k.archived
       and ((k.name like '%여의도%' and k.name like '%공날%') or (k.name like '%목동%' and k.name ilike '%PGA%') or (k.name like '%반포%' and k.name like '%송림%'))
  loop
    insert into public.week_notes (class_name, week, head, notice, items, days, published, updated_by)
    values (c.name, '2026-12-28', '이번 주는 이렇게 달려요', '', it, dys, false, '초안(migration-231)')
    on conflict (class_name, week) do nothing;
  end loop;
end $$;


-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '알림장 표 — 직원만 읽고 씀' as what,
       (to_regclass('public.week_notes') is not null and exists (select 1 from pg_policies where tablename = 'week_notes' and policyname = 'week_notes_staff')
        and not has_table_privilege('anon', 'public.week_notes', 'select'))::text as ok
union all select '꼬리표 · 표지 검사(트리거)', exists (select 1 from pg_trigger where tgname = 'week_notes_check')::text
union all select '학생 · 학부모 보기 — 개인 링크로만', (to_regprocedure('public.week_note_view(text, date)') is not null and has_function_privilege('anon', 'public.week_note_view(text, date)', 'execute'))::text
union all select '초안은 공개 안 됨', (not exists (select 1 from public.week_notes where updated_by = '초안(migration-231)' and published))::text;

-- 초안 만든 반 수 (숫자만 — 3 이면 세 반 모두 · 0 이면 반 이름을 확인해 주세요)
select count(*) as "초안 만든 반" from public.week_notes where week = '2026-12-28' and updated_by = '초안(migration-231)';
