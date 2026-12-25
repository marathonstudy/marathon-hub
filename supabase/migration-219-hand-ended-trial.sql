/* ============================================================
   migration-219 — 대표 필기 기준(필기량) + 끝난 반 판정 + 체험 레포트 고침 + 사례 고르기 설정 (20261225j · 218 다음 · 다시 실행해도 안전)

   ★ 실행 순서 — ① git push → ② 함수 king-pick · pdf-cover · achieve 다시 배포(achieve 는 러닝노트 계산 복사본만 맞춤 · kakao-send 는 그대로 — 시험 발송 밤 막힘은 SQL 에서 풂) → ③ 이 SQL → ④ supabase/check-final-1225.sql
      (함수를 먼저 배포해도 됨: 219 전에는 새 칸이 없어 king-pick 은 필기량 저장만 건너뛰고(종류 저장은 그대로) · pdf-cover 는 예전처럼 고름)
      (218 을 아직 안 돌렸으면 216 → 217 → 218 → 219 차례로)

   1. 대표 필기 사진 — 근본 원인: 대표(정밀 분석 「기억에 남는 필기」 띠 · 필기 전체 날짜별 첫 장 · 장면 · 사진 카드 대표)를
      「빼곡함(어두운 점)」 · 「잉크」 순서로 골라서 인쇄 글자가 많은 쪽(답 칸 몇 글자만 쓴 인쇄 페이지 · 인쇄 해설)이 이김
      → 사진 · PDF 표지 · PDF 쪽마다 「필기량」(0 ~ 100) 을 AI(king-pick 사진 종류와 같은 한 번의 판별)가 매겨 저장 — sub_files.hand · hand_dim(흐림 · 어두움)
        기준: 밑줄 · 동그라미 · 손글씨 요약 · 메모가 넓고 많을수록 높게 · 답 칸 몇 글자 · 체크만 한 장 · 인쇄 해설 · 인쇄만 된 장은 낮게(25 미만 = 낮음)
      → 고르는 곳 모두 필기량 순서(10점 단위가 같으면 흐리거나 어두운 사진 · 초점 나간 사진은 뒤로) · 필기량 낮은 장은 대표 띠 · 장면 · 사례에서 뺌(필기 전체 목록에는 뒤쪽에 남음)
        hub_deep_photos(띠 best 를 서버가 고름 · 사진마다 hd · lo · dm) · _deep_best · _deep_scene_list · _deep_scene · hub_sub_list(대표 1 ~ 2장) · case_view(사례 사진도 지금 점수로)
      → PDF 표지 — 표지 필기량이 낮으면 다른 쪽으로 다시 그림(pdf-cover · 본 쪽은 cover_tried 에 쪽 · 점수) · 쪽 미리보기(쪽 줄)가 있으면 필기량 가장 높은 쪽 · 다 낮으면 본 쪽 중 가장 높은 쪽
      → 다시 계산 — 올해 사진 · 표지 · 쪽 모두 필기량이 빈 것부터 차례(deep_hand_due · 하루 한도 deep_photo_cfg.hand_day 기본 20,000 · 예약 deep-sort 10분마다 그대로)
        PDF 다시 그리기는 pdf-cover 예약 그대로(20초마다 한 요청 · 계산 시간 1초 · 546 없게)
      원본 사진 · PDF 는 읽기만(점수만 저장 · 고치거나 지우지 않음)
   2. 끝난 반 — 이름에 달이 없는 코치룸 반(예: 수능 파이널 마라톤 VOL.1)은 끝나는 날이 반 칸(end_on)에만 있다고 봐서, 비어 있으면 끝없이 「지금 반」
      → 반 끝나는 날 = end_on · 없으면 온라인 반 기간(online_class_period.close_d) — _cls_end 한 곳
        수강 중(_hub_enrolled → 정밀 분석 _deep_active · 러닝노트 홈 · 결산) · 동기화 지금 반(_app_cur_classes) · 화면 반 정보(_class_mode 의 반마다 end · from) 같은 기준
   3. 체험 — 「체험 결과」 알림(체험 기간이 끝난 다음 날 · 낸 과제가 1개 이상 · 같은 스위치 · 같은 밤 규칙 · 기본 꺼짐) · 템플릿 칸 sr · pr
      [시험 발송](원장 시험 번호만)은 밤에도 보냄 · 실제 학생 · 학부모 발송은 밤 22시 ~ 아침 8시 그대로 막음
      체험 레포트 필기 칸 — _trial_info 에 체험 기간 필기 사진 수 · 필기량 요약(hand)
   4. 사례 — 사본을 학생마다 하나씩 둘 수 있게(trial_case 여러 줄) · 체험 화면 「실제 사례 보기」는 설정 하나(app_settings 'trial' 의 case = 사본코드 · 빈 값이면 견본)
        SQL 한 줄: update public.app_settings set value = jsonb_set(value, '{case}', to_jsonb('사본코드40자'::text)) where key = 'trial';
        또는 코치룸 🧪 체험반 「실제 사례」에서 [체험 화면에 연결] · 학생 지정(사본 만들기)은 원장이 따로
   학생 정보 · 번호 · 키 없음 · 지우는 표 없음
   ============================================================ */

do $$ begin
  if to_regclass('public.trial_notify') is null then raise exception '218(체험 알림)을 먼저 실행해 주세요.'; end if;
end $$;

/* ============================================================ 1. 필기량 ============================================================ */
alter table public.sub_files add column if not exists hand smallint;
alter table public.sub_files add column if not exists hand_dim boolean;
alter table public.sub_files add column if not exists hand_tries smallint not null default 0;
alter table public.sub_files add column if not exists hand_at timestamptz;
alter table public.sub_files add column if not exists cover_tried jsonb;
alter table public.sub_files add column if not exists cover_want smallint;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sub_files_hand_chk') then
    alter table public.sub_files add constraint sub_files_hand_chk check (hand is null or hand between 0 and 100);
  end if;
end $$;
create index if not exists sub_files_hand_due_idx on public.sub_files (sub_day desc, id desc) where hand is null and path <> '';

insert into public.app_settings (key, value) values ('deep_photo_cfg', '{}'::jsonb) on conflict (key) do nothing;
update public.app_settings set value = value || jsonb_build_object('hand_day', 20000) where key = 'deep_photo_cfg' and not (value ? 'hand_day');

/* 낮음 = 25 미만(점수 없음은 아직 모름 — 점수 있는 장 뒤 · 낮은 장 앞) */
create or replace function public._hand_low(p smallint) returns boolean language sql immutable as $$ select coalesce(p < 25, false); $$;
create or replace function public._hand_rk(p smallint) returns integer language sql immutable as $$ select case when p is null then 1 when p < 25 then 2 else 0 end; $$;

