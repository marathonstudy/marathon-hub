/* ============================================================
   migration-198 — PDF 쪽 만들기 멈춤 고침 (20261222m · 197 다음 · 다시 실행해도 안전)
   현상: 12/14 ~ 18 PDF 149개 중 23개만 쪽 그림 · 원장 [PDF 쪽 만들고 다시 판정]을 눌러도 몇 장만 하고 끝남
   원인: ① 코치룸을 열면 45초 뒤 자동으로 최근 PDF 20개를 그리는데(같은 창 · 한 번에 하나), 그동안 원장 버튼을 누르면 「이미 하는 중」이라 바로 끝남으로 돌아옴
         ② 고를 때마다 시도 수(pg_tries)를 올려서, 창이 닫혀 끊긴 PDF 도 「실패 1번」이 됨 → 3번이면 다시 안 고름(실패 이유도 없음)
   고침: ① 쪽 만드는 중 표시(pg_lock · 가져간 시각 · 3분 지나면 끊긴 것으로 보고 다시) · 끝나면 지움
         ② 원장 버튼(p_force) — 하루 한 번 · 21일 · 개수 · 시도 수 제한 없이 그 주 쪽 그림 없는 PDF 를 끝까지(누른 뒤 한 번씩) · 끊겨도 다음에 누르면 이어서
         ③ 실패 이유(pg_err · 받기 · 열기 · 저장 · 시간 초과 · 쪽 없음) · 끊긴 것은 시도 수로 세지 않음(끝낼 때 올림)
         ④ 진행 상황 sub_pdf_stat(그 주 · 전체 · 끝 · 남음 · 하는 중 · 실패 · 이유별)
   화면: 캐시 20261222m (assets/sub-view.js · admin/kings.js · admin/online-final.js) · 함수 다시 배포 없음
   ============================================================ */

alter table public.sub_files add column if not exists pg_lock timestamptz;
alter table public.sub_files add column if not exists pg_err text not null default '';
alter table public.sub_files add column if not exists pg_try_at timestamptz;

/* 고르기 — 직원 · 쪽 그림 없는 PDF
   보통(자동 · p_force 아님): 예전처럼 최근 21일 · 오늘 안 해 본 것 · 실패 3번 미만 · 다른 창이 3분 안에 가져간 것은 건너뜀
   원장 버튼(p_force): 그 기간 쪽 그림 없는 PDF 모두(실패했던 것 포함) · p_since(누른 시각) 뒤에 이미 해 본 것은 건너뜀(한 번 누르면 한 번씩) · 3분 안에 가져간 것은 건너뜀
   시도 수는 여기서 올리지 않음(끊긴 것은 실패가 아님) — sub_pdf_end 가 결과와 함께 올림 */
create or replace function public.sub_pdf_take(p_limit integer default 1, p_from date default null, p_to date default null,
                                               p_force boolean default false, p_since timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; lim int := least(greatest(coalesce(p_limit, 1), 1), 10); out jsonb;
        fz boolean := coalesce(p_force, false) and p_from is not null; since timestamptz := coalesce(p_since, now());
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  with pick as (
    select f.id from public.sub_files f
     where f.kind = 'pdf'
       and (f.pg_lock is null or f.pg_lock < now() - interval '3 minutes')
       and case when fz then f.pg_state <> 'ok' and f.sub_day between p_from and coalesce(p_to, p_from + 6)
                             and (f.pg_try_at is null or f.pg_try_at < since)
                when p_from is not null then f.pg_state = '' and f.pg_tries < 3 and f.sub_day between p_from and coalesce(p_to, p_from + 6)
                             and (f.pg_try_at is null or f.pg_try_at < since)
                else f.pg_state = '' and f.pg_tries < 3 and f.sub_day >= t - 21 and f.pg_day is distinct from t end
     order by f.sub_day desc nulls last, f.id desc
     limit lim
     for update skip locked
  ), mark as (
    update public.sub_files f set pg_lock = now(), pg_day = t, pg_try_at = now() from pick where f.id = pick.id
    returning f.id, f.page
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'page', page) order by id desc), '[]'::jsonb) into out from mark;
  return out;
end;
$$;
revoke all on function public.sub_pdf_take(integer, date, date, boolean, timestamptz) from public, anon;
grant execute on function public.sub_pdf_take(integer, date, date, boolean, timestamptz) to authenticated;

/* 195 고르기도 같은 규칙으로(예전 화면이 열려 있어도 끊긴 PDF 를 실패로 세지 않게) */
create or replace function public.sub_pdf_batch(p_limit integer default 5, p_from date default null, p_to date default null)
returns jsonb language sql security definer set search_path = public as $$
  select public.sub_pdf_take(p_limit, p_from, p_to, false, null);
$$;
revoke all on function public.sub_pdf_batch(integer, date, date) from public, anon;
grant execute on function public.sub_pdf_batch(integer, date, date) to authenticated;

/* 끝 — 직원 · 됨: 쪽 수 요약 / 실패: 이유 · 시도 수 +1(3번이면 fail — 원장 버튼은 그래도 다시 고름) · 가져감 표시 지움 */
create or replace function public.sub_pdf_end(p_id bigint, p_ok boolean, p_sum jsonb, p_err text)
returns boolean language plpgsql security definer set search_path = public as $$
declare s jsonb := '{}'::jsonb; k text; e text := left(regexp_replace(coalesce(p_err, ''), '[^a-z_0-9]', '', 'g'), 20);
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  foreach k in array array['pages', 'kept', 'print', 'empty', 'big', 'ms'] loop
    if coalesce(p_sum ->> k, '') ~ '^\d{1,7}$' then s := s || jsonb_build_object(k, (p_sum ->> k)::int); end if;
  end loop;
  if p_ok then
    update public.sub_files set pg_state = 'ok', pg_n = s, pg_err = '', pg_lock = null, pg_tries = pg_tries + 1 where id = p_id and kind = 'pdf';
  else
    update public.sub_files set pg_tries = pg_tries + 1, pg_state = case when pg_tries + 1 >= 3 then 'fail' else '' end,
           pg_err = case when e = '' then 'unknown' else e end, pg_lock = null, pg_n = case when s = '{}'::jsonb then pg_n else s end
     where id = p_id and kind = 'pdf';
  end if;
  return found;
