/* ============================================================
   migration-201 — 주간 우수자 · 판정 근거 따로 저장 + 승인 고정본 (20261223b · 200 다음 · 다시 실행해도 안전)
   현상: 사진 · 점수는 king_weeks.candidates(1명) · spares(2명)에만 있었음 → 승인한 학생이 그 3명 밖이면(다시 판정 뒤 순서가 바뀜 · [바꾸기]로 고른 학생)
         우수자 보고서에 사진 「—」 · 「0점」 · 카드에 사진 없음 (12/14 ~ 18 주 6칸 중 5칸)
   방법:
     ① king_evidence — 그 주에 판정한 학생 전부 · 상 종류마다 근거(사진 · PDF 쪽 · fid · 점수 · 이유 · conf) 한 줄
        king-pick 이 단계마다 고치기만 함(지우지 않음 · AI 로 본 근거는 아직 안 본 근거로 덮지 않음 · 사진 칸은 비어 있는 새 값으로 지우지 않음)
     ② king_weeks.pick_ev — 승인할 때 그 학생 근거를 고정(트리거 · [승인] · [바꾸기] · 월요일 자동 승인 모두) · 사진이 없던 고정본만 나중에 채움
        코치룸 · 카드 · 발송 모두 pick_ev → 전체 근거 → 후보 · 예비 순
     ③ king_list — pick_ev · ev(그 주 근거 전부 · 점수순 · 최근 2주만) → [바꾸기]에 그 상 확인된(yes) 학생 전부
     ④ 발송 — king_send_plan 에 photo(승인 학생 사진 있음) · 카드는 새 판(card_v 3 = 사진 있는 카드만 저장)만 첨부
        king_sms_check — 사진 없는 승인 줄은 시험 · 실제 발송 모두 막음(nophoto)
     ⑤ king_link_get(카드 페이지) — 같은 근거
     ⑥ 근거 채우기(AI 없이) — king_redo.mode 'ev' · king_ev_req(원장) · 12/19 주(12/14 ~ 18)는 이 SQL 이 바로 차례에 넣음
        이미 있는 판정 기억(다시 판정 결과 · 「다시 볼 것」 표시여도)을 그대로 씀 · AI 는 승인된 학생 중 판정 기억이 아예 없는 학생만
   순서: 200 실행 뒤 · 함수 king-pick · king-send 를 먼저 다시 배포 → 이 SQL(먼저 실행하면 ⑥ 차례를 예전 king-pick 이 AI 다시 판정으로 돌림)
   ============================================================ */

/* ---------- ① 근거 표 ---------- */
create table if not exists public.king_evidence (
  class_name text not null,
  lesson_day date not null,
  kind       text not null,
  student_id uuid not null references public.students(id) on delete cascade,
  cand       jsonb not null default '{}'::jsonb,       /* _king_cand 모양(사진 · PDF 쪽 · fid · 점수 · 이유 · conf · 판단 방식 · 내부 근거) */
  score      integer not null default 0,
  conf       text not null default 'unseen',
  photo      boolean not null default false,           /* 카드에 넣을 사진(그 종류 사진 · 쪽 그림)이 있음 */
  judged     boolean not null default false,           /* AI 판정 결과로 만든 근거 */
  at         timestamptz not null default now(),
  primary key (class_name, lesson_day, kind, student_id),
  constraint king_evidence_kind check (kind in ('wrong', 'text'))
);
create index if not exists king_evidence_day_idx on public.king_evidence (lesson_day);
alter table public.king_evidence enable row level security;
revoke all on public.king_evidence from anon, authenticated;

/* 카드에 넣을 사진이 있는 근거 — 사진 id(fids) · 쪽 그림(pgs) · 또는 예전 후보(fid + 사진 주소) */
create or replace function public._king_photo(c jsonb)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(jsonb_typeof(c) = 'object' and (
      (case when jsonb_typeof(c -> 'fids') = 'array' then jsonb_array_length(c -> 'fids') else 0 end) > 0
      or (case when jsonb_typeof(c -> 'pgs') = 'array' then jsonb_array_length(c -> 'pgs') else 0 end) > 0
      or (coalesce(c ->> 'fid', '') ~ '^\d+$' and coalesce(c ->> 'img', '') <> '')), false);
