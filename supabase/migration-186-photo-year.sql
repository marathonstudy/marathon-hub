-- migration-186 — 1년 치 필기 사진 목록 (20261220a · 185 다음에 실행 · 여러 번 실행해도 됨)
--
-- 왜: 정밀 분석 필기 갤러리에 1년 내내 낸 학생도 사진이 몇 장뿐.
--   ① 사진(sub_files)은 사진 목록(app_records.subs)에서만 생겼는데, 그 목록은 왕 후보용으로 「최근 120일」만 받게 되어 있었음.
--   ② 학생 기준 주소(앱 학생 번호)로 받은 기록에는 쓸 수 있는 사진 주소가 오지 않아, 그 경우 「있던 목록 그대로 둠」.
--      목록은 공유 코드(한 반 리포트)로 받은 날에만 바뀜 → 12/13 공유 코드로 한 번 받은 뒤(10~11월 반 과제 30개) 그대로 멈춤.
-- 무엇 (함수 app-sync · sub-view 다시 배포와 함께):
--   1. sub_files_add — 받을 때마다 받은 과제의 사진을 sub_files 에 더함(기간 제한 없음 · 같은 주소면 건너뜀 · 지우지 않음 · 원본은 주소만)
--   2. 1년 치 사진 — 사진이 실제로 들어 있는 「반 공유 리포트」를 반(달)마다 하나씩:
--      학생마다 지금 반 토큰 · 지난 반 토큰(student_share_hist) · 앱 반 명단 토큰(app_roster_share)
--      photo_due(받을 차례) · photo_share_save(반마다 저장 · photo_share_seen 에 진행)
--      이미 받은 반은 다시 묻지 않음 · 실패하면 그 반만 나중에 다시(10분 → 6시간) · 진행 중인 반(최근 45일에 낸 과제)은 하루 한 번 다시
--   3. 종류 나누기(deep_sort_due) — 최근 사진부터(그대로) · 하루 한도: 밀린 사진이 있는 동안만 5,000장(sort_boost) → 다 끝나면 저절로 원래(sort_day 1,500)
--   4. 지금 수강 중(183 _deep_active) 학생 전원을 「사진 목록 다시 받을 차례」(맨 앞)로 표시
-- 학생 원본 사진 · 기록은 지우거나 바꾸지 않음. 토큰 값은 확인 표 · 기록에 내보내지 않음. 문자 · 알림톡 없음.

/* ---------- 0. 진행 칸 ---------- */
alter table public.app_records add column if not exists photo_rush timestamptz;    -- 사진 목록 다시 받을 차례로 표시한 때(맨 앞)
alter table public.app_records add column if not exists photo_n integer not null default 0;   -- 반 리포트로 새로 더한 사진 수

create table if not exists public.photo_share_seen (
  student_id uuid not null references public.students(id) on delete cascade,
  token      text not null,
  ok_at      timestamptz,                -- 마지막으로 받은 때
  try_at     timestamptz,
  fails      integer not null default 0,
  gone       boolean not null default false,   -- 앱에 없는 리포트(404) — 다시 묻지 않음
  last_sub   timestamptz,                -- 그 리포트의 가장 늦은 제출 시각(진행 중인 반인지)
  n          integer not null default 0, -- 그 리포트로 새로 더한 사진 수(누적)
  err        text not null default '',
  primary key (student_id, token)
);
alter table public.photo_share_seen enable row level security;
revoke all on public.photo_share_seen from anon, authenticated;

