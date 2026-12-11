-- ============================================================
--  migration-154-yearend-skip.sql — 20261211b · 153 다음 · 여러 번 실행해도 됨 · 함수 배포 없음
--  「🏁 결산」 창 ⚙ 「보내지 않을 사람」(직원 등) — 이름 또는 앱 학생번호 목록을 설정값으로 저장
--     · 저장 자리: app_settings 'yearend' 의 skip(글 배열) · 이 파일에는 이름을 적지 않는다(공개 저장소)
--     · 처음 값은 .local/yearend-skip-seed.sql(저장소에 안 올라감)을 이 파일 다음에 한 번 실행
--     · ① 대상 찾기 때 창이 읽어 그 사람은 제외 이유 「직원 · 제외 명단」으로 뺌
-- ============================================================

/* 읽기 — 직원 */
create or replace function public.yearend_skip_get()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select value -> 'skip' into v from public.app_settings where key = 'yearend';
  return case when jsonb_typeof(v) = 'array' then v else '[]'::jsonb end;
end;
$$;
revoke all on function public.yearend_skip_get() from public, anon;
grant execute on function public.yearend_skip_get() to authenticated;

/* 저장 — 직원 · 글만 · 띄어쓰기 없앰 · 40자 · 겹침 없음 · 100개까지 · 고친 목록을 돌려줌 */
create or replace function public.yearend_skip_set(p_list jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select coalesce(jsonb_agg(s order by o), '[]'::jsonb) into v from (
    select s, min(o) o from (
      select left(regexp_replace(regexp_replace(e, '\s+', '', 'g'), '[<>"]', '', 'g'), 40) s, o
        from jsonb_array_elements_text(case when jsonb_typeof(p_list) = 'array' then p_list else '[]'::jsonb end) with ordinality a(e, o)
    ) x where s <> '' group by s order by min(o) limit 100
  ) y;
  insert into public.app_settings (key, value) values ('yearend', jsonb_build_object('skip', v))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb) || jsonb_build_object('skip', v);
  return v;
end;
$$;
revoke all on function public.yearend_skip_set(jsonb) from public, anon;
grant execute on function public.yearend_skip_set(jsonb) to authenticated;

/* ---------- 확인 — 모두 true ---------- */
select '제외 명단 함수' as what, (to_regprocedure('public.yearend_skip_get()') is not null and to_regprocedure('public.yearend_skip_set(jsonb)') is not null)::text as ok
union all select '결산 설정 있음', (exists (select 1 from public.app_settings where key = 'yearend'))::text;
