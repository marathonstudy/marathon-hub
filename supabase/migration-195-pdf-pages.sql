/* ============================================================
   migration-195 — 주간 우수자 · PDF 제출도 사진처럼 심사 (20261222j · 194 다음 · 다시 실행해도 안전)
   현상: sub_files.kind = 'pdf'(status 'pdf')는 쪽 나누기 · 잉크 · 판정을 안 해서 PDF 로 내는 학생은 우수자 후보가 될 수 없음
   방법: PDF 를 쪽마다 그림(긴 변 1280px JPEG)으로 만들어 sub_files 에 「쪽 줄」(kind 'page' · status 'page' · parent_id = PDF 줄)로 넣음
         원본 PDF 줄 · 앱 원본 파일은 그대로(읽기만) · 쪽 그림은 비공개 저장소 sub-thumbs 에 따로
         어디서 그리나: 코치룸 브라우저(pdf.js · 이미 PDF 대표 쪽 미리보기를 그리는 길) — 서버 함수는 그림 그리기 도구가 없고 계산 한도에 자주 걸림 · 앱 서버는 건드리지 않음 · 비용 0
   ① 쪽 줄 칸 — parent_id · pg(쪽 번호) · pg_hand(2 필기 흔적 확인 · 1 그림뿐이라 AI 가 봄) · PDF 줄의 pg_state · pg_tries · pg_day · pg_n(쪽 수 요약)
      kind 'page' · status 'page' — 기존 목록(코치룸 · 러닝노트 · 정밀 분석)은 status 'ok' · kind 'image' 만 보므로 쪽 줄이 끼지 않음(목록 세 개는 아래에서 직접 뺌)
   ② 차례 — sub_pdf_batch(직원 · 최근 21일 · 또는 그 주) · 쪽 저장 sub_page_put(함수 sub-view 만) · 끝 sub_pdf_done(직원) · 남은 수 sub_pdf_left
   ③ 인쇄만 된 쪽(표지 · 안내 · 인쇄된 해설) · 빈 쪽은 브라우저가 먼저 빼고(쪽 줄을 만들지 않음 · 수만 pg_n 에) · 남은 쪽은 AI 가 손글씨 없음 → 빈 페이지(점수 0)
   ④ king_report_inputs — 쪽 줄이 있는 PDF 는 PDF 줄 대신 쪽 줄(필기 흔적 · 잉크 많은 쪽 먼저) · 학생마다 그 주 PDF 수
      _king_cand — pdf(PDF 제출) · pgs(쪽 미리보기 id 4개까지) · king_link_get — 카드 페이지에 쪽 그림도
   ⑤ 12/14 ~ 18 주(토 12/19) 지금 결과 남겨 두기(king_snap_pdf_1219) — PDF 포함 다시 판정 뒤 check-king-pdf-1219.sql 로 비교
   함수 sub-view · king-pick 다시 배포(먼저 배포해도 됨 — 195 전에는 쪽 줄이 없어 예전 그대로)
   ============================================================ */

/* ---------- ① 칸 ---------- */
alter table public.sub_files add column if not exists parent_id bigint;
alter table public.sub_files add column if not exists pg integer;
alter table public.sub_files add column if not exists pg_hand integer;
alter table public.sub_files add column if not exists pg_state text not null default '';
alter table public.sub_files add column if not exists pg_tries integer not null default 0;
alter table public.sub_files add column if not exists pg_day date;
alter table public.sub_files add column if not exists pg_n jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sub_files_parent_fk') then
    alter table public.sub_files add constraint sub_files_parent_fk foreign key (parent_id) references public.sub_files(id) on delete cascade;
  end if;
  alter table public.sub_files drop constraint if exists sub_files_kind;
  alter table public.sub_files add constraint sub_files_kind check (kind in ('image', 'pdf', 'page'));
  alter table public.sub_files drop constraint if exists sub_files_status;
  alter table public.sub_files add constraint sub_files_status check (status in ('wait', 'ok', 'fail', 'pdf', 'page'));
  if not exists (select 1 from pg_constraint where conname = 'sub_files_pg_state') then
    alter table public.sub_files add constraint sub_files_pg_state check (pg_state in ('', 'ok', 'fail'));
  end if;
