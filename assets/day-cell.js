/* 과제 달력 칸 — 월 화 수 목 금 토 일 7칸 (20261229f) · 보이는 모양만 · 셈 없음
   현강(AppWeek) · 온라인(OnlineRun) 화면이 같이 쓰는 한 곳 — 두 벌 없음
   - 머리글 · 한 주 날짜 · 한 달 앞 빈칸 · 뒤 빈칸 · 기간 칸을 월 ~ 일 한 줄에 놓기(fit)
   - 과제 없는 날 칸 하나(off · 20261229g 앱 달력 따라) — 현강 수업일 「수업」 + 출결(휴강)
       · 앱 달력에 강 번호가 있는 주말(주말 어휘 테스트) 「어휘」(냈으면 「어휘 ✓」 · 정시 / 늦게 구분 없음 · ✕ 없음)
       · 강 번호 0 · 달력에 없는 날(공휴일 · 앱 기록 없는 학생 주말 포함) 회색 「복습」(✓ · ✕ 없음 · 낸 기록이 있어도 「복습」만)
       · 이 기간 밖 평일은 빈칸(흐리게)
   무엇이 과제일인지 · 제출 일수 · 미제출 · 연속 같은 숫자는 여기서 정하지 않는다 (AppWeek · OnlineRun 그대로) */
