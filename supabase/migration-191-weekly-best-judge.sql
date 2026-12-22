/* ============================================================
   migration-191 — 주간 우수자 8차: 과제 사진 판정 기준 · 판정 예시 사진 · 짧은 카드 링크 · 카드 새 디자인 (20261222f · 190 다음 · 다시 실행해도 안전)
   · 비공개 저장소 king-ref + 표 king_refs — 판정 예시 사진(지문 장악 · 오답정리 · 해당 없음 · 긴 변 768px JPG · 직원만 올리고 · 보고 · 지움)
     king_ref_list · king_ref_add · king_ref_kind · king_ref_del(직원) · king_ref_pick(함수 king-pick 만 · 종류마다 2장)
   · _king_cand — 후보마다 conf(그 상 종류 사진 확인 여부) · fids(그 종류 사진 최대 2장) · 판단 방식에 blank(빈 페이지) 더함
   · king_weeks.conf — 학생마다 두 상 확인 여부(king-pick 이 승인된 줄도 남김 · 상태는 안 바꿈 · 코치룸 경고만)
     king_conf_save · king_week_picked(함수 king-pick 만)
   · king_auto_report — 월요일 10시 자동 승인은 「확인됨 · 내용 확인」 후보만(형태만 확인 · 빈 페이지 · 확인 안 됨 · 예전 줄은 건너뜀)
   · king_links — 짧은 카드 링크(8자리 무작위 · 14일) · 직접 읽기 막음 · king_link_make · king_link_get(함수 king-send · king-card 만)
   · king_weeks.card_v + king_card_set2 — 카드 디자인 판(2 = 새 디자인) · 코치룸이 열 때 이번 주 카드를 새 디자인으로 다시 만듦
   함수 king-pick · king-send 다시 배포 · 새 함수 king-card(--no-verify-jwt)
   ============================================================ */

/* ---------- 1. 판정 예시 사진 ---------- */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('king-ref', 'king-ref', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = false;

drop policy if exists king_ref_staff_select on storage.objects;
drop policy if exists king_ref_staff_insert on storage.objects;
drop policy if exists king_ref_staff_delete on storage.objects;
create policy king_ref_staff_select on storage.objects for select to authenticated
  using (bucket_id = 'king-ref' and public.is_staff());
create policy king_ref_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'king-ref' and public.is_staff());
create policy king_ref_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'king-ref' and public.is_staff());

create table if not exists public.king_refs (
  id     bigserial primary key,
  path   text not null unique,
  kind   text not null default 'none',
  w      integer,
  h      integer,
  kb     integer,
  up_by  text not null default '',
  up_at  timestamptz not null default now(),
  at     timestamptz not null default now(),
  constraint king_refs_kind check (kind in ('text', 'wrong', 'none')),
  constraint king_refs_path check (path ~ '^ref/[A-Za-z0-9_-]{8,60}\.jpg$')
);
alter table public.king_refs enable row level security;
revoke all on table public.king_refs from public, anon, authenticated;

create or replace function public.king_ref_list()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'path', r.path, 'kind', r.kind, 'w', r.w, 'h', r.h, 'kb', r.kb, 'by', r.up_by, 'at', r.up_at) order by r.id desc)
      from public.king_refs r), '[]'::jsonb) end;
$$;
revoke all on function public.king_ref_list() from public, anon;
grant execute on function public.king_ref_list() to authenticated;

