/* ============================================================
   migration-177 — 이번 주 우수자 수상 카드 (20261219d · 176 다음 · 다시 실행해도 안전)
   · 비공개 저장소 king-cards — 코치룸이 [승인] 때 브라우저에서 만든 카드(고화질 PNG 1080×1920 · 문자 첨부용 JPG 720×1280 · 200KB 이하)
     직원만 올리고 봄 · 학생 · 학부모에게는 자동 발송 함수가 기간 제한 링크로만
   · king_weeks.card_png · card_jpg · card_sid · card_at — 그 줄 수상자의 카드(수상자가 바뀌면 card_sid 가 달라 다시 만듦)
   · king_card_set — 직원 · 그 줄이 승인된 학생일 때만
   ============================================================ */

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('king-cards', 'king-cards', false, 10485760, array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

drop policy if exists king_cards_staff_select on storage.objects;
drop policy if exists king_cards_staff_insert on storage.objects;
drop policy if exists king_cards_staff_update on storage.objects;
create policy king_cards_staff_select on storage.objects for select to authenticated
  using (bucket_id = 'king-cards' and public.is_staff());
create policy king_cards_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'king-cards' and public.is_staff());
create policy king_cards_staff_update on storage.objects for update to authenticated
  using (bucket_id = 'king-cards' and public.is_staff());

alter table public.king_weeks add column if not exists card_png text;
alter table public.king_weeks add column if not exists card_jpg text;
alter table public.king_weeks add column if not exists card_sid uuid;
alter table public.king_weeks add column if not exists card_at timestamptz;

create or replace function public.king_card_set(p_id bigint, p_sid uuid, p_png text, p_jpg text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k public.king_weeks; pre text;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select * into k from public.king_weeks where id = p_id;
  if not found or not k.report then return jsonb_build_object('ok', false, 'reason', 'none'); end if;
  if k.status <> 'picked' or k.picked is distinct from p_sid then return jsonb_build_object('ok', false, 'reason', 'picked'); end if;
  pre := k.lesson_day::text || '/' || k.id::text || '-' || p_sid::text;
  if coalesce(p_png, '') <> pre || '.png' or coalesce(p_jpg, '') <> pre || '.jpg' then return jsonb_build_object('ok', false, 'reason', 'path'); end if;
  update public.king_weeks set card_png = p_png, card_jpg = p_jpg, card_sid = p_sid, card_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.king_card_set(bigint, uuid, text, text) from public, anon;
grant execute on function public.king_card_set(bigint, uuid, text, text) to authenticated;

/* 확인 — 모두 true */
select '1 비공개 저장소 king-cards' as what, exists (select 1 from storage.buckets where id = 'king-cards' and not public)::text as ok
union all select '2 카드 칸', (select count(*) = 4 from information_schema.columns where table_name = 'king_weeks' and column_name in ('card_png', 'card_jpg', 'card_sid', 'card_at'))::text
union all select '3 카드 저장(직원 · 승인된 학생만)', (to_regprocedure('public.king_card_set(bigint, uuid, text, text)') is not null)::text
union all select '4 176 먼저', (to_regprocedure('public.king_ext_set(bigint, uuid, text)') is not null)::text;

notify pgrst, 'reload schema';
