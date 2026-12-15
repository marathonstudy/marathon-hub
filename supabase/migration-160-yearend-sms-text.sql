-- ============================================================
--  migration-160-yearend-sms-text.sql — 20261215f · 159 다음 · 여러 번 실행해도 됨 · 함수(edge) 배포는 kakao-send(잔액 확인 · 잔액 부족 표시)
--  「🏁 결산」 1월 신청 문자(광고) 문구
--   · 호칭 — 학생 문자 「이름+아/야」 → 「이름 학습자님」 · 학부모 문자는 「이름 학생 학부모님」
--   · 문구를 코치룸 결산 창 ⚙ 에서 고침 — app_settings 'yearend' smsTpl { student, parent } · 변수 {이름} {날수} {레포트링크} {신청링크} {마감일} {수신거부}
--     비어 있으면 아래 처음 값 · (광고)로 시작 · 「무료수신거부 {수신거부}」 줄은 빼지 못함(저장 막음 · 보낼 때도 처음 값으로)
--   · 글을 만드는 곳은 그대로 _yearend_sms_text 하나(159 _yearend_prepare_core 가 부름 · 화면 미리보기는 assets/year-sum.js 같은 규칙)
-- ============================================================

create or replace function public._yearend_sms_default(p_target text)
returns text language sql immutable as $$
  select case when p_target = 'student' then
    E'(광고)[마라톤국어] 1월 윈터 마라톤 신청이 열렸습니다.\n{이름} 학습자님은 2026년 {날수}일을 달렸습니다. 올해 기록은 아래 레포트에서 볼 수 있습니다.\n레포트: {레포트링크}\n{마감일}까지 신청하면 국어 정밀 진단과 1:1 분석 리포트를 드립니다.\n신청하기: {신청링크}\n무료수신거부 {수신거부}'
  else
    E'(광고)[마라톤국어] 1월 윈터 마라톤 신청이 열렸습니다.\n{이름} 학생 학부모님, {이름} 학생은 2026년 {날수}일을 달렸습니다. 올해 기록은 아래 레포트에서 보실 수 있습니다.\n레포트: {레포트링크}\n{마감일}까지 신청하시면 국어 정밀 진단과 1:1 분석 리포트를 드립니다.\n신청하기: {신청링크}\n무료수신거부 {수신거부}'
  end;
$$;

