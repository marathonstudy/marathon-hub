-- ============================================================
--  migration-166-app-record-state.sql — 20261217c · 164 다음(165 없음) · 여러 번 실행해도 안전 · 함수 배포 없음
--  러닝노트 빈 기록 문구를 정확히 — 「연결 없음 / 연결됐고 아직 한 번도 안 받아 봄 / 받아 봤는데 기록 0건」
--
--  원인: hub_app_record 는 받아 둔 기록(app_records.data)이 없으면 이유와 상관없이 null
--        → 화면이 「연결 안 됨」과 「연결됐지만 아직 못 받아 옴」과 「받아 봤는데 없음」을 가르지 못함
--  받기 쪽(함수 app-sync · app_sync_due → app_sync_save)은 이미 흔적을 남긴다 — 고치지 않는다
--     앱 학생번호 학생은 차례마다 받기 시도 · 앱에 그 학생 기록이 없으면 app_records.fail_reason = 'user_notfound' · fail_at = 시각
--     (공유 코드도 없을 때 · 있으면 공유 코드로 받음) · 시간 초과 · 서버 오류는 'user_timeout' 등 · 받으면 data · fetched_at
--  1. 새 함수 hub_app_state(p_code) — 상태만(기록 내용 · 앱 학생번호 · 이유 글자는 안 돌려줌)
--       { state: 'none' }                       연결 없음(공유 코드 · 앱 학생번호 둘 다 없음 · 공유 링크 만료 · 퇴원)
--       { state: 'pending', since, tried }      연결됐고 아직 받은 기록 없음(since = 연결 시각 · tried = 마지막 받기 시도 시각 · 없으면 null)
--       { state: 'empty', at }                  받기를 시도했는데 앱에 그 학생 기록이 없음(user_notfound)
--       { state: 'ok', at }                     받아 둔 기록 있음(제출 0건인지는 화면이 기록을 보고 가름)
--     화면: pending 이 연결 후 10분 넘게 이어지면 empty 와 같게(받기가 안 돌아도 「불러오는 중」에 갇히지 않게)
--  2. hub_app_record — 기존 응답 그대로 + 기록이 있을 때 'state': 'ok' 칸만 더함(null 인 경우도 그대로 · 예전 화면이 깨지지 않게)
-- ============================================================

create or replace function public.hub_app_state(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; r public.app_records; uid bigint; share text; uat timestamptz;
begin
  select * into s from public._hub_student(p_code);
  if not found or s.archived then return jsonb_build_object('state', 'none'); end if;
  select l.app_user_id, coalesce(l.app_share_code, ''), l.app_user_at into uid, share, uat from public.student_links l where l.student_id = s.id;
  share := coalesce(nullif(share, ''), coalesce(s.app_share_code, ''));
  if share = '' and uid is null then return jsonb_build_object('state', 'none'); end if;
  select * into r from public.app_records where student_id = s.id;
  if found and r.data is not null and r.fetched_at is not null then
    return jsonb_build_object('state', 'ok', 'at', r.fetched_at);
  end if;
  if found and uid is null and r.fail_reason = 'expired' then return jsonb_build_object('state', 'none'); end if;
  if found and coalesce(r.fail_reason, '') like '%notfound' and r.fail_at is not null then
    return jsonb_build_object('state', 'empty', 'at', r.fail_at);
  end if;
  return jsonb_build_object('state', 'pending',
                            'since', coalesce(uat, case when found then r.updated_at end),
                            'tried', case when found then r.fail_at end);
end;
$$;
revoke all on function public.hub_app_state(text) from public;
grant execute on function public.hub_app_state(text) to anon, authenticated;

/* 140 판 그대로 + 'state': 'ok' 칸 */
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
  return jsonb_build_object('ok', true, 'data', r.data, 'at', r.fetched_at, 'state', 'ok',
                            'old', case when uid is not null and jsonb_typeof(r.old) = 'object' then r.old end,
                            'stale', uid is not null and public._roster_lost(s.id));
end;
$$;

/* ---------- 확인 ---------- */
select '1 상태 함수 hub_app_state' as what, (to_regprocedure('public.hub_app_state(text)') is not null)::text as ok
union all select '2 손님(anon) 부를 수 있음', has_function_privilege('anon', 'public.hub_app_state(text)', 'execute')::text
union all select '3 연결됐고 받은 기록 없는 학생 수', (select count(*) from public.student_links l join public.students s on s.id = l.student_id
                                                       left join public.app_records r on r.student_id = s.id
                                                      where not s.archived and l.app_user_id is not null and (r.data is null or r.fetched_at is null))::text
union all select '4 그중 앱에 기록 없음(user_notfound)', (select count(*) from public.student_links l join public.students s on s.id = l.student_id
                                                       join public.app_records r on r.student_id = s.id
                                                      where not s.archived and l.app_user_id is not null and r.data is null and r.fail_reason like '%notfound')::text;
