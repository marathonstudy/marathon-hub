-- ============================================================
--  migration-216-managed-enrolled.sql — 20261225g · 215 다음 · 여러 번 실행해도 됨 · 함수 배포 없음
--  「수강 중」 판정 한 곳 — 관리 대상 반(월별 · 썸머 · 윈터 마라톤)만
--
--  왜 — 앱에서 월별 · 썸머 · 윈터 마라톤이 아닌 반(openType completion 「언어와 매체 8주완성」 · 약점 정복 · 체험 · 패키지 · 내신대비 등)만
--       남은 학생이 「지금 반」으로 잡힘: 앱 반 기간(1월 ~ 12월)이 오늘을 덮으면 반 이름과 상관없이 지금 반(193 _app_cls_open)
--       → 동기화 「지금 반」 차례(30분 ~ 1시간) · 러닝노트 홈 이번 주 ✕ · 「0일 연속」 · 「61/253일」
--  바뀐 것
--   1. _cls_managed(반 이름) — 관리 대상 반인지 한 곳(화면 NoteStats.clsManaged 와 같은 규칙 · 이름에 「마라톤」 + N월 · N-M월 · 썸머 · 윈터 ·
--      약점 · 체험 · 수능특강 · 수능완성 · 패키지 · 언어와 매체 · 언매 · 음운 · 내신 · 수학 · 과학은 아님) · 173 _king_live 도 이것을 씀(결과 같음)
--   2. _app_cls_open — 앱 반 중 관리 대상 반만 「지금 반」(동기화 우선순위 _app_sync_cand.cur · 다음 차례 1시간)
--   3. _hub_enrolled(학생, 날) — 「수강 중」 한 곳 = 코치룸 지금 반(183 _deep_active 규칙 그대로) 또는 앱의 지금 관리 대상 반
--      · _deep_active(정밀 분석 「수강 중 / 미수강」 · 사진 받기 차례 · 215)는 이것을 부름 → 코치룸 반이 지난 반으로 남아 있어도 앱에서 12월 마라톤을 들으면 수강 중
--   4. 제출률 집계(_online_calc) — 같은 달에 반이 둘이면 관리 대상 반을 앞에(화면 OnlineRun.appOf 와 같음 · 그 밖 계산 147 그대로)
--  학생 이름 · 번호는 어디에도 남기지 않음 · 지우는 것 없음 · 문자 · 알림톡 없음 · 앱(Replit) 그대로
-- ============================================================

/* ---------- 1. 관리 대상 반 ---------- */
create or replace function public._cls_managed(p_name text)
returns boolean language plpgsql immutable set search_path = public as $$
declare s text := coalesce(p_name, ''); m text[];
begin
  if s !~ '마라톤' then return false; end if;
  if s ~ '(약점|체험|수능[[:space:]]*특강|수능[[:space:]]*완성|패키지|언어[[:space:]]*와[[:space:]]*매체|언매|음운|내신|수학|과학)' then return false; end if;
  m := regexp_match(s, '(^|[^0-9])([0-9]{1,2})[[:space:]]*[-~][[:space:]]*([0-9]{1,2})[[:space:]]*월');
  if m is not null and m[2]::int between 1 and 12 and m[3]::int between 1 and 12 then return true; end if;
  m := regexp_match(s, '(^|[^0-9])([0-9]{1,2})[[:space:]]*월');
  if m is not null and m[2]::int between 1 and 12 then return true; end if;
  return s ~ '(썸머|윈터)';
end;
$$;
revoke all on function public._cls_managed(text) from public, anon, authenticated;

/* 173 _king_live — 관리 대상 판정만 _cls_managed 로(그 날이 이름의 달 안인지는 그대로) */
create or replace function public._king_live(p_name text, p_day date)
returns boolean language plpgsql immutable set search_path = public as $$
declare s text := coalesce(p_name, ''); m text[]; a int; b int; d int;
begin
  if p_day is null or not public._cls_managed(s) then return false; end if;
  d := extract(month from p_day)::int;
  m := regexp_match(s, '(^|[^0-9])([0-9]{1,2})[[:space:]]*[-~][[:space:]]*([0-9]{1,2})[[:space:]]*월');
  if m is not null then a := m[2]::int; b := m[3]::int;
  else
    m := regexp_match(s, '(^|[^0-9])([0-9]{1,2})[[:space:]]*월');
    if m is not null then a := m[2]::int; b := a; end if;
  end if;
  if a is null or a < 1 or a > 12 or b < 1 or b > 12 then return s ~ '(썸머|윈터)'; end if;
  return case when a <= b then d between a and b else d >= a or d <= b end;
end;
$$;
revoke all on function public._king_live(text, date) from public, anon, authenticated;

