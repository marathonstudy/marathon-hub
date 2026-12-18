/* ============================================================
   migration-182 — 「📊 정밀 분석」 2차 (20261219m · 181 다음 · 다시 실행해도 안전 · 지우는 문장 없음 · 학생 원본 사진은 건드리지 않음)

   1. 앱 연결 채우기 — 반의 앱 반 명단(이름 · 번호)으로
      app_roster_link(앱 반 번호, 명단) — 그 반(앱 반 번호가 같은 허브 반 · 현강 · 온라인 모두) 학생 중 앱 학생번호가 빈 학생만
        · 명단에 이름(띄어쓰기 무시)이 같은 앱 학생이 한 명 · 반에도 그 이름이 한 명 · 번호(학생 · 학부모)가 서로 다르지 않으면 → 연결
        · 같은 이름이 여럿이면 번호가 맞는 한 명만 → 연결
        · 그 밖(번호가 다름 · 여럿)은 연결하지 않고 「연결 확인 필요」(app_link_why = 'roster_check' · 후보 앱 학생번호) → 코치룸 「앱 연결 필요」에서 골라 연결
      app_roster_link_due() — 하루 한 번 · 앱 반 번호가 있고 앱 연결이 빈 학생이 있는 반만 (함수 app-sync 예약 · 코치룸 앱 반 명단 열 때도)
      app_link_due — 「연결 확인 필요」 학생은 번호 찾기 예약에서 건너뜀(이유가 오락가락하지 않게 · 코치룸 [다시 찾기]는 그대로)
   2. 사진 — sub_files 새 칸(원본 · 미리보기는 그대로)
      cls 사진 종류: text 지문 장악 · wrong 오답정리 · both 둘 다 · etc 기타 · null 아직(갤러리에 넣지 않음) — 사진마다 한 번만(king-pick 예약 · AI 키 같음)
      scan_* 보정본(보관함 sub-scan · 긴 변 2000px 안팎 · 사진마다 한 번 · 코치룸 브라우저가 만듦 · 이상하면 원본) · blur 흐림 정도(0 ~ 100 · 12 미만 = 초점 나감)
      deep_sort_due · deep_sort_save(서버만 · 하루 상한) · deep_scan_batch · deep_scan_note(직원) · deep_scan_save(서버만)
   3. 질문과 쌤 답변 · 성장 일기 — deep_marks(학생마다 · share = 「부모님께도 보여 주기」 · hide = 코치룸이 숨긴 성장 일기 카드)
      hub_deep_share(코드, ref, 켬) — 학생 링크만 · hub_deep_marks(코드) · staff_deep_diary(학생) · staff_deep_hide(학생, ref, 켬)
      hub_app_record — 서버에서부터 거름: 학부모 링크는 체크 안 한 학생 메시지 원문을 빼고 질문 번호 요약(qn)만 · 숨긴 성장 일기는 두 링크 모두 뺌
        _deep_qnum(글) — 「3번」「3 번」「#3」「3,4번」「3~5번」만 번호로(날짜 · 점수 · 쪽수 빼고) → 「3번 질문」「2·4번 질문」 · 없으면 「학생 질문」
        _deep_greet(글) — 「제출합니다」처럼 아주 짧은 인사만인지(qg)
   4. hub_deep_photos — 사진마다 종류(c) · 초점 나감(b) · 보정본 있음(s) · 장면 후보(scenes: 서로 다른 날 · 종류별 12개)
      hub_deep_rows — 보정본 주소(scan)도 서명(함수 sub-view deep)
   5. 예약 deep-sort(10분마다 · king-pick {action:"sort"})
   확인 표 — 반별 연결 수(숫자만) · 올해 앱 글 칸 개수 · 사진 종류 · 보정 · 흐림
   ============================================================ */

/* ---------- 1. 앱 연결 채우기 ---------- */
create or replace function public._name_key(p text) returns text language sql immutable as $$ select lower(regexp_replace(coalesce(p, ''), '\s+', '', 'g')); $$;