/* 올리기 — 경로 모양 · 종류 · 60장까지 */
create or replace function public.king_ref_add(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pa text := btrim(coalesce(p ->> 'path', '')); k text := coalesce(p ->> 'kind', ''); nid bigint;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'staff'); end if;
  if pa !~ '^ref/[A-Za-z0-9_-]{8,60}\.jpg$' then return jsonb_build_object('ok', false, 'reason', 'path'); end if;
  if k not in ('text', 'wrong', 'none') then return jsonb_build_object('ok', false, 'reason', 'kind'); end if;
  if (select count(*) from public.king_refs) >= 60 then return jsonb_build_object('ok', false, 'reason', 'max'); end if;
  insert into public.king_refs (path, kind, w, h, kb, up_by)
  values (pa, k,
          case when coalesce(p ->> 'w', '') ~ '^\d{1,5}$' then (p ->> 'w')::int end,
          case when coalesce(p ->> 'h', '') ~ '^\d{1,5}$' then (p ->> 'h')::int end,
          case when coalesce(p ->> 'kb', '') ~ '^\d{1,5}$' then (p ->> 'kb')::int end,
          coalesce(nullif(btrim(public._staff_name()), ''), '직원'))
  on conflict (path) do nothing
  returning id into nid;
  if nid is null then return jsonb_build_object('ok', false, 'reason', 'dup'); end if;
  return jsonb_build_object('ok', true, 'id', nid);
end;
$$;
revoke all on function public.king_ref_add(jsonb) from public, anon;
grant execute on function public.king_ref_add(jsonb) to authenticated;

create or replace function public.king_ref_kind(p_id bigint, p_kind text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'staff'); end if;
  if coalesce(p_kind, '') not in ('text', 'wrong', 'none') then return jsonb_build_object('ok', false, 'reason', 'kind'); end if;
  update public.king_refs set kind = p_kind, at = now() where id = p_id;
  return jsonb_build_object('ok', found);
end;
$$;
revoke all on function public.king_ref_kind(bigint, text) from public, anon;
grant execute on function public.king_ref_kind(bigint, text) to authenticated;

/* 지우기 — 목록에서 빼고 경로를 돌려줌(코치룸이 저장소 파일을 지움 · 예시 사진만 · 학생 원본과 상관없음) */
create or replace function public.king_ref_del(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pa text;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'staff'); end if;
  delete from public.king_refs where id = p_id returning path into pa;
  return jsonb_build_object('ok', pa is not null, 'path', pa);
end;
$$;
revoke all on function public.king_ref_del(bigint) from public, anon;
grant execute on function public.king_ref_del(bigint) to authenticated;

/* 함수 king-pick — 종류마다 최근 2장 · stamp(장수 · 마지막 번호 · 번호와 종류 전체의 지문)가 바뀌면(넣기 · 종류 바꾸기 · 지우기) 그 주 판정을 다시 봄 */
create or replace function public.king_ref_pick()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'stamp', (select count(*)::text || ':' || coalesce(max(id), 0)::text || ':' || left(md5(coalesce(string_agg(id::text || kind || to_char(at, 'YYYYMMDDHH24MISSUS'), ',' order by id), '')), 12) from public.king_refs),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('path', y.path, 'kind', y.kind) order by y.kind, y.rn)
                        from (select r.path, r.kind, row_number() over (partition by r.kind order by r.at desc, r.id desc) rn from public.king_refs r) y
                       where y.rn <= 2), '[]'::jsonb));
$$;
revoke all on function public.king_ref_pick() from public, anon, authenticated;
grant execute on function public.king_ref_pick() to service_role;

