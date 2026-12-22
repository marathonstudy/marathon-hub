/* ============================================================
   migration-196 — 사진 미리보기 밤 가속 · 옛 기록 확인 (20261222k · 195 다음 · 다시 실행해도 안전)
   ① 미리보기 속도 설정 — app_settings 'thumb_speed' = {day_cap, night_cap, night_from, night_to}
      기본: 낮 3장 · 밤 12장(한 회차 · 1분에 2회차) · 밤 = 한국 시간 23시 ~ 07시
      바꾸려면(예): update public.app_settings set value = value || '{"night_cap":16}'::jsonb where key = 'thumb_speed';
      앱 한도 안: 함수가 한 회차 30장 · 한국 18 ~ 24시는 7장(분당 14장 · 앱 18 ~ 24시 분당 15장)을 넘기지 않음
   ② 안전장치 — 앱 응답이 느리거나(평균 2초 넘음) 실패가 늘면 함수가 그 회차부터 장수를 반으로 → thumb_slow_note
      app_settings 'thumb_slow' = {factor(0.5 · 0.25 · 0.125), until(15분), why} · 15분 동안 다음 회차도 줄인 장수 · 다시 느리면 또 반
      기록은 app_sync_runs(kind thumb_slow) · 회차마다 결과(kind thumb · 만든 수 · 평균 ms · 장수) · 기존 thumb_pause(앱 꺼짐 · 열쇠 문제 10분 쉼)는 그대로
   ③ sub_thumb_take — 오래 걸린 줄 정리도 잠긴 줄은 건너뜀(skip locked) → 코치룸 [PDF 쪽 만들고 다시 판정] · 하루 한 번 미리보기와 서로 기다리지 않음
   함수 sub-view · app-sync 다시 배포(먼저 배포해도 됨 — 196 전에는 기본값 낮 3 · 밤 12)
   ============================================================ */

/* ---------- ① 설정 ---------- */
insert into public.app_settings (key, value) values ('thumb_speed', '{"day_cap":3,"night_cap":12,"night_from":23,"night_to":7}'::jsonb)
on conflict (key) do nothing;

/* 함수가 회차마다 읽음 — 설정(빈 칸은 기본값) + 줄임 상태(15분 안이면 factor · 지나면 1) */
create or replace function public.thumb_speed_get()
returns jsonb language sql stable security definer set search_path = public as $$
  with c as (select coalesce((select value from public.app_settings where key = 'thumb_speed'), '{}'::jsonb) v),
       s as (select coalesce((select value from public.app_settings where key = 'thumb_slow'), '{}'::jsonb) v)
  select jsonb_build_object(
    'day_cap', case when (c.v ->> 'day_cap') ~ '^\d{1,2}$' then least(30, (c.v ->> 'day_cap')::int) else 3 end,
    'night_cap', case when (c.v ->> 'night_cap') ~ '^\d{1,2}$' then least(30, (c.v ->> 'night_cap')::int) else 12 end,
    'night_from', case when (c.v ->> 'night_from') ~ '^\d{1,2}$' and (c.v ->> 'night_from')::int < 24 then (c.v ->> 'night_from')::int else 23 end,
    'night_to', case when (c.v ->> 'night_to') ~ '^\d{1,2}$' and (c.v ->> 'night_to')::int < 24 then (c.v ->> 'night_to')::int else 7 end,
    'factor', case when (s.v ->> 'until') ~ '^\d{4}-' and (s.v ->> 'until')::timestamptz > now() and (s.v ->> 'factor') ~ '^[0-9.]+$'
                   then greatest(0.125, least(1, (s.v ->> 'factor')::numeric)) else 1 end)
  from c, s;
$$;
revoke all on function public.thumb_speed_get() from public, anon, authenticated;
grant execute on function public.thumb_speed_get() to service_role;

