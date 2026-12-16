/* ============================================================
   proto/fake-student.js — 시뮬 전용 가짜 학생 「예시 학생」 (실제 학생 · 서버 연결 없음)
   - 날짜는 이 기기의 오늘 기준으로 만든다(진행 중인 반 · 이번 주에 낸 날 · 늦은 날 · 오늘 섞기)
   - A안: 러닝노트(/me)의 코치룸 미리보기 통로(?preview=1 + parent.HubPreview)에 이 값을 준다 → /me 코드 그대로
   - B안: 같은 값으로 숫자를 센다
   ============================================================ */
(function (global) {
  'use strict';

  var CLASS = '[예비고2] 1월 국어 마라톤';
  var NAME = '예시 학생';

  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function add(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function monOf(d) { return add(d, -((d.getDay() + 6) % 7)); }

  var now = new Date();
  var T = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var TODAY = iso(T);
  var MON = monOf(T);
  var START = add(MON, -42);                       /* 6주 전 월요일부터 */

  var TITLES = ['독서-과학기술', '문학-현대시', '독서-인문예술', '문학-고전소설', '독서-사회문화', '문학-현대소설', '독서-주제통합'];

  /* 날마다 상태 — 평일만 과제 · 오늘은 아직(안 냄) · 이번 주 화요일은 늦게 · 3주 전 목요일은 빠짐 · 가끔 늦게 */
  function statusOf(d, k) {
    var s = iso(d), dow = d.getDay();
    if (dow === 0 || dow === 6) return null;
    if (s >= TODAY) return s === TODAY ? 'none' : null;
    if (s === iso(add(MON, 1))) return 'late';
    if (s === iso(add(MON, -17))) return 'none';
    if (k % 9 === 4) return 'late';
    return 'onTime';
  }

  var cal = [], hist = [], lec = [], order = 0;
  for (var d = START, k = 0; iso(d) <= TODAY; d = add(d, 1), k++) {
    var st = statusOf(d, k);
    if (!st) continue;
    order++;
    var s = iso(d);
    cal.push({ date: s, order: order, status: st });
    lec.push({ order: order, title: '예시 강 ' + order, videosDone: st === 'none' ? 0 : 1, videosTotal: 1, va: s + 'T07:10:00+09:00', nk: 1 });
    if (st === 'none') continue;
    var tot = 6, cor = [6, 5, 4, 5, 6, 3, 5][order % 7];
    var sub = st === 'late' ? iso(add(d, 1)) + 'T13:20:00Z' : s + 'T12:05:00Z';
    var t = TITLES[order % TITLES.length];
    hist.push({
      id: 900 + order, order: order, day: order, io: 1,
      title: '[숙제인증] ' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + t + '-예시 지문 ' + order,
      submittedAt: sub, late: st === 'late', correct: cor, total: tot, sec: 420 + (order % 5) * 60,
      parts: [{ c: t.slice(0, 2), k: cor, n: tot }],
      wa: 85 + (order % 3) * 5, tc: 80 + (order % 4) * 5, g: 1,
      fb: '근거를 지문에서 찾아 표시한 점이 좋아요.', fbAt: s + 'T22:30:00+09:00',
      sp: '선지 판단이 빨라졌어요.', im: '시간 배분을 조금 더', qa: '예시 답'
    });
  }

  var DATA = { sk: 1, calendar: cal, history: hist, lectures: lec, classes: [], stats: {}, categories: [] };

  /* 주간 배지 — 지난 주까지 빠진 날이 없으면 ⭐ */
  var weeks = [];
  for (var w = START; w < MON; w = add(w, 7)) {
    var a = iso(w), b = iso(add(w, 6));
    var mine = cal.filter(function (c) { return c.date >= a && c.date <= b; });
    var done = mine.filter(function (c) { return c.status !== 'none'; }).length;
    weeks.push({ week: iso(add(w, 4)), from: a, to: b, lesson: iso(add(w, 7)), total: mine.length, done: done, perfect: done === mine.length && mine.length > 0 });
  }
  weeks.push({ week: iso(add(MON, 4)), from: iso(MON), to: iso(add(MON, 6)), lesson: iso(add(MON, 7)), total: 5, done: cal.filter(function (c) { return c.date >= iso(MON) && c.status !== 'none'; }).length, perfect: false });
  var lastMonth = iso(new Date(T.getFullYear(), T.getMonth() - 1, 1)).slice(0, 7);
  var BADGES = { today: TODAY, perfect: weeks.filter(function (x) { return x.perfect; }).length, filled: 0, weeks: weeks, months: [lastMonth], start: iso(START), first: iso(START), cur: iso(MON) };

  var RPC = {
    hub_get: function () {
      return { ok: true, role: 'student', can_write: true,
        student: { name: NAME, class_name: CLASS, school: '', grade: '예비고2', start_date: iso(START) },
        reports: [], exam: null, app: { linked: true, share_url: '' }, weekly: null };
    },
    hub_class_mode: function () {
      return { ok: true, online: true, both: false, classes: [{ name: CLASS, kind: 'online', line: '1월 국어 마라톤' }], ended: [], online_last: TODAY, hyun_last: null };
    },
    hub_app_record: function () { return { ok: true, data: DATA }; },
    hub_badges: function () { return BADGES; },
    hub_mogo: function () { return { reports: [] }; },
    hub_share_past: function () { return { past: [] }; },
    hub_review_notes: function () { return []; }
  };

  /* 코치룸 미리보기와 같은 모양의 통로 — 무엇을 눌러도 아무것도 바뀌지 않는다 */
  var BRIDGE = {
    role: 'student', view: 'home', arg: '',
    band: '시뮬 — 예시 학생 · 가짜 기록',
    blockMsg: '시뮬 화면이라 아무것도 바뀌지 않아요',
    rpc: function (name, args) { return Promise.resolve(RPC[name] ? RPC[name](args || {}) : null); },
    app: function () { return Promise.resolve({ ok: true, data: DATA }); },
    refetch: function () { return Promise.resolve({ ok: true }); },
    bestFiles: function () { return Promise.resolve(null); },
    bestSubs: function () { return Promise.resolve([]); },
    fileThumbs: function () { return Promise.resolve({ ok: true, urls: {} }); },
    fileUrl: function () { return Promise.resolve({ ok: false }); },
    photo: function () { return Promise.resolve({ ok: false, message: '시뮬 화면이라 아무것도 바뀌지 않아요' }); },
    review: function () { return Promise.resolve({ ok: false }); }
  };

  global.FakeStudent = { NAME: NAME, CLASS: CLASS, TODAY: TODAY, MON: iso(MON), DATA: DATA, BADGES: BADGES, bridge: BRIDGE, iso: iso, add: add };
})(window);
