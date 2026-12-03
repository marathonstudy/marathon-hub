/* ============================================================
   migration-140 — 앱 반 명단의 공유 레포트 토큰(reportShareToken)을 student_links.app_share_code 로 (20261204c)
   리플릿 1번(2026-12-04 게시): GET /api/hub/classes/{id}/students 에 reportShareToken 칸 · 이미 있는 토큰만 · 없으면 null

   채우는 곳 (함수 app-sync · 코치룸)
     ① 매일 명단 맞추기(app-sync runRosterAuto) ② 코치룸에서 앱 반 명단을 볼 때(app-sync app_roster) ③ 「온라인 반 가져오기」 직후(코치룸 online.js)
   규칙
     - 앱 학생번호(app_user_id)가 같은 연결에만 · 토큰 모양이 맞을 때만(영문 · 숫자 · _ - 8~128자) · null · 빈 값은 아무것도 안 함
     - 비어 있으면 채움 · 손으로 넣은 토큰(app_share_auto = false)은 절대 덮어쓰지 않음
     - 명단에서 자동으로 채운 토큰(app_share_auto = true)만 앱 토큰이 바뀌면 새 것으로 · 종강반(최종본으로 멈춘 학생)은 한 번 채운 뒤 바꾸지 않음
     - 기록은 날짜 · 종류 · 횟수만(roster_fix_log 「share」) — 토큰 · 학생 번호는 남기지 않음
   함께 고침
     - hub_app_record(134 판) — 「공유 코드가 있으면 48시간 지난 기록은 숨김」을 앱 학생번호가 없는 학생에게만
       (앱 학생번호로 받는 학생은 토큰이 생겨도 화면이 그대로 · 멈춘 종강반 최종 기록이 이틀 뒤 사라지지 않게)
   되돌리기: git revert + 134 의 hub_app_record · roster_fix_note 정의 다시 실행(넣은 토큰은 그대로 두어도 화면은 「앱에서 자세히 보기」 버튼만 생김)
   두 번 실행해도 됨 · 지우는 문장 없음
   ============================================================ */

alter table public.student_links add column if not exists app_share_auto boolean not null default false;

/* 토큰이 바뀔 때 — 명단 채우기(이 트랜잭션에서 mh.share_fill = 1)면 자동 표시 · 그 밖(코치룸에서 손으로)이면 손 표시 */
create or replace function public._app_share_mark()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or coalesce(new.app_share_code, '') is distinct from coalesce(old.app_share_code, '') then
    new.app_share_auto := coalesce(new.app_share_code, '') <> '' and coalesce(current_setting('mh.share_fill', true), '') = '1';
  end if;
  return new;
end;
$$;
drop trigger if exists student_links_share_mark on public.student_links;
create trigger student_links_share_mark before insert or update of app_share_code on public.student_links
  for each row execute function public._app_share_mark();

/* 기록 종류에 share 더하기 (134 를 고침) */
create or replace function public.roster_fix_note(p_kind text, p_n integer default 1)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('run', 'created', 'cand', 'have', 'err_roster', 'err_save', 'skip_off', 'share') or coalesce(p_n, 0) <= 0 then return; end if;
  insert into public.roster_fix_log (day, kind, n, last_at) values ((now() at time zone 'Asia/Seoul')::date, p_kind, p_n, now())
  on conflict (day, kind) do update set n = public.roster_fix_log.n + excluded.n, last_at = now();
  delete from public.roster_fix_log where day < (now() at time zone 'Asia/Seoul')::date - 60;
end;
$$;
revoke all on function public.roster_fix_note(text, integer) from public, anon, authenticated;
grant execute on function public.roster_fix_note(text, integer) to service_role;

/* 채우기 본체 — p_rows = [{ uid, share }] (명단 그대로 · 다른 칸은 보지 않음) → 채운 수 */
create or replace function public._app_share_fill(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; uid bigint; tok text; n int := 0; k int;
begin
  perform set_config('mh.share_fill', '1', true);
  for r in select * from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) limit 500 loop
    uid := case when coalesce(r ->> 'uid', '') ~ '^\d{1,15}$' then (r ->> 'uid')::bigint end;
    tok := btrim(coalesce(r ->> 'share', ''));
    if uid is null or uid <= 0 or tok !~ '^[A-Za-z0-9_-]{8,128}$' then continue; end if;
    update public.student_links l set app_share_code = tok
     where l.app_user_id = uid
       and l.app_share_code is distinct from tok
       and (coalesce(l.app_share_code, '') = ''
            or (l.app_share_auto and not public._online_sync_frozen(l.student_id)));
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  perform set_config('mh.share_fill', '', true);
  if n > 0 then perform public.roster_fix_note('share', n); end if;
  return n;
end;
$$;
revoke all on function public._app_share_fill(jsonb) from public, anon, authenticated;

/* 함수 app-sync(서버 키) */
create or replace function public.app_roster_share_fill(p_rows jsonb)
returns integer language sql security definer set search_path = public as $$
  select public._app_share_fill(p_rows);
$$;
revoke all on function public.app_roster_share_fill(jsonb) from public, anon, authenticated;
grant execute on function public.app_roster_share_fill(jsonb) to service_role;

/* 코치룸(직원) — 「온라인 반 가져오기」 직후 · 받은 명단 그대로 */
create or replace function public.app_roster_share_fill_staff(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception '직원만 할 수 있습니다.'; end if;
  return public._app_share_fill(p_rows);
end;
$$;
revoke all on function public.app_roster_share_fill_staff(jsonb) from public, anon;
grant execute on function public.app_roster_share_fill_staff(jsonb) to authenticated;

/* 러닝노트 저장본 (134 를 고침) — 48시간 숨김은 앱 학생번호가 없는(공유 코드로만 받는) 학생에게만 */
create or replace function public.hub_app_record(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; r public.app_records; uid bigint;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return null; end if;
  select l.app_user_id into uid from public.student_links l where l.student_id = s.id;
  if coalesce(s.app_share_code, '') = '' and uid is null then return null; end if;
  select * into r from public.app_records where student_id = s.id;
  if not found then return null; end if;
  if r.fail_reason = 'expired' and uid is null then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  if r.data is null or r.fetched_at is null then return null; end if;
  if r.fetched_at < now() - interval '48 hours' and uid is null then return null; end if;
  return jsonb_build_object('ok', true, 'data', r.data, 'at', r.fetched_at,
                            'old', case when uid is not null and jsonb_typeof(r.old) = 'object' then r.old end,
                            'stale', uid is not null and public._roster_lost(s.id));
end;
$$;

/* ---------- 확인 ---------- */
select '1 칸 app_share_auto' as what, (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'student_links' and column_name = 'app_share_auto'))::text as ok
union all select '2 채우기 함수', (to_regprocedure('public.app_roster_share_fill(jsonb)') is not null and to_regprocedure('public.app_roster_share_fill_staff(jsonb)') is not null)::text
union all select '3 손 표시 트리거', (exists (select 1 from pg_trigger where tgname = 'student_links_share_mark'))::text
union all select '4 토큰 있는 연결(앱 학생번호)', (select count(*) from public.student_links where app_user_id is not null and coalesce(app_share_code, '') <> '')::text;
