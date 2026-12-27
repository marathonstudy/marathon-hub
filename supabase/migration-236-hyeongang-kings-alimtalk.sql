-- ============================================================
--  마라톤 코치룸 — 현강 반영 2차 · 원장 결정 (migration-236-hyeongang-kings-alimtalk.sql · 20261227m)
--
--  ★ 실행 순서 — ① git push → ② migration-235-online-to-hyeongang.sql → ③ 이 SQL → ④ 맨 아래 확인 줄이 모두 true
--     → ⑤ (현강 축하 문자 · 기프티콘을 켜기 전에만) Edge Function king-send 다시 배포 → 코치룸 보고서 ⚙ 「🏫 현강 반」 [원장 번호로 시험 1통] → 그 뒤에 스위치
--  여러 번 실행해도 안전하다. 학생 · 기록은 지우지 않는다(루틴 퍼센트 요약표만 예전처럼 다시 셈). 이 SQL 은 문자 · 알림톡을 보내지 않는다.
--
--  1. 주간 우수자(17 · 18 「가」) — 현강 정규반도 AI 보고서 → 조교 검수 → 발표 · 도전하기 대상
--     현강 축하 문자 · 기프티콘 = 현강 전용 스위치 hy_sms_auto · hy_gift_auto (기본 꺼짐 · 온라인 발송 설정은 그대로)
--     문자가 꺼져 있으면 검수 끝난 뒤 학생 · 학부모 화면에만 발표 · 스위치 켜기 전 원장 번호 시험 1통(king_hy_test_plan · 서버 함수만)
--  2. 학생 카드 「상위 N%」(23 「가」) — 현강 학생도 루틴 요약 · 온라인과 한 집단 · 상위 10% 안은 「n명 중 n위」
--  3. 현강 주간 레포트 알림톡 준비(25) — app_settings report_via { kakao_ok: false } · 원장만 「템플릿 승인됨」 표시(report_via_set) · 기본 문자
--  4. 개강 전 날짜 「✕ 미제출」 고침 — hub_start_on(현강 학생 수강 시작일 · 반 첫 수업일 중 늦은 날)
--
--  되돌리기: 1 — 206 · 199 · 200 · 210 · 190 · 229 의 해당 함수 다시 실행(칸 hy_sms_auto · hy_gift_auto · quiet_at 은 남겨도 됨)
--            2 — 148 _routine_pct_all · 147 _routine_me · hub_routine_pct 다시 실행 → select public._routine_pct_all()
--            3 — delete from app_settings where key = 'report_via'; (화면은 늘 문자로)   4 — drop function public.hub_start_on(text);
-- ============================================================

/* ==================== 1. 주간 우수자 ==================== */
/* ============================================================
   236 (주간 우수자) — 현강 정규반도 온라인과 같은 흐름: AI 보고서(토 0시) → 조교 검수 → 발표
   ① 현강 정규반 판단 한 곳 — _king_hy(반, 그 주 금요일)
      종류가 온라인이 아님 · 보관 안 됨 · 요일(lesson_dow)과 종강일(end_on)이 적힌 반(222 정규반 만들기와 같은 모양)
      · 그 주 월요일에 아직 종강 전 · 첫 수업일이 그 주 금요일 이전 · 체험 반 아님 — 반 이름은 보지 않음
   ② king_due — 현강 정규반은 온라인처럼 토요일 기준 보고서 줄(report = true · 월 ~ 금 기록)
      예전 현강 길(수업일 후보 · report = false · AI 후보 계산)은 현강 정규반이면 만들지 않음(반 카드 👑 칸은 화면에서 내림 · 지난 기록 그대로)
      온라인 반 조건 · 도전 · 이어서 계산 · 다시 판정 · 끄기(_king_cfg) 는 200 그대로
   ③ [지금 만들기] 대상(king_report_targets) · 도전하기 대상 반(_ch_class) · 도전 안내 문자 대상(king_ch_plan)에 현강 정규반
   ④ 현강 스위치(king_send_cfg · 기본 꺼짐 · 원장만 king_hy_cfg_set) — 온라인 설정(sms_auto · gift_auto · challenge_sms)은 그대로
      hy_sms_auto  — 현강 축하 문자(학생 · 학부모) · 현강 도전 안내 문자
      hy_gift_auto — 현강 기프티콘
      둘 다 꺼져 있으면 현강 반은 발송 흐름(king_flow_due)에 안 들어감 → 원장 시험 문자 · 실제 문자 · 기프티콘 · 관리자 목록 모두 없음
      발송 계획(king_send_plan)에서 꺼진 쪽은 'off' 로 미리 채워 함수가 보내지 않음([발송하기]를 눌러도)
   ⑤ 문자 없이 발표 — 현강 축하 문자가 꺼져 있으면 두 칸 조교 검수 완료 2시간 뒤(밤이면 아침 9시 · [보류]면 안 함) 또는 [발송하기](= 지금 발표)
      에 학생 · 학부모 화면(_king_shown)에 수상이 보임 · 스위치를 켤 때 이미 발표된 칸은 quiet_at 으로 고정(문자 다시 안 나감)
   ⑥ 원장 번호 시험 1통 — king_hy_test_plan(서버 함수 king-send 만 · 원장 시험 번호 1개, 없으면 관리자 번호 첫 번째 1개)
   지우는 것 없음 · 온라인 반 결과 그대로 · 밤 시간 · deep_photo_cfg 안 건드림 · 학생 정보 없음
   ============================================================ */

/* ---------- 칸 ---------- */
alter table public.king_send_cfg add column if not exists hy_sms_auto boolean not null default false;
alter table public.king_send_cfg add column if not exists hy_gift_auto boolean not null default false;
alter table public.king_weeks add column if not exists quiet_at timestamptz;

