/* ============================================================
   migration-189 — 이번 주 우수자 관리자 목록 문자 · 월요일 10시 자동 승인 (20261222d · 188 다음 · 다시 실행해도 안전 · 지우는 문장 없음)
   · king_send_cfg.admin_phones — 관리자 번호(최대 5개 · 원장만 코치룸 ⚙ 에서 넣고 뺌 · 기본 빈 배열 · 값은 이 파일에 없음)
   · king_sends — 받는 사람 'admin' 더함 · 받는 사람 열쇠 rkey(관리자는 번호 뒤 4자리 · 그 주 번호마다 한 번) · 번호는 저장 안 함
   · king_send_claim_to · king_send_done_to — 열쇠 있는 「먼저 잡기 · 결과」(함수 king-send 만)
   · king_send_plan — 줄마다 그 주 기간(from) · 기프티콘 쿠폰 뒤 4자리(gift4)
   · king_auto_report — 월요일 10:00(KST)까지 손대지 않은(open) 보고서 줄 → 1순위 후보로 자동 승인(picked_by 「자동」 · auto)
                        후보가 다 막히면(다른 상 · 반에 없음 · 보관) none · 승인 · 바꾸기 · 이번 주 없음 · 보류 줄은 그대로
   · 예약 king-auto — 월요일 10:00(KST) = 01:00(UTC)
   함수 king-send 다시 배포(--no-verify-jwt)
   ============================================================ */

/* 1. 관리자 번호 */
alter table public.king_send_cfg add column if not exists admin_phones text[] not null default '{}';

create or replace function public.king_send_cfg_get()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else (
    select jsonb_build_object('sms_auto', c.sms_auto, 'gift_auto', c.gift_auto, 'gift_goods', c.gift_goods, 'gift_price', c.gift_price,
                              'gift_stop', c.gift_stop, 'owner', public._real_teacher(), 'by', c.updated_by, 'at', c.updated_at,
                              'admin_n', coalesce(array_length(c.admin_phones, 1), 0),
                              'admin_phones', case when public._real_teacher() then to_jsonb(c.admin_phones) else '[]'::jsonb end)
      from public.king_send_cfg c where c.id = 1) end;
$$;
revoke all on function public.king_send_cfg_get() from public, anon;
grant execute on function public.king_send_cfg_get() to authenticated;

/* 저장 — admin_phones 를 넘길 때만 바꿈(숫자만 · 01x 로 시작 10 ~ 11자리 · 같은 번호 한 번 · 5개까지) */
create or replace function public.king_send_cfg_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g text := left(btrim(coalesce(p ->> 'gift_goods', '')), 40); a text[]; x text; d text;
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if g <> '' and g !~ '^[A-Za-z0-9_-]+$' then return jsonb_build_object('ok', false, 'reason', 'goods'); end if;
  if p ? 'admin_phones' then
    if jsonb_typeof(p -> 'admin_phones') <> 'array' then return jsonb_build_object('ok', false, 'reason', 'phone'); end if;
    a := '{}';
    for x in select e #>> '{}' from jsonb_array_elements(p -> 'admin_phones') e loop
      if btrim(coalesce(x, '')) = '' then continue; end if;
      d := regexp_replace(x, '\D', '', 'g');
      if d !~ '^01[016789][0-9]{7,8}$' then return jsonb_build_object('ok', false, 'reason', 'phone'); end if;
      if not d = any(a) then a := a || d; end if;
    end loop;
    if coalesce(array_length(a, 1), 0) > 5 then return jsonb_build_object('ok', false, 'reason', 'phone_max'); end if;
  end if;
  update public.king_send_cfg set
    sms_auto = coalesce((p ->> 'sms_auto')::boolean, sms_auto),
    gift_auto = coalesce((p ->> 'gift_auto')::boolean, gift_auto),
    gift_goods = g,
    gift_price = greatest(0, least(100000, coalesce((p ->> 'gift_price')::int, 0))),
    admin_phones = coalesce(a, admin_phones),
    updated_by = coalesce(nullif(btrim(public._staff_name()), ''), '원장'), updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true) || public.king_send_cfg_get();
end;
$$;
revoke all on function public.king_send_cfg_set(jsonb) from public, anon;
grant execute on function public.king_send_cfg_set(jsonb) to authenticated;

