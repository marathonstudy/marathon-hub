/* ============================================================
   migration-199 — 🙋 우수자 도전 (20261222n · 198 다음 · 다시 실행해도 안전)
   러닝노트(학생 링크만) 「🙋 도전하기」 — 그 주(월~금) 오답정리왕 · 지문장악왕 중 하나 + 그 주 자기 과제 날짜(여러 개) + 한 줄(60자)
     한 주 한 번(한 상) · 마감 = 그 주 일요일 밤 12시(월 00:00 한국) · 마감 전에는 고치기 · 취소 가능 · 학부모 링크는 보기만
   우수자 보고서(king-pick):
     도전자는 점수와 상관없이 사진 · PDF 쪽 AI 판정 대상(예시 사진 포함 · 고른 날짜의 사진 먼저) · 코치룸 후보에 「🙋 도전 · 한 줄」
     토요일 0시 초안 뒤에 들어온(고친) 도전이 있으면 — 마감 직후(월 00:00 ~ 10:00 · king-pick 15분 예약) 그 반만 다시 계산
       승인된 줄은 그대로(king_report_save 가 원래 안 바꿈) · 코치룸에 「🙋 새 도전 n명」 · 10:00 자동 승인 전에 반영
   안내 문자(king-send · 스위치 challenge_sms 기본 꺼짐): 금 20:00(한국) 우수자 보고서 대상 반 학생 전원(학생 번호)
     「마감 일요일 밤 12시까지」 + 각자 러닝노트 개인 링크(/me/#학생코드/challenge) · 학생마다 그 주 한 번 · 보낸 · 실패 기록(번호는 뒤 4자리만)
     [테스트 발송] — 원장 · 관리자 번호(king_send_cfg.admin_phones · 비어 있으면 원장 시험 번호)로 같은 문구 1통
   앱 공지: 앱(리플릿)에는 바깥에서 공지를 올리는 길이 없음(선생님 로그인 세션만) → 코치룸 「앱 공지 문구 복사」 · docs/replit-notice-request.md
   화면: 캐시 20261222n · 함수 king-pick · king-send 다시 배포
   ============================================================ */

/* 1. 도전 — 학생 · 그 주 토요일(우수자 보고서 lesson_day) 한 줄 */
create table if not exists public.king_challenges (
  id          bigserial primary key,
  student_id  uuid not null references public.students(id) on delete cascade,
  sat         date not null,
  class_name  text not null default '',
  kind        text not null,
  days        date[] not null default '{}',
  note        text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  canceled_at timestamptz,
  constraint king_challenges_kind check (kind in ('wrong', 'text')),
  constraint king_challenges_note check (char_length(note) <= 60),
  constraint king_challenges_one unique (student_id, sat)
);
create index if not exists king_challenges_cls_idx on public.king_challenges (class_name, sat);
alter table public.king_challenges enable row level security;
drop policy if exists king_challenges_staff_read on public.king_challenges;
create policy king_challenges_staff_read on public.king_challenges for select to authenticated using (public.is_staff());
revoke all on public.king_challenges from anon;
revoke insert, update, delete on public.king_challenges from authenticated;

/* 보고서 줄에 도전자 결과(순위 · 확인 여부) · 마지막으로 도전을 반영한 시각 */
alter table public.king_weeks add column if not exists chal jsonb not null default '{}'::jsonb;
alter table public.king_weeks add column if not exists chal_at timestamptz;

/* 안내 문자 스위치(기본 꺼짐) */
alter table public.king_send_cfg add column if not exists challenge_sms boolean not null default false;

