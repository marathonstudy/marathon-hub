-- ============================================================
--  migration-134-roster-fix.sql — 20261203a · 133 다음 · 여러 번 실행해도 안전 · 그다음 함수 app-sync 다시 배포
--  온라인 반 연결 누락 고치기 — 스위치 두 개(기본 꺼짐) · 적용 반(처음엔 앱 반 163 에 연결된 허브 반만) · 오류 기록
--
--  A. 명단 맞추기 (스위치 roster)
--     함수 app-sync 가 5분마다 돌 때 하루 한 번 — 연결된 온라인 반(classes.app_class_id)의 앱 명단을 받아
--     · 그 앱 학생번호(userId)가 허브 어디에도 없으면 → 그 반 학생으로 새로 추가(student_links.app_user_id · app_user_by='roster')
--     · 이름이 같아도 앱 학생번호가 다른 허브 학생이면 → 다른 학생(새로 추가)
--     · 이름이 같은데 그 허브 학생이 아직 앱 학생번호가 없으면 → 넣지 않고 「앱 연결 필요」 후보로(이름은 보조로만)
--     · 이미 연결된 학생은 이름 · 반 · 연락처 · 링크를 건드리지 않는다(추가만)
--  B. 끊긴 연결 보이기 (스위치 lost)
--     앱 학생번호가 있는데 app_records.fail_reason = 'user_notfound' 가 3회 넘게 이어지면
--     · 코치룸 「앱 연결 필요」 숫자 · 목록에 넣는다 — 사유 「앱에서 계정을 찾을 수 없음(탈퇴 · 재가입 가능)」
--     · 러닝노트 저장본(hub_app_record)에 stale = true → 앱 숫자 옆에 「○월 ○일 기준」
--     학생 · 기록은 지우지 않는다
--  설정 app_settings 'roster_fix' = { roster, lost, target: classes | all, classes: [반 이름] }
--  오류 기록 roster_fix_log — 날짜 · 종류 · 횟수 · 마지막 시각만 (이름 · 번호 · 앱 학생번호 없음)
--  문자 · 알림톡: 새로 넣는 학생은 온라인 반(발송 꺼짐 · send_quiet)이라 나가지 않는다 · 이 SQL 은 아무것도 보내지 않는다
-- ============================================================

/* ---------- 1. 설정 (기본 꺼짐 · 처음 적용 반 = 앱 반 163 에 연결된 허브 반) ---------- */
insert into public.app_settings (key, value)
select 'roster_fix', jsonb_build_object('roster', false, 'lost', false, 'target', 'classes',
       'classes', coalesce((select jsonb_agg(name order by name) from public.classes where app_class_id = 163 and not coalesce(archived, false)), '[]'::jsonb))
on conflict (key) do nothing;

create or replace function public._roster_fix_conf()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'roster', coalesce((v ->> 'roster')::boolean, false),
    'lost', coalesce((v ->> 'lost')::boolean, false),
    'target', case when v ->> 'target' = 'all' then 'all' else 'classes' end,
    'classes', case when jsonb_typeof(v -> 'classes') = 'array' then v -> 'classes' else '[]'::jsonb end)
  from (select coalesce((select value from public.app_settings where key = 'roster_fix'), '{}'::jsonb) v) x;
$$;
revoke all on function public._roster_fix_conf() from public, anon, authenticated;

/* 이 반이 적용 대상인지 */
create or replace function public._roster_fix_class(p_class text)
returns boolean language sql stable security definer set search_path = public as $$
  select case when c ->> 'target' = 'all' then true
              else coalesce(p_class, '') in (select jsonb_array_elements_text(c -> 'classes')) end
  from (select public._roster_fix_conf() c) x;
$$;
revoke all on function public._roster_fix_class(text) from public, anon, authenticated;

