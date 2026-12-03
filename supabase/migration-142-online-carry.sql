-- ============================================================
--  migration-142-online-carry.sql — 20261204e · 141 다음 · 여러 번 실행해도 됨 · 함수 app-sync 다시 배포(매일 명단 맞추기 뒤 옮기기)
--  이어 듣는 학생을 새 달 반으로 옮기기
--
--  문제: 지난 달(종강) 반 학생이 12월 반을 이어 듣는데 코치룸에서 아직 옛 반 — 「가져오기」는 새 학생만 넣고,
--        137 online_newmonth_move 는 「새 반에 반만 더한 학생」만 옮겨서 빠진 학생이 있었음
--  옮길 학생 = 지금 반(students.class_name)이 끝난 온라인 반(최종본 있음 · 또는 앱 반 종료일 지남) · 앱 학생번호 연결 있음 ·
--              그리고 지금 진행 중인 코치룸 온라인 반에 들어 있음 — 앱 기록(app_records.data.classes 의 진행 중 반 id = 그 반 app_class_id)
--              또는 그 반에 「반만 더한」 학생(class_members)
--  옮기기: 기본 반 = 앱 classTitle 과 같은 반(없으면 이름순 첫 반) · 나머지 진행 중 반은 겸반(class_members · 「반만 더한 반」)
--          옛 반은 지우지 않고 「지난 반」(class_members)으로 남김 — 링크 · 허브 코드 · 앱 기록 · 레벨 · 배지 · 완주증 그대로 · 학생을 새로 만들지 않음
--  옮기지 않음: 진행 중인 앱 반이 코치룸에 없는 반뿐인 학생(예: 다른 과정) — 그대로 둠
--  멈춤(137 _online_sync_frozen): 그 학생 앱 기록에 아직 안 끝난 반이 있으면 멈추지 않음(지금 듣는 반이 모두 끝났을 때만)
--  버튼 · 미리보기 없음(한 번 하고 끝날 일 — 자동으로 하고 일지에만): ① 매일 명단 맞추기 뒤 · 코치룸에서 앱 반 명단을 열 때(online_carry_auto · 함수 app-sync)
--             ② 「온라인 반 가져오기」 직후(online_newmonth_move · 직원)
--  문자 · 알림톡: 아무것도 보내지 않음 · 일지(online_final_log · 코치룸 「오늘」 설정 창)는 날짜 · 「옮김 · 반 이름」 몇 명 · 「바뀐 공유 토큰」 몇 개만
--  같은 파일 뒤쪽: 반마다 다른 공유 레포트 토큰 — 온라인 반 학생은 「지금 반」 토큰 · 예전 토큰은 「지난 반 레포트」(러닝노트 · 학부모 화면) ·
--                 현강 학생 · 손 토큰 · 종강반(최종본)은 140 규칙 그대로
--  되돌리기: git revert + 137 의 online_newmonth_move · _online_sync_frozen 다시 실행
--            (옮긴 학생을 되돌리려면 학생 카드에서 반을 바꾸면 됨 — 지난 반은 「반만 더한 반」으로 남아 있음)
-- ============================================================

