-- ============================================================
--  migration-136-online-final-a.sql — 20261203c · 135 다음 · 여러 번 실행해도 안전 · 그다음 함수 sub-view 다시 배포
--  온라인 정리 A — 제출물 미리보기 · 날짜별 영상 시청/미시청 — 스위치 두 개(기본 꺼짐) · 오류 기록
--
--  스위치 app_settings 'online_a' = { vid2, thumbs }
--    vid2   — 러닝노트 · 코치룸 미리보기에서 날짜마다 두 줄: 📝 과제(● △ ✕) + 🎬 영상(✓ 시청 · ✕ 미시청 · 강의 없는 날 빈칸 · 오늘은 「오늘」)
--             요약 「과제 n/n일 · 영상 n/n일 시청」 · 계산(lecDone/lecDays) · 완주 · 구간 · 환급 판정은 그대로 (보여 주기만)
--             꺼져 있으면 20261130a 화면(「🎬 영상 열어 봄 · 강의 n/m개」 한 줄) 그대로
--    thumbs — ① 미리보기가 아직 없는 사진은 원본 주소를 그대로 <img> ② 카카오톡 안에서 PDF 원본 열기는 카톡 밖 브라우저로
--             ③ 코치룸이 열려 있을 때 하루 한 번 미리보기 없는 제출물을 10개씩 만든다(하루 120개 · 한 파일 하루 한 번 · 브라우저 3번 실패하면 그만)
--  러닝노트가 읽는 것: hub_note_flags() — 135 의 다섯 개 + 이 두 개(참/거짓뿐)
--  오류 기록 online_final_log — 날짜 · 종류 · 횟수 · 마지막 시각만 (이름 · 번호 · 학생 id 없음 · 137 도 같이 씀)
--  문자 · 알림톡: 이 SQL 은 아무것도 보내지 않는다
-- ============================================================

/* ---------- 1. 설정 (기본 모두 꺼짐) ---------- */
insert into public.app_settings (key, value)
values ('online_a', jsonb_build_object('vid2', false, 'thumbs', false))
on conflict (key) do nothing;

create or replace function public._online_a_conf()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'vid2',   coalesce((v ->> 'vid2')::boolean, false),
    'thumbs', coalesce((v ->> 'thumbs')::boolean, false))
  from (select coalesce((select value from public.app_settings where key = 'online_a'), '{}'::jsonb) v) x;
$$;
revoke all on function public._online_a_conf() from public, anon, authenticated;

/* 러닝노트 켜짐/꺼짐 — 135 다섯 개 + vid2 · thumbs (135 가 없으면 이 두 개만) */
create or replace function public.hub_note_flags()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare base jsonb := '{}'::jsonb;
begin
  if to_regprocedure('public._note_keep_conf()') is not null then execute 'select public._note_keep_conf()' into base; end if;
  return coalesce(base, '{}'::jsonb) || public._online_a_conf();
end;
$$;
revoke all on function public.hub_note_flags() from public;
grant execute on function public.hub_note_flags() to anon, authenticated;

