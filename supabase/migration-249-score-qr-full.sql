-- ============================================================
--  migration-249 — 복습테스트: QR 입력 칸 러닝노트와 같게 · 문항 수 매주 · 4반 공통 / 이 반만 · 상태 표시 (20261228p · 248 다음)
--
--  실행: Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--  그다음 함수 review-test 다시 배포(사진 · 틀린 번호를 받게):
--    npx supabase functions deploy review-test --no-verify-jwt
--
--  1) 틀린 번호 · 사진 — 학생이 시험마다 틀린 번호 동그라미만 누른다(1 ~ 그 주 문항 수)
--     · review_submit2(러닝노트) · score_submit(QR) 모두 틀린 번호(wrong) · 틀린 개수(wrong_n) · 맞은 개수 · 점수를 같은 규칙으로 저장
--       번호는 1 ~ 문항 수 · 겹침 없음 · 개수 = 틀린 개수
--     · QR 사진은 함수 review-test 가 올린 뒤 넘김(서버 키로만 · 그 학생 폴더 경로만) · 사진 없이도 냄(선택)
--     · score_tests 가 낸 틀린 번호 · 사진 있음을 함께 돌려줌(고치기 때 동그라미가 눌린 채로)
--  2) 문항 수는 그 주 시험(review_tests.q_count)을 그때그때 읽음 · 반 기본값(classes.review_q · review_names)은 새 주 시험을 만들 때만
--     · review_test_conf — 코치룸에서 이번 주 시험 이름 · 문항 수 바꾸기 (이미 낸 학생이 있는 반은 문항 수를 안 바꾸고 「n명」 알림)
--     · review_test_add — 더하는 시험 문항 수도 반 기본값으로 (예전: 늘 20)
--  3) 4반 공통 / 이 반만 — 묶음 시험은 이름이 아니라 묶음 열쇠(hg_key · 순서 sort_no)로 이어짐
--     · 기본 「4반 공통」: 이름 · 문항 수 · 빼기를 한 반에서 바꾸면 묶음 모든 반(그 반에서 아무도 안 냈을 때만)
--     · [이 반만 따로](review_test_local true) → 그 반만 바꿀 수 있고 다른 반이 바꿔도 그대로
--     · [다시 4반 공통으로](false) → 공통 값으로 (그 반에 낸 학생이 있으면 문항 수는 그대로 · 「n명」 알림)
--     · 한 반만 이름이 달라도 다른 반에 새 시험이 붙지 않음 · 새 주 시험은 반 기본값으로 「4반 공통」 시작
--     · 지금 있는 묶음 시험은 회차 · 순서마다 같은 열쇠로 이어 둠
--  4) review_hg_info — 코치룸 상태 표시(🔗 4반 공통 / ✂ ○○만 따로 · 「12/28 목동 PGA에서 바꿈」) · 학생 화면에는 안 나감
--  되돌리기: 화면은 git revert. DB 는 247 의 _hg_rtest_before · _hg_rtest_after 와 트리거 두 줄을 다시 실행하면 239 방식(이름으로 맞춤)으로 돌아감
-- ============================================================

/* ---------- 1. 칸 ---------- */
alter table public.review_tests add column if not exists hg_key   uuid;
alter table public.review_tests add column if not exists hg_local boolean not null default false;
alter table public.review_tests add column if not exists hg_from  text;
alter table public.review_tests add column if not exists hg_act   text;
alter table public.review_tests add column if not exists hg_at    timestamptz;
create index if not exists review_tests_hg_key_idx on public.review_tests (hg_key) where hg_key is not null;


