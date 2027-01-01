/* ============================================================
   migration-267 — 정규 반 기간 밖 「안 낸 날」 칸 정리 (20270101h · 266 다음 · 함수 app-sync 배포 뒤 · 다시 실행해도 안전)

   왜: 새 규칙(ax=1)으로 다시 받은 학생도 러닝노트 「이번 주」 줄에 12/28 ~ 31 ✕ 가 남음.
     저장본의 합친 달력(data.calendar)에 강 번호 0 인 none 칸(12/26 ~ 31)이 남아 있었는데, 지금 들어 있는 정규 반 어디에서도 나올 수 없는 칸.
     합치기(mergeRecent)가 예전 저장본 칸을 날짜로 그대로 두고 — 덤 반 칸 빼기는 강 번호로만 반을 알아서 강 번호 0 칸은 못 뺐고,
     다시 받은 범위(수강 시작일부터) 앞 날짜는 건드리지 않아서 — 예전 체험반 · 정지한 반이 만든 빈 칸이 살아남음.
     함수 app-sync(20270101h)부터 받을 때 · 합칠 때 모두 같은 규칙(spanClean)으로 뺌 · 이 SQL 은 이미 저장된 것을 같은 규칙으로 한 번 정리.
   규칙(app-sync regSpans · inSpans · spanClean 과 같음 — 한 곳):
     · 정규 반 = data.classes 중 정지(sus) 아닌 · 덤 반(이름에 「체험」 또는 openType completion) 아닌 반
     · 칸을 남김: 낸 칸(onTime · late)은 늘 · 안 낸 칸은 어느 정규 반의 기간(_mh_span · 「N월」 반은 그 달 1일 ~ 말일) 안이거나,
       강 번호가 있고(order > 0) 그 반의 앱 날짜(appOpenDate · openDate ~ appCloseDate · closeDate) 안일 때
     · 정규 반이 없거나(덤 반뿐 · 모두 정지) 날짜가 하나도 없는 정규 반이 있으면 그 학생은 그대로
   고치는 곳: app_records.data 의 calendar · cals[].cal, lite 의 calendar · cals[].cal (반 정보는 data.classes 로 — lite 반 정보에는 날짜가 없음)
   안 고치는 곳: 옛 기록(data.old — 그 달 반 정보로 이미 같은 규칙) · 제출 기록(history) · 강의 · 반 정보 · 사진 · 주간 배지 · 도전 과제 · 기프티콘 · updated_at · fetched_at
   문자 · 알림톡 없음. 되돌리기: 필요 없음(정규 반 기간 안 칸은 앱에서 다시 받으면 다시 생김).
   실행 뒤(따로 한 줄 · 선택): vacuum (analyze) public.app_records;
   ============================================================ */

