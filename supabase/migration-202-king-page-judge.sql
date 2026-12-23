/* ============================================================
   migration-202 — 20261224a 우수자 판정 · 대안 근본 수정
   ① 근거 한 명(_king_cand) — 판정 판(v) · 근거 페이지 이름(evd 「12/18 사진 2」) · 페이지 목록(pages · A/B/C/D · 점수 · 선생님 고침) · 종류 수(kc)
   ② 선생님이 고친 페이지 종류 king_page_fix — 코치룸(원장 · 조교) [A · B · C · D] · 근거 표에 바로 반영 · 그 학생만 2분 안에 다시 판정 · 다음 판정 예시
   ③ 판정 예시 — 예시 8장(king_refs) + 선생님이 고친 페이지 4장
   ④ [이 학생으로 바꾸기] king_swap — 승인을 풀지 않고 교체 · 누가 언제(king_swaps) · 한 학생 한 상은 경고만 · 이미 시험 발송했으면 「다시 시험 발송 필요」
   ⑤ 다시 확인 전 발송 보류(recheck) — 이번 주(12/14 ~ 18 · 토 12/19) 6칸 · 다시 판정이 끝나고 사람이 [다시 확인 완료]를 눌러야 풀림(월요일 자동 발송 포함)
   ⑥ 코치룸 목록 — swaps · retest · recheck · 그 주 사진 전부(king_week_photos · 넘겨 보기)
   ⑦ 이번 주(토 12/19) 3개 반 — 새 방식(v5)으로 다시 판정 차례(근거 표 갱신 · 지우지 않음 · 승인된 줄 그대로)
   순서: 함수 king-pick · king-send 를 먼저 다시 배포 → 이 SQL(먼저 실행하면 ⑦ 차례를 예전 king-pick 이 예전 방식(v4)으로 다시 판정해 비용만 나감)
   200 · 201 다음 · 두 번 실행해도 됨 · 학생 원본(sub_files) · 근거 표 줄은 지우지 않음
   ============================================================ */

/* ---------- ① 근거 한 명 — 200 + v · evd · kc · pages ---------- */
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
    'pdf', coalesce(x ->> 'pdf', '') = 'true',
    'pgs', coalesce((select jsonb_agg((f #>> '{}')::bigint) from (select f from jsonb_array_elements(case when jsonb_typeof(x -> 'pgs') = 'array' then x -> 'pgs' else '[]'::jsonb end) f
                        where (f #>> '{}') ~ '^\d{1,18}$' limit 4) y), '[]'::jsonb),
    'pdfp', coalesce((select jsonb_agg(jsonb_build_object('id', (p ->> 'id')::bigint, 'pg', (p ->> 'pg')::int, 'u', p ->> 'u'))
                        from (select p from jsonb_array_elements(case when jsonb_typeof(x -> 'pdfp') = 'array' then x -> 'pdfp' else '[]'::jsonb end) p
                               where jsonb_typeof(p) = 'object' and coalesce(p ->> 'id', '') ~ '^\d{1,18}$' and coalesce(p ->> 'pg', '') ~ '^\d{1,4}$'
                                 and length(p ->> 'u') <= 400 and coalesce(p ->> 'u', '') ~ '^https://(www\.)?marathonstudy\.com/[^\s"''<>]+$' limit 4) y), '[]'::jsonb),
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
    'int', case when jsonb_typeof(x -> 'int') = 'object' and length((x -> 'int')::text) <= 4000 then x -> 'int' else '{}'::jsonb end,
    /* 20261224a — 판정 판 · 근거 페이지 이름 · 종류 수 · 페이지 목록(12장까지) */
    'v', case when coalesce(x ->> 'v', '') ~ '^\d$' then (x ->> 'v')::int else 0 end,
    'evd', left(regexp_replace(coalesce(x ->> 'evd', ''), '[\r\n\t<>"]+', ' ', 'g'), 40),
    'kc', case when jsonb_typeof(x -> 'kc') = 'object' then jsonb_build_object(
            'a', case when coalesce(x -> 'kc' ->> 'a', '') ~ '^\d{1,2}$' then (x -> 'kc' ->> 'a')::int else 0 end,
            'b', case when coalesce(x -> 'kc' ->> 'b', '') ~ '^\d{1,2}$' then (x -> 'kc' ->> 'b')::int else 0 end,
            'c', case when coalesce(x -> 'kc' ->> 'c', '') ~ '^\d{1,2}$' then (x -> 'kc' ->> 'c')::int else 0 end,
            'd', case when coalesce(x -> 'kc' ->> 'd', '') ~ '^\d{1,2}$' then (x -> 'kc' ->> 'd')::int else 0 end) end,
    'pages', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                          'f', case when coalesce(p ->> 'f', '') ~ '^\d{1,18}$' then (p ->> 'f')::bigint end,
                          'd', case when coalesce(p ->> 'd', '') ~ '^\d{1,18}$' then (p ->> 'd')::bigint end,
                          'pg', case when coalesce(p ->> 'pg', '') ~ '^\d{1,4}$' then (p ->> 'pg')::int end,
                          'k', p ->> 'k',
                          's', case when coalesce(p ->> 's', '') ~ '^\d{1,3}$' then least(100, (p ->> 's')::int) else 0 end,
                          'day', case when coalesce(p ->> 'day', '') ~ '^\d{4}-\d{2}-\d{2}$' then p ->> 'day' end,
                          'h', case when coalesce(p ->> 'h', '') = 'true' then true end)))
                        from (select p from jsonb_array_elements(case when jsonb_typeof(x -> 'pages') = 'array' then x -> 'pages' else '[]'::jsonb end) p
                               where jsonb_typeof(p) = 'object' and p ->> 'k' in ('text', 'wrong', 'solve', 'blank') limit 12) y), '[]'::jsonb));
