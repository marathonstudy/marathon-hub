/* ============================================================
   migration-212 — pdf-cover 546 원인 고침 + 사진 카드 해설 쪽 빼기 (20261225c · 211 다음 · 다시 실행해도 안전)
   현상(배포 뒤 첫 15분): 서버 처리 6개 · 546 두 번(그중 하나 pdf-cover) → 천천히 모드(5분에 1개)
   원인:
   ① 211 예약이 한 회차에 pdf-cover 를 3 ~ 4번 한꺼번에 부름(함수 안에서 12초씩 기다려 시작) — 같은 일꾼(worker)에 몰리면 겹쳐 돌아
      계산 시간 · 메모리를 나눠 씀(사진 미리보기 sub-view 가 20261222l 에 겪은 546 과 같은 모양)
   ② 사진을 찍어 만든 PDF 는 쪽마다 큰 사진을 풀어 쪽당 0.05 ~ 0.2초 · 엔진(WASM) 준비 0.2 ~ 0.5초 — 한 요청에 20쪽을 다 그리면 2초 한도를 넘김
      (211 은 쪽 그리기 시간만 1.2초로 막았고 엔진 준비 · 600px 그리기 · JPEG 는 세지 않았음)
   고침(함수 pdf-cover 다시 배포와 함께):
   ① 예약은 20초마다 한 요청만(5분 중 1 · 4분째 — 기록 받기 0 · 2 · 3분 · 미리보기 0분과 안 겹침) · 함수는 일꾼 안에서 한 번에 하나씩 · 계산 시간을 일꾼 전체로 셈
   ② 한 요청이 재는 계산 시간(엔진 준비 · 그리기 · 색 세기 · JPEG · 사진 풀기) 1초 안에서만 · 남은 쪽은 다음 요청이 이어서
      (쪽별 값 cover_facts · 다음 쪽 cover_next — 숫자 · 참거짓만 · 쪽 글자는 저장 안 함) · 이어 하기로 넘긴 것은 실패로 세지 않음
   ③ 단계 기록 — fn_runs(197)에 pdf-cover 시작 · 단계(받기 · 그리기 · JPEG · 저장 · 사진) · 메모리 · 끝 → 546 으로 끊긴 단계를 셈(확인 SQL)
   ④ 부하 판정 — pdf-cover 가 보낸 요청(sub_cover_runs 의 요청 번호)의 응답만 셈(다른 함수 546 은 안 셈) · 확인 SQL 에 전체 / pdf-cover 따로
   ⑤ 사진 카드(정밀 분석 「사진」 · 풀이 흔적 대표) — 하루 사진 중 「빼곡함」이 가장 높은 것을 고르는데 보라 바탕 「정답 및 해설」 사진이 빼곡해 보여 뽑힘
      → 미리보기(600px)로 208 과 같은 색 세기 · 보라 바탕 18% 이상이면 photo_solv · 대표 고를 때 해설 사진은 뒤로(그날 사진이 모두 해설이면 그대로)
      _deep_scene_list · _deep_scene · hub_sub_list 순서만 바꿈(나머지는 210 · 195 그대로) · 최근 사진부터 서버가 표시(요청마다 몇 장)
   학생 원본 PDF · 사진은 읽기만 · 지우는 문장 없음(예약 기록 정리만) · 학생 정보 · 키 · 번호 없음
   순서: 함수 pdf-cover 다시 배포 → 이 SQL
   ============================================================ */

/* ---------- 칸 ---------- */
alter table public.sub_files add column if not exists cover_facts jsonb;
alter table public.sub_files add column if not exists cover_next smallint not null default 0;
alter table public.sub_files add column if not exists photo_cv smallint not null default 0;      /* 0 아직 · 1 셈 · -1 못 셈 */
alter table public.sub_files add column if not exists photo_purple real;
alter table public.sub_files add column if not exists photo_hand real;
alter table public.sub_files add column if not exists photo_solv boolean;
create index if not exists sub_files_photo_cv_idx on public.sub_files (sub_day desc, id desc) where kind in ('image', 'page') and photo_cv = 0 and status = 'ok';

