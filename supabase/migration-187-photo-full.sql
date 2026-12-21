-- migration-187 — 정밀 분석 5차 · 1년 치 필기 사진 빠짐없이 (20261222a · 186 다음에 실행 · 여러 번 실행해도 됨)
--
-- 왜 (12/22 확인):
--   ① 앱 /api/hub/student-records 는 과제마다 files(사진 주소)를 보내는데, 러닝노트가 받은 뒤 버렸음
--      — 기록 저장(pick)은 사진 주소를 넣지 않고, 사진 목록(subs)은 최근 120일 · 과제당 8장만, 옛 기록 달별 받기는 files 를 sub_files 로 넘기지 않았음
--   ② 미리보기 예약(sub-thumbs)이 서버 함수에서 원본 사진을 풀다가 계산 한도(WORKER_RESOURCE_LIMIT)로 매번 강제 종료 · 끊긴 사진이 줄 맨 앞을 막음
-- 무엇 (함수 app-sync · sub-view · king-pick 다시 배포와 함께):
--   1. 사진 목록 — 학생 기준 주소로 학생 × 달(1월 → 이번 달) · photo_user_month(달마다 진행 · 앱이 보낸 사진 수) · photo_user_due · photo_user_save
--      이미 받은 달은 다시 안 받음(지난달 · 이번 달만 하루 한 번 다시 — 새 과제 사진) · 실패한 달만 10분 → 6시간 쉬고 다시 · 사진 주소는 sub_files 에만
--      공유 토큰 길(photo_due)은 보조 — 앱 학생 번호가 없는 학생만
--   2. 미리보기 — 앱 /api/hub/thumb 의 600px JPEG 를 받아 저장(서버에서 원본을 풀지 않음) · sub_thumb_take(꺼내기 전에 시도 수 + 가져감 표시) · sub_thumb_put(이유 저장)
--      gone · too_big · format 은 다시 안 함 · busy · off · timeout 은 나중에 · off · 열쇠 문제면 잠깐 전체 쉼 · 예약 1분마다 2번
--   3. 빼곡함 — 미리보기로 센 값(dense_t) · 순간 포착 · 사진 점수는 보정본 값(dense)이 있으면 그것, 없으면 dense_t
--   4. 종류 나누기 하루 한도 — 밀린 사진이 있는 동안 20,000장(sort_boost) · 다 끝나면 저절로 1,500장(186 의 deep_sort_due 그대로)
--   5. 경보 — 몰아 받는 중인 학생(사진 목록 · 옛 기록)은 「밀림」 셈에서 뺌
--   6. 코치룸 「오늘」 진행 한 줄 — 사진 목록 · 미리보기 · 분류 % (app_sync_late 에 숫자만)
--   7. 지금 수강 중 학생 전원 「사진 목록 다시 받을 차례」
-- 학생 원본 사진 · 기록 · 원본 주소는 지우거나 바꾸지 않음. 문자 · 알림톡 없음. 확인 표는 숫자만.

/* ---------- 0. 칸 · 표 ---------- */
alter table public.sub_files add column if not exists thumb_why text not null default '';
alter table public.sub_files add column if not exists thumb_next timestamptz;
alter table public.sub_files add column if not exists dense_t real;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sub_files_dense_t_chk') then
    alter table public.sub_files add constraint sub_files_dense_t_chk check (dense_t is null or dense_t between 0 and 100);
  end if;
end $$;
alter table public.app_records add column if not exists photo_done_at timestamptz;   -- 1월 ~ 이번 달 사진 목록을 다 받은 때

create table if not exists public.photo_user_month (
  student_id uuid not null references public.students(id) on delete cascade,
  month      date not null,                    -- 그달 1일
  ok_at      timestamptz,                      -- 마지막으로 받은 때
  try_at     timestamptz,
  fails      integer not null default 0,
  err        text not null default '',
  files      integer not null default 0,       -- 앱이 보낸 그달 사진 수(쓸 수 있는 것)
  added      integer not null default 0,       -- 이 길로 새로 더한 사진 수(누적)
  primary key (student_id, month)
);
alter table public.photo_user_month enable row level security;
revoke all on public.photo_user_month from anon, authenticated;

