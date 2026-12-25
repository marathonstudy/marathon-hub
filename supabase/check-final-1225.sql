/* ============================================================
   check-final-1225.sql — 대표 필기 기준 · 끝난 반 · 체험 알림 확인 (20261226a · migration-221 뒤) · 읽기만 · 숫자만(이름 · 번호 · 코드 · 사진 주소 없음)
   1 대표 띠(기억에 남는 필기) 중 필기량 낮은 장 수 — 0 이어야 함
   2 날짜별 첫 장 중 필기량 낮은 장 수(그날 낮지 않은 장이 있는데) — 0 이어야 함
   3 PDF 표지 중 필기량 낮은 장 수(더 높은 쪽을 아는데) — 0 이어야 함 · 뒤 숫자는 아직 다시 그릴 차례인 PDF 수(0 이 될 때까지 기다림)
   4 사례 사진(띠 · 장면) 중 필기량 낮은 장 수 — 0 이어야 함
   5 색 필기량(220 · AI 없음) — 색으로 계산한 장 / 남은 후보 장 / 오류(3번 해도 못 읽음) · 뒤 숫자는 그중 「모름」(색 획 거의 없음 · 예전 기준으로 고름)
   6 기간 끝난 반인데 지금 반으로 잡힌 학생 수 — 0 이어야 함 · 뒤 숫자는 끝난 반 학생 수(완주 기록 화면으로 가는 학생)
   7 체험 자동 알림 스위치 — 1 꺼짐 · 0 켜짐
   8 실제 발송 밤 시간 규칙 유지 — 1 이어야 함(밤 22시 ~ 아침 8시 안 보냄 · 생긴 알림은 아침 9시)
   9 시험 발송(원장 시험 번호) 밤 막힘 없음 — 1 이어야 함
   10 체험 결과 알림 — 대기 / 보냄 / 실패 / 건너뜀 · 꺼짐
   11 필기량 때문에 일어나는 AI 호출 수 — 0 이어야 함(AI 차례 · AI 가 매긴 필기량)
   12 화면용 정리(public.utext)를 거친 뒤에도 <br 가 남은 학생 글 수 — 0 이어야 함 · 뒤 숫자는 원문에 <br 이 있는 글 수(원문은 그대로 둠)
   ============================================================ */
