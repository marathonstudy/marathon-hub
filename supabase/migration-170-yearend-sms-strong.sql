-- ============================================================
--  migration-170-yearend-sms-strong.sql — 20261218d · 160 다음(160 을 먼저 실행) · 여러 번 실행해도 됨 · 함수(edge) 배포 없음
--  「🏁 결산」 1월 신청 문자(광고) 문구에 강점 변수 2개 — {강점영역} {강점정답률}
--   · 값은 결산 숫자 yearend_stats.strong(결산 알림톡 #{강점}과 같은 글 「영역(정답률 n%)」 · ③ 결산 숫자 셈에서 「기타」는 이미 빠짐) 그대로
--   · {강점영역} = 영역 이름 · {강점정답률} = 숫자만(문구에 「정답률 {강점정답률}%」처럼 씀)
--   · 쓸 수 있는 강점(_yearend_sms_strong): 영역 이름이 있고 · 기타 · 분류 없음이 아니고 · 광고로 보일 말(_yearend_bad · 알림톡과 같은 규칙)이 없고 · 정답률 70% 이상
--     아니면 「{강점영역}」 또는 「{강점정답률}」이 든 줄 전체를 대체 문장으로(줄 단위)
--       학생   「{이름} 학습자님, 올해 쌓은 기록은 레포트에 그대로 남아 있습니다.」
--       학부모 「{이름} 학생 학부모님, {이름} 학생이 올해 쌓은 기록은 레포트에 그대로 남아 있습니다.」
--   · 서버 _yearend_sms_text(실제 발송) = 화면 assets/year-sum.js smsText(미리보기) 글자까지 같음
--   · _yearend_sms_text_s(새 · 9칸 · 강점) — 예전 8칸 _yearend_sms_text 는 이것을 강점 없이 부름(160 을 다시 실행해도 이름 겹침 없음)
--   · _yearend_prepare_core — 159 최신 본문 그대로 + 문자에 x.strong 넘김 + 시험 발송은 강점 있는 학생 · 없는 학생 견본을 따로 한 통씩
-- ============================================================

/* 쓸 수 있는 강점 — { name, rate } 또는 null (assets/year-sum.js smsStrong 과 같음) */
create or replace function public._yearend_sms_strong(p text)
returns jsonb language plpgsql immutable set search_path = public as $$
declare s text := coalesce(p, ''); m text[]; nm text; r int;
begin
  m := regexp_match(s, '\(정답률\s*([0-9]+)%\)');
  if m is null or length(m[1]) > 3 then return null; end if;
  nm := regexp_replace(split_part(s, '(정답률', 1), '^ +| +$', '', 'g');
  r := m[1]::int;
  if regexp_replace(nm, '\s+', '', 'g') = '' or regexp_replace(nm, '\s+', '', 'g') ~ '^(기타|분류없음|미분류|없음)'
     or public._yearend_bad(s) or r < 70 then
    return null;
  end if;
  return jsonb_build_object('name', nm, 'rate', r);
end;
$$;
revoke all on function public._yearend_sms_strong(text) from public, anon, authenticated;

/* 글 하나뿐인 원본(160 + 강점) — 설정 문구(없거나 규칙에 안 맞으면 처음 값) → 강점 없으면 강점 줄 바꿈 → 변수
   새 이름 _yearend_sms_text_s(9칸) — 예전 8칸 _yearend_sms_text 는 이것을 강점 없이 부름(160 을 다시 실행해도 이름이 겹치지 않음) */
create or replace function public._yearend_sms_text_s(p_target text, p_name text, p_year integer, p_total text, p_link text, p_apply text, p_deadline text, p_optout text,
                                                      p_strong text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  k text := case when p_target = 'student' then 'student' else 'parent' end;
  t text := regexp_replace(replace(coalesce(public._yearend_sms_tpl() ->> (case when p_target = 'student' then 'student' else 'parent' end), ''), E'\r', ''), '^\s+|\s+$', '', 'g');
  st jsonb := public._yearend_sms_strong(p_strong);
  alt text := case when p_target = 'student' then '{이름} 학습자님, 올해 쌓은 기록은 레포트에 그대로 남아 있습니다.'
                   else '{이름} 학생 학부모님, {이름} 학생이 올해 쌓은 기록은 레포트에 그대로 남아 있습니다.' end;
begin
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
revoke all on function public._yearend_sms_text_s(text, text, integer, text, text, text, text, text, text) from public, anon, authenticated;
create or replace function public._yearend_sms_text(p_target text, p_name text, p_year integer, p_total text, p_link text, p_apply text, p_deadline text, p_optout text)
returns text language sql stable security definer set search_path = public as $$
  select public._yearend_sms_text_s(p_target, p_name, p_year, p_total, p_link, p_apply, p_deadline, p_optout, '');
$$;
revoke all on function public._yearend_sms_text(text, text, integer, text, text, text, text, text) from public, anon, authenticated;

/* 발송 준비 한 곳 — 159 본문 그대로 + 문자에 강점(x.strong) + 시험은 강점 있음 · 없음 견본 따로 */
create or replace function public._yearend_prepare_core(p_year integer, p_channel text, p_items jsonb, p_test boolean, p_site text, p_resend uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  ch text := case when p_channel = 'sms' then 'sms' else 'kt' end;
  c jsonb := public._yearend_cfg(); kc jsonb := public._kakao_cfg();
  site text := coalesce(nullif(btrim(p_site), ''), 'https://marathonstudy.github.io/marathon-hub');
  it jsonb; s record; x public.yearend_stats; tphone text; ph text; pp text[]; tg text; key text; tpl text; code text; vars jsonb; txt text; link text; tot text; stk text; cs text;
  rows jsonb := '[]'::jsonb; skipped jsonb := '[]'::jsonb; done_key text[] := '{}'; b uuid := gen_random_uuid(); n int := 0; one boolean; tgs text[];
  sok boolean; tkey text;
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
        tkey := key || case when ch = 'sms' and sok then '+' else '' end;           -- 170 — 문자 시험: 강점 있음 · 없음 견본을 따로 한 통씩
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
        txt := public._yearend_sms_text_s(tg, s.name, p_year, tot, link, c ->> 'apply', c ->> 'deadline', c ->> 'optout', x.strong);   -- 170 — 강점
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

-- 확인 — 모두 true (가짜 값만)
select '1 강점 70% 이상 — 이름 · 숫자' as what, (public._yearend_sms_strong('독서-인문(정답률 85%)') = '{"name": "독서-인문", "rate": 85}'::jsonb)::text as ok
union all select '2 70% 미만 · 기타 · 광고 말 · 빈 값은 없음',
  (public._yearend_sms_strong('독서-인문(정답률 69%)') is null and public._yearend_sms_strong('기타(정답률 90%)') is null
   and public._yearend_sms_strong('신청(정답률 90%)') is null and public._yearend_sms_strong('') is null)::text
union all select '3 강점 없으면 처음 문구 그대로(강점 변수 없음)',
  (public._yearend_sms_text('student', '가짜', 2026, '12일', 'L', 'A', 'D', '080') = public._yearend_sms_text_s('student', '가짜', 2026, '12일', 'L', 'A', 'D', '080', '독서-인문(정답률 85%)'))::text
union all select '4 강점 줄 바꿈 함수 있음', (to_regprocedure('public._yearend_sms_text_s(text,text,integer,text,text,text,text,text,text)') is not null)::text
union all select '5 발송 함수 그대로', (to_regprocedure('public.yearend_prepare(integer,text,jsonb,boolean,text)') is not null)::text;

notify pgrst, 'reload schema';