$$;
revoke all on function public._king_cand(jsonb) from public, anon, authenticated;

/* ---------- ② 선생님이 고친 페이지 종류 ---------- */
create table if not exists public.king_page_fix (
  id         bigserial primary key,
  class_name text not null,
  lesson_day date not null,
  student_id uuid not null references public.students(id) on delete cascade,
  fid        bigint,                 /* 사진 · 쪽 그림(sub_files id) */
  doc        bigint,                 /* PDF 쪽이면 PDF 줄 id */
  pg         integer,                /* PDF 쪽 번호 */
  kind       text not null,
  by         text not null default '',
  at         timestamptz not null default now(),
  constraint king_page_fix_kind check (kind in ('text', 'wrong', 'solve', 'blank')),
  constraint king_page_fix_where check (fid is not null or (doc is not null and pg between 1 and 9999))
);
create unique index if not exists king_page_fix_one on public.king_page_fix (lesson_day, student_id, coalesce(fid, 0), coalesce(doc, 0), coalesce(pg, 0));
create index if not exists king_page_fix_at on public.king_page_fix (at desc);
alter table public.king_page_fix enable row level security;
revoke all on table public.king_page_fix from public, anon, authenticated;

/* 직원(원장 · 조교) — 페이지 종류 고치기 · 근거 표 바로 반영(종류 · 종류 수 · conf) · 그 학생 판정 기억 「다시 볼 것」 · 그 반 다시 판정 차례(2분 안에 그 학생만 AI) */
create or replace function public.king_page_fix_set(p_class text, p_sat date, p_sid uuid, p_fid bigint, p_doc bigint, p_pg integer, p_kind text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text; d bigint := p_doc; g int := p_pg; f public.sub_files;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  if coalesce(p_kind, '') not in ('text', 'wrong', 'solve', 'blank') or p_sid is null or p_sat is null or extract(isodow from p_sat)::int <> 6 then
    return jsonb_build_object('ok', false, 'reason', 'input');
  end if;
  if not exists (select 1 from public.king_weeks k where k.class_name = p_class and k.lesson_day = p_sat and k.report) then return jsonb_build_object('ok', false, 'reason', 'week'); end if;
  if p_fid is not null then
    select * into f from public.sub_files where id = p_fid and student_id = p_sid and sub_day between p_sat - 5 and p_sat - 1;
    if not found then return jsonb_build_object('ok', false, 'reason', 'photo'); end if;
    if f.kind = 'page' and f.parent_id is not null then d := f.parent_id; g := f.pg; end if;      /* 쪽 그림 → PDF 쪽(서버는 PDF 그대로 판정) */
  elsif d is null or coalesce(g, 0) < 1 or not exists (select 1 from public.sub_files x where x.id = d and x.student_id = p_sid and x.kind = 'pdf') then
    return jsonb_build_object('ok', false, 'reason', 'photo');
  end if;
  who := coalesce(nullif(btrim(public._staff_name()), ''), '직원');
  insert into public.king_page_fix as x (class_name, lesson_day, student_id, fid, doc, pg, kind, by, at)
  values (p_class, p_sat, p_sid, p_fid, d, case when d is not null then g end, p_kind, who, now())
  on conflict (lesson_day, student_id, coalesce(fid, 0), coalesce(doc, 0), coalesce(pg, 0)) do update set kind = excluded.kind, by = excluded.by, at = now(), class_name = excluded.class_name;
  /* 근거 표 — 그 페이지 종류 · 종류 수 · conf(그 상 종류 페이지가 있어야 yes) · 줄은 지우지 않음 */
  update public.king_evidence e set cand = jsonb_set(e.cand, '{pages}', (select coalesce(jsonb_agg(case when (p_fid is not null and p ->> 'f' = p_fid::text)
                                                                                               or (d is not null and p ->> 'd' = d::text and p ->> 'pg' = g::text)
                                                                                             then p || jsonb_build_object('k', p_kind, 'h', true) else p end), '[]'::jsonb)
                                                                       from jsonb_array_elements(e.cand -> 'pages') p))
   where e.lesson_day = p_sat and e.student_id = p_sid and jsonb_typeof(e.cand -> 'pages') = 'array';
  update public.king_evidence e set
         cand = e.cand || jsonb_build_object('kc', jsonb_build_object('a', (select count(*) from jsonb_array_elements(e.cand -> 'pages') p where p ->> 'k' = 'text'),
                                                                     'b', (select count(*) from jsonb_array_elements(e.cand -> 'pages') p where p ->> 'k' = 'wrong'),
                                                                     'c', (select count(*) from jsonb_array_elements(e.cand -> 'pages') p where p ->> 'k' = 'solve'),
                                                                     'd', (select count(*) from jsonb_array_elements(e.cand -> 'pages') p where p ->> 'k' = 'blank')),
                                              'conf', case when exists (select 1 from jsonb_array_elements(e.cand -> 'pages') p where p ->> 'k' = e.kind) then 'yes' else 'no' end),
         conf = case when exists (select 1 from jsonb_array_elements(e.cand -> 'pages') p where p ->> 'k' = e.kind) then 'yes' else 'no' end, at = now()
   where e.lesson_day = p_sat and e.student_id = p_sid and jsonb_typeof(e.cand -> 'pages') = 'array' and jsonb_array_length(e.cand -> 'pages') > 0;
  /* 그 학생만 다시 판정(고친 종류를 알려 주고 그 기준으로 점수) — 그 반 차례 */
  update public.king_ai_cache c set result = c.result || '{"stale": true}'::jsonb where c.lesson_day = p_sat and c.class_name = p_class and c.student_id = p_sid;
  insert into public.king_redo as r (sat, class_name, asked_at, asked_by, steps, lock_until, done_at, last, mode)
  values (p_sat, p_class, now(), left('fix:' || who, 120), 0, null, null, '{}'::jsonb, 'judge')
  on conflict (sat, class_name) do update set asked_at = now(), asked_by = excluded.asked_by, steps = 0, lock_until = null, done_at = null, last = '{}'::jsonb, mode = 'judge';
  return jsonb_build_object('ok', true, 'kind', p_kind, 'doc', d is not null);
end;
$$;
revoke all on function public.king_page_fix_set(text, date, uuid, bigint, bigint, integer, text) from public, anon;
grant execute on function public.king_page_fix_set(text, date, uuid, bigint, bigint, integer, text) to authenticated;

/* 서버(king-pick) — 그 반 그 주 고친 페이지 { sid: [{ f, d, pg, k }] } */
create or replace function public.king_page_fix_get(p_class text, p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(y.sid, y.l), '{}'::jsonb) from (
    select x.student_id::text sid, jsonb_agg(jsonb_strip_nulls(jsonb_build_object('f', x.fid, 'd', x.doc, 'pg', x.pg, 'k', x.kind)) order by x.at) l
      from public.king_page_fix x where x.class_name = p_class and x.lesson_day = p_sat group by x.student_id) y;
$$;
revoke all on function public.king_page_fix_get(text, date) from public, anon, authenticated;
grant execute on function public.king_page_fix_get(text, date) to service_role;

/* ---------- ③ 판정 예시 — 종류마다 4장 · 모두 8장(king-pick 이 고름) + 선생님이 고친 페이지(최근 4장 · 미리보기 경로 · 종류) ---------- */
create or replace function public.king_ref_pick()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'stamp', (select count(*)::text || ':' || coalesce(max(id), 0)::text || ':' || left(md5(coalesce(string_agg(id::text || kind || to_char(at, 'YYYYMMDDHH24MISSUS'), ',' order by id), '')), 12) from public.king_refs),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('path', y.path, 'kind', y.kind) order by y.kind, y.rn)
                        from (select r.path, r.kind, row_number() over (partition by r.kind order by r.at desc, r.id desc) rn from public.king_refs r) y
                       where y.rn <= 8), '[]'::jsonb),
    'fix', coalesce((select jsonb_agg(jsonb_build_object('path', y.path, 'kind', y.kind) order by y.at desc)
                       from (select f.path, x.kind, x.at from public.king_page_fix x join public.sub_files f on f.id = x.fid
                              where coalesce(f.path, '') <> '' and f.kind in ('image', 'page') order by x.at desc limit 4) y), '[]'::jsonb));
