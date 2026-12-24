-- ============================================================
--  check-king-visible-1224 — migration-210 뒤 확인(읽기만 · 학생 이름 · 번호 없음)
--  ① 지금 학생 화면에 수상이 보이는데 아직 발송 안 된 칸 수 — 0 이어야 함
--     (실제 학생 화면 함수 _king_mine · _badge_box · hub_deep_more 기준 kings 로 셈)
--  ② 반 · 수업일마다 — 수상 칸 · 학생 화면에 보이는 칸 · 발송 끝남 · 앱 공지 올림(시각)
-- ============================================================

select '① 학생 화면에 보이는데 발송 안 된 칸(0 이어야 함)' what,
       count(*)::int v
  from public.king_weeks k
 where k.status = 'picked' and k.picked is not null and not k.shown_old
   and k.sms_at is null
   and not exists (select 1 from public.king_sends x where x.week_id = k.id and x.target = 'student' and x.rkey = '' and x.status = 'ok')
   and (exists (select 1 from jsonb_array_elements(public._king_mine(k.picked)) e where e ->> 'lesson' = k.lesson_day::text and e ->> 'kind' = k.kind)
        or exists (select 1 from jsonb_array_elements(public._badge_box(k.picked) -> 'kings' -> 'weeks') e where e ->> 'lesson' = k.lesson_day::text and e ->> 'kind' = k.kind))
union all
select '① 발송 전이라 학생 화면에서 숨긴 수상 칸', count(*)::int
  from public.king_weeks k where k.status = 'picked' and k.picked is not null and not public._king_shown(k.id)
union all
select '① 카드 링크(본 링크)가 열리는 발송 전 칸(0 이어야 함)', count(*)::int
  from public.king_links l join public.king_weeks k on k.id = l.week_id
 where l.kind = 'main' and l.expires > now() and not public._king_shown(k.id) and public.king_link_get(l.code) is not null;

select w.lesson_day as "수업일", w.class_name as "반",
       count(*) filter (where w.status = 'picked' and w.picked is not null) as "수상 칸",
       count(*) filter (where public._king_shown(w.id)) as "학생 화면에 보임",
       count(*) filter (where w.sms_at is not null) as "축하 문자 나간 칸",
       case when (public._king_post(w.lesson_day, w.class_name) ->> 'app_sent')::boolean then '발송 끝남' else '발송 전' end as "발송",
       coalesce(to_char(((public._king_post(w.lesson_day, w.class_name) ->> 'post_at')::timestamptz) at time zone 'Asia/Seoul', 'MM/DD HH24:MI'), '안 올림') as "앱 공지 올림"
  from public.king_weeks w
 where w.report and w.kind in ('wrong', 'text') and w.lesson_day >= (now() at time zone 'Asia/Seoul')::date - 28
 group by w.lesson_day, w.class_name
 order by w.lesson_day desc, w.class_name;
