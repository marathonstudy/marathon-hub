-- ============================================================
--  migration-251 — 현강 레포트 학생 알림톡: 학부모와 같은 변수로 (kakao_prepare_student · 20261229b · 250b 다음)
--
--  실행: Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--  함수 배포: kakao-send (#{수업일} · #{코드} 를 넘김). 이 SQL 전에 배포해도 된다 — 함수가 예전 줄(link)에서 코드를 꺼내 쓴다.
--
--  왜 — 솔라피 학생용 새 템플릿 「주간레포트안내_학생」은 학부모용 v2 와 같은 변수
--       #{이름} · #{수업일} · #{코드} · 버튼 [레포트 보기] = …/me/?c=#{코드}
--  1. kakao_prepare_student 줄에 code(그 학생의 학생 링크 코드 — 학부모 코드 아님) · lesson(학부모 줄과 같은 수업일 글)을 더함
--     예전 칸 date · link 는 그대로(예전 템플릿 #{날짜} · #{링크} 와도 맞게)
--  2. 건너뛰는 규칙은 그대로 — 공개 전 · 학생 링크 없음 · 학생 번호 없음 · 학부모 번호와 같은 번호(학부모 한 통만) · 이미 보냄
--  3. 대체 문자 · 하루 한도 · 보낸 기록은 그대로
--  되돌리기: migration-071 의 kakao_prepare_student 를 다시 실행 (칸 두 개가 빠질 뿐 · 함수는 link 에서 코드를 꺼냄)
--  학생 이름 · 번호 없음 · 알림톡 · 문자를 보내지 않음 · 표 바꾸기 없음
-- ============================================================

create or replace function public.kakao_prepare_student(p_week date, p_students uuid[], p_resend boolean default false, p_site text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  cfg jsonb := public._kakao_cfg();
  tpl text := public._kakao_tpl() ->> 'student';
  ids uuid[] := coalesce(p_students, '{}');
  site text := coalesce(nullif(btrim(p_site), ''), 'https://marathonstudy.github.io/marathon-hub');
  rows jsonb := '[]'::jsonb;
  skipped jsonb := '[]'::jsonb;
  s record;
  d text;
  lesson text;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if coalesce(tpl, '') = '' then return jsonb_build_object('ok', false, 'reason', 'notpl', 'message', '학생용 레포트 알림톡 템플릿 코드가 설정에 없습니다.'); end if;
  if p_week is null then raise exception '주차를 골라 주세요.'; end if;
  if cardinality(ids) = 0 then return jsonb_build_object('ok', false, 'reason', 'empty', 'message', '보낼 학생을 골라 주세요.'); end if;
  if cardinality(ids) > 100 then return jsonb_build_object('ok', false, 'reason', 'max', 'message', '한 번에 100명까지 보낼 수 있습니다.'); end if;
  if site !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._/-]*)?$' then site := 'https://marathonstudy.github.io/marathon-hub'; end if;

  for s in
    select st.id, st.name, st.student_phone, st.parent_phone, st.parent_phone2, coalesce(l.student_code, '') as code,
           p.week_start as pw, p.report_data ->> 'lessonDate' as ld
    from (select distinct on (u.id) u.id, u.ord from unnest(ids) with ordinality u(id, ord) order by u.id, u.ord) u
    join public.students st on st.id = u.id and not st.archived
    left join public.student_links l on l.student_id = st.id
    left join public.published p on p.student_id = st.id and p.week_start = p_week and p.visible
    order by u.ord
  loop
    if s.pw is null then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'unpublished'); continue; end if;
    if s.code = '' then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nolink'); continue; end if;
    if not public._phone_ok(s.student_phone) then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nophone'); continue; end if;
    d := regexp_replace(s.student_phone, '\D', '', 'g');
    if d in (regexp_replace(coalesce(s.parent_phone, ''), '\D', '', 'g'), regexp_replace(coalesce(s.parent_phone2, ''), '\D', '', 'g')) then
      skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'same'); continue;       /* 학부모 번호와 같으면 학부모 알림톡 한 통만 */
    end if;
    if not coalesce(p_resend, false) and exists (select 1 from public.kakao_log k where k.student_id = s.id and k.week_start = p_week and not k.test and k.status = 'ok' and k.target = 'student') then
      skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'already'); continue;
    end if;
    lesson := public._kdate(case when coalesce(s.ld, '') ~ '^\d{4}-\d{2}-\d{2}' then left(s.ld, 10)::date else s.pw end);   /* 학부모 줄(kakao_prepare)과 같은 글 */
    rows := rows || jsonb_build_object('student_id', s.id, 'to', d, 'name', s.name,
              'date', lesson, 'lesson', lesson,
              'code', s.code,                                     /* 학생 링크 코드 — 버튼 /me/?c=#{코드} */
              'link', site || '/me/#' || s.code);
  end loop;

  if jsonb_array_length(rows) > 0 and public._kakao_today_count() + jsonb_array_length(rows) > (cfg ->> 'dailyMax')::int then
    return jsonb_build_object('ok', false, 'reason', 'daily',
      'message', '오늘 보낼 수 있는 건수를 넘습니다 (오늘 ' || public._kakao_today_count() || '건 · 이번 ' || jsonb_array_length(rows) || '건 · 하루 ' || (cfg ->> 'dailyMax') || '건).');
  end if;
  rows := coalesce((
    select jsonb_agg(r || jsonb_build_object('log_id', lid2)) from (
      select r, public._kakao_log_new(p_week, (r ->> 'student_id')::uuid, r ->> 'to', '학생', (cfg ->> 'smsFallback')::boolean, me) lid2
        from jsonb_array_elements(rows) r) x), '[]'::jsonb);
  update public.kakao_log set target = 'student' where id in (select (r ->> 'log_id')::uuid from jsonb_array_elements(rows) r);
  return jsonb_build_object('ok', true, 'rows', rows, 'skipped', skipped, 'smsFallback', (cfg ->> 'smsFallback')::boolean, 'tpl', tpl);
end;
$$;
revoke all on function public.kakao_prepare_student(date, uuid[], boolean, text) from public, anon;
grant execute on function public.kakao_prepare_student(date, uuid[], boolean, text) to authenticated;


/* ---------- 확인 — ok 가 모두 true ---------- */
select 1 as n, '학생 줄에 code(학생 코드) · lesson(수업일) 칸' as what,
       pg_get_functiondef('public.kakao_prepare_student(date, uuid[], boolean, text)'::regprocedure) ~ '''code'', s\.code'
       and pg_get_functiondef('public.kakao_prepare_student(date, uuid[], boolean, text)'::regprocedure) ~ '''lesson'', lesson' as ok
union all select 2, '학생 코드는 student_links.student_code (학부모 hub_code 아님)',
       pg_get_functiondef('public.kakao_prepare_student(date, uuid[], boolean, text)'::regprocedure) ~ 'l\.student_code'
       and pg_get_functiondef('public.kakao_prepare_student(date, uuid[], boolean, text)'::regprocedure) !~ 'hub_code'
union all select 3, '학부모와 같은 번호는 건너뜀(학부모 한 통만) 그대로',
       pg_get_functiondef('public.kakao_prepare_student(date, uuid[], boolean, text)'::regprocedure) ~ '''reason'', ''same'''
union all select 4, '손님(anon) 못 씀 · 직원 로그인만',
       not has_function_privilege('anon', 'public.kakao_prepare_student(date, uuid[], boolean, text)', 'execute')
       and has_function_privilege('authenticated', 'public.kakao_prepare_student(date, uuid[], boolean, text)', 'execute');
