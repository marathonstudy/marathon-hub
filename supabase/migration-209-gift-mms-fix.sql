/* ============================================================
   migration-209 — 기프티콘 문자용 이미지 다시 만들기 · 이미지 문제는 「상품권 대기」 · 실패한 칸 다시 보내기 (20261224h · 208 다음 · 다시 실행해도 안전)
   현상: 12/19 주 [발송하기] — 축하 문자는 됨 · 기프티콘 6건 모두 「기프티콘 이미지를 읽지 못함」 · 보관함 18장은 그대로(소모 안 됨)
   원인 쪽: 문자용 mms/ 이미지는 200KB 이하로만 맞추고 가로 · 세로 픽셀은 원본 그대로(휴대폰 화면 캡처 = 세로 2000px 넘음)
            수상 카드(1080 × 1350 안)는 같은 길로 성공 · king-send cardImageId 가 실패 이유를 버려 무엇이 막혔는지 안 남음
   바꿈:
   ① king_gifts 칸 — mms_v(2 = 새 규칙으로 만든 문자용 이미지) · mms_w · mms_h · mms_try(다시 만들기 시도 수)
   ② 보낼 이미지 — mms_v 2 인 것만(king_gift_take · _king_gift_ready) · 예전 18장은 코치룸 보관함이 열려 있을 때 원본(orig/)으로 다시 만듦(원본은 그대로 · 새 경로 mms2/)
      king_gift_mms_due(직원) — 다시 만들 것 · king_gift_mms_set(직원) — 새 이미지 경로 · 크기 기록
   ③ 이미지 문제로 못 보냄(king_gift_bad · 함수 king-send 만) — 그 장은 「다시 만들기」로 돌림 · 학생은 「상품권 대기」(다시 만들면 자동으로 이어서)
   ④ 실패한 칸 다시 보내기(king_gift_retry · 함수 king-send 만 · 원장 확인 뒤) — gift fail → 상품권 대기 · 그 주에 이미 보낸(보내는 중) 기프티콘이 있으면 안 함(두 번 안 나감)
   ⑤ 요약 — fix(다시 만들 장 수)
   함수 king-send 먼저 다시 배포 → SQL
   ============================================================ */

/* ---------- ① 칸 ---------- */
alter table public.king_gifts add column if not exists mms_v smallint not null default 0;
alter table public.king_gifts add column if not exists mms_w integer;
alter table public.king_gifts add column if not exists mms_h integer;
alter table public.king_gifts add column if not exists mms_try smallint not null default 0;

/* ---------- ② 보낼 이미지 — 새 규칙으로 만든 것만 ---------- */
create or replace function public.king_gift_take(p_week bigint, p_student uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g public.king_gifts;
begin
  select * into g from public.king_gifts
   where status = 'wait' and mms_v >= 2 and (expires is null or expires >= (now() at time zone 'Asia/Seoul')::date + 14)
   order by expires nulls last, id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.king_gifts set status = 'sending', week_id = p_week, student_id = p_student, sent_at = now(), error = '' where id = g.id;
  return jsonb_build_object('id', g.id, 'code', g.code, 'goods', g.goods, 'expires', g.expires, 'mms_path', g.mms_path);
end;
$$;
revoke all on function public.king_gift_take(bigint, uuid) from public, anon, authenticated;
grant execute on function public.king_gift_take(bigint, uuid) to service_role;

create or replace function public._king_gift_ready()
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from public.king_gifts where status = 'wait' and mms_v >= 2 and (expires is null or expires >= (now() at time zone 'Asia/Seoul')::date + 14);
$$;
revoke all on function public._king_gift_ready() from public, anon, authenticated;

/* 다시 만들 것(직원) — 대기 · 기간 임박 · 3번까지 */
create or replace function public.king_gift_mms_due()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'code', g.code, 'img', g.img_path) order by g.id)
    from public.king_gifts g where g.status in ('wait', 'soon') and g.mms_v < 2 and g.mms_try < 3 and g.img_path <> ''), '[]'::jsonb) end;
$$;
revoke all on function public.king_gift_mms_due() from public, anon;
grant execute on function public.king_gift_mms_due() to authenticated;

/* 새 문자용 이미지 기록(직원) — 원본은 그대로 · 경로 mms/ 또는 mms2/ · 200KB · 가로 1000 · 세로 1440 안 */
create or replace function public.king_gift_mms_set(p_id bigint, p_path text, p_kb integer, p_w integer, p_h integer)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'staff'); end if;
  if coalesce(p_path, '') !~ '^mms2?/[A-Za-z0-9_-]{8,80}\.jpg$' then return jsonb_build_object('ok', false, 'reason', 'path'); end if;
  if coalesce(p_kb, 0) < 1 or p_kb > 195 or coalesce(p_w, 0) < 1 or p_w > 1000 or coalesce(p_h, 0) < 1 or p_h > 1440 then
    update public.king_gifts set mms_try = mms_try + 1 where id = p_id;
    return jsonb_build_object('ok', false, 'reason', 'size');
  end if;
  update public.king_gifts set mms_path = p_path, mms_kb = p_kb, mms_w = p_w, mms_h = p_h, mms_v = 2, mms_try = mms_try + 1,
         error = case when error like '이미지%' or error like '%이미지%' then '' else error end
   where id = p_id and status in ('wait', 'soon', 'expired', 'stop');
  return jsonb_build_object('ok', found);