/* 올해 1월 ~ 이번 달(한국 날짜) */
create or replace function public._photo_months()
returns setof date language sql stable set search_path = public as $$
  select m::date from generate_series(make_date(extract(year from (now() at time zone 'Asia/Seoul'))::int, 1, 1),
                                      date_trunc('month', (now() at time zone 'Asia/Seoul'))::date, interval '1 month') m;
$$;
revoke all on function public._photo_months() from public, anon, authenticated;

/* ---------- 1. 사진 목록 — 학생 × 달 ---------- */
/* 받을 차례(서버만) — [{ id, uid, month }] · 처음 받는 달 먼저 · 표시한 학생 먼저 · 최근 달부터 */
create or replace function public.photo_user_due(p_limit integer default 200)
returns jsonb language sql security definer set search_path = public as $$
  with st as (
    select s.id, l.app_user_id uid, (a.photo_rush is not null) rush
      from public.students s
      join public.student_links l on l.student_id = s.id and l.app_user_id is not null
      join public.app_records a on a.student_id = s.id
     where not s.archived and (a.photo_rush is not null or public._deep_active(s.id))
  ), c as (
    select st.id, st.uid, st.rush, m.m as month, p.ok_at
      from st cross join public._photo_months() m(m)
      left join public.photo_user_month p on p.student_id = st.id and p.month = m.m
     where p.student_id is null
        or (p.ok_at is null and (p.fails = 0 or p.try_at is null
                                 or p.try_at < now() - case when p.fails <= 1 then interval '10 minutes'
                                                             else least(interval '6 hours', interval '30 minutes' * power(2, least(p.fails, 8) - 2)) end))
        or (p.ok_at is not null and p.ok_at < now() - interval '20 hours'
            and m.m >= (date_trunc('month', (now() at time zone 'Asia/Seoul'))::date - interval '1 month'))
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'uid', z.uid, 'month', z.month)), '[]'::jsonb)
    from (select * from c order by (ok_at is null) desc, rush desc, month desc, id
           limit greatest(1, least(400, coalesce(p_limit, 200)))) z;
$$;
revoke all on function public.photo_user_due(integer) from public, anon, authenticated;
grant execute on function public.photo_user_due(integer) to service_role;

/* 달마다 저장(서버만) — [{ id, month, status: ok | fail, files, photos, err }] · 한 줄이 잘못돼도 나머지는 그대로 */
create or replace function public.photo_user_save(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; sid uuid; mo date; k int; n int := 0; ok int := 0;
begin
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) loop
    begin
      if coalesce(r ->> 'id', '') !~ '^[0-9a-f-]{36}$' or coalesce(r ->> 'month', '') !~ '^\d{4}-\d{2}-\d{2}$' then continue; end if;
      sid := (r ->> 'id')::uuid;
      mo := date_trunc('month', (r ->> 'month')::date)::date;
      if not exists (select 1 from public.students where id = sid) then continue; end if;
      if r ->> 'status' = 'ok' then
        k := public._photo_rows_add(sid, r -> 'photos');
        insert into public.photo_user_month as p (student_id, month, ok_at, try_at, fails, err, files, added)
        values (sid, mo, now(), now(), 0, '', greatest(0, coalesce((r ->> 'files')::int, 0)), k)
        on conflict (student_id, month) do update set ok_at = now(), try_at = now(), fails = 0, err = '',
          files = greatest(0, coalesce((r ->> 'files')::int, 0)), added = p.added + k;
        update public.app_records a set photo_n = a.photo_n + k,
               photo_done_at = case when (select count(*) from public._photo_months() m(m)
                                           where not exists (select 1 from public.photo_user_month p where p.student_id = sid and p.month = m.m and p.ok_at is not null)) = 0
                                    then coalesce(case when a.photo_done_at >= a.photo_rush or a.photo_rush is null then a.photo_done_at end, now())
                                    else a.photo_done_at end
         where a.student_id = sid;
        n := n + k; ok := ok + 1;
      elsif r ->> 'status' = 'fail' then
        insert into public.photo_user_month as p (student_id, month, try_at, fails, err)
        values (sid, mo, now(), 1, left(regexp_replace(coalesce(r ->> 'err', ''), '[\r\n]+', ' ', 'g'), 120))
        on conflict (student_id, month) do update set try_at = now(), fails = p.fails + 1, err = excluded.err;
      end if;
    exception when others then null;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'months', ok, 'added', n);
