/* 과제 달력 칸 — 월 화 수 목 금 토 일 7칸 (20261229f) · 보이는 모양만 · 셈 없음
   현강(AppWeek) · 온라인(OnlineRun) 화면이 같이 쓰는 한 곳 — 두 벌 없음
   - 머리글 · 한 주 날짜 · 한 달 앞 빈칸 · 뒤 빈칸 · 기간 칸을 월 ~ 일 한 줄에 놓기(fit)
   - 과제 없는 날 칸 하나(off) — 현강 수업일 「수업」 + 출결(휴강) · 과제 없는 주말 「어휘」(냈으면 ✓) · 그 밖(공휴일 · 강 번호 0) 빈칸
   무엇이 과제일인지 · 제출 일수 · 미제출 · 연속 같은 숫자는 여기서 정하지 않는다 (AppWeek · OnlineRun 그대로) */
(function (global) {
  'use strict';
  var WK = ['월', '화', '수', '목', '금', '토', '일'];
  var ATT = { attend: '출석', late: '지각', absent: '결석', makeup: '보강' };
  var VOCAB_TIP = '주말 자율 과제(어휘) · 제출 일수 · 연속에는 넣지 않아요';
  var ONLINE_TIP = '주말 자율 과제 · 제출 수 · 구간 · 연속은 주중(월~금)만 세요';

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

  /* 과제 없는 날 칸 — o: { lesson: null | { canceled, att }, weekend, done, online } → { k: 'class' | 'vocab' | 'blank', t, sub, tip } */
  function off(o) {
    o = o || {};
    if (o.lesson) {
      if (o.lesson.canceled) return { k: 'class', t: '휴강', sub: '', tip: '휴강' };
      var s = ATT[o.lesson.att] || '';
      return { k: 'class', t: '수업', sub: s, tip: '수업일' + (s ? ' · ' + s : '') };
    }
    if (o.weekend) return { k: 'vocab', t: '어휘', sub: o.done ? '✓' : '', tip: (o.online ? ONLINE_TIP : VOCAB_TIP) + (o.done ? ' · 냄 ✓' : '') };
    return { k: 'blank', t: '', sub: '', tip: '과제 없는 날' };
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
    WK: WK, ATT: ATT, VOCAB_TIP: VOCAB_TIP, ONLINE_TIP: ONLINE_TIP,
    plus: plus, dowOf: dowOf, monOf: monOf, week: week, lead: lead, tail: tail, monthDates: monthDates, head: head,
    fit: fit, off: off, lessonFn: lessonFn,
    lessonAt: null          /* 러닝노트 현강 화면이 넣는 수업일 함수(hub.js) — 온라인 화면 · 현강 안 듣는 학생은 null */
  };
})(typeof window !== 'undefined' ? window : globalThis);
