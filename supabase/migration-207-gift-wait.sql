-- ============================================================
--  migration-207-gift-wait.sql — 20261224f · 기프티콘 항상 켜짐 · 보관함(GS 상품권 이미지) 고정 · 「상품권 대기」 · 충전하면 이어서 보냄
--  (migration-206 뒤 · 함수 king-send 먼저 다시 배포 → 이 SQL · 두 번 실행해도 됨 · 학생 원본 · 보관함 이미지는 안 건드림)
--
--  1) 기프티콘은 항상 켜짐 · 방식은 보관함 고정 — king_send_cfg.gift_auto = true · gift_mode = 'box'(설정 저장도 이 값으로만)
--  2) 보낼 때 보관함에 이미지가 없으면 그 학생 기프티콘은 「상품권 대기」(king_sends.status = 'wait') — skip 으로 끝내지 않음
--     축하 문자 · 카드는 그대로 나감 · 그 순간 관리자 번호로 「상품권 이미지가 부족합니다. 충전해주세요. (대기 n명)」(같은 날 같은 글은 한 번)
--  3) 보관함에 이미지를 올리면(충전) 대기 학생에게 이어서 보냄 — 오래 기다린 순 · 코치룸이 올린 직후 king-send gift_fill
--     예약 king-send(5분마다)도 대기 학생 + 보낼 이미지가 있으면 부름(아침 9시 ~ 밤 10시 · 밤에 올리면 아침 9시)
--  4) 예전에 「보관함에 보낼 기프티콘 없음」으로 끝난 줄(최근 30일)은 상품권 대기로 되돌림 — 충전하면 받음
-- ============================================================

/* 1. 설정 — 항상 켜짐 · 보관함 */
update public.king_send_cfg set gift_auto = true, gift_mode = 'box' where id = 1 and (not gift_auto or gift_mode <> 'box');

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
  /* 20261224f — 기프티콘 자동 · 방식은 받지 않음(항상 켜짐 · 보관함) */
  update public.king_send_cfg set
    sms_auto = coalesce((p ->> 'sms_auto')::boolean, sms_auto),
    gift_auto = true, gift_mode = 'box',
    gift_goods = case when p ? 'gift_goods' then g else gift_goods end,
    gift_price = case when p ? 'gift_price' then greatest(0, least(100000, coalesce((p ->> 'gift_price')::int, 0))) else gift_price end,
    admin_phones = coalesce(a, admin_phones),
    updated_by = coalesce(nullif(btrim(public._staff_name()), ''), '원장'), updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true) || public.king_send_cfg_get();
end;
$$;
revoke all on function public.king_send_cfg_set(jsonb) from public, anon;
grant execute on function public.king_send_cfg_set(jsonb) to authenticated;

/* 2. 상품권 대기 — 보낸 기록 상태 'wait' */
alter table public.king_sends drop constraint if exists king_sends_status_check;
alter table public.king_sends add constraint king_sends_status_check check (status in ('pending', 'ok', 'fail', 'skip', 'wait'));

create or replace function public.king_send_done(p_week bigint, p_target text, p_status text, p_error text default '', p_last4 text default '', p_coupon4 text default '')
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.king_sends set status = case when p_status in ('ok', 'fail', 'skip') then p_status when p_status = 'wait' and p_target = 'gift' then 'wait' else 'fail' end,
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

/* 대기 시작 시각 — 상태가 바뀌어도(보내는 중 → 다시 대기) 처음 기다리기 시작한 때로 줄 세움 */
alter table public.king_sends add column if not exists wait_at timestamptz;
create or replace function public._king_send_wait_trg()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.target = 'gift' and new.status = 'wait' and new.wait_at is null then new.wait_at := coalesce(old.wait_at, now()); end if;
  if new.target = 'gift' and new.status in ('ok', 'fail', 'skip') then new.wait_at := null; end if;
  return new;
end;
$$;
drop trigger if exists king_sends_wait on public.king_sends;
create trigger king_sends_wait before insert or update of status on public.king_sends for each row execute function public._king_send_wait_trg();

/* 보낼 수 있는 보관함 장수(오늘 + 14일 이후) */
create or replace function public._king_gift_ready()
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from public.king_gifts where status = 'wait' and (expires is null or expires >= (now() at time zone 'Asia/Seoul')::date + 14);
$$;
revoke all on function public._king_gift_ready() from public, anon, authenticated;

/* 상품권 대기 학생 수 */
create or replace function public._king_gift_waiting()
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from public.king_sends x join public.king_weeks k on k.id = x.week_id
   where x.target = 'gift' and x.rkey = '' and x.status = 'wait' and k.status = 'picked';
$$;
revoke all on function public._king_gift_waiting() from public, anon, authenticated;

