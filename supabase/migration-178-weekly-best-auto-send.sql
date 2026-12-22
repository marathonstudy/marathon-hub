/* ============================================================
   migration-178 — 이번 주 우수자 축하 문자 · 기프티콘 자동 발송 (20261219e · 177 다음 · 다시 실행해도 안전)
   · king_send_cfg — 원장 전용 스위치 「축하 문자 자동」 · 「기프티콘 자동」(둘 다 기본 꺼짐) · 기프티콘 상품 코드 · 금액(기본값 없음 = 꺼짐)
   · king_weeks.hold — 코치룸 [보류](반 · 그 주) · 월요일 12:00 전에 누르면 그 반은 자동으로 안 나감
   · king_sends — 줄마다 받는 사람(student · parent1 · parent2 · gift · test · alert) 한 번만(먼저 「보내는 중」으로 잡고 보냄 → 두 번 안 나감)
                  번호는 저장하지 않음 · 쿠폰 번호는 뒤 4자리만
   · king_send_plan — 함수 king-send 만(서버) · 승인된 줄 · 번호 · 카드 · 외부용 이유 · 원장 시험 번호
   · 예약 king-send — 월요일 11:00 ~ 14:50(KST) 10분마다 · 11시대 = 원장 시험 번호로 반마다 1통 · 12시부터 = 보류 없으면 수상자 전원
   함수 king-send 새로 배포(--no-verify-jwt · 예약 키로만 받음)
   ============================================================ */

/* 1. 원장 전용 스위치 */
create table if not exists public.king_send_cfg (
  id          int primary key default 1 check (id = 1),
  sms_auto    boolean not null default false,
  gift_auto   boolean not null default false,
  gift_goods  text not null default '',
  gift_price  integer not null default 0,
  gift_stop   date,                                  -- 잔액 부족 — 그 주 기프티콘 멈춤
  updated_by  text not null default '',
  updated_at  timestamptz not null default now()
);
insert into public.king_send_cfg (id) values (1) on conflict (id) do nothing;
alter table public.king_send_cfg enable row level security;
revoke all on table public.king_send_cfg from public, anon, authenticated;

create or replace function public.king_send_cfg_get()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else (
    select jsonb_build_object('sms_auto', c.sms_auto, 'gift_auto', c.gift_auto, 'gift_goods', c.gift_goods, 'gift_price', c.gift_price,
                              'gift_stop', c.gift_stop, 'owner', public._real_teacher(), 'by', c.updated_by, 'at', c.updated_at)
      from public.king_send_cfg c where c.id = 1) end;
$$;
revoke all on function public.king_send_cfg_get() from public, anon;
grant execute on function public.king_send_cfg_get() to authenticated;

create or replace function public.king_send_cfg_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g text := left(btrim(coalesce(p ->> 'gift_goods', '')), 40);
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if g <> '' and g !~ '^[A-Za-z0-9_-]+$' then return jsonb_build_object('ok', false, 'reason', 'goods'); end if;
  update public.king_send_cfg set
    sms_auto = coalesce((p ->> 'sms_auto')::boolean, sms_auto),
    gift_auto = coalesce((p ->> 'gift_auto')::boolean, gift_auto),
    gift_goods = g,
    gift_price = greatest(0, least(100000, coalesce((p ->> 'gift_price')::int, 0))),
    updated_by = coalesce(nullif(btrim(public._staff_name()), ''), '원장'), updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true) || public.king_send_cfg_get();
end;
$$;
revoke all on function public.king_send_cfg_set(jsonb) from public, anon;
grant execute on function public.king_send_cfg_set(jsonb) to authenticated;

/* 2. [보류] — 반 · 그 주 */
alter table public.king_weeks add column if not exists hold boolean not null default false;
alter table public.king_weeks add column if not exists hold_by text not null default '';
alter table public.king_weeks add column if not exists hold_at timestamptz;

create or replace function public.king_hold(p_class text, p_sat date, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  update public.king_weeks set hold = coalesce(p_on, false),
         hold_by = case when coalesce(p_on, false) then coalesce(nullif(btrim(public._staff_name()), ''), '직원') else '' end,
         hold_at = case when coalesce(p_on, false) then now() end
   where class_name = p_class and lesson_day = p_sat and report;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0, 'n', n);
end;
$$;
revoke all on function public.king_hold(text, date, boolean) from public, anon;
grant execute on function public.king_hold(text, date, boolean) to authenticated;

/* 3. 보낸 기록 — 줄 · 받는 사람마다 한 번 */
create table if not exists public.king_sends (
  id       bigserial primary key,
  week_id  bigint not null references public.king_weeks(id) on delete cascade,
  target   text not null check (target in ('student', 'parent1', 'parent2', 'gift', 'test', 'alert')),
  status   text not null default 'pending' check (status in ('pending', 'ok', 'fail', 'skip')),
  error    text not null default '',
  last4    text not null default '' check (last4 ~ '^[0-9]{0,4}$'),
  coupon4  text not null default '' check (coupon4 ~ '^[0-9A-Za-z]{0,4}$'),
  at       timestamptz not null default now(),
  unique (week_id, target)
);
alter table public.king_sends enable row level security;
revoke all on table public.king_sends from public, anon, authenticated;

