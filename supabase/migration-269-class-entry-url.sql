-- ============================================================
--  migration-269 — 반 「입장 링크」 칸 · 문자 {입장링크} (20270103b)
--
--  ★ 실행 순서 — ① git push → ② 이 SQL (SQL 편집기 · 다시 실행해도 같은 결과) → ③ 함수 sms-send 다시 배포(건너뛴 사람 이름표 「입장 링크 없음」만 · 안 해도 발송은 됨)
--
--  1. classes.entry_url — 반 입장 링크 (https 주소만 · 300자 · 띄어쓰기 없이) · 비어 있으면 ''
--     누가 · 언제 바꿨는지 entry_url_by · entry_url_at + 반 변경 기록(class_log · 「입장 링크 바꿈」)
--  2. class_entry_url_set(반, 주소) — 반 관리 「입장 링크」 칸이 부른다 · 반 이름 바꾸기 · 보관과 같은 확인(_need_teacher · 지금은 직원 모두)
--  3. _class_entry_url(반) — {입장링크} 규칙 한 곳 (sms_prepare 가 씀 · 코치룸 화면은 같은 칸 classes.entry_url 을 읽음)
--  4. sms_prepare — {입장링크} = 받는 학생의 반 입장 링크 · 반에 링크가 비어 있으면 그 사람은 보내지 않음(건너뜀 「noentry」)
--     통째로 다시 만들지 않고 「바이트 세기 바로 앞」에 줄만 넣는다(226 과 같은 방법 · 이미 있으면 건너뜀)
--     {앱입장코드} · #{입장코드} · #{앱 설치 링크} · 형제(같은 번호) 처리 · 밤 규칙은 그대로
--  5. 반 입장 링크 채우기 — 대전 온율 = …/daejeon/ · 목동 PGA · 여의도 공날 · 반포 송림 · 전국 줌 라이브 = 공용 주소
--     (시즌이 바뀌어도 주소는 그대로 · 페이지 안 핀코드만 바뀌는 고정 주소) · 이미 다른 값을 넣어 둔 반은 덮지 않음 · 없는 반은 건너뜀
--  6. 「자주 쓰는 문구」 신입생 웰컴(학생) · (학부모) — 「대전 온율: …」「그 외 반: …」 두 줄 → {입장링크} 한 줄
--     (두 줄이 다 있을 때만 · 대전 줄 자리에 {입장링크} · 그 외 반 줄은 뺌 · 고치기 전 글은 sms_templates_bak269 에 남김)
--  온라인 반은 입장 링크가 없어 비어 있음(온라인 반 학생에게 {입장링크} 문구를 보내면 「입장 링크 없음」으로 건너뜀)
--
--  되돌리기: 화면은 git revert. DB — update public.sms_templates t set body = b.body from public.sms_templates_bak269 b where b.id = t.id;
--            (sms_prepare 는 {입장링크} 줄을 지워도 되고 그대로 둬도 무해 · 칸은 남겨 둠)
-- ============================================================

/* 1. 칸 */
alter table public.classes add column if not exists entry_url text not null default '';
alter table public.classes add column if not exists entry_url_by text not null default '';
alter table public.classes add column if not exists entry_url_at timestamptz;
alter table public.classes drop constraint if exists classes_entry_url_check;
alter table public.classes add constraint classes_entry_url_check
  check (entry_url = '' or (char_length(entry_url) <= 300 and entry_url ~ '^https://[A-Za-z0-9.-]+(/[^[:space:]<>"''{}]*)?$'));

/* 반 변경 기록에 「입장 링크」 */
alter table public.class_log drop constraint if exists class_log_action_check;
alter table public.class_log add constraint class_log_action_check check (action in ('rename', 'archive', 'restore', 'delete', 'entry'));

/* 3. 규칙 한 곳 — 반 이름 → 입장 링크 ('' = 없음) */
create or replace function public._class_entry_url(p_class text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select entry_url from public.classes where name = btrim(coalesce(p_class, '')) limit 1), '');
$$;
revoke all on function public._class_entry_url(text) from public, anon, authenticated;

