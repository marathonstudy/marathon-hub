-- ============================================================
--  migration-248 — 복습테스트 시험지 QR 하나 → 「내 점수 입력하기」 (20261228o · 247 다음)
--
--  실행: Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--  무엇을:
--   · QR 주소 — 현강 묶음: /me/score/?g=묶음 코드 · 묶음에 안 든 반: /me/score/?c=반 코드 (추측 못 하는 코드 · 코치룸에서 다시 만들기)
--   · 학생: 반 고르기(묶음) → 이름 고르기(가린 이름 · 보관 안 한 학생) → 휴대폰 번호 뒤 4자리(학생 번호 · 없으면 학부모 번호)
--     맞으면 그 학생 「점수 열쇠」만 돌려줌 — 점수 입력에만 쓰임(러닝노트 열람 권한 아님)
--     틀림: 같은 기기 · 같은 반 10분에 5번 → 10분 잠금 · 같은 학생 10분에 10번 → 10분 잠금 (서버에서 셈)
--   · 점수 칸: 그 반 오늘 · 어제 수업의 켜진 복습테스트(빼기 · 결석 등 직접 정한 미응시 시험은 빼고) → 맞은 개수
--     저장은 지금 복습테스트 제출과 같은 표(review_submissions · source student) — 코치룸 · 레포트에 그대로
--     고치기는 수업 다음 날 자정까지 · 선생님이 넣거나 고친 기록은 잠김
--   · 예전 공용 입구(student_entry_* · student_login · 171 에서 닫음)는 그대로 닫혀 있다 · 수업 끝 문자 링크도 그대로(개인 링크)
--  되돌리기: 화면은 git revert. DB 는 함수 실행 권한만 거두면 된다:
--    revoke execute on function public.score_open(text, text, text[], text[]), public.score_names(text, text, text),
--      public.score_login(text, text, text, uuid[], text, text), public.score_tests(text, text, text),
--      public.score_submit(text, text, text, jsonb) from anon, authenticated;
-- ============================================================

/* ---------- 1. 칸 · 표 ---------- */
alter table public.hg_groups add column if not exists score_code text;
alter table public.classes   add column if not exists score_code text;
create unique index if not exists hg_groups_score_code_key on public.hg_groups (score_code) where score_code is not null;
create unique index if not exists classes_score_code_key   on public.classes (score_code) where score_code is not null;

/* 학생 점수 열쇠 — 점수 입력에만 · 학생마다 하나 (여러 기기에서 같은 열쇠) */
create table if not exists public.score_keys (
  student_id uuid primary key references public.students(id) on delete cascade,
  key        text not null unique,
  made_at    timestamptz not null default now(),
  used_at    timestamptz
);
/* 번호 틀림 기록 · 잠금 (기기 = 이 화면이 만든 무작위 글자 · 번호는 남기지 않음) */
create table if not exists public.score_fails (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  device     text not null default '',
  class_name text not null default '',
  student_id uuid
);
create index if not exists score_fails_at_idx on public.score_fails (at);
create table if not exists public.score_locks (
  device     text not null,
  class_name text not null,
  until      timestamptz not null,
  primary key (device, class_name)
);
alter table public.score_keys  enable row level security;
alter table public.score_fails enable row level security;
alter table public.score_locks enable row level security;
revoke all on public.score_keys, public.score_fails, public.score_locks from anon, authenticated;

/* 설정 — 이름 전체 보이기(기본 꺼짐 = 가린 이름) */
insert into public.app_settings (key, value, updated_by) values ('score_qr', '{"full_name": false}'::jsonb, 'migration-248')
on conflict (key) do nothing;


/* ---------- 2. 도움 함수 ---------- */
create or replace function public._score_rand(n integer) returns text language sql volatile as $$
  select left(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), greatest(1, least(n, 64)));
$$;

