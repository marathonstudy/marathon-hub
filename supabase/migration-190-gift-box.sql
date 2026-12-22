/* ============================================================
   migration-190 — 🎁 기프티콘 보관함 (20261222e · 189 다음 · 다시 실행해도 안전 · 지우는 문장 없음)
   · 비공개 저장소 king-gifts — 원본(orig/…) · 문자용 JPG 200KB 이하(mms/…) · 직원만 올리고 봄 · 학생에게는 문자 첨부로만
   · king_gifts — 번호 G-0001 부터(바뀌지 않음) · 상품 · 유효기간 · 바코드 뒤 4자리(같은 상품 · 기간 · 뒤 4자리면 「이미 있음」 · 전체 번호는 저장 안 함)
                  상태 wait(대기) · sending(보내는 중) · sent(발송됨) · fail(발송 실패 — 확인 필요) · soon(기간 임박 · 14일 안) · expired(기간 만료) · stop(사용 중지)
   · 코치룸 — king_gift_list · king_gift_check · king_gift_add · king_gift_hold · king_gift_memo (직원 누구나 같은 권한)
   · 서버(king-send · king-gift) — king_gift_take(유효기간 가장 짧은 대기 · 오늘 + 14일 이후만 · 먼저 잡기) · king_gift_done · king_gift_stat
                                   king_gift_resend_take / undo(같은 학생에게 1번 더) · king_gift_alert_claim(같은 알림 하루 한 번)
   · king_send_cfg.gift_mode — box(보관함 · 기본) / giftishow(기프티쇼 · 상품 코드는 그대로 둠)
   · king_send_plan — 줄마다 보관함 번호(gift_code) · 기프티콘 실패 이유(gift_err)
   · 예약 king-gift-daily — 매일 09:00(KST) 상태 바꾸기(임박 · 만료) + king-send 「daily」(부족 · 임박 알림)
   함수 king-send 다시 배포 · 새 함수 king-gift 배포(--no-verify-jwt · 코치룸 직원 로그인으로만)
   ============================================================ */

/* 1. 비공개 저장소 */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('king-gifts', 'king-gifts', false, 10485760, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'king_gifts_staff_select') then
    create policy king_gifts_staff_select on storage.objects for select to authenticated using (bucket_id = 'king-gifts' and public.is_staff());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'king_gifts_staff_insert') then
    create policy king_gifts_staff_insert on storage.objects for insert to authenticated with check (bucket_id = 'king-gifts' and public.is_staff());
  end if;
end;
$$;

/* 2. 보관함 */
create table if not exists public.king_gifts (
  id         bigserial primary key,
  code       text generated always as ('G-' || lpad(id::text, 4, '0')) stored,
  goods      text not null default '',
  expires    date,
  img_path   text not null default '',
  mms_path   text not null default '',
  img_kb     integer,
  mms_kb     integer,
  bar4       text not null default '' check (bar4 ~ '^[0-9]{0,4}$'),
  status     text not null default 'wait' check (status in ('wait', 'sending', 'sent', 'fail', 'soon', 'expired', 'stop')),
  week_id    bigint references public.king_weeks(id) on delete set null,
  student_id uuid,
  sent_at    timestamptz,
  to4        text not null default '' check (to4 ~ '^[0-9]{0,4}$'),
  error      text not null default '',
  resend_n   integer not null default 0,
  resend_at  timestamptz,
  up_by      text not null default '',
  up_at      timestamptz not null default now(),
  memo       text not null default ''
);
create unique index if not exists king_gifts_dup on public.king_gifts (bar4, goods, expires) where bar4 <> '';
create index if not exists king_gifts_wait on public.king_gifts (status, expires);
alter table public.king_gifts enable row level security;
revoke all on table public.king_gifts from public, anon, authenticated;

create table if not exists public.king_gift_alerts (
  day  date not null,
  hash text not null,
  at   timestamptz not null default now(),
  primary key (day, hash)
);
alter table public.king_gift_alerts enable row level security;
revoke all on table public.king_gift_alerts from public, anon, authenticated;

