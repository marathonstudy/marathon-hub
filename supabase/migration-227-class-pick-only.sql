-- ============================================================
--  migration-227 — 반 이름은 고르기만 (20261227c)
--  ★ 실행 순서 — ① git push → ② 이 SQL → (함수 배포 없음)
--  · 왜 — 학생 추가 · 수정 · 엑셀 넣기에서 반 이름을 손으로 적으면(예: 있는 반과 조금 다른 이름) 설정(요일 · 첫 수업일) 없는 새 반이
--    저절로 생겨(009 의 students_class_ensure) 레포트 발송에서 그 학생들이 빠졌다
--  · 이제
--    ① 화면에서 학생을 저장할 때(학생 표에 바로 쓰기) 반 이름이 classes 에 없거나 보관된 반이면 거절(쉬운 문구)
--       반을 바꾸지 않은 저장(이름 · 번호만 고침)은 그대로 · 반 없음(빈칸)은 그대로
--       서버 함수(앱 반 배정 · 온라인 반 가져오기 · 결산 등 security definer)가 넣는 학생은 그대로(그 함수들이 반을 먼저 만든다)
--    ② 화면에서 classes 표에 바로 반을 넣는 길을 닫음 — 새 반은 「반 관리 → 새 반 만들기」(class_create)에서만
--    ③ class_create — 현강 반은 수업 요일 · 시작 · 끝 시각 · 개강일 · 종강일이 모두 있어야 만든다(온라인 반은 지금처럼)
--  · 지우는 것 없음 · 있던 반 · 학생 그대로 · 다시 실행해도 안전
-- ============================================================

/* ---------- ① 학생 저장 — 없는 반 · 보관된 반 거절 ----------
   security definer 가 아닌 함수 — current_user 가 화면(authenticated)일 때만 본다.
   서버 함수(security definer · 주인 권한) · SQL Editor 에서 넣는 학생은 그대로 지나간다. */
create or replace function public._student_class_check()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  nm text := btrim(coalesce(new.class_name, ''));
  ar boolean;
begin
  if current_user <> 'authenticated' then return new; end if;
  if nm = '' then return new; end if;
  if tg_op = 'UPDATE' and nm = btrim(coalesce(old.class_name, '')) then return new; end if;
  select c.archived into ar from public.classes c where c.name = nm;
  if not found then
    raise exception using errcode = 'P0001',
      message = '없는 반입니다: ' || nm || ' — 반은 목록에서 고르기만 할 수 있어요. 새 반은 「반 관리 → 새 반 만들기」에서 먼저 만들어 주세요.';
  end if;
  if ar then
    raise exception using errcode = 'P0001',
      message = '보관된 반입니다: ' || nm || ' — 반 관리에서 되살리거나 다른 반을 골라 주세요.';
  end if;
  return new;
end;
$$;

drop trigger if exists students_class_check on public.students;
create trigger students_class_check before insert or update of class_name on public.students
  for each row execute function public._student_class_check();


/* ---------- ② 화면에서 classes 에 바로 넣기 닫기 (새 반은 class_create 만) ---------- */
drop policy if exists classes_staff_insert on public.classes;


/* ---------- ③ class_create — 현강 반은 요일 · 시각 · 개강일 · 종강일 필수 ----------
   222 의 함수를 통째로 다시 만들지 않고 요일 확인 줄 바로 뒤에 한 줄만 넣는다(이미 있으면 건너뜀) */
do $$
declare
  d text := pg_get_functiondef('public.class_create(text, text, integer, text, text, date, date, bigint, text)'::regprocedure);
  a text := E'if p_dow is not null and p_dow not between 0 and 6 then raise exception ''요일을 골라 주세요.''; end if;';
  b text := E'\n  if kd = '''' and (p_dow is null or st is null or en is null or p_first is null or p_end_on is null) then raise exception ''현강 반은 수업 요일 · 시작 시각 · 끝 시각 · 개강일 · 종강일을 모두 넣어야 만들 수 있어요.''; end if;   /* 227 — 현강 필수 칸 */';
  n int;
begin
  if position('227 — 현강 필수 칸' in d) > 0 then return; end if;
  n := (char_length(d) - char_length(replace(d, a, ''))) / char_length(a);
  if n <> 1 then raise exception 'class_create 에서 넣을 자리를 찾지 못했습니다(%개)', n; end if;
  execute replace(d, a, a || b);
end;
$$;


/* ---------- 확인 — 네 줄 모두 true ---------- */
select 1 as no, '학생 저장 반 확인 트리거' as what, exists (select 1 from pg_trigger where tgname = 'students_class_check') as ok
union all select 2, '화면에서 classes 바로 넣기 닫힘', not exists (select 1 from pg_policies where tablename = 'classes' and policyname = 'classes_staff_insert')
union all select 3, 'class_create 현강 필수 칸', position('227 — 현강 필수 칸' in pg_get_functiondef('public.class_create(text, text, integer, text, text, date, date, bigint, text)'::regprocedure)) > 0
union all select 4, '확인 함수는 화면 권한으로(주인 권한 아님)', not (select prosecdef from pg_proc where proname = '_student_class_check')
order by no;