/* ---------- 2. 틀린 번호 검사 — 1 ~ q · 겹침 없음 · 정수만 → 정렬한 배열 (안 맞으면 null) ---------- */
create or replace function public._rt_nums(p jsonb, q integer) returns smallint[] language plpgsql immutable as $$
declare out smallint[] := '{}'; v jsonb; n integer;
begin
  if p is null or jsonb_typeof(p) <> 'array' or q is null or q < 1 then return null; end if;
  for v in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(v) <> 'number' then return null; end if;
    n := (v #>> '{}')::numeric;
    if (v #>> '{}')::numeric <> n or n < 1 or n > q or n = any(out) then return null; end if;
    out := out || n::smallint;
  end loop;
  return array(select x from unnest(out) x order by x);
exception when others then return null;
end;
$$;


/* ---------- 3. 러닝노트 제출(review_submit2) — 틀린 번호(nums)를 함께 받음 · 나머지는 025 그대로 ---------- */
create or replace function public.review_submit2(p_code text, p_items jsonb, p_photos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
  today date := (now() at time zone 'Asia/Seoul')::date;
  it jsonb;
  t public.review_tests;
  old public.review_submissions;
  r public.review_submissions;
  q int; w int; nums smallint[];
  newp jsonb := '[]'::jsonb;
  ph jsonb;
  oldpaths text[] := '{}';
  saved jsonb := '[]'::jsonb;
  ids uuid[] := '{}';
  dayp jsonb := '[]'::jsonb;
begin
  select * into s from public._hub_student(p_code);
  if not found then return jsonb_build_object('ok', false, 'reason', 'notfound'); end if;
  if s.archived then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  if not public._hub_can_write(p_code) then return jsonb_build_object('ok', false, 'reason', 'parent'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 6 then
    return jsonb_build_object('ok', false, 'reason', 'count');
  end if;
  if jsonb_typeof(coalesce(p_photos, '[]'::jsonb)) = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object('path', x ->> 'path', 'bytes', greatest(0, coalesce((x ->> 'bytes')::int, 0)))), '[]'::jsonb)
      into newp from jsonb_array_elements(coalesce(p_photos, '[]'::jsonb)) x where coalesce(x ->> 'path', '') <> '';
  end if;
  if jsonb_array_length(newp) > 10 then return jsonb_build_object('ok', false, 'reason', 'photo_max'); end if;
  select coalesce((select public._review_photos(x) from public.review_submissions x
                    where x.student_id = s.id and x.test_id in (select y.id from public._review_tests_on(s.class_name, today) y)
                      and jsonb_array_length(public._review_photos(x)) > 0
                    order by x.updated_at desc limit 1), '[]'::jsonb) into dayp;

  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it ->> 'test', '') !~* '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false, 'reason', 'closed_test'); end if;
    select * into t from public._review_tests_on(s.class_name, today) x where x.id = (it ->> 'test')::uuid;
    if t.id is null then return jsonb_build_object('ok', false, 'reason', 'closed_test'); end if;
    if (it ->> 'test')::uuid = any(ids) then return jsonb_build_object('ok', false, 'reason', 'count'); end if;
    ids := ids || t.id;
    begin
      q := (it ->> 'q')::int; w := (it ->> 'wrong')::int;
    exception when others then
      return jsonb_build_object('ok', false, 'reason', 'count');
    end;
    if q is null or w is null or q < 1 or q > 200 or w < 0 or w > q then return jsonb_build_object('ok', false, 'reason', 'count'); end if;
    if it ? 'nums' then
      nums := public._rt_nums(it -> 'nums', q);
      if nums is null or cardinality(nums) <> w then return jsonb_build_object('ok', false, 'reason', 'wrong'); end if;
    end if;
    select * into old from public.review_submissions where test_id = t.id and student_id = s.id;
    if old.status = 'confirmed' then return jsonb_build_object('ok', false, 'reason', 'locked'); end if;
    if jsonb_array_length(newp) = 0 and (old.id is null or jsonb_array_length(public._review_photos(old)) = 0) and jsonb_array_length(dayp) = 0 then
      return jsonb_build_object('ok', false, 'reason', 'photo');
    end if;
  end loop;

  for it in select * from jsonb_array_elements(p_items) loop
    select * into t from public.review_tests where id = (it ->> 'test')::uuid;
    q := (it ->> 'q')::int; w := (it ->> 'wrong')::int;
    nums := case when it ? 'nums' then public._rt_nums(it -> 'nums', q) else '{}'::smallint[] end;
    select * into old from public.review_submissions where test_id = t.id and student_id = s.id for update;
    ph := case when jsonb_array_length(newp) > 0 then newp
               when old.id is not null and jsonb_array_length(public._review_photos(old)) > 0 then public._review_photos(old)
               else dayp end;
    if old.id is not null and jsonb_array_length(newp) > 0 then
      oldpaths := oldpaths || array(select x ->> 'path' from jsonb_array_elements(public._review_photos(old)) x);
    end if;
    insert into public.review_submissions (test_id, student_id, class_name, wrong, wrong_n, q_count, correct, score,
                                           photo_path, photo_bytes, photos, source, submitted_at, updated_at)
    values (t.id, s.id, t.class_name, nums, w, q, q - w, round(((q - w)::numeric / q) * 100)::smallint,
            ph -> 0 ->> 'path', coalesce((select sum((x ->> 'bytes')::int) from jsonb_array_elements(ph) x), 0), ph, 'student', now(), now())
    on conflict (test_id, student_id) do update
       set wrong = excluded.wrong, wrong_n = excluded.wrong_n, q_count = excluded.q_count, correct = excluded.correct, score = excluded.score,
           photo_path = excluded.photo_path, photo_bytes = excluded.photo_bytes, photos = excluded.photos,
           submitted_at = now(), updated_at = now()
    returning * into r;
    saved := saved || public._review_json(r, t, false);
  end loop;

  oldpaths := array(select distinct p from unnest(oldpaths) p
                     where p is not null
                       and not exists (select 1 from public.review_submissions x where x.photo_path = p
                                         or x.photos @> jsonb_build_array(jsonb_build_object('path', p))));
  return jsonb_build_object('ok', true, 'submissions', saved, 'old_paths', to_jsonb(oldpaths));
end;
$$;


/* ---------- 4. QR — 점수 칸 · 제출 (248 → 틀린 번호 · 사진) ---------- */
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
        'done', x.id is not null, 'correct', x.correct, 'wrong', coalesce(to_jsonb(x.wrong), '[]'::jsonb), 'wrong_n', x.wrong_n,
        'score', x.score, 'has_photo', x.id is not null and jsonb_array_length(public._review_photos(x)) > 0,
        'locked', x.id is not null and (x.source = 'staff' or coalesce(x.edited_by, '') <> '' or x.status = 'confirmed'))
        order by t.lesson_date desc, t.sort_no, t.test_name)
      from public._score_tests_for(w.id, w.class_name) t
      left join public.review_submissions x on x.test_id = t.id and x.student_id = w.id), '[]'::jsonb));