/* ---------- 서버 차례 — 211 그대로 + 이어 할 쪽 값(facts · next) ---------- */
create or replace function public.sub_cover_srv_take()
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  with pick as (
    select f.id from public.sub_files f
      left join public.students s on s.id = f.student_id
      left join public.classes c on c.name = s.class_name
     where f.kind = 'pdf' and f.cover_v < 2 and f.page_by is distinct from 'staff' and f.cover_srv = '' and f.cover_srv_tries < 2
       and f.sub_day >= date '2026-01-01' and coalesce(f.src, '') <> ''
       and (f.cover_take is null or f.cover_take < now() - interval '10 minutes')
     order by date_trunc('month', f.sub_day) desc nulls last,
              (s.id is not null and not coalesce(s.archived, false) and not coalesce(c.archived, false)) desc,
              f.sub_day desc nulls last, f.id desc
     limit 1
     for update of f skip locked
  ), mark as (
    update public.sub_files f set cover_take = now(), cover_srv_tries = f.cover_srv_tries + 1 from pick where f.id = pick.id
    returning f.id, f.student_id, f.src, f.page, f.page_by, f.cover_facts, f.cover_next
  )
  select jsonb_build_object('id', id, 'sid', student_id, 'src', src, 'page', page, 'page_by', page_by,
                            'facts', coalesce(cover_facts, '[]'::jsonb), 'next', cover_next) into out from mark;
  return out;
end;
$$;
revoke all on function public.sub_cover_srv_take() from public, anon, authenticated;
grant execute on function public.sub_cover_srv_take() to service_role;

/* 이어 하기 — 본 쪽 값 · 다음 쪽 저장 · 가져감 풂 · 이번 가져감은 실패로 세지 않음(끝까지 그린 요청만 돌려놓음) */
create or replace function public.sub_cover_srv_step(p_id bigint, p_facts jsonb, p_next integer)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(p_facts) is distinct from 'array' or jsonb_array_length(p_facts) > 25 or coalesce(p_next, -1) not between 0 and 25 then return false; end if;
  update public.sub_files set cover_facts = p_facts, cover_next = p_next, cover_take = null, cover_srv_tries = greatest(cover_srv_tries - 1, 0)
   where id = p_id and kind = 'pdf' and cover_v < 2 and cover_srv = '' and page_by is distinct from 'staff';
  return found;
end;
$$;
revoke all on function public.sub_cover_srv_step(bigint, jsonb, integer) from public, anon, authenticated;
grant execute on function public.sub_cover_srv_step(bigint, jsonb, integer) to service_role;

/* 결과 — 211 그대로 + 끝나면 이어 하기 값 지움 */
create or replace function public.sub_cover_srv_done(p_id bigint, p_ok boolean, p_why text default '', p_path text default null, p_w integer default null, p_h integer default null,
                                                     p_page integer default null, p_by text default null, p_skip integer default null, p_hand real default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_ok, false) then
    if coalesce(p_by, '') not in ('hand', 'ai') or coalesce(p_path, '') !~ '^[0-9a-f-]{36}/\d{1,18}-s\.jpg$' or coalesce(p_page, 0) < 1 then return false; end if;
    update public.sub_files set status = 'ok', path = p_path, w = p_w, h = p_h, made_at = now(), page = p_page, page_by = p_by,
           cover_v = 2, cover_at = now(), cover_take = null, cover_who = 'srv', cover_srv = 'ok', cover_srv_why = '', cover_facts = null, cover_next = 0,
           cover_skip = least(greatest(coalesce(p_skip, 0), 0), 999), cover_hand = case when p_hand is null then null else least(greatest(p_hand, 0), 1) end
     where id = p_id and kind = 'pdf' and page_by is distinct from 'staff' and cover_v < 2;
    return found;
  end if;
  update public.sub_files set cover_take = null, cover_srv_why = left(coalesce(p_why, ''), 20),
         cover_srv = case when coalesce(p_why, '') in ('gone', 'too_big', 'format') or cover_srv_tries >= 2 then 'fail' else cover_srv end
   where id = p_id and kind = 'pdf' and cover_v < 2;
  return false;
end;
$$;
revoke all on function public.sub_cover_srv_done(bigint, boolean, text, text, integer, integer, integer, text, integer, real) from public, anon, authenticated;
grant execute on function public.sub_cover_srv_done(bigint, boolean, text, text, integer, integer, integer, text, integer, real) to service_role;

