-- ============================================================
--  migration-156-yearend-only.sql — 20261211d · 155 다음 · 여러 번 실행해도 됨 · 함수 배포 없음
--  결산 링크 만들기로 생긴 지난 수강생(결산 전용)을 현강 화면에서 빼기 — 결산 · 러닝노트 링크는 그대로
--   · students.yearend_only — yearend_link_save 가 만든 학생 true(지금까지 만든 학생도 찾아 표시: 학생 · 링크 · 앱 번호가 한 번에 같은 시각에 생긴 줄)
--   · 그 학생이 다른 반으로 옮기거나(class_name 바뀜) 반 명단(class_members)에 들어가면 저절로 false — 다시 다니면 보통 학생
--   · coach_today(「오늘」)는 결산 전용을 셈하지 않음 · 코치룸 「학생」 목록은 맨 아래 「결산 전용」 묶음(접힘)
-- ============================================================

alter table public.students add column if not exists yearend_only boolean not null default false;

/* 지금까지 결산 링크로 만든 학생 — 같은 순간(한 묶음)에 학생 · 학부모 링크 · 학생 링크 · 앱 번호가 생김(명단 맞추기는 링크 코드를 만들지 않음) */
update public.students s set yearend_only = true
  from public.student_links l
 where l.student_id = s.id and not s.yearend_only
   and l.app_user_by = 'roster' and l.hub_issued_at = s.created_at and l.student_issued_at = s.created_at and l.app_user_at = s.created_at
   and not exists (select 1 from public.class_members m where m.student_id = s.id);

/* 다시 다니면 보통 학생 — 반이 바뀌거나 반 명단에 들어가면 */
create or replace function public._yearend_only_off()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'students' then
    if old.yearend_only and new.class_name is distinct from old.class_name then new.yearend_only := false; end if;
    return new;
  end if;
  update public.students set yearend_only = false where id = new.student_id and yearend_only;
  return null;
end;
$$;
revoke all on function public._yearend_only_off() from public, anon, authenticated;
drop trigger if exists students_yearend_only_off on public.students;
create trigger students_yearend_only_off before update of class_name on public.students
  for each row execute function public._yearend_only_off();
drop trigger if exists class_members_yearend_only_off on public.class_members;
create trigger class_members_yearend_only_off after insert on public.class_members
  for each row execute function public._yearend_only_off();

create index if not exists students_live_idx on public.students (class_name) where not archived and not yearend_only;

/* 결산 링크 만들기(153 을 고침) — 새 학생은 결산 전용 표시 */
create or replace function public.yearend_link_save(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; uid bigint; nm text; nid uuid; same uuid; cls text; n_new int := 0; n_have int := 0; n_cand int := 0; n_err int := 0; made jsonb := '[]'::jsonb; k int; hc text; sc text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) limit 300 loop
    uid := case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end;
    nm := left(btrim(coalesce(r ->> 'name', '')), 40);
    if uid is null or uid <= 0 or nm = '' then continue; end if;
    if exists (select 1 from public.student_links l where l.app_user_id = uid) then n_have := n_have + 1; continue; end if;
    select s.id into same from public.students s left join public.student_links l on l.student_id = s.id
     where not s.archived and replace(s.name, ' ', '') = replace(nm, ' ', '') and l.app_user_id is null limit 1;
    if same is not null then
      begin perform public._roster_cand(same, uid); exception when others then null; end;
      n_cand := n_cand + 1; continue;
    end if;
    select c.name into cls from jsonb_array_elements_text(case when jsonb_typeof(r -> 'cls') = 'array' then r -> 'cls' else '[]'::jsonb end) with ordinality a(v, o)
      join public.classes c on c.kind = 'online' and a.v ~ '^\d{1,15}$' and c.app_class_id = a.v::bigint
     order by a.o, c.archived nulls first limit 1;
    begin
      insert into public.students (name, grade, class_name, student_phone, parent_phone, start_on, yearend_only)
      values (nm, left(coalesce(r ->> 'grade', ''), 10), coalesce(cls, ''), public._digits(r ->> 'phone'), public._digits(r ->> 'parent'), (public._yearend_now() at time zone 'Asia/Seoul')::date, true)
      returning id into nid;
      insert into public.student_links (student_id) values (nid) on conflict (student_id) do nothing;
      for k in 1..5 loop                                   /* 링크 코드 둘(24자) — 겹치면 다시 */
        begin
          hc := left(md5(random()::text || clock_timestamp()::text || nid::text) || md5(random()::text), 24);
          sc := left(md5(random()::text || clock_timestamp()::text || uid::text) || md5(random()::text), 24);
          update public.student_links set hub_code = hc, hub_issued_at = now(), student_code = sc, student_issued_at = now(),
                 app_user_id = uid, app_user_by = 'roster', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
           where student_id = nid;
          exit;
        exception when unique_violation or raise_exception then if k = 5 then raise; end if;
        end;
      end loop;
      n_new := n_new + 1; made := made || jsonb_build_object('uid', uid, 'id', nid);
    exception when others then
      n_err := n_err + 1;
    end;
    cls := null;
  end loop;
  return jsonb_build_object('ok', true, 'created', n_new, 'have', n_have, 'cand', n_cand, 'err', n_err, 'made', made);
