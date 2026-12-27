-- ============================================================
--  migration-228-photo-cards.sql — 미제출 학생 사진 명단 (운영진 과제 현황 문자 링크) · 반 이름 확인 목록 (20261227d)
--
--  ★ 실행 순서 — ① git push → ② migration-227 (아직이면 221~227 차례로) → ③ 이 SQL → (함수 배포 없음)
--    여러 번 실행해도 안전. 맨 아래 「확인」 줄이 모두 true 여야 한다.
--    그 아래 「걸리는 반 이름 목록」은 확인만 — 아무것도 지우거나 바꾸지 않는다.
--
--  1. miss_cards — 운영진 문자를 보낼 때 그 반 미제출 학생 명단을 한 줄로 남긴다 (학생 id 만 · 이름 · 번호 없음)
--     읽기는 직원만 (RLS · is_staff) · 쓰기는 서버 함수만 (hw_status_prepare · service_role)
--     문자에는 「미제출 n명 사진 명단 보기」 + 코치룸 주소 #miss=<명단 번호(추측할 수 없는 uuid)> 만 들어간다
--     그 주소는 코치룸 안에서만 열린다 — 직원 로그인 전에는 로그인 화면 · 직원이 아니면 명단을 읽을 수 없다(빈 화면)
--  2. hw_status_prepare (069 · 076 「수업 전 운영진 과제 현황」) — 글 맨 끝에 사진 명단 줄 (그 반에 미제출 학생이 있을 때만)
--     미제출 = 이번 기간 과제가 있고(전체 > 0) 다 내지 않은 학생 (앱 기록을 아는 학생만 · 그 수업일 명단 학생만)
--     미리보기(dry)에는 「(보낼 때 주소가 붙어요)」 · 받는 사람 · 보내는 때 · 밤 규칙 · 나눠 보내기는 그대로
--  3. 사진 자체는 그대로 student_profile (035 · 093) — 직원만 읽는 표 · 공개 주소가 아예 없다 (버킷 · 링크로 열 수 없음)
-- ============================================================

-- ------------------------------------------------------------
--  1. 명단
-- ------------------------------------------------------------
create table if not exists public.miss_cards (
  id          uuid primary key default gen_random_uuid(),
  class_name  text not null,
  day         date not null,
  sids        uuid[] not null default '{}',
  created_at  timestamptz not null default now()
);
create index if not exists miss_cards_day on public.miss_cards (day);
alter table public.miss_cards enable row level security;
drop policy if exists miss_cards_staff_read on public.miss_cards;
create policy miss_cards_staff_read on public.miss_cards for select to authenticated using (public.is_staff());
revoke insert, update, delete on public.miss_cards from anon, authenticated;

create or replace function public._admin_url()
returns text language sql immutable as $$ select 'https://marathonstudy.github.io/marathon-hub/admin/'::text $$;

/* 그 반 그 수업일 미제출 학생 (덜 낸 순 · 같은 비율이면 이름 순) */
create or replace function public._miss_card_sids(p_class text, p_day date, p_items jsonb)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x.sid order by x.ratio, x.nm), '{}'::uuid[])
    from (
      select (i ->> 'id')::uuid as sid,
             coalesce((i ->> 'done')::numeric, 0) / nullif((i ->> 'total')::numeric, 0) as ratio,
             coalesce(st.name, '') as nm
        from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) i
        join public.students st on st.id::text = i ->> 'id'
       where coalesce((i ->> 'known')::boolean, true)
         and coalesce((i ->> 'total')::int, 0) > 0
         and coalesce((i ->> 'done')::int, 0) < (i ->> 'total')::int
         and exists (select 1 from public._note_students(p_class, p_day) s where s.id = st.id)
    ) x;
$$;
revoke all on function public._miss_card_sids(text, date, jsonb) from public, anon, authenticated;