/* 안내 문자 기록 — rkey = 학생 id(그 주 한 번) · test:시각(테스트) · 번호는 뒤 4자리만 */
create table if not exists public.king_ch_sends (
  id          bigserial primary key,
  sat         date not null,
  rkey        text not null,
  student_id  uuid references public.students(id) on delete set null,
  class_name  text not null default '',
  status      text not null default 'sending',
  error       text not null default '',
  last4       text not null default '',
  at          timestamptz not null default now(),
  constraint king_ch_sends_one unique (sat, rkey),
  constraint king_ch_sends_status check (status in ('sending', 'ok', 'fail', 'skip'))
);
alter table public.king_ch_sends enable row level security;
drop policy if exists king_ch_sends_staff_read on public.king_ch_sends;
create policy king_ch_sends_staff_read on public.king_ch_sends for select to authenticated using (public.is_staff());
revoke all on public.king_ch_sends from anon;
revoke insert, update, delete on public.king_ch_sends from authenticated;

/* 2. 주 · 마감 — 지금(한국) 그 주의 토요일 · 마감 = 그 토요일 + 2일 0시(일요일 밤 12시) */
create or replace function public._ch_sat(p_now timestamptz default now())
returns date language sql stable set search_path = public as $$
  select d - (extract(isodow from d)::int - 1) + 5 from (select (p_now at time zone 'Asia/Seoul')::date as d) x;
$$;
create or replace function public._ch_deadline(p_sat date)
returns timestamptz language sql immutable set search_path = public as $$
  select ((p_sat + 2)::timestamp at time zone 'Asia/Seoul');
$$;
/* 학생이 그 주 우수자 보고서 대상 반(온라인 마라톤 · 이달 관리 대상)에 있으면 그 반 이름 */
create or replace function public._ch_class(p_sid uuid, p_sat date)
returns text language sql stable security definer set search_path = public as $$
  select c.name from public.classes c join public.students s on s.id = p_sid
   where coalesce(c.kind, '') = 'online' and not coalesce(c.archived, false) and public._king_live(c.name, p_sat - 1)
     and (s.class_name = c.name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name))
   order by (s.class_name = c.name) desc, c.name limit 1;
