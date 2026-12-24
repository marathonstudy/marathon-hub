/* ============================================================
   migration-204 — 20261224c 우수자 판정 — 작은 미리보기 대신 큰 사진으로
   현상(v6 · 12/19 예비고2): 답 읽기는 정상인데 54장 중 20장이 D — AI 답이 readable false · 「판별 불가」
   원인: 첫 판정에 600px 미리보기(3장 합쳐 약 120KB)를 보냄 → 손글씨를 못 읽음 · 큰 사진(1280px)은 앞 5명 다시 판정에만 → 첫 판정에서 D 가 된 학생은 다시 볼 기회 없음
   함수 king-pick v7 — 사진(image)은 처음부터 앱 큰 사진(긴 변 1400px · 원래 작은 사진은 원본 그대로 · 원본은 읽기만) · 안 되면 미리보기
     · 「D 판별 불가」 장은 그 장만 긴 변 2000px(안 되면 원본)으로 한 번 더(kind zoom) · 그래도 못 읽으면 판별 불가 그대로(빈 페이지로 바꾸지 않음)
     · D 빈 페이지(blank)와 D 판별 불가(unread)를 따로 저장 · 한 요청 6장 · 12MB 넘으면 나눠 보냄
   ① 근거 한 명(_king_cand) — 203 + 페이지 종류 unread · 종류 수 u
   ② 비용 기록 king_ai_runs — kind zoom(판별 불가 장 다시 보기) 추가 · 나머지 그대로
   ③ 12/19 주 — 예비고2 반만 먼저 다시 판정 차례(반 이름에 「예비고2」 · 없으면 「고2」 · 없으면 반 이름 순 첫 반)
      확인 뒤 supabase/king-page-redo-rest-1224c.sql 로 나머지 두 반
   ④ 이번 주 6칸 발송 보류(recheck)는 그대로(건드리지 않음)
   순서: 함수 king-pick 을 먼저 다시 배포 → 이 SQL(먼저 실행하면 예전 king-pick(v6 · 작은 미리보기)이 다시 판정해 비용만 나감)
   203 다음 · 두 번 실행해도 됨(차례는 처음 한 번만) · 학생 원본 · 근거 표 줄은 지우지 않음
   ============================================================ */

/* ---------- ① 근거 한 명 — 203 + unread ---------- */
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
            'd', case when coalesce(x -> 'kc' ->> 'd', '') ~ '^\d{1,2}$' then (x -> 'kc' ->> 'd')::int else 0 end,
            'u', case when coalesce(x -> 'kc' ->> 'u', '') ~ '^\d{1,2}$' then (x -> 'kc' ->> 'u')::int else 0 end,
            'f', case when coalesce(x -> 'kc' ->> 'f', '') ~ '^\d{1,2}$' then (x -> 'kc' ->> 'f')::int else 0 end) end,
    'pages', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                          'f', case when coalesce(p ->> 'f', '') ~ '^\d{1,18}$' then (p ->> 'f')::bigint end,
                          'd', case when coalesce(p ->> 'd', '') ~ '^\d{1,18}$' then (p ->> 'd')::bigint end,
                          'pg', case when coalesce(p ->> 'pg', '') ~ '^\d{1,4}$' then (p ->> 'pg')::int end,
                          'k', p ->> 'k',
                          's', case when coalesce(p ->> 's', '') ~ '^\d{1,3}$' then least(100, (p ->> 's')::int) else 0 end,
                          'day', case when coalesce(p ->> 'day', '') ~ '^\d{4}-\d{2}-\d{2}$' then p ->> 'day' end,
                          'h', case when coalesce(p ->> 'h', '') = 'true' then true end)))
                        from (select p from jsonb_array_elements(case when jsonb_typeof(x -> 'pages') = 'array' then x -> 'pages' else '[]'::jsonb end) p
                               where jsonb_typeof(p) = 'object' and p ->> 'k' in ('text', 'wrong', 'solve', 'blank', 'unread', 'fail') limit 12) y), '[]'::jsonb));
$$;
revoke all on function public._king_cand(jsonb) from public, anon, authenticated;

