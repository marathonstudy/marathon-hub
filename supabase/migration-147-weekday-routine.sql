-- ============================================================
--  마라톤 코치룸 — 주중만 세기 · 루틴 「상위 N%」 칭찬 꼬리표 (migration-147-weekday-routine.sql · 20261206b)
--
--  실행 방법
--    146 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run.
--  여러 번 실행해도 안전하다. 학생 · 앱 기록 · 보낸 문자는 바꾸지 않는다(요약표 숫자만 다시 셈). 함수 배포는 필요 없다. 실제로 보내지 않는다.
--
--  ① 주중(월~금)만 센다 (원장 기준 · 화면 기호 설명 · 환급 기준과 같음)
--     토 · 일은 앱에 내면 러닝노트 달력에 ✓ 만 · 제출 수 · 구간 · 제출률 · 연속 계산에는 넣지 않음
--     _online_calc(요약표 · 코치룸 · 러닝노트 · 주간 레포트 day_marks) · _online_period_calc(끝난 반 숫자) — 143 을 그대로 옮기고 그 두 곳만 고침
--     (러닝노트 assets/online-run.js compute · assets/note-stats.js monthDays 와 같은 규칙)
--  ② 루틴 「상위 N%」 꼬리표 (원장 결정 · 잘하는 학생에게만 · 루틴 항목에만)
--     · 항목: 연속 제출일(146 반 넘어 이어 센 값) · 이번 달 정시 제출률 · 지금까지 낸 날(레벨 XP 기준) — 성적 항목(정답률 · 점수 · 능력치)은 없음
--     · 비교 집단: 지금 듣는 온라인 학생 전체(반 · 학년 구분 없이 · 최근 3주 안에 앱 과제 날짜 칸이 있는 학생) · 30명 미만이면 없음
--     · 퍼센트 = 그 값 이상인 학생 수 ÷ 집단 × 100 → 5% 단위로 올림 · 같은 값(동점)은 같은 퍼센트 · 0 은 없음
--     · 상위 30% 안(5 · 10 · … · 30)만 저장 · 밖이면 아무것도 없음(「하위」 같은 말 없음)
--     · 학생 화면에는 그 학생 퍼센트만(hub_routine_pct) — 다른 학생 값 · 인원수는 보내지 않음
--     · 하루 한 번 다시 셈(자정 online_stats_all 끝에 · 러닝노트가 오늘 계산이 없으면 그때)
--     · 코치룸에는 반별 「상위 30% 학생 수」만 참고로(online_routine_top · 직원만)
--  되돌리기: 143 의 _online_calc · _online_period_calc · 122 의 online_stats_all 다시 실행 → select online_stats_all()
--            (꼬리표만 끄기: delete from online_routine_pct; — 러닝노트는 꼬리표 없이 그대로)
-- ============================================================

/* ---------- 1. 주중만 — 학생 한 명 요약 (143 _online_calc · 2차의 cntd · 구간 강 합만 고침) ---------- */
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

/* ---------- 2. 주중만 — 끝난 반 숫자 (143 _online_period_calc · 토 · 일 칸 · 강 합만 고침) ---------- */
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
      if join_d is null or ds < join_d or extract(isodow from dd) in (6, 7)   /* 147 — 토 · 일은 세지 않음 */
          or (ord > 0 and not ingrp) then marks := marks || '.'; continue; end if;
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
                              where jsonb_typeof(cc) = 'object' and coalesce(cc ->> 'date', '') < to_char(o, 'YYYY-MM-DD') and public._onum(cc -> 'order') = public._onum(l -> 'order'))   /* 143 — 미리 열린 날 강은 뺌 */
             and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d -> 'calendar') = 'array' then d -> 'calendar' else '[]'::jsonb end) cw
                              where jsonb_typeof(cw) = 'object' and coalesce(cw ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and extract(isodow from (cw ->> 'date')::date) in (6, 7)
                                and public._onum(cw -> 'order') = public._onum(l -> 'order'));   /* 147 — 토 · 일 강은 뺌 */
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

/* ---------- 3. 루틴 「상위 N%」 ---------- */
create table if not exists public.online_routine_pct (
  student_id uuid primary key references public.students(id) on delete cascade,
  calc_day   date not null,
  streak_p   integer,                    -- 연속 제출 상위 N% (5 ~ 30 · 밖이면 null)
  rate_p     integer,                    -- 이번 달 정시 제출률 상위 N%
  done_p     integer,                    -- 지금까지 낸 날 상위 N%
  updated_at timestamptz not null default now(),
  constraint online_routine_pct_p check ((streak_p is null or streak_p between 5 and 30) and (rate_p is null or rate_p between 5 and 30) and (done_p is null or done_p between 5 and 30))
);
create table if not exists public.online_routine_meta (
  id int primary key default 1,
  calc_day date,
  pop int not null default 0,            -- 비교 집단 인원(직원 확인용 · 학생 화면에 보내지 않음)
  updated_at timestamptz not null default now(),
  constraint online_routine_meta_one check (id = 1)
);
alter table public.online_routine_pct enable row level security;
alter table public.online_routine_meta enable row level security;
revoke all on public.online_routine_pct from anon, authenticated;
revoke all on public.online_routine_meta from anon, authenticated;

