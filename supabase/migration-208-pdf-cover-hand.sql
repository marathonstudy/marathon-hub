/* ============================================================
   migration-208 — PDF 제출물 대표 쪽: 「학생이 손으로 한 흔적」 기준 (20261224g · 207 다음 · 다시 실행해도 안전)
   현상: 러닝노트 레포트(정밀 분석 사진 · 풀이 흔적 · 달력 DAY 상세)의 PDF 미리보기가 학생이 푼 쪽 대신
         교재 「정답 및 해설」 쪽(보라 바탕 인쇄)으로 나옴
   원인: 대표 쪽은 코치룸 브라우저(assets/sub-view.js staffPdf)가 고름 — AI 가 고른 쪽(page_by ai)이 없으면
         pickInk: 앞 12쪽을 160px 로 그려 어두운 점(r+g+b < 360)이 가장 많은 쪽 → 보라 바탕 해설 쪽이 가장 「진해서」 뽑힘
         (인쇄 글자 · 바탕도 잉크로 셈 · 색을 구분하지 않음)
   바꿈:
   ① 고르는 기준(sub-view.js) — 형광펜(노랑 · 주황 · 연두 · 분홍) · 빨강 · 파랑 펜 색만 「손 흔적」으로 셈 · 보라 · 검정 · 회색 인쇄는 안 셈
      보라 바탕 비율이 높거나 머리글에 「정답 및 해설」 · 「1일 1코칭의 힘」이 있는 쪽은 대표에서 뺌
   ② sub_files 칸 — cover_v(2 = 새 기준으로 고름) · cover_skip(뺀 해설 쪽 수) · cover_hand(고른 쪽 손 흔적 비율) · cover_at · cover_tries · cover_take
      page_by 에 hand(손 흔적) · staff(직원이 [이 쪽을 대표로]) 추가
   ③ sub_cover_note(함수 sub-view 만) — 새 기준으로 올린 대표 쪽 기록
   ④ sub_page_set(king-pick AI) — 직원이 고른 쪽 · 새 기준으로 고른 쪽은 AI 가 다시 바꾸지 않음(정성 점수 care 는 그대로 받음)
   ⑤ 이미 만든 대표 쪽 다시 고르기(1/1 부터) — sub_cover_take(직원 · 코치룸이 열려 있을 때)
      밤 22시 ~ 아침 7시(KST)만 · 5분마다 4분째 0 ~ 29초에만 새로 가져감
      = 기록 받기(app-sync 0분 · 2분 · 3분 시작) · 사진 미리보기(sub-thumbs 10분마다 0분)와 겹치지 않음 · 한 번에 하나
      최근 것부터 · 3번 안 되면 그만 · 직원이 고른 쪽은 건드리지 않음 · 원본 PDF 는 읽기만(고치지 · 지우지 않음)
   ⑥ sub_cover_stat(직원) — 1/1 부터 PDF 수 · 다시 고름 · 남음 · 해설로 판정돼 뺀 쪽 수(이름 없이)
   확인: supabase/check-pdf-cover-1224.sql
   함수 sub-view 다시 배포(먼저 배포해도 됨 — 208 전에는 기록만 건너뜀)
   ============================================================ */

/* ---------- ② 칸 ---------- */
alter table public.sub_files add column if not exists cover_v smallint not null default 0;
alter table public.sub_files add column if not exists cover_skip smallint;
alter table public.sub_files add column if not exists cover_hand real;
alter table public.sub_files add column if not exists cover_at timestamptz;
alter table public.sub_files add column if not exists cover_tries smallint not null default 0;
alter table public.sub_files add column if not exists cover_take timestamptz;
create index if not exists sub_files_cover_due_idx on public.sub_files (sub_day desc, id desc) where kind = 'pdf' and cover_v < 2;

/* ---------- ③ 새 기준 기록 (함수 sub-view 만) ---------- */
create or replace function public.sub_cover_note(p_id bigint, p_by text, p_skip integer default null, p_hand real default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_by, '') not in ('hand', 'staff', 'ai') then return false; end if;
  update public.sub_files set cover_v = 2, page_by = p_by, cover_at = now(), cover_take = null,
         cover_skip = case when p_by = 'staff' then cover_skip else least(greatest(coalesce(p_skip, 0), 0), 999) end,
         cover_hand = case when p_by = 'staff' then cover_hand when p_hand is null then null else least(greatest(p_hand, 0), 1) end
   where id = p_id and kind = 'pdf';
  return found;