end;
$$;
revoke all on function public.king_gift_mms_set(bigint, text, integer, integer, integer) from public, anon;
grant execute on function public.king_gift_mms_set(bigint, text, integer, integer, integer) to authenticated;

/* ---------- ③ 이미지 문제로 못 보냄(함수 king-send 만) — 그 장은 다시 만들기로 · 받은 줄 · 학생 지움 ---------- */
create or replace function public.king_gift_bad(p_id bigint, p_error text default '')
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.king_gifts set status = public._king_gift_state(expires), week_id = null, student_id = null, sent_at = null, to4 = '',
         mms_v = 0, error = left('이미지 문제 — ' || coalesce(p_error, ''), 200)
   where id = p_id and status = 'sending';
  return found;
end;
$$;
revoke all on function public.king_gift_bad(bigint, text) from public, anon, authenticated;
grant execute on function public.king_gift_bad(bigint, text) to service_role;

/* ---------- ④ 실패한 칸 다시 보내기(함수 king-send 만 · 원장 확인은 함수가 king_ch_can_test 로) ---------- */
create or replace function public.king_gift_retry(p_week bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if exists (select 1 from public.king_gifts where week_id = p_week and status in ('sent', 'sending')) then
    return jsonb_build_object('ok', false, 'reason', 'sent');
  end if;
  update public.king_sends set status = 'wait', error = '이미지 문제로 다시 보냄 — 상품권 대기'
   where week_id = p_week and target = 'gift' and rkey = '' and status = 'fail';
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0, 'reason', case when n > 0 then '' else 'state' end);
end;
$$;
revoke all on function public.king_gift_retry(bigint) from public, anon, authenticated;
grant execute on function public.king_gift_retry(bigint) to service_role;

/* 시험(함수 king-send 만 · 원장 확인 뒤) — 솔라피 업로드만 · 원장 시험 번호로 1통 — 한 장 고르기(소모하지 않음 · 바꾸지 않음)
   p_new true: 새 규칙(mms_v 2) 대기 장 · false: 예전 문자용 이미지(mms_v 0) 장 */
create or replace function public.king_gift_probe_pick(p_new boolean default true)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('id', g.id, 'code', g.code, 'goods', g.goods, 'expires', g.expires, 'mms_path', g.mms_path, 'mms_v', g.mms_v, 'mms_kb', g.mms_kb, 'mms_w', g.mms_w, 'mms_h', g.mms_h)
    from public.king_gifts g where g.status in ('wait', 'soon') and g.mms_path <> '' and (case when coalesce(p_new, true) then g.mms_v >= 2 else g.mms_v < 2 end)
    order by g.expires nulls last, g.id limit 1), 'null'::jsonb);
$$;
revoke all on function public.king_gift_probe_pick(boolean) from public, anon, authenticated;
grant execute on function public.king_gift_probe_pick(boolean) to service_role;

/* ---------- ⑤ 요약 — fix ---------- */
create or replace function public._king_gift_sum()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'wait', (select count(*) from public.king_gifts where status = 'wait'),
    'ready', public._king_gift_ready(),
    'fix', (select count(*) from public.king_gifts where status in ('wait', 'soon') and mms_v < 2),
    'soon', (select count(*) from public.king_gifts where status = 'soon'),
    'month', (select count(*) from public.king_gifts where status = 'sent' and date_trunc('month', sent_at at time zone 'Asia/Seoul') = date_trunc('month', now() at time zone 'Asia/Seoul')),
    'need', public._king_gift_need(),
    'waiting', public._king_gift_waiting(),
    'alert_today', exists (select 1 from public.king_gift_alerts a where a.day = (now() at time zone 'Asia/Seoul')::date and a.hash like '%상품권 이미지가 부족%'));
$$;
revoke all on function public._king_gift_sum() from public, anon, authenticated;

/* ---------- 확인 (숫자만) ---------- */
select 1 as no, 'king_gifts 새 칸 4개' as what, (select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'king_gifts' and column_name in ('mms_v', 'mms_w', 'mms_h', 'mms_try')) as v
union all select 2, '다시 만들 장(대기 · 임박)', (select count(*)::int from public.king_gifts where status in ('wait', 'soon') and mms_v < 2)
union all select 3, '12/19 주 기프티콘 실패 칸', (select count(*)::int from public.king_sends x join public.king_weeks k on k.id = x.week_id where x.target = 'gift' and x.rkey = '' and x.status = 'fail' and k.lesson_day between date '2026-12-14' and date '2026-12-19')
union all select 4, '그 가운데 이미 기프티콘을 받은 칸(다시 보내지 않음)', (select count(*)::int from public.king_sends x join public.king_weeks k on k.id = x.week_id where x.target = 'gift' and x.rkey = '' and x.status = 'fail' and k.lesson_day between date '2026-12-14' and date '2026-12-19' and exists (select 1 from public.king_gifts g where g.week_id = x.week_id and g.status in ('sent', 'sending')));

notify pgrst, 'reload schema';
