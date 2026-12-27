/* ============================================================
   migration-245 — 앱 새 학생 반 넣기 중복 막기 · 중복 학생 합치기 (20261228m · 244 다음 · 다시 실행해도 안전 · 학생 원본 사진은 건드리지 않음)

   문제: 앱 새 학생을 「반 배정 필요」에서 반을 고르면 새 학생을 만들었다. 이미 그 반에 같은 학생(학생 · 학부모 번호 같음 ·
         예전 앱 연결이 남아 있음)이 있어도 확인 없이 만들어 한 사람이 둘이 됐다. 자동 연결은 예전 앱 연결이 있는 학생을 건너뛰어 못 잡았다.

   1. 반 고르기 전에 같은 학생 찾기 — _dup_of(이름, 학생 번호, 학부모 번호): 보관 안 한 학생 중 번호(학생 · 학부모 · 학부모2)가 같은 학생 · 이름이 같으면 위로
      · app_assign_list 줄마다 dups(이름 · 반 · 등록일 · 앱 연결 있음) — 번호는 내보내지 않음
      · app_assign_set(… p_same, p_new, p_move) — 같은 학생이면 새로 만들지 않고 그 학생에 새 앱 연결(예전 연결은 student_app_hist 에 기록)
        · 반이 다르면 p_move 일 때만 고른 반으로 옮김 · 같은 번호 학생이 있는데 p_same · p_new 둘 다 없으면 만들지 않고 reason 'dup'
      · app_assign_save(앱 반 명단 · 서버) — 번호가 같은 학생이 있으면 자동으로 만들지 않음:
        하나뿐이면 「앱 연결 확인 필요」에 「새 앱 계정 · 같은 번호」(student_links.app_relink_uid · 바로 바꾸지 않음) · 여럿이면 「반 배정 필요」에서 물음
      · app_relink_set(학생, 앱 학생번호, 같은 학생?) — [연결] 한 번 / [다른 학생] → 「반 배정 필요」로(다시 같은 번호로 묻지 않음)
      · app_link_need_list — 「새 앱 계정 · 같은 번호」 줄(why 'new_account')
   2. 이미 생긴 중복 학생 합치기
      · staff_dup_pairs() — 「중복 의심」: 같은 반 · 보관 안 함 · 학생 번호가 같은 두 학생(형제가 같은 번호를 쓸 수 있어 자동으로 합치지 않음)
      · student_merge(남길 학생, 옮길 학생) — 앱 연결 · 최신 학년 · 학교 · 수강 시작일(늦은 쪽) · 레포트 입력값(entries · 출결 · 집중도 · 코멘트 …) ·
        복습테스트 제출 · 필기 사진 · 상담 기록을 남길 학생으로(겹치면 비어 있지 않은 쪽 · 둘 다 있으면 새 쪽) → 옮긴 쪽은 지우지 않고 보관 +
        students.merged_into · extra.merge_note 「합쳐짐 → 남긴 학생 id」 · 개인 링크는 남길 학생 것 그대로 · 옮긴 쪽 링크로 열어도 남길 학생으로(_hub_student)
      · student_merges — 누가 · 언제 합쳤는지 + 되돌리기 자료 · student_merge_undo(합치기 번호) — 30일 안
   지우는 문장: 합치기에서 겹친 줄(레포트 입력값 · 복습테스트 같은 주/같은 시험)의 진 쪽만 — 그 줄은 student_merges.snap 에 통째로 남아 [합치기 취소]로 돌아온다
   되돌리기: 화면은 git revert. DB 는 [합치기 취소] · 칸 · 표가 더해지는 것뿐(예전 화면은 새 칸을 모름)
   ============================================================ */

/* ---------- 0. 칸 · 표 ---------- */
alter table public.students add column if not exists merged_into uuid;
alter table public.student_links add column if not exists app_relink_uid bigint;
alter table public.student_links add column if not exists app_relink_at timestamptz;
alter table public.app_assign_queue add column if not exists hold boolean not null default false;    -- 「새 앱 계정 · 같은 번호」로 앱 연결 확인 중(반 배정 목록에 안 나옴)
alter table public.app_assign_queue add column if not exists nodup boolean not null default false;   -- [다른 학생] — 같은 번호로 다시 묻지 않음

create table if not exists public.student_app_hist (
  id           bigserial primary key,
  student_id   uuid not null references public.students(id) on delete cascade,
  app_user_id  bigint not null,
  until        timestamptz not null default now(),
  by_email     text not null default '',
  why          text not null default ''
);
create index if not exists student_app_hist_student_idx on public.student_app_hist (student_id, until desc);
alter table public.student_app_hist enable row level security;
revoke all on public.student_app_hist from anon, authenticated;

create table if not exists public.student_merges (
  id          bigserial primary key,
  keep_id     uuid not null references public.students(id) on delete cascade,
  drop_id     uuid not null references public.students(id) on delete cascade,
  by_email    text not null default '',
  by_name     text not null default '',
  at          timestamptz not null default now(),
  undone_at   timestamptz,
  undone_by   text,
  snap        jsonb not null default '{}'::jsonb      -- 되돌리기 자료(바꾸기 전 학생 · 링크 줄 · 옮긴 줄 id · 겹쳐 빠진 줄)
);
create index if not exists student_merges_keep_idx on public.student_merges (keep_id, at desc);
alter table public.student_merges enable row level security;
revoke all on public.student_merges from anon, authenticated;

