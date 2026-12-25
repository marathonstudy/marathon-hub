/* ============================================================
   migration-220 — 필기량을 AI 말고 색 획으로 (AI 호출 0 · 20261225k · 219 다음 · 다시 실행해도 안전)

   ★ 실행 순서 — ① git push → ② 함수 pdf-cover · king-pick 다시 배포 → ③ 이 SQL → ④ supabase/check-final-1225.sql
      (pdf-cover 를 먼저 배포해도 됨: 220 전에는 색 차례가 없어 건너뜀 · king-pick 은 사진 종류만 묻는 예전 모양으로 돌아감)

   1. AI 로 필기량을 매기지 않음 — deep_hand_due 는 늘 빈 목록(예전 king-pick 이 불러도 AI 호출 없음) · deep_sort_save 는 종류(cls)만 저장(필기량 값이 와도 버림)
      219 뒤 AI 가 매긴 필기량은 지움(색으로 다시) · 지운 수는 app_settings 'hand_color'.ai_cleared 에 숫자로만
      deep_photo_cfg.hand_day(원장님이 0 으로 멈춰 둔 값)는 건드리지 않음
   2. 새 기준 — 사진 · PDF 쪽마다 「검정 · 회색 · 흰색이 아닌 색 획이 차지하는 비율」(pdf-cover 함수가 이미 있는 미리보기 이미지로 계산)
      넓고 고른 색 면(교재 보라 머리띠 · 색 박스) · 길고 가는 인쇄 줄은 빼고 · 가늘고 불규칙한 색 선 · 동그라미 · 밑줄 · 손글씨 · 형광만 셈
      sub_files.hand(0 ~ 100) 그대로 · hand_by = 'color'(계산함) · 'err'(3번 실패) · ''(아직) · hand_r = 색 획 비율
      색 획이 거의 없는 장(연필 필기 · 인쇄만) → hand 비움(「모름」) · 보라 바탕 해설 쪽 → 0
      순서(219 그대로 · _hand_rk 만 바꿈): 필기량 25 이상 → 낮음(1 ~ 24) → 모름(그 날짜 후보가 전부 모름이면 예전 기준 빼곡함 · 잉크 그대로)
   3. 대상은 대표 후보만(hand_queue) — 제출(학생 · 날짜)마다 예전 기준 상위 사진 3장 + PDF 마다 표지 + 쪽 미리보기 2개
      차례: 사례 학생(0) → 최근 7일 정밀 분석 사진 화면을 연 학생(1 · hub_seen 새 기록) → 지금 반 학생(2) · 한 시간에 한 번 채움
      계산은 pdf-cover 예약(20초마다 한 요청) 안에서 사진 몇 장씩 · 계산 시간 몫 따로(546 없게 · 546 이 보이면 줄임 — 212 규칙 그대로)
   원본 사진 · PDF 는 읽기만(미리보기 이미지를 읽어 점수만 저장) · 학생 정보 · 번호 · 키 없음 · 지우는 표 없음
   ============================================================ */

do $$ begin
  if to_regprocedure('public._deep_best(uuid,integer,bigint[])') is null then raise exception '219(필기량)를 먼저 실행해 주세요.'; end if;
end $$;

alter table public.sub_files add column if not exists hand_by text not null default '';
alter table public.sub_files add column if not exists hand_r real;

insert into public.app_settings (key, value) values ('hand_color', '{}'::jsonb) on conflict (key) do nothing;
/* 219 뒤 AI 가 매긴 필기량 — 수만 남기고 지움(한 번만 셈) */
update public.app_settings set value = value || jsonb_build_object('ai_cleared', (select count(*) from public.sub_files where hand_by = '' and hand is not null))
 where key = 'hand_color' and not (value ? 'ai_cleared');
update public.sub_files set hand = null, hand_dim = null, hand_at = null, hand_tries = 0
 where hand_by = '' and (hand is not null or hand_dim is not null or hand_tries <> 0);

