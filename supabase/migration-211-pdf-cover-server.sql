/* ============================================================
   migration-211 — PDF 대표 쪽 다시 고르기를 서버에서 (20261225b · 210 다음 · 다시 실행해도 안전)
   현상: 208 뒤 다시 고를 PDF 14,706개(12월 645개) · 코치룸 화면이 밤에 열려 있어야만 하룻밤 100 ~ 300개 → 2 ~ 5개월 · 브라우저를 닫으면 멈춤
   바꿈:
   ① 함수 pdf-cover(서버 · pdfium WASM)가 208 과 같은 기준으로 고름 — 코치룸이 닫혀 있어도 돎 · 원본 PDF 는 읽기만
   ② 순서 — 최근 달부터(12월 → 11월 …) · 그 달 안에서 지금 수업 중인 학생(보관 안 된 학생 · 끝나지 않은 반) 먼저 · 최근 날부터
   ③ 속도 — 예약 pdf-cover 가 5분마다 1분째 · 4분째(기록 받기 0 · 2 · 3분 · 사진 미리보기 10분마다 0분과 겹치지 않음)
      한 회차에 밤(23 ~ 7시) 4번 · 낮 3번 · 저녁(18 ~ 23시 · 앱 사용 많음) 1번 · 같은 회차 안에서 12초씩 나눠 시작 · 한 번에 PDF 하나
      ≈ 하루 1,680개 → 12월분 반나절 · 전체 약 9일
      서버 부하 — 최근 30분 응답에 546(계산 한도) · 5xx 가 1번이라도 있으면 4분째에만 1번 · 3번 넘으면 30분 쉼(지나면 저절로 다시)
   ④ 서버에서 2번 안 된 PDF(못 받음 · 못 그림 · 546 으로 끊김)만 cover_srv = 'fail' → 예전처럼 브라우저 작업(sub_cover_take)이 가져감
   ⑤ 직원이 [이 쪽을 대표로] 고른 것(page_by staff)은 가져가지도 · 바꾸지도 않음(서버가 그리는 사이 직원이 고르면 서버 결과는 버림)
   ⑥ 기록 — cover_who(srv 서버 · web 브라우저) · sub_cover_stat 에 서버 / 브라우저 · 하루 처리 수 · 12월 진행
   확인: supabase/check-pdf-cover-1224.sql(줄 추가)
   순서: 함수 pdf-cover 배포 → 이 SQL(예약이 바로 부르기 시작) · 학생 정보 · 키 · 번호 없음 · 지우는 문장 없음(오래된 예약 기록만 정리)
   ============================================================ */

/* ---------- ① 칸 ---------- */
alter table public.sub_files add column if not exists cover_srv text not null default '';
alter table public.sub_files add column if not exists cover_srv_tries smallint not null default 0;
alter table public.sub_files add column if not exists cover_srv_why text not null default '';
alter table public.sub_files add column if not exists cover_who text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sub_files_cover_srv_chk') then
    alter table public.sub_files add constraint sub_files_cover_srv_chk check (cover_srv in ('', 'ok', 'fail'));
  end if;
end $$;
create index if not exists sub_files_cover_srv_idx on public.sub_files (sub_day desc, id desc) where kind = 'pdf' and cover_v < 2 and cover_srv = '';

/* 예약 기록(요청 번호 · 시각) — 546 을 세어 속도를 줄이려고 */
create table if not exists public.sub_cover_runs (
  id   bigserial primary key,
  req  bigint,
  at   timestamptz not null default now()
);
alter table public.sub_cover_runs enable row level security;
revoke all on table public.sub_cover_runs from public, anon, authenticated;

