-- ============================================================
--  migration-224 — 저장 공간 한도 1GB → Pro 100GB (20261226d)
--  ★ 실행 순서 — ① git push → ② 이 SQL → (함수 배포 없음)
--  · 운영 DB 는 원장님이 이미 storage_usage() 'limit' 을 107374182400 으로 바꿔 둠 — 저장소도 같게
--  · 한도는 app_settings 'storage_limit_bytes' 한 곳에서 읽는다(없으면 100GB)
--    → 앞으로 storage_usage() 를 다시 만드는 마이그레이션은 public.storage_limit_bytes() 를 쓸 것(숫자 직접 적지 말 것)
--  · 사용량 칸(bytes · photo_bytes · file_bytes · thumb_bytes · review_bytes …)은 migration-029 그대로
--  · 다시 실행해도 안전(이미 있는 설정값은 덮어쓰지 않음)
-- ============================================================

insert into public.app_settings (key, value) values ('storage_limit_bytes', '107374182400'::jsonb)
on conflict (key) do nothing;

create or replace function public.storage_limit_bytes()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select case when jsonb_typeof(value) in ('number', 'string') and (value #>> '{}') ~ '^[0-9]+$'
                 then nullif((value #>> '{}')::bigint, 0) end
       from public.app_settings where key = 'storage_limit_bytes'),
    107374182400);
$$;
revoke all on function public.storage_limit_bytes() from public, anon, authenticated;

create or replace function public.storage_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, storage
as $$
declare
  tb bigint := coalesce((select sum(thumb_bytes) from public.class_files where thumb_path is not null), 0);
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return jsonb_build_object(
    'bytes',        coalesce((select sum((metadata ->> 'size')::bigint) from storage.objects), 0),
    'photo_bytes',  coalesce((select sum((metadata ->> 'size')::bigint) from storage.objects where bucket_id = 'note-photos'), 0),
    'photos',       (select count(*) from public.note_photos),
    'file_bytes',   greatest(0, coalesce((select sum((metadata ->> 'size')::bigint) from storage.objects where bucket_id = 'class-files'), 0) - tb),
    'files',        (select count(*) from public.class_files),
    'thumb_bytes',  tb,
    'thumbs',       (select count(*) from public.class_files where thumb_path is not null),
    'review_bytes', coalesce((select sum((metadata ->> 'size')::bigint) from storage.objects where bucket_id = 'review-photos'), 0),
    'reviews',      (select count(*) from public.review_submissions where photo_path is not null),
    'limit',        public.storage_limit_bytes()
  );
end;
$$;
revoke all on function public.storage_usage() from public, anon;
grant execute on function public.storage_usage() to authenticated;


/* ---------- 확인 — 세 줄 모두 true ---------- */
select 1 as no, 'storage_limit_bytes 설정' as what,
       exists (select 1 from public.app_settings where key = 'storage_limit_bytes') as ok
union all select 2, '한도 = 설정값(기본 100GB)', public.storage_limit_bytes() >= 107374182400
union all select 3, '손님은 사용량 못 봄', not has_function_privilege('anon', 'public.storage_usage()', 'execute')
order by no;
