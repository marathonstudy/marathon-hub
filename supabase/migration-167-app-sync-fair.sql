-- ============================================================
--  migration-167-app-sync-fair.sql — 20261217f · 166 다음 · 여러 번 실행해도 됨 · 함수(edge) 배포 없음
--  앱 기록 받기가 지금 반(12월 온라인 반 등) 일부 학생에게 며칠씩 멈추던 것 고침
--
--  원인 — app_sync_due(157) 의 고르는 순서가 「order by … b.onl …」 → 온라인 반만 듣는 학생은 늘 맨 뒤.
--         한 번에 40명만 고르는데 현강(수업 주 30분) · 종강 반(하루) 학생이 늘 40명 넘게 밀려 있어
--         온라인 학생은 차례가 거의 오지 않음(가끔 「빈 기록 다시 받기」(stale · 하루 10명 · id 순) · 직원 [새로고침]으로만 받음 → 일부만 · 몰아서).
--         또 종강(보관 · 종강일 지남 · 최종본)한 반 학생도 현강이면 「이번 주 수업」 판정만 봐서 지금 반과 같은 줄에 섞임.
--
--  고침 — ① 「지금 반」(보관 안 함 · 종강일 안 지남 · 온라인은 최종본 없음 · 앱 기간 끝 + 3일 안 · 현강은 이번 주나 지난주 수업)을 먼저,
--           그 안에서 가장 오래 전에 받은 학생부터(온라인 · 현강 구분 없이)
--         ② 간격: 지금 반 + 이번 주 수업 있는 현강 30분 · 그 밖 지금 반(온라인 포함) 1시간 · 끝난 반 · 반 없음 하루 · 결산만 7일 · 퇴원(보관 학생)은 받지 않음(그대로)
--         ③ 한 번에 40명 · 겹치면 둘째 빈손(잠금) · 밤 1~6시 쉼 · 실패 학생 다시 시도(next_try) · 최종본 학생 제외(freeze) — 그대로
--         ④ 5분 예약(pg_cron 'app-sync') 다시 걸기 — 066 과 같은 내용(열쇠는 DB 값 · 이 파일에 열쇠 없음)
--         ⑤ 코치룸 「오늘」 화면용 app_sync_late() — 지금 반 학생 중 6시간 넘게 갱신 안 된 수 · 24시간 넘은 수 · 마지막 자동 받기 시각(숫자만 · 직원만)
--  바로잡기 — 따로 할 일 없음: 실행 뒤 5분마다 지금 반에서 가장 오래된 학생부터 40명씩 받음(24시간 넘은 49명 → 약 10분)
-- ============================================================

/* ---------- 1. 지금 반 목록 (반 이름 · 이번 주 수업 있는 현강인지) ---------- */
create or replace function public._app_cur_classes(p_day date)
returns table (cn text, wk boolean)
language sql stable security definer set search_path = public as $$
  select k.name, a.w
    from public.classes k
    cross join lateral (select case when coalesce(k.kind, '') <> 'online' then public._app_class_active(k.name, p_day) else false end as w) a
   where not coalesce(k.archived, false)
     and (k.end_on is null or k.end_on >= p_day)
     and case when coalesce(k.kind, '') = 'online'
              then not exists (select 1 from public.online_class_final f where f.class_name = k.name)
               and not exists (select 1 from public.online_class_period q where q.class_name = k.name and q.close_d is not null and q.close_d < p_day - 3)
              else a.w or public._app_class_active(k.name, p_day - 7) end;
$$;
revoke all on function public._app_cur_classes(date) from public, anon, authenticated;