end;
$$;
revoke all on function public.photo_user_save(jsonb) from public, anon, authenticated;
grant execute on function public.photo_user_save(jsonb) to service_role;

/* 공유 토큰 길(186)은 보조 — 앱 학생 번호가 없는 학생만(있으면 학생 × 달 길이 다 받음) */
create or replace function public.photo_due(p_limit integer default 30)
returns jsonb language sql security definer set search_path = public as $$
  with c as (
    select t.sid, t.tok, (a.photo_rush is not null and coalesce(p.try_at, '-infinity') < a.photo_rush) rush, p.try_at
      from public._photo_tokens() t
      join public.students s on s.id = t.sid and not s.archived
      join public.app_records a on a.student_id = t.sid
      left join public.photo_share_seen p on p.student_id = t.sid and p.token = t.tok
     where (a.photo_rush is not null or public._deep_active(s.id))
       and not exists (select 1 from public.student_links l where l.student_id = t.sid and l.app_user_id is not null)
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

/* ---------- 2. 미리보기 — 앱이 만든 작은 사진 ---------- */
/* 꺼내기(서버만) — 시도 수를 먼저 올리고 15분 「가져감」 · 6번이면 그만(이유 tries) · 앱이 꺼졌거나 열쇠 문제면 잠깐 쉼(thumb_pause) · 최근 낸 것부터 */
create or replace function public.sub_thumb_take(p_limit integer default 4)
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb; pz timestamptz;
begin
  select (value ->> 'until')::timestamptz into pz from public.app_settings where key = 'thumb_pause';
  if pz is not null and pz > now() then return '[]'::jsonb; end if;
  update public.sub_files set status = 'fail', thumb_why = case when thumb_why in ('', 'later', 'busy', 'off', 'unauthorized') then 'tries' else thumb_why end, thumb_next = null
   where status = 'wait' and tries >= 6 and coalesce(thumb_next, '-infinity'::timestamptz) <= now();
  with p as (
    select id from public.sub_files
     where status = 'wait' and kind = 'image' and tries < 6 and (thumb_next is null or thumb_next <= now())
     order by sub_at desc nulls last, id desc
     limit greatest(1, least(coalesce(p_limit, 4), 30)) for update skip locked
  ), m as (
    update public.sub_files f set tries = f.tries + 1, thumb_next = now() + interval '15 minutes'
      from p where f.id = p.id returning f.id, f.student_id, f.src, f.sub_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'sid', student_id, 'src', src) order by sub_at desc nulls last, id desc), '[]'::jsonb) into out from m;
  return out;
end;
$$;
revoke all on function public.sub_thumb_take(integer) from public, anon, authenticated;
grant execute on function public.sub_thumb_take(integer) to service_role;

/* 결과(서버만) — 됨: 경로 · 크기 · 빼곡함(dense_t) / 못 함: 이유별 */
create or replace function public.sub_thumb_put(p_id bigint, p_ok boolean, p_path text default '', p_w integer default null, p_h integer default null,
                                                p_dense real default null, p_why text default '')
