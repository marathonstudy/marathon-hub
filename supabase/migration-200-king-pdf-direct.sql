/* ============================================================
   migration-200 — 주간 우수자 · PDF 를 서버가 그대로 AI 판정 + 큰 사진 다시 판정 (20261223a · 199 다음 · 다시 실행해도 안전)
   현상: 코치룸 브라우저(pdf.js)로 PDF 를 쪽 그림으로 바꾸는 길은 PC · 창에 따라 멈춤(12/23 48/149 에서 정지 · 시간 초과 66)
         AI 에 보내는 사진이 미리보기(약 600px)라 「글씨 판독 어려움」이 잦음 → PDF 학생과 사진 학생이 같은 조건이 아님
   방법(함수 king-pick):
     ① PDF 는 앱에서 서버로 직접 받아 Claude 에 PDF 문서 그대로(쪽 그림 없이) · 한도(100쪽 · 20MB)를 넘으면 앞쪽만 잘라 보냄(pdf-lib)
        받기 실패 · 한도 초과는 이유를 남기고 다음 단계에서 다시(3번까지) · 쪽 그림(195 · 브라우저)은 화면용 선택 기능
     ② 1차(미리보기)로 반 · 상마다 앞 5명 → 그 학생 사진만 큰 사진(앱 /api/hub/thumb 긴 변 1280px · 원본은 읽기만)으로 다시 판정
   이 SQL:
     ① king_report_inputs — 미리보기에 par(쪽 줄의 PDF id) · 학생마다 그 주 PDF 목록 docs(id · 앱 주소 · 날짜 · 쪽 그림 있음)
     ② _king_cand — pdfp(판정에 쓴 PDF 쪽 4개까지 · PDF id · 쪽 · 앱 주소) · king_link_get — 카드 페이지에 PDF 쪽 링크(pdfs)
     ③ AI 비용 기록 king_ai_runs(미리보기 · PDF 포함 · 큰 사진 · PDF 받기 실패) · king_cost_week(직원 · 평균 · 이번 주 예상)
     ④ [PDF 포함 다시 판정] — 서버 차례 king_redo(원장이 넣음 · 창을 닫아도 계속) · 2분마다 예약 king-redo 가 한 반씩(가져감 표시 5분)
        넣을 때 그 주 AI 판정 기억을 「다시 볼 것」으로(지우지 않음) · 승인된 줄 · 축하 문자 보낸 줄은 그대로(king_report_save)
     ⑤ king_due — 다시 판정 중인 반은 15분 예약이 같이 잡지 않음 · 월요일 0 ~ 10시 도전 다시 계산이 한 번에 안 끝나면 이어서(199 빈틈)
   함수 king-pick · king-card 다시 배포
   ============================================================ */

