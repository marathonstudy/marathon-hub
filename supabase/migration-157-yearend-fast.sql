-- ============================================================
--  migration-157-yearend-fast.sql — 20261211g · 156 다음 · 여러 번 실행해도 됨 · 함수(edge) 배포 없음
--  「🏁 결산」 ③ 결산 숫자 셈 — 「기록 받는 중」 학생의 1년치 기록을 바로 받기 · 최소 낸 날 설정
--   왜 느렸나 — ② 링크 만들기가 만든 학생은 수강 시작일 = 만든 날(12/11)이라 [새로고침]은 그날부터만 받고
--               1 ~ 11월은 5분 자동 동기화가 「옛 기록」으로 1명 × 한 달씩(온라인 지난 학생은 맨 뒤 차례) 채워야 「기록 받는 중」이 풀림
--   · 결산 전용 학생(156 yearend_only) 수강 시작일 = 그해 1월 1일 → [새로고침](app-sync refresh · 수강 시작일부터 받음) 한 번에 그해 기록 전부
--     이미 받은 기록은 짧으니 다시 받을 때까지(yearend_refetch) 「기록 받는 중」 · 새로 만드는 학생(yearend_link_save)도 1월 1일
--   · 결산 전용 학생의 5분 자동 동기화는 7일에 한 번(지난 수강생 · 1년치를 자주 받지 않게 · app_sync_due 155 를 고침)
--   · yearend_lookup — fast(새로고침으로 바로 받을 수 있음) · ready 판정에 다시 받기 기다림 더함
--   · yearend_old_rush — 그 밖(수강 시작일이 그해 중간인 학생)은 옛 기록 차례를 맨 앞으로(지금까지 받은 달은 그대로)
--   · yearend_min_get / set — ⚙ 「최소 낸 날」(처음 20일 · app_settings 'yearend' min_days)
-- ============================================================

create or replace function public._yearend_jan1()
returns date language sql stable as $$
  select make_date(case when extract(month from (public._yearend_now() at time zone 'Asia/Seoul')) >= 11
                        then extract(year from (public._yearend_now() at time zone 'Asia/Seoul'))::int
                        else extract(year from (public._yearend_now() at time zone 'Asia/Seoul'))::int - 1 end, 1, 1);
$$;

/* 다시 받기 기다림 — since 뒤에 받은 기록이어야 그해 전부 */
create table if not exists public.yearend_refetch (
  student_id uuid primary key references public.students(id) on delete cascade,
  since      timestamptz not null default now()
);
alter table public.yearend_refetch enable row level security;

/* 지금까지 만든 결산 전용 학생 — 수강 시작일을 그해 1월 1일로 · 다시 받을 때까지 기다림 */
with moved as (
  update public.students s set start_on = public._yearend_jan1()
   where s.yearend_only and not s.archived and s.start_on > public._yearend_jan1()          -- 비어 있으면 [새로고침]이 이미 1년 전부터 받음
  returning s.id
)
insert into public.yearend_refetch (student_id, since) select id, now() from moved
on conflict (student_id) do update set since = excluded.since;

/* 결산 링크 만들기(156 을 고침) — 새 학생 수강 시작일 = 그해 1월 1일 */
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
      values (nm, left(coalesce(r ->> 'grade', ''), 10), coalesce(cls, ''), public._digits(r ->> 'phone'), public._digits(r ->> 'parent'), public._yearend_jan1(), true)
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

