-- ============================================================
--  마라톤 코치룸 — 학생용 주간 레포트 알림톡: 시험 발송 · 받는 사람 나눔 (migration-255-kakao-student-test.sql · 20261229i)
--
--  실행 방법
--    Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--  이미 있는 것(그대로 씀): 071 kakao_log.target(parent · student) · kakao_prepare_student(학생 번호 · 학생 링크 · 건너뜀 · 이미 보냄은 학생 줄로만)
--                          251 학생 줄 code(학생 링크 코드) · lesson(수업일) — 템플릿 변수 #{이름} #{수업일} #{코드} · 072 학부모 템플릿 코드 설정
--  더하는 것(없던 것만):
--    1. kakao_prepare_student_test — 학생용 알림톡 시험 발송 한 통. 받는 번호는 [설정]에 넣은 내 시험 번호(kakao_test_phones)만 · 학생 번호로는 절대 안 감
--       고른 학생 중 그 주 레포트가 공개됐고 학생 링크가 있는 첫 학생 내용(이름 · 수업일 · 학생 코드) · 주를 안 주면 가장 최근 공개 레포트
--       기록 kakao_log(test 참 · target student) — 보냄 표시 · 「이미 보냄」에 세지 않음
--    2. kakao_status — 학생마다 sno(학생 번호를 못 쓰는 까닭: none 번호 없음 · same 학부모와 같은 번호) 더함 → 발송 화면이 건너뛰는 까닭을 보여 줌
--    3. kakao_record — 보냄 표시(sent)는 학부모 알림톡만 (학생 알림톡만 보내도 학부모 줄이 「보냄」이 되지 않게) · 학생은 kakao_log target student 로
--  학생 이름 · 번호 · 코드 없음 · 알림톡 · 문자를 보내지 않음 · 표 바꾸기 없음
--  함수 배포: kakao-send (who: student 시험 발송) — 이 SQL 전에 배포하면 학생 시험 발송만 「migration-255 먼저」 안내
--  되돌리기: 071 의 kakao_status · 020 의 kakao_record 다시 실행 (kakao_prepare_student_test 는 남아도 쓰는 곳 없음)
-- ============================================================

/* ---------- 1. 학생용 알림톡 시험 발송 — 내 시험 번호로 한 통 ---------- */
create or replace function public.kakao_prepare_student_test(p_week date, p_students uuid[], p_site text default '')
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
  tphone text;
  s record;
  lid uuid;
  lesson text;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if cardinality(ids) > 100 then return jsonb_build_object('ok', false, 'reason', 'max', 'message', '한 번에 100명까지 고를 수 있습니다.'); end if;
  if site !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._/-]*)?$' then site := 'https://marathonstudy.github.io/marathon-hub'; end if;
  select phone into tphone from public.kakao_test_phones where email = me;
  if tphone is null or not public._phone_ok(tphone) then
    return jsonb_build_object('ok', false, 'reason', 'notest', 'message', '먼저 [설정]에서 내 시험 번호를 넣어 주세요.');
  end if;
  if public._kakao_today_count() + 1 > (cfg ->> 'dailyMax')::int then
    return jsonb_build_object('ok', false, 'reason', 'daily', 'message', '오늘 보낼 수 있는 건수(' || (cfg ->> 'dailyMax') || '건)를 다 썼습니다.');
  end if;
  select st.id, st.name, l.student_code as code, p.week_start as pw, p.report_data ->> 'lessonDate' as ld into s
    from public.published p
    join public.students st on st.id = p.student_id and not st.archived
    join public.student_links l on l.student_id = st.id and coalesce(l.student_code, '') <> ''
   where p.visible and (p_week is null or p.week_start = p_week)
     and (cardinality(ids) = 0 or st.id = any (ids))
   order by array_position(ids, st.id) nulls last, p.week_start desc, p.published_at desc
   limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unpublished', 'message', '그 주 레포트가 공개됐고 학생 링크가 있는 학생을 하나 골라 주세요.');
  end if;
  lesson := public._kdate(case when coalesce(s.ld, '') ~ '^\d{4}-\d{2}-\d{2}' then left(s.ld, 10)::date else s.pw end);   /* 학생 줄(251)과 같은 글 */
  insert into public.kakao_log (week_start, student_id, test, phone_last4, title, sms_fallback, created_by, target)
  values (s.pw, s.id, true, right(regexp_replace(tphone, '\D', '', 'g'), 4), '시험', (cfg ->> 'smsFallback')::boolean, me, 'student')
  returning id into lid;
  return jsonb_build_object('ok', true, 'week', s.pw, 'tpl', tpl, 'smsFallback', (cfg ->> 'smsFallback')::boolean, 'skipped', '[]'::jsonb,
    'rows', jsonb_build_array(jsonb_build_object('log_id', lid, 'student_id', s.id, 'to', regexp_replace(tphone, '\D', '', 'g'), 'name', s.name,
              'date', lesson, 'lesson', lesson, 'code', s.code, 'link', site || '/me/#' || s.code)));
