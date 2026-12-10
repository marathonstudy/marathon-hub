-- ============================================================
--  migration-153-yearend.sql — 20261210c · 152 다음 · 여러 번 실행해도 됨 · 그다음 함수 kakao-send 다시 배포
--  「🏁 N년 결산 알림톡 + 1월 마라톤 신청 문자」(코치룸 온라인 탭 한 줄 → 창 · admin/yearend.js · 계산은 assets/year-sum.js 하나)
--
--  ① 대상 — 코치룸 창이 앱 반 목록 · 반 명단(함수 app-sync app_classes · app_roster · 읽기만)으로 고른 앱 학생번호
--     · 러닝노트 링크가 없는 지난 수강생은 yearend_link_save 가 학생 + 링크(학생 · 학부모 코드) + 앱 학생번호 연결(roster 와 같은 저장)
--       · 이름이 같고 앱 번호가 없는 재원 학생이 있으면 만들지 않고 「후보」(명단 맞추기 _roster_cand 와 같음)
--       · 공유 토큰은 그다음 창이 그 반 명단을 다시 열어 app-sync shareFill(기존 길) · 기록은 app-sync(새로고침 · 5분 자동 · 옛 기록)
--  ② 결산 숫자 — 화면(year-sum.js · 러닝노트와 같은 함수)이 앱 기록으로 셈 → yearend_stats 에 숫자 · 짧은 글만(합계 · 연속 · 달마다 · 강점 · 보완 · 1월 반 · 학년)
--  ③ 알림톡(kt) — 정보성 · 템플릿 4개(학생 / 학부모 × 강점 · 보완 있음 / 기본) · 설정 app_settings 'yearend' tpl(원장만)
--     변수 #{이름} #{합계} #{연속} #{강점} #{보완} #{코드}(링크 코드 + &y=N&src=kt) · 변수에 1월 · 신청 · 다시 · 할인 · 등록이 들어가면 그 학생은 뺌 · 대체 문자 없음
--  ④ 광고 문자(sms · LMS) — 1월 반에 이미 등록한 학생 뺌 · 글은 _yearend_sms_text 하나 · 신청 링크 · 마감일 · 080 은 설정(직원 · 저장해 두고 다음에도)
--  ⑤ 둘 다 — 밤 9시 ~ 아침 8시(한국 시간)는 시험 · 발송 모두 막음 · 같은 번호면 학부모 한 통 · 이미 보냄(같은 해 · 같은 길 · 같은 받는 사람) 뺌
--     · 하루 한도(알림톡 설정 dailyMax — 알림톡은 다른 알림톡과 합쳐서 · 문자는 이 문자만) · 보낸 기록 yearend_log(번호는 뒤 4자리만)
--  자동 발송 없음 · 실제 발송은 kakao-send kind "yearend"(직원이 시험 → 확인 → 발송)만
-- ============================================================

/* ---------- 1. 설정 ---------- */
insert into public.app_settings (key, value)
values ('yearend', jsonb_build_object('tpl', jsonb_build_object('ys_full', '', 'yp_full', '', 'ys_base', '', 'yp_base', ''), 'apply', '', 'deadline', '', 'optout', ''))
on conflict (key) do update set value = jsonb_build_object('tpl', jsonb_build_object('ys_full', '', 'yp_full', '', 'ys_base', '', 'yp_base', ''), 'apply', '', 'deadline', '', 'optout', '')
  || coalesce(public.app_settings.value, '{}'::jsonb);