/* 저장된 문구(153 _yearend_cfg 는 정해진 칸만 돌려줘서 따로 읽음) */
create or replace function public._yearend_sms_tpl()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('student', coalesce(btrim(v #>> '{smsTpl,student}'), ''), 'parent', coalesce(btrim(v #>> '{smsTpl,parent}'), ''))
  from (select coalesce((select value from public.app_settings where key = 'yearend'), '{}'::jsonb) v) x;
$$;
revoke all on function public._yearend_sms_tpl() from public, anon, authenticated;

/* 문구가 지켜야 할 것 — (광고)로 시작 · 무료수신거부 {수신거부} · 1000자 · 꺾쇠 없음 */
create or replace function public._yearend_sms_ok(p text)
returns boolean language sql immutable as $$
  select coalesce(p, '') ~ '^\(광고\)' and position('무료수신거부 {수신거부}' in coalesce(p, '')) > 0 and length(p) <= 1000 and p !~ '[<>]';
$$;

/* 글 하나뿐인 원본(153 을 고침 · 같은 이름 · 같은 칸) — 설정 문구(없거나 규칙에 안 맞으면 처음 값) + 변수 */
create or replace function public._yearend_sms_text(p_target text, p_name text, p_year integer, p_total text, p_link text, p_apply text, p_deadline text, p_optout text)
returns text language plpgsql stable security definer set search_path = public as $$
declare t text := public._yearend_sms_tpl() ->> case when p_target = 'student' then 'student' else 'parent' end;
begin
  if not public._yearend_sms_ok(t) then t := public._yearend_sms_default(p_target); end if;
  return replace(replace(replace(replace(replace(replace(t,
    '{이름}', coalesce(p_name, '')), '{날수}', regexp_replace(coalesce(p_total, ''), '일$', '')), '{레포트링크}', coalesce(p_link, '')),
    '{신청링크}', coalesce(p_apply, '')), '{마감일}', coalesce(p_deadline, '')), '{수신거부}', coalesce(p_optout, ''));
end;
$$;
revoke all on function public._yearend_sms_text(text, text, integer, text, text, text, text, text) from public, anon, authenticated;

/* ⚙ 문구 저장 — 직원 · 빈 글이면 처음 값으로 되돌림 · 규칙에 안 맞으면 막음 */
create or replace function public.yearend_sms_tpl_set(p_student text, p_parent text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s text := btrim(replace(coalesce(p_student, ''), E'\r', '')); p text := btrim(replace(coalesce(p_parent, ''), E'\r', ''));
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  if s <> '' and not public._yearend_sms_ok(s) then raise exception '학생 문구는 (광고)로 시작하고 「무료수신거부 {수신거부}」 줄이 있어야 해요(1000자 안 · 꺾쇠 없이).'; end if;
  if p <> '' and not public._yearend_sms_ok(p) then raise exception '학부모 문구는 (광고)로 시작하고 「무료수신거부 {수신거부}」 줄이 있어야 해요(1000자 안 · 꺾쇠 없이).'; end if;
  insert into public.app_settings (key, value) values ('yearend', jsonb_build_object('smsTpl', jsonb_build_object('student', s, 'parent', p)))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb) || jsonb_build_object('smsTpl', jsonb_build_object('student', s, 'parent', p));
  return jsonb_build_object('ok', true, 'student', s <> '', 'parent', p <> '');
end;
$$;
revoke all on function public.yearend_sms_tpl_set(text, text) from public, anon;
grant execute on function public.yearend_sms_tpl_set(text, text) to authenticated;

/* 설정 읽기(153 + smsTpl · 처음 값) */
create or replace function public.yearend_cfg_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c jsonb := public._yearend_cfg(); kc jsonb := public._kakao_cfg(); own boolean := public._real_teacher(); tp text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select phone into tp from public.kakao_test_phones where email = lower(coalesce(auth.jwt() ->> 'email', ''));
  return jsonb_build_object('owner', own,
    'tpl', case when own then c -> 'tpl' else '{}'::jsonb end,
    'tplSet', jsonb_build_object('ys_full', c #>> '{tpl,ys_full}' <> '', 'yp_full', c #>> '{tpl,yp_full}' <> '', 'ys_base', c #>> '{tpl,ys_base}' <> '', 'yp_base', c #>> '{tpl,yp_base}' <> ''),
    'apply', c ->> 'apply', 'deadline', c ->> 'deadline', 'optout', c ->> 'optout',
    'smsTpl', public._yearend_sms_tpl(),
    'smsDefault', jsonb_build_object('student', public._yearend_sms_default('student'), 'parent', public._yearend_sms_default('parent')),
    'testPhone', public._phone_mask(tp), 'dailyMax', (kc ->> 'dailyMax')::int,
    'todayKt', public._kakao_today_count() + public._online_report_today() + public._yearend_today('kt'), 'todaySms', public._yearend_today('sms'),
    'night', public._yearend_night(), 'now', public._yearend_now());
end;
$$;
revoke all on function public.yearend_cfg_get() from public, anon;
grant execute on function public.yearend_cfg_get() to authenticated;

-- 확인
select '1 처음 문구 · 학습자님' as what, (public._yearend_sms_text('student', '가짜', 2026, '12일', 'L', 'A', 'D', '080') like '%가짜 학습자님은 2026년 12일을%')::text as ok
union all select '2 학부모 호칭', (public._yearend_sms_text('parent', '가짜', 2026, '12일', 'L', 'A', 'D', '080') like E'%\n가짜 학생 학부모님, %')::text
union all select '3 문구 저장 함수', (to_regprocedure('public.yearend_sms_tpl_set(text, text)') is not null)::text
union all select '4 (광고) · 수신거부 규칙', (not public._yearend_sms_ok('안녕 무료수신거부 {수신거부}') and not public._yearend_sms_ok('(광고) 안녕') and public._yearend_sms_ok('(광고) 안녕' || E'\n' || '무료수신거부 {수신거부}'))::text;