/* ---------- 1. 같은 학생 찾기 ---------- */
create or replace function public._dup_of(p_name text, p_phone text, p_parent text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'cls', x.class_name,
                  'start', coalesce(x.start_on, (x.created_at at time zone 'Asia/Seoul')::date), 'linked', x.linked, 'same_name', x.same_name)
                  order by x.same_name desc, x.created_at, x.id), '[]'::jsonb)
    from (select s.id, s.name, s.class_name, s.start_on, s.created_at, (l.app_user_id is not null) linked,
                 public._name_key(s.name) = public._name_key(p_name) same_name
            from public.students s left join public.student_links l on l.student_id = s.id
           where not s.archived and s.merged_into is null
             /* 작년 반 학생(이름 + 번호 같음)은 222 의 「작년 기록 이어 붙이기」가 따로 물음 — 두 번 묻지 않게 뺌 */
             and s.id is distinct from public._assign_prev(p_name, p_phone, p_parent)
             and exists (select 1 from unnest(array[public._digits(p_phone), public._digits(p_parent)]) d(v)
                          where length(d.v) >= 10 and d.v in (public._digits(s.student_phone), public._digits(s.parent_phone), public._digits(s.parent_phone2)))
           limit 10) x;
$$;
revoke all on function public._dup_of(text, text, text) from public, anon, authenticated;

/* 새 앱 연결 — 예전 연결은 기록으로 남김 · 앱 기록 받기는 새 앱 학생번호(student_links.app_user_id) 기준 */
create or replace function public._app_relink(p_student uuid, p_uid bigint, p_who text, p_why text)
returns void language plpgsql security definer set search_path = public as $$
declare old bigint;
begin
  select app_user_id into old from public.student_links where student_id = p_student;
  if old is not null and old <> p_uid then
    insert into public.student_app_hist (student_id, app_user_id, by_email, why) values (p_student, old, coalesce(p_who, ''), coalesce(p_why, ''));
  end if;
  update public.student_links set app_user_id = null where app_user_id = p_uid and student_id <> p_student;   -- 다른 학생에 붙어 있던 같은 앱 학생번호(합쳐진 쪽 등)
  insert into public.student_links (student_id) values (p_student) on conflict (student_id) do nothing;
  update public.student_links set app_user_id = p_uid, app_user_by = 'relink', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb,
         app_link_why = '', app_link_guess = false, app_link_note = '', app_relink_uid = null, app_relink_at = null
   where student_id = p_student;
end;
$$;
revoke all on function public._app_relink(uuid, bigint, text, text) from public, anon, authenticated;

