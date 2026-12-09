-- ============================================================
--  migration-151-online-report-month.sql — 20261209d · 150 다음(129 ~ 132 · 146 이 먼저) · 여러 번 실행해도 됨 · 그다음 함수 kakao-send 다시 배포
--  온라인 반 「📨 레포트 알림톡 보내기」 — 월간 레포트 · 시험 발송 한 번만 · 다른 반에서 받은 학생도 「이미 보냄」
--
--  ① 기간에 「이번 달(1일 ~ 오늘)」 · 「지난달(전체)」 — 반 이름에 월이 있으면 그 달만(_mh_month · 143 의 반 이름 달 규칙)
--     · 날짜별 표시(online_student_stats.day_marks 이번 달 · prev_marks 지난달 · 주중만 · 125 · 129 · 147)로 열린 날 · 낸 날 · 빠진 날(오늘 빼고)
--     · 정시 제출 수 = 낸 날 중 앱 날짜 칸이 「정시」인 날(app_records calendar · 지난 반 기록 old 포함 · 같은 날은 지금 기록)
--     · 연속 = 요약표 streak_me(146 · 반이 바뀌어도 이어서 · 주간과 같은 값)
--  ② 월간 전용 템플릿 6개(학생 / 학부모 × 다 완주 / 조금 빠짐 / 많이 빠짐) — 설정 app_settings 'online_report' 의 mtpl { ms_full … mp_many } · m_some_max(기본 3)
--     경우: 열린 날 중 빠진 날 0 → full · 1 ~ n → some · n+1 이상 → many · 열린 날 0 → none(보내지 않음)
--     문구 원본은 _online_report_mbody 하나(.local/알림톡_월간레포트_템플릿.md 와 글자가 같아야 함) · 「이번 주」라는 말 없음
--     변수: #{이름} #{반} #{기간}(12/1~12/9) #{제출}(9일 중 8일 = 열린 날 중 낸 날) #{정시}(7일) #{연속}(5일) #{코드}(버튼 링크 · 학생 → 학생 링크 · 학부모 → 학부모 링크)
--  ③ 보낸 기록 online_report_log 에 kind(week · month) · period_end · tpl(그때 템플릿 코드) 칸
--     · 「같은 기간 이미 보냄」 — 같은 학생이면 반이 달라도(학생 id · 같은 앱 학생) 잡는다(반을 잘못 넣은 학생이 두 반에서 받을 뻔함)
--     · 시험 발송 — 오늘 · 같은 기간 · 같은 템플릿(코드)으로 시험이 접수됐으면 반이 달라도 다시 요구하지 않음(tested)
--       (예전: 반을 바꿀 때마다 경우마다 다시 시험 → 하루 한도 300건에 시험이 쌓임)
--  주간 함수(129 ~ 132 · 146)는 그대로 둔다 — 화면은 새 함수(online_report_preview2 · prepare2 · log_list2)를 부르고, 없으면 주간은 예전 함수로
--  자동 발송 없음 · 실제 발송은 kakao-send(직원이 시험 → 확인 → 발송)만
-- ============================================================

/* ---------- 1. 설정 (월간 템플릿 코드 · 「1~n일」의 n) ---------- */
insert into public.app_settings (key, value)
values ('online_report', jsonb_build_object('mtpl', jsonb_build_object('ms_full', '', 'ms_some', '', 'ms_many', '', 'mp_full', '', 'mp_some', '', 'mp_many', ''), 'm_some_max', 3))
on conflict (key) do update set value = jsonb_build_object('mtpl', jsonb_build_object('ms_full', '', 'ms_some', '', 'ms_many', '', 'mp_full', '', 'mp_some', '', 'mp_many', ''), 'm_some_max', 3)
  || coalesce(public.app_settings.value, '{}'::jsonb);