create or replace function public._cal_span_keep(a jsonb, cls jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  c jsonb; ao text; ac text; ms date[]; mo text; mc text;
  s_mo text[] := '{}'; s_mc text[] := '{}'; s_ao text[] := '{}'; s_ac text[] := '{}';
  n int := 0; out jsonb := '[]'::jsonb; x jsonb; d text; o numeric; k int; ok boolean;
begin
  if jsonb_typeof(a) is distinct from 'array' or jsonb_typeof(cls) is distinct from 'array' then return a; end if;
  for c in select e from jsonb_array_elements(cls) e loop
    continue when jsonb_typeof(c) <> 'object';
    continue when coalesce(c ->> 'sus', '') not in ('', '0', 'false');
    continue when coalesce(c ->> 'title', c ->> 'classTitle', '') ~ '체험' or lower(coalesce(c ->> 'openType', '')) = 'completion';
    ao := substr(coalesce(c ->> 'appOpenDate', c ->> 'openDate', ''), 1, 10);  if ao !~ '^\d{4}-\d{2}-\d{2}$' then ao := null; end if;
    ac := substr(coalesce(c ->> 'appCloseDate', c ->> 'closeDate', ''), 1, 10); if ac !~ '^\d{4}-\d{2}-\d{2}$' then ac := null; end if;
    if ao is null and ac is null then return a; end if;                      -- 날짜 없는 정규 반 — 그대로
    mo := substr(coalesce(c ->> 'openDate', ''), 1, 10);  if mo !~ '^\d{4}-\d{2}-\d{2}$' then mo := ao; end if;
    mc := substr(coalesce(c ->> 'closeDate', ''), 1, 10); if mc !~ '^\d{4}-\d{2}-\d{2}$' then mc := ac; end if;
    ms := public._mh_span(public._mh_month(coalesce(c ->> 'title', c ->> 'classTitle', '')), mo::date, mc::date);
    s_mo := s_mo || coalesce(to_char(ms[1], 'YYYY-MM-DD'), ao); s_mc := s_mc || coalesce(to_char(ms[2], 'YYYY-MM-DD'), ac);
    s_ao := s_ao || ao; s_ac := s_ac || ac; n := n + 1;
  end loop;
  if n = 0 then return a; end if;                                            -- 정규 반 없음(덤 반뿐 · 모두 정지) — 그대로
  for x in select e from jsonb_array_elements(a) e loop
    ok := coalesce(x ->> 'status', '') in ('onTime', 'late');
    if not ok then
      d := coalesce(x ->> 'date', '');
      o := case when coalesce(x ->> 'order', '') ~ '^-?\d+(\.\d+)?$' then (x ->> 'order')::numeric else 0 end;
      for k in 1..n loop
        if ((s_mo[k] is null or d >= s_mo[k]) and (s_mc[k] is null or d <= s_mc[k]))
           or (o > 0 and (s_ao[k] is null or d >= s_ao[k]) and (s_ac[k] is null or d <= s_ac[k])) then ok := true; exit; end if;
      end loop;
    end if;
    if ok then out := out || jsonb_build_array(x); end if;
  end loop;
  return out;
end $$;
create or replace function public._rec_span_keep(d jsonb, cls jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select case when jsonb_typeof(d) is distinct from 'object' then d
              else d
                || case when jsonb_typeof(d -> 'calendar') = 'array' then jsonb_build_object('calendar', public._cal_span_keep(d -> 'calendar', cls)) else '{}'::jsonb end
                || case when jsonb_typeof(d -> 'cals') = 'array' then jsonb_build_object('cals',
                     (select coalesce(jsonb_agg(case when jsonb_typeof(x) = 'object' and jsonb_typeof(x -> 'cal') = 'array'
                                                     then x || jsonb_build_object('cal', public._cal_span_keep(x -> 'cal', cls)) else x end order by i), '[]'::jsonb)
                        from jsonb_array_elements(d -> 'cals') with ordinality y(x, i))) else '{}'::jsonb end end;
$$;
revoke all on function public._cal_span_keep(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public._rec_span_keep(jsonb, jsonb) from public, anon, authenticated;

/* 칸 세기(확인 줄) — 합친 달력 · 반별 달력 · 가벼운 기록의 낸 칸 · 안 낸 칸 */
create or replace function public._cal_cnt267(d jsonb, st text)
returns bigint language sql immutable as $$
  select (select count(*) from jsonb_array_elements(case when jsonb_typeof(d -> 'calendar') = 'array' then d -> 'calendar' else '[]'::jsonb end) c
           where (st = 'sub') = (coalesce(c ->> 'status', '') in ('onTime', 'late')))
       + (select count(*) from jsonb_array_elements(case when jsonb_typeof(d -> 'cals') = 'array' then d -> 'cals' else '[]'::jsonb end) x,
                 jsonb_array_elements(case when jsonb_typeof(x -> 'cal') = 'array' then x -> 'cal' else '[]'::jsonb end) c
           where (st = 'sub') = (coalesce(c ->> 'status', '') in ('onTime', 'late')));
$$;
revoke all on function public._cal_cnt267(jsonb, text) from public, anon, authenticated;

/* 고치기 전 숫자(이 실행 안에서만 · 확인 줄 비교용) */
drop table if exists _s267;
create temp table _s267 as
select count(*) n,
       count(*) filter (where r.data is distinct from public._rec_span_keep(r.data, r.data -> 'classes')
                           or r.lite is distinct from public._rec_span_keep(r.lite, r.data -> 'classes')) fix,
       coalesce(sum(public._cal_cnt267(r.data, 'sub') + public._cal_cnt267(r.lite, 'sub')), 0) sub,
       coalesce(sum(public._cal_cnt267(r.data, 'none') + public._cal_cnt267(r.lite, 'none')), 0) nn,
       md5(coalesce(string_agg(r.student_id::text || coalesce((r.data -> 'old')::text, '') || coalesce((r.data -> 'history')::text, ''), '|' order by r.student_id), '')) keep_md5
  from public.app_records r;

update public.app_records r
   set data = public._rec_span_keep(r.data, r.data -> 'classes'),
       lite = public._rec_span_keep(r.lite, r.data -> 'classes')
 where r.data is distinct from public._rec_span_keep(r.data, r.data -> 'classes')
    or r.lite is distinct from public._rec_span_keep(r.lite, r.data -> 'classes');
-- updated_at · fetched_at 은 그대로(학생 기록이 바뀐 것이 아님 · 동기화 차례 그대로)

-- ============================================================
--  확인 — 1 ~ 3 은 true · 4 ~ 5 는 숫자
-- ============================================================
select '1 정규 반 기간 밖 안 낸 날 칸 남은 기록 없음' as what,
       (not exists (select 1 from public.app_records r
                     where r.data is distinct from public._rec_span_keep(r.data, r.data -> 'classes')
                        or r.lite is distinct from public._rec_span_keep(r.lite, r.data -> 'classes')))::text as ok
union all
select '2 낸 칸(onTime · late) 수 그대로',
       ((select coalesce(sum(public._cal_cnt267(data, 'sub') + public._cal_cnt267(lite, 'sub')), 0) from public.app_records) = (select sub from _s267))::text
union all
select '3 학생 수 · 옛 기록(old) · 제출 기록(history) 그대로',
       ((select count(*) from public.app_records) = (select n from _s267)
        and (select md5(coalesce(string_agg(r.student_id::text || coalesce((r.data -> 'old')::text, '') || coalesce((r.data -> 'history')::text, ''), '|' order by r.student_id), '')) from public.app_records r) = (select keep_md5 from _s267))::text
union all
select '4 정리한 학생 기록 수', (select fix from _s267)::text
union all
select '5 뺀 안 낸 날 칸 수(합친 달력 · 반별 달력 · 가벼운 기록 합)',
       ((select nn from _s267) - (select coalesce(sum(public._cal_cnt267(data, 'none') + public._cal_cnt267(lite, 'none')), 0) from public.app_records))::text;
