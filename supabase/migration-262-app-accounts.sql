/* ============================================================
   migration-262 — 학생 한 명 · 앱 계정 여러 개 (20270101g · 261 다음 · 다시 실행해도 안전 · 앱 기록 원본 · 학생 사진은 건드리지 않음 · 문자 · 알림톡 없음)
   그다음 함수 app-sync 다시 배포(이 SQL 이 먼저 — 함수는 app_sync_olds 가 없으면 예전처럼 지금 계정만 받음)

   문제: 코치룸 학생 한 명에 앱 계정은 하나만 이어져(student_links.app_user_id) 학생이 앱 계정을 새로 만든 뒤
         「번호 바꾸기」(app_link_set) · 「새 앱 계정 · 같은 번호」 연결(app_relink_set)을 하면 기록 저장본(app_records · 학생당 한 줄)을
         새 계정으로만 다시 받아 예전 계정 기록(12월 과제 · 영상 · 피드백)이 러닝노트 · 코치룸 · 서버 셈에서 모두 사라졌다.
         예전 연결은 student_app_hist 에 남기만 했고, 「번호 바꾸기」는 그것도 남기지 않았다.
         명단 맞추기(app_roster_auto_save · 134)는 「이름이 같아도 앱 학생번호가 다르면 다른 학생」으로 새로 만들어
         같은 학생(이름 · 학생 번호 · 학부모 번호 같음)이 새 앱 계정으로 들어오면 한 사람이 둘이 됐다. 가져오기(app_roster_import · 107)는 「겹침 의심」으로 건너뛰기만 했다.

   1. 예전 계정도 같이 받기 — app_sync_olds(학생 id 들) → 학생마다 예전 앱 학생번호(student_app_hist · 지금 다른 학생에 붙은 번호 · 「잘못 넣은 번호」는 뺌)
      함수 app-sync 가 지금 계정과 같이 받아 한 기록으로 합쳐 저장(combineAccounts) → 저장본 하나를 읽는 모든 곳(러닝노트 · 코치룸 · 서버 셈)이 같은 기록
   2. 「번호 바꾸기」(app_link_set) — 예전 번호를 student_app_hist 에 남김(why staff_set · 같이 받음) · p_keep_old = false 면 why 'wrong'(잘못 넣은 번호 · 같이 받지 않음)
      저장본은 지우지 않음(다음 받기에서 함수가 두 계정을 처음부터 다시 받아 덮음) · 잘못 넣은 번호 · 연결 풀기 · 처음 연결은 102 그대로
   3. 명단 맞추기 · 가져오기 — 이름 + 번호(학생 · 학부모 · 학부모2 중 하나 · 10자리 이상)가 같은 재원 학생이 하나뿐이고 그 학생이 다른 앱 계정에 이어져 있으면
      새 학생을 만들지 않고 「새 앱 계정 · 같은 번호」(245 의 app_relink 흐름 · 「앱 연결 필요」 목록)로 — 그 반 · 앱 명단 줄은 app_relink_src 에 둠
      [이 학생에 연결] → 새 계정으로 잇고 예전 계정은 같이 받음 · 그 반이 기본 반이 아니면 추가 반으로 · [다른 학생] → 예전 명단 맞추기처럼 그 반 새 학생으로
      이름 + 번호가 같은 학생이 여럿이면 어느 학생인지 몰라 묻지 않고 예전 규칙 그대로(자동으로 합치지 않음 · 이름이 다른 형제는 처음부터 해당 없음)
   4. 학생 카드 앱 연결 칸(app_link_info) — 같이 받는 예전 계정 번호(olds)
   지우는 문장: app_link_set 의 저장본 지우기(102 부터 있던 것 · 이제 잘못 넣은 번호 · 연결 풀기 · 처음 연결 때만) 하나 · 학생 · 사진 · 앱 원본은 지우지 않음
   되돌리기: 화면 · 함수는 git revert 후 app-sync 다시 배포 · DB 는 102 의 app_link_set · 107 의 app_roster_preview · app_roster_import · 134 의 app_roster_auto_save ·
            140 의 roster_fix_note · 245 의 app_relink_set · 104 의 app_link_info 를 다시 실행(app_sync_olds · 칸은 남아도 안 씀)
   ============================================================ */