/* ---------- 앱 반 명단 → 연결 · 자동 배정 · 배정 대기 (222 를 고침 · 같은 번호 학생이 있으면 자동으로 만들지 않음) ---------- */
create or replace function public.app_assign_save(p_app_class bigint, p_title text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r jsonb; xu bigint; nm text; cls text[]; same uuid[]; nid uuid; today date := (now() at time zone 'Asia/Seoul')::date; d jsonb; nd boolean;
  n_have int := 0; n_link int := 0; n_new int := 0; n_wait int := 0; n_dup int := 0;
begin
  perform public._cls_link_fill();
  cls := public._app_link_classes(p_app_class, p_title, today);
  if coalesce(array_length(cls, 1), 0) = 0 then return jsonb_build_object('ok', false, 'reason', 'class'); end if;
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) limit 500 loop
    xu := case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end;
    nm := left(btrim(coalesce(r ->> 'name', '')), 40);
    if xu is null or xu <= 0 or nm = '' then continue; end if;
    if exists (select 1 from public.student_links l where l.app_user_id = xu) then
      n_have := n_have + 1;
      update public.app_assign_queue set state = 'done', done_at = coalesce(done_at, now()) where app_assign_queue.uid = xu and state = 'wait';
      continue;
    end if;
    if exists (select 1 from public.app_assign_queue q where q.uid = xu and q.state <> 'wait') then continue; end if;
    nd := coalesce((select q.nodup from public.app_assign_queue q where q.uid = xu), false);
    /* 이어진 코치룸 반에 이름이 같고 앱 연결이 빈 재원 학생이 한 명 → 그 학생에 연결(예전 그대로) */
    select array_agg(s.id) into same from public.students s left join public.student_links l on l.student_id = s.id
     where not s.archived and s.class_name = any(cls) and l.app_user_id is null and public._name_key(s.name) = public._name_key(nm);
    if coalesce(array_length(same, 1), 0) = 1 then
      insert into public.student_links (student_id) values (same[1]) on conflict (student_id) do nothing;
      update public.student_links set app_user_id = xu, app_user_by = 'assign', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
       where student_id = same[1];
      delete from public.app_assign_queue q where q.uid = xu;
      n_link := n_link + 1;
      continue;
    end if;
    d := case when nd then '[]'::jsonb else public._dup_of(nm, r ->> 'phone', r ->> 'parent') end;
    /* 번호가 같은 학생이 하나 → 「앱 연결 확인 필요 · 새 앱 계정 · 같은 번호」(바로 바꾸지 않음 · [연결] 한 번) */
    if jsonb_array_length(d) = 1 then
      update public.student_links set app_relink_uid = xu, app_relink_at = coalesce(case when app_relink_uid = xu then app_relink_at end, now())
       where student_id = (d -> 0 ->> 'id')::uuid and app_user_id is distinct from xu;
      if not found then
        insert into public.student_links (student_id, app_relink_uid, app_relink_at) values ((d -> 0 ->> 'id')::uuid, xu, now()) on conflict (student_id) do nothing;
      end if;
      insert into public.app_assign_queue as q (uid, name, grade, phone, parent, app_class_id, app_title, cands, prev, seen_at, hold)
      values (xu, nm, left(coalesce(r ->> 'grade', ''), 10), public._digits(r ->> 'phone'), public._digits(r ->> 'parent'), p_app_class, left(coalesce(p_title, ''), 120), cls, null, now(), true)
      on conflict (uid) do update set name = excluded.name, grade = excluded.grade, phone = excluded.phone, parent = excluded.parent,
         app_class_id = excluded.app_class_id, app_title = excluded.app_title, cands = excluded.cands, seen_at = now(), hold = true
       where q.state = 'wait';
      n_dup := n_dup + 1;
      continue;
    end if;
    /* 이어진 코치룸 반이 하나뿐 · 같은 이름 · 같은 번호 학생이 없음 → 그 반 학생으로 */
    if array_length(cls, 1) = 1 and coalesce(array_length(same, 1), 0) = 0 and jsonb_array_length(d) = 0 and public._assign_prev(nm, r ->> 'phone', r ->> 'parent') is null then
      begin
        insert into public.students (name, grade, class_name, student_phone, parent_phone, start_on)
        values (nm, left(coalesce(r ->> 'grade', ''), 10), cls[1], public._digits(r ->> 'phone'), public._digits(r ->> 'parent'), today)
        returning id into nid;
        insert into public.student_links (student_id) values (nid) on conflict (student_id) do nothing;
        update public.student_links set app_user_id = xu, app_user_by = 'assign', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
         where student_id = nid;
        delete from public.app_assign_queue q where q.uid = xu;
        n_new := n_new + 1;
      exception when others then null;
      end;
      continue;
    end if;
    /* 반 배정 필요(같은 번호 학생이 여럿이면 거기서 「같은 학생?」) */
    insert into public.app_assign_queue as q (uid, name, grade, phone, parent, app_class_id, app_title, cands, prev, seen_at)
    values (xu, nm, left(coalesce(r ->> 'grade', ''), 10), public._digits(r ->> 'phone'), public._digits(r ->> 'parent'), p_app_class, left(coalesce(p_title, ''), 120), cls,
            public._assign_prev(nm, r ->> 'phone', r ->> 'parent'), now())
    on conflict (uid) do update set name = excluded.name, grade = excluded.grade, phone = excluded.phone, parent = excluded.parent,
       app_class_id = excluded.app_class_id, app_title = excluded.app_title, cands = excluded.cands, prev = excluded.prev, seen_at = now(), hold = false
     where q.state = 'wait';
    n_wait := n_wait + 1;
  end loop;
  return jsonb_build_object('ok', true, 'have', n_have, 'linked', n_link, 'created', n_new, 'wait', n_wait, 'dup', n_dup);
end;
$$;
revoke all on function public.app_assign_save(bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.app_assign_save(bigint, text, jsonb) to service_role;

/* 「오늘」 반 배정 필요 목록 — 줄마다 같은 번호 학생(dups · 번호는 안 보냄) · 앱 연결 확인 중(hold)은 빼고 */
create or replace function public.app_assign_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  return jsonb_build_object('ok', true,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('uid', q.uid, 'name', q.name, 'grade', q.grade,
                         'tail', right(coalesce(nullif(q.phone, ''), q.parent), 4), 'app', q.app_title,
                         'cands', (select coalesce(jsonb_agg(c order by c), '[]'::jsonb) from unnest(q.cands) c
                                    where exists (select 1 from public.classes k where k.name = c and not coalesce(k.archived, false))),
                         'prev', case when p.id is not null then jsonb_build_object('id', p.id, 'cls', p.class_name, 'left', p.archived) end,
                         'dups', case when q.nodup then '[]'::jsonb else public._dup_of(q.name, q.phone, q.parent) end,
                         'seen', q.seen_at) order by q.created_at, q.uid)
                        from public.app_assign_queue q left join public.students p on p.id = q.prev
                       where q.state = 'wait' and not q.hold), '[]'::jsonb),
    'apps', coalesce((select jsonb_agg(distinct l.app_class_id) from public.class_app_links l join public.classes k on k.name = l.class_name
                       where l.app_class_id is not null and not coalesce(k.archived, false) and (k.end_on is null or k.end_on >= (now() at time zone 'Asia/Seoul')::date)), '[]'::jsonb));
end;
$$;
revoke all on function public.app_assign_list() from public, anon;
grant execute on function public.app_assign_list() to authenticated;