returns boolean language plpgsql security definer set search_path = public as $$
declare wy text := lower(left(coalesce(p_why, ''), 20));
begin
  if p_ok then
    update public.sub_files set status = 'ok', path = left(coalesce(p_path, ''), 300), w = p_w, h = p_h, made_at = now(),
           dense_t = case when p_dense between 0 and 100 then round(p_dense::numeric, 2)::real end, thumb_why = '', thumb_next = null
     where id = p_id and status in ('wait', 'fail');
  elsif wy in ('gone', 'too_big', 'format') then                                       /* 다시 해도 같음 — 그만 */
    update public.sub_files set status = 'fail', thumb_why = wy, thumb_next = null where id = p_id and status = 'wait';
  elsif wy in ('busy', 'off', 'unauthorized', 'later') then                           /* 사진 탓이 아님 — 시도 수 돌려놓고 나중에 */
    update public.sub_files set tries = greatest(tries - 1, 0), thumb_why = wy,
           thumb_next = now() + case wy when 'busy' then interval '5 minutes' when 'later' then interval '1 minute' else interval '30 minutes' end
     where id = p_id and status = 'wait';
    if wy in ('off', 'unauthorized') then
      insert into public.app_settings (key, value) values ('thumb_pause', jsonb_build_object('until', now() + interval '10 minutes', 'why', wy))
      on conflict (key) do update set value = excluded.value, updated_at = now();
    end if;
  else                                                                                 /* timeout · http · bad · store — 나중에 다시(6번까지) */
    update public.sub_files set thumb_why = case when wy = '' then 'http' else wy end,
           thumb_next = now() + interval '10 minutes' * greatest(tries, 1),
           status = case when tries >= 6 then 'fail' else status end
     where id = p_id and status = 'wait';
  end if;
  return found;
end;
$$;
revoke all on function public.sub_thumb_put(bigint, boolean, text, integer, integer, real, text) from public, anon, authenticated;
grant execute on function public.sub_thumb_put(bigint, boolean, text, integer, integer, real, text) to service_role;

/* ---------- 3. 빼곡함 — 순간 포착 · 사진 점수: 보정본 값(dense)이 있으면 그것, 없으면 미리보기 값(dense_t) · 갤러리 1년 치(600 → 3000장) · 나머지는 183 그대로 ---------- */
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
    select distinct on (f.sub_day) f.id, f.sub_day, coalesce(k.pk, false) pk, k.ai, sc.v, coalesce(f.dense, f.dense_t) dense, f.ink, f.sub_at
      from public.sub_files f left join k on k.fid = f.id left join sc on sc.d = f.sub_day
     where f.student_id = p_sid and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
       and f.status = 'ok' and f.path <> '' and f.cls in (p_kind, 'both') and coalesce(f.blur, 100) >= 12
       and not public._deep_hidden(p_sid, f.id)
     order by f.sub_day, coalesce(f.dense, f.dense_t) desc nulls last, f.ink desc nulls last, coalesce(k.pk, false) desc, k.ai desc nulls last, f.sub_at desc
  )
  select coalesce(jsonb_agg(id order by dense desc nulls last, ink desc nulls last, pk desc, ai desc nulls last, v desc nulls last, sub_at desc), '[]'::jsonb)
    from (select * from f order by dense desc nulls last, ink desc nulls last, pk desc, ai desc nulls last, v desc nulls last, sub_at desc limit 12) z;
$$;
revoke all on function public._deep_scene_list(uuid, integer, text) from public, anon, authenticated;

/* 사진 목록 — 182 + 사진마다 n(빼곡함 0 ~ 100 · 없으면 잉크 값 × 100 · 둘 다 없으면 없음) */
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
                                        || case when coalesce(f.dense, f.dense_t) is not null then jsonb_build_object('n', round(coalesce(f.dense, f.dense_t)::numeric, 1))
                                                when f.ink is not null and f.ink >= 0 then jsonb_build_object('n', round((f.ink * 100)::numeric, 1)) else '{}'::jsonb end
                                        order by f.sub_at desc, f.id desc)
                         from (select f.* from public.sub_files f
                                where f.student_id = s.id and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
                                  and f.status = 'ok' and f.path <> ''
                                  and not exists (select 1 from public.online_marks m where m.student_id = s.id and m.kind = 'photo' and m.state = 'hide' and m.ref = f.id::text)
                                order by f.sub_at desc limit 3000) f), '[]'::jsonb),
    'scene', jsonb_build_object('text', st -> 0, 'wrong', (select e.v from jsonb_array_elements(sw) e(v) where e.v <> coalesce(st -> 0, 'null'::jsonb) limit 1)),
    'scenes', jsonb_build_object('text', st, 'wrong', sw));
end;
$$;
revoke all on function public.hub_deep_photos(text, integer) from public;
grant execute on function public.hub_deep_photos(text, integer) to anon, authenticated, service_role;