/* ---------- 2. 앱의 지금 반 — 관리 대상 반만 (193 에 _cls_managed 한 줄) ---------- */
create or replace function public._app_cls_open(p_cls jsonb, p_day date)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(bool_or(
           coalesce(m ->> 'openDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and (m ->> 'openDate')::date <= p_day
       and coalesce(m ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and (m ->> 'closeDate')::date >= p_day
       and coalesce(m ->> 'sus', '') in ('', '0')
       and public._cls_managed(c ->> 'title')), false)
    from jsonb_array_elements(case when jsonb_typeof(p_cls) = 'array' then p_cls else '[]'::jsonb end) c
    cross join lateral (select public._mh_meta(c) m) x
   where jsonb_typeof(c) = 'object';
$$;
revoke all on function public._app_cls_open(jsonb, date) from public, anon, authenticated;

/* ---------- 3. 수강 중 — 한 곳 ---------- */
create or replace function public._hub_enrolled(p_sid uuid, p_day date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.students st join public.classes k on k.name = st.class_name
     where st.id = p_sid and not st.archived and not coalesce(k.archived, false)
       and (k.end_on is null or k.end_on >= p_day)
       and (k.name !~ '\d{1,2}(-\d+)?월'
            or substring(k.name from '(\d{1,2})(?:-\d+)?월')::int in (extract(month from p_day)::int, extract(month from (p_day + interval '1 month'))::int)))
  or exists (
    select 1 from public.app_records r join public.students st on st.id = r.student_id
     where r.student_id = p_sid and not st.archived and public._app_cls_open(r.cls, p_day));
$$;
revoke all on function public._hub_enrolled(uuid, date) from public, anon, authenticated;

/* 183 _deep_active — 정밀 분석 「수강 중」 · 사진 받기 차례 · 215 가 부르는 이름 그대로 */
create or replace function public._deep_active(p_sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public._hub_enrolled(p_sid, (now() at time zone 'Asia/Seoul')::date);
$$;
revoke all on function public._deep_active(uuid) from public, anon, authenticated;

/* ---------- 5. 제출률 집계(_online_calc · 147 그대로 + 같은 달 반 고르기만) ---------- */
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
    /* 216 — 같은 달에 반이 둘이면 관리 대상 반(월별 · 썸머 · 윈터 마라톤 · _cls_managed)을 앞에 — 화면 OnlineRun.appOf 와 같음 */
    if g_ym = ym and (hit_off is null or public._cls_managed(info ->> 'title') or not public._cls_managed(hit_info ->> 'title')) then hit_off := goff; hit_info := coalesce(info, '{}'::jsonb); end if;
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
    /* 147 — 주중(월~금)만 센다 · 토 · 일은 앱에 내도 세지 않음(러닝노트 ✓ 만) · 예전 122 의 주말 숙제 날(extra) · 그 학생 주말 칸은 안 씀 */
    cntd := (not wk) and (a_open = '' or dd >= a_open) and (a_close = '' or dd <= a_close)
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
               and not exists (select 1 from jsonb_object_keys(cal) k3 where k3 < a_open and (cal -> k3 ->> 'o')::numeric = public._onum(l -> 'order'))   /* 143 — 미리 열린 날(반 시작 전) 강은 뺌 */
               and not exists (select 1 from jsonb_object_keys(cal) k4 where extract(isodow from k4::date) in (6, 7) and (cal -> k4 ->> 'o')::numeric = public._onum(l -> 'order'));   /* 147 — 토 · 일 강은 뺌(주중만) */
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

-- 확인 — 모두 true
select '1 관리 대상 반 판정(_cls_managed)' as what,
       (public._cls_managed('[고3] 12월 마라톤') and public._cls_managed('12-1월 윈터 마라톤') and public._cls_managed('[예비고3] 썸머 마라톤')
        and not public._cls_managed('[고3] 언어와 매체 8주완성') and not public._cls_managed('12월 약점 정복 마라톤') and not public._cls_managed('가짜 체험마라톤')
        and not public._cls_managed('[11-12월] 내신대비 마라톤'))::text as ok
union all select '2 앱 지금 반은 관리 대상만(_app_cls_open)',
       (not public._app_cls_open('[{"title":"[고3] 언어와 매체 8주완성","openDate":"2026-01-02","closeDate":"2026-12-31"}]'::jsonb, date '2026-12-23')
        and public._app_cls_open('[{"title":"[고3] 12월 마라톤","openDate":"2026-12-01","closeDate":"2026-12-31"}]'::jsonb, date '2026-12-23'))::text
union all select '3 수강 중 한 곳(_hub_enrolled · _deep_active)', (to_regprocedure('public._hub_enrolled(uuid,date)') is not null
       and position('_hub_enrolled' in pg_get_functiondef('public._deep_active(uuid)'::regprocedure)) > 0)::text
union all select '4 우수자 반 판정 그대로(_king_live)', (public._king_live('12-1월 윈터 마라톤', date '2027-01-08') and not public._king_live('12월 약점 정복 마라톤', date '2026-12-18')
       and public._king_live('[고3] 12월 마라톤', date '2026-12-18') and not public._king_live('[고3] 11월 마라톤', date '2026-12-18'))::text
union all select '5 제출률 집계 같은 달 반 고르기', (position('_cls_managed' in pg_get_functiondef('public._online_calc(uuid,date)'::regprocedure)) > 0)::text;