$$;
/* 그 주 낸 날짜(월~금 · 오늘까지) — 미리보기 사진 · 앱 기록(반려 아님) · 앱 달력(제때 · 늦게) */
create or replace function public._ch_days(p_sid uuid, p_sat date, p_now timestamptz default now())
returns date[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct d order by d), '{}') from (
    select f.sub_day as d from public.sub_files f where f.student_id = p_sid and f.sub_day between p_sat - 5 and p_sat - 1
    union all
    select ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date
      from public.app_records r, jsonb_array_elements(case when jsonb_typeof(r.data -> 'history') = 'array' then r.data -> 'history' else '[]'::jsonb end) h
     where r.student_id = p_sid and coalesce(h ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T' and coalesce((h ->> 'rj')::int, 0) = 0
    union all
    select (c ->> 'date')::date
      from public.app_records r, jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c
     where r.student_id = p_sid and coalesce(c ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and c ->> 'status' in ('onTime', 'late')
  ) x where d between p_sat - 5 and least(p_sat - 1, (p_now at time zone 'Asia/Seoul')::date);
$$;
revoke all on function public._ch_class(uuid, date) from public, anon, authenticated;
revoke all on function public._ch_days(uuid, date, timestamptz) from public, anon, authenticated;

/* 3. 러닝노트 — 보기 · 내기 · 취소 (학생 링크만 낼 수 있음 · 학부모 링크는 보기만) */
create or replace function public.hub_challenge_get(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; v_sat date := public._ch_sat(now()); cls text; ok_days date[]; c record; v_role text := public._hub_role(p_code);
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return jsonb_build_object('ok', false, 'reason', 'code'); end if;
  cls := public._ch_class(s.id, v_sat);
  ok_days := public._ch_days(s.id, v_sat, now());
  select * into c from public.king_challenges k where k.student_id = s.id and k.sat = v_sat and k.canceled_at is null;
  return jsonb_build_object('ok', true, 'role', coalesce(v_role, ''), 'sat', v_sat, 'from', v_sat - 5, 'to', v_sat - 1,
    'deadline', public._ch_deadline(v_sat), 'open', now() < public._ch_deadline(v_sat) and cls is not null, 'cls', cls,
    'days', (select jsonb_agg(jsonb_build_object('d', d::date, 'has', d::date = any(ok_days)) order by d) from generate_series(v_sat - 5, v_sat - 1, interval '1 day') d),
    'mine', case when c.id is null then null else jsonb_build_object('kind', c.kind, 'days', to_jsonb(c.days), 'note', c.note, 'at', c.updated_at) end);
end;
$$;

create or replace function public.hub_challenge_save(p_code text, p_kind text, p_days jsonb, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; v_sat date := public._ch_sat(now()); cls text; ok_days date[]; pick date[] := '{}'; x text; n text;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return jsonb_build_object('ok', false, 'reason', 'code'); end if;
  if coalesce(public._hub_role(p_code), '') <> 'student' then return jsonb_build_object('ok', false, 'reason', 'role'); end if;
  if now() >= public._ch_deadline(v_sat) then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  cls := public._ch_class(s.id, v_sat);
  if cls is null then return jsonb_build_object('ok', false, 'reason', 'class'); end if;
  if coalesce(p_kind, '') not in ('wrong', 'text') then return jsonb_build_object('ok', false, 'reason', 'kind'); end if;
  if p_days is null or jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) = 0 or jsonb_array_length(p_days) > 5 then
    return jsonb_build_object('ok', false, 'reason', 'days');
  end if;
  ok_days := public._ch_days(s.id, v_sat, now());
  for x in select e #>> '{}' from jsonb_array_elements(p_days) e loop
    if coalesce(x, '') !~ '^\d{4}-\d{2}-\d{2}$' or not (x::date = any(ok_days)) then return jsonb_build_object('ok', false, 'reason', 'days'); end if;
    if not (x::date = any(pick)) then pick := pick || x::date; end if;
  end loop;
  n := left(btrim(regexp_replace(coalesce(p_note, ''), '[[:cntrl:]]+', ' ', 'g')), 60);
  insert into public.king_challenges as k (student_id, sat, class_name, kind, days, note)
  values (s.id, v_sat, cls, p_kind, (select array_agg(d order by d) from unnest(pick) d), n)
  on conflict (student_id, sat) do update set class_name = excluded.class_name, kind = excluded.kind, days = excluded.days,
    note = excluded.note, updated_at = now(), canceled_at = null;
  return jsonb_build_object('ok', true, 'sat', v_sat, 'deadline', public._ch_deadline(v_sat));
end;
$$;

create or replace function public.hub_challenge_cancel(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; v_sat date := public._ch_sat(now());
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return jsonb_build_object('ok', false, 'reason', 'code'); end if;
  if coalesce(public._hub_role(p_code), '') <> 'student' then return jsonb_build_object('ok', false, 'reason', 'role'); end if;
  if now() >= public._ch_deadline(v_sat) then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  update public.king_challenges set canceled_at = now(), updated_at = now() where student_id = s.id and sat = v_sat and canceled_at is null;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.hub_challenge_get(text) from public;
revoke all on function public.hub_challenge_save(text, text, jsonb, text) from public;
revoke all on function public.hub_challenge_cancel(text) from public;
grant execute on function public.hub_challenge_get(text) to anon, authenticated;
grant execute on function public.hub_challenge_save(text, text, jsonb, text) to anon, authenticated;
grant execute on function public.hub_challenge_cancel(text) to anon, authenticated;

/* 4. 보고서(king-pick) — 그 반 · 그 주 도전자(취소 안 한) · 도전 결과 저장 */
create or replace function public.king_ch_list(p_class text, p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('sid', k.student_id, 'kind', k.kind, 'days', to_jsonb(k.days), 'note', k.note, 'at', k.updated_at,
                                               'late', k.updated_at >= (p_sat::timestamp at time zone 'Asia/Seoul')) order by k.updated_at), '[]'::jsonb)
    from public.king_challenges k join public.students s on s.id = k.student_id
   where k.class_name = p_class and k.sat = p_sat and k.canceled_at is null and not s.archived;
$$;
create or replace function public.king_chal_save(p_class text, p_sat date, p_chal jsonb)
returns boolean language sql security definer set search_path = public as $$
  update public.king_weeks set chal = case when jsonb_typeof(p_chal) = 'object' then p_chal else '{}'::jsonb end, chal_at = now()
   where class_name = p_class and lesson_day = p_sat and report;
  select true;
$$;
revoke all on function public.king_ch_list(text, date) from public, anon, authenticated;
revoke all on function public.king_chal_save(text, date, jsonb) from public, anon, authenticated;
grant execute on function public.king_ch_list(text, date) to service_role;
grant execute on function public.king_chal_save(text, date, jsonb) to service_role;

/* 5. 자동 실행 — 175 그대로 + 월요일 0시 ~ 10시(한국): 지난 계산 뒤에 들어온 · 고친 · 취소한 도전이 있는 반만 다시(그 주 토요일 = 월 - 2)
      도전 반영 시각(chal_at)은 승인된 줄에도 남으므로 같은 반을 계속 다시 하지 않음 */
create or replace function public.king_due(p_now timestamptz default now(), p_limit integer default 3)
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (select (p_now at time zone 'Asia/Seoul')::date as t, extract(hour from (p_now at time zone 'Asia/Seoul'))::int as h),
  sat as (select case when extract(isodow from t)::int >= 6 then t - (extract(isodow from t)::int - 6) end as s from d),
  mon as (select case when extract(isodow from t)::int = 1 and h < 10 then t - 2 end as s from d),
  hyun as (
    select distinct w.class_name, w.lesson_day from public.hw_weeks w, d
     where btrim(coalesce(w.class_name, '')) <> ''
       and w.lesson_day between d.t - 6 and d.t
       and not exists (select 1 from public.classes c where c.name = w.class_name and coalesce(c.kind, '') = 'online')
       and not exists (select 1 from public.king_weeks k where k.class_name = w.class_name and k.lesson_day = w.lesson_day)),
  onl as (
    select c.name as class_name, sat.s as lesson_day from public.classes c, sat
     where sat.s is not null and coalesce(c.kind, '') = 'online' and not coalesce(c.archived, false)
       and public._king_live(c.name, sat.s - 1)
       and (not exists (select 1 from public.king_weeks k where k.class_name = c.name and k.lesson_day = sat.s)
            or exists (select 1 from public.king_weeks k where k.class_name = c.name and k.lesson_day = sat.s and k.report
                         and k.status in ('open', 'none') and coalesce(k.sms_n, 0) = 0
                         and (k.calc_at < (sat.s::timestamp at time zone 'Asia/Seoul') or k.calc_left > 0)))),
  chl as (
    select distinct k.class_name, mon.s as lesson_day from public.king_challenges k, mon
     where mon.s is not null and k.sat = mon.s
       and exists (select 1 from public.king_weeks w where w.class_name = k.class_name and w.lesson_day = mon.s and w.report and coalesce(w.sms_n, 0) = 0)
       and k.updated_at > coalesce((select max(coalesce(w.chal_at, w.calc_at)) from public.king_weeks w where w.class_name = k.class_name and w.lesson_day = mon.s and w.report), '-infinity'::timestamptz)),
  x as (select class_name, lesson_day, false as report from hyun
        union all select class_name, lesson_day, true from onl
        union select class_name, lesson_day, true from chl)
  select case when not (public._king_cfg() ->> 'on')::boolean then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('class', y.class_name, 'lesson', y.lesson_day, 'report', y.report) order by y.lesson_day, y.class_name)
      from (select * from x order by lesson_day, class_name limit greatest(1, least(p_limit, 10))) y), '[]'::jsonb) end;