/* ---------- ① 현강 정규반 ---------- */
create or replace function public._king_hy(p_name text, p_day date)
returns boolean language sql stable security definer set search_path = public as $$
  select p_day is not null and exists (
    select 1 from public.classes c
     where c.name = p_name and coalesce(c.kind, '') <> 'online' and not coalesce(c.archived, false)
       and c.lesson_dow is not null and c.end_on is not null
       and c.end_on >= p_day - 4 and (c.first_lesson is null or c.first_lesson <= p_day)
       and public._cls_kind(c.name) <> 'trial');
$$;
revoke all on function public._king_hy(text, date) from public, anon, authenticated;

/* 보고서 줄이 현강 반 줄인지(지난 주 줄도 · 보관된 반도) */
create or replace function public._king_hy_cls(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c where c.name = p_name and coalesce(c.kind, '') <> 'online');
$$;
revoke all on function public._king_hy_cls(text) from public, anon, authenticated;

/* 현강 스위치 — 하나라도 켜져 있으면 발송 흐름에 들어감 */
create or replace function public._king_hy_send()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select c.hy_sms_auto or c.hy_gift_auto from public.king_send_cfg c where c.id = 1), false);
$$;
revoke all on function public._king_hy_send() from public, anon, authenticated;

/* 현강 반이고 현강 축하 문자가 꺼짐 → 문자 없이 발표 */
create or replace function public._king_quiet(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select public._king_hy_cls(p_name) and not coalesce((select c.hy_sms_auto from public.king_send_cfg c where c.id = 1), false);
$$;
revoke all on function public._king_quiet(text) from public, anon, authenticated;

/* 발송 계획 칸 — 현강 반에서 꺼진 쪽은 'off'(함수가 이미 보낸 것으로 보고 건너뜀) · 온라인 반은 빈 칸 */
create or replace function public._king_hy_off(p_name text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public._king_hy_cls(p_name) then '{}'::jsonb else
    (case when coalesce((select c.hy_sms_auto from public.king_send_cfg c where c.id = 1), false) then '{}'::jsonb
          else jsonb_build_object('student', 'off', 'parent1', 'off', 'parent2', 'off') end)
    || (case when coalesce((select c.hy_gift_auto from public.king_send_cfg c where c.id = 1), false) then '{}'::jsonb
          else jsonb_build_object('gift', 'off') end) end;
$$;
revoke all on function public._king_hy_off(text) from public, anon, authenticated;

/* 문자 없이 발표할 때가 됐는지 — 반 · 그 주 두 칸 모두 검수 완료 · ([발송하기] 또는 (보류 아님 · 검수 2시간 뒤)) */
create or replace function public._king_quiet_due(p_sat date, p_class text, p_now timestamptz default now())
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select count(*) > 0 and bool_and(o.review_at is not null and o.status in ('picked', 'skip'))
       and (coalesce(max(o.go_at) >= max(o.review_at), false)
            or (not bool_or(coalesce(o.hold, false))
                and p_now >= public._king_due(greatest(max(o.review_at), coalesce(max(o.hold_off_at), max(o.review_at))))))
      from public.king_weeks o
     where o.class_name = p_class and o.lesson_day = p_sat and o.report and o.kind in ('wrong', 'text')), false);
$$;
revoke all on function public._king_quiet_due(date, text, timestamptz) from public, anon, authenticated;

/* ---------- ② king_due — 200 그대로 + 현강 정규반은 토요일 보고서 줄 · 예전 현강 길에서 뺌 ---------- */
create or replace function public.king_due(p_now timestamptz default now(), p_limit integer default 3)
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (select (p_now at time zone 'Asia/Seoul')::date as t, extract(hour from (p_now at time zone 'Asia/Seoul'))::int as h),
  sat as (select case when extract(isodow from t)::int >= 6 then t - (extract(isodow from t)::int - 6) end as s from d),
  mon as (select case when extract(isodow from t)::int = 1 and h < 10 then t - 2 end as s from d),
  hyun as (
    select distinct w.class_name, w.lesson_day from public.hw_weeks w, d
     where btrim(coalesce(w.class_name, '')) <> ''
       and w.lesson_day between d.t - 6 and d.t
       and not exists (select 1 from public.classes c where c.name = w.class_name and coalesce(c.kind, '') = 'online')
       and not public._king_hy(w.class_name, w.lesson_day)      /* 236 — 현강 정규반은 보고서 길로 */
       and not exists (select 1 from public.king_weeks k where k.class_name = w.class_name and k.lesson_day = w.lesson_day)),
  onl as (
    select c.name as class_name, sat.s as lesson_day from public.classes c, sat
     where sat.s is not null and not coalesce(c.archived, false)
       and ((coalesce(c.kind, '') = 'online' and public._king_live(c.name, sat.s - 1))
            or public._king_hy(c.name, sat.s - 1))      /* 236 — 현강 정규반 */
       and (not exists (select 1 from public.king_weeks k where k.class_name = c.name and k.lesson_day = sat.s)
            or exists (select 1 from public.king_weeks k where k.class_name = c.name and k.lesson_day = sat.s and k.report
                         and k.status in ('open', 'none') and coalesce(k.sms_n, 0) = 0
                         and (k.calc_at < (sat.s::timestamp at time zone 'Asia/Seoul') or k.calc_left > 0)))),
  chl as (
    select distinct k.class_name, mon.s as lesson_day from public.king_challenges k, mon
     where mon.s is not null and k.sat = mon.s
       and exists (select 1 from public.king_weeks w where w.class_name = k.class_name and w.lesson_day = mon.s and w.report and coalesce(w.sms_n, 0) = 0)
       and k.updated_at > coalesce((select max(coalesce(w.chal_at, w.calc_at)) from public.king_weeks w where w.class_name = k.class_name and w.lesson_day = mon.s and w.report), '-infinity'::timestamptz)),
  cont as (
    select distinct w.class_name, w.lesson_day from public.king_weeks w, mon
     where mon.s is not null and w.lesson_day = mon.s and w.report and w.calc_left > 0 and w.status in ('open', 'none') and coalesce(w.sms_n, 0) = 0),
  x0 as (select class_name, lesson_day, false as report from hyun
         union all select class_name, lesson_day, true from onl
         union select class_name, lesson_day, true from chl
         union select class_name, lesson_day, true from cont),
  x as (select * from x0
         where not exists (select 1 from public.king_redo r where r.class_name = x0.class_name and r.sat = x0.lesson_day and r.done_at is null
                             and r.steps < 200 and r.asked_at > p_now - interval '3 days'))
  select case when not (public._king_cfg() ->> 'on')::boolean then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('class', y.class_name, 'lesson', y.lesson_day, 'report', y.report) order by y.lesson_day, y.class_name)
      from (select * from x order by lesson_day, class_name limit greatest(1, least(p_limit, 10))) y), '[]'::jsonb) end;
