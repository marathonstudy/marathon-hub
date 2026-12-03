-- ============================================================
--  migration-137-online-final-b.sql — 20261203d · 136 다음 · 여러 번 실행해도 안전 · 함수 배포 없음
--  온라인 정리 B — 종강반 · 12월 반 — 스위치 세 개(기본 꺼짐) · 기록은 136 의 online_final_log
--
--  스위치 app_settings 'online_b' = { ended, freeze, newmonth }
--    ended    — 「오늘 → 💻 온라인」은 진행 중인 반만 · 종강반은 맨 아래 「종강반 보기 (n)」 안
--               종강반 = 앱 반 종료일(closeDate)이 지난 반 · 숫자는 그 반 기간(openDate ~ closeDate) 안 그 반 기록만
--               반 화면은 학생 목록 · 날짜별 기록 · 제출물 · 학생 카드 · 러닝노트 미리보기 · 완주증은 그대로 · 문자 · 독려 · 레포트 알림톡 버튼은 없음
--    freeze   — 종료일 + 7일이 지나면 그 반 숫자와 학생별 기록을 「최종본」으로 저장(다시 계산 · 다시 받기 안 함)
--               다음 반이 없는 학생(그 학생의 반이 모두 최종본인 온라인 반)은 앱 기록 받기를 멈춤 · 다음 달 반으로 이어진 학생은 계속 받음
--               [최종본 다시 만들기]는 원장만
--    newmonth — 앱에 진행 중인데 코치룸에 없는 반이 있으면 「오늘」에 「새 달 반이 있어요 · 가져오기」(누를 때만 · 저절로 안 가져옴)
--               가져올 때 지난 달 종강반에서 이어지는 학생(같은 앱 userId)은 새로 만들지 않고 그 학생을 새 반으로 옮김
--               (개인 · 학부모 링크 그대로 · 지난 반은 「반만 더한 반」으로 남아 지난 기록 · 완주증 그대로)
--  반 기간은 학생 앱 기록 안의 반 정보(classes[].openDate · closeDate · app-sync classMeta)에서 읽고 online_class_period 에 남겨 둔다
--  숫자 규칙(그 반 기간 안): 열린 날 = 평일 + 그 반 강 번호가 있는 주말 · 학생마다 그 반 첫 기록 날부터 · 어제까지
--    낸 날 = 정시 · 늦게 · 반 평균 제출률 = 날짜별 (낸 학생 ÷ 그날 반 학생)의 평균(125 와 같은 방법)
--    완주 = 앱 구간 기록(sectionStats · 없으면 강별 정시 수) 세 구간 모두 환급 기준 이상 — 구간 · 환급 판정은 앱 값 그대로
--  문자 · 알림톡: 이 SQL 은 아무것도 보내지 않는다
-- ============================================================

/* ---------- 1. 설정 (기본 모두 꺼짐) ---------- */
insert into public.app_settings (key, value)
values ('online_b', jsonb_build_object('ended', false, 'freeze', false, 'newmonth', false))
on conflict (key) do nothing;

create or replace function public._online_b_conf()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ended',    coalesce((v ->> 'ended')::boolean, false),
    'freeze',   coalesce((v ->> 'freeze')::boolean, false),
    'newmonth', coalesce((v ->> 'newmonth')::boolean, false))
  from (select coalesce((select value from public.app_settings where key = 'online_b'), '{}'::jsonb) v) x;
$$;
revoke all on function public._online_b_conf() from public, anon, authenticated;

/* ---------- 2. 반 기간 ---------- */
create table if not exists public.online_class_period (
  class_name   text primary key,
  app_class_id text not null default '',
  open_d       date,
  close_d      date,
  title        text not null default '',
  info         jsonb not null default '{}'::jsonb,
  seen_at      timestamptz not null default now()
);
alter table public.online_class_period enable row level security;
revoke all on public.online_class_period from anon, authenticated;

/* 그 반 학생(퇴원 · 다음 달로 옮긴 학생 포함 — 반만 더한 반으로 남음) */
create or replace function public._online_roster_ever(p_class text)
returns setof uuid language sql stable security definer set search_path = public as $$
  select s.id from public.students s
   where not s.archived
     and (s.class_name = p_class or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = p_class));