end;
$$;
revoke all on function public.yearend_link_save(jsonb) from public, anon;
grant execute on function public.yearend_link_save(jsonb) to authenticated;

/* 「오늘」(016 을 고침) — 결산 전용은 셈하지 않음 */
create or replace function public.coach_today()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  ws date;
  we date;
  cfg jsonb;
  money boolean;
  aw integer;
  amin integer;
  res jsonb;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;

  select value into cfg from public.app_settings where key = 'dashboard';
  cfg := coalesce(cfg, '{}'::jsonb);
  aw   := greatest(1, least(12, coalesce((cfg ->> 'absentWeeks')::int, 4)));
  amin := greatest(1, least(12, coalesce((cfg ->> 'absentMin')::int, 2)));
  money := public.is_teacher() or coalesce((cfg ->> 'assistantSeeMoney')::boolean, true);

  select week_start, week_end into ws, we from public.week_meta
  where week_start <= today and week_end >= today order by week_start desc limit 1;
  if ws is null then
    ws := today - (extract(isodow from today)::int - 1);
    we := ws + 6;
  end if;

  with st as (
    select s.id, s.name, s.class_name, coalesce(a.name, '') as academy,
           coalesce(l.hub_code, '') as code, coalesce(l.app_share_code, '') <> '' as app
    from public.students s
    left join public.student_links l on l.student_id = s.id
    left join public.tb_class_academy ca on ca.class_name = s.class_name
    left join public.tb_academies a on a.id = ca.academy_id
    where not s.archived and not s.yearend_only          /* 156 — 결산 전용(지난 수강생)은 현강 「오늘」에서 뺌 */
  ),
  per as (
    select st.*,
      (select e.attend_status from public.entries e where e.student_id = st.id and e.week_start = ws) as attend,
      (select count(*) from public.entries e
        where e.student_id = st.id and e.attend_status = 'absent'
          and e.week_start > ws - aw * 7 and e.week_start <= ws)::int as absent_n,
      exists (select 1 from public.published p where p.student_id = st.id and p.week_start = ws and p.visible) as published,
      exists (select 1 from public.sent x where x.student_id = st.id and x.week_start = ws) as sent,
      (select count(*) from public.note_photos ph where ph.student_id = st.id and ph.hidden_at is null
        and ph.lesson_date between ws and we)::int as photos_week,
      (select count(*) from public.note_photos ph where ph.student_id = st.id and ph.hidden_at is null
        and ph.lesson_date between ws - 7 and ws - 1)::int as photos_prev,
      (select count(*) from public.tb_bills b where b.student_id = st.id and b.status = 'unpaid' and b.total > 0)::int as unpaid_n,
      (select coalesce(sum(b.total), 0) from public.tb_bills b where b.student_id = st.id and b.status = 'unpaid' and b.total > 0)::int as unpaid_amt,
      (select count(*) from public.student_notes n where n.student_id = st.id
        and n.follow_up and n.followed_at is null and n.deleted_at is null)::int as follow_n
    from st
  ),
  stk as (select book_id, stock, min_stock from public.tb_stock()),
  sug as (select book_id, class_name from public.tb_order_suggest() where suggested > 0),
  low as (
    select cb.class_name, jsonb_agg(distinct b.name) as books
    from public.tb_class_books cb
    join public.tb_books b on b.id = cb.book_id and b.active
    join stk on stk.book_id = b.id
    where stk.stock <= stk.min_stock
       or exists (select 1 from sug where sug.book_id = b.id and sug.class_name = cb.class_name)
    group by cb.class_name
  )
  select jsonb_build_object(
    'week', jsonb_build_object('start', ws, 'end', we),
    'today', today,
    'settings', jsonb_build_object(
      'absentWeeks', aw, 'absentMin', amin,
      'assistantSeeMoney', coalesce((cfg ->> 'assistantSeeMoney')::boolean, true),
      'money', money),
    'students', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'class_name', class_name, 'academy', academy,
        'code', code, 'app', app, 'attend', coalesce(attend, ''), 'absent_n', absent_n,
        'published', published, 'sent', sent, 'photos_week', photos_week, 'photos_prev', photos_prev,
        'unpaid_n', unpaid_n, 'unpaid_amt', case when money then unpaid_amt else null end,
        'follow_n', follow_n) order by academy, class_name, name) from per), '[]'::jsonb),
    'low_stock', coalesce((select jsonb_object_agg(class_name, books) from low), '{}'::jsonb),
    'entries', coalesce((select jsonb_agg(to_jsonb(e)) from public.entries e
                         where e.week_start = ws and e.student_id in (select id from st)), '[]'::jsonb),
    'commons', coalesce((select jsonb_agg(to_jsonb(c)) from public.week_common c where c.week_start = ws), '[]'::jsonb)
  ) into res;

  return res;
end;
$$;


/* ---------- 확인 — 위 두 줄 true · 마지막 줄은 결산 전용 학생 수 ---------- */
select '결산 전용 칸' as what, (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'students' and column_name = 'yearend_only'))::text as ok
union all select '다시 다니면 풀기 트리거', (exists (select 1 from pg_trigger where tgname = 'students_yearend_only_off') and exists (select 1 from pg_trigger where tgname = 'class_members_yearend_only_off'))::text
union all select '결산 전용 학생 수(참고)', (select count(*) from public.students where yearend_only)::text;