/* 순서 — 25 이상(0) → 낮음(1) → 모름 · 아직(2) */
create or replace function public._hand_rk(p smallint) returns integer language sql immutable as $$ select case when p is null then 2 when p < 25 then 1 else 0 end; $$;

/* AI 필기량 차례 — 늘 빈 목록(예전 king-pick 이 불러도 AI 호출 없음) */
create or replace function public.deep_hand_due(p_limit integer default 12)
returns jsonb language sql stable security definer set search_path = public as $$ select '[]'::jsonb; $$;
revoke all on function public.deep_hand_due(integer) from public, anon, authenticated;
grant execute on function public.deep_hand_due(integer) to service_role;

/* 종류 판별 저장 — 182 그대로(종류만 · 필기량 값은 버림) */
create or replace function public.deep_sort_save(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with r as (select (x ->> 'id')::bigint id, x ->> 'cls' cls from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) x
              where coalesce(x ->> 'id', '') ~ '^\d{1,18}$' and x ->> 'cls' in ('text', 'wrong', 'both', 'etc'))
  update public.sub_files f set cls = r.cls, cls_at = now() from r where f.id = r.id and f.cls is null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.deep_sort_save(jsonb) from public, anon, authenticated;
grant execute on function public.deep_sort_save(jsonb) to service_role;