create or replace function public._yearend_cfg()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tpl', jsonb_build_object('ys_full', coalesce(btrim(v #>> '{tpl,ys_full}'), ''), 'yp_full', coalesce(btrim(v #>> '{tpl,yp_full}'), ''),
                              'ys_base', coalesce(btrim(v #>> '{tpl,ys_base}'), ''), 'yp_base', coalesce(btrim(v #>> '{tpl,yp_base}'), '')),
    'apply', coalesce(btrim(v ->> 'apply'), ''), 'deadline', coalesce(btrim(v ->> 'deadline'), ''), 'optout', coalesce(btrim(v ->> 'optout'), ''))
  from (select coalesce((select value from public.app_settings where key = 'yearend'), '{}'::jsonb) v) x;
$$;
revoke all on function public._yearend_cfg() from public, anon, authenticated;

/* 지금 시각 · 밤(21:00 ~ 08:00 한국 시간) — 시험에서 바꿔 끼울 수 있게 한 곳 */
create or replace function public._yearend_now()
returns timestamptz language sql stable as $$ select now(); $$;
create or replace function public._yearend_night()
returns boolean language sql stable security definer set search_path = public as $$
  select extract(hour from (public._yearend_now() at time zone 'Asia/Seoul'))::int >= 21 or extract(hour from (public._yearend_now() at time zone 'Asia/Seoul'))::int < 8;
$$;
revoke all on function public._yearend_night() from public, anon, authenticated;

/* 변수에 들어가면 안 되는 말(광고로 보일 말) — 화면 year-sum.js BAN 과 같은 식 */
create or replace function public._yearend_bad(p text)
returns boolean language sql immutable as $$ select coalesce(p, '') ~ '(1\s*월|신청|다시|할인|등록)'; $$;

/* ---------- 2. 표 ---------- */
create table if not exists public.yearend_stats (
  student_id uuid not null references public.students(id) on delete cascade,
  year       integer not null,
  uid        bigint,
  total      integer not null default 0,           -- 낸 날 총합(주중 · 정시 · 늦게)
  streak     integer not null default 0,           -- 최장 연속
  months     jsonb not null default '[]'::jsonb,   -- 달마다 낸 날 [12]
  strong     text not null default '',             -- 「문학(정답률 94%)」 · 없으면 ''
  weak       text not null default '',
  jan        boolean not null default false,       -- 앱 1월 반에 이미 등록
  grade      text not null default '',
  at         timestamptz not null default now(),
  primary key (student_id, year)
);
create table if not exists public.yearend_log (
  id          uuid primary key default gen_random_uuid(),
  batch_id    uuid not null,
  year        integer not null,
  channel     text not null check (channel in ('kt', 'sms')),
  target      text not null check (target in ('student', 'parent')),
  student_id  uuid references public.students(id) on delete set null,
  rcase       text not null default '',
  test        boolean not null default false,
  phone_last4 text not null default '',
  tpl         text not null default '',
  status      text not null default 'wait',
  error       text not null default '',
  message_id  text not null default '',
  created_by  text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists yearend_log_student on public.yearend_log (student_id, year, channel, target);
create index if not exists yearend_log_day on public.yearend_log (created_at);
alter table public.yearend_stats enable row level security;
alter table public.yearend_log enable row level security;
revoke all on public.yearend_stats, public.yearend_log from anon, authenticated;

create or replace function public._yearend_today(p_channel text)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from public.yearend_log
   where channel = p_channel and status <> 'fail' and (created_at at time zone 'Asia/Seoul')::date = (public._yearend_now() at time zone 'Asia/Seoul')::date;
$$;
revoke all on function public._yearend_today(text) from public, anon, authenticated;
create or replace function public._yearend_sent(p_sid uuid, p_year integer, p_channel text, p_target text)
returns timestamptz language sql stable security definer set search_path = public as $$
  select max(created_at) from public.yearend_log
   where student_id = p_sid and year = p_year and channel = p_channel and target = p_target and not test and status <> 'fail';
$$;
revoke all on function public._yearend_sent(uuid, integer, text, text) from public, anon, authenticated;

/* ---------- 3. 설정 읽기 · 고치기 ---------- */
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
    'testPhone', public._phone_mask(tp), 'dailyMax', (kc ->> 'dailyMax')::int,
    'todayKt', public._kakao_today_count() + public._online_report_today() + public._yearend_today('kt'), 'todaySms', public._yearend_today('sms'),
    'night', public._yearend_night(), 'now', public._yearend_now());
end;
$$;
revoke all on function public.yearend_cfg_get() from public, anon;
grant execute on function public.yearend_cfg_get() to authenticated;

create or replace function public.yearend_tpl_set(p_key text, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k text := btrim(coalesce(p_key, '')); c text := btrim(coalesce(p_code, ''));
begin
  if not public._real_teacher() then raise exception '알림톡 템플릿 코드는 원장 계정만 바꿀 수 있습니다.'; end if;
  if k not in ('ys_full', 'yp_full', 'ys_base', 'yp_base') then raise exception '알 수 없는 템플릿 종류입니다.'; end if;
  if c <> '' and c !~ '^[A-Za-z0-9_-]{4,80}$' then raise exception '템플릿 코드는 솔라피에 보이는 영문 · 숫자 코드(예: KA01TP…)를 그대로 넣어 주세요.'; end if;
  insert into public.app_settings (key, value) values ('yearend', jsonb_build_object('tpl', jsonb_build_object(k, c)))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb)
    || jsonb_build_object('tpl', coalesce(public.app_settings.value -> 'tpl', '{}'::jsonb) || jsonb_build_object(k, c));
  return jsonb_build_object('ok', true, 'key', k, 'set', c <> '');
end;
$$;
revoke all on function public.yearend_tpl_set(text, text) from public, anon;
grant execute on function public.yearend_tpl_set(text, text) to authenticated;

/* 신청 링크 · 마감일 · 080 무료수신거부 번호 — 발송 창 입력 칸(직원) · 저장해 두고 다음에도 */
create or replace function public.yearend_sms_set(p_apply text, p_deadline text, p_optout text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a text := btrim(coalesce(p_apply, '')); d text := btrim(coalesce(p_deadline, '')); o text := btrim(coalesce(p_optout, ''));
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  if a <> '' and (a !~ '^https?://[A-Za-z0-9.-]+(:[0-9]+)?(/[^\s<>"]*)?$' or length(a) > 300) then raise exception '신청 링크는 http(s):// 로 시작하는 주소를 넣어 주세요.'; end if;
  if length(d) > 20 or d ~ '[<>]' then raise exception '마감일은 20자 안으로 넣어 주세요(예: 12/28(월)).'; end if;
  if o <> '' and regexp_replace(o, '[\s-]', '', 'g') !~ '^080[0-9]{7,8}$' then raise exception '무료수신거부 번호는 080 으로 시작하는 번호를 넣어 주세요.'; end if;
  insert into public.app_settings (key, value) values ('yearend', jsonb_build_object('apply', a, 'deadline', d, 'optout', o))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb) || jsonb_build_object('apply', a, 'deadline', d, 'optout', o);
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.yearend_sms_set(text, text, text) from public, anon;
grant execute on function public.yearend_sms_set(text, text, text) to authenticated;

/* ---------- 4. 앱 학생번호 → 코치룸 학생 (직원) ---------- */
/* p_uids 의 학생마다 { uid, id, name, scode · pcode(있음/없음), sp · pp(가린 번호), rec(앱 기록 있음), ready(옛 기록까지), old(옛 기록 상태), cand(이름 같은 앱 미연결 재원생) } */
create or replace function public.yearend_lookup(p_uids bigint[], p_year integer default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare y int := coalesce(p_year, extract(year from (public._yearend_now() at time zone 'Asia/Seoul'))::int);
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('uid', l.app_user_id, 'id', s.id, 'name', s.name, 'archived', s.archived,
             'scode', coalesce(l.student_code, '') <> '', 'pcode', coalesce(l.hub_code, '') <> '', 'share', coalesce(l.app_share_code, '') <> '',
             'sp', public._phone_mask(s.student_phone),
             'pp', to_jsonb(array(select distinct public._phone_mask(q) from unnest(array[s.parent_phone, s.parent_phone2]) q where public._phone_ok(q))),
             'same', public._phone_ok(s.student_phone) and regexp_replace(s.student_phone, '\D', '', 'g') in (regexp_replace(coalesce(s.parent_phone, ''), '\D', '', 'g'), regexp_replace(coalesce(s.parent_phone2, ''), '\D', '', 'g')),
             'rec', r.data is not null, 'old', coalesce(r.old_status, ''),
             'ready', r.data is not null and (coalesce(r.old_status, '') in ('ok', 'empty', 'none') or s.start_on is null or s.start_on <= make_date(y, 1, 1)),
             'stat', (select jsonb_build_object('total', x.total, 'streak', x.streak, 'strong', x.strong, 'weak', x.weak, 'jan', x.jan, 'at', x.at) from public.yearend_stats x where x.student_id = s.id and x.year = y),
             'sent', jsonb_build_object('kt_parent', public._yearend_sent(s.id, y, 'kt', 'parent'), 'kt_student', public._yearend_sent(s.id, y, 'kt', 'student'),
                                        'sms_parent', public._yearend_sent(s.id, y, 'sms', 'parent'), 'sms_student', public._yearend_sent(s.id, y, 'sms', 'student'))))
      from public.student_links l join public.students s on s.id = l.student_id left join public.app_records r on r.student_id = s.id
     where l.app_user_id = any(coalesce(p_uids, '{}'::bigint[]))), '[]'::jsonb);
