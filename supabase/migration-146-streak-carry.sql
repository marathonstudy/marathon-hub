-- ============================================================
--  마라톤 코치룸 — 연속일을 반이 바뀌어도 이어서 (migration-146-streak-carry.sql · 20261206a)
--
--  실행 방법
--    145 다음에 Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run.
--  여러 번 실행해도 안전하다. 학생 · 앱 기록 · 보낸 문자는 바꾸지 않는다(요약표 숫자만 다시 셈). 함수 배포는 필요 없다. 실제로 보내지 않는다.
--
--  원장 원칙 「끊고 싶지 않게」 — 연속일은 반이 바뀌어도 이어서 센다
--    규칙(러닝노트 assets/note-stats.js streakAll 과 같은 규칙 · 한 곳):
--      앱 기록 날짜 칸(지난 반 기록 old + 지금 기록 · 같은 날은 지금 기록)을 오늘부터 거꾸로
--      · 토 · 일 건너뜀 · 면제(exempt) 건너뜀 · 과제 없는 날(날짜 칸 없음 — 강의 없는 날 · 반 사이 방학)은 건너뜀
--      · 오늘 아직 안 냈으면(마감 전) 건너뜀 · 정시 · 늦게 낸 날 +1 · 안 낸 날에서 멈춤
--    → 11월 반 마지막 날 다음 평일에 12월 반 첫날이 이어지면 끊기지 않음
--  어디에 — 요약표 online_student_stats 의 streak(코치룸 「연속」 · 반 한눈에 · 홍보 카드) · streak_me(러닝노트)를 이 값으로
--           (_online_calc 은 그대로 · 저장할 때 트리거가 바꿔 넣음) · 주간 레포트 #{연속}(_online_week run)도 같은 값
--  「이번 달 연속」(이번 달 칸만 · 러닝노트 「12월 한눈에」 · 코치룸 학생 카드 구간 줄)은 화면이 따로 세고 이름에 「이번 달」을 붙인다
--  되돌리기: drop trigger online_stats_streak_carry on public.online_student_stats; + 129 의 _online_week 다시 실행 → select online_stats_all()
-- ============================================================