/* ---------- 브라우저가 올린 새 기준 기록 — 208 그대로 + cover_who = 'web' ---------- */
create or replace function public.sub_cover_note(p_id bigint, p_by text, p_skip integer default null, p_hand real default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_by, '') not in ('hand', 'staff', 'ai') then return false; end if;
  update public.sub_files set cover_v = 2, page_by = p_by, cover_at = now(), cover_take = null, cover_who = 'web',
         cover_skip = case when p_by = 'staff' then cover_skip else least(greatest(coalesce(p_skip, 0), 0), 999) end,
         cover_hand = case when p_by = 'staff' then cover_hand when p_hand is null then null else least(greatest(p_hand, 0), 1) end
   where id = p_id and kind = 'pdf';
  return found;
end;
$$;
revoke all on function public.sub_cover_note(bigint, text, integer, real) from public, anon, authenticated;
grant execute on function public.sub_cover_note(bigint, text, integer, real) to service_role;

/* ---------- ② 서버 차례 — 최근 달부터 · 그 달 안에서 지금 수업 중인 학생 먼저 ---------- */
create or replace function public.sub_cover_srv_take()
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  with pick as (
    select f.id from public.sub_files f
      left join public.students s on s.id = f.student_id
      left join public.classes c on c.name = s.class_name
     where f.kind = 'pdf' and f.cover_v < 2 and f.page_by is distinct from 'staff' and f.cover_srv = '' and f.cover_srv_tries < 2
       and f.sub_day >= date '2026-01-01' and coalesce(f.src, '') <> ''
       and (f.cover_take is null or f.cover_take < now() - interval '10 minutes')
     order by date_trunc('month', f.sub_day) desc nulls last,
              (s.id is not null and not coalesce(s.archived, false) and not coalesce(c.archived, false)) desc,
              f.sub_day desc nulls last, f.id desc
     limit 1
     for update of f skip locked
  ), mark as (
    update public.sub_files f set cover_take = now(), cover_srv_tries = f.cover_srv_tries + 1 from pick where f.id = pick.id
    returning f.id, f.student_id, f.src, f.page, f.page_by
  )
  select jsonb_build_object('id', id, 'sid', student_id, 'src', src, 'page', page, 'page_by', page_by) into out from mark;
  return out;
end;
$$;
revoke all on function public.sub_cover_srv_take() from public, anon, authenticated;
grant execute on function public.sub_cover_srv_take() to service_role;

/* 서버 결과 — 성공이면 미리보기 경로 · 대표 쪽 · 새 기준 기록(직원이 그 사이 고른 쪽이면 버리고 false)
   실패 — 다시 안 해도 되는 이유(gone · too_big · format)는 바로, 그 밖은 2번째에 브라우저 작업으로 */
create or replace function public.sub_cover_srv_done(p_id bigint, p_ok boolean, p_why text default '', p_path text default null, p_w integer default null, p_h integer default null,
                                                     p_page integer default null, p_by text default null, p_skip integer default null, p_hand real default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_ok, false) then
    if coalesce(p_by, '') not in ('hand', 'ai') or coalesce(p_path, '') !~ '^[0-9a-f-]{36}/\d{1,18}-s\.jpg$' or coalesce(p_page, 0) < 1 then return false; end if;
    update public.sub_files set status = 'ok', path = p_path, w = p_w, h = p_h, made_at = now(), page = p_page, page_by = p_by,
           cover_v = 2, cover_at = now(), cover_take = null, cover_who = 'srv', cover_srv = 'ok', cover_srv_why = '',
           cover_skip = least(greatest(coalesce(p_skip, 0), 0), 999), cover_hand = case when p_hand is null then null else least(greatest(p_hand, 0), 1) end
     where id = p_id and kind = 'pdf' and page_by is distinct from 'staff' and cover_v < 2;
    return found;
  end if;
  update public.sub_files set cover_take = null, cover_srv_why = left(coalesce(p_why, ''), 20),
         cover_srv = case when coalesce(p_why, '') in ('gone', 'too_big', 'format') or cover_srv_tries >= 2 then 'fail' else cover_srv end
   where id = p_id and kind = 'pdf' and cover_v < 2;
  return false;