/* 계획 — 학생마다 (지금 반 · 옮길 기본 반 · 겸반 · 코치룸에 없는 진행 중 앱 반 이름) · p_only 가 있으면 그 반으로 가는 학생만 */
create or replace function public._online_carry_plan(p_only text default null)
returns table(sid uuid, from_c text, to_c text, also text[], skip text[])
language plpgsql security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date;
begin
  return query
  with k as (
    select c.name, c.app_class_id::text as aid, public._online_class_meta(c.name) as mt,
           exists (select 1 from public.online_class_final f where f.class_name = c.name) as fin
      from public.classes c where c.kind = 'online' and not c.archived
  ), ks as (
    select k.name, k.aid, (k.fin or (coalesce(k.mt ->> 'close', '') ~ '^\d{4}-\d{2}-\d{2}$' and (k.mt ->> 'close')::date < t)) as ended from k
  ), st as (
    select s.id, s.class_name as cn, coalesce(r.data, '{}'::jsonb) as d
      from public.students s
      join ks on ks.name = s.class_name and ks.ended
      join public.student_links l on l.student_id = s.id and l.app_user_id is not null
      left join public.app_records r on r.student_id = s.id
     where not s.archived
  ), act as (
    select st.id, x ->> 'id' as aid, coalesce(nullif(btrim(x ->> 'title'), ''), '이름 없는 반') as title
      from st, jsonb_array_elements(case when jsonb_typeof(st.d -> 'classes') = 'array' then st.d -> 'classes' else '[]'::jsonb end) x
     where jsonb_typeof(x) = 'object'
       and coalesce(x ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and (x ->> 'closeDate')::date >= t
       and (coalesce(x ->> 'openDate', '') !~ '^\d{4}-\d{2}-\d{2}$' or (x ->> 'openDate')::date <= t + 14)
  ), tgt as (
    select distinct st.id, ks.name, ks.aid
      from st join ks on not ks.ended
     where (ks.aid is not null and exists (select 1 from act a where a.id = st.id and a.aid = ks.aid))
        or exists (select 1 from public.class_members m where m.student_id = st.id and m.class_name = ks.name)
  ), pr as (
    select st.id, st.cn, st.d,
           (select g.name from tgt g where g.id = st.id
             order by (exists (select 1 from act a where a.id = st.id and a.aid = g.aid and a.title = coalesce(st.d ->> 'classTitle', ''))) desc, g.name
             limit 1) as p
      from st
  )
  select pr.id, pr.cn, pr.p,
         coalesce((select array_agg(g.name order by g.name) from tgt g where g.id = pr.id and g.name is distinct from pr.p), '{}'::text[]),
         coalesce((select array_agg(distinct a.title) from act a where a.id = pr.id
                    and not exists (select 1 from ks where ks.aid = a.aid and not ks.ended)), '{}'::text[])
    from pr
   where (pr.p is not null or exists (select 1 from act a where a.id = pr.id))
     and (p_only is null or pr.p = p_only
          or exists (select 1 from tgt g where g.id = pr.id and g.name = p_only));
end;
$$;
revoke all on function public._online_carry_plan(text) from public, anon, authenticated;

/* 미리보기 · 실행 — p_dry 면 세기만 · 결과는 수만(이름 · 번호 없음) */
create or replace function public._online_carry_do(p_only text, p_by text, p_dry boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; x text; n int := 0; sw int := 0; multi int := 0; skip int := 0; byc jsonb := '{}'::jsonb; sk jsonb := '{}'::jsonb; frm jsonb := '{}'::jsonb;
begin
  for r in select * from public._online_carry_plan(p_only) loop
    if r.to_c is null then
      skip := skip + 1;
      foreach x in array r.skip loop sk := jsonb_set(sk, array[x], to_jsonb(coalesce((sk ->> x)::int, 0) + 1)); end loop;
      continue;
    end if;
    n := n + 1;
    byc := jsonb_set(byc, array[r.to_c], to_jsonb(coalesce((byc ->> r.to_c)::int, 0) + 1));
    frm := jsonb_set(frm, array[r.from_c || ' → ' || r.to_c], to_jsonb(coalesce((frm ->> (r.from_c || ' → ' || r.to_c))::int, 0) + 1));
    if coalesce(array_length(r.also, 1), 0) > 0 then multi := multi + 1; end if;
    if p_dry then continue; end if;
    /* 옛 반은 「지난 반」으로 남김 → 기본 반으로 옮김 → 겸반 */
    insert into public.class_members (class_name, student_id, app_class_id, added_by)
    values (r.from_c, r.sid, (select app_class_id from public.classes where name = r.from_c), left('지난 반 ' || coalesce(p_by, ''), 80))
    on conflict (class_name, student_id) do nothing;
    update public.students set class_name = r.to_c where id = r.sid;
    delete from public.class_members where class_name = r.to_c and student_id = r.sid;
    foreach x in array r.also loop
      insert into public.class_members (class_name, student_id, app_class_id, added_by)
      values (x, r.sid, (select app_class_id from public.classes where name = x), left('겸반 ' || coalesce(p_by, ''), 80))
      on conflict (class_name, student_id) do nothing;
    end loop;
    if public._share_switch(r.sid) then sw := sw + 1; end if;     /* 새 반 토큰이 받아 둔 명단에 있으면 바로 바꿈(예전 것은 지난 반 레포트로) */
  end loop;
  if not p_dry then      /* 일지 — 반별 몇 명 (반 이름만 · 학생 정보 없음) */
    for x in select k from jsonb_object_keys(byc) k loop perform public._online_final_add('carry:' || x, (byc ->> x)::int); end loop;
  end if;
  if sw > 0 then perform public.roster_fix_note('share', sw); end if;
  return jsonb_build_object('ok', true, 'dry', p_dry, 'moved', n, 'share_n', sw, 'by', byc, 'from_to', frm, 'multi', multi, 'skip', skip, 'skip_by', sk);
end;
$$;
revoke all on function public._online_carry_do(text, text, boolean) from public, anon, authenticated;

/* 「온라인 반 가져오기」 직후 (137 을 고침 · 코치룸 online-ended.js afterImport 가 부름) — 그 반으로 이어지는 학생 */
create or replace function public.online_newmonth_move(p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  if not exists (select 1 from public.classes where name = p_class and kind = 'online') then return jsonb_build_object('ok', false, 'why', 'notonline'); end if;
  v := public._online_carry_do(p_class, 'import ' || coalesce(auth.jwt() ->> 'email', ''), false);
  return v;
end;
$$;
revoke all on function public.online_newmonth_move(text) from public, anon;
grant execute on function public.online_newmonth_move(text) to authenticated;

/* 매일 명단 맞추기 뒤 · 코치룸에서 앱 반 명단을 열 때 (함수 app-sync · 서버 키) — p_class 가 null 이면 모든 반 */
create or replace function public.online_carry_auto(p_class text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_class is null then return public._online_carry_do(null, 'roster', false); end if;
  if not exists (select 1 from public.classes where name = p_class and kind = 'online') then return jsonb_build_object('ok', false, 'why', 'notonline'); end if;
  return public._online_carry_do(p_class, 'roster', false);
end;
$$;
revoke all on function public.online_carry_auto(text) from public, anon, authenticated;
grant execute on function public.online_carry_auto(text) to service_role;

/* 멈춤 (137 을 고침) — 그 학생 앱 기록에 아직 안 끝난 반이 있으면 멈추지 않음 */
create or replace function public._online_sync_frozen(p_sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with mine as (
    select s.class_name as cn from public.students s where s.id = p_sid and coalesce(s.class_name, '') <> ''
    union select m.class_name from public.class_members m where m.student_id = p_sid
  )
  select coalesce((public._online_b_conf() ->> 'freeze')::boolean, false)
     and exists (select 1 from mine)
     and not exists (select 1 from mine x
                      where not exists (select 1 from public.classes k join public.online_class_final f on f.class_name = k.name
                                         where k.name = x.cn and k.kind = 'online'))
     and not exists (select 1 from public.app_records r,
                       jsonb_array_elements(case when jsonb_typeof(r.data -> 'classes') = 'array' then r.data -> 'classes' else '[]'::jsonb end) c
                      where r.student_id = p_sid and jsonb_typeof(c) = 'object'
                        and coalesce(c ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$'
                        and (c ->> 'closeDate')::date >= (now() at time zone 'Asia/Seoul')::date);
$$;
revoke all on function public._online_sync_frozen(uuid) from public, anon, authenticated;

/* ============================================================
   반마다 다른 공유 레포트 토큰 (같은 커밋 · 20261204e)
   앱 공유 레포트 토큰은 반(수강)마다 다름 → 온라인 반 학생의 「앱에서 자세히 보기」는 늘 「지금 반」(students.class_name) 토큰
     · 명단을 받을 때마다(매일 명단 맞추기 · 코치룸 명단 보기 · 가져오기) 반별로 받아 둠(app_roster_share — 앱 반 번호 · 앱 학생번호 · 토큰)
     · 지금 반 토큰이 지금 저장된 것과 다르면 바꿈 — 예전 토큰은 지우지 않고 반 이름과 함께 「지난 반 레포트」(student_share_hist)
     · 반을 옮길 때(위 이어 듣는 학생 옮기기)도 같이
   현강 학생(온라인 반이 아닌 학생) · 손으로 넣은 현강 토큰 — 140 규칙 그대로(빈 칸만 · 명단에서 채운 것만 바뀜)
   ============================================================ */
alter table public.student_links add column if not exists app_share_class text not null default '';

create table if not exists public.app_roster_share (
  app_class_id bigint not null,
  uid          bigint not null,
  token        text not null,
  seen_at      timestamptz not null default now(),
  primary key (app_class_id, uid)
);
alter table public.app_roster_share enable row level security;
revoke all on public.app_roster_share from anon, authenticated;

create table if not exists public.student_share_hist (
  student_id uuid not null references public.students(id) on delete cascade,
  token      text not null,
  label      text not null default '',
  saved_at   timestamptz not null default now(),
  primary key (student_id, token)
);
alter table public.student_share_hist enable row level security;
revoke all on public.student_share_hist from anon, authenticated;

/* 그 학생 「지금 반」(p_class · 없으면 지금 반) 토큰 — 받아 둔 명단에서 */
create or replace function public._share_now(p_sid uuid, p_class text default null)
returns text language sql stable security definer set search_path = public as $$
  select r.token
    from public.students s
    join public.classes k on k.name = coalesce(p_class, s.class_name) and k.kind = 'online' and k.app_class_id is not null
    join public.student_links l on l.student_id = s.id and l.app_user_id is not null
    join public.app_roster_share r on r.app_class_id = k.app_class_id and r.uid = l.app_user_id
   where s.id = p_sid and not s.archived and r.token ~ '^[A-Za-z0-9_-]{8,128}$';
$$;
revoke all on function public._share_now(uuid, text) from public, anon, authenticated;

/* 바꾸기 — 지금 반 토큰과 다르면 예전 것을 「지난 반 레포트」로 남기고 바꿈 */
create or replace function public._share_switch(p_sid uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare tok text; cur text; ccls text; cn text; lab text;
begin
  tok := public._share_now(p_sid);
  if tok is null then return false; end if;
  select coalesce(l.app_share_code, ''), coalesce(l.app_share_class, '') into cur, ccls from public.student_links l where l.student_id = p_sid;
  if not found or cur = tok then return false; end if;
  if cur <> '' and public._online_sync_frozen(p_sid) then return false; end if;   /* 종강반(최종본으로 멈춘 학생) — 한 번 채운 토큰은 그대로(140 규칙) */
  select class_name into cn from public.students where id = p_sid;
  if cur <> '' then
    lab := coalesce(nullif(ccls, ''),
                    (select m.class_name from public.class_members m join public.classes k on k.name = m.class_name and k.kind = 'online'
                      where m.student_id = p_sid and m.class_name <> cn order by m.added_at desc limit 1),
                    '지난 반');
    insert into public.student_share_hist (student_id, token, label) values (p_sid, cur, lab) on conflict (student_id, token) do nothing;
  end if;
  perform set_config('mh.share_fill', '1', true);
  update public.student_links set app_share_code = tok, app_share_class = cn where student_id = p_sid;
  perform set_config('mh.share_fill', '', true);
  perform public._online_final_add('carry_tok', 1);     /* 일지 — 바뀐 공유 토큰 몇 개 */
  return true;
end;
$$;
revoke all on function public._share_switch(uuid) from public, anon, authenticated;

/* 명단 채우기 (140 + 앱 반 번호) — 받아 두고 · 온라인 반 학생은 지금 반 토큰으로 · 그 밖은 140 규칙 */
create or replace function public._app_share_fill(p_rows jsonb, p_app_class bigint)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; v_uid bigint; tok text; n int := 0; k int; x record; rest jsonb := '[]'::jsonb;
begin
  if p_app_class is null then return public._app_share_fill(p_rows); end if;
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) limit 500 loop
    v_uid := case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end;
    tok := btrim(coalesce(r ->> 'share', ''));
    if v_uid is null or v_uid <= 0 or tok !~ '^[A-Za-z0-9_-]{8,128}$' then continue; end if;
    insert into public.app_roster_share (app_class_id, uid, token) values (p_app_class, v_uid, tok)
    on conflict (app_class_id, uid) do update set token = excluded.token, seen_at = now();
    k := 0;
    for x in select l.student_id from public.student_links l join public.students s on s.id = l.student_id
              join public.classes c on c.name = s.class_name and c.kind = 'online'
             where l.app_user_id = v_uid and not s.archived loop
      k := k + 1;
      if public._share_switch(x.student_id) then n := n + 1; end if;
    end loop;
    if k = 0 then rest := rest || jsonb_build_object('uid', v_uid, 'share', tok); end if;
  end loop;
  if n > 0 then perform public.roster_fix_note('share', n); end if;
  return n + public._app_share_fill(rest);          /* 현강 학생 — 140 규칙(빈 칸만 · 손 토큰 그대로) */
end;
$$;
revoke all on function public._app_share_fill(jsonb, bigint) from public, anon, authenticated;

create or replace function public.app_roster_share_fill(p_rows jsonb, p_app_class bigint)
returns integer language sql security definer set search_path = public as $$ select public._app_share_fill(p_rows, p_app_class); $$;
revoke all on function public.app_roster_share_fill(jsonb, bigint) from public, anon, authenticated;
grant execute on function public.app_roster_share_fill(jsonb, bigint) to service_role;

create or replace function public.app_roster_share_fill_staff(p_rows jsonb, p_app_class bigint)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  return public._app_share_fill(p_rows, p_app_class);
end;
$$;
revoke all on function public.app_roster_share_fill_staff(jsonb, bigint) from public, anon;
grant execute on function public.app_roster_share_fill_staff(jsonb, bigint) to authenticated;

/* 미리보기 · 원장 버튼 없음 — 이어 듣는 학생 옮기기 · 토큰 바꾸기는 자동, 일지에만 (20261204e) */
drop function if exists public.online_carry_preview();
drop function if exists public.online_carry_run();


/* 반 시작 달(1~12) — 최종본 · 반 기간에서 · 모르면 null */
create or replace function public._class_month(p_class text)
returns integer language sql stable security definer set search_path = public as $$
  select extract(month from coalesce((select f.open_d from public.online_class_final f where f.class_name = p_class),
                                     (select p.open_d from public.online_class_period p where p.class_name = p_class)))::int;
$$;
revoke all on function public._class_month(text) from public, anon, authenticated;

/* 러닝노트 · 학부모 화면 — 「지난 반 레포트」(그 학생 것만 · 지금 토큰은 뺌 · 최근 6개) */
create or replace function public.hub_share_past(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return jsonb_build_object('m', null, 'past', '[]'::jsonb); end if;
  /* m = 지금 반 시작 달(카드 「12월 과제 원본」) · past[].m = 그 반 시작 달(「11월 ↗」) — 반 기간(137 online_class_final · online_class_period) */
  return jsonb_build_object(
    'm', public._class_month((select st.class_name from public.students st where st.id = s.id)),
    'past', coalesce((select jsonb_agg(jsonb_build_object('label', h.label, 'm', public._class_month(h.label),
                                                         'url', 'https://marathonstudy.com/share/report/' || h.token) order by h.saved_at desc)
                        from (select * from public.student_share_hist h where h.student_id = s.id and h.token <> coalesce(s.app_share_code, '')
                               order by h.saved_at desc limit 12) h), '[]'::jsonb));
end;
$$;
revoke all on function public.hub_share_past(text) from public;
grant execute on function public.hub_share_past(text) to anon, authenticated;

-- ============================================================
--  확인 — 모두 true · 마지막 줄은 다음 명단 맞추기 때 자동으로 옮길 학생 수(세기만 · 아무것도 바꾸지 않음 · 반 이름별 수만)
-- ============================================================
select '137 이 먼저 있음(online_class_final)' as what, (to_regclass('public.online_class_final') is not null)::text as ok
union all select '원장 버튼 · 미리보기 함수 없음(자동 · 일지만)', (to_regprocedure('public.online_carry_preview()') is null and to_regprocedure('public.online_carry_run()') is null)::text
union all select '반마다 토큰 · 지난 달 과제', (to_regclass('public.app_roster_share') is not null and to_regclass('public.student_share_hist') is not null and to_regprocedure('public.hub_share_past(text)') is not null)::text
union all select '가져오기 직후 · 매일 명단 뒤 옮기기', (position('_online_carry_do' in pg_get_functiondef('public.online_newmonth_move(text)'::regprocedure)) > 0
  and to_regprocedure('public.online_carry_auto(text)') is not null)::text
union all select '멈춤은 지금 듣는 반이 모두 끝났을 때만', (position('closeDate' in pg_get_functiondef('public._online_sync_frozen(uuid)'::regprocedure)) > 0)::text
union all select '다음 명단 맞추기 때 옮길 학생(세기만)', (public._online_carry_do(null, '', true) - 'dry' - 'ok')::text;
