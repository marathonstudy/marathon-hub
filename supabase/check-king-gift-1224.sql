-- ============================================================
--  check-king-gift-1224.sql — 기프티콘 상품권 대기 확인 (migration-207 · 20261224f 뒤) · 읽기만 · 학생 이름 · 번호 없음(숫자만)
--  Supabase SQL Editor 에 붙여 넣고 실행
-- ============================================================
select 1 as n, '기프티콘 항상 켜짐 · 보관함' as what, (select (gift_auto and gift_mode = 'box')::text from public.king_send_cfg where id = 1) as value
union all select 2, '보관함 남은 장수(보낼 수 있는 것 · 오늘 + 14일 이후)', public._king_gift_ready()::text
union all select 3, '보관함 대기 전체 장수', (select count(*)::text from public.king_gifts where status = 'wait')
union all select 4, '기간 임박 장수(14일 안)', (select count(*)::text from public.king_gifts where status = 'soon')
union all select 5, '상품권 대기 학생 수', public._king_gift_waiting()::text
union all select 6, '가장 오래 기다린 학생 — 기다린 시간', coalesce((select to_char(now() - min(coalesce(x.wait_at, x.at)), 'DD"일 "HH24"시간 "MI"분"')
                                                    from public.king_sends x join public.king_weeks k on k.id = x.week_id
                                                   where x.target = 'gift' and x.rkey = '' and x.status = 'wait' and k.status = 'picked'), '없음')
union all select 7, '오늘(한국) 충전 알림 보냄', (select count(*)::text from public.king_gift_alerts a where a.day = (now() at time zone 'Asia/Seoul')::date and a.hash like '%상품권 이미지가 부족%')
union all select 8, '오늘(한국) 매일 보관함 알림 보냄', (select count(*)::text from public.king_gift_alerts a where a.day = (now() at time zone 'Asia/Seoul')::date and a.hash like '%기프티콘 대기%')
union all select 9, '최근 7일 기프티콘 보냄', (select count(*)::text from public.king_sends where target = 'gift' and rkey = '' and status = 'ok' and at > now() - interval '7 days')
union all select 10, '예약이 지금 부를지(할 일 있음)', public.king_flow_any(now())::text
order by 1;