/* 지금까지 낸 날 — 앱 기록 날짜 칸(지금 기록 · 같은 날은 앞의 것)에서 주중 · 면제 아님 · 오늘까지 · 정시 · 늦게 (assets/game.js hwDays total 과 같음) */
create or replace function public._routine_done(p_d jsonb, p_t date)
returns integer language sql immutable set search_path = public as $$
  select count(*)::int from (
    select distinct on (v ->> 'date') v ->> 'date' as dt, coalesce(v ->> 'status', '') as st
      from jsonb_array_elements(case when jsonb_typeof(p_d -> 'calendar') = 'array' then p_d -> 'calendar' else '[]'::jsonb end) with ordinality e(v, pos)
     where jsonb_typeof(v) = 'object' and coalesce(v ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
     order by v ->> 'date', pos) x
   where x.dt::date <= p_t and extract(isodow from x.dt::date) not in (6, 7) and x.st in ('onTime', 'late');
$$;
revoke all on function public._routine_done(jsonb, date) from public, anon, authenticated;

/* 퍼센트 한 곳 — 그 값 이상인 학생 수(동점 포함) ÷ 집단 → 5% 단위 올림 · 30 안만 · 0 · 집단 30명 미만은 null */
create or replace function public._routine_p(p_ge integer, p_n integer, p_v numeric)
returns integer language sql immutable set search_path = public as $$
  select case when p_v is null or p_v <= 0 or coalesce(p_n, 0) < 30 or coalesce(p_ge, 0) < 1 then null
              else nullif(least(ceil(p_ge::numeric * 20 / p_n)::int * 5, 999), 0) end
         as p
$$;
revoke all on function public._routine_p(integer, integer, numeric) from public, anon, authenticated;

create or replace function public._routine_pct_all(p_today date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, (now() at time zone 'Asia/Seoul')::date); n int := 0;
begin
  delete from public.online_routine_pct;
  with pop as (
    select s.id as sid, x.streak_me::numeric as sk,
           case when x.month_open > 0 then round(x.month_ok::numeric * 100 / x.month_open, 4) end as rt,
           public._routine_done(r.data, t)::numeric as dn
      from public.students s
      join public.online_student_stats x on x.student_id = s.id and x.has_rec
      join public.app_records r on r.student_id = s.id and jsonb_typeof(r.data) = 'object'
     where not s.archived and public._is_online_student(s.id)
       and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c
                    where jsonb_typeof(c) = 'object' and coalesce(c ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
                      and (c ->> 'date')::date between t - 21 and t + 31 and coalesce(public._onum(c -> 'order'), 0) > 0)   /* 지금 듣는 학생 — 최근 3주 안 과제 날짜 칸 */
  ), ranked as (
    /* 그 값 이상인 학생 수(동점 포함 · range 는 같은 값을 함께 셈) · 항목마다 값이 있는 학생 수 */
    select sid, sk, rt, dn,
           count(sk) over (order by sk desc nulls last range between unbounded preceding and current row) as sk_ge, count(sk) over () as sk_n,
           count(rt) over (order by rt desc nulls last range between unbounded preceding and current row) as rt_ge, count(rt) over () as rt_n,
           count(dn) over (order by dn desc nulls last range between unbounded preceding and current row) as dn_ge, count(dn) over () as dn_n,
           count(*) over () as pop_n
      from pop
  ), pct as (
    select sid, pop_n,
           public._routine_p(sk_ge::int, sk_n::int, sk) as sp, public._routine_p(rt_ge::int, rt_n::int, rt) as rp, public._routine_p(dn_ge::int, dn_n::int, dn) as dp
      from ranked
  ), ins as (
    insert into public.online_routine_pct (student_id, calc_day, streak_p, rate_p, done_p, updated_at)
    select sid, t, case when sp <= 30 then sp end, case when rp <= 30 then rp end, case when dp <= 30 then dp end, now()
      from pct where sp <= 30 or rp <= 30 or dp <= 30
    returning 1
  )
  select coalesce((select max(pop_n) from pct), 0) into n;
  insert into public.online_routine_meta (id, calc_day, pop, updated_at) values (1, t, n, now())
  on conflict (id) do update set calc_day = excluded.calc_day, pop = excluded.pop, updated_at = now();
  return n;
end;
$$;
revoke all on function public._routine_pct_all(date) from public, anon, authenticated;

/* 오늘 계산이 없으면 지금 — 자정 작업이 빠졌어도 하루 한 번 */
create or replace function public._routine_fresh()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.online_routine_meta where id = 1 and calc_day = (now() at time zone 'Asia/Seoul')::date) then
    perform public._routine_pct_all();
  end if;
exception when others then null;
end;
$$;
revoke all on function public._routine_fresh() from public, anon, authenticated;

