-- ============================================================
--  migration-225 — 문자 보내는 번호 고르기 (20261226e)
--  ★ 실행 순서 — ① git push → ② 이 SQL → ③ 함수 sms-send 다시 배포
--  · 번호 목록은 app_settings 'sms_senders' 한 곳 — { "list": [{ "num": "숫자만", "label": "이름", "def": true }] }
--    원장 계정만 더하고 지움(코치룸 「문자 발송」 → 연결 상태 → 보내는 번호) · 직원은 읽기만(고르기)
--    번호 값은 이 파일 · 저장소에 적지 않는다 — 목록이 비면 서버 Secrets 의 SOLAPI_SENDER 하나로 그대로
--  · sms-send 는 고른 번호가 이 목록(또는 SOLAPI_SENDER)에 있을 때만 쓴다 · 솔라피가 미등록 번호로 거절하면 쉬운 말 + 원문
--  · 다시 실행해도 안전(이미 있는 목록은 덮어쓰지 않음)
-- ============================================================

insert into public.app_settings (key, value) values ('sms_senders', '{"list": []}'::jsonb)
on conflict (key) do nothing;

/* 목록 정리 — 숫자만 · 0 으로 시작 9~11자리 · 이름 20자 · 같은 번호 한 번 · 10개까지 · 기본은 하나(없으면 첫 번호) */
create or replace function public._sms_senders_clean(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  out jsonb := '[]'::jsonb;
  seen text[] := '{}';
  x jsonb; n text; l text; d boolean; has_def boolean := false;
begin
  if jsonb_typeof(p) <> 'array' then return out; end if;
  for x in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(x) <> 'object' then continue; end if;
    n := regexp_replace(coalesce(x ->> 'num', ''), '\D', '', 'g');
    if n !~ '^0[0-9]{8,10}$' or n = any(seen) then continue; end if;
    l := left(btrim(regexp_replace(coalesce(x ->> 'label', ''), '[\u0000-\u001f]', '', 'g')), 20);
    d := coalesce((x ->> 'def')::boolean, false) and not has_def;
    has_def := has_def or d;
    seen := seen || n;
    out := out || jsonb_build_array(jsonb_build_object('num', n, 'label', l, 'def', d));
    exit when jsonb_array_length(out) >= 10;
  end loop;
  if jsonb_array_length(out) > 0 and not has_def then out := jsonb_set(out, '{0,def}', 'true'::jsonb); end if;
  return out;
end;
$$;
revoke all on function public._sms_senders_clean(jsonb) from public, anon, authenticated;

/* 읽기 — 로그인한 직원(고르기) · owner = 원장 계정이면 더하기 · 지우기 버튼 */
create or replace function public.sms_senders_get()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return jsonb_build_object('ok', true, 'owner', public._real_teacher(),
    'list', public._sms_senders_clean(coalesce((select value -> 'list' from public.app_settings where key = 'sms_senders'), '[]'::jsonb)));
end;
$$;
revoke all on function public.sms_senders_get() from public, anon;
grant execute on function public.sms_senders_get() to authenticated;

/* 저장 — 원장 계정만 · 목록 통째로(더하기 · 지우기 · 기본 바꾸기) */
create or replace function public.sms_senders_set(p_list jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare l jsonb;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner', 'message', '원장 계정만 보내는 번호를 더하거나 지울 수 있어요.'); end if;
  l := public._sms_senders_clean(p_list);
  insert into public.app_settings (key, value, updated_at, updated_by)
  values ('sms_senders', jsonb_build_object('list', l), now(), lower(coalesce(auth.jwt() ->> 'email', '')))
  on conflict (key) do update set value = jsonb_build_object('list', l), updated_at = now(), updated_by = excluded.updated_by;
  return jsonb_build_object('ok', true, 'owner', true, 'list', l);
end;
$$;
revoke all on function public.sms_senders_set(jsonb) from public, anon;
grant execute on function public.sms_senders_set(jsonb) to authenticated;


/* ---------- 확인 — 네 줄 모두 true ---------- */
select 1 as no, 'sms_senders 설정' as what, exists (select 1 from public.app_settings where key = 'sms_senders') as ok
union all select 2, '목록 모양(배열)', jsonb_typeof(coalesce((select value -> 'list' from public.app_settings where key = 'sms_senders'), '[]'::jsonb)) = 'array'
union all select 3, '손님은 목록 못 봄', not has_function_privilege('anon', 'public.sms_senders_get()', 'execute')
union all select 4, '손님은 저장 못 함', not has_function_privilege('anon', 'public.sms_senders_set(jsonb)', 'execute')
order by no;