/* 차례 — 필기량이 빈 사진(종류가 정해진 사진 · 종류는 deep_sort_due 가 같은 판별로) · PDF 표지 · PDF 쪽 · 올해 · 최근부터 · 하루 한도 */
create or replace function public.deep_hand_due(p_limit integer default 12)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb := public._deep_cfg(); used int; lim int; out jsonb; y date := make_date(extract(year from (now() at time zone 'Asia/Seoul'))::int, 1, 1);
begin
  if not coalesce((c ->> 'sort_on')::boolean, false) then return '[]'::jsonb; end if;
  used := public._deep_day_add('hand', 0);
  lim := least(greatest(coalesce(p_limit, 12), 1), 30, greatest(0, coalesce((c ->> 'hand_day')::int, 20000) - used));
  if lim <= 0 then return '[]'::jsonb; end if;
  with pick as (
    select f.id from public.sub_files f
     where f.hand is null and f.hand_tries < 3 and f.path <> '' and f.sub_day >= y
       and ((f.kind = 'image' and f.status = 'ok' and f.cls is not null)
            or (f.kind = 'pdf' and f.status = 'ok')
            or (f.kind = 'page' and f.status = 'page'))
     order by f.sub_day desc nulls last, f.id desc limit lim for update skip locked
  ), mark as (update public.sub_files f set hand_tries = f.hand_tries + 1 from pick where f.id = pick.id returning f.id, f.path)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'path', path)), '[]'::jsonb) into out from mark;
  perform public._deep_day_add('hand', jsonb_array_length(out));
  return out;
end;
$$;
revoke all on function public.deep_hand_due(integer) from public, anon, authenticated;
grant execute on function public.deep_hand_due(integer) to service_role;

/* PDF 표지 — 필기량이 낮으면 다른 쪽(본 쪽 빼고) · 쪽 줄에 더 높은 쪽이 있으면 그 쪽 · 다 낮으면 본 쪽 중 가장 높은 쪽(cover_want) */
create or replace function public._cover_hand_next(p_id bigint)
returns text language plpgsql security definer set search_path = public as $$
declare f public.sub_files; tried jsonb; bp record; bt record; n int;
begin
  select * into f from public.sub_files where id = p_id and kind = 'pdf' for update;
  if not found or f.hand is null or f.page_by is not distinct from 'staff' or coalesce(f.page, 0) < 1 then return 'keep'; end if;
  tried := coalesce(f.cover_tried, '[]'::jsonb);
  if not exists (select 1 from jsonb_array_elements(tried) e where (e ->> 'pg')::int = f.page) then
    tried := tried || jsonb_build_array(jsonb_build_object('pg', f.page, 'h', f.hand));
  end if;
  n := jsonb_array_length(tried);
  select p.pg, p.hand into bp from public.sub_files p where p.parent_id = f.id and p.kind = 'page' and p.hand is not null and p.pg >= 1 order by p.hand desc, p.pg limit 1;
  select (e ->> 'pg')::int pg, (e ->> 'h')::int h into bt from jsonb_array_elements(tried) e order by (e ->> 'h')::int desc, (e ->> 'pg')::int limit 1;
  update public.sub_files set cover_tried = tried where id = f.id;
  if bp.pg is not null and bp.hand >= 25 and bp.hand > f.hand + 10 and bp.pg <> f.page and n < 6 then
    update public.sub_files set cover_v = 1, cover_srv = '', cover_srv_tries = 0, cover_take = null, cover_facts = null, cover_next = 0, cover_want = bp.pg where id = f.id;
    return 'page';
  elsif f.hand < 25 and n < 3 then
    update public.sub_files set cover_v = 1, cover_srv = '', cover_srv_tries = 0, cover_take = null, cover_facts = null, cover_next = 0, cover_want = null where id = f.id;
    return 'next';
  elsif bt.pg is not null and bt.h > f.hand + 10 and bt.pg <> f.page and n < 6 then
    update public.sub_files set cover_v = 1, cover_srv = '', cover_srv_tries = 0, cover_take = null, cover_facts = null, cover_next = 0, cover_want = bt.pg where id = f.id;
    return 'best';
  end if;
  return 'keep';
end;
$$;
revoke all on function public._cover_hand_next(bigint) from public, anon, authenticated;

/* 결과 저장 — 182 그대로(종류는 사진만 · 빈 것만) + 필기량 · 흐림/어두움(빈 것만) · PDF 표지는 다음 쪽 판단 · 쪽 줄이면 그 PDF 판단 */
create or replace function public.deep_sort_save(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare x jsonb; n int := 0; f public.sub_files; hv int;
begin
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) limit 60 loop
    if coalesce(x ->> 'id', '') !~ '^\d{1,18}$' then continue; end if;
    select * into f from public.sub_files where id = (x ->> 'id')::bigint;
    if not found then continue; end if;
    hv := case when coalesce(x ->> 'hand', '') ~ '^\d{1,3}$' then least((x ->> 'hand')::int, 100) end;
    if f.kind = 'image' and f.cls is null and x ->> 'cls' in ('text', 'wrong', 'both', 'etc') then
      update public.sub_files set cls = x ->> 'cls', cls_at = now() where id = f.id;
      n := n + 1;
    end if;
    if hv is not null and f.hand is null then
      update public.sub_files set hand = hv, hand_dim = coalesce((x ->> 'dim')::boolean, false), hand_at = now() where id = f.id;
      if x ->> 'cls' is null or f.kind <> 'image' or f.cls is not null then n := n + 1; end if;
      if f.kind = 'pdf' then perform public._cover_hand_next(f.id);
      elsif f.kind = 'page' and f.parent_id is not null then perform public._cover_hand_next(f.parent_id);
      end if;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.deep_sort_save(jsonb) from public, anon, authenticated;
grant execute on function public.deep_sort_save(jsonb) to service_role;

/* pdf-cover 차례 — 212 그대로 + 다시 그릴 쪽(want) · 본 쪽(avoid) */
create or replace function public.sub_cover_srv_take()
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  with pick as (
    select f.id from public.sub_files f
      left join public.students s on s.id = f.student_id
      left join public.classes c on c.name = s.class_name
     where f.kind = 'pdf' and f.cover_v < 2 and f.page_by is distinct from 'staff' and f.cover_srv = '' and f.cover_srv_tries < 2
       and f.sub_day >= date '2026-01-01' and coalesce(f.src, '') <> ''
       and (f.cover_take is null or f.cover_take < now() - interval '10 minutes')
     order by f.cover_v, date_trunc('month', f.sub_day) desc nulls last,
              (s.id is not null and not coalesce(s.archived, false) and not coalesce(c.archived, false)) desc,
              f.sub_day desc nulls last, f.id desc
     limit 1
     for update of f skip locked
  ), mark as (
    update public.sub_files f set cover_take = now(), cover_srv_tries = f.cover_srv_tries + 1 from pick where f.id = pick.id
    returning f.id, f.student_id, f.src, f.page, f.page_by, f.cover_facts, f.cover_next, f.cover_want, f.cover_tried
  )
  select jsonb_build_object('id', id, 'sid', student_id, 'src', src, 'page', page, 'page_by', page_by,
                            'facts', coalesce(cover_facts, '[]'::jsonb), 'next', cover_next, 'want', cover_want,
                            'avoid', coalesce((select jsonb_agg((e ->> 'pg')::int) from jsonb_array_elements(coalesce(cover_tried, '[]'::jsonb)) e), '[]'::jsonb)) into out from mark;
  return out;
end;
$$;
revoke all on function public.sub_cover_srv_take() from public, anon, authenticated;
grant execute on function public.sub_cover_srv_take() to service_role;