/* 학생 한 명 — 그 학생 퍼센트만(다른 학생 값 · 인원수 없음) · 없으면 셋 다 null */
create or replace function public._routine_me(p_sid uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('streak', x.streak_p, 'rate', x.rate_p, 'done', x.done_p)
    from (select 1) one left join public.online_routine_pct x on x.student_id = p_sid;
$$;
revoke all on function public._routine_me(uuid) from public, anon, authenticated;

create or replace function public.hub_routine_pct(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  if not public._is_online_student(s.id) then return null; end if;
  perform public._routine_fresh();
  return public._routine_me(s.id);
end;
$$;
revoke all on function public.hub_routine_pct(text) from public;
grant execute on function public.hub_routine_pct(text) to anon, authenticated;

create or replace function public.staff_hub_routine_pct(p_student uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  perform public._routine_fresh();
  return public._routine_me(p_student);
end;
$$;
revoke all on function public.staff_hub_routine_pct(uuid) from public, anon;
grant execute on function public.staff_hub_routine_pct(uuid) to authenticated;

/* 코치룸 — 반별 「루틴 상위 30% 학생 수」(참고 · 같은 기준 · 직원만 · 집단이 30명 미만이면 null) */
create or replace function public.online_routine_top(p_class text)
returns integer language plpgsql security definer set search_path = public as $$
declare k int;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  perform public._routine_fresh();
  if coalesce((select pop from public.online_routine_meta where id = 1), 0) < 30 then return null; end if;
  select count(*) into k from public._online_roster(p_class) r(id) join public.online_routine_pct x on x.student_id = r.id;
  return k;
end;
$$;
revoke all on function public.online_routine_top(text) from public, anon;
grant execute on function public.online_routine_top(text) to authenticated;

/* ---------- 4. 자정 전체 다시 셈 끝에 루틴 퍼센트 (122 online_stats_all · 끝에 한 줄만) ---------- */
create or replace function public.online_stats_all()
returns integer language plpgsql security definer set search_path = public as $$
declare sid uuid; n int := 0;
begin
  for sid in select s.id from public.students s where not s.archived and public._is_online_student(s.id) loop
    perform public._online_extra_fill(sid);
  end loop;
  for sid in select s.id from public.students s where not s.archived and public._is_online_student(s.id) loop
    perform public._online_calc_safe(sid); n := n + 1;
  end loop;
  /* 147 — 루틴 「상위 N%」 하루 한 번(자정 · 명단 맞추기 뒤 다시 셀 때) · 안 되면 그냥 넘어감 */
  begin perform public._routine_pct_all(); exception when others then null; end;
  return n;
end;
$$;
revoke all on function public.online_stats_all() from public, anon, authenticated;
grant execute on function public.online_stats_all() to service_role;

select public.online_stats_all() as "온라인 학생 다시 계산(명 · 주중만 · 루틴 퍼센트)";

-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '146 이 먼저 있음(_note_streak)' as what, (to_regprocedure('public._note_streak(jsonb,jsonb,date)') is not null)::text as ok
union all select '주중만 — 요약표 계산에 주말 숙제 날(extra) 안 씀', (position('cntd := (not wk) and' in pg_get_functiondef('public._online_calc(uuid,date)'::regprocedure)) > 0)::text
union all select '주중만 — 요약표 날짜별 표시에 토 · 일 칸 없음', coalesce((select bool_and(
    not exists (select 1 from generate_series(1, length(x.day_marks)) g(i)
                 where substr(x.day_marks, g.i, 1) <> '.' and extract(isodow from make_date(left(x.ym, 4)::int, right(x.ym, 2)::int, g.i)) in (6, 7)))
    from public.online_student_stats x where x.has_rec and x.ym ~ '^\d{4}-\d{2}$'), true)::text
union all select '퍼센트 규칙 — 100명 중 5명 5% · 6명 10% · 30명 30% · 31명 35%(없음) · 29명 집단 없음',
  (public._routine_p(5, 100, 1) = 5 and public._routine_p(6, 100, 1) = 10 and public._routine_p(30, 100, 1) = 30 and public._routine_p(31, 100, 1) = 35
   and public._routine_p(1, 29, 1) is null and public._routine_p(1, 100, 0) is null)::text
union all select '루틴 표 · 직원만(학생 화면은 그 학생 것만)', (to_regclass('public.online_routine_pct') is not null
  and (select relrowsecurity from pg_class where oid = 'public.online_routine_pct'::regclass) and not has_table_privilege('anon', 'public.online_routine_pct', 'select'))::text
union all select '루틴 표 — 30% 안만 저장', (not exists (select 1 from public.online_routine_pct where coalesce(streak_p, 5) not between 5 and 30 or coalesce(rate_p, 5) not between 5 and 30 or coalesce(done_p, 5) not between 5 and 30))::text
union all select '오늘 계산됨(online_routine_meta)', exists (select 1 from public.online_routine_meta where calc_day = (now() at time zone 'Asia/Seoul')::date)::text;