$$;
revoke all on function public.king_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.king_due(timestamptz, integer) to service_role;

/* ---------- ③ [지금 만들기] 대상 · 도전하기 대상 반 · 도전 안내 문자 ---------- */
create or replace function public.king_report_targets(p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public._real_teacher() or p_sat is null or extract(isodow from p_sat)::int <> 6 then null else coalesce((
    select jsonb_agg(jsonb_build_object('class', c.name,
             'n', (select count(*) from public.students s where not s.archived
                     and (s.class_name = c.name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name))))
           order by c.name)
      from public.classes c
     where not coalesce(c.archived, false)
       and ((coalesce(c.kind, '') = 'online' and public._king_live(c.name, p_sat - 1)) or public._king_hy(c.name, p_sat - 1))), '[]'::jsonb) end;
$$;
revoke all on function public.king_report_targets(date) from public, anon;
grant execute on function public.king_report_targets(date) to authenticated;

create or replace function public._ch_class(p_sid uuid, p_sat date)
returns text language sql stable security definer set search_path = public as $$
  select c.name from public.classes c join public.students s on s.id = p_sid
   where not coalesce(c.archived, false)
     and ((coalesce(c.kind, '') = 'online' and public._king_live(c.name, p_sat - 1)) or public._king_hy(c.name, p_sat - 1))
     and (s.class_name = c.name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name))
   order by (s.class_name = c.name) desc, c.name limit 1;
$$;
revoke all on function public._ch_class(uuid, date) from public, anon, authenticated;

/* 도전 안내 문자 — 199 그대로 + 현강 정규반 학생은 현강 축하 문자 스위치(hy_sms_auto)가 켜졌을 때만 */
create or replace function public.king_ch_plan(p_sat date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare ids uuid[]; hy boolean := coalesce((select c.hy_sms_auto from public.king_send_cfg c where c.id = 1), false);
begin
  select coalesce(array_agg(distinct s.id), '{}') into ids
    from public.students s join public.classes c
      on not coalesce(c.archived, false)
     and ((coalesce(c.kind, '') = 'online' and public._king_live(c.name, p_sat - 1)) or (hy and public._king_hy(c.name, p_sat - 1)))
     and (s.class_name = c.name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name))
   where not s.archived;
  update public.student_links set student_code = replace(gen_random_uuid()::text, '-', ''), student_issued_at = now()
   where student_id = any(ids) and student_code is null;
  return jsonb_build_object(
    'cfg', (select jsonb_build_object('challenge_sms', c.challenge_sms, 'hy_sms_auto', c.hy_sms_auto, 'admin_phones', to_jsonb(c.admin_phones)) from public.king_send_cfg c where c.id = 1),
    'owner_phone', coalesce((select k.phone from public.kakao_test_phones k join public.staff s on s.email = k.email
                              where s.role = 'teacher' and s.active and s.approval = 'approved' and public._phone_ok(k.phone)
                              order by k.updated_at desc limit 1), ''),
    'sent', coalesce((select jsonb_agg(x.rkey) from public.king_ch_sends x where x.sat = p_sat and x.student_id is not null), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('sid', s.id, 'class', public._ch_class(s.id, p_sat), 'phone', s.student_phone, 'code', l.student_code) order by s.id)
                        from public.students s left join public.student_links l on l.student_id = s.id where s.id = any(ids)), '[]'::jsonb));
end;
$$;
revoke all on function public.king_ch_plan(date) from public, anon, authenticated;
grant execute on function public.king_ch_plan(date) to service_role;

