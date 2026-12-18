/* ============================================================
   migration-176 — 이번 주 우수자 선정 이유 외부용 · 내부용 (20261219c · 175 다음 · 다시 실행해도 안전)
   · 후보 칸 더함: mode(content 내용 확인 · shape 형태만 확인 · score 사진 없음 · 점수만) · ext(외부용 이유 — 발표 글 · 카드 · 축하 문자)
                   int(내부 근거 — 순위 · 건너뛴 학생 · 수상 이력 · 다음 차례 · 코치룸에만)
   · king_weeks.ext — 코치룸에서 고친 외부용 이유(학생마다 · 축하 문자를 보내기 전까지만 고침)
   · king_hist — 반 학생들의 지난 수상(상 · 날짜) · king-pick 이 내부 근거를 만들 때(서버만)
   · king_list — 줄마다 ext 와 나머지 칸 전체(x) · 기존 줄은 비어 있어도 화면이 그대로
   함수 king-pick 도 다시 배포
   ============================================================ */

/* 1. 후보 한 명 — 새 칸(mode · ext · int) */
create or replace function public._king_cand(x jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'sid', x ->> 'sid',
    'score', least(100, greatest(0, coalesce((x ->> 'score')::numeric, 0)))::int,
    'why', left(coalesce(x ->> 'why', ''), 160),
    'img', left(coalesce(x ->> 'img', ''), 400),
    'fid', case when coalesce(x ->> 'fid', '') ~ '^\d+$' then (x ->> 'fid')::bigint end,
    'on', case when coalesce(x ->> 'on', '') ~ '^\d+$' then least(5, (x ->> 'on')::int) end,
    'days', case when coalesce(x ->> 'days', '') ~ '^\d+$' then least(5, (x ->> 'days')::int) end,
    'app', case when coalesce(x ->> 'app', '') ~ '^\d+$' then least(100, (x ->> 'app')::int) end,
    'ink', case when coalesce(x ->> 'ink', '') ~ '^\d+$' then least(100, (x ->> 'ink')::int) end,
    'ai', case when coalesce(x ->> 'ai', '') ~ '^\d+$' then least(100, (x ->> 'ai')::int) end,
    'last', case when coalesce(x ->> 'last', '') ~ '^\d{4}-\d{2}-\d{2}$' then x ->> 'last' end,
    'times', least(999, greatest(0, coalesce((x ->> 'times')::int, 0))),
    'flags', coalesce((select jsonb_agg(left(f #>> '{}', 40)) from (select f from jsonb_array_elements(case when jsonb_typeof(x -> 'flags') = 'array' then x -> 'flags' else '[]'::jsonb end) f limit 5) y), '[]'::jsonb),
    'mode', case when x ->> 'mode' in ('content', 'shape', 'score') then x ->> 'mode' else 'score' end,
    'ext', left(regexp_replace(coalesce(x ->> 'ext', ''), '[\r\n\t]+', ' ', 'g'), 200),
    'int', case when jsonb_typeof(x -> 'int') = 'object' and length((x -> 'int')::text) <= 4000 then x -> 'int' else '{}'::jsonb end);
$$;
revoke all on function public._king_cand(jsonb) from public, anon, authenticated;

/* 2. 고친 외부용 이유 — 학생마다 */
alter table public.king_weeks add column if not exists ext jsonb not null default '{}'::jsonb;

create or replace function public.king_ext_set(p_id bigint, p_sid uuid, p_text text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; t text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select * into k from public.king_weeks where id = p_id;
  if not found or not k.report or p_sid is null then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if coalesce(k.sms_n, 0) > 0 or k.sms_at is not null then return jsonb_build_object('ok', false, 'reason', 'sent'); end if;
  t := left(btrim(regexp_replace(coalesce(p_text, ''), '[\r\n\t]+', ' ', 'g')), 200);
  update public.king_weeks set ext = case when t = '' then coalesce(ext, '{}'::jsonb) - p_sid::text else coalesce(ext, '{}'::jsonb) || jsonb_build_object(p_sid::text, t) end
   where id = p_id;
  return jsonb_build_object('ok', true, 'text', t);
end;
$$;
revoke all on function public.king_ext_set(bigint, uuid, text) from public, anon;
grant execute on function public.king_ext_set(bigint, uuid, text) to authenticated;

/* 3. 지난 수상 — 반 학생마다 [{k 상, d 토요일 · 수업일}] (그 토요일 전 · 승인된 것만) · 서버만 */
create or replace function public.king_hist(p_class text, p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(h.sid, h.list), '{}'::jsonb) from (
    select s.id::text as sid,
           (select coalesce(jsonb_agg(jsonb_build_object('k', k.kind, 'd', k.lesson_day) order by k.lesson_day desc), '[]'::jsonb)
              from (select k.kind, k.lesson_day from public.king_weeks k
                     where k.picked = s.id and k.status = 'picked' and k.kind in ('wrong', 'text') and k.lesson_day < p_sat
                     order by k.lesson_day desc limit 20) k) as list
      from public.students s
     where not s.archived
       and (s.class_name = p_class or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = p_class))) h;
$$;
revoke all on function public.king_hist(text, date) from public, anon, authenticated;
grant execute on function public.king_hist(text, date) to service_role;

/* 4. 코치룸 목록 — ext 와 나머지 칸(x · 다음 migration 칸도 저절로) */
create or replace function public.king_list(p_days integer default 21)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else jsonb_build_object(
    'cfg', public._king_cfg(), 'owner', public._real_teacher(), 'sms_tpl', public._king_sms_tpl(),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'class', k.class_name, 'lesson', k.lesson_day, 'from', k.period_from, 'to', k.period_to,
                                                          'kind', k.kind, 'status', k.status, 'auto', k.auto, 'students', k.students, 'cost', k.cost, 'at', k.calc_at,
                                                          'report', k.report, 'sms_test_at', k.sms_test_at, 'sms_at', k.sms_at, 'sms_by', k.sms_by, 'sms_n', k.sms_n,
                                                          'picked', k.picked, 'picked_name', (select s.name from public.students s where s.id = k.picked), 'picked_by', k.picked_by, 'picked_at', k.picked_at,
                                                          'ext', coalesce(k.ext, '{}'::jsonb),
                                                          'x', to_jsonb(k) - 'candidates' - 'spares' - 'ext',
                                                          'cands', coalesce((select jsonb_agg(c || jsonb_build_object('name', (select s.name from public.students s where s.id = (c ->> 'sid')::uuid)))
                                                                               from jsonb_array_elements(k.candidates) c), '[]'::jsonb),
                                                          'spares', coalesce((select jsonb_agg(c || jsonb_build_object('name', (select s.name from public.students s where s.id = (c ->> 'sid')::uuid)))
                                                                               from jsonb_array_elements(k.spares) c), '[]'::jsonb))
                                         order by k.lesson_day desc, k.class_name, k.kind)
                        from public.king_weeks k where k.lesson_day >= (now() at time zone 'Asia/Seoul')::date - greatest(1, least(p_days, 120))), '[]'::jsonb)) end;
$$;
revoke all on function public.king_list(integer) from public, anon;
grant execute on function public.king_list(integer) to authenticated;

/* 확인 — 모두 true */
select '1 후보 새 칸(mode · ext · int)' as what, (public._king_cand('{"sid":"x","mode":"content","ext":"좋아요","int":{"rank":1}}'::jsonb) ->> 'ext' = '좋아요')::text as ok
union all select '2 외부용 이유 고치기', (to_regprocedure('public.king_ext_set(bigint, uuid, text)') is not null and exists (select 1 from information_schema.columns where table_name = 'king_weeks' and column_name = 'ext'))::text
union all select '3 지난 수상(서버만)', (to_regprocedure('public.king_hist(text, date)') is not null)::text
union all select '4 목록에 ext', (position('''ext''' in pg_get_functiondef('public.king_list(integer)'::regprocedure)) > 0)::text
union all select '5 175 먼저', (to_regclass('public.king_ai_cache') is not null)::text;

notify pgrst, 'reload schema';