/* ---------- 사진 — 해설 쪽 표시 차례(최근 것부터 · 미리보기가 있는 사진 · 정밀 분석에 쓰는 종류) ---------- */
create or replace function public.sub_photo_take(p_limit integer default 6)
returns jsonb language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path) order by f.sub_day desc, f.id desc), '[]'::jsonb)
    from (select id, path, sub_day from public.sub_files
           where kind in ('image', 'page') and photo_cv = 0 and status = 'ok' and coalesce(path, '') <> '' and sub_day >= date '2026-01-01'
           order by sub_day desc, id desc limit least(greatest(coalesce(p_limit, 6), 1), 12)) f;
$$;
revoke all on function public.sub_photo_take(integer) from public, anon, authenticated;
grant execute on function public.sub_photo_take(integer) to service_role;

/* 결과 — [{ id, purple, hand, solv }] · { id, fail } · { id, later }(그대로 둠) */
create or replace function public.sub_photo_note(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then return 0; end if;
  for r in select * from jsonb_array_elements(p_rows) limit 20 loop
    if (r ->> 'id') !~ '^\d{1,18}$' or coalesce((r ->> 'later')::boolean, false) then continue; end if;
    if coalesce((r ->> 'fail')::boolean, false) then
      update public.sub_files set photo_cv = -1 where id = (r ->> 'id')::bigint and kind in ('image', 'page') and photo_cv = 0;
    elsif (r ->> 'purple') ~ '^\d+(\.\d+)?$' then
      update public.sub_files set photo_cv = 1, photo_purple = least((r ->> 'purple')::real, 1), photo_hand = least(coalesce(nullif(r ->> 'hand', '')::real, 0), 1),
             photo_solv = coalesce((r ->> 'solv')::boolean, false)
       where id = (r ->> 'id')::bigint and kind in ('image', 'page');
    else continue;
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.sub_photo_note(jsonb) from public, anon, authenticated;
grant execute on function public.sub_photo_note(jsonb) to service_role;

/* ---------- 속도 — 20초마다 한 요청 · 요청 하나에 PDF 몇 개(계산 시간 안에서) ---------- */
create or replace function public._sub_cover_n(p_now timestamptz default now(), p_bad integer default 0)
returns integer language sql immutable set search_path = public as $$
  select case
    when (extract(minute from k)::int % 5) not in (1, 4) then 0
    when p_bad >= 3 then 0
    when p_bad >= 1 then case when (extract(minute from k)::int % 5) = 4 and extract(second from k) < 20 then 1 else 0 end
    when extract(hour from k) >= 23 or extract(hour from k) < 7 then 3
    when extract(hour from k) >= 18 then case when extract(second from k) < 20 then 1 else 0 end
    else 2 end
  from (select p_now at time zone 'Asia/Seoul' as k) x
$$;
revoke all on function public._sub_cover_n(timestamptz, integer) from public, anon, authenticated;

/* 사진 몇 장(요청을 보낼 때만) — 밤 8 · 낮 6 · 저녁 3 · 부하가 있으면 2 */
create or replace function public._sub_photo_n(p_now timestamptz default now(), p_bad integer default 0)
returns integer language sql immutable set search_path = public as $$
  select case when public._sub_cover_n(p_now, p_bad) = 0 then 0
              when p_bad >= 1 then 2
              when extract(hour from k) >= 23 or extract(hour from k) < 7 then 8
              when extract(hour from k) >= 18 then 3
              else 6 end
  from (select p_now at time zone 'Asia/Seoul' as k) x
$$;
revoke all on function public._sub_photo_n(timestamptz, integer) from public, anon, authenticated;

/* 546 · 5xx — 전체(모든 함수) / pdf-cover 만(sub_cover_runs 의 요청 번호) · 확인 SQL 용 */
create or replace function public.sub_cover_546(p_hours integer default 24)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if to_regclass('net._http_response') is null then return jsonb_build_object('all', null, 'mine', null); end if;
  execute $q$ select jsonb_build_object(
      'all', count(*) filter (where r.status_code = 546),
      'all_5xx', count(*) filter (where r.status_code >= 500),
      'mine', count(*) filter (where r.status_code = 546 and u.req is not null),
      'mine_5xx', count(*) filter (where r.status_code >= 500 and u.req is not null),
      'mine_ok', count(*) filter (where r.status_code = 200 and u.req is not null))
    from net._http_response r left join public.sub_cover_runs u on u.req = r.id
   where r.created > now() - make_interval(hours => $1) $q$ into v using greatest(1, least(coalesce(p_hours, 24), 72));
  return v;
exception when others then return jsonb_build_object('all', null, 'mine', null);
end;
$$;
revoke all on function public.sub_cover_546(integer) from public, anon, authenticated;

create or replace function public.sub_cover_cron(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare k int; ph int; bad int; q bigint;
begin
  /* 끊겨서(546 등) 기록 없이 2번 가져간 PDF → 브라우저 작업으로 */
  update public.sub_files set cover_srv = 'fail', cover_srv_why = case when cover_srv_why = '' then 'cut' else cover_srv_why end
   where kind = 'pdf' and cover_v < 2 and cover_srv = '' and cover_srv_tries >= 2 and (cover_take is null or cover_take < p_now - interval '10 minutes');
  delete from public.sub_cover_runs where at < p_now - interval '3 days';
  bad := public._sub_cover_bad(p_now);
  k := public._sub_cover_n(p_now, bad);
  if k = 0 then return 0; end if;
  if not exists (select 1 from public.sub_files f where f.kind = 'pdf' and f.cover_v < 2 and f.cover_srv = '' and f.page_by is distinct from 'staff'
                    and f.cover_srv_tries < 2 and f.sub_day >= date '2026-01-01' and coalesce(f.src, '') <> '') then k := 0; end if;
  ph := case when exists (select 1 from public.sub_files f where f.kind in ('image', 'page') and f.photo_cv = 0 and f.status = 'ok' and coalesce(f.path, '') <> ''
                             and f.sub_day >= date '2026-01-01') then public._sub_photo_n(p_now, bad) else 0 end;
  if k = 0 and ph = 0 then return 0; end if;
  q := net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/pdf-cover',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := jsonb_build_object('n', k, 'photos', ph), timeout_milliseconds := 60000);
  insert into public.sub_cover_runs (req, at) values (q, p_now);
  return 1;
end;
$$;
revoke all on function public.sub_cover_cron(timestamptz) from public, anon, authenticated;

/* ---------- 사진 카드 · 풀이 흔적 대표 — 해설 사진(photo_solv)은 뒤로 · 나머지는 그대로 ---------- */
/* hub_sub_list — 195 그대로 + 대표 1 ~ 2장(풀이 흔적)에서 해설 사진은 뒤로 */
create or replace function public.hub_sub_list(p_code text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; rows jsonb;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  rows := coalesce((select jsonb_agg(public._sub_row(f, false) order by f.sub_at, f.id) from public.sub_files f
                     where f.student_id = s.id and f.kind <> 'page' and f.sub_day between p_from and least(p_to, p_from + 31)
                       and not exists (select 1 from public.online_marks m where m.student_id = s.id and m.kind = 'photo' and m.ref = f.id::text and m.state = 'hide')), '[]'::jsonb);
  return jsonb_build_object('files', rows, 'rep', coalesce((
    select jsonb_agg(x.id) from (select f.id from public.sub_files f
      where f.student_id = s.id and f.kind <> 'page' and f.sub_day between p_from and least(p_to, p_from + 31) and (f.status = 'ok' or f.kind = 'pdf')
        and not exists (select 1 from public.online_marks m where m.student_id = s.id and m.kind = 'photo' and m.ref = f.id::text and m.state = 'hide')
      order by coalesce(f.photo_solv, false), f.care desc nulls last, f.sub_at desc limit 2) x), '[]'::jsonb));
end;
$$;

/* _deep_scene_list — 210 그대로 + 날마다 · 전체 순서에서 해설 사진은 뒤로 */
create or replace function public._deep_scene_list(p_sid uuid, p_year integer, p_kind text)
returns jsonb language sql stable security definer set search_path = public as $$
  with k as (
    select (c ->> 'fid')::bigint fid, bool_or(w.status = 'picked' and w.picked = p_sid and public._king_shown(w.id)) pk,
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
    select distinct on (f.sub_day) f.id, f.sub_day, coalesce(k.pk, false) pk, k.ai, sc.v, coalesce(f.dense, f.dense_t) dense, f.ink, f.sub_at, coalesce(f.photo_solv, false) solv
      from public.sub_files f left join k on k.fid = f.id left join sc on sc.d = f.sub_day
     where f.student_id = p_sid and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
       and f.status = 'ok' and f.path <> '' and f.cls in (p_kind, 'both') and coalesce(f.blur, 100) >= 12
       and not public._deep_hidden(p_sid, f.id)
     order by f.sub_day, coalesce(f.photo_solv, false), coalesce(f.dense, f.dense_t) desc nulls last, f.ink desc nulls last, coalesce(k.pk, false) desc, k.ai desc nulls last, f.sub_at desc
  )
  select coalesce(jsonb_agg(id order by solv, dense desc nulls last, ink desc nulls last, pk desc, ai desc nulls last, v desc nulls last, sub_at desc), '[]'::jsonb)
    from (select * from f order by solv, dense desc nulls last, ink desc nulls last, pk desc, ai desc nulls last, v desc nulls last, sub_at desc limit 12) z;
$$;

/* _deep_scene — 210 그대로 + 그날 · 그해 가장 빼곡한 사진에서 해설 사진은 뒤로 */
create or replace function public._deep_scene(p_sid uuid, p_year integer, p_kind text, p_not bigint)
returns bigint language plpgsql stable security definer set search_path = public as $$
declare a date := make_date(p_year, 1, 1); z date := make_date(p_year, 12, 31); fid bigint; d date; rec public.app_records; k text := case when p_kind = 'wrong' then 'wa' else 'tc' end;
begin
  /* ① 주간 우수자 판단 — 받은 상 먼저 · 판단 점수 높은 것 · 최근 */
  select (c ->> 'fid')::bigint into fid
    from public.king_weeks w cross join lateral jsonb_array_elements(coalesce(w.candidates, '[]'::jsonb) || coalesce(w.spares, '[]'::jsonb)) c
   where w.kind = p_kind and c ->> 'sid' = p_sid::text and (c ->> 'fid') ~ '^\d{1,18}$' and w.lesson_day between a and z + 7
     and (c ->> 'fid')::bigint is distinct from p_not
     and exists (select 1 from public.sub_files f where f.id = (c ->> 'fid')::bigint and f.student_id = p_sid and f.status = 'ok' and f.path <> '')
     and not public._deep_hidden(p_sid, (c ->> 'fid')::bigint)
   order by (w.status = 'picked' and w.picked = p_sid and public._king_shown(w.id)) desc,
            case when (c ->> 'ai') ~ '^\d+(\.\d+)?$' then (c ->> 'ai')::numeric end desc nulls last, w.lesson_day desc
   limit 1;
  if fid is not null then return fid; end if;
  /* ② 앱 점수가 가장 높은 날(사진이 있는 날) → 그날 사진 중 가장 빼곡한 것 */
  select * into rec from public.app_records where student_id = p_sid;
  if found and rec.data is not null then
    select q.day into d from (
      select ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date as day, (h ->> k)::numeric as sc, h ->> 'submittedAt' as at
        from jsonb_array_elements(case when jsonb_typeof(rec.data -> 'history') = 'array' then rec.data -> 'history' else '[]'::jsonb end
                               || case when jsonb_typeof(rec.old -> 'history') = 'array' then rec.old -> 'history' else '[]'::jsonb end) h
       where jsonb_typeof(h) = 'object' and (h ->> k) ~ '^\d+(\.\d+)?$' and (h ->> 'submittedAt') ~ '^\d{4}-\d{2}-\d{2}T'
    ) q
    where q.day between a and z
      and exists (select 1 from public.sub_files f where f.student_id = p_sid and f.sub_day = q.day and f.status = 'ok' and f.path <> '' and f.id is distinct from p_not
                     and not public._deep_hidden(p_sid, f.id))
    order by q.sc desc, q.at desc limit 1;
    if d is not null then
      select f.id into fid from public.sub_files f
       where f.student_id = p_sid and f.sub_day = d and f.status = 'ok' and f.path <> '' and f.id is distinct from p_not and not public._deep_hidden(p_sid, f.id)
       order by coalesce(f.photo_solv, false), f.ink desc nulls last, f.sub_at desc limit 1;
      if fid is not null then return fid; end if;
    end if;
  end if;
  /* ③ 앱 점수가 없으면 그해 가장 빼곡한 사진 */
  select f.id into fid from public.sub_files f
   where f.student_id = p_sid and f.sub_day between a and z and f.status = 'ok' and f.path <> '' and f.ink is not null and f.id is distinct from p_not
     and not public._deep_hidden(p_sid, f.id)
   order by coalesce(f.photo_solv, false), f.ink desc, f.sub_at desc limit 1;
  return fid;
end;
$$;

/* ---------- 진행 수(직원 · 이름 없이) — 211 그대로 + 사진 해설 표시 ---------- */
create or replace function public.sub_cover_stat()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; p jsonb;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  select jsonb_build_object(
    'total', count(*),
    'done', count(*) filter (where cover_v >= 2),
    'left', count(*) filter (where cover_v < 2 and page_by is distinct from 'staff' and cover_tries < 3),
    'gave_up', count(*) filter (where cover_v < 2 and cover_tries >= 3),
    'staff', count(*) filter (where page_by = 'staff'),
    'skip_pages', coalesce(sum(cover_skip) filter (where cover_v >= 2), 0),
    'skip_pdfs', count(*) filter (where cover_v >= 2 and cover_skip > 0),
    'day', count(*) filter (where cover_at > now() - interval '24 hours'),
    'day_srv', count(*) filter (where cover_at > now() - interval '24 hours' and cover_who = 'srv'),
    'day_web', count(*) filter (where cover_at > now() - interval '24 hours' and cover_who = 'web'),
    'srv', count(*) filter (where cover_v >= 2 and cover_who = 'srv'),
    'web', count(*) filter (where cover_v >= 2 and cover_who = 'web'),
    'srv_left', count(*) filter (where cover_v < 2 and cover_srv = '' and page_by is distinct from 'staff'),
    'srv_mid', count(*) filter (where cover_v < 2 and cover_srv = '' and cover_next > 0),
    'web_left', count(*) filter (where cover_v < 2 and cover_srv = 'fail' and page_by is distinct from 'staff' and cover_tries < 3),
    'dec', count(*) filter (where sub_day >= date '2026-12-01'),
    'dec_done', count(*) filter (where sub_day >= date '2026-12-01' and (cover_v >= 2 or page_by = 'staff')),
    'open', public._sub_cover_open(now()))
    into v
    from public.sub_files where kind = 'pdf' and sub_day >= date '2026-01-01';
  select jsonb_build_object('ph_done', count(*) filter (where photo_cv <> 0), 'ph_solv', count(*) filter (where photo_solv),
                            'ph_left', count(*) filter (where photo_cv = 0 and status = 'ok' and coalesce(path, '') <> ''))
    into p
    from public.sub_files where kind in ('image', 'page') and sub_day >= date '2026-01-01';
  return v || p;
end;
$$;
revoke all on function public.sub_cover_stat() from public, anon;
grant execute on function public.sub_cover_stat() to authenticated;

/* ---------- 예약 — 20초마다(함수 안에서 5분 중 1 · 4분째만) · 20초 예약을 못 쓰는 곳이면 211 처럼 1 · 4분째 ---------- */
do $$ begin
  if exists (select 1 from cron.job where jobname = 'pdf-cover') then perform cron.unschedule('pdf-cover'); end if;
  begin
    perform cron.schedule('pdf-cover', '20 seconds', $job$ select public.sub_cover_cron(); $job$);
  exception when others then
    perform cron.schedule('pdf-cover', '1-59/5,4-59/5 * * * *', $job$ select public.sub_cover_cron(); $job$);
  end;
end $$;

notify pgrst, 'reload schema';

/* ---------- 확인(숫자만) ---------- */
select 1 as no, 'sub_files 새 칸 6개' as what, (select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'sub_files' and column_name in ('cover_facts', 'cover_next', 'photo_cv', 'photo_purple', 'photo_hand', 'photo_solv')) as v
union all select 2, '예약 pdf-cover(20초마다 · 5분 중 1 · 4분째)', (select count(*)::int from cron.job where jobname = 'pdf-cover')
union all select 3, '서버가 고를 남은 PDF', (select count(*)::int from public.sub_files where kind = 'pdf' and sub_day >= date '2026-01-01' and cover_v < 2 and cover_srv = '' and page_by is distinct from 'staff')
union all select 4, '해설 표시할 사진(1/1 부터)', (select count(*)::int from public.sub_files where kind in ('image', 'page') and photo_cv = 0 and status = 'ok' and coalesce(path, '') <> '' and sub_day >= date '2026-01-01')
union all select 5, '최근 24시간 546 — 전체', coalesce((public.sub_cover_546(24) ->> 'all')::int, -1)
union all select 6, '그중 pdf-cover', coalesce((public.sub_cover_546(24) ->> 'mine')::int, -1)
order by no;