end;
$$;
revoke all on function public.sub_cover_srv_done(bigint, boolean, text, text, integer, integer, integer, text, integer, real) from public, anon, authenticated;
grant execute on function public.sub_cover_srv_done(bigint, boolean, text, text, integer, integer, integer, text, integer, real) to service_role;

/* ---------- ④ 브라우저 작업 — 서버에서 안 된 PDF 만(208 차례 그대로 + cover_srv = 'fail') ---------- */
create or replace function public._sub_cover_pick(p_limit integer default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  with pick as (
    select f.id from public.sub_files f
     where f.kind = 'pdf' and f.cover_v < 2 and f.page_by is distinct from 'staff' and f.cover_tries < 3 and f.cover_srv = 'fail'
       and f.sub_day >= date '2026-01-01' and coalesce(f.src, '') <> ''
       and (f.cover_take is null or f.cover_take < now() - interval '10 minutes')
     order by f.sub_day desc nulls last, f.id desc
     limit least(greatest(coalesce(p_limit, 1), 1), 3)
     for update skip locked
  ), mark as (
    update public.sub_files f set cover_take = now(), cover_tries = f.cover_tries + 1 from pick where f.id = pick.id
    returning f.id, f.kind, f.page, f.page_by
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'page', page, 'page_by', page_by)), '[]'::jsonb) into out from mark;
  return out;
end;
$$;
revoke all on function public._sub_cover_pick(integer) from public, anon, authenticated;

/* ---------- ③ 속도 — 이번 회차에 몇 번 부를지(시간대 · 최근 30분 546) ---------- */
create or replace function public._sub_cover_bad(p_now timestamptz default now())
returns integer language plpgsql stable security definer set search_path = public as $$
declare n int := 0;
begin
  if to_regclass('net._http_response') is null then return 0; end if;
  execute $q$ select count(*)::int from net._http_response r join public.sub_cover_runs u on u.req = r.id
               where u.at > $1 - interval '30 minutes' and (r.status_code = 546 or r.status_code >= 500) $q$ into n using p_now;
  return coalesce(n, 0);
exception when others then return 0;
end;
$$;
revoke all on function public._sub_cover_bad(timestamptz) from public, anon, authenticated;

create or replace function public._sub_cover_n(p_now timestamptz default now(), p_bad integer default 0)
returns integer language sql immutable set search_path = public as $$
  select case
    when (extract(minute from k)::int % 5) not in (1, 4) then 0
    when p_bad >= 3 then 0
    when p_bad >= 1 then case when (extract(minute from k)::int % 5) = 4 then 1 else 0 end
    when extract(hour from k) >= 23 or extract(hour from k) < 7 then 4
    when extract(hour from k) >= 18 then 1
    else 3 end
  from (select p_now at time zone 'Asia/Seoul' as k) x
$$;
revoke all on function public._sub_cover_n(timestamptz, integer) from public, anon, authenticated;