end;
$$;

/* 사진 올릴 자리(함수 review-test 만) — 그 학생 id · 열쇠가 맞을 때만 */
create or replace function public.score_photo_target(p_kind text, p_code text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w record;
begin
  select * into w from public._score_who(p_kind, p_code, p_key) limit 1;
  if w.id is null then return jsonb_build_object('ok', false, 'reason', 'key'); end if;
  return jsonb_build_object('ok', true, 'student_id', w.id, 'today', (now() at time zone 'Asia/Seoul')::date);
end;
$$;
revoke all on function public.score_photo_target(text, text, text) from public, anon, authenticated;
grant execute on function public.score_photo_target(text, text, text) to service_role;

/* 제출 — [{test, wrong:[번호…]}] (예전 [{test, correct}] 도 받음) · 사진은 서버 키(함수 review-test)로 부를 때만 */
drop function if exists public.score_submit(text, text, text, jsonb);
create or replace function public.score_submit(p_kind text, p_code text, p_key text, p_items jsonb, p_photos jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare w record; it jsonb; t public.review_tests; old public.review_submissions; c int; nums smallint[]; ids uuid[] := '{}'; n int := 0;
        newp jsonb := '[]'::jsonb; ph jsonb; oldpaths text[] := '{}';
        svc boolean := coalesce(auth.role(), '') = 'service_role';
begin
  select * into w from public._score_who(p_kind, p_code, p_key) limit 1;
  if w.id is null then return jsonb_build_object('ok', false, 'reason', 'key'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 6 then
    return jsonb_build_object('ok', false, 'reason', 'count');
  end if;
  if p_photos is not null and jsonb_typeof(p_photos) = 'array' and jsonb_array_length(p_photos) > 0 then
    if not svc then return jsonb_build_object('ok', false, 'reason', 'photo_svc'); end if;
    select coalesce(jsonb_agg(jsonb_build_object('path', x ->> 'path', 'bytes', greatest(0, coalesce((x ->> 'bytes')::int, 0)))), '[]'::jsonb)
      into newp from jsonb_array_elements(p_photos) x where coalesce(x ->> 'path', '') like w.id::text || '/%';
    if jsonb_array_length(newp) <> jsonb_array_length(p_photos) then return jsonb_build_object('ok', false, 'reason', 'photo'); end if;
    if jsonb_array_length(newp) > 10 then return jsonb_build_object('ok', false, 'reason', 'photo_max'); end if;
  end if;
  /* 먼저 모두 확인 — 하나라도 안 맞으면 아무것도 저장하지 않음 */
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it ->> 'test', '') !~* '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false, 'reason', 'closed_test'); end if;
    select * into t from public._score_tests_for(w.id, w.class_name) x where x.id = (it ->> 'test')::uuid;
    if t.id is null then return jsonb_build_object('ok', false, 'reason', 'closed_test'); end if;
    if t.id = any(ids) then return jsonb_build_object('ok', false, 'reason', 'count'); end if;
    ids := ids || t.id;
    if it ? 'wrong' then
      nums := public._rt_nums(it -> 'wrong', t.q_count);
      if nums is null then return jsonb_build_object('ok', false, 'reason', 'wrong'); end if;
    else
      begin c := (it ->> 'correct')::int; exception when others then return jsonb_build_object('ok', false, 'reason', 'count'); end;
      if c is null or c < 0 or c > t.q_count then return jsonb_build_object('ok', false, 'reason', 'count'); end if;
    end if;
    select * into old from public.review_submissions where test_id = t.id and student_id = w.id;
    if old.id is not null and (old.source = 'staff' or coalesce(old.edited_by, '') <> '' or old.status = 'confirmed') then
      return jsonb_build_object('ok', false, 'reason', 'locked');
    end if;
  end loop;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into t from public.review_tests where id = (it ->> 'test')::uuid;
    if it ? 'wrong' then nums := public._rt_nums(it -> 'wrong', t.q_count); c := t.q_count - cardinality(nums);
    else nums := '{}'; c := (it ->> 'correct')::int; end if;
    select * into old from public.review_submissions where test_id = t.id and student_id = w.id for update;
    ph := case when jsonb_array_length(newp) > 0 then newp
               when old.id is not null then public._review_photos(old) else '[]'::jsonb end;
    if old.id is not null and jsonb_array_length(newp) > 0 then
      oldpaths := oldpaths || array(select x ->> 'path' from jsonb_array_elements(public._review_photos(old)) x);
    end if;
    insert into public.review_submissions (test_id, student_id, class_name, wrong, wrong_n, q_count, correct, score,
                                           photo_path, photo_bytes, photos, source, submitted_at, updated_at)
    values (t.id, w.id, t.class_name, nums, t.q_count - c, t.q_count, c, round((c::numeric / t.q_count) * 100)::smallint,
            ph -> 0 ->> 'path', coalesce((select sum((x ->> 'bytes')::int) from jsonb_array_elements(ph) x), 0), ph, 'student', now(), now())
    on conflict (test_id, student_id) do update
       set wrong = excluded.wrong, wrong_n = excluded.wrong_n, q_count = excluded.q_count, correct = excluded.correct, score = excluded.score,
           photo_path = excluded.photo_path, photo_bytes = excluded.photo_bytes, photos = excluded.photos,
           submitted_at = now(), updated_at = now();
    delete from public.review_absences a where a.test_id = t.id and a.student_id = w.id and a.auto;
    n := n + 1;
  end loop;
  oldpaths := array(select distinct p from unnest(oldpaths) p
                     where p is not null
                       and not exists (select 1 from public.review_submissions x where x.photo_path = p
                                         or x.photos @> jsonb_build_array(jsonb_build_object('path', p))));
  return jsonb_build_object('ok', true, 'saved', n) || case when svc then jsonb_build_object('old_paths', to_jsonb(oldpaths)) else '{}'::jsonb end;
end;
$$;
revoke all on function public.score_submit(text, text, text, jsonb, jsonb) from public;
grant execute on function public.score_submit(text, text, text, jsonb, jsonb) to anon, authenticated, service_role;
revoke all on function public._rt_nums(jsonb, integer) from public, anon, authenticated;


/* ---------- 5. 4반 공통 / 이 반만 — 묶음 열쇠로 잇기 ---------- */
/* 새 시험(삽입) — 같은 회차 다른 반의 같은 순서 공통 시험과 같은 열쇠 · 공통 값(이름 · 문항 수 · 빼기) · 없으면 새 열쇠
   고치기(바꿈) — 누가 · 언제 바꿨는지만 적음 (반 사이 맞추기는 아래 after 트리거) */
create or replace function public._hg_rtest_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; t public.review_tests;
begin
  if tg_op = 'UPDATE' then
    if not public._hg_quiet() and new.hg_key is not null
       and (new.q_count, new.off, new.test_name) is distinct from (old.q_count, old.off, old.test_name) then
      new.hg_from := new.class_name; new.hg_act := '바꿈'; new.hg_at := now();
    end if;
    return new;
  end if;
  if public._rt_is_alt(to_jsonb(new)) then return new; end if;
  g := public._hg_gid(new.class_name); n := public._hg_no(new.class_name, new.week_start);
  if g is null or n is null then return new; end if;
  if new.hg_key is null then
    select x.* into t from public.review_tests x join public.hg_members m on m.class_name = x.class_name and m.group_id = g
     where x.class_name <> new.class_name and x.sort_no = new.sort_no and x.hg_key is not null
       and x.week_start = public._hg_week(x.class_name, n) and not public._rt_is_alt(to_jsonb(x))
       and not exists (select 1 from public.review_tests y where y.class_name = new.class_name and y.week_start = new.week_start and y.hg_key = x.hg_key)
     order by x.hg_local, x.updated_at desc limit 1;
    if t.id is not null then
      new.hg_key := t.hg_key;
      if not t.hg_local and not public._hg_quiet() then
        new.q_count := t.q_count; new.off := t.off;
        if not exists (select 1 from public.review_tests y where y.class_name = new.class_name and y.week_start = new.week_start and y.test_name = t.test_name) then
          new.test_name := t.test_name;
        end if;
      end if;
    else
      new.hg_key := gen_random_uuid();
    end if;
  end if;
  new.hg_from := coalesce(new.hg_from, new.class_name); new.hg_act := coalesce(new.hg_act, '올림'); new.hg_at := coalesce(new.hg_at, now());
  return new;
end;
$$;
drop trigger if exists review_tests_zhg_before on public.review_tests;
create trigger review_tests_zhg_before before insert or update on public.review_tests
  for each row execute function public._hg_rtest_before();

/* 공통 시험을 더하거나 고치면 → 같은 회차 다른 반의 같은 열쇠 공통 시험 (그 반에서 아무도 안 냈을 때만 · 「이 반만」은 그대로) */
create or replace function public._hg_rtest_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid; n integer; m record; w date; b date; made boolean; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if public._hg_quiet() or public._rt_is_alt(to_jsonb(new)) or new.hg_key is null or new.hg_local then return null; end if;
  if tg_op = 'UPDATE' and ((new.q_count, new.off, new.test_name) is not distinct from (old.q_count, old.off, old.test_name) or old.hg_local) then return null; end if;
  g := public._hg_gid(new.class_name); n := public._hg_no(new.class_name, new.week_start);
  if g is null or n is null then return null; end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = g and class_name <> new.class_name loop
    w := public._hg_week(m.class_name, n);
    continue when w is null;
    b := public._lesson_base(m.class_name, w);
    continue when b is null;
    made := false;
    if tg_op = 'INSERT' then
      continue when exists (select 1 from public.review_tests x where x.class_name = m.class_name and x.week_start = w and x.hg_key = new.hg_key);
      /* 예전에 따로 생긴 같은 순서 공통 시험(열쇠 없음)은 이어만 둠 */
      update public.review_tests x set hg_key = new.hg_key
       where x.id = (select y.id from public.review_tests y where y.class_name = m.class_name and y.week_start = w and y.sort_no = new.sort_no
                       and y.hg_key is null and not y.hg_local and not public._rt_is_alt(to_jsonb(y)) limit 1);
      continue when found;
      continue when exists (select 1 from public.review_tests x where x.class_name = m.class_name and x.week_start = w and x.test_name = new.test_name);
      insert into public.review_tests (class_name, week_start, lesson_date, q_count, test_name, sort_no, extra, off, hg_key, hg_local, hg_from, hg_act, hg_at)
      values (m.class_name, w, b, new.q_count, new.test_name, new.sort_no, new.extra, new.off, new.hg_key, false, new.class_name, '올림', now())
      on conflict do nothing;
      made := true;
    else
      update public.review_tests x
         set q_count = new.q_count, off = new.off,
             test_name = case when exists (select 1 from public.review_tests y where y.class_name = x.class_name and y.week_start = x.week_start
                                            and y.test_name = new.test_name and y.id <> x.id) then x.test_name else new.test_name end,
             hg_from = new.class_name, hg_act = '바꿈', hg_at = now(), updated_at = now()
       where x.class_name = m.class_name and x.week_start = w and x.hg_key = new.hg_key and not x.hg_local
         and not exists (select 1 from public.review_submissions s where s.test_id = x.id);
    end if;
    if made then perform public._review_renumber(m.class_name); end if;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  return null;
end;
$$;
drop trigger if exists review_tests_zhg on public.review_tests;
create trigger review_tests_zhg after insert or update on public.review_tests
  for each row execute function public._hg_rtest_after();

/* 지금 있는 묶음 시험 — 회차 · 순서마다 같은 열쇠 (다시 실행하면 이미 이어진 것은 그대로) */
do $$
declare r record; k uuid; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  perform set_config('app.hg_quiet', '1', true);
  for r in
    select m.group_id, public._hg_no(x.class_name, x.week_start) as no, x.sort_no, array_agg(x.id order by x.updated_at desc) as ids
      from public.review_tests x join public.hg_members m on m.class_name = x.class_name
     where x.hg_key is null and not public._rt_is_alt(to_jsonb(x))
     group by 1, 2, 3
  loop
    continue when r.no is null;
    /* 같은 회차 · 같은 순서에 이미 열쇠가 있으면 그것을 씀 */
    select x.hg_key into k from public.review_tests x join public.hg_members m on m.class_name = x.class_name and m.group_id = r.group_id
     where x.hg_key is not null and x.sort_no = r.sort_no and public._hg_no(x.class_name, x.week_start) = r.no limit 1;
    k := coalesce(k, gen_random_uuid());
    /* 한 반에 둘 이상이면(이름이 달라 따로 생긴 것) 하나만 잇고 나머지는 그 반 것으로 둠 */
    update public.review_tests x set hg_key = k, hg_from = coalesce(x.hg_from, x.class_name), hg_act = coalesce(x.hg_act, '올림'), hg_at = coalesce(x.hg_at, x.updated_at)
     where x.id = any(r.ids)
       and x.id = (select y.id from public.review_tests y where y.id = any(r.ids) and y.class_name = x.class_name order by y.updated_at desc limit 1)
       and not exists (select 1 from public.review_tests z where z.class_name = x.class_name and z.week_start = x.week_start and z.hg_key = k);
    k := null;
  end loop;
  update public.review_tests x set hg_key = gen_random_uuid(), hg_local = true, hg_from = coalesce(x.hg_from, x.class_name), hg_act = coalesce(x.hg_act, '이 반만'), hg_at = coalesce(x.hg_at, x.updated_at)
   where x.hg_key is null and exists (select 1 from public.hg_members m where m.class_name = x.class_name)
     and public._hg_no(x.class_name, x.week_start) is not null and not public._rt_is_alt(to_jsonb(x));
  perform set_config('app.hg_quiet', q, true);
end;
$$;


/* ---------- 6. 코치룸 — 이번 주 시험 이름 · 문항 수 · 이 반만 / 다시 공통 · 상태 ---------- */
/* 남은 반들 — 같은 열쇠 공통 시험 중 낸 학생이 있어 안 바뀐 반 */
create or replace function public._rt_kept(t public.review_tests)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('class', x.class_name, 'n', (select count(*) from public.review_submissions s where s.test_id = x.id))
                            order by x.class_name), '[]'::jsonb)
    from public.review_tests x
   where t.hg_key is not null and not t.hg_local and x.hg_key = t.hg_key and x.id <> t.id and not x.hg_local
     and (x.q_count, x.off, x.test_name) is distinct from (t.q_count, t.off, t.test_name)
     and exists (select 1 from public.review_submissions s where s.test_id = x.id);