$$;
revoke all on function public.king_ref_pick() from public, anon, authenticated;
grant execute on function public.king_ref_pick() to service_role;

/* ---------- ④ [이 학생으로 바꾸기] ---------- */
create table if not exists public.king_swaps (
  id       bigserial primary key,
  week_id  bigint not null references public.king_weeks(id) on delete cascade,
  from_sid uuid,
  to_sid   uuid not null,
  by       text not null default '',
  at       timestamptz not null default now(),
  retest   boolean not null default false,       /* 바꾸기 전에 시험 발송을 했음 → 다시 시험 발송 필요 */
  dup      boolean not null default false        /* 같은 주 다른 상 수상자(경고를 보고 사람이 정함) */
);
create index if not exists king_swaps_week on public.king_swaps (week_id, at desc);
alter table public.king_swaps enable row level security;
revoke all on table public.king_swaps from public, anon, authenticated;

/* 시험 발송 기록 — 바꾸기 전 학생 것은 지우지 않고 열쇠만 old… 로(다음 시험 발송이 다시 나가게) */
alter table public.king_sends drop constraint if exists king_sends_rkey_check;
alter table public.king_sends add constraint king_sends_rkey_check check (rkey ~ '^([0-9]{0,4}(-[0-9])?|old[0-9]{1,18})$');

