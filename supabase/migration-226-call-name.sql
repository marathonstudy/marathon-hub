-- ============================================================
--  migration-226 — 문자 칸 {부르는이름} (20261227a)
--  ★ 실행 순서 — ① git push → ② 이 SQL → (함수 배포 없음 · sms-send 는 DB 함수 sms_prepare 가 채운 글을 그대로 보냄)
--  · 규칙(화면 sms.js callWord 와 같다)
--    성 빼기 — 3글자는 앞 1글자 · 4글자는 앞 2글자(남궁 · 선우 같은 두 글자 성) · 2글자 이하 · 5글자 이상은 그대로
--    공백이 있거나 한글이 아닌 이름(영문 등)은 그대로(아/야 없이)
--    마지막 글자 받침 있으면 「아」 · 없으면 「야」 (예: 김정우 → 정우야 · 박정욱 → 정욱아)
--  · 학생 칸 「부르는 이름」(field_defs · students.extra)에 값이 있으면 그 값 + 아/야 — 이름 계산이 틀린 학생을 원장님이 고침
--    칸이 없으면 이 SQL 이 글자 칸 「부르는 이름」(key call_name · 표에는 안 보임)을 만든다
--  · sms_prepare 는 통째로 다시 만들지 않고 「바이트 세기 바로 앞」에 한 줄만 넣는다(이미 있으면 건너뜀 · 다시 실행해도 안전)
-- ============================================================

create or replace function public.call_word(p_name text, p_over text default '')
returns text
language plpgsql
immutable
set search_path = public
as $$
declare n text; b text; c int;
begin
  if btrim(coalesce(p_over, '')) <> '' then
    b := btrim(p_over);
  else
    n := btrim(coalesce(p_name, ''));
    if n = '' then return ''; end if;
    if n !~ '^[가-힣]+$' then return n; end if;
    b := case char_length(n) when 3 then substr(n, 2) when 4 then substr(n, 3) else n end;
  end if;
  c := ascii(right(b, 1));
  if c < 44032 or c > 55203 then return b; end if;                 -- 마지막 글자가 한글이 아니면 아/야 없이
  return b || case when (c - 44032) % 28 = 0 then '야' else '아' end;
end;
$$;

/* 학생 칸 「부르는 이름」 — 없으면 만든다(글자 칸 · 표에는 안 보임) */
insert into public.field_defs (key, label, type, scope, show_in_table, sort_order)
select 'call_name', '부르는 이름', 'text', 'student', false, coalesce((select max(sort_order) + 1 from public.field_defs), 0)
where not exists (select 1 from public.field_defs where scope = 'student' and (btrim(label) = '부르는 이름' or key = 'call_name'));

create or replace function public._call_key()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select key from public.field_defs where scope = 'student' and btrim(label) = '부르는 이름' order by sort_order limit 1), 'call_name');
$$;

create or replace function public._call_name_of(p_sid uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select public.call_word(s.name, coalesce(s.extra ->> public._call_key(), '')) from public.students s where s.id = p_sid), '');
$$;
revoke all on function public._call_key() from public, anon, authenticated;
revoke all on function public._call_name_of(uuid) from public, anon, authenticated;

/* sms_prepare — 바이트 세기 바로 앞에 {부르는이름} 한 줄 */
do $$
declare
  d text;
  a text := 'bytes := public._sms_bytes(txt);';
begin
  d := pg_get_functiondef('public.sms_prepare(jsonb, text, boolean, jsonb, boolean, boolean, date, text, text, text, jsonb)'::regprocedure);
  if position('{부르는이름}' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then
    raise exception 'sms_prepare 모양이 예상과 달라 {부르는이름}을 넣지 못했습니다';
  end if;
  d := replace(d, a, 'txt := replace(txt, ''{부르는이름}'', public._call_name_of(it.sid::uuid));   /* 226 — {부르는이름} */' || chr(10) || '      ' || a);
  execute d;
end;
$$;


/* ---------- 확인 — 네 줄 모두 true ---------- */
select 1 as no, '정우야 · 정욱아 · 도연아 · 세현아' as what,
       public.call_word('김정우') = '정우야' and public.call_word('박정욱') = '정욱아' and public.call_word('하도연') = '도연아' and public.call_word('이세현') = '세현아' as ok
union all select 2, '두 글자 성 · 두 글자 이름 · 영문 · 고친 값', public.call_word('남궁민수') = '민수야' and public.call_word('이현') = '이현아' and public.call_word('Kim Jun') = 'Kim Jun' and public.call_word('김정우', '정우') = '정우야'
union all select 3, '학생 칸 「부르는 이름」', exists (select 1 from public.field_defs where scope = 'student' and btrim(label) = '부르는 이름')
union all select 4, 'sms_prepare 에 {부르는이름}', position('{부르는이름}' in pg_get_functiondef('public.sms_prepare(jsonb, text, boolean, jsonb, boolean, boolean, date, text, text, text, jsonb)'::regprocedure)) > 0
order by no;