$$;

create or replace function public.review_test_conf(p_test uuid, p_name text default null, p_q integer default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare t public.review_tests; nm text := nullif(btrim(coalesce(p_name, '')), ''); here int;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into t from public.review_tests where id = p_test for update;
  if not found then raise exception '시험을 찾을 수 없습니다.'; end if;
  if nm is not null and (char_length(nm) > 20) then raise exception '시험 이름은 1 ~ 20자로 적어 주세요.'; end if;
  if nm is not null and nm <> t.test_name and exists (select 1 from public.review_tests where class_name = t.class_name and week_start = t.week_start and test_name = nm) then
    raise exception '같은 이름의 시험이 이미 있습니다.';
  end if;
  if p_q is not null and (p_q < 1 or p_q > 100) then raise exception '문항 수는 1 ~ 100 으로 적어 주세요.'; end if;
  select count(*) into here from public.review_submissions where test_id = t.id;
  update public.review_tests
     set test_name = coalesce(nm, test_name),
         q_count = case when p_q is not null and here = 0 then p_q else q_count end,
         updated_by = coalesce(public._staff_name(), ''), updated_at = now()
   where id = t.id;
  select * into t from public.review_tests where id = t.id;
  return jsonb_build_object('ok', true, 'test', public._review_test_json(t),
    'here', here, 'q_kept', p_q is not null and here > 0 and p_q <> t.q_count, 'kept', public._rt_kept(t));
end;
$$;

create or replace function public.review_test_local(p_test uuid, p_local boolean)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare t public.review_tests; c public.review_tests; here int; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into t from public.review_tests where id = p_test for update;
  if not found then raise exception '시험을 찾을 수 없습니다.'; end if;
  if t.hg_key is null then raise exception '현강 묶음 시험이 아닙니다.'; end if;
  select count(*) into here from public.review_submissions where test_id = t.id;
  perform set_config('app.hg_quiet', '1', true);
  if coalesce(p_local, false) then
    update public.review_tests set hg_local = true, hg_from = class_name, hg_act = '이 반만', hg_at = now(), updated_at = now() where id = t.id;
  else
    select x.* into c from public.review_tests x where x.hg_key = t.hg_key and x.id <> t.id and not x.hg_local order by x.updated_at desc limit 1;
    update public.review_tests x
       set hg_local = false, hg_from = x.class_name, hg_act = '공통으로', hg_at = now(), updated_at = now(),
           q_count = case when c.id is not null and here = 0 then c.q_count else x.q_count end,
           off = case when c.id is not null and (here = 0 or not c.off) then c.off else x.off end,
           test_name = case when c.id is not null and not exists (select 1 from public.review_tests y where y.class_name = x.class_name
                              and y.week_start = x.week_start and y.test_name = c.test_name and y.id <> x.id) then c.test_name else x.test_name end
     where x.id = t.id;
  end if;
  perform set_config('app.hg_quiet', q, true);
  select * into t from public.review_tests where id = t.id;
  return jsonb_build_object('ok', true, 'local', t.hg_local, 'here', here,
    'q_kept', not coalesce(p_local, false) and here > 0 and c.id is not null and c.q_count <> t.q_count, 'test', public._review_test_json(t));
end;
$$;

/* 상태 표시(코치룸만) — 그 반 그 주 시험마다 묶음 공통 / 이 반만 · 누가 언제 */
create or replace function public.review_hg_info(p_class text, p_week date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g uuid;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  g := public._hg_gid(btrim(coalesce(p_class, '')));
  if g is null then return jsonb_build_object('ok', true, 'group', null, 'tests', '[]'::jsonb); end if;
  return jsonb_build_object('ok', true,
    'group', (select name from public.hg_groups where id = g),
    'n', (select count(*) from public.hg_members where group_id = g),
    'tests', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'key', x.hg_key, 'local', x.hg_local,
                         'from', x.hg_from, 'act', x.hg_act, 'at', x.hg_at,
                         'n', (select count(*) from public.review_submissions s where s.test_id = x.id)) order by x.sort_no, x.test_name)
                       from public.review_tests x where x.class_name = btrim(p_class) and x.week_start = p_week and x.hg_key is not null), '[]'::jsonb));