/* 이름 가리기 — 정○빈 · 외자 이○ (설정 켜면 이름 전체) */
create or replace function public._score_name(p_name text) returns text language sql stable security definer set search_path = public as $$
  select case when coalesce((select (value ->> 'full_name')::boolean from public.app_settings where key = 'score_qr'), false) then btrim(p_name)
              when char_length(btrim(p_name)) >= 3 then left(btrim(p_name), 1) || '○' || right(btrim(p_name), 1)
              when char_length(btrim(p_name)) = 2 then left(btrim(p_name), 1) || '○'
              else '○' end;
$$;

/* QR 코드 → 반 목록 · 제목 (g 묶음 · c 반) */
create or replace function public._score_scope(p_kind text, p_code text, out classes text[], out title text)
language plpgsql stable security definer set search_path = public as $$
begin
  classes := '{}'; title := '';
  if coalesce(p_code, '') !~ '^[0-9a-f]{12}$' then return; end if;
  if p_kind = 'g' then
    select g.name, array(select m.class_name from public.hg_members m join public.classes c on c.name = m.class_name
                          where m.group_id = g.id and not coalesce(c.archived, false) order by m.sort, m.class_name)
      into title, classes from public.hg_groups g where g.score_code = p_code;
  elsif p_kind = 'c' then
    select c.name, array[c.name] into title, classes from public.classes c where c.score_code = p_code and not coalesce(c.archived, false);
  end if;
  classes := coalesce(classes, '{}'); title := coalesce(title, '');
end;
$$;

/* 점수 열쇠 → 학생 (그 QR 범위 안 · 보관 · 합쳐진 학생 아님) */
create or replace function public._score_who(p_kind text, p_code text, p_key text)
returns table (id uuid, name text, class_name text) language sql stable security definer set search_path = public as $$
  select s.id, s.name, btrim(s.class_name) from public.score_keys k join public.students s on s.id = k.student_id
   where coalesce(p_key, '') ~ '^[0-9a-f]{40}$' and k.key = p_key
     and not s.archived and to_jsonb(s) ->> 'merged_into' is null
     and btrim(s.class_name) = any((public._score_scope(p_kind, p_code)).classes);
$$;

create or replace function public._score_key_of(p_student uuid) returns text language plpgsql volatile security definer set search_path = public as $$
declare k text;
begin
  select key into k from public.score_keys where student_id = p_student;
  if k is null then
    insert into public.score_keys (student_id, key) values (p_student, public._score_rand(40)) on conflict (student_id) do nothing;
    select key into k from public.score_keys where student_id = p_student;
  end if;
  return k;
end;
$$;

/* 그 반 · 오늘 · 어제 수업의 켜진 시험 (빼기 · 직접 정한 미응시 빼고) */
create or replace function public._score_tests_for(p_student uuid, p_class text)
returns setof public.review_tests language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Seoul')::date;
begin
  return query
    select t.* from (select * from public._review_tests_on(p_class, today)
                     union all select * from public._review_tests_on(p_class, today - 1)) t
     where not t.off and coalesce(t.q_count, 0) >= 1
       and not exists (select 1 from public.review_absences a where a.test_id = t.id and a.student_id = p_student and not a.auto)
     order by t.lesson_date desc, t.sort_no, t.test_name;
end;
$$;

revoke all on function public._score_rand(integer), public._score_name(text), public._score_scope(text, text),
  public._score_who(text, text, text), public._score_key_of(uuid), public._score_tests_for(uuid, text) from public, anon, authenticated;


