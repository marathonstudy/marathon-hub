-- ============================================================
--  migration-246 — 현강 묶음 겹침 막기 (20261228n · 245 다음)
--
--  실행: Supabase → SQL Editor → 이 파일 전체를 붙여 넣고 Run. 여러 번 실행해도 안전하다. 맨 아래 확인 줄 1~3 이 true 면 된다.
--  지운 줄 · 바꾼 줄 없음 (칸 하나 · 함수 · 트리거만 더함). 학생 · 학부모 화면 함수는 그대로.
--
--  1. 같은 것 찾기 — hg_dup_find(반, 주, 이 반만?, [{t:'video', url} | {t:'file', name, kind} | {t:'notice', title, … , bundle}])
--       비교 범위: 그 반 그 주 + (4반 공통으로 넣을 때만) 묶음의 다른 반 같은 회차 주
--       영상은 유튜브 영상 ID 로(주소 모양이 달라도 같음 · 보강 영상은 빼고) · 자료는 이름 + 꼬리표 · 공지는 제목 + 본문(띄어쓰기 차이 무시)
--       돌려줌: 넣을 것마다 null 또는 { cls: 처음 올린 반, at: 올린 시각, name }
--  2. 서버에서도 — 같은 회차 같은 영상 ID 를 또 넣으면 막는다(화면을 거치지 않아도) · 화면의 [그래도 넣기]만 dup_ok = true 로 통과
--       4반 공통 영상을 다른 반에 나눌 때도 그 반 그 주에 같은 영상이 이미 있으면 더하지 않는다([그래도 넣기] 영상은 그대로 나눔)
--
--  되돌리기: drop trigger if exists lesson_videos_zhd on public.lesson_videos;
--           (나누기 함수 _hg_video_spread 는 migration-239 를 다시 실행하면 예전 그대로)
-- ============================================================

alter table public.lesson_videos add column if not exists dup_ok boolean not null default false;   -- [그래도 넣기] 로 넣은 영상

/* ---------- 비교 열쇠 ---------- */
create or replace function public._yt_id(u text) returns text language sql immutable as $$
  select coalesce(substring(coalesce(u, '') from '(?:youtu\.be/|/shorts/|/embed/|/live/|/v/)([A-Za-z0-9_-]{6,})'),
                  substring(coalesce(u, '') from '[?&]v=([A-Za-z0-9_-]{6,})'), '');
$$;
/* 영상 열쇠 — 유튜브 ID (못 찾으면 주소 그대로) */
create or replace function public._vid_key(u text) returns text language sql immutable as $$
  select coalesce(nullif(public._yt_id(u), ''), lower(btrim(coalesce(u, ''))));
$$;
create or replace function public._dup_txt(t text) returns text language sql immutable as $$
  select lower(regexp_replace(btrim(coalesce(t, '')), '\s+', ' ', 'g'));
$$;
/* 꼬리표 — 예전 'material' 등은 「기타」 하나로 */
create or replace function public._dup_kind(k text) returns text language sql immutable as $$
  select case when k in ('book', 'required', 'optional') then k else 'gift' end;
$$;
/* 공지 제목 + 본문 */
create or replace function public._dup_notice(p_title text, p_special text, p_cur text, p_lit text, p_read text, p_hw text, p_notes text)
returns text language sql immutable as $$
  select public._dup_txt(concat_ws(' | ', coalesce(p_title, ''), coalesce(p_special, ''), coalesce(p_cur, ''), coalesce(p_lit, ''),
                                   coalesce(p_read, ''), coalesce(p_hw, ''), coalesce(p_notes, '')));   -- 빈 칸 · 안 보낸 칸 모두 ''
$$;

/* ---------- 1. 같은 것 찾기 (안쪽 — 권한 확인 없음 · 트리거도 씀) ---------- */
create or replace function public._hg_dup_hits(p_class text, p_week date, p_local boolean, p_items jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c text := btrim(coalesce(p_class, '')); g uuid; n integer; m record; w date;
        cls text[]; wks date[]; it jsonb; hit jsonb; out jsonb := '[]'::jsonb;
begin
  cls := array[c]; wks := array[p_week];
  g := public._hg_gid(c);
  if g is not null and not coalesce(p_local, false) then
    n := public._hg_no(c, p_week);
    if n is not null then
      for m in select class_name from public.hg_members where group_id = g and class_name <> c loop
        w := public._hg_week(m.class_name, n);
        if w is not null then cls := cls || m.class_name; wks := wks || w; end if;
      end loop;
    end if;
  end if;
  for it in select x from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) x loop
    hit := null;
    if it ->> 't' = 'video' and public._vid_key(it ->> 'url') <> '' then
      select jsonb_build_object('cls', coalesce(nullif(v.hg_origin, ''), v.class_name), 'at', v.created_at, 'name', v.title, 'here', v.class_name)
        into hit
        from public.lesson_videos v join unnest(cls, wks) p(pc, pw) on v.class_name = p.pc and v.week_start = p.pw
       where v.part <> 'makeup' and public._vid_key(v.url) = public._vid_key(it ->> 'url')
       order by (v.class_name = c) desc, v.created_at limit 1;
    elsif it ->> 't' = 'file' and public._dup_txt(it ->> 'name') <> '' then
      select jsonb_build_object('cls', coalesce(nullif(f.hg_origin, ''), f.class_name), 'at', f.created_at, 'name', f.name, 'here', f.class_name)
        into hit
        from public.class_files f join unnest(cls, wks) p(pc, pw) on f.class_name = p.pc and f.week_start = p.pw
       where public._dup_txt(f.name) = public._dup_txt(it ->> 'name') and public._dup_kind(f.kind) = public._dup_kind(it ->> 'kind')
       order by (f.class_name = c) desc, f.created_at limit 1;
    elsif it ->> 't' = 'notice' then
      select jsonb_build_object('cls', coalesce(nullif(x.hg_origin, ''), x.class_name), 'at', x.created_at, 'name', x.title, 'here', x.class_name)
        into hit
        from public.class_notices x join unnest(cls, wks) p(pc, pw) on x.class_name = p.pc and x.week_start = p.pw
       where x.bundle_id::text is distinct from nullif(it ->> 'bundle', '')
         and public._dup_notice(x.title, x.special, x.curriculum, x.literature, x.reading, x.homework, x.notes)
             = public._dup_notice(it ->> 'title', it ->> 'special', it ->> 'curriculum', it ->> 'literature', it ->> 'reading', it ->> 'homework', it ->> 'notes')
         and public._dup_notice(it ->> 'title', it ->> 'special', it ->> 'curriculum', it ->> 'literature', it ->> 'reading', it ->> 'homework', it ->> 'notes') <> public._dup_notice('', '', '', '', '', '', '')
       order by (x.class_name = c) desc, x.created_at limit 1;
    end if;
    out := out || jsonb_build_array(hit);
  end loop;
  return out;
