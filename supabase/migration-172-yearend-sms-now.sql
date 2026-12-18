-- ============================================================
--  migration-172-yearend-sms-now.sql — 20261218g · 170 다음(160 · 163 · 170 을 먼저 실행) · 여러 번 실행해도 됨 · 함수(edge) 배포 없음
--  「🏁 결산」 1월 신청 문자(광고) — 지금 수강 중 학생도 직접 골라 보내기(이번 달 수강 중인데 1월 결제를 안 한 학생)
--   · 화면: 신청 문자 탭에도 「지금 수강 중 학생 보기」(직접 체크한 학생만 · 기본은 아무도 안 고름 · 1월 반에 이미 있는 학생은 못 고름)
--   · 수강 중 학생용 문구 — app_settings 'yearend' smsTplNow { student, parent } · ⚙ 「신청 문자 — 지금 수강 중 학생용」
--     변수 · 검사 규칙(_yearend_sms_ok) · 강점 없음 대체 줄은 일반 신청 문자와 똑같음 · 칸이 비었거나 규칙에 안 맞으면 일반 신청 문자 문구(→ 처음 값)
--   · 서버가 수강 중 학생을 아는 길 — 163 「수강 중 직접 선택」 기록(yearend_pick): 같은 직원이 15분 안에 남긴 기록이 있으면 수강 중 학생
--     (화면이 시험 발송 · 보내기 직전에 yearend_pick_put 으로 남김 · kakao-send 는 학생 id 만 넘기므로 함수 배포 없이)
--     다시 보내기는 그 묶음에서 그 학생이 수강 중 문구(sn · pn)로 받았는지로
--   · 문자 key — 일반 s · p / 수강 중 sn · pn(화면 시험 발송 확인도 따로) · 시험 발송은 수강 중 문구 견본도 강점 있음 · 없음 따로 한 통씩
--   · _yearend_sms_text_n(10칸 · 수강 중) 새로 · 170 _yearend_sms_text_s(9칸)는 이것을 수강 중 아님으로 부름(화면 assets/year-sum.js smsText + smsTplMix 와 글자까지 같음)
--   · _yearend_prepare_core — 170 최신 본문 그대로 + 수강 중(nw) 판단 · 문구 · key
--   · yearend_pick_batches — 알림톡만이던 것을 신청 문자 묶음도(보낸 기록 「수강 중 직접 선택 n명」 · 다시 보내기)
-- ============================================================