/* ---------- 화면을 연 학생(최근 7일 차례) ---------- */
create table if not exists public.hub_seen (
  student_id uuid primary key references public.students(id) on delete cascade,
  at         timestamptz not null default now()
);
alter table public.hub_seen enable row level security;
revoke all on public.hub_seen from anon, authenticated;
/* 읽기 전용으로 불려도(다른 함수 안 · 읽기 전용 요청) 화면은 그대로 — 기록만 건너뜀 */
create or replace function public._hub_seen_mark(p_sid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.hub_seen (student_id, at) values (p_sid, now())
  on conflict (student_id) do update set at = now() where public.hub_seen.at < now() - interval '1 hour';
exception when others then null;
end;
$$;
revoke all on function public._hub_seen_mark(uuid) from public, anon, authenticated;
/* hub_deep_photos(219) — 그대로 + 연 학생 기록(한 시간에 한 번 · 읽기 전용이 아니게) */
do $$
declare src text; fix text;
begin
  select pg_get_functiondef('public.hub_deep_photos(text,integer)'::regprocedure) into src;
  if position('_hub_seen_mark' in src) > 0 then return; end if;
  fix := replace(src, 'if not found or s.archived then return null; end if;', 'if not found or s.archived then return null; end if;' || chr(10) || '  perform public._hub_seen_mark(s.id);');
  fix := regexp_replace(fix, '\mSTABLE\M\s*', '');
  if fix = src or position('_hub_seen_mark' in fix) = 0 then raise exception 'hub_deep_photos 를 고치지 못했습니다'; end if;
  execute fix;
end $$;

/* ---------- 색 차례(대표 후보만) ---------- */
create table if not exists public.hand_queue (
  id       bigint primary key references public.sub_files(id) on delete cascade,
  pri      smallint not null default 2,
  at       timestamptz not null default now(),
  taken_at timestamptz
);
create index if not exists hand_queue_pri on public.hand_queue (pri, at);
alter table public.hand_queue enable row level security;
revoke all on public.hand_queue from anon, authenticated;

create or replace function public._hand_queue_fill(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare d date := (p_now at time zone 'Asia/Seoul')::date; y date := make_date(extract(year from (p_now at time zone 'Asia/Seoul'))::int, 1, 1); n int;
begin
  with grp as (
    select c.student_id sid, 0 pri from public.trial_case c where c.student_id is not null
    union all select h.student_id, 1 from public.hub_seen h where h.at > p_now - interval '7 days'
    union all select s.id, 2 from public.students s where not s.archived and public._hub_enrolled(s.id, d)
  ), g as (
    select g0.sid, min(g0.pri) pri from grp g0 join public.students s on s.id = g0.sid where not s.archived group by g0.sid
  ), img as (
    select f.id, g.pri, f.hand_by,
           row_number() over (partition by f.student_id, f.sub_day
                              order by coalesce(f.photo_solv, false), coalesce(f.dense, f.dense_t, case when f.ink >= 0 then f.ink * 100 end) desc nulls last, f.sub_at desc, f.id desc) rn
      from public.sub_files f join g on g.sid = f.student_id
     where f.kind = 'image' and f.status = 'ok' and f.path <> '' and f.sub_day >= y
  ), pdfc as (
    select f.id, g.pri, f.hand_by from public.sub_files f join g on g.sid = f.student_id
     where f.kind = 'pdf' and f.status = 'ok' and f.path <> '' and f.cover_v = 2 and f.sub_day >= y
  ), pages as (
    select p.id, g.pri, p.hand_by,
           row_number() over (partition by p.parent_id order by coalesce(p.dense, p.dense_t, case when p.ink >= 0 then p.ink * 100 end) desc nulls last, p.pg) rn
      from public.sub_files p join g on g.sid = p.student_id
     where p.kind = 'page' and p.status = 'page' and p.path <> '' and p.sub_day >= y
  ), c as (
    select id, pri from img where rn <= 3 and hand_by = ''
    union all select id, pri from pdfc where hand_by = ''
    union all select id, pri from pages where rn <= 2 and hand_by = ''
  )
  insert into public.hand_queue (id, pri, at)
  select c.id, min(c.pri), p_now from c group by c.id
  on conflict (id) do update set pri = least(public.hand_queue.pri, excluded.pri);
  get diagnostics n = row_count;
  delete from public.hand_queue q using public.sub_files f where f.id = q.id and f.hand_by <> '';
  update public.app_settings set value = value || jsonb_build_object('fill_at', p_now) where key = 'hand_color';
  return n;
end;
$$;
revoke all on function public._hand_queue_fill(timestamptz) from public, anon, authenticated;

/* pdf-cover 가 가져감 — 사례 → 최근 연 학생 → 지금 반 · 최근 날짜부터 · 10분 잠금 */
create or replace function public.sub_hand_take(p_limit integer default 6)
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  with pick as (
    select q.id from public.hand_queue q join public.sub_files f on f.id = q.id
     where f.hand_by = '' and f.path <> '' and (q.taken_at is null or q.taken_at < now() - interval '10 minutes')
     order by q.pri, f.sub_day desc nulls last, q.id desc
     limit least(greatest(coalesce(p_limit, 6), 1), 12)
     for update of q skip locked
  ), mark as (update public.hand_queue q set taken_at = now() from pick where q.id = pick.id returning q.id)
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'kind', f.kind) order by f.sub_day desc, f.id desc), '[]'::jsonb)
    into out from mark join public.sub_files f on f.id = mark.id;
  return out;
end;
$$;
revoke all on function public.sub_hand_take(integer) from public, anon, authenticated;
grant execute on function public.sub_hand_take(integer) to service_role;