with d as (select (now() at time zone 'Asia/Seoul')::date t, extract(year from (now() at time zone 'Asia/Seoul'))::int y),
st as (select distinct f.student_id sid from public.sub_files f, d where f.sub_day >= make_date(d.y, 1, 1) and f.status = 'ok' and f.path <> '' and f.student_id is not null),
best as (select (b ->> 'id')::bigint id from st, d, jsonb_array_elements(public._deep_best(st.sid, d.y)) b),
firsts as (
  select distinct on (f.student_id, f.sub_day) f.student_id, f.sub_day, f.hand,
         bool_or(not public._hand_low(f.hand)) over (partition by f.student_id, f.sub_day) any_ok
    from public.sub_files f, d
   where f.sub_day >= make_date(d.y, 1, 1) and f.status = 'ok' and f.path <> '' and f.student_id is not null
   order by f.student_id, f.sub_day, public._hand_rk(f.hand), coalesce(f.blur, 100) < 12, coalesce(f.hand, 0) / 10 desc, coalesce(f.hand_dim, false), f.hand desc nulls last
),
cv as (select public.case_view(public._case_cur()) v),
case_ids as (
  select (b ->> 'id')::bigint id from cv, jsonb_array_elements(coalesce(cv.v -> 'snap' -> 'photos' -> 'best', '[]'::jsonb)) b
  union all
  select (s.v #>> '{}')::bigint from cv, jsonb_each(coalesce(cv.v -> 'snap' -> 'photos' -> 'scenes', '{}'::jsonb)) k(kk, a), jsonb_array_elements(case when jsonb_typeof(k.a) = 'array' then k.a else '[]'::jsonb end) s(v)
   where (s.v #>> '{}') ~ '^\d{1,18}$'
),
ended as (
  select s.id, public._hub_enrolled(s.id, d.t) enr
    from public.students s join public.classes k on k.name = s.class_name, d
   where not s.archived and not coalesce(k.archived, false) and public._cls_end(k.name, k.end_on) < d.t
     and not exists (select 1 from public.app_records r where r.student_id = s.id and public._app_cls_live(r.cls, d.t, array['managed']))
)
select 1 as no, '대표 띠 중 필기량 낮은 장(0 이어야 함)' as what,
       (select count(*) from best b join public.sub_files f on f.id = b.id where public._hand_low(f.hand))::text as n
union all select 2, '날짜별 첫 장 중 필기량 낮은 장(0 이어야 함)', (select count(*) from firsts where public._hand_low(hand) and any_ok)::text
union all select 3, '표지 중 필기량 낮은 장(0 이어야 함) · 다시 그릴 차례 PDF',
       (select count(*) from public.sub_files f
         where f.kind = 'pdf' and f.status = 'ok' and f.cover_v = 2 and public._hand_low(f.hand) and f.page_by is distinct from 'staff'
           and (exists (select 1 from jsonb_array_elements(coalesce(f.cover_tried, '[]'::jsonb)) e where (e ->> 'h')::int >= 25)
                or exists (select 1 from public.sub_files p where p.parent_id = f.id and p.kind = 'page' and p.hand >= 25)))::text || ' · ' ||
       (select count(*) from public.sub_files f where f.kind = 'pdf' and f.cover_v < 2 and f.cover_srv = '' and f.sub_day >= date '2026-01-01')::text
union all select 4, '사례 사진(띠 · 장면) 중 필기량 낮은 장(0 이어야 함)',
       (select count(*) from case_ids c join public.sub_files f on f.id = c.id where public._hand_low(f.hand))::text
union all select 5, '색 필기량 — 계산한 장 / 남은 후보 장 / 오류 · 모름',
       (select count(*) from public.sub_files f where f.hand_by = 'color')::text || ' / ' ||
       (select count(*) from public.hand_queue q join public.sub_files f on f.id = q.id where f.hand_by = '')::text || ' / ' ||
       (select count(*) from public.sub_files f where f.hand_by = 'err')::text || ' · ' ||
       (select count(*) from public.sub_files f where f.hand_by = 'color' and f.hand is null)::text
union all select 6, '기간 끝난 반인데 지금 반(0 이어야 함) · 끝난 반 학생',
       (select count(*) from ended where enr)::text || ' · ' || (select count(*) from ended)::text
union all select 7, '체험 자동 알림 스위치(1 꺼짐)',
       (case when coalesce((public._trial_cfg() ->> 'auto')::boolean, false) then 0 else 1 end)::text
union all select 8, '실제 발송 밤 시간 규칙 유지(1)',
       (case when public._trial_send_at(timestamptz '2026-12-25 23:10+09') = timestamptz '2026-12-26 09:00+09'
                  and public._trial_send_at(timestamptz '2026-12-26 07:00+09') = timestamptz '2026-12-26 09:00+09'
                  and position('extract(hour from k) < 8' in pg_get_functiondef('public.trial_notify_due(text,integer,timestamptz)'::regprocedure)) > 0
                  and position('extract(hour from k) < 8' in pg_get_functiondef('public.trial_notify_cron(timestamptz)'::regprocedure)) > 0 then 1 else 0 end)::text
union all select 9, '시험 발송 밤 막힘 없음(1)',
       (case when position('night' in pg_get_functiondef('public.staff_trial_notify_test(text,timestamptz)'::regprocedure)) = 0 then 1 else 0 end)::text
union all select 10, '체험 결과 알림 — 대기 / 보냄 / 실패 / 건너뜀 · 꺼짐',
       (select count(*) filter (where status in ('wait', 'sending')) || ' / ' || count(*) filter (where status = 'sent') || ' / ' ||
               count(*) filter (where status = 'fail') || ' / ' || count(*) filter (where status in ('skip', 'off'))
          from public.trial_notify where not test and kind = 'result')
union all select 12, '정리 뒤에도 <br 남은 학생 글(0 이어야 함) · 원문에 <br 있는 글',
       (with t as (
          select x.v from public.sub_notes n, lateral (values (n.message), (n.self_praise), (n.improvement), (n.quiz_answer)) x(v) where coalesce(x.v, '') <> ''
          union all
          select h ->> k from public.app_records a,
                 jsonb_array_elements(coalesce(case when jsonb_typeof(a.data -> 'history') = 'array' then a.data -> 'history' end, '[]'::jsonb)
                                      || coalesce(case when jsonb_typeof(a.old -> 'history') = 'array' then a.old -> 'history' end, '[]'::jsonb)) h,
                 unnest(array['msg', 'sp', 'im', 'qa', 'fb', 'ai']) k
           where jsonb_typeof(h) = 'object' and jsonb_typeof(h -> k) = 'string')
        select count(*) filter (where public.utext(v) ~* '<\s*/?\s*br|&(amp;)?lt;\s*/?\s*br') || ' · ' || count(*) filter (where v ~* '<\s*/?\s*br|&(amp;)?lt;\s*/?\s*br') from t)
union all select 11, '필기량 때문에 일어나는 AI 호출(0 이어야 함)',
       (jsonb_array_length(public.deep_hand_due(30)) + (select count(*) from public.sub_files f where f.hand_by = '' and f.hand is not null))::text
order by 1;
