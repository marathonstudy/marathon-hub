/* ============================================================
   migration-221 — 학생 글에 <br> 글자가 그대로 보이던 문제 (20261226a · 220 다음 · 다시 실행해도 안전)

   ★ 실행 순서 — ① git push → ② 이 SQL → ③ supabase/check-final-1225.sql (12 줄) · 함수 배포 없음
      (화면은 캐시 20261226a 의 assets/utext.js 가 같은 규칙으로 정리 — push 뒤 바로 적용)

   마라톤 앱은 학생 글 줄바꿈을 <br> 로 저장(이스케이프된 &lt;br&gt; 도 섞임) — DB 원문(app_records · sub_notes)은 그대로 두고 내보낼 때만 정리
   1. public.utext(글) — <br> 계열(대소문자 · 슬래시 · 공백 · &lt;br&gt; · &amp;lt;br&amp;gt;) → 줄바꿈 · 문단 닫는 태그 → 줄바꿈 · 그 밖의 태그 지움
      · &nbsp; &lt; &gt; &quot; &apos; &#39; &amp; → 글자 · 빈 줄은 한 줄까지 · 앞뒤 공백 · (assets/utext.js UText.clean 과 같은 규칙)
   2. public._utext_j(jsonb) — 학생 글 칸(msg · sp · im · qa · fb · ai · message · self_praise · improvement · quiz_answer …)만 정리 · 고칠 것이 없으면 그대로
   3. 학생 글을 내보내는 함수는 이름 그대로 두고 결과만 정리(원래 함수는 「이름__raw」로 · 권한 같음 · 손님은 __raw 직접 못 부름)
      화면 · 코치룸: hub_app_record · hub_sub_notes · staff_deep_diary · sub_notes_day · sub_notes_days · sub_notes_yday · yearend_records · note_check_view_staff
      체험 · 사례: hub_trial · staff_trial · case_view(사본 만들기 staff_case_make 는 hub_app_record 를 거쳐 정리된 글로)
      문자 · AI 왕 선정에 넘기는 글: sms_app_notes · king_report_inputs · staff_best_input
      뒤에 이 함수들을 다시 만드는 migration 을 돌리면 이 SQL 을 한 번 더 돌리면 됨(감싼 것은 건너뜀)
   학생 정보 · 번호 · 키 없음 · 지우는 표 없음
   ============================================================ */