end;
$$;
revoke all on function public.yearend_lookup(bigint[], integer) from public, anon;
grant execute on function public.yearend_lookup(bigint[], integer) to authenticated;

/* 러닝노트 링크가 없는 지난 수강생 — 앱 명단 줄 [{ uid, name, grade, phone, parent, cls:[앱 반 번호 · 최근 것 먼저] }]
   · 이미 있는 앱 학생번호(보관 포함)는 그대로(have) · 이름 같은 앱 미연결 재원생이 있으면 만들지 않고 후보(cand · 명단 맞추기와 같음)
   · 새 학생: 반 = 그 학생 앱 반 번호와 같은 코치룸 온라인 반(최근 것 먼저 · 없으면 빈 반) · 링크 코드 둘(학생 · 학부모) · 앱 학생번호 연결(roster) */
create or replace function public.yearend_link_save(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; uid bigint; nm text; nid uuid; same uuid; cls text; n_new int := 0; n_have int := 0; n_cand int := 0; n_err int := 0; made jsonb := '[]'::jsonb; k int; hc text; sc text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) limit 300 loop
    uid := case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end;
    nm := left(btrim(coalesce(r ->> 'name', '')), 40);
    if uid is null or uid <= 0 or nm = '' then continue; end if;
    if exists (select 1 from public.student_links l where l.app_user_id = uid) then n_have := n_have + 1; continue; end if;
    select s.id into same from public.students s left join public.student_links l on l.student_id = s.id
     where not s.archived and replace(s.name, ' ', '') = replace(nm, ' ', '') and l.app_user_id is null limit 1;
    if same is not null then
      begin perform public._roster_cand(same, uid); exception when others then null; end;
      n_cand := n_cand + 1; continue;
    end if;
    select c.name into cls from jsonb_array_elements_text(case when jsonb_typeof(r -> 'cls') = 'array' then r -> 'cls' else '[]'::jsonb end) with ordinality a(v, o)
      join public.classes c on c.kind = 'online' and a.v ~ '^\d{1,15}$' and c.app_class_id = a.v::bigint
     order by a.o, c.archived nulls first limit 1;
    begin
      insert into public.students (name, grade, class_name, student_phone, parent_phone, start_on)
      values (nm, left(coalesce(r ->> 'grade', ''), 10), coalesce(cls, ''), public._digits(r ->> 'phone'), public._digits(r ->> 'parent'), (public._yearend_now() at time zone 'Asia/Seoul')::date)
      returning id into nid;
      insert into public.student_links (student_id) values (nid) on conflict (student_id) do nothing;
      for k in 1..5 loop                                   /* 링크 코드 둘(24자) — 겹치면 다시 */
        begin
          hc := left(md5(random()::text || clock_timestamp()::text || nid::text) || md5(random()::text), 24);
          sc := left(md5(random()::text || clock_timestamp()::text || uid::text) || md5(random()::text), 24);
          update public.student_links set hub_code = hc, hub_issued_at = now(), student_code = sc, student_issued_at = now(),
                 app_user_id = uid, app_user_by = 'roster', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
           where student_id = nid;
          exit;
        exception when unique_violation or raise_exception then if k = 5 then raise; end if;
        end;
      end loop;
      n_new := n_new + 1; made := made || jsonb_build_object('uid', uid, 'id', nid);
    exception when others then
      n_err := n_err + 1;
    end;
    cls := null;
  end loop;
  return jsonb_build_object('ok', true, 'created', n_new, 'have', n_have, 'cand', n_cand, 'err', n_err, 'made', made);