/* 다시 확인 전 발송 보류 */
alter table public.king_weeks add column if not exists recheck timestamptz;
alter table public.king_weeks add column if not exists recheck_by text not null default '';
alter table public.king_weeks add column if not exists recheck_at timestamptz;

create or replace function public._king_redo_busy(p_sat date, p_class text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.king_redo r where r.sat = p_sat and r.class_name = p_class and r.done_at is null
                    and r.steps < 200 and r.asked_at > now() - interval '3 days');
$$;
revoke all on function public._king_redo_busy(date, text) from public, anon, authenticated;

/* 직원 — 승인을 풀지 않고 바로 교체(승인 전 · 승인 후 · 이번 주 없음 칸 모두) · 학생 · 학부모에게 이미 보냈으면 막음 */
create or replace function public.king_swap(p_id bigint, p_student uuid, p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; who text; dup boolean; rt boolean;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  select * into k from public.king_weeks where id = p_id for update;
  if not found or not k.report then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if p_student is null then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  if k.status = 'picked' and k.picked = p_student then return jsonb_build_object('ok', true, 'same', true); end if;
  if not exists (select 1 from public.students s where s.id = p_student and not s.archived
                   and (s.class_name = k.class_name or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = k.class_name))) then
    return jsonb_build_object('ok', false, 'reason', 'class');
  end if;
  if coalesce(k.sms_n, 0) > 0 or exists (select 1 from public.king_sends x where x.week_id = k.id and x.target in ('student', 'parent1', 'parent2', 'gift') and x.status = 'ok') then
    return jsonb_build_object('ok', false, 'reason', 'sent');
  end if;
  dup := exists (select 1 from public.king_weeks o where o.id <> k.id and o.lesson_day = k.lesson_day and o.status = 'picked' and o.picked = p_student);
  if dup and not coalesce(p_force, false) then return jsonb_build_object('ok', false, 'reason', 'dup'); end if;
  who := coalesce(nullif(btrim(public._staff_name()), ''), '직원');
  rt := k.sms_test_at is not null or exists (select 1 from public.king_sends x where x.week_id = k.id and x.target = 'test' and x.rkey = '');
  update public.king_sends set rkey = 'old' || id::text where week_id = k.id and target = 'test' and rkey = '';
  update public.king_weeks set status = 'picked', picked = p_student, picked_by = who, picked_at = now(), auto = false, sms_test_at = null,
         recheck = case when public._king_redo_busy(k.lesson_day, k.class_name) then recheck else null end,
         recheck_by = case when recheck is not null and not public._king_redo_busy(k.lesson_day, k.class_name) then who else recheck_by end,
         recheck_at = case when recheck is not null and not public._king_redo_busy(k.lesson_day, k.class_name) then now() else recheck_at end
   where id = k.id;
  insert into public.king_swaps (week_id, from_sid, to_sid, by, retest, dup)
  values (k.id, case when k.status = 'picked' then k.picked end, p_student, who, rt, dup);
  return jsonb_build_object('ok', true, 'dup', dup, 'retest', rt);
end;
$$;
revoke all on function public.king_swap(bigint, uuid, boolean) from public, anon;
grant execute on function public.king_swap(bigint, uuid, boolean) to authenticated;

