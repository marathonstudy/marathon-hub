-- migration-217-trial-kind.sql — 20261225h 체험반 따로 빼기 · 체험 홈 · 체험 레포트
-- 216 다음에 실행 · 함수 배포 없음(achieve 는 216 때 다시 배포한 그대로 · 이번 화면 복사본 note-stats 만 다시 배포)
--
-- ① 반 종류 한 곳 — _cls_kind(이름) = 'trial'(이름에 「체험」 · 체험마라톤 3일 · 5일) · 'managed'(월별 · 썸머 · 윈터 마라톤 · 216 _cls_managed) · 'other'
--    화면 NoteStats.clsKind 와 같은 규칙(시험이 이름 여러 개로 같은 답인지 봄)
-- ② 앱 반 「지금 열림」 — _app_cls_live(반 목록, 날짜, 종류들) 한 곳
--    · 수강 중(_hub_enrolled · 정밀 분석 · 러닝노트 홈 · 결산) = 관리 대상만 (216 그대로) · 코치룸 반 이름에 「체험」이 있으면 수강 중으로 세지 않음
--    · 동기화 「지금 반」(_app_cls_open → _app_sync_cand.cur · 다음 받기 1시간) = 관리 대상 + 체험 — 체험 기간(3 · 5일) 동안 앱 기록을 늦지 않게
-- ③ 체험 학생 — _hub_trial(학생, 날짜): 수강 중이 아니고 · 가장 늦게 시작한 체험 반이 있고 · 그보다 늦게 시작한 관리 대상 반이 없으면 { title, from, to }
--    화면 TrialView.pick 과 같은 규칙 · 체험 학생은 「끝난 반 완주 기록」 대신 체험 홈 · 체험 레포트
-- ④ 제출률 집계(_online_calc)는 체험 반을 고르지 않음(147 · 216 그대로 + 체험 반 뺌) · 주간 우수자(_king_live)는 216 부터 관리 대상만이라 체험 제외 그대로
-- ⑤ hub_trial(링크 코드) — 체험 학생에게만: 체험 기간 · 정규반 안내 링크(설정 표 app_settings 'trial' 한 곳 · 처음 jhkoreanlab.co.kr) · 또래 비교(같은 과제를 낸 학생 기준 · 숫자만)
-- ⑥ staff_trial_list() — 코치룸 「🧪 체험반」 목록(직원만) · 체험 레포트 미리보기
-- 다시 실행해도 됨 · 맨 아래 확인 줄이 모두 true

/* ---------- ① 반 종류 ---------- */
create or replace function public._cls_kind(p_name text)
returns text language sql immutable set search_path = public as $$
  select case when coalesce(p_name, '') ~ '체험' then 'trial'
              when public._cls_managed(p_name) then 'managed'
              else 'other' end;
$$;
revoke all on function public._cls_kind(text) from public, anon, authenticated;