end $$;
create index if not exists sub_files_parent_idx on public.sub_files (parent_id) where parent_id is not null;
create index if not exists sub_files_pdf_due_idx on public.sub_files (sub_day desc) where kind = 'pdf' and pg_state = '';

/* 쪽 그림(긴 변 1280px)은 미리보기(600px)보다 커서 보관함 한 장 한도를 600KB 로 */
update storage.buckets set file_size_limit = greatest(coalesce(file_size_limit, 0), 614400) where id = 'sub-thumbs';

/* ---------- ② 차례 · 저장 ---------- */
/* PDF 쪽 만들 차례 — 직원(코치룸 브라우저) · 쪽을 아직 안 만든 PDF · 3번 실패하면 그만
   기간을 주면 그 기간(그 주 다시 판정용 · 같은 날 다시 해도 됨) · 안 주면 최근 21일 중 오늘 아직 안 해 본 것 */
create or replace function public.sub_pdf_batch(p_limit integer default 5, p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; lim int := least(greatest(coalesce(p_limit, 5), 1), 10); out jsonb;
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  with pick as (
    select f.id from public.sub_files f
     where f.kind = 'pdf' and f.pg_state = '' and f.pg_tries < 3
       and case when p_from is not null then f.sub_day between p_from and coalesce(p_to, p_from + 6)
                else f.sub_day >= t - 21 and f.pg_day is distinct from t end
     order by f.sub_day desc nulls last, f.id desc
     limit lim
     for update skip locked
  ), mark as (
    update public.sub_files f set pg_day = t, pg_tries = f.pg_tries + 1 from pick where f.id = pick.id
    returning f.id, f.page
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'page', page) order by id desc), '[]'::jsonb) into out from mark;
  return out;
end;
$$;
revoke all on function public.sub_pdf_batch(integer, date, date) from public, anon;
grant execute on function public.sub_pdf_batch(integer, date, date) to authenticated;

