/* ============================================================
   app-week.js — 앱 과제 · 강의를 레포트 주차의 과제 기간만 잘라 보여 준다
   (러닝노트 각 수업 레포트 · 과제 상세 탭 · 누적 추이 · 코치룸 미리보기가 같이 쓴다)

   레포트(수업일 D)의 앱 과제 = 그 수업 전 일주일 D-7 ~ D-1 (lastWeek · forLesson — 열어 보는 날과 상관없이 · 20261029h)
     예: 10/22(목) 수업 레포트 → 10/15(목) ~ 10/21(수). 전체 누적도 시작일 ~ D-1. 앱 기록이 D-1 뒤에 시작했으면 first(「첫 주라 지난 기록이 없습니다」)
     러닝노트 · 코치룸(「오늘」 · AI 초안)이 모두 이 함수를 쓴다. 지금 진행 중인 주(D ~ 다음 수업 전날)는 러닝노트 「과제 상세」 탭에서만
   app-report 함수가 넘기는 것만 쓴다:
     calendar [{ date, order(강 번호), status: onTime | late | none }]
     lectures [{ order, videosDone, videosTotal }]
     history  [{ order, submittedAt, late, correctRate }]  (예전 함수는 recent 10건만 — 그때는 그것으로)
   날마다
     과제 줄  ● 정시 · △ 늦게 · ✕ 미제출 (그날 과제가 없으면 빈칸, 아직 오지 않은 날은 흐리게 · 20261101n)
     강의 줄  그날 강 번호의 강의 영상을 다 봤으면 ✓, 아니면 –   (강 번호는 화면에 보여 주지 않는다)
       → 20261130a 화면에서는 날짜 칸에서 빼고 표 아래 「🎬 영상 열어 봄 · 강의 n/m개」 한 줄로(vidLineHtml · 계산 lecDone/lecDays 그대로)
   오른쪽에 「n/5일 제출」 · 평균 정답률. 5 = 그 기간에 과제가 있었던 평일 수
   토 · 일 = 세지 않는 날 (20261030d) — 미제출로 치지 않고 제출률 · 정시율 · 강의 시청률의 분자 · 분모에서 모두 뺀다
     칸 모양은 앱 달력 따라(20261229g · DayCell.off) — 강 번호 있는 주말 「어휘」(냈으면 ✓) · 강 번호 0 · 달력에 없는 날 「복습」
     (compute · cumulative · 이것을 쓰는 「오늘」 앱 과제 알림 · AI 초안 수치 · 누적 추이가 모두 같이)
   과제 수정 (20261031j · migration-038) — 조교가 고친 값을 앱 기록 위에 덮는다 (withFix). 앱 기록은 바꾸지 않는다
     fix = { 'YYYY-MM-DD': onTime | late | none | exempt } — exempt(면제)는 셈에서 뺀다 (제출 수 · 과제 있던 날 모두)
     코치룸은 hwfix.js 가, 러닝노트는 hub_hw_fix 로 받은 값을 덮는다 (「수정」 표시 · 사유는 코치룸에만)
   오늘 (20261031v) — 앱 과제 · 강의 마감은 그날 밤 12시(한국 시간 · 복습테스트와 같다). 오늘은 마감 전이라
     아직 안 냈으면 분모에 넣지 않고 칸에 연하게 「오늘」 (hw · lec 'today') · 오늘 이미 냈으면(강의를 다 봤으면) 넣는다.
     예: 목 제출 · 오늘(금) 아직 → 1/1일 100%. compute · cumulative 를 쓰는 곳(러닝노트 · 레포트 · 전체 누적 · 과제 색 · 챙길 학생 · 반 평균)이 모두 같이
     today 에는 꼭 진짜 오늘을 넘긴다 (어제를 넘기면 어제가 「오늘」로 보인다)
   과제 날짜 (20261031y) — 과제 기록(history)은 「낸 날」이 아니라 「과제 날짜」로 묶는다:
     강 번호의 달력 날짜 → 과제 이름 안의 날짜(「… 10/23(금)」) → (둘 다 없으면) 낸 날(한국 날짜)
     과제 날짜 다음 날 마감을 넘겨 낸 과제(앱의 지각 표시 · 또는 다음 날보다 뒤에 냄)는 「늦게」 —
     달력이 정시로 적혀 있어도 그날 낸 과제가 모두 늦었으면 그날은 「늦게」, 달력에 없던 과제 날짜는 새 칸으로 (조교가 고친 칸은 그대로)
     compute · cumulative(제출 수 · 정시율 · 정답률 · 레포트 과제 칸 · 과제 색)와 러닝노트 「날짜별 과제」가 같은 기준 (normalize)
   신입생 (20261031q · migration-044) — data.startOn(수강 시작일)이 있으면 그 앞 날은 회색 「신입생」(hw · lec 'new')
     제출 수 · 과제 있던 날 · 누적 어디에도 세지 않는다. 기간 중간에 시작했으면 시작일부터만 (예: 2/2일) · 시작일 뒤 평일이 없으면 allNew
     그 수업 레포트 기간(D-7 ~ D-1)이 모두 시작 전이면 forLesson 의 newStudent — 「첫 수업입니다 · 다음 레포트부터 과제 기록이 보입니다」
   쉬는 날 · 수업 요일 (20261229b ~ d) — 앱 달력(calendar)에 강 번호가 있는 반에서 강 번호 0(order 0)인 평일 = 과제 없는 날(쉬는 날)
     ★ 20261229d — 규칙은 기본 꺼짐. 켤지 말지는 여기 한 곳(restClass)에서 반 기준으로만 정한다:
       러닝노트가 「지금 현강 화면이고 그 학생 현강 반 수업일이 평일(과제가 다음 날부터)」일 때만 restClass({ lesson }) 로 켜고, 그 밖(온라인 화면 · 토 · 일 수업 반 · 코치룸)은 끔(null)
       켜져 있지 않으면 restDay · shiftOf · compute · cumulative · 연속 제출 모두 8f7d6f2 이전과 같은 셈 — 화면마다 끄는 장치(noRest)는 없음
     칸에서 빼고(hw 'off' · rest) ✕ · 미제출 · 제출 일수 · 누적 어디에도 세지 않는다 (조교가 고친 칸 · 과제 기록으로 생긴 칸은 그대로 센다)
     평일 수업 반(예: 월요일 수업 · 과제는 화요일부터)은 수업일이 과제 없는 날 → 그 수업의 과제 기간 = 지난 수업 다음 날 ~ 수업일(D-6 ~ D)
       진행 중 = 수업 다음 날 ~ 다음 수업일 · 기간 끝 수업일은 쉬는 날(칸 없음). 토 · 일 수업 반은 예전 그대로(D-7 ~ D-1 · 수업일 ~ 다음 수업 전날)
       반 요일을 따로 적지 않는다 — 수업일(반 수업 요일 · classes)이 평일이면 밀고, 앱 달력이 그 수업일에 강 번호를 주면(수업날 과제) 밀지 않는다
   ============================================================ */