/* ---------- ④ 반 흐름 — 206 그대로 + 현강(hy · quiet) · 현강 반 자동은 현강 스위치 · 문자 없이 발표 시각 ---------- */
create or replace function public._king_flow(p_sat date, p_class text, p_now timestamptz default now())
returns jsonb language sql stable security definer set search_path = public as $$
  with r as (
    select k.*, (k.status = 'picked' and k.picked is not null) pk,
           (k.status = 'picked' and k.picked is not null and public._king_photo(case when public._king_photo(k.pick_ev) then k.pick_ev
              else coalesce(public._king_ev_find(k.class_name, k.lesson_day, k.kind, k.picked, coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)), k.pick_ev) end)) ph,
           (k.card_sid = k.picked and coalesce(k.card_v, 0) >= 3 and coalesce(k.card_jpg, '') <> '') card,
           (select x.status from public.king_sends x where x.week_id = k.id and x.target = 'test' and x.rkey = '') tst
      from public.king_weeks k
     where k.lesson_day = p_sat and k.class_name = p_class and k.report and k.kind in ('wrong', 'text')
  ), a as (
    select count(*) n,
           count(*) filter (where review_at is not null and status in ('picked', 'skip')) rev,
           count(*) filter (where pk) pk,
           count(*) filter (where ph) ph,
           count(*) filter (where ph and flow_done_at is null) pending,
           count(*) filter (where pk and flow_done_at is not null) done,
           max(review_at) ready_at, max(hold_off_at) off_at, bool_or(coalesce(hold, false)) hold,
           (array_agg(hold_by order by hold_at desc nulls last) filter (where hold))[1] hold_by,
           max(go_at) go_at, (array_agg(go_by order by go_at desc nulls last) filter (where go_at is not null))[1] go_by,
           count(*) filter (where ph and tst = 'ok') t_all,
           count(*) filter (where ph and flow_done_at is null and tst = 'ok') t_ok, count(*) filter (where ph and flow_done_at is null and tst in ('fail', 'skip')) t_fail,
           count(*) filter (where ph and flow_done_at is null and tst = 'pending') t_busy, count(*) filter (where ph and flow_done_at is null and tst is null and not card) t_card,
           count(*) filter (where pk and quiet_at is not null) qn
      from r
  ), c as (
    select public._king_hy_cls(p_class) hy, public._king_quiet(p_class) quiet,
           case when public._king_hy_cls(p_class) then public._king_hy_send()
                else coalesce((select sms_auto or gift_auto from public.king_send_cfg where id = 1), false) end auto
  )
  select jsonb_build_object(
    'sat', p_sat, 'class', p_class, 'n', a.n, 'rev', a.rev, 'ready', a.n > 0 and a.rev = a.n,
    'picked', a.pk, 'photo', a.ph, 'pending', a.pending, 'done', a.done,
    'ready_at', case when a.n > 0 and a.rev = a.n then a.ready_at end,
    'hold', coalesce(a.hold, false), 'hold_by', coalesce(a.hold_by, ''),
    'go_at', case when a.go_at >= a.ready_at then a.go_at end, 'go_by', case when a.go_at >= a.ready_at then coalesce(a.go_by, '') else '' end,
    'auto', c.auto,
    'due', case when a.n > 0 and a.rev = a.n and c.auto and a.ph > 0 then public._king_due(greatest(a.ready_at, coalesce(a.off_at, a.ready_at)))
                when a.n > 0 and a.rev = a.n and c.quiet and a.pk > 0 then public._king_due(greatest(a.ready_at, coalesce(a.off_at, a.ready_at))) end,
    'test', case when a.ph = 0 then 'none' when a.pending = 0 then case when a.t_all > 0 then 'ok' else 'sent' end when a.t_ok = a.pending then 'ok' when a.t_fail > 0 then 'fail' when a.t_busy > 0 then 'busy'
                 when a.t_card > 0 and p_now < a.ready_at + interval '30 minutes' then 'card' else 'wait' end)
    || case when c.hy then jsonb_build_object('hy', true, 'quiet', c.quiet,
                                              'shown', a.pk > 0 and (a.qn > 0 or (c.quiet and public._king_quiet_due(p_sat, p_class, p_now)))) else '{}'::jsonb end
    from a, c;
$$;
revoke all on function public._king_flow(date, text, timestamptz) from public, anon, authenticated;

