-- ============================================================
--  migration-230-photo-everywhere.sql — 학생 이름 옆 사진 (직원 화면) · 직원 문자 「사진 명단 보기」 (20261227f)
--
--  ★ 실행 순서 — ① git push → ② migration-228 · 229 (아직이면 221~229 차례로) → ③ 이 SQL → ④ 함수 king-send 다시 배포
--    여러 번 실행해도 안전. 맨 아래 「확인」 줄이 모두 true 여야 한다.
--    학생 원본 사진(photo · thumb)은 읽기만 한다 — 고치거나 지우지 않는다.
--
--  1. 목록용 작은 사진(student_profile.mini · 64px) — 화면에 보이는 학생 것만 불러온다(face_minis)
--     · 있는 사진의 작은 사진은 코치룸이 열려 있을 때 조금씩 만들어 둔다(face_mini_todo → face_mini_save)
--     · 사진이 바뀌면(thumb 가 바뀌면) 작은 사진은 자동으로 비워지고(트리거) 다시 만들어진다 · pic_at = 사진이 바뀐 때(화면 캐시 열쇠)
--     · has_photo — 사진 있음 표시(사진 글자를 받지 않고도 동그라미를 그릴 수 있게)
--  2. 사진 명단(miss_cards)을 일반 명단으로 — 제목(title) · 어떤 명단이든 같은 사진 카드 화면(코치룸 #miss=…)
--     photo_list_make(제목, 반, 날짜, 학생 id 목록) → 코치룸 주소 (서버 함수 · king-send 만 부름)
--  3. 직원에게 가는 문자 끝에 「사진 명단 보기」
--     · 과제 현황(운영진) — 228 에서 붙인 명단에 제목(「반 · 12/28 과제 미제출」)
--     · 필기 알림(운영진) — 「필기 아직 안 낸 n명 사진 명단 보기」(그 반 · 그날 · 결석 아님 · 필기 안 냄)
--     · 주간 우수자 목록(운영진) — 함수 king-send 가 photo_list_make 로 붙인다(다시 배포 필요)
--     명단에는 학생 id 만 — 이름 · 번호 · 사진은 문자에 없다(직원 로그인 뒤 코치룸에서만 보임)
-- ============================================================

-- ------------------------------------------------------------
--  1. 작은 사진
-- ------------------------------------------------------------
alter table public.student_profile add column if not exists mini text;
alter table public.student_profile add column if not exists pic_at timestamptz;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'student_profile' and column_name = 'has_photo') then
    execute 'alter table public.student_profile add column has_photo boolean generated always as (coalesce(thumb, '''') <> '''') stored';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'student_profile_mini_check') then
    execute 'alter table public.student_profile add constraint student_profile_mini_check check (mini is null or (mini like ''data:image/jpeg;base64,%'' and length(mini) <= 12000))';
  end if;
end $$;
update public.student_profile set pic_at = updated_at where pic_at is null and coalesce(thumb, '') <> '';

create or replace function public._profile_pic_touch()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(new.thumb, '') <> '' then new.pic_at := now(); end if;
    new.mini := null;
  elsif new.thumb is distinct from old.thumb then
    new.mini := null;
    new.pic_at := case when coalesce(new.thumb, '') <> '' then now() end;
  end if;
  return new;
end $$;
drop trigger if exists student_profile_pic_touch on public.student_profile;
create trigger student_profile_pic_touch before insert or update of thumb on public.student_profile
  for each row execute function public._profile_pic_touch();

