-- ============================================================
--  migration-152 · 20261209e
--  온라인 반 월간 레포트 → 「#{월} 실시간 레포트」 (원장 결정 · 솔라피 등록 전에 바꿈)
--   링크를 누르면 그 달 기록이 실시간으로 보이므로 「12월 실시간 레포트」처럼 보낸다 · 달은 변수 #{월}
--   ① 새 변수 #{월} — 보내는 기간의 달(반 이름 달 규칙으로 고른 달 · 「지난달(전체)」이면 그 지난달 · 예 12월) · 6개 템플릿 모두 넘김
--   ② 6개 본문: 첫 줄 「#{이름} 학생, #{월} 실시간 레포트예요」 · 「#{이름} 학생 학부모님, #{월} 실시간 레포트 안내드립니다」
--               마지막 줄 「…[레포트 보기]에서 실시간으로 볼 수 있어요.」 · 「…실시간으로 보실 수 있습니다.」 · 나머지 글자 · 변수 · 줄바꿈 그대로
--   ③ 대체 문자도 같은 글(「아래 [레포트 보기]에서」 → 「아래 링크에서」 · 끝에 링크)
--  151 은 고치지 않음(이미 실행했을 수 있음) — 이 파일이 같은 함수를 새 글로 바꿈 · 151 다음에 실행 · 여러 번 실행해도 됨
--  문구 원본은 여기 _online_report_mbody 하나(.local/알림톡_월간레포트_템플릿.md 와 글자가 같아야 함 · 시험 e2e182 가 맞춰 봄)
--  주간 레포트(129~132) · 설정 · 보낸 기록 칸은 그대로
-- ============================================================

do $$ begin
  if to_regprocedure('public._online_report_mspan(text,date)') is null then raise exception 'migration-151 을 먼저 실행해 주세요.'; end if;
end $$;

/* ---------- 1. 문구 (하나뿐인 원본) ---------- */
create or replace function public._online_report_mbody(p_key text)
returns text language sql immutable as $$
  select case p_key
    when 'ms_full' then E'[마라톤스터디] #{이름} 학생, #{월} 실시간 레포트예요\n\n매일 꾸준히 해 나가는 건 쉽지 않은 일이에요.\n#{기간} #{제출}, 하루도 빠짐없이 해 왔어요.\n정시 제출 #{정시} · 지금 #{연속} 연속이에요. 정말 대단해요!\n\n#{반} 기록은 아래 [레포트 보기]에서 실시간으로 볼 수 있어요.'
    when 'ms_some' then E'[마라톤스터디] #{이름} 학생, #{월} 실시간 레포트예요\n\n#{기간} #{제출}을 했어요. 정시 제출은 #{정시}이에요.\n매일 꾸준히 해 나가는 건 쉽지 않은 일이에요.\n앞으로도 한 걸음씩 이어 가 봐요. 선생님이 응원할게요.\n\n#{반} 기록은 아래 [레포트 보기]에서 실시간으로 볼 수 있어요.'
    when 'ms_many' then E'[마라톤스터디] #{이름} 학생, #{월} 실시간 레포트예요\n\n#{기간} #{제출}을 했어요.\n매일 꾸준히 해 나가는 건 쉽지 않은 일이에요.\n그 길에 도전하고 있다는 것 자체가 이미 대단한 거예요.\n오늘 하루부터 다시 이어 가 봐요. 선생님이 응원할게요.\n\n#{반} 기록은 아래 [레포트 보기]에서 실시간으로 볼 수 있어요.'
    when 'mp_full' then E'[마라톤스터디] #{이름} 학생 학부모님, #{월} 실시간 레포트 안내드립니다\n\n매일 꾸준히 해 나가는 것은 쉽지 않은 일인데,\n#{이름} 학생은 #{기간} #{제출}, 하루도 빠짐없이 해냈습니다.\n정시 제출 #{정시} · 지금 #{연속} 연속으로 이어 가는 중입니다.\n많이 칭찬해 주세요.\n\n#{반} 기록은 아래 [레포트 보기]에서 실시간으로 보실 수 있습니다.'
    when 'mp_some' then E'[마라톤스터디] #{이름} 학생 학부모님, #{월} 실시간 레포트 안내드립니다\n\n#{이름} 학생은 #{기간} #{제출}을 했고, 정시 제출은 #{정시}입니다.\n매일 꾸준히 해 나가는 것은 쉽지 않은 일입니다.\n앞으로도 한 걸음씩 이어 갈 수 있도록 한마디 응원해 주시면 큰 힘이 됩니다.\n\n#{반} 기록은 아래 [레포트 보기]에서 실시간으로 보실 수 있습니다.'
    when 'mp_many' then E'[마라톤스터디] #{이름} 학생 학부모님, #{월} 실시간 레포트 안내드립니다\n\n#{이름} 학생은 #{기간} #{제출}을 했습니다.\n매일 꾸준히 해 나가는 것은 쉽지 않은 과정입니다.\n그 과정에 도전하고 있다는 것 자체로 충분히 의미 있는 일입니다.\n다시 이어 갈 수 있도록 한마디 응원해 주시면 큰 힘이 됩니다.\n\n#{반} 기록은 아래 [레포트 보기]에서 실시간으로 보실 수 있습니다.'
    else '' end;