create or replace function public._online_report_mcfg()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'mtpl', jsonb_build_object(
      'ms_full', coalesce(btrim(v #>> '{mtpl,ms_full}'), ''), 'ms_some', coalesce(btrim(v #>> '{mtpl,ms_some}'), ''), 'ms_many', coalesce(btrim(v #>> '{mtpl,ms_many}'), ''),
      'mp_full', coalesce(btrim(v #>> '{mtpl,mp_full}'), ''), 'mp_some', coalesce(btrim(v #>> '{mtpl,mp_some}'), ''), 'mp_many', coalesce(btrim(v #>> '{mtpl,mp_many}'), '')),
    'm_some_max', greatest(1, least(10, coalesce(case when (v ->> 'm_some_max') ~ '^\d{1,2}$' then (v ->> 'm_some_max')::int end, 3))))
  from (select coalesce((select value from public.app_settings where key = 'online_report'), '{}'::jsonb) v) x;
$$;
revoke all on function public._online_report_mcfg() from public, anon, authenticated;

/* 월간 템플릿 코드 — 원장만 · 빈 칸 = 등록 전 */
create or replace function public.online_report_mtpl_set(p_case text, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k text := btrim(coalesce(p_case, '')); c text := btrim(coalesce(p_code, ''));
begin
  if not public._real_teacher() then raise exception '알림톡 템플릿 코드는 원장 계정만 바꿀 수 있습니다.'; end if;
  if k not in ('ms_full', 'ms_some', 'ms_many', 'mp_full', 'mp_some', 'mp_many') then raise exception '알 수 없는 템플릿 종류입니다.'; end if;
  if c <> '' and c !~ '^[A-Za-z0-9_-]{4,80}$' then raise exception '템플릿 코드는 솔라피에 보이는 영문 · 숫자 코드(예: KA01TP…)를 그대로 넣어 주세요.'; end if;
  insert into public.app_settings (key, value) values ('online_report', jsonb_build_object('mtpl', jsonb_build_object(k, c)))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb)
    || jsonb_build_object('mtpl', coalesce(public.app_settings.value -> 'mtpl', '{}'::jsonb) || jsonb_build_object(k, c));
  return jsonb_build_object('ok', true, 'case', k, 'set', c <> '');
end;
$$;
revoke all on function public.online_report_mtpl_set(text, text) from public, anon;
grant execute on function public.online_report_mtpl_set(text, text) to authenticated;

/* 월간 「1 ~ n일 빠짐」의 n — 원장만 (1 ~ 10 · 기본 3 → 1~3일 / 4일 이상) */
create or replace function public.online_report_msome_set(p_n integer)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._real_teacher() then raise exception '이 기준은 원장 계정만 바꿀 수 있습니다.'; end if;
  if p_n is null or p_n < 1 or p_n > 10 then raise exception '1 ~ 10 사이로 넣어 주세요.'; end if;
  insert into public.app_settings (key, value) values ('online_report', jsonb_build_object('m_some_max', p_n))
  on conflict (key) do update set value = coalesce(public.app_settings.value, '{}'::jsonb) || jsonb_build_object('m_some_max', p_n);
  return jsonb_build_object('ok', true, 'm_some_max', p_n);
end;
$$;
revoke all on function public.online_report_msome_set(integer) from public, anon;
grant execute on function public.online_report_msome_set(integer) to authenticated;

/* ---------- 2. 월간 문구 (하나뿐인 원본 · 미리보기 · 대체 문자) ---------- */
create or replace function public._online_report_mbody(p_key text)
returns text language sql immutable as $$
  select case p_key
    when 'ms_full' then E'[마라톤스터디] #{이름} 학생, 월간 레포트예요\n\n매일 꾸준히 해 나가는 건 쉽지 않은 일이에요.\n#{기간} #{제출}, 하루도 빠짐없이 해 왔어요.\n정시 제출 #{정시} · 지금 #{연속} 연속이에요. 정말 대단해요!\n\n#{반} 기록은 아래 [레포트 보기]에서 볼 수 있어요.'
    when 'ms_some' then E'[마라톤스터디] #{이름} 학생, 월간 레포트예요\n\n#{기간} #{제출}을 했어요. 정시 제출은 #{정시}이에요.\n매일 꾸준히 해 나가는 건 쉽지 않은 일이에요.\n앞으로도 한 걸음씩 이어 가 봐요. 선생님이 응원할게요.\n\n#{반} 기록은 아래 [레포트 보기]에서 볼 수 있어요.'
    when 'ms_many' then E'[마라톤스터디] #{이름} 학생, 월간 레포트예요\n\n#{기간} #{제출}을 했어요.\n매일 꾸준히 해 나가는 건 쉽지 않은 일이에요.\n그 길에 도전하고 있다는 것 자체가 이미 대단한 거예요.\n오늘 하루부터 다시 이어 가 봐요. 선생님이 응원할게요.\n\n#{반} 기록은 아래 [레포트 보기]에서 볼 수 있어요.'
    when 'mp_full' then E'[마라톤스터디] #{이름} 학생 학부모님, 월간 레포트 안내드립니다\n\n매일 꾸준히 해 나가는 것은 쉽지 않은 일인데,\n#{이름} 학생은 #{기간} #{제출}, 하루도 빠짐없이 해냈습니다.\n정시 제출 #{정시} · 지금 #{연속} 연속으로 이어 가는 중입니다.\n많이 칭찬해 주세요.\n\n#{반} 기록은 아래 [레포트 보기]에서 보실 수 있습니다.'
    when 'mp_some' then E'[마라톤스터디] #{이름} 학생 학부모님, 월간 레포트 안내드립니다\n\n#{이름} 학생은 #{기간} #{제출}을 했고, 정시 제출은 #{정시}입니다.\n매일 꾸준히 해 나가는 것은 쉽지 않은 일입니다.\n앞으로도 한 걸음씩 이어 갈 수 있도록 한마디 응원해 주시면 큰 힘이 됩니다.\n\n#{반} 기록은 아래 [레포트 보기]에서 보실 수 있습니다.'
    when 'mp_many' then E'[마라톤스터디] #{이름} 학생 학부모님, 월간 레포트 안내드립니다\n\n#{이름} 학생은 #{기간} #{제출}을 했습니다.\n매일 꾸준히 해 나가는 것은 쉽지 않은 과정입니다.\n그 과정에 도전하고 있다는 것 자체로 충분히 의미 있는 일입니다.\n다시 이어 갈 수 있도록 한마디 응원해 주시면 큰 힘이 됩니다.\n\n#{반} 기록은 아래 [레포트 보기]에서 보실 수 있습니다.'
    else '' end;
$$;

/* 경우별로 알림톡에 넘길 변수 (본문 변수 + 버튼 #{코드} — 템플릿에 있는 것만) */
create or replace function public._online_report_mvars(p_key text)
returns text[] language sql immutable as $$
  select case when p_key in ('ms_full', 'mp_full') then array['#{이름}', '#{반}', '#{기간}', '#{제출}', '#{정시}', '#{연속}', '#{코드}']
              when p_key in ('ms_some', 'mp_some') then array['#{이름}', '#{반}', '#{기간}', '#{제출}', '#{정시}', '#{코드}']
              when p_key in ('ms_many', 'mp_many') then array['#{이름}', '#{반}', '#{기간}', '#{제출}', '#{코드}']
              else '{}'::text[] end;
$$;

/* 채운 글 (대체 문자는 링크를 본문 끝에) */
create or replace function public._online_report_mfill(p_key text, p_name text, p_class text, p_period text, p_submit text, p_ontime text, p_streak text, p_link text, p_sms boolean)
returns text language sql immutable as $$
  select left(replace(replace(replace(replace(replace(replace(
           case when p_sms then replace(public._online_report_mbody(p_key), '아래 [레포트 보기]에서', '아래 링크에서') || E'\n' || coalesce(p_link, '')
                else public._online_report_mbody(p_key) end,
           '#{이름}', coalesce(p_name, '')), '#{반}', coalesce(p_class, '')), '#{기간}', coalesce(p_period, '')), '#{제출}', coalesce(p_submit, '')),
           '#{정시}', coalesce(p_ontime, '')), '#{연속}', coalesce(p_streak, '')), 2000);
$$;

/* ---------- 3. 기간 · 한 학생 셈 ---------- */
/* 기간 — 고른 달의 1일 ~ 말일(오늘까지) · 이번 달 · 지난달만(날짜별 표시가 두 달치) · 반 이름에 월이 있으면 그 달만 */
create or replace function public._online_report_mspan(p_class text, p_start date)
returns date[] language plpgsql stable security definer set search_path = public as $$
declare t date := (now() at time zone 'Asia/Seoul')::date; f date; m int;
begin
  if p_start is null then raise exception '기간을 골라 주세요.'; end if;
  f := date_trunc('month', p_start)::date;
  if f not in (date_trunc('month', t)::date, (date_trunc('month', t) - interval '1 month')::date) then raise exception '월간 레포트는 이번 달이나 지난달만 고를 수 있습니다.'; end if;
  m := public._mh_month(p_class);
  if m is not null and extract(month from f)::int <> m then raise exception '이 반은 이름이 %월 반이라 %월 기간만 보낼 수 있습니다.', m, m; end if;
  return array[f, least((f + interval '1 month - 1 day')::date, t)];
end;
$$;
revoke all on function public._online_report_mspan(text, date) from public, anon, authenticated;

/* 학생 한 명 · 기간 — open 열린 날 · done 낸 날 · miss 빠진 날(오늘 빼고) · on 정시 · unk 모르는 날(주중) · run 연속(146 streak_me) */
create or replace function public._online_month(p_sid uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  x record; t date := (now() at time zone 'Asia/Seoul')::date; e date := least(p_to, (now() at time zone 'Asia/Seoul')::date);
  d date; ch text; mk text; cal jsonb; o int := 0; dn int := 0; ms int := 0; uk int := 0; onn int := 0;
begin
  select ym, day_marks, prev_ym, prev_marks, streak_me into x from public.online_student_stats where student_id = p_sid;
  if not found then
    select count(*)::int into uk from generate_series(p_from, e, interval '1 day') g where extract(isodow from g) not in (6, 7);
    return jsonb_build_object('open', 0, 'done', 0, 'miss', 0, 'on', 0, 'unk', uk, 'run', 0, 'none', true);
  end if;
  select coalesce(jsonb_object_agg(z.k, z.st), '{}'::jsonb) into cal from (
    select distinct on (q.v ->> 'date') q.v ->> 'date' as k, coalesce(q.v ->> 'status', '') as st
      from (select 2 as src, c.v from public.app_records r, jsonb_array_elements(case when jsonb_typeof(r.data -> 'calendar') = 'array' then r.data -> 'calendar' else '[]'::jsonb end) c(v) where r.student_id = p_sid
            union all
            select 1, c.v from public.app_records r, jsonb_array_elements(case when jsonb_typeof(r.old -> 'calendar') = 'array' then r.old -> 'calendar' else '[]'::jsonb end) c(v) where r.student_id = p_sid) q
     where jsonb_typeof(q.v) = 'object' and coalesce(q.v ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
     order by q.v ->> 'date', q.src desc) z;
  d := p_from;
  while d <= e loop
    mk := case to_char(d, 'YYYY-MM') when x.ym then x.day_marks when x.prev_ym then x.prev_marks end;
    ch := case when mk is null then null else nullif(substr(mk, extract(day from d)::int, 1), '') end;
    if ch is null then
      if extract(isodow from d) not in (6, 7) then uk := uk + 1; end if;
    elsif ch = 'o' then
      o := o + 1; dn := dn + 1;
      if cal ->> to_char(d, 'YYYY-MM-DD') = 'onTime' then onn := onn + 1; end if;
    elsif ch = 'x' and d < t then o := o + 1; ms := ms + 1;
    end if;
    d := d + 1;
  end loop;
  return jsonb_build_object('open', o, 'done', dn, 'miss', ms, 'on', onn, 'unk', uk, 'run', coalesce(x.streak_me, 0), 'none', o = 0);
end;
$$;
revoke all on function public._online_month(uuid, date, date) from public, anon, authenticated;

/* ---------- 4. 보낸 기록 — 주간 · 월간 · 그때 템플릿 코드 ---------- */
alter table public.online_report_log add column if not exists kind text not null default 'week';
alter table public.online_report_log add column if not exists period_end date;
alter table public.online_report_log add column if not exists tpl text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'online_report_log_kind') then
    alter table public.online_report_log add constraint online_report_log_kind check (kind in ('week', 'month'));
  end if;
end $$;
create index if not exists online_report_log_kind_start on public.online_report_log (kind, week_start, target) where not test;

/* 같은 학생인가 — 학생 id 가 같거나 같은 앱 학생(코치룸에 두 줄로 들어간 학생) */
create or replace function public._online_report_same(p_sid uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select p_sid
  union
  select l2.student_id from public.student_links l join public.student_links l2 on l2.app_user_id = l.app_user_id
   where l.student_id = p_sid and l.app_user_id is not null;
$$;
revoke all on function public._online_report_same(uuid) from public, anon, authenticated;

/* 그 기간에 이미 보낸 기록(시험 아님 · 실패 아님) — 반이 달라도 · 가장 최근 */
create or replace function public._online_report_sent(p_sid uuid, p_kind text, p_start date, p_target text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('at', g.created_at, 'status', g.status, 'case', g.rcase, 'cls', g.class_name)
    from public.online_report_log g
   where g.kind = p_kind and g.week_start = p_start and not g.test and g.target = p_target and g.status <> 'fail'
     and g.student_id in (select public._online_report_same(p_sid))
   order by g.created_at desc limit 1;
$$;
revoke all on function public._online_report_sent(uuid, text, date, text) from public, anon, authenticated;

/* 오늘 시험이 접수된 템플릿 — 같은 기간 · 같은 템플릿 코드면 반이 달라도 다시 요구하지 않음 · [키] */
create or replace function public._online_report_tested(p_kind text, p_start date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(distinct q.k), '[]'::jsonb) from (
    select (case when g.kind = 'month' then 'm' else '' end) || left(g.target, 1) || '_' || g.rcase as k, g.tpl
      from public.online_report_log g
     where g.test and g.status = 'ok' and g.kind = p_kind and g.week_start = p_start and g.tpl <> ''
       and (g.created_at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date) q
   where q.tpl = case when p_kind = 'month' then public._online_report_mcfg() #>> array['mtpl', q.k] else public._online_report_cfg() #>> array['tpl', q.k] end;
$$;
revoke all on function public._online_report_tested(text, date) from public, anon, authenticated;

/* ---------- 5. 미리보기 (직원) — p_kind week(월요일 주) · month(달) ---------- */
create or replace function public.online_report_preview2(p_class text, p_kind text, p_start date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  kd text := case when p_kind = 'month' then 'month' else 'week' end;
  c jsonb := public._online_report_cfg(); mc jsonb := public._online_report_mcfg(); own boolean := public._real_teacher();
  t date := (now() at time zone 'Asia/Seoul')::date;
  st date; en date; sp date[]; sm int; rows jsonb; keys text[]; tplset jsonb; tpl jsonb; bodies jsonb; vars jsonb;
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  if coalesce(btrim(p_class), '') = '' then raise exception '반을 골라 주세요.'; end if;
  if kd = 'month' then
    sp := public._online_report_mspan(p_class, coalesce(p_start, t)); st := sp[1]; en := sp[2]; sm := (mc ->> 'm_some_max')::int;
  else
    st := date_trunc('week', coalesce(p_start, t))::date; en := st + 6; sm := (c ->> 'some_max')::int;
  end if;
  perform public._online_stats_fresh(p_class);
  select coalesce(jsonb_agg(z order by z ->> 'name'), '[]'::jsonb) into rows from (
    select jsonb_build_object(
      'id', s.id, 'name', btrim(coalesce(s.name, '')),
      'sp', case when public._phone_ok(s.student_phone) then public._phone_mask(s.student_phone) else '' end,
      'pp', (select coalesce(jsonb_agg(public._phone_mask(p)), '[]'::jsonb) from
               (select distinct on (regexp_replace(q, '\D', '', 'g')) q as p from unnest(array[s.parent_phone, s.parent_phone2]) q where public._phone_ok(q)) pq),
      'same', public._phone_ok(s.student_phone) and regexp_replace(s.student_phone, '\D', '', 'g') in (regexp_replace(coalesce(s.parent_phone, ''), '\D', '', 'g'), regexp_replace(coalesce(s.parent_phone2, ''), '\D', '', 'g')),
      'slink', coalesce(l.student_code, '') <> '', 'plink', coalesce(l.hub_code, '') <> '',
      'w', w, 'auto', public._online_report_case(w, sm),
      'sent', jsonb_build_object('student', public._online_report_sent(s.id, kd, st, 'student'), 'parent', public._online_report_sent(s.id, kd, st, 'parent'))) z
      from public._online_roster(p_class) r(id)
      join public.students s on s.id = r.id
      left join public.student_links l on l.student_id = s.id
      cross join lateral (select case when kd = 'month' then public._online_month(s.id, st, en) else public._online_week(s.id, st) end w) ww) q;
  keys := case when kd = 'month' then array['ms_full', 'ms_some', 'ms_many', 'mp_full', 'mp_some', 'mp_many'] else array['s_full', 's_some', 's_many', 'p_full', 'p_some', 'p_many'] end;
  select jsonb_object_agg(k, case when kd = 'month' then public._online_report_mbody(k) else public._online_report_body(k) end),
         jsonb_object_agg(k, to_jsonb(case when kd = 'month' then public._online_report_mvars(k) else public._online_report_vars(k) end))
    into bodies, vars from unnest(keys) k;
  /* 템플릿 등록 여부 · 코드(원장만) — 주간 6 + 월간 6 (⚙ 템플릿 코드 화면은 둘 다) */
  select jsonb_object_agg(k, v <> ''), jsonb_object_agg(k, v) into tplset, tpl from (
    select k, coalesce(c #>> array['tpl', k], '') v from unnest(array['s_full', 's_some', 's_many', 'p_full', 'p_some', 'p_many']) k
    union all select k, coalesce(mc #>> array['mtpl', k], '') from unnest(array['ms_full', 'ms_some', 'ms_many', 'mp_full', 'mp_some', 'mp_many']) k) q;
  return jsonb_build_object('ok', true, 'class', p_class, 'kind', kd, 'week', st, 'from', st, 'to', en, 'today', t,
    'cfg', jsonb_build_object(
      'some_max', (c ->> 'some_max')::int, 'm_some_max', (mc ->> 'm_some_max')::int, 'owner', own,
      'tplSet', tplset, 'tpl', case when own then tpl else '{}'::jsonb end,
      'bodies', bodies, 'vars', vars, 'tested', public._online_report_tested(kd, st),
      'testPhone', coalesce((select public._phone_mask(phone) from public.kakao_test_phones where email = me), ''),
      'smsFallback', coalesce((public._kakao_cfg() ->> 'smsFallback')::boolean, false),
      'dailyMax', (public._kakao_cfg() ->> 'dailyMax')::int,
      'todayCount', public._kakao_today_count() + public._online_report_today()),
    'rows', rows);
end;
$$;
revoke all on function public.online_report_preview2(text, text, date) from public, anon;
grant execute on function public.online_report_preview2(text, text, date) to authenticated;

/* ---------- 6. 보낼 줄 (kakao-send 가 부른다 · 직원) — 주간 · 월간
   p_items [{ id, case }] · p_test → 내 시험 번호로 경우마다 한 통(그 경우 첫 학생 내용)
   건너뜀: noname · nocase · notpl · nophone · same · nolink · already(같은 기간 이미 보냄 · 다른 반 포함) · notroster ---------- */
create or replace function public.online_report_prepare2(p_class text, p_kind text, p_start date, p_target text, p_items jsonb, p_test boolean default false, p_resend boolean default false, p_site text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
  kd text := case when p_kind = 'month' then 'month' else 'week' end;
  c jsonb := public._online_report_cfg(); mc jsonb := public._online_report_mcfg(); kc jsonb := public._kakao_cfg();
  tg text := case when p_target = 'parent' then 'parent' else 'student' end;
  site text := coalesce(nullif(btrim(p_site), ''), 'https://marathonstudy.github.io/marathon-hub');
  st date; en date; sp date[]; period text := '';
  it jsonb; s record; w jsonb; cs text; key text; tpl text; link text; code text; ph text; phs text[];
  rows jsonb := '[]'::jsonb; skipped jsonb := '[]'::jsonb; done_case text[] := '{}';
  tphone text; b uuid := gen_random_uuid(); vars jsonb; v text; submit text; ontime text; streak text; n int := 0; vs text[];
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 할 수 있습니다.'; end if;
  if p_start is null then raise exception '기간을 골라 주세요.'; end if;
  if coalesce(btrim(p_class), '') = '' then raise exception '반을 골라 주세요.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then return jsonb_build_object('ok', false, 'reason', 'empty', 'message', '보낼 학생을 골라 주세요.'); end if;
  if jsonb_array_length(p_items) > 100 then return jsonb_build_object('ok', false, 'reason', 'max', 'message', '한 번에 100명까지 보낼 수 있습니다.'); end if;
  if site !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._/-]*)?$' then site := 'https://marathonstudy.github.io/marathon-hub'; end if;
  if kd = 'month' then
    begin sp := public._online_report_mspan(p_class, p_start);
    exception when others then return jsonb_build_object('ok', false, 'reason', 'period', 'message', sqlerrm); end;
    st := sp[1]; en := sp[2]; period := to_char(st, 'FMMM/FMDD') || '~' || to_char(en, 'FMMM/FMDD');
  else
    st := date_trunc('week', p_start)::date; en := st + 6;
  end if;
  if p_test then
    select phone into tphone from public.kakao_test_phones where email = me;
    if tphone is null or not public._phone_ok(tphone) then
      return jsonb_build_object('ok', false, 'reason', 'notest', 'message', '먼저 「문자 발송 → 연결 상태」에서 내 시험 번호를 넣어 주세요.');
    end if;
    tphone := regexp_replace(tphone, '\D', '', 'g');
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it ->> 'id', '') !~ '^[0-9a-f-]{36}$' then continue; end if;
    select st2.id, btrim(coalesce(st2.name, '')) as name, st2.student_phone, st2.parent_phone, st2.parent_phone2,
           coalesce(l.student_code, '') as scode, coalesce(l.hub_code, '') as pcode
      into s from public.students st2 left join public.student_links l on l.student_id = st2.id
     where st2.id = (it ->> 'id')::uuid and not st2.archived;
    if not found then continue; end if;
    if not exists (select 1 from public._online_roster(p_class) r(id) where r.id = s.id) then
      skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'notroster'); continue;
    end if;
    cs := coalesce(it ->> 'case', '');
    if cs not in ('full', 'some', 'many') then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nocase'); continue; end if;
    if s.name = '' then skipped := skipped || jsonb_build_object('id', s.id, 'name', '', 'reason', 'noname'); continue; end if;
    key := case when kd = 'month' then 'm' else '' end || left(tg, 1) || '_' || cs;
    tpl := case when kd = 'month' then mc #>> array['mtpl', key] else c #>> array['tpl', key] end;
    if coalesce(tpl, '') = '' then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'notpl', 'case', cs); continue; end if;
    code := case when tg = 'student' then s.scode else s.pcode end;
    if code = '' then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nolink'); continue; end if;
    if tg = 'student' then
      if not public._phone_ok(s.student_phone) then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nophone'); continue; end if;
      if regexp_replace(s.student_phone, '\D', '', 'g') in (regexp_replace(coalesce(s.parent_phone, ''), '\D', '', 'g'), regexp_replace(coalesce(s.parent_phone2, ''), '\D', '', 'g')) then
        skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'same'); continue;
      end if;
      phs := array[regexp_replace(s.student_phone, '\D', '', 'g')];
    else
      phs := array(select distinct regexp_replace(q, '\D', '', 'g') from unnest(array[s.parent_phone, s.parent_phone2]) q where public._phone_ok(q));
      if cardinality(phs) = 0 then skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'nophone'); continue; end if;
    end if;
    if not p_test and not coalesce(p_resend, false) and public._online_report_sent(s.id, kd, st, tg) is not null then
      skipped := skipped || jsonb_build_object('id', s.id, 'name', s.name, 'reason', 'already', 'cls', public._online_report_sent(s.id, kd, st, tg) ->> 'cls'); continue;
    end if;
    if p_test then
      if cs = any(done_case) then continue; end if;      /* 시험 — 경우마다 한 통 */
      done_case := done_case || cs; phs := array[tphone];
    end if;
    w := case when kd = 'month' then public._online_month(s.id, st, en) else public._online_week(s.id, st) end;
    submit := (w ->> 'open') || '일 중 ' || (w ->> 'done') || '일';
    ontime := coalesce(w ->> 'on', '0') || '일';
    streak := greatest(1, coalesce((w ->> 'run')::int, 0))::text || '일';
    link := site || '/me/#' || code;                     /* 대체 문자 본문 끝 · 알림톡 버튼은 /me/?c=#{코드} */
    vars := '{}'::jsonb;
    vs := case when kd = 'month' then public._online_report_mvars(key) else public._online_report_vars(key) end;
    foreach v in array vs loop
      vars := vars || jsonb_build_object(v, case v when '#{이름}' then s.name when '#{반}' then p_class when '#{기간}' then period when '#{제출}' then submit
                                                   when '#{정시}' then ontime when '#{연속}' then streak when '#{코드}' then code when '#{링크}' then link end);
    end loop;
    foreach ph in array phs loop
      n := n + 1;
      rows := rows || jsonb_build_object('student_id', s.id, 'name', s.name, 'to', ph, 'tpl', tpl, 'case', cs, 'key', key, 'vars', vars, 'link', link,
                'alt', case when kd = 'month' then public._online_report_mfill(key, s.name, p_class, period, submit, ontime, streak, link, true)
                            else public._online_report_fill(key, s.name, p_class, submit, streak, link, true) end);
    end loop;
  end loop;

  if n = 0 then return jsonb_build_object('ok', true, 'rows', '[]'::jsonb, 'skipped', skipped, 'test', p_test); end if;
  if public._kakao_today_count() + public._online_report_today() + n > (kc ->> 'dailyMax')::int then
    return jsonb_build_object('ok', false, 'reason', 'daily', 'skipped', skipped,
      'message', '오늘 보낼 수 있는 건수를 넘습니다 (오늘 ' || (public._kakao_today_count() + public._online_report_today()) || '건 · 이번 ' || n || '건 · 하루 ' || (kc ->> 'dailyMax') || '건).');
  end if;
  select coalesce(jsonb_agg(r || jsonb_build_object('log_id', gen_random_uuid())), '[]'::jsonb) into rows from jsonb_array_elements(rows) r;
  insert into public.online_report_log (id, batch_id, week_start, class_name, student_id, target, rcase, test, phone_last4, created_by, kind, period_end, tpl)
  select (r ->> 'log_id')::uuid, b, st, p_class, (r ->> 'student_id')::uuid, tg, r ->> 'case', coalesce(p_test, false), right(r ->> 'to', 4), me, kd, en, r ->> 'tpl'
    from jsonb_array_elements(rows) r;
  return jsonb_build_object('ok', true, 'rows', rows, 'skipped', skipped, 'test', p_test, 'batch', b, 'kind', kd, 'from', st, 'to', en,
    'smsFallback', coalesce((kc ->> 'smsFallback')::boolean, false));
end;
$$;
revoke all on function public.online_report_prepare2(text, text, date, text, jsonb, boolean, boolean, text) from public, anon;
grant execute on function public.online_report_prepare2(text, text, date, text, jsonb, boolean, boolean, text) to authenticated;

/* 보낸 기록 — 묶음마다 · 주간 / 월간 · 기간 끝 (번호 · 이름 없음) */
create or replace function public.online_report_log_list2(p_class text default null, p_limit integer default 50)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce((
    select jsonb_agg(z order by z ->> 'at' desc) from (
      select jsonb_build_object('batch', g.batch_id, 'at', min(g.created_at), 'by', min(g.created_by), 'class', min(g.class_name), 'week', min(g.week_start),
               'kind', min(g.kind), 'end', min(g.period_end),
               'target', min(g.target), 'test', bool_or(g.test), 'people', count(distinct g.student_id), 'msgs', count(*),
               'full', count(*) filter (where g.rcase = 'full'), 'some', count(*) filter (where g.rcase = 'some'), 'many', count(*) filter (where g.rcase = 'many'),
               'ok', count(*) filter (where g.status = 'ok' and not exists (select 1 from public.kakao_alt a where a.log_id = g.id and a.state = 'resent')),
               'alt', count(*) filter (where exists (select 1 from public.kakao_alt a where a.log_id = g.id and a.state = 'resent')),
               'fail', count(*) filter (where g.status = 'fail'), 'wait', count(*) filter (where g.status = 'wait')) z
        from public.online_report_log g
       where p_class is null or g.class_name = p_class
       group by g.batch_id
       order by min(g.created_at) desc
       limit greatest(1, least(coalesce(p_limit, 50), 200))) q), '[]'::jsonb) end;
$$;
revoke all on function public.online_report_log_list2(text, integer) from public, anon;
grant execute on function public.online_report_log_list2(text, integer) to authenticated;

-- ============================================================
--  확인 — 모두 true
-- ============================================================
select '129 · 146 이 먼저 있음(online_report_log · streak_me)' as what,
       (to_regclass('public.online_report_log') is not null and exists (select 1 from information_schema.columns where table_name = 'online_student_stats' and column_name = 'streak_me'))::text as ok
union all select '월간 설정(mtpl 6칸 · 기준 기본 3)', ((select count(*) from jsonb_object_keys(public._online_report_mcfg() -> 'mtpl')) = 6 and (public._online_report_mcfg() ->> 'm_some_max')::int between 1 and 10)::text
union all select '주간 설정 그대로(tpl 6칸)', ((select count(*) from jsonb_object_keys(public._online_report_cfg() -> 'tpl')) = 6)::text
union all select '월간 문구 6개 · 첫 줄 호칭 · 「이번 주」 없음', ((select bool_and(split_part(public._online_report_mbody(k), E'\n', 1) like case when k like 'ms_%' then '%#{이름} 학생,%' else '%#{이름} 학생 학부모님,%' end
    and public._online_report_mbody(k) like '[마라톤스터디] %' and position('이번 주' in public._online_report_mbody(k)) = 0)
  from unnest(array['ms_full', 'ms_some', 'ms_many', 'mp_full', 'mp_some', 'mp_many']) k))::text
union all select '월간 본문 변수 = 넘기는 변수(버튼 #{코드} 더함)', ((select bool_and(
    ((select coalesce(array_agg(distinct m[1]), '{}') from regexp_matches(public._online_report_mbody(k), '(#\{[^}]+\})', 'g') m) || array['#{코드}']) @> public._online_report_mvars(k)
    and public._online_report_mvars(k) @> ((select coalesce(array_agg(distinct m[1]), '{}') from regexp_matches(public._online_report_mbody(k), '(#\{[^}]+\})', 'g') m) || array['#{코드}']))
  from unnest(array['ms_full', 'ms_some', 'ms_many', 'mp_full', 'mp_some', 'mp_many']) k))::text
union all select '월간 문구에 꼭 · 반드시 · 무조건 · ** 없음', ((select bool_and(public._online_report_mbody(k) !~ '(꼭|반드시|무조건|\*\*)') from unnest(array['ms_full', 'ms_some', 'ms_many', 'mp_full', 'mp_some', 'mp_many']) k))::text
union all select '보낸 기록 칸(kind · period_end · tpl)', ((select count(*) from information_schema.columns where table_name = 'online_report_log' and column_name in ('kind', 'period_end', 'tpl')) = 3)::text
union all select '로그인 안 한 사람(anon)은 못 부름', (not has_function_privilege('anon', 'public.online_report_preview2(text,text,date)', 'execute')
  and not has_function_privilege('anon', 'public.online_report_prepare2(text,text,date,text,jsonb,boolean,boolean,text)', 'execute')
  and not has_function_privilege('anon', 'public.online_report_mtpl_set(text,text)', 'execute')
  and not has_function_privilege('anon', 'public.online_report_msome_set(integer)', 'execute')
  and not has_function_privilege('anon', 'public.online_report_log_list2(text,integer)', 'execute'))::text
union all select '직원이 아니면 빈 값(online_report_log_list2)', (public.online_report_log_list2(null, 5) is null)::text;