/* 화면에 보이는 학생들의 작은 사진 (작은 사진이 아직 없으면 96px 사진) — 직원만 · 한 번에 200명까지 */
create or replace function public.face_minis(p_ids uuid[])
returns table (student_id uuid, mini text, pic_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return query
    select p.student_id, coalesce(nullif(p.mini, ''), p.thumb), p.pic_at
      from public.student_profile p
     where p.student_id = any((coalesce(p_ids, '{}'::uuid[]))[1:200]) and coalesce(p.thumb, '') <> '';
end $$;
revoke all on function public.face_minis(uuid[]) from public, anon;
grant execute on function public.face_minis(uuid[]) to authenticated;

/* 작은 사진이 아직 없는 사진 몇 개 (코치룸이 64px 로 줄여 face_mini_save 로 돌려준다) */
create or replace function public.face_mini_todo(p_limit int default 20)
returns table (student_id uuid, thumb text, pic_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  return query
    select p.student_id, p.thumb, p.pic_at from public.student_profile p
     where coalesce(p.thumb, '') <> '' and p.mini is null
     order by p.pic_at desc nulls last limit greatest(1, least(coalesce(p_limit, 20), 50));
end $$;
revoke all on function public.face_mini_todo(int) from public, anon;
grant execute on function public.face_mini_todo(int) to authenticated;

/* 작은 사진 저장 — 그 사이 사진이 바뀌었으면(pic_at 다름) 저장하지 않는다 · 원본(photo · thumb) · 고친 때(updated_at)는 그대로 */
create or replace function public.face_mini_save(p_student uuid, p_mini text, p_pic_at timestamptz)
returns boolean language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  if p_mini is null or p_mini not like 'data:image/jpeg;base64,%' or length(p_mini) > 12000 then return false; end if;
  update public.student_profile set mini = p_mini
   where student_id = p_student and coalesce(thumb, '') <> '' and pic_at is not distinct from p_pic_at;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.face_mini_save(uuid, text, timestamptz) from public, anon;
grant execute on function public.face_mini_save(uuid, text, timestamptz) to authenticated;

-- ------------------------------------------------------------
--  2. 사진 명단 — 제목 붙은 일반 명단
-- ------------------------------------------------------------
alter table public.miss_cards add column if not exists title text not null default '';
alter table public.miss_cards alter column class_name set default '';

create or replace function public.photo_list_make(p_title text, p_class text, p_day date, p_sids uuid[])
returns text language plpgsql volatile security definer set search_path = public as $$
declare id uuid; ids uuid[];
begin
  select coalesce(array_agg(x order by o), '{}') into ids
    from (select distinct on (x) x, o from unnest(coalesce(p_sids, '{}')) with ordinality u(x, o)
           where exists (select 1 from public.students s where s.id = u.x) order by x, o) q;
  if cardinality(ids) = 0 then return ''; end if;
  insert into public.miss_cards (class_name, day, sids, title)
  values (coalesce(p_class, ''), coalesce(p_day, (now() at time zone 'Asia/Seoul')::date), ids[1:300], left(coalesce(btrim(p_title), ''), 80))
  returning miss_cards.id into id;
  return public._admin_url() || '#miss=' || id::text;
end $$;
revoke all on function public.photo_list_make(text, text, date, uuid[]) from public, anon, authenticated;
grant execute on function public.photo_list_make(text, text, date, uuid[]) to service_role;

-- ------------------------------------------------------------
--  3. 직원 문자 끝에 사진 명단
-- ------------------------------------------------------------
/* 3-1 과제 현황(운영진) — 228 이 붙인 명단에 제목 */
do $do$
declare
  sig regprocedure := 'public.hw_status_prepare(timestamptz, jsonb, text, text, boolean)'::regprocedure;
  def text := pg_get_functiondef(sig);
  a1 text := 'insert into public.miss_cards (class_name, day, sids) values (c.name, d, ms) returning id into mc;';
begin
  if position('/* 230 제목 */' in def) > 0 then return; end if;
  if (length(def) - length(replace(def, a1, ''))) / length(a1) <> 1 then
    raise exception '230 — hw_status_prepare 모양이 예상과 달라요 (228 을 먼저 실행해 주세요)';
  end if;
  def := replace(def, a1, 'insert into public.miss_cards (class_name, day, sids, title) values (c.name, d, ms, c.name || '' · '' || to_char(d, ''FMMM/FMDD'') || '' 과제 미제출'') returning id into mc;   /* 230 제목 */');
  execute def;
end
$do$;
revoke all on function public.hw_status_prepare(timestamptz, jsonb, text, text, boolean) from public, anon, authenticated;
grant execute on function public.hw_status_prepare(timestamptz, jsonb, text, text, boolean) to service_role;

/* 3-2 필기 알림(운영진) — 끝에 「필기 아직 안 낸 n명 사진 명단 보기」 */
do $do$
declare
  sig regprocedure := 'public._note_prepare(timestamptz, text, boolean, text, text)'::regprocedure;
  def text := pg_get_functiondef(sig);
  a1 text := 'rl boolean; need text; body text; link text; cls text;';
  a2 text := '    /* 운영진 — 담당 운영진';
  a3 text := $a$'#{QR 링크}', qr), '#{이름}', x.name);$a$;
  cnt int;
