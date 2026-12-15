-- ============================================================
--  migration-159-yearend-resend.sql — 20261215e · 157 다음(158 없음) · 여러 번 실행해도 됨 · 그다음 함수 kakao-send 다시 배포
--  「🏁 결산」 두 가지
--  (A) 풀이 흔적 링크(앱 공유 토큰) 채우기가 ③마다 헛돌던 것
--      · 왜 — 코치룸의 앱 읽기 열쇠로는 앱 반 명단에 「이미 있는」 토큰만 읽을 수 있다. 토큰은 앱에서 선생님이 그 학생 레포트를 열거나
--        「리포트 링크 복사」 · 레포트 문자를 보낼 때만 만들어진다(앱 코드 읽기만 확인). 한 번도 안 만든 학생은 몇 번을 물어도 빈칸
--      · yearend_share_try — 채우기를 해 봤는데 앱에 토큰이 없던 학생 · 시각(7일 동안 다시 묻지 않음) · 학생 id · 시각만
--  (B) 결산 알림톡 다시 보내기 — 「🧾 보낸 기록」 묶음마다 [다시 보내기]
--      · yearend_log.resend_of — 다시 보낸 줄은 원래 묶음 번호를 남김(보낸 기록 「다시 보냄」)
--      · 발송 규칙은 153 yearend_prepare 그대로(_yearend_prepare_core 로 옮김 · 평소 발송은 「이미 보냄」 그대로 막음)
--        다시 보내기일 때만 이미 보냄 검사를 건너뛰고 · 그 묶음에서 접수된 사람(학생 · 학부모)에게만 · 같은 묶음은 하루 한 번
--        밤 9시 ~ 아침 8시 막음 · 하루 한도 · 번호 없음 · 광고어 · 템플릿 등록 전은 그대로
--      · 지금 수강 중 · 보내지 않을 사람(직원) 명단은 창(admin/yearend.js)이 ① 대상 찾기 결과로 먼저 빼고 확인 창에 이유별 인원
-- ============================================================

/* ---------- (A) 풀이 흔적 링크 — 만들 수 없음 표시 ---------- */
create table if not exists public.yearend_share_try (
  student_id uuid primary key references public.students(id) on delete cascade,
  tried_at   timestamptz not null default now(),
  n          integer not null default 1
);
alter table public.yearend_share_try enable row level security;
revoke all on public.yearend_share_try from anon, authenticated;

/* 읽기 — 최근 7일 안에 해 봤는데 못 채운 학생 id (직원) */
create or replace function public.yearend_share_tries()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return coalesce((select jsonb_object_agg(student_id::text, tried_at) from public.yearend_share_try where tried_at > now() - interval '7 days'), '{}'::jsonb);
end;
$$;
revoke all on function public.yearend_share_tries() from public, anon;
grant execute on function public.yearend_share_tries() to authenticated;

/* 쓰기 — 이번에 못 채운 학생(p_miss) 시각 남김 · 채운 학생(p_got)은 지움 · 300명까지 */
create or replace function public.yearend_share_tried(p_miss uuid[], p_got uuid[] default '{}')
returns integer language plpgsql security definer set search_path = public as $$
declare n int := 0;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  delete from public.yearend_share_try where student_id = any(coalesce(p_got, '{}'));
  insert into public.yearend_share_try (student_id, tried_at, n)
  select x, now(), 1 from (select distinct unnest(coalesce(p_miss, '{}')) x limit 300) q
   where exists (select 1 from public.students s where s.id = q.x)
  on conflict (student_id) do update set tried_at = now(), n = public.yearend_share_try.n + 1;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.yearend_share_tried(uuid[], uuid[]) from public, anon;
grant execute on function public.yearend_share_tried(uuid[], uuid[]) to authenticated;

/* ---------- (B) 다시 보내기 ---------- */
alter table public.yearend_log add column if not exists resend_of uuid;
create index if not exists yearend_log_resend on public.yearend_log (resend_of) where resend_of is not null;