$$;
revoke all on function public.king_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.king_due(timestamptz, integer) to service_role;

/* 6. 코치룸 — 그 주 반마다 도전자 · 새 도전(토 0시 초안 뒤) · 안내 문자 결과 · 스위치 */
create or replace function public.king_ch_admin(p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() or p_sat is null then null else jsonb_build_object(
    'sat', p_sat, 'deadline', public._ch_deadline(p_sat), 'owner', public._real_teacher(),
    'challenge_sms', coalesce((select c.challenge_sms from public.king_send_cfg c where c.id = 1), false),
    'admin_n', coalesce((select array_length(c.admin_phones, 1) from public.king_send_cfg c where c.id = 1), 0),
    'classes', coalesce((select jsonb_object_agg(g.class_name, g.v) from (
        select k.class_name, jsonb_build_object(
          'n', count(*),
          'new_n', count(*) filter (where k.updated_at >= (p_sat::timestamp at time zone 'Asia/Seoul')),
          'unseen', count(*) filter (where k.updated_at > coalesce((select max(coalesce(w.chal_at, w.calc_at)) from public.king_weeks w where w.class_name = k.class_name and w.lesson_day = p_sat and w.report), '-infinity'::timestamptz)),
          'list', jsonb_agg(jsonb_build_object('sid', k.student_id, 'name', s.name, 'kind', k.kind, 'days', to_jsonb(k.days), 'note', k.note, 'at', k.updated_at,
                                               'late', k.updated_at >= (p_sat::timestamp at time zone 'Asia/Seoul'),
                                               'r', (select w.chal -> (k.student_id::text) from public.king_weeks w where w.class_name = k.class_name and w.lesson_day = p_sat and w.report and w.kind = k.kind limit 1))
                            order by k.kind, k.updated_at)) as v
          from public.king_challenges k join public.students s on s.id = k.student_id
         where k.sat = p_sat and k.canceled_at is null and not s.archived
         group by k.class_name) g), '{}'::jsonb),
    'sends', (select jsonb_build_object('ok', count(*) filter (where x.status = 'ok' and x.student_id is not null),
                                        'fail', count(*) filter (where x.status = 'fail' and x.student_id is not null),
                                        'skip', count(*) filter (where x.status = 'skip' and x.student_id is not null),
                                        'sending', count(*) filter (where x.status = 'sending' and x.student_id is not null),
                                        'why', (select jsonb_object_agg(e, n) from (select y.error as e, count(*) as n from public.king_ch_sends y
                                                 where y.sat = p_sat and y.student_id is not null and y.status in ('fail', 'skip') group by y.error) z),
                                        'test', (select jsonb_build_object('at', y.at, 'status', y.status, 'error', y.error) from public.king_ch_sends y
                                                 where y.rkey like 'test:%' order by y.at desc limit 1))
                from public.king_ch_sends x where x.sat = p_sat)) end;
$$;
revoke all on function public.king_ch_admin(date) from public, anon;
grant execute on function public.king_ch_admin(date) to authenticated;

create or replace function public.king_ch_cfg_set(p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  update public.king_send_cfg set challenge_sms = coalesce(p_on, false), updated_at = now() where id = 1;
  return jsonb_build_object('ok', true, 'challenge_sms', coalesce(p_on, false));
end;
$$;
create or replace function public.king_ch_can_test()
returns boolean language sql stable security definer set search_path = public as $$ select public._real_teacher(); $$;
revoke all on function public.king_ch_cfg_set(boolean) from public, anon;
revoke all on function public.king_ch_can_test() from public, anon;
grant execute on function public.king_ch_cfg_set(boolean) to authenticated;
grant execute on function public.king_ch_can_test() to authenticated;

/* 7. 안내 문자(king-send) — 대상 반 · 학생(학생 번호 · 개인 링크 코드 · 없으면 만듦) · 받는 사람마다 먼저 잡고 보냄 */
create or replace function public.king_ch_plan(p_sat date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare ids uuid[];
begin
  select coalesce(array_agg(distinct s.id), '{}') into ids
    from public.students s join public.classes c
      on coalesce(c.kind, '') = 'online' and not coalesce(c.archived, false) and public._king_live(c.name, p_sat - 1)
     and (s.class_name = c.name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = c.name))
   where not s.archived;
  update public.student_links set student_code = replace(gen_random_uuid()::text, '-', ''), student_issued_at = now()
   where student_id = any(ids) and student_code is null;
  return jsonb_build_object(
    'cfg', (select jsonb_build_object('challenge_sms', c.challenge_sms, 'admin_phones', to_jsonb(c.admin_phones)) from public.king_send_cfg c where c.id = 1),
    'owner_phone', coalesce((select k.phone from public.kakao_test_phones k join public.staff s on s.email = k.email
                              where s.role = 'teacher' and s.active and s.approval = 'approved' and public._phone_ok(k.phone)
                              order by k.updated_at desc limit 1), ''),
    'sent', coalesce((select jsonb_agg(x.rkey) from public.king_ch_sends x where x.sat = p_sat and x.student_id is not null), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('sid', s.id, 'class', public._ch_class(s.id, p_sat), 'phone', s.student_phone, 'code', l.student_code) order by s.id)
                        from public.students s left join public.student_links l on l.student_id = s.id where s.id = any(ids)), '[]'::jsonb));