$$;

/* ---------- 2. 넘기는 변수 — #{월} 더함 (본문 변수 + 버튼 #{코드}) ---------- */
create or replace function public._online_report_mvars(p_key text)
returns text[] language sql immutable as $$
  select case when p_key in ('ms_full', 'mp_full') then array['#{이름}', '#{반}', '#{월}', '#{기간}', '#{제출}', '#{정시}', '#{연속}', '#{코드}']
              when p_key in ('ms_some', 'mp_some') then array['#{이름}', '#{반}', '#{월}', '#{기간}', '#{제출}', '#{정시}', '#{코드}']
              when p_key in ('ms_many', 'mp_many') then array['#{이름}', '#{반}', '#{월}', '#{기간}', '#{제출}', '#{코드}']
              else '{}'::text[] end;
$$;

/* ---------- 3. 채운 글 (미리보기 · 대체 문자) — #{월} 채움 ---------- */
create or replace function public._online_report_mfill(p_key text, p_name text, p_class text, p_period text, p_submit text, p_ontime text, p_streak text, p_link text, p_sms boolean)
returns text language sql immutable as $$
  select left(replace(replace(replace(replace(replace(replace(replace(
           case when p_sms then replace(public._online_report_mbody(p_key), '아래 [레포트 보기]에서', '아래 링크에서') || E'\n' || coalesce(p_link, '')
                else public._online_report_mbody(p_key) end,
           '#{이름}', coalesce(p_name, '')), '#{반}', coalesce(p_class, '')), '#{기간}', coalesce(p_period, '')), '#{제출}', coalesce(p_submit, '')),
           '#{정시}', coalesce(p_ontime, '')), '#{연속}', coalesce(p_streak, '')),
           '#{월}', coalesce(nullif(split_part(coalesce(p_period, ''), '/', 1), '') || '월', '')), 2000);   /* #{월} = 기간 첫날의 달(12/1~12/9 → 12월) */
$$;

