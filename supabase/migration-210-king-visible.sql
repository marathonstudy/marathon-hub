-- ============================================================
--  migration-210 (20261225a) — 우수자 수상은 축하 문자가 나간 뒤에만 학생 · 학부모 화면에 · 앱 공지 올림 기록
--    원인: 학생 · 학부모 화면(정밀 분석 · 우수 수행 「내 수상 기록」 · 배지 · 달성 · 카드 링크)이 king_weeks.status = 'picked' 만 보고
--          수상을 보여 줌 → 승인 · 바꾸기 순간 보였고, 바뀐 뒤엔 다른 학생에게 잘못 보였을 수도 있음
--    ① _king_shown(주 id) — 그 칸 학생 축하 문자가 실제로 나간 뒤(king_sends student ok 또는 sms_at)만 참
--       · 예전 방식(문자 발송 흐름 전 · 수업일 2026-12-19 전) 수상은 앱 발표로 이미 공개 → king_weeks.shown_old 로 한 번 표시 · 그대로 보임
--    ② 같은 기준을 수상이 보이는 모든 곳에: _king_mine(hub_king_mine · 우수 수행 「내 수상 기록」) · _badge_box(hub_badges · 배지 · 달성 · 1년 보기 · 끝난 반)
--       · hub_deep_more(정밀 분석 kings) · _deep_scene / _deep_scene_list(정밀 분석 대표 사진 순서) · king_link_get(카드 링크 /c/ · 원장 [테스트] 링크는 그대로)
--    ③ 앱 공지 올림 — king_weeks.app_post_at · app_post_by(반 · 수업일 단위) · king_post_set(직원 · 발송 끝난 반만) · king_flow_list 에 post 정보
--    ④ 검수 독려(king-nudge 10:00)에 「앱 공지 대기」 — 발송 다음 날부터 안 올린 반(king_nudge_plan.posts)
--  두 번 실행해도 됨 · 지우는 문장 없음 · 학생 정보 · 번호 · 키 없음
-- ============================================================

alter table public.king_weeks add column if not exists app_post_at timestamptz;
alter table public.king_weeks add column if not exists app_post_by text not null default '';
/* 예전 방식(문자 발송 흐름 전 · 수업일 2026-12-19 전) 수상 — 앱 발표로 이미 공개됨 · 한 번만 표시 */
alter table public.king_weeks add column if not exists shown_old boolean not null default false;
update public.king_weeks set shown_old = true where lesson_day < date '2026-12-19' and status = 'picked' and not shown_old;

/* 학생 · 학부모 화면에 수상을 보여도 되는가 — 축하 문자가 실제로 나간 뒤만 */
create or replace function public._king_shown(p_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.king_weeks k
                  where k.id = p_id and k.status = 'picked' and k.picked is not null
                    and (k.sms_at is not null
                         or exists (select 1 from public.king_sends x where x.week_id = k.id and x.target = 'student' and x.rkey = '' and x.status = 'ok')
                         or k.shown_old));
$$;
revoke all on function public._king_shown(bigint) from public, anon, authenticated;

/* _king_mine — migration-173 그대로 + 발송 뒤에만 */
create or replace function public._king_mine(p_student uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_agg(jsonb_build_object('kind', k.kind, 'from', k.period_from, 'to', k.period_to, 'lesson', k.lesson_day, 'report', k.report)
                                    order by k.lesson_day desc, k.kind)
                     from public.king_weeks k where k.picked = p_student and k.status = 'picked' and public._king_shown(k.id) and k.kind in ('wrong', 'text')), '[]'::jsonb);
$$;