end;
$$;

/* 새 주 시험 만들기 — 025 그대로 + 묶음 반은 이름이 아니라 순서로도 봄
   (그 주 공통 이름이 반 기본 이름과 달라도 같은 자리에 시험을 또 만들지 않음 — 「한 반만 이름이 달라 시험이 붙던」 문제) */
create or replace function public._review_ensure_all(p_class text, p_week date)
returns setof public.review_tests
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.classes;
  b date;
  names text[];
  i int;
  made boolean := false;
  grp boolean;
begin
  select * into c from public.classes where name = btrim(coalesce(p_class, ''));
  if not found or c.lesson_dow is null then return; end if;
  b := public._lesson_base(c.name, p_week);
  if b is null then return; end if;
  grp := public._hg_gid(c.name) is not null;
  names := case when b >= public._review2_from() then coalesce(c.review_names, '{}') else array['복습 TEST'] end;
  for i in 1 .. coalesce(array_length(names, 1), 0) loop
    if not exists (select 1 from public.review_tests where class_name = c.name and week_start = p_week
                    and (test_name = names[i] or (grp and sort_no = i and not extra))) then
      insert into public.review_tests (class_name, week_start, lesson_date, q_count, test_name, sort_no)
      values (c.name, p_week, b, c.review_q, names[i], i) on conflict do nothing;
      made := true;
    end if;
  end loop;
  update public.review_tests t set lesson_date = b, updated_at = now()
   where t.class_name = c.name and t.week_start = p_week and t.lesson_date <> b
     and not exists (select 1 from public.review_submissions s where s.test_id = t.id);
  if made then perform public._review_renumber(c.name); end if;
  return query select * from public.review_tests where class_name = c.name and week_start = p_week order by sort_no, test_name;