end;
$$;
create or replace function public.king_ch_claim(p_sat date, p_key text, p_sid uuid, p_class text default '')
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into public.king_ch_sends (sat, rkey, student_id, class_name) values (p_sat, left(p_key, 80), p_sid, left(coalesce(p_class, ''), 60))
  on conflict (sat, rkey) do nothing;
  return found;
end;
$$;
create or replace function public.king_ch_done(p_sat date, p_key text, p_status text, p_error text default '', p_last4 text default '')
returns boolean language sql security definer set search_path = public as $$
  update public.king_ch_sends set status = case when p_status in ('ok', 'fail', 'skip') then p_status else 'fail' end,
         error = left(coalesce(p_error, ''), 120), last4 = left(regexp_replace(coalesce(p_last4, ''), '\D', '', 'g'), 4), at = now()
   where sat = p_sat and rkey = left(p_key, 80);
  select true;
$$;
revoke all on function public.king_ch_plan(date) from public, anon, authenticated;
revoke all on function public.king_ch_claim(date, text, uuid, text) from public, anon, authenticated;
revoke all on function public.king_ch_done(date, text, text, text, text) from public, anon, authenticated;
grant execute on function public.king_ch_plan(date) to service_role;
grant execute on function public.king_ch_claim(date, text, uuid, text) to service_role;
grant execute on function public.king_ch_done(date, text, text, text, text) to service_role;