/* ---------- 5. 경보 — 몰아 받는 중인 학생(사진 목록 다시 받기 · 옛 기록 다시 받기)은 「밀림」 셈에서 뺌 ---------- */
create or replace function public._bulk_ids()
returns table (id uuid) language sql stable security definer set search_path = public as $$
  select a.student_id from public.app_records a
   where (a.photo_rush is not null and (a.photo_done_at is null or a.photo_done_at < a.photo_rush))
      or (a.old_rush is not null and a.old_at is null);
$$;
revoke all on function public._bulk_ids() from public, anon, authenticated;

/* 169 그대로 + 몰아 받는 중인 학생은 밀림 수에서 뺌(bulk 로 따로) — 자동 점검(app_sync_heal)의 「자동 복구 실패 · 밀림」 문자도 이 숫자를 씀 */
create or replace function public.app_sync_due_peek(p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; cap int := public._app_sync_cap();
begin
  if not (public.is_staff() or session_user in ('postgres', 'supabase_admin')
          or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role') then
    raise exception '직원만 볼 수 있습니다.';
  end if;
  select jsonb_build_object(
           'due_next', least(cap, count(*) filter (where c.ok)),
           'cap', cap,
           'ok', count(*) filter (where c.ok),
           'cur', count(*) filter (where c.cur),
           'cur_late1h', count(*) filter (where c.late1h and b.id is null),
           'cur_late1h_ok', count(*) filter (where c.late1h and c.ok and b.id is null),
           'cur_blocked', count(*) filter (where c.late1h and not c.ok and b.id is null),
           'cur_late6h', count(*) filter (where c.cur and b.id is null and (c.fetched_at is null or c.fetched_at <= coalesce(p_now, now()) - interval '6 hours')),
           'cur_late24h', count(*) filter (where c.cur and b.id is null and (c.fetched_at is null or c.fetched_at <= coalesce(p_now, now()) - interval '24 hours')),
           'bulk', count(*) filter (where c.cur and b.id is not null))
    into v
    from public._app_sync_cand(coalesce(p_now, now())) c
    left join (select distinct x.id from public._bulk_ids() x) b on b.id = c.id;
  return v;
end;
$$;
revoke all on function public.app_sync_due_peek(timestamptz) from public, anon;
grant execute on function public.app_sync_due_peek(timestamptz) to authenticated, service_role;

/* ---------- 6. 진행 — 사진 목록 · 미리보기 · 분류 %(숫자만) ---------- */
create or replace function public._photo_progress()
returns jsonb language sql stable security definer set search_path = public as $$
  with y as (select make_date(extract(year from (now() at time zone 'Asia/Seoul'))::int, 1, 1) y),
  st as (
    select s.id from public.students s
      join public.student_links l on l.student_id = s.id and l.app_user_id is not null
      join public.app_records a on a.student_id = s.id
     where not s.archived and (a.photo_rush is not null or public._deep_active(s.id))
  ),
  li as (
    select (select count(*) from st) * (select count(*) from public._photo_months()) want,
           (select count(*) from public.photo_user_month p join st on st.id = p.student_id
             where p.ok_at is not null and p.month >= (select y from y)) got
  ),
  ph as (
    select count(*) filter (where status = 'ok') ok, count(*) filter (where status = 'wait') wait,
           count(*) filter (where status in ('ok', 'wait')) live, count(*) filter (where status in ('ok', 'wait') and cls is not null) sorted
      from public.sub_files where kind = 'image' and sub_day >= (select y from y)
  )
  select jsonb_build_object(
    'list', case when li.want = 0 then 100 else least(100, floor(100.0 * li.got / li.want))::int end,
    'thumb', case when ph.live = 0 then 100 else floor(100.0 * ph.ok / ph.live)::int end,
    'sort', case when ph.live = 0 then 100 else floor(100.0 * ph.sorted / ph.live)::int end,
    'wait', ph.wait, 'unsorted', ph.live - ph.sorted)
    from li, ph;
$$;
revoke all on function public._photo_progress() from public, anon, authenticated;

/* 169 그대로 + 몰아 받는 중인 학생은 늦음 수에서 뺌 + 사진 진행(photo) */
create or replace function public.app_sync_late()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n6 int; n24 int; tot int; nb int; lc timestamptz; r1 int; job boolean; h record; pg jsonb;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  select count(*),
         count(*) filter (where b.id is null and (c.fetched_at is null or c.fetched_at < now() - interval '6 hours')),
         count(*) filter (where b.id is null and (c.fetched_at is null or c.fetched_at < now() - interval '24 hours')),
         count(*) filter (where b.id is not null)
    into tot, n6, n24, nb
    from public._app_sync_cand(now()) c
    left join (select distinct x.id from public._bulk_ids() x) b on b.id = c.id
   where c.cur and not c.ye;
  select max(at), count(*) filter (where at > now() - interval '1 hour') into lc, r1 from public.app_sync_runs where kind = 'cron';
  begin
    select exists (select 1 from cron.job where jobname = 'app-sync' and active) into job;
  exception when others then job := null;
  end;
  select l.at, l.info -> 'did' did into h from public.app_sync_heal_log l
   where l.at > now() - interval '24 hours' and jsonb_array_length(coalesce(l.info -> 'did', '[]'::jsonb)) > 0
   order by l.at desc limit 1;
  begin pg := public._photo_progress(); exception when others then pg := null; end;
  return jsonb_build_object('cur', tot, 'late6', n6, 'late24', n24, 'bulk', nb, 'last_cron', lc, 'cron_1h', r1, 'job', job,
                            'heal_at', h.at, 'heal', coalesce(h.did, '[]'::jsonb), 'cap', public._app_sync_cap(), 'photo', pg);
end;
$$;
revoke all on function public.app_sync_late() from public, anon;
grant execute on function public.app_sync_late() to authenticated;

/* ---------- 7. 처음 한 번 — 분류 하루 한도 20,000 · 서버에서 못 푼 사진 다시 · 수강 중 학생 표시 ---------- */
/* (아래 둘은 photo_redo_187 이 없을 때만 = 처음 실행 때만 · 다시 실행해도 또 하지 않음) */
update public.app_settings set value = value || jsonb_build_object('sort_boost', 20000), updated_at = now()
 where key = 'deep_photo_cfg' and not exists (select 1 from public.app_settings where key = 'photo_redo_187');
update public.sub_files set status = 'wait', tries = 0, thumb_next = null
 where kind = 'image' and ((status = 'fail' and thumb_why = '') or (status = 'wait' and tries > 0))
   and not exists (select 1 from public.app_settings where key = 'photo_redo_187');

insert into public.app_settings (key, value)
values ('photo_redo_187', jsonb_build_object('at', now(), 'why', '1년 치 필기 사진 — 학생 기준 주소로 학생 × 달 · 지금 수강 중 학생 한 번'))
on conflict (key) do nothing;

with t as (select (value ->> 'at')::timestamptz at0 from public.app_settings where key = 'photo_redo_187')
update public.app_records r set photo_rush = now(), photo_done_at = null
  from public.students s, t
 where r.student_id = s.id
   and not s.archived
   and public._deep_active(s.id)
   and (r.photo_rush is null or r.photo_rush < t.at0);       -- 이번에 이미 표시한 학생은 그대로(받은 달은 다시 안 받음)

/* ---------- 8. 예약 — 미리보기 1분마다 2번(앱 동시 2장 · 회차마다 시간대별 상한은 함수가 지킴) ---------- */
do $$ begin
  if exists (select 1 from cron.job where jobname = 'sub-thumbs') then perform cron.unschedule('sub-thumbs'); end if;
end $$;
select cron.schedule('sub-thumbs', '* * * * *', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/sub-view',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"cron","n":1}'::jsonb, timeout_milliseconds := 55000);
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/sub-view',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"cron","n":2}'::jsonb, timeout_milliseconds := 55000);
$job$);