/* 서버(king-send) 할 일 — 206 그대로 + 현강 반은 현강 스위치가 하나라도 켜졌을 때만 */
create or replace function public.king_flow_due(p_now timestamptz default now(), p_sat date default null, p_class text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with w as (
    select distinct k.lesson_day sat, k.class_name cls from public.king_weeks k
     where k.report and k.kind in ('wrong', 'text') and k.lesson_day >= (p_now at time zone 'Asia/Seoul')::date - 21
       and (p_sat is null or k.lesson_day = p_sat) and (p_class is null or k.class_name = p_class)
       and not (public._king_hy_cls(k.class_name) and not public._king_hy_send())      /* 236 */
  ), f as (
    select public._king_flow(w.sat, w.cls, p_now) j from w
  ), h as (
    select extract(hour from (p_now at time zone 'Asia/Seoul'))::int hr
  )
  select coalesce(jsonb_agg(f.j || jsonb_build_object(
           'do_test', (f.j ->> 'test') = 'wait' and (h.hr >= 8 and h.hr < 22),
           'do_send', (f.j ->> 'pending')::int > 0 and (h.hr >= 8 and h.hr < 22)
                      and ((f.j ->> 'go_at') is not null
                           or ((f.j ->> 'auto')::boolean and not (f.j ->> 'hold')::boolean and (f.j ->> 'test') = 'ok'
                               and (f.j ->> 'due') is not null and p_now >= (f.j ->> 'due')::timestamptz)),
           'manual', (f.j ->> 'go_at') is not null)
         order by f.j ->> 'sat', f.j ->> 'class'), '[]'::jsonb)
    from f, h
   where (f.j ->> 'ready')::boolean and (f.j ->> 'photo')::int > 0
     and (((f.j ->> 'test') = 'wait' and (h.hr >= 8 and h.hr < 22))
          or ((f.j ->> 'pending')::int > 0 and (h.hr >= 8 and h.hr < 22)
              and ((f.j ->> 'go_at') is not null
                   or ((f.j ->> 'auto')::boolean and not (f.j ->> 'hold')::boolean and (f.j ->> 'test') = 'ok'
                       and (f.j ->> 'due') is not null and p_now >= (f.j ->> 'due')::timestamptz))));
$$;
revoke all on function public.king_flow_due(timestamptz, date, text) from public, anon, authenticated;
grant execute on function public.king_flow_due(timestamptz, date, text) to service_role;

/* 발송 계획 — 206 · 229 그대로 + 줄마다 hy · 현강 꺼진 쪽은 sent 에 'off'(실제 보낸 기록이 있으면 그것이 이김) */
do $do$
declare o oid; def text; a text := '''sent'', coalesce((select jsonb_object_agg(x.target, x.status) from public.king_sends x where x.week_id = k.id and x.rkey = ''''), ''{}''::jsonb))';
        b text := '''hy'', public._king_hy_cls(k.class_name) /* 236 */, ''sent'', public._king_hy_off(k.class_name) || coalesce((select jsonb_object_agg(x.target, x.status) from public.king_sends x where x.week_id = k.id and x.rkey = ''''), ''{}''::jsonb))';
begin
  o := 'public.king_send_plan(date)'::regprocedure;
  def := pg_get_functiondef(o);
  if position('/* 236 */' in def) > 0 then return; end if;
  if position(a in def) = 0 then raise exception '236 — king_send_plan 모양이 예상과 달라요(sent 줄을 못 찾음)'; end if;
  execute replace(def, a, b);
end
$do$;

/* ---------- ⑤ 학생 · 학부모 화면에 수상 — 210 그대로 + 현강 문자 없이 발표 ---------- */
create or replace function public._king_shown(p_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.king_weeks k
                  where k.id = p_id and k.status = 'picked' and k.picked is not null
                    and (k.sms_at is not null
                         or exists (select 1 from public.king_sends x where x.week_id = k.id and x.target = 'student' and x.rkey = '' and x.status = 'ok')
                         or k.shown_old
                         or (k.report and k.quiet_at is not null)                                                     /* 236 — 문자 없이 발표(고정) */
                         or (k.report and k.kind in ('wrong', 'text') and public._king_quiet(k.class_name)
                             and public._king_quiet_due(k.lesson_day, k.class_name, now()))));                       /* 236 — 현강 · 축하 문자 꺼짐 */
$$;
revoke all on function public._king_shown(bigint) from public, anon, authenticated;

/* ---------- 설정 보기 — 190 그대로 + 현강 스위치 · 마지막 현강 시험 1통 ---------- */
create or replace function public.king_send_cfg_get()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else (
    select jsonb_build_object('sms_auto', c.sms_auto, 'gift_auto', c.gift_auto, 'gift_goods', c.gift_goods, 'gift_price', c.gift_price,
                              'gift_stop', c.gift_stop, 'gift_mode', c.gift_mode, 'owner', public._real_teacher(), 'by', c.updated_by, 'at', c.updated_at,
                              'admin_n', coalesce(array_length(c.admin_phones, 1), 0),
                              'admin_phones', case when public._real_teacher() then to_jsonb(c.admin_phones) else '[]'::jsonb end,
                              'hy_sms_auto', c.hy_sms_auto, 'hy_gift_auto', c.hy_gift_auto,
                              'hy_test', (select jsonb_build_object('at', g.at, 'ok', coalesce((g.info ->> 'ok')::boolean, false), 'sample', coalesce((g.info ->> 'sample')::boolean, false))
                                            from public.king_flow_log g where g.kind = 'hytest' order by g.at desc limit 1))
      from public.king_send_cfg c where c.id = 1) end;
$$;
revoke all on function public.king_send_cfg_get() from public, anon;
grant execute on function public.king_send_cfg_get() to authenticated;

/* 현강 스위치 저장 — 원장만 · 켤 때 이미 문자 없이 발표된 칸은 고정(quiet_at · flow_done_at → 지난 칸에 문자 안 나감) */
create or replace function public.king_hy_cfg_set(p_sms boolean, p_gift boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int := 0; was_sms boolean; was_gift boolean;
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  select c.hy_sms_auto, c.hy_gift_auto into was_sms, was_gift from public.king_send_cfg c where c.id = 1;
  if (coalesce(p_sms, false) and not coalesce(was_sms, false)) or (coalesce(p_gift, false) and not coalesce(was_gift, false)) then
    update public.king_weeks k set quiet_at = now(), flow_done_at = coalesce(k.flow_done_at, now())
     where k.report and k.kind in ('wrong', 'text') and k.status = 'picked' and k.quiet_at is null
       and public._king_hy_cls(k.class_name) and public._king_shown(k.id)
       and not exists (select 1 from public.king_sends x where x.week_id = k.id and x.target = 'student' and x.rkey = '' and x.status = 'ok');
    get diagnostics n = row_count;
  end if;
  update public.king_send_cfg set hy_sms_auto = coalesce(p_sms, false), hy_gift_auto = coalesce(p_gift, false),
         updated_by = coalesce(nullif(btrim(public._staff_name()), ''), '원장'), updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true, 'fixed', n) || public.king_send_cfg_get();
end;
$$;
revoke all on function public.king_hy_cfg_set(boolean, boolean) from public, anon;
grant execute on function public.king_hy_cfg_set(boolean, boolean) to authenticated;

/* ---------- ⑥ 원장 번호 시험 1통 — 서버 함수(king-send hy_test)만 · 받는 번호 1개 · 보여 줄 현강 수상 1줄(없으면 예시) ---------- */
create or replace function public.king_hy_test_plan()
returns jsonb language sql stable security definer set search_path = public as $$
  with o as (
    select coalesce(nullif((select k.phone from public.kakao_test_phones k join public.staff s on s.email = k.email
                             where s.role = 'teacher' and s.active and s.approval = 'approved' and public._phone_ok(k.phone)
                             order by k.updated_at desc limit 1), ''),
                    (select p from public.king_send_cfg c, unnest(c.admin_phones) p where c.id = 1 and public._phone_ok(p) limit 1), '') ph
  )
  select jsonb_build_object(
    'to', case when o.ph <> '' then jsonb_build_array(o.ph) else '[]'::jsonb end,
    'cfg', (select jsonb_build_object('hy_sms_auto', c.hy_sms_auto, 'hy_gift_auto', c.hy_gift_auto) from public.king_send_cfg c where c.id = 1),
    'classes', coalesce((select jsonb_agg(c.name order by c.name) from public.classes c
                          where public._king_hy(c.name, (now() at time zone 'Asia/Seoul')::date)), '[]'::jsonb),
    'row', (select jsonb_build_object('id', k.id, 'class', k.class_name, 'kind', k.kind, 'lesson', k.lesson_day, 'from', k.period_from, 'to', k.period_to,
                                      'sid', k.picked, 'name', s.name, 'ext', coalesce(nullif(k.ext ->> k.picked::text, ''), ''),
                                      'card_png', case when k.card_sid = k.picked and coalesce(k.card_v, 0) >= 3 then k.card_png end,
                                      'card_jpg', case when k.card_sid = k.picked and coalesce(k.card_v, 0) >= 3 then k.card_jpg end)
              from public.king_weeks k join public.students s on s.id = k.picked
             where k.report and k.status = 'picked' and k.kind in ('wrong', 'text') and public._king_hy_cls(k.class_name)
             order by k.lesson_day desc, k.class_name, k.kind limit 1))
    from o;
$$;
revoke all on function public.king_hy_test_plan() from public, anon, authenticated;
grant execute on function public.king_hy_test_plan() to service_role;

/* ==================== 2. 학생 카드 상위 N% ==================== */
/* ============================================================
   23 학생 카드 루틴 「상위 N%」 — 현강 학생도 온라인 학생과 한 집단 (원장 결정 「가」안 · 20261227m)
   · 항목 · 규칙은 147 · 148 그대로(연속 제출 · 최근 4주 정시 제출 · 지금까지 낸 날 · 30명 미만 없음 · 5% 올림 · 상위 30% 안만 · 성적 항목 없음)
   · 비교 집단 = 지금 듣는 온라인 학생(147 그대로) + 지금 듣는 현강 학생
       현강 = 온라인 반 학생이 아니고 · 보관 안 된 · 끝나지 않은(end_on 없음 또는 오늘 이후) · 체험 아닌 현강 반(kind 가 online 아님)에
              원래 반 또는 반만 더한 반으로 있고 · 앱 기록이 있는 학생 (_routine_student) — 최근 3주 안 과제 날짜 칸 조건은 온라인과 같음
   · 온라인 학생 값은 예전과 같은 곳에서(연속 = 요약표 streak_me) · 현강 학생은 요약표가 없으니 같은 규칙 함수로 바로(_note_streak · 146)
   · _is_online_student 는 바꾸지 않음(온라인 화면 · 환급 · 명단 · 레포트는 그대로 온라인만) · 코치룸 반별 「상위 30% 수」(online_routine_top)도 온라인 반 명단 그대로
   · 상위 10% 안(정밀 분석 rankTxt 와 같은 규칙: 순위 r ≤ max(1, round(n × 0.1)) · 동점은 같은 순위)이면 그 항목 순위 · 인원도 저장 → 화면 「n명 중 n위」
     밖이면 순위 · 인원은 저장도 · 전송도 안 함(「상위 n%」만) · 학생 화면에는 그 학생 것만
   되돌리기: 148 의 _routine_pct_all · 147 의 _routine_me · hub_routine_pct 다시 실행 → select public._routine_pct_all()
   ============================================================ */

alter table public.online_routine_pct
  add column if not exists streak_r integer, add column if not exists rate_r integer, add column if not exists done_r integer,   -- 상위 10% 안일 때만 순위(동점 같은 순위)
  add column if not exists streak_n integer, add column if not exists rate_n integer, add column if not exists done_n integer;   -- 그때만 그 항목 비교 인원

/* 루틴 비교 대상 학생 — 온라인 학생(그대로) 또는 지금 듣는 현강 반 학생(앱 기록 있음) */
create or replace function public._routine_student(p_sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public._is_online_student(p_sid) or exists (
    select 1 from public.students s
      join public.classes c on coalesce(c.kind, '') <> 'online' and not coalesce(c.archived, false)
                           and (c.end_on is null or c.end_on >= (now() at time zone 'Asia/Seoul')::date)
                           and public._cls_kind(c.name) <> 'trial'
     where s.id = p_sid and not s.archived
       and (c.name = s.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name))
       and exists (select 1 from public.app_records r where r.student_id = s.id and jsonb_typeof(r.data) = 'object'));
$$;
revoke all on function public._routine_student(uuid) from public, anon, authenticated;

/* 루틴 퍼센트 — 148 그대로 + 현강 학생 · 상위 10% 순위 */
create or replace function public._routine_pct_all(p_today date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, (now() at time zone 'Asia/Seoul')::date); n int := 0;
begin
  delete from public.online_routine_pct;
  with base as (
    select s.id as sid, public._is_online_student(s.id) as onl, r.data as d, case when jsonb_typeof(r.old) = 'object' then r.old end as o
      from public.students s
      join public.app_records r on r.student_id = s.id and jsonb_typeof(r.data) = 'object'
     where not s.archived
       and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c
                    where jsonb_typeof(c) = 'object' and coalesce(c ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
                      and (c ->> 'date')::date between t - 21 and t + 31 and coalesce(public._onum(c -> 'order'), 0) > 0)   /* 지금 듣는 학생 — 최근 3주 안 과제 날짜 칸 */
  ), pop as (
    select b.sid,
           case when b.onl then x.streak_me::numeric else public._note_streak(b.d, b.o, t)::numeric end as sk,   /* 온라인 = 요약표(146 이어 센 값) · 현강 = 같은 규칙 함수 */
           public._routine_rate4(b.d, b.o, t) as rt,              /* 148 — 최근 4주 정시 제출(과제 10개 미만은 null · 비교에서 빠짐) */
           public._routine_done(b.d, b.o, t)::numeric as dn       /* 148 — 지금까지 낸 날(주중 · 지난 반 기록까지) */
      from base b
      left join public.online_student_stats x on x.student_id = b.sid and x.has_rec
     where (b.onl and x.student_id is not null)                              /* 온라인 — 147 그대로(요약표 계산된 학생) */
        or (not b.onl and public._routine_student(b.sid))                    /* 236 — 지금 듣는 현강 학생 */
  ), ranked as (
    /* 그 값 이상인 학생 수(동점 포함 · range 는 같은 값을 함께 셈) · 항목마다 값이 있는 학생 수 · 순위(동점 같은 순위) */
    select sid, sk, rt, dn,
           count(sk) over (order by sk desc nulls last range between unbounded preceding and current row) as sk_ge, count(sk) over () as sk_n, rank() over (order by sk desc nulls last) as sk_r,
           count(rt) over (order by rt desc nulls last range between unbounded preceding and current row) as rt_ge, count(rt) over () as rt_n, rank() over (order by rt desc nulls last) as rt_r,
           count(dn) over (order by dn desc nulls last range between unbounded preceding and current row) as dn_ge, count(dn) over () as dn_n, rank() over (order by dn desc nulls last) as dn_r,
           count(*) over () as pop_n
      from pop
  ), pct as (
    select sid, pop_n, sk_r, sk_n, rt_r, rt_n, dn_r, dn_n,
           public._routine_p(sk_ge::int, sk_n::int, sk) as sp, public._routine_p(rt_ge::int, rt_n::int, rt) as rp, public._routine_p(dn_ge::int, dn_n::int, dn) as dp
      from ranked
  ), top as (
    /* 상위 10% 안 — 퍼센트가 있고(30 안) 순위 ≤ max(1, round(인원 × 0.1)) 일 때만 */
    select p.*,
           (p.sp <= 30 and p.sk_r <= greatest(1, round(p.sk_n * 0.1))) as sk_t,
           (p.rp <= 30 and p.rt_r <= greatest(1, round(p.rt_n * 0.1))) as rt_t,
           (p.dp <= 30 and p.dn_r <= greatest(1, round(p.dn_n * 0.1))) as dn_t
      from pct p
  ), ins as (
    insert into public.online_routine_pct (student_id, calc_day, streak_p, rate_p, done_p, streak_r, rate_r, done_r, streak_n, rate_n, done_n, updated_at)
    select sid, t, case when sp <= 30 then sp end, case when rp <= 30 then rp end, case when dp <= 30 then dp end,
           case when sk_t then sk_r end, case when rt_t then rt_r end, case when dn_t then dn_r end,
           case when sk_t then sk_n end, case when rt_t then rt_n end, case when dn_t then dn_n end, now()
      from top where sp <= 30 or rp <= 30 or dp <= 30
    returning 1
  )
  select coalesce((select max(pop_n) from pct), 0) into n;
  insert into public.online_routine_meta (id, calc_day, pop, updated_at) values (1, t, n, now())
  on conflict (id) do update set calc_day = excluded.calc_day, pop = excluded.pop, updated_at = now();
  return n;
end;
$$;
revoke all on function public._routine_pct_all(date) from public, anon, authenticated;

/* 학생 한 명 — 그 학생 퍼센트만 · 상위 10% 안인 항목만 rank { 항목: { r, n } } (다른 학생 값 없음) · 없으면 셋 다 null */
create or replace function public._routine_me(p_sid uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('streak', x.streak_p, 'rate', x.rate_p, 'done', x.done_p)
         || case when x.streak_r is not null or x.rate_r is not null or x.done_r is not null
                 then jsonb_build_object('rank', jsonb_strip_nulls(jsonb_build_object(
                        'streak', case when x.streak_r is not null then jsonb_build_object('r', x.streak_r, 'n', x.streak_n) end,
                        'rate',   case when x.rate_r   is not null then jsonb_build_object('r', x.rate_r,   'n', x.rate_n)   end,
                        'done',   case when x.done_r   is not null then jsonb_build_object('r', x.done_r,   'n', x.done_n)   end)))
                 else '{}'::jsonb end
    from (select 1) one left join public.online_routine_pct x on x.student_id = p_sid;
$$;
revoke all on function public._routine_me(uuid) from public, anon, authenticated;

/* 러닝노트 — 온라인 학생 또는 현강 비교 대상 학생(147 의 _is_online_student 한 줄만 바꿈) */
create or replace function public.hub_routine_pct(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  if not public._routine_student(s.id) then return null; end if;
  perform public._routine_fresh();
  return public._routine_me(s.id);
end;
$$;
revoke all on function public.hub_routine_pct(text) from public;
grant execute on function public.hub_routine_pct(text) to anon, authenticated;

select public._routine_pct_all() as "루틴 퍼센트 다시 셈(온라인 + 현강 집단 명)";

/* ==================== 3 · 4 ==================== */
/* ---------- 3. 현강 주간 레포트 — 「문자 / 알림톡」 고르기 준비 (발송 흐름 · 이번 주 문자는 그대로) ----------
   app_settings report_via = { kakao_ok: false } — 카카오 템플릿 승인 전에는 코치룸 3 발송에서 알림톡을 고를 수 없다(기본 문자)
   원장만 「템플릿 승인됨」으로 표시(report_via_set) · 표시해도 기본은 문자 · 실제로 보내는 건 지금 알림톡 함수(kakao-send) 그대로 */
insert into public.app_settings (key, value) values ('report_via', jsonb_build_object('kakao_ok', false))
on conflict (key) do nothing;

create or replace function public.report_via_set(p_kakao_ok boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._real_teacher() then raise exception '알림톡 템플릿 승인 표시는 원장 계정만 바꿀 수 있습니다.'; end if;
  insert into public.app_settings (key, value) values ('report_via', jsonb_build_object('kakao_ok', coalesce(p_kakao_ok, false), 'at', now()))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb) || jsonb_build_object('kakao_ok', coalesce(p_kakao_ok, false), 'at', now()), updated_at = now();
  return jsonb_build_object('ok', true, 'kakao_ok', coalesce(p_kakao_ok, false));
end;
$$;
revoke all on function public.report_via_set(boolean) from public, anon;
grant execute on function public.report_via_set(boolean) to authenticated;

/* ---------- 4. 개강 전 날짜는 미제출로 세지 않기 — 러닝노트가 수강 시작일을 늘 받게 ----------
   예전: 수강 시작일(startOn)은 공개한 레포트(report_data.startOn)에서만 → 첫 레포트 전이나 시작일 칸이 비면 앱 반 달력의 개강 전 날짜가 「✕ 미제출」
   hub_start_on(링크) = 현강 반(온라인 아님) 학생만 · 학생 수강 시작일과 반 첫 수업일 중 늦은 날(둘 중 하나만 있으면 그 날) · 온라인 · 반 없음 → null(예전 그대로)
   학생 이름 · 번호는 내보내지 않는다(날짜 하나) */
create or replace function public.hub_start_on(p_code text)
returns date language plpgsql stable security definer set search_path = public as $$
declare s record; st date; fl date; k text;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  select c.first_lesson, coalesce(c.kind, '') into fl, k from public.classes c where c.name = s.class_name;
  if not found or k = 'online' then return null; end if;
  select x.start_on into st from public.students x where x.id = s.id;
  if st is null then return fl; end if;
  if fl is null then return st; end if;
  return greatest(st, fl);
end;
$$;
revoke all on function public.hub_start_on(text) from public;
grant execute on function public.hub_start_on(text) to anon, authenticated;

/* ---------- 확인 — 모두 true (1~6 우수자 · 11~18 루틴 · 21 알림톡 준비 · 31 개강 전) ---------- */
select 1 as n, '현강 스위치 칸 · 기본 꺼짐' as what,
       (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'king_send_cfg' and column_name = 'hy_sms_auto' and column_default = 'false')
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'king_send_cfg' and column_name = 'hy_gift_auto' and column_default = 'false'))::text as ok
union all select 2, '보고서 줄 — 현강 정규반(king_due · 대상 · 도전)',
       (position('_king_hy(c.name, sat.s - 1)' in pg_get_functiondef('public.king_due(timestamptz, integer)'::regprocedure)) > 0
        and position('_king_hy(' in pg_get_functiondef('public.king_report_targets(date)'::regprocedure)) > 0
        and position('_king_hy(' in pg_get_functiondef('public._ch_class(uuid, date)'::regprocedure)) > 0
        and position('hy and public._king_hy(' in pg_get_functiondef('public.king_ch_plan(date)'::regprocedure)) > 0)::text
union all select 3, '발송 — 현강은 현강 스위치(흐름 · 계획 off)',
       (position('_king_hy_send()' in pg_get_functiondef('public.king_flow_due(timestamptz, date, text)'::regprocedure)) > 0
        and position('/* 236 */' in pg_get_functiondef('public.king_send_plan(date)'::regprocedure)) > 0)::text
union all select 4, '문자 없이 발표(_king_shown · quiet_at)',
       (position('_king_quiet_due' in pg_get_functiondef('public._king_shown(bigint)'::regprocedure)) > 0
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'king_weeks' and column_name = 'quiet_at'))::text
union all select 5, '원장 시험 1통 · 바깥 못 부름',
       (to_regprocedure('public.king_hy_test_plan()') is not null
        and not has_function_privilege('anon', 'public.king_hy_test_plan()', 'execute')
        and not has_function_privilege('authenticated', 'public.king_hy_test_plan()', 'execute')
        and not has_function_privilege('anon', 'public.king_hy_cfg_set(boolean, boolean)', 'execute'))::text