end;
$$;

/* 더하는 시험 — 문항 수는 반 기본값 (025 는 늘 20) */
create or replace function public.review_test_add(p_class text, p_week date, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  nm text := btrim(coalesce(p_name, ''));
  b date;
  t public.review_tests;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if nm = '' or char_length(nm) > 20 then raise exception '시험 이름은 1 ~ 20자로 적어 주세요.'; end if;
  perform 1 from public._review_ensure_all(p_class, p_week);
  b := public._lesson_base(btrim(p_class), p_week);
  if b is null then raise exception '이 주에는 수업일이 없습니다 (수업 요일 · 휴강을 확인해 주세요).'; end if;
  if exists (select 1 from public.review_tests where class_name = btrim(p_class) and week_start = p_week and test_name = nm) then
    raise exception '같은 이름의 시험이 이미 있습니다.';
  end if;
  insert into public.review_tests (class_name, week_start, lesson_date, q_count, test_name, sort_no, extra, updated_by)
  values (btrim(p_class), p_week, b, coalesce((select c.review_q from public.classes c where c.name = btrim(p_class)), 20), nm,
          coalesce((select max(sort_no) from public.review_tests where class_name = btrim(p_class) and week_start = p_week), 0) + 1,
          true, coalesce(public._staff_name(), ''))
  returning * into t;
  perform public._review_log('test_add', null, null, t.class_name, null, jsonb_build_object('test', public._review_label(t.lesson_date, t.test_name)));
  return jsonb_build_object('ok', true, 'test', public._review_test_json(t));
end;
$$;

revoke all on function public._rt_kept(public.review_tests) from public, anon, authenticated;
revoke all on function public.review_test_conf(uuid, text, integer), public.review_test_local(uuid, boolean), public.review_hg_info(text, date) from public, anon;
grant execute on function public.review_test_conf(uuid, text, integer), public.review_test_local(uuid, boolean), public.review_hg_info(text, date) to authenticated;


/* ---------- 확인 ---------- */
select 1 as n, '칸 (review_tests 묶음 열쇠 · 이 반만)' as what,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'review_tests'
         and column_name in ('hg_key', 'hg_local', 'hg_from', 'hg_act', 'hg_at')) = 5 as ok