/* 결과 — 212 그대로 + 새 표지는 필기량 다시 매김(hand 비움) · 다른 쪽이 없으면(nomore) 본 쪽 중 가장 높은 쪽으로 */
create or replace function public.sub_cover_srv_done(p_id bigint, p_ok boolean, p_why text default '', p_path text default null, p_w integer default null, p_h integer default null,
                                                     p_page integer default null, p_by text default null, p_skip integer default null, p_hand real default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare bt int;
begin
  if coalesce(p_ok, false) then
    if coalesce(p_by, '') not in ('hand', 'ai') or coalesce(p_path, '') !~ '^[0-9a-f-]{36}/\d{1,18}-s\.jpg$' or coalesce(p_page, 0) < 1 then return false; end if;
    update public.sub_files set status = 'ok', path = p_path, w = p_w, h = p_h, made_at = now(), page = p_page, page_by = p_by,
           cover_v = 2, cover_at = now(), cover_take = null, cover_who = 'srv', cover_srv = 'ok', cover_srv_why = '', cover_facts = null, cover_next = 0,
           cover_skip = least(greatest(coalesce(p_skip, 0), 0), 999), cover_hand = case when p_hand is null then null else least(greatest(p_hand, 0), 1) end,
           cover_want = null,
           hand = case when (select (e ->> 'h')::int from jsonb_array_elements(coalesce(cover_tried, '[]'::jsonb)) e where (e ->> 'pg')::int = p_page limit 1) is not null
                       then (select (e ->> 'h')::int from jsonb_array_elements(coalesce(cover_tried, '[]'::jsonb)) e where (e ->> 'pg')::int = p_page limit 1)::smallint end,
           hand_tries = 0, hand_at = null
     where id = p_id and kind = 'pdf' and page_by is distinct from 'staff' and cover_v < 2;
    return found;
  end if;
  if coalesce(p_why, '') = 'nomore' then
    select (e ->> 'pg')::int into bt from public.sub_files f, jsonb_array_elements(coalesce(f.cover_tried, '[]'::jsonb)) e
     where f.id = p_id order by (e ->> 'h')::int desc, (e ->> 'pg')::int limit 1;
    /* 다른 쪽이 없으면 본 쪽 중 가장 높은 쪽 · 본 쪽도 없으면 지금 표지 그대로 끝냄(브라우저 차례로 넘기지 않음) */
    update public.sub_files set cover_take = null, cover_srv_why = 'nomore', cover_want = bt, cover_srv_tries = 0,
           cover_srv = case when bt is null then 'ok' else '' end, cover_v = case when bt is null then 2 else cover_v end
     where id = p_id and kind = 'pdf' and cover_v < 2;
    return false;
  end if;
  update public.sub_files set cover_take = null, cover_srv_why = left(coalesce(p_why, ''), 20),
         cover_srv = case when coalesce(p_why, '') in ('gone', 'too_big', 'format') or cover_srv_tries >= 2 then 'fail' else cover_srv end
   where id = p_id and kind = 'pdf' and cover_v < 2;
  return false;
end;
$$;
revoke all on function public.sub_cover_srv_done(bigint, boolean, text, text, integer, integer, integer, text, integer, real) from public, anon, authenticated;
grant execute on function public.sub_cover_srv_done(bigint, boolean, text, text, integer, integer, integer, text, integer, real) to service_role;

/* 기억에 남는 필기(띠) — 달마다 지문 장악 1장 + 오답정리 1장 · 필기량 낮은 장 · 초점 나간 장 · 숨긴 장 뺌 · 필기량(10점 단위) → 흐림/어두움 뒤로 → 필기량 → 빼곡함 → 최근
   p_only — 사례 사본처럼 사진 id 를 정해 둔 경우 */
create or replace function public._deep_best(p_sid uuid, p_year integer, p_only bigint[] default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with f as (
    select f.id, f.sub_day, f.cls, f.hand, coalesce(f.hand_dim, false) dim, coalesce(f.photo_solv, false) solv, f.sub_at,
           coalesce(f.dense, f.dense_t, case when f.ink >= 0 then f.ink * 100 end) dense,       /* 사진 목록 n 과 같은 값(빼곡함 · 없으면 잉크) */
           extract(month from f.sub_day)::int m
      from public.sub_files f
     where f.student_id = p_sid and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
       and f.status = 'ok' and f.path <> '' and coalesce(f.blur, 100) >= 12 and not public._hand_low(f.hand)
       and f.cls in ('text', 'wrong', 'both')
       and (p_only is null or f.id = any(p_only))
       and not public._deep_hidden(p_sid, f.id)
  ), j as (
    select distinct on (m) m, id from f where cls in ('text', 'both')
     order by m, public._hand_rk(hand), solv, coalesce(hand, 0) / 10 desc, dim, hand desc nulls last, dense desc nulls last, sub_day desc, id desc
  ), o as (
    select distinct on (f.m) f.m, f.id from f left join j on j.m = f.m
     where f.cls in ('wrong', 'both') and f.id is distinct from j.id
     order by f.m, public._hand_rk(f.hand), f.solv, coalesce(f.hand, 0) / 10 desc, f.dim, f.hand desc nulls last, f.dense desc nulls last, f.sub_day desc, f.id desc
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'k', k) order by m, k), '[]'::jsonb)
    from (select m, id, 'j' k from j union all select m, id, 'o' from o) z;
$$;
revoke all on function public._deep_best(uuid, integer, bigint[]) from public, anon, authenticated;

/* 장면 후보 — 212 그대로 + 필기량 낮은 장 뺌 · 필기량 순서 */
create or replace function public._deep_scene_list(p_sid uuid, p_year integer, p_kind text)
returns jsonb language sql stable security definer set search_path = public as $$
  with k as (
    select (c ->> 'fid')::bigint fid, bool_or(w.status = 'picked' and w.picked = p_sid and public._king_shown(w.id)) pk,
           max(case when (c ->> 'ai') ~ '^\d+(\.\d+)?$' then (c ->> 'ai')::numeric end) ai
      from public.king_weeks w cross join lateral jsonb_array_elements(coalesce(w.candidates, '[]'::jsonb) || coalesce(w.spares, '[]'::jsonb)) c
     where w.kind = p_kind and c ->> 'sid' = p_sid::text and (c ->> 'fid') ~ '^\d{1,18}$'
       and w.lesson_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31) + 7
     group by 1
  ), sc as (
    select ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date d, max((h ->> (case when p_kind = 'wrong' then 'wa' else 'tc' end))::numeric) v
      from public.app_records a,
           jsonb_array_elements(coalesce(case when jsonb_typeof(a.data -> 'history') = 'array' then a.data -> 'history' end, '[]'::jsonb)
                                || coalesce(case when jsonb_typeof(a.old -> 'history') = 'array' then a.old -> 'history' end, '[]'::jsonb)) h
     where a.student_id = p_sid and (h ->> 'submittedAt') ~ '^\d{4}-\d{2}-\d{2}T' and (h ->> (case when p_kind = 'wrong' then 'wa' else 'tc' end)) ~ '^\d+(\.\d+)?$'
     group by 1
  ), f as (
    select distinct on (f.sub_day) f.id, f.sub_day, coalesce(k.pk, false) pk, k.ai, sc.v, coalesce(f.dense, f.dense_t) dense, f.ink, f.sub_at, coalesce(f.photo_solv, false) solv,
           f.hand, coalesce(f.hand_dim, false) dim
      from public.sub_files f left join k on k.fid = f.id left join sc on sc.d = f.sub_day
     where f.student_id = p_sid and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
       and f.status = 'ok' and f.path <> '' and f.cls in (p_kind, 'both') and coalesce(f.blur, 100) >= 12 and not public._hand_low(f.hand)
       and not public._deep_hidden(p_sid, f.id)
     order by f.sub_day, public._hand_rk(f.hand), coalesce(f.photo_solv, false), coalesce(f.hand, 0) / 10 desc, coalesce(f.hand_dim, false), f.hand desc nulls last,
              coalesce(f.dense, f.dense_t) desc nulls last, f.ink desc nulls last, coalesce(k.pk, false) desc, k.ai desc nulls last, f.sub_at desc
  )
  select coalesce(jsonb_agg(id order by public._hand_rk(hand), solv, coalesce(hand, 0) / 10 desc, dim, hand desc nulls last, dense desc nulls last, ink desc nulls last, pk desc, ai desc nulls last, v desc nulls last, sub_at desc), '[]'::jsonb)
    from (select * from f order by public._hand_rk(hand), solv, coalesce(hand, 0) / 10 desc, dim, hand desc nulls last, dense desc nulls last, ink desc nulls last, pk desc, ai desc nulls last, v desc nulls last, sub_at desc limit 12) z;