/* 2. 저장 — 반 관리와 같은 확인(_need_teacher) · 기록 */
create or replace function public.class_entry_url_set(p_name text, p_url text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare u text := btrim(coalesce(p_url, '')); nm text := btrim(coalesce(p_name, '')); old text;
begin
  perform public._need_teacher();
  if u <> '' and (char_length(u) > 300 or u !~ '^https://[A-Za-z0-9.-]+(/[^[:space:]<>"''{}]*)?$') then
    raise exception '입장 링크는 https:// 로 시작하는 주소만 넣을 수 있어요 (띄어쓰기 없이 · 300자까지).';
  end if;
  select entry_url into old from public.classes where name = nm;
  if not found then raise exception '반을 찾지 못했습니다: %', nm; end if;
  if old is distinct from u then
    update public.classes set entry_url = u, entry_url_by = coalesce(public._staff_name(), ''), entry_url_at = now() where name = nm;
    perform public._class_log('entry', nm, '', jsonb_build_object('url', u, 'old', coalesce(old, '')));
  end if;
  return jsonb_build_object('ok', true, 'name', nm, 'entry_url', u);
end;
$$;
revoke all on function public.class_entry_url_set(text, text) from public, anon;
grant execute on function public.class_entry_url_set(text, text) to authenticated;

/* 4. sms_prepare — 바이트 세기 바로 앞에 {입장링크} */
do $$
declare
  d text;
  a text := 'bytes := public._sms_bytes(txt);';
begin
  d := pg_get_functiondef('public.sms_prepare(jsonb, text, boolean, jsonb, boolean, boolean, date, text, text, text, jsonb)'::regprocedure);
  if position('{입장링크}' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then
    raise exception 'sms_prepare 모양이 예상과 달라 {입장링크}를 넣지 못했습니다';
  end if;
  d := replace(d, a,
    '/* 269 — {입장링크} = 받는 학생의 반 입장 링크 · 반에 링크가 비어 있으면 그 사람은 건너뜀 */' || chr(10) ||
    '      if position(''{입장링크}'' in txt) > 0 then' || chr(10) ||
    '        if public._class_entry_url(s_class) = '''' then' || chr(10) ||
    '          skipped := skipped || jsonb_build_object(''student_id'', it.sid, ''name'', s_name, ''to'', it.tgt, ''reason'', ''noentry''); continue;' || chr(10) ||
    '        end if;' || chr(10) ||
    '        txt := replace(txt, ''{입장링크}'', public._class_entry_url(s_class));' || chr(10) ||
    '      end if;' || chr(10) ||
    '      ' || a);
  execute d;
end;
$$;

/* 5. 반 입장 링크 채우기 (비어 있는 반만) */
update public.classes c set entry_url = v.u, entry_url_by = 'migration-269', entry_url_at = now()
  from (values ('대전 온율', 'https://marathonstudy.github.io/hyeongang-entry/daejeon/'),
               ('목동 PGA', 'https://marathonstudy.github.io/hyeongang-entry/'),
               ('여의도 공날', 'https://marathonstudy.github.io/hyeongang-entry/'),
               ('반포 송림', 'https://marathonstudy.github.io/hyeongang-entry/'),
               ('전국 줌 라이브', 'https://marathonstudy.github.io/hyeongang-entry/')) v(n, u)
 where c.name = v.n and c.entry_url = '';

/* 6. 신입생 웰컴 문구 — 두 줄 → {입장링크} 한 줄 (고치기 전 글 보관) */
create table if not exists public.sms_templates_bak269 as select * from public.sms_templates where false;
alter table public.sms_templates_bak269 enable row level security;
revoke all on table public.sms_templates_bak269 from public, anon, authenticated;
insert into public.sms_templates_bak269
  select t.* from public.sms_templates t
   where btrim(t.title) in ('신입생 웰컴(학생)', '신입생 웰컴(학부모)')
     and t.body ~ '대전 온율[^\n]*https?://' and t.body ~ '그 외 반[^\n]*https?://'
     and not exists (select 1 from public.sms_templates_bak269 b where b.id = t.id);
update public.sms_templates t
   set body = regexp_replace(
                regexp_replace(t.body, '[^\n]*대전 온율[^\n]*https?://[^\n]*', '{입장링크}'),
                '\n?[^\n]*그 외 반[^\n]*https?://[^\n]*', ''),
       updated_by = 'migration-269'
 where btrim(t.title) in ('신입생 웰컴(학생)', '신입생 웰컴(학부모)')
   and t.body ~ '대전 온율[^\n]*https?://' and t.body ~ '그 외 반[^\n]*https?://';


-- ============================================================
--  확인 — 모두 true
-- ============================================================
select 1 as no, '반 입장 링크 칸 · https 만' as what,
       (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'classes' and column_name = 'entry_url')
        and exists (select 1 from pg_constraint where conname = 'classes_entry_url_check'))::text as ok
union all select 2, '저장 함수 — 반 관리와 같은 확인 · 기록', (to_regprocedure('public.class_entry_url_set(text, text)') is not null
        and position('_need_teacher' in pg_get_functiondef('public.class_entry_url_set(text, text)'::regprocedure)) > 0
        and position('_class_log' in pg_get_functiondef('public.class_entry_url_set(text, text)'::regprocedure)) > 0)::text
union all select 3, '문자 {입장링크} (sms_prepare · 비어 있으면 건너뜀)',
       (position('{입장링크}' in pg_get_functiondef('public.sms_prepare(jsonb, text, boolean, jsonb, boolean, boolean, date, text, text, text, jsonb)'::regprocedure)) > 0
        and position('noentry' in pg_get_functiondef('public.sms_prepare(jsonb, text, boolean, jsonb, boolean, boolean, date, text, text, text, jsonb)'::regprocedure)) > 0)::text
union all select 4, '{앱입장코드} · {부르는이름} 그대로',
       (position('{앱입장코드}' in pg_get_functiondef('public.sms_prepare(jsonb, text, boolean, jsonb, boolean, boolean, date, text, text, text, jsonb)'::regprocedure)) > 0
        and position('{부르는이름}' in pg_get_functiondef('public.sms_prepare(jsonb, text, boolean, jsonb, boolean, boolean, date, text, text, text, jsonb)'::regprocedure)) > 0)::text
union all select 5, '대전 온율 = …/daejeon/ (있는 반만)',
       (not exists (select 1 from public.classes where name = '대전 온율')
        or exists (select 1 from public.classes where name = '대전 온율' and entry_url = 'https://marathonstudy.github.io/hyeongang-entry/daejeon/'))::text
union all select 6, '목동 · 여의도 · 반포 · 줌 = 공용 주소 (있는 반만 · ' ||
       (select count(*) from public.classes where name in ('목동 PGA', '여의도 공날', '반포 송림', '전국 줌 라이브') and entry_url = 'https://marathonstudy.github.io/hyeongang-entry/') || '개)',
       (not exists (select 1 from public.classes where name in ('목동 PGA', '여의도 공날', '반포 송림', '전국 줌 라이브') and entry_url <> 'https://marathonstudy.github.io/hyeongang-entry/'))::text
union all select 7, '온라인 반 입장 링크 비어 있음', (not exists (select 1 from public.classes where kind = 'online' and entry_url <> ''))::text
union all select 8, '웰컴 문구 — 「대전 온율 · 그 외 반」 두 줄 없음',
       (not exists (select 1 from public.sms_templates where btrim(title) in ('신입생 웰컴(학생)', '신입생 웰컴(학부모)')
                     and body ~ '대전 온율[^\n]*https?://' and body ~ '그 외 반[^\n]*https?://'))::text
union all select 9, '웰컴 문구에 {입장링크} (' || (select count(*) from public.sms_templates where btrim(title) in ('신입생 웰컴(학생)', '신입생 웰컴(학부모)') and position('{입장링크}' in body) > 0) || '개)',
       ((select count(*) from public.sms_templates where btrim(title) in ('신입생 웰컴(학생)', '신입생 웰컴(학부모)') and position('{입장링크}' in body) > 0) >= 1)::text
order by 1;
