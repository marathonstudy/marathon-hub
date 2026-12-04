-- ============================================================
--  migration-143-month-span.sql — 20261204f · 142 다음 · 여러 번 실행해도 됨 · 함수 app-sync 다시 배포(지난 반 토큰 채우기)
--  월별 마라톤 기간 규칙 (원장 운영 규칙 · 2026-12-04 고정)
--
--  ① 반 이름(앱 반 이름 · 없으면 코치룸 반 이름)에 「N월」이 있으면 = 월별 마라톤 → 언제나 그 달 1일 ~ 말일
--     앱에서 11/29 · 11/30 에 미리 열어도(openDate) 12월 반은 12/1 ~ 12/31 · 해는 앱 날짜에 가장 가까운 그 달(12월 말에 연 1월 반 → 다음 해 1월)
--  ② 「N월」이 없는 시즌 반(파이널 VOL.1 · 2 · 썸머 · 윈터 등)만 앱 openDate ~ closeDate 그대로
--  규칙은 한 곳: _mh_month(이름 → 달) · _mh_span(달 · 앱 날짜 → 기간) · _mh_meta(앱 반 정보 → 기간을 고친 반 정보 · 앱 날짜는 appOpenDate · appCloseDate 로 남김)
--     같은 규칙의 화면 쪽 = assets/online-run.js OnlineRun.span · 함수 쪽 = app-sync spanOf (시험이 셋이 같은지 봄)
--  쓰는 곳: 학생 요약(_online_calc — 제출률 · 이번 달 제출 · 구간 · 연속 · 오늘 칸) · 반 기간(_online_class_meta → 반 한눈에 · 종강반 · 며칠째 · D-day · 홍보 캡처)
--           · 이어 듣는 학생(_online_carry_plan) · 멈춤(_online_sync_frozen) · 최종본 날짜 · 러닝노트 앱 카드 달(_class_month · hub_share_past)
--  미리 열린 날(예: 12월 반의 11/30) 제출은 그 반 계산에서 빠짐 — 앱 기록(app_records)은 그대로(지우지 않음)
--
--  같은 파일 뒤쪽 — 러닝노트 「지난 달 과제」 채우기
--    · 학생 앱 기록(app_records.data.classes)의 반 id 마다 앱 반 명단(/api/hub/classes/{id}/students · 함수 app-sync)을 한 번 불러 그 학생 토큰을
--      student_share_hist 에 반 id · 반 이름과 함께 · 이미 부른 반은 share_class_seen 에 남겨 다시 부르지 않음 · 하루 30번까지(앱 서버 부담 없게)
--    · app_share_code 가 다른 토큰으로 바뀔 때는 어디서 바꾸든(트리거) 예전 값을 student_share_hist 에 남김
--    · 토큰 없는 반은 버튼 없음 · 현강 학생 · 손 토큰 규칙은 140 · 142 그대로
--  문자 · 알림톡: 아무것도 보내지 않음 · 일지(코치룸 「오늘」 설정 창)는 날짜 · 종류 · 수만
--  되돌리기: git revert + 141 의 _online_calc · 142 의 _online_carry_plan · _online_sync_frozen · _class_month · hub_share_past · 137 의 _online_class_meta · online_class_periods 다시 실행
-- ============================================================

/* ---------- 1. 규칙 한 곳 ---------- */
/* 이름 안의 「N월」 → N (1 ~ 12) · 없으면 null(시즌 반) */
create or replace function public._mh_month(p_name text)
returns integer language sql immutable set search_path = public as $$
  select case when q.m between 1 and 12 then q.m end
    from (select ((regexp_match(coalesce(p_name, ''), '(?:^|[^0-9])([0-9]{1,2})\s*월'))[1])::int as m) q;
$$;

/* 반 기간 [시작, 끝] — p_m(달)이 있으면 앱 날짜(가운데)에 가장 가까운 그 달 1일 ~ 말일 · 없으면 앱 날짜 그대로 */
create or replace function public._mh_span(p_m integer, p_open date, p_close date)
returns date[] language plpgsql immutable set search_path = public as $$
declare ref date; best date; c date; k int;
begin
  ref := case when p_open is not null and p_close is not null then p_open + ((p_close - p_open) / 2) else coalesce(p_open, p_close) end;
  if p_m is null or p_m < 1 or p_m > 12 or ref is null then return array[p_open, p_close]; end if;
  for k in -1..1 loop
    c := make_date(extract(year from ref)::int + k, p_m, 1);
    if best is null or abs(c - ref) < abs(best - ref) then best := c; end if;
  end loop;
  return array[best, (best + interval '1 month - 1 day')::date];
end;
$$;

/* 앱 반 정보(app_records.data.classes 한 칸) → 기간을 규칙대로 고친 것 · 앱이 준 날짜는 appOpenDate · appCloseDate 로 남김 · 여러 번 해도 같음 */
create or replace function public._mh_meta(p jsonb, p_name text default '')
returns jsonb language plpgsql immutable set search_path = public as $$
declare o date; c date; s date[]; m int;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return p; end if;
  m := coalesce(public._mh_month(p ->> 'title'), public._mh_month(p_name));
  if m is null then return p; end if;
  o := public._odate(p ->> 'openDate'); c := public._odate(p ->> 'closeDate');
  if o is null and c is null then return p; end if;
  s := public._mh_span(m, o, c);
  if s[1] is not distinct from o and s[2] is not distinct from c then return p; end if;
  return p || jsonb_build_object('openDate', to_char(s[1], 'YYYY-MM-DD'), 'closeDate', to_char(s[2], 'YYYY-MM-DD'))
           || case when p ? 'appOpenDate' then '{}'::jsonb else jsonb_build_object('appOpenDate', p -> 'openDate', 'appCloseDate', p -> 'closeDate') end;
end;
$$;
revoke all on function public._mh_month(text) from public, anon, authenticated;
revoke all on function public._mh_span(integer, date, date) from public, anon, authenticated;
revoke all on function public._mh_meta(jsonb, text) from public, anon, authenticated;

/* ---------- 2. 반 기간 (137 을 고침) — 앱 반 정보를 규칙대로 남김 ---------- */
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
  m := public._mh_meta(m, p_class);                         /* 143 — 월별 마라톤은 그 달 1일 ~ 말일 */
  if m is not null then
    insert into public.online_class_period as t (class_name, app_class_id, open_d, close_d, title, info, seen_at)
    values (p_class, aid, (m ->> 'openDate')::date, (m ->> 'closeDate')::date, left(coalesce(m ->> 'title', ''), 80),
            jsonb_build_object('off', m -> 'off', 'th', m -> 'refundThreshold', 'has', m -> 'hasSections', 'app_open', m -> 'appOpenDate', 'app_close', m -> 'appCloseDate'), now())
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