/* 오늘(KST) · 유효기간으로 정하는 상태 */
create or replace function public._king_gift_state(p_exp date)
returns text language sql stable set search_path = public as $$
  select case when p_exp is null then 'wait'
              when p_exp < (now() at time zone 'Asia/Seoul')::date then 'expired'
              when p_exp < (now() at time zone 'Asia/Seoul')::date + 14 then 'soon'
              else 'wait' end;
$$;
revoke all on function public._king_gift_state(date) from public, anon, authenticated;

/* 다음 주 필요 장수 — 가장 최근 보고서 주의 반 수 × 2 */
create or replace function public._king_gift_need()
returns integer language sql stable security definer set search_path = public as $$
  select 2 * coalesce((select count(distinct k.class_name)::int from public.king_weeks k
                        where k.report and k.kind in ('wrong', 'text') and k.lesson_day = (select max(lesson_day) from public.king_weeks where report)), 0);
$$;
revoke all on function public._king_gift_need() from public, anon, authenticated;

create or replace function public._king_gift_sum()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'wait', (select count(*) from public.king_gifts where status = 'wait'),
    'ready', (select count(*) from public.king_gifts where status = 'wait' and (expires is null or expires >= (now() at time zone 'Asia/Seoul')::date + 14)),
    'soon', (select count(*) from public.king_gifts where status = 'soon'),
    'month', (select count(*) from public.king_gifts where status = 'sent' and date_trunc('month', sent_at at time zone 'Asia/Seoul') = date_trunc('month', now() at time zone 'Asia/Seoul')),
    'need', public._king_gift_need());
$$;
revoke all on function public._king_gift_sum() from public, anon, authenticated;

/* 3. 코치룸 — 목록 · 요약(직원) */
create or replace function public.king_gift_list()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else jsonb_build_object(
    'sum', public._king_gift_sum(),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', g.id, 'code', g.code, 'goods', g.goods, 'expires', g.expires, 'status', g.status, 'img', g.img_path, 'mms', g.mms_path,
        'img_kb', g.img_kb, 'mms_kb', g.mms_kb, 'bar4', g.bar4, 'week', g.week_id, 'sent_at', g.sent_at, 'to4', g.to4, 'error', g.error,
        'resend_n', g.resend_n, 'resend_at', g.resend_at, 'up_by', g.up_by, 'up_at', g.up_at, 'memo', g.memo,
        'cls', k.class_name, 'kind', k.kind, 'name', s.name) order by g.id desc)
      from public.king_gifts g left join public.king_weeks k on k.id = g.week_id left join public.students s on s.id = g.student_id), '[]'::jsonb)) end;
$$;
revoke all on function public.king_gift_list() from public, anon;
grant execute on function public.king_gift_list() to authenticated;

/* 같은 바코드(뒤 4자리 + 상품 + 유효기간)가 있으면 그 번호 */
create or replace function public.king_gift_check(p_bar4 text, p_goods text, p_expires date)
returns text language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else
    (select g.code from public.king_gifts g where coalesce(p_bar4, '') <> '' and g.bar4 = p_bar4 and g.goods = btrim(coalesce(p_goods, '')) and g.expires is not distinct from p_expires limit 1) end;
$$;
revoke all on function public.king_gift_check(text, text, date) from public, anon;
grant execute on function public.king_gift_check(text, text, date) to authenticated;

