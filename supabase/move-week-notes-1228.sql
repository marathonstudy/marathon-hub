-- ============================================================
--  move-week-notes-1228.sql — 12/28 주 알림장 → 그 반 그 수업 주의 배부 자료 · 반 공지 · 문의처 (20261227k)
--
--  ★ 실행 순서 — migration-234-class-files-upgrade.sql 다음에 한 번. (다시 실행해도 같은 이름은 건너뛰어 늘지 않는다)
--    알림장(week_notes) 자료 · 데이터는 지우지 않는다 — 읽기만 한다.
--
--  어느 반 · 어느 주로
--    여의도 공날 · 목동 PGA (12/26 수업) · 반포 송림 (12/27 수업) → week_start 2026-12-21
--    대전 온율 (12/28 수업)                                        → week_start 2026-12-28
--  무엇을
--    자료 items  → class_files (파일 없는 「실물 자료」 줄 · 이름 · 설명 · 쪽수 · 표지 그대로 · 알림장 순서대로)
--                  꼬리표 must → 필수 과제 · opt → 선택 과제 · book → 수업(정규 교재) · 그 밖 → 기타
--                  이미 있는 배부 파일은 지우지 않고 뒤에 더한다 · 그 주에 같은 이름이 있으면 건너뛴다
--    공지 notice → class_notices 의 📌 특별 공지(special) — 비어 있으면 넣고, 이미 글이 있으면 아래에 덧붙임 (같은 글이 있으면 그대로)
--    문의처 contact → classes.contact (알림장 문의처가 있을 때만)
--  레포트 업데이트 문자 — 이 묶음(begin … commit) 안에서는 기록을 남기지 않는다 (app.upd_quiet · migration-234)
--    → 목동 PGA 12/26 레포트(공개 · 미발송)도, 이미 보낸 다른 반 레포트도 「레포트 업데이트 문자」가 나가지 않는다
--  레포트의 다른 칸(출결 · 집중도 · 복습테스트 · 코멘트 · 수업 내용 · 수업 영상)은 건드리지 않는다
-- ============================================================

drop table if exists _mv;

begin;

select set_config('app.upd_quiet', '1', true);

create temporary table _mv as
select n.class_name,
       case when n.class_name ~ '대전' and n.class_name ~ '온율' then date '2026-12-28' else date '2026-12-21' end as wk,
       n.items, btrim(coalesce(n.notice, '')) as notice, btrim(coalesce(n.contact, '')) as contact
  from public.week_notes n
 where n.week = date '2026-12-28'
   and ((n.class_name ~ '여의도' and n.class_name ~ '공날') or (n.class_name ~* '목동' and n.class_name ~* 'pga')
        or (n.class_name ~ '반포' and n.class_name ~ '송림') or (n.class_name ~ '대전' and n.class_name ~ '온율'));

/* 자료 — 알림장 순서대로 · 같은 알림장 안 같은 이름은 처음 것만 · 그 주에 이미 같은 이름이 있으면 건너뜀 */
insert into public.class_files (class_name, week_start, kind, name, descr, pages, cover, sort, orig_name, ext, mime, bytes, path)
select d.class_name, d.wk, d.kind, d.name, d.descr, d.pages, d.cover, d.ord, '', '', '', 0, null
  from (
    select distinct on (m.class_name, lower(btrim(e.x ->> 'name')))
           m.class_name, m.wk, e.ord::int as ord,
           case e.x ->> 'tag' when 'must' then 'required' when 'opt' then 'optional' when 'book' then 'book' else 'gift' end as kind,
           left(btrim(e.x ->> 'name'), 120) as name,
           left(coalesce(e.x ->> 'desc', ''), 300) as descr,
           case when coalesce(e.x ->> 'tag', '') in ('must', 'opt', 'book') then left(coalesce(e.x ->> 'pages', ''), 60) else '' end as pages,
           case when coalesce(e.x ->> 'cover', '') ~ '^data:image/(jpeg|png|svg\+xml);base64,[A-Za-z0-9+/=]+$' and length(e.x ->> 'cover') <= 300000
                then e.x ->> 'cover' else '' end as cover
      from _mv m, jsonb_array_elements(coalesce(m.items, '[]'::jsonb)) with ordinality e(x, ord)
     where btrim(coalesce(e.x ->> 'name', '')) <> ''
     order by m.class_name, lower(btrim(e.x ->> 'name')), e.ord
  ) d
 where not exists (select 1 from public.class_files f
                    where f.class_name = d.class_name and f.week_start = d.wk and lower(btrim(f.name)) = lower(d.name))
 order by d.class_name, d.ord;

/* 공지 → 📌 특별 공지 */
insert into public.class_notices (class_name, week_start, special, updated_by)
select m.class_name, m.wk, m.notice, 'move-week-notes-1228' from _mv m where m.notice <> ''
on conflict (class_name, week_start) do update
   set special = case
         when position(excluded.special in public.class_notices.special) > 0 then public.class_notices.special
         when btrim(public.class_notices.special) = '' then excluded.special
         else public.class_notices.special || E'\n\n' || excluded.special end,
       updated_by = 'move-week-notes-1228';

/* 문의처 */
update public.classes c set contact = left(m.contact, 300)
  from _mv m
 where c.name = m.class_name and m.contact <> '' and c.contact is distinct from left(m.contact, 300);

commit;

/* ============================================================
   확인 — 반마다 한 줄 · ok 모두 true (알림장 자료 이름이 모두 그 주 배부 자료에 있음 · 공지 · 문의처 옮겨짐)
   ============================================================ */
select m.class_name as "반", m.wk as "수업 주",
       (select count(*) from jsonb_array_elements(coalesce(m.items, '[]'::jsonb)) x where btrim(coalesce(x ->> 'name', '')) <> '') as "알림장 자료",
       (select count(*) from public.class_files f where f.class_name = m.class_name and f.week_start = m.wk) as "그 주 배부 자료(전체)",
       (not exists (select 1 from jsonb_array_elements(coalesce(m.items, '[]'::jsonb)) x
                     where btrim(coalesce(x ->> 'name', '')) <> ''
                       and not exists (select 1 from public.class_files f where f.class_name = m.class_name and f.week_start = m.wk
                                                                            and lower(btrim(f.name)) = lower(left(btrim(x ->> 'name'), 120)))))
       and (m.notice = '' or exists (select 1 from public.class_notices t where t.class_name = m.class_name and t.week_start = m.wk and position(m.notice in t.special) > 0))
       and (m.contact = '' or exists (select 1 from public.classes c where c.name = m.class_name and c.contact = left(m.contact, 300))) as ok
  from _mv m
 order by m.class_name;
