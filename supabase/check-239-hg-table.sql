-- ============================================================
--  check-239-hg-table.sql — 현강 묶음 1회차 반 × 자료 정리표 (읽기만 · 아무것도 바꾸지 않음)
--  migration-239 · 240 을 실행한 뒤 SQL Editor 에서 Run.
--    칸: 공통 = 4반 공통으로 이음 · 이 반만 = 그 반만 다른 파일(또는 그 반에만 있음) · 없음 = 그 반에 그 자료 없음(비워 둠)
--    ⚠ 뒤 글자 = 그 반에서 「이 반 자료가 아닐 수 있어요」로 찾은 말 (PDF 글자는 hg-text 함수가 읽은 뒤에 더해짐)
--  학생 정보는 나오지 않는다(자료 이름 · 반 이름만)
--  반 공지(📢 · migration-240)도 같은 표에 나온다
-- ============================================================
with mem as (
  select m.class_name, m.sort from public.hg_members m join public.hg_groups g on g.id = m.group_id where g.name = '현강 4반'
), f as (
  select coalesce(cf.hg_key::text, cf.id::text) as k, cf.kind, cf.name, mem.sort,
         case when cf.hg_key is null then '묶음 밖' when cf.hg_local then '이 반만' else '공통' end
           || case when cf.path is null then '(실물)' else '' end
           || coalesce(' ⚠' || public._hg_warn(cf), '') as cell
    from public.class_files cf join mem on mem.class_name = cf.class_name
   where cf.course_src is null and cf.week_start = public._hg_week(cf.class_name, 1)
  union all
  select coalesce(cn.hg_key::text, cn.id::text), 'notice', '📢 ' || public._hg_notice_name(cn), mem.sort,
         case when cn.hg_key is null then '묶음 밖' when cn.hg_local then '이 반만' else '공통' end
           || coalesce(' ⚠' || public._hg_warn_notice(cn), '')
    from public.class_notices cn join mem on mem.class_name = cn.class_name
   where cn.week_start = public._hg_week(cn.class_name, 1)
)
select case when min(f.kind) = 'notice' then '📢 반 공지' when min(f.kind) in ('book') then '📚 수업' when min(f.kind) = 'required' then '★ 필수' when min(f.kind) = 'optional' then '☆ 선택' else '🎁 기타' end as 꼬리표,
       min(f.name) as 자료,
       coalesce(max(case when f.sort = 1 then f.cell end), '없음') as "목동 PGA",
       coalesce(max(case when f.sort = 2 then f.cell end), '없음') as "여의도 공날",
       coalesce(max(case when f.sort = 3 then f.cell end), '없음') as "반포 송림",
       coalesce(max(case when f.sort = 4 then f.cell end), '없음') as "대전 온율"
  from f
 group by f.k
 order by min(case f.kind when 'notice' then -1 when 'book' then 0 when 'required' then 1 when 'optional' then 2 else 3 end), min(f.name);
