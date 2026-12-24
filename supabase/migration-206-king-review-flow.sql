/* ============================================================
   migration-206 — 20261224e 우수자 발송 흐름 — 조교 검수 완료 → [발송하기] / 2시간 뒤 자동
   ① 칸마다 [조교 검수 완료](king_review_ok · 누가 언제) — 매주 모든 칸 필수(승인 칸 · 이번 주 없음 칸) · 승인 전(open · none) 칸은 못 누름 · 다시 판정 중이면 못 누름
      예전 「다시 확인 전」(recheck) 칸은 검수 완료 때 새 근거로 고정본을 바꿔 끼움(202 king_recheck_ok 와 같음) · [검수 취소](king_review_undo)
   ② 칸의 수상자가 바뀌면(승인 · 승인 풀기 · [이 학생으로 바꾸기] · 이번 주 없음 · 자동 승인) 그 칸은 「조교 검수 전」으로(트리거 _king_review_trg)
      학생이 바뀌면 그 칸 시험 문자 기록은 old… 로(다음 시험 문자가 새로 나감) · 바꾸기만으로 검수 완료 처리하지 않음
   ③ 반의 두 칸이 모두 검수 완료되면(_king_flow) — 원장 시험 번호로 시험 문자(카드 첨부 · 수상자마다 1통) 자동
      → [발송하기](king_flow_go · 직원 · 확인창 → 바로 실제 발송 · 밤 10시 ~ 아침 8시는 막음)
      → 안 누르면 마지막 검수 완료(또는 보류 풀기) 2시간 뒤 자동 · 밤 10시 ~ 아침 8시에 걸리면 아침 9시(_king_due) · [보류]면 자동 발송 안 함
      자동 발송은 원장 설정 「축하 문자 자동」 · 「기프티콘 자동」을 따름(둘 다 꺼져 있으면 [발송하기]로만) · 자동은 시험 문자가 나간 뒤에만
   ④ 예전 「월 11:00 시험 · 12:00 보류 없으면 전원 발송」 고정 예약 없앰 → 예약 king-send 5분마다(할 일이 있을 때만 함수를 부름 · king_flow_any)
      월요일에 못 나가도 다음 주까지 기다리지 않음(3주 안의 주)
   ⑤ 검수 독려 — 예약 king-nudge 매일 10:00 · 16:00(한국) · 선정 뒤 월요일 10:00부터 검수 안 끝난 반이 있으면 관리자 번호(없으면 원장 시험 번호)로
      「[마라톤 코치룸] 이번 주 우수자 조교 검수 대기: 반 · 반 — 검수 완료하면 바로 발송됩니다」 · 같은 때 한 번(king_flow_log) · 학생에게는 안 감
   ⑥ 이미 학생 · 학부모에게 보낸 칸(기프티콘 포함)은 바꾸기 · 승인 풀기 · 이번 주 없음 · 검수 취소 불가(king_pick · king_skip 도 막음)
   ⑦ 이번 주(토 12/19) 6칸 — 「다시 확인 전」 · 이미 바꾼 칸 모두 「조교 검수 전」으로 시작(예전 시험 문자 기록은 old… · 검수 뒤 새로 나감)
   발송 계획(king_send_plan) — 검수 전 줄은 recheck(예전 king-send 도 보류) · 코치룸 수동 [축하 문자 보내기](king_sms_check)도 검수 전이면 막음
   순서: 함수 king-send 먼저 다시 배포 → 이 SQL · 두 번 실행해도 됨 · 지우는 것 없음(학생 원본 · 근거 · 보낸 기록 그대로)
   ============================================================ */

/* ---------- 칸 ---------- */
alter table public.king_weeks add column if not exists review_at timestamptz;
alter table public.king_weeks add column if not exists review_by text not null default '';
alter table public.king_weeks add column if not exists go_at timestamptz;
alter table public.king_weeks add column if not exists go_by text not null default '';
alter table public.king_weeks add column if not exists hold_off_at timestamptz;
alter table public.king_weeks add column if not exists flow_done_at timestamptz;

/* 흐름 기록 — 독려 문자 같은 때 한 번(열쇠) */
create table if not exists public.king_flow_log (
  key   text primary key,
  kind  text not null default '',
  at    timestamptz not null default now(),
  info  jsonb not null default '{}'::jsonb
);
alter table public.king_flow_log enable row level security;
revoke all on table public.king_flow_log from public, anon, authenticated;