create or replace function public.king_gift_add(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g text := left(btrim(coalesce(p ->> 'goods', '')), 80); e date; b text := coalesce(p ->> 'bar4', ''); ip text := coalesce(p ->> 'img_path', ''); mp text := coalesce(p ->> 'mms_path', '');
        c text; nid bigint;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'staff'); end if;
  if g = '' then return jsonb_build_object('ok', false, 'reason', 'goods'); end if;
  if coalesce(p ->> 'expires', '') !~ '^\d{4}-\d{2}-\d{2}$' then return jsonb_build_object('ok', false, 'reason', 'expires'); end if;
  e := (p ->> 'expires')::date;
  if b !~ '^[0-9]{4}$' then return jsonb_build_object('ok', false, 'reason', 'bar4'); end if;
  if ip !~ '^orig/[A-Za-z0-9_-]{8,60}\.(png|jpg|jpeg|webp)$' or mp !~ '^mms/[A-Za-z0-9_-]{8,60}\.jpg$' then return jsonb_build_object('ok', false, 'reason', 'path'); end if;
  select code into c from public.king_gifts where bar4 = b and goods = g and expires is not distinct from e limit 1;
  if c is not null then return jsonb_build_object('ok', false, 'reason', 'dup', 'code', c); end if;
  insert into public.king_gifts (goods, expires, img_path, mms_path, img_kb, mms_kb, bar4, status, up_by, memo)
  values (g, e, ip, mp, nullif(coalesce((p ->> 'img_kb')::int, 0), 0), nullif(coalesce((p ->> 'mms_kb')::int, 0), 0), b, public._king_gift_state(e),
          coalesce(nullif(left(btrim(coalesce(p ->> 'up_by', '')), 30), ''), nullif(btrim(public._staff_name()), ''), '직원'), left(coalesce(p ->> 'memo', ''), 200))
  returning id, code into nid, c;
  return jsonb_build_object('ok', true, 'id', nid, 'code', c);
exception when unique_violation then
  return jsonb_build_object('ok', false, 'reason', 'dup');
end;
$$;
revoke all on function public.king_gift_add(jsonb) from public, anon;
grant execute on function public.king_gift_add(jsonb) to authenticated;

/* 사용 중지 · 되살리기 — 보낸 것 · 보내는 중인 것은 못 바꿈 */
create or replace function public.king_gift_hold(p_id bigint, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'staff'); end if;
  if coalesce(p_on, false) then
    update public.king_gifts set status = 'stop' where id = p_id and status in ('wait', 'soon', 'expired', 'fail');
  else
    update public.king_gifts set status = public._king_gift_state(expires), error = '' where id = p_id and status in ('stop', 'fail');
  end if;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end;
$$;
revoke all on function public.king_gift_hold(bigint, boolean) from public, anon;
grant execute on function public.king_gift_hold(bigint, boolean) to authenticated;

create or replace function public.king_gift_memo(p_id bigint, p_text text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'staff'); end if;
  update public.king_gifts set memo = left(coalesce(p_text, ''), 200) where id = p_id;
  return jsonb_build_object('ok', found);
end;
$$;
revoke all on function public.king_gift_memo(bigint, text) from public, anon;
grant execute on function public.king_gift_memo(bigint, text) to authenticated;

/* 4. 서버 — 상태 바꾸기(매일) · 멈춘 「보내는 중」(1시간)은 「발송 실패 — 확인 필요」 */
create or replace function public.king_gift_refresh()
returns jsonb language plpgsql security definer set search_path = public as $$
declare a int; b int;
begin
  update public.king_gifts set status = public._king_gift_state(expires)
   where status in ('wait', 'soon', 'expired') and status <> public._king_gift_state(expires);
  get diagnostics a = row_count;
  update public.king_gifts set status = 'fail', error = '보내는 중 멈춤 — 학생이 받았는지 확인 필요'
   where status = 'sending' and coalesce(sent_at, up_at) < now() - interval '1 hour';
  get diagnostics b = row_count;
  return jsonb_build_object('ok', true, 'changed', a, 'stuck', b);
end;
$$;
revoke all on function public.king_gift_refresh() from public, anon, authenticated;
grant execute on function public.king_gift_refresh() to service_role;