/* 저장된 수강 중 학생용 문구 */
create or replace function public._yearend_sms_tpl_now()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('student', coalesce(btrim(v #>> '{smsTplNow,student}'), ''), 'parent', coalesce(btrim(v #>> '{smsTplNow,parent}'), ''))
  from (select coalesce((select value from public.app_settings where key = 'yearend'), '{}'::jsonb) v) x;
$$;
revoke all on function public._yearend_sms_tpl_now() from public, anon, authenticated;

/* 글 하나뿐인 원본(170 + 수강 중) — 수강 중이면 smsTplNow(규칙에 맞을 때) → 아니면 일반 문구 smsTpl → 아니면 처음 값 → 강점 없으면 강점 줄 바꿈 → 변수 */
create or replace function public._yearend_sms_text_n(p_target text, p_name text, p_year integer, p_total text, p_link text, p_apply text, p_deadline text, p_optout text,
                                                      p_strong text, p_now boolean)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  k text := case when p_target = 'student' then 'student' else 'parent' end;
  t text := '';
  st jsonb := public._yearend_sms_strong(p_strong);
  alt text := case when p_target = 'student' then '{이름} 학습자님, 올해 쌓은 기록은 레포트에 그대로 남아 있습니다.'
                   else '{이름} 학생 학부모님, {이름} 학생이 올해 쌓은 기록은 레포트에 그대로 남아 있습니다.' end;
begin
  if coalesce(p_now, false) then
    t := regexp_replace(replace(coalesce(public._yearend_sms_tpl_now() ->> k, ''), E'\r', ''), '^\s+|\s+$', '', 'g');
  end if;
  if not public._yearend_sms_ok(t) then
    t := regexp_replace(replace(coalesce(public._yearend_sms_tpl() ->> k, ''), E'\r', ''), '^\s+|\s+$', '', 'g');
  end if;
  if not public._yearend_sms_ok(t) then t := public._yearend_sms_default(k); end if;
  if st is null then
    t := array_to_string(array(
           select case when position('{강점영역}' in u.l) > 0 or position('{강점정답률}' in u.l) > 0 then alt else u.l end
             from unnest(string_to_array(t, E'\n')) with ordinality u(l, o) order by u.o), E'\n');
  end if;
  return replace(replace(replace(replace(replace(replace(replace(replace(t,
    '{이름}', coalesce(p_name, '')), '{날수}', regexp_replace(coalesce(p_total, ''), '일$', '')), '{레포트링크}', coalesce(p_link, '')),
    '{신청링크}', coalesce(p_apply, '')), '{마감일}', coalesce(p_deadline, '')), '{수신거부}', coalesce(p_optout, '')),
    '{강점영역}', coalesce(st ->> 'name', '')), '{강점정답률}', coalesce(st ->> 'rate', ''));
end;
$$;
revoke all on function public._yearend_sms_text_n(text, text, integer, text, text, text, text, text, text, boolean) from public, anon, authenticated;
create or replace function public._yearend_sms_text_s(p_target text, p_name text, p_year integer, p_total text, p_link text, p_apply text, p_deadline text, p_optout text,
                                                      p_strong text)
returns text language sql stable security definer set search_path = public as $$
  select public._yearend_sms_text_n(p_target, p_name, p_year, p_total, p_link, p_apply, p_deadline, p_optout, p_strong, false);
$$;
revoke all on function public._yearend_sms_text_s(text, text, integer, text, text, text, text, text, text) from public, anon, authenticated;

/* ⚙ 수강 중 학생용 문구 저장 — 직원 · 빈 글이면 일반 신청 문자 문구로 · 규칙에 안 맞으면 막음(160 yearend_sms_tpl_set 과 같은 규칙) */
create or replace function public.yearend_sms_tpl_now_set(p_student text, p_parent text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s text := btrim(replace(coalesce(p_student, ''), E'\r', '')); p text := btrim(replace(coalesce(p_parent, ''), E'\r', ''));
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  if s <> '' and not public._yearend_sms_ok(s) then raise exception '수강 중 학생 문구는 (광고)로 시작하고 「무료수신거부 {수신거부}」 줄이 있어야 해요(1000자 안 · 꺾쇠 없이).'; end if;
  if p <> '' and not public._yearend_sms_ok(p) then raise exception '수강 중 학부모 문구는 (광고)로 시작하고 「무료수신거부 {수신거부}」 줄이 있어야 해요(1000자 안 · 꺾쇠 없이).'; end if;
  insert into public.app_settings (key, value) values ('yearend', jsonb_build_object('smsTplNow', jsonb_build_object('student', s, 'parent', p)))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb) || jsonb_build_object('smsTplNow', jsonb_build_object('student', s, 'parent', p));
  return jsonb_build_object('ok', true, 'student', s <> '', 'parent', p <> '');
end;
$$;
revoke all on function public.yearend_sms_tpl_now_set(text, text) from public, anon;
grant execute on function public.yearend_sms_tpl_now_set(text, text) to authenticated;

/* 설정 읽기(160 + smsTplNow) */
create or replace function public.yearend_cfg_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c jsonb := public._yearend_cfg(); kc jsonb := public._kakao_cfg(); own boolean := public._real_teacher(); tp text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select phone into tp from public.kakao_test_phones where email = lower(coalesce(auth.jwt() ->> 'email', ''));
  return jsonb_build_object('owner', own,
    'tpl', case when own then c -> 'tpl' else '{}'::jsonb end,
    'tplSet', jsonb_build_object('ys_full', c #>> '{tpl,ys_full}' <> '', 'yp_full', c #>> '{tpl,yp_full}' <> '', 'ys_base', c #>> '{tpl,ys_base}' <> '', 'yp_base', c #>> '{tpl,yp_base}' <> ''),
    'apply', c ->> 'apply', 'deadline', c ->> 'deadline', 'optout', c ->> 'optout',
    'smsTpl', public._yearend_sms_tpl(),
    'smsTplNow', public._yearend_sms_tpl_now(),
    'smsDefault', jsonb_build_object('student', public._yearend_sms_default('student'), 'parent', public._yearend_sms_default('parent')),
    'testPhone', public._phone_mask(tp), 'dailyMax', (kc ->> 'dailyMax')::int,
    'todayKt', public._kakao_today_count() + public._online_report_today() + public._yearend_today('kt'), 'todaySms', public._yearend_today('sms'),
    'night', public._yearend_night(), 'now', public._yearend_now());
end;
$$;
revoke all on function public.yearend_cfg_get() from public, anon;
grant execute on function public.yearend_cfg_get() to authenticated;

/* 발송 준비 한 곳 — 170 본문 그대로 + 문자: 수강 중 직접 선택(nw)이면 수강 중 학생용 문구 · key sn · pn */
create or replace function public._yearend_prepare_core(p_year integer, p_channel text, p_items jsonb, p_test boolean, p_site text, p_resend uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  ch text := case when p_channel = 'sms' then 'sms' else 'kt' end;
  c jsonb := public._yearend_cfg(); kc jsonb := public._kakao_cfg();
  site text := coalesce(nullif(btrim(p_site), ''), 'https://marathonstudy.github.io/marathon-hub');
  it jsonb; s record; x public.yearend_stats; tphone text; ph text; pp text[]; tg text; key text; tpl text; code text; vars jsonb; txt text; link text; tot text; stk text; cs text;
  rows jsonb := '[]'::jsonb; skipped jsonb := '[]'::jsonb; done_key text[] := '{}'; b uuid := gen_random_uuid(); n int := 0; one boolean; tgs text[];
  sok boolean; tkey text; nw boolean;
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
    sok := public._yearend_sms_strong(x.strong) is not null;                     -- 170 — 문자 강점을 쓸 수 있는지(시험 견본 나눔)
    /* 172 — 문자: 지금 수강 중 직접 선택(같은 직원이 15분 안에 남긴 yearend_pick) · 다시 보내기는 그 묶음에서 수강 중 문구(sn · pn)로 받았는지 */
    nw := ch = 'sms' and case when p_resend is not null
            then exists (select 1 from public.yearend_log g where g.batch_id = p_resend and g.student_id = s.id and g.rcase in ('sn', 'pn'))
            else exists (select 1 from public.yearend_pick k where k.student_id = s.id and k.year = p_year and k.created_by = me and k.at > now() - interval '15 minutes') end;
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
      key := case when ch = 'kt' then 'y' || left(tg, 1) || '_' || cs else left(tg, 1) || case when nw then 'n' else '' end end;   -- 172 — 수강 중 문구는 sn · pn
      if p_test then
        tkey := key || case when ch = 'sms' and sok then '+' else '' end;           -- 170 — 문자 시험: 강점 있음 · 없음 견본을 따로 한 통씩(172 — 수강 중 문구도 따로)
        if tkey = any(done_key) then continue; end if;
        done_key := done_key || tkey;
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
        txt := public._yearend_sms_text_n(tg, s.name, p_year, tot, link, c ->> 'apply', c ->> 'deadline', c ->> 'optout', x.strong, nw);   -- 170 강점 · 172 수강 중 문구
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

/* 보낸 묶음(시험 아님)마다 「수강 중 직접 선택」 학생 — 163 은 알림톡만 · 172 부터 신청 문자 묶음도 */
create or replace function public.yearend_pick_batches(p_year integer default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return coalesce((
    select jsonb_object_agg(b, ids) from (
      select g.batch_id::text b, jsonb_agg(distinct g.student_id) ids
        from public.yearend_log g
       where (p_year is null or g.year = p_year) and not g.test and g.student_id is not null
         and exists (select 1 from public.yearend_pick k where k.student_id = g.student_id and k.year = g.year and k.created_by = g.created_by
                        and k.at <= g.created_at and k.at > g.created_at - interval '15 minutes')
       group by g.batch_id) q), '{}'::jsonb);
end;
$$;
revoke all on function public.yearend_pick_batches(integer) from public, anon;
grant execute on function public.yearend_pick_batches(integer) to authenticated;

-- 확인 — 모두 true (가짜 값만)
select '1 수강 중 문구 비면 일반 문구 그대로' as what,
  (public._yearend_sms_tpl_now() ->> 'student' <> '' or public._yearend_sms_text_n('student', '가짜', 2026, '12일', 'L', 'A', 'D', '080', '', true) = public._yearend_sms_text_s('student', '가짜', 2026, '12일', 'L', 'A', 'D', '080', ''))::text as ok
union all select '2 수강 중 문구 함수', (to_regprocedure('public._yearend_sms_text_n(text,text,integer,text,text,text,text,text,text,boolean)') is not null
                                    and to_regprocedure('public.yearend_sms_tpl_now_set(text,text)') is not null)::text
union all select '3 설정 읽기에 smsTplNow', (position('smsTplNow' in pg_get_functiondef('public.yearend_cfg_get()'::regprocedure)) > 0)::text
union all select '4 발송 준비 수강 중 판단', (position('yearend_pick' in pg_get_functiondef('public._yearend_prepare_core(integer,text,jsonb,boolean,text,uuid)'::regprocedure)) > 0)::text;

notify pgrst, 'reload schema';
