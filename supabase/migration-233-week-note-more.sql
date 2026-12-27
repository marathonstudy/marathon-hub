-- ============================================================
--  migration-233-week-note-more.sql — 알림장 2차 (20261227i)
--
--  ★ 실행 순서 — ① git push → ② migration-232 (아직이면 221~232 차례로) → ③ 이 SQL  (배포할 함수 없음)
--    여러 번 실행해도 안전. 맨 아래 「확인」 줄이 모두 true 여야 한다.
--
--  1. 자료 12개 → 20개까지 (_week_note_check) · 꼬리표 안내 글 「개강 선물」 → 「기타」(값은 gift 그대로)
--  2. 문의처 칸 — week_notes 에 칼럼 하나(contact text · 기본 '') 만 더함 (다른 표 구조는 그대로)
--       알림장마다 고칠 수 있는 「궁금한 점은 … 로 물어봐 주세요」 · 비어 있으면 화면이 연구소 기본 문구를 쓴다
--       현강 반(여의도 공날 · 목동 PGA · 반포 송림 · 대전 온율) 알림장 중 문의처가 빈 것은 선생님 · 수석조교 문의처로 채움
--       week_note_view 가 contact 를 함께 준다 (이 한 곳 말고 232 와 같다)
--  3. week_note_library() — 「📂 보관함에서 꺼내기」: 지금까지 알림장에 쓴 자료를 이름 하나에 하나씩 · 최근 쓴 순서 (직원만 · 새 표 없음)
-- ============================================================

alter table public.week_notes add column if not exists contact text not null default '';

create or replace function public._week_note_check()
returns trigger language plpgsql as $$
declare it jsonb; dy jsonb;
begin
  if jsonb_typeof(new.items) <> 'array' or jsonb_array_length(new.items) > 20 then raise exception '자료는 20개까지예요'; end if;
  if jsonb_typeof(new.days) <> 'array' or jsonb_array_length(new.days) > 14 then raise exception '스케줄은 14줄까지예요'; end if;
  for it in select * from jsonb_array_elements(new.items) loop
    if coalesce(it ->> 'tag', '') not in ('must', 'opt', 'book', 'gift') then
      raise exception '자료마다 꼬리표(필수 과제 · 선택 과제 · 정규 교재 · 기타)를 골라 주세요';
    end if;
    if coalesce(it ->> 'cover', '') <> '' and ((it ->> 'cover') !~ '^data:image/(jpeg|png|svg\+xml);base64,' or length(it ->> 'cover') > 300000) then
      raise exception '표지 그림이 너무 크거나 모양이 달라요';
    end if;
  end loop;
  for dy in select * from jsonb_array_elements(new.days) loop
    if coalesce(dy ->> 'd', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '스케줄 날짜를 골라 주세요'; end if;
  end loop;
  if length(coalesce(new.contact, '')) > 300 then raise exception '문의처는 300자까지예요'; end if;
  new.contact := btrim(coalesce(new.contact, ''));
  new.updated_at := now();
  new.updated_by := coalesce(nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''), new.updated_by, '');
  if new.published and (tg_op = 'INSERT' or not old.published) then new.published_at := now(); end if;
  if not new.published then new.published_at := null; end if;
  return new;
end $$;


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
    'head', n.head, 'notice', n.notice, 'contact', coalesce(n.contact, ''),
    'items', coalesce((select jsonb_agg(i order by o) from jsonb_array_elements(n.items) with ordinality e(i, o) where btrim(coalesce(i ->> 'name', '')) <> ''), '[]'::jsonb),
    'days', n.days, 'status', st,
    'next', case when nx is null then null else jsonb_build_object('d', nx, 'start', to_char(k.start_time, 'HH24:MI'), 'end', to_char(k.end_time, 'HH24:MI')) end);
end $$;


/* 자료 보관함 — 새 표 없이 week_notes 에 저장된 자료에서 모아 옴 · 같은 이름(앞뒤 빈칸 · 대소문자 무시)은 가장 최근 것 하나 */
create or replace function public.week_note_library(p_limit int default 80)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 쓸 수 있어요'; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.at desc, x.wk desc)
      from (
        select d.j, d.at, d.wk from (
          select distinct on (lower(btrim(i ->> 'name')))
                 jsonb_build_object('tag', coalesce(i ->> 'tag', ''), 'name', btrim(i ->> 'name'), 'desc', coalesce(i ->> 'desc', ''),
                                    'pages', coalesce(i ->> 'pages', ''), 'cover', coalesce(i ->> 'cover', ''), 'week', w.week, 'class', w.class_name) as j,
                 w.updated_at as at, w.week as wk
            from public.week_notes w, jsonb_array_elements(w.items) i
           where btrim(coalesce(i ->> 'name', '')) <> ''
           order by lower(btrim(i ->> 'name')), w.updated_at desc, w.week desc
        ) d
        order by d.at desc, d.wk desc
        limit greatest(1, least(coalesce(p_limit, 80), 200))
      ) x), '[]'::jsonb);
end $$;
revoke all on function public.week_note_library(int) from public;
revoke all on function public.week_note_library(int) from anon;
grant execute on function public.week_note_library(int) to authenticated;

/* 현강 반 문의처 기본값 — 비어 있는 것만 (원장님이 이미 적은 것은 그대로) */
update public.week_notes w set contact = '김종현 선생님 010-7200-9055 · 조연우 수석조교 010-2392-0848'
 where coalesce(w.contact, '') = '' and ((w.class_name like '%여의도%' and w.class_name like '%공날%') or (w.class_name like '%목동%' and w.class_name ilike '%PGA%') or (w.class_name like '%반포%' and w.class_name like '%송림%') or (w.class_name like '%대전%' and w.class_name like '%온율%'));

/* 표는 직원만 그대로 — 바깥(anon)에서 직접 읽기 막음 (231 과 같음 · 다시 해도 안전) */
revoke all on public.week_notes from anon;

-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '자료 20개까지' as what, (position('> 20 then' in pg_get_functiondef('public._week_note_check()'::regprocedure)) > 0)::text as ok
union all select '문의처 칸(contact) — 칼럼 하나', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'week_notes' and column_name = 'contact')::text
union all select '학생 · 학부모 보기에 문의처', (position('''contact''' in pg_get_functiondef('public.week_note_view(text, date)'::regprocedure)) > 0 and has_function_privilege('anon', 'public.week_note_view(text, date)', 'execute'))::text
union all select '자료 보관함 — 직원만', (to_regprocedure('public.week_note_library(int)') is not null and not has_function_privilege('anon', 'public.week_note_library(int)', 'execute'))::text
union all select '표는 바깥에서 직접 못 읽음', (not has_table_privilege('anon', 'public.week_notes', 'select'))::text;

-- 현강 반 알림장 중 문의처가 아직 빈 것 (0 이어야 함)
select count(*) as "문의처 빈 현강 알림장" from public.week_notes w where coalesce(w.contact, '') = '' and ((w.class_name like '%여의도%' and w.class_name like '%공날%') or (w.class_name like '%목동%' and w.class_name ilike '%PGA%') or (w.class_name like '%반포%' and w.class_name like '%송림%') or (w.class_name like '%대전%' and w.class_name like '%온율%'));
