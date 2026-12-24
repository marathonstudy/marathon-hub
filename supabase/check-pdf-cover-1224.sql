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

/* 20261225b(migration-211) — 서버에서 고르기 · 하루 처리 수 · 서버 / 브라우저 · 12월 진행 · 서버 부하(숫자만) */
with p as (
  select * from public.sub_files where kind = 'pdf' and sub_day >= date '2026-01-01'
)
select 11 as n, '고른 곳 — 서버 / 브라우저(전체)' as what, (select count(*) filter (where cover_v >= 2 and cover_who = 'srv') || ' / ' || count(*) filter (where cover_v >= 2 and cover_who = 'web') from p) as value
union all select 12, '서버가 고를 남은 PDF', (select count(*) from p where cover_v < 2 and cover_srv = '' and page_by is distinct from 'staff')::text
union all select 13, '서버에서 안 돼 브라우저 작업으로 남은 PDF', (select count(*) from p where cover_v < 2 and cover_srv = 'fail' and page_by is distinct from 'staff' and cover_tries < 3)::text
union all select 14, '서버에서 안 된 이유 — 못 받음 / 너무 큼 / 형식 / 못 그림 / 끊김(546)', (select count(*) filter (where cover_srv_why in ('gone', 'http', 'timeout')) || ' / ' || count(*) filter (where cover_srv_why = 'too_big') || ' / ' || count(*) filter (where cover_srv_why = 'format') || ' / ' || count(*) filter (where cover_srv_why in ('draw', 'upload')) || ' / ' || count(*) filter (where cover_srv_why = 'cut') from p where cover_srv = 'fail')
union all select 15, '12월 — 끝 / 전체(직원이 고른 것 포함)', (select count(*) filter (where cover_v >= 2 or page_by = 'staff') || ' / ' || count(*) from p where sub_day >= date '2026-12-01')
union all select 16, '최근 30분 서버 부하 응답(546 · 5xx) 수', public._sub_cover_bad(now())::text
union all select 17, '지금 회차에 부르는 수(5분마다 1 · 4분째)', public._sub_cover_n(now(), public._sub_cover_bad(now()))::text
order by n;

/* 하루 처리 수(최근 7일 · 한국 날짜) — 서버 / 브라우저 */
select to_char((cover_at at time zone 'Asia/Seoul')::date, 'MM-DD') as "날짜",
       count(*) filter (where cover_who = 'srv') as "서버",
       count(*) filter (where cover_who = 'web') as "브라우저",
       count(*) as "합계"
  from public.sub_files
 where kind = 'pdf' and cover_v >= 2 and cover_at > now() - interval '7 days'
 group by 1 order by 1 desc;

/* 20261225c(migration-212) — 546 원인 · 단계 · 사진 해설 표시(숫자만) */
select 21 as n, '최근 24시간 546 — 전체 / pdf-cover' as what, coalesce(public.sub_cover_546(24) ->> 'all', '-') || ' / ' || coalesce(public.sub_cover_546(24) ->> 'mine', '-') as value
union all select 22, 'pdf-cover 요청(최근 24시간) — 끝남 / 끊김(끝 없이 5분 넘음)', (select count(*) filter (where done_at is not null) || ' / ' || count(*) filter (where done_at is null and at < now() - interval '5 minutes') from public.fn_runs where fn = 'pdf-cover' and at > now() - interval '24 hours')
union all select 23, '끊긴 단계 — 받기 / 열기 / 그리기 / JPEG / 저장 / 사진 / 차례', (select count(*) filter (where stage = 'fetch') || ' / ' || count(*) filter (where stage like 'open%') || ' / ' || count(*) filter (where stage like 'draw%') || ' / ' || count(*) filter (where stage like 'jpeg%') || ' / ' || count(*) filter (where stage = 'save') || ' / ' || count(*) filter (where stage like 'photo%') || ' / ' || count(*) filter (where stage in ('take', '')) from public.fn_runs where fn = 'pdf-cover' and done_at is null and at > now() - interval '24 hours' and at < now() - interval '5 minutes')
union all select 24, 'pdf-cover 메모리 최고(MB) · 계산 시간 평균(ms)', (select coalesce(max(peak_mb), 0) || ' · ' || coalesce(round(avg((info ->> 'cpu')::numeric)), 0) from public.fn_runs where fn = 'pdf-cover' and at > now() - interval '24 hours')
union all select 25, '이어 하는 중인 PDF(쪽이 많아 나눠 그림)', (select count(*) from public.sub_files where kind = 'pdf' and cover_v < 2 and cover_srv = '' and cover_next > 0)::text
union all select 26, '사진 해설 표시 — 끝 / 해설 사진 / 남음(1/1 부터)', (select count(*) filter (where photo_cv <> 0) || ' / ' || count(*) filter (where photo_solv) || ' / ' || count(*) filter (where photo_cv = 0 and status = 'ok') from public.sub_files where kind in ('image', 'page') and sub_day >= date '2026-01-01')
union all select 27, '12월 사진 해설 표시 — 끝 / 전체', (select count(*) filter (where photo_cv <> 0) || ' / ' || count(*) from public.sub_files where kind in ('image', 'page') and status = 'ok' and sub_day >= date '2026-12-01')
order by n;
