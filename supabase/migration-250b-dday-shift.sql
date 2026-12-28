-- ============================================================
--  migration-250b — D-day 문자 「내 문장」 반마다 과제집 날짜 밀기 (classes.dday_shift · 20261229a · 249 다음)
--
--  실행: Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄이 모두 true 면 된다.
--  함수 배포 없음 — 발송은 note-remind 가 부르는 dday_prepare(DB)가 문장을 고르므로 note-remind 는 다시 배포하지 않아도 된다.
--
--  왜 — 「내 문장」(dday_mine · on_date)은 과제집 앞장 「1일 1문장의 힘」을 평일 날짜별로 넣어 둔 것.
--       토 · 일 수업 반은 월요일이 과제 1일차, 대전 온율(월요일 수업)은 화요일이 1일차 → 대전은 다른 반이 전날 받은 문장을 받아야 함
--  1. classes.dday_shift (정수 0 ~ 7 · 기본 0) — 이 칸이 처음 생길 때 한 번만 대전 온율 = 1 (다시 실행해도 코치룸에서 바꾼 값은 그대로)
--  2. 그날 문장 — 학생 반의 shift 가 n 이면 「내 문장」 날짜는 오늘 − n일 (그 날짜에 내 문장이 없으면 지금처럼 명언 목록)
--     D-n 지정 문장(on_n) · D-day 계산(오늘 기준) · 발송 시각 · 하루 한 번 · 학생마다 한 번 · 받는 사람 규칙은 그대로
--     예: 12/29(화) 대전 = 12/28 문장 · 1/2(토) 대전 = 1/1 문장 · 1/4(월) 대전 = 1/3(일) 내 문장 없음 → 명언 · 1/5(화) 대전 = 1/4 문장
--  3. 미리보기(dday_preview) — 같은 날 문장이 반마다 다를 수 있어 문장이 같은 반끼리 묶어 보임 (groups[].classes · mine_day · shift)
--     보낸 기록(dday_status.days[].groups) — 그날 반 묶음마다 보낸 수 · 쓴 문장 (dday_log.shift · dday_log.line 에 남김)
--  4. 코치룸 — dday_shift_set(반, n) · dday_status.class_counts[].shift
--  되돌리기: 화면은 git revert. DB 는 모든 반 dday_shift = 0 으로 두면 예전과 같다
--  학생 이름 · 번호 없음 · 문자를 보내지 않음
-- ============================================================

/* ---------- 1. 칸 ---------- */
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'classes' and column_name = 'dday_shift') then
    alter table public.classes add column dday_shift int not null default 0;
    update public.classes set dday_shift = 1 where name = '대전 온율';          /* 처음 한 번 — 월요일 수업 · 화요일 과제 1일차 */
  end if;
end $$;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'classes_dday_shift_rng') then
    alter table public.classes add constraint classes_dday_shift_rng check (dday_shift between 0 and 7);
  end if;
end $$;
alter table public.dday_log add column if not exists shift int;
alter table public.dday_log add column if not exists line text not null default '';


/* ---------- 2. 그날 문장 ---------- */
/* 반의 과제집 날짜 밀기 (없는 반 · 빈 반 = 0) */
create or replace function public._dday_shift(p_class text)
returns int language sql stable security definer set search_path = public as $$
  select coalesce((select c.dday_shift from public.classes c where c.name = btrim(coalesce(p_class, '')) limit 1), 0);
$$;

/* 그날 학생 하나의 글 — 094 그대로 + 「내 문장」 날짜만 p_day − shift (D-day · D-n 은 오늘 기준)
   { dday, dday_id, day, short, n, mine, mine_day, shift, line, text } (D-day 가 없으면 null) */