/* _badge_box — migration-108 그대로 + 발송 뒤에만 */
create or replace function public._badge_box(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare mf jsonb := public._award_fill(p_student);
begin
  return jsonb_build_object(
    'today', to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD'),
    'perfect', (select count(*)::int from public.hw_weeks w where w.student_id = p_student and w.perfect),
    'filled', (select count(*)::int from public.hw_weeks w where w.student_id = p_student and w.perfect and w.filled),
    'weeks', coalesce((select jsonb_agg(jsonb_build_object('week', x.week_start, 'from', x.lesson_day - 7, 'to', x.lesson_day - 1, 'lesson', x.lesson_day,
                                                           'total', x.total, 'done', x.done, 'perfect', x.perfect, 'filled', x.filled) order by x.week_start)
                         from public.hw_weeks x where x.student_id = p_student), '[]'::jsonb),
    'months', coalesce((select jsonb_agg(m order by m) from (
                          select to_char(a.month, 'YYYY-MM') m from public.routine_awards a where a.student_id = p_student and a.sent_at is not null
                          union select f ->> 'm' from jsonb_array_elements(mf) f) z), '[]'::jsonb),
    'mfill', mf,
    'start', coalesce((select s.start_on from public.students s where s.id = p_student)::text,
                      (select min(w.week_start) from public.hw_weeks w where w.student_id = p_student)::text, ''),
    'first', coalesce(least((select min(w.week_start) from public.hw_weeks w where w.student_id = p_student),
                            (select min(a.month) from public.routine_awards a where a.student_id = p_student and a.sent_at is not null),
                            (select min(((f ->> 'm') || '-01')::date) from jsonb_array_elements(mf) f))::text, ''),
    'cur', (select to_char(a.month, 'YYYY-MM') from public.routine_awards a
             where a.student_id = p_student and a.sent_at is not null and a.month = public._award_prev(now())),
    'kings', jsonb_build_object(
      'wrong', (select count(*) from public.king_weeks k where k.picked = p_student and k.status = 'picked' and public._king_shown(k.id) and k.kind = 'wrong'),
      'text', (select count(*) from public.king_weeks k where k.picked = p_student and k.status = 'picked' and public._king_shown(k.id) and k.kind = 'text'),
      'weeks', coalesce((select jsonb_agg(jsonb_build_object('lesson', k.lesson_day, 'kind', k.kind) order by k.lesson_day, k.kind)
                           from public.king_weeks k where k.picked = p_student and k.status = 'picked' and public._king_shown(k.id)), '[]'::jsonb)));
end;
$$;

/* hub_deep_more — migration-183 그대로 + 발송 뒤에만 */
create or replace function public.hub_deep_more(p_code text, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; cfg jsonb; rx public.deep_rx;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  select value into cfg from public.app_settings where key = 'deep_time_cfg';
  select * into rx from public.deep_rx where student_id = s.id;
  return jsonb_build_object('ok', true,
    'cfg', jsonb_build_object('read', coalesce(case when (cfg ->> 'read') ~ '^\d+(\.\d+)?$' then (cfg ->> 'read')::numeric end, 12),
                              'lit', coalesce(case when (cfg ->> 'lit') ~ '^\d+(\.\d+)?$' then (cfg ->> 'lit')::numeric end, 7)),
    'active', public._deep_active(s.id),
    'kings', coalesce((select jsonb_agg(jsonb_build_object('f', w.period_from, 't', w.period_to, 'k', w.kind) order by w.period_from)
                         from public.king_weeks w
                        where w.status = 'picked' and w.picked = s.id and public._king_shown(w.id) and w.period_to between make_date(p_year, 1, 1) and make_date(p_year, 12, 31) + 7), '[]'::jsonb),
    'rx', case when rx.student_id is null then null else jsonb_build_object('start', rx.started, 'picks', rx.picks) end);
end;
$$;

/* _deep_scene — migration-180 그대로 + 발송 뒤에만 */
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
       order by f.ink desc nulls last, f.sub_at desc limit 1;
      if fid is not null then return fid; end if;
    end if;
  end if;
  /* ③ 앱 점수가 없으면 그해 가장 빼곡한 사진 */
  select f.id into fid from public.sub_files f
   where f.student_id = p_sid and f.sub_day between a and z and f.status = 'ok' and f.path <> '' and f.ink is not null and f.id is distinct from p_not
     and not public._deep_hidden(p_sid, f.id)
   order by f.ink desc, f.sub_at desc limit 1;
  return fid;
end;
$$;

/* _deep_scene_list — migration-187 그대로 + 발송 뒤에만 */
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

/* king_link_get — migration-202 그대로 + 발송 뒤에만 */
create or replace function public.king_link_get(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l public.king_links; k public.king_weeks; c jsonb; ids bigint[];
begin
  if coalesce(p_code, '') !~ '^[A-Za-z0-9]{8}$' then return null; end if;
  select * into l from public.king_links where code = p_code;
  if not found or l.expires <= now() then return null; end if;
  select * into k from public.king_weeks where id = l.week_id;
  if not found or k.status <> 'picked' or k.picked is distinct from l.sid then return null; end if;
  /* 20261225a — 학생 · 학부모 본 링크는 축하 문자가 실제로 나간 뒤에만(원장 [테스트] 링크는 그대로) */
  if l.kind <> 'test' and not public._king_shown(k.id) then return null; end if;
  c := case when public._king_photo(k.pick_ev) then k.pick_ev
            else coalesce(public._king_ev_find(k.class_name, k.lesson_day, k.kind, k.picked, coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)), k.pick_ev) end;
  ids := coalesce((select array_agg((f #>> '{}')::bigint) from jsonb_array_elements(case when jsonb_typeof(c -> 'fids') = 'array' then c -> 'fids' else '[]'::jsonb end) f
                    where (f #>> '{}') ~ '^\d{1,18}$'), '{}');
  if coalesce(array_length(ids, 1), 0) = 0 and coalesce(c ->> 'fid', '') ~ '^\d{1,18}$' then ids := array[(c ->> 'fid')::bigint]; end if;
  if coalesce(array_length(ids, 1), 0) = 0 then
    ids := coalesce((select array_agg((f #>> '{}')::bigint) from (select f from jsonb_array_elements(case when jsonb_typeof(c -> 'pgs') = 'array' then c -> 'pgs' else '[]'::jsonb end) f
                      where (f #>> '{}') ~ '^\d{1,18}$' limit 2) y), '{}');
  end if;
  return jsonb_build_object(
    'kind', k.kind, 'to', k.period_to, 'expires', l.expires, 'evd', left(coalesce(c ->> 'evd', ''), 40),
    'card_png', case when k.card_sid = k.picked then coalesce(k.card_png, '') else '' end,
    'card_jpg', case when k.card_sid = k.picked then coalesce(k.card_jpg, '') else '' end,
    'ext', coalesce(nullif(k.ext ->> k.picked::text, ''), c ->> 'ext', ''),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'scan', case when f.scan_state = 'ok' then f.scan_path else '' end,
                                                            'src', case when f.kind = 'page' then '' else f.src end, 'w', f.w, 'h', f.h)
                                         order by array_position(ids, f.id))
                          from public.sub_files f where f.id = any(ids) and f.student_id = l.sid and f.kind in ('image', 'page')), '[]'::jsonb),
    'pdfs', coalesce((select jsonb_agg(jsonb_build_object('src', f.src, 'pg', (p ->> 'pg')::int))
                        from jsonb_array_elements(case when jsonb_typeof(c -> 'pdfp') = 'array' then c -> 'pdfp' else '[]'::jsonb end) p
                        join public.sub_files f on f.id = (p ->> 'id')::bigint and f.student_id = l.sid and f.kind = 'pdf'
                       where coalesce(p ->> 'id', '') ~ '^\d{1,18}$' and coalesce(p ->> 'pg', '') ~ '^\d{1,4}$'), '[]'::jsonb));
end;
$$;

/* 반 · 수업일 — 발송 끝남(수상 칸 모두 학생 화면에 보임) · 앱 공지 올림 */
create or replace function public._king_post(p_sat date, p_class text)
returns jsonb language sql stable security definer set search_path = public as $$
  with r as (
    select k.*, (k.status = 'picked' and k.picked is not null) pk, public._king_shown(k.id) sh
      from public.king_weeks k
     where k.lesson_day = p_sat and k.class_name = p_class and k.report and k.kind in ('wrong', 'text')
  )
  select jsonb_build_object(
    'app_sent', count(*) filter (where pk) > 0 and count(*) filter (where pk) = count(*) filter (where pk and sh),
    'app_sent_at', max(sms_at) filter (where pk and sh),
    'post_at', max(app_post_at),
    'post_by', coalesce((array_agg(app_post_by order by app_post_at desc nulls last) filter (where app_post_at is not null))[1], ''))
    from r;
$$;
revoke all on function public._king_post(date, text) from public, anon, authenticated;

/* [앱 공지 올림] 체크 — 직원 · 발송이 끝난 반만 · 풀기도 됨 */
create or replace function public.king_post_set(p_class text, p_sat date, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int; p jsonb;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  p := public._king_post(p_sat, p_class);
  if coalesce(p_on, false) and not coalesce((p ->> 'app_sent')::boolean, false) then return jsonb_build_object('ok', false, 'reason', 'notsent'); end if;
  update public.king_weeks set app_post_at = case when coalesce(p_on, false) then now() end,
         app_post_by = case when coalesce(p_on, false) then coalesce(nullif(btrim(public._staff_name()), ''), '직원') else '' end
   where class_name = p_class and lesson_day = p_sat and report and kind in ('wrong', 'text');
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0, 'n', n) || public._king_post(p_sat, p_class);
end;
$$;
revoke all on function public.king_post_set(text, date, boolean) from public, anon;
grant execute on function public.king_post_set(text, date, boolean) to authenticated;

/* 코치룸 반 흐름 — 206 그대로 + 발송 끝남 · 앱 공지 올림 */
create or replace function public.king_flow_list(p_days integer default 21)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(public._king_flow(w.sat, w.cls) || public._king_post(w.sat, w.cls) order by w.sat desc, w.cls)
      from (select distinct k.lesson_day sat, k.class_name cls from public.king_weeks k
             where k.report and k.kind in ('wrong', 'text') and k.lesson_day >= (now() at time zone 'Asia/Seoul')::date - greatest(1, least(p_days, 120))) w), '[]'::jsonb) end;
$$;

/* 검수 독려 — 206 그대로 + 10:00 에 「앱 공지 대기」(발송 다음 날부터 · 안 올린 반) */
create or replace function public.king_nudge_plan(p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t timestamp := p_now at time zone 'Asia/Seoul'; h int := extract(hour from (p_now at time zone 'Asia/Seoul'))::int; cls jsonb; pst jsonb;
begin
  if h not in (10, 16) then return jsonb_build_object('skip', 'time'); end if;
  select coalesce(jsonb_agg(y.c order by y.c), '[]'::jsonb) into cls from (
    select distinct k.class_name c from public.king_weeks k
     where k.report and k.kind in ('wrong', 'text')
       and k.lesson_day between t::date - 8 and t::date - 2
       and t >= (k.lesson_day + 2) + time '10:00'
       and exists (select 1 from public.king_weeks o where o.class_name = k.class_name and o.lesson_day = k.lesson_day and o.report
                     and o.kind in ('wrong', 'text') and o.review_at is null)) y;
  select coalesce(jsonb_agg(z.c order by z.c), '[]'::jsonb) into pst from (
    select distinct y.class_name c from (
      select k.class_name, k.lesson_day from public.king_weeks k
       where h = 10 and k.report and k.kind in ('wrong', 'text') and k.lesson_day between t::date - 21 and t::date
       group by k.class_name, k.lesson_day
      having count(*) filter (where k.status = 'picked' and k.picked is not null) > 0
         and bool_and(not (k.status = 'picked' and k.picked is not null) or public._king_shown(k.id))
         and bool_and(k.app_post_at is null)
         and (max(k.sms_at) at time zone 'Asia/Seoul')::date < t::date) y) z;
  return jsonb_build_object('key', 'nudge:' || to_char(t, 'YYYY-MM-DD') || ':' || h, 'classes', cls,
    'post_key', 'post:' || to_char(t, 'YYYY-MM-DD'), 'posts', pst,
    'admin_phones', coalesce((select to_jsonb(c.admin_phones) from public.king_send_cfg c where c.id = 1), '[]'::jsonb),
    'owner_phone', coalesce((select k.phone from public.kakao_test_phones k join public.staff s on s.email = k.email
                              where s.role = 'teacher' and s.active and s.approval = 'approved' and public._phone_ok(k.phone)
                              order by k.updated_at desc limit 1), ''));
end;
$$;
revoke all on function public.king_nudge_plan(timestamptz) from public, anon, authenticated;
grant execute on function public.king_nudge_plan(timestamptz) to service_role;

/* 예전 방식(수업일 2026-12-19 전) 반은 앱 발표가 이미 끝남 — 「앱 공지 올림」으로 표시(독려 문자 안 감) */
update public.king_weeks set app_post_at = coalesce(sms_at, flow_done_at, now()), app_post_by = '예전 발표분'
 where lesson_day < date '2026-12-19' and report and app_post_at is null;

select * from (
  select 1 no, '칸 app_post_at · app_post_by · shown_old(3)' what, (select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'king_weeks' and column_name in ('app_post_at', 'app_post_by', 'shown_old')) v
  union all select 2, '지금 학생 화면에 수상이 보이는데 아직 발송 안 된 칸(0 이어야 함)',
    (select count(*)::int from public.king_weeks k
      where k.status = 'picked' and k.picked is not null and not k.shown_old and k.sms_at is null
        and not exists (select 1 from public.king_sends x where x.week_id = k.id and x.target = 'student' and x.rkey = '' and x.status = 'ok')
        and (exists (select 1 from jsonb_array_elements(public._king_mine(k.picked)) e where e ->> 'lesson' = k.lesson_day::text and e ->> 'kind' = k.kind)
             or exists (select 1 from jsonb_array_elements(public._badge_box(k.picked) -> 'kings' -> 'weeks') e where e ->> 'lesson' = k.lesson_day::text and e ->> 'kind' = k.kind)))
  union all select 3, '발송 전이라 학생 화면에서 숨긴 수상 칸', (select count(*)::int from public.king_weeks k where k.status = 'picked' and k.picked is not null and not public._king_shown(k.id))
  union all select 4, '발송 끝났는데 앱 공지 안 올린 반', (select count(*)::int from (select distinct k.lesson_day, k.class_name from public.king_weeks k where k.report and not k.shown_old and k.app_post_by <> '예전 발표분') w
      where coalesce((public._king_post(w.lesson_day, w.class_name) ->> 'app_sent')::boolean, false) and (public._king_post(w.lesson_day, w.class_name) ->> 'post_at') is null)
) z order by no;

notify pgrst, 'reload schema';