end;
$$;
revoke all on function public.yearend_link_save(jsonb) from public, anon;
grant execute on function public.yearend_link_save(jsonb) to authenticated;

/* 결산 셈에 쓸 앱 기록 — 학생 id 30명까지 { id, data, old } (이름 · 번호 없음) */
create or replace function public.yearend_records(p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.student_id, 'data', r.data, 'old', case when jsonb_typeof(r.old) = 'object' then r.old end))
                     from public.app_records r where r.student_id = any(coalesce(p_ids[1:30], '{}'::uuid[])) and r.data is not null), '[]'::jsonb);
end;
$$;
revoke all on function public.yearend_records(uuid[]) from public, anon;
grant execute on function public.yearend_records(uuid[]) to authenticated;

/* 결산 숫자 저장 — [{ id, uid, total, streak, months[12], strong, weak, jan, grade }] */
create or replace function public.yearend_stats_save(p_year integer, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare e jsonb; n int := 0; ms jsonb;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  if p_year is null or p_year < 2020 or p_year > 2100 then raise exception '해를 골라 주세요.'; end if;
  for e in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) limit 2000 loop
    if coalesce(e ->> 'id', '') !~ '^[0-9a-f-]{36}$' or not exists (select 1 from public.students where id = (e ->> 'id')::uuid) then continue; end if;
    ms := case when jsonb_typeof(e -> 'months') = 'array' and jsonb_array_length(e -> 'months') = 12 then e -> 'months' else '[]'::jsonb end;
    insert into public.yearend_stats (student_id, year, uid, total, streak, months, strong, weak, jan, grade, at)
    values ((e ->> 'id')::uuid, p_year, case when coalesce(e ->> 'uid', '') ~ '^\d{1,15}$' then (e ->> 'uid')::bigint end,
            greatest(0, least(400, coalesce(case when (e ->> 'total') ~ '^\d{1,4}$' then (e ->> 'total')::int end, 0))),
            greatest(0, least(400, coalesce(case when (e ->> 'streak') ~ '^\d{1,4}$' then (e ->> 'streak')::int end, 0))),
            ms, left(coalesce(e ->> 'strong', ''), 40), left(coalesce(e ->> 'weak', ''), 40), coalesce((e ->> 'jan')::boolean, false), left(coalesce(e ->> 'grade', ''), 10), now())
    on conflict (student_id, year) do update set uid = excluded.uid, total = excluded.total, streak = excluded.streak, months = excluded.months,
      strong = excluded.strong, weak = excluded.weak, jan = excluded.jan, grade = excluded.grade, at = now();
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.yearend_stats_save(integer, jsonb) from public, anon;
grant execute on function public.yearend_stats_save(integer, jsonb) to authenticated;

