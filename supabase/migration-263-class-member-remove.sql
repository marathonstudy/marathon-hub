/* ============================================================
   migration-263 — 학생 카드 「추가 반」 빼기 · 가져오기 미리보기 「현강 학생」 셈 (20270101h · 262 다음 · 다시 실행해도 안전 · 문자 · 알림톡 없음)

   1. 추가 반 빼기 — 앱 반 가져오기(app_roster_import)가 이미 있는 학생에게 더한 반(class_members)을 직원이 학생 카드에서 뺄 수 있게
      class_member_remove(학생, 반) — 직원만 · 기본 반(students.class_name)은 못 뺌 · 반 소속 한 줄만 지움(과제 · 앱 기록 · 사진 · 상담 · 레포트는 그대로)
      누가 · 언제 뺐는지 class_member_log 에 남김(뺀 줄의 넣은 사람 · 넣은 때 · 앱 반 번호도 같이 — 되살릴 때 씀) · class_member_log_of(학생) 직원만
      student_class_opts(107) 의 also(추가 반 이름)는 그대로 — 학생 카드가 이것으로 「추가 반」 줄을 그림
   2. 「현강 학생 n명」 — 여러 반 미리보기(app_roster_preview_many · 114)가 _online_only 가 아닌 학생을 모두 현강으로 셌다
      _online_only 는 「반이 하나라도 현강이면 현강」 규칙이라 반이 비어 있는 학생(기본 반 없음 · 추가 반 없음)도 「온라인만은 아님」 → 현강으로 들어감
      → 현강 반(현강 종류 반이 기본 반 또는 추가 반)이 있는 학생만 현강(_has_live_class) · 반 없는 학생은 따로(noclass) · 「현강 반에 연결」 판단도 현강 학생 수로
      _online_only 자체(동기화 간격 · 옛 기록 순서에 씀)는 그대로
   지우는 문장: class_member_remove 의 class_members 한 줄(반 소속)만 · 학생 · 기록 · 사진은 지우지 않음
   되돌리기: git revert · DB 는 114 의 app_roster_preview_many 를 다시 실행(새 함수 · 표는 남아도 안 씀)
   ============================================================ */

/* ---------- 1. 추가 반 빼기 ---------- */
create table if not exists public.class_member_log (
  id          bigserial primary key,
  class_name  text not null,
  student_id  uuid not null references public.students(id) on delete cascade,
  app_class_id bigint,
  added_by    text not null default '',
  added_at    timestamptz,
  removed_by  text not null default '',
  removed_at  timestamptz not null default now()
);
create index if not exists class_member_log_student_idx on public.class_member_log (student_id, removed_at desc);
alter table public.class_member_log enable row level security;
revoke all on public.class_member_log from public, anon, authenticated;
grant select, insert on public.class_member_log to service_role;

create or replace function public.class_member_remove(p_student uuid, p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text := coalesce(auth.jwt() ->> 'email', ''); base text; m public.class_members;
begin
  if not public.is_staff() then raise exception '운영진만 할 수 있습니다'; end if;
  select class_name into base from public.students where id = p_student;
  if not found then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  if coalesce(p_class, '') = '' or p_class = coalesce(base, '') then return jsonb_build_object('ok', false, 'reason', 'base'); end if;   -- 기본 반은 「정보 수정」에서
  delete from public.class_members where student_id = p_student and class_name = p_class returning * into m;
  if m.student_id is null then return jsonb_build_object('ok', false, 'reason', 'gone'); end if;
  insert into public.class_member_log (class_name, student_id, app_class_id, added_by, added_at, removed_by)
  values (m.class_name, m.student_id, m.app_class_id, m.added_by, m.added_at, who);
  return jsonb_build_object('ok', true, 'class', m.class_name);
end;
$$;
revoke all on function public.class_member_remove(uuid, text) from public, anon;
grant execute on function public.class_member_remove(uuid, text) to authenticated;

/* 뺀 기록 — 학생 카드 「추가 반」 줄 아래(최근 5개 · 누가 · 언제) · 직원만 */
create or replace function public.class_member_log_of(p_student uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(jsonb_build_object('class', x.class_name, 'by', x.removed_by, 'at', x.removed_at) order by x.removed_at desc)
      from (select * from public.class_member_log where student_id = p_student order by removed_at desc limit 5) x), '[]'::jsonb) end;
$$;
revoke all on function public.class_member_log_of(uuid) from public, anon;
grant execute on function public.class_member_log_of(uuid) to authenticated;

/* ---------- 2. 현강 학생 · 반 없는 학생 ---------- */
create or replace function public._has_live_class(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.students s join public.classes c on c.name = s.class_name where s.id = p_student and coalesce(c.kind, '') <> 'online')
      or exists (select 1 from public.students s where s.id = p_student and coalesce(s.class_name, '') <> '' and not exists (select 1 from public.classes c where c.name = s.class_name))
      or exists (select 1 from public.class_members m join public.classes c on c.name = m.class_name where m.student_id = p_student and coalesce(c.kind, '') <> 'online');