/* ---------- ① 우수자 입력 — 195 그대로 + 미리보기 par · 그 주 PDF 목록 docs ---------- */
create or replace function public.king_report_inputs(p_class text, p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('from', p_sat - 5, 'to', p_sat - 1, 'students', coalesce((
    select jsonb_agg(jsonb_build_object(
      'sid', s.id,
      'subs', coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(r.subs, '[]'::jsonb)) x
                         where coalesce(x ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T'
                           and ((x ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'cal', coalesce((select jsonb_agg(jsonb_build_object('date', c ->> 'date', 'status', c ->> 'status'))
                         from jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c
                        where coalesce(c ->> 'date', '') between (p_sat - 5)::text and (p_sat - 1)::text), '[]'::jsonb),
      'hist', coalesce((select jsonb_agg(jsonb_build_object('at', h ->> 'submittedAt', 'late', coalesce((h ->> 'late')::boolean, false),
                                                            'wa', h -> 'wa', 'tc', h -> 'tc', 'g', coalesce((h ->> 'g')::int, 0), 'rj', coalesce((h ->> 'rj')::int, 0)))
                         from jsonb_array_elements(case when jsonb_typeof(r.data -> 'history') = 'array' then r.data -> 'history' else '[]'::jsonb end) h
                        where coalesce(h ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T'
                          and ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'thumbs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'ink', f.ink, 'kind', f.kind, 'src', f.src, 'day', f.sub_day, 'pg', f.pg, 'par', f.parent_id)
                                           order by f.sub_at desc, coalesce(f.pg_hand, 0) desc, f.ink desc nulls last, f.id)
                           from public.sub_files f
                          where f.student_id = s.id and f.sub_day between p_sat - 5 and p_sat - 1
                            and not (f.kind = 'pdf' and exists (select 1 from public.sub_files g where g.parent_id = f.id))), '[]'::jsonb),
      'pdfs', (select count(*) from public.sub_files f where f.student_id = s.id and f.kind = 'pdf' and f.sub_day between p_sat - 5 and p_sat - 1),
      'docs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'src', f.src, 'day', f.sub_day,
                                                          'pages', case when coalesce(f.pg_n ->> 'pages', '') ~ '^\d{1,5}$' then (f.pg_n ->> 'pages')::int end,
                                                          'has_pg', exists (select 1 from public.sub_files g where g.parent_id = f.id))
                                       order by f.sub_at desc, f.id)
                         from public.sub_files f
                        where f.student_id = s.id and f.kind = 'pdf' and f.sub_day between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'award', public._king_last(s.id, p_sat)))
      from public.students s left join public.app_records r on r.student_id = s.id
     where not s.archived
       and (s.class_name = p_class or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = p_class))), '[]'::jsonb));
$$;
revoke all on function public.king_report_inputs(text, date) from public, anon, authenticated;
grant execute on function public.king_report_inputs(text, date) to service_role;

/* ---------- ② 후보 칸 — 195 그대로 + pdfp(판정에 쓴 PDF 쪽 · 앱 주소는 marathonstudy.com 만) ---------- */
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
    'int', case when jsonb_typeof(x -> 'int') = 'object' and length((x -> 'int')::text) <= 4000 then x -> 'int' else '{}'::jsonb end);
$$;

/* 카드 링크 — 195 그대로 + pdfs(쪽 그림이 없는 PDF 쪽 · 그 학생 그 PDF 만 · 앱 주소 + 쪽) */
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

/* ---------- ③ AI 비용 기록 — 부를 때마다 한 줄(학생 이름 · 사진 · 답 원문 없음) ---------- */
create table if not exists public.king_ai_runs (
  id         bigserial primary key,
  sat        date not null,
  class_name text not null,
  student_id uuid references public.students(id) on delete set null,
  kind       text not null,                 /* thumb 미리보기만 · pdf PDF 포함 · big 큰 사진 다시 판정 · pdf_get PDF 받기 실패(AI 안 부름) */
  imgs       integer not null default 0,
  docs       integer not null default 0,
  pages      integer not null default 0,    /* 보낸 PDF 쪽 수 */
  pages_all  integer not null default 0,    /* 그 PDF 들 전체 쪽 수 */
  cut        boolean not null default false,
  kb         integer not null default 0,    /* 보낸 PDF · 사진 크기 */
  in_tok     integer not null default 0,
  out_tok    integer not null default 0,
  cost       numeric not null default 0,
  ok         boolean not null default true,
  err        text not null default '',
  ms         integer not null default 0,
  at         timestamptz not null default now(),
  constraint king_ai_runs_kind check (kind in ('thumb', 'pdf', 'big', 'pdf_get'))
);
create index if not exists king_ai_runs_sat_idx on public.king_ai_runs (sat, class_name);
create index if not exists king_ai_runs_at_idx on public.king_ai_runs (at desc);
alter table public.king_ai_runs enable row level security;
revoke all on public.king_ai_runs from anon, authenticated;

