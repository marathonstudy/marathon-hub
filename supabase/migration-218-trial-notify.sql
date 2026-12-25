/* ============================================================
   migration-218 — 체험 학생 자동 레포트 알림 + 신청 버튼 + 실제 사례 (20261225i)
   217(체험 판정) 다음에 실행. 두 번 실행해도 같다.

   ① 설정 표 한 곳(app_settings 'trial') — 칸만 더함(있는 값은 그대로)
        auto false(「체험 자동 알림」 · 기본 꺼짐) · tpl { sf 학생 첫 제출 · sd 학생 완주 · pf 학부모 첫 제출 · pd 학부모 완주 } 알림톡 템플릿 코드
        코드가 있으면 알림톡 · 비어 있으면 링크 든 문자(LMS) · join_url(정규반 링크)은 그대로 한 곳
   ② 받는 번호 — 학생 = 앱 명단 phone(없으면 코치룸 학생 번호) · 학부모 = 앱 명단 guardianPhone(없으면 코치룸 학부모 번호)
        앱 명단을 받을 때(app_roster_link) 연결된 학생 줄에 앱 번호를 저장(student_links.app_phone · app_parent)
   ③ 발송 예약 — 앱 기록이 바뀌면(app_records 트리거) 체험 학생만 셈
        첫 제출(체험 기간 칸 중 1일 이상 냄) · 체험 완주(체험 기간 칸을 모두 냄) · 학생 · 학부모 한 줄씩
        같은 학생 · 같은 종류 · 같은 받는 사람은 평생 한 번(trial_notify 고유 색인) · 같은 순간 둘 다면 완주만
        스위치가 꺼져 있으면 「꺼짐」 기록만(나중에 켜도 그 줄은 보내지 않음 — 지난 알림이 한꺼번에 나가지 않게)
        밤 22시 ~ 아침 8시에 생긴 줄은 다음 아침 9시에 · 24시간 넘게 못 보낸 줄은 건너뜀
   ④ 예약 trial-notify — 10분마다 3분째(동기화 0 · 5분 · pdf-cover 1 · 4 · 6 · 9분 · achieve 8분과 안 겹침)
        보낼 줄이 있고 스위치가 켜져 있을 때만 함수 kakao-send { kind: "trial", action: "auto" } 를 부름(헤더 x-cron-key)
        보내기 직전 서버에서 다시 확인: 지금도 체험 학생 · 번호 · 링크 코드 · 아침 8시 ~ 밤 10시 — 온라인 반 발송 꺼짐과 상관없이 이 알림만
   ⑤ 코치룸 🧪 체험반 — 스위치 · 템플릿 코드(원장) · [시험 발송](원장 시험 번호 · 실제 양식) · 최근 발송 기록
   ⑥ 실제 사례 — 원장이 학생 하나를 고르면(학부모 동의 체크 필수) 그 순간의 정밀 분석을 고정 사본으로
        학부모 화면 기준(학생 메시지는 모두 뺌) · 학생 이름만 가림(「박○○」 · 「○○아」 — 이름 · 제목 · 피드백 글 · 공유 카드)
        별도 주소 /case/?k=사본코드(학생 개인 링크 코드 없음) · 사진은 함수 sub-view { action: "case" } 로 사본에 든 사진만
        해제 · 다시 만들기 · 체험 레포트 「정규반에서 열리는 것」에 [실제 사례 보기](사본이 없으면 견본 그대로)
   ============================================================ */

do $$ begin
  if to_regprocedure('public._hub_trial(uuid, date)') is null then
    raise exception 'migration-217 을 먼저 실행해 주세요';
  end if;
end $$;

/* ---------- ① 설정 칸 ---------- */
insert into public.app_settings (key, value)
values ('trial', jsonb_build_object('join_url', 'https://jhkoreanlab.co.kr'))
on conflict (key) do nothing;
update public.app_settings
   set value = jsonb_build_object('auto', false, 'tpl', jsonb_build_object('sf', '', 'sd', '', 'pf', '', 'pd', '')) || value
 where key = 'trial' and not (value ? 'auto' and value ? 'tpl');

create or replace function public._trial_cfg()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.app_settings where key = 'trial'), '{}'::jsonb);
$$;
revoke all on function public._trial_cfg() from public, anon, authenticated;