create or replace function public.sub_cover_cron(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare k int; i int; q bigint;
begin
  /* 끊겨서(546 등) 기록 없이 2번 가져간 PDF → 브라우저 작업으로 */
  update public.sub_files set cover_srv = 'fail', cover_srv_why = case when cover_srv_why = '' then 'cut' else cover_srv_why end
   where kind = 'pdf' and cover_v < 2 and cover_srv = '' and cover_srv_tries >= 2 and (cover_take is null or cover_take < p_now - interval '10 minutes');
  delete from public.sub_cover_runs where at < p_now - interval '3 days';
  k := public._sub_cover_n(p_now, public._sub_cover_bad(p_now));
  if k = 0 or not exists (select 1 from public.sub_files f where f.kind = 'pdf' and f.cover_v < 2 and f.cover_srv = '' and f.page_by is distinct from 'staff'
                                                           and f.cover_srv_tries < 2 and f.sub_day >= date '2026-01-01' and coalesce(f.src, '') <> '') then return 0; end if;
  for i in 1 .. k loop
    q := net.http_post(
      url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/pdf-cover',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select token from public.note_cron_secret where id = 1)),
      body := jsonb_build_object('wait', (i - 1) * 12000), timeout_milliseconds := 90000);
    insert into public.sub_cover_runs (req, at) values (q, p_now);
  end loop;
  return k;
end;
$$;
revoke all on function public.sub_cover_cron(timestamptz) from public, anon, authenticated;

/* ---------- ⑥ 진행 수(직원 · 이름 없이) — 208 그대로 + 서버 / 브라우저 · 하루 처리 · 12월 ---------- */
create or replace function public.sub_cover_stat()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  select jsonb_build_object(
    'total', count(*),
    'done', count(*) filter (where cover_v >= 2),
    'left', count(*) filter (where cover_v < 2 and page_by is distinct from 'staff' and cover_tries < 3),
    'gave_up', count(*) filter (where cover_v < 2 and cover_tries >= 3),
    'staff', count(*) filter (where page_by = 'staff'),
    'skip_pages', coalesce(sum(cover_skip) filter (where cover_v >= 2), 0),
    'skip_pdfs', count(*) filter (where cover_v >= 2 and cover_skip > 0),
    'day', count(*) filter (where cover_at > now() - interval '24 hours'),
    'day_srv', count(*) filter (where cover_at > now() - interval '24 hours' and cover_who = 'srv'),
    'day_web', count(*) filter (where cover_at > now() - interval '24 hours' and cover_who = 'web'),
    'srv', count(*) filter (where cover_v >= 2 and cover_who = 'srv'),
    'web', count(*) filter (where cover_v >= 2 and cover_who = 'web'),
    'srv_left', count(*) filter (where cover_v < 2 and cover_srv = '' and page_by is distinct from 'staff'),
    'web_left', count(*) filter (where cover_v < 2 and cover_srv = 'fail' and page_by is distinct from 'staff' and cover_tries < 3),
    'dec', count(*) filter (where sub_day >= date '2026-12-01'),
    'dec_done', count(*) filter (where sub_day >= date '2026-12-01' and (cover_v >= 2 or page_by = 'staff')),
    'open', public._sub_cover_open(now()))
    into v
    from public.sub_files where kind = 'pdf' and sub_day >= date '2026-01-01';
  return v;
end;
$$;
revoke all on function public.sub_cover_stat() from public, anon;
grant execute on function public.sub_cover_stat() to authenticated;

/* ---------- 예약 — 5분마다 1분째 · 4분째 ---------- */
do $$ begin
  if exists (select 1 from cron.job where jobname = 'pdf-cover') then perform cron.unschedule('pdf-cover'); end if;
end $$;
select cron.schedule('pdf-cover', '1-59/5,4-59/5 * * * *', $job$ select public.sub_cover_cron(); $job$);

notify pgrst, 'reload schema';

/* ---------- 확인(숫자만) ---------- */
select 1 as no, 'sub_files 새 칸 4개' as what, (select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'sub_files' and column_name in ('cover_srv', 'cover_srv_tries', 'cover_srv_why', 'cover_who')) as v
union all select 2, '서버가 고를 PDF(1/1 부터)', (select count(*)::int from public.sub_files where kind = 'pdf' and sub_day >= date '2026-01-01' and cover_v < 2 and cover_srv = '' and page_by is distinct from 'staff')
union all select 3, '그중 12월', (select count(*)::int from public.sub_files where kind = 'pdf' and sub_day >= date '2026-12-01' and cover_v < 2 and cover_srv = '' and page_by is distinct from 'staff')
union all select 4, '예약 pdf-cover(5분마다 1 · 4분째)', (select count(*)::int from cron.job where jobname = 'pdf-cover')
union all select 5, '지금 회차에 부를 수', public._sub_cover_n(now(), public._sub_cover_bad(now()))
order by no;
