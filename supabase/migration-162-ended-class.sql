-- ============================================================
--  migration-162-ended-class.sql — 20261216c · 161 다음 · 여러 번 실행해도 됨 · 함수(edge) 배포 없음
--  러닝노트 끝난(종강 · 보관) 현강 반 「완주 기록」 — 그 반이 실제로 진행된 기간만 보이게
--   · _class_mode(학생)에 ended 목록을 더함: 그 학생의 보관한 현강 반(온라인 반 아님)마다
--       { name, line, first(첫 수업일 · 없으면 기록상 첫 수업), last(기록상 마지막 수업일), end_on(종강일), archived(보관한 날), dow }
--     last = 그 반 공개 레포트 수업일 · 수업일 바꾼 주(휴강 빼고) · 수업 요약 · 영상 · 자료가 있는 주의 수업일 중 가장 늦은 날
--   · classes · online · both · hyun_last · online_last 는 그대로(지금 진행 중인 반 화면은 바뀌지 않음)
--   · 화면(assets/ended-class.js · hub.js)이 지금 듣는 반이 하나도 없을 때만 ended 를 씀 · 결산(?y=) 화면은 그대로
--   · 전화번호 · 다른 학생 정보 없음 · 문자 · 알림톡 없음
-- ============================================================

create or replace function public._class_mode(p_sid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.students; list jsonb; ended jsonb; hl date; ol date;
begin
  select * into s from public.students where id = p_sid;
  if not found or s.archived then return jsonb_build_object('ok', false); end if;
  select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'kind', case when coalesce(c.kind, '') = 'online' then 'online' else 'class' end, 'line', public._class_line(c))
                            order by (coalesce(c.kind, '') = 'online'), c.name), '[]'::jsonb)
    into list
    from public.classes c
   where not coalesce(c.archived, false)
     and (c.name = s.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name));
  /* 162 — 끝난(보관한) 현강 반 · 수업이 실제로 있던 날 */
  select coalesce(jsonb_agg(jsonb_build_object('name', q.name, 'line', q.line, 'first', q.f, 'last', q.l, 'end_on', q.end_on, 'archived', q.arch, 'dow', q.dow)
                            order by coalesce(q.end_on, q.l, q.arch) desc nulls last, q.name), '[]'::jsonb)
    into ended
    from (
      select c.name, public._class_line(c) as line, coalesce(c.first_lesson, z.f) as f, z.l, c.end_on,
             (c.archived_at at time zone 'Asia/Seoul')::date as arch, c.lesson_dow as dow
        from public.classes c
        left join lateral (
          select min(d) as f, max(d) as l from (
            select p.lesson_date as d from public.published p
             where p.class_name = c.name and p.lesson_date is not null and p.visible
            union all
            select w.lesson_date from public.class_weeks w
             where w.class_name = c.name and w.lesson_date is not null and not coalesce(w.canceled, false)
            union all
            select u.ws + case when c.lesson_dow is null then 0 else (c.lesson_dow - extract(dow from u.ws)::int + 7) % 7 end
              from (select x.week_start as ws from public.lesson_summaries x where x.class_name = c.name and x.confirmed is not null
                    union select v.week_start from public.lesson_videos v where v.class_name = c.name
                    union select f.week_start from public.class_files f where f.class_name = c.name) u
             where not exists (select 1 from public.class_weeks k where k.class_name = c.name and k.week_start = u.ws and k.canceled)
          ) y
        ) z on true
       where coalesce(c.archived, false)
         and coalesce(c.kind, '') <> 'online'
         and (c.name = s.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name))
    ) q;
  select max(p.week_start) into hl from public.published p where p.student_id = p_sid and p.visible;
  select (x.last_submit at time zone 'Asia/Seoul')::date into ol from public.online_student_stats x where x.student_id = p_sid;
  return jsonb_build_object('ok', true, 'classes', list,
    'online', jsonb_array_length(list) > 0 and not exists (select 1 from jsonb_array_elements(list) x where x ->> 'kind' <> 'online'),
    'both', exists (select 1 from jsonb_array_elements(list) x where x ->> 'kind' = 'online') and exists (select 1 from jsonb_array_elements(list) x where x ->> 'kind' <> 'online'),
    'hyun_last', hl, 'online_last', ol, 'ended', ended);
end;
$$;
revoke all on function public._class_mode(uuid) from public, anon, authenticated;

-- 확인 — 두 줄 모두 true
select '1 끝난 반 목록(ended)' as what, (position('''ended''' in pg_get_functiondef('public._class_mode(uuid)'::regprocedure)) > 0)::text as ok
union all select '2 러닝노트 · 미리보기 함수 그대로', (to_regprocedure('public.hub_class_mode(text)') is not null and to_regprocedure('public.staff_hub_class_mode(uuid)') is not null)::text;