/* ---------- 0. 칸 ---------- */
alter table public.student_links add column if not exists app_relink_src jsonb;     -- 「새 앱 계정 · 같은 번호」가 온 반 · 앱 명단 줄 { cls, name, grade, phone, parent } (화면에 번호를 돌려주지 않음)

/* ---------- 1. 예전 계정 (함수 app-sync · 서버만) ---------- */
create or replace function public._app_olds(p_student uuid)
returns bigint[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct h.app_user_id order by h.app_user_id), '{}'::bigint[])
    from public.student_app_hist h join public.student_links l on l.student_id = h.student_id
   where h.student_id = p_student and h.app_user_id is distinct from l.app_user_id and coalesce(h.why, '') <> 'wrong'
     and not exists (select 1 from public.student_links o where o.app_user_id = h.app_user_id and o.student_id <> h.student_id)
     and not exists (select 1 from public.student_app_hist w where w.student_id = h.student_id and w.app_user_id = h.app_user_id and w.why = 'wrong' and w.until > h.until);
$$;
revoke all on function public._app_olds(uuid) from public, anon, authenticated;

create or replace function public.app_sync_olds(p_ids uuid[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'uids', to_jsonb(x.u))), '[]'::jsonb)
    from (select s.id, public._app_olds(s.id) u from public.students s where s.id = any(coalesce(p_ids, '{}'::uuid[]))) x
   where cardinality(x.u) > 0;
$$;
revoke all on function public.app_sync_olds(uuid[]) from public, anon, authenticated;
grant execute on function public.app_sync_olds(uuid[]) to service_role;

