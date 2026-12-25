/* ============================================================
   check-achieve-1225.sql — 러닝노트 달성 목표 확인 (20261225d · migration-213 뒤 · 20261225e · 214 뒤 줄 추가)
   숫자만(학생 이름 · 코드 없음) · 읽기만 · SQL Editor 에서 통째로 실행
   ============================================================ */

/* ① 진행 — 계산한 학생 · 대기 · 오류 · 공개 단계 */
select 1 as no, '계산한 학생' as what, count(*)::int as v from public.ach_metrics where err = ''
union all select 2, '계산 오류 학생', count(*)::int from public.ach_metrics where err <> ''
union all select 3, '계산 대기 학생', count(*)::int from public.ach_due
union all select 4, '최근 1시간 계산', count(*)::int from public.ach_metrics where at > now() - interval '1 hour'
union all select 5, '공개 단계(0 코치룸만 · 1 학생 공개)', (select case when stage = 'public' then 1 else 0 end from public.ach_conf where id = 1)
union all select 6, '달성 기록(취소 빼고)', count(*)::int from public.ach_done where canceled_at is null
union all select 7, '취소한 달성', count(*)::int from public.ach_done where canceled_at is not null
union all select 8, '축하 창을 본 학생', count(*)::int from public.ach_seen
union all select 9, '다시 계산 남은 학생(214 · 0 이면 끝)', (select count(*)::int from public.ach_due where redo)
union all select 10, '남은 시간 예상(분 · 최근 1시간 속도)', (select case when h = 0 then -1 else ceil(w * 60.0 / h)::int end from (select (select count(*) from public.ach_due) w, (select count(*) from public.ach_metrics where at > now() - interval '1 hour') h) z)
order by no;

/* ② 분류 · 단계별 달성 학생 수 (취소 빼고) */
select g.cat as 분류, g.n as 단계, g.label as 목표,
       (select count(*)::int from public.ach_done d where d.key = g.key and d.canceled_at is null) as 달성_학생,
       (select min(d.got_on) from public.ach_done d where d.key = g.key and d.canceled_at is null) as 처음_달성일,
       (select count(*)::int from public.ach_done d where d.key = g.key and d.got_on >= date_trunc('week', (now() at time zone 'Asia/Seoul'))::date and d.canceled_at is null) as 이번주
  from public._ach_goals() g order by g.ord;

/* ③ 이상값 개수 — 0 이어야 정상 */
select 1 as no, '정시 연속 최고 > 제출 수' as what, count(*)::int as v from public.ach_metrics where coalesce((m->>'ontime_best')::numeric, 0) > coalesce((m->>'sub')::numeric, 0)
union all select 2, '오답정리 100점 > 제출 수', count(*)::int from public.ach_metrics where coalesce((m->>'wa100')::numeric, 0) > coalesce((m->>'sub')::numeric, 0)
union all select 3, '지문 장악 100점 > 제출 수', count(*)::int from public.ach_metrics where coalesce((m->>'tc100')::numeric, 0) > coalesce((m->>'sub')::numeric, 0)
union all select 4, '주말 복습 > 제출 수', count(*)::int from public.ach_metrics where coalesce((m->>'wkend')::numeric, 0) > coalesce((m->>'sub')::numeric, 0)
union all select 5, '정답률 100% 넘음', count(*)::int from public.ach_metrics where coalesce((m->>'rate_best')::numeric, 0) > 100
union all select 6, '월간 배지 연속 > 배지 수', count(*)::int from public.ach_metrics where coalesce((m->>'month_best')::numeric, 0) > coalesce((m->>'month_n')::numeric, 0)
union all select 7, '우수자 수상 > 0 인데 도전 0(예전 수상은 정상일 수 있음)', count(*)::int from public.ach_metrics where coalesce((m->>'king_win')::numeric, 0) > 0 and coalesce((m->>'king_try')::numeric, 0) = 0
union all select 8, '달성일이 오늘 뒤', count(*)::int from public.ach_done where got_on > (now() at time zone 'Asia/Seoul')::date
union all select 9, '달성했는데 지금 값이 단계보다 작음(제출 수)', count(*)::int from public.ach_done d join public.ach_metrics m on m.student_id = d.student_id
                 where d.cat = 'sub' and d.canceled_at is null and coalesce((m.m->>'sub')::numeric, 0) < d.n
union all select 10, '단계 순서가 거꾸로(높은 단계 날짜 < 낮은 단계 날짜)', count(*)::int from public.ach_done a join public.ach_done b
                 on a.student_id = b.student_id and a.cat = b.cat and a.n < b.n and b.got_on < a.got_on and a.cat in ('sub', 'wa100', 'tc100', 'wkend', 'ontime')
union all select 12, '2026-01-01 이전 달성일(취소 빼고)', count(*)::int from public.ach_done where got_on < date '2026-01-01' and canceled_at is null
union all select 13, '설정 기간 시작 이전 달성일(취소 빼고)', count(*)::int from public.ach_done where canceled_at is null and got_on < coalesce((select case when (rules->>'from') ~ '^\d{4}-\d{2}-\d{2}$' then (rules->>'from')::date end from public.ach_conf where id = 1), date '2026-01-01')
union all select 11, '보관된 학생인데 계산 대기', count(*)::int from public.ach_due d join public.students s on s.id = d.student_id where coalesce(s.archived, false)
order by no;

/* ④ 예약 — achieve 응답(최근 24시간 · 함수 achieve 요청만) */
select count(*) filter (where r.status_code = 200)::int as ok_200,
       count(*) filter (where r.status_code = 546)::int as err_546,
       count(*) filter (where r.status_code >= 500 and r.status_code <> 546)::int as err_5xx,
       count(*) filter (where r.status_code is null)::int as no_answer
  from net._http_response r
 where r.created > now() - interval '24 hours'
   and coalesce(r.content::text, '') like '%"fresh"%';