/* 이미 남겨 둔 반 기간도 규칙대로 (반 이름 · 앱 반 이름) */
update public.online_class_period p
   set open_d = s.v[1], close_d = s.v[2]
  from (select class_name, public._mh_span(coalesce(public._mh_month(nullif(title, '')), public._mh_month(class_name)), open_d, close_d) v from public.online_class_period) s
 where s.class_name = p.class_name and (s.v[1] is distinct from p.open_d or s.v[2] is distinct from p.close_d);

/* ---------- 3. 학생 요약 (141 을 고침) — 반 정보(classes)를 규칙대로 읽음 · 미리 열린 날 강은 구간에서 뺌 · 나머지는 141 그대로 ---------- */
create or replace function public._online_calc(p_sid uuid, p_today date default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  t date := coalesce(p_today, (now() at time zone 'Asia/Seoul')::date);
  tt text; ym text; nd int; i int; k int;
  d jsonb; o jsonb; fat timestamptz; found_rec boolean := false;
  cal jsonb; c jsonb; ex text[];
  ds text[] := '{}'; ords numeric[] := '{}'; sts text[] := '{}'; hasc boolean[] := '{}';
  cnt boolean[] := '{}'; ks text[] := '{}'; km text[] := '{}'; gp text[] := '{}'; seg int[] := '{}';
  empty boolean; last_cal text := ''; dd text; ord numeric; st text; wk boolean; cntd boolean;
  golden text; cd int[] := '{}'; n int; b int; hub jsonb := '[]'::jsonb; p_from int; p_to int;
  ok_n int; miss_n int; open_b boolean; hstate text; kk text;
  streak int := 0; streak_me int := 0; miss_run int := 0; m_open int := 0; m_done int := 0; m_ok int := 0;
  today_k text := 'none'; today_m text := 'none';
  lec jsonb; metas jsonb; offs numeric[]; goff numeric; info jsonb; g_ym text; gds text[];
  hit_off numeric; hit_info jsonb; app_status text := 'none'; app_missing jsonb := '[]'::jsonb; app_secs jsonb := '[]'::jsonb;
  open_d date; close_d date; total int; th numeric; bs int; sec_s int[]; sec_e int[]; sn int;
  given jsonb; from_app boolean; gv jsonb; s_on numeric; s_n numeric; s_rate numeric; f_t text; t_t text; s_state text;
  run_no int; run_on numeric; run_n numeric; left_n int; best float8; miss1 float8;
  risk text := ''; risk_sec int; risk_left int; last_sub timestamptz; mis text[];
  app_def boolean := false; first_d date;
  extra text[]; join_d text; a_open text := ''; a_close text := '';
  l_n int; h_x int; h_rate numeric;
  marks text := '';
  t_ord numeric := 0; t_pend boolean := false;   /* 141 — 오늘 회차 · 오늘 아직(마감 전) */
begin
  tt := to_char(t, 'YYYY-MM-DD'); ym := to_char(t, 'YYYY-MM');
  nd := extract(day from (date_trunc('month', t) + interval '1 month - 1 day'))::int;
  select r.data, case when jsonb_typeof(r.old) = 'object' then r.old else null end, r.fetched_at, true into d, o, fat, found_rec
    from public.app_records r where r.student_id = p_sid;
  if not coalesce(found_rec, false) or d is null or jsonb_typeof(d) <> 'object' then
    insert into public.online_student_stats as x (student_id, ym, calc_day, has_rec, fetched_at, updated_at)
    values (p_sid, ym, t, false, fat, now())
    on conflict (student_id) do update set ym = excluded.ym, calc_day = excluded.calc_day, has_rec = false, today_kind = 'none', today_me = 'none',
      month_done = 0, month_open = 0, month_ok = 0, streak = 0, streak_me = 0, miss_run = 0, risk = '', risk_sec = null, risk_left = null, app_status = 'none',
      app_missing = '[]'::jsonb, app_secs = '[]'::jsonb, hub_secs = '[]'::jsonb, golden = null, ex_n = 0, last_submit = null, app_def = false, day_marks = '',
      fetched_at = excluded.fetched_at, err = '', updated_at = now();
    return;
  end if;

  /* 날짜별 앱 기록 — 옛 기록 다음 지금 기록 · 같은 날은 뒤의 것 (online-run.js index) */
  select coalesce(jsonb_object_agg(x.dt, jsonb_build_object('o', x.ord, 's', x.st)), '{}'::jsonb) into cal from (
    select distinct on (v ->> 'date') v ->> 'date' as dt, public._onum(v -> 'order') as ord, coalesce(v ->> 'status', '') as st
      from (select 1 as src, e.pos, e.v from jsonb_array_elements(case when jsonb_typeof(o -> 'calendar') = 'array' then o -> 'calendar' else '[]'::jsonb end) with ordinality e(v, pos)
            union all
            select 2, e.pos, e.v from jsonb_array_elements(case when jsonb_typeof(d -> 'calendar') = 'array' then d -> 'calendar' else '[]'::jsonb end) with ordinality e(v, pos)) z
     where jsonb_typeof(v) = 'object' and coalesce(v ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
     order by v ->> 'date', src desc, pos desc) x;
  select coalesce(array_agg(to_char(e.day, 'YYYY-MM-DD')), '{}') into ex from public.online_excuse e where e.student_id = p_sid;

  /* 반 달력 (122) — 주말 숙제 날(같은 반 누구든) · 그 학생 앱 기록 첫날 */
  perform public._online_extra_fill(p_sid);
  select coalesce(array_agg(distinct to_char(x.day, 'YYYY-MM-DD')), '{}') into extra from public.online_class_extra x
   where x.class_name = any(public._online_classes(p_sid)) and to_char(x.day, 'YYYY-MM') = ym;
  select min(k2) into join_d from jsonb_object_keys(cal) k2 where (cal -> k2 ->> 'o')::numeric > 0;

  /* 앱 반 고르기 (online-run.js groups · appOf) — 반 정보가 다 있으면 그 기간이 반 달력 */
  lec := coalesce((select jsonb_agg(l) from jsonb_array_elements(case when jsonb_typeof(d -> 'lectures') = 'array' then d -> 'lectures' else '[]'::jsonb end) l
                    where jsonb_typeof(l) = 'object' and public._onum(l -> 'order') > 0 and public._onum(l -> 'order') < 100000), '[]'::jsonb);
  metas := coalesce((select jsonb_agg(public._mh_meta(m)) from jsonb_array_elements(case when jsonb_typeof(d -> 'classes') = 'array' then d -> 'classes' else '[]'::jsonb end) m
                      where jsonb_typeof(m) = 'object'), '[]'::jsonb);
  select coalesce(array_agg(distinct x order by x), '{}') into offs from (
    select floor(public._onum(l -> 'order') / 1000) * 1000 as x from jsonb_array_elements(lec) l
    union select public._onum(m -> 'off') from jsonb_array_elements(metas) m) q;
  hit_off := null;
  foreach goff in array offs loop
    info := (select m from jsonb_array_elements(metas) with ordinality e(m, pos) where public._onum(m -> 'off') = goff order by pos limit 1);
    if coalesce(info ->> 'openDate', '') ~ '^\d{4}-\d{2}-\d{2}$' then g_ym := left(info ->> 'openDate', 7);
    else
      select coalesce(array_agg(k2 order by k2), '{}') into gds from jsonb_object_keys(cal) k2
       where (cal -> k2 ->> 'o')::numeric > 0 and (cal -> k2 ->> 'o')::numeric < 100000 and floor((cal -> k2 ->> 'o')::numeric / 1000) * 1000 = goff;
      g_ym := case when coalesce(array_length(gds, 1), 0) > 0 then left(gds[(array_length(gds, 1) / 2) + 1], 7) else '' end;
    end if;
    if g_ym = ym then hit_off := goff; hit_info := coalesce(info, '{}'::jsonb); end if;
  end loop;
  if hit_off is not null then
    info := hit_info; mis := '{}';
    if coalesce(info ->> 'openDate', '') !~ '^\d{4}-\d{2}-\d{2}$' then mis := mis || '반 시작일'::text; end if;
    if coalesce(info ->> 'closeDate', '') !~ '^\d{4}-\d{2}-\d{2}$' then mis := mis || '반 종료일'::text; end if;
    if jsonb_typeof(info -> 'hasSections') is distinct from 'boolean' then mis := mis || '구간 반 여부'::text; end if;
    if public._ofin(info -> 'refundThreshold') is null then mis := mis || '환급 기준'::text; end if;
    if coalesce(array_length(mis, 1), 0) = 0 then a_open := info ->> 'openDate'; a_close := info ->> 'closeDate'; end if;
  end if;

  /* 1차 — 이번 달 날짜 · 그 날 기록 */
  for i in 1..nd loop
    dd := ym || '-' || lpad(i::text, 2, '0');
    c := cal -> dd;
    ds := ds || dd; hasc := hasc || (c is not null);
    ords := ords || coalesce((c ->> 'o')::numeric, 0); sts := sts || coalesce(c ->> 's', 'none');
    if c is not null then last_cal := dd; end if;
  end loop;
  empty := last_cal = '';
  /* 141 — 오늘 과제는 마감(그날 밤 12시) 전이라 아직 안 냈으면 분모에서 뺌 · 냈으면 셈 */
  if to_char(t, 'YYYY-MM') = ym then t_ord := ords[extract(day from t)::int]; t_pend := sts[extract(day from t)::int] not in ('onTime', 'late'); end if;

  /* 2차 — 회차(반 달력 · 그 학생 첫날부터) · 종류(직원 ks · 학생 km) */
  for i in 1..nd loop
    dd := ds[i]; ord := ords[i]; st := sts[i];
    wk := extract(isodow from dd::date) in (6, 7);
    cntd := (not wk or dd = any(extra) or (hasc[i] and ord > 0)) and (a_open = '' or dd >= a_open) and (a_close = '' or dd <= a_close)
            and (join_d is null or dd >= join_d);
    cnt := cnt || cntd; gp := gp || null::text; seg := seg || null::int;
    if not cntd then ks := ks || 'off'::text; km := km || 'off'::text; continue; end if;
    if st = 'onTime' then ks := ks || 'ok'::text; km := km || 'ok'::text; continue; end if;
    km := km || (case when dd > tt then 'future' when dd = tt then case when st = 'late' then 'late' else 'today' end else case when st = 'late' then 'late' else 'miss' end end);
    ks := ks || (case when dd = any(ex) then 'excused' when dd > tt then 'future' when dd = tt then case when st = 'late' then 'late' else 'today' end else case when st = 'late' then 'late' else 'miss' end end);
  end loop;

  /* 골든패스 — 그 달 첫 미제출 · 늦은 인증 (직원만) */
  if not empty then
    for i in 1..nd loop
      if cnt[i] and ks[i] in ('miss', 'late') then gp[i] := ks[i]; ks[i] := 'golden'; golden := ds[i]; exit; end if;
    end loop;
  end if;

  for i in 1..nd loop if cnt[i] then cd := cd || i; end if; end loop;
  n := coalesce(array_length(cd, 1), 0);

  /* 허브 기준 구간 — 회차를 3으로(나머지는 3구간) · 학생 카드 · 월말 정리용(그대로) */
  b := n / 3;
  for k in 1..3 loop
    p_from := case k when 1 then 0 when 2 then b else b * 2 end;
    p_to := case k when 1 then b when 2 then b * 2 else n end;
    ok_n := 0; miss_n := 0; open_b := false;
    for i in (p_from + 1)..p_to loop
      if ks[cd[i]] in ('ok', 'excused', 'golden') then ok_n := ok_n + 1; end if;
      if ks[cd[i]] in ('miss', 'late') then miss_n := miss_n + 1; end if;
      if ks[cd[i]] in ('future', 'today') then open_b := true; end if;
    end loop;
    hstate := case when p_to <= p_from then 'none' when miss_n > 0 then 'missed' when not open_b then 'done' when ok_n > 0 then 'run' else 'wait' end;
    hub := hub || jsonb_build_object('no', k, 'n', greatest(p_to - p_from, 0), 'ok', ok_n, 'state', hstate,
                                     'from', case when p_to > p_from then ds[cd[p_from + 1]] else '' end, 'to', case when p_to > p_from then ds[cd[p_to]] else '' end);
  end loop;

  /* 연속 (121 · online-run.js streakOf) */
  for i in reverse n..1 loop
    exit when n = 0;
    if ds[cd[i]] > tt or ks[cd[i]] in ('today', 'future', 'excused') then continue; end if;
    kk := case when ks[cd[i]] = 'golden' then gp[cd[i]] else ks[cd[i]] end;
    if kk in ('ok', 'late') then streak := streak + 1; else exit; end if;
  end loop;
  for i in reverse n..1 loop
    exit when n = 0;
    if ds[cd[i]] > tt or km[cd[i]] in ('today', 'future') then continue; end if;
    if km[cd[i]] in ('ok', 'late') then streak_me := streak_me + 1; else exit; end if;
  end loop;
  for i in reverse n..1 loop
    exit when n = 0;
    if ds[cd[i]] >= tt then continue; end if;
    if coalesce(gp[cd[i]], ks[cd[i]]) = 'miss' then miss_run := miss_run + 1; else exit; end if;
  end loop;
  for i in 1..nd loop
    if ds[i] = tt then
      today_k := case when cnt[i] then ks[i] else 'none' end;
      today_m := case when cnt[i] then km[i] else 'none' end;
    end if;
    if cnt[i] and (ds[i] < tt or (ds[i] = tt and sts[i] in ('onTime', 'late'))) then m_open := m_open + 1; if sts[i] in ('onTime', 'late') then m_done := m_done + 1; end if; end if;
    if cnt[i] and km[i] = 'ok' then m_ok := m_ok + 1; end if;
  end loop;

  /* 125 — 날짜별 표시(반 「이번 달 평균 제출률」 · 날짜별 막대) — 그 달 날마다 한 글자
     '.' 반 달력에 숙제 없음(주말 자율 · 합류 전 · 앱 반 기간 밖) · 'o' 냄(정시 · 늦게) · 'x' 안 냄(오늘 아직 포함) · '-' 앞으로 올 날 */
  for i in 1..nd loop
    marks := marks || case when not cnt[i] then '.' when ds[i] > tt then '-' when sts[i] in ('onTime', 'late') then 'o' else 'x' end;
  end loop;

  /* 앱 기준 구간 */
  if hit_off is not null then
    info := hit_info; mis := '{}';
    if coalesce(info ->> 'openDate', '') !~ '^\d{4}-\d{2}-\d{2}$' then mis := mis || '반 시작일'::text; end if;
    if coalesce(info ->> 'closeDate', '') !~ '^\d{4}-\d{2}-\d{2}$' then mis := mis || '반 종료일'::text; end if;
    if jsonb_typeof(info -> 'hasSections') is distinct from 'boolean' then mis := mis || '구간 반 여부'::text; end if;
    if public._ofin(info -> 'refundThreshold') is null then mis := mis || '환급 기준'::text; end if;
    app_missing := to_jsonb(mis);
    if coalesce(array_length(mis, 1), 0) > 0 then app_status := 'unknown';
    else
      open_d := public._odate(info ->> 'openDate'); close_d := public._odate(info ->> 'closeDate'); th := public._ofin(info -> 'refundThreshold');
      total := case when open_d is not null and close_d is not null then (close_d - open_d) + 1 end;
      if not (info ->> 'hasSections')::boolean or total is null or not (total > 26) then app_status := 'nosec';
      else
        app_status := 'ok';
        given := case when jsonb_typeof(info -> 'sectionStats') = 'array' then info -> 'sectionStats' end;
        from_app := given is not null and jsonb_array_length(given) = 3;
        bs := total / 3; sec_s := array[1, bs + 1, bs * 2 + 1]; sec_e := array[bs, bs * 2, total];
        for k in 1..3 loop
          gv := case when from_app then (select x from jsonb_array_elements(given) x where public._onum(x -> 'section') = k limit 1) end;
          if gv is not null then s_on := public._onum(gv -> 'on'); s_n := public._onum(gv -> 'n'); s_rate := public._onum(gv -> 'rate');
          else
            select coalesce(sum(public._onum(l -> 'hwTotal')), 0), coalesce(sum(public._onum(l -> 'hwOnTime')), 0) into s_n, s_on
              from jsonb_array_elements(lec) l
             where floor(public._onum(l -> 'order') / 1000) * 1000 = hit_off
               and public._onum(l -> 'order') - hit_off between sec_s[k] and sec_e[k]
               and not (t_pend and t_ord > 0 and public._onum(l -> 'order') = t_ord)   /* 141 — 마감 전 오늘 회차는 뺌 */
               and not exists (select 1 from jsonb_object_keys(cal) k3 where k3 < a_open and (cal -> k3 ->> 'o')::numeric = public._onum(l -> 'order'));   /* 143 — 미리 열린 날(반 시작 전) 강은 뺌 */
            s_rate := case when s_n > 0 then floor((s_on::float8 / s_n::float8) * 100 + 0.5) else 0 end;
          end if;
          f_t := to_char(open_d + (sec_s[k] - 1), 'YYYY-MM-DD'); t_t := to_char(open_d + (sec_e[k] - 1), 'YYYY-MM-DD');
          s_state := case when not (tt >= f_t) then 'wait' when not (tt > t_t) then 'run' when s_rate >= th then 'done' else 'missed' end;
          /* 123 — 남은 숙제 · 골든패스 · 사정 인정(같은 기간 · 반 달력) */
          l_n := 0; h_x := 0;
          for i in 1..nd loop
            if cnt[i] and ds[i] >= f_t and ds[i] <= t_t then
              if km[i] in ('future', 'today') then l_n := l_n + 1; end if;
              if ds[i] <= tt and ks[i] in ('golden', 'excused') then h_x := h_x + 1; end if;
            end if;
          end loop;
          h_rate := case when h_x = 0 then s_rate when s_n > 0 then floor((least(s_on + h_x, s_n)::float8 / s_n::float8) * 100 + 0.5) else 0 end;
          app_secs := app_secs || jsonb_build_object('no', k, 's', sec_s[k], 'e', sec_e[k], 'from', f_t, 'to', t_t, 'on', s_on, 'n', s_n, 'rate', s_rate, 'state', s_state,
                                                     'left', l_n, 'hx', h_x, 'pass', s_rate >= th, 'hpass', h_rate >= th);
          for i in 1..nd loop
            if ords[i] <> 0 and ords[i] < 100000 and floor(ords[i] / 1000) * 1000 = hit_off and ords[i] - hit_off between sec_s[k] and sec_e[k] then seg[i] := k; end if;
          end loop;
          if s_state = 'run' and run_no is null then run_no := k; run_on := s_on; run_n := s_n; end if;
        end loop;
      end if;
    end if;
  end if;

  /* 기본 구간 (121 · 122 반 달력) — 그 달 1일 ~ 말일 · 3등분 · 구간마다 오늘까지 반 달력에서 열린 날 중 정시 */
  if app_status in ('none', 'unknown') then
    app_def := true; app_status := 'ok'; app_secs := '[]'::jsonb; run_no := null;
    th := public._online_th(p_sid);
    first_d := date_trunc('month', t)::date;
    bs := nd / 3; sec_s := array[1, bs + 1, bs * 2 + 1]; sec_e := array[bs, bs * 2, nd];
    for k in 1..3 loop
      s_on := 0; s_n := 0; l_n := 0; h_x := 0;
      for i in sec_s[k]..sec_e[k] loop
        if cnt[i] and (ds[i] < tt or (ds[i] = tt and sts[i] in ('onTime', 'late'))) then s_n := s_n + 1; if sts[i] = 'onTime' then s_on := s_on + 1; end if; end if;
        if cnt[i] then seg[i] := k; end if;
        if cnt[i] and km[i] in ('future', 'today') then l_n := l_n + 1; end if;
        if cnt[i] and ds[i] <= tt and ks[i] in ('golden', 'excused') then h_x := h_x + 1; end if;
      end loop;
      s_rate := case when s_n > 0 then floor((s_on::float8 / s_n::float8) * 100 + 0.5) else 0 end;
      h_rate := case when h_x = 0 then s_rate when s_n > 0 then floor((least(s_on + h_x, s_n)::float8 / s_n::float8) * 100 + 0.5) else 0 end;
      f_t := to_char(first_d + (sec_s[k] - 1), 'YYYY-MM-DD'); t_t := to_char(first_d + (sec_e[k] - 1), 'YYYY-MM-DD');
      s_state := case when not (tt >= f_t) then 'wait' when not (tt > t_t) then 'run' when s_rate >= th then 'done' else 'missed' end;
      app_secs := app_secs || jsonb_build_object('no', k, 's', sec_s[k], 'e', sec_e[k], 'from', f_t, 'to', t_t, 'on', s_on, 'n', s_n, 'rate', s_rate, 'state', s_state, 'def', true,
                                                 'left', l_n, 'hx', h_x, 'pass', s_rate >= th, 'hpass', h_rate >= th);
      if s_state = 'run' and run_no is null then run_no := k; run_on := s_on; run_n := s_n; end if;
    end loop;
  end if;

  /* 구간 위험 */
  if app_status = 'ok' then
    if run_no is not null then
      left_n := 0;
      for i in 1..nd loop if cnt[i] and ds[i] >= tt and seg[i] = run_no and ks[i] <> 'ok' then left_n := left_n + 1; end if; end loop;
      best := case when run_n + left_n > 0 then (run_on + left_n)::float8 / (run_n + left_n)::float8 * 100 else 0 end;
      miss1 := case when run_n + left_n > 0 then (run_on + left_n - 1)::float8 / (run_n + left_n)::float8 * 100 else 0 end;
      if left_n > 0 and best >= th and miss1 < th then risk := 'app'; risk_sec := run_no; risk_left := left_n; end if;
    end if;
  else
    select (h ->> 'no')::int into risk_sec from jsonb_array_elements(hub) h where h ->> 'state' = 'run' order by (h ->> 'no')::int limit 1;
    if risk_sec is not null and golden is not null then risk := 'hub'; else risk_sec := null; end if;
  end if;

  select max(public._ots(h ->> 'submittedAt')) into last_sub from (
    select h from jsonb_array_elements(case when jsonb_typeof(d -> 'history') = 'array' then d -> 'history' when jsonb_typeof(d -> 'recent') = 'array' then d -> 'recent' else '[]'::jsonb end) h
    union all select h from jsonb_array_elements(case when jsonb_typeof(o -> 'history') = 'array' then o -> 'history' else '[]'::jsonb end) h) q
   where jsonb_typeof(h) = 'object';

  insert into public.online_student_stats as x (student_id, ym, calc_day, has_rec, today_kind, today_me, month_done, month_open, month_ok, streak, streak_me, miss_run,
                                                risk, risk_sec, risk_left, app_status, app_missing, app_secs, hub_secs, golden, ex_n, last_submit, fetched_at, err, app_def, day_marks, updated_at)
  values (p_sid, ym, t, true, today_k, today_m, m_done, m_open, m_ok, streak, streak_me, miss_run, risk, risk_sec, risk_left, app_status, app_missing, app_secs, hub,
          golden, (select count(*) from unnest(ks) z where z = 'excused'), last_sub, fat, '', app_def, marks, now())
  on conflict (student_id) do update set ym = excluded.ym, calc_day = excluded.calc_day, has_rec = true, today_kind = excluded.today_kind, today_me = excluded.today_me,
    month_done = excluded.month_done, month_open = excluded.month_open, month_ok = excluded.month_ok, streak = excluded.streak, streak_me = excluded.streak_me, miss_run = excluded.miss_run,
    risk = excluded.risk, risk_sec = excluded.risk_sec, risk_left = excluded.risk_left, app_status = excluded.app_status, app_missing = excluded.app_missing,
    app_secs = excluded.app_secs, hub_secs = excluded.hub_secs, golden = excluded.golden, ex_n = excluded.ex_n, last_submit = excluded.last_submit,
    fetched_at = excluded.fetched_at, err = '', app_def = excluded.app_def, day_marks = excluded.day_marks, updated_at = now();
end;
$$;
revoke all on function public._online_calc(uuid, date) from public, anon, authenticated;

/* 종강반 · 최종본 숫자 (137 을 고침) — 반 기간(규칙) 안만 · 미리 열린 날 강은 구간에서 뺌 · 나머지는 137 그대로 */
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
           where off is not null and floor(public._onum(l -> 'order') / 1000) * 1000 = off and public._onum(l -> 'order') - off between sec_s[k] and sec_e[k]
             and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d -> 'calendar') = 'array' then d -> 'calendar' else '[]'::jsonb end) cc
                              where jsonb_typeof(cc) = 'object' and coalesce(cc ->> 'date', '') < to_char(o, 'YYYY-MM-DD') and public._onum(cc -> 'order') = public._onum(l -> 'order'));   /* 143 — 미리 열린 날 강은 뺌 */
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