/* ---------- 3. 학생 화면 함수 (anon) ---------- */
/* QR 열기 — 제목 · 반 목록 · 이 기기에 기억한 열쇠 / 학생 개인 링크가 이 범위 학생이면 그 학생 */
create or replace function public.score_open(p_kind text, p_code text, p_keys text[] default '{}', p_hubs text[] default '{}')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare sc record; w record; k text; h text; s record;
begin
  select * into sc from public._score_scope(p_kind, p_code);
  if coalesce(array_length(sc.classes, 1), 0) = 0 then return jsonb_build_object('ok', false, 'reason', 'qr'); end if;
  foreach k in array (coalesce(p_keys, '{}'))[1:5] loop
    select * into w from public._score_who(p_kind, p_code, k) limit 1;
    if w.id is not null then
      /* 이 기기에 그 학생 개인 링크(학생 링크)도 있으면 「내 러닝노트에서 보기」 */
      h := (select x from unnest((coalesce(p_hubs, '{}'))[1:5]) x
             where coalesce(x, '') <> '' and char_length(x) <= 80 and coalesce(public._hub_role(x), '') = 'student'
               and (select y.id from public._hub_student(x) y limit 1) = w.id limit 1);
      return jsonb_build_object('ok', true, 'kind', p_kind, 'title', sc.title, 'classes', to_jsonb(sc.classes),
                                'known', jsonb_build_object('key', k, 'name', public._score_name(w.name), 'class', w.class_name, 'hub', h));
    end if;
  end loop;
  foreach h in array (coalesce(p_hubs, '{}'))[1:5] loop
    continue when coalesce(h, '') = '' or char_length(h) > 80;
    select * into s from public._hub_student(h) limit 1;
    continue when s.id is null or s.archived or coalesce(public._hub_role(h), '') <> 'student' or not (btrim(s.class_name) = any(sc.classes));
    continue when exists (select 1 from public.students x where x.id = s.id and to_jsonb(x) ->> 'merged_into' is not null);
    return jsonb_build_object('ok', true, 'kind', p_kind, 'title', sc.title, 'classes', to_jsonb(sc.classes),
                              'known', jsonb_build_object('key', public._score_key_of(s.id), 'name', public._score_name(s.name),
                                                          'class', btrim(s.class_name), 'hub', h));
  end loop;
  return jsonb_build_object('ok', true, 'kind', p_kind, 'title', sc.title, 'classes', to_jsonb(sc.classes), 'known', null);
end;
$$;