create or replace function public.app_roster_link(p_app_class bigint, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; c record; hs text[]; ids bigint[]; okids bigint[]; n_link int := 0; n_check int := 0; nhub int;
begin
  if p_app_class is null then return jsonb_build_object('ok', false); end if;
  create temp table if not exists _rl (uid bigint, nk text, ph text[]) on commit drop;
  delete from _rl;
  insert into _rl
  select distinct on (u) u, public._name_key(r ->> 'name'),
         array_remove(array[nullif(regexp_replace(coalesce(r ->> 'phone', ''), '\D', '', 'g'), ''), nullif(regexp_replace(coalesce(r ->> 'parent', ''), '\D', '', 'g'), '')], null)
    from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) r,
         lateral (select case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end u) x
   where u > 0 and public._name_key(r ->> 'name') <> ''
     and not exists (select 1 from public.student_links o where o.app_user_id = u);
  for t in select s.id, s.name, public._name_key(s.name) nk,
                  array_remove(array[nullif(public._digits(s.student_phone), ''), nullif(public._digits(s.parent_phone), ''), nullif(public._digits(s.parent_phone2), '')], null) ph
             from public.students s join public.classes k on k.name = s.class_name
             left join public.student_links l on l.student_id = s.id
            where k.app_class_id = p_app_class and not coalesce(k.archived, false) and not s.archived and l.app_user_id is null loop
    select count(*) into nhub from public.students s2 join public.classes k2 on k2.name = s2.class_name left join public.student_links l2 on l2.student_id = s2.id
     where k2.app_class_id = p_app_class and not s2.archived and l2.app_user_id is null and public._name_key(s2.name) = t.nk;
    ids := array(select uid from _rl where nk = t.nk order by uid);
    if coalesce(array_length(ids, 1), 0) = 0 then continue; end if;
    /* 번호가 맞는 후보 */
    okids := array(select uid from _rl where nk = t.nk and coalesce(array_length(t.ph, 1), 0) > 0 and ph && t.ph order by uid);
    insert into public.student_links (student_id) values (t.id) on conflict (student_id) do nothing;
    if array_length(okids, 1) = 1
       or (array_length(ids, 1) = 1 and nhub = 1
           and not (coalesce(array_length(t.ph, 1), 0) > 0 and coalesce(array_length((select ph from _rl where uid = ids[1]), 1), 0) > 0)) then
      update public.student_links set app_user_id = coalesce(okids[1], ids[1]), app_user_by = 'roster', app_user_at = now(), app_link_state = 'ok',
             app_link_cands = '[]'::jsonb, app_link_tried = now(), app_link_why = '', app_link_guess = false, app_link_note = ''
       where student_id = t.id and app_user_id is null
         and not exists (select 1 from public.student_links o where o.app_user_id = coalesce(okids[1], ids[1]));
      if found then n_link := n_link + 1; delete from _rl where uid = coalesce(okids[1], ids[1]); end if;
    else
      update public.student_links set app_link_state = 'need', app_link_cands = to_jsonb(ids[1:5]), app_link_tried = now(),
             app_link_why = 'roster_check', app_link_guess = false, app_link_note = ''
       where student_id = t.id and app_user_id is null;
      n_check := n_check + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'linked', n_link, 'check', n_check);
end;
$$;
revoke all on function public.app_roster_link(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.app_roster_link(bigint, jsonb) to service_role;

create or replace function public.app_roster_link_due()
returns jsonb language plpgsql security definer set search_path = public as $$
declare today text := to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD');
begin
  if coalesce((select value ->> 'day' from public.app_settings where key = 'roster_link_run'), '') = today then return '[]'::jsonb; end if;
  insert into public.app_settings (key, value) values ('roster_link_run', jsonb_build_object('day', today, 'at', now()))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return coalesce((select jsonb_agg(distinct k.app_class_id)
                     from public.classes k join public.students s on s.class_name = k.name left join public.student_links l on l.student_id = s.id
                    where k.app_class_id is not null and not coalesce(k.archived, false) and not s.archived and l.app_user_id is null), '[]'::jsonb);
end;
$$;
revoke all on function public.app_roster_link_due() from public, anon, authenticated;
grant execute on function public.app_roster_link_due() to service_role;

/* 번호 찾기 예약 — 「연결 확인 필요」는 건너뜀(104 를 고침 · 코치룸 [다시 찾기] p_students 는 그대로) */
create or replace function public.app_link_due(p_limit integer default 20, p_students jsonb default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'phone', x.student_phone, 'parent', x.parent_phone, 'parent2', x.parent_phone2)), '[]'::jsonb) from (
    select s.id, s.name, coalesce(s.student_phone, '') student_phone, coalesce(s.parent_phone, '') parent_phone, coalesce(s.parent_phone2, '') parent_phone2
      from public.students s left join public.student_links l on l.student_id = s.id
     where not s.archived and l.app_user_id is null and btrim(coalesce(s.name, '')) <> ''
       and (case when jsonb_typeof(p_students) = 'array' then s.id::text in (select jsonb_array_elements_text(p_students))
                 else (l.app_link_tried is null or l.app_link_tried < now() - interval '1 day') and coalesce(l.app_link_why, '') <> 'roster_check' end)
     order by l.app_link_tried nulls first, s.id
     limit greatest(1, least(50, coalesce(p_limit, 20)))
  ) x;
$$;
revoke all on function public.app_link_due(integer, jsonb) from public, anon, authenticated;
grant execute on function public.app_link_due(integer, jsonb) to service_role;