/* 발송 준비 한 곳 — 153 yearend_prepare 본문 그대로 + p_resend(다시 보내기 묶음) */
create or replace function public._yearend_prepare_core(p_year integer, p_channel text, p_items jsonb, p_test boolean, p_site text, p_resend uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  ch text := case when p_channel = 'sms' then 'sms' else 'kt' end;
  c jsonb := public._yearend_cfg(); kc jsonb := public._kakao_cfg();
  site text := coalesce(nullif(btrim(p_site), ''), 'https://marathonstudy.github.io/marathon-hub');
  it jsonb; s record; x public.yearend_stats; tphone text; ph text; pp text[]; tg text; key text; tpl text; code text; vars jsonb; txt text; link text; tot text; stk text; cs text;
  rows jsonb := '[]'::jsonb; skipped jsonb := '[]'::jsonb; done_key text[] := '{}'; b uuid := gen_random_uuid(); n int := 0; one boolean; tgs text[];
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if public._yearend_night() then return jsonb_build_object('ok', false, 'reason', 'night', 'message', '밤 9시 ~ 아침 8시에는 시험 · 발송을 하지 않아요.'); end if;
  if p_year is null or p_year < 2020 or p_year > 2100 then return jsonb_build_object('ok', false, 'reason', 'input', 'message', '해를 골라 주세요.'); end if;
  /* 159 — 다시 보내기: 시험이 아닌 묶음만 · 같은 묶음은 하루 한 번(실패만 있었으면 다시 가능) */
  if p_resend is not null then
    if p_test then return jsonb_build_object('ok', false, 'reason', 'input', 'message', '다시 보내기는 시험 발송이 없어요.'); end if;
    if not exists (select 1 from public.yearend_log where batch_id = p_resend and not test and status = 'ok' and year = p_year and channel = case when p_channel = 'sms' then 'sms' else 'kt' end) then
      return jsonb_build_object('ok', false, 'reason', 'nobatch', 'message', '다시 보낼 묶음을 찾지 못했어요(같은 해 · 같은 길 · 접수된 묶음만).');
    end if;
    if exists (select 1 from public.yearend_log where resend_of = p_resend and not test and status <> 'fail'
                and (created_at at time zone 'Asia/Seoul')::date = (public._yearend_now() at time zone 'Asia/Seoul')::date) then
      return jsonb_build_object('ok', false, 'reason', 'resent', 'message', '이 묶음은 오늘 이미 다시 보냈어요 — 내일 다시 보낼 수 있어요.');
    end if;
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then return jsonb_build_object('ok', false, 'reason', 'empty', 'message', '보낼 학생을 골라 주세요.'); end if;
  if jsonb_array_length(p_items) > 100 then return jsonb_build_object('ok', false, 'reason', 'max', 'message', '한 번에 100명까지 보낼 수 있습니다.'); end if;
  if site !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._/-]*)?$' then site := 'https://marathonstudy.github.io/marathon-hub'; end if;
  if ch = 'sms' and ((c ->> 'apply') = '' or (c ->> 'deadline') = '' or (c ->> 'optout') = '') then
    return jsonb_build_object('ok', false, 'reason', 'nosms', 'message', '신청 링크 · 마감일 · 080 수신거부 번호를 먼저 넣어 주세요.');
  end if;
  if p_test then
    select phone into tphone from public.kakao_test_phones where email = me;
    if tphone is null or not public._phone_ok(tphone) then
      return jsonb_build_object('ok', false, 'reason', 'notest', 'message', '먼저 「문자 발송 → 연결 상태」에서 내 시험 번호를 넣어 주세요.');
    end if;
    tphone := regexp_replace(tphone, '\D', '', 'g');
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it ->> 'id', '') !~ '^[0-9a-f-]{36}$' then continue; end if;
    select st2.id, btrim(coalesce(st2.name, '')) as name, st2.student_phone, st2.parent_phone, st2.parent_phone2,
           coalesce(l.student_code, '') as scode, coalesce(l.hub_code, '') as pcode
      into s from public.students st2 left join public.student_links l on l.student_id = st2.id
     where st2.id = (it ->> 'id')::uuid;
    if not found then continue; end if;
    if s.name = '' then skipped := skipped || jsonb_build_object('id', s.id, 'name', '', 'reason', 'noname'); continue; end if;
    select * into x from public.yearend_stats where student_id = s.id and year = p_year;
    if not found then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nostat'); continue; end if;
    if x.total < 1 then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nohw'); continue; end if;
    if ch = 'sms' and x.jan then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'jan'); continue; end if;
    tot := x.total || '일'; stk := greatest(1, x.streak) || '일';
    cs := case when x.strong <> '' and x.weak <> '' then 'full' else 'base' end;
    if ch = 'kt' and (public._yearend_bad(s.name) or public._yearend_bad(x.strong) or public._yearend_bad(x.weak)) then
      skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'word'); continue;
    end if;
    pp := array(select distinct regexp_replace(q, '\D', '', 'g') from unnest(array[s.parent_phone, s.parent_phone2]) q where public._phone_ok(q));
    /* 받는 사람 — 학부모 번호마다 · 학생 번호가 학부모 번호와 다를 때만 학생에게도 */
    tgs := '{}';
    if cardinality(pp) > 0 then tgs := tgs || 'parent'::text; end if;
    if public._phone_ok(s.student_phone) and not (regexp_replace(s.student_phone, '\D', '', 'g') = any(pp)) then tgs := tgs || 'student'::text; end if;
    if cardinality(tgs) = 0 then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nophone'); continue; end if;
    one := false;
    foreach tg in array tgs loop
      code := case when tg = 'student' then s.scode else s.pcode end;
      if code = '' then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nolink', 'target', tg); continue; end if;
      if p_resend is not null and not exists (select 1 from public.yearend_log where batch_id = p_resend and student_id = s.id and target = tg and not test and status = 'ok') then
        skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'notbatch', 'target', tg); continue;      -- 159 — 그 묶음에서 이 사람(학생 · 학부모)에게 접수된 것만 다시
      end if;
      if not p_test and p_resend is null and public._yearend_sent(s.id, p_year, ch, tg) is not null then
        skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'already', 'target', tg); continue;
      end if;
      key := case when ch = 'kt' then 'y' || left(tg, 1) || '_' || cs else left(tg, 1) end;
      if p_test then
        if key = any(done_key) then continue; end if;
        done_key := done_key || key;
      end if;
      tpl := ''; vars := null; txt := null;
      if ch = 'kt' then
        tpl := c #>> array['tpl', key];
        if coalesce(tpl, '') = '' then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'notpl', 'target', tg, 'key', key); continue; end if;
        vars := jsonb_build_object('#{이름}', s.name, '#{합계}', tot, '#{연속}', stk, '#{코드}', code || '&y=' || p_year || '&src=kt');
        if cs = 'full' then vars := vars || jsonb_build_object('#{강점}', x.strong, '#{보완}', x.weak); end if;
        link := site || '/me/?c=' || code || '&y=' || p_year || '&src=kt';
      else
        link := site || '/me/?c=' || code || '&y=' || p_year || '&src=sms';
        txt := public._yearend_sms_text(tg, s.name, p_year, tot, link, c ->> 'apply', c ->> 'deadline', c ->> 'optout');
      end if;
      foreach ph in array (case when p_test then array[tphone] when tg = 'student' then array[regexp_replace(s.student_phone, '\D', '', 'g')] else pp end) loop
        n := n + 1; one := true;
        rows := rows || jsonb_build_object('student_id', s.id, 'name', s.name, 'to', ph, 'target', tg, 'key', key, 'case', cs, 'tpl', tpl, 'vars', vars, 'text', txt, 'link', link);
      end loop;
    end loop;
  end loop;

  if n = 0 then return jsonb_build_object('ok', true, 'rows', '[]'::jsonb, 'skipped', skipped, 'test', p_test); end if;
  if ch = 'kt' and public._kakao_today_count() + public._online_report_today() + public._yearend_today('kt') + n > (kc ->> 'dailyMax')::int then
    return jsonb_build_object('ok', false, 'reason', 'daily', 'skipped', skipped, 'left', greatest(0, (kc ->> 'dailyMax')::int - public._kakao_today_count() - public._online_report_today() - public._yearend_today('kt')),
      'message', '오늘 보낼 수 있는 알림톡 건수를 넘습니다 (오늘 ' || (public._kakao_today_count() + public._online_report_today() + public._yearend_today('kt')) || '건 · 이번 ' || n || '건 · 하루 ' || (kc ->> 'dailyMax') || '건) — 나머지는 내일 이어서 보내 주세요.');
  end if;
  if ch = 'sms' and public._yearend_today('sms') + n > (kc ->> 'dailyMax')::int then
    return jsonb_build_object('ok', false, 'reason', 'daily', 'skipped', skipped, 'left', greatest(0, (kc ->> 'dailyMax')::int - public._yearend_today('sms')),
      'message', '오늘 보낼 수 있는 문자 건수를 넘습니다 (오늘 ' || public._yearend_today('sms') || '건 · 이번 ' || n || '건 · 하루 ' || (kc ->> 'dailyMax') || '건) — 나머지는 내일 이어서 보내 주세요.');
  end if;
  select coalesce(jsonb_agg(r || jsonb_build_object('log_id', gen_random_uuid())), '[]'::jsonb) into rows from jsonb_array_elements(rows) r;
  insert into public.yearend_log (id, batch_id, year, channel, target, student_id, rcase, test, phone_last4, tpl, created_by, resend_of)
  select (r ->> 'log_id')::uuid, b, p_year, ch, r ->> 'target', (r ->> 'student_id')::uuid, r ->> 'key', coalesce(p_test, false), right(r ->> 'to', 4), coalesce(r ->> 'tpl', ''), me, p_resend
    from jsonb_array_elements(rows) r;
  return jsonb_build_object('ok', true, 'rows', rows, 'skipped', skipped, 'test', p_test, 'batch', b, 'channel', ch, 'resend', p_resend);
