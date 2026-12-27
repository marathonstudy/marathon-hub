-- ============================================================
--  마라톤 코치룸 — 온라인 → 현강 기능 반영 (migration-235-online-to-hyeongang.sql · 20261227l)
--
--  ★ 실행 순서 — ① git push → ② (234 · move-week-notes-1228 다음에) 이 SQL → ③ 맨 아래 확인 줄이 모두 true
--  여러 번 실행해도 안전하다. 표 · 학생 · 기록은 바꾸지 않는다(함수 하나만 다시 만듦). 함수 배포 없음. 문자 · 알림톡 없음.
--
--  러닝노트 「🏅 우수 수행」을 현강 학생 「내 정보」 탭에도 붙였다(화면 쪽 · 서버 hub_best · staff_best 는 원래 반 종류를 보지 않음).
--  사진의 예전 길(함수 online-best → hub_best_file)만 온라인 학생으로 막혀 있어서, 현강 반 학생(반이 있는 학생)도 자기 링크로 받게 한다.
--    · 그대로 — 자기 링크 코드로만 · 보관한 학생 아님 · 직원이 숨긴 제출 · 사진은 안 줌(_best_file) · service_role 로만 부름
--  되돌리기: migration-126-online-best-note.sql 의 hub_best_file 부분만 다시 실행
-- ============================================================

create or replace function public.hub_best_file(p_code text, p_key text, p_i int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  /* 20261227l — 온라인 학생 + 현강 반 학생(반 이름이 있는 학생) */
  if not (public._is_online_student(s.id)
          or exists (select 1 from public.classes c where c.name = s.class_name and coalesce(c.kind, '') <> 'online' and not coalesce(c.archived, false))) then
    return jsonb_build_object('ok', false, 'reason', 'auth');
  end if;
  return public._best_file(s.id, p_key, p_i, false);
end;
$$;
revoke all on function public.hub_best_file(text, text, int) from public, anon, authenticated;
grant execute on function public.hub_best_file(text, text, int) to service_role;

/* ---------- 확인 (모두 true) ---------- */
select 1 as no, '우수 수행 사진 — 현강 반 학생도 받음(함수 정의)' as what,
       (position('kind, '''') <> ''online''' in pg_get_functiondef('public.hub_best_file(text, text, int)'::regprocedure)) > 0)::text as ok
union all
select 2, '우수 수행 사진 — 바깥(anon · authenticated)은 못 부름',
       (not has_function_privilege('anon', 'public.hub_best_file(text, text, int)', 'execute')
        and not has_function_privilege('authenticated', 'public.hub_best_file(text, text, int)', 'execute'))::text
union all
select 3, '우수 수행 · 관리 서버 함수 있음(hub_best · staff_best · online_mark_set)',
       (to_regprocedure('public.hub_best(text)') is not null and to_regprocedure('public.staff_best(uuid)') is not null
        and to_regprocedure('public.online_mark_set(uuid, text, text, text)') is not null)::text;