/* ---------- ② 느려짐 — 장수 반으로(15분) · 기록 ---------- */
create or replace function public.thumb_slow_note(p_sum jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f numeric := 1; s jsonb; nf numeric;
begin
  select value into s from public.app_settings where key = 'thumb_slow';
  if s is not null and (s ->> 'until') ~ '^\d{4}-' and (s ->> 'until')::timestamptz > now() and (s ->> 'factor') ~ '^[0-9.]+$' then f := (s ->> 'factor')::numeric; end if;
  nf := greatest(0.125, f * 0.5);
  insert into public.app_settings (key, value)
  values ('thumb_slow', jsonb_build_object('factor', nf, 'until', now() + interval '15 minutes', 'why', left(coalesce(p_sum ->> 'why', ''), 20), 'at', now()))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  perform public.app_sync_log('thumb_slow', coalesce(case when jsonb_typeof(p_sum) = 'object' then p_sum end, '{}'::jsonb) || jsonb_build_object('factor', nf));
  return jsonb_build_object('factor', nf);
end;
$$;
revoke all on function public.thumb_slow_note(jsonb) from public, anon, authenticated;
grant execute on function public.thumb_slow_note(jsonb) to service_role;

/* 회차 결과 기록 — 한 장이라도 꺼냈을 때만(7일 지나면 app_sync_log 가 지움) */
create or replace function public.thumb_run_note(p_sum jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(p_sum) <> 'object' or coalesce((p_sum ->> 'took')::int, 0) <= 0 then return; end if;
  perform public.app_sync_log('thumb', p_sum);
end;
$$;
revoke all on function public.thumb_run_note(jsonb) from public, anon, authenticated;
grant execute on function public.thumb_run_note(jsonb) to service_role;

/* ---------- ③ 꺼내기 — 187 그대로 + 정리도 잠긴 줄은 건너뜀(서로 기다리지 않음) ---------- */
create or replace function public.sub_thumb_take(p_limit integer default 4)
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb; pz timestamptz;
begin
  select (value ->> 'until')::timestamptz into pz from public.app_settings where key = 'thumb_pause';
  if pz is not null and pz > now() then return '[]'::jsonb; end if;
  with z as (
    select id from public.sub_files
     where status = 'wait' and tries >= 6 and coalesce(thumb_next, '-infinity'::timestamptz) <= now()
     limit 200 for update skip locked
  )
  update public.sub_files f set status = 'fail', thumb_why = case when f.thumb_why in ('', 'later', 'busy', 'off', 'unauthorized') then 'tries' else f.thumb_why end, thumb_next = null
    from z where f.id = z.id;
  with p as (
    select id from public.sub_files
     where status = 'wait' and kind = 'image' and tries < 6 and (thumb_next is null or thumb_next <= now())
     order by sub_at desc nulls last, id desc
     limit greatest(1, least(coalesce(p_limit, 4), 30)) for update skip locked
  ), m as (
    update public.sub_files f set tries = f.tries + 1, thumb_next = now() + interval '15 minutes'
      from p where f.id = p.id returning f.id, f.student_id, f.src, f.sub_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'sid', student_id, 'src', src) order by sub_at desc nulls last, id desc), '[]'::jsonb) into out from m;
  return out;
end;
$$;
revoke all on function public.sub_thumb_take(integer) from public, anon, authenticated;
grant execute on function public.sub_thumb_take(integer) to service_role;

notify pgrst, 'reload schema';

/* 확인 — 1 ~ 3 true · 4 · 5 숫자 */
select '1 속도 설정(thumb_speed)' as what, (exists (select 1 from public.app_settings where key = 'thumb_speed'))::text as v
union all select '2 속도 읽기 · 줄임 기록 함수', (to_regprocedure('public.thumb_speed_get()') is not null and to_regprocedure('public.thumb_slow_note(jsonb)') is not null)::text
union all select '3 꺼내기 정리도 잠긴 줄 건너뜀', (position('limit 200 for update skip locked' in pg_get_functiondef('public.sub_thumb_take(integer)'::regprocedure)) > 0)::text
union all select '4 미리보기 남은 사진', (select count(*) from public.sub_files where status = 'wait' and kind = 'image')::text
union all select '5 옛 기록 「month」에 멈춘 학생', (select count(*) from public.app_records r join public.students s on s.id = r.student_id where not s.archived and r.old_status = 'month' and r.old_at is null)::text;