end;
$$;
revoke all on function public.kakao_prepare_student_test(date, uuid[], text) from public, anon;
grant execute on function public.kakao_prepare_student_test(date, uuid[], text) to authenticated;

/* ---------- 2. 상태 — 071 그대로 + 학생 번호를 못 쓰는 까닭(sno) ---------- */
create or replace function public.kakao_status(p_week date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return jsonb_build_object(
    'ok', true,
    'week', p_week,
    'cfg', public._kakao_cfg() || jsonb_build_object('studentTpl', (public._kakao_tpl() ->> 'student') <> ''),
    'today', public._kakao_today_count(),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'phones', (select coalesce(jsonb_agg(public._phone_mask(x)), '[]'::jsonb)
                     from unnest(array[s.parent_phone, s.parent_phone2]) x where public._phone_ok(x)),
        'title', coalesce(nullif(btrim(s.parent_title), ''), '학부모님'),
        'link', coalesce(l.hub_code, '') <> '',
        'published', exists (select 1 from public.published p where p.student_id = s.id and p.week_start = p_week and p.visible),
        'last', (select jsonb_build_object('status', k.status, 'at', coalesce(k.finished_at, k.created_at), 'error', k.error, 'last4', k.phone_last4)
                   from public.kakao_log k where k.student_id = s.id and k.week_start = p_week and not k.test and k.target = 'parent'
                   order by (k.status = 'ok') desc, k.created_at desc limit 1),
        'sphone', public._phone_ok(s.student_phone)
                  and regexp_replace(s.student_phone, '\D', '', 'g') not in (regexp_replace(coalesce(s.parent_phone, ''), '\D', '', 'g'), regexp_replace(coalesce(s.parent_phone2, ''), '\D', '', 'g')),
        /* 255 — 학생 번호를 못 쓰는 까닭: none(학생 번호 없음) · same(학부모 번호와 같음 — 학부모 알림톡 한 통만) · ''(쓸 수 있음) */
        'sno', case when not public._phone_ok(s.student_phone) then 'none'
                    when regexp_replace(s.student_phone, '\D', '', 'g') in (regexp_replace(coalesce(s.parent_phone, ''), '\D', '', 'g'), regexp_replace(coalesce(s.parent_phone2, ''), '\D', '', 'g')) then 'same'
                    else '' end,
        'slink', coalesce(l.student_code, '') <> '',
        'slast', (select jsonb_build_object('status', k.status, 'at', coalesce(k.finished_at, k.created_at), 'error', k.error)
                    from public.kakao_log k where k.student_id = s.id and k.week_start = p_week and not k.test and k.target = 'student'
                    order by (k.status = 'ok') desc, k.created_at desc limit 1)
      ) order by s.class_name, s.name)
      from public.students s left join public.student_links l on l.student_id = s.id
      where not s.archived
    ), '[]'::jsonb)
  );
end;
$$;