-- ------------------------------------------------------------
--  2. 운영진 과제 현황 문자 끝에 사진 명단 줄 (076 의 hw_status_prepare 를 그 자리에서 고친다)
-- ------------------------------------------------------------
do $do$
declare
  sig regprocedure := 'public.hw_status_prepare(timestamptz, jsonb, text, text, boolean)'::regprocedure;
  def text := pg_get_functiondef(sig);
  a1 text := 'b uuid; lid uuid; nid bigint; seen text[]; k int;';
  a2 text := '    people := coalesce(';
  a3 text := '    if nid is null then continue; end if;';
  cnt int;
begin
  if position('/* 228 사진 명단 */' in def) > 0 then return; end if;
  foreach cnt in array array[(length(def) - length(replace(def, a1, ''))) / length(a1),
                             (length(def) - length(replace(def, a2, ''))) / length(a2),
                             (length(def) - length(replace(def, a3, ''))) / length(a3)] loop
    if cnt <> 1 then raise exception '228 — hw_status_prepare 모양이 예상과 달라요 (고치지 않음)'; end if;
  end loop;
  def := replace(def, a1, a1 || ' mc uuid; ms uuid[]; nt int;   /* 228 사진 명단 */');
  def := replace(def, a2,
    '    ms := public._miss_card_sids(c.name, d, p_items -> c.name);' || E'\n' ||
    '    nt := coalesce(array_length(texts, 1), 0);' || E'\n' ||
    '    if nt > 0 and coalesce(array_length(ms, 1), 0) > 0 then' || E'\n' ||
    '      texts[nt] := texts[nt] || E''\n\n'' || ''미제출 '' || array_length(ms, 1) || ''명 사진 명단 보기'' || E''\n'' ||' || E'\n' ||
    '                   case when coalesce(p_dry, false) then ''(보낼 때 주소가 붙어요)'' else ''{MISSCARD}'' end;' || E'\n' ||
    '    end if;' || E'\n' || a2);
  def := replace(def, a3, a3 || E'\n' ||
    '    if nt > 0 and coalesce(array_length(ms, 1), 0) > 0 then' || E'\n' ||
    '      insert into public.miss_cards (class_name, day, sids) values (c.name, d, ms) returning id into mc;' || E'\n' ||
    '      texts[nt] := replace(texts[nt], ''{MISSCARD}'', public._admin_url() || ''#miss='' || mc::text);' || E'\n' ||
    '    end if;');
  execute def;
end
$do$;
revoke all on function public.hw_status_prepare(timestamptz, jsonb, text, text, boolean) from public, anon, authenticated;
grant execute on function public.hw_status_prepare(timestamptz, jsonb, text, text, boolean) to service_role;


-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '사진 명단 표 (직원만 읽기)' as what, (to_regclass('public.miss_cards') is not null and exists (select 1 from pg_policies where tablename = 'miss_cards' and policyname = 'miss_cards_staff_read'))::text as ok
union all select '명단 표 — 화면에서 직접 쓰기 막힘', (not has_table_privilege('authenticated', 'public.miss_cards', 'insert'))::text
union all select '운영진 문자 — 사진 명단 줄', (position('/* 228 사진 명단 */' in pg_get_functiondef('public.hw_status_prepare(timestamptz, jsonb, text, text, boolean)'::regprocedure)) > 0)::text
union all select '227 먼저 (반 이름 고르기만)', (exists (select 1 from pg_trigger where tgname = 'students_class_check'))::text;

-- ============================================================
--  걸리는 반 이름 목록 — 확인만 (지우거나 바꾸지 않음) · 0줄이면 걸리는 반 없음
--    학생(퇴원 아님)의 반 이름이 classes 에 없거나 보관된 반이면 나온다 → 코치룸에서 그 학생들의 반을 골라 옮겨 주세요
-- ============================================================
select s.class_name as "반 이름", count(*) as "학생 수",
       case when k.name is null then 'classes 에 없음' else '보관된 반' end as "왜"
  from public.students s
  left join public.classes k on k.name = s.class_name
 where coalesce(btrim(s.class_name), '') <> '' and not coalesce(s.archived, false)
   and (k.name is null or coalesce(k.archived, false))
 group by s.class_name, k.name
 order by 1;