/* ---------- ② 앱 명단 번호 ---------- */
alter table public.student_links add column if not exists app_phone text not null default '';
alter table public.student_links add column if not exists app_parent text not null default '';
alter table public.student_links add column if not exists app_phone_at timestamptz;

do $$
declare src text; fix text;
begin
  select pg_get_functiondef('public.app_roster_link(bigint, jsonb)'::regprocedure) into src;
  if position('app_parent' in src) > 0 then return; end if;                     /* 이미 고침 */
  fix := replace(src,
    'if p_app_class is null then return jsonb_build_object(''ok'', false); end if;',
    $f$if p_app_class is null then return jsonb_build_object('ok', false); end if;
  /* 20261225i(migration-218) — 이미 연결된 학생은 앱 명단의 학생 번호 · 학부모 번호(guardianPhone)를 저장(체험 알림 받는 번호) */
  update public.student_links l set app_phone = x.ph, app_parent = x.pa, app_phone_at = now()
    from (select (r ->> 'uid')::bigint u, public._digits(r ->> 'phone') ph, public._digits(r ->> 'parent') pa
            from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) r
           where coalesce(r ->> 'uid', '') ~ '^\d{1,15}$') x
   where x.u > 0 and l.app_user_id = x.u and (l.app_phone is distinct from x.ph or l.app_parent is distinct from x.pa);$f$);
  if fix = src then raise exception 'app_roster_link 의 첫 줄을 찾지 못했습니다'; end if;
  execute fix;
end $$;

/* ---------- ③ 발송 기록 · 예약 ---------- */
create table if not exists public.trial_notify (
  id          bigserial primary key,
  student_id  uuid references public.students(id) on delete cascade,
  kind        text not null check (kind in ('first', 'done')),
  target      text not null check (target in ('student', 'parent')),
  status      text not null default 'wait' check (status in ('wait', 'sending', 'sent', 'fail', 'skip', 'off')),
  why         text not null default '',
  test        boolean not null default false,
  channel     text not null default '',
  tail        text not null default '',
  send_at     timestamptz not null default now(),
  taken_at    timestamptz,
  sent_at     timestamptz,
  message_id  text not null default '',
  error       text not null default '',
  created_at  timestamptz not null default now()
);
create unique index if not exists trial_notify_once on public.trial_notify (student_id, kind, target) where not test;
create index if not exists trial_notify_due on public.trial_notify (send_at) where status = 'wait';
alter table public.trial_notify enable row level security;
revoke all on table public.trial_notify from public, anon, authenticated;

