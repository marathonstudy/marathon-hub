-- ============================================================
--  migration-232-week-note-gift.sql — 이번 주 알림장 고치기 둘 (20261227h)
--
--  ★ 실행 순서 — ① git push → ② migration-231 (아직이면 221~231 차례로) → ③ 이 SQL  (배포할 함수 없음 · 표 구조 그대로)
--    여러 번 실행해도 안전. 맨 아래 「확인」 줄이 모두 true 여야 한다.
--
--  1. 꼬리표에 gift(🎁 개강 선물) 더하기 — 저장 검사(_week_note_check)가 must · opt · book · gift 를 받는다
--  2. 「다음 수업」 — 오늘 기준이 아니라 보고 있는 주(월 ~ 일) 안의 첫 수업 · 그 주에 수업이 없으면 그 주 다음 첫 수업
--       (12/28 주 알림장에 12/27(일)이 나오던 문제)
--     week_note_view 는 이 두 곳 말고 231 과 같다
-- ============================================================

create or replace function public._week_note_check()
returns trigger language plpgsql as $$
declare it jsonb; dy jsonb;
begin
  if jsonb_typeof(new.items) <> 'array' or jsonb_array_length(new.items) > 12 then raise exception '자료는 12개까지예요'; end if;
  if jsonb_typeof(new.days) <> 'array' or jsonb_array_length(new.days) > 14 then raise exception '스케줄은 14줄까지예요'; end if;
  for it in select * from jsonb_array_elements(new.items) loop
    if coalesce(it ->> 'tag', '') not in ('must', 'opt', 'book', 'gift') then
      raise exception '자료마다 꼬리표(필수 과제 · 선택 과제 · 정규 교재 · 개강 선물)를 골라 주세요';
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
    'head', n.head, 'notice', n.notice,
    'items', coalesce((select jsonb_agg(i order by o) from jsonb_array_elements(n.items) with ordinality e(i, o) where btrim(coalesce(i ->> 'name', '')) <> ''), '[]'::jsonb),
    'days', n.days, 'status', st,
    'next', case when nx is null then null else jsonb_build_object('d', nx, 'start', to_char(k.start_time, 'HH24:MI'), 'end', to_char(k.end_time, 'HH24:MI')) end);
end $$;

/* 표는 직원만 그대로 — 바깥(anon)에서 직접 읽기 막음 (231 과 같음 · 다시 해도 안전) */
revoke all on public.week_notes from anon;

-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '꼬리표 gift(개강 선물) 받음' as what, (position('''gift''' in pg_get_functiondef('public._week_note_check()'::regprocedure)) > 0)::text as ok
union all select '다음 수업 — 보고 있는 주 기준', (position('generate_series(wk, wk + 20' in pg_get_functiondef('public.week_note_view(text, date)'::regprocedure)) > 0)::text
union all select '학생 · 학부모 보기 — 개인 링크로만 그대로', (has_function_privilege('anon', 'public.week_note_view(text, date)', 'execute') and not has_table_privilege('anon', 'public.week_notes', 'select'))::text;
