-- ============================================================
--  migration-164-app-home-link.sql — 20261216e · 163 다음 · 여러 번 실행해도 안전 · 그다음 함수 app-home-link 새로 배포
--  마라톤 앱 학생 홈 맨 위 「내 러닝노트」 상자 (앱 연결 통로 · assets/app-home-link.js)
--
--  흐름: 앱 서버가 APP_HOME_LINK_SECRET 으로 「앱 학생번호 + 만료 시각(5분)」에 서명 → iframe /me/?app=<서명>&embed=app
--        → 함수 app-home-link 가 서명 · 만료를 확인하고 아래 함수(서버 전용 · service_role)로 학생을 찾는다. 비밀값은 DB 에 없다.
--  1. 일회용 — 한 번 쓴 서명은 app_home_link_used 에 적어 두고 다시 오면 「없음」 (만료 10분 지난 줄은 저절로 지움)
--     저장하는 것: 서명 글자 · 만료 시각뿐 (앱 학생번호 · 학생 · 이름 · 코드는 저장하지 않는다)
--  2. 학생 찾기 — 지금 쓰는 앱 학생번호 연결(student_links.app_user_id · migration-102) 그대로 · 퇴원(보관) 학생은 없음
--     늘 「학생 링크」 코드 — 없으면 하나 만든다(기존 학부모 링크 · 다른 링크는 그대로) · 학부모 링크로는 열지 않는다
--  3. 끄기 스위치는 앱 쪽(system_settings)에서 — 이 통로는 코치룸 「앱 러닝노트」(app_note · ?e= 앱 모드) 스위치와 따로다
--  기존 표 · 함수는 바꾸지 않는다 (새 표 하나 · 새 함수 하나)
-- ============================================================

create table if not exists public.app_home_link_used (
  sig    text primary key,
  exp_at timestamptz not null
);
alter table public.app_home_link_used enable row level security;
revoke all on public.app_home_link_used from public, anon, authenticated;

/* 서명 확인이 끝난 뒤 함수 app-home-link 만 부른다 → { state: ok, code } | { state: used | none } */
create or replace function public.app_home_link_open(p_uid bigint, p_sig text, p_exp bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l record; s record; code text;
begin
  if p_uid is null or p_uid <= 0 or coalesce(p_sig, '') !~ '^[A-Za-z0-9_-]{40,90}$' or p_exp is null then
    return jsonb_build_object('state', 'none');
  end if;
  delete from public.app_home_link_used where exp_at < now() - interval '10 minutes';
  insert into public.app_home_link_used (sig, exp_at) values (p_sig, to_timestamp(p_exp)) on conflict (sig) do nothing;
  if not found then return jsonb_build_object('state', 'used'); end if;
  select * into l from public.student_links where app_user_id = p_uid limit 1;
  if not found then return jsonb_build_object('state', 'none'); end if;
  select * into s from public.students where id = l.student_id;
  if not found or s.archived then return jsonb_build_object('state', 'none'); end if;
  code := l.student_code;
  if coalesce(code, '') = '' then
    code := replace(gen_random_uuid()::text, '-', '');
    update public.student_links set student_code = code, student_issued_at = now() where student_id = s.id and student_code is null;
    select student_code into code from public.student_links where student_id = s.id;
  end if;
  if coalesce(code, '') = '' then return jsonb_build_object('state', 'none'); end if;
  return jsonb_build_object('state', 'ok', 'code', code);
end;
$$;
revoke all on function public.app_home_link_open(bigint, text, bigint) from public, anon, authenticated;
grant execute on function public.app_home_link_open(bigint, text, bigint) to service_role;

/* ---------- 확인 (네 줄 모두 true · 마지막 줄은 숫자) ---------- */
select '1 일회용 표 app_home_link_used' as what, (to_regclass('public.app_home_link_used') is not null)::text as ok
union all select '2 표 잠금(RLS)', (select relrowsecurity::text from pg_class where oid = 'public.app_home_link_used'::regclass)
union all select '3 함수 서버 전용(로그인 없이 못 부름)', (not has_function_privilege('anon', 'public.app_home_link_open(bigint,text,bigint)', 'execute'))::text
union all select '4 앱 학생번호 연결된 학생 수', (select count(*)::text from public.student_links where app_user_id is not null);