/* 체험 기간 칸 — 화면 TrialView.daysOf · cells 와 같은 셈(평일 + 앱 달력에 과제가 있는 날 · 10칸까지 · 오늘까지 정시 · 늦게 낸 날) */
create or replace function public._trial_count(p_sid uuid, p_tr jsonb, p_day date)
returns table (n integer, total integer) language sql stable security definer set search_path = public as $$
  with cal as (
    select (v ->> 'date')::date d, coalesce(public._onum(v -> 'order'), 0) o, v ->> 'status' st
      from public.app_records r
      cross join lateral jsonb_array_elements(
             (case when jsonb_typeof(r.old -> 'calendar') = 'array' then r.old -> 'calendar' else '[]'::jsonb end) ||
             (case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end)) v
     where r.student_id = p_sid and jsonb_typeof(v) = 'object' and coalesce(v ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
  ), days as (
    select g::date d
      from generate_series((p_tr ->> 'from')::date, least((p_tr ->> 'to')::date, (p_tr ->> 'from')::date + 39), interval '1 day') g
     where extract(isodow from g) < 6 or exists (select 1 from cal c where c.d = g::date and c.o > 0)
     order by g limit 10
  )
  select (select count(*) from days x where x.d <= p_day and exists (select 1 from cal c where c.d = x.d and c.st in ('onTime', 'late')))::int,
         (select count(*) from days)::int;
$$;
revoke all on function public._trial_count(uuid, jsonb, date) from public, anon, authenticated;

/* 밤 22시 ~ 아침 8시 → 다음 아침 9시 */
create or replace function public._trial_send_at(p timestamptz)
returns timestamptz language sql immutable as $$
  select case when extract(hour from k) >= 22 then ((k::date + 1) + time '09:00') at time zone 'Asia/Seoul'
              when extract(hour from k) < 8 then (k::date + time '09:00') at time zone 'Asia/Seoul'
              else p end
    from (select p at time zone 'Asia/Seoul' k) x;
$$;

/* 메시지 글 — 정보성(신청 · 할인 · 마라톤 안내 · 신청 링크 없음) · 알림톡 템플릿 본문과 같은 글(docs/kakao-trial-template.md) */
create or replace function public._trial_msg(p_kind text, p_target text, p_name text, p_link text)
returns text language sql immutable as $$
  select '[마라톤국어] ' || p_name || case when p_target = 'parent' then ' 학생의 ' else ' 학습자님의 ' end ||
         case when p_kind = 'done'
              then '체험 완주 레포트가 도착했습니다. 체험 기간 과제를 모두 낸 기록으로 만든 완주증과 체험 요약을 확인해 보세요.'
              else '체험 레포트가 도착했습니다. 첫 과제 기록으로 만든 진단과 풀이 기록을 확인해 보세요.' end ||
         E'\n\n▶ 체험 레포트 보기\n' || p_link;
$$;

create or replace function public._trial_notify_mark(p_sid uuid, p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare d date := (p_now at time zone 'Asia/Seoul')::date; tr jsonb; c record; on_ boolean; at timestamptz; k text; t text; n int := 0;
begin
  tr := public._hub_trial(p_sid, d);
  if tr is null then return 0; end if;
  select * into c from public._trial_count(p_sid, tr, d);
  if coalesce(c.n, 0) < 1 then return 0; end if;
  on_ := coalesce((public._trial_cfg() ->> 'auto')::boolean, false);
  at := public._trial_send_at(p_now);
  foreach k in array case when c.total > 0 and c.n >= c.total then array['first', 'done'] else array['first'] end loop
    foreach t in array array['student', 'parent'] loop
      insert into public.trial_notify (student_id, kind, target, status, why, send_at)
      values (p_sid, k, t, case when on_ then 'wait' else 'off' end, case when on_ then '' else 'switch_off' end, at)
      on conflict (student_id, kind, target) where not test do nothing;
      if found then n := n + 1; end if;
    end loop;
  end loop;
  /* 첫 제출 알림이 아직 안 나갔는데 완주가 생기면 완주만 */
  if c.total > 0 and c.n >= c.total then
    update public.trial_notify set status = 'skip', why = 'done'
     where student_id = p_sid and kind = 'first' and not test and status = 'wait';
  end if;
  return n;
end;
$$;
revoke all on function public._trial_notify_mark(uuid, timestamptz) from public, anon, authenticated;

create or replace function public._trial_rec_trg()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.data is not distinct from old.data and new.old is not distinct from old.old then return new; end if;
  if not (coalesce(new.cls::text, '') ~ '체험' or coalesce((new.old -> 'classes')::text, '') ~ '체험') then return new; end if;
  perform public._trial_notify_mark(new.student_id);
  return new;
exception when others then return new;      /* 알림 예약이 앱 기록 저장을 막지 않게 */
end;
$$;
drop trigger if exists app_records_trial on public.app_records;
create trigger app_records_trial after insert or update on public.app_records for each row execute function public._trial_rec_trg();

/* 받는 번호 · 링크 코드 */
create or replace function public._trial_to(p_sid uuid, p_target text)
returns text language sql stable security definer set search_path = public as $$
  select case when p_target = 'parent'
              then coalesce(nullif(public._digits(l.app_parent), ''), public._digits(s.parent_phone))
              else coalesce(nullif(public._digits(l.app_phone), ''), public._digits(s.student_phone)) end
    from public.students s left join public.student_links l on l.student_id = s.id where s.id = p_sid;
$$;
revoke all on function public._trial_to(uuid, text) from public, anon, authenticated;

/* 보낼 줄 하나 — 글 · 템플릿 · 변수(학생 링크 / 학부모 링크 → 체험 레포트 탭 · 알림톡과 같은 /me/?c=코드&v=trial) */
create or replace function public._trial_row(p_id bigint, p_sid uuid, p_kind text, p_target text, p_to text, p_site text, p_test boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; code text; tpl text; link text; nm text;
begin
  select st.name, l.student_code, l.hub_code into s from public.students st left join public.student_links l on l.student_id = st.id where st.id = p_sid;
  if p_sid is null or not found then
    nm := '체험학생'; link := p_site || '/me/';
  else
    if p_target = 'student' and coalesce(s.student_code, '') = '' then
      update public.student_links set student_code = replace(gen_random_uuid()::text, '-', ''), student_issued_at = now() where student_id = p_sid and student_code is null;
      select l.student_code into code from public.student_links l where l.student_id = p_sid;
    else
      code := case when p_target = 'parent' then s.hub_code else s.student_code end;
    end if;
    if coalesce(code, '') !~ '^[A-Za-z0-9]{20,64}$' then return null; end if;
    nm := coalesce(nullif(btrim(s.name), ''), '학생');
    link := p_site || '/me/?c=' || code || '&v=trial';
  end if;
  tpl := public._trial_cfg() -> 'tpl' ->> (case when p_target = 'parent' then 'p' else 's' end || case when p_kind = 'done' then 'd' else 'f' end);
  if coalesce(tpl, '') !~ '^[A-Za-z0-9_-]{4,80}$' then tpl := ''; end if;
  return jsonb_build_object('id', p_id, 'to', p_to, 'kind', p_kind, 'target', p_target, 'channel', case when tpl <> '' then 'kt' else 'sms' end, 'tpl', tpl,
                            'vars', jsonb_build_object('#{이름}', nm, '#{링크}', link), 'text', public._trial_msg(p_kind, p_target, nm, link));
end;
$$;
revoke all on function public._trial_row(bigint, uuid, text, text, text, text, boolean) from public, anon, authenticated;

/* ④ 함수 kakao-send(예약 키 · service_role)가 부름 — 보낼 줄을 「보내는 중」으로 잡고 돌려줌 */
create or replace function public.trial_notify_due(p_site text, p_limit integer default 20, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare k timestamp := p_now at time zone 'Asia/Seoul'; d date := k::date; r record; tov text; sto text; row_ jsonb; out jsonb := '[]'::jsonb;
begin
  if not coalesce((public._trial_cfg() ->> 'auto')::boolean, false) then return jsonb_build_object('ok', true, 'off', true, 'rows', out); end if;
  if extract(hour from k) < 8 or extract(hour from k) >= 22 then return jsonb_build_object('ok', true, 'night', true, 'rows', out); end if;
  update public.trial_notify set status = 'skip', why = 'old' where status = 'wait' and not test and send_at < p_now - interval '24 hours';
  update public.trial_notify set status = 'fail', why = 'stuck', error = '응답 없음' where status = 'sending' and taken_at < p_now - interval '15 minutes';
  for r in select n.* from public.trial_notify n where n.status = 'wait' and not n.test and n.send_at <= p_now
            order by n.send_at, n.id limit greatest(1, least(coalesce(p_limit, 20), 50)) for update skip locked loop
    if public._hub_trial(r.student_id, d) is null then
      update public.trial_notify set status = 'skip', why = 'notrial' where id = r.id; continue;
    end if;
    tov := public._trial_to(r.student_id, r.target);
    if not public._phone_ok(tov) then update public.trial_notify set status = 'skip', why = 'nophone' where id = r.id; continue; end if;
    if r.target = 'parent' then
      sto := public._trial_to(r.student_id, 'student');
      if sto = tov then update public.trial_notify set status = 'skip', why = 'same' where id = r.id; continue; end if;
    end if;
    row_ := public._trial_row(r.id, r.student_id, r.kind, r.target, tov, p_site);
    if row_ is null then update public.trial_notify set status = 'skip', why = 'nocode' where id = r.id; continue; end if;
    update public.trial_notify set status = 'sending', taken_at = p_now, channel = row_ ->> 'channel', tail = right(tov, 4) where id = r.id;
    out := out || jsonb_build_array(row_);
  end loop;
  return jsonb_build_object('ok', true, 'rows', out);
end;
$$;
revoke all on function public.trial_notify_due(text, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.trial_notify_due(text, integer, timestamptz) to service_role;

create or replace function public._trial_notify_put(p_results jsonb, p_test boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare x jsonb; n int := 0;
begin
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) loop
    update public.trial_notify
       set status = case when (x ->> 'ok')::boolean then 'sent' else 'fail' end,
           sent_at = case when (x ->> 'ok')::boolean then now() end,
           error = left(coalesce(x ->> 'error', ''), 200), message_id = left(coalesce(x ->> 'message_id', ''), 80)
     where id = (x ->> 'id')::bigint and test = p_test and status = 'sending';
    if found then n := n + 1; end if;
  end loop;
  return n;
end;
$$;
revoke all on function public._trial_notify_put(jsonb, boolean) from public, anon, authenticated;

create or replace function public.trial_notify_record(p_results jsonb)
returns integer language sql security definer set search_path = public as $$ select public._trial_notify_put(p_results, false); $$;
revoke all on function public.trial_notify_record(jsonb) from public, anon, authenticated;
grant execute on function public.trial_notify_record(jsonb) to service_role;

create or replace function public.trial_notify_cron(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare k timestamp := p_now at time zone 'Asia/Seoul';
begin
  if not coalesce((public._trial_cfg() ->> 'auto')::boolean, false) then return 0; end if;
  if extract(hour from k) < 8 or extract(hour from k) >= 22 then return 0; end if;
  if not exists (select 1 from public.trial_notify where status = 'wait' and not test and send_at <= p_now) then return 0; end if;
  perform net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/kakao-send',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := jsonb_build_object('kind', 'trial', 'action', 'auto'), timeout_milliseconds := 60000);
  return 1;
end;
$$;
revoke all on function public.trial_notify_cron(timestamptz) from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'trial-notify') then perform cron.unschedule('trial-notify'); end if;
end $$;
select cron.schedule('trial-notify', '3-59/10 * * * *', $job$ select public.trial_notify_cron(); $job$);

/* ---------- ⑤ 코치룸 🧪 체험반 — 스위치 · 템플릿 · 시험 발송 · 기록 ---------- */
create or replace function public.staff_trial_notify()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare cfg jsonb := public._trial_cfg();
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return jsonb_build_object('ok', true, 'owner', public._real_teacher(),
    'auto', coalesce((cfg ->> 'auto')::boolean, false),
    'tpl', coalesce(cfg -> 'tpl', '{}'::jsonb),
    'test_phone', exists (select 1 from public.kakao_test_phones k where k.email = lower(coalesce(auth.jwt() ->> 'email', '')) and public._phone_ok(k.phone)),
    'counts', (select jsonb_build_object('wait', count(*) filter (where status = 'wait'), 'sent', count(*) filter (where status = 'sent'),
                                         'fail', count(*) filter (where status = 'fail'), 'skip', count(*) filter (where status in ('skip', 'off')))
                 from public.trial_notify where not test),
    'log', coalesce((select jsonb_agg(x order by x ->> 'at' desc) from (
              select jsonb_build_object('id', n.id, 'at', coalesce(n.sent_at, n.taken_at, n.created_at), 'send_at', n.send_at, 'kind', n.kind, 'target', n.target,
                                        'status', n.status, 'why', n.why, 'test', n.test, 'channel', n.channel, 'tail', n.tail, 'error', n.error,
                                        'name', coalesce(s.name, '')) x
                from public.trial_notify n left join public.students s on s.id = n.student_id
               order by coalesce(n.sent_at, n.taken_at, n.created_at) desc limit 40) y), '[]'::jsonb),
    'case', (select jsonb_build_object('k', c.token, 'sid', c.student_id, 'name', c.name_mask, 'made_at', c.made_at, 'day', c.day) from public.trial_case c where c.id = 1));
end;
$$;
revoke all on function public.staff_trial_notify() from public;
grant execute on function public.staff_trial_notify() to authenticated;

create or replace function public.staff_trial_notify_set(p_auto boolean, p_tpl jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t jsonb := '{}'::jsonb; k text; v text;
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if p_tpl is not null then
    foreach k in array array['sf', 'sd', 'pf', 'pd'] loop
      v := btrim(coalesce(p_tpl ->> k, ''));
      if v <> '' and v !~ '^[A-Za-z0-9_-]{4,80}$' then return jsonb_build_object('ok', false, 'reason', 'tpl', 'key', k); end if;
      t := t || jsonb_build_object(k, v);
    end loop;
  end if;
  update public.app_settings
     set value = value || jsonb_build_object('auto', coalesce(p_auto, false)) || case when p_tpl is not null then jsonb_build_object('tpl', t) else '{}'::jsonb end
   where key = 'trial';
  return jsonb_build_object('ok', true, 'auto', coalesce(p_auto, false));
end;
$$;
revoke all on function public.staff_trial_notify_set(boolean, jsonb) from public, anon;
grant execute on function public.staff_trial_notify_set(boolean, jsonb) to authenticated;

/* [시험 발송] — 원장만 · 원장 시험 번호(kakao_test_phones)로 네 가지(학생 / 학부모 × 첫 제출 / 완주) · 실제 양식 그대로
   이름 · 링크는 가장 최근 체험 학생(없으면 「체험학생」 · 링크는 /me/) · 시험 줄은 test true 로 따로 기록(학생 평생 한 번과 상관없음) */
drop function if exists public.staff_trial_notify_test(text);
create or replace function public.staff_trial_notify_test(p_site text, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare ph text; sid uuid; k text; t text; nid bigint; row_ jsonb; out jsonb := '[]'::jsonb; kk timestamp := p_now at time zone 'Asia/Seoul';
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if extract(hour from kk) < 8 or extract(hour from kk) >= 22 then return jsonb_build_object('ok', false, 'reason', 'night'); end if;
  select k2.phone into ph from public.kakao_test_phones k2 where k2.email = lower(coalesce(auth.jwt() ->> 'email', ''));
  ph := public._digits(ph);
  if not public._phone_ok(ph) then return jsonb_build_object('ok', false, 'reason', 'nophone'); end if;
  select (x ->> 'id')::uuid into sid from jsonb_array_elements(coalesce(public.staff_trial_list(), '[]'::jsonb)) x
   where coalesce((x ->> 'done')::int, 0) > 0 limit 1;
  foreach k in array array['first', 'done'] loop
    foreach t in array array['student', 'parent'] loop
      insert into public.trial_notify (student_id, kind, target, status, test, taken_at, tail) values (sid, k, t, 'sending', true, now(), right(ph, 4)) returning id into nid;
      row_ := coalesce(public._trial_row(nid, sid, k, t, ph, p_site, true), public._trial_row(nid, null, k, t, ph, p_site, true));
      update public.trial_notify set channel = row_ ->> 'channel' where id = nid;
      out := out || jsonb_build_array(row_);
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'rows', out);
end;
$$;
revoke all on function public.staff_trial_notify_test(text, timestamptz) from public, anon;
grant execute on function public.staff_trial_notify_test(text, timestamptz) to authenticated;

create or replace function public.staff_trial_notify_record(p_results jsonb)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not public._real_teacher() then return 0; end if;
  return public._trial_notify_put(p_results, true);
end;
$$;
revoke all on function public.staff_trial_notify_record(jsonb) from public, anon;
grant execute on function public.staff_trial_notify_record(jsonb) to authenticated;

/* ---------- ⑥ 실제 사례 — 고정 사본 ---------- */
create table if not exists public.trial_case (
  id          integer primary key default 1 check (id = 1),
  token       text not null unique,
  student_id  uuid not null references public.students(id) on delete cascade,
  name_mask   text not null default '',
  day         date not null,
  snap        jsonb not null,
  ids         bigint[] not null default '{}',
  consent_by  text not null default '',
  made_at     timestamptz not null default now()
);
alter table public.trial_case enable row level security;
revoke all on table public.trial_case from public, anon, authenticated;

/* 이름 가림 — 「박민수」 → 「박○○」 · 이름(「민수」) → 「○○」(「민수아」 → 「○○아」) · 외자 이름은 성 붙은 이름 · 「수야 · 수아」만 */
create or replace function public._mask_name(p text)
returns text language sql immutable as $$
  select case when char_length(btrim(coalesce(p, ''))) <= 1 then '○'
              else left(btrim(p), 1) || repeat('○', char_length(btrim(p)) - 1) end;
$$;
create or replace function public._case_mask(p_text text, p_name text)
returns text language plpgsql immutable as $$
declare full_ text := btrim(coalesce(p_name, '')); given text; t text := coalesce(p_text, '');
begin
  if full_ = '' then return t; end if;
  t := replace(t, full_, public._mask_name(full_));
  given := substr(full_, 2);
  if char_length(given) >= 2 then t := replace(t, given, repeat('○', char_length(given)));
  elsif char_length(given) = 1 then
    t := regexp_replace(t, given || '(아|야)(?=[\s,.!?~^]|$)', '○\1', 'g');
  end if;
  return t;
end;
$$;

/* 학생 메시지(제출 때 쓴 글) 빼기 — 기록마다 msg 를 지움(학부모 화면 기준 · 질문 번호 요약은 그대로) */
create or replace function public._case_nomsg(p jsonb)
returns jsonb language sql immutable as $$
  select case when jsonb_typeof(p) = 'object' and jsonb_typeof(p -> 'history') = 'array'
              then jsonb_set(p, '{history}', (select coalesce(jsonb_agg(case when jsonb_typeof(h) = 'object' then h - 'msg' else h end order by n), '[]'::jsonb)
                                                from jsonb_array_elements(p -> 'history') with ordinality e(h, n)))
              else p end;
$$;

create or replace function public.staff_case_make(p_student uuid, p_consent boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; code text; ar jsonb; d date := (now() at time zone 'Asia/Seoul')::date; y int := extract(year from (now() at time zone 'Asia/Seoul'))::int;
        snap jsonb; txt text; ids bigint[]; tok text; given text;
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if p_consent is not true then return jsonb_build_object('ok', false, 'reason', 'consent'); end if;
  select st.id, st.name, st.archived, l.hub_code into s from public.students st left join public.student_links l on l.student_id = st.id where st.id = p_student;
  if not found or s.archived then return jsonb_build_object('ok', false, 'reason', 'student'); end if;
  code := s.hub_code;
  if coalesce(code, '') !~ '^[A-Za-z0-9]{20,64}$' then return jsonb_build_object('ok', false, 'reason', 'nocode'); end if;
  ar := public.hub_app_record(code);
  if ar is null or not coalesce((ar ->> 'ok')::boolean, false) then return jsonb_build_object('ok', false, 'reason', 'nodata'); end if;
  snap := jsonb_build_object(
    'data', public._case_nomsg(ar -> 'data'),
    'old', public._case_nomsg(ar -> 'old'),
    'at', ar -> 'at',
    'fix', (select public.hub_hw_fix(code)),
    'photos', (select public.hub_deep_photos(code, y)),
    'peer', (select public.hub_deep_peer(code, y)),
    'more', (select public.hub_deep_more(code, y)));
  /* 이름 가림 — 사본 전체 글(제목 · 피드백 · 장면 설명 · 카드) */
  txt := public._case_mask(snap::text, s.name);
  given := substr(btrim(s.name), 2);
  if position(btrim(s.name) in txt) > 0 or (char_length(given) >= 2 and position(given in txt) > 0) then
    return jsonb_build_object('ok', false, 'reason', 'mask');
  end if;
  snap := txt::jsonb;
  select coalesce(array_agg(distinct (f ->> 'id')::bigint), '{}') into ids
    from jsonb_array_elements(case when jsonb_typeof(snap -> 'photos' -> 'files') = 'array' then snap -> 'photos' -> 'files' else '[]'::jsonb end) f
   where coalesce(f ->> 'id', '') ~ '^\d{1,18}$';
  tok := coalesce((select token from public.trial_case where id = 1), replace(gen_random_uuid()::text, '-', '') || substr(md5(random()::text), 1, 8));
  insert into public.trial_case (id, token, student_id, name_mask, day, snap, ids, consent_by, made_at)
  values (1, tok, s.id, public._mask_name(s.name), d, snap, ids, lower(coalesce(auth.jwt() ->> 'email', '')), now())
  on conflict (id) do update set student_id = excluded.student_id, name_mask = excluded.name_mask, day = excluded.day, snap = excluded.snap,
                                 ids = excluded.ids, consent_by = excluded.consent_by, made_at = excluded.made_at;
  return jsonb_build_object('ok', true, 'k', tok, 'name', public._mask_name(s.name), 'photos', coalesce(array_length(ids, 1), 0));
end;
$$;
revoke all on function public.staff_case_make(uuid, boolean) from public, anon;
grant execute on function public.staff_case_make(uuid, boolean) to authenticated;

create or replace function public.staff_case_clear()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  delete from public.trial_case where id = 1;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.staff_case_clear() from public, anon;
grant execute on function public.staff_case_clear() to authenticated;

/* 사본 보기 — 주소의 사본코드로만(학생 링크 코드 · 학생 id 없음) */
create or replace function public.case_view(p_k text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('ok', true, 'name', c.name_mask, 'day', c.day, 'snap', c.snap)
                     from public.trial_case c where c.id = 1 and c.token = p_k and coalesce(p_k, '') ~ '^[a-f0-9]{40}$'),
                  jsonb_build_object('ok', false));
$$;
revoke all on function public.case_view(text) from public;
grant execute on function public.case_view(text) to anon, authenticated;

/* 사진 주소(함수 sub-view { action: "case" } 가 서명) — 사본에 든 사진 id 만 */
create or replace function public.case_rows(p_k text, p_ids bigint[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c record; code text;
begin
  select * into c from public.trial_case where id = 1 and token = p_k;
  if not found or coalesce(p_k, '') !~ '^[a-f0-9]{40}$' then return null; end if;
  select hub_code into code from public.student_links where student_id = c.student_id;
  if coalesce(code, '') = '' then return null; end if;
  return public.hub_deep_rows(code, array(select x from unnest(p_ids[1:40]) x where x = any(c.ids)));
end;
$$;
revoke all on function public.case_rows(text, bigint[]) from public, anon, authenticated;
grant execute on function public.case_rows(text, bigint[]) to service_role;

/* 체험 레포트에 사례 링크 · 신청 버튼 문구(설정 apply_label · 없으면 화면이 「n월 마라톤 신청하기」) — 217 의 두 함수에 칸만 더함 */
create or replace function public._trial_info(p_sid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t jsonb; cfg jsonb := public._trial_cfg();
begin
  t := public._hub_trial(p_sid, (now() at time zone 'Asia/Seoul')::date);
  if t is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'trial', t,
    'url', case when coalesce(cfg ->> 'join_url', '') ~ '^https?://' then cfg ->> 'join_url' else 'https://jhkoreanlab.co.kr' end,
    'label', coalesce(cfg ->> 'join_label', ''), 'apply', coalesce(cfg ->> 'apply_label', ''),
    'peer', public._trial_peer(p_sid),
    'case', (select c.token from public.trial_case c where c.id = 1));
end;
$$;
revoke all on function public._trial_info(uuid) from public, anon, authenticated;

create or replace function public.hub_trial(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  return public._trial_info(s.id);
end;
$$;
revoke all on function public.hub_trial(text) from public;
grant execute on function public.hub_trial(text) to anon, authenticated;

create or replace function public.staff_trial(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return public._trial_info(p_student);
end;
$$;
revoke all on function public.staff_trial(uuid) from public;
grant execute on function public.staff_trial(uuid) to authenticated;

/* 사례로 고를 학생 — 직원 · 관리 대상 반을 들은 학생(이름은 코치룸 화면에만) */
create or replace function public.staff_case_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'class', s.class_name) order by s.class_name, s.name)
                     from public.students s join public.app_records r on r.student_id = s.id
                     join public.student_links l on l.student_id = s.id
                    where not s.archived and coalesce(l.hub_code, '') <> '' and r.data is not null
                      and public._hub_view(s.id, (now() at time zone 'Asia/Seoul')::date) <> 'trial'), '[]'::jsonb);
end;
$$;
revoke all on function public.staff_case_list() from public;
grant execute on function public.staff_case_list() to authenticated;

/* ---------- 확인 ---------- */
select 1 as no, '설정 칸 — 자동 알림 꺼짐 · 템플릿 칸 넷' as what,
       (public._trial_cfg() ? 'auto') and (public._trial_cfg() -> 'tpl') ?& array['sf', 'sd', 'pf', 'pd'] as ok
union all select 2, '밤 22시 ~ 아침 8시 → 아침 9시',
       public._trial_send_at(timestamptz '2026-12-25 23:10+09') = timestamptz '2026-12-26 09:00+09'
       and public._trial_send_at(timestamptz '2026-12-26 06:00+09') = timestamptz '2026-12-26 09:00+09'
       and public._trial_send_at(timestamptz '2026-12-26 14:00+09') = timestamptz '2026-12-26 14:00+09'
union all select 3, '이름 가림 — 박○○ · ○○아',
       public._case_mask('박민수 학생 · 민수아 잘했어', '박민수') = '박○○ 학생 · ○○아 잘했어' and public._mask_name('김하늘') = '김○○'
union all select 4, '예약 trial-notify · 트리거 · 앱 명단 번호',
       exists (select 1 from cron.job where jobname = 'trial-notify') and exists (select 1 from pg_trigger where tgname = 'app_records_trial')
       and position('app_parent' in pg_get_functiondef('public.app_roster_link(bigint, jsonb)'::regprocedure)) > 0
union all select 5, '손님 — 사본 보기만 · 발송 · 사본 만들기 못 부름',
       has_function_privilege('anon', 'public.case_view(text)', 'execute') and not has_function_privilege('anon', 'public.trial_notify_due(text, integer, timestamptz)', 'execute')
       and not has_function_privilege('anon', 'public.staff_case_make(uuid, boolean)', 'execute') and not has_function_privilege('anon', 'public.case_rows(text, bigint[])', 'execute');