/* 승인 고정본 트리거 — 201 + [다시 확인 완료](king_recheck_ok) 때만 새 근거(사진 있는 같은 학생)로 바꿔 끼울 수 있음 */
create or replace function public._king_pick_ev_trg()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from 'picked' or new.picked is null then new.pick_ev := null; return new; end if;
  if not coalesce(new.report, false) or new.kind not in ('wrong', 'text') then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'picked' and old.picked is not distinct from new.picked then
    /* 20261224a — 다시 확인 완료: 사람이 새 판정을 보고 확인한 근거로 고정본 교체 */
    if coalesce(current_setting('king.recheck', true), '') = '1' and public._king_photo(new.pick_ev) and new.pick_ev ->> 'sid' = new.picked::text then return new; end if;
    /* 고정 — 사진 있는 고정본은 다시 계산 · 다시 판정이 있어도 그대로 */
    if public._king_photo(old.pick_ev) then new.pick_ev := old.pick_ev; return new; end if;
    /* 사진이 없던 고정본 — 사진 있는 근거로 채우는 것만 받음 */
    if public._king_photo(new.pick_ev) and new.pick_ev is distinct from old.pick_ev and new.pick_ev ->> 'sid' = new.picked::text then return new; end if;
  end if;
  new.pick_ev := coalesce(public._king_ev_find(new.class_name, new.lesson_day, new.kind, new.picked, coalesce(new.candidates, '[]'::jsonb) || coalesce(new.spares, '[]'::jsonb)),
                          case when new.pick_ev ->> 'sid' = new.picked::text then new.pick_ev end);
  return new;
end;
$$;
revoke all on function public._king_pick_ev_trg() from public, anon, authenticated;

/* ---------- ⑤ [다시 확인 완료] — 다시 판정이 끝난 뒤에만 · 승인 고정본을 새 근거로(사진 있으면) · 카드는 새로 만들게 ---------- */
create or replace function public.king_recheck_ok(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; who text; ev jsonb;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  select * into k from public.king_weeks where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if k.recheck is null then return jsonb_build_object('ok', true, 'already', true); end if;
  if public._king_redo_busy(k.lesson_day, k.class_name) then return jsonb_build_object('ok', false, 'reason', 'redo'); end if;
  who := coalesce(nullif(btrim(public._staff_name()), ''), '직원');
  ev := case when k.status = 'picked' and k.picked is not null then public._king_ev_find(k.class_name, k.lesson_day, k.kind, k.picked, '[]'::jsonb) end;
  perform set_config('king.recheck', '1', true);
  update public.king_weeks set recheck = null, recheck_by = who, recheck_at = now(),
         pick_ev = case when ev is not null and public._king_photo(ev) then ev else pick_ev end,
         card_v = case when ev is not null and public._king_photo(ev) and card_sid = picked then 0 else card_v end
   where id = k.id;
  perform set_config('king.recheck', '', true);
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_recheck_ok(bigint) from public, anon;
grant execute on function public.king_recheck_ok(bigint) to authenticated;

/* 발송 — 201 + recheck(다시 확인 전이면 king-send 가 시험 · 실제 · 기프티콘 모두 보류) */
create or replace function public.king_send_plan(p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cfg', (select to_jsonb(c) - 'updated_by' - 'updated_at' from public.king_send_cfg c where c.id = 1),
    'owner_phone', coalesce((select k.phone from public.kakao_test_phones k join public.staff s on s.email = k.email
                              where s.role = 'teacher' and s.active and s.approval = 'approved' and public._phone_ok(k.phone)
                              order by k.updated_at desc limit 1), ''),
    'admin_sent', coalesce((select jsonb_agg(x.rkey) from public.king_sends x join public.king_weeks k on k.id = x.week_id
                             where k.lesson_day = p_sat and k.report and x.target = 'admin'), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', k.id, 'class', k.class_name, 'kind', k.kind, 'lesson', k.lesson_day, 'from', k.period_from, 'to', k.period_to, 'hold', k.hold,
        'sid', k.picked, 'name', s.name, 'student_phone', s.student_phone, 'parent_phone', s.parent_phone, 'parent_phone2', s.parent_phone2,
        'card_png', case when k.card_sid = k.picked and coalesce(k.card_v, 0) >= 3 then k.card_png end,
        'card_jpg', case when k.card_sid = k.picked and coalesce(k.card_v, 0) >= 3 then k.card_jpg end,
        'photo', public._king_photo(ev.c),
        'recheck', k.recheck is not null,
        'retest', exists (select 1 from public.king_swaps w where w.week_id = k.id and w.retest
                            and not exists (select 1 from public.king_sends x where x.week_id = k.id and x.target = 'test' and x.rkey = '' and x.at > w.at)),
        'ext', coalesce(nullif(k.ext ->> k.picked::text, ''), ev.c ->> 'ext', ''),
        'gift4', coalesce((select x.coupon4 from public.king_sends x where x.week_id = k.id and x.target = 'gift' and x.rkey = ''), ''),
        'gift_err', coalesce((select x.error from public.king_sends x where x.week_id = k.id and x.target = 'gift' and x.rkey = ''), ''),
        'gift_code', coalesce((select g.code from public.king_gifts g where g.week_id = k.id and g.status = 'sent' order by g.id limit 1), ''),
        'sent', coalesce((select jsonb_object_agg(x.target, x.status) from public.king_sends x where x.week_id = k.id and x.rkey = ''), '{}'::jsonb))
      order by k.class_name, case k.kind when 'wrong' then 0 else 1 end)
      from public.king_weeks k join public.students s on s.id = k.picked
      cross join lateral (select case when public._king_photo(k.pick_ev) then k.pick_ev
                                      else coalesce(public._king_ev_find(k.class_name, k.lesson_day, k.kind, k.picked, coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)), k.pick_ev) end as c) ev
     where k.lesson_day = p_sat and k.report and k.status = 'picked' and not s.archived), '[]'::jsonb));