/* ---------- 3. 결과 적기 — 020 그대로 + 보냄 표시는 학부모 알림톡만 ---------- */
create or replace function public.kakao_record(p_results jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  r jsonb;
  k public.kakao_log;
  done int := 0;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if jsonb_typeof(p_results) <> 'array' then raise exception '결과 모양이 올바르지 않습니다.'; end if;
  for r in select * from jsonb_array_elements(p_results) loop
    update public.kakao_log
       set status = case when coalesce((r ->> 'ok')::boolean, false) then 'ok' else 'fail' end,
           error = left(coalesce(r ->> 'error', ''), 200),
           message_id = left(coalesce(r ->> 'message_id', ''), 80),
           finished_at = now()
     where id = (r ->> 'log_id')::uuid and status = 'pending'
     returning * into k;
    if found then
      done := done + 1;
      if k.status = 'ok' and not k.test and k.student_id is not null and coalesce(k.target, 'parent') = 'parent' then   /* 255 — 보냄 표시(sent)는 학부모 알림톡만 · 학생 알림톡은 kakao_log(target student)로 따로 */
        insert into public.sent (week_start, student_id, via, sent_by) values (k.week_start, k.student_id, 'kakao', me)
        on conflict (week_start, student_id) do nothing;
      end if;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'done', done);
end;
$$;


/* ---------- 확인 — ok 가 모두 true ---------- */
select 1 as n, '학생 시험 발송 함수 — 내 시험 번호(kakao_test_phones)로만 · 기록 test · target student' as what,
       pg_get_functiondef('public.kakao_prepare_student_test(date, uuid[], text)'::regprocedure) ~ 'from public\.kakao_test_phones where email = me'
       and pg_get_functiondef('public.kakao_prepare_student_test(date, uuid[], text)'::regprocedure) ~ 'values \(s\.pw, s\.id, true,'
       and pg_get_functiondef('public.kakao_prepare_student_test(date, uuid[], text)'::regprocedure) ~ 'me, ''student''\)'
       and pg_get_functiondef('public.kakao_prepare_student_test(date, uuid[], text)'::regprocedure) !~ 'student_phone' as ok
union all select 2, '학생 코드는 student_links.student_code (학부모 hub_code 아님)',
       pg_get_functiondef('public.kakao_prepare_student_test(date, uuid[], text)'::regprocedure) ~ 'l\.student_code'
       and pg_get_functiondef('public.kakao_prepare_student_test(date, uuid[], text)'::regprocedure) !~ 'hub_code'
union all select 3, '발송 상태에 학생 번호 까닭(sno)',
       pg_get_functiondef('public.kakao_status(date)'::regprocedure) ~ '''sno'''
union all select 4, '보냄 표시는 학부모 알림톡만(학생 알림톡은 kakao_log target student)',
       pg_get_functiondef('public.kakao_record(jsonb)'::regprocedure) ~ 'coalesce\(k\.target, ''parent''\) = ''parent'''
union all select 5, '「이미 보냄」은 받는 쪽마다 따로(071 · 251 그대로)',
       pg_get_functiondef('public.kakao_prepare_student(date, uuid[], boolean, text)'::regprocedure) ~ 'k\.target = ''student'''
       and pg_get_functiondef('public.kakao_prepare(date, uuid[], boolean, boolean)'::regprocedure) ~ 'k\.target = ''parent'''
union all select 6, '손님(anon) 못 씀 · 직원 로그인만',
       not has_function_privilege('anon', 'public.kakao_prepare_student_test(date, uuid[], text)', 'execute')
       and has_function_privilege('authenticated', 'public.kakao_prepare_student_test(date, uuid[], text)', 'execute')
union all select 7, '학생용 · 학부모용 템플릿 코드가 설정에 있음(app_settings kakao_tpl — 값은 보이지 않음)',
       coalesce(public._kakao_tpl() ->> 'student', '') <> '' and coalesce(public._kakao_tpl() ->> 'parent', '') <> '';