/* 이름 목록 — 가린 이름만 (같은 가린 이름은 한 줄로 · 번호로 가림) */
create or replace function public.score_names(p_kind text, p_code text, p_class text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare sc record; today date := (now() at time zone 'Asia/Seoul')::date;
begin
  select * into sc from public._score_scope(p_kind, p_code);
  if not (btrim(coalesce(p_class, '')) = any(sc.classes)) then return jsonb_build_object('ok', false, 'reason', 'qr'); end if;
  return jsonb_build_object('ok', true, 'names', coalesce((
    select jsonb_agg(jsonb_build_object('name', x.nm, 'ids', x.ids) order by x.nm)
      from (select public._score_name(s.name) as nm, array_agg(s.id order by s.id) as ids
              from public.students s
             where not s.archived and btrim(s.class_name) = btrim(p_class) and to_jsonb(s) ->> 'merged_into' is null
               and (s.left_on is null or s.left_on > today)
             group by 1) x), '[]'::jsonb));
end;
$$;

/* 번호 뒤 4자리 확인 → 점수 열쇠 */
create or replace function public.score_login(p_kind text, p_code text, p_class text, p_ids uuid[], p_last4 text, p_device text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare sc record; dev text := left(coalesce(nullif(btrim(p_device), ''), '-'), 40); cls text := btrim(coalesce(p_class, ''));
        lk timestamptz; hit uuid[]; nm text; n int; nophone boolean;
begin
  select * into sc from public._score_scope(p_kind, p_code);
  if not (cls = any(sc.classes)) then return jsonb_build_object('ok', false, 'reason', 'qr'); end if;
  delete from public.score_locks where until < now();
  delete from public.score_fails where at < now() - interval '1 day';
  select until into lk from public.score_locks where device = dev and class_name = cls;
  if lk is null then
    select max(f.at) + interval '10 minutes' into lk from public.score_fails f
     where f.student_id = any(coalesce(p_ids, '{}')) and f.at > now() - interval '10 minutes'
    having count(*) >= 10;
  end if;
  if lk is not null and lk > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked', 'wait', greatest(1, ceil(extract(epoch from lk - now()) / 60)::int));
  end if;
  if coalesce(p_last4, '') !~ '^[0-9]{4}$' or coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 5 then
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  /* 학생 번호 · 없으면 학부모 번호 */
  select array_agg(s.id), bool_and(coalesce(public._score_last4(s.student_phone, s.parent_phone), '') = '')
    into hit, nophone
    from public.students s
   where s.id = any(p_ids) and not s.archived and btrim(s.class_name) = cls and to_jsonb(s) ->> 'merged_into' is null
     and public._score_last4(s.student_phone, s.parent_phone) = p_last4;
  if coalesce(array_length(hit, 1), 0) = 1 then
    select name into nm from public.students where id = hit[1];
    return jsonb_build_object('ok', true, 'key', public._score_key_of(hit[1]), 'name', public._score_name(nm), 'class', cls);
  end if;
  if coalesce(array_length(hit, 1), 0) > 1 then return jsonb_build_object('ok', false, 'reason', 'same'); end if;
  if not exists (select 1 from public.students s where s.id = any(p_ids) and coalesce(public._score_last4(s.student_phone, s.parent_phone), '') <> '') then
    return jsonb_build_object('ok', false, 'reason', 'nophone');
  end if;
  insert into public.score_fails (device, class_name, student_id) select dev, cls, x from unnest(p_ids) x;
  select count(distinct f.at) into n from public.score_fails f where f.device = dev and f.class_name = cls and f.at > now() - interval '10 minutes';
  if n >= 5 then
    insert into public.score_locks (device, class_name, until) values (dev, cls, now() + interval '10 minutes')
    on conflict (device, class_name) do update set until = excluded.until;
    delete from public.score_fails where device = dev and class_name = cls;
    return jsonb_build_object('ok', false, 'reason', 'locked', 'wait', 10);
  end if;
  return jsonb_build_object('ok', false, 'reason', 'wrong', 'left', 5 - n);
end;
$$;

/* 번호 뒤 4자리 (학생 번호 · 없으면 학부모 번호) */
create or replace function public._score_last4(p_student text, p_parent text) returns text language sql immutable as $$
  select case when char_length(regexp_replace(coalesce(p_student, ''), '\D', '', 'g')) >= 4 then right(regexp_replace(p_student, '\D', '', 'g'), 4)
              when char_length(regexp_replace(coalesce(p_parent, ''), '\D', '', 'g')) >= 4 then right(regexp_replace(p_parent, '\D', '', 'g'), 4)
              else '' end;
$$;
revoke all on function public._score_last4(text, text) from public, anon, authenticated;

/* 점수 칸 — 이름(가린) · 켜진 시험(이름 · 문항 수 · 낸 값 · 고칠 수 있는지) */
create or replace function public.score_tests(p_kind text, p_code text, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare w record;
begin
  select * into w from public._score_who(p_kind, p_code, p_key) limit 1;
  if w.id is null then return jsonb_build_object('ok', false, 'reason', 'key'); end if;
  update public.score_keys set used_at = now() where student_id = w.id;
  return jsonb_build_object('ok', true, 'name', public._score_name(w.name), 'class', w.class_name,
    'tests', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.test_name, 'q', t.q_count, 'date', t.lesson_date,
        'done', x.id is not null, 'correct', x.correct,
        'locked', x.id is not null and (x.source = 'staff' or coalesce(x.edited_by, '') <> '' or x.status = 'confirmed'))
        order by t.lesson_date desc, t.sort_no, t.test_name)
      from public._score_tests_for(w.id, w.class_name) t
      left join public.review_submissions x on x.test_id = t.id and x.student_id = w.id), '[]'::jsonb));
end;
$$;