/* ---------- 2. 번호 바꾸기 (102 를 고침 · p_keep_old 더함 — 화면이 안 보내면 같이 받음) ---------- */
drop function if exists public.app_link_set(uuid, bigint);
create or replace function public.app_link_set(p_student uuid, p_user bigint, p_keep_old boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare old bigint; who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  if not exists (select 1 from public.students where id = p_student) then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  if p_user is not null and (p_user <= 0 or exists (select 1 from public.student_links o where o.app_user_id = p_user and o.student_id <> p_student)) then
    return jsonb_build_object('ok', false, 'reason', case when p_user <= 0 then 'input' else 'taken' end);
  end if;
  insert into public.student_links (student_id) values (p_student) on conflict (student_id) do nothing;
  select app_user_id into old from public.student_links where student_id = p_student;
  /* 예전 번호 기록 — 새 번호로 바꿀 때만(연결 풀기는 그대로) · 잘못 넣은 번호면 'wrong'(같이 받지 않음) */
  if old is not null and p_user is not null and old <> p_user then
    insert into public.student_app_hist (student_id, app_user_id, by_email, why) values (p_student, old, who, case when coalesce(p_keep_old, true) then 'staff_set' else 'wrong' end);
  end if;
  update public.student_links set app_user_id = p_user, app_user_by = case when p_user is null then '' else 'staff' end, app_user_at = now(),
         app_link_state = case when p_user is null then 'need' else 'ok' end, app_link_cands = '[]'::jsonb, app_fill_at = null
   where student_id = p_student;
  /* 저장본 — 같은 학생 새 계정이면 지우지 않음(함수 app-sync 가 예전 계정 목록이 바뀐 것을 보고 두 계정을 처음부터 다시 받아 덮음) ·
     잘못 넣은 번호 · 연결 풀기는 102 그대로(그 번호로 받은 저장본은 그 학생 기록이 아니라서) */
  if old is distinct from p_user and (p_user is null or old is null or not coalesce(p_keep_old, true)) then
    delete from public.app_records where student_id = p_student;
  elsif old is distinct from p_user then
    update public.app_records set next_try = null where student_id = p_student;      -- 다음 받기에 바로
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.app_link_set(uuid, bigint, boolean) from public, anon;
grant execute on function public.app_link_set(uuid, bigint, boolean) to authenticated;

/* ---------- 3. 같은 학생 · 새 앱 계정 찾기 — 하나뿐일 때만 그 학생 ---------- */
create or replace function public._same_new_acct(p_name text, p_phone text, p_parent text, p_uid bigint)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare ids uuid[];
begin
  select array_agg(s.id) into ids
    from public.students s join public.student_links l on l.student_id = s.id
   where not s.archived and s.merged_into is null
     and public._name_key(s.name) = public._name_key(p_name)
     and l.app_user_id is not null and l.app_user_id <> p_uid
     and exists (select 1 from unnest(array[public._digits(p_phone), public._digits(p_parent)]) d(v)
                  where length(d.v) >= 10 and d.v in (public._digits(s.student_phone), public._digits(s.parent_phone), public._digits(s.parent_phone2)));
  return case when cardinality(ids) = 1 then ids[1] end;
end;
$$;
revoke all on function public._same_new_acct(text, text, text, bigint) from public, anon, authenticated;

/* 「새 앱 계정 · 같은 번호」로 보냄 — 이미 다른 새 계정을 묻고 있으면 그대로(먼저 온 것부터) */
create or replace function public._relink_ask(p_student uuid, p_uid bigint, p_src jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.student_links set app_relink_uid = p_uid, app_relink_at = now(), app_relink_src = p_src
   where student_id = p_student and (app_relink_uid is null or app_relink_uid = p_uid);
  return found;
end;
$$;
revoke all on function public._relink_ask(uuid, bigint, jsonb) from public, anon, authenticated;

/* 기록 종류에 relink 더하기 (140 을 고침) */
create or replace function public.roster_fix_note(p_kind text, p_n integer default 1)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('run', 'created', 'cand', 'have', 'err_roster', 'err_save', 'skip_off', 'share', 'relink') or coalesce(p_n, 0) <= 0 then return; end if;
  insert into public.roster_fix_log (day, kind, n, last_at) values ((now() at time zone 'Asia/Seoul')::date, p_kind, p_n, now())
  on conflict (day, kind) do update set n = public.roster_fix_log.n + excluded.n, last_at = now();
  delete from public.roster_fix_log where day < (now() at time zone 'Asia/Seoul')::date - 60;
end;
$$;
revoke all on function public.roster_fix_note(text, integer) from public, anon, authenticated;
grant execute on function public.roster_fix_note(text, integer) to service_role;

/* 명단 맞추기 (134 를 고침 — 이름 + 번호 같은 학생 · 새 앱 계정이면 새로 만들지 않고 「새 앱 계정 · 같은 번호」로) */
create or replace function public.app_roster_auto_save(p_class text, p_app_class bigint, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; uid bigint; nm text; nid uuid; same uuid; n_new int := 0; n_have int := 0; n_cand int := 0; n_err int := 0; n_rel int := 0;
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
    /* 262 — 이름 + 번호가 같은 재원 학생(하나뿐)이 다른 앱 계정에 이어져 있음 → 새 앱 계정 · 같은 번호(묻기) */
    same := public._same_new_acct(nm, r ->> 'phone', r ->> 'parent', uid);
    if same is not null then
      perform public._relink_ask(same, uid, jsonb_build_object('cls', p_class, 'name', nm, 'grade', left(coalesce(r ->> 'grade', ''), 10), 'phone', public._digits(r ->> 'phone'), 'parent', public._digits(r ->> 'parent')));
      n_rel := n_rel + 1;
      continue;
    end if;
    /* 이름이 같고 아직 앱 학생번호가 없는 재원 학생 → 같은 사람일 수 있어 넣지 않고 후보로 */
    same := null;
    select s.id into same from public.students s left join public.student_links l on l.student_id = s.id
     where not s.archived and replace(s.name, ' ', '') = replace(nm, ' ', '') and l.app_user_id is null limit 1;
    if same is not null then
      perform public._roster_cand(same, uid);
      n_cand := n_cand + 1;
      continue;
    end if;
    /* 새 학생 — 이름이 같은 허브 학생이 있어도 번호가 다르면 다른 학생 */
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
  perform public.roster_fix_note('relink', n_rel);
  perform public.roster_fix_note('err_save', n_err);
  return jsonb_build_object('ok', true, 'created', n_new, 'cand', n_cand, 'have', n_have, 'relink', n_rel, 'err', n_err);
end;
$$;
revoke all on function public.app_roster_auto_save(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.app_roster_auto_save(text, bigint, jsonb) to service_role;

/* 가져오기 미리보기 (107 을 고침) — relink: 이름 + 번호 같은 재원 학생(하나뿐)이 다른 앱 계정에 이어져 있음 → 넣지 않고 「새 앱 계정 · 같은 번호」로 */
create or replace function public.app_roster_preview(p_class text, p_rows jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb; out jsonb := '[]'::jsonb; uid bigint; nm text; ph text; pa text; sid uuid; sname text; scls text; st text; why text;
  n_new int := 0; n_have int := 0; n_sus int := 0; n_rel int := 0;
begin
  if not public.is_staff() then raise exception '운영진만 할 수 있습니다'; end if;
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) limit 500 loop
    uid := case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end;
    nm := btrim(coalesce(r ->> 'name', ''));
    if uid is null or nm = '' then continue; end if;
    ph := public._digits(r ->> 'phone'); pa := public._digits(r ->> 'parent');
    sid := null; why := ''; st := 'new'; sname := ''; scls := '';
    select s.id, s.name, s.class_name into sid, sname, scls from public.student_links l join public.students s on s.id = l.student_id
     where l.app_user_id = uid limit 1;
    if sid is not null then
      st := case when scls = p_class or exists (select 1 from public.class_members m where m.class_name = p_class and m.student_id = sid) then 'same' else 'linked' end;
    else
      sid := public._same_new_acct(nm, ph, pa, uid);
      if sid is not null then
        select s.name, s.class_name into sname, scls from public.students s where s.id = sid;
        st := 'relink'; why := 'new_account';
      else
        select s.id, s.name, s.class_name,
               case when (length(ph) >= 9 and ph in (public._digits(s.student_phone), public._digits(s.parent_phone), public._digits(s.parent_phone2)))
                      or (length(pa) >= 9 and pa in (public._digits(s.student_phone), public._digits(s.parent_phone), public._digits(s.parent_phone2))) then 'name_phone' else 'name' end
          into sid, sname, scls, why
          from public.students s
         where not s.archived and replace(s.name, ' ', '') = replace(nm, ' ', '')
         order by 4 desc limit 1;
        if sid is not null then st := 'suspect'; end if;
      end if;
    end if;
    if st = 'new' then n_new := n_new + 1; elsif st = 'suspect' then n_sus := n_sus + 1; elsif st = 'relink' then n_rel := n_rel + 1; else n_have := n_have + 1; end if;
    out := out || jsonb_build_object('uid', uid, 'name', left(nm, 40), 'grade', left(coalesce(r ->> 'grade', ''), 10), 'status', st, 'why', why,
                                     'student', case when sid is not null then jsonb_build_object('id', sid, 'name', sname, 'class', scls) end);
  end loop;
  return jsonb_build_object('ok', true, 'new', n_new, 'have', n_have, 'suspect', n_sus, 'relink', n_rel, 'rows', out);
end;
$$;
revoke all on function public.app_roster_preview(text, jsonb) from public, anon;
grant execute on function public.app_roster_preview(text, jsonb) to authenticated;

/* 가져오기 (107 을 고침) — relink 줄은 새로 만들지 않고 「새 앱 계정 · 같은 번호」로(그 반 · 명단 줄을 같이 둠) */
create or replace function public.app_roster_import(p_class text, p_app_class bigint, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pv jsonb; r jsonb; me text := coalesce(auth.jwt() ->> 'email', ''); src jsonb; nid uuid; cname text := btrim(coalesce(p_class, ''));
  n_new int := 0; n_add int := 0; n_skip int := 0; n_rel int := 0; c public.classes;
begin
  if not public.is_staff() then raise exception '운영진만 할 수 있습니다'; end if;
  if cname = '' or length(cname) > 30 then raise exception '반 이름을 30자 안으로 적어 주세요'; end if;
  select * into c from public.classes where name = cname;
  if not found then
    insert into public.classes (name, kind, use_time, use_consult, use_mogo, send_on, app_class_id) values (cname, 'online', false, false, false, false, p_app_class);
  else
    if c.archived then raise exception '‘%’ 반은 보관된 반입니다. 먼저 되살려 주세요', cname; end if;
    update public.classes set app_class_id = coalesce(app_class_id, p_app_class) where name = cname;
  end if;
  pv := public.app_roster_preview(cname, p_rows);
  for r in select * from jsonb_array_elements(pv -> 'rows') loop
    if r ->> 'status' in ('new', 'relink') then
      select x into src from jsonb_array_elements(p_rows) x where x ->> 'uid' = r ->> 'uid' limit 1;
    end if;
    if r ->> 'status' = 'new' then
      insert into public.students (name, grade, class_name, student_phone, parent_phone, start_on)
      values (r ->> 'name', coalesce(r ->> 'grade', ''), cname, public._digits(src ->> 'phone'), public._digits(src ->> 'parent'), (now() at time zone 'Asia/Seoul')::date)
      returning id into nid;
      insert into public.student_links (student_id) values (nid) on conflict (student_id) do nothing;
      update public.student_links set app_user_id = (r ->> 'uid')::bigint, app_user_by = 'roster', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
       where student_id = nid;
      n_new := n_new + 1;
    elsif r ->> 'status' = 'relink' then
      perform public._relink_ask((r -> 'student' ->> 'id')::uuid, (r ->> 'uid')::bigint,
                                 jsonb_build_object('cls', cname, 'name', r ->> 'name', 'grade', coalesce(r ->> 'grade', ''), 'phone', public._digits(src ->> 'phone'), 'parent', public._digits(src ->> 'parent'), 'by', me));
      n_rel := n_rel + 1;
    elsif r ->> 'status' = 'linked' then
      insert into public.class_members (class_name, student_id, app_class_id, added_by) values (cname, (r -> 'student' ->> 'id')::uuid, p_app_class, me)
      on conflict (class_name, student_id) do nothing;
      n_add := n_add + 1;
    elsif r ->> 'status' = 'suspect' then
      n_skip := n_skip + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'created', n_new, 'added', n_add, 'skipped', n_skip, 'relink', n_rel, 'same', (select count(*) from jsonb_array_elements(pv -> 'rows') x where x ->> 'status' = 'same'));
end;
$$;
revoke all on function public.app_roster_import(text, bigint, jsonb) from public, anon;
grant execute on function public.app_roster_import(text, bigint, jsonb) to authenticated;

/* 「새 앱 계정 · 같은 번호」 (245 를 고침) — 명단 맞추기 · 가져오기에서 온 줄이면
   [이 학생에 연결] → 새 계정으로 잇고(예전 계정은 student_app_hist · 같이 받음) 그 반이 기본 반이 아니면 추가 반으로
   [다른 학생] → 그 반 새 학생으로(예전 명단 맞추기 · 가져오기와 같게) · 그 밖(현강 반 배정에서 온 줄)은 245 그대로 */
create or replace function public.app_relink_set(p_student uuid, p_uid bigint, p_same boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text := coalesce(auth.jwt() ->> 'email', ''); src jsonb; cl text; nid uuid; base text;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if not exists (select 1 from public.student_links where student_id = p_student and app_relink_uid = p_uid) then
    raise exception '이미 처리했거나 바뀌었습니다. 새로고침해 주세요.';
  end if;
  select app_relink_src into src from public.student_links where student_id = p_student;
  cl := nullif(btrim(coalesce(src ->> 'cls', '')), '');
  if cl is not null and not exists (select 1 from public.classes k where k.name = cl and not coalesce(k.archived, false)) then cl := null; end if;
  if p_same then
    if exists (select 1 from public.student_links where app_user_id = p_uid and student_id <> p_student) then raise exception '그 앱 학생은 이미 다른 학생에 연결돼 있습니다.'; end if;
    perform public._app_relink(p_student, p_uid, who, 'new_account');
    update public.student_links set app_relink_src = null where student_id = p_student;
    select class_name into base from public.students where id = p_student;
    if cl is not null and cl is distinct from base then
      insert into public.class_members (class_name, student_id, app_class_id, added_by)
      values (cl, p_student, (select app_class_id from public.classes where name = cl), who)
      on conflict (class_name, student_id) do nothing;
    end if;
    update public.app_assign_queue set state = 'done', done_class = base, done_by = who, done_at = now(), hold = false
     where uid = p_uid and state = 'wait';
    return jsonb_build_object('ok', true, 'same', true, 'class', cl);
  end if;
  update public.student_links set app_relink_uid = null, app_relink_at = null, app_relink_src = null where student_id = p_student;
  if cl is not null and coalesce(src ->> 'name', '') <> '' and not exists (select 1 from public.student_links where app_user_id = p_uid) then
    insert into public.students (name, grade, class_name, student_phone, parent_phone, start_on)
    values (left(src ->> 'name', 40), left(coalesce(src ->> 'grade', ''), 10), cl, public._digits(src ->> 'phone'), public._digits(src ->> 'parent'), (now() at time zone 'Asia/Seoul')::date)
    returning id into nid;
    insert into public.student_links (student_id) values (nid) on conflict (student_id) do nothing;
    update public.student_links set app_user_id = p_uid, app_user_by = 'roster', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb where student_id = nid;
    return jsonb_build_object('ok', true, 'same', false, 'created', true, 'class', cl);
  end if;
  update public.app_assign_queue set hold = false, nodup = true where uid = p_uid and state = 'wait';
  return jsonb_build_object('ok', true, 'same', false);
end;
$$;
revoke all on function public.app_relink_set(uuid, bigint, boolean) from public, anon;
grant execute on function public.app_relink_set(uuid, bigint, boolean) to authenticated;

/* 「앱 연결 필요」 목록 (245 를 고침) — 「새 앱 계정 · 같은 번호」 줄에 들어온 반(new_class) · 앱 이름(명단 맞추기 · 가져오기에서 온 줄) */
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
                                'phone', coalesce(s.student_phone, ''), 'parent', coalesce(s.parent_phone, ''), 'parent2', coalesce(s.parent_phone2, ''),
                                'state', 'relink', 'why', 'new_account', 'guess', false, 'note', '', 'cands', jsonb_build_array(l.app_relink_uid), 'tried', l.app_relink_at,
                                'uid', l.app_user_id, 'new_uid', l.app_relink_uid,
                                'new_name', coalesce((select q.name from public.app_assign_queue q where q.uid = l.app_relink_uid), l.app_relink_src ->> 'name'),
                                'new_class', coalesce(l.app_relink_src ->> 'cls', ''))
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

/* ---------- 4. 학생 카드 앱 연결 칸 (104 를 고침) — 같이 받는 예전 계정 번호 ---------- */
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
                              'olds', to_jsonb(public._app_olds(p_student)))
      from public.students s left join public.student_links l on l.student_id = s.id where s.id = p_student) end;
$$;
revoke all on function public.app_link_info(uuid) from public, anon;
grant execute on function public.app_link_info(uuid) to authenticated;

-- ============================================================
--  확인 — 모두 true · 마지막 줄은 숫자만(이미 생긴 중복 의심 · 데이터는 바꾸지 않음)
-- ============================================================
select '예전 계정 같이 받기(app_sync_olds)' as what, (to_regprocedure('public.app_sync_olds(uuid[])') is not null)::text as ok
union all select '번호 바꾸기 예전 번호 기록(app_link_set 3칸)', (to_regprocedure('public.app_link_set(uuid, bigint, boolean)') is not null and to_regprocedure('public.app_link_set(uuid, bigint)') is null)::text
union all select '명단 맞추기 · 가져오기 새 앱 계정 묻기(_same_new_acct)', (to_regprocedure('public._same_new_acct(text, text, text, bigint)') is not null)::text
union all select '새 앱 계정 줄 칸(student_links.app_relink_src)', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'student_links' and column_name = 'app_relink_src')::text
union all select '이미 생긴 중복 의심 — 명단 맞추기 · 가져오기로 만든 재원 학생 중 이름 + 번호가 같은 다른 재원 학생이 있는 수(바꾸지 않음 · 학생 카드 「중복 의심」에서 합치기)',
  (select count(*) from public.students s join public.student_links l on l.student_id = s.id
    where l.app_user_by = 'roster' and not s.archived and s.merged_into is null
      and exists (select 1 from public.students o where o.id <> s.id and not o.archived and o.merged_into is null
                     and public._name_key(o.name) = public._name_key(s.name)
                     and exists (select 1 from unnest(array[public._digits(s.student_phone), public._digits(s.parent_phone)]) d(v)
                                  where length(d.v) >= 10 and d.v in (public._digits(o.student_phone), public._digits(o.parent_phone), public._digits(o.parent_phone2)))))::text;