/* 대상 찾기 뒤 코치룸 상태(153 을 고침) — fast · ready(다시 받기 기다림) */
create or replace function public.yearend_lookup(p_uids bigint[], p_year integer default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare y int := coalesce(p_year, extract(year from (public._yearend_now() at time zone 'Asia/Seoul'))::int); j1 date;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  j1 := make_date(y, 1, 1);
  return coalesce((
    select jsonb_agg(jsonb_build_object('uid', l.app_user_id, 'id', s.id, 'name', s.name, 'archived', s.archived,
             'scode', coalesce(l.student_code, '') <> '', 'pcode', coalesce(l.hub_code, '') <> '', 'share', coalesce(l.app_share_code, '') <> '',
             'sp', public._phone_mask(s.student_phone),
             'pp', to_jsonb(array(select distinct public._phone_mask(q) from unnest(array[s.parent_phone, s.parent_phone2]) q where public._phone_ok(q))),
             'same', public._phone_ok(s.student_phone) and regexp_replace(s.student_phone, '\D', '', 'g') in (regexp_replace(coalesce(s.parent_phone, ''), '\D', '', 'g'), regexp_replace(coalesce(s.parent_phone2, ''), '\D', '', 'g')),
             'rec', r.data is not null, 'old', coalesce(r.old_status, ''),
             'ready', r.data is not null and (coalesce(r.old_status, '') in ('ok', 'empty', 'none')
                        or ((s.start_on is null or s.start_on <= j1)
                            and not exists (select 1 from public.yearend_refetch f where f.student_id = s.id and (r.fetched_at is null or r.fetched_at < f.since)))),
             'fast', s.start_on is null or s.start_on <= j1,                 /* 157 — [새로고침] 한 번에 그해 기록이 다 옴(수강 시작일부터 받음) */
             'stat', (select jsonb_build_object('total', x.total, 'streak', x.streak, 'strong', x.strong, 'weak', x.weak, 'jan', x.jan, 'at', x.at) from public.yearend_stats x where x.student_id = s.id and x.year = y),
             'sent', jsonb_build_object('kt_parent', public._yearend_sent(s.id, y, 'kt', 'parent'), 'kt_student', public._yearend_sent(s.id, y, 'kt', 'student'),
                                        'sms_parent', public._yearend_sent(s.id, y, 'sms', 'parent'), 'sms_student', public._yearend_sent(s.id, y, 'sms', 'student'))))
      from public.student_links l join public.students s on s.id = l.student_id left join public.app_records r on r.student_id = s.id
     where l.app_user_id = any(coalesce(p_uids, '{}'::bigint[]))), '[]'::jsonb);
end;
$$;
revoke all on function public.yearend_lookup(bigint[], integer) from public, anon;
grant execute on function public.yearend_lookup(bigint[], integer) to authenticated;

/* 5분 자동 동기화 차례(155 를 고침) — 결산 전용 학생은 7일에 한 번 */
create or replace function public.app_sync_due(p_now timestamptz default now(), p_limit integer default 60)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
  kst timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  fz boolean := coalesce((public._online_b_conf() ->> 'freeze')::boolean, false);
  out jsonb;
begin
  if extract(hour from kst) >= 1 and extract(hour from kst) < 6 then
    return jsonb_build_object('night', true, 'students', '[]'::jsonb);
  end if;
  /* 155 — 같은 일이 겹쳐 돌면(5분 자동 + 다른 부름) 둘째는 빈손 */
  if not pg_try_advisory_xact_lock(hashtext('app_sync_due')) then
    return jsonb_build_object('night', false, 'busy', true, 'students', '[]'::jsonb);
  end if;
  with pre as materialized (
    /* 차례가 될 수 있는 학생만(가장 짧은 간격 30분) — 반 · 온라인 · 최종본 검사는 이 학생만 */
    select s.id, coalesce(s.class_name, '') cn, s.start_on, s.yearend_only ye, l.app_share_code share, l.app_user_id uid, (l.app_user_id is not null and l.app_fill_at is null) fill, r.fetched_at, r.next_try
      from public.students s
      join public.student_links l on l.student_id = s.id and (l.app_share_code <> '' or l.app_user_id is not null)
      left join public.app_records r on r.student_id = s.id
     where not s.archived
       and case when r.next_try is not null then r.next_try <= nw
                when r.fetched_at is null then true
                else r.fetched_at <= nw - interval '30 minutes' end
  ), act as materialized (
    select c.cn, public._app_class_active(c.cn, kst::date) as on_ from (select distinct cn from pre) c
  ), base as materialized (
    select p.id, p.share, p.uid, p.start_on, p.fill, p.fetched_at, p.next_try, p.ye, public._online_only(p.id) onl, coalesce(a.on_, false) on_
      from pre p left join act a on a.cn = p.cn
     where not (case when fz then public._online_sync_frozen(p.id) else false end)          /* 137 — 최종본만 남은 학생은 다시 받지 않음(스위치 freeze) */
  ), pick as (
    select * from base b
     where case when b.next_try is not null then b.next_try <= nw
                when b.fetched_at is null then true
                else b.fetched_at <= nw - (case when b.ye then interval '7 days' when b.onl then interval '1 hour' when b.on_ then interval '30 minutes' else interval '24 hours' end) end
     order by (b.fetched_at is null) desc, b.onl, b.fetched_at nulls first, b.id
     limit greatest(1, least(40, coalesce(p_limit, 60)))                                     /* 155 — 한 번에 40명까지(나눠 돌기) */
  ), mark as (
    insert into public.app_records (student_id, next_try)
    select id, nw + interval '10 minutes' from pick
    on conflict (student_id) do update set next_try = excluded.next_try
    returning student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'share', p.share, 'uid', p.uid, 'start', p.start_on, 'fill', p.fill, 'online', p.onl)), '[]'::jsonb) into out
    from pick p join mark m on m.student_id = p.id;
  return jsonb_build_object('night', false, 'students', out);