/* ---------- ② 수상자가 바뀌면 검수 전으로 ---------- */
create or replace function public._king_review_trg()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status is distinct from new.status or old.picked is distinct from new.picked then
    new.review_at := null; new.review_by := ''; new.go_at := null; new.go_by := '';
    if old.picked is distinct from new.picked then
      new.sms_test_at := null; new.flow_done_at := null;
      update public.king_sends set rkey = 'old' || id::text where week_id = new.id and target = 'test' and rkey = '';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public._king_review_trg() from public, anon, authenticated;
drop trigger if exists king_weeks_review on public.king_weeks;
create trigger king_weeks_review before update of status, picked on public.king_weeks
  for each row execute function public._king_review_trg();

/* 학생 · 학부모 · 기프티콘이 이미 나간 칸 */
create or replace function public._king_sent(p_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.king_weeks k where k.id = p_id and (coalesce(k.sms_n, 0) > 0 or k.flow_done_at is not null))
      or exists (select 1 from public.king_sends x where x.week_id = p_id and x.target in ('student', 'parent1', 'parent2', 'gift') and x.status = 'ok');
$$;
revoke all on function public._king_sent(bigint) from public, anon, authenticated;

/* 자동 발송 시각 — 2시간 뒤 · 밤 10시 ~ 아침 8시에 걸리면 아침 9시(한국) */
create or replace function public._king_due(p_base timestamptz)
returns timestamptz language plpgsql stable set search_path = public as $$
declare t timestamptz := p_base + interval '2 hours'; l timestamp; h int;
begin
  if p_base is null then return null; end if;
  l := t at time zone 'Asia/Seoul'; h := extract(hour from l)::int;
  if h >= 22 then return ((l::date + 1) + time '09:00') at time zone 'Asia/Seoul'; end if;
  if h < 8 then return (l::date + time '09:00') at time zone 'Asia/Seoul'; end if;
  return t;
end;
$$;

/* ---------- ③ 반 · 그 주 흐름 ----------
   ready(두 칸 모두 검수) · due(자동 발송 시각) · test(사진 있는 수상자 시험 문자 ok · fail · wait · card(카드 기다림 — 검수 뒤 30분까지 · 그 뒤엔 카드 없이) · none) · pending(아직 안 보낸 수상자) */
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
           /* 시험 문자 상태는 아직 안 보낸 수상자만 — 다 보낸 반은 시험을 다시 기다리지 않음(예약이 계속 부르지 않게) */
           count(*) filter (where ph and tst = 'ok') t_all,
           count(*) filter (where ph and flow_done_at is null and tst = 'ok') t_ok, count(*) filter (where ph and flow_done_at is null and tst in ('fail', 'skip')) t_fail,
           count(*) filter (where ph and flow_done_at is null and tst = 'pending') t_busy, count(*) filter (where ph and flow_done_at is null and tst is null and not card) t_card
      from r
  ), c as (
    select coalesce((select sms_auto or gift_auto from public.king_send_cfg where id = 1), false) auto
  )
  select jsonb_build_object(
    'sat', p_sat, 'class', p_class, 'n', a.n, 'rev', a.rev, 'ready', a.n > 0 and a.rev = a.n,
    'picked', a.pk, 'photo', a.ph, 'pending', a.pending, 'done', a.done,
    'ready_at', case when a.n > 0 and a.rev = a.n then a.ready_at end,
    'hold', coalesce(a.hold, false), 'hold_by', coalesce(a.hold_by, ''),
    'go_at', case when a.go_at >= a.ready_at then a.go_at end, 'go_by', case when a.go_at >= a.ready_at then coalesce(a.go_by, '') else '' end,
    'auto', c.auto,
    'due', case when a.n > 0 and a.rev = a.n and c.auto and a.ph > 0 then public._king_due(greatest(a.ready_at, coalesce(a.off_at, a.ready_at))) end,
    'test', case when a.ph = 0 then 'none' when a.pending = 0 then case when a.t_all > 0 then 'ok' else 'sent' end when a.t_ok = a.pending then 'ok' when a.t_fail > 0 then 'fail' when a.t_busy > 0 then 'busy'
                 when a.t_card > 0 and p_now < a.ready_at + interval '30 minutes' then 'card' else 'wait' end)
    from a, c;