/* 배정 — 같은 학생이면 새로 만들지 않고 새 앱 연결(p_same) · 반을 옮길지는 p_move · 같은 번호 학생이 있는데 아무것도 안 고르면 reason 'dup' */
drop function if exists public.app_assign_set(bigint, text, uuid);
create or replace function public.app_assign_set(p_uid bigint, p_class text, p_prev uuid default null,
                                                 p_same uuid default null, p_new boolean default false, p_move boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare q public.app_assign_queue; nid uuid; who text := coalesce(auth.jwt() ->> 'email', ''); d jsonb; sc text;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into q from public.app_assign_queue where uid = p_uid for update;
  if not found or q.state <> 'wait' then raise exception '이미 배정했거나 없는 학생입니다. 새로고침해 주세요.'; end if;
  if p_class is null and p_same is null then
    update public.app_assign_queue set state = 'skip', done_by = who, done_at = now(), hold = false where uid = p_uid;
    return jsonb_build_object('ok', true, 'skip', true);
  end if;
  if exists (select 1 from public.student_links l where l.app_user_id = p_uid) then
    update public.app_assign_queue set state = 'done', done_by = who, done_at = now() where uid = p_uid;
    raise exception '이미 코치룸 학생에 연결된 앱 학생입니다.';
  end if;
  d := case when q.nodup then '[]'::jsonb else public._dup_of(q.name, q.phone, q.parent) end;
  /* 같은 학생 — 그 학생에 새 앱 연결 */
  if p_same is not null then
    if not exists (select 1 from jsonb_array_elements(public._dup_of(q.name, q.phone, q.parent)) e where (e ->> 'id')::uuid = p_same) then
      raise exception '같은 번호 학생이 아닙니다. 새로고침해 주세요.';
    end if;
    select class_name into sc from public.students where id = p_same;
    if p_move and p_class is not null and p_class is distinct from sc then
      if not (p_class = any(q.cands)) or not exists (select 1 from public.classes k where k.name = p_class and not coalesce(k.archived, false)) then
        raise exception '그 반에는 배정할 수 없습니다.';
      end if;
      update public.students set class_name = p_class, updated_at = now() where id = p_same;
      sc := p_class;
    end if;
    perform public._app_relink(p_same, p_uid, who, 'assign_same');
    update public.app_assign_queue set state = 'done', done_class = sc, done_by = who, done_at = now(), hold = false where uid = p_uid;
    return jsonb_build_object('ok', true, 'student', p_same, 'same', true, 'class', sc);
  end if;
  if not (p_class = any(q.cands)) or not exists (select 1 from public.classes k where k.name = p_class and not coalesce(k.archived, false)) then
    raise exception '그 반에는 배정할 수 없습니다.';
  end if;
  if p_prev is null and not coalesce(p_new, false) and jsonb_array_length(d) > 0 then
    return jsonb_build_object('ok', false, 'reason', 'dup', 'dups', d);   /* 화면이 「같은 학생인가요?」를 묻는다 */
  end if;
  if p_prev is not null then
    if p_prev is distinct from q.prev then raise exception '작년 기록이 바뀌었습니다. 새로고침해 주세요.'; end if;
    update public.students set class_name = p_class, archived = false, left_on = null, updated_at = now() where id = p_prev;
    nid := p_prev;
  else
    insert into public.students (name, grade, class_name, student_phone, parent_phone, start_on)
    values (q.name, q.grade, p_class, q.phone, q.parent, (now() at time zone 'Asia/Seoul')::date)
    returning id into nid;
  end if;
  insert into public.student_links (student_id) values (nid) on conflict (student_id) do nothing;
  update public.student_links set app_user_id = p_uid, app_user_by = 'assign', app_user_at = now(), app_link_state = 'ok', app_link_cands = '[]'::jsonb
   where student_id = nid;
  update public.app_assign_queue set state = 'done', done_class = p_class, done_by = who, done_at = now(), hold = false where uid = p_uid;
  return jsonb_build_object('ok', true, 'student', nid, 'prev', p_prev is not null);
end;
$$;
revoke all on function public.app_assign_set(bigint, text, uuid, uuid, boolean, boolean) from public, anon;
grant execute on function public.app_assign_set(bigint, text, uuid, uuid, boolean, boolean) to authenticated;

/* 「새 앱 계정 · 같은 번호」 — [연결](p_same true) 한 번 · [다른 학생](false) → 반 배정 필요로(같은 번호로 다시 묻지 않음) */
create or replace function public.app_relink_set(p_student uuid, p_uid bigint, p_same boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if not exists (select 1 from public.student_links where student_id = p_student and app_relink_uid = p_uid) then
    raise exception '이미 처리했거나 바뀌었습니다. 새로고침해 주세요.';
  end if;
  if p_same then
    if exists (select 1 from public.student_links where app_user_id = p_uid and student_id <> p_student) then raise exception '그 앱 학생은 이미 다른 학생에 연결돼 있습니다.'; end if;
    perform public._app_relink(p_student, p_uid, who, 'new_account');
    update public.app_assign_queue set state = 'done', done_class = (select class_name from public.students where id = p_student), done_by = who, done_at = now(), hold = false
     where uid = p_uid and state = 'wait';
    return jsonb_build_object('ok', true, 'same', true);
  end if;
  update public.student_links set app_relink_uid = null, app_relink_at = null where student_id = p_student;
  update public.app_assign_queue set hold = false, nodup = true where uid = p_uid and state = 'wait';
  return jsonb_build_object('ok', true, 'same', false);
end;
$$;
revoke all on function public.app_relink_set(uuid, bigint, boolean) from public, anon;
grant execute on function public.app_relink_set(uuid, bigint, boolean) to authenticated;

/* 「앱 연결 필요」 목록 (134 를 고침) — 「새 앱 계정 · 같은 번호」 줄 더함 */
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
                                'uid', l.app_user_id, 'new_uid', l.app_relink_uid, 'new_name', (select q.name from public.app_assign_queue q where q.uid = l.app_relink_uid))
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


/* ---------- 2. 중복 학생 합치기 ---------- */
/* 중복 의심 — 같은 반 · 보관 안 함 · 학생 번호가 같은 두 학생 · 먼저 등록된 쪽이 a(남길 학생 기본) */
create or replace function public._dup_pairs()
returns table (a uuid, b uuid) language sql stable security definer set search_path = public as $$
  select x.id, y.id
    from public.students x join public.students y
      on y.class_name = x.class_name and y.id <> x.id
     and public._digits(y.student_phone) = public._digits(x.student_phone)
     and (x.created_at, x.id) < (y.created_at, y.id)
   where length(public._digits(x.student_phone)) >= 10
     and not x.archived and not y.archived and x.merged_into is null and y.merged_into is null
     and x.class_name <> '';
$$;
revoke all on function public._dup_pairs() from public, anon, authenticated;

create or replace function public.staff_dup_pairs()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  return jsonb_build_object('ok', true,
    'pairs', coalesce((select jsonb_agg(jsonb_build_object('cls', sa.class_name,
                 'a', jsonb_build_object('id', sa.id, 'name', sa.name, 'grade', sa.grade, 'start', sa.start_on, 'created', sa.created_at, 'linked', la.app_user_id is not null),
                 'b', jsonb_build_object('id', sb.id, 'name', sb.name, 'grade', sb.grade, 'start', sb.start_on, 'created', sb.created_at, 'linked', lb.app_user_id is not null),
                 'same_name', public._name_key(sa.name) = public._name_key(sb.name)) order by sa.class_name, sa.name)
                 from public._dup_pairs() p join public.students sa on sa.id = p.a join public.students sb on sb.id = p.b
                 left join public.student_links la on la.student_id = sa.id left join public.student_links lb on lb.student_id = sb.id), '[]'::jsonb),
    'merges', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'keep', m.keep_id, 'keep_name', k.name, 'drop', m.drop_id, 'drop_name', d.name,
                 'by', m.by_name, 'at', m.at, 'undo', m.at > now() - interval '30 days') order by m.at desc)
                 from public.student_merges m join public.students k on k.id = m.keep_id join public.students d on d.id = m.drop_id
                where m.undone_at is null and m.at > now() - interval '60 days'), '[]'::jsonb));