/* 2. 보낸 기록 — 'admin' · 받는 사람 열쇠(rkey) */
alter table public.king_sends add column if not exists rkey text not null default '';
alter table public.king_sends drop constraint if exists king_sends_rkey_check;
alter table public.king_sends add constraint king_sends_rkey_check check (rkey ~ '^[0-9]{0,4}(-[0-9])?$');
alter table public.king_sends drop constraint if exists king_sends_target_check;
alter table public.king_sends add constraint king_sends_target_check check (target in ('student', 'parent1', 'parent2', 'gift', 'test', 'alert', 'admin'));
create unique index if not exists king_sends_week_target_rkey on public.king_sends (week_id, target, rkey);
alter table public.king_sends drop constraint if exists king_sends_week_id_target_key;

/* 열쇠 없는 예전 길 — 그대로(rkey '') */
create or replace function public.king_send_claim(p_week bigint, p_target text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.king_sends (week_id, target) values (p_week, p_target) on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.king_send_claim(bigint, text) from public, anon, authenticated;
grant execute on function public.king_send_claim(bigint, text) to service_role;

create or replace function public.king_send_done(p_week bigint, p_target text, p_status text, p_error text default '', p_last4 text default '', p_coupon4 text default '')
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.king_sends set status = case when p_status in ('ok', 'fail', 'skip') then p_status else 'fail' end,
         error = left(coalesce(p_error, ''), 200),
         last4 = case when coalesce(p_last4, '') ~ '^[0-9]{0,4}$' then coalesce(p_last4, '') else '' end,
         coupon4 = case when coalesce(p_coupon4, '') ~ '^[0-9A-Za-z]{0,4}$' then coalesce(p_coupon4, '') else '' end, at = now()
   where week_id = p_week and target = p_target and rkey = '';
  if p_status = 'ok' and p_target in ('student', 'parent1', 'parent2') then
    update public.king_weeks set sms_n = coalesce(sms_n, 0) + 1, sms_at = coalesce(sms_at, now()), sms_by = '자동' where id = p_week;
  end if;
  if p_status = 'ok' and p_target = 'test' then
    update public.king_weeks set sms_test_at = now() where id = p_week;
  end if;
  return found;
end;
$$;
revoke all on function public.king_send_done(bigint, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.king_send_done(bigint, text, text, text, text, text) to service_role;

/* 열쇠 있는 길 — 관리자 목록 문자(번호마다 그 주 한 번) */
create or replace function public.king_send_claim_to(p_week bigint, p_target text, p_key text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if coalesce(p_key, '') !~ '^[0-9]{4}(-[0-9])?$' then return false; end if;
  insert into public.king_sends (week_id, target, rkey, last4) values (p_week, p_target, p_key, left(p_key, 4))
    on conflict (week_id, target, rkey) do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.king_send_claim_to(bigint, text, text) from public, anon, authenticated;
grant execute on function public.king_send_claim_to(bigint, text, text) to service_role;

create or replace function public.king_send_done_to(p_week bigint, p_target text, p_key text, p_status text, p_error text default '')
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.king_sends set status = case when p_status in ('ok', 'fail', 'skip') then p_status else 'fail' end,
         error = left(coalesce(p_error, ''), 200), at = now()
   where week_id = p_week and target = p_target and rkey = coalesce(p_key, '');
  return found;
end;
$$;
revoke all on function public.king_send_done_to(bigint, text, text, text, text) from public, anon, authenticated;
grant execute on function public.king_send_done_to(bigint, text, text, text, text) to service_role;

/* 3. 발송 계획 — 178 + 기간 시작(from) · 기프티콘 쿠폰 뒤 4자리(gift4) · 관리자 목록 보낸 기록(admin_sent) */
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
        'card_png', case when k.card_sid = k.picked then k.card_png end, 'card_jpg', case when k.card_sid = k.picked then k.card_jpg end,
        'ext', coalesce(nullif(k.ext ->> k.picked::text, ''),
                        (select c ->> 'ext' from jsonb_array_elements(k.candidates || k.spares) c where c ->> 'sid' = k.picked::text limit 1), ''),
        'gift4', coalesce((select x.coupon4 from public.king_sends x where x.week_id = k.id and x.target = 'gift' and x.rkey = ''), ''),
        'sent', coalesce((select jsonb_object_agg(x.target, x.status) from public.king_sends x where x.week_id = k.id and x.rkey = ''), '{}'::jsonb))
      order by k.class_name, case k.kind when 'wrong' then 0 else 1 end)
      from public.king_weeks k join public.students s on s.id = k.picked
     where k.lesson_day = p_sat and k.report and k.status = 'picked' and not s.archived), '[]'::jsonb));