/* ---------- 4. 이어 듣는 학생 (142 를 고침) — 「지금 듣는 반」을 규칙대로 (12월 반은 12/1 부터) ---------- */
create or replace function public._online_carry_plan(p_only text default null)
returns table(sid uuid, from_c text, to_c text, also text[], skip text[])
language plpgsql security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date;
begin
  return query
  with k as (
    select c.name, c.app_class_id::text as aid, public._online_class_meta(c.name) as mt,
           exists (select 1 from public.online_class_final f where f.class_name = c.name) as fin
      from public.classes c where c.kind = 'online' and not c.archived
  ), ks as (
    select k.name, k.aid, (k.fin or (coalesce(k.mt ->> 'close', '') ~ '^\d{4}-\d{2}-\d{2}$' and (k.mt ->> 'close')::date < t)) as ended from k
  ), st as (
    select s.id, s.class_name as cn, coalesce(r.data, '{}'::jsonb) as d
      from public.students s
      join ks on ks.name = s.class_name and ks.ended
      join public.student_links l on l.student_id = s.id and l.app_user_id is not null
      left join public.app_records r on r.student_id = s.id
     where not s.archived
  ), act as (
    select st.id, x ->> 'id' as aid, coalesce(nullif(btrim(x ->> 'title'), ''), '이름 없는 반') as title
      from st, lateral (select public._mh_meta(x0) as x
                          from jsonb_array_elements(case when jsonb_typeof(st.d -> 'classes') = 'array' then st.d -> 'classes' else '[]'::jsonb end) x0
                         where jsonb_typeof(x0) = 'object') e
     where coalesce(x ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and (x ->> 'closeDate')::date >= t
       and (coalesce(x ->> 'openDate', '') !~ '^\d{4}-\d{2}-\d{2}$' or (x ->> 'openDate')::date <= t + 14)
  ), tgt as (
    select distinct st.id, ks.name, ks.aid
      from st join ks on not ks.ended
     where (ks.aid is not null and exists (select 1 from act a where a.id = st.id and a.aid = ks.aid))
        or exists (select 1 from public.class_members m where m.student_id = st.id and m.class_name = ks.name)
  ), pr as (
    select st.id, st.cn, st.d,
           (select g.name from tgt g where g.id = st.id
             order by (exists (select 1 from act a where a.id = st.id and a.aid = g.aid and a.title = coalesce(st.d ->> 'classTitle', ''))) desc, g.name
             limit 1) as p
      from st
  )
  select pr.id, pr.cn, pr.p,
         coalesce((select array_agg(g.name order by g.name) from tgt g where g.id = pr.id and g.name is distinct from pr.p), '{}'::text[]),
         coalesce((select array_agg(distinct a.title) from act a where a.id = pr.id
                    and not exists (select 1 from ks where ks.aid = a.aid and not ks.ended)), '{}'::text[])
    from pr
   where (pr.p is not null or exists (select 1 from act a where a.id = pr.id))
     and (p_only is null or pr.p = p_only
          or exists (select 1 from tgt g where g.id = pr.id and g.name = p_only));
end;
$$;
revoke all on function public._online_carry_plan(text) from public, anon, authenticated;

/* 멈춤 (142 를 고침) — 아직 안 끝난 반이 있으면 멈추지 않음 · 끝나는 날은 규칙대로 */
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
                                         where k.name = x.cn and k.kind = 'online'))
     and not exists (select 1 from public.app_records r,
                       jsonb_array_elements(case when jsonb_typeof(r.data -> 'classes') = 'array' then r.data -> 'classes' else '[]'::jsonb end) c0,
                       lateral (select public._mh_meta(c0) as c) e
                      where r.student_id = p_sid and jsonb_typeof(c0) = 'object'
                        and coalesce(c ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$'
                        and (c ->> 'closeDate')::date >= (now() at time zone 'Asia/Seoul')::date);
$$;
revoke all on function public._online_sync_frozen(uuid) from public, anon, authenticated;

/* ---------- 5. 종강반 · 최종본 날짜 (137 을 고침) ---------- */
create or replace function public.online_class_periods()
returns jsonb language plpgsql security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; k record; mt jsonb; f public.online_class_final; st text; sm jsonb; out jsonb := '[]'::jsonb; fs date[];
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  for k in select name from public.classes where kind = 'online' and not archived order by name loop
    mt := public._online_class_meta(k.name);
    select * into f from public.online_class_final where class_name = k.name;
    fs := case when f.class_name is not null then public._mh_span(coalesce(public._mh_month(nullif(mt ->> 'title', '')), public._mh_month(k.name)), f.open_d, f.close_d) end;
    st := case when f.class_name is not null then 'ended'
               when coalesce(mt ->> 'close', '') = '' then 'unknown'
               when (mt ->> 'close')::date >= t then 'run' else 'ended' end;
    sm := case when f.class_name is not null then f.summary
               when st = 'ended' then public._online_period_calc(k.name) -> 'summary' end;
    out := out || jsonb_build_object('class', k.name, 'app_id', mt ->> 'app_id',
      'open', coalesce(to_char(fs[1], 'YYYY-MM-DD'), mt ->> 'open'), 'close', coalesce(to_char(fs[2], 'YYYY-MM-DD'), mt ->> 'close'),
      'title', mt ->> 'title', 'state', st, 'final_at', f.made_at,
      'freeze_on', case when coalesce(mt ->> 'close', '') <> '' then to_char((mt ->> 'close')::date + 8, 'YYYY-MM-DD') end, 'summary', sm);
  end loop;
  return jsonb_build_object('conf', public._online_b_conf(), 'today', to_char(t, 'YYYY-MM-DD'), 'classes', out);
end;
$$;
revoke all on function public.online_class_periods() from public, anon;
grant execute on function public.online_class_periods() to authenticated;

/* 이미 만든 최종본 중 기간이 규칙과 다른 반(미리 연 날이 들어간 월별 반) — 그 기간으로 다시 계산(지금 기록 · 지난 반 학생 포함) · 일지 final_span 몇 개 */
do $$
declare r record; fs date[]; v jsonb; n int := 0;
begin
  for r in select f.class_name, f.open_d, f.close_d, p.title from public.online_class_final f left join public.online_class_period p on p.class_name = f.class_name loop
    fs := public._mh_span(coalesce(public._mh_month(nullif(r.title, '')), public._mh_month(r.class_name)), r.open_d, r.close_d);
    if fs[1] is not distinct from r.open_d and fs[2] is not distinct from r.close_d then continue; end if;
    v := public._online_period_calc(r.class_name);
    if coalesce((v ->> 'ok')::boolean, false) and (v -> 'meta' ->> 'open')::date = fs[1] then
      update public.online_class_final set open_d = fs[1], close_d = fs[2], summary = v -> 'summary', rows = v -> 'rows', made_by = left('기간 규칙 143 · ' || made_by, 80)
       where class_name = r.class_name;
    else
      update public.online_class_final set open_d = fs[1], close_d = fs[2] where class_name = r.class_name;
    end if;
    n := n + 1;
  end loop;
  if n > 0 then perform public._online_final_add('final_span', n); end if;
end;
$$;

/* ---------- 6. 러닝노트 앱 카드 달 이름 (142 를 고침) ---------- */
/* 반 달(1 ~ 12) — 월별 마라톤만(앱 반 이름 → 코치룸 반 이름) · 시즌 반은 null */
create or replace function public._class_month(p_class text)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(public._mh_month((select nullif(p.title, '') from public.online_class_period p where p.class_name = p_class)), public._mh_month(p_class));
$$;
revoke all on function public._class_month(text) from public, anon, authenticated;

/* ---------- 7. 지난 반 토큰 — 반 id · 반 이름 · 반 시작일과 함께 ---------- */
alter table public.student_share_hist add column if not exists app_class_id bigint;
alter table public.student_share_hist add column if not exists title text not null default '';
alter table public.student_share_hist add column if not exists open_d date;

/* app_share_code 가 다른 토큰으로 바뀔 때(어디서 바꾸든) 예전 값을 남김 — 받아 둔 명단에서 반 id · 없으면 연결의 반 · 학생 반 */
create or replace function public._share_keep_old()
returns trigger language plpgsql security definer set search_path = public as $$
declare aid bigint; lab text;
begin
  if coalesce(old.app_share_code, '') = '' or old.app_share_code is not distinct from new.app_share_code then return new; end if;
  select r.app_class_id into aid from public.app_roster_share r
   where r.token = old.app_share_code and (old.app_user_id is null or r.uid = old.app_user_id) order by r.seen_at desc limit 1;
  lab := coalesce(nullif(old.app_share_class, ''), (select k.name from public.classes k where k.app_class_id = aid order by k.name limit 1),
                  (select s.class_name from public.students s where s.id = old.student_id), '지난 반');
  insert into public.student_share_hist (student_id, token, label, app_class_id)
  values (old.student_id, old.app_share_code, left(coalesce(lab, '지난 반'), 80), aid)
  on conflict (student_id, token) do update set app_class_id = coalesce(public.student_share_hist.app_class_id, excluded.app_class_id);
  return new;
end;
$$;
revoke all on function public._share_keep_old() from public, anon, authenticated;
drop trigger if exists share_keep_old on public.student_links;
create trigger share_keep_old before update of app_share_code on public.student_links
  for each row execute function public._share_keep_old();

/* 이미 부른 앱 반(다시 부르지 않음) · 실패는 3번까지 다음 날 다시 */
create table if not exists public.share_class_seen (
  app_class_id bigint primary key,
  title        text not null default '',
  done         boolean not null default false,
  tries        integer not null default 0,
  n            integer not null default 0,
  last_at      timestamptz not null default now()
);
alter table public.share_class_seen enable row level security;
revoke all on public.share_class_seen from anon, authenticated;

/* 부를 반 — 연결된 학생 앱 기록(지금 · 옛 기록)의 반 id 중 아직 안 부른 것 · 하루 30번까지(일지 share_call) · 학생 많은 반부터 */
create or replace function public.share_past_due(p_limit integer default 3)
returns jsonb language plpgsql security definer set search_path = public as $$
declare dayn int; lim int; out jsonb;
begin
  select coalesce(sum(n), 0) into dayn from public.online_final_log where day = (now() at time zone 'Asia/Seoul')::date and kind = 'share_call';
  lim := least(greatest(coalesce(p_limit, 3), 0), 30 - dayn);
  if lim <= 0 then return '[]'::jsonb; end if;
  with c as (
    select (x ->> 'id')::bigint as id, max(left(coalesce(x ->> 'title', ''), 80)) as title, count(distinct a.student_id) as k
      from public.app_records a
      join public.student_links l on l.student_id = a.student_id and l.app_user_id is not null
      join public.students s on s.id = a.student_id and not s.archived
      cross join lateral jsonb_array_elements(
        (case when jsonb_typeof(a.data -> 'classes') = 'array' then a.data -> 'classes' else '[]'::jsonb end) ||
        (case when jsonb_typeof(a.old) = 'object' and jsonb_typeof(a.old -> 'classes') = 'array' then a.old -> 'classes' else '[]'::jsonb end)) x
     where jsonb_typeof(x) = 'object' and coalesce(x ->> 'id', '') ~ '^\d{1,15}$'
     group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title) order by c.k desc, c.id desc), '[]'::jsonb) into out
    from (select * from c
           where not exists (select 1 from public.share_class_seen z where z.app_class_id = c.id
                              and (z.done or z.tries >= 3 or z.last_at > now() - interval '20 hours'))
           order by c.k desc, c.id desc limit lim) c;
  return out;