union all select 2, '틀린 번호 검사 — [3,5] / 5문항 → {3,5} · 겹침 · 범위 밖은 안 됨',
       public._rt_nums('[5,3]'::jsonb, 5) = '{3,5}'::smallint[] and public._rt_nums('[3,3]'::jsonb, 5) is null and public._rt_nums('[6]'::jsonb, 5) is null
       and public._rt_nums('[]'::jsonb, 5) = '{}'::smallint[]
union all select 3, 'QR 제출 함수 하나(틀린 번호 · 사진) · anon 가능 · 사진 자리 함수는 서버 키만',
       (select count(*) from pg_proc where proname = 'score_submit' and pronamespace = 'public'::regnamespace) = 1
       and has_function_privilege('anon', 'public.score_submit(text, text, text, jsonb, jsonb)', 'execute')
       and not has_function_privilege('anon', 'public.score_photo_target(text, text, text)', 'execute')
union all select 4, '트리거 함수가 alt_of 칸을 직접 읽지 않음 · 트리거 두 개',
       not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_hg_rtest_before', '_hg_rtest_after')
                    and p.prosrc ~* '\m(new|old|x|y|t)\.alt_of\M')
       and (select count(*) from pg_trigger where tgname in ('review_tests_zhg_before', 'review_tests_zhg') and not tgisinternal) = 2
union all select 5, '지금 있는 묶음 시험은 모두 열쇠로 이어짐',
       not exists (select 1 from public.review_tests x join public.hg_members m on m.class_name = x.class_name
                    where x.hg_key is null and public._hg_no(x.class_name, x.week_start) is not null and not public._rt_is_alt(to_jsonb(x)))
union all select 6, '코치룸 함수(이름 · 문항 수 · 이 반만 · 상태)는 anon 이 못 씀',
       not has_function_privilege('anon', 'public.review_test_conf(uuid, text, integer)', 'execute')
       and not has_function_privilege('anon', 'public.review_test_local(uuid, boolean)', 'execute')
       and not has_function_privilege('anon', 'public.review_hg_info(text, date)', 'execute');