end;
$$;
revoke all on function public.sub_cover_note(bigint, text, integer, real) from public, anon, authenticated;
grant execute on function public.sub_cover_note(bigint, text, integer, real) to service_role;

/* ---------- ④ AI 대표 쪽 — 직원 · 새 기준으로 고른 쪽은 그대로 ---------- */
create or replace function public.sub_page_set(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) loop
    if coalesce(r ->> 'sid', '') !~ '^[0-9a-f-]{36}$' then continue; end if;
    update public.sub_files set
      page = case when (r ->> 'page') ~ '^\d{1,4}$' and (r ->> 'page')::int >= 1 and not (page_by = 'staff' or cover_v >= 2) then (r ->> 'page')::int else page end,
      page_by = case when (r ->> 'page') ~ '^\d{1,4}$' and not (page_by = 'staff' or cover_v >= 2) then 'ai' else page_by end,
      care = case when (r ->> 'care') ~ '^\d{1,3}$' then least(100, (r ->> 'care')::int) else care end,
      /* 대표 쪽이 바뀐 PDF 는 코치룸에서 다시 그림(직원 · 새 기준으로 고른 쪽은 안 바뀜) */
      status = case when kind = 'pdf' and (r ->> 'page') ~ '^\d{1,4}$' and not (page_by = 'staff' or cover_v >= 2) and page is distinct from (r ->> 'page')::int then 'pdf' else status end
     where student_id = (r ->> 'sid')::uuid and src = left(coalesce(r ->> 'src', ''), 400);
    if found then n := n + 1; end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.sub_page_set(jsonb) from public, anon, authenticated;
grant execute on function public.sub_page_set(jsonb) to service_role;

/* ---------- ⑤ 다시 고르기 차례 ---------- */
/* 열린 시각 — 밤 22시 ~ 아침 7시(KST) · 5분마다 4분째 0 ~ 29초 */
create or replace function public._sub_cover_open(p_now timestamptz default now())
returns boolean language sql stable set search_path = public as $$
  select (extract(hour from k) >= 22 or extract(hour from k) < 7)
     and (extract(minute from k)::int % 5) = 4
     and extract(second from k) < 30
    from (select p_now at time zone 'Asia/Seoul' as k) x
$$;
revoke all on function public._sub_cover_open(timestamptz) from public, anon, authenticated;

/* 고르기 — 1/1 부터 · 새 기준 전 · 직원이 고른 쪽 아님 · 3번 안 된 것 · 10분 안에 가져간 것은 빼고 · 최근 것부터 */
create or replace function public._sub_cover_pick(p_limit integer default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  with pick as (
    select f.id from public.sub_files f
     where f.kind = 'pdf' and f.cover_v < 2 and f.page_by is distinct from 'staff' and f.cover_tries < 3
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

create or replace function public.sub_cover_take(p_limit integer default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  if not public._sub_cover_open(now()) then return '[]'::jsonb; end if;
  return public._sub_cover_pick(p_limit);
end;
$$;
revoke all on function public.sub_cover_take(integer) from public, anon;
grant execute on function public.sub_cover_take(integer) to authenticated;

/* ---------- ⑥ 진행 수 (직원 · 이름 없이) ---------- */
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
    'open', public._sub_cover_open(now()))
    into v
    from public.sub_files where kind = 'pdf' and sub_day >= date '2026-01-01';
  return v;
end;
$$;
revoke all on function public.sub_cover_stat() from public, anon;
grant execute on function public.sub_cover_stat() to authenticated;

/* ---------- 확인 (숫자만) ---------- */
select 1 as no, 'sub_files 새 칸 6개' as what, (select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'sub_files' and column_name in ('cover_v', 'cover_skip', 'cover_hand', 'cover_at', 'cover_tries', 'cover_take')) as v
union all select 2, '함수 sub_cover_note · take · stat', (select count(*)::int from pg_proc where proname in ('sub_cover_note', 'sub_cover_take', 'sub_cover_stat') and pronamespace = 'public'::regnamespace)
union all select 3, '다시 고를 PDF(1/1 부터)', (select count(*)::int from public.sub_files where kind = 'pdf' and sub_day >= date '2026-01-01' and cover_v < 2 and page_by is distinct from 'staff')
union all select 4, '새 기준으로 고른 PDF', (select count(*)::int from public.sub_files where kind = 'pdf' and cover_v >= 2);

notify pgrst, 'reload schema';