end;
$$;
revoke all on function public._yearend_prepare_core(integer, text, jsonb, boolean, text, uuid) from public, anon, authenticated;

/* 평소 발송 · 시험 — 153 과 같은 이름 · 같은 칸(이미 보냄 막음 그대로) */
create or replace function public.yearend_prepare(p_year integer, p_channel text, p_items jsonb, p_test boolean default false, p_site text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return public._yearend_prepare_core(p_year, p_channel, p_items, p_test, p_site, null);
end;
$$;
revoke all on function public.yearend_prepare(integer, text, jsonb, boolean, text) from public, anon;
grant execute on function public.yearend_prepare(integer, text, jsonb, boolean, text) to authenticated;

/* 다시 보내기 — 그 묶음에서 접수된 사람에게만 · 이미 보냄 검사 없음 · 같은 묶음 하루 한 번 */
create or replace function public.yearend_prepare_resend(p_year integer, p_channel text, p_batch uuid, p_items jsonb, p_site text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_batch is null then return jsonb_build_object('ok', false, 'reason', 'input', 'message', '다시 보낼 묶음을 골라 주세요.'); end if;
  return public._yearend_prepare_core(p_year, p_channel, p_items, false, p_site, p_batch);
end;
$$;
revoke all on function public.yearend_prepare_resend(integer, text, uuid, jsonb, text) from public, anon;
grant execute on function public.yearend_prepare_resend(integer, text, uuid, jsonb, text) to authenticated;

/* 묶음의 학생 — 접수된 학생 id · 앱 학생번호만(이름 · 번호 없음 · 창이 ① 대상 찾기 결과와 맞춰 지금 수강 중 · 직원 명단을 뺌) */
create or replace function public.yearend_batch_students(p_batch uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', g.student_id, 'uid', l.app_user_id, 'targets', g.t))
      from (select student_id, jsonb_agg(distinct target) t from public.yearend_log
             where batch_id = p_batch and not test and status = 'ok' and student_id is not null group by student_id) g
      left join public.student_links l on l.student_id = g.student_id), '[]'::jsonb);
end;
$$;
revoke all on function public.yearend_batch_students(uuid) from public, anon;
grant execute on function public.yearend_batch_students(uuid) to authenticated;

/* 보낸 기록 — 153 + 다시 보냄(resend_of) · 이 묶음을 다시 보낸 시각 · 오늘 다시 보냈는지 */
create or replace function public.yearend_log_list(p_year integer default null, p_limit integer default 50)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(z order by z ->> 'at' desc) from (
      select jsonb_build_object('batch', g.batch_id, 'at', min(g.created_at), 'by', min(g.created_by), 'year', min(g.year), 'channel', min(g.channel), 'test', bool_or(g.test),
               'people', count(distinct g.student_id), 'msgs', count(*), 'parent', count(*) filter (where g.target = 'parent'), 'student', count(*) filter (where g.target = 'student'),
               'ok', count(*) filter (where g.status = 'ok'), 'fail', count(*) filter (where g.status = 'fail'), 'wait', count(*) filter (where g.status = 'wait'),
               'resend_of', (array_agg(g.resend_of) filter (where g.resend_of is not null))[1],
               'resent_at', (select max(r.created_at) from public.yearend_log r where r.resend_of = g.batch_id and not r.test and r.status <> 'fail'),
               'resent_today', exists (select 1 from public.yearend_log r where r.resend_of = g.batch_id and not r.test and r.status <> 'fail'
                                         and (r.created_at at time zone 'Asia/Seoul')::date = (public._yearend_now() at time zone 'Asia/Seoul')::date)) z
        from public.yearend_log g
       where p_year is null or g.year = p_year
       group by g.batch_id
       order by min(g.created_at) desc
       limit greatest(1, least(coalesce(p_limit, 50), 200))) q), '[]'::jsonb) end;
$$;
revoke all on function public.yearend_log_list(integer, integer) from public, anon;
grant execute on function public.yearend_log_list(integer, integer) to authenticated;

-- 확인
select '1 만들 수 없음 표' as what, (to_regclass('public.yearend_share_try') is not null)::text as ok
union all select '2 토큰 시도 함수', (to_regprocedure('public.yearend_share_tries()') is not null and to_regprocedure('public.yearend_share_tried(uuid[], uuid[])') is not null)::text
union all select '3 다시 보냄 칸', (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'yearend_log' and column_name = 'resend_of'))::text
union all select '4 발송 준비(평소 · 다시)', (to_regprocedure('public.yearend_prepare(integer, text, jsonb, boolean, text)') is not null and to_regprocedure('public.yearend_prepare_resend(integer, text, uuid, jsonb, text)') is not null)::text
union all select '5 묶음 학생', (to_regprocedure('public.yearend_batch_students(uuid)') is not null)::text;
