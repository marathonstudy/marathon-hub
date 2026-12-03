-- ============================================================
--  migration-139-hub-always-on.sql — 20261204a · 138 다음 · 여러 번 실행해도 안전 · 함수 배포 없음
--  코치룸 · 러닝노트(허브) 기능은 스위치 없이 늘 켜짐 (원장 원칙 2026-12-04)
--    「새 기능은 스위치(기본 꺼짐)」는 학생이 쓰는 리플릿 앱 변경에만 · 허브는 바로 적용하고 되돌리기는 git revert
--
--  하는 일 — 스위치 값을 읽던 다섯 함수가 저장된 값을 보지 않고 늘 「켜짐」을 돌려주게 다시 정의
--    134 _roster_fix_conf  명단 맞추기 · 끊긴 연결 보이기 → 켜짐 · 적용 반 = 온라인 반 전체
--    135 _note_keep_conf   레벨 설명 · 시작 N일째 · 쌓은 것 · 다시 받는 중 숨김(+ 하루 한 번 다시 받기) · 나가기 정리 → 켜짐
--    136 _online_a_conf    날짜별 영상 · 제출물 미리보기 → 켜짐
--    137 _online_b_conf    종강반 정리 · 최종본 · 멈춤 · 새 달 반 → 켜짐
--    138 _class_c_conf     반 한눈에 · 제출률 일지 · 학생 한마디 · 홍보/시연 → 켜짐
--  app_settings 에 남은 스위치 값(roster_fix · note_keep · online_a · online_b · class_c)은 지우지 않는다(아무도 읽지 않음)
--  그대로: 오류 기록(최근 7일) · 앱 부담 한도(미리보기 하루 120개 · 명단 확인 하루 1번 · 학생 글 한 시간에 한 번 등) · 원장만 누르는 버튼 · 문자 · 알림톡은 사람이 눌러야만
--  제출률 일지 — 아직 한 줄도 없으면 지난 30일을 한 번 채움(「늦게 만든 일지」 표시 · 138 의 스위치를 처음 켤 때와 같은 일)
--  되돌리기 — 134 ~ 138 의 해당 함수(_xxx_conf) 정의 부분만 다시 실행하면 저장된 스위치 값을 다시 읽음
-- ============================================================

create or replace function public._roster_fix_conf()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('roster', true, 'lost', true, 'target', 'all', 'classes', '[]'::jsonb);
$$;
revoke all on function public._roster_fix_conf() from public, anon, authenticated;

create or replace function public._note_keep_conf()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('level', true, 'start', true, 'keep', true, 'stale', true, 'exit', true);
$$;
revoke all on function public._note_keep_conf() from public, anon, authenticated;

create or replace function public._online_a_conf()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('vid2', true, 'thumbs', true);
$$;
revoke all on function public._online_a_conf() from public, anon, authenticated;

create or replace function public._online_b_conf()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ended', true, 'freeze', true, 'newmonth', true);
$$;
revoke all on function public._online_b_conf() from public, anon, authenticated;

create or replace function public._class_c_conf()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('glance', true, 'daylog', true, 'notes', true, 'promo', true);
$$;
revoke all on function public._class_c_conf() from public, anon, authenticated;

/* 제출률 일지 — 비어 있을 때만 지난 30일 한 번 채움 (이미 있는 날은 그대로) */
do $$
declare i int; t date := (now() at time zone 'Asia/Seoul')::date; n int := 0;
begin
  if to_regprocedure('public._class_day_make(date,boolean)') is not null and not exists (select 1 from public.class_day_log) then
    for i in reverse 30..1 loop n := n + public._class_day_make(t - i, true); end loop;
    if n > 0 then perform public._online_final_add('daylog_fill', n); end if;
  end if;
end;
$$;

/* ---------- 확인 표 ---------- */
select '1 명단 맞추기 · 끊긴 연결 늘 켜짐 · 온라인 반 전체' as what, (public._roster_fix_conf() ->> 'roster' = 'true' and public._roster_fix_conf() ->> 'target' = 'all')::text as ok
union all select '2 러닝노트 다섯 개 · 날짜별 영상 · 미리보기 늘 켜짐 (hub_note_flags)', (public.hub_note_flags() ->> 'level' = 'true' and public.hub_note_flags() ->> 'exit' = 'true' and public.hub_note_flags() ->> 'vid2' = 'true' and public.hub_note_flags() ->> 'thumbs' = 'true')::text
union all select '3 종강반 · 최종본 · 새 달 반 늘 켜짐', (public._online_b_conf() ->> 'freeze' = 'true' and public._online_b_conf() ->> 'newmonth' = 'true')::text
union all select '4 반 한눈에 · 일지 · 학생 한마디 · 홍보 늘 켜짐', (public._class_c_conf() ->> 'glance' = 'true' and public._class_c_conf() ->> 'notes' = 'true')::text
union all select '5 저장된 스위치 값은 지우지 않음(남아 있는 키 수)', (select count(*)::text from public.app_settings where key in ('roster_fix', 'note_keep', 'online_a', 'online_b', 'class_c'));