$$;
revoke all on function public.king_send_plan(date) from public, anon, authenticated;
grant execute on function public.king_send_plan(date) to service_role;

/* 코치룸 수동 발송 — 201 + 다시 확인 전이면 시험 · 실제 모두 막음(recheck) */
create or replace function public.king_sms_check(p_ids bigint[], p_students uuid[], p_test boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare h int := extract(hour from (now() at time zone 'Asia/Seoul'))::int;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  if exists (select 1 from unnest(p_ids) i where not exists (select 1 from public.king_weeks k where k.id = i and k.status = 'picked')) then
    return jsonb_build_object('ok', false, 'reason', 'notpicked');
  end if;
  if exists (select 1 from unnest(coalesce(p_students, '{}')) s where not exists (select 1 from public.king_weeks k where k.id = any(p_ids) and k.picked = s)) then
    return jsonb_build_object('ok', false, 'reason', 'student');
  end if;
  if exists (select 1 from public.king_weeks k where k.id = any(p_ids) and k.recheck is not null) then
    return jsonb_build_object('ok', false, 'reason', 'recheck');
  end if;
  if exists (select 1 from public.king_weeks k where k.id = any(p_ids) and k.report
               and not public._king_photo(k.pick_ev)
               and not public._king_photo(public._king_ev_find(k.class_name, k.lesson_day, k.kind, k.picked, coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)))) then
    return jsonb_build_object('ok', false, 'reason', 'nophoto');
  end if;
  if coalesce(p_test, false) then return jsonb_build_object('ok', true); end if;
  if h >= 21 or h < 8 then return jsonb_build_object('ok', false, 'reason', 'night'); end if;
  if exists (select 1 from public.king_weeks k where k.id = any(p_ids) and (k.sms_test_at is null or k.sms_test_at < now() - interval '24 hours')) then
    return jsonb_build_object('ok', false, 'reason', 'test');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_sms_check(bigint[], uuid[], boolean) from public, anon;
grant execute on function public.king_sms_check(bigint[], uuid[], boolean) to authenticated;

/* ---------- ⑥ 코치룸 목록 — 201 + recheck · retest · swaps(최근 3번 · 누가 언제) ---------- */
create or replace function public.king_list(p_days integer default 21)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else jsonb_build_object(
    'cfg', public._king_cfg(), 'owner', public._real_teacher(), 'sms_tpl', public._king_sms_tpl(),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'class', k.class_name, 'lesson', k.lesson_day, 'from', k.period_from, 'to', k.period_to,
                                                          'kind', k.kind, 'status', k.status, 'auto', k.auto, 'students', k.students, 'cost', k.cost, 'at', k.calc_at,
                                                          'report', k.report, 'sms_test_at', k.sms_test_at, 'sms_at', k.sms_at, 'sms_by', k.sms_by, 'sms_n', k.sms_n,
                                                          'picked', k.picked, 'picked_name', (select s.name from public.students s where s.id = k.picked), 'picked_by', k.picked_by, 'picked_at', k.picked_at,
                                                          'ext', coalesce(k.ext, '{}'::jsonb),
                                                          'x', to_jsonb(k) - 'candidates' - 'spares' - 'ext' - 'pick_ev',
                                                          'recheck', k.recheck is not null,
                                                          'retest', exists (select 1 from public.king_swaps w where w.week_id = k.id and w.retest
                                                                               and not exists (select 1 from public.king_sends x where x.week_id = k.id and x.target = 'test' and x.rkey = '' and x.at > w.at)
                                                                               and (k.sms_test_at is null or k.sms_test_at < w.at)),
                                                          'swaps', coalesce((select jsonb_agg(jsonb_build_object('from', (select s.name from public.students s where s.id = w.from_sid),
                                                                                                                  'to', (select s.name from public.students s where s.id = w.to_sid),
                                                                                                                  'by', w.by, 'at', w.at, 'dup', w.dup, 'retest', w.retest) order by w.at desc)
                                                                               from (select * from public.king_swaps w0 where w0.week_id = k.id order by w0.at desc limit 3) w), '[]'::jsonb),
                                                          'pick_ev', case when k.pick_ev is not null and k.picked is not null then k.pick_ev || jsonb_build_object('name', (select s.name from public.students s where s.id = k.picked)) end,
                                                          'ev', case when k.report and k.lesson_day >= (now() at time zone 'Asia/Seoul')::date - 16 then
                                                                  coalesce((select jsonb_agg((e.cand #- '{int,skip}' #- '{int,hist}') || jsonb_build_object('name', s.name) order by e.score desc, s.name)
                                                                              from public.king_evidence e join public.students s on s.id = e.student_id
                                                                             where e.class_name = k.class_name and e.lesson_day = k.lesson_day and e.kind = k.kind), '[]'::jsonb) else '[]'::jsonb end,
                                                          'cands', coalesce((select jsonb_agg(c || jsonb_build_object('name', (select s.name from public.students s where s.id = (c ->> 'sid')::uuid)))
                                                                               from jsonb_array_elements(k.candidates) c), '[]'::jsonb),
                                                          'spares', coalesce((select jsonb_agg(c || jsonb_build_object('name', (select s.name from public.students s where s.id = (c ->> 'sid')::uuid)))
                                                                               from jsonb_array_elements(k.spares) c), '[]'::jsonb))
                                         order by k.lesson_day desc, k.class_name, k.kind)
                        from public.king_weeks k where k.lesson_day >= (now() at time zone 'Asia/Seoul')::date - greatest(1, least(p_days, 120))), '[]'::jsonb)) end;