/* ---------- 1. 사진 더하기 — 한 학생 몫(안에서만 씀) ---------- */
create or replace function public._photo_rows_add(p_sid uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare s jsonb; f jsonb; u text; t text; n int := 0; k int;
begin
  for s in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) loop
    if coalesce(s ->> 'submittedAt', '') !~ '^\d{4}-\d{2}-\d{2}T' then continue; end if;
    for f in select * from jsonb_array_elements(case when jsonb_typeof(s -> 'files') = 'array' then s -> 'files' else '[]'::jsonb end) loop
      u := left(coalesce(f ->> 'url', ''), 400);
      if u !~ '^(/(objects|uploads)/|https://(www\.)?marathonstudy\.com/)' then continue; end if;
      t := lower(coalesce(f ->> 'type', ''));
      insert into public.sub_files (student_id, src, kind, sub_at, sub_day, title, status)
      values (p_sid, u, case when t = 'application/pdf' or u ~* '\.pdf(\?|$)' then 'pdf' else 'image' end,
              (s ->> 'submittedAt')::timestamptz, ((s ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date,
              left(coalesce(s ->> 'title', ''), 200),
              case when t = 'application/pdf' or u ~* '\.pdf(\?|$)' then 'pdf' else 'wait' end)
      on conflict (student_id, src) do nothing;
      get diagnostics k = row_count;
      n := n + k;
    end loop;
  end loop;
  return n;
end;
$$;
revoke all on function public._photo_rows_add(uuid, jsonb) from public, anon, authenticated;

/* 받기마다 부름(서버만) — [{ id, photos }] · 한 학생이 잘못돼도 나머지는 그대로 */
create or replace function public.sub_files_add(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) loop
    if coalesce(r ->> 'id', '') !~ '^[0-9a-f-]{36}$' then continue; end if;
    begin
      n := n + public._photo_rows_add((r ->> 'id')::uuid, r -> 'photos');
    exception when others then null;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.sub_files_add(jsonb) from public, anon, authenticated;
grant execute on function public.sub_files_add(jsonb) to service_role;

/* ---------- 2. 반 리포트 받을 차례 ---------- */
/* 학생마다 아는 공유 토큰 — 지금 반 · 지난 반 · 앱 반 명단 */
create or replace function public._photo_tokens()
returns table (sid uuid, tok text) language sql stable security definer set search_path = public as $$
  select x.sid, x.tok from (
    select l.student_id sid, l.app_share_code tok from public.student_links l where coalesce(l.app_share_code, '') <> ''
    union
    select h.student_id, h.token from public.student_share_hist h
    union
    select l.student_id, r.token from public.student_links l join public.app_roster_share r on r.uid = l.app_user_id
  ) x
  where x.tok ~ '^[A-Za-z0-9_-]{8,128}$';
$$;
revoke all on function public._photo_tokens() from public, anon, authenticated;

/* 받을 토큰이 있는 학생(서버만) — 표시한 학생 맨 앞 · 그다음 수강 중 · 학생마다 토큰 6개까지
   받을 토큰 = 아직 못 받음(실패 쉼 지남) 또는 진행 중인 반(최근 45일에 낸 과제)인데 마지막으로 받은 지 20시간 넘음 · 앱에 없는 리포트(gone)는 빼고 */
create or replace function public.photo_due(p_limit integer default 30)
returns jsonb language sql security definer set search_path = public as $$
  with c as (
    select t.sid, t.tok, (a.photo_rush is not null and coalesce(p.try_at, '-infinity') < a.photo_rush) rush, p.try_at
      from public._photo_tokens() t
      join public.students s on s.id = t.sid and not s.archived
      join public.app_records a on a.student_id = t.sid
      left join public.photo_share_seen p on p.student_id = t.sid and p.token = t.tok
     where (a.photo_rush is not null or public._deep_active(s.id))
       and not coalesce(p.gone, false)
       and (p.student_id is null
            or (p.ok_at is null and (p.fails = 0 or p.try_at is null
                                     or p.try_at < now() - case when p.fails <= 1 then interval '10 minutes'
                                                                 else least(interval '6 hours', interval '30 minutes' * power(2, least(p.fails, 8) - 2)) end))
            or (p.ok_at is not null and p.ok_at < now() - interval '20 hours' and p.last_sub > now() - interval '45 days'))
  ), g as (
    select sid, bool_or(rush) rush, min(try_at) t0,
           (array_agg(tok order by try_at nulls first, tok))[1:6] toks
      from c group by sid
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', z.sid, 'toks', to_jsonb(z.toks)) order by z.rush desc, z.t0 nulls first, z.sid), '[]'::jsonb)
    from (select * from g order by rush desc, t0 nulls first, sid limit greatest(1, least(60, coalesce(p_limit, 30)))) z;
$$;
revoke all on function public.photo_due(integer) from public, anon, authenticated;
grant execute on function public.photo_due(integer) to service_role;

/* 반마다 저장(서버만) — { id, token, status: ok | fail | gone, photos, last, err } */
create or replace function public.photo_share_save(p_row jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare sid uuid; tok text; st text; k int := 0; lastv timestamptz;
begin
  if jsonb_typeof(p_row) <> 'object' or coalesce(p_row ->> 'id', '') !~ '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false); end if;
  sid := (p_row ->> 'id')::uuid;
  tok := coalesce(p_row ->> 'token', '');
  if tok !~ '^[A-Za-z0-9_-]{8,128}$' then return jsonb_build_object('ok', false); end if;
  st := coalesce(p_row ->> 'status', '');
  insert into public.photo_share_seen (student_id, token) values (sid, tok) on conflict do nothing;
  if st in ('fail', 'gone') then
    update public.photo_share_seen set try_at = now(), fails = fails + 1, gone = (st = 'gone'),
           err = left(regexp_replace(coalesce(p_row ->> 'err', ''), '[\r\n]+', ' ', 'g'), 120)
     where student_id = sid and token = tok;
    return jsonb_build_object('ok', true, 'status', st);
  end if;
  if st <> 'ok' then return jsonb_build_object('ok', false); end if;
  k := public._photo_rows_add(sid, p_row -> 'photos');
  lastv := case when coalesce(p_row ->> 'last', '') ~ '^\d{4}-\d{2}-\d{2}T' then (p_row ->> 'last')::timestamptz end;
  update public.photo_share_seen set ok_at = now(), try_at = now(), fails = 0, err = '', n = n + k, last_sub = coalesce(lastv, last_sub)
   where student_id = sid and token = tok;
  update public.app_records set photo_n = photo_n + k where student_id = sid;
  return jsonb_build_object('ok', true, 'status', 'ok', 'added', k);
end;
$$;
revoke all on function public.photo_share_save(jsonb) from public, anon, authenticated;
grant execute on function public.photo_share_save(jsonb) to service_role;

/* ---------- 3. 종류 나누기 — 182 그대로 + 하루 한도: 밀린 사진이 있는 동안 sort_boost(5,000) · 다 끝나면 sort_boost 를 지워 원래 sort_day ---------- */
create or replace function public.deep_sort_due(p_limit integer default 12)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb := public._deep_cfg(); used int; lim int; cap int; out jsonb; y date := make_date(extract(year from (now() at time zone 'Asia/Seoul'))::int, 1, 1);
begin
  if not coalesce((c ->> 'sort_on')::boolean, false) then return '[]'::jsonb; end if;
  cap := coalesce((c ->> 'sort_day')::int, 0);
  if coalesce((c ->> 'sort_boost')::int, 0) > 0 then
    if exists (select 1 from public.sub_files f
                where f.cls is null and f.kind = 'image' and f.status in ('wait', 'ok') and f.cls_tries < 3 and f.sub_day >= y) then
      cap := greatest(cap, (c ->> 'sort_boost')::int);
    else
      update public.app_settings set value = value - 'sort_boost', updated_at = now() where key = 'deep_photo_cfg';   -- 밀린 사진 끝 → 원래 한도
    end if;
  end if;
  used := public._deep_day_add('sort', 0);
  lim := least(greatest(coalesce(p_limit, 12), 1), 30, greatest(0, cap - used));
  if lim <= 0 then return '[]'::jsonb; end if;
  with pick as (
    select f.id from public.sub_files f
     where f.cls is null and f.status = 'ok' and f.kind = 'image' and f.path <> '' and f.cls_tries < 3
       and f.sub_day >= y
     order by f.sub_at desc nulls last, f.id desc limit lim for update skip locked
  ), mark as (update public.sub_files f set cls_tries = f.cls_tries + 1 from pick where f.id = pick.id returning f.id, f.path)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'path', path)), '[]'::jsonb) into out from mark;
  perform public._deep_day_add('sort', jsonb_array_length(out));
  return out;
end;
$$;
revoke all on function public.deep_sort_due(integer) from public, anon, authenticated;
grant execute on function public.deep_sort_due(integer) to service_role;

/* 밀린 사진을 처리하는 동안만 하루 5,000장 — 처음 실행 때 한 번만 켬(다 끝나 저절로 지워진 뒤 다시 실행해도 또 켜지지 않게) */
update public.app_settings set value = value || jsonb_build_object('sort_boost', 5000), updated_at = now()
 where key = 'deep_photo_cfg' and not exists (select 1 from public.app_settings where key = 'photo_redo_186');

/* ---------- 4. 지금 수강 중 학생 전원 — 사진 목록 다시 받을 차례(맨 앞) ---------- */
insert into public.app_settings (key, value)
values ('photo_redo_186', jsonb_build_object('at', now(), 'why', '1년 치 필기 사진 목록 받기 — 지금 수강 중 학생 한 번'))
on conflict (key) do nothing;

with t as (select (value ->> 'at')::timestamptz at0 from public.app_settings where key = 'photo_redo_186')
update public.app_records r set photo_rush = now()
  from public.students s, t
 where r.student_id = s.id
   and not s.archived
   and public._deep_active(s.id)
   and (r.photo_rush is null or r.photo_rush < t.at0);       -- 이번에 이미 표시한 학생은 그대로(받는 중이면 이어서 · 받은 반은 다시 안 물음)

notify pgrst, 'reload schema';

/* ---------- 확인 표 — 숫자만(토큰 · 주소 없음) ---------- */
with t as (
  select (select (value ->> 'at')::timestamptz from public.app_settings where key = 'photo_redo_186') at0,
         make_date(extract(year from (now() at time zone 'Asia/Seoul'))::int, 1, 1) y
), act as (
  select s.id, r.student_id is not null has_rec, coalesce(r.photo_rush >= (select at0 from t), false) marked, r.fetched_at, r.subs_at
    from public.students s left join public.app_records r on r.student_id = s.id
   where not s.archived and public._deep_active(s.id)
), tk as (
  select t2.sid, t2.tok, p.ok_at, p.fails, coalesce(p.gone, false) gone
    from public._photo_tokens() t2
    join act a on a.id = t2.sid and a.marked
    left join public.photo_share_seen p on p.student_id = t2.sid and p.token = t2.tok
), per as (
  select sid, count(*) n, count(*) filter (where ok_at is null and not gone) wait, count(*) filter (where ok_at is null and fails > 0 and not gone) bad
    from tk group by sid
), n as (
  select (select count(*) from act) all_n,
         (select count(*) from act where marked) marked_n,
         (select count(*) from act a where a.marked and not exists (select 1 from per p where p.sid = a.id)) notok_n,
         (select count(*) from act where not has_rec) norec_n,
         (select count(*) from per where wait > 0) wait_n,
         (select count(*) from per where wait = 0) done_n,
         (select count(*) from per where bad > 0) fail_n,
         (select coalesce(sum(wait), 0) from per) tok_left,
         (select count(*) from act where has_rec and fetched_at is not null and (subs_at is null or subs_at < fetched_at - interval '1 day')) stale_subs
), ph as (
  select count(*) filter (where f.kind = 'image') img,
         count(*) filter (where f.kind = 'image' and f.status = 'wait') wait_thumb,
         count(*) filter (where f.kind = 'image' and f.cls is null and f.status in ('wait', 'ok') and f.cls_tries < 3) unsorted
    from public.sub_files f where f.sub_day >= (select y from t)
)
select '1 사진 목록 다시 받을 차례로 표시한 학생(수강 중)' as what, (select marked_n from n)::text || '명' as ok
union all select '2 그중 아직 받을 반이 남은 학생 · 다 받은 학생', (select wait_n from n)::text || '명 · ' || (select done_n from n)::text || '명'
union all select '3 수강 중 학생 전체', (select all_n from n)::text || '명'
union all select '4 표시 안 함 — 앱 기록 줄 없음 / 표시했지만 공유 토큰이 하나도 없어 받을 길 없음', (select norec_n from n)::text || '명 / ' || (select notok_n from n)::text || '명'
union all select '5 실패해서 쉬는 반이 있는 학생(그 반만 나중에 다시)', (select fail_n from n)::text || '명'
union all select '6 남은 요청 수(반 리포트 1개 = 1번)', (select tok_left from n)::text || '번'
union all select '7 예상 완료 시간(5분마다 최대 30번 · 낮에는 평소 받기 뒤 남은 시간만 써서 더 걸릴 수 있음)',
                 (ceil((select tok_left from n)::numeric / 30)::int * 5)::text || '분쯤 · '
                 || to_char((now() + make_interval(mins => ceil((select tok_left from n)::numeric / 30)::int * 5)) at time zone 'Asia/Seoul', 'MM-DD HH24:MI') || ' 무렵(한국 시간)'
union all select '8 올해 사진 · 미리보기 기다림 · 종류 안 나눔', (select img from ph)::text || '장 · ' || (select wait_thumb from ph)::text || '장 · ' || (select unsorted from ph)::text || '장'
union all select '9 종류 나누기 하루 한도(밀린 사진이 끝나면 원래로)',
                 coalesce((select (value ->> 'sort_boost') from public.app_settings where key = 'deep_photo_cfg'), '없음(원래 한도)') || ' / 원래 '
                 || coalesce((select (value ->> 'sort_day') from public.app_settings where key = 'deep_photo_cfg'), '?')
union all select '10 기록은 새로 받았는데 사진 목록(subs)은 하루 넘게 그대로인 수강 중 학생(멈춤 원인 확인용)', (select stale_subs from n)::text || '명'
union all select '11 처음 실행한 시각(한국 시간)', to_char((select at0 from t) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI');
