-- ============================================================
--  migration-238 — 배부 자료: 올린 파일은 무조건 학생 · 학부모가 받기 (20261228b)
--
--  실행 순서: migration-237 다음 · 이 파일 하나 · 맨 아래 확인 줄이 모두 true
--  원장 결정 — 파일을 올리면 무조건 받을 수 있다 · 안 주고 싶은 자료는 파일 없이 「실물」로만 등록
--    1. class_files.pdf_open 칸은 지우지 않고 기본값 true · 새로 들어가거나 고쳐지는 줄은 늘 true(트리거)
--       (지금 있는 파일은 원장 쪽에서 이미 모두 true — 혹시 남은 false 도 true 로)
--    2. 받기 관문(class_file_gate) = 그 반 링크로 볼 수 있고 파일이 있으면 받기 (pdf_open 을 보지 않음)
--       학생 화면 표시는 그대로 — 파일 있으면 [PDF 받기 ↓] + 「PDF」 딱지 · 파일 없으면 「실물로만 배부」
--  class-file 함수는 다시 배포할 필요 없음 · 학생 이름 · 번호 없음
--  되돌리기: 237 의 class_file_gate 를 다시 실행 · 트리거는 drop trigger class_files_pdf_open on public.class_files
-- ============================================================

alter table public.class_files alter column pdf_open set default true;
update public.class_files set pdf_open = true where pdf_open is not true;

/* 새로 들어가거나 고쳐지는 줄은 늘 true — 코치룸 · 보관함 · 지난주 불러오기 · 과정 복사 모두 */
create or replace function public._class_files_pdf_open()
returns trigger language plpgsql as $$
begin
  new.pdf_open := true;
  return new;
end;
$$;
drop trigger if exists class_files_pdf_open on public.class_files;
create trigger class_files_pdf_open before insert or update on public.class_files
  for each row execute function public._class_files_pdf_open();

/* 받기 관문 — 볼 수 있고(그 반 · 재원) 파일이 있으면 받기 */
create or replace function public.class_file_gate(p_code text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g jsonb;
begin
  g := public._class_file_see(p_code, p_id);
  if coalesce((g ->> 'ok')::boolean, false) is not true then return g; end if;
  if nullif(g ->> 'path', '') is null then return jsonb_build_object('ok', false, 'reason', 'nofile'); end if;
  return jsonb_build_object('ok', true, 'path', g ->> 'path', 'name', g ->> 'name', 'ext', g ->> 'ext');
end;
$$;
revoke all on function public.class_file_gate(text, uuid) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.class_file_gate(text, uuid) to service_role';
  end if;
end $$;


-- ============================================================
--  확인 — 모두 true (숫자만)
-- ============================================================
select 1 as n, 'pdf_open 기본값 true' as what,
       (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'class_files' and column_name = 'pdf_open' and column_default = 'true'))::text as ok
union all select 2, '파일 ' || (select count(*) from public.class_files) || '개 모두 받기 가능(false 0개)', (not exists (select 1 from public.class_files where pdf_open is not true))::text
union all select 3, '새 줄은 늘 true (트리거)', (exists (select 1 from pg_trigger where tgname = 'class_files_pdf_open' and tgrelid = 'public.class_files'::regclass))::text
union all select 4, '받기 관문 = 파일이 있으면 받기 (pdf_open 안 봄)', (position('''open''' in pg_get_functiondef('public.class_file_gate(text, uuid)'::regprocedure)) = 0 and position('path' in pg_get_functiondef('public.class_file_gate(text, uuid)'::regprocedure)) > 0)::text
union all select 5, '익명은 받기 관문 직접 못 부름', (not has_function_privilege('anon', 'public.class_file_gate(text, uuid)', 'execute'))::text
order by 1;
