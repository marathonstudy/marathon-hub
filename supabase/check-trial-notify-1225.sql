/* ============================================================
   check-trial-notify-1225.sql — 체험 자동 알림 · 실제 사례 확인 (20261225i · migration-218 뒤) · 읽기만 · 숫자만
   이름 · 번호 · 링크 코드는 읽지 않음
   1 체험 학생 수(지금 러닝노트가 체험 화면)
   2 스위치(1 켜짐 · 0 꺼짐) · 템플릿 코드 넣은 칸 수(4칸 중)
   3 ~ 6 발송 기록 — 종류(첫 제출 · 완주) × 받는 사람(학생 · 학부모)마다 「대기 / 보냄 / 실패 / 건너뜀 · 꺼짐」
   7 알림톡 · 문자 · 8 건너뛴 이유 · 9 겹친 줄(0 이어야 함) · 10 오늘 보냄
   11 시험 발송 — 보냄 / 실패
   12 사례 지정(1 있음 · 0 없음) · 사본 사진 수
   13 다음 예약 — 대기 중 지금 보낼 수 있는 줄(아침 8시 ~ 밤 10시면)
   ============================================================ */
with d as (select (now() at time zone 'Asia/Seoul')::date t),
cfg as (select coalesce((select value from public.app_settings where key = 'trial'), '{}'::jsonb) v),
tr as (select count(*) n from public.students s, d where not s.archived and public._hub_view(s.id, d.t) = 'trial'),
k as (select x.kind, x.target, x.ord from (values ('first', 'student', 3), ('first', 'parent', 4), ('done', 'student', 5), ('done', 'parent', 6)) x(kind, target, ord))
select 1 as no, '체험 학생 수' as what, (select n from tr)::text as n
union all select 2, '스위치(1 켜짐) · 템플릿 코드 칸 수',
       (case when coalesce((select (v ->> 'auto')::boolean from cfg), false) then 1 else 0 end)::text || ' / ' ||
       (select count(*) from cfg, jsonb_each_text(coalesce(cfg.v -> 'tpl', '{}'::jsonb)) e where e.value <> '')::text
union all
select k.ord, case k.kind when 'first' then '첫 제출' else '체험 완주' end || ' · ' || case k.target when 'student' then '학생' else '학부모' end || ' — 대기 / 보냄 / 실패 / 건너뜀 · 꺼짐',
       (select count(*) filter (where status in ('wait', 'sending')) || ' / ' || count(*) filter (where status = 'sent') || ' / ' ||
               count(*) filter (where status = 'fail') || ' / ' || count(*) filter (where status in ('skip', 'off'))
          from public.trial_notify n where not n.test and n.kind = k.kind and n.target = k.target)
  from k
union all select 7, '알림톡으로 보냄 / 문자로 보냄',
       (select count(*) filter (where channel = 'kt') || ' / ' || count(*) filter (where channel = 'sms') from public.trial_notify where not test and status = 'sent')
union all select 8, '건너뜀 — 번호 없음 / 체험 아님 / 24시간 지남 / 같은 번호',
       (select count(*) filter (where why = 'nophone') || ' / ' || count(*) filter (where why = 'notrial') || ' / ' || count(*) filter (where why = 'old') || ' / ' || count(*) filter (where why = 'same')
          from public.trial_notify where not test)
union all select 9, '같은 학생 · 종류 · 받는 사람 두 줄 이상(0 이어야 함)',
       (select count(*) from (select 1 from public.trial_notify where not test group by student_id, kind, target having count(*) > 1) x)::text
union all select 10, '오늘 보냄(실제 · 시험 빼고)',
       (select count(*) from public.trial_notify, d where not test and status = 'sent' and (sent_at at time zone 'Asia/Seoul')::date = d.t)::text
union all select 11, '시험 발송 — 보냄 / 실패',
       (select count(*) filter (where status = 'sent') || ' / ' || count(*) filter (where status = 'fail') from public.trial_notify where test)
union all select 12, '사례 지정(1 있음) · 사본 사진 수',
       (select count(*) from public.trial_case)::text || ' · ' || coalesce((select coalesce(array_length(ids, 1), 0) from public.trial_case where id = 1), 0)::text
union all select 13, '지금 보낼 수 있는 대기 줄',
       (select count(*) from public.trial_notify where status = 'wait' and not test and send_at <= now())::text
order by 1;