end;
$$;
revoke all on function public.sub_pdf_end(bigint, boolean, jsonb, text) from public, anon;
grant execute on function public.sub_pdf_end(bigint, boolean, jsonb, text) to authenticated;

/* 195 끝내기(예전 화면) — 같은 규칙 · 이유 없음 */
create or replace function public.sub_pdf_done(p_id bigint, p_ok boolean, p_sum jsonb default null)
returns boolean language sql security definer set search_path = public as $$
  select public.sub_pdf_end(p_id, p_ok, p_sum, case when p_ok then '' else 'unknown' end);
$$;
revoke all on function public.sub_pdf_done(bigint, boolean, jsonb) from public, anon;
grant execute on function public.sub_pdf_done(bigint, boolean, jsonb) to authenticated;

/* 진행 상황(그 주) — 전체 · 끝 · 남음 · 하는 중(3분 안에 가져감) · 실패(이유별) · 쪽 수 · 평균 걸린 초 */
create or replace function public.sub_pdf_stat(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  with f as (select * from public.sub_files where kind = 'pdf' and sub_day between p_from and p_to)
  select case when not public.is_staff() then null else jsonb_build_object(
    'total', (select count(*) from f),
    'done', (select count(*) from f where pg_state = 'ok'),
    'left', (select count(*) from f where pg_state <> 'ok'),
    'running', (select count(*) from f where pg_state <> 'ok' and pg_lock > now() - interval '3 minutes'),
    'fail', (select count(*) from f where pg_state <> 'ok' and pg_err <> ''),
    'why', coalesce((select jsonb_object_agg(pg_err, n) from (select pg_err, count(*) n from f where pg_state <> 'ok' and pg_err <> '' group by 1) z), '{}'::jsonb),
    'pages', (select count(*) from public.sub_files p where p.kind = 'page' and p.sub_day between p_from and p_to),
    'sec', (select round(avg((pg_n ->> 'ms')::numeric) / 1000) from f where pg_state = 'ok' and pg_n ? 'ms')) end;
$$;
revoke all on function public.sub_pdf_stat(date, date) from public, anon;
grant execute on function public.sub_pdf_stat(date, date) to authenticated;

/* 195 안내 수(예전 화면) — 실패 = 이유가 남은 것 */
create or replace function public.sub_pdf_left(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else jsonb_build_object(
    'left', (select count(*) from public.sub_files f where f.kind = 'pdf' and f.pg_state <> 'ok' and f.pg_err = '' and f.sub_day between p_from and p_to),
    'done', (select count(*) from public.sub_files f where f.kind = 'pdf' and f.pg_state = 'ok' and f.sub_day between p_from and p_to),
    'fail', (select count(*) from public.sub_files f where f.kind = 'pdf' and f.pg_state <> 'ok' and f.pg_err <> '' and f.sub_day between p_from and p_to),
    'pages', (select count(*) from public.sub_files f where f.kind = 'page' and f.sub_day between p_from and p_to)) end;
$$;
revoke all on function public.sub_pdf_left(date, date) from public, anon;
grant execute on function public.sub_pdf_left(date, date) to authenticated;

/* 지금 멈춰 있는 것 풀기 — 끊겨서 「시도 3번」에 걸렸지만 이유가 없는 PDF 는 다시 고를 수 있게(시도 수 0 · 원본 · 쪽 줄은 그대로) */
update public.sub_files set pg_tries = 0, pg_state = '' where kind = 'pdf' and pg_state in ('', 'fail') and pg_err = '' and pg_tries > 0;

notify pgrst, 'reload schema';

/* 확인 — 1 ~ 3 true · 4 · 5 숫자(12/14 ~ 18 주) */
select '1 가져감 표시 · 실패 이유 칸' as what, (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sub_files' and column_name = 'pg_lock')
                                       and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sub_files' and column_name = 'pg_err'))::text as v
union all select '2 고르기(p_force) · 끝(이유) · 진행 상황 함수', (to_regprocedure('public.sub_pdf_take(integer,date,date,boolean,timestamptz)') is not null
                                       and to_regprocedure('public.sub_pdf_end(bigint,boolean,jsonb,text)') is not null and to_regprocedure('public.sub_pdf_stat(date,date)') is not null)::text
union all select '3 끊긴 PDF 다시 고를 수 있음(이유 없는 실패 0)', (not exists (select 1 from public.sub_files where kind = 'pdf' and pg_state <> 'ok' and pg_err = '' and pg_tries > 0))::text
union all select '4 12/14 ~ 18 PDF — 전체 · 쪽 그림 있음', (select count(*)::text || ' · ' || count(*) filter (where pg_state = 'ok')::text from public.sub_files where kind = 'pdf' and sub_day between '2026-12-14' and '2026-12-18')
union all select '5 12/14 ~ 18 쪽 줄 수', (select count(*) from public.sub_files where kind = 'page' and sub_day between '2026-12-14' and '2026-12-18')::text;