$$;
revoke all on function public._deep_scene_list(uuid, integer, text) from public, anon, authenticated;

/* 장면 한 장 — 212 그대로 + 필기량 낮은 장 뺌 · 필기량 순서 */
create or replace function public._deep_scene(p_sid uuid, p_year integer, p_kind text, p_not bigint)
returns bigint language plpgsql stable security definer set search_path = public as $$
declare a date := make_date(p_year, 1, 1); z date := make_date(p_year, 12, 31); fid bigint; d date; rec public.app_records; k text := case when p_kind = 'wrong' then 'wa' else 'tc' end;
begin
  select (c ->> 'fid')::bigint into fid
    from public.king_weeks w cross join lateral jsonb_array_elements(coalesce(w.candidates, '[]'::jsonb) || coalesce(w.spares, '[]'::jsonb)) c
   where w.kind = p_kind and c ->> 'sid' = p_sid::text and (c ->> 'fid') ~ '^\d{1,18}$' and w.lesson_day between a and z + 7
     and (c ->> 'fid')::bigint is distinct from p_not
     and exists (select 1 from public.sub_files f where f.id = (c ->> 'fid')::bigint and f.student_id = p_sid and f.status = 'ok' and f.path <> '' and not public._hand_low(f.hand))
     and not public._deep_hidden(p_sid, (c ->> 'fid')::bigint)
   order by (w.status = 'picked' and w.picked = p_sid and public._king_shown(w.id)) desc,
            case when (c ->> 'ai') ~ '^\d+(\.\d+)?$' then (c ->> 'ai')::numeric end desc nulls last, w.lesson_day desc
   limit 1;
  if fid is not null then return fid; end if;
  select * into rec from public.app_records where student_id = p_sid;
  if found and rec.data is not null then
    select q.day into d from (
      select ((h ->> 'submittedAt')::timestamptz at time zone 'Asia/Seoul')::date as day, (h ->> k)::numeric as sc, h ->> 'submittedAt' as at
        from jsonb_array_elements(case when jsonb_typeof(rec.data -> 'history') = 'array' then rec.data -> 'history' else '[]'::jsonb end
                               || case when jsonb_typeof(rec.old -> 'history') = 'array' then rec.old -> 'history' else '[]'::jsonb end) h
       where jsonb_typeof(h) = 'object' and (h ->> k) ~ '^\d+(\.\d+)?$' and (h ->> 'submittedAt') ~ '^\d{4}-\d{2}-\d{2}T'
    ) q
    where q.day between a and z
      and exists (select 1 from public.sub_files f where f.student_id = p_sid and f.sub_day = q.day and f.status = 'ok' and f.path <> '' and f.id is distinct from p_not
                     and not public._hand_low(f.hand) and not public._deep_hidden(p_sid, f.id))
    order by q.sc desc, q.at desc limit 1;
    if d is not null then
      select f.id into fid from public.sub_files f
       where f.student_id = p_sid and f.sub_day = d and f.status = 'ok' and f.path <> '' and f.id is distinct from p_not and not public._hand_low(f.hand) and not public._deep_hidden(p_sid, f.id)
       order by public._hand_rk(f.hand), coalesce(f.photo_solv, false), coalesce(f.hand, 0) / 10 desc, coalesce(f.hand_dim, false), f.hand desc nulls last, f.ink desc nulls last, f.sub_at desc limit 1;
      if fid is not null then return fid; end if;
    end if;
  end if;
  select f.id into fid from public.sub_files f
   where f.student_id = p_sid and f.sub_day between a and z and f.status = 'ok' and f.path <> '' and (f.hand is not null or f.ink is not null) and f.id is distinct from p_not
     and not public._hand_low(f.hand) and not public._deep_hidden(p_sid, f.id)
   order by public._hand_rk(f.hand), coalesce(f.photo_solv, false), coalesce(f.hand, 0) / 10 desc, coalesce(f.hand_dim, false), f.hand desc nulls last, f.ink desc nulls last, f.sub_at desc limit 1;
  return fid;
end;
$$;

/* 사진 카드 대표 1 ~ 2장(풀이 흔적) — 212 그대로 + 필기량 순서(낮은 장은 맨 뒤) */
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
      order by public._hand_rk(f.hand), coalesce(f.photo_solv, false), coalesce(f.hand, 0) / 10 desc, coalesce(f.hand_dim, false), f.hand desc nulls last, f.care desc nulls last, f.sub_at desc limit 2) x), '[]'::jsonb));
end;
$$;

/* 사진 목록 — 187 그대로 + 사진마다 hd(필기량) · lo(낮음) · dm(흐림/어두움) · 띠 best(서버가 고름) */
create or replace function public.hub_deep_photos(p_code text, p_year integer)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; st jsonb; sw jsonb;
begin
  if p_year is null or p_year < 2020 or p_year > 2100 then return null; end if;
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  st := public._deep_scene_list(s.id, p_year, 'text');
  sw := public._deep_scene_list(s.id, p_year, 'wrong');
  return jsonb_build_object('ok', true, 'year', p_year,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'day', f.sub_day, 'title', f.title, 'w', f.w, 'h', f.h)
                                        || case when f.cls is not null then jsonb_build_object('c', f.cls) else '{}'::jsonb end
                                        || case when f.blur is not null and f.blur < 12 then jsonb_build_object('b', 1) else '{}'::jsonb end
                                        || case when f.scan_state = 'ok' then jsonb_build_object('s', 1) else '{}'::jsonb end
                                        || case when coalesce(f.dense, f.dense_t) is not null then jsonb_build_object('n', round(coalesce(f.dense, f.dense_t)::numeric, 1))
                                                when f.ink is not null and f.ink >= 0 then jsonb_build_object('n', round((f.ink * 100)::numeric, 1)) else '{}'::jsonb end
                                        || case when f.hand is not null then jsonb_build_object('hd', f.hand) else '{}'::jsonb end
                                        || case when public._hand_low(f.hand) then jsonb_build_object('lo', 1) else '{}'::jsonb end
                                        || case when coalesce(f.hand_dim, false) then jsonb_build_object('dm', 1) else '{}'::jsonb end
                                        order by f.sub_at desc, f.id desc)
                         from (select f.* from public.sub_files f
                                where f.student_id = s.id and f.sub_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
                                  and f.status = 'ok' and f.path <> ''
                                  and not exists (select 1 from public.online_marks m where m.student_id = s.id and m.kind = 'photo' and m.state = 'hide' and m.ref = f.id::text)
                                order by f.sub_at desc limit 3000) f), '[]'::jsonb),
    'best', public._deep_best(s.id, p_year),
    'scene', jsonb_build_object('text', st -> 0, 'wrong', (select e.v from jsonb_array_elements(sw) e(v) where e.v <> coalesce(st -> 0, 'null'::jsonb) limit 1)),
    'scenes', jsonb_build_object('text', st, 'wrong', sw));