/* 점수 내기 — [{test, correct}] · 그 학생 · 그 시험에만 · 지금 제출과 같은 표 (사진은 있던 것 그대로) */
create or replace function public.score_submit(p_kind text, p_code text, p_key text, p_items jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare w record; it jsonb; t public.review_tests; old public.review_submissions; c int; ids uuid[] := '{}'; n int := 0;
begin
  select * into w from public._score_who(p_kind, p_code, p_key) limit 1;
  if w.id is null then return jsonb_build_object('ok', false, 'reason', 'key'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 6 then
    return jsonb_build_object('ok', false, 'reason', 'count');
  end if;
  /* 먼저 모두 확인 — 하나라도 안 맞으면 아무것도 저장하지 않음 */
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it ->> 'test', '') !~* '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false, 'reason', 'closed_test'); end if;
    select * into t from public._score_tests_for(w.id, w.class_name) x where x.id = (it ->> 'test')::uuid;
    if t.id is null then return jsonb_build_object('ok', false, 'reason', 'closed_test'); end if;
    if t.id = any(ids) then return jsonb_build_object('ok', false, 'reason', 'count'); end if;
    ids := ids || t.id;
    begin c := (it ->> 'correct')::int; exception when others then return jsonb_build_object('ok', false, 'reason', 'count'); end;
    if c is null or c < 0 or c > t.q_count then return jsonb_build_object('ok', false, 'reason', 'count'); end if;
    select * into old from public.review_submissions where test_id = t.id and student_id = w.id;
    if old.id is not null and (old.source = 'staff' or coalesce(old.edited_by, '') <> '' or old.status = 'confirmed') then
      return jsonb_build_object('ok', false, 'reason', 'locked');
    end if;
  end loop;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into t from public.review_tests where id = (it ->> 'test')::uuid;
    c := (it ->> 'correct')::int;
    insert into public.review_submissions (test_id, student_id, class_name, wrong, wrong_n, q_count, correct, score, source, submitted_at, updated_at)
    values (t.id, w.id, t.class_name, '{}', t.q_count - c, t.q_count, c, round((c::numeric / t.q_count) * 100)::smallint, 'student', now(), now())
    on conflict (test_id, student_id) do update
       set wrong = '{}', wrong_n = excluded.wrong_n, q_count = excluded.q_count, correct = excluded.correct, score = excluded.score,
           submitted_at = now(), updated_at = now();
    /* 마감 뒤 저절로 들어간 「결석」(기본값)은 낸 시험에서 푼다 */
    delete from public.review_absences a where a.test_id = t.id and a.student_id = w.id and a.auto;
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'saved', n);
end;
$$;

revoke all on function public.score_open(text, text, text[], text[]), public.score_names(text, text, text),
  public.score_login(text, text, text, uuid[], text, text), public.score_tests(text, text, text),
  public.score_submit(text, text, text, jsonb) from public;
grant execute on function public.score_open(text, text, text[], text[]), public.score_names(text, text, text),
  public.score_login(text, text, text, uuid[], text, text), public.score_tests(text, text, text),
  public.score_submit(text, text, text, jsonb) to anon, authenticated;