/* 러닝노트 화면 오류 — 135 다섯 개 + ui_vid2 · ui_thumbs (종류만 · 한 번에 1) */
create or replace function public.hub_note_err(p_kind text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind in ('ui_level', 'ui_start', 'ui_keep', 'ui_stale', 'ui_exit') and to_regprocedure('public._note_keep_add(text,integer)') is not null then
    perform public._note_keep_add(p_kind, 1);
  elsif p_kind in ('ui_vid2', 'ui_thumbs') then
    perform public._online_final_add(p_kind, 1);
  end if;
end;
$$;

/* ---------- 2. 오류 기록 (A · B 같이) ---------- */
create table if not exists public.online_final_log (
  day     date not null,
  kind    text not null,
  n       integer not null default 0,
  last_at timestamptz not null default now(),
  primary key (day, kind)
);
alter table public.online_final_log enable row level security;
revoke all on public.online_final_log from anon, authenticated;

create or replace function public._online_final_add(p_kind text, p_n integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.online_final_log (day, kind, n, last_at) values ((now() at time zone 'Asia/Seoul')::date, left(p_kind, 30), p_n, now())
  on conflict (day, kind) do update set n = least(public.online_final_log.n + excluded.n, 1000000), last_at = now();
  delete from public.online_final_log where day < (now() at time zone 'Asia/Seoul')::date - 60;
end;
$$;
revoke all on function public._online_final_add(text, integer) from public, anon, authenticated;
revoke all on function public.hub_note_err(text) from public;
grant execute on function public.hub_note_err(text) to anon, authenticated;

/* ---------- 3. 미리보기 없는 제출물 — 코치룸 브라우저가 하루 한 번 만든다 ---------- */
alter table public.sub_files add column if not exists web_day   date;
alter table public.sub_files add column if not exists web_tries integer not null default 0;
create index if not exists sub_files_nothumb_idx on public.sub_files (sub_at desc) where path = '';

/* 10개씩 — 스위치 thumbs 가 켜져 있을 때만 · 하루 120개까지 · 같은 파일은 하루 한 번 · 브라우저 3번 실패하면 그만
   사진: 서버가 못 만든 것(wait 로 남았거나 fail) · PDF: 아직 대표 쪽이 없는 것 · 최근 낸 것부터 */
create or replace function public.sub_thumb_batch(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; used int; lim int; out jsonb;
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  if not (public._online_a_conf() ->> 'thumbs')::boolean then return '[]'::jsonb; end if;
  select coalesce(sum(n), 0) into used from public.online_final_log where day = t and kind = 'thumb_pick';
  lim := least(greatest(coalesce(p_limit, 10), 1), 10, greatest(0, 120 - used));
  if lim <= 0 then return '[]'::jsonb; end if;
  with pick as (
    select f.id from public.sub_files f
     where f.path = '' and f.web_tries < 3 and f.web_day is distinct from t
       and ((f.kind = 'image' and (f.status = 'fail' or (f.status = 'wait' and f.tries >= 1) or (f.status = 'wait' and f.sub_at < now() - interval '1 day')))
            or (f.kind = 'pdf' and f.status = 'pdf'))
     order by f.sub_at desc nulls last, f.id desc
     limit lim
     for update skip locked
  ), mark as (
    update public.sub_files f set web_day = t, web_tries = f.web_tries + 1 from pick where f.id = pick.id
    returning f.id, f.kind, f.page
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'page', page)), '[]'::jsonb) into out from mark;
  if jsonb_array_length(out) > 0 then perform public._online_final_add('thumb_pick', jsonb_array_length(out)); end if;
  return out;
end;
$$;
revoke all on function public.sub_thumb_batch(integer) from public, anon;
grant execute on function public.sub_thumb_batch(integer) to authenticated;

/* 브라우저가 만든 결과 — 종류 · 수만 */
create or replace function public.sub_thumb_web_note(p_kind text, p_n integer default 1)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then return; end if;
  if p_kind not in ('thumb_ok', 'thumb_fail', 'thumb_err') or coalesce(p_n, 0) <= 0 then return; end if;
  perform public._online_final_add(p_kind, least(p_n, 1000));
end;
$$;
revoke all on function public.sub_thumb_web_note(text, integer) from public, anon;
grant execute on function public.sub_thumb_web_note(text, integer) to authenticated;

/* ---------- 4. 코치룸 설정 (직원만) ---------- */
create or replace function public.online_a_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return public._online_a_conf() || jsonb_build_object(
    'no_thumb', (select count(*) from public.sub_files where path = '' and (kind = 'pdf' or status in ('wait', 'fail'))),
    'no_thumb_pdf', (select count(*) from public.sub_files where path = '' and kind = 'pdf'),
    'gave_up', (select count(*) from public.sub_files where path = '' and web_tries >= 3));
end;
$$;
revoke all on function public.online_a_get() from public, anon;
grant execute on function public.online_a_get() to authenticated;

create or replace function public.online_a_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; who text := coalesce(auth.jwt() ->> 'email', '');
begin
  if not public.is_staff() then raise exception '직원만 바꿀 수 있습니다.'; end if;
  v := jsonb_build_object('vid2', coalesce((p ->> 'vid2')::boolean, false), 'thumbs', coalesce((p ->> 'thumbs')::boolean, false));
  insert into public.app_settings (key, value, updated_at, updated_by) values ('online_a', v, now(), who)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = who;
  return jsonb_build_object('ok', true) || v;
end;
$$;
revoke all on function public.online_a_set(jsonb) from public, anon;
grant execute on function public.online_a_set(jsonb) to authenticated;

create or replace function public.online_final_log7()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('day', day, 'kind', kind, 'n', n, 'last', last_at) order by day desc, kind)
                     from public.online_final_log where day >= (now() at time zone 'Asia/Seoul')::date - 6), '[]'::jsonb);
end;
$$;
revoke all on function public.online_final_log7() from public, anon;
grant execute on function public.online_final_log7() to authenticated;

/* ---------- 확인 표 ---------- */
select '1 설정 online_a (기본 모두 꺼짐)' as what, coalesce((select value::text from public.app_settings where key = 'online_a'), '없음') as ok
union all select '2 러닝노트 hub_note_flags 에 vid2 · thumbs', (public.hub_note_flags() ? 'vid2' and public.hub_note_flags() ? 'thumbs')::text
union all select '3 오류 기록 표 online_final_log', (to_regclass('public.online_final_log') is not null)::text
union all select '4 미리보기 만들기 sub_thumb_batch · sub_thumb_web_note', (to_regprocedure('public.sub_thumb_batch(integer)') is not null and to_regprocedure('public.sub_thumb_web_note(text,integer)') is not null)::text
union all select '5 코치룸 online_a_get · set · online_final_log7', (to_regprocedure('public.online_a_get()') is not null and to_regprocedure('public.online_a_set(jsonb)') is not null and to_regprocedure('public.online_final_log7()') is not null)::text;