union all select 6, '온라인 설정 그대로(기프티콘 항상 켜짐 · 보관함)',
       (select (gift_auto and gift_mode = 'box')::text from public.king_send_cfg where id = 1)
union all
select 11 as n, '루틴 — 비교 대상 함수(_routine_student) 있음' as what, (to_regprocedure('public._routine_student(uuid)') is not null)::text as ok
union all select 12, '루틴 — 퍼센트 계산이 현강 학생을 넣음(_routine_student · _note_streak)',
  (position('_routine_student' in pg_get_functiondef('public._routine_pct_all(date)'::regprocedure)) > 0
   and position('_note_streak' in pg_get_functiondef('public._routine_pct_all(date)'::regprocedure)) > 0)::text
union all select 13, '루틴 — 러닝노트 꼬리표가 현강 학생도 받음(hub_routine_pct)', (position('_routine_student' in pg_get_functiondef('public.hub_routine_pct(text)'::regprocedure)) > 0)::text
union all select 14, '루틴 — 온라인 학생 판정(_is_online_student)은 그대로', (position('_routine_student' in pg_get_functiondef('public._is_online_student(uuid)'::regprocedure)) = 0
   and position('''online''' in pg_get_functiondef('public._is_online_student(uuid)'::regprocedure)) > 0)::text