$$;
revoke all on function public._online_roster_ever(text) from public, anon, authenticated;

/* 반 정보 — 학생 앱 기록 안의 같은 앱 반 id(지금 기록 · 옛 기록) · 찾으면 남겨 두고 못 찾으면 남긴 것 */
create or replace function public._online_class_meta(p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare aid text; m jsonb; p public.online_class_period;
begin
  select app_class_id::text into aid from public.classes where name = p_class;
  if aid is null then return null; end if;
  select q.x into m from (
    select x from public._online_roster_ever(p_class) r(id)
      join public.app_records a on a.student_id = r.id
      cross join lateral jsonb_array_elements(
        (case when jsonb_typeof(a.data -> 'classes') = 'array' then a.data -> 'classes' else '[]'::jsonb end) ||
        (case when jsonb_typeof(a.old) = 'object' and jsonb_typeof(a.old -> 'classes') = 'array' then a.old -> 'classes' else '[]'::jsonb end)) x
     where jsonb_typeof(x) = 'object' and coalesce(x ->> 'id', '') = aid
       and coalesce(x ->> 'openDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(x ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$'
     order by a.fetched_at desc nulls last
     limit 1) q;
  if m is not null then
    insert into public.online_class_period as t (class_name, app_class_id, open_d, close_d, title, info, seen_at)
    values (p_class, aid, (m ->> 'openDate')::date, (m ->> 'closeDate')::date, left(coalesce(m ->> 'title', ''), 80),
            jsonb_build_object('off', m -> 'off', 'th', m -> 'refundThreshold', 'has', m -> 'hasSections'), now())
    on conflict (class_name) do update set app_class_id = excluded.app_class_id, open_d = excluded.open_d, close_d = excluded.close_d,
      title = excluded.title, info = excluded.info, seen_at = now();
  end if;
  select * into p from public.online_class_period where class_name = p_class and app_class_id = aid;
  if not found then return jsonb_build_object('app_id', aid); end if;
  return jsonb_build_object('app_id', aid, 'open', to_char(p.open_d, 'YYYY-MM-DD'), 'close', to_char(p.close_d, 'YYYY-MM-DD'), 'title', p.title,
                            'th', p.info -> 'th', 'has', p.info -> 'has', 'off', p.info -> 'off');
end;
$$;
revoke all on function public._online_class_meta(text) from public, anon, authenticated;

/* ---------- 3. 그 반 기간 숫자 (학생별 · 반) ---------- */
create or replace function public._online_period_calc(p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t date := (now() at time zone 'Asia/Seoul')::date;
  mt jsonb; o date; c date; upto date; aid text; th numeric; nd int; i int; k int;
  sid uuid; d jsonb; od jsonb; cal jsonb; e jsonb; mi jsonb; off numeric; join_d text; dd date; ds text; ord numeric; ingrp boolean;
  marks text; n_open int; n_done int; n_on int; day_n int[]; day_d int[];
  given jsonb; secs jsonb; s_rate numeric; s_n numeric; s_on numeric; total int; bs int; sec_s int[]; sec_e int[]; fin boolean; has boolean; tth numeric;
  rows jsonb := '[]'::jsonb; joined int := 0; fin_n int := 0; fin_known int := 0; sum_open int := 0; sum_done int := 0; sum_on int := 0; av numeric;
begin
  mt := public._online_class_meta(p_class);
  if mt is null or coalesce(mt ->> 'open', '') = '' then return jsonb_build_object('ok', false, 'why', 'noperiod'); end if;
  o := (mt ->> 'open')::date; c := (mt ->> 'close')::date; upto := least(c, t - 1); aid := mt ->> 'app_id';
  th := public._ofin(mt -> 'th');
  nd := (c - o) + 1;
  if nd < 1 or nd > 200 then return jsonb_build_object('ok', false, 'why', 'period'); end if;
  day_n := array_fill(0, array[nd]); day_d := array_fill(0, array[nd]);
  for sid, d, od in
    select r.id, a.data, case when jsonb_typeof(a.old) = 'object' then a.old else null end
      from public._online_roster_ever(p_class) r(id) left join public.app_records a on a.student_id = r.id
     order by r.id
  loop
    if d is null or jsonb_typeof(d) <> 'object' then
      rows := rows || jsonb_build_object('id', sid, 'joined', null, 'open', 0, 'done', 0, 'on', 0, 'rate', null, 'marks', '', 'secs', '[]'::jsonb, 'finish', null);
      continue;
    end if;
    mi := (select x from jsonb_array_elements(
             (case when jsonb_typeof(d -> 'classes') = 'array' then d -> 'classes' else '[]'::jsonb end) ||
             (case when jsonb_typeof(od -> 'classes') = 'array' then od -> 'classes' else '[]'::jsonb end)) x
            where jsonb_typeof(x) = 'object' and coalesce(x ->> 'id', '') = aid limit 1);
    off := public._onum(mi -> 'off');
    if off is not null and off <= 0 and not (mi ? 'off') then off := null; end if;
    select coalesce(jsonb_object_agg(x.dt, jsonb_build_object('o', x.ord, 's', x.st)), '{}'::jsonb) into cal from (
      select distinct on (v ->> 'date') v ->> 'date' as dt, public._onum(v -> 'order') as ord, coalesce(v ->> 'status', '') as st
        from (select 1 as src, e2.pos, e2.v from jsonb_array_elements(case when jsonb_typeof(od -> 'calendar') = 'array' then od -> 'calendar' else '[]'::jsonb end) with ordinality e2(v, pos)
              union all
              select 2, e2.pos, e2.v from jsonb_array_elements(case when jsonb_typeof(d -> 'calendar') = 'array' then d -> 'calendar' else '[]'::jsonb end) with ordinality e2(v, pos)) z
       where jsonb_typeof(v) = 'object' and coalesce(v ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and (v ->> 'date')::date between o and c
       order by v ->> 'date', src desc, pos desc) x;
    select min(k2) into join_d from jsonb_object_keys(cal) k2
     where coalesce((cal -> k2 ->> 'o')::numeric, 0) > 0 and (off is null or floor((cal -> k2 ->> 'o')::numeric / 1000) * 1000 = off);
    marks := ''; n_open := 0; n_done := 0; n_on := 0;
    for i in 1..nd loop
      dd := o + (i - 1); ds := to_char(dd, 'YYYY-MM-DD'); e := cal -> ds;
      ord := coalesce((e ->> 'o')::numeric, 0);
      ingrp := ord > 0 and (off is null or floor(ord / 1000) * 1000 = off);
      if dd > upto then marks := marks || '-'; continue; end if;
      if join_d is null or ds < join_d or (extract(isodow from dd) in (6, 7) and not ingrp) or (ord > 0 and not ingrp) then marks := marks || '.'; continue; end if;
      n_open := n_open + 1; day_n[i] := day_n[i] + 1;
      if (e ->> 's') in ('onTime', 'late') then
        n_done := n_done + 1; day_d[i] := day_d[i] + 1;
        if (e ->> 's') = 'onTime' then n_on := n_on + 1; marks := marks || 'o'; else marks := marks || 'l'; end if;
      else marks := marks || 'x'; end if;
    end loop;
    /* 구간 — 앱이 준 구간 기록 그대로 · 없으면 강별 정시 수(125 와 같음) */
    secs := '[]'::jsonb; fin := null;
    has := case when jsonb_typeof(mi -> 'hasSections') = 'boolean' then (mi ->> 'hasSections')::boolean
                when jsonb_typeof(mt -> 'has') = 'boolean' then (mt ->> 'has')::boolean else null end;
    tth := coalesce(public._ofin(mi -> 'refundThreshold'), th);
    if join_d is not null and has is true and tth is not null and nd > 26 then
      given := case when jsonb_typeof(mi -> 'sectionStats') = 'array' and jsonb_array_length(mi -> 'sectionStats') = 3 then mi -> 'sectionStats' end;
      total := nd; bs := total / 3; sec_s := array[1, bs + 1, bs * 2 + 1]; sec_e := array[bs, bs * 2, total];
      fin := true;
      for k in 1..3 loop
        if given is not null then
          select public._onum(x -> 'rate'), public._onum(x -> 'n'), public._onum(x -> 'on') into s_rate, s_n, s_on from jsonb_array_elements(given) x where public._onum(x -> 'section') = k limit 1;
        else
          select coalesce(sum(public._onum(l -> 'hwTotal')), 0), coalesce(sum(public._onum(l -> 'hwOnTime')), 0) into s_n, s_on
            from jsonb_array_elements(case when jsonb_typeof(d -> 'lectures') = 'array' then d -> 'lectures' else '[]'::jsonb end) l
           where off is not null and floor(public._onum(l -> 'order') / 1000) * 1000 = off and public._onum(l -> 'order') - off between sec_s[k] and sec_e[k];
          s_rate := case when s_n > 0 then floor((s_on::float8 / s_n::float8) * 100 + 0.5) else 0 end;
        end if;
        secs := secs || jsonb_build_object('no', k, 'rate', coalesce(s_rate, 0), 'on', s_on, 'n', s_n, 'pass', coalesce(s_rate, 0) >= tth);
        if not (coalesce(s_rate, 0) >= tth) then fin := false; end if;
      end loop;
    end if;
    if join_d is not null then
      joined := joined + 1; sum_open := sum_open + n_open; sum_done := sum_done + n_done; sum_on := sum_on + n_on;
      if fin is not null then fin_known := fin_known + 1; if fin then fin_n := fin_n + 1; end if; end if;
    end if;
    rows := rows || jsonb_build_object('id', sid, 'joined', join_d, 'open', n_open, 'done', n_done, 'on', n_on,
                                       'rate', case when n_open > 0 then round(n_done::numeric * 100 / n_open) end, 'marks', marks, 'secs', secs, 'finish', fin);
  end loop;
  select round(avg(day_d[g.x]::numeric / day_n[g.x]) * 100) into av from generate_subscripts(day_n, 1) g(x) where day_n[g.x] > 0;
  return jsonb_build_object('ok', true, 'meta', mt,
    'summary', jsonb_build_object('class', p_class, 'open', mt ->> 'open', 'close', mt ->> 'close', 'title', mt ->> 'title',
                                  'n', joined, 'avg', av, 'done', sum_done, 'open_days', sum_open,
                                  'on_rate', case when sum_open > 0 then round(sum_on::numeric * 100 / sum_open) end,
                                  'finish', fin_n, 'finish_known', fin_known, 'upto', to_char(upto, 'YYYY-MM-DD')),
    'rows', rows);
end;
$$;
revoke all on function public._online_period_calc(text) from public, anon, authenticated;

/* ---------- 4. 최종본 ---------- */
create table if not exists public.online_class_final (
  class_name   text primary key,
  app_class_id text not null default '',
  open_d       date,
  close_d      date,
  made_at      timestamptz not null default now(),
  made_by      text not null default '',
  summary      jsonb not null default '{}'::jsonb,
  rows         jsonb not null default '[]'::jsonb
);
alter table public.online_class_final enable row level security;
revoke all on public.online_class_final from anon, authenticated;

/* 만들기 — 이미 있으면 그대로(다시 계산하지 않음) */
create or replace function public._online_final_make(p_class text, p_by text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v jsonb; n int;
begin
  if exists (select 1 from public.online_class_final where class_name = p_class) then return false; end if;
  v := public._online_period_calc(p_class);
  if not coalesce((v ->> 'ok')::boolean, false) then return false; end if;
  insert into public.online_class_final (class_name, app_class_id, open_d, close_d, made_by, summary, rows)
  values (p_class, coalesce(v -> 'meta' ->> 'app_id', ''), (v -> 'meta' ->> 'open')::date, (v -> 'meta' ->> 'close')::date, left(coalesce(p_by, ''), 80),
          v -> 'summary', v -> 'rows')
  on conflict (class_name) do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public._online_final_make(text, text) from public, anon, authenticated;

/* 그 학생의 반이 모두 최종본인 온라인 반이면 앱 기록 받기를 멈춤 (스위치 freeze) */
create or replace function public._online_sync_frozen(p_sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with mine as (
    select s.class_name as cn from public.students s where s.id = p_sid and coalesce(s.class_name, '') <> ''
    union select m.class_name from public.class_members m where m.student_id = p_sid
  )
  select coalesce((public._online_b_conf() ->> 'freeze')::boolean, false)
     and exists (select 1 from mine)
     and not exists (select 1 from mine x
                      where not exists (select 1 from public.classes k join public.online_class_final f on f.class_name = k.name
                                         where k.name = x.cn and k.kind = 'online'));
$$;
revoke all on function public._online_sync_frozen(uuid) from public, anon, authenticated;

/* 한 시간마다(pg_cron) — 종료일 + 7일 지난 반 최종본 · 멈춘 학생은 「빈 기록 다시 받기」(135)에서도 오늘 받은 것으로 */
create or replace function public.online_final_auto()
returns jsonb language plpgsql security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; k record; mt jsonb; made int := 0; fz int := 0;
begin
  if not coalesce((public._online_b_conf() ->> 'freeze')::boolean, false) then return jsonb_build_object('off', true); end if;
  for k in select name from public.classes where kind = 'online' and not archived
            and not exists (select 1 from public.online_class_final f where f.class_name = classes.name) loop
    begin
      mt := public._online_class_meta(k.name);
      if coalesce(mt ->> 'close', '') <> '' and (mt ->> 'close')::date + 7 < t then
        if public._online_final_make(k.name, 'auto') then made := made + 1; end if;
      end if;
    exception when others then perform public._online_final_add('final_err', 1);
    end;
  end loop;
  if made > 0 then perform public._online_final_add('final_made', made); end if;
  if to_regclass('public.note_stale_try') is not null then
    insert into public.note_stale_try (student_id, day)
    select s.id, t from public.students s where not s.archived and public._online_sync_frozen(s.id)
    on conflict (student_id) do update set day = excluded.day;
    get diagnostics fz = row_count;
  end if;
  return jsonb_build_object('made', made, 'frozen', fz);
end;
$$;
revoke all on function public.online_final_auto() from public, anon, authenticated;

do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'online-final-auto') then perform cron.unschedule('online-final-auto'); end if;
    perform cron.schedule('online-final-auto', '17 * * * *', 'select public.online_final_auto()');
  end if;
end;
$$;

/* ---------- 5. 평소 동기화 — 114 와 같고 「최종본만 남은 학생 빼기」 한 줄만 더함 ---------- */
create or replace function public.app_sync_due(p_now timestamptz default now(), p_limit integer default 60)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  nw timestamptz := coalesce(p_now, now());
  kst timestamp := coalesce(p_now, now()) at time zone 'Asia/Seoul';
  out jsonb;
begin
  if extract(hour from kst) >= 1 and extract(hour from kst) < 6 then
    return jsonb_build_object('night', true, 'students', '[]'::jsonb);
  end if;
  with act as (
    select distinct c.class_name, public._app_class_active(c.class_name, kst::date) as on_
      from (select distinct coalesce(class_name, '') class_name from public.students where not archived) c
  ), base as (
    select s.id, l.app_share_code share, l.app_user_id uid, s.start_on, (l.app_user_id is not null and l.app_fill_at is null) fill, r.fetched_at, r.next_try,
           public._online_only(s.id) onl, coalesce(a.on_, false) on_
      from public.students s
      join public.student_links l on l.student_id = s.id and (l.app_share_code <> '' or l.app_user_id is not null)
      left join public.app_records r on r.student_id = s.id
      left join act a on a.class_name = coalesce(s.class_name, '')
     where not s.archived
       and not public._online_sync_frozen(s.id)                               /* 137 — 최종본만 남은 학생은 다시 받지 않음(스위치 freeze) */
  ), pick as (
    select * from base b
     where case when b.next_try is not null then b.next_try <= nw
                when b.fetched_at is null then true
                else b.fetched_at <= nw - (case when b.onl then interval '1 hour' when b.on_ then interval '30 minutes' else interval '24 hours' end) end
     order by (b.fetched_at is null) desc, b.onl, b.fetched_at nulls first, b.id
     limit greatest(1, least(300, coalesce(p_limit, 60)))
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

/* ---------- 6. 코치룸 (직원만) ---------- */
/* 온라인 반마다 — 기간 · 진행 중/종강 · 최종본 · 종강반 숫자(최종본이 있으면 그것 · 없으면 그 기간으로 계산) */
create or replace function public.online_class_periods()
returns jsonb language plpgsql security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; k record; mt jsonb; f public.online_class_final; st text; sm jsonb; out jsonb := '[]'::jsonb;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  for k in select name from public.classes where kind = 'online' and not archived order by name loop
    mt := public._online_class_meta(k.name);
    select * into f from public.online_class_final where class_name = k.name;
    st := case when f.class_name is not null then 'ended'
               when coalesce(mt ->> 'close', '') = '' then 'unknown'
               when (mt ->> 'close')::date >= t then 'run' else 'ended' end;
    sm := case when f.class_name is not null then f.summary
               when st = 'ended' then public._online_period_calc(k.name) -> 'summary' end;
    out := out || jsonb_build_object('class', k.name, 'app_id', mt ->> 'app_id',
      'open', coalesce(to_char(f.open_d, 'YYYY-MM-DD'), mt ->> 'open'), 'close', coalesce(to_char(f.close_d, 'YYYY-MM-DD'), mt ->> 'close'),
      'title', mt ->> 'title', 'state', st, 'final_at', f.made_at,
      'freeze_on', case when coalesce(mt ->> 'close', '') <> '' then to_char((mt ->> 'close')::date + 8, 'YYYY-MM-DD') end, 'summary', sm);
  end loop;
  return jsonb_build_object('conf', public._online_b_conf(), 'today', to_char(t, 'YYYY-MM-DD'), 'classes', out);
end;
$$;
revoke all on function public.online_class_periods() from public, anon;
grant execute on function public.online_class_periods() to authenticated;

/* 종강반 화면 — 학생별 줄(이름은 코치룸이 이미 가진 명단으로 붙임 · 여기는 id 만) */
create or replace function public.online_class_view(p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f public.online_class_final; v jsonb;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  select * into f from public.online_class_final where class_name = p_class;
  if f.class_name is not null then
    return jsonb_build_object('ok', true, 'final', true, 'final_at', f.made_at, 'summary', f.summary, 'rows', f.rows,
                              'open', to_char(f.open_d, 'YYYY-MM-DD'), 'close', to_char(f.close_d, 'YYYY-MM-DD'));
  end if;
  v := public._online_period_calc(p_class);
  if not coalesce((v ->> 'ok')::boolean, false) then return v; end if;
  return jsonb_build_object('ok', true, 'final', false, 'summary', v -> 'summary', 'rows', v -> 'rows', 'open', v -> 'meta' ->> 'open', 'close', v -> 'meta' ->> 'close');
end;
$$;
revoke all on function public.online_class_view(text) from public, anon;
grant execute on function public.online_class_view(text) to authenticated;

/* [최종본 다시 만들기] — 원장만 */
create or replace function public.online_final_remake(p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare ok boolean;
begin
  if not public._real_teacher() then raise exception '원장만 할 수 있습니다.'; end if;
  delete from public.online_class_final where class_name = p_class;
  ok := public._online_final_make(p_class, coalesce(auth.jwt() ->> 'email', ''));
  perform public._online_final_add(case when ok then 'final_remake' else 'final_err' end, 1);
  return jsonb_build_object('ok', ok);
end;
$$;
revoke all on function public.online_final_remake(text) from public, anon;
grant execute on function public.online_final_remake(text) to authenticated;

/* 새 달 반으로 이어지는 학생 — 가져오기 바로 뒤(코치룸이 부름 · 스위치 newmonth)
   p_class 에 「반만 더한」 학생 중 지금 반이 종강한 온라인 반인 학생 → 새 반으로 옮기고 지난 반은 반만 더한 반으로 남김 (링크 · 기록 그대로) */
create or replace function public.online_newmonth_move(p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; me text := coalesce(auth.jwt() ->> 'email', ''); r record; n int := 0; mt jsonb; aid bigint;
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  if not coalesce((public._online_b_conf() ->> 'newmonth')::boolean, false) then return jsonb_build_object('ok', false, 'off', true); end if;
  if not exists (select 1 from public.classes where name = p_class and kind = 'online') then return jsonb_build_object('ok', false, 'why', 'notonline'); end if;
  select app_class_id into aid from public.classes where name = p_class;
  for r in select s.id, s.class_name from public.class_members m join public.students s on s.id = m.student_id
            where m.class_name = p_class and not s.archived and coalesce(s.class_name, '') <> p_class
              and exists (select 1 from public.classes k where k.name = s.class_name and k.kind = 'online') loop
    mt := public._online_class_meta(r.class_name);
    if not (exists (select 1 from public.online_class_final f where f.class_name = r.class_name)
            or (coalesce(mt ->> 'close', '') <> '' and (mt ->> 'close')::date < t)) then continue; end if;
    insert into public.class_members (class_name, student_id, app_class_id, added_by)
    values (r.class_name, r.id, (select app_class_id from public.classes where name = r.class_name), 'newmonth ' || me)
    on conflict (class_name, student_id) do nothing;
    update public.students set class_name = p_class where id = r.id;
    delete from public.class_members where class_name = p_class and student_id = r.id;
    n := n + 1;
  end loop;
  if n > 0 then perform public._online_final_add('move', n); end if;
  return jsonb_build_object('ok', true, 'moved', n);
end;
$$;
revoke all on function public.online_newmonth_move(text) from public, anon;
grant execute on function public.online_newmonth_move(text) to authenticated;

/* 설정 */
create or replace function public.online_b_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return public._online_b_conf() || jsonb_build_object('finals', (select count(*) from public.online_class_final), 'owner', public._real_teacher());
end;
$$;
revoke all on function public.online_b_get() from public, anon;
grant execute on function public.online_b_get() to authenticated;

create or replace function public.online_b_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if not public.is_staff() then raise exception '직원만 바꿀 수 있습니다.'; end if;
  v := jsonb_build_object('ended', coalesce((p ->> 'ended')::boolean, false), 'freeze', coalesce((p ->> 'freeze')::boolean, false), 'newmonth', coalesce((p ->> 'newmonth')::boolean, false));
  insert into public.app_settings (key, value, updated_at, updated_by) values ('online_b', v, now(), who)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = who;
  return jsonb_build_object('ok', true) || v;
end;
$$;
revoke all on function public.online_b_set(jsonb) from public, anon;
grant execute on function public.online_b_set(jsonb) to authenticated;

/* 코치룸 화면 오류 — 종류만 */
create or replace function public.online_b_err(p_kind text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then return; end if;
  if p_kind not in ('ui_ended', 'ui_newmonth', 'ui_view') then return; end if;
  perform public._online_final_add(p_kind, 1);
end;
$$;
revoke all on function public.online_b_err(text) from public, anon;
grant execute on function public.online_b_err(text) to authenticated;

/* ---------- 확인 표 ---------- */
select '1 설정 online_b (기본 모두 꺼짐)' as what, coalesce((select value::text from public.app_settings where key = 'online_b'), '없음') as ok
union all select '2 136 이 먼저 있음(online_final_log)', (to_regclass('public.online_final_log') is not null)::text
union all select '3 반 기간 · 최종본 표', (to_regclass('public.online_class_period') is not null and to_regclass('public.online_class_final') is not null)::text
union all select '4 평소 동기화가 최종본 학생을 뺌(app_sync_due)', (position('_online_sync_frozen' in pg_get_functiondef('public.app_sync_due(timestamptz,integer)'::regprocedure)) > 0)::text
union all select '5 코치룸 online_class_periods · view · remake · newmonth_move · b_get · b_set', (to_regprocedure('public.online_class_periods()') is not null and to_regprocedure('public.online_class_view(text)') is not null
  and to_regprocedure('public.online_final_remake(text)') is not null and to_regprocedure('public.online_newmonth_move(text)') is not null
  and to_regprocedure('public.online_b_get()') is not null and to_regprocedure('public.online_b_set(jsonb)') is not null)::text;