create or replace function public.king_ai_run_put(p_row jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int := 0;
begin
  if jsonb_typeof(p_row) <> 'object' or coalesce(p_row ->> 'kind', '') not in ('thumb', 'pdf', 'big', 'pdf_get')
     or coalesce(p_row ->> 'sat', '') !~ '^\d{4}-\d{2}-\d{2}$' or btrim(coalesce(p_row ->> 'class', '')) = '' then return false; end if;
  insert into public.king_ai_runs (sat, class_name, student_id, kind, imgs, docs, pages, pages_all, cut, kb, in_tok, out_tok, cost, ok, err, ms)
  values ((p_row ->> 'sat')::date, left(p_row ->> 'class', 60),
          case when coalesce(p_row ->> 'sid', '') ~ '^[0-9a-f-]{36}$' and exists (select 1 from public.students s where s.id = (p_row ->> 'sid')::uuid) then (p_row ->> 'sid')::uuid end,
          p_row ->> 'kind',
          least(99, greatest(0, coalesce((p_row ->> 'imgs')::int, 0))), least(99, greatest(0, coalesce((p_row ->> 'docs')::int, 0))),
          least(9999, greatest(0, coalesce((p_row ->> 'pages')::int, 0))), least(99999, greatest(0, coalesce((p_row ->> 'pages_all')::int, 0))),
          coalesce((p_row ->> 'cut')::boolean, false), least(999999, greatest(0, coalesce((p_row ->> 'kb')::int, 0))),
          least(99999999, greatest(0, coalesce((p_row ->> 'in_tok')::int, 0))), least(9999999, greatest(0, coalesce((p_row ->> 'out_tok')::int, 0))),
          least(100, greatest(0, coalesce((p_row ->> 'cost')::numeric, 0))), coalesce((p_row ->> 'ok')::boolean, true),
          left(regexp_replace(coalesce(p_row ->> 'err', ''), '[\r\n\t]+', ' ', 'g'), 80), least(9999999, greatest(0, coalesce((p_row ->> 'ms')::int, 0))));
  get diagnostics n = row_count;
  delete from public.king_ai_runs where at < now() - interval '120 days';
  return n > 0;
end;
$$;
revoke all on function public.king_ai_run_put(jsonb) from public, anon, authenticated;
grant execute on function public.king_ai_run_put(jsonb) to service_role;

/* 비용 보기(직원) — 최근 28일 평균(없으면 null) · 이번 주(p_sat) 쓴 돈 · 이번 주 예상
   PDF 1개 평균 = (PDF 포함 판정 1번 평균 − 미리보기만 판정 1번 평균) ÷ 그 판정에 들어간 PDF 평균 수(사진 몫을 뺀 추정)
   큰 사진 1명 평균 = 큰 사진 다시 판정 1번(학생 1명) 평균
   이번 주 예상 = 그 주 PDF 수 × PDF 1개 평균 + 반 수 × 2상 × 5명 × 큰 사진 1명 평균 + 그 주 판정한 학생 수(없으면 반 수 × 16) × 미리보기 1명 평균 */
create or replace function public.king_cost_week(p_sat date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a_thumb numeric; a_pdf numeric; d_pdf numeric; a_big numeric; per_doc numeric; n_pdf int; n_cls int; n_judged int; spent numeric; est numeric;
        r jsonb;
begin
  if not public.is_staff() or p_sat is null then return null; end if;
  select avg(cost) into a_thumb from public.king_ai_runs where kind = 'thumb' and ok and at > now() - interval '28 days';
  select avg(cost), avg(nullif(docs, 0)) into a_pdf, d_pdf from public.king_ai_runs where kind = 'pdf' and ok and at > now() - interval '28 days';
  select avg(cost) into a_big from public.king_ai_runs where kind = 'big' and ok and at > now() - interval '28 days';
  per_doc := case when a_pdf is null or coalesce(d_pdf, 0) = 0 then null else greatest(0, a_pdf - coalesce(a_thumb, 0)) / d_pdf end;
  select count(*) into n_pdf from public.sub_files f where f.kind = 'pdf' and f.sub_day between p_sat - 5 and p_sat - 1;
  select count(distinct class_name) into n_cls from public.king_weeks where lesson_day = p_sat and report;
  select count(distinct (class_name, student_id)) into n_judged from public.king_ai_runs where sat = p_sat and kind in ('thumb', 'pdf');
  select coalesce(sum(cost), 0) into spent from public.king_ai_runs where sat = p_sat;
  est := coalesce(n_pdf * per_doc, 0) + coalesce(n_cls * 2 * 5 * a_big, 0)
       + coalesce(greatest(n_judged, n_cls * 16) * a_thumb, 0);
  select jsonb_build_object(
    'n', jsonb_build_object('thumb', count(*) filter (where kind = 'thumb'), 'pdf', count(*) filter (where kind = 'pdf'), 'big', count(*) filter (where kind = 'big'),
                            'pdf_get', count(*) filter (where kind = 'pdf_get'), 'fail', count(*) filter (where not ok), 'cut', count(*) filter (where cut)),
    'why', coalesce((select jsonb_object_agg(e, n) from (select err e, count(*) n from public.king_ai_runs where sat = p_sat and not ok group by err) z), '{}'::jsonb))
    into r from public.king_ai_runs where sat = p_sat;
  return jsonb_build_object('sat', p_sat,
    'avg_thumb', round(a_thumb, 5), 'avg_pdf_call', round(a_pdf, 5), 'avg_doc', round(per_doc, 5), 'avg_big', round(a_big, 5),
    'week_pdfs', n_pdf, 'classes', n_cls, 'judged', n_judged, 'spent', round(spent, 4), 'est', round(est, 4), 'runs', r);
end;
$$;
revoke all on function public.king_cost_week(date) from public, anon;
grant execute on function public.king_cost_week(date) to authenticated, service_role;

/* ---------- ④ [PDF 포함 다시 판정] — 서버 차례 ---------- */
create table if not exists public.king_redo (
  sat        date not null,
  class_name text not null,
  asked_at   timestamptz not null default now(),
  asked_by   text not null default '',
  steps      integer not null default 0,
  lock_until timestamptz,
  done_at    timestamptz,
  last       jsonb not null default '{}'::jsonb,     /* 마지막 단계 요약(남은 학생 · 판정 · 실패) — 이름 없음 */
  primary key (sat, class_name)
);
alter table public.king_redo enable row level security;
revoke all on public.king_redo from anon, authenticated;

/* 원장 — 그 주 보고서 대상 반 전부(또는 한 반)를 차례에 넣음 · 그 주 AI 판정 기억은 「다시 볼 것」(stale)으로만 표시 */
create or replace function public.king_redo_req(p_sat date, p_class text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t jsonb; n int := 0;
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if p_sat is null or extract(isodow from p_sat)::int <> 6 or p_sat < (now() at time zone 'Asia/Seoul')::date - 28 then return jsonb_build_object('ok', false, 'reason', 'input'); end if;
  t := public.king_report_targets(p_sat);
  insert into public.king_redo as r (sat, class_name, asked_at, asked_by, steps, lock_until, done_at, last)
  select p_sat, x ->> 'class', now(), left(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', ''), 120), 0, null, null, '{}'::jsonb
    from jsonb_array_elements(coalesce(t, '[]'::jsonb)) x
   where p_class is null or x ->> 'class' = p_class
  on conflict (sat, class_name) do update set asked_at = now(), asked_by = excluded.asked_by, steps = 0, lock_until = null, done_at = null, last = '{}'::jsonb;
  get diagnostics n = row_count;
  update public.king_ai_cache c set result = c.result || '{"stale": true}'::jsonb
   where c.lesson_day = p_sat and exists (select 1 from public.king_redo r where r.sat = p_sat and r.class_name = c.class_name and r.done_at is null);
  return jsonb_build_object('ok', true, 'n', n);
end;
$$;
revoke all on function public.king_redo_req(date, text) from public, anon;
grant execute on function public.king_redo_req(date, text) to authenticated;

/* 예약(서버) — 아직 안 끝난 반 하나를 가져감(5분 표시 · 겹치지 않게) · 200단계 · 3일 넘으면 그만 */
create or replace function public.king_redo_take(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.king_redo;
begin
  select * into r from public.king_redo
   where done_at is null and steps < 200 and asked_at > p_now - interval '3 days' and (lock_until is null or lock_until < p_now)
   order by asked_at, sat, class_name limit 1 for update skip locked;
  if not found then return null; end if;
  update public.king_redo set lock_until = p_now + interval '5 minutes', steps = steps + 1 where sat = r.sat and class_name = r.class_name;
  return jsonb_build_object('class', r.class_name, 'lesson', r.sat);
end;
$$;
create or replace function public.king_redo_mark(p_sat date, p_class text, p_done boolean, p_last jsonb default '{}'::jsonb)
returns boolean language sql security definer set search_path = public as $$
  update public.king_redo set lock_until = null, last = case when jsonb_typeof(p_last) = 'object' and length(p_last::text) <= 2000 then p_last else last end,
         done_at = case when p_done then now() else done_at end
   where sat = p_sat and class_name = p_class and done_at is null;
  select true;
$$;
revoke all on function public.king_redo_take(timestamptz) from public, anon, authenticated;
revoke all on function public.king_redo_mark(date, text, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.king_redo_take(timestamptz) to service_role;
grant execute on function public.king_redo_mark(date, text, boolean, jsonb) to service_role;

/* 코치룸(직원) — 그 주 다시 판정 진행(반마다 · 끝 · 단계 · 남은 학생) */
create or replace function public.king_redo_stat(p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(jsonb_build_object('class', r.class_name, 'asked', r.asked_at, 'done', r.done_at, 'steps', r.steps,
                                        'busy', r.lock_until is not null and r.lock_until > now(), 'left', r.last -> 'left', 'ai', r.last -> 'ai', 'pdf', r.last -> 'pdf',
                                        'big', r.last -> 'big', 'fail', r.last -> 'fail', 'stop', r.done_at is null and (r.steps >= 200 or r.asked_at <= now() - interval '3 days'))
           order by r.class_name)
      from public.king_redo r where r.sat = p_sat), '[]'::jsonb) end;
$$;
revoke all on function public.king_redo_stat(date) from public, anon;
grant execute on function public.king_redo_stat(date) to authenticated;

/* 2분마다 — 다시 판정 차례가 없으면 함수는 바로 끝(한 번 묻고 끝) */
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'king-redo';
  end if;
exception when others then null;
end $$;
select cron.schedule('king-redo', '*/2 * * * *', $job$
  select net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/king-pick',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := '{"action":"redo"}'::jsonb,
    timeout_milliseconds := 150000
  )
  where exists (select 1 from public.king_redo where done_at is null and steps < 200 and asked_at > now() - interval '3 days');
$job$);

/* ---------- ⑤ king_due — 199 그대로 + 다시 판정 중인 반은 빼고 · 월 0 ~ 10시 도전 다시 계산 이어서(cont) ---------- */
create or replace function public.king_due(p_now timestamptz default now(), p_limit integer default 3)
returns jsonb language sql stable security definer set search_path = public as $$
  with d as (select (p_now at time zone 'Asia/Seoul')::date as t, extract(hour from (p_now at time zone 'Asia/Seoul'))::int as h),
  sat as (select case when extract(isodow from t)::int >= 6 then t - (extract(isodow from t)::int - 6) end as s from d),
  mon as (select case when extract(isodow from t)::int = 1 and h < 10 then t - 2 end as s from d),
  hyun as (
    select distinct w.class_name, w.lesson_day from public.hw_weeks w, d
     where btrim(coalesce(w.class_name, '')) <> ''
       and w.lesson_day between d.t - 6 and d.t
       and not exists (select 1 from public.classes c where c.name = w.class_name and coalesce(c.kind, '') = 'online')
       and not exists (select 1 from public.king_weeks k where k.class_name = w.class_name and k.lesson_day = w.lesson_day)),
  onl as (
    select c.name as class_name, sat.s as lesson_day from public.classes c, sat
     where sat.s is not null and coalesce(c.kind, '') = 'online' and not coalesce(c.archived, false)
       and public._king_live(c.name, sat.s - 1)
       and (not exists (select 1 from public.king_weeks k where k.class_name = c.name and k.lesson_day = sat.s)
            or exists (select 1 from public.king_weeks k where k.class_name = c.name and k.lesson_day = sat.s and k.report
                         and k.status in ('open', 'none') and coalesce(k.sms_n, 0) = 0
                         and (k.calc_at < (sat.s::timestamp at time zone 'Asia/Seoul') or k.calc_left > 0)))),
  chl as (
    select distinct k.class_name, mon.s as lesson_day from public.king_challenges k, mon
     where mon.s is not null and k.sat = mon.s
       and exists (select 1 from public.king_weeks w where w.class_name = k.class_name and w.lesson_day = mon.s and w.report and coalesce(w.sms_n, 0) = 0)
       and k.updated_at > coalesce((select max(coalesce(w.chal_at, w.calc_at)) from public.king_weeks w where w.class_name = k.class_name and w.lesson_day = mon.s and w.report), '-infinity'::timestamptz)),
  cont as (
    select distinct w.class_name, w.lesson_day from public.king_weeks w, mon
     where mon.s is not null and w.lesson_day = mon.s and w.report and w.calc_left > 0 and w.status in ('open', 'none') and coalesce(w.sms_n, 0) = 0),
  x0 as (select class_name, lesson_day, false as report from hyun
         union all select class_name, lesson_day, true from onl
         union select class_name, lesson_day, true from chl
         union select class_name, lesson_day, true from cont),
  x as (select * from x0
         where not exists (select 1 from public.king_redo r where r.class_name = x0.class_name and r.sat = x0.lesson_day and r.done_at is null
                             and r.steps < 200 and r.asked_at > p_now - interval '3 days'))
  select case when not (public._king_cfg() ->> 'on')::boolean then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('class', y.class_name, 'lesson', y.lesson_day, 'report', y.report) order by y.lesson_day, y.class_name)
      from (select * from x order by lesson_day, class_name limit greatest(1, least(p_limit, 10))) y), '[]'::jsonb) end;
$$;
revoke all on function public.king_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.king_due(timestamptz, integer) to service_role;

/* 확인 — 1 ~ 6 은 true · 7 은 숫자 */
select '1 우수자 입력에 PDF 목록(docs)' as what, (position('''docs''' in pg_get_functiondef('public.king_report_inputs(text, date)'::regprocedure)) > 0)::text as ok
union all select '2 후보 칸 pdfp · 카드 pdfs', (position('pdfp' in pg_get_functiondef('public._king_cand(jsonb)'::regprocedure)) > 0
                                               and position('''pdfs''' in pg_get_functiondef('public.king_link_get(text)'::regprocedure)) > 0)::text
union all select '3 AI 비용 기록 · 보기', (to_regclass('public.king_ai_runs') is not null and to_regprocedure('public.king_cost_week(date)') is not null)::text
union all select '4 다시 판정 차례', (to_regclass('public.king_redo') is not null and to_regprocedure('public.king_redo_req(date,text)') is not null
                                    and to_regprocedure('public.king_redo_take(timestamptz)') is not null)::text
union all select '5 예약 king-redo(2분)', (exists (select 1 from cron.job where jobname = 'king-redo' and schedule = '*/2 * * * *'))::text
union all select '6 king_due 이어서(cont) · 다시 판정 반 빼기', (position('king_redo' in pg_get_functiondef('public.king_due(timestamptz, integer)'::regprocedure)) > 0)::text
union all select '7 12/14 ~ 18 PDF 수', (select count(*)::text from public.sub_files where kind = 'pdf' and sub_day between date '2026-12-14' and date '2026-12-18');

notify pgrst, 'reload schema';