end;
$$;
revoke all on function public._hg_dup_hits(text, date, boolean, jsonb) from public, anon, authenticated;

/* 화면용 — 직원만 */
create or replace function public.hg_dup_find(p_class text, p_week date, p_local boolean, p_items jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'staff 로 등록된 계정만 볼 수 있습니다.'; end if;
  return public._hg_dup_hits(p_class, p_week, p_local, p_items);
end;
$$;
revoke all on function public.hg_dup_find(text, date, boolean, jsonb) from public, anon;
grant execute on function public.hg_dup_find(text, date, boolean, jsonb) to authenticated;

/* ---------- 2. 서버에서도 — 같은 회차 같은 영상 ---------- */
create or replace function public._hg_video_dup()
returns trigger language plpgsql security definer set search_path = public as $$
declare h jsonb;
begin
  if public._hg_quiet() or new.course_src is not null or new.part = 'makeup' or coalesce(new.dup_ok, false) then return new; end if;
  h := public._hg_dup_hits(new.class_name, new.week_start, coalesce(new.hg_local, false), jsonb_build_array(jsonb_build_object('t', 'video', 'url', new.url))) -> 0;
  if h is not null and jsonb_typeof(h) = 'object' then
    raise exception '이미 있어요 (%에서 % 올림) — 같은 회차에 같은 영상이 있습니다', h ->> 'cls',
      to_char(((h ->> 'at')::timestamptz) at time zone 'Asia/Seoul', 'FMMM/FMDD');
  end if;
  return new;
end;
$$;
drop trigger if exists lesson_videos_zhd on public.lesson_videos;
create trigger lesson_videos_zhd before insert on public.lesson_videos
  for each row execute function public._hg_video_dup();

/* 4반 공통 영상 나누기 (239 그대로 + 그 반 그 주에 같은 영상이 이미 있으면 건너뜀) */
create or replace function public._hg_video_spread(r public.lesson_videos)
returns integer language plpgsql security definer set search_path = public as $$
declare g uuid := public._hg_gid(r.class_name); m record; w date; n integer := 0; q text := coalesce(current_setting('app.hg_quiet', true), '');
begin
  if g is null or r.hg_key is null or r.hg_no is null or r.hg_local or r.part = 'makeup' then return 0; end if;
  perform set_config('app.hg_quiet', '1', true);
  for m in select class_name from public.hg_members where group_id = g and class_name <> r.class_name loop
    w := public._hg_week(m.class_name, r.hg_no);
    continue when w is null;
    continue when exists (select 1 from public.lesson_videos x where x.hg_key = r.hg_key and x.class_name = m.class_name);
    continue when not coalesce(r.dup_ok, false) and exists (select 1 from public.lesson_videos x where x.class_name = m.class_name and x.week_start = w
                                                and x.part <> 'makeup' and public._vid_key(x.url) = public._vid_key(r.url));   /* 246 */
    insert into public.lesson_videos (class_name, week_start, part, title, url, sort, hg_key, hg_local, hg_no, hg_origin, hg_from, hg_act, hg_at, dup_ok)
    values (m.class_name, w, r.part, r.title, r.url, r.sort, r.hg_key, false, r.hg_no, r.hg_origin, r.hg_from, r.hg_act, r.hg_at, coalesce(r.dup_ok, false));
    n := n + 1;
  end loop;
  perform set_config('app.hg_quiet', q, true);
  return n;
end;
$$;


/* ---------- 확인 ---------- */
select 1 as n, '칸 · 함수(dup_ok · hg_dup_find)' as what,
       (exists (select 1 from information_schema.columns where table_name = 'lesson_videos' and column_name = 'dup_ok')
        and to_regprocedure('public.hg_dup_find(text,date,boolean,jsonb)') is not null)::text as ok
union all select 2, '서버 막기 트리거(lesson_videos_zhd)',
       exists (select 1 from pg_trigger where tgname = 'lesson_videos_zhd' and not tgisinternal)::text
union all select 3, '영상 ID 비교(주소 모양이 달라도 같음)',
       (public._vid_key('https://youtu.be/AbCdEf12345') = public._vid_key('https://www.youtube.com/watch?v=AbCdEf12345&t=30')
        and public._vid_key('https://youtu.be/AbCdEf12345') <> public._vid_key('https://youtu.be/ZzZzZz99999'))::text
union all select 4, '지금 같은 회차에 같은 영상이 겹친 곳(반 · 주) n곳',
       (select count(*)::text from (select class_name, week_start, public._vid_key(url) from public.lesson_videos
                                     where part <> 'makeup' group by 1, 2, 3 having count(*) > 1) z);