/* 쪽을 아직 안 만든 PDF 수(그 기간) — 코치룸 보고서 안내 */
create or replace function public.sub_pdf_left(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else jsonb_build_object(
    'left', (select count(*) from public.sub_files f where f.kind = 'pdf' and f.pg_state = '' and f.pg_tries < 3 and f.sub_day between p_from and p_to),
    'done', (select count(*) from public.sub_files f where f.kind = 'pdf' and f.pg_state = 'ok' and f.sub_day between p_from and p_to),
    'fail', (select count(*) from public.sub_files f where f.kind = 'pdf' and (f.pg_state = 'fail' or (f.pg_state = '' and f.pg_tries >= 3)) and f.sub_day between p_from and p_to),
    'pages', (select count(*) from public.sub_files f where f.kind = 'page' and f.sub_day between p_from and p_to)) end;
$$;
revoke all on function public.sub_pdf_left(date, date) from public, anon;
grant execute on function public.sub_pdf_left(date, date) to authenticated;

/* 쪽 한 장 저장 — 함수 sub-view 만(그림을 올린 뒤) · 같은 쪽이면 고침 · 원본 PDF 줄은 그대로 */
create or replace function public.sub_page_put(p_pdf bigint, p_pg integer, p_path text, p_w integer, p_h integer, p_ink real, p_hand integer)
returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint;
begin
  if coalesce(p_pg, 0) < 1 or p_pg > 999 or coalesce(p_path, '') = '' then return null; end if;
  insert into public.sub_files as x (student_id, src, kind, sub_at, sub_day, title, status, path, w, h, made_at, parent_id, pg, pg_hand, ink)
  select p.student_id, left(p.src, 390) || '#p' || p_pg, 'page', p.sub_at, p.sub_day, p.title, 'page', left(p_path, 300), p_w, p_h, now(), p.id, p_pg,
         least(2, greatest(0, coalesce(p_hand, 1))), case when p_ink is null then null else least(1, greatest(0, p_ink)) end
    from public.sub_files p where p.id = p_pdf and p.kind = 'pdf'
  on conflict (student_id, src) do update set path = excluded.path, w = excluded.w, h = excluded.h, made_at = now(), status = 'page',
    parent_id = excluded.parent_id, pg = excluded.pg, pg_hand = excluded.pg_hand, ink = excluded.ink
  returning x.id into nid;
  return nid;
end;
$$;
revoke all on function public.sub_page_put(bigint, integer, text, integer, integer, real, integer) from public, anon, authenticated;
grant execute on function public.sub_page_put(bigint, integer, text, integer, integer, real, integer) to service_role;

/* PDF 하나 끝 — 직원 · ok 면 쪽 수 요약(pages 전체 · kept 쪽 줄 · print 인쇄만 · empty 빈 쪽 · big 너무 많아 안 본 쪽) · 아니면 다음에 다시(3번이면 fail) */
create or replace function public.sub_pdf_done(p_id bigint, p_ok boolean, p_sum jsonb default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare s jsonb := '{}'::jsonb; k text;
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  foreach k in array array['pages', 'kept', 'print', 'empty', 'big'] loop
    if coalesce(p_sum ->> k, '') ~ '^\d{1,4}$' then s := s || jsonb_build_object(k, (p_sum ->> k)::int); end if;
  end loop;
  if p_ok then
    update public.sub_files set pg_state = 'ok', pg_n = s where id = p_id and kind = 'pdf';
  else
    update public.sub_files set pg_state = case when pg_tries >= 3 then 'fail' else '' end where id = p_id and kind = 'pdf';
  end if;
  return found;
end;
$$;
revoke all on function public.sub_pdf_done(bigint, boolean, jsonb) from public, anon;
grant execute on function public.sub_pdf_done(bigint, boolean, jsonb) to authenticated;

/* 코치룸 후보 카드 쪽 미리보기 — 직원 · 쪽 줄만 · 8장까지(함수 sub-view 가 서명) */
create or replace function public.sub_pages_staff(p_ids bigint[])
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'pg', f.pg, 'path', f.path, 'w', f.w, 'h', f.h, 'day', f.sub_day, 'pages', (p.pg_n ->> 'pages')::int)
                     order by array_position(p_ids, f.id))
      from public.sub_files f left join public.sub_files p on p.id = f.parent_id
     where f.id = any(p_ids[1:8]) and f.kind = 'page' and f.path <> ''), '[]'::jsonb) end;
$$;
revoke all on function public.sub_pages_staff(bigint[]) from public, anon;
grant execute on function public.sub_pages_staff(bigint[]) to authenticated;

/* ---------- 기존 목록 — 쪽 줄 빼기(원래 PDF 줄은 그대로 보임) ---------- */
create or replace function public.sub_list_staff(p_student uuid, p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(public._sub_row(f, true) order by f.sub_at, f.id) from public.sub_files f
     where f.student_id = p_student and f.kind <> 'page' and f.sub_day between p_from and least(p_to, p_from + 62)), '[]'::jsonb) end;
$$;
revoke all on function public.sub_list_staff(uuid, date, date) from public, anon;
grant execute on function public.sub_list_staff(uuid, date, date) to authenticated;
create or replace function public.sub_list_class(p_class text, p_day date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(jsonb_build_object('sid', s.id, 'name', s.name, 'files',
             (select jsonb_agg(public._sub_row(f, true) order by f.sub_at, f.id) from public.sub_files f where f.student_id = s.id and f.sub_day = p_day and f.kind <> 'page')) order by s.name)
      from public.students s
     where not s.archived and s.class_name = p_class and exists (select 1 from public.sub_files f where f.student_id = s.id and f.sub_day = p_day and f.kind <> 'page')), '[]'::jsonb) end;