/* 먼저 잡기 — 대기 중 유효기간이 가장 짧은 것(오늘 + 14일 이후) 1장 */
create or replace function public.king_gift_take(p_week bigint, p_student uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g public.king_gifts;
begin
  select * into g from public.king_gifts
   where status = 'wait' and (expires is null or expires >= (now() at time zone 'Asia/Seoul')::date + 14)
   order by expires nulls last, id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.king_gifts set status = 'sending', week_id = p_week, student_id = p_student, sent_at = now(), error = '' where id = g.id;
  return jsonb_build_object('id', g.id, 'code', g.code, 'goods', g.goods, 'expires', g.expires, 'mms_path', g.mms_path);
end;
$$;
revoke all on function public.king_gift_take(bigint, uuid) from public, anon, authenticated;
grant execute on function public.king_gift_take(bigint, uuid) to service_role;

/* 결과 — 성공: 발송됨 · 실패: 이유 남기고 다시 대기(받은 줄 · 학생 지움) */
create or replace function public.king_gift_done(p_id bigint, p_ok boolean, p_to4 text default '', p_error text default '')
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_ok, false) then
    update public.king_gifts set status = 'sent', sent_at = now(), to4 = case when coalesce(p_to4, '') ~ '^[0-9]{0,4}$' then coalesce(p_to4, '') else '' end, error = ''
     where id = p_id and status = 'sending';
  else
    update public.king_gifts set status = public._king_gift_state(expires), week_id = null, student_id = null, sent_at = null, to4 = '',
           error = left(coalesce(p_error, ''), 200) where id = p_id and status = 'sending';
  end if;
  return found;
end;
$$;
revoke all on function public.king_gift_done(bigint, boolean, text, text) from public, anon, authenticated;
grant execute on function public.king_gift_done(bigint, boolean, text, text) to service_role;

create or replace function public.king_gift_stat()
returns jsonb language sql stable security definer set search_path = public as $$ select public._king_gift_sum(); $$;
revoke all on function public.king_gift_stat() from public, anon, authenticated;
grant execute on function public.king_gift_stat() to service_role;

/* 다시 보내기 — 보낸 것만 · 같은 학생에게 1번 더(먼저 잡기) */
create or replace function public.king_gift_resend_take(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g public.king_gifts; k public.king_weeks; s public.students;
begin
  update public.king_gifts set resend_n = resend_n + 1, resend_at = now() where id = p_id and status = 'sent' and resend_n = 0 and student_id is not null
  returning * into g;
  if not found then return jsonb_build_object('ok', false, 'reason', 'state'); end if;
  select * into k from public.king_weeks where id = g.week_id;
  select * into s from public.students where id = g.student_id;
  return jsonb_build_object('ok', true, 'id', g.id, 'code', g.code, 'goods', g.goods, 'expires', g.expires, 'mms_path', g.mms_path,
                            'kind', k.kind, 'name', s.name, 'phone', s.student_phone);
end;
$$;
revoke all on function public.king_gift_resend_take(bigint) from public, anon, authenticated;
grant execute on function public.king_gift_resend_take(bigint) to service_role;

create or replace function public.king_gift_resend_undo(p_id bigint, p_error text default '')
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.king_gifts set resend_n = greatest(0, resend_n - 1), resend_at = null, error = left('다시 보내기 실패: ' || coalesce(p_error, ''), 200) where id = p_id;
  return found;
end;
$$;
revoke all on function public.king_gift_resend_undo(bigint, text) from public, anon, authenticated;
grant execute on function public.king_gift_resend_undo(bigint, text) to service_role;

create or replace function public.king_gift_alert_claim(p_day date, p_hash text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.king_gift_alerts (day, hash) values (p_day, left(coalesce(p_hash, ''), 200)) on conflict do nothing;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.king_gift_alert_claim(date, text) from public, anon, authenticated;
grant execute on function public.king_gift_alert_claim(date, text) to service_role;

/* 5. 기프티콘 방식 — box(보관함 · 기본) / giftishow */
alter table public.king_send_cfg add column if not exists gift_mode text not null default 'box';
alter table public.king_send_cfg drop constraint if exists king_send_cfg_gift_mode_check;
alter table public.king_send_cfg add constraint king_send_cfg_gift_mode_check check (gift_mode in ('box', 'giftishow'));

create or replace function public.king_send_cfg_get()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else (
    select jsonb_build_object('sms_auto', c.sms_auto, 'gift_auto', c.gift_auto, 'gift_goods', c.gift_goods, 'gift_price', c.gift_price,
                              'gift_stop', c.gift_stop, 'gift_mode', c.gift_mode, 'owner', public._real_teacher(), 'by', c.updated_by, 'at', c.updated_at,
                              'admin_n', coalesce(array_length(c.admin_phones, 1), 0),
                              'admin_phones', case when public._real_teacher() then to_jsonb(c.admin_phones) else '[]'::jsonb end)
      from public.king_send_cfg c where c.id = 1) end;
$$;
revoke all on function public.king_send_cfg_get() from public, anon;
grant execute on function public.king_send_cfg_get() to authenticated;

create or replace function public.king_send_cfg_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g text := left(btrim(coalesce(p ->> 'gift_goods', '')), 40); a text[]; x text; d text; m text := coalesce(p ->> 'gift_mode', '');
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if g <> '' and g !~ '^[A-Za-z0-9_-]+$' then return jsonb_build_object('ok', false, 'reason', 'goods'); end if;
  if m <> '' and m not in ('box', 'giftishow') then return jsonb_build_object('ok', false, 'reason', 'mode'); end if;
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
    gift_goods = case when p ? 'gift_goods' then g else gift_goods end,
    gift_price = case when p ? 'gift_price' then greatest(0, least(100000, coalesce((p ->> 'gift_price')::int, 0))) else gift_price end,
    gift_mode = coalesce(nullif(m, ''), gift_mode),
    admin_phones = coalesce(a, admin_phones),
    updated_by = coalesce(nullif(btrim(public._staff_name()), ''), '원장'), updated_at = now()
   where id = 1;
  return jsonb_build_object('ok', true) || public.king_send_cfg_get();
end;
$$;
revoke all on function public.king_send_cfg_set(jsonb) from public, anon;
grant execute on function public.king_send_cfg_set(jsonb) to authenticated;

/* 6. 발송 계획 — 189 + 보관함 번호(gift_code) · 기프티콘 실패 이유(gift_err) */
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
        'gift_err', coalesce((select x.error from public.king_sends x where x.week_id = k.id and x.target = 'gift' and x.rkey = ''), ''),
        'gift_code', coalesce((select g.code from public.king_gifts g where g.week_id = k.id and g.status = 'sent' order by g.id limit 1), ''),
        'sent', coalesce((select jsonb_object_agg(x.target, x.status) from public.king_sends x where x.week_id = k.id and x.rkey = ''), '{}'::jsonb))
      order by k.class_name, case k.kind when 'wrong' then 0 else 1 end)
      from public.king_weeks k join public.students s on s.id = k.picked
     where k.lesson_day = p_sat and k.report and k.status = 'picked' and not s.archived), '[]'::jsonb));