$$;
revoke all on function public._king_flow(date, text, timestamptz) from public, anon, authenticated;

/* 서버(king-send) — 지금 할 일: 시험 문자(test) · 실제 발송(send · manual = [발송하기]) · 3주 안의 주 */
create or replace function public.king_flow_due(p_now timestamptz default now(), p_sat date default null, p_class text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with w as (
    select distinct k.lesson_day sat, k.class_name cls from public.king_weeks k
     where k.report and k.kind in ('wrong', 'text') and k.lesson_day >= (p_now at time zone 'Asia/Seoul')::date - 21
       and (p_sat is null or k.lesson_day = p_sat) and (p_class is null or k.class_name = p_class)
  ), f as (
    select public._king_flow(w.sat, w.cls, p_now) j from w
  ), h as (
    select extract(hour from (p_now at time zone 'Asia/Seoul'))::int hr
  )
  select coalesce(jsonb_agg(f.j || jsonb_build_object(
           'do_test', (f.j ->> 'test') = 'wait' and (h.hr >= 8 and h.hr < 22),     /* 시험 문자도 밤 10시 ~ 아침 8시는 기다림 */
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

/* 예약이 함수를 부를지 — 할 일이 있을 때만 */
create or replace function public.king_flow_any(p_now timestamptz default now())
returns boolean language sql stable security definer set search_path = public as $$
  select jsonb_array_length(public.king_flow_due(p_now)) > 0;
$$;
revoke all on function public.king_flow_any(timestamptz) from public, anon, authenticated;

/* 서버 — 보낸 줄 표시(다시 안 나가게 · 바꾸기 · 검수 취소 막음) */
create or replace function public.king_flow_done(p_ids bigint[])
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.king_weeks set flow_done_at = now() where id = any(coalesce(p_ids, '{}')) and flow_done_at is null and status = 'picked';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.king_flow_done(bigint[]) from public, anon, authenticated;
grant execute on function public.king_flow_done(bigint[]) to service_role;

/* ---------- ① [조교 검수 완료] · [검수 취소] ---------- */
create or replace function public.king_review_ok(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; who text; ev jsonb;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  select * into k from public.king_weeks where id = p_id for update;
  if not found or not k.report or k.kind not in ('wrong', 'text') then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if k.status not in ('picked', 'skip') then return jsonb_build_object('ok', false, 'reason', 'open'); end if;
  if k.review_at is not null then return jsonb_build_object('ok', true, 'already', true, 'flow', public._king_flow(k.lesson_day, k.class_name)); end if;
  if public._king_redo_busy(k.lesson_day, k.class_name) then return jsonb_build_object('ok', false, 'reason', 'redo'); end if;
  who := coalesce(nullif(btrim(public._staff_name()), ''), '직원');
  /* 예전 「다시 확인 전」 칸 — 사람이 새 판정을 보고 확인한 근거로 고정본 교체(202 와 같음) */
  if k.recheck is not null then
    ev := case when k.status = 'picked' and k.picked is not null then public._king_ev_find(k.class_name, k.lesson_day, k.kind, k.picked, '[]'::jsonb) end;
    perform set_config('king.recheck', '1', true);
    update public.king_weeks set recheck = null, recheck_by = who, recheck_at = now(),
           pick_ev = case when ev is not null and public._king_photo(ev) then ev else pick_ev end,
           card_v = case when ev is not null and public._king_photo(ev) and card_sid = picked then 0 else card_v end
     where id = k.id;
    perform set_config('king.recheck', '', true);
  end if;
  update public.king_weeks set review_at = now(), review_by = who where id = k.id;
  return jsonb_build_object('ok', true, 'flow', public._king_flow(k.lesson_day, k.class_name));
end;
$$;
revoke all on function public.king_review_ok(bigint) from public, anon;
grant execute on function public.king_review_ok(bigint) to authenticated;

create or replace function public.king_review_undo(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  select * into k from public.king_weeks where id = p_id for update;
  if not found or not k.report then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if public._king_sent(k.id) then return jsonb_build_object('ok', false, 'reason', 'sent'); end if;
  update public.king_weeks set review_at = null, review_by = '', go_at = null, go_by = '' where id = k.id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_review_undo(bigint) from public, anon;
grant execute on function public.king_review_undo(bigint) to authenticated;

/* ---------- ③ [발송하기] — 직원 · 두 칸 검수 완료 · 밤 10시 ~ 아침 8시 막음 · 함수 king-send 가 바로 보냄 ---------- */
create or replace function public.king_flow_go(p_class text, p_sat date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f jsonb; who text; h int := extract(hour from (now() at time zone 'Asia/Seoul'))::int;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  f := public._king_flow(p_sat, p_class);
  if coalesce((f ->> 'n')::int, 0) = 0 then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if not (f ->> 'ready')::boolean then return jsonb_build_object('ok', false, 'reason', 'review'); end if;
  if coalesce((f ->> 'pending')::int, 0) = 0 then return jsonb_build_object('ok', false, 'reason', 'nothing'); end if;
  if h >= 22 or h < 8 then return jsonb_build_object('ok', false, 'reason', 'night'); end if;
  who := coalesce(nullif(btrim(public._staff_name()), ''), '직원');
  update public.king_weeks set go_at = now(), go_by = who
   where class_name = p_class and lesson_day = p_sat and report and kind in ('wrong', 'text');
  return jsonb_build_object('ok', true, 'flow', public._king_flow(p_sat, p_class));
end;
$$;
revoke all on function public.king_flow_go(text, date) from public, anon;
grant execute on function public.king_flow_go(text, date) to authenticated;

/* 함수 king-send — 브라우저가 부를 때(검수 완료 직후 시험 문자) 직원인지 */
create or replace function public.king_flow_can()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_staff();
$$;
revoke all on function public.king_flow_can() from public, anon;
grant execute on function public.king_flow_can() to authenticated;

/* 코치룸 — 반마다 흐름(3주) · 이름 · 번호 없음 */
create or replace function public.king_flow_list(p_days integer default 21)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(public._king_flow(w.sat, w.cls) order by w.sat desc, w.cls)
      from (select distinct k.lesson_day sat, k.class_name cls from public.king_weeks k
             where k.report and k.kind in ('wrong', 'text') and k.lesson_day >= (now() at time zone 'Asia/Seoul')::date - greatest(1, least(p_days, 120))) w), '[]'::jsonb) end;
$$;
revoke all on function public.king_flow_list(integer) from public, anon;
grant execute on function public.king_flow_list(integer) to authenticated;

/* [보류] — 178 + 풀 때 시각(다시 2시간 타이머) */
create or replace function public.king_hold(p_class text, p_sat date, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  update public.king_weeks set hold = coalesce(p_on, false),
         hold_by = case when coalesce(p_on, false) then coalesce(nullif(btrim(public._staff_name()), ''), '직원') else '' end,
         hold_at = case when coalesce(p_on, false) then now() end,
         hold_off_at = case when not coalesce(p_on, false) and hold then now() else hold_off_at end
   where class_name = p_class and lesson_day = p_sat and report;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0, 'n', n);
end;
$$;
revoke all on function public.king_hold(text, date, boolean) from public, anon;
grant execute on function public.king_hold(text, date, boolean) to authenticated;

/* ---------- ⑥ 보낸 칸은 승인 풀기 · 바꾸기 · 이번 주 없음 막음 — 173 + _king_sent ---------- */
create or replace function public.king_pick(p_id bigint, p_student uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; who text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select * into k from public.king_weeks where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if k.report and public._king_sent(k.id) and (p_student is distinct from k.picked or k.status <> 'picked') then
    return jsonb_build_object('ok', false, 'reason', 'sent');
  end if;
  if p_student is not null and not exists (select 1 from public.students s where s.id = p_student and not s.archived
       and (s.class_name = k.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = k.class_name))) then
    return jsonb_build_object('ok', false, 'reason', 'class');
  end if;
  if p_student is not null and exists (select 1 from public.king_weeks o where o.id <> k.id and o.lesson_day = k.lesson_day and o.status = 'picked' and o.picked = p_student) then
    return jsonb_build_object('ok', false, 'reason', 'dup');
  end if;
  who := coalesce(nullif(btrim(public._staff_name()), ''), '직원');
  update public.king_weeks set status = case when p_student is null then (case when jsonb_array_length(candidates) > 0 then 'open' else 'none' end) else 'picked' end,
         picked = p_student, picked_by = case when p_student is null then '' else who end, picked_at = case when p_student is null then null else now() end, auto = false
   where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_pick(bigint, uuid) from public, anon;
grant execute on function public.king_pick(bigint, uuid) to authenticated;

create or replace function public.king_skip(p_id bigint, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; who text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select * into k from public.king_weeks where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if k.report and public._king_sent(k.id) then return jsonb_build_object('ok', false, 'reason', 'sent'); end if;
  who := coalesce(nullif(btrim(public._staff_name()), ''), '직원');
  update public.king_weeks set status = case when coalesce(p_on, false) then 'skip' when jsonb_array_length(candidates) > 0 then 'open' else 'none' end,
         picked = null, picked_by = case when coalesce(p_on, false) then who else '' end, picked_at = case when coalesce(p_on, false) then now() end, auto = false
   where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_skip(bigint, boolean) from public, anon;
grant execute on function public.king_skip(bigint, boolean) to authenticated;

/* ---------- 발송 계획 — 202 + 검수 전(recheck = review_at 없음 → 예전 king-send 도 보류) · review · due ---------- */
create or replace function public.king_send_plan(p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cfg', (select to_jsonb(c) - 'updated_by' - 'updated_at' from public.king_send_cfg c where c.id = 1),
    'owner_phone', coalesce((select k.phone from public.kakao_test_phones k join public.staff s on s.email = k.email
                              where s.role = 'teacher' and s.active and s.approval = 'approved' and public._phone_ok(k.phone)
                              order by k.updated_at desc limit 1), ''),
    'admin_sent', coalesce((select jsonb_agg(x.rkey) from public.king_sends x join public.king_weeks k on k.id = x.week_id
                             where k.lesson_day = p_sat and k.report and x.target = 'admin'), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', k.id, 'class', k.class_name, 'kind', k.kind, 'lesson', k.lesson_day, 'from', k.period_from, 'to', k.period_to, 'hold', k.hold,
        'sid', k.picked, 'name', s.name, 'student_phone', s.student_phone, 'parent_phone', s.parent_phone, 'parent_phone2', s.parent_phone2,
        'card_png', case when k.card_sid = k.picked and coalesce(k.card_v, 0) >= 3 then k.card_png end,
        'card_jpg', case when k.card_sid = k.picked and coalesce(k.card_v, 0) >= 3 then k.card_jpg end,
        'photo', public._king_photo(ev.c),
        'recheck', k.review_at is null,
        'review_by', k.review_by, 'flow_done', k.flow_done_at is not null,
        'retest', exists (select 1 from public.king_swaps w where w.week_id = k.id and w.retest
                            and not exists (select 1 from public.king_sends x where x.week_id = k.id and x.target = 'test' and x.rkey = '' and x.at > w.at)),
        'ext', coalesce(nullif(k.ext ->> k.picked::text, ''), ev.c ->> 'ext', ''),
        'gift4', coalesce((select x.coupon4 from public.king_sends x where x.week_id = k.id and x.target = 'gift' and x.rkey = ''), ''),
        'gift_err', coalesce((select x.error from public.king_sends x where x.week_id = k.id and x.target = 'gift' and x.rkey = ''), ''),
        'gift_code', coalesce((select g.code from public.king_gifts g where g.week_id = k.id and g.status = 'sent' order by g.id limit 1), ''),
        'sent', coalesce((select jsonb_object_agg(x.target, x.status) from public.king_sends x where x.week_id = k.id and x.rkey = ''), '{}'::jsonb))
      order by k.class_name, case k.kind when 'wrong' then 0 else 1 end)
      from public.king_weeks k join public.students s on s.id = k.picked
      cross join lateral (select case when public._king_photo(k.pick_ev) then k.pick_ev
                                      else coalesce(public._king_ev_find(k.class_name, k.lesson_day, k.kind, k.picked, coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)), k.pick_ev) end as c) ev
     where k.lesson_day = p_sat and k.report and k.status = 'picked' and not s.archived), '[]'::jsonb),
    'flows', coalesce((select jsonb_object_agg(w.cls, public._king_flow(p_sat, w.cls))
                         from (select distinct k.class_name cls from public.king_weeks k where k.lesson_day = p_sat and k.report) w), '{}'::jsonb));
$$;
revoke all on function public.king_send_plan(date) from public, anon, authenticated;
grant execute on function public.king_send_plan(date) to service_role;

/* 코치룸 수동 [축하 문자 보내기] — 202 + 검수 전이면 막음(review) */
create or replace function public.king_sms_check(p_ids bigint[], p_students uuid[], p_test boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare h int := extract(hour from (now() at time zone 'Asia/Seoul'))::int;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  if exists (select 1 from unnest(p_ids) i where not exists (select 1 from public.king_weeks k where k.id = i and k.status = 'picked')) then
    return jsonb_build_object('ok', false, 'reason', 'notpicked');
  end if;
  if exists (select 1 from unnest(coalesce(p_students, '{}')) s where not exists (select 1 from public.king_weeks k where k.id = any(p_ids) and k.picked = s)) then
    return jsonb_build_object('ok', false, 'reason', 'student');
  end if;
  if exists (select 1 from public.king_weeks k where k.id = any(p_ids) and k.report and k.review_at is null) then
    return jsonb_build_object('ok', false, 'reason', 'review');
  end if;
  if exists (select 1 from public.king_weeks k where k.id = any(p_ids) and k.report
               and not public._king_photo(k.pick_ev)
               and not public._king_photo(public._king_ev_find(k.class_name, k.lesson_day, k.kind, k.picked, coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)))) then
    return jsonb_build_object('ok', false, 'reason', 'nophoto');
  end if;
  if coalesce(p_test, false) then return jsonb_build_object('ok', true); end if;
  if h >= 21 or h < 8 then return jsonb_build_object('ok', false, 'reason', 'night'); end if;
  if exists (select 1 from public.king_weeks k where k.id = any(p_ids) and (k.sms_test_at is null or k.sms_test_at < now() - interval '24 hours')) then
    return jsonb_build_object('ok', false, 'reason', 'test');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_sms_check(bigint[], uuid[], boolean) from public, anon;
grant execute on function public.king_sms_check(bigint[], uuid[], boolean) to authenticated;

/* ---------- ⑤ 검수 독려 — 매일 10:00 · 16:00(한국) · 선정 뒤 월요일 10:00부터 · 검수 안 끝난 반만 ---------- */
create or replace function public.king_nudge_plan(p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t timestamp := p_now at time zone 'Asia/Seoul'; h int := extract(hour from (p_now at time zone 'Asia/Seoul'))::int; cls jsonb;
begin
  if h not in (10, 16) then return jsonb_build_object('skip', 'time'); end if;
  select coalesce(jsonb_agg(y.c order by y.c), '[]'::jsonb) into cls from (
    select distinct k.class_name c from public.king_weeks k
     where k.report and k.kind in ('wrong', 'text')
       and k.lesson_day between t::date - 8 and t::date - 2
       and t >= (k.lesson_day + 2) + time '10:00'
       and exists (select 1 from public.king_weeks o where o.class_name = k.class_name and o.lesson_day = k.lesson_day and o.report
                     and o.kind in ('wrong', 'text') and o.review_at is null)) y;
  return jsonb_build_object('key', 'nudge:' || to_char(t, 'YYYY-MM-DD') || ':' || h, 'classes', cls,
    'admin_phones', coalesce((select to_jsonb(c.admin_phones) from public.king_send_cfg c where c.id = 1), '[]'::jsonb),
    'owner_phone', coalesce((select k.phone from public.kakao_test_phones k join public.staff s on s.email = k.email
                              where s.role = 'teacher' and s.active and s.approval = 'approved' and public._phone_ok(k.phone)
                              order by k.updated_at desc limit 1), ''));
end;
$$;
revoke all on function public.king_nudge_plan(timestamptz) from public, anon, authenticated;
grant execute on function public.king_nudge_plan(timestamptz) to service_role;

/* 같은 열쇠 한 번(독려 문자) · 결과 */
create or replace function public.king_flow_claim(p_key text, p_kind text, p_info jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.king_flow_log (key, kind, info) values (left(p_key, 80), left(coalesce(p_kind, ''), 20), coalesce(p_info, '{}'::jsonb)) on conflict (key) do nothing;
  get diagnostics n = row_count;
  delete from public.king_flow_log where at < now() - interval '60 days';
  return n > 0;
end;
$$;
revoke all on function public.king_flow_claim(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.king_flow_claim(text, text, jsonb) to service_role;

create or replace function public.king_flow_note(p_key text, p_info jsonb)
returns boolean language sql security definer set search_path = public as $$
  update public.king_flow_log set info = info || coalesce(p_info, '{}'::jsonb) where key = p_key;
  select true;
$$;
revoke all on function public.king_flow_note(text, jsonb) from public, anon, authenticated;
grant execute on function public.king_flow_note(text, jsonb) to service_role;

/* ---------- ④ 예약 — 월요일 고정 발송 없앰 → 5분마다(할 일이 있을 때만 함수) · 독려 매일 10:00 · 16:00 ---------- */
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'king-send') then perform cron.unschedule('king-send'); end if;
  if exists (select 1 from cron.job where jobname = 'king-nudge') then perform cron.unschedule('king-nudge'); end if;
end;
$$;
select cron.schedule('king-send', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/king-send',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 150000
  ) where public.king_flow_any(now());
$job$);
select cron.schedule('king-nudge', '0 1,7 * * *', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/king-send',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"nudge"}'::jsonb,
    timeout_milliseconds := 60000
  );
$job$);

/* ---------- ⑦ 지금 — 이미 보낸 칸은 보낸 표시 · 12/19 6칸 「조교 검수 전」(예전 시험 문자 기록은 old… · 검수 뒤 새로 나감) ---------- */
update public.king_weeks k set flow_done_at = coalesce(k.sms_at, now())
 where k.report and k.status = 'picked' and k.flow_done_at is null
   and (coalesce(k.sms_n, 0) > 0 or exists (select 1 from public.king_sends x where x.week_id = k.id and x.target in ('student', 'parent1', 'parent2', 'gift') and x.status = 'ok'));
update public.king_sends x set rkey = 'old' || x.id::text
  from public.king_weeks k
 where k.id = x.week_id and k.lesson_day = date '2026-12-19' and k.report and k.review_at is null and k.flow_done_at is null
   and x.target = 'test' and x.rkey = '';
update public.king_weeks set sms_test_at = null, go_at = null, go_by = ''
 where lesson_day = date '2026-12-19' and report and review_at is null and flow_done_at is null;

/* 확인 — 1 ~ 6 true · 7 12/19 검수 전 칸 수 */
select '1 검수 칸 · 트리거' as what, (exists (select 1 from information_schema.columns where table_name = 'king_weeks' and column_name = 'review_at')
                                     and exists (select 1 from pg_trigger where tgname = 'king_weeks_review'))::text as ok
union all select '2 검수 완료 · 취소 · 발송하기', (to_regprocedure('public.king_review_ok(bigint)') is not null and to_regprocedure('public.king_review_undo(bigint)') is not null
                                              and to_regprocedure('public.king_flow_go(text, date)') is not null)::text
union all select '3 자동 발송 시각(2시간 · 밤이면 9시)', (public._king_due('2026-12-24T05:05:00Z'::timestamptz) = '2026-12-24T07:05:00Z'::timestamptz
                                                    and public._king_due('2026-12-24T12:30:00Z'::timestamptz) = '2026-12-25T00:00:00Z'::timestamptz)::text
union all select '4 예약 5분마다 · 독려', (exists (select 1 from cron.job where jobname = 'king-send' and schedule = '*/5 * * * *')
                                     and exists (select 1 from cron.job where jobname = 'king-nudge'))::text
union all select '5 발송 계획 — 검수 전 보류', (position('review_at is null' in pg_get_functiondef('public.king_send_plan(date)'::regprocedure)) > 0)::text
union all select '6 보낸 칸 막음', (position('_king_sent' in pg_get_functiondef('public.king_pick(bigint, uuid)'::regprocedure)) > 0)::text
union all select '7 12/19 검수 전 칸 수', (select count(*)::text from public.king_weeks where lesson_day = date '2026-12-19' and report and kind in ('wrong', 'text') and review_at is null);

notify pgrst, 'reload schema';