$$;
revoke all on function public.sub_list_class(text, date) from public, anon;
grant execute on function public.sub_list_class(text, date) to authenticated;
create or replace function public.hub_sub_list(p_code text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; rows jsonb;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  rows := coalesce((select jsonb_agg(public._sub_row(f, false) order by f.sub_at, f.id) from public.sub_files f
                     where f.student_id = s.id and f.kind <> 'page' and f.sub_day between p_from and least(p_to, p_from + 31)
                       and not exists (select 1 from public.online_marks m where m.student_id = s.id and m.kind = 'photo' and m.ref = f.id::text and m.state = 'hide')), '[]'::jsonb);
  return jsonb_build_object('files', rows, 'rep', coalesce((
    select jsonb_agg(x.id) from (select f.id from public.sub_files f
      where f.student_id = s.id and f.kind <> 'page' and f.sub_day between p_from and least(p_to, p_from + 31) and (f.status = 'ok' or f.kind = 'pdf')
        and not exists (select 1 from public.online_marks m where m.student_id = s.id and m.kind = 'photo' and m.ref = f.id::text and m.state = 'hide')
      order by f.care desc nulls last, f.sub_at desc limit 2) x), '[]'::jsonb));
end;
$$;
revoke all on function public.hub_sub_list(text, date, date) from public;
grant execute on function public.hub_sub_list(text, date, date) to anon, authenticated, service_role;

/* ---------- ④ 우수자 입력 · 후보 · 카드 페이지 ---------- */
/* 179 그대로 + 쪽 줄이 있는 PDF 는 PDF 줄 대신 쪽 줄(같은 날이면 필기 흔적 → 잉크 많은 쪽 먼저) · pg · 학생마다 그 주 PDF 수(pdfs) */
create or replace function public.king_report_inputs(p_class text, p_sat date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('from', p_sat - 5, 'to', p_sat - 1, 'students', coalesce((
    select jsonb_agg(jsonb_build_object(
      'sid', s.id,
      'subs', coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(r.subs, '[]'::jsonb)) x
                         where coalesce(x ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T'
                           and ((x ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'cal', coalesce((select jsonb_agg(jsonb_build_object('date', c ->> 'date', 'status', c ->> 'status'))
                         from jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c
                        where coalesce(c ->> 'date', '') between (p_sat - 5)::text and (p_sat - 1)::text), '[]'::jsonb),
      'hist', coalesce((select jsonb_agg(jsonb_build_object('at', h ->> 'submittedAt', 'late', coalesce((h ->> 'late')::boolean, false),
                                                            'wa', h -> 'wa', 'tc', h -> 'tc', 'g', coalesce((h ->> 'g')::int, 0), 'rj', coalesce((h ->> 'rj')::int, 0)))
                         from jsonb_array_elements(case when jsonb_typeof(r.data -> 'history') = 'array' then r.data -> 'history' else '[]'::jsonb end) h
                        where coalesce(h ->> 'submittedAt', '') ~ '^\d{4}-\d{2}-\d{2}T'
                          and ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date between p_sat - 5 and p_sat - 1), '[]'::jsonb),
      'thumbs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'ink', f.ink, 'kind', f.kind, 'src', f.src, 'day', f.sub_day, 'pg', f.pg)
                                           order by f.sub_at desc, coalesce(f.pg_hand, 0) desc, f.ink desc nulls last, f.id)
                           from public.sub_files f
                          where f.student_id = s.id and f.sub_day between p_sat - 5 and p_sat - 1
                            and not (f.kind = 'pdf' and exists (select 1 from public.sub_files g where g.parent_id = f.id))), '[]'::jsonb),
      'pdfs', (select count(*) from public.sub_files f where f.student_id = s.id and f.kind = 'pdf' and f.sub_day between p_sat - 5 and p_sat - 1),
      'award', public._king_last(s.id, p_sat)))
      from public.students s left join public.app_records r on r.student_id = s.id
     where not s.archived
       and (s.class_name = p_class or exists (select 1 from public.class_members m where m.student_id = s.id and m.class_name = p_class))), '[]'::jsonb));
$$;
revoke all on function public.king_report_inputs(text, date) from public, anon, authenticated;
grant execute on function public.king_report_inputs(text, date) to service_role;

/* 191 그대로 + pdf(그 주 PDF 제출) · pgs(쪽 미리보기 id 4개까지) */
create or replace function public._king_cand(x jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'sid', x ->> 'sid',
    'score', least(100, greatest(0, coalesce((x ->> 'score')::numeric, 0)))::int,
    'why', left(coalesce(x ->> 'why', ''), 160),
    'img', left(coalesce(x ->> 'img', ''), 400),
    'fid', case when coalesce(x ->> 'fid', '') ~ '^\d+$' then (x ->> 'fid')::bigint end,
    'fids', coalesce((select jsonb_agg((f #>> '{}')::bigint) from (select f from jsonb_array_elements(case when jsonb_typeof(x -> 'fids') = 'array' then x -> 'fids' else '[]'::jsonb end) f
                        where (f #>> '{}') ~ '^\d{1,18}$' limit 2) y), '[]'::jsonb),
    'pdf', coalesce(x ->> 'pdf', '') = 'true',
    'pgs', coalesce((select jsonb_agg((f #>> '{}')::bigint) from (select f from jsonb_array_elements(case when jsonb_typeof(x -> 'pgs') = 'array' then x -> 'pgs' else '[]'::jsonb end) f
                        where (f #>> '{}') ~ '^\d{1,18}$' limit 4) y), '[]'::jsonb),
    'conf', case when x ->> 'conf' in ('yes', 'shape', 'blank', 'no', 'unseen') then x ->> 'conf' else 'unseen' end,
    'on', case when coalesce(x ->> 'on', '') ~ '^\d+$' then least(5, (x ->> 'on')::int) end,
    'days', case when coalesce(x ->> 'days', '') ~ '^\d+$' then least(5, (x ->> 'days')::int) end,
    'app', case when coalesce(x ->> 'app', '') ~ '^\d+$' then least(100, (x ->> 'app')::int) end,
    'ink', case when coalesce(x ->> 'ink', '') ~ '^\d+$' then least(100, (x ->> 'ink')::int) end,
    'ai', case when coalesce(x ->> 'ai', '') ~ '^\d+$' then least(100, (x ->> 'ai')::int) end,
    'last', case when coalesce(x ->> 'last', '') ~ '^\d{4}-\d{2}-\d{2}$' then x ->> 'last' end,
    'times', least(999, greatest(0, coalesce((x ->> 'times')::int, 0))),
    'flags', coalesce((select jsonb_agg(left(f #>> '{}', 40)) from (select f from jsonb_array_elements(case when jsonb_typeof(x -> 'flags') = 'array' then x -> 'flags' else '[]'::jsonb end) f limit 5) y), '[]'::jsonb),
    'mode', case when x ->> 'mode' in ('content', 'shape', 'score', 'fail', 'blank') then x ->> 'mode' else 'score' end,
    'ext', left(regexp_replace(coalesce(x ->> 'ext', ''), '[\r\n\t]+', ' ', 'g'), 200),
    'int', case when jsonb_typeof(x -> 'int') = 'object' and length((x -> 'int')::text) <= 4000 then x -> 'int' else '{}'::jsonb end);
$$;
revoke all on function public._king_cand(jsonb) from public, anon, authenticated;

/* 191 그대로 + 쪽 그림도(원본 주소 대신 쪽 그림을 크게) */
create or replace function public.king_link_get(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l public.king_links; k public.king_weeks; c jsonb; ids bigint[];
begin
  if coalesce(p_code, '') !~ '^[A-Za-z0-9]{8}$' then return null; end if;
  select * into l from public.king_links where code = p_code;
  if not found or l.expires <= now() then return null; end if;
  select * into k from public.king_weeks where id = l.week_id;
  if not found or k.status <> 'picked' or k.picked is distinct from l.sid then return null; end if;
  select e into c from jsonb_array_elements(coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)) e where e ->> 'sid' = l.sid::text limit 1;
  ids := coalesce((select array_agg((f #>> '{}')::bigint) from jsonb_array_elements(case when jsonb_typeof(c -> 'fids') = 'array' then c -> 'fids' else '[]'::jsonb end) f
                    where (f #>> '{}') ~ '^\d{1,18}$'), '{}');
  if coalesce(array_length(ids, 1), 0) = 0 and coalesce(c ->> 'fid', '') ~ '^\d{1,18}$' then ids := array[(c ->> 'fid')::bigint]; end if;
  return jsonb_build_object(
    'kind', k.kind, 'to', k.period_to, 'expires', l.expires,
    'card_png', case when k.card_sid = k.picked then coalesce(k.card_png, '') else '' end,
    'card_jpg', case when k.card_sid = k.picked then coalesce(k.card_jpg, '') else '' end,
    'ext', coalesce(nullif(k.ext ->> k.picked::text, ''), c ->> 'ext', ''),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'scan', case when f.scan_state = 'ok' then f.scan_path else '' end,
                                                            'src', case when f.kind = 'page' then '' else f.src end, 'w', f.w, 'h', f.h)
                                         order by array_position(ids, f.id))
                          from public.sub_files f where f.id = any(ids) and f.student_id = l.sid and f.kind in ('image', 'page')), '[]'::jsonb));
end;
$$;
revoke all on function public.king_link_get(text) from public, anon, authenticated;
grant execute on function public.king_link_get(text) to service_role;

/* ---------- ⑤ 12/14 ~ 18 주(토 12/19) 지금 결과 — PDF 포함 다시 판정 전(학생 id 만 · 처음 한 번만) ---------- */
create table if not exists public.king_snap_pdf_1219 (
  class_name text not null,
  kind       text not null,
  status     text not null default '',
  top_sid    text not null default '',
  sids       jsonb not null default '[]'::jsonb,
  taken_at   timestamptz not null default now(),
  primary key (class_name, kind)
);
alter table public.king_snap_pdf_1219 enable row level security;
revoke all on public.king_snap_pdf_1219 from anon, authenticated;
insert into public.king_snap_pdf_1219 (class_name, kind, status, top_sid, sids)
select k.class_name, k.kind, k.status, coalesce(k.candidates -> 0 ->> 'sid', ''),
       coalesce((select jsonb_agg(c ->> 'sid') from jsonb_array_elements(coalesce(k.candidates, '[]'::jsonb) || coalesce(k.spares, '[]'::jsonb)) c), '[]'::jsonb)
  from public.king_weeks k
 where k.lesson_day = date '2026-12-19' and k.report
on conflict (class_name, kind) do nothing;

/* 확인 — 1 ~ 5 는 true · 6 은 숫자 */
select '1 쪽 줄 칸(parent_id · pg · pg_state)' as what,
       (select count(*) = 3 from information_schema.columns where table_schema = 'public' and table_name = 'sub_files' and column_name in ('parent_id', 'pg', 'pg_state'))::text as ok
union all select '2 쪽 종류 page 허용', (position('page' in (select pg_get_constraintdef(oid) from pg_constraint where conname = 'sub_files_kind')) > 0)::text
union all select '3 차례 · 저장 함수', (to_regprocedure('public.sub_pdf_batch(integer,date,date)') is not null and to_regprocedure('public.sub_page_put(bigint,integer,text,integer,integer,real,integer)') is not null
                                     and to_regprocedure('public.sub_pdf_done(bigint,boolean,jsonb)') is not null)::text
union all select '4 우수자 입력에 쪽 줄', (position('parent_id' in pg_get_functiondef('public.king_report_inputs(text, date)'::regprocedure)) > 0)::text
union all select '5 12/19 주 지금 결과 남김', (to_regclass('public.king_snap_pdf_1219') is not null)::text
union all select '6 12/14 ~ 18 PDF 수', (select count(*)::text from public.sub_files where kind = 'pdf' and sub_day between date '2026-12-14' and date '2026-12-18');

notify pgrst, 'reload schema';