$$;
revoke all on function public._has_live_class(uuid) from public, anon, authenticated;

create or replace function public._no_class(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.students s where s.id = p_student and coalesce(btrim(s.class_name), '') = '')
     and not exists (select 1 from public.class_members m where m.student_id = p_student);
$$;
revoke all on function public._no_class(uuid) from public, anon, authenticated;

/* 여러 반 미리보기 (114 를 고침 — 현강 학생 셈 · 반 없는 학생 noclass) */
create or replace function public.app_roster_preview_many(p_items jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare it jsonb; pv jsonb; out jsonb := '[]'::jsonb; tgt text; live int; noc int; lcls text; tot int; md text; uids jsonb := '[]'::jsonb; ex public.classes;
begin
  if not public.is_staff() then raise exception '운영진만 할 수 있습니다'; end if;
  for it in select * from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) limit 40 loop
    tgt := left(btrim(regexp_replace(coalesce(it ->> 'target', it ->> 'title', ''), '\s+', ' ', 'g')), 30);
    if tgt = '' then continue; end if;
    pv := public.app_roster_preview(tgt, coalesce(it -> 'rows', '[]'::jsonb));
    /* 현강 학생 — 코치룸 학생과 이어진 줄 중 그 학생에게 현강 반(기본 반 · 추가 반)이 있음 · 반 없는 학생은 따로 */
    select count(*),
           count(*) filter (where jsonb_typeof(x -> 'student') = 'object' and public._has_live_class((x -> 'student' ->> 'id')::uuid)),
           count(*) filter (where jsonb_typeof(x -> 'student') = 'object' and public._no_class((x -> 'student' ->> 'id')::uuid))
      into tot, live, noc from jsonb_array_elements(pv -> 'rows') x;
    select s.class_name into lcls
      from jsonb_array_elements(pv -> 'rows') x join public.students s on s.id = (x -> 'student' ->> 'id')::uuid
      join public.classes c on c.name = s.class_name and coalesce(c.kind, '') <> 'online'
     group by s.class_name order by count(*) desc, s.class_name limit 1;
    md := case when tot > 0 and live * 10 >= tot * 6 and lcls is not null then 'link' else 'online' end;
    select * into ex from public.classes where name = tgt;
    uids := uids || coalesce((select jsonb_agg(x -> 'uid') from jsonb_array_elements(pv -> 'rows') x where x ->> 'status' = 'new'), '[]'::jsonb);
    out := out || jsonb_build_object('key', it ->> 'key', 'title', left(coalesce(it ->> 'title', ''), 80), 'target', tgt, 'mode', md,
      'live', live, 'noclass', noc, 'live_class', coalesce(lcls, ''), 'total', tot, 'new', (pv ->> 'new')::int, 'have', (pv ->> 'have')::int, 'suspect', (pv ->> 'suspect')::int,
      'relink', coalesce((pv ->> 'relink')::int, 0),
      'same', (select count(*) from jsonb_array_elements(pv -> 'rows') x where x ->> 'status' = 'same'),
      'exists', ex.name is not null, 'exists_kind', coalesce(ex.kind, ''), 'rows', pv -> 'rows');
  end loop;
  return jsonb_build_object('ok', true, 'items', out,
    'new_uniq', (select count(distinct u) from jsonb_array_elements_text(uids) u),
    'new_dup', jsonb_array_length(uids) - (select count(distinct u) from jsonb_array_elements_text(uids) u));
end;
$$;
revoke all on function public.app_roster_preview_many(jsonb) from public, anon;
grant execute on function public.app_roster_preview_many(jsonb) to authenticated;

-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '추가 반 빼기(class_member_remove) · 뺀 기록(class_member_log)' as what,
       (to_regprocedure('public.class_member_remove(uuid, text)') is not null and to_regclass('public.class_member_log') is not null
        and not has_function_privilege('anon', 'public.class_member_remove(uuid, text)', 'execute'))::text as ok
union all select '뺀 기록 보기(class_member_log_of) 직원만', (to_regprocedure('public.class_member_log_of(uuid)') is not null and not has_function_privilege('anon', 'public.class_member_log_of(uuid)', 'execute'))::text
union all select '현강 학생 · 반 없는 학생 따로(_has_live_class · _no_class)', (to_regprocedure('public._has_live_class(uuid)') is not null and to_regprocedure('public._no_class(uuid)') is not null
  and position('noclass' in pg_get_functiondef('public.app_roster_preview_many(jsonb)'::regprocedure)) > 0)::text;
