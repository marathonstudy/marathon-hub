-- check-hub-home-1225.sql — 20261225g 러닝노트 홈 「관리 대상 아닌 반 · 끝난 현강반 숫자」 확인 (숫자만 · 이름 · 번호 없음 · 읽기만)
-- migration-216 실행 뒤 SQL Editor 에서 그대로 실행 · 아무것도 바꾸지 않음
--
-- 「관리 대상 반」 = 월별 · 썸머 · 윈터 마라톤(_cls_managed · 화면 NoteStats.clsManaged 와 같은 규칙)
-- 「수강 중」(고친 뒤) = 코치룸 지금 반 또는 앱의 지금 관리 대상 반(_hub_enrolled · 정밀 분석 · 러닝노트 홈 · 동기화가 같은 규칙)
-- 고친 뒤 학생 카드 「낸 날」은 기간 요약 「과제 n/m일」의 n 을 그대로 씀(hub-home doneV → endSum) → 8번 학생도 화면에서는 두 숫자가 같음
-- 고치기 전 규칙 = 앱 반 기간이 오늘을 덮으면 반 이름과 상관없이 지금 반(193 _app_cls_open 옛 모양 — 아래에서 다시 계산만)

with t as (select (now() at time zone 'Asia/Seoul')::date d),
base as (
  select s.id, r.cls, r.data, r.old, s.start_on
    from public.students s join public.app_records r on r.student_id = s.id
   where not s.archived
),
j as (
  select b.id,
         /* 코치룸 지금 반(183 규칙) */
         exists (select 1 from public.students st join public.classes k on k.name = st.class_name, t
                  where st.id = b.id and not coalesce(k.archived, false) and (k.end_on is null or k.end_on >= t.d)
                    and (k.name !~ '\d{1,2}(-\d+)?월' or substring(k.name from '(\d{1,2})(?:-\d+)?월')::int in (extract(month from t.d)::int, extract(month from (t.d + interval '1 month'))::int))) hub_live,
         /* 고치기 전 — 앱 반 아무거나 기간 안이면 지금 반 */
         coalesce((select bool_or(coalesce(m ->> 'openDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and (m ->> 'openDate')::date <= t.d
                              and coalesce(m ->> 'closeDate', '') ~ '^\d{4}-\d{2}-\d{2}$' and (m ->> 'closeDate')::date >= t.d
                              and coalesce(m ->> 'sus', '') in ('', '0'))
                     from t, jsonb_array_elements(case when jsonb_typeof(b.cls) = 'array' then b.cls else '[]'::jsonb end) c
                     cross join lateral (select public._mh_meta(c) m) x where jsonb_typeof(c) = 'object'), false) app_any,
         public._app_cls_open(b.cls, (select d from t)) app_man,
         public._hub_enrolled(b.id, (select d from t)) enr
    from base b
),
c as (select x.id, x.cur from public._app_sync_cand(now()) x),
/* 끝난 현강 반만 있는 학생 — 그 반 기간(ended-class.js period 와 같은 규칙 · 가장 늦게 끝난 반) */
e as (
  select b.id, b.data, b.old, b.start_on, p.f, p.t
    from base b
    cross join lateral (select public._class_mode(b.id) cm) q
    cross join lateral (
      select z.f, z.t from (
        select y.f, case when y.t0 >= (select d from t) then case when y.arch is not null and y.arch < (select d from t) and y.arch >= y.f then y.arch else (select d from t) - 1 end else y.t0 end t
          from (select coalesce(nullif(x ->> 'first', '')::date, nullif(x ->> 'last', '')::date) f,
                       coalesce(nullif(x ->> 'end_on', '')::date, nullif(x ->> 'last', '')::date + 6, nullif(x ->> 'archived', '')::date,
                                coalesce(nullif(x ->> 'first', '')::date, nullif(x ->> 'last', '')::date) + 27) t0,
                       nullif(x ->> 'archived', '')::date arch
                  from jsonb_array_elements(case when jsonb_typeof(q.cm -> 'ended') = 'array' then q.cm -> 'ended' else '[]'::jsonb end) x) y
         where y.f is not null) z
       where z.t >= z.f order by z.t desc limit 1) p
   where coalesce(jsonb_array_length(q.cm -> 'classes'), 0) = 0
),
ec as (
  select e.id,
         /* 고치기 전 학생 카드 「낸 날」 — 옛 기록 + 지금 날짜 칸 · 기간 안 · 평일 · 정시 / 늦게 */
         (select count(distinct v ->> 'date') from jsonb_array_elements(
             (case when jsonb_typeof(e.old -> 'calendar') = 'array' then e.old -> 'calendar' else '[]'::jsonb end) ||
             (case when jsonb_typeof(e.data -> 'calendar') = 'array' then e.data -> 'calendar' else '[]'::jsonb end)) v
           where (v ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$' and (v ->> 'date')::date between e.f and e.t
             and extract(isodow from (v ->> 'date')::date) < 6 and v ->> 'status' in ('onTime', 'late')) done_card,
         /* 기간 요약 「과제 n/m일」의 n — 지금 날짜 칸 · 기간 안 · 수강 시작일부터 · 평일 · 정시 / 늦게 */
         (select count(distinct v ->> 'date') from jsonb_array_elements(case when jsonb_typeof(e.data -> 'calendar') = 'array' then e.data -> 'calendar' else '[]'::jsonb end) v
           where (v ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$' and (v ->> 'date')::date between e.f and e.t and (e.start_on is null or (v ->> 'date')::date >= e.start_on)
             and extract(isodow from (v ->> 'date')::date) < 6 and v ->> 'status' in ('onTime', 'late')) done_sum,
         (select count(distinct v ->> 'date') from jsonb_array_elements(case when jsonb_typeof(e.data -> 'calendar') = 'array' then e.data -> 'calendar' else '[]'::jsonb end) v
           where (v ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$' and (v ->> 'date')::date between e.f and e.t
             and extract(isodow from (v ->> 'date')::date) < 6 and v ->> 'status' = 'onTime') on_n
    from e
)
select 1 as no, '앱 기록이 있는 학생(보관 안 함)' as what, (select count(*) from j)::text as n
union all select 2, '[고치기 전] 「수강 중」으로 잡힌 학생(코치룸 지금 반 또는 앱 반 아무거나 기간 안)', (select count(*) from j where hub_live or app_any)::text
union all select 3, '[고치기 전] 그중 관리 대상 반 없이 「수강 중」(앱의 관리 대상 아닌 반만 기간 안)', (select count(*) from j where app_any and not hub_live and not app_man)::text
union all select 4, '[고친 뒤] 「수강 중」(_hub_enrolled · 정밀 분석 · 홈 같은 기준)', (select count(*) from j where enr)::text
union all select 5, '[고친 뒤] 관리 대상 반 없이 「수강 중」 — 0 이어야 함', (select count(*) from j where enr and not hub_live and not app_man)::text
union all select 6, '[고친 뒤] 동기화 「지금 반」(_app_sync_cand.cur)인데 코치룸 지금 반 · 앱 관리 대상 반 모두 없음 — 0 이어야 함',
       (select count(*) from c join j on j.id = c.id where c.cur and not j.hub_live and not j.app_man and not exists (
          select 1 from public._app_cur_classes((now() at time zone 'Asia/Seoul')::date) k join public.students st on st.id = c.id
           where public._cn_key(k.cn) = public._cn_key(st.class_name)
              or exists (select 1 from public.class_members m where m.student_id = c.id and public._cn_key(m.class_name) = public._cn_key(k.cn))))::text
union all select 7, '끝난 현강 반만 있는 학생(지금 반 없음 · 보관한 현강 반 있음)', (select count(*) from ec)::text
union all select 8, '[고치기 전] 그중 학생 카드 「낸 날」 ≠ 기간 요약 「과제 n일」인 학생', (select count(*) from ec where done_card <> done_sum)::text
union all select 10, '그중 낸 날은 있는데 정시 0일(마감 없는 현강 과제 → 정시 「—」로 보임)', (select count(*) from ec where done_sum > 0 and on_n = 0)::text
order by 1;