/* ---------- ② 앱 반 지금 열림 — 종류를 골라서 ---------- */
create or replace function public._app_cls_live(p_cls jsonb, p_day date, p_kinds text[])
returns boolean language sql immutable set search_path = public as $$
  select coalesce(bool_or(
           coalesce(m ->> 'openDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and (m ->> 'openDate')::date <= p_day
       and coalesce(m ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and (m ->> 'closeDate')::date >= p_day
       and coalesce(m ->> 'sus', '') in ('', '0')
       and public._cls_kind(c ->> 'title') = any(p_kinds)), false)
    from jsonb_array_elements(case when jsonb_typeof(p_cls) = 'array' then p_cls else '[]'::jsonb end) c
    cross join lateral (select public._mh_meta(c) m) x
   where jsonb_typeof(c) = 'object';
$$;
revoke all on function public._app_cls_live(jsonb, date, text[]) from public, anon, authenticated;

/* 193 · 216 _app_cls_open — 동기화 차례만 씀(_app_sync_cand · _app_sync_gap) → 관리 대상 + 체험 */
create or replace function public._app_cls_open(p_cls jsonb, p_day date)
returns boolean language sql immutable set search_path = public as $$
  select public._app_cls_live(p_cls, p_day, array['managed', 'trial']);
$$;
revoke all on function public._app_cls_open(jsonb, date) from public, anon, authenticated;

/* 216 _hub_enrolled — 앱 쪽은 관리 대상만(_app_cls_live) · 코치룸 반 이름에 「체험」이면 세지 않음 */
create or replace function public._hub_enrolled(p_sid uuid, p_day date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.students st join public.classes k on k.name = st.class_name
     where st.id = p_sid and not st.archived and not coalesce(k.archived, false)
       and (k.end_on is null or k.end_on >= p_day)
       and public._cls_kind(k.name) <> 'trial'
       and (k.name !~ '\d{1,2}(-\d+)?월'
            or substring(k.name from '(\d{1,2})(?:-\d+)?월')::int in (extract(month from p_day)::int, extract(month from (p_day + interval '1 month'))::int)))
  or exists (
    select 1 from public.app_records r join public.students st on st.id = r.student_id
     where r.student_id = p_sid and not st.archived and public._app_cls_live(r.cls, p_day, array['managed']));
$$;
revoke all on function public._hub_enrolled(uuid, date) from public, anon, authenticated;

/* ---------- ③ 체험 학생 ---------- */
create or replace function public._hub_trial(p_sid uuid, p_day date)
returns jsonb language sql stable security definer set search_path = public as $$
  with v as (
    select c ->> 'title' t, public._cls_kind(c ->> 'title') k, (m ->> 'openDate')::date o, (m ->> 'closeDate')::date z
      from public.app_records r
      cross join lateral jsonb_array_elements(
             (case when jsonb_typeof(r.cls) = 'array' then r.cls else '[]'::jsonb end) ||
             (case when jsonb_typeof(r.old -> 'classes') = 'array' then r.old -> 'classes' else '[]'::jsonb end)) c
      cross join lateral (select public._mh_meta(c) m) x
     where r.student_id = p_sid and jsonb_typeof(c) = 'object'
       and coalesce(m ->> 'sus', '') in ('', '0') and coalesce(c ->> 'sus', '') in ('', '0', 'false')
       and coalesce(m ->> 'openDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and coalesce(m ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$'
  )
  select case when public._hub_enrolled(p_sid, p_day) then null else (
    select jsonb_build_object('title', a.t, 'from', to_char(a.o, 'YYYY-MM-DD'), 'to', to_char(a.z, 'YYYY-MM-DD'))
      from v a
     where a.k = 'trial' and a.o <= a.z
       and not exists (select 1 from v g where g.k = 'managed' and g.o > a.o)
       and exists (select 1 from public.students st where st.id = p_sid and not st.archived)
     order by a.o desc, a.z desc limit 1) end;
$$;
revoke all on function public._hub_trial(uuid, date) from public, anon, authenticated;

/* 러닝노트 홈 화면 종류(확인 SQL · 코치룸 목록) — 'enrolled' 수강 중 · 'trial' 체험 · 'other' 그 밖(끝난 반 완주 기록 · 지난 기록) */
create or replace function public._hub_view(p_sid uuid, p_day date)
returns text language sql stable security definer set search_path = public as $$
  select case when public._hub_enrolled(p_sid, p_day) then 'enrolled'
              when public._hub_trial(p_sid, p_day) is not null then 'trial'
              else 'other' end;
$$;
revoke all on function public._hub_view(uuid, date) from public, anon, authenticated;

/* ---------- ④ 제출률 집계 — 216 _online_calc 의 반 고르기 줄에 「체험 반은 고르지 않음」 한 줄 ---------- */
do $$
declare src text; fix text;
begin
  select pg_get_functiondef('public._online_calc(uuid, date)'::regprocedure) into src;
  if position('_cls_kind(info ->> ''title'') <> ''trial''' in src) > 0 then return; end if;   /* 이미 고침 */
  fix := replace(src,
    'if g_ym = ym and (hit_off is null or public._cls_managed(info ->> ''title'') or not public._cls_managed(hit_info ->> ''title'')) then',
    'if g_ym = ym and public._cls_kind(info ->> ''title'') <> ''trial'' and (hit_off is null or public._cls_managed(info ->> ''title'') or not public._cls_managed(hit_info ->> ''title'')) then');
  if fix = src then raise exception '216 _online_calc 의 반 고르기 줄을 찾지 못했습니다 — migration-216 을 먼저 실행해 주세요'; end if;
  execute fix;
end $$;
revoke all on function public._online_calc(uuid, date) from public, anon, authenticated;

/* ---------- ⑤ 설정 표 한 곳 — 정규반 안내 링크 ---------- */
insert into public.app_settings (key, value)
values ('trial', jsonb_build_object('join_url', 'https://jhkoreanlab.co.kr'))
on conflict (key) do nothing;

/* 또래 비교 — 같은 과제(이름)를 낸 다른 학생 기준 · 과제마다 학생 한 명 한 줄 · 정답률(높을수록) · 풀이 시간(짧을수록)
   돌려줌 = 숫자만 { n(비교한 학생 수), acc(정답률 상위 %), time(풀이 시간 상위 %), pairs } · 비교할 과제가 없으면 n 0 */
create or replace function public._trial_peer(p_sid uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with mine as (
    select distinct e.v ->> 'title' t
      from public.app_records r
      cross join lateral jsonb_array_elements(
             (case when jsonb_typeof(r.data -> 'history') = 'array' then r.data -> 'history' else '[]'::jsonb end) ||
             (case when jsonb_typeof(r.old -> 'history') = 'array' then r.old -> 'history' else '[]'::jsonb end)) e(v)
     where r.student_id = p_sid and jsonb_typeof(e.v) = 'object' and coalesce(e.v ->> 'submittedAt', '') <> '' and coalesce(e.v ->> 'title', '') <> ''
  ), h as (
    select r.student_id sid, e.v ->> 'title' t, public._onum(e.v -> 'correct') k, public._onum(e.v -> 'total') n, public._onum(e.v -> 'sec') sec
      from public.app_records r
      join public.students st on st.id = r.student_id and not st.archived
      cross join lateral jsonb_array_elements(
             (case when jsonb_typeof(r.data -> 'history') = 'array' then r.data -> 'history' else '[]'::jsonb end) ||
             (case when jsonb_typeof(r.old -> 'history') = 'array' then r.old -> 'history' else '[]'::jsonb end)) e(v)
     where jsonb_typeof(e.v) = 'object' and coalesce(e.v ->> 'submittedAt', '') <> '' and (e.v ->> 'title') in (select t from mine)
  ), per as (
    select sid, t, sum(case when n > 0 and k is not null then k end) k, sum(case when n > 0 and k is not null then n end) n, avg(case when sec > 0 then sec end) sec
      from h group by sid, t
  ), me as (select * from per where sid = p_sid), oth as (select * from per where sid <> p_sid),
  acc as (
    select count(*) pairs, coalesce(sum(case when o.k / o.n < m.k / m.n then 1 when o.k / o.n = m.k / m.n then 0.5 else 0 end), 0) beat
      from me m join oth o on o.t = m.t where m.n > 0 and o.n > 0
  ), tm as (
    select count(*) pairs, coalesce(sum(case when o.sec > m.sec then 1 when o.sec = m.sec then 0.5 else 0 end), 0) beat
      from me m join oth o on o.t = m.t where m.sec > 0 and o.sec > 0
  ), ppl as (select count(distinct o.sid) n from me m join oth o on o.t = m.t)
  select jsonb_build_object(
    'n', (select n from ppl),
    'acc', (select case when pairs >= 3 then greatest(1, round(100 * (1 - beat / pairs)))::int end from acc),
    'time', (select case when pairs >= 3 then greatest(1, round(100 * (1 - beat / pairs)))::int end from tm));
$$;
revoke all on function public._trial_peer(uuid) from public, anon, authenticated;

create or replace function public.hub_trial(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; t jsonb; cfg jsonb; d date := (now() at time zone 'Asia/Seoul')::date;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  t := public._hub_trial(s.id, d);
  if t is null then return jsonb_build_object('ok', false); end if;
  select value into cfg from public.app_settings where key = 'trial';
  return jsonb_build_object('ok', true, 'trial', t,
    'url', case when coalesce(cfg ->> 'join_url', '') ~ '^https?://' then cfg ->> 'join_url' else 'https://jhkoreanlab.co.kr' end,
    'label', coalesce(cfg ->> 'join_label', ''),
    'peer', public._trial_peer(s.id));
end;
$$;
revoke all on function public.hub_trial(text) from public;
grant execute on function public.hub_trial(text) to anon, authenticated;

/* 코치룸 미리보기(admin/preview.js) — hub_trial 과 같은 값 · 직원만 */
create or replace function public.staff_trial(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t jsonb; cfg jsonb;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  t := public._hub_trial(p_student, (now() at time zone 'Asia/Seoul')::date);
  if t is null then return jsonb_build_object('ok', false); end if;
  select value into cfg from public.app_settings where key = 'trial';
  return jsonb_build_object('ok', true, 'trial', t,
    'url', case when coalesce(cfg ->> 'join_url', '') ~ '^https?://' then cfg ->> 'join_url' else 'https://jhkoreanlab.co.kr' end,
    'label', coalesce(cfg ->> 'join_label', ''), 'peer', public._trial_peer(p_student));
end;
$$;
revoke all on function public.staff_trial(uuid) from public;
grant execute on function public.staff_trial(uuid) to authenticated;

/* ---------- ⑥ 코치룸 체험반 목록 — 직원만 · 이름은 코치룸 화면에만 ---------- */
create or replace function public.staff_trial_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date; out jsonb;
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'title', x.tr ->> 'title', 'from', x.tr ->> 'from', 'to', x.tr ->> 'to',
           'done', (select count(distinct v ->> 'date') from jsonb_array_elements(
                      (case when jsonb_typeof(x.old -> 'calendar') = 'array' then x.old -> 'calendar' else '[]'::jsonb end) ||
                      (case when jsonb_typeof(x.data -> 'calendar') = 'array' then x.data -> 'calendar' else '[]'::jsonb end)) v
                     where (v ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$' and (v ->> 'date') between x.tr ->> 'from' and x.tr ->> 'to'
                       and v ->> 'status' in ('onTime', 'late')))
           order by x.tr ->> 'from' desc, x.name), '[]'::jsonb) into out
    from (select s.id, s.name, r.data, r.old, public._hub_trial(s.id, d) tr
            from public.students s join public.app_records r on r.student_id = s.id
           where not s.archived and (r.cls::text ~ '체험' or coalesce(r.old -> 'classes', '[]'::jsonb)::text ~ '체험')) x
   where x.tr is not null;
  return out;
end;
$$;
revoke all on function public.staff_trial_list() from public;
grant execute on function public.staff_trial_list() to authenticated;

/* ---------- 확인 ---------- */
select 1 as no, '반 종류 — 체험 · 관리 대상 · 그 밖' as what,
       (public._cls_kind('체험마라톤 3일') = 'trial' and public._cls_kind('12월 마라톤 고2') = 'managed' and public._cls_kind('언어와 매체 8주완성') = 'other' and public._cls_kind('윈터 마라톤') = 'managed') as ok
union all select 2, '동기화 지금 반 — 체험 반도(관리 대상 + 체험)',
       public._app_cls_open(jsonb_build_array(jsonb_build_object('title', '체험마라톤 5일', 'openDate', '2026-12-21', 'closeDate', '2026-12-25')), date '2026-12-23')
union all select 3, '수강 중 — 체험 반은 세지 않음',
       not public._app_cls_live(jsonb_build_array(jsonb_build_object('title', '체험마라톤 5일', 'openDate', '2026-12-21', 'closeDate', '2026-12-25')), date '2026-12-23', array['managed'])
union all select 4, '제출률 집계 — 체험 반을 고르지 않음', position('_cls_kind(info ->> ''title'') <> ''trial''' in pg_get_functiondef('public._online_calc(uuid, date)'::regprocedure)) > 0
union all select 5, '정규반 안내 링크(설정 표 한 곳)', exists (select 1 from public.app_settings where key = 'trial' and value ->> 'join_url' ~ '^https?://')
order by 1;