/* 이 학생이 적용 대상인지 (기본 반 · 추가 반) */
create or replace function public._roster_fix_student(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case when c ->> 'target' = 'all' then true
              else exists (select 1 from public.students s where s.id = p_student and coalesce(s.class_name, '') in (select jsonb_array_elements_text(c -> 'classes')))
                or exists (select 1 from public.class_members m where m.student_id = p_student and m.class_name in (select jsonb_array_elements_text(c -> 'classes'))) end
  from (select public._roster_fix_conf() c) x;
$$;
revoke all on function public._roster_fix_student(uuid) from public, anon, authenticated;

/* 끊긴 연결 — 앱 학생번호가 있는데 앱에서 그 학생을 3회 넘게 이어서 못 찾음 (스위치 lost · 대상 반) */
create or replace function public._roster_lost(p_student uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((public._roster_fix_conf() ->> 'lost')::boolean, false)
     and exists (select 1 from public.student_links l join public.app_records r on r.student_id = l.student_id
                  where l.student_id = p_student and l.app_user_id is not null and r.fail_reason = 'user_notfound' and coalesce(r.fail_count, 0) >= 3)
     and public._roster_fix_student(p_student);
$$;
revoke all on function public._roster_lost(uuid) from public, anon, authenticated;

/* ---------- 2. 오류 기록 ---------- */
create table if not exists public.roster_fix_log (
  day     date not null,
  kind    text not null,
  n       integer not null default 0,
  last_at timestamptz not null default now(),
  primary key (day, kind)
);
alter table public.roster_fix_log enable row level security;
revoke all on public.roster_fix_log from anon, authenticated;

/* 종류: run(반 하나 확인) · created(새로 추가) · cand(이름 같음 → 후보) · have(이미 있음) · err_roster(앱 명단 못 받음) · err_save(추가 실패) · skip_off(스위치 꺼짐) */
create or replace function public.roster_fix_note(p_kind text, p_n integer default 1)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('run', 'created', 'cand', 'have', 'err_roster', 'err_save', 'skip_off') or coalesce(p_n, 0) <= 0 then return; end if;
  insert into public.roster_fix_log (day, kind, n, last_at) values ((now() at time zone 'Asia/Seoul')::date, p_kind, p_n, now())
  on conflict (day, kind) do update set n = public.roster_fix_log.n + excluded.n, last_at = now();
  delete from public.roster_fix_log where day < (now() at time zone 'Asia/Seoul')::date - 60;
end;
$$;
revoke all on function public.roster_fix_note(text, integer) from public, anon, authenticated;
grant execute on function public.roster_fix_note(text, integer) to service_role;

/* ---------- 3. 명단 맞추기 (함수 app-sync · 서버만) ---------- */
/* 오늘 확인할 반 — 스위치 켜짐 · 오늘 아직 안 함 · 온라인 반 · 앱 반 id 있음 · 적용 대상
   부르는 순간 「오늘 함」으로 적는다(5분마다 다시 돌지 않게 · 못 받은 반은 내일 다시) */
create or replace function public.app_roster_auto_due()
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb := public._roster_fix_conf(); today text := to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD');
begin
  if not (c ->> 'roster')::boolean then return '[]'::jsonb; end if;
  if coalesce((select value ->> 'day' from public.app_settings where key = 'roster_fix_run'), '') = today then return '[]'::jsonb; end if;
  insert into public.app_settings (key, value) values ('roster_fix_run', jsonb_build_object('day', today, 'at', now()))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return coalesce((select jsonb_agg(jsonb_build_object('name', k.name, 'app_class', k.app_class_id) order by k.name)
                     from public.classes k
                    where k.kind = 'online' and not coalesce(k.archived, false) and k.app_class_id is not null and public._roster_fix_class(k.name)), '[]'::jsonb);
end;
$$;
revoke all on function public.app_roster_auto_due() from public, anon, authenticated;
grant execute on function public.app_roster_auto_due() to service_role;

/* 그 반 앱 명단 p_rows [{ uid, name, grade, phone, parent }] → 새 앱 학생번호만 추가 */
create or replace function public.app_roster_auto_save(p_class text, p_app_class bigint, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; uid bigint; nm text; nid uuid; same uuid; n_new int := 0; n_have int := 0; n_cand int := 0; n_err int := 0;
begin
  if not coalesce((public._roster_fix_conf() ->> 'roster')::boolean, false) then perform public.roster_fix_note('skip_off'); return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  if not exists (select 1 from public.classes k where k.name = p_class and k.kind = 'online' and not coalesce(k.archived, false) and k.app_class_id = p_app_class)
     or not public._roster_fix_class(p_class) then
    return jsonb_build_object('ok', false, 'reason', 'class');
  end if;
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) limit 500 loop
    uid := case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end;
    nm := left(btrim(coalesce(r ->> 'name', '')), 40);
    if uid is null or uid <= 0 or nm = '' then continue; end if;
    /* 그 앱 학생번호가 이미 허브에 있음(보관 학생 포함) → 그대로 */
    if exists (select 1 from public.student_links l where l.app_user_id = uid) then n_have := n_have + 1; continue; end if;
    /* 이름이 같고 아직 앱 학생번호가 없는 재원 학생 → 같은 사람일 수 있어 넣지 않고 후보로 */
    select s.id into same from public.students s left join public.student_links l on l.student_id = s.id
     where not s.archived and replace(s.name, ' ', '') = replace(nm, ' ', '') and l.app_user_id is null limit 1;
    if same is not null then
      perform public._roster_cand(same, uid);
      n_cand := n_cand + 1;
      continue;
    end if;
    /* 새 학생 — 이름이 같은 허브 학생이 있어도 앱 학생번호가 다르면 다른 학생 */
    begin
      insert into public.students (name, grade, class_name, student_phone, parent_phone, start_on)
      values (nm, left(coalesce(r ->> 'grade', ''), 10), p_class, public._digits(r ->> 'phone'), public._digits(r ->> 'parent'), (now() at time zone 'Asia/Seoul')::date)
      returning id into nid;
      insert into public.student_links (student_id) values (nid) on conflict (student_id) do nothing;
      update public.student_links set app_user_id = uid, app_user_by = 'roster', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
       where student_id = nid;
      n_new := n_new + 1;
    exception when others then
      n_err := n_err + 1;
    end;
  end loop;
  perform public.roster_fix_note('run');
  perform public.roster_fix_note('created', n_new);
  perform public.roster_fix_note('cand', n_cand);
  perform public.roster_fix_note('have', n_have);
  perform public.roster_fix_note('err_save', n_err);
  return jsonb_build_object('ok', true, 'created', n_new, 'cand', n_cand, 'have', n_have, 'err', n_err);
end;
$$;
revoke all on function public.app_roster_auto_save(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.app_roster_auto_save(text, bigint, jsonb) to service_role;

/* ---------- 4. 「앱 연결 필요」 목록 (104 를 고침) — 끊긴 연결(state 'lost')을 더한다 ---------- */
create or replace function public.app_link_need_list()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(x.j order by x.c, x.n) from (
      select coalesce(s.class_name, '') c, s.name n,
             jsonb_build_object('id', s.id, 'name', s.name, 'class', coalesce(s.class_name, ''),
                                'phone', coalesce(s.student_phone, ''), 'parent', coalesce(s.parent_phone, ''), 'parent2', coalesce(s.parent_phone2, ''),
                                'state', coalesce(l.app_link_state, ''), 'why', coalesce(l.app_link_why, ''), 'guess', coalesce(l.app_link_guess, false),
                                'note', coalesce(l.app_link_note, ''), 'cands', coalesce(l.app_link_cands, '[]'::jsonb), 'tried', l.app_link_tried) j
        from public.students s left join public.student_links l on l.student_id = s.id
       where not s.archived and l.app_user_id is null
      union all
      select coalesce(s.class_name, ''), s.name,
             jsonb_build_object('id', s.id, 'name', s.name, 'class', coalesce(s.class_name, ''),
                                'phone', coalesce(s.student_phone, ''), 'parent', coalesce(s.parent_phone, ''), 'parent2', coalesce(s.parent_phone2, ''),
                                'state', 'lost', 'why', 'user_notfound', 'guess', false, 'note', '', 'cands', '[]'::jsonb, 'tried', r.fail_at,
                                'uid', l.app_user_id, 'last', r.fetched_at, 'fails', coalesce(r.fail_count, 0))
        from public.students s join public.student_links l on l.student_id = s.id join public.app_records r on r.student_id = s.id
       where not s.archived and l.app_user_id is not null and public._roster_lost(s.id)
    ) x), '[]'::jsonb) end;
$$;
revoke all on function public.app_link_need_list() from public, anon;
grant execute on function public.app_link_need_list() to authenticated;

/* ---------- 5. 러닝노트 저장본 (104 를 고침) — 끊긴 연결이면 stale = true (값은 그대로 · 「○월 ○일 기준」) ---------- */
create or replace function public.hub_app_record(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; r public.app_records; uid bigint;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  select l.app_user_id into uid from public.student_links l where l.student_id = s.id;
  if coalesce(s.app_share_code, '') = '' and uid is null then return null; end if;
  select * into r from public.app_records where student_id = s.id;
  if not found then return null; end if;
  if r.fail_reason = 'expired' and uid is null then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  if r.data is null or r.fetched_at is null then return null; end if;
  if r.fetched_at < now() - interval '48 hours' and (uid is null or coalesce(s.app_share_code, '') <> '') then return null; end if;
  return jsonb_build_object('ok', true, 'data', r.data, 'at', r.fetched_at,
                            'old', case when uid is not null and jsonb_typeof(r.old) = 'object' then r.old end,
                            'stale', uid is not null and public._roster_lost(s.id));
end;
$$;
revoke all on function public.hub_app_record(text) from public;
grant execute on function public.hub_app_record(text) to anon, authenticated;

/* ---------- 6. 코치룸 (직원만) ---------- */
create or replace function public.roster_fix_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return public._roster_fix_conf() || jsonb_build_object(
    'online_classes', coalesce((select jsonb_agg(jsonb_build_object('name', k.name, 'app', k.app_class_id) order by k.name)
                                  from public.classes k where k.kind = 'online' and not coalesce(k.archived, false)), '[]'::jsonb),
    'last_run', (select value ->> 'at' from public.app_settings where key = 'roster_fix_run'),
    'lost_n', (select count(*) from public.students s join public.student_links l on l.student_id = s.id
                where not s.archived and l.app_user_id is not null and public._roster_lost(s.id)));
end;
$$;
revoke all on function public.roster_fix_get() from public, anon;
grant execute on function public.roster_fix_get() to authenticated;

create or replace function public.roster_fix_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if not public.is_staff() then raise exception '직원만 바꿀 수 있습니다.'; end if;
  v := jsonb_build_object(
    'roster', coalesce((p ->> 'roster')::boolean, false),
    'lost', coalesce((p ->> 'lost')::boolean, false),
    'target', case when p ->> 'target' = 'all' then 'all' else 'classes' end,
    'classes', coalesce((select jsonb_agg(distinct btrim(c)) from jsonb_array_elements_text(case when jsonb_typeof(p -> 'classes') = 'array' then p -> 'classes' else '[]'::jsonb end) c where btrim(c) <> ''), '[]'::jsonb));
  insert into public.app_settings (key, value, updated_at, updated_by) values ('roster_fix', v, now(), who)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = who;
  return jsonb_build_object('ok', true) || v;
end;
$$;
revoke all on function public.roster_fix_set(jsonb) from public, anon;
grant execute on function public.roster_fix_set(jsonb) to authenticated;

create or replace function public.roster_fix_log7()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('day', day, 'kind', kind, 'n', n, 'last', last_at) order by day desc, kind)
                     from public.roster_fix_log where day >= (now() at time zone 'Asia/Seoul')::date - 6), '[]'::jsonb);
end;
$$;
revoke all on function public.roster_fix_log7() from public, anon;
grant execute on function public.roster_fix_log7() to authenticated;

/* ---------- 확인 표 ---------- */
select '1 설정 roster_fix (기본 꺼짐 두 개)' as what, coalesce((select (value ->> 'roster') || ' · ' || (value ->> 'lost') from public.app_settings where key = 'roster_fix'), '없음') as ok
union all select '2 처음 적용 반 (앱 반 163)', coalesce((select value ->> 'classes' from public.app_settings where key = 'roster_fix'), '없음')
union all select '3 오류 기록 표 roster_fix_log', (to_regclass('public.roster_fix_log') is not null)::text
union all select '4 명단 맞추기 app_roster_auto_due · save', (to_regprocedure('public.app_roster_auto_due()') is not null and to_regprocedure('public.app_roster_auto_save(text, bigint, jsonb)') is not null)::text
union all select '5 코치룸 roster_fix_get · set · log7', (to_regprocedure('public.roster_fix_get()') is not null and to_regprocedure('public.roster_fix_set(jsonb)') is not null and to_regprocedure('public.roster_fix_log7()') is not null)::text;