notify pgrst, 'reload schema';

/* ---------- 확인 표 — 숫자만(이름 · 주소 · 토큰 없음) ---------- */
with y as (select make_date(extract(year from (now() at time zone 'Asia/Seoul'))::int, 1, 1) y, (select count(*) from public._photo_months()) nm),
stu as (
  select s.id, l.app_user_id uid, a.student_id is not null has_rec
    from public.students s
    left join public.student_links l on l.student_id = s.id
    left join public.app_records a on a.student_id = s.id
   where not s.archived and public._deep_active(s.id)
),
pm as (
  select p.student_id id, count(*) filter (where p.ok_at is not null) okm, coalesce(sum(p.files), 0) files,
         count(*) filter (where p.ok_at is null and p.fails > 0) failm
    from public.photo_user_month p where p.month >= (select y from y) group by 1
),
sf as (
  select f.student_id id, count(*) n, count(*) filter (where f.status in ('ok', 'pdf')) ready, count(*) filter (where f.status = 'wait') wait,
         count(*) filter (where f.status = 'fail' and f.thumb_why = 'gone') gone, count(*) filter (where f.status = 'fail' and f.thumb_why = 'format') fmt,
         count(*) filter (where f.status = 'fail' and f.thumb_why = 'too_big') big
    from public.sub_files f where f.sub_day >= (select y from y) group by 1
),
cmp as (
  select stu.id,
         case when stu.uid is null then '앱 연결 없음'
              when coalesce(pm.okm, 0) < (select nm from y) then '아직 받는 중(목록)'
              when coalesce(sf.ready, 0) >= coalesce(pm.files, 0) then 'same'
              when coalesce(sf.gone, 0) > 0 then 'gone(앱에 원본 없음)'
              when coalesce(sf.fmt, 0) > 0 then 'format(사진 형식)'
              when coalesce(sf.big, 0) > 0 then 'too_big(너무 큼)'
              when coalesce(sf.wait, 0) > 0 then '아직 받는 중(미리보기)'
              else '기타' end why
    from stu left join pm on pm.id = stu.id left join sf on sf.id = stu.id
),
li as (
  select (select count(*) from stu where uid is not null and has_rec) * (select nm from y) want,
         (select coalesce(sum(okm), 0) from pm join stu on stu.id = pm.id and stu.uid is not null) got,
         (select coalesce(sum(files), 0) from pm join stu on stu.id = pm.id) files
),
ph as (
  select count(*) filter (where kind = 'image') img, count(*) filter (where kind = 'pdf') pdf,
         count(*) filter (where kind = 'image' and status = 'ok') ok, count(*) filter (where kind = 'image' and status = 'wait') wait,
         count(*) filter (where kind = 'image' and status = 'fail') fail,
         count(*) filter (where kind = 'image' and status in ('ok', 'wait') and cls is not null) sorted,
         count(*) filter (where kind = 'image' and status = 'ok' and cls is null) unsorted_ready,
         count(*) filter (where kind = 'image' and status = 'wait' and cls is null) unsorted_wait,
         count(*) filter (where made_at > now() - interval '1 hour') made1h
    from public.sub_files where sub_day >= (select y from y)
),
fw as (
  select coalesce(nullif(thumb_why, ''), '예전 실패') w, count(*) n from public.sub_files
   where kind = 'image' and status = 'fail' and sub_day >= (select y from y) group by 1
),
rate as (
  select greatest((select count(*) from public.photo_user_month where ok_at > now() - interval '1 hour'), 1200) list_h,   -- 최근 1시간 실제 속도 · 없으면 시간당 1,200 「학생 × 달」로 어림
         greatest((select made1h from ph), 1700) thumb_h                                                                         -- 없으면 시간당 1,700장(하루 약 4만)
),
sto as (
  select count(*) n, coalesce(sum((metadata ->> 'size')::bigint), 0) bytes from storage.objects where bucket_id = 'sub-thumbs'
)
select '1 사진 목록 — 받은 「학생 × 달」 / 받을 것' as what, (select got || ' / ' || want || ' (' || case when want = 0 then 100 else floor(100.0 * got / want)::int end || '%)' from li) as ok
union all select '2 앱이 보낸 사진 수(받은 달 합) · 허브에 있는 올해 사진(사진 · PDF)', (select files from li)::text || '장 · ' || (select img || '장 · ' || pdf || '개' from ph)
union all select '3 미리보기 — 됨 · 기다림 · 그만(못 만듦)', (select ok || ' · ' || wait || ' · ' || fail from ph)
union all select '4 못 만든 이유(gone 원본 없음 · format 형식 · too_big 너무 큼 · tries 여러 번 실패 · 예전 실패)', coalesce((select string_agg(w || ' ' || n, ' · ' order by n desc) from fw), '없음')
union all select '5 종류 나누기 — 끝 · 기다림(미리보기 있음) · 기다림(미리보기 전)', (select sorted || ' · ' || unsorted_ready || ' · ' || unsorted_wait from ph)
union all select '6 학생별 대조 — 앱 사진이 레포트에 다 들어온 학생 · 아직 아닌 학생', (select count(*) filter (where why = 'same') || '명 · ' || count(*) filter (where why <> 'same') || '명' from cmp)
union all select '7 아직 아닌 이유별', coalesce((select string_agg(why || ' ' || n || '명', ' · ' order by n desc) from (select why, count(*) n from cmp where why <> 'same' group by why) z), '없음')
union all select '8 예상 완료 — 사진 목록',
                 (select case when want <= got then '끝' else to_char(now() at time zone 'Asia/Seoul' + make_interval(mins => ceil(60.0 * (want - got) / (select list_h from rate))::int), 'MM-DD HH24:MI') || ' 무렵' end from li)