/* ---------- 2. 받을 차례 — 지금 반 먼저 · 가장 오래된 순 ---------- */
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
    /* 차례가 될 수 있는 학생만(가장 짧은 간격 30분) */
    select s.id, coalesce(s.class_name, '') cn, s.start_on, s.yearend_only ye, l.app_share_code share, l.app_user_id uid, (l.app_user_id is not null and l.app_fill_at is null) fill, r.fetched_at, r.next_try
      from public.students s
      join public.student_links l on l.student_id = s.id and (l.app_share_code <> '' or l.app_user_id is not null)
      left join public.app_records r on r.student_id = s.id
     where not s.archived
       and case when r.next_try is not null then r.next_try <= nw
                when r.fetched_at is null then true
                else r.fetched_at <= nw - interval '30 minutes' end
  ), cur as materialized (
    select * from public._app_cur_classes(kst::date)
  ), mem as materialized (
    /* 학생의 반 — 기본 반 + 함께 듣는 반(class_members) */
    select p.id, c.wk
      from pre p join cur c on c.cn = p.cn
    union all
    select m.student_id, c.wk
      from public.class_members m join cur c on c.cn = m.class_name
     where m.student_id in (select id from pre)
  ), agg as materialized (
    select id, true as cur, bool_or(wk) as wk from mem group by id
  ), base as materialized (
    select p.*, coalesce(a.cur, false) cur, coalesce(a.wk, false) wk
      from pre p left join agg a on a.id = p.id
     where not (case when fz then public._online_sync_frozen(p.id) else false end)          /* 137 — 최종본만 남은 학생은 다시 받지 않음(스위치 freeze) */
  ), pick as (
    select * from base b
     where case when b.next_try is not null then b.next_try <= nw
                when b.fetched_at is null then true
                else b.fetched_at <= nw - (case when b.ye then interval '7 days'
                                                when b.cur and b.wk then interval '30 minutes'
                                                when b.cur then interval '1 hour'
                                                else interval '24 hours' end) end
     order by b.cur desc, (b.fetched_at is null) desc, b.fetched_at nulls first, b.id       /* 167 — 지금 반 먼저 · 가장 오래된 순(온라인 뒤로 미루지 않음) */
     limit greatest(1, least(40, coalesce(p_limit, 60)))
  ), mark as (
    insert into public.app_records (student_id, next_try)
    select id, nw + interval '10 minutes' from pick
    on conflict (student_id) do update set next_try = excluded.next_try
    returning student_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'share', p.share, 'uid', p.uid, 'start', p.start_on, 'fill', p.fill, 'online', public._online_only(p.id))), '[]'::jsonb) into out
    from pick p join mark m on m.student_id = p.id;
  return jsonb_build_object('night', false, 'students', out);
end;
$$;
revoke all on function public.app_sync_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.app_sync_due(timestamptz, integer) to service_role;

/* ---------- 3. 코치룸 「오늘」 — 앱 기록 갱신 늦음 (숫자만 · 직원만) ---------- */
create or replace function public.app_sync_late()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date; n6 int; n24 int; tot int; lc timestamptz; r1 int; job boolean;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  with cur as (select cn from public._app_cur_classes(d)),
  st as (
    select distinct s.id
      from public.students s
      join public.student_links l on l.student_id = s.id and (l.app_share_code <> '' or l.app_user_id is not null)
     where not s.archived and not coalesce(s.yearend_only, false)
       and (s.class_name in (select cn from cur)
         or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name in (select cn from cur)))
  )
  select count(*),
         count(*) filter (where r.fetched_at is null or r.fetched_at < now() - interval '6 hours'),
         count(*) filter (where r.fetched_at is null or r.fetched_at < now() - interval '24 hours')
    into tot, n6, n24
    from st left join public.app_records r on r.student_id = st.id;
  select max(at), count(*) filter (where at > now() - interval '1 hour') into lc, r1 from public.app_sync_runs where kind = 'cron';
  begin
    select exists (select 1 from cron.job where jobname = 'app-sync' and active) into job;
  exception when others then job := null;
  end;
  return jsonb_build_object('cur', tot, 'late6', n6, 'late24', n24, 'last_cron', lc, 'cron_1h', r1, 'job', job);
end;
$$;
revoke all on function public.app_sync_late() from public, anon;
grant execute on function public.app_sync_late() to authenticated;

/* ---------- 4. 5분 예약 다시 걸기 (066 과 같음) ---------- */
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'app-sync') then
    perform cron.unschedule('app-sync');
  end if;
end;
$$;
select cron.schedule('app-sync', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/app-sync',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 150000
  );
$job$);

/* ---------- 확인 — 모두 true ---------- */
select '지금 반 목록 함수' as what, (to_regprocedure('public._app_cur_classes(date)') is not null)::text as ok
union all select '받을 차례 함수', (to_regprocedure('public.app_sync_due(timestamptz,integer)') is not null)::text
union all select '갱신 늦음 함수', (to_regprocedure('public.app_sync_late()') is not null)::text
union all select '5분 예약 켜짐', (exists (select 1 from cron.job where jobname = 'app-sync' and schedule = '*/5 * * * *' and active))::text
union all select '지금 반 수', (select count(*) from public._app_cur_classes((now() at time zone 'Asia/Seoul')::date))::text;