/* 요약 — 190 + waiting(상품권 대기 학생) · alert_today(오늘 부족 알림 보냄) */
create or replace function public._king_gift_sum()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'wait', (select count(*) from public.king_gifts where status = 'wait'),
    'ready', public._king_gift_ready(),
    'soon', (select count(*) from public.king_gifts where status = 'soon'),
    'month', (select count(*) from public.king_gifts where status = 'sent' and date_trunc('month', sent_at at time zone 'Asia/Seoul') = date_trunc('month', now() at time zone 'Asia/Seoul')),
    'need', public._king_gift_need(),
    'waiting', public._king_gift_waiting(),
    'alert_today', exists (select 1 from public.king_gift_alerts a where a.day = (now() at time zone 'Asia/Seoul')::date and a.hash like '%상품권 이미지가 부족%'));
$$;
revoke all on function public._king_gift_sum() from public, anon, authenticated;

/* 서버(king-send) — 상품권 대기 학생(오래 기다린 순) */
create or replace function public.king_gift_wait_list()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', k.id, 'class', k.class_name, 'kind', k.kind, 'lesson', k.lesson_day, 'sid', k.picked, 'name', s.name,
      'student_phone', s.student_phone, 'wait_at', coalesce(x.wait_at, x.at)) order by coalesce(x.wait_at, x.at), k.id), '[]'::jsonb)
    from public.king_sends x join public.king_weeks k on k.id = x.week_id join public.students s on s.id = k.picked
   where x.target = 'gift' and x.rkey = '' and x.status = 'wait' and k.status = 'picked' and not s.archived;
$$;
revoke all on function public.king_gift_wait_list() from public, anon, authenticated;
grant execute on function public.king_gift_wait_list() to service_role;

/* 서버 — 대기 줄 잡기(두 번 안 보냄) */
create or replace function public.king_gift_wait_claim(p_week bigint)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.king_sends set status = 'pending', at = now() where week_id = p_week and target = 'gift' and rkey = '' and status = 'wait';
  return found;
end;
$$;
revoke all on function public.king_gift_wait_claim(bigint) from public, anon, authenticated;
grant execute on function public.king_gift_wait_claim(bigint) to service_role;

/* 예약이 부를지 — 206 할 일 + 상품권 대기 학생과 보낼 이미지가 있고 아침 9시 ~ 밤 10시 */
create or replace function public._king_gift_fill_due(p_now timestamptz default now())
returns boolean language sql stable security definer set search_path = public as $$
  select extract(hour from (p_now at time zone 'Asia/Seoul'))::int between 9 and 21
     and public._king_gift_waiting() > 0 and public._king_gift_ready() > 0;
$$;
revoke all on function public._king_gift_fill_due(timestamptz) from public, anon, authenticated;
grant execute on function public._king_gift_fill_due(timestamptz) to service_role;

create or replace function public.king_flow_any(p_now timestamptz default now())
returns boolean language sql stable security definer set search_path = public as $$
  select jsonb_array_length(public.king_flow_due(p_now)) > 0 or public._king_gift_fill_due(p_now);
$$;
revoke all on function public.king_flow_any(timestamptz) from public, anon, authenticated;

/* 3. 예전 「보관함에 보낼 기프티콘 없음」(최근 30일 · 승인 그대로인 줄) → 상품권 대기 */
update public.king_sends x set status = 'wait', error = '상품권 이미지 부족 — 충전하면 자동 발송', wait_at = coalesce(x.wait_at, x.at)
  from public.king_weeks k
 where k.id = x.week_id and x.target = 'gift' and x.rkey = '' and x.status = 'skip' and x.error = '보관함에 보낼 기프티콘 없음'
   and k.status = 'picked' and x.at > now() - interval '30 days';

/* 확인 */
select 1 as n, '기프티콘 항상 켜짐 · 보관함' as what, (select (gift_auto and gift_mode = 'box')::text from public.king_send_cfg where id = 1) as ok
union all select 2, '상태 wait 허용', (position('wait' in pg_get_constraintdef((select oid from pg_constraint where conname = 'king_sends_status_check'))) > 0)::text
union all select 3, '대기 줄 함수', (to_regprocedure('public.king_gift_wait_list()') is not null and to_regprocedure('public.king_gift_wait_claim(bigint)') is not null)::text
union all select 4, '예약이 대기도 봄', (position('_king_gift_fill_due' in pg_get_functiondef('public.king_flow_any(timestamptz)'::regprocedure)) > 0)::text
union all select 5, '상품권 대기 학생 수', public._king_gift_waiting()::text
union all select 6, '보낼 수 있는 보관함 장수', public._king_gift_ready()::text
order by 1;