union all select 15, '루틴 — 상위 10% 순위 칸 있음', (select count(*) = 6 from information_schema.columns where table_schema = 'public' and table_name = 'online_routine_pct'
   and column_name in ('streak_r', 'rate_r', 'done_r', 'streak_n', 'rate_n', 'done_n'))::text
union all select 16, '루틴 — 순위는 상위 10% 안 · 퍼센트 있을 때만 저장', (not exists (select 1 from public.online_routine_pct where
   (streak_r is not null and (streak_p is null or streak_n < 30 or streak_r > greatest(1, round(streak_n * 0.1))))
   or (rate_r is not null and (rate_p is null or rate_n < 30 or rate_r > greatest(1, round(rate_n * 0.1))))
   or (done_r is not null and (done_p is null or done_n < 30 or done_r > greatest(1, round(done_n * 0.1))))))::text
union all select 17, '루틴 — 없는 학생은 셋 다 null · 순위 없음', (public._routine_me('00000000-0000-0000-0000-000000000000'::uuid) = '{"streak":null,"rate":null,"done":null}'::jsonb)::text
union all select 18, '루틴 — 오늘 계산됨', exists (select 1 from public.online_routine_meta where calc_day = (now() at time zone 'Asia/Seoul')::date)::text
union all select 21, '알림톡 준비 — 기본 잠김(kakao_ok false · 원장만 바꿈)',
  ((select coalesce((value ->> 'kakao_ok')::boolean, false) = false from public.app_settings where key = 'report_via') is not false
   and to_regprocedure('public.report_via_set(boolean)') is not null
   and not has_function_privilege('anon', 'public.report_via_set(boolean)', 'execute'))::text
union all select 31, '개강 전 — 수강 시작일 함수(hub_start_on)', (to_regprocedure('public.hub_start_on(text)') is not null)::text
order by 1;