$$;
revoke all on function public._king_photo(jsonb) from public, anon, authenticated;

/* 그 학생 근거 찾기 — 전체 근거 → 후보 · 예비(p_list) · 사진 있는 것 먼저 */
create or replace function public._king_ev_find(p_class text, p_day date, p_kind text, p_sid uuid, p_list jsonb)
returns jsonb language sql stable security definer set search_path = public as $$
  select z.c from (
    select e.cand as c, 0 as src from public.king_evidence e
     where e.class_name = p_class and e.lesson_day = p_day and e.kind = p_kind and e.student_id = p_sid
    union all
    select x, 1 from jsonb_array_elements(case when jsonb_typeof(p_list) = 'array' then p_list else '[]'::jsonb end) x
     where jsonb_typeof(x) = 'object' and x ->> 'sid' = p_sid::text
  ) z order by public._king_photo(z.c) desc, z.src limit 1;
$$;
revoke all on function public._king_ev_find(text, date, text, uuid, jsonb) from public, anon, authenticated;

/* 서버(king-pick) — 그 주 판정한 학생 근거 저장 · 고치기만(지우지 않음)
   p_rows = [{ kind, j(AI 로 본 근거), cand }] · 400줄까지 · AI 로 본 근거는 안 본 근거로 덮지 않음 · 사진 칸은 비어 있는 새 값으로 지우지 않음
   저장 뒤 — 사진이 없던 승인 고정본(pick_ev)만 사진 있는 근거로 채움 */