$$;
revoke all on function public.king_send_plan(date) from public, anon, authenticated;
grant execute on function public.king_send_plan(date) to service_role;

/* 4. 월요일 10:00(KST) 자동 승인 — 그 주(토요일 = 월요일 - 2) 보고서의 open 줄만
      후보 순서 그대로(1순위 → 예비) · 같은 주 다른 상을 받은 학생 · 반에 없는 학생 · 보관한 학생은 건너뜀 · 다 막히면 none */
alter table public.king_weeks add column if not exists auto boolean not null default false;

create or replace function public.king_auto_report(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare t timestamp := p_now at time zone 'Asia/Seoul'; sat date; k record; c jsonb; sid uuid; got uuid; n_pick int := 0; n_none int := 0;
begin
  if extract(isodow from t) <> 1 or extract(hour from t) < 10 then return jsonb_build_object('ok', true, 'skip', 'time'); end if;
  sat := t::date - 2;
  for k in select w.* from public.king_weeks w
            where w.lesson_day = sat and w.report and w.status = 'open' and w.kind in ('wrong', 'text') and not coalesce(w.hold, false)
            order by w.class_name, case w.kind when 'wrong' then 0 else 1 end, w.id for update loop
    got := null;
    for c in select e from jsonb_array_elements(coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)) with ordinality q(e, i) order by i loop
      sid := case when coalesce(c ->> 'sid', '') ~ '^[0-9a-fA-F-]{36}$' then (c ->> 'sid')::uuid end;
      if sid is null then continue; end if;
      if not exists (select 1 from public.students s where s.id = sid and not s.archived
                       and (s.class_name = k.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = k.class_name))) then continue; end if;
      if exists (select 1 from public.king_weeks o where o.id <> k.id and o.lesson_day = k.lesson_day and o.status = 'picked' and o.picked = sid) then continue; end if;
      got := sid; exit;
    end loop;
    if got is null then
      update public.king_weeks set status = 'none' where id = k.id and status = 'open';
      n_none := n_none + 1;
    else
      update public.king_weeks set status = 'picked', picked = got, picked_by = '자동', picked_at = p_now, auto = true where id = k.id and status = 'open';
      n_pick := n_pick + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'sat', sat, 'picked', n_pick, 'none', n_none);
end;
$$;
revoke all on function public.king_auto_report(timestamptz) from public, anon, authenticated;
grant execute on function public.king_auto_report(timestamptz) to service_role;

/* 5. 예약 — 월요일 10:00(KST) = 01:00(UTC) */
create extension if not exists pg_cron;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'king-auto') then perform cron.unschedule('king-auto'); end if;
end;
$$;
select cron.schedule('king-auto', '0 1 * * 1', $job$ select public.king_auto_report(now()); $job$);

/* 확인 — 숫자만 (1 = 됨) */
select 1 as no, '관리자 번호 칸' as what, (select count(*) from information_schema.columns where table_name = 'king_send_cfg' and column_name = 'admin_phones')::int as v
union all select 2, '관리자 번호 개수(원장이 넣은 수)', (select coalesce(array_length(admin_phones, 1), 0) from public.king_send_cfg where id = 1)
union all select 3, '받는 사람 admin 허용', (position('admin' in pg_get_constraintdef((select oid from pg_constraint where conname = 'king_sends_target_check'))) > 0)::int
union all select 4, '받는 사람 열쇠(번호마다 한 번)', (to_regclass('public.king_sends_week_target_rkey') is not null)::int
union all select 5, '자동 승인 함수', (to_regprocedure('public.king_auto_report(timestamptz)') is not null)::int
union all select 6, '예약 king-auto', (select count(*) from cron.job where jobname = 'king-auto')::int
union all select 7, '예약 king-send', (select count(*) from cron.job where jobname = 'king-send')::int
union all select 8, '승인 기다리는 보고서 줄(open · 모든 주)', (select count(*) from public.king_weeks where report and status = 'open')::int
order by 1;

notify pgrst, 'reload schema';
