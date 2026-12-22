-- ============================================================
--  migration-192 (20261222g) — 이번 주 우수자 · 11시 [테스트] 문자용 짧은 링크(24시간)
--    · king_links.kind — 'main'(학생 · 학부모 문자 · 14일) · 'test'(관리자 [테스트] 문자 · 24시간)
--    · king_link_make — 본 링크만 다시 씀(테스트 링크는 재사용 안 함) · 191 과 같은 규칙
--    · king_link_test — 테스트 링크(24시간 · 12시간 넘게 남았으면 같은 링크) · 함수 king-send 만
--    · king_link_get 은 그대로(만료 · 수상자 바뀜이면 null)
--  두 번 실행해도 됨 · 지우는 문장 없음 · 번호 · 키 없음
-- ============================================================

alter table public.king_links add column if not exists kind text not null default 'main';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'king_links_kind') then
    alter table public.king_links add constraint king_links_kind check (kind in ('main', 'test'));
  end if;
end $$;

/* 본 링크(학생 · 학부모) — 그 줄 수상자 · 7일 넘게 남은 본 링크가 있으면 그것 · 없으면 새로 14일 */
create or replace function public.king_link_make(p_week bigint)
returns text language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; c text; i int;
begin
  select * into k from public.king_weeks where id = p_week;
  if not found or not k.report or k.status <> 'picked' or k.picked is null then return ''; end if;
  select l.code into c from public.king_links l
   where l.week_id = k.id and l.sid = k.picked and l.kind = 'main' and l.expires > now() + interval '7 days' order by l.made_at desc limit 1;
  if c is not null then return c; end if;
  for i in 1 .. 6 loop
    c := public._king_code();
    insert into public.king_links (code, week_id, sid, expires, kind) values (c, k.id, k.picked, now() + interval '14 days', 'main') on conflict (code) do nothing;
    if found then return c; end if;
  end loop;
  return '';
end;
$$;
revoke all on function public.king_link_make(bigint) from public, anon, authenticated;
grant execute on function public.king_link_make(bigint) to service_role;

/* 테스트 링크(관리자 [테스트] 문자) — 24시간 · 12시간 넘게 남은 테스트 링크가 있으면 그것 */
create or replace function public.king_link_test(p_week bigint)
returns text language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; c text; i int;
begin
  select * into k from public.king_weeks where id = p_week;
  if not found or not k.report or k.status <> 'picked' or k.picked is null then return ''; end if;
  select l.code into c from public.king_links l
   where l.week_id = k.id and l.sid = k.picked and l.kind = 'test' and l.expires > now() + interval '12 hours' order by l.made_at desc limit 1;
  if c is not null then return c; end if;
  for i in 1 .. 6 loop
    c := public._king_code();
    insert into public.king_links (code, week_id, sid, expires, kind) values (c, k.id, k.picked, now() + interval '24 hours', 'test') on conflict (code) do nothing;
    if found then return c; end if;
  end loop;
  return '';
end;
$$;
revoke all on function public.king_link_test(bigint) from public, anon, authenticated;
grant execute on function public.king_link_test(bigint) to service_role;

/* 확인 — 숫자만 */
select 1 as no, '링크 종류 칸' as what, (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'king_links' and column_name = 'kind')::int as v
union all select 2, '종류 검사', (select count(*) from pg_constraint where conname = 'king_links_kind')::int
union all select 3, '테스트 링크 함수', (to_regprocedure('public.king_link_test(bigint)') is not null)::int
union all select 4, '직원 · 손님 못 부름', (not has_function_privilege('authenticated', 'public.king_link_test(bigint)', 'execute') and not has_function_privilege('anon', 'public.king_link_test(bigint)', 'execute'))::int
union all select 5, '종류가 빈 줄', (select count(*) from public.king_links where kind is null)::int
order by no;

notify pgrst, 'reload schema';