end;
$$;
revoke all on function public.staff_dup_pairs() from public, anon;
grant execute on function public.staff_dup_pairs() to authenticated;

/* 상담 기록 · 필기 사진 줄의 학생은 바꿀 수 없다(004 · 010) — 합치기 · 취소 함수 안에서만(app.student_merge = 1 · 그 거래 안) 바꿀 수 있게 (나머지는 그대로 복사) */
create or replace function public._note_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.author_email := lower(coalesce(auth.jwt() ->> 'email', ''));
    new.author_name  := public._staff_name();
    new.edited_by := null; new.edited_at := null;
    new.deleted_by := null; new.deleted_at := null;
    if new.followed_at is not null then new.followed_by := public._staff_name(); new.followed_at := now(); end if;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  /* 쓴 사람 · 처음 쓴 시각은 바꿀 수 없다 */
  new.author_email := old.author_email;
  new.author_name  := old.author_name;
  new.created_at   := old.created_at;
  if coalesce(current_setting('app.student_merge', true), '') <> '1' then new.student_id := old.student_id; end if;   /* 245 — 학생 합치기 · 취소 때만 */

  /* 숨기기 · 되살리기 — teacher 만 */
  if new.deleted_at is distinct from old.deleted_at then
    if not public.is_teacher() then
      raise exception '기록 삭제와 되살리기는 선생님(teacher) 계정만 할 수 있습니다.';
    end if;
    if new.deleted_at is not null then
      new.deleted_at := now(); new.deleted_by := public._staff_name();
    else
      new.deleted_by := null;
    end if;
  else
    new.deleted_by := old.deleted_by;
  end if;

  /* 확인 완료 */
  if new.followed_at is not null and old.followed_at is null then
    new.followed_at := now(); new.followed_by := public._staff_name();
  elsif new.followed_at is null then
    new.followed_by := null;
  else
    new.followed_at := old.followed_at; new.followed_by := old.followed_by;
  end if;

  /* 내용을 고쳤으면 '수정됨' */
  if new.body is distinct from old.body or new.categories is distinct from old.categories
     or new.note_date is distinct from old.note_date or new.follow_up is distinct from old.follow_up then
    new.edited_at := now(); new.edited_by := public._staff_name();
  else
    new.edited_at := old.edited_at; new.edited_by := old.edited_by;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create or replace function public._photo_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.id := old.id;
  if coalesce(current_setting('app.student_merge', true), '') <> '1' then new.student_id := old.student_id; end if;   /* 245 — 학생 합치기 · 취소 때만 */
  if coalesce(current_setting('app.class_rename', true), '') <> '1' then new.class_name := old.class_name; end if;
  new.lesson_date := old.lesson_date; new.uploaded_on := old.uploaded_on; new.path := old.path;
  new.bytes := old.bytes; new.width := old.width; new.height := old.height; new.created_at := old.created_at;
  if new.hidden_at is not null and old.hidden_at is null then
    new.hidden_at := now(); new.hidden_by := public._staff_name();
  elsif new.hidden_at is null then
    new.hidden_by := null;
  else
    new.hidden_at := old.hidden_at; new.hidden_by := old.hidden_by;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