end;
$$;
revoke all on function public.hub_deep_photos(text, integer) from public;
grant execute on function public.hub_deep_photos(text, integer) to anon, authenticated, service_role;

/* ============================================================ 2. 끝난 반 ============================================================ */
/* 반 끝나는 날 한 곳 — 반 칸 end_on · 없으면 온라인 반 기간(online_class_period.close_d) */
create or replace function public._cls_end(p_name text, p_end_on date)
returns date language sql stable security definer set search_path = public as $$
  select coalesce(p_end_on, (select q.close_d from public.online_class_period q where q.class_name = p_name));
$$;
revoke all on function public._cls_end(text, date) from public, anon, authenticated;

/* 217 _hub_enrolled 그대로 + 코치룸 반 끝나는 날은 _cls_end */
create or replace function public._hub_enrolled(p_sid uuid, p_day date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.students st join public.classes k on k.name = st.class_name
     where st.id = p_sid and not st.archived and not coalesce(k.archived, false)
       and (public._cls_end(k.name, k.end_on) is null or public._cls_end(k.name, k.end_on) >= p_day)
       and public._cls_kind(k.name) <> 'trial'
       and (k.name !~ '\d{1,2}(-\d+)?월'
            or substring(k.name from '(\d{1,2})(?:-\d+)?월')::int in (extract(month from p_day)::int, extract(month from (p_day + interval '1 month'))::int)))
  or exists (
    select 1 from public.app_records r join public.students st on st.id = r.student_id
     where r.student_id = p_sid and not st.archived and public._app_cls_live(r.cls, p_day, array['managed']));
$$;

/* 167 _app_cur_classes 그대로 + 반 끝나는 날은 _cls_end(동기화 지금 반 — 수강 중과 같은 기준) */
create or replace function public._app_cur_classes(p_day date)
returns table (cn text, wk boolean)
language sql stable security definer set search_path = public as $$
  select k.name, a.w
    from public.classes k
    cross join lateral (select case when coalesce(k.kind, '') <> 'online' then public._app_class_active(k.name, p_day) else false end as w) a
   where not coalesce(k.archived, false)
     and (public._cls_end(k.name, k.end_on) is null or public._cls_end(k.name, k.end_on) >= p_day)
     and case when coalesce(k.kind, '') = 'online'
              then not exists (select 1 from public.online_class_final f where f.class_name = k.name)
              else a.w or public._app_class_active(k.name, p_day - 7) end;
$$;
revoke all on function public._app_cur_classes(date) from public, anon, authenticated;

/* 화면 반 정보(_class_mode · 162) — 지금 반마다 end(끝나는 날) · from(온라인 반 시작일) 더함(러닝노트 NoteStats.hubLive · 끝난 반 완주 기록) */
create or replace function public._cls_span(p_name text, p_end_on date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object('end', to_char(public._cls_end(p_name, p_end_on), 'YYYY-MM-DD'),
                                              'from', (select to_char(q.open_d, 'YYYY-MM-DD') from public.online_class_period q where q.class_name = p_name)));
$$;
revoke all on function public._cls_span(text, date) from public, anon, authenticated;
do $$
declare src text; fix text;
begin
  select pg_get_functiondef('public._class_mode(uuid)'::regprocedure) into src;
  if position('_cls_span' in src) > 0 then return; end if;
  fix := replace(src, '''line'', public._class_line(c))', '''line'', public._class_line(c)) || public._cls_span(c.name, c.end_on)');
  if fix = src then raise exception '_class_mode 의 반 목록 줄을 찾지 못했습니다'; end if;
  execute fix;
end $$;

/* ============================================================ 3. 체험 ============================================================ */
alter table public.trial_notify drop constraint if exists trial_notify_kind_check;
alter table public.trial_notify add constraint trial_notify_kind_check check (kind in ('first', 'done', 'result'));
update public.app_settings set value = jsonb_set(value, '{tpl}', coalesce(value -> 'tpl', '{}'::jsonb) || jsonb_build_object('sr', '', 'pr', '') || coalesce(value -> 'tpl', '{}'::jsonb))
 where key = 'trial' and not ((value -> 'tpl') ?& array['sr', 'pr']);

create or replace function public._trial_msg(p_kind text, p_target text, p_name text, p_link text)
returns text language sql immutable as $$
  select '[마라톤국어] ' || p_name || case when p_target = 'parent' then ' 학생의 ' else ' 학습자님의 ' end ||
         case when p_kind = 'done' then '체험 완주 레포트가 도착했습니다. 체험 기간 과제를 모두 낸 기록으로 만든 완주증과 체험 요약을 확인해 보세요.'
              when p_kind = 'result' then '체험 결과가 도착했습니다. 체험 기간에 낸 과제와 정답률, 풀이 시간, 필기 기록을 확인해 보세요.'
              else '체험 레포트가 도착했습니다. 첫 과제 기록으로 만든 진단과 풀이 기록을 확인해 보세요.' end ||
         E'\n\n▶ 체험 레포트 보기\n' || p_link;
$$;