/* ---------- 4. 보낼 줄 — 변수 #{월} 채움(나머지는 151 그대로) ---------- */
create or replace function public.online_report_prepare2(p_class text, p_kind text, p_start date, p_target text, p_items jsonb, p_test boolean default false, p_resend boolean default false, p_site text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  kd text := case when p_kind = 'month' then 'month' else 'week' end;
  c jsonb := public._online_report_cfg(); mc jsonb := public._online_report_mcfg(); kc jsonb := public._kakao_cfg();
  tg text := case when p_target = 'parent' then 'parent' else 'student' end;
  site text := coalesce(nullif(btrim(p_site), ''), 'https://marathonstudy.github.io/marathon-hub');
  st date; en date; sp date[]; period text := '';
  it jsonb; s record; w jsonb; cs text; key text; tpl text; link text; code text; ph text; phs text[];
  rows jsonb := '[]'::jsonb; skipped jsonb := '[]'::jsonb; done_case text[] := '{}';
  tphone text; b uuid := gen_random_uuid(); vars jsonb; v text; submit text; ontime text; streak text; n int := 0; vs text[];
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if p_start is null then raise exception '기간을 골라 주세요.'; end if;
  if coalesce(btrim(p_class), '') = '' then raise exception '반을 골라 주세요.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then return jsonb_build_object('ok', false, 'reason', 'empty', 'message', '보낼 학생을 골라 주세요.'); end if;
  if jsonb_array_length(p_items) > 100 then return jsonb_build_object('ok', false, 'reason', 'max', 'message', '한 번에 100명까지 보낼 수 있습니다.'); end if;
  if site !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._/-]*)?$' then site := 'https://marathonstudy.github.io/marathon-hub'; end if;
  if kd = 'month' then
    begin sp := public._online_report_mspan(p_class, p_start);
    exception when others then return jsonb_build_object('ok', false, 'reason', 'period', 'message', sqlerrm); end;
    st := sp[1]; en := sp[2]; period := to_char(st, 'FMMM/FMDD') || '~' || to_char(en, 'FMMM/FMDD');
  else
    st := date_trunc('week', p_start)::date; en := st + 6;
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
     where st2.id = (it ->> 'id')::uuid and not st2.archived;
    if not found then continue; end if;
    if not exists (select 1 from public._online_roster(p_class) r(id) where r.id = s.id) then
      skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'notroster'); continue;
    end if;
    cs := coalesce(it ->> 'case', '');
    if cs not in ('full', 'some', 'many') then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nocase'); continue; end if;
    if s.name = '' then skipped := skipped || jsonb_build_object('id', s.id, 'name', '', 'reason', 'noname'); continue; end if;
    key := case when kd = 'month' then 'm' else '' end || left(tg, 1) || '_' || cs;
    tpl := case when kd = 'month' then mc #>> array['mtpl', key] else c #>> array['tpl', key] end;
    if coalesce(tpl, '') = '' then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'notpl', 'case', cs); continue; end if;
    code := case when tg = 'student' then s.scode else s.pcode end;
    if code = '' then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nolink'); continue; end if;
    if tg = 'student' then
      if not public._phone_ok(s.student_phone) then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nophone'); continue; end if;
      if regexp_replace(s.student_phone, '\D', '', 'g') in (regexp_replace(coalesce(s.parent_phone, ''), '\D', '', 'g'), regexp_replace(coalesce(s.parent_phone2, ''), '\D', '', 'g')) then
        skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'same'); continue;
      end if;
      phs := array[regexp_replace(s.student_phone, '\D', '', 'g')];
    else
      phs := array(select distinct regexp_replace(q, '\D', '', 'g') from unnest(array[s.parent_phone, s.parent_phone2]) q where public._phone_ok(q));
      if cardinality(phs) = 0 then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nophone'); continue; end if;
    end if;
    if not p_test and not coalesce(p_resend, false) and public._online_report_sent(s.id, kd, st, tg) is not null then
      skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'already', 'cls', public._online_report_sent(s.id, kd, st, tg) ->> 'cls'); continue;
    end if;
    if p_test then
      if cs = any(done_case) then continue; end if;      /* 시험 — 경우마다 한 통 */
      done_case := done_case || cs; phs := array[tphone];
    end if;
    w := case when kd = 'month' then public._online_month(s.id, st, en) else public._online_week(s.id, st) end;
    submit := (w ->> 'open') || '일 중 ' || (w ->> 'done') || '일';
    ontime := coalesce(w ->> 'on', '0') || '일';
    streak := greatest(1, coalesce((w ->> 'run')::int, 0))::text || '일';
    link := site || '/me/#' || code;                     /* 대체 문자 본문 끝 · 알림톡 버튼은 /me/?c=#{코드} */
    vars := '{}'::jsonb;
    vs := case when kd = 'month' then public._online_report_mvars(key) else public._online_report_vars(key) end;
    foreach v in array vs loop
      vars := vars || jsonb_build_object(v, case v when '#{이름}' then s.name when '#{반}' then p_class when '#{기간}' then period when '#{월}' then to_char(st, 'FMMM') || '월' when '#{제출}' then submit
                                                   when '#{정시}' then ontime when '#{연속}' then streak when '#{코드}' then code when '#{링크}' then link end);
    end loop;
    foreach ph in array phs loop
      n := n + 1;
      rows := rows || jsonb_build_object('student_id', s.id, 'name', s.name, 'to', ph, 'tpl', tpl, 'case', cs, 'key', key, 'vars', vars, 'link', link,
                'alt', case when kd = 'month' then public._online_report_mfill(key, s.name, p_class, period, submit, ontime, streak, link, true)
                            else public._online_report_fill(key, s.name, p_class, submit, streak, link, true) end);
    end loop;
  end loop;

  if n = 0 then return jsonb_build_object('ok', true, 'rows', '[]'::jsonb, 'skipped', skipped, 'test', p_test); end if;
  if public._kakao_today_count() + public._online_report_today() + n > (kc ->> 'dailyMax')::int then
    return jsonb_build_object('ok', false, 'reason', 'daily', 'skipped', skipped,
      'message', '오늘 보낼 수 있는 건수를 넘습니다 (오늘 ' || (public._kakao_today_count() + public._online_report_today()) || '건 · 이번 ' || n || '건 · 하루 ' || (kc ->> 'dailyMax') || '건).');
  end if;
  select coalesce(jsonb_agg(r || jsonb_build_object('log_id', gen_random_uuid())), '[]'::jsonb) into rows from jsonb_array_elements(rows) r;
  insert into public.online_report_log (id, batch_id, week_start, class_name, student_id, target, rcase, test, phone_last4, created_by, kind, period_end, tpl)
  select (r ->> 'log_id')::uuid, b, st, p_class, (r ->> 'student_id')::uuid, tg, r ->> 'case', coalesce(p_test, false), right(r ->> 'to', 4), me, kd, en, r ->> 'tpl'
    from jsonb_array_elements(rows) r;
  return jsonb_build_object('ok', true, 'rows', rows, 'skipped', skipped, 'test', p_test, 'batch', b, 'kind', kd, 'from', st, 'to', en,
    'smsFallback', coalesce((kc ->> 'smsFallback')::boolean, false));