$$;
revoke all on function public.king_send_plan(date) from public, anon, authenticated;
grant execute on function public.king_send_plan(date) to service_role;

/* 7. 예약 — 매일 09:00(KST) = 00:00(UTC) */
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'king-gift-daily') then perform cron.unschedule('king-gift-daily'); end if;
end;
$$;
select cron.schedule('king-gift-daily', '0 0 * * *', $job$
  select public.king_gift_refresh();
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/king-send',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"daily"}'::jsonb,
    timeout_milliseconds := 60000
  );
$job$);

/* 확인 — 숫자만 (1 = 됨) */
select 1 as no, '비공개 저장소 king-gifts' as what, (select count(*) from storage.buckets where id = 'king-gifts' and not public)::int as v
union all select 2, '보관함 표', (to_regclass('public.king_gifts') is not null)::int
union all select 3, '같은 바코드 막기', (to_regclass('public.king_gifts_dup') is not null)::int
union all select 4, '보관함 장수(지금)', (select count(*) from public.king_gifts)::int
union all select 5, '기프티콘 방식 칸(기본 보관함)', (select count(*) from public.king_send_cfg where gift_mode = 'box')::int
union all select 6, '서버 함수(잡기 · 결과 · 다시 보내기)', (to_regprocedure('public.king_gift_take(bigint, uuid)') is not null and to_regprocedure('public.king_gift_resend_take(bigint)') is not null)::int
union all select 7, '예약 king-gift-daily', (select count(*) from cron.job where jobname = 'king-gift-daily')::int
union all select 8, '189 먼저(관리자 번호 칸)', (select count(*) from information_schema.columns where table_name = 'king_send_cfg' and column_name = 'admin_phones')::int
order by 1;

notify pgrst, 'reload schema';