union all select '9 예상 완료 — 미리보기(앱 한도 · 저녁 6시 ~ 자정은 아주 적게)',
                 (select case when wait = 0 then '끝' else to_char(now() at time zone 'Asia/Seoul' + make_interval(mins => ceil(60.0 * wait / (select thumb_h from rate))::int), 'MM-DD HH24:MI') || ' 무렵' end from ph)
union all select '10 예상 완료 — 종류 나누기(하루 20,000장 · 미리보기가 생기는 대로)',
                 (select case when unsorted_ready + unsorted_wait = 0 then '끝'
                              else to_char(now() at time zone 'Asia/Seoul' + make_interval(mins => greatest(ceil(60.0 * wait / (select thumb_h from rate)), ceil(1440.0 * (unsorted_ready + unsorted_wait) / 20000))::int), 'MM-DD HH24:MI') || ' 무렵' end from ph)
union all select '11 예상 분류 비용(남은 장수 × 장당 약 0.000165달러 · Haiku 입력 약 1,500토큰)',
                 (select (unsorted_ready + unsorted_wait) || '장 · 약 ' || round((unsorted_ready + unsorted_wait) * 0.000165, 1) || '달러' from ph)
union all select '12 보관 용량 — 미리보기 지금 · 다 만들면(장당 평균으로 어림)',
                 (select round(bytes / 1048576.0) || 'MB(' || n || '장 · 평균 ' || case when n = 0 then 0 else round(bytes / n / 1024.0) end || 'KB) · 약 '
                         || round(case when n = 0 then 60 * 1024 else bytes / n end * ((select ok + wait from ph)) / 1073741824.0, 1) || 'GB' from sto)