end;
$$;
revoke all on function public.share_past_due(integer) from public, anon, authenticated;
grant execute on function public.share_past_due(integer) to service_role;

/* 받은 명단 넣기 — p_rows 가 null 이면 실패(다음 날 다시 · 3번까지) · 그 반을 기록에 가진 학생만 · 지금 쓰는 토큰 · 지금 반은 빼고 지난 반으로 */
create or replace function public.share_past_save(p_app_class bigint, p_title text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; v_uid bigint; tok text; x record; n int := 0; ttl text := left(coalesce(p_title, ''), 80); od date;
begin
  if p_app_class is null or p_app_class <= 0 then return jsonb_build_object('ok', false); end if;
  perform public._online_final_add('share_call', 1);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    insert into public.share_class_seen as z (app_class_id, title, tries, last_at) values (p_app_class, ttl, 1, now())
    on conflict (app_class_id) do update set tries = z.tries + 1, last_at = now();
    return jsonb_build_object('ok', false, 'failed', true);
  end if;
  for r in select * from jsonb_array_elements(p_rows) limit 500 loop
    v_uid := case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end;
    tok := btrim(coalesce(r ->> 'share', ''));
    if v_uid is null or v_uid <= 0 or tok !~ '^[A-Za-z0-9_-]{8,128}$' then continue; end if;
    insert into public.app_roster_share (app_class_id, uid, token) values (p_app_class, v_uid, tok)
    on conflict (app_class_id, uid) do update set token = excluded.token, seen_at = now();
    for x in
      select l.student_id, coalesce(l.app_share_code, '') cur, s.class_name,
             (select m from jsonb_array_elements(
                (case when jsonb_typeof(a.data -> 'classes') = 'array' then a.data -> 'classes' else '[]'::jsonb end) ||
                (case when jsonb_typeof(a.old) = 'object' and jsonb_typeof(a.old -> 'classes') = 'array' then a.old -> 'classes' else '[]'::jsonb end)) m
               where jsonb_typeof(m) = 'object' and m ->> 'id' = p_app_class::text limit 1) as meta
        from public.student_links l
        join public.students s on s.id = l.student_id and not s.archived
        join public.app_records a on a.student_id = l.student_id
       where l.app_user_id = v_uid
    loop
      if x.meta is null or tok = x.cur then continue; end if;                                             /* 그 반을 기록에 가진 학생만 · 지금 쓰는 토큰은 빼고 */
      if exists (select 1 from public.classes k where k.name = x.class_name and k.app_class_id = p_app_class) then continue; end if;   /* 지금 반 */
      od := public._odate(public._mh_meta(x.meta) ->> 'openDate');
      insert into public.student_share_hist as h (student_id, token, label, app_class_id, title, open_d)
      values (x.student_id, tok, left(coalesce((select k.name from public.classes k where k.app_class_id = p_app_class order by k.name limit 1), nullif(ttl, ''), nullif(x.meta ->> 'title', ''), '지난 반'), 80),
              p_app_class, left(coalesce(nullif(x.meta ->> 'title', ''), ttl), 80), od)
      on conflict (student_id, token) do update set app_class_id = coalesce(h.app_class_id, excluded.app_class_id),
        title = case when h.title = '' then excluded.title else h.title end, open_d = coalesce(h.open_d, excluded.open_d);
      n := n + 1;
    end loop;
  end loop;
  insert into public.share_class_seen as z (app_class_id, title, done, tries, n, last_at) values (p_app_class, ttl, true, 0, n, now())
  on conflict (app_class_id) do update set done = true, n = excluded.n, title = excluded.title, last_at = now();
  if n > 0 then perform public._online_final_add('share_past', n); end if;
  return jsonb_build_object('ok', true, 'n', n);
end;
$$;
revoke all on function public.share_past_save(bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.share_past_save(bigint, text, jsonb) to service_role;

/* 러닝노트 · 학부모 화면 (142 를 고침) — m = 지금 반 달(월별 반) · name = 지금 반 이름(시즌 반 짧은 이름용) · 온라인 반일 때만
   past[] = { label(코치룸 반), title(앱 반), m(월별 반 달 · 시즌 반 null), url } — 지금 토큰 · 지금 반은 빼고 · 최근 반부터 12개 */
create or replace function public.hub_share_past(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; cn text; aid bigint; onl boolean;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return jsonb_build_object('m', null, 'name', null, 'past', '[]'::jsonb); end if;
  select st.class_name into cn from public.students st where st.id = s.id;
  select k.app_class_id, k.kind = 'online' into aid, onl from public.classes k where k.name = cn;
  return jsonb_build_object(
    'm', case when coalesce(onl, false) then public._class_month(cn) end,
    'name', case when coalesce(onl, false) then coalesce((select nullif(p.title, '') from public.online_class_period p where p.class_name = cn), cn) end,
    'past', coalesce((select jsonb_agg(jsonb_build_object('label', h.label, 'title', h.title, 'm', coalesce(public._mh_month(nullif(h.title, '')), public._mh_month(h.label)),
                                                         'url', 'https://marathonstudy.com/share/report/' || h.token) order by h.od desc, h.saved_at desc)
                        from (select h.*, coalesce(h.open_d, h.saved_at::date) od from public.student_share_hist h
                               where h.student_id = s.id and h.token <> coalesce(s.app_share_code, '') and (aid is null or h.app_class_id is distinct from aid)
                                 and h.token ~ '^[A-Za-z0-9_-]{8,128}$'
                               order by coalesce(h.open_d, h.saved_at::date) desc, h.saved_at desc limit 12) h), '[]'::jsonb));
end;
$$;
revoke all on function public.hub_share_past(text) from public;
grant execute on function public.hub_share_past(text) to anon, authenticated;

select public.online_stats_all() as "온라인 학생 다시 계산(명)";

-- ============================================================
--  확인 — 모두 true · 마지막 두 줄은 규칙이 바꾼 반 기간(반 이름 · 앱 날짜 → 규칙 날짜) · 지난 반 토큰 수
-- ============================================================
select '142 가 먼저 있음(student_share_hist)' as what, (to_regclass('public.student_share_hist') is not null)::text as ok
union all select '규칙 — 12월 반을 11/30 에 열어도 12/1 ~ 12/31', (public._mh_span(public._mh_month('12월 마라톤'), '2026-11-30', '2026-12-31') = array['2026-12-01'::date, '2026-12-31'::date])::text
union all select '규칙 — 12월 말에 연 1월 반은 다음 해 1월', (public._mh_span(public._mh_month('1월 마라톤'), '2026-12-30', '2027-01-31') = array['2027-01-01'::date, '2027-01-31'::date])::text
union all select '규칙 — 시즌 반(파이널 VOL.1)은 앱 날짜 그대로', (public._mh_span(public._mh_month('파이널 VOL.1'), '2026-10-12', '2026-11-20') = array['2026-10-12'::date, '2026-11-20'::date])::text
union all select '쓰는 곳 — 학생 요약 · 반 기간 · 이어 듣기 · 멈춤', (position('_mh_meta' in pg_get_functiondef('public._online_calc(uuid,date)'::regprocedure)) > 0
  and position('_mh_meta' in pg_get_functiondef('public._online_class_meta(text)'::regprocedure)) > 0
  and position('_mh_meta' in pg_get_functiondef('public._online_carry_plan(text)'::regprocedure)) > 0
  and position('_mh_meta' in pg_get_functiondef('public._online_sync_frozen(uuid)'::regprocedure)) > 0)::text
union all select '토큰이 바뀌면 예전 값 남김(트리거)', exists (select 1 from pg_trigger where tgname = 'share_keep_old' and not tgisinternal)::text
union all select '지난 반 토큰 채우기 — 서버만 부름', (to_regprocedure('public.share_past_due(integer)') is not null and not has_function_privilege('authenticated', 'public.share_past_save(bigint,text,jsonb)', 'execute'))::text
union all select '반 기간(규칙으로 바뀐 것)', coalesce((select string_agg(class_name || ' ' || to_char(open_d, 'MM/DD') || '~' || to_char(close_d, 'MM/DD'), ' · ') from public.online_class_period
                                          where (info ->> 'app_open') is not null and (info ->> 'app_open') <> to_char(open_d, 'YYYY-MM-DD')), '없음')
union all select '지난 반 토큰(학생 수 · 개)', (select count(distinct student_id) || '명 · ' || count(*) || '개' from public.student_share_hist);