/* ---------- 2. 사진 종류 · 보정본 · 흐림 ---------- */
alter table public.sub_files add column if not exists cls text;
alter table public.sub_files add column if not exists cls_at timestamptz;
alter table public.sub_files add column if not exists cls_tries integer not null default 0;
alter table public.sub_files add column if not exists scan_path text not null default '';
alter table public.sub_files add column if not exists scan_w integer;
alter table public.sub_files add column if not exists scan_h integer;
alter table public.sub_files add column if not exists scan_state text not null default '';
alter table public.sub_files add column if not exists scan_tries integer not null default 0;
alter table public.sub_files add column if not exists scan_day date;
alter table public.sub_files add column if not exists blur real;
alter table public.sub_files add column if not exists ow integer;
alter table public.sub_files add column if not exists oh integer;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sub_files_cls') then
    alter table public.sub_files add constraint sub_files_cls check (cls is null or cls in ('text', 'wrong', 'both', 'etc'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'sub_files_scan_state') then
    alter table public.sub_files add constraint sub_files_scan_state check (scan_state in ('', 'ok', 'orig', 'fail'));
  end if;
end $$;
create index if not exists sub_files_cls_due_idx on public.sub_files (sub_at desc) where cls is null and status = 'ok';
create index if not exists sub_files_scan_due_idx on public.sub_files (sub_at desc) where scan_state = '' and status = 'ok';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sub-scan', 'sub-scan', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

/* 설정 — 하루 상한(원장이 SQL 로 바꿀 수 있음) · sort = 종류 판별 · scan = 보정 */
insert into public.app_settings (key, value) values ('deep_photo_cfg', jsonb_build_object('sort_on', true, 'sort_day', 1500, 'scan_on', true, 'scan_day', 200))
on conflict (key) do nothing;
create or replace function public._deep_cfg() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.app_settings where key = 'deep_photo_cfg'), '{}'::jsonb)
         || jsonb_build_object('t', to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'));
$$;
revoke all on function public._deep_cfg() from public, anon, authenticated;
/* 오늘 쓴 수 — app_settings 'deep_photo_day' { day, sort, scan } */
create or replace function public._deep_day_add(p_kind text, p_n integer) returns integer language plpgsql security definer set search_path = public as $$
declare t text := to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'); v jsonb; n int;
begin
  select value into v from public.app_settings where key = 'deep_photo_day' for update;
  if v is null or v ->> 'day' is distinct from t then v := jsonb_build_object('day', t, 'sort', 0, 'scan', 0); end if;
  n := coalesce((v ->> p_kind)::int, 0) + greatest(0, coalesce(p_n, 0));
  v := v || jsonb_build_object(p_kind, n);
  insert into public.app_settings (key, value) values ('deep_photo_day', v) on conflict (key) do update set value = excluded.value, updated_at = now();
  return n;
end;
$$;
revoke all on function public._deep_day_add(text, integer) from public, anon, authenticated;

/* 종류 판별 차례(서버만 · king-pick 예약) — 올해 · 미리보기 있는 사진 · 아직 모름 · 3번 실패하면 그만 · 하루 상한 */
create or replace function public.deep_sort_due(p_limit integer default 12)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb := public._deep_cfg(); used int; lim int; out jsonb;
begin
  if not coalesce((c ->> 'sort_on')::boolean, false) then return '[]'::jsonb; end if;
  used := public._deep_day_add('sort', 0);
  lim := least(greatest(coalesce(p_limit, 12), 1), 30, greatest(0, coalesce((c ->> 'sort_day')::int, 0) - used));
  if lim <= 0 then return '[]'::jsonb; end if;
  with pick as (
    select f.id from public.sub_files f
     where f.cls is null and f.status = 'ok' and f.kind = 'image' and f.path <> '' and f.cls_tries < 3
       and f.sub_day >= make_date(extract(year from (now() at time zone 'Asia/Seoul'))::int, 1, 1)
     order by f.sub_at desc nulls last, f.id desc limit lim for update skip locked
  ), mark as (update public.sub_files f set cls_tries = f.cls_tries + 1 from pick where f.id = pick.id returning f.id, f.path)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'path', path)), '[]'::jsonb) into out from mark;
  perform public._deep_day_add('sort', jsonb_array_length(out));
  return out;
end;
$$;
revoke all on function public.deep_sort_due(integer) from public, anon, authenticated;
grant execute on function public.deep_sort_due(integer) to service_role;

create or replace function public.deep_sort_save(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with r as (select (x ->> 'id')::bigint id, x ->> 'cls' cls from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) x
              where coalesce(x ->> 'id', '') ~ '^\d{1,18}$' and x ->> 'cls' in ('text', 'wrong', 'both', 'etc'))
  update public.sub_files f set cls = r.cls, cls_at = now() from r where f.id = r.id and f.cls is null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.deep_sort_save(jsonb) from public, anon, authenticated;
grant execute on function public.deep_sort_save(jsonb) to service_role;