/* 8. 예약 — 금요일 20:00 ~ 20:30(한국) = 금 11:00 ~ 11:30(UTC) 10분마다(끊겨도 이어서 · 학생마다 한 번) */
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'king-challenge-sms') then perform cron.unschedule('king-challenge-sms'); end if;
end;
$$;
select cron.schedule('king-challenge-sms', '0,10,20,30 11 * * 5', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/king-send',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"challenge"}'::jsonb,
    timeout_milliseconds := 150000
  );
$job$);

/* 확인 — 모두 true */
select '1 도전 표' as what, (to_regclass('public.king_challenges') is not null and to_regclass('public.king_ch_sends') is not null)::text as ok
union all select '2 러닝노트 함수', (to_regprocedure('public.hub_challenge_save(text, text, jsonb, text)') is not null and to_regprocedure('public.hub_challenge_cancel(text)') is not null)::text
union all select '3 마감 = 일요일 밤 12시', (public._ch_deadline(date '2026-12-26') = timestamptz '2026-12-28 00:00+09')::text
union all select '4 월요일 새 도전 다시 계산', (position('chl as' in pg_get_functiondef('public.king_due(timestamptz, integer)'::regprocedure)) > 0)::text
union all select '5 안내 문자 스위치(기본 꺼짐)', (exists (select 1 from information_schema.columns where table_name = 'king_send_cfg' and column_name = 'challenge_sms'))::text
union all select '6 금 20시 예약', (exists (select 1 from cron.job where jobname = 'king-challenge-sms'))::text;

notify pgrst, 'reload schema';
