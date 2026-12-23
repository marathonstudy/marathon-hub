/* ============================================================
   check-king-evidence-1223 — 12/14 ~ 18 주(토 12/19) 우수자 보고서 근거 확인 (migration-201 뒤 · 읽기만 · 학생 이름 없음)
   1. 근거 채우기 차례(반마다 끝 · 남은 학생 · 근거 줄 · 새 AI 판정 수)
   2. 칸마다(반 · 상) — 승인 학생 사진 있음/없음 · 점수 · 확인 여부 · 바꾸기 목록 인원(그 상 확인된 학생 + 남은 예비) · 그 주 근거 줄 수
   3. 이번 근거 채우기로 쓴 AI 비용(새로 판정한 학생 수 · 돈)
   「없음」이 남으면 — 그 학생은 그 주에 낸 사진 · PDF 가 없거나 판정 기억이 없음 → 코치룸에서 [근거 다시 채우기] 또는 승인을 풀고 사진 있는 학생으로
   ============================================================ */

/* 1. 근거 채우기 차례 */
select r.class_name as 반, r.mode as 종류, case when r.done_at is not null then '끝' when r.lock_until > now() then '하는 중' else '기다림' end as 상태,
       r.steps as 단계, r.last ->> 'left' as 남은_학생, r.last ->> 'ev' as 근거_줄, r.last ->> 'ai' as 새_AI_판정, nullif(r.last ->> 'fail', '') as 실패
  from public.king_redo r where r.sat = date '2026-12-19' order by r.class_name;

/* 2. 칸마다 */
with w as (
  select k.*, case when public._king_photo(k.pick_ev) then k.pick_ev
                   else coalesce(public._king_ev_find(k.class_name, k.lesson_day, k.kind, k.picked, coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)), k.pick_ev) end as ev
    from public.king_weeks k where k.lesson_day = date '2026-12-19' and k.report and k.kind in ('wrong', 'text')
)
select w.class_name as 반, case w.kind when 'wrong' then '오답정리왕' else '지문장악왕' end as 상, w.status as 상태,
       case when w.status <> 'picked' then '—' when public._king_photo(w.ev) then '있음' else '없음 — 발송 보류' end as 승인_학생_사진,
       case when w.status = 'picked' then coalesce((w.ev ->> 'score')::int, 0) end as 점수,
       case when w.status = 'picked' then coalesce(w.conf -> w.picked::text ->> w.kind, w.ev ->> 'conf') end as 확인,
       case when w.status = 'picked' then (w.pick_ev is not null) end as 고정본,
       (select count(*) from public.king_evidence e where e.class_name = w.class_name and e.lesson_day = w.lesson_day and e.kind = w.kind
           and e.conf = 'yes' and e.student_id::text is distinct from (w.candidates -> 0 ->> 'sid'))
     + (select count(*) from jsonb_array_elements(w.spares) s
         where s ->> 'sid' is distinct from (w.candidates -> 0 ->> 'sid')
           and not exists (select 1 from public.king_evidence e where e.class_name = w.class_name and e.lesson_day = w.lesson_day and e.kind = w.kind
                             and e.conf = 'yes' and e.student_id::text = s ->> 'sid')) as 바꾸기_목록_인원,
       (select count(*) from public.king_evidence e where e.class_name = w.class_name and e.lesson_day = w.lesson_day and e.kind = w.kind) as 근거_줄,
       (select count(*) from public.king_evidence e where e.class_name = w.class_name and e.lesson_day = w.lesson_day and e.kind = w.kind and e.photo) as 사진_있는_근거
  from w order by w.class_name, w.kind;

/* 3. 근거 채우기로 새로 쓴 AI 비용(migration-201 뒤) */
select count(distinct a.student_id) as 새로_판정한_학생, count(*) as AI_부름, round(sum(a.cost), 5) as 달러
  from public.king_ai_runs a
 where a.sat = date '2026-12-19' and a.kind in ('thumb', 'pdf', 'big')
   and a.at >= coalesce((select min(r.asked_at) from public.king_redo r where r.sat = date '2026-12-19' and r.mode = 'ev'), now());