create or replace function public.utext(p text)
returns text language plpgsql immutable set search_path = public as $$
declare s text := p; m text; n int;
begin
  if s is null then return null; end if;
  if s ~* '<\s*/?\s*br|</?[a-z!]|&(amp;)?(lt|gt|nbsp|amp|quot|apos|#[0-9]{1,6});' then
    s := regexp_replace(s, '&(amp;)?lt;\s*/?\s*br\s*/?\s*&(amp;)?gt;', E'\n', 'gi');
    s := regexp_replace(s, '<\s*/?\s*br\s*/?\s*>', E'\n', 'gi');
    s := regexp_replace(s, '<\s*/\s*(p|div|li|h[1-6])\s*>', E'\n', 'gi');
    s := regexp_replace(s, '</?[a-zA-Z!][^<>]*>', '', 'g');
    s := regexp_replace(s, '&nbsp;', ' ', 'gi');
    s := regexp_replace(s, '&lt;', '<', 'gi');
    s := regexp_replace(s, '&gt;', '>', 'gi');
    s := regexp_replace(s, '&quot;', '"', 'gi');
    s := regexp_replace(s, '&apos;', '''', 'gi');
    while s ~ '&#[0-9]{1,6};' loop                                          /* &#숫자; → 글자(없는 글자 · 대리 영역은 지움) */
      m := substring(s from '&#([0-9]{1,6});'); n := m::int;
      s := replace(s, '&#' || m || ';', case when n between 1 and 1114111 and n not between 55296 and 57343 then chr(n) else '' end);
    end loop;
    s := regexp_replace(s, '&amp;', '&', 'gi');
  end if;
  s := replace(replace(s, E'\r\n', E'\n'), E'\r', E'\n');
  s := replace(s, chr(160), ' ');
  s := regexp_replace(s, '[ \t]+\n', E'\n', 'g');
  s := regexp_replace(s, '\n[ \t]+\n', E'\n\n', 'g');
  s := regexp_replace(s, '\n{3,}', E'\n\n', 'g');
  return btrim(s, E' \t\n');
end;
$$;
grant execute on function public.utext(text) to anon, authenticated, service_role;

create or replace function public._utext_keys() returns text[] language sql immutable as $$
  select array['msg', 'sp', 'im', 'qa', 'fb', 'ai', 'message', 'self_praise', 'improvement', 'quiz_answer',
               'studentMessage', 'selfPraise', 'quizAnswer', 'learningComment', 'marathonyComment', 'feedback', 'teacherFeedback'];
$$;

create or replace function public._utext_walk(p jsonb, k text default null)
returns jsonb language plpgsql immutable set search_path = public as $$
declare t text := jsonb_typeof(p);
begin
  if t = 'string' then
    if k = any(public._utext_keys()) then return to_jsonb(public.utext(p #>> '{}')); end if;
    return p;
  elsif t = 'array' then
    return coalesce((select jsonb_agg(public._utext_walk(e, k) order by n) from jsonb_array_elements(p) with ordinality x(e, n)), '[]'::jsonb);
  elsif t = 'object' then
    return coalesce((select jsonb_object_agg(e.key, public._utext_walk(e.value, e.key)) from jsonb_each(p) e), '{}'::jsonb);
  end if;
  return p;
end;
$$;

/* 고칠 것이 없으면(대부분) 그대로 — 글 전체에서 한 번만 봄 */
create or replace function public._utext_j(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  if p is null or p::text !~* '<\s*/?\s*br|</?[a-z!]|&(amp;)?(lt|gt|nbsp|amp|quot|apos|#[0-9]{1,6});' then return p; end if;
  return public._utext_walk(p, null);
end;
$$;
grant execute on function public._utext_j(jsonb) to anon, authenticated, service_role;

/* ---------- 내보내는 함수 감싸기 — 이름 · 인자 · 기본값 · 권한 그대로 · 결과만 정리 ---------- */
do $$
declare
  fn text; o oid; r oid; src text; args text; idargs text; callargs text; vol text; a record; acl aclitem[];
  names text[] := array['hub_app_record', 'hub_sub_notes', 'staff_deep_diary', 'sub_notes_day', 'sub_notes_days', 'sub_notes_yday', 'yearend_records',
                        'note_check_view_staff', 'hub_trial', 'staff_trial', 'case_view', 'sms_app_notes', 'king_report_inputs', 'staff_best_input'];
begin
  foreach fn in array names loop
    select p.oid into o from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = fn and p.prorettype = 'jsonb'::regtype order by p.oid desc limit 1;
    if o is null then raise notice '221 — % 없음 · 건너뜀', fn; continue; end if;
    src := pg_get_functiondef(o);
    if position('_utext_j(public.' || fn || '__raw(' in src) > 0 then continue; end if;      /* 이미 감쌈 */
    idargs := pg_get_function_identity_arguments(o);
    args := pg_get_function_arguments(o);
    select string_agg(quote_ident(x.nm), ', ' order by x.i) into callargs
      from (select unnest(p.proargnames) nm, generate_subscripts(p.proargnames, 1) i from pg_proc p where p.oid = o) x;
    select case p.provolatile when 'i' then 'immutable' when 's' then 'stable' else 'volatile' end, p.proacl into vol, acl from pg_proc p where p.oid = o;
    execute format('drop function if exists public.%I(%s)', fn || '__raw', idargs);
    execute format('alter function public.%I(%s) rename to %I', fn, idargs, fn || '__raw');
    execute format('create function public.%I(%s) returns jsonb language sql %s security definer set search_path = public as %L',
                   fn, args, vol, 'select public._utext_j(public.' || fn || '__raw(' || coalesce(callargs, '') || '))');
    /* 권한 — 원래 함수와 같게 · 원래 함수(__raw)는 손님 · 직원이 직접 못 부름 */
    execute format('revoke all on function public.%I(%s) from public', fn, idargs);
    if acl is null then
      execute format('grant execute on function public.%I(%s) to public', fn, idargs);
    else
      for a in select x.grantee, x.privilege_type from aclexplode(acl) x where x.privilege_type = 'EXECUTE' loop
        if a.grantee = 0 then execute format('grant execute on function public.%I(%s) to public', fn, idargs);
        else execute format('grant execute on function public.%I(%s) to %I', fn, idargs, (select rolname from pg_roles where oid = a.grantee));
        end if;
      end loop;
    end if;
    execute format('revoke all on function public.%I(%s) from public', fn || '__raw', idargs);
    begin execute format('revoke all on function public.%I(%s) from anon, authenticated', fn || '__raw', idargs); exception when others then null; end;
  end loop;
end $$;

notify pgrst, 'reload schema';

/* ---------- 확인 ---------- */
select 1 as no, '정리 함수 — 「잘했어요<br>다음엔<BR/>더&lt;br&gt;열심히」 → 세 줄' as what,
       public.utext('잘했어요<br>다음엔<BR/>더&lt;br&gt;열심히') = E'잘했어요\n다음엔\n더\n열심히' as ok
union all select 2, '엔티티 · 태그 · 빈 줄', public.utext('A&nbsp;&amp;&nbsp;B<b>굵게</b><br><br><br><br>C &lt; D') = E'A & B굵게\n\nC < D'
union all select 3, '학생 글 칸만 정리(다른 칸 그대로)',
       public._utext_j('{"history":[{"msg":"가<br/>나","title":"<b>그대로</b>"}]}'::jsonb) = '{"history":[{"msg":"가\n나","title":"<b>그대로</b>"}]}'::jsonb
union all select 4, '내보내는 함수 감쌈(' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                                               where n.nspname = 'public' and p.proname like '%\_\_raw' escape '\' and p.prorettype = 'jsonb'::regtype) || '개)',
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like '%\_\_raw' escape '\') >= 10
union all select 5, '손님은 원래 함수(__raw) 직접 못 부름',
       not has_function_privilege('anon', 'public.hub_app_record__raw(text)', 'execute') and has_function_privilege('anon', 'public.hub_app_record(text)', 'execute');