create or replace function public.king_evidence_save(p_class text, p_sat date, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n int := 0;
begin
  if btrim(coalesce(p_class, '')) = '' or p_sat is null or jsonb_typeof(p_rows) <> 'array' then return 0; end if;
  insert into public.king_evidence as e (class_name, lesson_day, kind, student_id, cand, score, conf, photo, judged, at)
  select p_class, p_sat, y.k, (y.c ->> 'sid')::uuid, y.c, coalesce((y.c ->> 'score')::int, 0), coalesce(y.c ->> 'conf', 'unseen'), public._king_photo(y.c), y.j, now()
    from (select distinct on (q.x ->> 'kind', q.x -> 'cand' ->> 'sid') q.x ->> 'kind' as k, public._king_cand(q.x -> 'cand') as c, coalesce(q.x ->> 'j', '') = 'true' as j
            from (select x from jsonb_array_elements(p_rows) x limit 400) q
           where q.x ->> 'kind' in ('wrong', 'text') and jsonb_typeof(q.x -> 'cand') = 'object'
             and coalesce(q.x -> 'cand' ->> 'sid', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') y
   where exists (select 1 from public.students s where s.id = (y.c ->> 'sid')::uuid)
  on conflict (class_name, lesson_day, kind, student_id) do update set
    cand = case when not excluded.photo and e.photo
                then excluded.cand || coalesce((select jsonb_object_agg(p.key, p.value) from jsonb_each(e.cand) p where p.key in ('img', 'fid', 'fids', 'pgs', 'pdfp', 'pdf')), '{}'::jsonb)
                else excluded.cand end,
    score = excluded.score, conf = excluded.conf, photo = e.photo or excluded.photo, judged = e.judged or excluded.judged, at = now()
   where excluded.judged or not e.judged;
  get diagnostics n = row_count;
  update public.king_weeks k set pick_ev = e.cand
    from public.king_evidence e
   where k.class_name = p_class and k.lesson_day = p_sat and k.report and k.status = 'picked' and k.picked is not null
     and e.class_name = k.class_name and e.lesson_day = k.lesson_day and e.kind = k.kind and e.student_id = k.picked and e.photo
     and not public._king_photo(k.pick_ev);
  return n;
end;
$$;
revoke all on function public.king_evidence_save(text, date, jsonb) from public, anon, authenticated;
grant execute on function public.king_evidence_save(text, date, jsonb) to service_role;

/* ---------- ② 승인 고정본 — 승인되는 순간(누가 · 어떻게든) 그 학생 근거를 고정 ---------- */
alter table public.king_weeks add column if not exists pick_ev jsonb;

create or replace function public._king_pick_ev_trg()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from 'picked' or new.picked is null then new.pick_ev := null; return new; end if;
  if not coalesce(new.report, false) or new.kind not in ('wrong', 'text') then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'picked' and old.picked is not distinct from new.picked then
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
drop trigger if exists king_weeks_pick_ev on public.king_weeks;
create trigger king_weeks_pick_ev before insert or update on public.king_weeks
  for each row execute function public._king_pick_ev_trg();

/* 이미 승인된 줄 — 지금 있는 후보 · 예비에서 고정본(없으면 비워 둠 · ⑥ 근거 채우기가 채움) */
update public.king_weeks set picked = picked where report and status = 'picked' and picked is not null and not public._king_photo(pick_ev);

/* ---------- ③ 코치룸 목록 — 176 + pick_ev · ev(그 주 근거 · 점수순 · 최근 2주 보고서 줄만 · 내부 근거의 긴 칸은 뺌) ---------- */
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

/* ---------- ④ 발송 — 190 + photo(승인 학생 사진 있음) · 이유는 고정본에서도 · 카드는 사진 있는 새 판(card_v 3)만 ---------- */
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

/* 코치룸 수동 발송(sms-send purpose "king") — 173 + 사진 없는 승인 줄은 시험 · 실제 발송 모두 막음 */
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

/* ---------- ⑤ 카드 페이지 — 200 + 같은 근거(고정본 → 전체 근거 → 후보 · 예비) ---------- */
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
    'kind', k.kind, 'to', k.period_to, 'expires', l.expires,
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

/* ---------- ⑥ 근거 채우기(AI 없이) — 다시 판정 차례에 mode 'ev' ---------- */
alter table public.king_redo add column if not exists mode text not null default 'judge';
alter table public.king_redo drop constraint if exists king_redo_mode;
alter table public.king_redo add constraint king_redo_mode check (mode in ('judge', 'ev'));

/* [PDF 포함 다시 판정] — 200 그대로 + mode 'judge' */
create or replace function public.king_redo_req(p_sat date, p_class text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t jsonb; n int := 0;
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if p_sat is null or extract(isodow from p_sat)::int <> 6 or p_sat < (now() at time zone 'Asia/Seoul')::date - 28 then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  t := public.king_report_targets(p_sat);
  insert into public.king_redo as r (sat, class_name, asked_at, asked_by, steps, lock_until, done_at, last, mode)
  select p_sat, x ->> 'class', now(), left(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', ''), 120), 0, null, null, '{}'::jsonb, 'judge'
    from jsonb_array_elements(coalesce(t, '[]'::jsonb)) x
   where p_class is null or x ->> 'class' = p_class
  on conflict (sat, class_name) do update set asked_at = now(), asked_by = excluded.asked_by, steps = 0, lock_until = null, done_at = null, last = '{}'::jsonb, mode = 'judge';
  get diagnostics n = row_count;
  update public.king_ai_cache c set result = c.result || '{"stale": true}'::jsonb
   where c.lesson_day = p_sat and exists (select 1 from public.king_redo r where r.sat = p_sat and r.class_name = c.class_name and r.done_at is null);
  return jsonb_build_object('ok', true, 'n', n);
end;
$$;
revoke all on function public.king_redo_req(date, text) from public, anon;
grant execute on function public.king_redo_req(date, text) to authenticated;

/* 원장 — [근거 다시 채우기](AI 없이 · 판정 기억 그대로 · 승인된 학생 중 기억이 아예 없는 학생만 AI) · 다시 판정 중인 반은 그대로 둠(그 판정이 근거를 남김) */
create or replace function public.king_ev_req(p_sat date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int := 0;
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if p_sat is null or extract(isodow from p_sat)::int <> 6 or p_sat < (now() at time zone 'Asia/Seoul')::date - 28 then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  insert into public.king_redo as r (sat, class_name, asked_at, asked_by, steps, lock_until, done_at, last, mode)
  select distinct p_sat, k.class_name, now(), left(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', ''), 120), 0, null::timestamptz, null::timestamptz, '{}'::jsonb, 'ev'
    from public.king_weeks k where k.lesson_day = p_sat and k.report
  on conflict (sat, class_name) do update set asked_at = now(), asked_by = excluded.asked_by, steps = 0, lock_until = null, done_at = null, last = '{}'::jsonb, mode = 'ev'
   where r.done_at is not null or r.mode = 'ev';
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end;
$$;
revoke all on function public.king_ev_req(date) from public, anon;
grant execute on function public.king_ev_req(date) to authenticated;

/* 예약(서버) — 200 + mode */
create or replace function public.king_redo_take(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.king_redo;
begin
  select * into r from public.king_redo
   where done_at is null and steps < 200 and asked_at > p_now - interval '3 days' and (lock_until is null or lock_until < p_now)
   order by asked_at, sat, class_name limit 1 for update skip locked;
  if not found then return null; end if;
  update public.king_redo set lock_until = p_now + interval '5 minutes', steps = steps + 1 where sat = r.sat and class_name = r.class_name;
  return jsonb_build_object('class', r.class_name, 'lesson', r.sat, 'mode', r.mode);
end;
$$;
revoke all on function public.king_redo_take(timestamptz) from public, anon, authenticated;
grant execute on function public.king_redo_take(timestamptz) to service_role;

/* 진행 보기 — 200 + mode */
create or replace function public.king_redo_stat(p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(jsonb_build_object('class', r.class_name, 'asked', r.asked_at, 'done', r.done_at, 'steps', r.steps, 'mode', r.mode,
                                        'busy', r.lock_until is not null and r.lock_until > now(), 'left', r.last -> 'left', 'ai', r.last -> 'ai', 'pdf', r.last -> 'pdf',
                                        'big', r.last -> 'big', 'fail', r.last -> 'fail', 'ev', r.last -> 'ev', 'stop', r.done_at is null and (r.steps >= 200 or r.asked_at <= now() - interval '3 days'))
           order by r.class_name)
      from public.king_redo r where r.sat = p_sat), '[]'::jsonb) end;
$$;
revoke all on function public.king_redo_stat(date) from public, anon;
grant execute on function public.king_redo_stat(date) to authenticated;

/* 12/14 ~ 18 주(토 12/19) — 바로 근거 채우기 차례에 넣음(다시 판정이 아직 도는 반은 그대로 · 그 판정이 근거를 남김) */
insert into public.king_redo as r (sat, class_name, asked_at, asked_by, steps, lock_until, done_at, last, mode)
select distinct date '2026-12-19', k.class_name, now(), 'migration-201', 0, null::timestamptz, null::timestamptz, '{}'::jsonb, 'ev'
  from public.king_weeks k where k.lesson_day = date '2026-12-19' and k.report
on conflict (sat, class_name) do update set asked_at = now(), asked_by = 'migration-201', steps = 0, lock_until = null, done_at = null, last = '{}'::jsonb, mode = 'ev'
 where r.done_at is not null or r.mode = 'ev';

/* 확인 — 1 ~ 6 은 true · 7 은 숫자(12/19 주 근거 채우기 차례 반 수) */
select '1 근거 표 king_evidence · 저장(서버만)' as what, (to_regclass('public.king_evidence') is not null and to_regprocedure('public.king_evidence_save(text, date, jsonb)') is not null)::text as ok
union all select '2 승인 고정본 pick_ev · 트리거', (exists (select 1 from information_schema.columns where table_name = 'king_weeks' and column_name = 'pick_ev')
                                               and exists (select 1 from pg_trigger where tgname = 'king_weeks_pick_ev'))::text
union all select '3 코치룸 목록 pick_ev · ev', (position('''ev''' in pg_get_functiondef('public.king_list(integer)'::regprocedure)) > 0)::text
union all select '4 발송 사진 확인(photo · nophoto)', (position('''photo''' in pg_get_functiondef('public.king_send_plan(date)'::regprocedure)) > 0
                                                  and position('nophoto' in pg_get_functiondef('public.king_sms_check(bigint[], uuid[], boolean)'::regprocedure)) > 0)::text
union all select '5 카드 페이지 같은 근거', (position('_king_ev_find' in pg_get_functiondef('public.king_link_get(text)'::regprocedure)) > 0)::text
union all select '6 근거 채우기 차례(mode ev)', (to_regprocedure('public.king_ev_req(date)') is not null and position('mode' in pg_get_functiondef('public.king_redo_take(timestamptz)'::regprocedure)) > 0)::text
union all select '7 12/19 주 근거 채우기 차례 반 수', (select count(*)::text from public.king_redo where sat = date '2026-12-19' and mode = 'ev' and done_at is null);

notify pgrst, 'reload schema';