/* 결과 — [{ id, hand(0 ~ 100 · 없으면 모름), r(색 획 비율), dim }] · { id, fail } · { id, later } */
create or replace function public.sub_hand_note(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare x jsonb; n int := 0; f public.sub_files; hv int;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then return 0; end if;
  for x in select * from jsonb_array_elements(p_rows) limit 20 loop
    if coalesce(x ->> 'id', '') !~ '^\d{1,18}$' then continue; end if;
    select * into f from public.sub_files where id = (x ->> 'id')::bigint;
    if not found or f.hand_by <> '' then delete from public.hand_queue where id = (x ->> 'id')::bigint; continue; end if;
    if coalesce((x ->> 'later')::boolean, false) then update public.hand_queue set taken_at = null where id = f.id; continue; end if;
    if coalesce((x ->> 'fail')::boolean, false) then
      update public.sub_files set hand_tries = hand_tries + 1, hand_by = case when hand_tries + 1 >= 3 then 'err' else '' end where id = f.id;
      if f.hand_tries + 1 >= 3 then delete from public.hand_queue where id = f.id; else update public.hand_queue set taken_at = null where id = f.id; end if;
      continue;
    end if;
    hv := case when coalesce(x ->> 'hand', '') ~ '^\d{1,3}$' then least((x ->> 'hand')::int, 100) end;
    update public.sub_files set hand = hv, hand_by = 'color', hand_at = now(), hand_dim = coalesce((x ->> 'dim')::boolean, false),
           hand_r = case when coalesce(x ->> 'r', '') ~ '^\d+(\.\d+)?$' then least((x ->> 'r')::real, 1) end
     where id = f.id;
    delete from public.hand_queue where id = f.id;
    n := n + 1;
    if f.kind = 'pdf' then perform public._cover_hand_next(f.id);
    elsif f.kind = 'page' and f.parent_id is not null then perform public._cover_hand_next(f.parent_id);
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.sub_hand_note(jsonb) from public, anon, authenticated;
grant execute on function public.sub_hand_note(jsonb) to service_role;

/* PDF 표지 결과 — 219 그대로 + 새 표지는 색으로 다시(본 쪽 점수가 있으면 그대로 · 없으면 차례에 넣음) */
create or replace function public.sub_cover_srv_done(p_id bigint, p_ok boolean, p_why text default '', p_path text default null, p_w integer default null, p_h integer default null,
                                                     p_page integer default null, p_by text default null, p_skip integer default null, p_hand real default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare bt int; th int; ok_ boolean;
begin
  if coalesce(p_ok, false) then
    if coalesce(p_by, '') not in ('hand', 'ai') or coalesce(p_path, '') !~ '^[0-9a-f-]{36}/\d{1,18}-s\.jpg$' or coalesce(p_page, 0) < 1 then return false; end if;
    select (e ->> 'h')::int into th from public.sub_files f, jsonb_array_elements(coalesce(f.cover_tried, '[]'::jsonb)) e where f.id = p_id and (e ->> 'pg')::int = p_page limit 1;
    update public.sub_files set status = 'ok', path = p_path, w = p_w, h = p_h, made_at = now(), page = p_page, page_by = p_by,
           cover_v = 2, cover_at = now(), cover_take = null, cover_who = 'srv', cover_srv = 'ok', cover_srv_why = '', cover_facts = null, cover_next = 0,
           cover_skip = least(greatest(coalesce(p_skip, 0), 0), 999), cover_hand = case when p_hand is null then null else least(greatest(p_hand, 0), 1) end,
           cover_want = null, hand = th::smallint, hand_by = case when th is not null then 'color' else '' end, hand_r = null, hand_tries = 0, hand_at = null
     where id = p_id and kind = 'pdf' and page_by is distinct from 'staff' and cover_v < 2;
    ok_ := found;
    if ok_ and th is null then
      insert into public.hand_queue (id, pri, at) values (p_id, 1, now()) on conflict (id) do update set taken_at = null;
    end if;
    return ok_;
  end if;
  if coalesce(p_why, '') = 'nomore' then
    select (e ->> 'pg')::int into bt from public.sub_files f, jsonb_array_elements(coalesce(f.cover_tried, '[]'::jsonb)) e
     where f.id = p_id and (e ->> 'h') is not null order by (e ->> 'h')::int desc, (e ->> 'pg')::int limit 1;
    update public.sub_files set cover_take = null, cover_srv_why = 'nomore', cover_want = bt, cover_srv_tries = 0,
           cover_srv = case when bt is null then 'ok' else '' end, cover_v = case when bt is null then 2 else cover_v end
     where id = p_id and kind = 'pdf' and cover_v < 2;
    return false;
  end if;
  update public.sub_files set cover_take = null, cover_srv_why = left(coalesce(p_why, ''), 20),
         cover_srv = case when coalesce(p_why, '') in ('gone', 'too_big', 'format') or cover_srv_tries >= 2 then 'fail' else cover_srv end
   where id = p_id and kind = 'pdf' and cover_v < 2;
  return false;
end;
$$;
revoke all on function public.sub_cover_srv_done(bigint, boolean, text, text, integer, integer, integer, text, integer, real) from public, anon, authenticated;
grant execute on function public.sub_cover_srv_done(bigint, boolean, text, text, integer, integer, integer, text, integer, real) to service_role;

/* PDF 표지 다음 판단 — 219 그대로 + 색으로 계산한 뒤에만 · 표지가 「모름」(색 획 거의 없음)이면 색 필기 쪽(25 이상)이 있을 때만 그 쪽으로 */
create or replace function public._cover_hand_next(p_id bigint)
returns text language plpgsql security definer set search_path = public as $$
declare f public.sub_files; tried jsonb; bp record; bt record; n int; fh int;
begin
  select * into f from public.sub_files where id = p_id and kind = 'pdf' for update;
  if not found or f.hand_by <> 'color' or f.page_by is not distinct from 'staff' or coalesce(f.page, 0) < 1 then return 'keep'; end if;
  fh := coalesce(f.hand::int, -1);
  tried := coalesce(f.cover_tried, '[]'::jsonb);
  if not exists (select 1 from jsonb_array_elements(tried) e where (e ->> 'pg')::int = f.page) then
    tried := tried || jsonb_build_array(jsonb_build_object('pg', f.page, 'h', f.hand));
  end if;
  n := jsonb_array_length(tried);
  select p.pg, p.hand into bp from public.sub_files p where p.parent_id = f.id and p.kind = 'page' and p.hand is not null and p.pg >= 1 order by p.hand desc, p.pg limit 1;
  select (e ->> 'pg')::int pg, (e ->> 'h')::int h into bt from jsonb_array_elements(tried) e where (e ->> 'h') is not null order by (e ->> 'h')::int desc, (e ->> 'pg')::int limit 1;
  update public.sub_files set cover_tried = tried where id = f.id;
  if bp.pg is not null and bp.hand >= 25 and bp.hand > fh + 10 and bp.pg <> f.page and n < 6 then
    update public.sub_files set cover_v = 1, cover_srv = '', cover_srv_tries = 0, cover_take = null, cover_facts = null, cover_next = 0, cover_want = bp.pg where id = f.id;
    return 'page';
  elsif f.hand is not null and f.hand < 25 and n < 3 then
    update public.sub_files set cover_v = 1, cover_srv = '', cover_srv_tries = 0, cover_take = null, cover_facts = null, cover_next = 0, cover_want = null where id = f.id;
    return 'next';
  elsif bt.pg is not null and bt.h >= 25 and bt.h > fh + 10 and bt.pg <> f.page and n < 6 then
    update public.sub_files set cover_v = 1, cover_srv = '', cover_srv_tries = 0, cover_take = null, cover_facts = null, cover_next = 0, cover_want = bt.pg where id = f.id;
    return 'best';
  end if;
  return 'keep';
end;
$$;
revoke all on function public._cover_hand_next(bigint) from public, anon, authenticated;

/* 예약 — 212 그대로 + 색 차례 채우기(한 시간에 한 번) · 색 계산 몇 장(hands · 사진 몫과 같은 규칙 · 546 이면 줄임) */
create or replace function public.sub_cover_cron(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare k int; ph int; hd int; bad int; q bigint;
begin
  update public.sub_files set cover_srv = 'fail', cover_srv_why = case when cover_srv_why = '' then 'cut' else cover_srv_why end
   where kind = 'pdf' and cover_v < 2 and cover_srv = '' and cover_srv_tries >= 2 and (cover_take is null or cover_take < p_now - interval '10 minutes');
  delete from public.sub_cover_runs where at < p_now - interval '3 days';
  if coalesce((select (value ->> 'fill_at')::timestamptz from public.app_settings where key = 'hand_color'), 'epoch'::timestamptz) < p_now - interval '1 hour' then
    begin perform public._hand_queue_fill(p_now); exception when others then null; end;
  end if;
  bad := public._sub_cover_bad(p_now);
  k := public._sub_cover_n(p_now, bad);
  if k = 0 then return 0; end if;
  if not exists (select 1 from public.sub_files f where f.kind = 'pdf' and f.cover_v < 2 and f.cover_srv = '' and f.page_by is distinct from 'staff'
                    and f.cover_srv_tries < 2 and f.sub_day >= date '2026-01-01' and coalesce(f.src, '') <> '') then k := 0; end if;
  ph := case when exists (select 1 from public.sub_files f where f.kind in ('image', 'page') and f.photo_cv = 0 and f.status = 'ok' and coalesce(f.path, '') <> ''
                             and f.sub_day >= date '2026-01-01') then public._sub_photo_n(p_now, bad) else 0 end;
  hd := case when exists (select 1 from public.hand_queue hq join public.sub_files f on f.id = hq.id
                           where f.hand_by = '' and (hq.taken_at is null or hq.taken_at < p_now - interval '10 minutes')) then public._sub_photo_n(p_now, bad) else 0 end;
  if k = 0 and ph = 0 and hd = 0 then return 0; end if;
  q := net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/pdf-cover',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := jsonb_build_object('n', k, 'photos', ph, 'hands', hd), timeout_milliseconds := 60000);
  insert into public.sub_cover_runs (req, at) values (q, p_now);
  return 1;
end;
$$;
revoke all on function public.sub_cover_cron(timestamptz) from public, anon, authenticated;

/* 처음 한 번 채움 */
select public._hand_queue_fill(now());

/* ---------- 확인 ---------- */
select 1 as no, 'AI 필기량 멈춤(차례 빈 목록 · 저장은 종류만)' as what,
       public.deep_hand_due(30) = '[]'::jsonb and position('hand' in pg_get_functiondef('public.deep_sort_save(jsonb)'::regprocedure)) = 0 as ok
union all select 2, 'AI 가 매긴 필기량 남지 않음', not exists (select 1 from public.sub_files where hand_by = '' and hand is not null)
union all select 3, '색 차례 · 가져감 · 결과 · 예약에 hands',
       to_regclass('public.hand_queue') is not null and to_regprocedure('public.sub_hand_take(integer)') is not null and to_regprocedure('public.sub_hand_note(jsonb)') is not null
       and position('''hands''' in pg_get_functiondef('public.sub_cover_cron(timestamptz)'::regprocedure)) > 0
union all select 4, '순서 — 25 이상 → 낮음 → 모름', public._hand_rk(60::smallint) = 0 and public._hand_rk(5::smallint) = 1 and public._hand_rk(null::smallint) = 2
union all select 5, '화면을 연 학생 기록(hub_deep_photos)', position('_hub_seen_mark' in pg_get_functiondef('public.hub_deep_photos(text,integer)'::regprocedure)) > 0
union all select 6, '색 차례 후보 ' || (select count(*) from public.hand_queue q join public.sub_files f on f.id = q.id where f.hand_by = '') || '장(사례 ' ||
       (select count(*) from public.hand_queue q join public.sub_files f on f.id = q.id where f.hand_by = '' and q.pri = 0) || ' · 최근 연 학생 ' ||
       (select count(*) from public.hand_queue q join public.sub_files f on f.id = q.id where f.hand_by = '' and q.pri = 1) || ' · 지금 반 ' ||
       (select count(*) from public.hand_queue q join public.sub_files f on f.id = q.id where f.hand_by = '' and q.pri = 2) || ')', true;
