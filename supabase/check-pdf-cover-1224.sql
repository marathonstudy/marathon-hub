/* check-pdf-cover-1224 — PDF 대표 쪽 다시 고르기(migration-208) 진행 확인 · 숫자만(학생 이름 · 번호 · 주소 없음) · 읽기만
   1/1 부터 낸 PDF 기준 */
with p as (
  select * from public.sub_files where kind = 'pdf' and sub_day >= date '2026-01-01'
)
select 1 as n, '1/1 부터 낸 PDF' as what, (select count(*) from p)::text as value
union all select 2, '새 기준(손 흔적)으로 다시 고름', (select count(*) from p where cover_v >= 2)::text
union all select 3, '남음(밤마다 조금씩)', (select count(*) from p where cover_v < 2 and page_by is distinct from 'staff' and cover_tries < 3)::text
union all select 4, '3번 안 돼 그만둠(원본을 못 받음 등)', (select count(*) from p where cover_v < 2 and cover_tries >= 3)::text
union all select 5, '해설 쪽으로 판정돼 뺀 쪽 수(합)', (select coalesce(sum(cover_skip), 0) from p where cover_v >= 2)::text
union all select 6, '해설 쪽을 하나 이상 뺀 PDF', (select count(*) from p where cover_v >= 2 and cover_skip > 0)::text
union all select 7, '고른 방법 — 손 흔적 / AI / 직원', (select count(*) filter (where page_by = 'hand') || ' / ' || count(*) filter (where page_by = 'ai' and cover_v >= 2) || ' / ' || count(*) filter (where page_by = 'staff') from p)
union all select 8, '최근 24시간에 다시 고름', (select count(*) from p where cover_at > now() - interval '24 hours')::text
union all select 9, '12월 낸 PDF — 다시 고름 / 전체', (select count(*) filter (where cover_v >= 2) || ' / ' || count(*) from p where sub_day >= date '2026-12-01')::text
union all select 10, '지금 가져가는 시각인가(밤 22 ~ 7시 · 5분마다 4분째)', public._sub_cover_open(now())::text
order by n;