end;
$$;
revoke all on function public.app_sync_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.app_sync_due(timestamptz, integer) to service_role;

/* 옛 기록 차례 맨 앞 — 직원 · 앱 번호 있는 학생 · 이미 다 받은 학생은 그대로 · 받은 달은 지우지 않음 */
create or replace function public.yearend_old_rush(p_ids uuid[])
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  insert into public.app_records (student_id)
  select x from unnest(coalesce(p_ids[1:600], '{}'::uuid[])) x
   where exists (select 1 from public.student_links l where l.student_id = x and l.app_user_id is not null)
  on conflict (student_id) do nothing;
  update public.app_records r set old_rush = now(), old_fails = 0
   where r.student_id = any(coalesce(p_ids[1:600], '{}'::uuid[])) and coalesce(r.old_status, '') not in ('ok', 'empty', 'none') and r.old_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.yearend_old_rush(uuid[]) from public, anon;
grant execute on function public.yearend_old_rush(uuid[]) to authenticated;

/* ⚙ 최소 낸 날 — 처음 20 · 0 ~ 250 */
create or replace function public.yearend_min_get()
returns integer language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select value ->> 'min_days' into v from public.app_settings where key = 'yearend';
  return case when v ~ '^\d{1,3}$' then least(250, v::int) else 20 end;
end;
$$;
revoke all on function public.yearend_min_get() from public, anon;
grant execute on function public.yearend_min_get() to authenticated;

create or replace function public.yearend_min_set(p_n integer)
returns integer language plpgsql security definer set search_path = public as $$
declare n int := greatest(0, least(250, coalesce(p_n, 20)));
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  insert into public.app_settings (key, value) values ('yearend', jsonb_build_object('min_days', n))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb) || jsonb_build_object('min_days', n);
  return n;
end;
$$;
revoke all on function public.yearend_min_set(integer) from public, anon;
grant execute on function public.yearend_min_set(integer) to authenticated;

/* ---------- 확인 — 위 세 줄 true · 마지막 줄은 다시 받을 결산 전용 학생 수 ---------- */
select '결산 함수(빨리 받기 · 최소 낸 날)' as what, (to_regprocedure('public.yearend_old_rush(uuid[])') is not null and to_regprocedure('public.yearend_min_get()') is not null and to_regprocedure('public.yearend_min_set(integer)') is not null)::text as ok
union all select '대상 상태에 fast', (position('''fast''' in pg_get_functiondef('public.yearend_lookup(bigint[],integer)'::regprocedure)) > 0)::text
union all select '결산 전용 자동 동기화 7일', (position('7 days' in pg_get_functiondef('public.app_sync_due(timestamptz,integer)'::regprocedure)) > 0)::text
union all select '다시 받을 결산 전용 학생(참고)', (select count(*) from public.yearend_refetch)::text;