/* ---------- 5. 문자 글 (하나뿐인 원본 — 화면 미리보기도 이 글) ---------- */
/* 받침이 있으면 「아」 · 없으면 「야」 (학생용 첫 줄) */
create or replace function public._yearend_ya(p text)
returns text language sql immutable as $$
  select case when p ~ '[가-힣]$' and ((ascii(right(p, 1)) - 44032) % 28) > 0 then '아' else '야' end;
$$;
create or replace function public._yearend_sms_text(p_target text, p_name text, p_year integer, p_total text, p_link text, p_apply text, p_deadline text, p_optout text)
returns text language sql immutable as $$
  select '(광고)[마라톤스터디] ' || case when p_target = 'student' then p_name || public._yearend_ya(p_name) else p_name || ' 학생 학부모님' end || E'\n' ||
         p_year || '년 ' || p_total || '을 달리며 만든 루틴, 1월 국어 마라톤에서 이어 가 보세요.' || E'\n' ||
         '레포트: ' || p_link || E'\n' ||
         '신청: ' || p_apply || ' · ' || p_deadline || ' 마감' || E'\n' ||
         '문의 010-2599-9055' || E'\n' ||
         '무료수신거부 ' || p_optout;
$$;

/* ---------- 6. 보낼 줄 (kakao-send 가 부른 직원의 로그인으로) ---------- */
/* p_channel kt | sms · p_items [{ id }] · 시험이면 내 시험 번호로 경우마다 한 통(kt: 학생 · 학부모 × 강점 · 보완 있음 / 기본 · sms: 학생 · 학부모)
   돌려줌 rows [{ log_id, student_id, name, to, target, key, tpl, vars, text }] · skipped [{ id, name, reason }] */
