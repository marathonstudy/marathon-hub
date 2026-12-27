-- ============================================================
--  migration-229-parent-first.sql — 학부모 연락은 첫 번째 번호(보통 어머님)로만 · 두 번째 번호(보통 아버님)는 따로 (20261227e)
--
--  ★ 실행 순서 — ① git push → ② migration-228 (아직이면 221~228 차례로) → ③ 이 SQL → ④ 함수 king-send 다시 배포
--    (king-send 배포 전에도 이 SQL 만으로 두 번째 번호는 막힌다 — king_send_plan 이 두 번째 번호를 비워서 준다)
--    여러 번 실행해도 안전. 맨 아래 「확인」 줄이 모두 true 여야 한다. 그 아래 「호칭 채운 학생 수」는 숫자만.
--
--  1. students.parent_title2 — 두 번째 번호의 호칭 (어머님 · 아버님 · 보호자님)
--     지금 있는 학생: 두 번째 번호가 있고 호칭 2 가 비었으면 — 첫 번째가 아버님이면 어머님, 아니면(어머님 · 빈칸) 아버님
--     (첫 번째가 보호자님 등 다른 호칭이면 비워 둔다 — 화면에서 「학부모 2」로 보인다)
--  2. 학부모에게 가는 발송 — 모두 첫 번째 번호(parent_phone)로만 (두 번째 번호를 받는 사람에서 뺌)
--       레포트 알림톡(kakao_prepare · kakao_status) · 레포트 고침 알림(report_upd_prepare) · 월 우수상(award_send_prepare · award_list)
--       온라인 레포트(online_report_prepare · _prepare2 · _preview · _preview2) · 연말 문자(_yearend_prepare_core · yearend_lookup)
--       주간 우수자(king_send_plan → king-send) · 알림톡 실패 대체 문자 번호 확인(_alt_phone_ok)
--     문자 보내기(sms_prepare): 두 번째 번호는 「한 학생만」 보낼 때만 (직원이 학생 한 명 화면에서 「아버님께 보내기」를 직접 고름)
--       여러 학생에게 한 번에 보내면 두 번째 번호는 「번호 없음」으로 빠진다
--  3. 두 번째 번호를 「찾기」에만 쓰는 곳은 그대로 — 앱 학생 짝짓기(app_roster_link · app_roster_preview · app_link_due · _mogo_row)
--     · 수신 거부 확인(send_quiet) · 「학생 번호 = 학부모 번호」 확인 — 이곳들은 연락을 보내지 않는다
--  함수는 통째로 다시 만들지 않고 그 자리에서 한 줄씩 바꾼다 (모양이 다르면 아무것도 안 바꾸고 멈춘다)
-- ============================================================

-- ------------------------------------------------------------
--  1. 두 번째 번호 호칭
-- ------------------------------------------------------------
alter table public.students add column if not exists parent_title2 text not null default '';
update public.students
   set parent_title2 = case when btrim(coalesce(parent_title, '')) = '아버님' then '어머님' else '아버님' end
 where parent_title2 = ''
   and regexp_replace(coalesce(parent_phone2, ''), '\D', '', 'g') <> ''
   and btrim(coalesce(parent_title, '')) in ('', '어머님', '아버님');

