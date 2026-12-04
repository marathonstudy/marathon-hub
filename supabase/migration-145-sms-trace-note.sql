-- ============================================================
--  마라톤 코치룸 — 학부모 문자 「앱 안내」 한 줄 이름을 「풀이 흔적」으로 (migration-145-sms-trace-note.sql · 20261204i)
--
--  실행 방법
--    144 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run.
--  여러 번 실행해도 안전하다. 학생 · 기록 · 보낸 문자는 바꾸지 않는다. 함수 배포는 필요 없다. 실제로 보내지 않는다.
--
--  문자 칸 #{앱 안내} — 「과제를 더 자세히 보시려면 레포트의 '12월 제출 과제 전부 보기'를 눌러 주세요」 →
--                      「과제를 더 자세히 보시려면 레포트의 '12월 풀이 흔적 보기'를 눌러 주세요」
--  달은 144 그대로(그 학생 반 기준 · 시즌 반 「파이널 VOL.1」 · 현강 · 달 모름은 달 없이 「'풀이 흔적 보기'」)
--  러닝노트 버튼 이름과 같다(assets/hub.js 기록 탭 「12월 풀이 흔적 보기 ↗」 · 홈 바로가기 「풀이 흔적 보기 ↗」)
--  sms_prepare · sms_app_notes 는 144 그대로(이 두 함수가 부르는 문구 함수만 고친다)
--  알림톡 템플릿(주간레포트안내 · 카카오 승인 본문)은 건드리지 않는다. 키는 쓰지 않는다.
--  되돌리기: 144 의 _sms_app_note 두 개 정의를 다시 실행
-- ============================================================

create or replace function public._sms_app_note(p_class text)
returns text language sql stable security definer set search_path = public as $$
  select '과제를 더 자세히 보시려면 레포트의 ''' || public._sms_app_label(p_class) || '풀이 흔적 보기''를 눌러 주세요';
$$;
revoke all on function public._sms_app_note(text) from public, anon, authenticated;

/* 반을 모를 때 · 현강 — 달 없이 */
create or replace function public._sms_app_note()
returns text language sql immutable as $$ select '과제를 더 자세히 보시려면 레포트의 ''풀이 흔적 보기''를 눌러 주세요'::text; $$;
revoke all on function public._sms_app_note() from public, anon, authenticated;


-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '144 가 먼저 있음(_sms_app_label · sms_app_notes)' as what, (to_regprocedure('public._sms_app_label(text)') is not null and to_regprocedure('public.sms_app_notes()') is not null)::text as ok
union all select '문자 #{앱 안내} — sms_prepare 가 반 기준 문구를 부름', (position('_sms_app_note(s_class)' in pg_get_functiondef('public.sms_prepare(jsonb,text,boolean,jsonb,boolean,boolean,date,text,text,text,jsonb)'::regprocedure)) > 0)::text
union all select '현강 · 달 모름은 「풀이 흔적 보기」', (public._sms_app_note() = '과제를 더 자세히 보시려면 레포트의 ''풀이 흔적 보기''를 눌러 주세요')::text
union all select '예전 이름(제출 과제 전부 보기 · 앱에서 자세히 보기 · 과제 원본) 없음', (position('제출 과제 전부 보기' in public._sms_app_note()) = 0 and position('앱에서 자세히 보기' in public._sms_app_note()) = 0 and position('과제 원본' in public._sms_app_note()) = 0)::text;