begin
  if position('/* 230 사진 명단 */' in def) > 0 then return; end if;
  foreach cnt in array array[(length(def) - length(replace(def, a1, ''))) / length(a1),
                             (length(def) - length(replace(def, a2, ''))) / length(a2),
                             (length(def) - length(replace(def, a3, ''))) / length(a3)] loop
    if cnt <> 1 then raise exception '230 — _note_prepare 모양이 예상과 달라요 (고치지 않음)'; end if;
  end loop;
  def := replace(def, a1, a1 || ' pl text; plids uuid[];   /* 230 사진 명단 */');
  def := replace(def, a2,
    '    pl := null;' || E'\n' ||
    '    plids := (select coalesce(array_agg(s.id order by s.name), ''{}''::uuid[]) from public._note_students(c.name, d) s where not s.absent and not s.done);' || E'\n' || a2);
  def := replace(def, a3, a3 || E'\n' ||
    '        if cardinality(plids) > 0 then' || E'\n' ||
    '          if pl is null then pl := public.photo_list_make(c.name || '' · '' || to_char(d, ''FMMM/FMDD'') || '' 필기 미제출'', c.name, d, plids); end if;' || E'\n' ||
    '          if pl <> '''' then txt := txt || E''\n\n'' || ''필기 아직 안 낸 '' || cardinality(plids) || ''명 사진 명단 보기'' || E''\n'' || pl; end if;' || E'\n' ||
    '        end if;');
  execute def;
end
$do$;
revoke all on function public._note_prepare(timestamptz, text, boolean, text, text) from public, anon, authenticated;


-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '작은 사진 칸 · 사진 있음 표시 · 바뀐 때' as what,
       (select count(*) = 3 from information_schema.columns where table_schema = 'public' and table_name = 'student_profile' and column_name in ('mini', 'has_photo', 'pic_at'))::text as ok
union all select '사진이 바뀌면 작은 사진 비움(트리거)', exists (select 1 from pg_trigger where tgname = 'student_profile_pic_touch')::text
union all select '작은 사진 읽기 · 만들기 — 직원만 · 사진 명단은 읽기만',
       (to_regprocedure('public.face_minis(uuid[])') is not null and to_regprocedure('public.face_mini_save(uuid, text, timestamptz)') is not null
        and not has_function_privilege('anon', 'public.face_minis(uuid[])', 'execute')
        and not exists (select 1 from pg_policies where tablename = 'miss_cards' and cmd <> 'SELECT'))::text
union all select '사진 명단 제목 · 만들기는 서버만',
       (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'miss_cards' and column_name = 'title')
        and not has_function_privilege('authenticated', 'public.photo_list_make(text, text, date, uuid[])', 'execute'))::text
union all select '과제 현황 · 필기 알림(운영진) 문자에 사진 명단',
       (position('/* 230 제목 */' in pg_get_functiondef('public.hw_status_prepare(timestamptz, jsonb, text, text, boolean)'::regprocedure)) > 0
        and position('/* 230 사진 명단 */' in pg_get_functiondef('public._note_prepare(timestamptz, text, boolean, text, text)'::regprocedure)) > 0)::text;

-- 작은 사진 만들 남은 수 (숫자만 — 코치룸을 열어 두면 줄어든다)
select count(*) filter (where coalesce(thumb, '') <> '') as "사진 있는 학생",
       count(*) filter (where coalesce(thumb, '') <> '' and mini is null) as "작은 사진 아직"
  from public.student_profile;