create or replace function public._dday_one(p_day date, p_name text, p_grade text, p_tpl text, p_quote text, p_shift int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d public.dday_list; n int; mine text; sh text; k int := greatest(0, least(coalesce(p_shift, 0), 7));
begin
  select * into d from public._dday_for(p_grade, p_day);
  if d.id is null then return null; end if;
  n := d.day - p_day;
  sh := coalesce(nullif(btrim(d.short), ''), d.name);
  mine := public._dday_mine(p_day - k, n);
  return jsonb_build_object('dday', d.name, 'dday_id', d.id, 'day', d.day, 'short', sh, 'n', n, 'mine', mine is not null,
                            'mine_day', case when mine is not null then p_day - k end, 'shift', k, 'line', coalesce(mine, p_quote, ''),
                            'text', public._dday_text(p_tpl, p_name, sh, n, coalesce(mine, p_quote)));
end;
$$;
/* 예전 모양(밀기 없음) — 다른 곳에서 부르면 0 */
create or replace function public._dday_one(p_day date, p_name text, p_grade text, p_tpl text, p_quote text)
returns jsonb language sql stable security definer set search_path = public as $$
  select public._dday_one(p_day, p_name, p_grade, p_tpl, p_quote, 0);
$$;


/* ---------- 3. 미리보기 — 문장이 같은 반끼리 묶음 ---------- */
create or replace function public.dday_preview(p_days int default 7)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.dday_cfg; d0 date := public._dday_kst(now()); d date; q public.dday_quotes; t record; one jsonb;
  out jsonb := '[]'::jsonb; groups jsonb; k text; nph int; nod int; cl jsonb;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  select * into c from public.dday_cfg where id = 1;
  for i in 0 .. greatest(0, least(coalesce(p_days, 7), 14)) - 1 loop
    d := d0 + i;
    q := public._dday_plan(d);
    groups := '{}'::jsonb; nph := 0; nod := 0;
    for t in select * from public._dday_targets() loop
      one := public._dday_one(d, t.name, t.grade, c.tpl, q.body, public._dday_shift(t.class_name));
      if one is null then nod := nod + 1; continue; end if;
      if not public._phone_ok(t.phone) then nph := nph + 1; continue; end if;
      /* 같은 D-day · 같은 D-n · 같은 문장이면 한 묶음 (이름 칸이 있으면 글은 첫 학생 것 — 094 와 같음) */
      k := (one ->> 'dday_id') || '|' || (one ->> 'n') || '|' || md5(one ->> 'line') || '|' || case when position('{학생이름}' in c.tpl) > 0 then '' else 'x' end;
      if groups ? k then
        cl := groups -> k -> 'classes';
        if not cl ? t.class_name then cl := cl || to_jsonb(t.class_name); end if;
        groups := jsonb_set(jsonb_set(groups, array[k, 'count'], to_jsonb((groups -> k ->> 'count')::int + 1)), array[k, 'classes'], cl);
      else
        groups := groups || jsonb_build_object(k, jsonb_build_object('dday', one ->> 'dday', 'short', one ->> 'short', 'n', (one ->> 'n')::int, 'mine', (one ->> 'mine')::boolean,
          'mine_day', one -> 'mine_day', 'shift', (one ->> 'shift')::int, 'classes', jsonb_build_array(t.class_name),
          'text', one ->> 'text', 'bytes', public._sms_bytes(one ->> 'text'), 'kind', case when public._sms_bytes(one ->> 'text') > 90 then 'LMS' else 'SMS' end, 'count', 1));
      end if;
    end loop;
    out := out || jsonb_build_object('day', d, 'quote', q.body, 'quote_id', q.id, 'field', q.field, 'author', q.author,
      'groups', coalesce((select jsonb_agg(v order by (v ->> 'n')::int, (v ->> 'shift')::int, v ->> 'text') from jsonb_each(groups) e(kk, v)), '[]'::jsonb), 'nophone', nph, 'nodday', nod);
  end loop;
  return jsonb_build_object('ok', true, 'days', out, 'paused', c.paused, 'send_time', to_char(c.send_time, 'HH24:MI'));
end;
$$;
revoke all on function public.dday_preview(int) from public, anon;
grant execute on function public.dday_preview(int) to authenticated;


/* ---------- 4. 발송 — 094 그대로 + 반의 밀기 · 기록에 shift · 쓴 문장 ---------- */
create or replace function public.dday_prepare(p_now timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.dday_cfg; due jsonb := public.dday_due(p_now); d date; q public.dday_quotes; t record; one jsonb;
  b uuid; lid uuid; rows jsonb := '[]'::jsonb; nph int := 0; nod int := 0; txt text;
begin
  if not coalesce((due ->> 'due')::boolean, false) then return jsonb_build_object('ok', true, 'rows', rows, 'reason', due ->> 'reason'); end if;
  d := (due ->> 'day')::date;
  insert into public.dday_runs (day) values (d) on conflict (day) do nothing;
  if not found then return jsonb_build_object('ok', true, 'rows', rows, 'reason', 'done'); end if;
  select * into c from public.dday_cfg where id = 1;
  q := public._dday_plan(d);
  for t in select * from public._dday_targets() loop
    one := public._dday_one(d, t.name, t.grade, c.tpl, q.body, public._dday_shift(t.class_name));
    if one is null then nod := nod + 1; continue; end if;
    if not public._phone_ok(t.phone) then nph := nph + 1; continue; end if;
    txt := one ->> 'text';
    if position('{' in txt) > 0 and txt ~ '\{[^{}]{1,20}\}' then nod := nod + 1; continue; end if;      /* 바뀌지 않은 칸 — 보내지 않음 */
    insert into public.dday_log (day, student_id, shift, line) values (d, t.id, (one ->> 'shift')::int, left(one ->> 'line', 200)) on conflict do nothing;
    if not found then continue; end if;
    if b is null then
      b := gen_random_uuid();
      insert into public.sms_batches (id, label, purpose, body, created_by) values (b, 'D-day 문자', 'dday', c.tpl, '자동');
    end if;
    lid := gen_random_uuid();
    insert into public.sms_log (id, batch_id, student_id, target, name, class_name, phone_last4, kind, body_head, created_by)
    values (lid, b, t.id, 'student', t.name, t.class_name, right(t.phone, 4), case when public._sms_bytes(txt) > 90 then 'LMS' else 'SMS' end, left(txt, 60), '자동');
    update public.dday_log set log_id = lid where day = d and student_id = t.id;
    rows := rows || jsonb_build_object('log_id', lid, 'to', t.phone, 'text', txt, 'kind', case when public._sms_bytes(txt) > 90 then 'LMS' else 'SMS' end, 'name', t.name, 'class', t.class_name);
  end loop;
  update public.dday_runs set nophone = nph, nodday = nod where day = d;
  return jsonb_build_object('ok', true, 'day', d, 'from', c.sender, 'rows', rows, 'nophone', nph, 'nodday', nod);
end;
$$;

/* [시험 발송] — 094 그대로 (첫 대상 학생의 반 밀기로) */
create or replace function public.dday_test_prepare()
returns jsonb language plpgsql security definer set search_path = public as $$
declare me text := lower(coalesce(auth.jwt() ->> 'email', '')); c public.dday_cfg; d0 date := public._dday_kst(now());
  ph text; q public.dday_quotes; t record; one jsonb; b uuid := gen_random_uuid(); lid uuid := gen_random_uuid();
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  select * into c from public.dday_cfg where id = 1;
  select regexp_replace(phone, '\D', '', 'g') into ph from public.kakao_test_phones where lower(email) = me;
  if not public._phone_ok(ph) then return jsonb_build_object('ok', false, 'reason', 'nophone', 'message', '내 번호를 먼저 넣어 주세요.'); end if;
  if c.sender = '' then return jsonb_build_object('ok', false, 'reason', 'nosender', 'message', 'D-day 문자 발신번호를 먼저 넣어 주세요.'); end if;
  if c.sender_state = 'unregistered' then return jsonb_build_object('ok', false, 'reason', 'unregistered', 'message', '솔라피에 등록되지 않은 발신번호예요 · 등록 후 보낼 수 있어요'); end if;
  q := public._dday_plan(d0);
  for t in select * from public._dday_targets() loop
    one := public._dday_one(d0, t.name, t.grade, c.tpl, q.body, public._dday_shift(t.class_name));
    exit when one is not null;
  end loop;
  if one is null then return jsonb_build_object('ok', false, 'reason', 'nodday', 'message', '오늘 보낼 D-day 가 없어요.'); end if;
  insert into public.sms_batches (id, label, purpose, body, test, created_by) values (b, 'D-day 문자', 'dday', c.tpl, true, me);
  insert into public.sms_log (id, batch_id, student_id, target, name, class_name, test, phone_last4, kind, body_head, created_by)
  values (lid, b, null, 'test', '시험', '', true, right(ph, 4), case when public._sms_bytes(one ->> 'text') > 90 then 'LMS' else 'SMS' end, left(one ->> 'text', 60), me);
  return jsonb_build_object('ok', true, 'from', c.sender, 'rows', jsonb_build_array(jsonb_build_object('log_id', lid, 'to', ph, 'text', one ->> 'text',
    'kind', case when public._sms_bytes(one ->> 'text') > 90 then 'LMS' else 'SMS' end, 'name', '시험')));
end;
$$;
revoke all on function public.dday_test_prepare() from public, anon;
grant execute on function public.dday_test_prepare() to authenticated;


/* ---------- 5. 코치룸 — 반마다 밀기 정하기 · 상태 ---------- */
create or replace function public.dday_shift_set(p_class text, p_shift int)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  if p_shift is null or p_shift < 0 or p_shift > 2 then return jsonb_build_object('ok', false, 'reason', 'range', 'message', '과제집 날짜는 +0 ~ +2일 중에서 골라 주세요.'); end if;
  update public.classes set dday_shift = p_shift where name = btrim(coalesce(p_class, ''));
  if not found then return jsonb_build_object('ok', false, 'reason', 'class', 'message', '반을 찾을 수 없어요.'); end if;
  return jsonb_build_object('ok', true, 'class', btrim(p_class), 'shift', p_shift);
end;
$$;
revoke all on function public.dday_shift_set(text, int) from public, anon;
grant execute on function public.dday_shift_set(text, int) to authenticated;

/* 상태 — 237 그대로 + class_counts[].shift · days[].groups (반 묶음마다 보낸 수 · 쓴 문장) */
create or replace function public.dday_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.dday_cfg; d0 date := public._dday_kst(now());
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  select * into c from public.dday_cfg where id = 1;
  return jsonb_build_object('ok', true,
    'cfg', jsonb_build_object('send_time', to_char(c.send_time, 'HH24:MI'), 'tpl', c.tpl, 'paused', c.paused, 'sender', c.sender,
                              'sender_state', c.sender_state, 'sender_checked', c.sender_checked, 'classes_off', to_jsonb(c.classes_off),
                              'classes_on', to_jsonb(c.classes_on), 'students_off', to_jsonb(c.students_off), 'cycle', c.cycle),
    'today', d0,
    'today_run', (select to_jsonb(r) from public.dday_runs r where r.day = d0),
    'today_sent', (select count(*) from public.dday_log g where g.day = d0 and g.ok),
    'today_failed', (select count(*) from public.dday_log g where g.day = d0 and g.ok is false),
    'days', coalesce((select jsonb_agg(x order by x.day desc) from (
        select g.day, count(*) filter (where g.ok) sent, count(*) filter (where g.ok is false) failed,
               coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'error', g.error)) filter (where g.ok is false), '[]'::jsonb) fails,
               (select coalesce(jsonb_agg(jsonb_build_object('shift', y.shift, 'line', y.line, 'classes', y.cls, 'sent', y.sent, 'failed', y.failed) order by y.shift nulls first, y.line), '[]'::jsonb)
                  from (select g2.shift, g2.line, count(*) filter (where g2.ok) sent, count(*) filter (where g2.ok is false) failed,
                               jsonb_agg(distinct coalesce(s2.class_name, '')) cls
                          from public.dday_log g2 left join public.students s2 on s2.id = g2.student_id
                         where g2.day = g.day group by g2.shift, g2.line) y) groups
          from public.dday_log g left join public.students s on s.id = g.student_id
         where g.day >= d0 - 30 group by g.day) x), '[]'::jsonb),
    'nophone', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'class', t.class_name)) from public._dday_targets() t where not public._phone_ok(t.phone)), '[]'::jsonb),
    'class_counts', coalesce((select jsonb_agg(jsonb_build_object('class', k.cn, 'all', k.n_all, 'recv', k.n_recv, 'shift', public._dday_shift(k.cn)) order by k.cn) from (
        select btrim(s.class_name) cn, count(*) n_all,
               count(*) filter (where not (s.id = any(c.students_off)) and public._phone_ok(regexp_replace(coalesce(s.student_phone, ''), '\D', '', 'g'))) n_recv
          from public.students s
         where not s.archived and btrim(coalesce(s.name, '')) <> '' and btrim(coalesce(s.class_name, '')) <> ''
         group by btrim(s.class_name)) k), '[]'::jsonb),
    'quotes', jsonb_build_object('all', (select count(*) from public.dday_quotes), 'on', (select count(*) from public.dday_quotes where on_),
                                 'left', (select count(*) from public.dday_quotes where on_ and used_cycle < c.cycle)));
