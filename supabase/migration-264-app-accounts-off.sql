/* ============================================================
   migration-264 — 「학생 한 명 · 앱 아이디 여러 개 합치기」 끔 · 「원래 아이디로 안내할 학생」 (20270101e · 263 다음 · 다시 실행해도 안전)
   방침: 아이디가 다르면 합치지 않는다 — 학생에게 원래 아이디로 들어오라고 안내한다(문자 · 알림톡 자동 발송 없음)
   함수 app-sync 는 다시 배포하지 않아도 됨(예전 계정 합치기 코드는 저장소에서 뺐음 · 혹시 262 판 함수가 배포돼 있어도 이 SQL 로 합칠 계정이 없음)

   1. app_sync_olds — 늘 빈 목록 '[]' (함수 app-sync 가 예전 계정을 받지 않음 · 지금 이어진 아이디 하나만)
   2. app_link_info — 「같이 받는 예전 계정」(olds) 늘 빈 목록(학생 카드에 나오지 않음)
   3. 명단 맞추기 · 가져오기(262 app_roster_auto_save · app_roster_preview · app_roster_import · _same_new_acct · _relink_ask)는 그대로
      — 이름 + 번호가 같은 학생의 새 아이디는 새 학생을 만들지 않고 「앱 연결 필요 · 새 앱 계정 · 같은 번호」 목록에 올림
   4. 그 목록 줄 = 「원래 아이디로 안내할 학생」 — [원래 아이디 안내함] 기록(누가 · 언제 · 그 새 아이디에만) app_relink_told
      목록에 원래 아이디로 마지막 제출한 날(last_sub) · 새 아이디로 들어온 앱 반(new_class · 262) · 안내 기록(told_by · told_at) · 이 줄에는 번호를 돌려주지 않음
   지우는 문장 없음 · 학생 · 앱 기록 원본 · 사진은 건드리지 않음
   되돌리기: 262 의 app_sync_olds · app_link_info · app_link_need_list 를 다시 실행(새 칸 · app_relink_told 는 남아도 안 씀)
   ============================================================ */

/* ---------- 0. 칸 — 안내 기록(그 새 아이디에만 · 다른 새 아이디가 오면 안내 전으로 보임) ---------- */
alter table public.student_links add column if not exists app_relink_told_uid bigint;
alter table public.student_links add column if not exists app_relink_told_by text;
alter table public.student_links add column if not exists app_relink_told_at timestamptz;