/* ---------- 2. 후보 한 명 — conf · fids · mode blank ---------- */
create or replace function public._king_cand(x jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'sid', x ->> 'sid',
    'score', least(100, greatest(0, coalesce((x ->> 'score')::numeric, 0)))::int,
    'why', left(coalesce(x ->> 'why', ''), 160),
    'img', left(coalesce(x ->> 'img', ''), 400),
    'fid', case when coalesce(x ->> 'fid', '') ~ '^\d+$' then (x ->> 'fid')::bigint end,
    'fids', coalesce((select jsonb_agg((f #>> '{}')::bigint) from (select f from jsonb_array_elements(case when jsonb_typeof(x -> 'fids') = 'array' then x -> 'fids' else '[]'::jsonb end) f
                        where (f #>> '{}') ~ '^\d{1,18}$' limit 2) y), '[]'::jsonb),
    'conf', case when x ->> 'conf' in ('yes', 'shape', 'blank', 'no', 'unseen') then x ->> 'conf' else 'unseen' end,
    'on', case when coalesce(x ->> 'on', '') ~ '^\d+$' then least(5, (x ->> 'on')::int) end,
    'days', case when coalesce(x ->> 'days', '') ~ '^\d+$' then least(5, (x ->> 'days')::int) end,
    'app', case when coalesce(x ->> 'app', '') ~ '^\d+$' then least(100, (x ->> 'app')::int) end,
    'ink', case when coalesce(x ->> 'ink', '') ~ '^\d+$' then least(100, (x ->> 'ink')::int) end,
    'ai', case when coalesce(x ->> 'ai', '') ~ '^\d+$' then least(100, (x ->> 'ai')::int) end,
    'last', case when coalesce(x ->> 'last', '') ~ '^\d{4}-\d{2}-\d{2}$' then x ->> 'last' end,
    'times', least(999, greatest(0, coalesce((x ->> 'times')::int, 0))),
    'flags', coalesce((select jsonb_agg(left(f #>> '{}', 40)) from (select f from jsonb_array_elements(case when jsonb_typeof(x -> 'flags') = 'array' then x -> 'flags' else '[]'::jsonb end) f limit 5) y), '[]'::jsonb),
    'mode', case when x ->> 'mode' in ('content', 'shape', 'score', 'fail', 'blank') then x ->> 'mode' else 'score' end,
    'ext', left(regexp_replace(coalesce(x ->> 'ext', ''), '[\r\n\t]+', ' ', 'g'), 200),
    'int', case when jsonb_typeof(x -> 'int') = 'object' and length((x -> 'int')::text) <= 4000 then x -> 'int' else '{}'::jsonb end);
$$;
revoke all on function public._king_cand(jsonb) from public, anon, authenticated;

/* ---------- 3. 학생마다 두 상 확인 여부 — 승인된 줄도 남김(상태 · 후보는 안 바꿈) ---------- */
alter table public.king_weeks add column if not exists conf jsonb not null default '{}'::jsonb;

create or replace function public.king_conf_save(p_class text, p_sat date, p_conf jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if btrim(coalesce(p_class, '')) = '' or p_sat is null or jsonb_typeof(p_conf) <> 'object' or length(p_conf::text) > 20000 then return false; end if;
  update public.king_weeks set conf = p_conf where class_name = p_class and lesson_day = p_sat and report;
  return found;
end;
$$;
revoke all on function public.king_conf_save(text, date, jsonb) from public, anon, authenticated;
grant execute on function public.king_conf_save(text, date, jsonb) to service_role;

create or replace function public.king_week_picked(p_class text, p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(distinct k.picked::text), '[]'::jsonb) from public.king_weeks k
   where k.class_name = p_class and k.lesson_day = p_sat and k.report and k.status = 'picked' and k.picked is not null;
$$;
revoke all on function public.king_week_picked(text, date) from public, anon, authenticated;
grant execute on function public.king_week_picked(text, date) to service_role;

/* ---------- 4. 월요일 10시 자동 승인 — 189 + 「확인됨 · 내용 확인」 후보만 ---------- */
create or replace function public.king_auto_report(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare t timestamp := p_now at time zone 'Asia/Seoul'; sat date; k record; c jsonb; sid uuid; got uuid; n_pick int := 0; n_none int := 0;
begin
  if extract(isodow from t) <> 1 or extract(hour from t) < 10 then return jsonb_build_object('ok', true, 'skip', 'time'); end if;
  sat := t::date - 2;
  for k in select w.* from public.king_weeks w
            where w.lesson_day = sat and w.report and w.status = 'open' and w.kind in ('wrong', 'text') and not coalesce(w.hold, false)
            order by w.class_name, case w.kind when 'wrong' then 0 else 1 end, w.id for update loop
    got := null;
    for c in select e from jsonb_array_elements(coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)) with ordinality q(e, i) order by i loop
      if coalesce(c ->> 'conf', '') <> 'yes' or coalesce(c ->> 'mode', '') <> 'content' then continue; end if;      /* 191 — 형태만 확인 · 빈 페이지 · 확인 안 됨은 자동 승인 안 함 */
      sid := case when coalesce(c ->> 'sid', '') ~ '^[0-9a-fA-F-]{36}$' then (c ->> 'sid')::uuid end;
      if sid is null then continue; end if;
      if not exists (select 1 from public.students s where s.id = sid and not s.archived
                       and (s.class_name = k.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = k.class_name))) then continue; end if;
      if exists (select 1 from public.king_weeks o where o.id <> k.id and o.lesson_day = k.lesson_day and o.status = 'picked' and o.picked = sid) then continue; end if;
      got := sid; exit;
    end loop;
    if got is null then
      update public.king_weeks set status = 'none' where id = k.id and status = 'open';
      n_none := n_none + 1;
    else
      update public.king_weeks set status = 'picked', picked = got, picked_by = '자동', picked_at = p_now, auto = true where id = k.id and status = 'open';
      n_pick := n_pick + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'sat', sat, 'picked', n_pick, 'none', n_none);
end;
$$;
revoke all on function public.king_auto_report(timestamptz) from public, anon, authenticated;
grant execute on function public.king_auto_report(timestamptz) to service_role;

/* ---------- 5. 짧은 카드 링크 — https://marathonstudy.github.io/marathon-hub/c/?k=XXXXXXXX ---------- */
create table if not exists public.king_links (
  code     text primary key,
  week_id  bigint not null references public.king_weeks(id) on delete cascade,
  sid      uuid not null,
  made_at  timestamptz not null default now(),
  expires  timestamptz not null,
  constraint king_links_code check (code ~ '^[A-Za-z0-9]{8}$')
);
create index if not exists king_links_week_idx on public.king_links (week_id, sid, expires desc);
alter table public.king_links enable row level security;
revoke all on table public.king_links from public, anon, authenticated;

/* 8자리 — 헷갈리는 글자(0 O 1 l I) 뺀 56자 · 무작위 바이트(gen_random_uuid) · 추측 불가 */
create or replace function public._king_code()
returns text language plpgsql volatile set search_path = public as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; b bytea := uuid_send(gen_random_uuid()); o text := ''; i int;
begin
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
    o := o || substr(a, (get_byte(b, i) % 56) + 1, 1);
  end loop;
  return o;
end;
$$;
revoke all on function public._king_code() from public, anon, authenticated;

/* 만들기(함수 king-send 만) — 승인된 줄 · 그 수상자 · 아직 7일 넘게 남은 링크가 있으면 그것 · 없으면 새로(14일) */
create or replace function public.king_link_make(p_week bigint)
returns text language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; c text; i int;
begin
  select * into k from public.king_weeks where id = p_week;
  if not found or not k.report or k.status <> 'picked' or k.picked is null then return ''; end if;
  select l.code into c from public.king_links l where l.week_id = k.id and l.sid = k.picked and l.expires > now() + interval '7 days' order by l.made_at desc limit 1;
  if c is not null then return c; end if;
  for i in 1 .. 6 loop
    c := public._king_code();
    insert into public.king_links (code, week_id, sid, expires) values (c, k.id, k.picked, now() + interval '14 days') on conflict (code) do nothing;
    if found then return c; end if;
  end loop;
  return '';
end;
$$;
revoke all on function public.king_link_make(bigint) from public, anon, authenticated;
grant execute on function public.king_link_make(bigint) to service_role;

/* 읽기(함수 king-card 만) — 만료 · 없음 · 수상자가 바뀐 줄이면 null · 이름 · 번호 · 점수 없음 · 카드 경로와 고른 사진(그 수상자 것만) */
create or replace function public.king_link_get(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l public.king_links; k public.king_weeks; c jsonb; ids bigint[];
begin
  if coalesce(p_code, '') !~ '^[A-Za-z0-9]{8}$' then return null; end if;
  select * into l from public.king_links where code = p_code;
  if not found or l.expires <= now() then return null; end if;
  select * into k from public.king_weeks where id = l.week_id;
  if not found or k.status <> 'picked' or k.picked is distinct from l.sid then return null; end if;
  select e into c from jsonb_array_elements(coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)) e where e ->> 'sid' = l.sid::text limit 1;
  ids := coalesce((select array_agg((f #>> '{}')::bigint) from jsonb_array_elements(case when jsonb_typeof(c -> 'fids') = 'array' then c -> 'fids' else '[]'::jsonb end) f
                    where (f #>> '{}') ~ '^\d{1,18}$'), '{}');
  if coalesce(array_length(ids, 1), 0) = 0 and coalesce(c ->> 'fid', '') ~ '^\d{1,18}$' then ids := array[(c ->> 'fid')::bigint]; end if;
  return jsonb_build_object(
    'kind', k.kind, 'to', k.period_to, 'expires', l.expires,
    'card_png', case when k.card_sid = k.picked then coalesce(k.card_png, '') else '' end,
    'card_jpg', case when k.card_sid = k.picked then coalesce(k.card_jpg, '') else '' end,
    'ext', coalesce(nullif(k.ext ->> k.picked::text, ''), c ->> 'ext', ''),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'scan', case when f.scan_state = 'ok' then f.scan_path else '' end, 'src', f.src, 'w', f.w, 'h', f.h)
                                         order by array_position(ids, f.id))
                          from public.sub_files f where f.id = any(ids) and f.student_id = l.sid and f.kind = 'image'), '[]'::jsonb));
end;
$$;
revoke all on function public.king_link_get(text) from public, anon, authenticated;
grant execute on function public.king_link_get(text) to service_role;

/* ---------- 6. 카드 디자인 판 — 2 = 새 디자인(맨 위 한 줄 · 과제 사진 크게) ---------- */
alter table public.king_weeks add column if not exists card_v integer not null default 0;

create or replace function public.king_card_set2(p_id bigint, p_sid uuid, p_png text, p_jpg text, p_v integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; pre text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select * into k from public.king_weeks where id = p_id;
  if not found or not k.report then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if k.status <> 'picked' or k.picked is distinct from p_sid then return jsonb_build_object('ok', false, 'reason', 'picked'); end if;
  pre := k.lesson_day::text || '/' || k.id::text || '-' || p_sid::text;
  if coalesce(p_png, '') <> pre || '.png' or coalesce(p_jpg, '') <> pre || '.jpg' then return jsonb_build_object('ok', false, 'reason', 'path'); end if;
  update public.king_weeks set card_png = p_png, card_jpg = p_jpg, card_sid = p_sid, card_at = now(), card_v = greatest(0, least(coalesce(p_v, 0), 99)) where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_card_set2(bigint, uuid, text, text, integer) from public, anon;
grant execute on function public.king_card_set2(bigint, uuid, text, text, integer) to authenticated;

/* 확인 — 숫자만 (1 = 됨) */
select 1 as no, '비공개 저장소 king-ref' as what, (select count(*) from storage.buckets where id = 'king-ref' and not public)::int as v
union all select 2, '판정 예시 사진 표', (to_regclass('public.king_refs') is not null)::int
union all select 3, '판정 예시 사진 수', (select count(*) from public.king_refs)::int
union all select 4, '후보 확인 여부(conf · fids · blank)', (public._king_cand('{"sid":"x","conf":"yes","mode":"blank","fids":[1,2,3]}'::jsonb) ->> 'conf' = 'yes'
                                                  and public._king_cand('{"sid":"x","mode":"blank"}'::jsonb) ->> 'mode' = 'blank'
                                                  and jsonb_array_length(public._king_cand('{"sid":"x","fids":[1,2,3]}'::jsonb) -> 'fids') = 2)::int
union all select 5, '자동 승인 — 확인된 후보만', (position('<> ''yes''' in pg_get_functiondef('public.king_auto_report(timestamptz)'::regprocedure)) > 0)::int
union all select 6, '짧은 링크 표', (to_regclass('public.king_links') is not null)::int
union all select 7, '짧은 링크 8자리', (public._king_code() ~ '^[A-Za-z0-9]{8}$')::int
union all select 8, '카드 디자인 판 칸', (select count(*) from information_schema.columns where table_name = 'king_weeks' and column_name in ('card_v', 'conf'))::int / 2
union all select 9, '190 먼저(보관함)', (to_regclass('public.king_gifts') is not null)::int
order by 1;

notify pgrst, 'reload schema';