(function (global) {
  'use strict';
  var WK = ['월', '화', '수', '목', '금', '토', '일'];
  var ATT = { attend: '출석', late: '지각', absent: '결석', makeup: '보강' };
  var VOCAB_TIP = '주말 어휘 과제 · 냈으면 ✓ · 제출 일수 · 연속에는 넣지 않아요';
  var ONLINE_TIP = '주말 어휘 과제 · 냈으면 ✓ · 제출 수 · 구간 · 연속은 주중(월~금)만 세요';
  var REST_TIP = '과제 없는 날(복습) · 세지 않아요';
  /* 기호 설명 한 줄 — 현강 · 온라인 같은 말 (20261229g) */
  var LEGEND = '● 정시 · △ 지각 · ✕ 미제출 · 수업 · 어휘 = 주말 어휘 과제(냈으면 ✓ · 숫자에 안 셈) · 복습 = 과제 없는 날';

  /* 앱 달력 강 번호 — data(앱 기록 · 옛 기록 old 포함) → function(date) → 그날 강 번호가 있으면 true · 표시만 */
  var ORD = typeof WeakMap === 'function' ? new WeakMap() : null;
  function ordOf(data) {
    if (!data || typeof data !== 'object') return function () { return false; };
    var f = ORD && ORD.get(data);
    if (f) return f;
    var m = {}, last = '', old = data.old && typeof data.old === 'object' ? data.old : {};
    [].concat(old.calendar || [], data.calendar || []).forEach(function (c) {
      if (!c || !c.date) return;
      var k = String(c.date).slice(0, 10);
      if (+c.order > 0) m[k] = 1;
      if (!c.fixed && k > last) last = k;
    });
    f = function (d) { return !!m[String(d || '').slice(0, 10)]; };
    f.last = last;                                     /* 앱 달력 마지막 날 — 그 뒤(아직 기록 없는 날)는 빈칸 (20261229h) */
    if (ORD) ORD.set(data, f);
    return f;
  }
  /* 주말 어휘 냈나 — 앱 기록 날짜 기준(20261229h) · 그날 강 번호의 과제를 냈거나 · 그날 칸이 냄이거나 · 같은 주말 다른 날(토 ↔ 일 · 강 번호 0)에 냈으면 ✓ */
  var DONE = typeof WeakMap === 'function' ? new WeakMap() : null;
  function doneOf(data) {
    if (!data || typeof data !== 'object') return function () { return false; };
    var f = DONE && DONE.get(data);
    if (f) return f;
    var cal = {}, sub = {}, OK = { onTime: 1, late: 1 };
    (data.calendar || []).forEach(function (c) { if (c && c.date) cal[String(c.date).slice(0, 10)] = c; });
    (data.history || data.recent || []).forEach(function (h) { if (h && +h.order > 0 && h.submittedAt) sub[+h.order] = 1; });
    f = function (d) {
      var c = cal[d];
      if (!c || !(+c.order > 0)) return false;
      if (OK[c.status] || sub[+c.order]) return true;
      var w = dowOf(d), o2 = w === 6 ? plus(d, 1) : w === 0 ? plus(d, -1) : '', c2 = o2 && cal[o2];
      return !!(c2 && !(+c2.order > 0) && OK[c2.status]);
    };
    if (DONE) DONE.set(data, f);
    return f;
  }

  function plus(d, n) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function dowOf(d) { return new Date(String(d).slice(0, 10) + 'T00:00:00Z').getUTCDay(); }
  function monOf(d) { return plus(String(d).slice(0, 10), -((dowOf(d) + 6) % 7)); }
  function week(mon) { var o = []; for (var i = 0; i < 7; i++) o.push(plus(mon, i)); return o; }
  function lastDay(ym) { return new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate(); }
  /* 한 달 칸 — 1일 앞 빈칸(월요일부터) · 마지막 줄 뒤 빈칸 */
  function lead(ym) { return (dowOf(ym + '-01') + 6) % 7; }
  function tail(ym) { return (7 - (lead(ym) + lastDay(ym)) % 7) % 7; }
  function monthDates(ym) { var o = []; for (var d = 1, n = lastDay(ym); d <= n; d++) o.push(ym + '-' + (d < 10 ? '0' : '') + d); return o; }
  function head(cls) { return WK.map(function (w, i) { return '<span class="' + cls + (i > 4 ? ' ' + cls + '--we' : '') + '">' + w + '</span>'; }).join(''); }

  /* 기간 칸(날짜 오름차순) → 월 ~ 일 7칸 · 기준 주 = 첫 과제일(isHw)이 든 주 · 그 주 밖 날짜(기간 앞뒤)는 { date, out: true }
     과제일이 그 주를 넘으면(두 주 넘는 기간) null — 부르는 쪽이 예전 모양 그대로 */
  function fit(list, isHw) {
    list = list || [];
    var hw = list.filter(isHw || function () { return true; });
    var a = hw.length ? hw[0].date : (list[0] && list[0].date);
    if (!a) return null;
    var mon = monOf(a), sun = plus(mon, 6);
    if (hw.some(function (x) { return x.date < mon || x.date > sun; })) return null;
    var by = {};
    list.forEach(function (x) { if (x && x.date) by[x.date] = x; });
    return week(mon).map(function (d) { return by[d] || { date: d, out: true }; });
  }

  /* 과제 없는 날 칸 — o: { lesson: null | { canceled, att }, date, ord, weekend, out, done, online } → { k: 'class' | 'vocab' | 'rest' | 'blank', t, sub, tip }
     ord = 그날 앱 달력 강 번호가 있나(true · false) 또는 date → true · false 함수 · 안 주면 DayCell.ordAt(러닝노트가 넣는 그 학생 앱 달력)
     weekend = 과제 없는 주말(부르는 쪽 AppWeek.isWeekend · 안 주면 date 의 토 · 일) · 「어휘」는 강 번호 있는 주말만 · 셈과 상관없음 */
  function off(o) {
    o = o || {};
    var DC = global.DayCell || {};
    var ordF = o.ord !== undefined ? o.ord : DC.ordAt;
    var ord = typeof ordF === 'function' ? (o.date ? !!ordF(o.date) : false) : !!ordF;
    var last = o.last !== undefined ? o.last : (typeof ordF === 'function' && ordF.last) || (DC.ordAt && DC.ordAt.last) || '';
    /* 냈나 — 현강은 앱 기록 날짜 기준(토 · 일 어느 날 냈어도 · doneOf) · 온라인은 부르는 쪽 값 그대로 */
    var doneF = o.doneF !== undefined ? o.doneF : DC.doneAt;
    var dn = !!o.done || (!o.online && ord && typeof doneF === 'function' && o.date ? !!doneF(o.date) : false);
    if (o.lesson) {
      /* 수업일에 셈 안 하는 과제(주말 어휘)가 있으면 한 칸에 「수업 · 어휘」(냈으면 ✓ · 20261229h) */
      /* 20270101e — 「· 어휘」는 그 반 주말(어휘 날)인 수업일만 · 주말은 AppWeek.isWeekend 한 곳(반 규칙 · 없으면 토 · 일)
         예전엔 수업일에 강 번호만 있으면 어휘로 봐서 화요일 줌 수업(월 ~ 금 과제 · 그날 강 번호 = 1일 1지문)이 「수업 · 어휘」 · 토 · 일 수업 반은 그대로 */
      var AW = global.AppWeek, weL = !!o.date && (AW && AW.isWeekend ? !!AW.isWeekend(o.date) : (dowOf(o.date) === 0 || dowOf(o.date) === 6));
      if (!weL) { ord = false; dn = !!o.done; }
      var vv = ord ? ' · 어휘' : '', vt = ord ? ' · 어휘(주말 어휘 과제 · 숫자에 안 셈)' + (dn ? ' · 냄 ✓' : '') : '';
      if (o.lesson.canceled) return { k: 'class', t: '휴강' + vv, sub: ord && dn ? '✓' : '', tip: '휴강' + vt };
      var s = ATT[o.lesson.att] || '';
      return { k: 'class', t: '수업' + vv, sub: ord ? (dn ? '✓' : '') : s, tip: '수업일' + (s ? ' · ' + s : '') + vt };
    }
    /* 앱 달력 범위 밖(아직 기록 없는 날) — 빈칸(날짜만 · 20261229h) */
    if (o.date && last && o.date > last) return { k: 'blank', t: '', sub: '', tip: '아직 앱 기록 없는 날' };
    var we = o.weekend !== undefined ? !!o.weekend : !!o.date && (dowOf(o.date) === 0 || dowOf(o.date) === 6);
    if (ord && we) return { k: 'vocab', t: '어휘', sub: dn ? '✓' : '', tip: (o.online ? ONLINE_TIP : VOCAB_TIP) + (dn ? ' · 냄 ✓' : '') };
    if (o.out && !we) return { k: 'blank', t: '', sub: '', tip: '과제 없는 날' };
    return { k: 'rest', t: '복습', sub: '', tip: REST_TIP };
  }

  /* 수업일이면서 셈하는 과제일(수업일에도 앱 강 번호가 있는 반 — 화요일 줌 수업 · 월 ~ 금 1일 1지문 · 20261229l)
     한 칸에 「수업」 + 그날 1일 1지문 제출(✓ 정시 · ▲ 늦게 · ✕ 미제출 · 오늘 · 아직은 빈칸) — 셈 · 숫자는 그 칸 판정(kind) 그대로 */
  var LES_HW = { ok: '✓', late: '▲', miss: '✕', golden: '🎫', excused: '📋' };
  var LES_TIP = { ok: '정시 제출', late: '지각 제출', miss: '미제출', today: '오늘 밤 12시 마감 전', wait: '집계 중', golden: '골든 티켓', excused: '면제' };
  function lessonHw(lesson, kind) {
    if (!lesson) return null;
    var s = ATT[lesson.att] || '';
    return { k: 'class', t: lesson.canceled ? '휴강' : '수업', sub: LES_HW[kind] || '',
             tip: (lesson.canceled ? '휴강' : '수업일' + (s ? ' · ' + s : '')) + ' · 1일 1지문 ' + (LES_TIP[kind] || '과제일') + '(과제 수에 셈)' };
  }

  /* 현강 수업일 찾기 — sched(Lesson 일정) · att(week_start → 출결) · 「이번 수업만 바꾸기」 · 휴강 그대로(Lesson.of) */
  function lessonFn(sched, att) {
    var L = global.Lesson;
    if (!sched || !L || !L.of) return null;
    var s = L.normalize ? L.normalize(sched) : sched;
    if (!s) return null;
    var memo = {};
    return function (date) {
      var mon = monOf(date);
      if (!(mon in memo)) memo[mon] = L.of(s, mon);
      var x = memo[mon];
      if (!x) return null;
      if (x.canceled) return dowOf(date) === +s.dow ? { canceled: true } : null;
      return (x.days || []).indexOf(date) >= 0 ? { att: typeof att === 'function' ? att(mon, date) : (att && att[mon]) || '' } : null;
    };
  }

  global.DayCell = {
    WK: WK, ATT: ATT, VOCAB_TIP: VOCAB_TIP, ONLINE_TIP: ONLINE_TIP, REST_TIP: REST_TIP, LEGEND: LEGEND, ordOf: ordOf, doneOf: doneOf, lessonHw: lessonHw,
    plus: plus, dowOf: dowOf, monOf: monOf, week: week, lead: lead, tail: tail, monthDates: monthDates, head: head,
    fit: fit, off: off, lessonFn: lessonFn,
    lessonAt: null,         /* 러닝노트 현강 화면이 넣는 수업일 함수(hub.js) — 온라인 화면 · 현강 안 듣는 학생은 null */
    ordAt: null,            /* 러닝노트가 넣는 그 학생 앱 달력 강 번호 함수(ordOf · hub.js) — 없으면 주말도 「복습」 */
    doneAt: null            /* 러닝노트가 넣는 그 학생 주말 어휘 냈나 함수(doneOf · hub.js) */
  };
})(typeof window !== 'undefined' ? window : globalThis);