/* 줄이 비었는지 — id · 학생 · 날짜 · 시각 · 누가 칸을 빼고 값이 모두 비었으면(null · '' · [] · {} · false · 0) */
create or replace function public._m_blank(p jsonb)
returns boolean language sql immutable as $$
  select not exists (select 1 from jsonb_each(coalesce(p, '{}'::jsonb)) e
                      where e.key not in ('id', 'student_id', 'week_start', 'test_id', 'class_name', 'created_at', 'updated_at', 'updated_by', 'created_by', 'submitted_at', 'source', 'status')
                        and e.value not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb, 'false'::jsonb, '0'::jsonb));
$$;

create or replace function public.student_merge(p_keep uuid, p_drop uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  who text := coalesce(auth.jwt() ->> 'email', ''); nm text;
  k public.students; d public.students; lk jsonb; ld jsonb; ark jsonb; snap jsonb := '{}'::jsonb;
  mv jsonb := '{}'::jsonb; lost jsonb := '{}'::jsonb; rpl jsonb := '{}'::jsonb;
  r record; o jsonb; n jsonb; win_drop boolean; mid bigint; move_app boolean;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if p_keep is null or p_drop is null or p_keep = p_drop then raise exception '남길 학생과 합칠 학생을 골라 주세요.'; end if;
  select * into k from public.students where id = p_keep for update;
  select * into d from public.students where id = p_drop for update;
  if k.id is null or d.id is null then raise exception '학생을 찾을 수 없습니다.'; end if;
  if k.archived or d.archived or k.merged_into is not null or d.merged_into is not null then raise exception '보관했거나 이미 합친 학생입니다. 새로고침해 주세요.'; end if;
  nm := coalesce((select name from public.staff where email = who), who);
  select to_jsonb(l) into lk from public.student_links l where l.student_id = p_keep;
  select to_jsonb(l) into ld from public.student_links l where l.student_id = p_drop;
  snap := jsonb_build_object('keep', to_jsonb(k), 'drop', to_jsonb(d), 'keep_link', lk, 'drop_link', ld);

  /* 레포트 입력값(같은 주) · 복습테스트 제출(같은 시험) — 겹치면 비어 있지 않은 쪽 · 둘 다 있으면 새 쪽 */
  for r in select e.id did, k2.id kid, to_jsonb(e) dj, to_jsonb(k2) kj from public.entries e left join public.entries k2 on k2.student_id = p_keep and k2.week_start = e.week_start where e.student_id = p_drop loop
    if r.kid is null then win_drop := true;
    else
      win_drop := (public._m_blank(r.kj) and not public._m_blank(r.dj)) or (public._m_blank(r.kj) = public._m_blank(r.dj) and (r.dj ->> 'updated_at')::timestamptz > (r.kj ->> 'updated_at')::timestamptz);
    end if;
    if win_drop then
      if r.kid is not null then rpl := jsonb_set(rpl, '{entries}', coalesce(rpl -> 'entries', '[]'::jsonb) || jsonb_build_array(r.kj)); delete from public.entries where id = r.kid; end if;
      update public.entries set student_id = p_keep where id = r.did;
      mv := jsonb_set(mv, '{entries}', coalesce(mv -> 'entries', '[]'::jsonb) || to_jsonb(r.did::text));
    else
      lost := jsonb_set(lost, '{entries}', coalesce(lost -> 'entries', '[]'::jsonb) || jsonb_build_array(r.dj)); delete from public.entries where id = r.did;
    end if;
  end loop;
  for r in select e.id did, k2.id kid, to_jsonb(e) dj, to_jsonb(k2) kj from public.review_submissions e left join public.review_submissions k2 on k2.student_id = p_keep and k2.test_id = e.test_id where e.student_id = p_drop loop
    win_drop := r.kid is null or (r.dj ->> 'updated_at')::timestamptz > (r.kj ->> 'updated_at')::timestamptz;
    if win_drop then
      if r.kid is not null then rpl := jsonb_set(rpl, '{review_submissions}', coalesce(rpl -> 'review_submissions', '[]'::jsonb) || jsonb_build_array(r.kj)); delete from public.review_submissions where id = r.kid; end if;
      update public.review_submissions set student_id = p_keep where id = r.did;
      mv := jsonb_set(mv, '{review_submissions}', coalesce(mv -> 'review_submissions', '[]'::jsonb) || to_jsonb(r.did::text));
    else
      lost := jsonb_set(lost, '{review_submissions}', coalesce(lost -> 'review_submissions', '[]'::jsonb) || jsonb_build_array(r.dj)); delete from public.review_submissions where id = r.did;
    end if;
  end loop;
  /* 필기 사진 · 상담 기록 — 모두 옮김(사진 파일 · 원본은 그대로 · 줄의 학생만) */
  perform set_config('app.student_merge', '1', true);
  mv := mv || jsonb_build_object('note_photos', coalesce((select jsonb_agg(id::text) from public.note_photos where student_id = p_drop), '[]'::jsonb),
                                 'student_notes', coalesce((select jsonb_agg(id::text) from public.student_notes where student_id = p_drop), '[]'::jsonb));
  update public.note_photos set student_id = p_keep where student_id = p_drop;
  update public.student_notes set student_id = p_keep where student_id = p_drop;
  perform set_config('app.student_merge', '', true);

  /* 앱 연결 — 남길 학생에 없거나 옮길 쪽이 더 새 연결이면 옮김(예전 연결은 기록) · 앱 기록 저장본도 같이 */
  move_app := (ld ->> 'app_user_id') is not null and ((lk ->> 'app_user_id') is null
              or coalesce((ld ->> 'app_user_at')::timestamptz, '-infinity') > coalesce((lk ->> 'app_user_at')::timestamptz, '-infinity'));
  if move_app then
    select to_jsonb(a) into ark from public.app_records a where a.student_id = p_keep;
    snap := snap || jsonb_build_object('keep_app', ark, 'app_moved', true);
    delete from public.app_records where student_id = p_keep;
    update public.app_records set student_id = p_keep where student_id = p_drop;
    update public.student_links set app_user_id = null where student_id = p_drop;
    perform public._app_relink(p_keep, (ld ->> 'app_user_id')::bigint, who, 'merge');
    if coalesce(ld ->> 'app_share_code', '') <> '' and coalesce(lk ->> 'app_share_code', '') = '' then
      update public.student_links set app_share_code = ld ->> 'app_share_code' where student_id = p_keep;
    end if;
  elsif (ld ->> 'app_user_id') is not null then
    insert into public.student_app_hist (student_id, app_user_id, by_email, why) values (p_keep, (ld ->> 'app_user_id')::bigint, who, 'merge_old');
    update public.student_links set app_user_id = null where student_id = p_drop;
  end if;

  /* 학년 · 학교 — 최근에 고친 쪽(비어 있지 않은 것) · 수강 시작일 — 늦은 쪽 */
  update public.students set
     grade = case when d.grade <> '' and (k.grade = '' or d.updated_at > k.updated_at) then d.grade else k.grade end,
     school = case when d.school <> '' and (k.school = '' or d.updated_at > k.updated_at) then d.school else k.school end,
     start_on = case when d.start_on is null then k.start_on when k.start_on is null then d.start_on else greatest(k.start_on, d.start_on) end,
     updated_at = now()
   where id = p_keep;
  /* 옮긴 쪽 — 지우지 않고 보관 + 「합쳐짐 → 남긴 학생 id」 · 그 쪽 개인 링크로 열면 남길 학생으로(_hub_student) */
  update public.students set archived = true, merged_into = p_keep,
         extra = coalesce(extra, '{}'::jsonb) || jsonb_build_object('merge_note', '합쳐짐 → ' || p_keep::text, 'merged_at', now()), updated_at = now()
   where id = p_drop;
  update public.app_assign_queue set prev = null where prev = p_drop;

  insert into public.student_merges (keep_id, drop_id, by_email, by_name, snap)
  values (p_keep, p_drop, who, nm, snap || jsonb_build_object('moved', mv, 'lost', lost, 'replaced', rpl))
  returning id into mid;
  return jsonb_build_object('ok', true, 'id', mid,
    'moved', (select coalesce(sum(jsonb_array_length(v)), 0) from jsonb_each(mv) x(kk, v)),
    'replaced', (select coalesce(sum(jsonb_array_length(v)), 0) from jsonb_each(rpl) x(kk, v)), 'app', move_app);
end;
$$;
revoke all on function public.student_merge(uuid, uuid) from public, anon;
grant execute on function public.student_merge(uuid, uuid) to authenticated;

/* [합치기 취소] — 30일 안 · 옮긴 줄은 원래 학생으로 · 겹쳐 빠진 줄 · 바뀐 칸은 합치기 전으로 */
create or replace function public.student_merge_undo(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.student_merges; s jsonb; t text; x jsonb; who text := coalesce(auth.jwt() ->> 'email', ''); ku bigint; du bigint;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  select * into m from public.student_merges where id = p_id for update;
  if m.id is null or m.undone_at is not null then raise exception '이미 취소했거나 없는 합치기입니다.'; end if;
  if m.at < now() - interval '30 days' then raise exception '합친 지 30일이 지나 취소할 수 없습니다.'; end if;
  s := m.snap;
  /* 옮긴 줄 → 원래 학생 */
  perform set_config('app.student_merge', '1', true);
  update public.entries set student_id = m.drop_id where id::text in (select jsonb_array_elements_text(coalesce(s -> 'moved' -> 'entries', '[]'::jsonb)));
  update public.review_submissions set student_id = m.drop_id where id::text in (select jsonb_array_elements_text(coalesce(s -> 'moved' -> 'review_submissions', '[]'::jsonb)));
  update public.note_photos set student_id = m.drop_id where id::text in (select jsonb_array_elements_text(coalesce(s -> 'moved' -> 'note_photos', '[]'::jsonb)));
  update public.student_notes set student_id = m.drop_id where id::text in (select jsonb_array_elements_text(coalesce(s -> 'moved' -> 'student_notes', '[]'::jsonb)));
  perform set_config('app.student_merge', '', true);
  /* 겹쳐서 빠졌던 줄 · 바뀌었던 남길 학생 줄 → 다시 */
  for t in select unnest(array['entries', 'review_submissions']) loop
    for x in select jsonb_array_elements(coalesce(s -> 'lost' -> t, '[]'::jsonb)) union all select jsonb_array_elements(coalesce(s -> 'replaced' -> t, '[]'::jsonb)) loop
      if t = 'entries' then insert into public.entries select * from jsonb_populate_record(null::public.entries, x) on conflict do nothing;
      else insert into public.review_submissions select * from jsonb_populate_record(null::public.review_submissions, x) on conflict do nothing; end if;
    end loop;
  end loop;
  /* 앱 연결 · 저장본 */
  ku := (s -> 'keep_link' ->> 'app_user_id')::bigint; du := (s -> 'drop_link' ->> 'app_user_id')::bigint;
  if coalesce((s ->> 'app_moved')::boolean, false) then
    update public.app_records set student_id = m.drop_id where student_id = m.keep_id;
    if s -> 'keep_app' is not null and jsonb_typeof(s -> 'keep_app') = 'object' then
      insert into public.app_records select * from jsonb_populate_record(null::public.app_records, s -> 'keep_app') on conflict (student_id) do nothing;
    end if;
  end if;
  update public.student_links set app_user_id = null where student_id in (m.keep_id, m.drop_id);
  if ku is not null then update public.student_links set app_user_id = ku, app_share_code = coalesce(s -> 'keep_link' ->> 'app_share_code', app_share_code) where student_id = m.keep_id; end if;
  if du is not null then update public.student_links set app_user_id = du where student_id = m.drop_id; end if;
  delete from public.student_app_hist where student_id = m.keep_id and why in ('merge', 'merge_old') and until >= m.at;
  /* 학생 칸 */
  update public.students set grade = s -> 'keep' ->> 'grade', school = s -> 'keep' ->> 'school', start_on = (s -> 'keep' ->> 'start_on')::date, updated_at = now() where id = m.keep_id;
  update public.students set archived = coalesce((s -> 'drop' ->> 'archived')::boolean, false), merged_into = null,
         extra = coalesce(extra, '{}'::jsonb) - 'merge_note' - 'merged_at', updated_at = now() where id = m.drop_id;
  update public.student_merges set undone_at = now(), undone_by = who where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.student_merge_undo(bigint) from public, anon;
grant execute on function public.student_merge_undo(bigint) to authenticated;

/* 개인 링크 — 합쳐진(보관된) 학생 링크로 열어도 남길 학생으로 (015 를 고침 · 몇 번 합쳐져도 끝까지) */
create or replace function public._hub_student(p_code text)
returns table (id uuid, name text, school text, grade text, class_name text,
               archived boolean, app_share_code text)
language sql stable security definer set search_path = public as $$
  with recursive hit as (
    select l.student_id sid, 0 depth from public.student_links l
     where p_code ~ '^[A-Za-z0-9]{20,64}$' and (l.hub_code = p_code or l.student_code = p_code)
    union all
    select s.merged_into, h.depth + 1 from hit h join public.students s on s.id = h.sid
     where s.merged_into is not null and s.archived and h.depth < 5
  ), last as (select sid from hit order by depth desc limit 1)
  select s.id, s.name, s.school, s.grade, s.class_name, s.archived, coalesce(l.app_share_code, '')
    from last join public.students s on s.id = last.sid left join public.student_links l on l.student_id = s.id
   limit 1;
$$;


/* ---------- 확인 (숫자만 · 이름 없음) ---------- */
select 1 as n, '칸 · 표(merged_into · app_relink_uid · student_app_hist · student_merges)' as what,
       (exists (select 1 from information_schema.columns where table_name = 'students' and column_name = 'merged_into')
        and exists (select 1 from information_schema.columns where table_name = 'student_links' and column_name = 'app_relink_uid')
        and to_regclass('public.student_merges') is not null and to_regclass('public.student_app_hist') is not null)::text as ok
union all select 2, '같은 학생 찾기 · 배정 함수(app_assign_set 6칸)',
       (to_regprocedure('public._dup_of(text,text,text)') is not null
        and to_regprocedure('public.app_assign_set(bigint,text,uuid,uuid,boolean,boolean)') is not null
        and to_regprocedure('public.app_assign_set(bigint,text,uuid)') is null
        and to_regprocedure('public.app_relink_set(uuid,bigint,boolean)') is not null)::text
union all select 3, '합치기 · 취소 함수', (to_regprocedure('public.student_merge(uuid,uuid)') is not null and to_regprocedure('public.student_merge_undo(bigint)') is not null
        and to_regprocedure('public.staff_dup_pairs()') is not null)::text
union all select 4, '지금 중복 의심 n쌍', (select count(*)::text from public._dup_pairs())
union all select 5, '앱 연결 확인 중(새 앱 계정 · 같은 번호)', (select count(*)::text from public.student_links where app_relink_uid is not null);