create or replace function public.yearend_prepare(p_year integer, p_channel text, p_items jsonb, p_test boolean default false, p_site text default '')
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
      if not p_test and public._yearend_sent(s.id, p_year, ch, tg) is not null then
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
  insert into public.yearend_log (id, batch_id, year, channel, target, student_id, rcase, test, phone_last4, tpl, created_by)
  select (r ->> 'log_id')::uuid, b, p_year, ch, r ->> 'target', (r ->> 'student_id')::uuid, r ->> 'key', coalesce(p_test, false), right(r ->> 'to', 4), coalesce(r ->> 'tpl', ''), me
    from jsonb_array_elements(rows) r;
  return jsonb_build_object('ok', true, 'rows', rows, 'skipped', skipped, 'test', p_test, 'batch', b, 'channel', ch);
end;
$$;
revoke all on function public.yearend_prepare(integer, text, jsonb, boolean, text) from public, anon;
grant execute on function public.yearend_prepare(integer, text, jsonb, boolean, text) to authenticated;

create or replace function public.yearend_record(p_results jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare e jsonb; n int := 0;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  for e in select * from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) limit 1000 loop
    if coalesce(e ->> 'log_id', '') !~ '^[0-9a-f-]{36}$' then continue; end if;
    update public.yearend_log set status = case when coalesce((e ->> 'ok')::boolean, false) then 'ok' else 'fail' end,
           error = left(coalesce(e ->> 'error', ''), 200), message_id = left(coalesce(e ->> 'message_id', ''), 80)
     where id = (e ->> 'log_id')::uuid and status = 'wait';
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.yearend_record(jsonb) from public, anon;
grant execute on function public.yearend_record(jsonb) to authenticated;

/* 보낸 기록 — 묶음마다(번호 · 이름 없음) */
create or replace function public.yearend_log_list(p_year integer default null, p_limit integer default 50)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(z order by z ->> 'at' desc) from (
      select jsonb_build_object('batch', g.batch_id, 'at', min(g.created_at), 'by', min(g.created_by), 'year', min(g.year), 'channel', min(g.channel), 'test', bool_or(g.test),
               'people', count(distinct g.student_id), 'msgs', count(*), 'parent', count(*) filter (where g.target = 'parent'), 'student', count(*) filter (where g.target = 'student'),
               'ok', count(*) filter (where g.status = 'ok'), 'fail', count(*) filter (where g.status = 'fail'), 'wait', count(*) filter (where g.status = 'wait')) z
        from public.yearend_log g
       where p_year is null or g.year = p_year
       group by g.batch_id
       order by min(g.created_at) desc
       limit greatest(1, least(coalesce(p_limit, 50), 200))) q), '[]'::jsonb) end;
$$;
revoke all on function public.yearend_log_list(integer, integer) from public, anon;
grant execute on function public.yearend_log_list(integer, integer) to authenticated;

/* ---------- 7. 러닝노트 — 「1월 마라톤으로 이어 달리기」 띠의 신청 링크 · 마감일만 (링크 코드가 맞을 때) ---------- */
create or replace function public.hub_yearend_info(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c jsonb := public._yearend_cfg();
begin
  if coalesce(p_code, '') !~ '^[A-Za-z0-9]{20,64}$' or not exists (select 1 from public.student_links where hub_code = p_code or student_code = p_code) then return null; end if;
  return jsonb_build_object('apply', c ->> 'apply', 'deadline', c ->> 'deadline');
end;
$$;
revoke all on function public.hub_yearend_info(text) from public;
grant execute on function public.hub_yearend_info(text) to anon, authenticated;

/* ---------- 확인 — 모두 true ---------- */
select '표 2개' as what, (to_regclass('public.yearend_stats') is not null and to_regclass('public.yearend_log') is not null)::text as ok
union all select '설정 yearend', (exists (select 1 from public.app_settings where key = 'yearend' and value ? 'tpl'))::text
union all select '직원 함수', (to_regprocedure('public.yearend_prepare(integer,text,jsonb,boolean,text)') is not null and to_regprocedure('public.yearend_link_save(jsonb)') is not null
                              and to_regprocedure('public.yearend_lookup(bigint[],integer)') is not null and to_regprocedure('public.yearend_stats_save(integer,jsonb)') is not null)::text
union all select '러닝노트 함수', (to_regprocedure('public.hub_yearend_info(text)') is not null)::text
union all select '밤 막기 함수', (to_regprocedure('public._yearend_night()') is not null)::text;