(function (global) {
  'use strict';

  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var LEGEND = '📝 날짜 칸은 과제(숙제 제출)만: ● 정시 제출 △ 지각 제출 ✕ 미제출 / 오늘은 밤 12시 마감 전이라 아직 안 냈으면 「오늘」(세지 않음) / ' +
               '수업 = 현강 수업일 · 어휘 = 주말 어휘 과제(냈으면 ✓ · 숫자에 안 셈) · 복습 = 과제 없는 날 — 수업 · 어휘 · 복습은 제출 수에 넣지 않아요. ' +
               '🎬 영상 열어 봄은 강(회차) 기준이에요 — 앱은 영상 화면을 열면 「열어 봄」으로 적고, 지난 강의를 나중에 열어도 늘어나요.';

  function valid(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')); }
  function addDays(iso, n) {
    var d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  /* 토 · 일 — 세지 않는 날(칸은 앱 달력 따라 어휘 · 복습) */
  function dowOf(iso) { return new Date(String(iso).slice(0, 10) + 'T00:00:00Z').getUTCDay(); }
  /* 달력의 토 · 일 (반과 상관없이) */
  function calWeekend(iso) { var w = dowOf(iso); return w === 0 || w === 6; }
  /* 주말(주중 복습 · 세지 않는 날) — 규칙(RULE)이 꺼져 있으면 토 · 일(예전 그대로)
     켜진 반(평일 수업 현강 반 · 20261229e)은 수업 다음 날부터 5일이 과제일 · 그다음 하루(수업 전날)만 주말 — 월요일 수업이면 화 ~ 토 과제 · 일요일 주말
     반 요일을 적지 않고 그 반 수업일(RULE.dow)로 정한다 */
  function isWeekend(iso) { return RULE ? dowOf(iso) === (RULE.dow + 6) % 7 : calWeekend(iso); }
  /* 20261227b — 「한 주」 기준 하나(정밀 분석 「이번 주 집계 중」 띠 · 「지난주 확정」 카드 · 홈 「이번 주」 · 사례 · 코치룸 미리보기 같이)
     한 주 = 월 ~ 일 · 월요일 0시(한국 날짜)에 새 주 · 토 · 일은 방금 끝난 평일 주(월 ~ 금)가 그대로 「이번 주」(주말 어휘 테스트까지 모아 월요일 0시 확정)
     mon = 이번 주(집계 중) 월요일 · last = 확정된 지난주 월요일 · weekend = 오늘이 토 · 일 */
  function monOf(iso) { var s = String(iso).slice(0, 10); return addDays(s, -((new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7)); }
  function weekNow(today) {
    if (!valid(today)) return null;
    var mon = monOf(today);
    return { mon: mon, fri: addDays(mon, 4), sun: addDays(mon, 6), last: addDays(mon, -7), weekend: isWeekend(today) };
  }
  /* 그날 앱에 제출한 기록이 있는지 (달력 정시 · 늦게 또는 그날 제출 시각) */
  function submittedOn(c, subDays, iso) { return !!(c && (c.status === 'onTime' || c.status === 'late')) || !!subDays[iso]; }
  function subDaysOf(data) {
    var out = {};
    ((data && (data.history || data.recent)) || []).forEach(function (h) { var x = String((h && h.submittedAt) || '').slice(0, 10); if (valid(x)) out[x] = 1; });
    return out;
  }
  /* ---------- 과제 날짜 (20261031y) ---------- */
  function kstDay(v) {
    var x = String(v || '');
    if (/T/.test(x) && /(Z|[+-]\d\d:?\d\d)$/i.test(x)) { var t = Date.parse(x); if (!isNaN(t)) return new Date(t + 9 * 3600000).toISOString().slice(0, 10); }
    return x.slice(0, 10);
  }
  /* 과제 이름 안의 날짜 「10/23(금)」 · 「10.23」 — 해는 낸 날에 맞춘다 (12월 과제를 1월에 내면 지난해) */
  var TITLE_DATE = /(\d{1,2})\s*[\/.]\s*(\d{1,2})\s*(?:\(\s*[월화수목금토일]\s*\))?/;
  function titleDate(title, ref) {
    var m = TITLE_DATE.exec(String(title || ''));
    if (!m) return '';
    var mo = +m[1], d = +m[2];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
    var y = +(String(ref || '').slice(0, 4)) || new Date().getUTCFullYear(), rm = +(String(ref || '').slice(5, 7)) || mo;
    if (mo - rm > 6) y--; else if (rm - mo > 6) y++;
    var iso = y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    return valid(iso) ? iso : '';
  }
  /* 과제 이름 — 앞의 [숙제인증] · 이름 안의 날짜는 칸 날짜와 겹치니 뺀다 */
  function cleanTitle(t) {
    return String(t || '').replace(/^\s*\[[^\]]{1,12}\]\s*/, '').replace(new RegExp('\\s*' + TITLE_DATE.source + '\\s*', 'g'), ' ').replace(/\s+/g, ' ').trim() || String(t || '').trim();
  }
  /* 과제 이름에서 파트 떼기 (20261106f) — 「독서-과학기술"해시 함수는…"」 → { part: '과학기술', genre: 'read', rest: '"해시 함수는…"' }
     앱이 준 이름을 그대로 쓴다 (앞의 독서- · 문학- 만 뗀다) · 앞부분이 없어도 이름만 보고 아는 파트(「현대시 …」)는 뗀다 · 모르면 null (칩 없이 예전처럼) */
  var READ_PARTS = ['인문예술', '인문', '예술', '사회문화', '사회', '문화', '과학기술', '과학', '기술', '주제통합'];
  var LIT_PARTS = ['현대시가', '현대시', '고전시가', '고전시', '현대소설', '고전소설', '수필', '극'];
  function genreOf(name) {
    var n = String(name || '').trim(), m = /^(독서|문학)\s*[-–—]/.exec(n);
    if (m) return m[1] === '독서' ? 'read' : 'lit';
    if (READ_PARTS.indexOf(n) !== -1) return 'read';
    if (LIT_PARTS.indexOf(n) !== -1) return 'lit';
    return '';
  }
  function partOf(title) {
    var t = cleanTitle(title), m = /^(독서|문학)\s*[-–—]\s*([^\s"'“‘「『(…·,:]{1,12})\s*(.*)$/.exec(t);
    if (m) return { part: m[2], genre: m[1] === '독서' ? 'read' : 'lit', rest: m[3].trim() };
    m = /^([가-힣]{1,4})(?:\s+(.*)|\s*(["'“‘「『].*))?$/.exec(t);
    if (m && genreOf(m[1])) return { part: m[1], genre: genreOf(m[1]), rest: (m[2] || m[3] || '').trim() };
    return null;
  }
  /* 앱 달력에 강 번호가 하나라도 있는지 (없는 예전 기록이면 강 번호 0 을 쉬는 날로 보지 않는다) */
  var ORD = typeof WeakMap === 'function' ? new WeakMap() : null;
  function ordered(data) {
    if (!data) return false;
    if (ORD && ORD.has(data)) return ORD.get(data);
    var v = ((data.calendar) || []).some(function (c) { return c && +c.order > 0; });
    if (ORD) ORD.set(data, v);
    return v;
  }
  /* 규칙 스위치 — 한 곳 (20261229d · e) · RULE = { lesson: 그 현강 반 수업일 하나(평일), dow: 그 요일 } 또는 null(기본 · 꺼짐)
     켜지면: 수업 요일(강 번호 0) = 쉬는 날 · 수업 다음 날부터 5일 = 과제일(토요일 수업이 없는 반이면 토요일도 과제일) · 수업 전날 = 주말 */
  var RULE = null;
  /* 반 과제 요일(classes.hw_dows · info.hw · 20261229l) — 서버 _cls_hw_rule(migration-257) 과 같은 판단 · 반 이름을 보지 않음
     비어 있으면 자동(예전 그대로 — 평일 수업이면 켬) · 「수업 다음 날부터 5일」(대전 화 ~ 토)이면 켬 · 월 ~ 금(토 · 일 주말 = 기본 셈)이나 그 밖 모양이면 꺼짐
     → 평일 수업이어도 수업일에 과제가 있는 반(화요일 줌 수업 · 월 ~ 금 과제)은 토요일이 과제일로 잡히지 않는다 */
  function hwKey(hw) {
    if (!Array.isArray(hw)) return '';
    var o = [];
    hw.forEach(function (x) { var n = +x; if (x !== null && x !== '' && n >= 0 && n <= 6 && n === Math.floor(n) && o.indexOf(n) < 0) o.push(n); });
    return o.sort().join('');
  }
  function afterKey(w) { var o = []; for (var i = 1; i <= 5; i++) o.push((w + i) % 7); return o.sort().join(''); }
  function ruleOf(info) {
    var L = info && String(info.lesson || '').slice(0, 10), w = info && info.dow != null && info.dow !== '' ? +info.dow : NaN;
    if (L && valid(L)) w = dowOf(L);
    var hk = info ? hwKey(info.hw) : '';
    if (hk && hk !== afterKey(w)) return null;                                              /* 반이 정한 과제 요일이 「수업 다음 날부터 5일」이 아니면 기본 셈 */
    return w >= 1 && w <= 5 ? { lesson: L && valid(L) ? L : '', dow: w } : null;            /* 토 · 일 수업 반 · 모르면 꺼짐 */
  }
  /* 그 반 그 날이 과제일인가 (20261229n) — 서버 _cls_hw_day(migration-259)와 같은 판단 · 반 이름을 보지 않음
     규칙이 켜진 반(대전 — 수업 다음 날부터 5일): 수업 요일 · 수업 전날 빼고 / 반 과제 요일을 정했으면 그 요일 / 아니면 월 ~ 금 */
  function hwDayOf(iso, info) {
    if (!valid(iso) || !info) return false;
    var R = ruleOf(info), w = dowOf(iso), hk = hwKey(info.hw);
    if (R) return w !== R.dow && w !== (R.dow + 6) % 7;
    if (hk) return hk.indexOf(String(w)) >= 0;
    return w >= 1 && w <= 5;
  }
  /* 셈 시작일 (20261229n) — 서버 _cnt_start(migration-259)와 같은 판단 · info = { dow: 반 수업 요일, hw: 반 과제 요일, first: 반 첫 수업일 }
     학생 시작일 · 반 첫 수업일 중 늦은 날이 그 반 수업 요일이면서 과제일이면(화요일 밤 줌 수업 · 월 ~ 금 과제) 그날은 세지 않고 다음 날부터
     그 밖(대전 · 목동 · 여의도 · 반포처럼 수업일이 과제일이 아닌 반 · 온라인 · 모름)은 학생 시작일 그대로 */
  function countFrom(start, info) {
    var st = valid(String(start || '').slice(0, 10)) ? String(start).slice(0, 10) : '';
    var f = info && valid(String(info.first || '').slice(0, 10)) ? String(info.first).slice(0, 10) : '';
    var base = st && f ? (st > f ? st : f) : st || f, dw = info && info.dow != null && info.dow !== '' ? +info.dow : NaN;
    if (!base || !(dw >= 0 && dw <= 6) || dowOf(base) !== dw || !hwDayOf(base, info)) return st;
    return addDays(base, 1);
  }
  function restClass(info) { RULE = ruleOf(info); return !!RULE; }
  function restOn() { return !!RULE; }
  /* 한 학생만 그 학생 반 기준으로 셀 때(코치룸 — 한 화면에 여러 반) — 끝나면 원래 스위치로 되돌린다 */
  function withClass(info, fn) {
    var keep = RULE;
    restClass(info);
    try { return fn(); } finally { RULE = keep; }
  }
  /* 앱 기록에 그 학생 현강 반을 붙여 둠(코치룸 · 학생마다) — 붙은 기록은 어느 화면에서 세도 그 반 기준 · 안 붙은 기록은 지금 스위치 그대로
     bind(data, { lesson | dow }) · bind(data, null) = 꺼짐으로 붙임 · bind(data, function) = 셀 때마다 물어봄(반 일정이 나중에 와도) · 붙인 적 없으면 그대로 */
  var BIND = typeof WeakMap === 'function' ? new WeakMap() : null;
  function bind(data, info) { if (BIND && data && typeof data === 'object') BIND.set(data, typeof info === 'function' ? info : ruleOf(info)); return data; }
  function bound(data) { return !!(BIND && data && typeof data === 'object' && BIND.has(data)); }
  /* 그 기록이 규칙에 맞는 반인가 (20261229f · 서버 note-remind restOf 와 같은 조건) — 앱 달력이 최근 수업 요일(오늘까지 마지막 두 번 중 하나라도)을
     강 번호 0(과제 없는 날)으로 줄 때만 · 수업 요일에도 강 번호가 있으면(수업일에도 과제가 있는 반) 규칙을 쓰지 않음 · 기록이 없으면 그대로 */
  var FIT = typeof WeakMap === 'function' ? new WeakMap() : null;
  function fits(data, R) {
    R = R === undefined ? RULE : R;
    if (!R || !data || typeof data !== 'object' || !Array.isArray(data.calendar)) return true;
    var memo = FIT && FIT.get(data);
    if (memo && (R.dow in memo)) return memo[R.dow];
    var t = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    var ls = data.calendar.filter(function (c) { return c && valid(c.date) && dowOf(c.date) === R.dow && !c.fixed && !c.fromHistory; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var past = ls.filter(function (c) { return c.date <= t; }), pick = (past.length ? past : ls).slice(past.length ? -2 : 0, past.length ? undefined : 2);
    var v = !pick.length ? true : pick.some(function (c) { return !(+c.order > 0); });   /* 둘 중 하나라도 강 번호 0 (온라인 같이 듣는 학생 — 지난 월요일은 온라인 과제일 수 있음) */
    if (FIT) { memo = memo || {}; memo[R.dow] = v; FIT.set(data, memo); }
    return v;
  }
  function under(data, fn) {
    var keep = RULE;
    if (bound(data)) { var b = BIND.get(data); RULE = typeof b === 'function' ? ruleOf(b()) : b; }
    if (RULE && !fits(data, RULE)) RULE = null;
    if (RULE === keep) return fn();
    try { return fn(); } finally { RULE = keep; }
  }
  function copyBind(from, to) { if (bound(from) && to && to !== from && typeof to === 'object') BIND.set(to, BIND.get(from)); return to; }
  /* 기록을 받는 함수는 그 기록에 붙은 반 기준으로 (k = 기록 인자 자리) */
  function byData(fn, k) { return function () { var a = arguments, self = this; return under(a[k], function () { return fn.apply(self, a); }); }; }
  /* 지금 셈의 주말 이름 (ⓘ 글) */
  function wkName() { return RULE ? DOW[(RULE.dow + 6) % 7] + '요일' : '토 · 일'; }
  /* 쉬는 날 — 규칙이 켜졌을 때만 · 앱 달력 강 번호 0 평일 (조교가 고친 칸 · 과제 기록으로 생긴 칸은 아님) */
  function restDay(data, c) { return !!RULE && !!c && valid(c.date) && !isWeekend(c.date) && !(+c.order > 0) && !c.fixed && !c.fromHistory && ordered(data); }
  /* 수업일 D 가 과제 없는 평일인지 — 규칙이 켜졌고 · 평일 수업이고 · 앱 달력이 그날 강 번호를 주지 않음 (1 = 하루 밀기) */
  function shiftOf(lessonDate, data) {
    var d = String(lessonDate || '').slice(0, 10);
    if (!RULE || !valid(d) || calWeekend(d)) return 0;
    var c = ((data && data.calendar) || []).filter(function (x) { return x && x.date === d && +x.order > 0; })[0];
    return c ? 0 : 1;
  }
  /* 진행 중 기간 — 수업일 L · 다음 수업일 next(모르면 '') → { from, to, next, rest } */
  function nextSpan(L, next, data) {
    var s = shiftOf(L, data), from = addDays(L, s);
    return { from: from, to: next ? addDays(next, s - 1) : addDays(from, 6), next: next || '', rest: s && next ? next : '' };
  }
  /* 마감 기간 — 지난 수업일 L 다음 날 ~ 다음 수업일 next (20261229i) · 진행 중 기간(nextSpan)과 같은 수업 사이 · 다음 수업 날 마감도 이 기간
     평일 수업 반(대전 월요일)은 nextSpan 과 같은 날들 · 토 · 일 수업 반은 하루 밀림(수업일 마감 = 다음 수업 「까지」) · 반마다 따로 막지 않음
     문법 영상 한 줄 · 차시별 진도 「이번 수업」 묶음이 같이 씀 · 다음 수업을 모르면 L+1 ~ L+7 */
  function dueSpan(L, next) {
    if (!valid(L)) return null;
    var nx = valid(next) && next > L ? next : '';
    return { from: addDays(L, 1), to: nx || addDays(L, 7), next: nx, last: L };
  }
  function orderDays(data) {
    var by = {};
    ((data && data.calendar) || []).forEach(function (c) { if (c && c.order && valid(c.date)) by[c.order] = c.date; });
    return by;
  }
  /* 과제 날짜 { date, how: 'order' | 'title' | 'sub' } */
  function hwDateOf(h, byOrder) {
    if (h && h.order && byOrder && byOrder[h.order]) return { date: byOrder[h.order], how: 'order' };
    var sub = kstDay(h && h.submittedAt), td = titleDate(h && h.title, sub);
    if (td) return { date: td, how: 'title' };
    return { date: valid(sub) ? sub : '', how: 'sub' };
  }
  /* 늦게 낸 과제 — 20270102a 앱 판정(history.late = 앱 isLate · true/false)이 있으면 그대로 · 없을 때(옛 기록)만 과제 날짜 다음 날보다 뒤에 냄
     예전엔 앱이 「정시」(late false)라 해도 과제 날짜를 강 번호 · 제목으로 다시 짐작해 날짜 비교로 「늦게」를 붙였다
     → 번호 바꾸기(앱 계정 다시 잇기)로 강 번호가 다시 매겨진 학생은 짐작한 과제 날짜가 더 앞 날이 되어 정시 제출이 「지각」으로 보임 */
  function lateOf(h, date) {
    if (h && typeof h.late === 'boolean') return h.late;
    if (h && h.late) return true;
    var sub = kstDay(h && h.submittedAt);
    return !!(valid(sub) && valid(date) && sub > addDays(date, 1));
  }
  /* 달력을 과제 기록에 맞춘다 — 결과는 기억해 둔다 (같은 data 를 여러 번 센다) */
  var NORM = typeof WeakMap === 'function' ? new WeakMap() : null;
  function normalize(data) {
    if (!data || data._norm || !(data.history || data.recent)) return data;
    var nk = RULE ? 'r' + RULE.dow : '-';                            /* 스위치마다 따로 기억 (주말 판단이 달라짐 · 20261229e) */
    if (NORM && NORM.has(data) && NORM.get(data)[nk]) return NORM.get(data)[nk];
    var byOrder = orderDays(data), groups = {};
    (data.history || data.recent || []).forEach(function (h) {
      if (!h || !h.submittedAt) return;
      var d = hwDateOf(h, byOrder);
      if (!valid(d.date) || d.how === 'sub') return;              /* 날짜를 모르면 달력을 건드리지 않는다 */
      (groups[d.date] = groups[d.date] || []).push(h);
    });
    var cal = (data.calendar || []).map(function (c) {
      var g = c && groups[c.date];
      if (!g || c.fixed || isWeekend(c.date)) return c;
      var allLate = g.every(function (h) { return lateOf(h, c.date); });
      var st = allLate ? 'late' : 'onTime';
      if (c.status === st) return c;
      if (c.status === 'onTime' || c.status === 'late') return c;          /* 20270102a — 앱이 정한 정시 · 늦게는 그대로(앱 달력 = 앱 판정) · 안 낸 칸만 과제 기록으로 채움 */
      var x = {}; Object.keys(c).forEach(function (k) { x[k] = c[k]; });
      x.status = c.status === 'none' || c.status === 'wait' || c.status === 'onTime' ? st : c.status;
      return x;
    });
    var have = {};
    cal.forEach(function (c) { if (c) have[c.date] = 1; });
    Object.keys(groups).forEach(function (d) {
      if (have[d] || isWeekend(d)) return;
      var g = groups[d];
      cal.push({ date: d, order: g[0].order || 0, status: g.every(function (h) { return lateOf(h, d); }) ? 'late' : 'onTime', fromHistory: true });
    });
    var out = {};
    Object.keys(data).forEach(function (k) { out[k] = data[k]; });
    out.calendar = cal;
    out._norm = true;
    if (NORM) { var nm = NORM.get(data) || {}; nm[nk] = out; NORM.set(data, nm); }
    return copyBind(data, out);
  }

  /* 수정값 덮기 — data 는 그대로 두고 calendar 만 새로 (그날 앱 칸이 없으면 새 칸) */
  var FIX_OK = { onTime: 1, late: 1, none: 1, exempt: 1 };
  function withFix(data, fix) {
    if (!data || !fix || typeof fix !== 'object') return data;
    var keys = Object.keys(fix).filter(function (k) { return valid(k) && FIX_OK[fix[k]]; });
    if (!keys.length) return data;
    var out = {}, seen = {};
    Object.keys(data).forEach(function (k) { out[k] = data[k]; });
    out.calendar = (data.calendar || []).map(function (c) {
      if (!c || !fix[c.date] || !FIX_OK[fix[c.date]]) return c;
      seen[c.date] = 1;
      var x = {}; Object.keys(c).forEach(function (k) { x[k] = c[k]; });
      x.status = fix[c.date];
      x.fixed = 1;                                       /* 조교가 고친 칸 — 과제 날짜 맞추기(normalize)가 건드리지 않는다 */
      return x;
    });
    keys.forEach(function (k) { if (!seen[k]) out.calendar.push({ date: k, order: 0, status: fix[k], fixed: 1 }); });
    return copyBind(data, out);
  }
  /* 집계 중인 날인지 (sync-pend.js 가 없으면 늘 아님) */
  /* 20270102a — 과제 없는 칸 한 곳: 앱 달력에서 강 번호 없는(order 0) 「none」 = 그날 숙제가 없는 날(앱 generateCalendarData: 숙제 없는 날 lectureOrder null · 빠진 숙제는 강 번호가 붙은 missed)
     → 어떤 반이든 미제출(✕)로 세지 않는다 · 칸은 빈칸(off) · 제출 일수 · 누적 · 반 한눈에 · 과제 현황 명단 모두 이 판정 · 조교가 고친 칸 · 과제 기록으로 생긴 칸은 그대로 */
  function noHw(c) { return !!c && c.status === 'none' && !(+c.order > 0) && !c.fixed && !c.fromHistory; }
  function pendOf(data, iso, today) { return !!(global.SyncPend && data && data.syncAt && SyncPend.isPend(iso, data.syncAt, today)); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* data = app-report 의 data · from ~ to = 과제 기간 · today = 오늘(한국 날짜) */
  function compute(data, from, to, today, opt) {
    if (!data || !valid(from) || !valid(to) || to < from) return null;
    var restAt = RULE && opt && valid(opt.rest) ? opt.rest : '';
    data = normalize(data);
    var cal = {}, lec = {}, dateOfOrder = {};
    (data.calendar || []).forEach(function (c) {
      if (!c || !valid(c.date)) return;
      cal[c.date] = c;
      if (c.order) dateOfOrder[c.order] = c.date;
    });
    (data.lectures || []).forEach(function (l) { if (l && l.order) lec[l.order] = l; });

    var days = [], hwDone = 0, hwOnTime = 0, hwDays = 0, lecDone = 0, lecDays = 0, wkDays = 0, wkDone = 0, subs = subDaysOf(data);
    var start = valid(data.startOn) ? data.startOn : '', newDays = 0;
    for (var d = from, k = 0; d <= to && k < 31; d = addDays(d, 1), k++) {
      var c = cal[d] || null;
      if (start && d < start) {
        newDays++;
        days.push({ date: d, dow: DOW[new Date(d + 'T00:00:00Z').getUTCDay()], hw: 'new', lec: 'new', weekend: isWeekend(d) });
        continue;
      }
      /* 쉬는 날 (20261229b) — 앱 달력 강 번호 0 · 기간 끝 평일 수업일 — 칸 없음 · 세지 않음 */
      if (!isWeekend(d) && ((c && restDay(data, c)) || (d === restAt && !(c && (+c.order > 0 || c.fixed))))) {
        days.push({ date: d, dow: DOW[new Date(d + 'T00:00:00Z').getUTCDay()], hw: 'off', lec: 'off', rest: true });
        continue;
      }
      if (isWeekend(d)) {
        /* 토 · 일 = 주중 복습 — 세지 않는다 (제출 기록이 있으면 ✓ 만) */
        var wd = !(today && d > today) && submittedOn(c, subs, d);
        wkDays++; if (wd) wkDone++;
        days.push({ date: d, dow: DOW[new Date(d + 'T00:00:00Z').getUTCDay()], hw: wd ? 'wkDone' : 'wk', lec: 'wk', weekend: true });
        continue;
      }
      var future = !!today && d > today, isToday = !!today && d === today;
      var hw = future ? 'future' : !c || noHw(c) ? 'off' : (c.status === 'onTime' ? 'onTime' : c.status === 'late' ? 'late' : c.status === 'exempt' ? 'exempt' : c.status === 'wait' ? 'wait' : 'none');
      /* 집계 중 (20261222h · sync-pend.js) — 앱 기록을 받은 날 뒤 · 오늘 앞 평일의 안 낸 칸 · ✕ 대신 「집계 중」 · 세지 않음 */
      if (hw === 'none' && !c.fixed && pendOf(data, d, today)) hw = 'wait';
      var L = c && c.order ? lec[c.order] : null;
      var lv = future ? 'future' : !c || !c.order || !L ? 'off' : (L.videosTotal > 0 && L.videosDone >= L.videosTotal ? 'done' : 'todo');
      /* 오늘 — 마감 전 · 아직이면 세지 않는다 (냈으면 · 다 봤으면 센다) */
      if (isToday && hw === 'none') hw = 'today';
      if (isToday && lv === 'todo') lv = 'today';
      if (hw === 'wait' && lv === 'todo') lv = 'wait';
      if (hw !== 'off' && hw !== 'future' && hw !== 'exempt' && hw !== 'today' && hw !== 'wait') { hwDays++; if (hw === 'onTime' || hw === 'late') hwDone++; if (hw === 'onTime') hwOnTime++; }
      if (lv === 'done' || lv === 'todo') { lecDays++; if (lv === 'done') lecDone++; }
      /* 오늘 칸 — 아직 안 냈고 받은 지 1시간이 넘었으면 「오늘」 밑에 작게 「집계 중」(표시만 · 셈은 그대로 · SyncPend.todayWait) */
      var tw = hw === 'today' && !!(global.SyncPend && SyncPend.todayWait && data.syncAt && SyncPend.todayWait(data, data.syncAt, today));
      days.push({ date: d, dow: DOW[new Date(d + 'T00:00:00Z').getUTCDay()], hw: hw, lec: lv, tw: tw });
    }

    /* 그 기간 과제의 평균 정답률 — 과제 날짜(강 번호의 날짜 → 과제 이름 안의 날짜 → 낸 날)로 기간 안인지 본다 */
    var rates = [];
    (data.history || data.recent || []).forEach(function (h) {
      if (!h || h.correctRate == null) return;
      var day = hwDateOf(h, dateOfOrder).date;
      if (day >= from && day <= to) rates.push(Number(h.correctRate));
    });
    var rate = rates.length ? Math.round(rates.reduce(function (a, b) { return a + b; }, 0) / rates.length) : null;
    /* 오답정리 · 지문 장악 평균 (20261121a · 앱 점수 wa · tc 가 있을 때만 · 그 기간 낸 숙제) */
    var was = [], tcs = [];
    (data.history || data.recent || []).forEach(function (h) {
      if (!h || !h.submittedAt) return;
      var day = hwDateOf(h, dateOfOrder).date;
      if (day < from || day > to) return;
      if (typeof h.wa === 'number') was.push(h.wa);
      if (typeof h.tc === 'number') tcs.push(h.tc);
    });
    var mean = function (v) { return v.length ? Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length) : null; };

    return { from: from, to: to, days: days, hwDone: hwDone, hwOnTime: hwOnTime, hwDays: hwDays, lecDone: lecDone, lecDays: lecDays, rate: rate, wa: mean(was), tc: mean(tcs),
             wkDays: wkDays, wkDone: wkDone, newDays: newDays,
             allNew: newDays > 0 && !days.some(function (x) { return x.hw !== 'new' && !x.weekend && !x.rest; }),
             any: hwDays > 0 || lecDays > 0 };
  }

  /* 그 수업 전 일주일 — 수업일 D → { from: D-7, to: D-1, lesson: D } */
  function lastWeek(lessonDate, data) {
    var d = String(lessonDate || '').slice(0, 10);
    if (!valid(d)) return null;
    if (shiftOf(d, data)) return { from: addDays(d, -6), to: d, lesson: d, rest: d };       /* 평일 수업 반 — 지난 수업 다음 날 ~ 수업일 (20261229b) */
    return { from: addDays(d, -7), to: addDays(d, -1), lesson: d };
  }

  /* 앱 기록의 첫 날 (날짜별 기록 중 가장 이른 날) — 없으면 '' */
  function startOf(data) {
    var first = '';
    ((data && data.calendar) || []).forEach(function (c) { if (c && valid(c.date) && (!first || c.date < first)) first = c.date; });
    return first;
  }

  /* 전체 누적 — 시작일 ~ to (과제 제출 · 정시 · 강의 시청 %, 강의가 있던 날이 없으면 lec = null) · 토 · 일(주중 복습)은 세지 않는다 */
  function cumulative(data, to, today) {
    if (!data || !valid(to)) return null;
    data = normalize(data);
    var lec = {};
    (data.lectures || []).forEach(function (l) { if (l && l.order) lec[l.order] = l; });
    var days = 0, done = 0, onTime = 0, lDays = 0, lDone = 0, start = valid(data.startOn) ? data.startOn : '';
    (data.calendar || []).forEach(function (c) {
      if (!c || !valid(c.date) || c.date > to || (today && c.date > today) || isWeekend(c.date) || c.status === 'exempt' || (start && c.date < start)) return;
      if (c.status === 'wait' || (c.status === 'none' && !c.fixed && pendOf(data, c.date, today))) return;      /* 집계 중 — 세지 않음 (20261222h) */
      if (restDay(data, c) || noHw(c)) return;                                                              /* 쉬는 날 — 세지 않음 (20261229b) · 과제 없는 칸(20270102a) */
      var sub = c.status === 'onTime' || c.status === 'late', isToday = !!today && c.date === today;
      var L = c.order ? lec[c.order] : null, seen = !!L && L.videosTotal > 0 && L.videosDone >= L.videosTotal;
      /* 오늘 — 마감 전이라 아직이면 세지 않는다 (20261031v) */
      if (!(isToday && !sub)) {
        days++;
        if (sub) done++;
        if (c.status === 'onTime') onTime++;
      }
      if (L && !(isToday && !seen)) { lDays++; if (seen) lDone++; }
    });
    var pct = function (a, b) { return b ? Math.round(a / b * 100) : 0; };
    return { hw: pct(done, days), onTime: pct(onTime, days), lec: lDays ? pct(lDone, lDays) : null, days: days };
  }

  /* 레포트 한 편의 앱 과제 — 수업일 D 기준 D-7 ~ D-1 표(w) · 전체 누적(total, 시작일 ~ D-1) · 첫 주(first) */
  function forLesson(data, lessonDate, today) {
    var p = lastWeek(lessonDate, data);
    if (!p || !data) return null;
    var start = startOf(data);
    var hwTo = p.rest ? addDays(p.to, -1) : p.to;                       /* 기간 끝 수업일(쉬는 날)은 빼고 본다 (20261229b) */
    p.newStudent = valid(data.startOn) && data.startOn > hwTo;          /* 수강 시작일 뒤 첫 레포트 (20261031q) */
    p.first = p.newStudent || !start || start > hwTo;
    p.w = p.first ? null : compute(data, p.from, p.to, today, { rest: p.rest });
    p.total = p.first ? null : cumulative(data, p.to, today);
    return p;
  }

  /* 누적 추이용 — 제출한 날 / 과제가 있던 날 (%) */
  /* 과제 칩 색 — 비율로 (20261031g): 100% 초록 ok · 50% 이상(60~80%) 파랑 mid · 0% 초과(20~40%) 주황 low · 0% 빨강 zero
     (5일 기준이면 5일 초록 · 3~4일 파랑 · 1~2일 주황 · 0일 빨강 — 「오늘」 · 레포트 발송 · 과제 상세가 같이) */
  function tone(done, days) { var r = days ? done / days : 0; return r >= 1 ? 'ok' : r >= 0.5 ? 'mid' : r > 0 ? 'low' : 'zero'; }
  function hwRate(w) { return w && w.hwDays ? Math.round(w.hwDone / w.hwDays * 100) : null; }

  var WAIT_TIP = '집계 중 — 앱 기록을 아직 받지 못한 날';
  var HW_MARK = { onTime: '●', late: '△', none: '✕', exempt: '면제', future: '·', off: '', today: '오늘', wait: '집계 중' };
  var HW_TIP = { onTime: '정시 제출', late: '지각 제출', none: '미제출', exempt: '면제(셈에서 뺌)', future: '아직', off: '과제 없음', wk: '과제 없는 주말(세지 않음)', wkDone: '주말 · 냄 ✓(세지 않음)', today: '오늘 — 밤 12시 마감 전 (아직 세지 않음)', wait: WAIT_TIP };
  var LEC_MARK = { done: '✓', todo: '–', future: '·', off: '', today: '오늘', wait: '' };
  var LEC_TIP = { done: '강의 영상을 다 봄', todo: '아직 안 봄', future: '아직', off: '강의 없음', today: '오늘 — 아직 세지 않음', wait: WAIT_TIP };
  /* 20261203c · 스위치 vid2(migration-136) — 날짜마다 두 줄: 📝 과제 + 🎬 영상(✓ 시청 · ✕ 미시청 · 강의 없는 날 빈칸 · 오늘은 「오늘」)
     계산은 그대로(lecDone/lecDays) · 꺼져 있으면 20261130a 화면(한 줄 「🎬 영상 열어 봄」) 그대로 */
  var LEC2_MARK = { done: '✓', todo: '✕', future: '', off: '', today: '오늘', wait: '' };
  var LEC2_TIP = { done: '시청 (앱에서 영상을 연 기록)', todo: '미시청', future: '아직', off: '강의 없는 날', today: '오늘 — 아직 세지 않음', wait: WAIT_TIP };
  var LEGEND2 = '📝 과제: ● 정시 제출 △ 지각 제출 ✕ 미제출 / 🎬 영상: ✓ 시청 ✕ 미시청 · 빈칸은 강의 없는 날 / 오늘은 밤 12시 마감 전이라 「오늘」(세지 않음) / ' +
                '수업 = 현강 수업일 · 어휘 = 주말 어휘 과제(냈으면 ✓ · 숫자에 안 셈) · 복습 = 과제 없는 날 — 셈에 넣지 않아요. 시청 = 앱에서 영상을 연 기록 기준';
  /* ⓘ 글 (20261217e) · 7칸(20261229g) — 수업 · 어휘 · 복습 한 줄 */
  var TIP = '과제: ● 정시 제출 · △ 지각 제출 · ✕ 미제출\n영상: ✓ 시청 · ✕ 미시청 · 빈칸은 강의 없는 날\n수업 = 현강 수업일 · 어휘 = 주말 어휘 과제(냈으면 ✓ · 숫자에 안 셈) · 복습 = 과제 없는 날\n「오늘」은 밤 12시 마감 전이라 아직 세지 않아요\n과제 칸을 누르면 그날 활동을 볼 수 있어요';
  function vid2() { return true; }   /* 날짜별 영상 두 줄 — 늘 켜짐 (20261204a · 허브는 스위치 없음 · 되돌리기 git revert) */
  /* 「과제 n/n일 · 영상 n/n일 시청」 — 홈 · 구간 카드 · 알림톡 미리보기 숫자 · 코치룸 미리보기가 같이 */
  function sumText(w) { return w ? '과제 ' + w.hwDone + '/' + w.hwDays + '일 · 영상 ' + w.lecDone + '/' + w.lecDays + '일 시청' : ''; }

  function md(iso) { return (+iso.slice(5, 7)) + '/' + (+iso.slice(8, 10)); }

  /* 🎬 앱 강의 영상 한 줄 (20261130a) — 날짜 칸이 아니라 강(회차) 기준 · 「시청」이 아니라 「열어 봄」(앱은 영상 화면을 열기만 해도 기록)
     n = 영상을 다 열어 본 강 · m = 그 기간 숙제가 걸린 강(= 예전 「n/m일 시청」과 같은 수 · 계산 그대로) · 언제 열었는지는 앱이 아직 안 보냄
     러닝노트 레포트 7칸 표 · 과제 탭 · 온라인 완주 달력 · 기록이 같이 쓴다 */
  var VID_NOTE = '언제 열었는지는 아직 앱에서 받지 못함';
  function vidLineHtml(done, total, pending) {
    var v = pending && !total ? '<span class="aw-vid__v aw-vid__v--wait">아직 강의 전</span>'
      : total ? '<span class="aw-vid__v num">강의 ' + done + '/' + total + '개</span>' : '<span class="aw-vid__v aw-vid__v--wait">이 기간 강의 영상 없음</span>';
    return '<p class="aw-vid"><span class="aw-vid__k">🎬 영상 열어 봄</span>' + v + '<small class="aw-vid__n">강(회차) 기준 · ' + VID_NOTE + '</small></p>';
  }

  /* opt.pending — 진행 중 기간: 과제 · 강의가 있는 날이 아직 없으면 「0/0일」 대신 「아직 과제 시작 전」 · 「아직 강의 전」
     20261217e (팀 피드백 · 평일만) — 칸은 월~금만(토 · 일 칸 없음 · 계산 w 는 그대로 · 토 · 일은 원래 세지 않음)
       기호 설명 문단 · 「과제 칸을 누르면 …」 문장 없앰 → 왼쪽 위 작은 ⓘ(tip.js · opt.noTip 이면 부르는 쪽 제목 옆) · 누르는 기능 그대로
       opt.noSum — 오른쪽 「n/n일 제출」 · 「n/n일 시청」 없이(위 원형과 같은 숫자 · 레포트 「지난주 과제」) */
  function wdays(w) { return w.days.filter(function (d) { return !d.weekend && !d.rest; }); }
  function tipText(w) { return TIP + (w.days.some(function (d) { return d.hw === 'exempt'; }) ? '\n「면제」인 날은 제출 수에 넣지 않아요' : '') +
    (w.days.some(function (d) { return d.hw === 'wait'; }) ? '\n「집계 중」은 앱 기록을 아직 받지 못한 날이라 제출 수에 넣지 않아요' : ''); }
  function corner(w, opt) { return '<span class="aw-head aw-corner">' + (opt && opt.noTip || !global.InfoTip ? '' : global.InfoTip.btn(tipText(w), '과제 · 영상 표')) + '</span>'; }
  function tableHtml(w, opt) {
    if (!w) return '';
    /* 월 ~ 일 7칸 (20261229f · DayCell.fit) — 과제 없는 날(주말 · 쉬는 날 · 기간 밖)은 「수업」 · 「어휘」 · 「복습」 · 빈칸 한 칸(두 줄 차지) · 숫자는 w 그대로
       어휘 · 복습은 앱 달력 따라(20261229g · opt.ord 또는 DayCell.ordAt)
       과제일이 한 주를 넘는 기간(DayCell.fit null)은 예전처럼 과제일만 */
    var DC = global.DayCell, lessonAt = (opt && opt.lesson) || (DC && DC.lessonAt);
    var pending = !!(opt && opt.pending), noSum = !!(opt && opt.noSum), days = (DC && DC.fit(w.days, function (d) { return !d.weekend && !d.rest; })) || wdays(w);
    var rl = (opt && opt.rateLabel) || '정답률';        /* 온라인 첫 화면 「이번 주 정답률」 (이름에 기간 · 20261205a) */
    var cols = 'grid-template-columns: 30px repeat(' + days.length + ', minmax(0, 1fr))' + (noSum ? '' : ' auto');
    function cells(kind) {
      return days.map(function (d) {
        if (d.out || d.weekend || d.rest) {
          if (kind !== 'hw') return '';
          var les = lessonAt ? lessonAt(d.date) : null, o = DC.off({ lesson: les, date: d.date, out: !!d.out, weekend: d.out ? isWeekend(d.date) : !!d.weekend, ord: opt && opt.ord, done: d.hw === 'wkDone' });
          return '<span class="aw-cell aw-wk aw-wk--' + o.k + (d.out ? ' aw-wk--out' : '') + '" title="' + esc(md(d.date) + ' ' + (d.out ? '이 기간 밖' + (o.t ? ' · ' + o.tip : '') : o.tip)) + '">' +
                 (o.t ? esc(o.t) + (o.sub ? '<b>' + esc(o.sub) + '</b>' : '') : '<span class="aw-blank" aria-hidden="true"></span>') + '<span class="sr-only">' + esc(o.tip) + '</span></span>';
        }
        if (d.hw === 'new') {
          return kind === 'hw' ? '<span class="aw-cell aw-new" title="' + esc(md(d.date) + ' 신입생 — 수강 시작 전 (세지 않음)') + '">신입생</span>'
            : '<span class="aw-cell aw-lec aw-lec--new"><span class="aw-blank" aria-hidden="true"></span><span class="sr-only">신입생</span></span>';
        }
        var two = vid2(), v = d[kind], mark = kind === 'hw' ? HW_MARK[v] : (two ? LEC2_MARK : LEC_MARK)[v], tip = kind === 'hw' ? HW_TIP[v] : (two ? LEC2_TIP : LEC_TIP)[v];
        /* 과제 칸(●·△·✕·오늘)을 누르면 그날 하루 활동 · 숙제 카드가 아래로 (20261121a · hub.js · hw-card.js) */
        var tap = kind === 'hw' && (v === 'onTime' || v === 'late' || v === 'none' || v === 'today');
        return '<span class="aw-cell aw-' + kind + ' aw-' + kind + '--' + v + '" title="' + esc(md(d.date) + ' ' + tip) + '"' +
               (tap ? ' data-awd="' + d.date + '" role="button" tabindex="0" aria-expanded="false"' : '') + '>' +
               (mark || '<span class="aw-blank" aria-hidden="true"></span>') + (kind === 'hw' && v === 'today' && d.tw && global.SyncPend ? SyncPend.todaySub() : '') +
               '<span class="sr-only">' + esc(tip + (kind === 'hw' && v === 'today' && d.tw ? ' · ' + WAIT_TIP : '')) + '</span></span>';
      }).join('');
    }
    var head = corner(w, opt) + days.map(function (d) { return '<span class="aw-head aw-day' + (d.out ? ' aw-day--out' : '') + '"><b class="num">' + md(d.date).split('/')[1] + '</b>' + (d.dow || DOW[new Date(d.date + 'T00:00:00Z').getUTCDay()]) + '</span>'; }).join('') + (noSum ? '' : '<span class="aw-head"></span>');
    if (vid2()) {
      try { return twoRowHtml(w, pending, cols, cells, opt, head); } catch (e) { if (global.MH_FLAGS && typeof global.MH_FLAGS.err === 'function') global.MH_FLAGS.err('ui_vid2'); }
    }
    return '<div class="aw" role="group" aria-label="' + esc(md(w.from) + '~' + md(w.to) + ' 과제 · 영상') + '">' +
      '<div class="aw-grid aw-grid--one" style="' + cols + '">' + head +
        '<span class="aw-label">과제</span>' + cells('hw') + (noSum ? '' : hwSum(w, pending, opt)) +
      '</div>' +
      (w.allNew ? '' : vidLineHtml(w.lecDone, w.lecDays, pending)) +
      '<div class="hwx" data-hwx hidden></div>' +
    '</div>';
  }

  /* 기호 설명 — ⓘ 작은 창(tip.js) · 문단은 없앰 (20261217e) · legendHtml 은 예전 부르는 곳 그대로 두려고 남김 */
  function legendHtml(t, opt) {
    if (opt && opt.fold) return '<details class="aw-legend aw-legend--fold"><summary>ⓘ 기호 설명</summary><p>' + esc(t) + '</p></details>';
    return '<p class="aw-legend">' + esc(t) + '</p>';
  }
  function hwSum(w, pending, opt) {
    var rl = (opt && opt.rateLabel) || '정답률';
    return w.allNew ? '<span class="aw-sum aw-sum--new">신입생</span>'
      : pending && !w.hwDays ? '<span class="aw-sum aw-sum--wait">' + (global.SyncPend && SyncPend.weekWait(w.days) ? SyncPend.WEEK : '아직 과제 시작 전') + '</span>'     /* 20261222i — 칸이 모두 집계 중 · 오늘이면 */
      : '<span class="aw-sum aw-sum--' + tone(w.hwDone, w.hwDays) + ' num">' + w.hwDone + '/' + w.hwDays + '일 제출' + (w.rate != null ? '<small>' + esc(rl) + ' ' + w.rate + '%</small>' : '') +
        (w.wa != null || w.tc != null ? '<small class="aw-sum__sc">' + [w.wa != null ? '오답정리 평균 ' + w.wa + '점' : '', w.tc != null ? '지문 장악 평균 ' + w.tc + '점' : ''].filter(Boolean).join(' · ') + '</small>' : '') + '</span>';
  }
  function twoRowHtml(w, pending, cols, cells, opt, head) {
    var noSum = !!(opt && opt.noSum);
    return '<div class="aw aw--vid2" role="group" aria-label="' + esc(md(w.from) + '~' + md(w.to) + ' 과제 · 영상') + '">' +
      '<div class="aw-grid" style="' + cols + '">' + head +
        '<span class="aw-label">과제</span>' + cells('hw') + (noSum ? '' : hwSum(w, pending, opt)) +
        '<span class="aw-label">영상</span>' + cells('lec') +
        (noSum ? '' : w.allNew ? '<span class="aw-sum aw-sum--new">신입생</span>'
          : pending && !w.lecDays ? '<span class="aw-sum aw-sum--wait">아직 강의 전</span>'
          : '<span class="aw-sum num">' + w.lecDone + '/' + w.lecDays + '일 시청</span>') +
      '</div>' +
      '<div class="hwx" data-hwx hidden></div>' +
    '</div>';
  }

  global.AppWeek = { monOf: monOf, weekNow: weekNow, compute: byData(compute, 0), tableHtml: tableHtml, vidLineHtml: vidLineHtml, VID_NOTE: VID_NOTE, vid2: vid2, sumText: sumText, LEGEND2: LEGEND2, TIP: TIP, legendHtml: legendHtml, hwRate: hwRate, tone: tone, LEGEND: LEGEND, HW_MARK: HW_MARK, HW_TIP: HW_TIP,
                     lastWeek: byData(lastWeek, 1), startOf: startOf, cumulative: byData(cumulative, 0), forLesson: byData(forLesson, 0),
                     isWeekend: isWeekend, subDaysOf: subDaysOf, withFix: withFix, restDay: byData(restDay, 0), shiftOf: byData(shiftOf, 1), nextSpan: byData(nextSpan, 2), dueSpan: dueSpan, restClass: restClass, restOn: restOn, ruleOf: ruleOf, hwDayOf: hwDayOf, countFrom: countFrom, withClass: withClass, calWeekend: calWeekend, wkName: wkName,
                     bind: bind, under: under, copyBind: copyBind, fits: fits,
                     normalize: byData(normalize, 0), hwDateOf: hwDateOf, orderDays: orderDays, lateOf: lateOf, noHw: noHw, cleanTitle: cleanTitle, partOf: partOf, genreOf: genreOf, kstDay: kstDay, titleDate: titleDate };

})(window);
