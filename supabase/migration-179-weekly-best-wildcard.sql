/* ============================================================
   migration-179 — 우수자 AI 판단 실패 표시 · 오답정리왕 「대표 한 장」 (20261219f · 178 다음 · 다시 실행해도 안전)
   · _king_cand — 판단 방식에 fail(⚠ 사진 계산 실패 — 사진은 있는데 AI 판단을 못 함 · 이유는 내부 근거) 더함
   · king_report_inputs — 미리보기마다 낸 날(day)을 더함 → king-pick 이 그 주 앱 오답정리 점수가 가장 높은 날의 사진을 「대표 한 장」으로 봄
     나머지는 173 그대로(이름 · 번호는 넘기지 않음 · 서버만)
   함수 king-pick 도 다시 배포
   ============================================================ */
/* 1. 후보 한 명 — mode 에 fail 더함 */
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
    'mode', case when x ->> 'mode' in ('content', 'shape', 'score', 'fail') then x ->> 'mode' else 'score' end,
    'ext', left(regexp_replace(coalesce(x ->> 'ext', ''), '[\r\n\t]+', ' ', 'g'), 200),
    'int', case when jsonb_typeof(x -> 'int') = 'object' and length((x -> 'int')::text) <= 4000 then x -> 'int' else '{}'::jsonb end);
$$;
revoke all on function public._king_cand(jsonb) from public, anon, authenticated;

/* 2. 입력 — 미리보기마다 낸 날(day) */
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
      'thumbs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'ink', f.ink, 'kind', f.kind, 'src', f.src, 'day', f.sub_day) order by f.sub_at desc)
                           from public.sub_files f
                          where f.student_id = s.id and f.sub_day between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'award', public._king_last(s.id, p_sat)))
      from public.students s left join public.app_records r on r.student_id = s.id
     where not s.archived
       and (s.class_name = p_class or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = p_class))), '[]'::jsonb));
$$;
revoke all on function public.king_report_inputs(text, date) from public, anon, authenticated;
grant execute on function public.king_report_inputs(text, date) to service_role;

/* 확인 — 모두 true */
select '1 판단 방식 fail' as what, (public._king_cand('{"sid":"x","mode":"fail"}'::jsonb) ->> 'mode' = 'fail')::text as ok
union all select '2 미리보기 날짜(day)', (position('''day'', f.sub_day' in pg_get_functiondef('public.king_report_inputs(text, date)'::regprocedure)) > 0)::text
union all select '3 178 먼저', (to_regclass('public.king_sends') is not null)::text;

notify pgrst, 'reload schema';
