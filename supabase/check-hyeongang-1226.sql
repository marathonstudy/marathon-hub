-- ============================================================
--  확인 — 현강 정규반 4개 · 앱 반 연결 · 다음 수업일 · 지금 반 · 배정 대기 (check-hyeongang-1226.sql · 20261226b · migration-222 뒤)
--  읽기만 한다(아무것도 바꾸지 않음) · 학생 이름 · 번호는 나오지 않는다(배정 대기는 숫자만)
--  1 ~ 4 줄 — 반마다: 요일 · 시간 · 개강 · 종강 · 이어진 앱 반 · 다음 수업일 · 지금 반(코치룸 종강일 기준)
--  5 줄    — 반 배정 기다리는 학생 수(「오늘」 반 배정 필요 n명과 같은 수)
--  6 줄    — 작년 반(목동반 · 반포반) 보관 그대로 · 새 반과 섞이지 않음(보관된 반 수 · 앱 반 연결 0)
-- ============================================================
with d as (select (now() at time zone 'Asia/Seoul')::date as today),
     k as (select v.no, v.name from (values (1, '여의도 공날'), (2, '목동 PGA'), (3, '반포 송림'), (4, '대전 온율')) v(no, name))
select k.no, k.name as 반,
       coalesce((array['일', '월', '화', '수', '목', '금', '토'])[c.lesson_dow + 1], '없음') as 요일,
       coalesce(to_char(c.start_time, 'HH24:MI') || '~' || to_char(c.end_time, 'HH24:MI'), '없음') as 시간,
       coalesce(to_char(c.first_lesson, 'YYYY-MM-DD'), '없음') as 개강,
       coalesce(to_char(c.end_on, 'YYYY-MM-DD'), '없음') as 종강,
       coalesce((select string_agg(l.app_title || coalesce(' #' || l.app_class_id, ' (번호 아직)') ||
                                   case when l.from_d is not null or l.to_d is not null then ' ' || coalesce(to_char(l.from_d, 'MM/DD'), '') || '~' || coalesce(to_char(l.to_d, 'MM/DD'), '') else '' end,
                                   ' → ' order by l.from_d nulls first, l.id)
                   from public.class_app_links l where l.class_name = k.name), '없음') as 앱반,
       coalesce(to_char(public._cls_next_lesson(k.name, d.today), 'YYYY-MM-DD'), '없음') as 다음수업일,
       case when c.name is null then '반 없음' when public._cls_live(k.name, d.today) then '지금 반' else '아님' end as 지금반
  from k cross join d left join public.classes c on c.name = k.name
union all
select 5, '반 배정 대기', (select count(*)::text from public.app_assign_queue where state = 'wait') || '명', '', '', '', '', '', ''
union all
select 6, '작년 반 보관', (select count(*)::text from public.classes where name in ('목동반', '반포반') and archived) || '개 보관',
       '안 보관 ' || (select count(*)::text from public.classes where name in ('목동반', '반포반') and not archived),
       '앱 연결 ' || (select count(*)::text from public.class_app_links where class_name in ('목동반', '반포반')), '', '', '', ''
order by 1;
