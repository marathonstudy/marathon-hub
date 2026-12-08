/* ============================================================
   migration-150 — 러닝노트 점검 「반 등록 확인 필요」(reg) 반 이름 보여 주기 (20261208c)

   · 점검 기록(note_check_warns.info)에는 반 id 만 저장(이름 · 글 없음) — 149 그대로
   · 코치룸 화면에서만 반 id → 반 이름: 그 학생 앱 기록(app_records.data.classes)에서 찾아서 보여 줌
   · note_check_view_staff 를 다시 만듦(돌려주는 rows 에 reg: {ok:[반 이름], bad:[반 이름]} 추가) · 표 · 예약 · 권한 그대로
   · 앞 번호: 149 다음에 실행
   ============================================================ */
create or replace function public.note_check_view_staff()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare last jsonb; rid bigint;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select value into last from public.app_settings where key = 'note_check_last';
  select id into rid from public.note_check_runs order by at desc limit 1;
  return jsonb_build_object('last', last,
    'run', (select jsonb_build_object('id', r.id, 'at', r.at, 'trig', r.trig, 'n', r.n, 'warn', r.warn, 'counts', r.counts) from public.note_check_runs r where r.id = rid),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', w.student_id, 'name', s.name, 'cls', s.class_name, 'codes', w.codes, 'info', w.info,
                        'reg', case when w.info ? 'reg' then jsonb_build_object(
                          'ok', (select coalesce(jsonb_agg(c ->> 'title'), '[]'::jsonb) from jsonb_array_elements(case when jsonb_typeof(a.data -> 'classes') = 'array' then a.data -> 'classes' else '[]'::jsonb end) c
                                  where (c ->> 'id') in (select jsonb_array_elements_text(case when jsonb_typeof(w.info -> 'reg' -> 'ok') = 'array' then w.info -> 'reg' -> 'ok' else '[]'::jsonb end))),
                          'bad', (select coalesce(jsonb_agg(c ->> 'title'), '[]'::jsonb) from jsonb_array_elements(case when jsonb_typeof(a.data -> 'classes') = 'array' then a.data -> 'classes' else '[]'::jsonb end) c
                                  where (c ->> 'id') in (select jsonb_array_elements_text(case when jsonb_typeof(w.info -> 'reg' -> 'bad') = 'array' then w.info -> 'reg' -> 'bad' else '[]'::jsonb end)))) end) order by s.name)
                        from public.note_check_warns w join public.students s on s.id = w.student_id left join public.app_records a on a.student_id = w.student_id
                       where w.run_id = rid), '[]'::jsonb));
end;
$$;
revoke all on function public.note_check_view_staff() from public, anon;
grant execute on function public.note_check_view_staff() to authenticated;

/* ---------- 확인 — true ---------- */
select '1 직원 보기 함수' as what, (to_regprocedure('public.note_check_view_staff()') is not null)::text as ok;