/* ---------- 1. 예전 계정 같이 받기 끔 (262 를 고침 · 서버만 · 이름 · 권한 그대로) ---------- */
create or replace function public.app_sync_olds(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = public as $$
  select '[]'::jsonb;
$$;
revoke all on function public.app_sync_olds(uuid[]) from public, anon, authenticated;
grant execute on function public.app_sync_olds(uuid[]) to service_role;

/* ---------- 2. 학생 카드 앱 연결 칸 (262 를 고침) — olds 늘 빈 목록 ---------- */
create or replace function public.app_link_info(p_student uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else (
    select jsonb_build_object('uid', l.app_user_id, 'by', coalesce(l.app_user_by, ''), 'at', l.app_user_at, 'state', coalesce(l.app_link_state, ''),
                              'cands', coalesce(l.app_link_cands, '[]'::jsonb), 'tried', l.app_link_tried, 'fill', l.app_fill_at,
                              'why', coalesce(l.app_link_why, ''), 'guess', coalesce(l.app_link_guess, false), 'note', coalesce(l.app_link_note, ''),
                              'share', coalesce(l.app_share_code, '') <> '',
                              'src', (select r.src from public.app_records r where r.student_id = p_student),
                              'user_fail', (select nullif(r.user_fail, '') from public.app_records r where r.student_id = p_student),
                              'old_n', (select r.old_n from public.app_records r where r.student_id = p_student and r.old_at is not null),
                              'old_first', (select r.old_first from public.app_records r where r.student_id = p_student),
                              'olds', '[]'::jsonb)
      from public.students s left join public.student_links l on l.student_id = s.id where s.id = p_student) end;
$$;
revoke all on function public.app_link_info(uuid) from public, anon;
grant execute on function public.app_link_info(uuid) to authenticated;

/* ---------- 3. 원래 아이디로 마지막 제출한 날 (지금 이어진 아이디의 저장본 · 한국 날짜) ---------- */
create or replace function public._app_last_sub(p_student uuid)
returns date language sql stable security definer set search_path = public as $$
  select max(case when coalesce(h ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}'
                  then ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date
                  when coalesce(h ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}$' then (h ->> 'submittedAt')::date end)
    from public.app_records r,
         jsonb_array_elements(case when jsonb_typeof(r.data -> 'history') = 'array' then r.data -> 'history' else '[]'::jsonb end) h
   where r.student_id = p_student;
$$;
revoke all on function public._app_last_sub(uuid) from public, anon, authenticated;

/* ---------- 4. [원래 아이디 안내함] — 누가 · 언제 (직원만 · p_on = false 면 지움) · 문자는 보내지 않음 ---------- */
create or replace function public.app_relink_told(p_student uuid, p_uid bigint, p_on boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  if not exists (select 1 from public.student_links where student_id = p_student and app_relink_uid = p_uid) then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  if coalesce(p_on, true) then
    update public.student_links set app_relink_told_uid = p_uid, app_relink_told_by = who, app_relink_told_at = now() where student_id = p_student;
  else
    update public.student_links set app_relink_told_uid = null, app_relink_told_by = null, app_relink_told_at = null where student_id = p_student;
  end if;
  return jsonb_build_object('ok', true, 'told', coalesce(p_on, true), 'by', case when coalesce(p_on, true) then who else '' end,
                            'at', case when coalesce(p_on, true) then now() end);
end;
$$;
revoke all on function public.app_relink_told(uuid, bigint, boolean) from public, anon;
grant execute on function public.app_relink_told(uuid, bigint, boolean) to authenticated;

/* ---------- 5. 「앱 연결 필요」 목록 (262 를 고침) — 새 앱 계정 줄: 번호 빼고 · 마지막 제출한 날 · 안내 기록 ---------- */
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
       where not s.archived and l.app_user_id is null and l.app_relink_uid is null
      union all
      select coalesce(s.class_name, ''), s.name,
             jsonb_build_object('id', s.id, 'name', s.name, 'class', coalesce(s.class_name, ''),
                                'phone', '', 'parent', '', 'parent2', '',
                                'state', 'relink', 'why', 'new_account', 'guess', false, 'note', '', 'cands', jsonb_build_array(l.app_relink_uid), 'tried', l.app_relink_at,
                                'uid', l.app_user_id, 'new_uid', l.app_relink_uid,
                                'new_name', coalesce((select q.name from public.app_assign_queue q where q.uid = l.app_relink_uid), l.app_relink_src ->> 'name'),
                                'new_class', coalesce(l.app_relink_src ->> 'cls', ''),
                                'last_sub', public._app_last_sub(s.id),
                                'told_by', case when l.app_relink_told_uid = l.app_relink_uid then coalesce(l.app_relink_told_by, '') else '' end,
                                'told_at', case when l.app_relink_told_uid = l.app_relink_uid then l.app_relink_told_at end)
        from public.students s join public.student_links l on l.student_id = s.id
       where not s.archived and l.app_relink_uid is not null
      union all
      select coalesce(s.class_name, ''), s.name,
             jsonb_build_object('id', s.id, 'name', s.name, 'class', coalesce(s.class_name, ''),
                                'phone', coalesce(s.student_phone, ''), 'parent', coalesce(s.parent_phone, ''), 'parent2', coalesce(s.parent_phone2, ''),
                                'state', 'lost', 'why', 'user_notfound', 'guess', false, 'note', '', 'cands', '[]'::jsonb, 'tried', r.fail_at,
                                'uid', l.app_user_id, 'last', r.fetched_at, 'fails', coalesce(r.fail_count, 0))
        from public.students s join public.student_links l on l.student_id = s.id join public.app_records r on r.student_id = s.id
       where not s.archived and l.app_user_id is not null and l.app_relink_uid is null and public._roster_lost(s.id)
    ) x), '[]'::jsonb) end;
$$;
revoke all on function public.app_link_need_list() from public, anon;
grant execute on function public.app_link_need_list() to authenticated;

-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '예전 계정 같이 받기 끔(app_sync_olds = [])' as what, (public.app_sync_olds(array(select id from public.students limit 50)) = '[]'::jsonb)::text as ok
union all select '안내 기록 칸(app_relink_told_*)', (select count(*) = 3 from information_schema.columns where table_schema = 'public' and table_name = 'student_links' and column_name in ('app_relink_told_uid', 'app_relink_told_by', 'app_relink_told_at'))::text
union all select '[원래 아이디 안내함](app_relink_told)', (to_regprocedure('public.app_relink_told(uuid, bigint, boolean)') is not null)::text
union all select '명단 맞추기 · 가져오기 새 아이디 → 목록(262 그대로)', (to_regprocedure('public._same_new_acct(text, text, text, bigint)') is not null and to_regprocedure('public._relink_ask(uuid, bigint, jsonb)') is not null)::text;