/* ---------- 4. 코치룸 함수 (직원) ---------- */
/* 그 반의 시험지 QR — 묶음 반이면 묶음 코드 · 아니면 반 코드 (없으면 만듦 · p_new 면 새로) */
create or replace function public.score_qr_get(p_class text, p_new boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare g public.hg_groups; c public.classes; code text;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if p_new and not public.is_teacher() then raise exception '원장 · 선생님만 QR 을 다시 만들 수 있습니다.'; end if;
  select * into c from public.classes where name = btrim(coalesce(p_class, ''));
  if c.name is null then return jsonb_build_object('ok', false, 'reason', 'class'); end if;
  select gg.* into g from public.hg_groups gg join public.hg_members m on m.group_id = gg.id where m.class_name = c.name limit 1;
  if g.id is not null then
    if g.score_code is null or p_new then
      loop
        code := public._score_rand(12);
        exit when not exists (select 1 from public.hg_groups where score_code = code) and not exists (select 1 from public.classes where score_code = code);
      end loop;
      update public.hg_groups set score_code = code where id = g.id;
    else code := g.score_code; end if;
    return jsonb_build_object('ok', true, 'kind', 'g', 'code', code, 'title', g.name,
      'classes', to_jsonb(array(select m.class_name from public.hg_members m where m.group_id = g.id order by m.sort, m.class_name)),
      'full_name', coalesce((select (value ->> 'full_name')::boolean from public.app_settings where key = 'score_qr'), false));
  end if;
  if c.score_code is null or p_new then
    loop
      code := public._score_rand(12);
      exit when not exists (select 1 from public.hg_groups where score_code = code) and not exists (select 1 from public.classes where score_code = code);
    end loop;
    update public.classes set score_code = code where name = c.name;
  else code := c.score_code; end if;
  return jsonb_build_object('ok', true, 'kind', 'c', 'code', code, 'title', c.name, 'classes', to_jsonb(array[c.name]),
    'full_name', coalesce((select (value ->> 'full_name')::boolean from public.app_settings where key = 'score_qr'), false));
end;
$$;

/* 이름 전체 보이기 켜기 · 끄기 (원장 · 선생님) */
create or replace function public.score_qr_cfg(p_full boolean)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception '원장 · 선생님만 바꿀 수 있습니다.'; end if;
  insert into public.app_settings (key, value, updated_by, updated_at) values ('score_qr', jsonb_build_object('full_name', coalesce(p_full, false)), coalesce(public._staff_name(), ''), now())
  on conflict (key) do update set value = public.app_settings.value || excluded.value, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('ok', true, 'full_name', coalesce(p_full, false));
end;
$$;
revoke all on function public.score_qr_get(text, boolean), public.score_qr_cfg(boolean) from public, anon;
grant execute on function public.score_qr_get(text, boolean), public.score_qr_cfg(boolean) to authenticated;


/* ---------- 확인 ---------- */
select 1 as n, '칸 · 표 (묶음 · 반 QR 코드 · 점수 열쇠 · 틀림 · 잠금)' as what,
       (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'hg_groups' and column_name = 'score_code')
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'classes' and column_name = 'score_code')
        and to_regclass('public.score_keys') is not null and to_regclass('public.score_fails') is not null and to_regclass('public.score_locks') is not null) as ok
union all select 2, '학생 화면 함수 5개 — anon 이 부를 수 있음',
       has_function_privilege('anon', 'public.score_open(text, text, text[], text[])', 'execute')
       and has_function_privilege('anon', 'public.score_names(text, text, text)', 'execute')
       and has_function_privilege('anon', 'public.score_login(text, text, text, uuid[], text, text)', 'execute')
       and has_function_privilege('anon', 'public.score_tests(text, text, text)', 'execute')
       and has_function_privilege('anon', 'public.score_submit(text, text, text, jsonb)', 'execute')
union all select 3, '열쇠 · 틀림 · 잠금 표와 코치룸 함수는 anon 이 못 씀',
       not has_table_privilege('anon', 'public.score_keys', 'select') and not has_table_privilege('anon', 'public.score_fails', 'select')
       and not has_function_privilege('anon', 'public.score_qr_get(text, boolean)', 'execute')
union all select 4, '예전 공용 입구(student_login · 이름 목록)는 여전히 닫힘',
       not has_function_privilege('anon', 'public.student_login(text, text, text)', 'execute')
       and not has_function_privilege('anon', 'public.student_entry_names(text)', 'execute')
union all select 5, '이름 가리기 기본 꺼짐(가린 이름) · 가○다 · 가○',
       (public._score_name('가나다') = '가○다' and public._score_name('가나') = '가○')
       or coalesce((select (value ->> 'full_name')::boolean from public.app_settings where key = 'score_qr'), false)
union all select 6, '모르는 QR 코드 → 열리지 않음',
       (public.score_open('g', '000000000000') ->> 'ok') = 'false';