/* 218 _trial_row 그대로 + 체험 결과 템플릿(sr · pr) */
create or replace function public._trial_row(p_id bigint, p_sid uuid, p_kind text, p_target text, p_to text, p_site text, p_test boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; code text; tpl text; link text; nm text;
begin
  select st.name, l.student_code, l.hub_code into s from public.students st left join public.student_links l on l.student_id = st.id where st.id = p_sid;
  if p_sid is null or not found then
    nm := '체험학생'; link := p_site || '/me/';
  else
    if p_target = 'student' and coalesce(s.student_code, '') = '' then
      update public.student_links set student_code = replace(gen_random_uuid()::text, '-', ''), student_issued_at = now() where student_id = p_sid and student_code is null;
      select l.student_code into code from public.student_links l where l.student_id = p_sid;
    else
      code := case when p_target = 'parent' then s.hub_code else s.student_code end;
    end if;
    if coalesce(code, '') !~ '^[A-Za-z0-9]{20,64}$' then return null; end if;
    nm := coalesce(nullif(btrim(s.name), ''), '학생');
    link := p_site || '/me/?c=' || code || '&v=trial';
  end if;
  tpl := public._trial_cfg() -> 'tpl' ->> (case when p_target = 'parent' then 'p' else 's' end || case p_kind when 'done' then 'd' when 'result' then 'r' else 'f' end);
  if coalesce(tpl, '') !~ '^[A-Za-z0-9_-]{4,80}$' then tpl := ''; end if;
  return jsonb_build_object('id', p_id, 'to', p_to, 'kind', p_kind, 'target', p_target, 'channel', case when tpl <> '' then 'kt' else 'sms' end, 'tpl', tpl,
                            'vars', jsonb_build_object('#{이름}', nm, '#{링크}', link), 'text', public._trial_msg(p_kind, p_target, nm, link));
end;
$$;
revoke all on function public._trial_row(bigint, uuid, text, text, text, text, boolean) from public, anon, authenticated;

/* 체험 결과 — 체험 기간이 끝난 다음 날(끝난 뒤 2일 안) · 낸 과제 1개 이상 · 학생 · 학부모 한 줄씩(평생 한 번) · 스위치 꺼짐이면 「꺼짐」 기록만 · 밤이면 아침 9시 */
create or replace function public._trial_result_mark(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare d date := (p_now at time zone 'Asia/Seoul')::date; r record; tr jsonb; c record; on_ boolean := coalesce((public._trial_cfg() ->> 'auto')::boolean, false);
        at timestamptz := public._trial_send_at(p_now); t text; n int := 0;
begin
  for r in select a.student_id from public.app_records a join public.students s on s.id = a.student_id
            where not s.archived and (coalesce(a.cls::text, '') ~ '체험' or coalesce((a.old -> 'classes')::text, '') ~ '체험')
              and not exists (select 1 from public.trial_notify x where x.student_id = a.student_id and x.kind = 'result' and not x.test and x.target = 'parent') loop
    tr := public._hub_trial(r.student_id, d);
    if tr is null or (tr ->> 'to')::date >= d or (tr ->> 'to')::date < d - 2 then continue; end if;
    select * into c from public._trial_count(r.student_id, tr, (tr ->> 'to')::date);
    if coalesce(c.n, 0) < 1 then continue; end if;
    foreach t in array array['student', 'parent'] loop
      insert into public.trial_notify (student_id, kind, target, status, why, send_at)
      values (r.student_id, 'result', t, case when on_ then 'wait' else 'off' end, case when on_ then '' else 'switch_off' end, at)
      on conflict (student_id, kind, target) where not test do nothing;
      if found then n := n + 1; end if;
    end loop;
  end loop;
  return n;
end;
$$;
revoke all on function public._trial_result_mark(timestamptz) from public, anon, authenticated;

/* 218 예약 그대로 + 체험 결과 줄 만들기(스위치와 상관없이 기록 · 보내기는 켜졌을 때 낮에만) */
create or replace function public.trial_notify_cron(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = public as $$
declare k timestamp := p_now at time zone 'Asia/Seoul';
begin
  begin perform public._trial_result_mark(p_now); exception when others then null; end;
  if not coalesce((public._trial_cfg() ->> 'auto')::boolean, false) then return 0; end if;
  if extract(hour from k) < 8 or extract(hour from k) >= 22 then return 0; end if;
  if not exists (select 1 from public.trial_notify where status = 'wait' and not test and send_at <= p_now) then return 0; end if;
  perform net.http_post(
    url := 'https://hfimvleiljqwortkzkrl.supabase.co/functions/v1/kakao-send',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select token from public.note_cron_secret where id = 1)),
    body := jsonb_build_object('kind', 'trial', 'action', 'auto'), timeout_milliseconds := 60000);
  return 1;
end;
$$;
revoke all on function public.trial_notify_cron(timestamptz) from public, anon, authenticated;

/* 템플릿 칸 여섯(학생 · 학부모 × 첫 제출 · 완주 · 결과) */
create or replace function public.staff_trial_notify_set(p_auto boolean, p_tpl jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t jsonb := '{}'::jsonb; k text; v text;
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if p_tpl is not null then
    foreach k in array array['sf', 'sd', 'sr', 'pf', 'pd', 'pr'] loop
      v := btrim(coalesce(p_tpl ->> k, ''));
      if v <> '' and v !~ '^[A-Za-z0-9_-]{4,80}$' then return jsonb_build_object('ok', false, 'reason', 'tpl', 'key', k); end if;
      t := t || jsonb_build_object(k, v);
    end loop;
  end if;
  update public.app_settings
     set value = value || jsonb_build_object('auto', coalesce(p_auto, false)) || case when p_tpl is not null then jsonb_build_object('tpl', t) else '{}'::jsonb end
   where key = 'trial';
  return jsonb_build_object('ok', true, 'auto', coalesce(p_auto, false));
end;
$$;
revoke all on function public.staff_trial_notify_set(boolean, jsonb) from public, anon;
grant execute on function public.staff_trial_notify_set(boolean, jsonb) to authenticated;

/* [시험 발송] — 218 그대로(원장 · 원장 시험 번호만) + 밤에도 보냄(실제 학생 · 학부모 발송의 밤 규칙은 trial_notify_due · trial_notify_cron 그대로) + 체험 결과까지 여섯 가지 */
create or replace function public.staff_trial_notify_test(p_site text, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare ph text; sid uuid; k text; t text; nid bigint; row_ jsonb; out jsonb := '[]'::jsonb;
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  select k2.phone into ph from public.kakao_test_phones k2 where k2.email = lower(coalesce(auth.jwt() ->> 'email', ''));
  ph := public._digits(ph);
  if not public._phone_ok(ph) then return jsonb_build_object('ok', false, 'reason', 'nophone'); end if;
  select (x ->> 'id')::uuid into sid from jsonb_array_elements(coalesce(public.staff_trial_list(), '[]'::jsonb)) x
   where coalesce((x ->> 'done')::int, 0) > 0 limit 1;
  foreach k in array array['first', 'done', 'result'] loop
    foreach t in array array['student', 'parent'] loop
      insert into public.trial_notify (student_id, kind, target, status, test, taken_at, tail) values (sid, k, t, 'sending', true, now(), right(ph, 4)) returning id into nid;
      row_ := coalesce(public._trial_row(nid, sid, k, t, ph, p_site, true), public._trial_row(nid, null, k, t, ph, p_site, true));
      update public.trial_notify set channel = row_ ->> 'channel' where id = nid;
      out := out || jsonb_build_array(row_);
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'rows', out);
end;
$$;
revoke all on function public.staff_trial_notify_test(text, timestamptz) from public, anon;
grant execute on function public.staff_trial_notify_test(text, timestamptz) to authenticated;

/* ============================================================ 4. 사례 — 여러 사본 · 체험 화면은 설정 하나 ============================================================ */
alter table public.trial_case drop constraint if exists trial_case_id_check;
create sequence if not exists public.trial_case_id_seq;
alter table public.trial_case alter column id set default nextval('public.trial_case_id_seq');
select setval('public.trial_case_id_seq', coalesce((select max(id) from public.trial_case), 0) + 1, false);
create unique index if not exists trial_case_student on public.trial_case (student_id);
/* 218 때 만든 사본이 있으면 지금처럼 체험 화면에 연결(설정에 case 칸이 없을 때 한 번만) */
update public.app_settings set value = value || jsonb_build_object('case', coalesce((select token from public.trial_case order by made_at desc limit 1), ''))
 where key = 'trial' and not (value ? 'case');

create or replace function public._case_cur()
returns text language sql stable security definer set search_path = public as $$
  select c.token from public.trial_case c where c.token = coalesce(public._trial_cfg() ->> 'case', '') and c.token ~ '^[a-f0-9]{40}$';
$$;
revoke all on function public._case_cur() from public, anon, authenticated;

/* 사본 만들기 — 218 그대로(원장 · 동의 체크 · 이름 가림 · 학생 메시지 뺌) · 학생마다 한 사본(다시 만들면 같은 주소) · 체험 화면 연결은 설정(비어 있을 때만 이 사본으로) */
create or replace function public.staff_case_make(p_student uuid, p_consent boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; code text; ar jsonb; d date := (now() at time zone 'Asia/Seoul')::date; y int := extract(year from (now() at time zone 'Asia/Seoul'))::int;
        snap jsonb; txt text; ids bigint[]; tok text; given text;
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if p_consent is not true then return jsonb_build_object('ok', false, 'reason', 'consent'); end if;
  select st.id, st.name, st.archived, l.hub_code into s from public.students st left join public.student_links l on l.student_id = st.id where st.id = p_student;
  if not found or s.archived then return jsonb_build_object('ok', false, 'reason', 'student'); end if;
  code := s.hub_code;
  if coalesce(code, '') !~ '^[A-Za-z0-9]{20,64}$' then return jsonb_build_object('ok', false, 'reason', 'nocode'); end if;
  ar := public.hub_app_record(code);
  if ar is null or not coalesce((ar ->> 'ok')::boolean, false) then return jsonb_build_object('ok', false, 'reason', 'nodata'); end if;
  snap := jsonb_build_object(
    'data', public._case_nomsg(ar -> 'data'),
    'old', public._case_nomsg(ar -> 'old'),
    'at', ar -> 'at',
    'fix', (select public.hub_hw_fix(code)),
    'photos', (select public.hub_deep_photos(code, y)),
    'peer', (select public.hub_deep_peer(code, y)),
    'more', (select public.hub_deep_more(code, y)));
  txt := public._case_mask(snap::text, s.name);
  given := substr(btrim(s.name), 2);
  if position(btrim(s.name) in txt) > 0 or (char_length(given) >= 2 and position(given in txt) > 0) then
    return jsonb_build_object('ok', false, 'reason', 'mask');
  end if;
  snap := txt::jsonb;
  select coalesce(array_agg(distinct (f ->> 'id')::bigint), '{}') into ids
    from jsonb_array_elements(case when jsonb_typeof(snap -> 'photos' -> 'files') = 'array' then snap -> 'photos' -> 'files' else '[]'::jsonb end) f
   where coalesce(f ->> 'id', '') ~ '^\d{1,18}$';
  tok := coalesce((select token from public.trial_case where student_id = s.id), replace(gen_random_uuid()::text, '-', '') || substr(md5(random()::text), 1, 8));
  insert into public.trial_case (token, student_id, name_mask, day, snap, ids, consent_by, made_at)
  values (tok, s.id, public._mask_name(s.name), d, snap, ids, lower(coalesce(auth.jwt() ->> 'email', '')), now())
  on conflict (student_id) do update set name_mask = excluded.name_mask, day = excluded.day, snap = excluded.snap,
                                         ids = excluded.ids, consent_by = excluded.consent_by, made_at = excluded.made_at;
  if public._case_cur() is null then
    update public.app_settings set value = value || jsonb_build_object('case', tok) where key = 'trial';
  end if;
  return jsonb_build_object('ok', true, 'k', tok, 'name', public._mask_name(s.name), 'photos', coalesce(array_length(ids, 1), 0), 'cur', public._case_cur() = tok);
end;
$$;
revoke all on function public.staff_case_make(uuid, boolean) from public, anon;
grant execute on function public.staff_case_make(uuid, boolean) to authenticated;

/* 사본 지우기 — 원장 · 코드를 주면 그 사본 · 안 주면 지금 체험 화면에 연결된 사본 · 연결된 사본이면 설정도 비움(견본) */
drop function if exists public.staff_case_clear();
create or replace function public.staff_case_clear(p_k text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k text := coalesce(nullif(p_k, ''), public._case_cur());
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  delete from public.trial_case where token = k;
  if coalesce(public._trial_cfg() ->> 'case', '') = coalesce(k, '') then
    update public.app_settings set value = value || jsonb_build_object('case', '') where key = 'trial';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.staff_case_clear(text) from public, anon;
grant execute on function public.staff_case_clear(text) to authenticated;

/* 체험 화면에 연결할 사본 고르기(설정 하나) — 원장 · 빈 값이면 연결 끊음(견본) */
create or replace function public.staff_case_pick(p_k text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._real_teacher() then return jsonb_build_object('ok', false, 'reason', 'owner'); end if;
  if coalesce(p_k, '') <> '' and not exists (select 1 from public.trial_case where token = p_k) then return jsonb_build_object('ok', false, 'reason', 'nocase'); end if;
  update public.app_settings set value = value || jsonb_build_object('case', coalesce(p_k, '')) where key = 'trial';
  return jsonb_build_object('ok', true, 'case', coalesce(p_k, ''));
end;
$$;
revoke all on function public.staff_case_pick(text) from public, anon;
grant execute on function public.staff_case_pick(text) to authenticated;

/* 사본 보기 — 218 그대로 + 사진 필기량은 지금 점수로(사진마다 hd · lo · dm · 띠 best · 장면에서 낮은 장 뺌) */
create or replace function public.case_view(p_k text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.trial_case; snap jsonb; files jsonb;
begin
  if coalesce(p_k, '') !~ '^[a-f0-9]{40}$' then return jsonb_build_object('ok', false); end if;
  select * into c from public.trial_case where token = p_k;
  if not found then return jsonb_build_object('ok', false); end if;
  snap := c.snap;
  if jsonb_typeof(snap -> 'photos' -> 'files') = 'array' then
    select coalesce(jsonb_agg((e - 'hd' - 'lo' - 'dm')
                              || case when f.hand is not null then jsonb_build_object('hd', f.hand) else '{}'::jsonb end
                              || case when public._hand_low(f.hand) then jsonb_build_object('lo', 1) else '{}'::jsonb end
                              || case when coalesce(f.hand_dim, false) then jsonb_build_object('dm', 1) else '{}'::jsonb end order by n), '[]'::jsonb)
      into files
      from jsonb_array_elements(snap -> 'photos' -> 'files') with ordinality x(e, n)
      left join public.sub_files f on f.id = case when coalesce(e ->> 'id', '') ~ '^\d{1,18}$' then (e ->> 'id')::bigint end and f.student_id = c.student_id;
    snap := jsonb_set(snap, '{photos,files}', files);
    snap := jsonb_set(snap, '{photos,best}', public._deep_best(c.student_id, coalesce((snap -> 'photos' ->> 'year')::int, extract(year from c.day)::int), c.ids));
    if jsonb_typeof(snap -> 'photos' -> 'scenes') = 'object' then
      snap := jsonb_set(snap, '{photos,scenes}', (
        select coalesce(jsonb_object_agg(k, (select coalesce(jsonb_agg(v order by n), '[]'::jsonb) from jsonb_array_elements(case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) with ordinality y(v, n)
                                             where not exists (select 1 from public.sub_files g where g.id = case when v::text ~ '^\d{1,18}$' then v::text::bigint end and public._hand_low(g.hand)))), '{}'::jsonb)
          from jsonb_each(snap -> 'photos' -> 'scenes') s(k, a)));
      snap := jsonb_set(snap, '{photos,scene}', jsonb_build_object('text', snap -> 'photos' -> 'scenes' -> 'text' -> 0,
                                                                   'wrong', (select e2.v from jsonb_array_elements(coalesce(snap -> 'photos' -> 'scenes' -> 'wrong', '[]'::jsonb)) e2(v)
                                                                              where e2.v <> coalesce(snap -> 'photos' -> 'scenes' -> 'text' -> 0, 'null'::jsonb) limit 1)));
    end if;
  end if;
  return jsonb_build_object('ok', true, 'name', c.name_mask, 'day', c.day, 'snap', snap);
end;
$$;
revoke all on function public.case_view(text) from public;
grant execute on function public.case_view(text) to anon, authenticated;

create or replace function public.case_rows(p_k text, p_ids bigint[])
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c record; code text;
begin
  if coalesce(p_k, '') !~ '^[a-f0-9]{40}$' then return null; end if;
  select * into c from public.trial_case where token = p_k;
  if not found then return null; end if;
  select hub_code into code from public.student_links where student_id = c.student_id;
  if coalesce(code, '') = '' then return null; end if;
  return public.hub_deep_rows(code, array(select x from unnest(p_ids[1:40]) x where x = any(c.ids)));
end;
$$;
revoke all on function public.case_rows(text, bigint[]) from public, anon, authenticated;
grant execute on function public.case_rows(text, bigint[]) to service_role;

/* 체험 정보 — 218 그대로 + 사례는 설정 하나(_case_cur) + 체험 기간 필기 요약(hand) */
create or replace function public._trial_info(p_sid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t jsonb; cfg jsonb := public._trial_cfg();
begin
  t := public._hub_trial(p_sid, (now() at time zone 'Asia/Seoul')::date);
  if t is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'trial', t,
    'url', case when coalesce(cfg ->> 'join_url', '') ~ '^https?://' then cfg ->> 'join_url' else 'https://jhkoreanlab.co.kr' end,
    'label', coalesce(cfg ->> 'join_label', ''), 'apply', coalesce(cfg ->> 'apply_label', ''),
    'peer', public._trial_peer(p_sid),
    'case', public._case_cur(),
    'hand', (select jsonb_build_object('n', count(*), 'scored', count(f.hand), 'hi', count(*) filter (where f.hand >= 60),
                                       'mid', count(*) filter (where f.hand between 25 and 59), 'best', max(f.hand))
               from public.sub_files f
              where f.student_id = p_sid and f.kind in ('image', 'pdf') and f.status = 'ok' and f.path <> ''
                and f.sub_day between (t ->> 'from')::date and (t ->> 'to')::date
                and not public._deep_hidden(p_sid, f.id)));
end;
$$;
revoke all on function public._trial_info(uuid) from public, anon, authenticated;

/* 코치룸 🧪 체험반 — 218 그대로 + 사본 목록 · 지금 연결된 사본 */
create or replace function public.staff_trial_notify()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare cfg jsonb := public._trial_cfg(); cur text := public._case_cur();
begin
  if not public.is_staff() then raise exception '직원만 볼 수 있습니다.'; end if;
  return jsonb_build_object('ok', true, 'owner', public._real_teacher(),
    'auto', coalesce((cfg ->> 'auto')::boolean, false),
    'tpl', coalesce(cfg -> 'tpl', '{}'::jsonb),
    'test_phone', exists (select 1 from public.kakao_test_phones k where k.email = lower(coalesce(auth.jwt() ->> 'email', '')) and public._phone_ok(k.phone)),
    'counts', (select jsonb_build_object('wait', count(*) filter (where status = 'wait'), 'sent', count(*) filter (where status = 'sent'),
                                         'fail', count(*) filter (where status = 'fail'), 'skip', count(*) filter (where status in ('skip', 'off')))
                 from public.trial_notify where not test),
    'log', coalesce((select jsonb_agg(x order by x ->> 'at' desc) from (
              select jsonb_build_object('id', n.id, 'at', coalesce(n.sent_at, n.taken_at, n.created_at), 'send_at', n.send_at, 'kind', n.kind, 'target', n.target,
                                        'status', n.status, 'why', n.why, 'test', n.test, 'channel', n.channel, 'tail', n.tail, 'error', n.error,
                                        'name', coalesce(s.name, '')) x
                from public.trial_notify n left join public.students s on s.id = n.student_id
               order by coalesce(n.sent_at, n.taken_at, n.created_at) desc limit 40) y), '[]'::jsonb),
    'case', (select jsonb_build_object('k', c.token, 'sid', c.student_id, 'name', c.name_mask, 'made_at', c.made_at, 'day', c.day) from public.trial_case c where c.token = cur),
    'cases', coalesce((select jsonb_agg(jsonb_build_object('k', c.token, 'sid', c.student_id, 'name', c.name_mask, 'made_at', c.made_at, 'day', c.day, 'cur', c.token = cur) order by c.made_at desc)
                         from public.trial_case c), '[]'::jsonb));
end;
$$;
revoke all on function public.staff_trial_notify() from public;
grant execute on function public.staff_trial_notify() to authenticated;

/* ---------- 확인 ---------- */
select 1 as no, '필기량 칸 · 차례 · 저장' as what,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'sub_files' and column_name in ('hand', 'hand_dim', 'hand_tries', 'cover_tried', 'cover_want')) = 5
       and to_regprocedure('public.deep_hand_due(integer)') is not null and to_regprocedure('public._deep_best(uuid,integer,bigint[])') is not null as ok
union all select 2, '대표 고르기 모두 필기량 순서(띠 · 장면 · 사진 카드 · 사진 목록)',
       position('_hand_rk' in pg_get_functiondef('public._deep_scene_list(uuid,integer,text)'::regprocedure)) > 0
       and position('_hand_rk' in pg_get_functiondef('public._deep_scene(uuid,integer,text,bigint)'::regprocedure)) > 0
       and position('_hand_rk' in pg_get_functiondef('public.hub_sub_list(text,date,date)'::regprocedure)) > 0
       and position('_deep_best' in pg_get_functiondef('public.hub_deep_photos(text,integer)'::regprocedure)) > 0
union all select 3, '끝난 반 — 수강 중 · 동기화 · 화면 반 정보가 같은 끝나는 날(_cls_end)',
       position('_cls_end' in pg_get_functiondef('public._hub_enrolled(uuid,date)'::regprocedure)) > 0
       and position('_cls_end' in pg_get_functiondef('public._app_cur_classes(date)'::regprocedure)) > 0
       and position('_cls_span' in pg_get_functiondef('public._class_mode(uuid)'::regprocedure)) > 0
union all select 4, '체험 결과 알림 · 템플릿 칸 여섯 · 시험 발송 밤에도 · 실제 발송 밤 규칙 그대로',
       (public._trial_cfg() -> 'tpl') ?& array['sf', 'sd', 'sr', 'pf', 'pd', 'pr']
       and position('night' in pg_get_functiondef('public.staff_trial_notify_test(text,timestamptz)'::regprocedure)) = 0
       and position('night' in pg_get_functiondef('public.trial_notify_due(text,integer,timestamptz)'::regprocedure)) > 0
       and position('_trial_result_mark' in pg_get_functiondef('public.trial_notify_cron(timestamptz)'::regprocedure)) > 0
union all select 5, '사례 — 설정 하나(case) · 여러 사본',
       public._trial_cfg() ? 'case' and to_regprocedure('public.staff_case_pick(text)') is not null
       and not exists (select 1 from pg_constraint where conname = 'trial_case_id_check');