/* ---------- 1. 규칙 한 곳 ---------- */
create or replace function public._note_streak(p_d jsonb, p_o jsonb, p_t date)
returns integer language plpgsql immutable set search_path = public as $$
declare r record; n int := 0; tt text := to_char(p_t, 'YYYY-MM-DD'); dd date;
begin
  if p_t is null then return 0; end if;
  for r in
    select x.dt, x.st from (
      select distinct on (v ->> 'date') v ->> 'date' as dt, coalesce(v ->> 'status', '') as st
        from (select 1 as src, e.pos, e.v from jsonb_array_elements(case when jsonb_typeof(p_o -> 'calendar') = 'array' then p_o -> 'calendar' else '[]'::jsonb end) with ordinality e(v, pos)
              union all
              select 2, e.pos, e.v from jsonb_array_elements(case when jsonb_typeof(p_d -> 'calendar') = 'array' then p_d -> 'calendar' else '[]'::jsonb end) with ordinality e(v, pos)) z
       where jsonb_typeof(v) = 'object' and coalesce(v ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
       order by v ->> 'date', src desc, pos desc) x
     where x.dt <= tt
     order by x.dt desc
  loop
    dd := public._odate(r.dt);
    if dd is null or extract(isodow from dd) in (6, 7) or r.st = 'exempt' then continue; end if;
    if r.st in ('onTime', 'late') then n := n + 1;
    elsif r.dt = tt then continue;
    else exit;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public._note_streak(jsonb, jsonb, date) from public, anon, authenticated;

/* ---------- 2. 요약표에 저장할 때 — 연속 두 칸을 이어 센 값으로 ---------- */
create or replace function public._online_stats_streak_carry()
returns trigger language plpgsql security definer set search_path = public as $$
declare d jsonb; o jsonb; v int;
begin
  if not coalesce(new.has_rec, false) then return new; end if;
  select r.data, case when jsonb_typeof(r.old) = 'object' then r.old else null end into d, o from public.app_records r where r.student_id = new.student_id;
  if d is null or jsonb_typeof(d) <> 'object' then return new; end if;
  v := public._note_streak(d, o, coalesce(new.calc_day, (now() at time zone 'Asia/Seoul')::date));
  new.streak := v; new.streak_me := v;
  return new;
exception when others then return new;         /* 셈이 안 되면 예전 값 그대로 */
end;
$$;
revoke all on function public._online_stats_streak_carry() from public, anon, authenticated;
drop trigger if exists online_stats_streak_carry on public.online_student_stats;
create trigger online_stats_streak_carry before insert or update on public.online_student_stats for each row execute function public._online_stats_streak_carry();

/* ---------- 3. 주간 레포트 #{연속} — 요약표 값 그대로(129 의 두 달 칸 셈 대신) · 나머지는 129 그대로 ---------- */
create or replace function public._online_week(p_sid uuid, p_week date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  x record; t date := (now() at time zone 'Asia/Seoul')::date; d date; ch text; mk text;
  o int := 0; dn int := 0; ms int := 0; uk int := 0; run int := 0; i int;
begin
  select ym, day_marks, prev_ym, prev_marks, streak_me into x from public.online_student_stats where student_id = p_sid;
  if not found then return jsonb_build_object('open', 0, 'done', 0, 'miss', 0, 'unk', 7, 'run', 0, 'none', true); end if;
  for i in 0..6 loop
    d := p_week + i;
    if d > t then exit; end if;
    mk := case to_char(d, 'YYYY-MM') when x.ym then x.day_marks when x.prev_ym then x.prev_marks end;
    ch := case when mk is null then null else nullif(substr(mk, extract(day from d)::int, 1), '') end;
    if ch is null then uk := uk + 1;
    elsif ch = 'o' then o := o + 1; dn := dn + 1;
    elsif ch = 'x' and d < t then o := o + 1; ms := ms + 1;
    end if;
  end loop;
  /* 연속 — 반이 바뀌어도 이어서(146 · 요약표 streak_me = _note_streak) */
  run := coalesce(x.streak_me, 0);
  return jsonb_build_object('open', o, 'done', dn, 'miss', ms, 'unk', uk, 'run', run, 'none', o = 0);
end;
$$;
revoke all on function public._online_week(uuid, date) from public, anon, authenticated;

select public.online_stats_all() as "온라인 학생 다시 계산(명)";

-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '143 이 먼저 있음(_online_calc · online_stats_all)' as what, (to_regprocedure('public._online_calc(uuid,date)') is not null and to_regprocedure('public.online_stats_all()') is not null)::text as ok
union all select '규칙 — 11/30(월) 지난 반 · 12/1(화) 지금 반 이어지면 끊기지 않음 · 주말 건너뜀',
  (public._note_streak('{"calendar":[{"date":"2026-12-01","status":"onTime"},{"date":"2026-12-02","status":"late"}]}'::jsonb,
                       '{"calendar":[{"date":"2026-11-26","status":"onTime"},{"date":"2026-11-27","status":"onTime"},{"date":"2026-11-30","status":"onTime"}]}'::jsonb, '2026-12-02') = 5)::text
union all select '규칙 — 중간에 하루 빠지면 그 뒤부터 · 오늘 아직은 건너뜀',
  (public._note_streak('{"calendar":[{"date":"2026-12-01","status":"none"},{"date":"2026-12-02","status":"onTime"},{"date":"2026-12-03","status":"none"}]}'::jsonb,
                       '{"calendar":[{"date":"2026-11-30","status":"onTime"}]}'::jsonb, '2026-12-03') = 1)::text
union all select '트리거 있음(online_stats_streak_carry)', exists (select 1 from pg_trigger where tgname = 'online_stats_streak_carry' and not tgisinternal)::text
union all select '요약표 연속 = 규칙 값(기록 있는 학생 전부)', coalesce((select bool_and(x.streak_me = public._note_streak(r.data, case when jsonb_typeof(r.old) = 'object' then r.old end, x.calc_day) and x.streak = x.streak_me)
  from public.online_student_stats x join public.app_records r on r.student_id = x.student_id where x.has_rec), true)::text;
