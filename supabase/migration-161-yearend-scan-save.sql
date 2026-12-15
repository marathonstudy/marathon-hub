-- ============================================================
--  migration-161-yearend-scan-save.sql — 20261216a · 160 다음 · 여러 번 실행해도 됨 · 함수(edge) 배포 없음
--  「🏁 결산」 ① 대상 찾기 결과 저장 — 결산 창을 열면 마지막 결과를 바로 보여 줌(앱 72개 반 · 8분 다시 세지 않음)
--   · 해마다 한 줄: 앱 반마다 { id, title, open, close, count, students:[{ uid, name, grade, phone, parent }] } (앱 반 명단 그대로 · 직원만)
--   · [새로 세기]는 반 목록만 다시 받고 이름 · 날짜 · 인원이 바뀐 반 · 새 반만 명단을 다시 읽음(화면 admin/yearend.js)
--   · 「지금 수강 중」 · 「이미 보냄」은 저장값을 믿지 않음 — 보내기 직전에 이번 달 · 다음 달 반 명단과 보낸 기록을 다시 읽음(화면) · 서버 yearend_prepare 도 그대로
-- ============================================================

create table if not exists public.yearend_scan (
  year     integer primary key check (year between 2020 and 2100),
  saved_at timestamptz not null default now(),
  saved_by text not null default '',
  data     jsonb not null default '{}'::jsonb
);
alter table public.yearend_scan enable row level security;
revoke all on public.yearend_scan from anon, authenticated;

create or replace function public.yearend_scan_get(p_year integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.yearend_scan;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select * into r from public.yearend_scan where year = p_year;
  if not found then return null; end if;
  return jsonb_build_object('year', r.year, 'at', r.saved_at, 'by', r.saved_by, 'data', r.data);
end;
$$;
revoke all on function public.yearend_scan_get(integer) from public, anon;
grant execute on function public.yearend_scan_get(integer) to authenticated;

create or replace function public.yearend_scan_put(p_year integer, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text := coalesce((select name from public.staff where email = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1), '');
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  if p_year is null or p_year < 2020 or p_year > 2100 then raise exception '해가 맞지 않아요'; end if;
  if coalesce(jsonb_typeof(p_data), '') <> 'object' or coalesce(jsonb_typeof(p_data -> 'classes'), '') <> 'array' then raise exception '저장할 대상 찾기 결과가 없어요'; end if;
  if octet_length(p_data::text) > 8000000 then raise exception '대상 찾기 결과가 너무 커요'; end if;
  insert into public.yearend_scan (year, saved_at, saved_by, data) values (p_year, now(), who, p_data)
  on conflict (year) do update set saved_at = now(), saved_by = who, data = excluded.data;
  return jsonb_build_object('ok', true, 'at', now());
end;
$$;
revoke all on function public.yearend_scan_put(integer, jsonb) from public, anon;
grant execute on function public.yearend_scan_put(integer, jsonb) to authenticated;

-- 확인
select '1 저장 표' as what, (to_regclass('public.yearend_scan') is not null)::text as ok
union all select '2 읽기 · 저장 함수', (to_regprocedure('public.yearend_scan_get(integer)') is not null and to_regprocedure('public.yearend_scan_put(integer, jsonb)') is not null)::text
union all select '3 바깥에서 못 읽음', (not has_table_privilege('anon', 'public.yearend_scan', 'select') and not has_table_privilege('authenticated', 'public.yearend_scan', 'select'))::text;