union all select '13 종류 나누기 하루 한도(밀린 사진이 끝나면 원래로)',
                 coalesce((select value ->> 'sort_boost' from public.app_settings where key = 'deep_photo_cfg'), '없음(원래 한도)') || ' / 원래 '
                 || coalesce((select value ->> 'sort_day' from public.app_settings where key = 'deep_photo_cfg'), '?')
union all select '14 사진 목록 다시 받을 차례로 표시한 수강 중 학생 · 앱 기록 줄 없음 · 앱 학생 번호 없음',
                 (select count(*) filter (where id in (select student_id from public.app_records where photo_rush >= (select (value ->> 'at')::timestamptz from public.app_settings where key = 'photo_redo_187')))
                         || '명 · ' || count(*) filter (where not has_rec) || '명 · ' || count(*) filter (where uid is null) || '명' from stu)
union all select '15 「밀림」 셈에서 뺀 몰아 받는 중 학생(지금 반)', (select count(*)::text from public._bulk_ids())
union all select '16 미리보기 예약(1분마다 2번)', (exists (select 1 from cron.job where jobname = 'sub-thumbs' and schedule = '* * * * *'))::text
union all select '17 처음 실행한 시각(한국 시간)', to_char((select (value ->> 'at')::timestamptz from public.app_settings where key = 'photo_redo_187') at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI');