/* ---------- ② 비용 기록 — zoom ---------- */
alter table public.king_ai_runs drop constraint if exists king_ai_runs_kind;
alter table public.king_ai_runs add constraint king_ai_runs_kind check (kind in ('thumb', 'pdf', 'big', 'pdf_get', 'zoom'));
create or replace function public.king_ai_run_put(p_row jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int := 0;
begin
  if jsonb_typeof(p_row) <> 'object' or coalesce(p_row ->> 'kind', '') not in ('thumb', 'pdf', 'big', 'pdf_get', 'zoom')
     or coalesce(p_row ->> 'sat', '') !~ '^\d{4}-\d{2}-\d{2}$' or btrim(coalesce(p_row ->> 'class', '')) = '' then return false; end if;
  insert into public.king_ai_runs (sat, class_name, student_id, kind, imgs, docs, pages, pages_all, cut, kb, in_tok, out_tok, cost, ok, err, ms, raw)
  values ((p_row ->> 'sat')::date, left(p_row ->> 'class', 60),
          case when coalesce(p_row ->> 'sid', '') ~ '^[0-9a-f-]{36}$' and exists (select 1 from public.students s where s.id = (p_row ->> 'sid')::uuid) then (p_row ->> 'sid')::uuid end,
          p_row ->> 'kind',
          least(99, greatest(0, coalesce((p_row ->> 'imgs')::int, 0))), least(99, greatest(0, coalesce((p_row ->> 'docs')::int, 0))),
          least(9999, greatest(0, coalesce((p_row ->> 'pages')::int, 0))), least(99999, greatest(0, coalesce((p_row ->> 'pages_all')::int, 0))),
          coalesce((p_row ->> 'cut')::boolean, false), least(999999, greatest(0, coalesce((p_row ->> 'kb')::int, 0))),
          least(99999999, greatest(0, coalesce((p_row ->> 'in_tok')::int, 0))), least(9999999, greatest(0, coalesce((p_row ->> 'out_tok')::int, 0))),
          least(100, greatest(0, coalesce((p_row ->> 'cost')::numeric, 0))), coalesce((p_row ->> 'ok')::boolean, true),
          left(regexp_replace(coalesce(p_row ->> 'err', ''), '[\r\n\t]+', ' ', 'g'), 80), least(9999999, greatest(0, coalesce((p_row ->> 'ms')::int, 0))),
          /* 20261224b — AI 답 모양(서버가 학생 정보 · 글을 빼고 보냄) · 8000자까지 */
          case when jsonb_typeof(p_row -> 'raw') = 'object' and length((p_row -> 'raw')::text) <= 8000 then p_row -> 'raw' end);
  get diagnostics n = row_count;
  delete from public.king_ai_runs where at < now() - interval '120 days';
  return n > 0;
end;
$$;
revoke all on function public.king_ai_run_put(jsonb) from public, anon, authenticated;
grant execute on function public.king_ai_run_put(jsonb) to service_role;

/* ---------- ③ 12/19 주 — 예비고2 반만 먼저 · 처음 한 번만 ---------- */
update public.king_ai_cache c set result = c.result || '{"stale": true}'::jsonb
 where c.lesson_day = date '2026-12-19' and c.class_name = (select k.class_name from public.king_weeks k where k.lesson_day = date '2026-12-19' and k.report
     order by (k.class_name like '%예비고2%') desc, (k.class_name like '%고2%') desc, k.class_name limit 1)
   and not exists (select 1 from public.king_redo r where r.sat = date '2026-12-19' and r.asked_by = 'migration-204');
insert into public.king_redo as r (sat, class_name, asked_at, asked_by, steps, lock_until, done_at, last, mode)
select date '2026-12-19', t.cls, now(), 'migration-204', 0, null::timestamptz, null::timestamptz, '{}'::jsonb, 'judge'
  from (select (select k.class_name from public.king_weeks k where k.lesson_day = date '2026-12-19' and k.report
     order by (k.class_name like '%예비고2%') desc, (k.class_name like '%고2%') desc, k.class_name limit 1) as cls) t where t.cls is not null
on conflict (sat, class_name) do update set asked_at = now(), asked_by = 'migration-204', steps = 0, lock_until = null, done_at = null, last = '{}'::jsonb, mode = 'judge'
 where r.asked_by <> 'migration-204';

/* 확인 — 1 · 2 true · 3 먼저 다시 판정하는 반 수(1) · 4 다시 확인 전 칸 수(그대로) */
select '1 근거 페이지 종류 unread(D 판별 불가)' as what, (position('''unread''' in pg_get_functiondef('public._king_cand(jsonb)'::regprocedure)) > 0)::text as ok
union all select '2 비용 기록 zoom', (position('''zoom''' in pg_get_functiondef('public.king_ai_run_put(jsonb)'::regprocedure)) > 0)::text
union all select '3 12/19 먼저 다시 판정하는 반 수', (select count(*)::text from public.king_redo where sat = date '2026-12-19' and asked_by = 'migration-204')
union all select '4 12/19 다시 확인 전 칸 수(보류 그대로)', (select count(*)::text from public.king_weeks where lesson_day = date '2026-12-19' and report and recheck is not null);

notify pgrst, 'reload schema';