end;
$$;
revoke all on function public.online_report_prepare2(text, text, date, text, jsonb, boolean, boolean, text) from public, anon;
grant execute on function public.online_report_prepare2(text, text, date, text, jsonb, boolean, boolean, text) to authenticated;

-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '월간 문구 6개 · 첫 줄 「#{월} 실시간 레포트」' as what, ((select bool_and(split_part(public._online_report_mbody(k), E'\n', 1) like case when k like 'ms_%' then '[마라톤스터디] #{이름} 학생, #{월} 실시간 레포트예요' else '[마라톤스터디] #{이름} 학생 학부모님, #{월} 실시간 레포트 안내드립니다' end) from unnest(array['ms_full', 'ms_some', 'ms_many', 'mp_full', 'mp_some', 'mp_many']) k))::text as ok
union all select '마지막 줄 「실시간으로」 · 「월간」 · 「이번 주」 없음', ((select bool_and(public._online_report_mbody(k) like '%[레포트 보기]에서 실시간으로 %' and position('월간' in public._online_report_mbody(k)) = 0 and position('이번 주' in public._online_report_mbody(k)) = 0) from unnest(array['ms_full', 'ms_some', 'ms_many', 'mp_full', 'mp_some', 'mp_many']) k))::text
union all select '본문 변수 = 넘기는 변수(#{월} · 버튼 #{코드})', ((select bool_and('#{월}' = any(public._online_report_mvars(k))
    and ((select coalesce(array_agg(distinct m[1]), '{}') from regexp_matches(public._online_report_mbody(k), '(#\{[^}]+\})', 'g') m) || array['#{코드}']) @> public._online_report_mvars(k)
    and public._online_report_mvars(k) @> ((select coalesce(array_agg(distinct m[1]), '{}') from regexp_matches(public._online_report_mbody(k), '(#\{[^}]+\})', 'g') m) || array['#{코드}']))
  from unnest(array['ms_full', 'ms_some', 'ms_many', 'mp_full', 'mp_some', 'mp_many']) k))::text
union all select '채운 글 — 12/1~12/9 → 「12월 실시간 레포트」 · 대체 문자 「아래 링크에서 실시간으로」', (public._online_report_mfill('ms_full', '가', '반', '12/1~12/9', '9일 중 9일', '8일', '9일', 'L', false) like '%학생, 12월 실시간 레포트예요%'
  and public._online_report_mfill('mp_many', '가', '반', '11/1~11/30', '20일 중 9일', '', '', 'https://x/me/#c', true) like '%학부모님, 11월 실시간 레포트 안내드립니다%아래 링크에서 실시간으로 보실 수 있습니다.%https://x/me/#c'
  and position('#{' in public._online_report_mfill('ms_some', '가', '반', '12/1~12/9', 'a', 'b', 'c', 'L', true)) = 0)::text
union all select '문구에 꼭 · 반드시 · 무조건 · ** 없음', ((select bool_and(public._online_report_mbody(k) !~ '(꼭|반드시|무조건|\*\*)') from unnest(array['ms_full', 'ms_some', 'ms_many', 'mp_full', 'mp_some', 'mp_many']) k))::text
union all select '로그인 안 한 사람(anon)은 못 부름', (not has_function_privilege('anon', 'public.online_report_prepare2(text,text,date,text,jsonb,boolean,boolean,text)', 'execute'))::text;
