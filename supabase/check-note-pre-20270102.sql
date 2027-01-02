-- ============================================================
--  읽기만 — migration-268 을 돌리기 전에, 이미 올라온 필기 중 「수업 시작 전에 올린 사진」이 몇 장 · 몇 명인지 (20270102b)
--  Supabase SQL Editor 에 붙여넣고 Run. 아무것도 바꾸지 않는다. 학생 이름 · 번호는 나오지 않는다(숫자 · 날짜만).
--  규칙(268 _np_pre 와 같음): 반 수업 시작 시각(classes.start_time)이 있고, 올린 날(한국 시간) = 수업 날짜 · 올린 시각 < 시작 시각
-- ============================================================
with c as (
  select name, start_time from public.classes where start_time is not null
), p as (
  select ph.student_id, ph.lesson_date, ph.hidden_at, ph.class_name
    from public.note_photos ph join c on c.name = ph.class_name
   where (ph.created_at at time zone 'Asia/Seoul')::date = ph.lesson_date
     and (ph.created_at at time zone 'Asia/Seoul')::time < c.start_time
), z as (   -- 그날 수업 필기가 하나도 안 남는 (학생 · 수업일)
  select distinct p.student_id, p.lesson_date from p
   where p.hidden_at is null
     and not exists (select 1 from public.note_photos q join c on c.name = q.class_name
                      where q.student_id = p.student_id and q.lesson_date = p.lesson_date and q.hidden_at is null
                        and not ((q.created_at at time zone 'Asia/Seoul')::date = q.lesson_date and (q.created_at at time zone 'Asia/Seoul')::time < c.start_time))
)
select 1 as "순서", '보강 · 복습 필기로 나뉠 사진(장)' as "항목", (select count(*) from p)::text as "값"
union all select 2, '그중 숨긴 것 빼고(장)', (select count(*) from p where hidden_at is null)::text
union all select 3, '학생 수(명)', (select count(distinct student_id) from p)::text
union all select 4, '그날 수업 필기가 0장이 되는 (학생 · 수업일) 수', (select count(*) from z)::text
union all select 5, '최근 30일 — 수업일별 장수 · 명수', coalesce((select string_agg(to_char(d, 'FMMM/FMDD') || ' ' || n || '장 ' || m || '명', ' · ' order by d desc)
                                                     from (select lesson_date d, count(*) n, count(distinct student_id) m from p
                                                            where lesson_date >= (now() at time zone 'Asia/Seoul')::date - 30 group by 1) x), '없음')
union all select 6, '반별 장수', coalesce((select string_agg(class_name || ' ' || n || '장', ' · ' order by n desc) from (select class_name, count(*) n from p group by 1) x), '없음')
order by 1;