end;
$$;
revoke all on function public.dday_status() from public, anon;
grant execute on function public.dday_status() to authenticated;

do $$
declare f text;
begin
  foreach f in array array['public.dday_prepare(timestamptz)', 'public._dday_one(date, text, text, text, text)', 'public._dday_one(date, text, text, text, text, integer)', 'public._dday_shift(text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;


/* ---------- 확인 — ok 가 모두 true ---------- */
select 1 as n, '칸 classes.dday_shift 있음' as what,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'classes' and column_name = 'dday_shift') as ok
union all select 2, '대전 온율 = +' || public._dday_shift('대전 온율') || '일',
       public._dday_shift('대전 온율') = 1
union all select 3, '다른 반은 0 (밀기 있는 반 ' || (select count(*) from public.classes where dday_shift <> 0) || '개)',
       not exists (select 1 from public.classes where dday_shift <> 0 and name <> '대전 온율')
union all select 4, '12/29 미리보기 — 대전 문장 = 12/28 내 문장' ||
         case when exists (select 1 from public.dday_mine where on_ and on_date = date '2026-12-28') then '' else ' (12/28 내 문장 없음 → 명언)' end,
       public._dday_mine(date '2026-12-29' - public._dday_shift('대전 온율'), -1)
         is not distinct from (select m.body from public.dday_mine m where m.on_ and m.on_date = date '2026-12-28' order by m.created_at desc limit 1)
union all select 5, '12/29 미리보기 — 다른 반(목동 PGA) 문장 = 12/29 내 문장' ||
         case when exists (select 1 from public.dday_mine where on_ and on_date = date '2026-12-29') then '' else ' (12/29 내 문장 없음 → 명언)' end,
       public._dday_mine(date '2026-12-29' - public._dday_shift('목동 PGA'), -1)
         is not distinct from (select m.body from public.dday_mine m where m.on_ and m.on_date = date '2026-12-29' order by m.created_at desc limit 1)
union all select 6, '발송 · 코치룸 함수 (dday_prepare · _dday_one(밀기) · dday_shift_set) · anon 못 씀',
       exists (select 1 from pg_proc where proname = '_dday_one' and pronargs = 6)
       and not has_function_privilege('anon', 'public.dday_shift_set(text, integer)', 'execute')
       and not has_function_privilege('anon', 'public.dday_prepare(timestamptz)', 'execute');