$$;
revoke all on function public.king_list(integer) from public, anon;
grant execute on function public.king_list(integer) to authenticated;

/* 카드 페이지 — 201 + 근거 페이지 이름(evd) */
create or replace function public.king_link_get(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l public.king_links; k public.king_weeks; c jsonb; ids bigint[];
begin
  if coalesce(p_code, '') !~ '^[A-Za-z0-9]{8}$' then return null; end if;
  select * into l from public.king_links where code = p_code;
  if not found or l.expires <= now() then return null; end if;
  select * into k from public.king_weeks where id = l.week_id;
  if not found or k.status <> 'picked' or k.picked is distinct from l.sid then return null; end if;
  c := case when public._king_photo(k.pick_ev) then k.pick_ev
            else coalesce(public._king_ev_find(k.class_name, k.lesson_day, k.kind, k.picked, coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)), k.pick_ev) end;
  ids := coalesce((select array_agg((f #>> '{}')::bigint) from jsonb_array_elements(case when jsonb_typeof(c -> 'fids') = 'array' then c -> 'fids' else '[]'::jsonb end) f
                    where (f #>> '{}') ~ '^\d{1,18}$'), '{}');
  if coalesce(array_length(ids, 1), 0) = 0 and coalesce(c ->> 'fid', '') ~ '^\d{1,18}$' then ids := array[(c ->> 'fid')::bigint]; end if;
  if coalesce(array_length(ids, 1), 0) = 0 then
    ids := coalesce((select array_agg((f #>> '{}')::bigint) from (select f from jsonb_array_elements(case when jsonb_typeof(c -> 'pgs') = 'array' then c -> 'pgs' else '[]'::jsonb end) f
                      where (f #>> '{}') ~ '^\d{1,18}$' limit 2) y), '{}');
  end if;
  return jsonb_build_object(
    'kind', k.kind, 'to', k.period_to, 'expires', l.expires, 'evd', left(coalesce(c ->> 'evd', ''), 40),
    'card_png', case when k.card_sid = k.picked then coalesce(k.card_png, '') else '' end,
    'card_jpg', case when k.card_sid = k.picked then coalesce(k.card_jpg, '') else '' end,
    'ext', coalesce(nullif(k.ext ->> k.picked::text, ''), c ->> 'ext', ''),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'scan', case when f.scan_state = 'ok' then f.scan_path else '' end,
                                                            'src', case when f.kind = 'page' then '' else f.src end, 'w', f.w, 'h', f.h)
                                         order by array_position(ids, f.id))
                          from public.sub_files f where f.id = any(ids) and f.student_id = l.sid and f.kind in ('image', 'page')), '[]'::jsonb),
    'pdfs', coalesce((select jsonb_agg(jsonb_build_object('src', f.src, 'pg', (p ->> 'pg')::int))
                        from jsonb_array_elements(case when jsonb_typeof(c -> 'pdfp') = 'array' then c -> 'pdfp' else '[]'::jsonb end) p
                        join public.sub_files f on f.id = (p ->> 'id')::bigint and f.student_id = l.sid and f.kind = 'pdf'
                       where coalesce(p ->> 'id', '') ~ '^\d{1,18}$' and coalesce(p ->> 'pg', '') ~ '^\d{1,4}$'), '[]'::jsonb));
end;
$$;
revoke all on function public.king_link_get(text) from public, anon, authenticated;
grant execute on function public.king_link_get(text) to service_role;

/* 그 주 한 학생의 사진 · 쪽 그림 전부(넘겨 보기 · 60장까지) — n 은 그 날 낸 사진 순서(「12/18 사진 2」) · 직원만 */
create or replace function public.king_week_photos(p_class text, p_sat date, p_sid uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(jsonb_build_object('f', y.id, 'day', y.sub_day, 'kind', y.kind, 'pg', y.pg, 'n', y.n) order by y.o)
      from (select f.id, f.sub_day, f.kind, f.pg,
                   row_number() over (partition by f.sub_day, f.kind order by f.sub_at, coalesce(f.pg, 0), f.id) n,
                   row_number() over (order by f.sub_day, f.sub_at, coalesce(f.pg, 0), f.id) o
              from public.sub_files f
             where f.student_id = p_sid and f.sub_day between p_sat - 5 and p_sat - 1 and f.kind in ('image', 'page')
               and exists (select 1 from public.king_weeks k where k.class_name = p_class and k.lesson_day = p_sat and k.report)) y
     where y.o <= 60), '[]'::jsonb) end;
$$;
revoke all on function public.king_week_photos(text, date, uuid) from public, anon;
grant execute on function public.king_week_photos(text, date, uuid) to authenticated;

/* ---------- ⑦ 이번 주(토 12/19) — 6칸 다시 확인 전 발송 보류 · 3개 반 새 방식(v5)으로 다시 판정 ---------- */
update public.king_weeks set recheck = now()
 where lesson_day = date '2026-12-19' and report and kind in ('wrong', 'text') and recheck is null and recheck_at is null;
insert into public.king_redo as r (sat, class_name, asked_at, asked_by, steps, lock_until, done_at, last, mode)
select distinct date '2026-12-19', k.class_name, now(), 'migration-202', 0, null::timestamptz, null::timestamptz, '{}'::jsonb, 'judge'
  from public.king_weeks k where k.lesson_day = date '2026-12-19' and k.report
on conflict (sat, class_name) do update set asked_at = now(), asked_by = 'migration-202', steps = 0, lock_until = null, done_at = null, last = '{}'::jsonb, mode = 'judge'
 where r.asked_by <> 'migration-202';
update public.king_ai_cache c set result = c.result || '{"stale": true}'::jsonb
 where c.lesson_day = date '2026-12-19' and coalesce(c.result -> 'r' ->> 'v', '') <> '5';

/* 확인 — 1 ~ 6 은 true · 7 · 8 은 숫자(12/19 다시 판정 차례 반 수 · 다시 확인 전 칸 수) */
select '1 근거 한 명 v · evd · kc · pages' as what, (position('''pages''' in pg_get_functiondef('public._king_cand(jsonb)'::regprocedure)) > 0)::text as ok
union all select '2 페이지 종류 고치기(king_page_fix)', (to_regclass('public.king_page_fix') is not null and to_regprocedure('public.king_page_fix_set(text, date, uuid, bigint, bigint, integer, text)') is not null
                                                     and to_regprocedure('public.king_page_fix_get(text, date)') is not null)::text
union all select '3 판정 예시 8장 + 고친 페이지', (position('''fix''' in pg_get_functiondef('public.king_ref_pick()'::regprocedure)) > 0)::text
union all select '4 바꾸기(king_swap · king_swaps)', (to_regclass('public.king_swaps') is not null and to_regprocedure('public.king_swap(bigint, uuid, boolean)') is not null)::text
union all select '5 다시 확인 전 보류(recheck)', (exists (select 1 from information_schema.columns where table_name = 'king_weeks' and column_name = 'recheck')
                                               and position('''recheck''' in pg_get_functiondef('public.king_send_plan(date)'::regprocedure)) > 0
                                               and position('recheck' in pg_get_functiondef('public.king_sms_check(bigint[], uuid[], boolean)'::regprocedure)) > 0)::text
union all select '6 코치룸 목록 swaps · 사진 넘겨 보기', (position('''swaps''' in pg_get_functiondef('public.king_list(integer)'::regprocedure)) > 0 and to_regprocedure('public.king_week_photos(text, date, uuid)') is not null)::text
union all select '7 12/19 다시 판정 차례 반 수', (select count(*)::text from public.king_redo where sat = date '2026-12-19' and mode = 'judge' and done_at is null)
union all select '8 12/19 다시 확인 전 칸 수', (select count(*)::text from public.king_weeks where lesson_day = date '2026-12-19' and report and recheck is not null);

notify pgrst, 'reload schema';