/* 보정 차례(코치룸 직원 브라우저 · 하루 한 번 · 10장씩) — 갤러리에 들어가는 사진(지문 장악 · 오답정리 · 둘 다)만 · 하루 상한 */
create or replace function public.deep_scan_batch(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb := public._deep_cfg(); t date := (now() at time zone 'Asia/Seoul')::date; used int; lim int; out jsonb;
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  if not coalesce((c ->> 'scan_on')::boolean, false) then return '[]'::jsonb; end if;
  used := public._deep_day_add('scan', 0);
  lim := least(greatest(coalesce(p_limit, 10), 1), 10, greatest(0, coalesce((c ->> 'scan_day')::int, 0) - used));
  if lim <= 0 then return '[]'::jsonb; end if;
  with pick as (
    select f.id from public.sub_files f
     where f.scan_state = '' and f.status = 'ok' and f.kind = 'image' and f.cls in ('text', 'wrong', 'both') and f.scan_tries < 3 and f.scan_day is distinct from t
     order by f.sub_at desc nulls last, f.id desc limit lim for update skip locked
  ), mark as (update public.sub_files f set scan_day = t, scan_tries = f.scan_tries + 1 from pick where f.id = pick.id returning f.id)
  select coalesce(jsonb_agg(jsonb_build_object('id', id)), '[]'::jsonb) into out from mark;
  perform public._deep_day_add('scan', jsonb_array_length(out));
  return out;
end;
$$;
revoke all on function public.deep_scan_batch(integer) from public, anon;
grant execute on function public.deep_scan_batch(integer) to authenticated;

/* 보정 결과(서버만 · 함수 sub-view scan_put) — ok = 보정본 저장 · orig = 보정이 이상해 원본 사용(흐림 · 크기만) */
create or replace function public.deep_scan_save(p_id bigint, p_state text, p_path text, p_w integer, p_h integer, p_blur real, p_ow integer, p_oh integer)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_state not in ('ok', 'orig', 'fail') then return false; end if;
  update public.sub_files set scan_state = p_state, scan_path = case when p_state = 'ok' then coalesce(p_path, '') else '' end,
         scan_w = case when p_state = 'ok' then p_w end, scan_h = case when p_state = 'ok' then p_h end,
         blur = case when p_blur between 0 and 100 then p_blur else blur end,
         ow = case when p_ow > 0 then p_ow else ow end, oh = case when p_oh > 0 then p_oh else oh end
   where id = p_id;
  return found;
end;
$$;
revoke all on function public.deep_scan_save(bigint, text, text, integer, integer, real, integer, integer) from public, anon, authenticated;
grant execute on function public.deep_scan_save(bigint, text, text, integer, integer, real, integer, integer) to service_role;

/* 브라우저 결과 숫자만(직원) */
create or replace function public.deep_scan_note(p_kind text, p_n integer default 1)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then return; end if;
  if p_kind not in ('scan_ok', 'scan_orig', 'scan_fail', 'scan_err') or coalesce(p_n, 0) <= 0 then return; end if;
  perform public._deep_day_add(p_kind, p_n);
end;
$$;
revoke all on function public.deep_scan_note(text, integer) from public, anon;
grant execute on function public.deep_scan_note(text, integer) to authenticated;

/* ---------- 3. 보여 주기 · 숨기기 ---------- */
create table if not exists public.deep_marks (
  student_id uuid not null references public.students(id) on delete cascade,
  kind       text not null check (kind in ('share', 'hide')),
  ref        text not null check (length(ref) between 1 and 80),
  made_at    timestamptz not null default now(),
  primary key (student_id, kind, ref)
);
alter table public.deep_marks enable row level security;
revoke all on public.deep_marks from anon, authenticated;

/* 질문 번호만 — 「3번」「3 번」「#3」「3,4번」「3~5번」 · 날짜 · 점수 · 쪽수(12월 · 80점 · p.3)는 번호가 아님 · 내용은 옮기지 않음 */
create or replace function public._deep_qnum(p text)
returns text language plpgsql immutable as $$
declare s text := coalesce(p, ''); m text[]; parts text[] := '{}'; g text; a int; b int; x text;
begin
  for m in select regexp_matches(s, '(\d{1,2}(?:\s*[,·~∼\-]\s*\d{1,2})*)\s*번(?!째)', 'g') loop
    g := regexp_replace(m[1], '\s', '', 'g');
    foreach x in array regexp_split_to_array(g, ',|·') loop
      if x ~ '^\d{1,2}[~∼\-]\d{1,2}$' then
        a := split_part(regexp_replace(x, '[∼\-]', '~'), '~', 1)::int; b := split_part(regexp_replace(x, '[∼\-]', '~'), '~', 2)::int;
        if a between 1 and 45 and b between 1 and 45 and a < b then parts := parts || (a || '~' || b); end if;
      elsif x ~ '^\d{1,2}$' and x::int between 1 and 45 then parts := parts || (x::int)::text;
      end if;
    end loop;
  end loop;
  for m in select regexp_matches(s, '#\s*(\d{1,2})(?!\d)', 'g') loop
    if m[1]::int between 1 and 45 then parts := parts || (m[1]::int)::text; end if;
  end loop;
  select array_agg(v order by o) into parts from (select v, min(o) o from unnest(parts) with ordinality u(v, o) group by v) z;
  if coalesce(array_length(parts, 1), 0) = 0 then return '학생 질문'; end if;
  return array_to_string(parts[1:4], '·') || '번 질문';
end;
$$;

/* 아주 짧은 인사만인지 — 「제출합니다」「감사합니다!」 등 */
create or replace function public._deep_greet(p text)
returns boolean language sql immutable as $$
  select length(t) <= 14 and t ~ '^(과제|제출|완료|확인|감사|수고|안녕|잘부탁|늦어서죄송|죄송|늦게|오늘|열심히|했습니다|합니다|드립니다|드려요|해요|했어요|ㅎ|ㅋ)+(합니다|했습니다|드립니다|해요|했어요|요|니다)?$'
    from (select regexp_replace(coalesce(p, ''), '[\s!~.,·^♡♥❤😊🙂🙏ㅠㅜ\-]+', '', 'g') t) x;
$$;

/* 기록 한 줄 키 — 앱 숙제 id · 없으면 제출 시각 */
create or replace function public._deep_key(h jsonb) returns text language sql immutable as $$
  select left(coalesce(nullif(h ->> 'id', ''), h ->> 'submittedAt', ''), 60);
$$;

create or replace function public._deep_scrub1(h jsonb, p_sh text[], p_hd text[], p_role text)
returns jsonb language plpgsql immutable as $$
declare k text := public._deep_key(h); m text; o jsonb := h;
begin
  if jsonb_typeof(h) <> 'object' then return h; end if;
  if (k || ':sp') = any(p_hd) then o := o - 'sp'; end if;
  if (k || ':im') = any(p_hd) then o := o - 'im'; end if;
  m := h ->> 'msg';
  if coalesce(m, '') <> '' then
    o := o || jsonb_build_object('qg', case when public._deep_greet(m) then 1 else 0 end);
    if p_role is distinct from 'student' and not (k = any(p_sh)) then
      o := (o - 'msg') || jsonb_build_object('qn', public._deep_qnum(m));
    end if;
  end if;
  return o;
end;
$$;

create or replace function public._deep_scrub(p_sid uuid, p_data jsonb, p_role text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare sh text[]; hd text[];
begin
  if jsonb_typeof(p_data) <> 'object' or jsonb_typeof(p_data -> 'history') <> 'array' then return p_data; end if;
  select coalesce(array_agg(ref) filter (where kind = 'share'), '{}'), coalesce(array_agg(ref) filter (where kind = 'hide'), '{}') into sh, hd
    from public.deep_marks where student_id = p_sid;
  return jsonb_set(p_data, '{history}', (select coalesce(jsonb_agg(public._deep_scrub1(e.h, sh, hd, p_role) order by e.n), '[]'::jsonb)
                                           from jsonb_array_elements(p_data -> 'history') with ordinality e(h, n)));
end;
$$;
revoke all on function public._deep_scrub(uuid, jsonb, text) from public, anon, authenticated;

/* 러닝노트 저장본 (166 을 고침) — 학부모 링크 · 숨긴 카드는 서버에서부터 거름 */
create or replace function public.hub_app_record(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; r public.app_records; uid bigint; role text := public._hub_role(p_code);
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  select l.app_user_id into uid from public.student_links l where l.student_id = s.id;
  if coalesce(s.app_share_code, '') = '' and uid is null then return null; end if;
  select * into r from public.app_records where student_id = s.id;
  if not found then return null; end if;
  if r.fail_reason = 'expired' and uid is null then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  if r.data is null or r.fetched_at is null then return null; end if;
  if r.fetched_at < now() - interval '48 hours' and uid is null then return null; end if;
  return jsonb_build_object('ok', true, 'data', public._deep_scrub(s.id, r.data, role), 'at', r.fetched_at, 'state', 'ok',
                            'old', case when uid is not null and jsonb_typeof(r.old) = 'object' then public._deep_scrub(s.id, r.old, role) end,
                            'stale', uid is not null and public._roster_lost(s.id));
end;
$$;
revoke all on function public.hub_app_record(text) from public;
grant execute on function public.hub_app_record(text) to anon, authenticated;

/* 학생 한마디(138 · 스위치 notes · 앱 통로가 생기면 sub_notes 에 쌓임)도 같은 규칙 (138 을 고침)
   학부모 링크 = 학생 메시지 원문 대신 질문 번호(qn)만(그날 체크한 카드가 있으면 원문) · 코치룸이 숨긴 성장 일기와 같은 글은 두 링크 모두 뺌 */
create or replace function public.hub_sub_notes(p_code text, p_day date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; role text := public._hub_role(p_code); hid text[]; shd boolean;
begin
  if not (public._class_c_conf() ->> 'notes')::boolean then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  select coalesce(array_agg(x.t), '{}') into hid
    from public.app_records a,
         lateral (select h ->> split_part(m.ref, ':', 2) t
                    from jsonb_array_elements(coalesce(case when jsonb_typeof(a.data -> 'history') = 'array' then a.data -> 'history' end, '[]'::jsonb)
                                              || coalesce(case when jsonb_typeof(a.old -> 'history') = 'array' then a.old -> 'history' end, '[]'::jsonb)) h
                    join public.deep_marks m on m.student_id = s.id and m.kind = 'hide' and m.ref = public._deep_key(h) || ':' || split_part(m.ref, ':', 2)) x
   where a.student_id = s.id and coalesce(x.t, '') <> '';
  /* 그날 체크한 카드(앱 숙제 id · 제출 시각 키)가 있으면 그날 원문 */
  select exists (select 1 from public.app_records a, jsonb_array_elements(coalesce(case when jsonb_typeof(a.data -> 'history') = 'array' then a.data -> 'history' end, '[]'::jsonb)) h
                  join public.deep_marks m on m.student_id = s.id and m.kind = 'share' and m.ref = public._deep_key(h)
                 where a.student_id = s.id and (h ->> 'submittedAt') ~ '^\d{4}-\d{2}-\d{2}T'
                   and ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date = p_day) into shd;
  return coalesce((select jsonb_agg(jsonb_build_object('at', n.sub_at, 'cat', n.category, 'qa', n.quiz_answer,
           'cr', n.cat_results, 'correct', n.correct, 'total', n.total, 'mins', n.mins, 'secs', n.secs, 'wa', n.wa, 'tc', n.tc)
           || case when n.message = '' then '{}'::jsonb
                   when role = 'student' or shd then jsonb_build_object('msg', n.message)
                   else jsonb_build_object('qn', public._deep_qnum(n.message), 'qg', case when public._deep_greet(n.message) then 1 else 0 end) end
           || case when n.self_praise <> '' and not (n.self_praise = any(hid)) then jsonb_build_object('sp', n.self_praise) else '{}'::jsonb end
           || case when n.improvement <> '' and not (n.improvement = any(hid)) then jsonb_build_object('im', n.improvement) else '{}'::jsonb end
           order by n.sub_at)
    from public.sub_notes n where n.student_id = s.id and n.sub_day = p_day), '[]'::jsonb);
end;
$$;
revoke all on function public.hub_sub_notes(text, date) from public;
grant execute on function public.hub_sub_notes(text, date) to anon, authenticated;

/* 「부모님께도 보여 주기」 — 학생 링크만 */
create or replace function public.hub_deep_share(p_code text, p_ref text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if public._hub_role(p_code) is distinct from 'student' then return jsonb_build_object('ok', false, 'reason', 'role'); end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived or coalesce(p_ref, '') !~ '^[0-9A-Za-z:.+\-]{1,60}$' then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  if p_on then insert into public.deep_marks (student_id, kind, ref) values (s.id, 'share', p_ref) on conflict do nothing;
  else delete from public.deep_marks where student_id = s.id and kind = 'share' and ref = p_ref; end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.hub_deep_share(text, text, boolean) from public;
grant execute on function public.hub_deep_share(text, text, boolean) to anon, authenticated;

create or replace function public.hub_deep_marks(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; role text := public._hub_role(p_code);
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  return jsonb_build_object('ok', true, 'role', coalesce(role, 'parent'),
    'shared', case when role = 'student' then coalesce((select jsonb_agg(ref order by ref) from public.deep_marks where student_id = s.id and kind = 'share'), '[]'::jsonb) else '[]'::jsonb end);
end;
$$;
revoke all on function public.hub_deep_marks(text) from public;
grant execute on function public.hub_deep_marks(text) to anon, authenticated;

/* 코치룸(직원) — 그 학생 성장 일기 카드 목록 · 숨기기 / 보이기 */
create or replace function public.staff_deep_diary(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d jsonb; o jsonb;
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  select data, old into d, o from public.app_records where student_id = p_student;
  return coalesce((select jsonb_agg(jsonb_build_object('ref', x.ref, 'k', x.k, 'at', x.ts, 't', x.t, 'hide', exists (select 1 from public.deep_marks m where m.student_id = p_student and m.kind = 'hide' and m.ref = x.ref)) order by x.ts desc)
                     from (select public._deep_key(h) || ':' || k ref, k, h ->> 'submittedAt' as ts, h ->> k as t
                             from jsonb_array_elements(coalesce(case when jsonb_typeof(d -> 'history') = 'array' then d -> 'history' end, '[]'::jsonb)
                                                       || coalesce(case when jsonb_typeof(o -> 'history') = 'array' then o -> 'history' end, '[]'::jsonb)) h,
                                  unnest(array['sp', 'im']) k
                            where coalesce(h ->> k, '') <> '') x), '[]'::jsonb);
end;
$$;
revoke all on function public.staff_deep_diary(uuid) from public, anon;
grant execute on function public.staff_deep_diary(uuid) to authenticated;

create or replace function public.staff_deep_hide(p_student uuid, p_ref text, p_on boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  if coalesce(p_ref, '') !~ '^[0-9A-Za-z:.+\-]{1,60}:(sp|im)$' then return false; end if;
  if p_on then insert into public.deep_marks (student_id, kind, ref) values (p_student, 'hide', p_ref) on conflict do nothing;
  else delete from public.deep_marks where student_id = p_student and kind = 'hide' and ref = p_ref; end if;
  return true;
end;
$$;
revoke all on function public.staff_deep_hide(uuid, text, boolean) from public, anon;
grant execute on function public.staff_deep_hide(uuid, text, boolean) to authenticated;

/* ---------- 4. 사진 목록 · 장면 후보 ---------- */
/* 장면 후보 — 종류가 맞고(지문 장악: text · both / 오답정리: wrong · both) 초점이 괜찮은 사진 · 서로 다른 날 · 주간 우수자 판단 → 앱 점수 → 빼곡함 순 */
create or replace function public._deep_scene_list(p_sid uuid, p_year integer, p_kind text)
returns jsonb language sql stable security definer set search_path = public as $$
  with k as (
    select (c ->> 'fid')::bigint fid, bool_or(w.status = 'picked' and w.picked = p_sid) pk,
           max(case when (c ->> 'ai') ~ '^\d+(\.\d+)?$' then (c ->> 'ai')::numeric end) ai
      from public.king_weeks w cross join lateral jsonb_array_elements(coalesce(w.candidates, '[]'::jsonb) || coalesce(w.spares, '[]'::jsonb)) c
     where w.kind = p_kind and c ->> 'sid' = p_sid::text and (c ->> 'fid') ~ '^\d{1,18}$'
       and w.lesson_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31) + 7
     group by 1
  ), sc as (
    select ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date d, max((h ->> (case when p_kind = 'wrong' then 'wa' else 'tc' end))::numeric) v
      from public.app_records a,
           jsonb_array_elements(coalesce(case when jsonb_typeof(a.data -> 'history') = 'array' then a.data -> 'history' end, '[]'::jsonb)
                                || coalesce(case when jsonb_typeof(a.old -> 'history') = 'array' then a.old -> 'history' end, '[]'::jsonb)) h
     where a.student_id = p_sid and (h ->> 'submittedAt') ~ '^\d{4}-\d{2}-\d{2}T' and (h ->> (case when p_kind = 'wrong' then 'wa' else 'tc' end)) ~ '^\d+(\.\d+)?$'
     group by 1
  ), f as (
    select distinct on (f.sub_day) f.id, f.sub_day, coalesce(k.pk, false) pk, k.ai, sc.v, f.ink, f.sub_at
      from public.sub_files f left join k on k.fid = f.id left join sc on sc.d = f.sub_day
     where f.student_id = p_sid and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
       and f.status = 'ok' and f.path <> '' and f.cls in (p_kind, 'both') and coalesce(f.blur, 100) >= 12
       and not public._deep_hidden(p_sid, f.id)
     order by f.sub_day, coalesce(k.pk, false) desc, k.ai desc nulls last, f.ink desc nulls last, f.sub_at desc
  )
  select coalesce(jsonb_agg(id order by pk desc, ai desc nulls last, v desc nulls last, ink desc nulls last, sub_at desc), '[]'::jsonb)
    from (select * from f order by pk desc, ai desc nulls last, v desc nulls last, ink desc nulls last, sub_at desc limit 12) z;
$$;
revoke all on function public._deep_scene_list(uuid, integer, text) from public, anon, authenticated;

create or replace function public.hub_deep_photos(p_code text, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; st jsonb; sw jsonb;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  st := public._deep_scene_list(s.id, p_year, 'text');
  sw := public._deep_scene_list(s.id, p_year, 'wrong');
  return jsonb_build_object('ok', true, 'year', p_year,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'day', f.sub_day, 'title', f.title, 'w', f.w, 'h', f.h)
                                        || case when f.cls is not null then jsonb_build_object('c', f.cls) else '{}'::jsonb end
                                        || case when f.blur is not null and f.blur < 12 then jsonb_build_object('b', 1) else '{}'::jsonb end
                                        || case when f.scan_state = 'ok' then jsonb_build_object('s', 1) else '{}'::jsonb end
                                        order by f.sub_at desc, f.id desc)
                         from (select f.* from public.sub_files f
                                where f.student_id = s.id and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
                                  and f.status = 'ok' and f.path <> ''
                                  and not exists (select 1 from public.online_marks m where m.student_id = s.id and m.kind = 'photo' and m.state = 'hide' and m.ref = f.id::text)
                                order by f.sub_at desc limit 600) f), '[]'::jsonb),
    'scene', jsonb_build_object('text', st -> 0, 'wrong', (select e.v from jsonb_array_elements(sw) e(v) where e.v <> coalesce(st -> 0, 'null'::jsonb) limit 1)),
    'scenes', jsonb_build_object('text', st, 'wrong', sw));
end;
$$;
revoke all on function public.hub_deep_photos(text, integer) from public;
grant execute on function public.hub_deep_photos(text, integer) to anon, authenticated, service_role;

/* 서명 목록(서버만 · 180 을 고침) — 보정본 경로(scan)도 */
create or replace function public.hub_deep_rows(p_code text, p_ids bigint[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  return coalesce((select jsonb_agg(public._sub_row(f, false) || jsonb_build_object('scan', case when f.scan_state = 'ok' then f.scan_path else '' end))
                     from public.sub_files f
                    where f.student_id = s.id and f.id = any(p_ids[1:40]) and f.status = 'ok' and f.path <> '' and not public._deep_hidden(s.id, f.id)), '[]'::jsonb);
end;
$$;
revoke all on function public.hub_deep_rows(text, bigint[]) from public, anon, authenticated;
grant execute on function public.hub_deep_rows(text, bigint[]) to service_role;

/* ---------- 5. 예약 — 사진 종류 판별(10분마다 · king-pick) ---------- */
do $$ begin
  if exists (select 1 from cron.job where jobname = 'deep-sort') then perform cron.unschedule('deep-sort'); end if;
end $$;
select cron.schedule('deep-sort', '4-59/10 * * * *', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/king-pick',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"sort"}'::jsonb,
    timeout_milliseconds := 150000
  );
$job$);

/* ---------- 확인 — 1 ~ 6 은 ok = true · 그 아래는 숫자(학생 이름 · 번호 없음) ---------- */
select '1 연결 채우기 · 확인 필요 표시' as what, (to_regprocedure('public.app_roster_link(bigint, jsonb)') is not null and to_regprocedure('public.app_roster_link_due()') is not null)::text as ok
union all select '2 사진 종류 · 보정 칸', (exists (select 1 from information_schema.columns where table_name = 'sub_files' and column_name = 'cls')
                                         and exists (select 1 from storage.buckets where id = 'sub-scan'))::text
union all select '3 예약 deep-sort', (exists (select 1 from cron.job where jobname = 'deep-sort'))::text
union all select '4 손님 — 보여 주기 · 목록만', (has_function_privilege('anon', 'public.hub_deep_share(text, text, boolean)', 'execute')
                                              and not has_function_privilege('anon', 'public.staff_deep_hide(uuid, text, boolean)', 'execute')
                                              and not has_function_privilege('anon', 'public.deep_sort_save(jsonb)', 'execute'))::text
union all select '5 질문 번호 요약', (public._deep_qnum('3번이랑 4 번 모르겠어요 12월 80점 p.3') = '3·4번 질문' and public._deep_qnum('#7 질문') = '7번 질문'
                                      and public._deep_qnum('3~5번') = '3~5번 질문' and public._deep_qnum('선지가 헷갈려요') = '학생 질문')::text
union all select '6 인사만', (public._deep_greet('제출합니다!') and public._deep_greet('감사합니다 ^^') and not public._deep_greet('3번 질문 있어요'))::text
union all select * from (
  select '12월 반 · ' || k.name,
         '학생 ' || count(s.id) || ' · 앱 연결 ' || count(l.app_user_id) || ' · 공유 토큰 ' || count(nullif(l.app_share_code, '')) ||
         ' · 연결 확인 필요 ' || count(*) filter (where l.app_user_id is null and l.app_link_why = 'roster_check') ||
         ' · 연결 없음 ' || count(*) filter (where l.app_user_id is null and coalesce(nullif(l.app_share_code, ''), '') = '') ||
         ' · 앱 반 번호 ' || case when k.app_class_id is null then '없음' else '있음' end
    from public.classes k join public.students s on s.class_name = k.name and not s.archived left join public.student_links l on l.student_id = s.id
   where not coalesce(k.archived, false) and k.name ~ '12(-\d+)?월' and k.name like '%마라톤%'
   group by k.name, k.app_class_id order by k.name) z
union all select '올해 앱 글 칸(과제 수)', (select '과제 ' || count(*) || ' · 학생 메시지 ' || count(*) filter (where coalesce(h ->> 'msg', '') <> '') ||
                                          ' · 쌤 답변 ' || count(*) filter (where coalesce(h ->> 'fb', '') <> '') ||
                                          ' · 잘한 점 ' || count(*) filter (where coalesce(h ->> 'sp', '') <> '') ||
                                          ' · 발전하고 싶은 점 ' || count(*) filter (where coalesce(h ->> 'im', '') <> '')
                                     from public.app_records a, jsonb_array_elements(case when jsonb_typeof(a.data -> 'history') = 'array' then a.data -> 'history' else '[]'::jsonb end) h
                                    where (h ->> 'submittedAt') >= to_char(now(), 'YYYY') || '-01-01')
union all select '올해 사진(미리보기 있음)', (select '사진 ' || count(*) || ' · 지문 장악 ' || count(*) filter (where cls = 'text') || ' · 오답정리 ' || count(*) filter (where cls = 'wrong') ||
                                            ' · 둘 다 ' || count(*) filter (where cls = 'both') || ' · 기타 ' || count(*) filter (where cls = 'etc') || ' · 아직 ' || count(*) filter (where cls is null) ||
                                            ' · 보정본 ' || count(*) filter (where scan_state = 'ok') || ' · 원본 사용 ' || count(*) filter (where scan_state = 'orig') ||
                                            ' · 초점 나감(12 미만) ' || count(*) filter (where blur < 12) || '/' || count(blur)
                                       from public.sub_files where status = 'ok' and path <> '' and kind = 'image' and sub_day >= make_date(extract(year from now())::int, 1, 1))
union all select '원본 크기(보정 때 잰 것 · 긴 변 중앙값 px)', (select coalesce(percentile_cont(0.5) within group (order by greatest(ow, oh))::int::text, '아직 없음') from public.sub_files where ow > 0);

notify pgrst, 'reload schema';