/* 먼저 잡기 — 이미 있으면 false(두 번 안 보냄) */
create or replace function public.king_send_claim(p_week bigint, p_target text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.king_sends (week_id, target) values (p_week, p_target) on conflict do nothing;   -- 189 뒤 다시 실행해도 되게(열쇠가 week_id · target · rkey 로 바뀜)
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.king_send_claim(bigint, text) from public, anon, authenticated;
grant execute on function public.king_send_claim(bigint, text) to service_role;

/* 결과 — 축하 문자가 나가면 그 줄 sms_n · sms_at(수동 [축하 문자 보내기] · 외부용 이유 고치기가 막힘) · 시험이면 sms_test_at */
create or replace function public.king_send_done(p_week bigint, p_target text, p_status text, p_error text default '', p_last4 text default '', p_coupon4 text default '')
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.king_sends set status = case when p_status in ('ok', 'fail', 'skip') then p_status else 'fail' end,
         error = left(coalesce(p_error, ''), 200),
         last4 = case when coalesce(p_last4, '') ~ '^[0-9]{0,4}$' then coalesce(p_last4, '') else '' end,
         coupon4 = case when coalesce(p_coupon4, '') ~ '^[0-9A-Za-z]{0,4}$' then coalesce(p_coupon4, '') else '' end, at = now()
   where week_id = p_week and target = p_target;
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

/* 잔액 부족 — 그 주 기프티콘 전체 멈춤 */
create or replace function public.king_gift_stop(p_sat date)
returns boolean language sql security definer set search_path = public as $$
  update public.king_send_cfg set gift_stop = p_sat where id = 1;
  select true;
$$;
revoke all on function public.king_gift_stop(date) from public, anon, authenticated;
grant execute on function public.king_gift_stop(date) to service_role;

/* 4. 발송 계획 — 서버(king-send)만 · 승인된 줄(이번 주 없음 · 승인 안 된 줄은 없음) */
create or replace function public.king_send_plan(p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cfg', (select to_jsonb(c) - 'updated_by' - 'updated_at' from public.king_send_cfg c where c.id = 1),
    'owner_phone', coalesce((select k.phone from public.kakao_test_phones k join public.staff s on s.email = k.email
                              where s.role = 'teacher' and s.active and s.approval = 'approved' and public._phone_ok(k.phone)
                              order by k.updated_at desc limit 1), ''),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', k.id, 'class', k.class_name, 'kind', k.kind, 'lesson', k.lesson_day, 'to', k.period_to, 'hold', k.hold,
        'sid', k.picked, 'name', s.name, 'student_phone', s.student_phone, 'parent_phone', s.parent_phone, 'parent_phone2', s.parent_phone2,
        'card_png', case when k.card_sid = k.picked then k.card_png end, 'card_jpg', case when k.card_sid = k.picked then k.card_jpg end,
        'ext', coalesce(nullif(k.ext ->> k.picked::text, ''),
                        (select c ->> 'ext' from jsonb_array_elements(k.candidates || k.spares) c where c ->> 'sid' = k.picked::text limit 1), ''),
        'sent', coalesce((select jsonb_object_agg(x.target, x.status) from public.king_sends x where x.week_id = k.id), '{}'::jsonb))
      order by k.class_name, case k.kind when 'wrong' then 0 else 1 end)
      from public.king_weeks k join public.students s on s.id = k.picked
     where k.lesson_day = p_sat and k.report and k.status = 'picked' and not s.archived), '[]'::jsonb));
$$;
revoke all on function public.king_send_plan(date) from public, anon, authenticated;
grant execute on function public.king_send_plan(date) to service_role;

/* 5. 코치룸 — 보낸 기록(번호 없이 · 쿠폰 뒤 4자리) */
create or replace function public.king_send_list(p_days integer default 21)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(jsonb_build_object('week', x.week_id, 'target', x.target, 'status', x.status, 'error', x.error, 'coupon4', x.coupon4, 'at', x.at) order by x.week_id, x.target)
      from public.king_sends x join public.king_weeks k on k.id = x.week_id
     where k.lesson_day >= (now() at time zone 'Asia/Seoul')::date - greatest(1, least(p_days, 120))), '[]'::jsonb) end;
$$;
revoke all on function public.king_send_list(integer) from public, anon;
grant execute on function public.king_send_list(integer) to authenticated;

/* 6. 예약 — 월요일 11:00 ~ 14:50(KST) = 02:00 ~ 05:50(UTC) 10분마다 */
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'king-send') then perform cron.unschedule('king-send'); end if;
end;
$$;
select cron.schedule('king-send', '*/10 2-5 * * 1', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/king-send',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 150000
  );
$job$);

/* 확인 — 모두 true */
select '1 원장 스위치(기본 꺼짐)' as what, (select not sms_auto and not gift_auto and gift_goods = '' from public.king_send_cfg where id = 1)::text as ok
union all select '2 보류', (exists (select 1 from information_schema.columns where table_name = 'king_weeks' and column_name = 'hold'))::text
union all select '3 보낸 기록(한 번만)', (to_regclass('public.king_sends') is not null and to_regprocedure('public.king_send_claim(bigint, text)') is not null)::text
union all select '4 발송 계획(서버만)', (to_regprocedure('public.king_send_plan(date)') is not null)::text
union all select '5 예약 king-send', exists (select 1 from cron.job where jobname = 'king-send')::text
union all select '6 177 먼저', (to_regprocedure('public.king_card_set(bigint, uuid, text, text)') is not null)::text;

notify pgrst, 'reload schema';