-- ------------------------------------------------------------
--  2. 보내는 함수 — 두 번째 번호 빼기 (함수 이름 · 바꿀 글 · 새 글)
-- ------------------------------------------------------------
do $do$
declare
  px text[] := array[
    ['kakao_status',          'unnest(array[s.parent_phone, s.parent_phone2])', 'unnest(array[s.parent_phone /* 229 */])'],
    ['kakao_prepare',         'unnest(array[s.parent_phone, s.parent_phone2])', 'unnest(array[s.parent_phone /* 229 */])'],
    ['kakao_prepare',         '(public._phone_ok(s.parent_phone) or public._phone_ok(s.parent_phone2))', '(public._phone_ok(s.parent_phone) /* 229 */)'],
    ['online_report_preview', 'unnest(array[s.parent_phone, s.parent_phone2])', 'unnest(array[s.parent_phone /* 229 */])'],
    ['online_report_prepare', 'unnest(array[s.parent_phone, s.parent_phone2])', 'unnest(array[s.parent_phone /* 229 */])'],
    ['online_report_preview2','unnest(array[s.parent_phone, s.parent_phone2])', 'unnest(array[s.parent_phone /* 229 */])'],
    ['online_report_prepare2','unnest(array[s.parent_phone, s.parent_phone2])', 'unnest(array[s.parent_phone /* 229 */])'],
    ['yearend_lookup',        'unnest(array[s.parent_phone, s.parent_phone2])', 'unnest(array[s.parent_phone /* 229 */])'],
    ['_yearend_prepare_core', 'unnest(array[s.parent_phone, s.parent_phone2])', 'unnest(array[s.parent_phone /* 229 */])'],
    ['report_upd_prepare',    'when ''parent1'' then st.parent_phone else st.parent_phone2 end', 'when ''parent1'' then st.parent_phone else ''''::text /* 229 */ end'],
    ['award_send_prepare',    '(''parent2'', w.parent_phone2, w.hub_code)', '(''parent2'', ''''::text /* 229 */, w.hub_code)'],
    ['award_list',            ' or regexp_replace(coalesce(s.parent_phone2, ''''), ''\D'', '''', ''g'') ~ ''^01[0-9]{8,9}$''', ' /* 229 */'],
    ['king_send_plan',        '''parent_phone2'', s.parent_phone2', '''parent_phone2'', ''''::text /* 229 */'],
    ['_alt_phone_ok',         'regexp_replace(coalesce(s.parent_phone2, ''''), ''\D'', '''', ''g'')', '''''::text /* 229 */'],
    ['sms_prepare',           'when ''parent2'' then p2 else sp end',
                              'when ''parent2'' then (case when (select count(distinct e9 ->> ''student_id'') from jsonb_array_elements(p_items) e9) = 1 then p2 else '''' end) /* 229 */ else sp end']
  ];
  i int; o oid; def text; hit int; done_ int;
begin
  for i in 1 .. array_length(px, 1) loop
    hit := 0; done_ := 0;
    for o in select pr.oid from pg_proc pr where pr.pronamespace = 'public'::regnamespace and pr.proname = px[i][1] loop
      def := pg_get_functiondef(o);
      if position(px[i][2] in def) > 0 then
        execute replace(def, px[i][2], px[i][3]);
        hit := hit + 1;
      elsif position(px[i][3] in def) > 0 then
        done_ := done_ + 1;
      end if;
    end loop;
    if hit = 0 and done_ = 0 then
      raise exception '229 — % 모양이 예상과 달라요 (이 줄을 못 찾음: %)', px[i][1], left(px[i][2], 60);
    end if;
  end loop;
end
$do$;


-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '두 번째 번호 호칭 칸' as what, (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'students' and column_name = 'parent_title2'))::text as ok
union all select '보내는 함수 — 두 번째 번호 묶음 없음',
  (not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                 and (position('unnest(array[s.parent_phone, s.parent_phone2])' in p.prosrc) > 0 or position('public._phone_ok(s.parent_phone2)' in p.prosrc) > 0)
                 and p.proname in ('kakao_status', 'kakao_prepare', 'online_report_preview', 'online_report_prepare', 'online_report_preview2', 'online_report_prepare2', 'yearend_lookup', '_yearend_prepare_core')))::text
union all select '레포트 고침 · 월 우수상 · 주간 우수자 · 대체 문자',
  (position('/* 229 */' in pg_get_functiondef('public.report_upd_prepare'::regproc)) > 0
   and position('/* 229 */' in pg_get_functiondef('public.award_send_prepare'::regproc)) > 0
   and position('/* 229 */' in pg_get_functiondef('public.king_send_plan'::regproc)) > 0
   and position('/* 229 */' in pg_get_functiondef('public._alt_phone_ok'::regproc)) > 0)::text
union all select '문자 — 두 번째 번호는 한 학생만',
  (position('/* 229 */' in pg_get_functiondef('public.sms_prepare(jsonb, text, boolean, jsonb, boolean, boolean, date, text, text, text, jsonb)'::regprocedure)) > 0)::text;

-- ============================================================
--  호칭 채운 학생 수 — 숫자만 (확인용)
-- ============================================================
select count(*) filter (where parent_title2 = '아버님') as "두 번째 = 아버님",
       count(*) filter (where parent_title2 = '어머님') as "두 번째 = 어머님",
       count(*) filter (where parent_title2 = '' and regexp_replace(coalesce(parent_phone2, ''), '\D', '', 'g') <> '') as "두 번째 번호 있는데 호칭 빈칸"
  from public.students;
