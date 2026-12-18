-- ============================================================
--  migration-171-close-entry.sql — 20261218e · 여러 번 실행해도 됨 · 함수(edge) 배포 없음
--  러닝노트 공용 입구(/s/ · 반 · 이름 고르기 + 번호 뒤 8자리 로그인) 닫기 · 내 정보 학교 · 학년 · 번호는 보기만
--   학생 · 학부모는 개인 링크(레포트 · 결산 링크)와 마라톤 앱 안 러닝노트 상자로만 들어온다
--   1. student_entry_classes · student_entry_names → 빈 목록 · student_login → 늘 {ok:false, reason:'closed'}
--      그리고 누구도(anon · authenticated) 부를 수 없게 실행 권한을 거둔다
--   2. me_info_save — 학교 · 학년 · 학생 휴대폰 번호는 학생 화면에서 바꾸지 않는다(넘어와도 무시 · 코치룸에서만)
--      목표 대학 · 선택과목 · 모의 등급 · 다니는 학원 · 선생님께 하고 싶은 말은 지금처럼 저장
--   3. sms_prepare — 문자 칸 {러닝노트주소} = 받는 사람의 개인 링크(학생 → 학생 링크 · 학부모 → 학부모 링크)
--      링크가 없으면 그 사람은 「링크 없음」으로 빼고 보내지 않음 (예전: 공용 입구 주소 /s/) · 나머지는 144 그대로
--   4. _note_prepare — 수업 끝 필기 · 복습 문자: 개인 링크가 없는 학생은 보내지 않음 (예전: /s/?note=반 · ?review= · ?todo=) · 나머지는 056 그대로
--   5. 「자주 쓰는 문구」의 「입구 안내」가 예전 「번호 8자리로 들어오세요」 글이면 개인 링크 안내 글로
--   그대로: 학생 · 학부모 개인 링크(/me/#코드 · hub_get) · 결산 링크(?y=) · 앱 러닝노트 상자 · 복습테스트 제출 · 필기 사진 · 내 정보 입력
--   로그인 기록(student_logins)은 지우지 않는다
-- ============================================================

/* ---------- 1. 공용 입구 함수 닫기 ---------- */
create or replace function public.student_entry_classes()
returns jsonb language sql stable security definer set search_path = public as $$
  select '[]'::jsonb;                                                        -- 171 — 공용 입구 닫음
$$;

create or replace function public.student_entry_names(p_class text)
returns jsonb language sql stable security definer set search_path = public as $$
  select '[]'::jsonb;                                                        -- 171 — 공용 입구 닫음
$$;

create or replace function public.student_login(p_class text, p_key text, p_pw text)
returns jsonb language sql volatile security definer set search_path = public as $$
  select jsonb_build_object('ok', false, 'reason', 'closed');               -- 171 — 공용 입구 닫음 (개인 링크 · 마라톤 앱으로)
$$;

revoke all on function public.student_entry_classes() from public, anon, authenticated;
revoke all on function public.student_entry_names(text) from public, anon, authenticated;
revoke all on function public.student_login(text, text, text) from public, anon, authenticated;


/* ---------- 2. 내 정보 저장 — 학교 · 학년 · 번호는 그대로 둔다 ---------- */
create or replace function public.me_info_save(p_code text, p_fields jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  sid uuid := public._me_student(p_code);
  f jsonb := coalesce(p_fields, '{}'::jsonb);
  inf jsonb := '{}'::jsonb;
  k text;
begin
  if sid is null then return jsonb_build_object('ok', false, 'reason', 'notstudent'); end if;
  foreach k in array array['target', 'electives', 'mock', 'academy', 'message'] loop
    if length(coalesce(f ->> k, '')) > (case when k = 'message' then 500 else 100 end) then return jsonb_build_object('ok', false, 'reason', 'long'); end if;
    if btrim(coalesce(f ->> k, '')) <> '' then inf := inf || jsonb_build_object(k, btrim(f ->> k)); end if;
  end loop;
  /* 이름 · 반 · 학교 · 학년 · 학생 휴대폰 번호는 바꾸지 않는다 (코치룸에서만 · 171) */
  insert into public.student_profile (student_id, info, student_at, updated_at) values (sid, inf, now(), now())
  on conflict (student_id) do update set info = excluded.info, student_at = now(), updated_at = now();
  return jsonb_build_object('ok', true, 'phone_changed', false);
end;
$$;


/* ---------- 3. sms_prepare (144 를 고침) — {러닝노트주소} = 개인 링크 ---------- */
create or replace function public.sms_prepare(p_items jsonb, p_body text, p_ad boolean default false, p_lessons jsonb default '{}'::jsonb,
                                              p_siblings boolean default false, p_test boolean default false,
                                              p_mark_week date default null, p_site text default '',
                                              p_label text default '', p_purpose text default '', p_vars jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  cfg jsonb := public._sms_cfg();
  body text := coalesce(p_body, '');
  vars jsonb := case when jsonb_typeof(p_vars) = 'object' then p_vars else '{}'::jsonb end;
  links text := public._sms_app_links();
  rows jsonb := '[]'::jsonb;
  skipped jsonb := '[]'::jsonb;
  seen jsonb := '{}'::jsonb;                 -- 번호 → 처음 받은 학생 id
  it record;
  s_name text; s_class text; p1 text; p2 text; sp text; hub text; stu text; appc text;
  ph text; d text; code text; ecode text; first text; txt text; bytes int; kind text;
  needcode boolean := position('#{입장코드}' in body) > 0 or position('{앱입장코드}' in body) > 0;
  n int := 0;
  hr int := extract(hour from (now() at time zone 'Asia/Seoul'))::int;
  tphone text;
  batch uuid := gen_random_uuid();
  lid uuid;
  r jsonb;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if btrim(body) = '' then return jsonb_build_object('ok', false, 'reason', 'empty', 'message', '내용을 적어 주세요.'); end if;
  if char_length(body) > 2000 then return jsonb_build_object('ok', false, 'reason', 'toolong', 'message', '내용이 너무 깁니다 (2000자까지).'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'empty', 'message', '받는 사람을 골라 주세요.');
  end if;
  if jsonb_array_length(p_items) > 3000 then return jsonb_build_object('ok', false, 'reason', 'max', 'message', '받는 사람이 너무 많습니다.'); end if;
  if position('#{앱 설치 링크}' in body) > 0 and links = '' then
    return jsonb_build_object('ok', false, 'reason', 'noapplink', 'message', '문자 발송 → 연결 상태에서 앱 설치 링크를 먼저 넣어 주세요.');
  end if;
  if coalesce(p_ad, false) then
    if btrim(cfg ->> 'optout') = '' then
      return jsonb_build_object('ok', false, 'reason', 'optout', 'message', '광고 문자는 [설정]에서 무료수신거부 번호를 먼저 넣어야 보낼 수 있습니다.');
    end if;
    if btrim(cfg ->> 'adName') = '' then
      return jsonb_build_object('ok', false, 'reason', 'adname', 'message', '광고 문자는 [설정]에서 광고 발신처 이름을 먼저 넣어야 보낼 수 있습니다.');
    end if;
    if hr >= 21 or hr < 8 then
      return jsonb_build_object('ok', false, 'reason', 'night', 'message', '광고 문자는 밤 9시 ~ 아침 8시에 보낼 수 없습니다.');
    end if;
  end if;
  if p_test then
    select phone into tphone from public.kakao_test_phones where email = me;
    if tphone is null or not public._phone_ok(tphone) then
      return jsonb_build_object('ok', false, 'reason', 'notest', 'message', '먼저 [설정]에서 내 시험 번호를 넣어 주세요.');
    end if;
  end if;

  for it in
    select (e ->> 'student_id') as sid, coalesce(e ->> 'to', '') as tgt, ord
    from jsonb_array_elements(p_items) with ordinality a(e, ord)
    order by ord
  loop
    if it.tgt not in ('parent1', 'parent2', 'student') or coalesce(it.sid, '') !~* '^[0-9a-f-]{36}$' then continue; end if;
    begin
      select s.name, s.class_name, s.parent_phone, s.parent_phone2, s.student_phone, coalesce(l.hub_code, ''), coalesce(l.student_code, ''), coalesce(l.app_share_code, '')
        into s_name, s_class, p1, p2, sp, hub, stu, appc
        from public.students s left join public.student_links l on l.student_id = s.id
       where s.id = it.sid::uuid and not s.archived;
      if not found then continue; end if;                                        -- 없거나 퇴원한 학생
      ph := case it.tgt when 'parent1' then p1 when 'parent2' then p2 else sp end;
      if not public._phone_ok(ph) then
        skipped := skipped || jsonb_build_object('student_id', it.sid, 'name', s_name, 'to', it.tgt, 'reason', 'nophone'); continue;
      end if;
      d := regexp_replace(ph, '\D', '', 'g');
      if seen ? d then
        if (seen ->> d) = it.sid then continue; end if;                          -- 같은 학생 · 같은 번호(학부모 1 = 2) — 한 번만
        if not coalesce(p_siblings, false) then
          skipped := skipped || jsonb_build_object('student_id', it.sid, 'name', s_name, 'to', it.tgt, 'reason', 'sibling'); continue;
        end if;
      end if;
      code := case when it.tgt = 'student' then stu else hub end;
      /* 171 — {러닝노트주소} 도 받는 사람의 개인 링크라 링크가 없으면 보내지 않음 (공용 입구 닫음) */
      if (position('#{링크}' in body) > 0 or position('{러닝노트주소}' in body) > 0) and code = '' then
        skipped := skipped || jsonb_build_object('student_id', it.sid, 'name', s_name, 'to', it.tgt, 'reason', 'nolink'); continue;
      end if;
      ecode := btrim(coalesce(vars -> it.sid ->> 'code', ''));
      if ecode !~ '^[A-Za-z0-9가-힣_-]{0,30}$' then ecode := ''; end if;
      if needcode and ecode = '' then
        skipped := skipped || jsonb_build_object('student_id', it.sid, 'name', s_name, 'to', it.tgt, 'reason', 'nocode'); continue;
      end if;
      /* {첫수업일} — 화면이 학생마다 넘긴 글 (수강 시작일 · 30자 · 줄바꿈 없이 · 052) */
      first := left(regexp_replace(coalesce(vars -> it.sid ->> 'first', ''), '[[:cntrl:]]', '', 'g'), 30);
      /* #{앱 안내} — 앱 공유 링크가 있는 학생만 한 줄 · 없으면 그 줄을 통째로 뺀다 (041) */
      txt := case when appc <> '' then replace(body, '#{앱 안내}', public._sms_app_note(s_class))   /* 144 — 러닝노트 버튼 이름(「12월 제출 과제 전부 보기」) */
                  else replace(replace(body, E'\n#{앱 안내}', ''), '#{앱 안내}', '') end;
      txt := replace(replace(replace(replace(replace(replace(txt,
               '#{이름}', coalesce(s_name, '')),
               '#{반}', coalesce(s_class, '')),
               '#{수업일}', left(coalesce(p_lessons ->> coalesce(s_class, ''), ''), 30)),
               '#{입장코드}', ecode),
               '#{앱 설치 링크}', links),
               '#{링크}', case when code = '' then '' else coalesce(p_site, '') || '/me/#' || code end);
      /* 새 칸 (052) — {학생이름} {반이름} {첫수업일} {앱입장코드} {러닝노트주소}(171 — 받는 사람의 개인 링크 · 학생 → 학생 링크 · 학부모 → 학부모 링크) */
      txt := replace(replace(replace(replace(replace(txt,
               '{학생이름}', coalesce(s_name, '')),
               '{반이름}', coalesce(s_class, '')),
               '{첫수업일}', first),
               '{앱입장코드}', ecode),
               '{러닝노트주소}', case when code = '' then '' else coalesce(p_site, '') || '/me/#' || code end);
      if coalesce(p_ad, false) then
        txt := '(광고)' || (cfg ->> 'adName') || E'\n' || txt || E'\n무료수신거부 ' || (cfg ->> 'optout');
      end if;
      bytes := public._sms_bytes(txt);
      if bytes > 2000 then
        skipped := skipped || jsonb_build_object('student_id', it.sid, 'name', s_name, 'to', it.tgt, 'reason', 'toolong'); continue;
      end if;
      kind := case when bytes <= 90 then 'SMS' else 'LMS' end;
      if not (seen ? d) then seen := seen || jsonb_build_object(d, it.sid); end if;
      n := n + 1;
      rows := rows || jsonb_build_object('student_id', it.sid, 'target', it.tgt, 'to', d, 'name', s_name, 'class_name', coalesce(s_class, ''),
                                         'text', txt, 'kind', kind, 'bytes', bytes);
      if p_test then exit; end if;                                                -- 시험 발송은 첫 사람 내용 하나만
    end;
  end loop;

  if n = 0 then
    return jsonb_build_object('ok', false, 'reason', 'none', 'message', '보낼 수 있는 번호가 없습니다.', 'skipped', skipped);
  end if;
  if not p_test and n > (cfg ->> 'perSend')::int then
    return jsonb_build_object('ok', false, 'reason', 'max',
      'message', '한 번에 ' || (cfg ->> 'perSend') || '건까지 보낼 수 있습니다 (이번 ' || n || '건). 반을 나눠 보내 주세요.');
  end if;
  if public._sms_today_count() + n > (cfg ->> 'dailyMax')::int then
    return jsonb_build_object('ok', false, 'reason', 'daily',
      'message', '오늘 보낼 수 있는 건수를 넘습니다 (오늘 ' || public._sms_today_count() || '건 · 이번 ' || n || '건 · 하루 ' || (cfg ->> 'dailyMax') || '건).');
  end if;
  if public._sms_month_count() + n > (cfg ->> 'monthMax')::int then
    return jsonb_build_object('ok', false, 'reason', 'monthly',
      'message', '이번 달 보낼 수 있는 건수를 넘습니다 (이번 달 ' || public._sms_month_count() || '건 · 이번 ' || n || '건 · 한 달 ' || (cfg ->> 'monthMax') || '건).');
  end if;

  /* 묶음 줄 — 보낸 기록 · 실패만 다시 보내기 */
  insert into public.sms_batches (id, label, purpose, body, ad, lessons, vars, test, created_by)
  values (batch, left(btrim(coalesce(p_label, '')), 60), left(coalesce(p_purpose, ''), 20), body, coalesce(p_ad, false),
          case when jsonb_typeof(p_lessons) = 'object' then p_lessons else '{}'::jsonb end, vars, coalesce(p_test, false), me);

  /* 기록 줄 먼저 (보내는 중) — 번호는 뒤 4자리만 남긴다 */
  if p_test then
    r := rows -> 0;
    insert into public.sms_log (batch_id, student_id, target, name, class_name, test, phone_last4, kind, ad, body_head, created_by)
    values (batch, (r ->> 'student_id')::uuid, 'test', r ->> 'name', r ->> 'class_name', true,
            right(regexp_replace(tphone, '\D', '', 'g'), 4), r ->> 'kind', coalesce(p_ad, false), left(r ->> 'text', 60), me)
    returning id into lid;
    rows := jsonb_build_array(r || jsonb_build_object('log_id', lid, 'to', regexp_replace(tphone, '\D', '', 'g'), 'target', 'test'));
  else
    rows := coalesce((
      select jsonb_agg(x || jsonb_build_object('log_id', public._sms_log_new(batch, x, coalesce(p_ad, false), p_mark_week, me)) order by o)
      from jsonb_array_elements(rows) with ordinality a(x, o)), '[]'::jsonb);
  end if;
  return jsonb_build_object('ok', true, 'batch', batch, 'rows', rows, 'skipped', skipped, 'test', p_test);
end;
$$;


/* ---------- 4. _note_prepare (056 을 고침) — 개인 링크가 없는 학생은 보내지 않음 ---------- */
create or replace function public._note_prepare(p_now timestamptz, p_class text, p_manual boolean, p_site text, p_by text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d date := (p_now at time zone 'Asia/Seoul')::date;
  t time := (p_now at time zone 'Asia/Seoul')::time;
  c record;
  x record;
  sbody text := coalesce((select body from public.sms_templates where title = '필기 알림(학생)' order by updated_at desc limit 1), '[마라톤국어] 수업 끝나기 전에 오늘 필기 사진 올려 주세요: #{링크}');
  bbody text := coalesce((select body from public.sms_templates where btrim(title) = '필기·복습 알림(둘 다)' order by updated_at desc limit 1), '[마라톤국어] 수업 끝나기 전에 오늘 필기 사진과 복습테스트 기록 올려 주세요: #{링크}');
  rbody text := coalesce((select body from public.sms_templates where btrim(title) = '필기·복습 알림(복습테스트만)' order by updated_at desc limit 1), '[마라톤국어] 수업 끝나기 전에 오늘 복습테스트 기록 올려 주세요: #{링크}');
  tbody text := coalesce((select body from public.sms_templates where title = '필기 알림(운영진)' order by updated_at desc limit 1), '[필기 알림] #{반} 수업 #{분}분 전입니다. 필기 사진 제출 안내해 주세요.');
  rows jsonb := '[]'::jsonb;
  bs uuid; bt uuid;
  txt text; lid uuid; nid bigint;
  site text := rtrim(coalesce(nullif(btrim(p_site), ''), 'https://marathonstudy.github.io/marathon-hub'), '/');
  qr text;
  rl boolean; need text; body text; link text; cls text;
begin
  for c in
    select * from public.classes k
     where not k.archived and k.end_time is not null and (k.end_on is null or k.end_on >= d)
       and (case when p_manual then k.name = btrim(coalesce(p_class, ''))
                 else k.note_remind and t >= k.end_time - make_interval(mins => k.remind_min) and t < k.end_time + interval '10 minutes' end)
       and public._note_lesson_today(k.name, d)
  loop
    bs := null; bt := null;
    qr := '';                                                                  -- QR 화면은 없앴다 (053)
    cls := replace(c.name, ' ', '%20');
    /* 학생 — 남은 것(필기 · 복습테스트)이 있는 · 결석 아님 · 번호 있음 · 학부모에게는 안 보냄 */
    for x in select * from public._note_students(c.name, d) s where not s.absent and s.phone ~ '^01[0-9]{8,9}$' loop
      rl := coalesce(public._note_review_left(x.id, c.name, d), false);
      need := case when not x.done and rl then 'both' when not x.done then 'note' when rl then 'review' else '' end;
      if need = '' then continue; end if;
      if x.code is null then continue; end if;                                  -- 171 — 개인 링크(학생 링크)가 없는 학생은 보내지 않음 (공용 입구 닫음)
      insert into public.note_remind_log (day, class_name, kind, target, manual) values (d, c.name, 'student', x.id::text, coalesce(p_manual, false))
        on conflict do nothing returning id into nid;
      if nid is null then continue; end if;
      if bs is null then
        bs := gen_random_uuid();
        insert into public.sms_batches (id, label, purpose, body, created_by) values (bs, '필기 알림(학생)', 'note', sbody, coalesce(p_by, '자동'));
      end if;
      body := case need when 'both' then bbody when 'review' then rbody else sbody end;
      link := case when x.code is not null
                   then site || '/me/#' || x.code || case need when 'both' then '/todo/' || d when 'review' then '/review' else '/photo/' || d end
                   else '' end;                                                -- 171 — 예전 공용 입구 ?note=반 · ?review=반 · ?todo=반 (닫음)
      txt := replace(replace(replace(body, '#{이름}', x.name), '#{반}', c.name), '#{링크}', link);
      lid := gen_random_uuid();
      insert into public.sms_log (id, batch_id, student_id, target, name, class_name, phone_last4, kind, body_head, created_by)
      values (lid, bs, x.id, 'student', x.name, c.name, right(x.phone, 4), case when public._sms_bytes(txt) > 90 then 'LMS' else 'SMS' end, left(txt, 60), coalesce(p_by, '자동'));
      update public.note_remind_log set log_id = lid where id = nid;
      rows := rows || jsonb_build_object('log_id', lid, 'to', x.phone, 'text', txt, 'kind', case when public._sms_bytes(txt) > 90 then 'LMS' else 'SMS' end,
                                         'class', c.name, 'who', 'student', 'name', x.name, 'need', need);
      nid := null;
    end loop;
    /* 운영진 — 담당 운영진(비어 있으면 사용 중인 운영진 전체) · 사용 중지 제외 · 「지금 다시 보내기」에는 안 보냄 */
    if not coalesce(p_manual, false) then
      for x in
        select s.email, s.name, p.phone from public.staff s join public.staff_phones p on p.email = s.email
         where s.active and (cardinality(c.staff_emails) = 0 or s.email = any(c.staff_emails)
                             or not exists (select 1 from public.staff s2 join public.staff_phones p2 on p2.email = s2.email where s2.active and s2.email = any(c.staff_emails)))
      loop
        insert into public.note_remind_log (day, class_name, kind, target) values (d, c.name, 'staff', x.email)
          on conflict do nothing returning id into nid;
        if nid is null then continue; end if;
        if bt is null then
          bt := gen_random_uuid();
          insert into public.sms_batches (id, label, purpose, body, created_by) values (bt, '필기 알림(운영진)', 'note', tbody, '자동');
        end if;
        txt := replace(replace(replace(replace(tbody, '#{반}', c.name), '#{분}', c.remind_min::text), '#{QR 링크}', qr), '#{이름}', x.name);
        lid := gen_random_uuid();
        insert into public.sms_log (id, batch_id, student_id, target, name, class_name, phone_last4, kind, body_head, created_by)
        values (lid, bt, null, 'staff', x.name, c.name, right(x.phone, 4), case when public._sms_bytes(txt) > 90 then 'LMS' else 'SMS' end, left(txt, 60), '자동');
        update public.note_remind_log set log_id = lid where id = nid;
        rows := rows || jsonb_build_object('log_id', lid, 'to', x.phone, 'text', txt, 'kind', case when public._sms_bytes(txt) > 90 then 'LMS' else 'SMS' end,
                                           'class', c.name, 'who', 'staff', 'name', x.name);
        nid := null;
      end loop;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'day', d, 'rows', rows);
end;
$$;
revoke all on function public._note_prepare(timestamptz, text, boolean, text, text) from public, anon, authenticated;


/* ---------- 5. 「입구 안내」 문구 — 예전 로그인 안내 글이면 개인 링크 안내로 ---------- */
update public.sms_templates
   set body = '[마라톤국어] {학생이름} 학생, 내 러닝노트 개인 링크입니다. {러닝노트주소} 이 링크로 바로 들어와요(로그인 없음). 홈 화면에 추가해 두면 앱처럼 바로 열려요.'
 where btrim(title) = '입구 안내'
   and (body like '%8자리%' or body like '%반과 이름을 고르고%');


notify pgrst, 'reload schema';


-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '공용 입구 로그인 닫힘' as what, (public.student_login('', '', '') ->> 'reason' = 'closed')::text as ok
union all select '반 목록 비어 있음', (public.student_entry_classes() = '[]'::jsonb)::text
union all select '손님(anon)은 로그인 함수를 못 부름', (not has_function_privilege('anon', 'public.student_login(text,text,text)', 'execute'))::text
union all select '문자 {러닝노트주소} = 개인 링크', (position('/s/' in pg_get_functiondef('public.sms_prepare(jsonb,text,boolean,jsonb,boolean,boolean,date,text,text,text,jsonb)'::regprocedure)) = 0)::text
union all select '필기 문자에 /s/ 없음', (position('/s/' in pg_get_functiondef('public._note_prepare(timestamptz,text,boolean,text,text)'::regprocedure)) = 0)::text
union all select '내 정보 저장이 번호를 안 바꿈', (position('student_phone' in pg_get_functiondef('public.me_info_save(text,jsonb)'::regprocedure)) = 0)::text
union all select '「입구 안내」에 8자리 안내 없음', (not exists (select 1 from public.sms_templates where btrim(title) = '입구 안내' and body like '%8자리%'))::text;
