/* ============================================================
   proto/app-home.js — 시뮬: 마라톤 앱 학생 홈 + 러닝노트 (A안 끼워 넣기 · B안 새로 만들기)
   - 주소 ?v=A / ?v=B · 맨 위 단추로도 바꿈
   - A안: ../me/index.html?preview=1 을 틀로 · 코치룸 미리보기 통로(window.HubPreview)에 가짜 학생(fake-student.js)을 준다
          → 러닝노트 화면 코드 그대로 · 눌러도 아무것도 바뀌지 않음 · 서버에 묻지 않음
   - B안: 같은 가짜 기록으로 앱 디자인(보라 · 큰 숫자 카드)으로 다시 그림 · 카드를 누르면 상세 화면
   ============================================================ */
(function () {
  'use strict';

  var F = window.FakeStudent;
  window.HubPreview = F.bridge;                       /* 러닝노트(hub.js)가 parent.HubPreview 로 가져간다 */

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function md(s) { return +s.slice(5, 7) + '/' + +s.slice(8, 10); }

  /* ---------- 숫자 (B안) ---------- */
  var CAL = {}; F.DATA.calendar.forEach(function (c) { CAL[c.date] = c.status; });
  var HIST = F.DATA.history.slice();
  var done = function (s) { return s === 'onTime' || s === 'late'; };
  function streak() {
    var n = 0, d = new Date(+F.TODAY.slice(0, 4), +F.TODAY.slice(5, 7) - 1, +F.TODAY.slice(8, 10));
    if (done(CAL[F.TODAY])) n++;
    for (var i = 1; i < 120; i++) {
      var s = F.iso(F.add(d, -i)), st = CAL[s];
      if (!st) continue;                                /* 주말 · 과제 없는 날은 건너뜀 */
      if (!done(st)) break;
      n++;
    }
    return n;
  }
  var YM = F.TODAY.slice(0, 7);
  var monthDone = F.DATA.calendar.filter(function (c) { return c.date.slice(0, 7) === YM && done(c.status); }).length;
  var monthDue = F.DATA.calendar.filter(function (c) { return c.date.slice(0, 7) === YM && c.date < F.TODAY; }).length;
  var monthH = HIST.filter(function (h) { return h.submittedAt.slice(0, 7) === YM; });
  function rateOf(list) { var c = 0, t = 0; list.forEach(function (h) { c += h.correct; t += h.total; }); return t ? Math.round(c / t * 100) : null; }
  var RATE = rateOf(monthH.length ? monthH : HIST);
  var TOTAL = F.DATA.calendar.filter(function (c) { return done(c.status); }).length;
  /* 레벨 — 러닝노트와 같은 규칙(../assets/game.js 읽어서 그대로 · 없으면 간단히) */
  var GM = window.Game && Game.compute ? Game.compute(F.DATA, { today: F.TODAY }) : null;
  var LVL = GM ? GM.level : { i: Math.floor(TOTAL / 5), name: '', xp: TOTAL * 10, next: '', toNext: 50 - TOTAL * 10 % 50, pct: TOTAL % 5 * 20 };
  var LV = LVL.i + 1;
  var STREAK = streak();

  /* ---------- 기존 앱 홈 자리표시 ---------- */
  $('#oldHome').innerHTML =
    '<div class="old__h">여기부터 지금 앱 홈</div>' +
    '<div class="card"><p class="card__t">오늘의 문장 <small>자리표시</small></p><p class="quote">“<b>꾸준함</b>은 재능을 이긴다. 오늘의 한 지문이 내일의 점수가 된다.”</p></div>' +
    '<div class="card"><p class="card__t">진도 <small>자리표시</small></p><div class="bar"><i style="width:55%"></i></div><div class="mini"><span>11강 / 20강</span><b>55%</b></div><div class="ph-skel" style="width:70%"></div></div>' +
    '<div class="card"><p class="card__t">정답률 <small>자리표시</small></p><div class="bar"><i style="width:' + (RATE || 0) + '%"></i></div><div class="mini"><span>지금까지</span><b>' + (RATE == null ? '–' : RATE + '%') + '</b></div><div class="ph-skel" style="width:50%"></div></div>';

  /* ---------- B안 ---------- */
  var WD = ['월', '화', '수', '목', '금', '토', '일'];
  function weekCells() {
    var out = '';
    for (var i = 0; i < 7; i++) {
      var s = F.iso(F.add(new Date(+F.MON.slice(0, 4), +F.MON.slice(5, 7) - 1, +F.MON.slice(8, 10)), i)), st = CAL[s];
      var cls = '', mark = '', sub = '';
      if (s === F.TODAY && !done(st)) { cls = 'is-today'; mark = '!'; sub = '오늘'; }
      else if (st === 'onTime') { cls = 'is-on'; mark = '✓'; sub = '냄'; }
      else if (st === 'late') { cls = 'is-late'; mark = '✓'; sub = '늦게'; }
      else if (st === 'none') { cls = 'is-miss'; mark = '✕'; sub = '못 냄'; }
      else if (i >= 5) { cls = 'is-off'; mark = '쉼'; }
      else { mark = +s.slice(8, 10); }
      out += '<div class="b-day ' + cls + '"><span class="b-day__w">' + WD[i] + '</span><span class="b-day__c">' + mark + '</span><span class="b-day__s">' + sub + '</span></div>';
    }
    return out;
  }
  function badgeItems(all) {
    var B = F.BADGES, items = [];
    B.weeks.forEach(function (w) { if (w.perfect) items.push({ i: '⭐', t: md(w.from) + ' 주', k: 'week' }); });
    (B.months || []).forEach(function (m) { items.push({ i: '🏅', t: +m.slice(5) + '월 개근', k: 'month' }); });
    items.reverse();
    if (all) B.weeks.forEach(function (w) { if (!w.perfect) items.push({ i: '⭐', t: md(w.from) + ' 주', k: 'lock' }); });
    else items.push({ i: '⭐', t: '이번 주', k: 'lock' });
    return items.map(function (b) { return '<div class="b-badge' + (b.k === 'month' ? ' is-month' : b.k === 'lock' ? ' is-lock' : '') + '"><span class="b-badge__i">' + b.i + '</span>' + esc(b.t) + '</div>'; }).join('');
  }
  function drawB() {
    var todayDone = done(CAL[F.TODAY]);
    $('#homeB').innerHTML = '<div class="b">' +
      '<button type="button" class="b-hero" data-open="level">' +
        '<div class="b-hero__row"><span class="b-ava" aria-hidden="true">' + (window.Game && Game.charSrc ? '<img src="' + Game.charSrc('', '../assets/chars/') + '" alt="">' : '🏃') + '</span><div><div class="b-hero__name">' + esc(F.NAME) + '</div><div class="b-hero__sub">' + esc(F.CLASS) + '</div></div>' +
        '<div class="b-lv"><small>' + esc(LVL.name || '레벨') + '</small><b class="num">Lv.' + LV + '</b></div></div>' +
        '<div class="b-xp"><div class="b-xp__bar"><i style="width:' + LVL.pct + '%"></i></div><div class="b-xp__t"><span class="num">' + LVL.xp + ' XP' + (LVL.next ? ' · ' + esc(LVL.next) + '까지 ' + LVL.toNext : '') + '</span><span>누적 ' + TOTAL + '일</span></div></div>' +
      '</button>' +
      '<div class="b-stats">' +
        '<button type="button" class="b-stat b-stat--fire" data-open="streak"><span class="b-stat__i">🔥</span><span class="b-stat__n num">' + STREAK + '<small>일</small></span><span class="b-stat__l">연속</span></button>' +
        '<button type="button" class="b-stat" data-open="cal"><span class="b-stat__i">📅</span><span class="b-stat__n num">' + monthDone + '<small>일</small></span><span class="b-stat__l">이번 달 낸 날</span></button>' +
        '<button type="button" class="b-stat b-stat--rate" data-open="rate"><span class="b-stat__i">🎯</span><span class="b-stat__n num">' + (RATE == null ? '–' : RATE) + '<small>%</small></span><span class="b-stat__l">정답률</span></button>' +
      '</div>' +
      '<button type="button" class="card b-week" data-open="cal"><p class="card__t">이번 주 <span class="more">달력 ›</span></p><div class="b-days">' + weekCells() + '</div></button>' +
      '<button type="button" class="b-go" data-go="hw">' + (todayDone ? '✓ 오늘 숙제 냈어요' : '📝 숙제 하러 가기') + ' <small>' + (todayDone ? '' : '오늘 ' + md(F.TODAY)) + '</small></button>' +
      '<button type="button" class="card b-badges" data-open="badge"><p class="card__t">🏅 내 배지 <span class="more">' + (F.BADGES.perfect + F.BADGES.months.length) + '개 · 전체 ›</span></p><div class="b-brow">' + badgeItems(false) + '</div></button>' +
    '</div>';
  }

  /* ---------- 상세 화면 ---------- */
  var PAGE = { kind: '', ym: YM };
  var FIRST_YM = F.DATA.calendar[0].date.slice(0, 7);
  function ymAdd(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + String(m + 1).padStart(2, '0'); }
  function calHtml(ym) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1, first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate();
    var lead = (first.getDay() + 6) % 7, g = WD.map(function (w) { return '<span class="cal__w">' + w + '</span>'; }).join('');
    for (var i = 0; i < lead; i++) g += '<span class="cal__d is-out"></span>';
    var on = 0, late = 0, miss = 0;
    for (var d = 1; d <= days; d++) {
      var s = ym + '-' + String(d).padStart(2, '0'), st = CAL[s], c = '', t = '';
      if (s === F.TODAY && !done(st)) { c = 'is-today'; t = '오늘'; }
      else if (st === 'onTime') { c = 'is-on'; t = '✓'; on++; }
      else if (st === 'late') { c = 'is-late'; t = '늦게'; late++; }
      else if (st === 'none') { c = 'is-miss'; t = '✕'; miss++; }
      else if (s > F.TODAY) c = 'is-out';
      g += '<span class="cal__d ' + c + '">' + d + (t ? '<i>' + t + '</i>' : '') + '</span>';
    }
    return '<div class="card"><div class="cal__h"><button type="button" class="cal__nav" data-ym="-1" aria-label="이전 달"' + (ym <= FIRST_YM ? ' disabled' : '') + '>‹</button><b>' + y + '년 ' + (m + 1) + '월</b><button type="button" class="cal__nav" data-ym="1" aria-label="다음 달"' + (ym >= YM ? ' disabled' : '') + '>›</button></div>' +
      '<div class="cal__g">' + g + '</div>' +
      '<div class="legend"><span><i style="background:#7858FE"></i>제때 냄</span><span><i style="background:#FFF1DC;box-shadow:inset 0 0 0 1px #FFB84D"></i>늦게 냄</span><span><i style="background:#FFECEC"></i>못 냄</span><span><i style="box-shadow:inset 0 0 0 2px #7858FE"></i>오늘</span></div></div>' +
      '<div class="card sum3"><div><b class="num">' + on + '</b><span>제때 냄</span></div><div><b class="num">' + late + '</b><span>늦게 냄</span></div><div><b class="num">' + miss + '</b><span>못 냄</span></div></div>';
  }
  function rateHtml() {
    var rows = HIST.slice(-12).reverse().map(function (h) {
      var d = h.submittedAt.slice(0, 10);
      return '<div class="list__r"><span class="list__d">' + md(d) + '</span><span class="list__t">' + esc(h.title.replace(/^\[숙제인증\]\s*\S+\s*/, '')) + (h.late ? '<span class="tag">늦게</span>' : '') + '</span><span class="list__s num">' + h.correct + '/' + h.total + '</span></div>';
    }).join('');
    return '<div class="card big"><div class="big__n num" style="color:#7858FE">' + RATE + '%</div><div class="big__l">이번 달 정답률 · ' + monthH.length + '지문</div></div>' +
      '<div class="card"><p class="card__t">최근 기록</p><div class="list">' + rows + '</div></div>';
  }
  function streakHtml() {
    var cells = '';
    for (var i = 13; i >= 0; i--) {
      var s = F.iso(F.add(new Date(+F.TODAY.slice(0, 4), +F.TODAY.slice(5, 7) - 1, +F.TODAY.slice(8, 10)), -i)), st = CAL[s];
      var c = s === F.TODAY && !done(st) ? 'is-today' : st === 'onTime' ? 'is-on' : st === 'late' ? 'is-late' : st === 'none' ? 'is-miss' : '';
      cells += '<span class="cal__d ' + c + '">' + +s.slice(8) + '</span>';
    }
    return '<div class="card big"><div class="big__n num">🔥 ' + STREAK + '일</div><div class="big__l">하루도 안 빠지고 이어서 냈어요 · 오늘 내면 ' + (STREAK + 1) + '일</div></div>' +
      '<div class="card"><p class="card__t">최근 2주 <small>주말은 쉬어도 이어져요</small></p><div class="cal__g">' + cells + '</div></div>';
  }
  function levelHtml() {
    return '<div class="card big"><div class="big__n num" style="color:#7858FE">Lv.' + LV + '</div><div class="big__l">' + esc(LVL.name) + ' · ' + LVL.xp + ' XP · 누적 ' + TOTAL + '일</div><div style="margin-top:14px"><div class="bar"><i style="width:' + LVL.pct + '%;background:#FFB84D"></i></div><div class="mini"><span>' + esc(LVL.name) + '</span><span>' + (LVL.next ? esc(LVL.next) + '까지 ' + LVL.toNext + ' XP' : '최고 레벨') + '</span></div></div></div>' +
      '<div class="card"><p class="card__t">XP 얻는 법</p><div class="list"><div class="list__r"><span class="list__t">과제 한 번 제때 내기</span><span class="list__s">+10</span></div><div class="list__r"><span class="list__t">한 주 과제 모두 내기</span><span class="list__s">+30</span></div><div class="list__r"><span class="list__t">5일 연속마다</span><span class="list__s">+20</span></div></div></div>';
  }
  function badgeHtml() {
    return '<div class="card"><p class="card__t">⭐ 주간 배지 <small>한 주 과제를 모두 내면</small></p><div class="stamps">' + badgeItems(true) + '</div></div>' +
      '<div class="card"><p class="card__t">🏅 월간 배지 <small>한 달 제출률이 높으면</small></p><p class="quote">지금까지 ' + F.BADGES.months.length + '개 · 이번 달은 아직 진행 중</p></div>';
  }
  var KINDS = [['cal', '달력'], ['streak', '연속'], ['rate', '정답률'], ['badge', '배지']];
  function openPage(kind) {
    PAGE.kind = kind;
    var p = $('#page'), title = kind === 'level' ? '내 레벨' : '내 러닝노트';
    var body = kind === 'cal' ? calHtml(PAGE.ym) : kind === 'rate' ? rateHtml() : kind === 'streak' ? streakHtml() : kind === 'badge' ? badgeHtml() : levelHtml();
    var tabs = kind === 'level' ? '' : '<div class="tabs2" role="tablist">' + KINDS.map(function (k) { return '<button type="button" role="tab" data-kind="' + k[0] + '" aria-selected="' + (k[0] === kind) + '">' + k[1] + '</button>'; }).join('') + '</div>';
    p.innerHTML = '<div class="page__top"><button type="button" class="page__back" data-back aria-label="뒤로">‹</button><span class="page__t">' + title + '</span></div><div class="page__body">' + tabs + body + '</div>';
    p.hidden = false;
  }
  $('#page').addEventListener('click', function (e) {
    if (e.target.closest('[data-back]')) { $('#page').hidden = true; return; }
    var k = e.target.closest('[data-kind]'); if (k) { openPage(k.getAttribute('data-kind')); return; }
    var n = e.target.closest('[data-ym]'); if (n && !n.disabled) { PAGE.ym = ymAdd(PAGE.ym, +n.getAttribute('data-ym')); openPage('cal'); }
  });
  $('#homeB').addEventListener('click', function (e) {
    var o = e.target.closest('[data-open]'); if (o) { if (o.getAttribute('data-open') === 'cal') PAGE.ym = YM; openPage(o.getAttribute('data-open')); return; }
    var g = e.target.closest('[data-go]'); if (g) setTab(g.getAttribute('data-go'));
  });

  /* ---------- A안 — 러닝노트 틀 ---------- */
  var FR = $('#meFrame'), frameOn = false;
  var FR_CSS = '#pvBand,.footer,.hub-exit,.hub-mem,.a2hs-band,.a2hs-how{display:none!important}' +
    'body{padding-bottom:0!important;min-height:0!important}' +
    /* 휴대폰에서 화면 아래 고정이던 러닝노트 탭 → 앱 아래 메뉴와 겹치지 않게 러닝노트 칸 안 머리 밑으로 */
    '.hub-tabs{position:static!important;border-radius:16px!important;margin:10px 0!important;box-shadow:0 2px 10px rgba(54,64,127,.12)!important}';
  function frameDoc() { try { return FR.contentDocument; } catch (e) { return null; } }
  function fitFrame() {
    var d = frameDoc(); if (!d || !d.body || $('#homeA').hidden) return;
    var c = d.querySelector('.container') || d.body;
    var h = Math.ceil(c.getBoundingClientRect().bottom + (d.defaultView.scrollY || 0)) + 8;
    if (h > 200 && Math.abs(h - FR.offsetHeight) > 2) FR.style.height = h + 'px';
  }
  /* 틀 안에서 뜬 창(가운데 창 · 전체 화면 창)은 틀 높이 기준이라 — 눌렀을 때 그 창이 보이게 본문을 굴린다 */
  function showFloating() {
    var d = frameDoc(); if (!d) return;
    var fl = [].slice.call(d.querySelectorAll('dialog[open], .rn-reader, .mgv-ov, [role="dialog"]')).filter(function (x) { return x.offsetWidth && x.offsetHeight; })[0];
    if (!fl) return;
    var r = fl.getBoundingClientRect(), top = FR.getBoundingClientRect().top - $('#scr').getBoundingClientRect().top + $('#scr').scrollTop + r.top - 12;
    $('#scr').scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }
  function hookFrame() {
    var d = frameDoc(); if (!d || !d.head) return;
    if (!d.getElementById('protoCss')) { var s = d.createElement('style'); s.id = 'protoCss'; s.textContent = FR_CSS; d.head.appendChild(s); }
    if (d.__protoHooked) return;
    d.__protoHooked = true;
    try { new d.defaultView.ResizeObserver(fitFrame).observe(d.body); } catch (e) { setInterval(fitFrame, 600); }
    d.addEventListener('click', function (e) {
      if (e.target.closest('.hub-tab')) { $('#scr').scrollTo({ top: 0, behavior: 'smooth' }); }
      setTimeout(fitFrame, 80); setTimeout(showFloating, 380);
    }, true);
    fitFrame();
  }
  function startFrame() {
    if (frameOn) return;
    frameOn = true;
    FR.addEventListener('load', hookFrame);
    FR.src = '../me/index.html?preview=1#preview/home';
    /* 불러오는 동안에도 일찍 꾸미기(아래 고정 탭이 잠깐 보이지 않게) */
    var n = 0, t = setInterval(function () { n++; var d = frameDoc(); if (d && d.head && d.URL.indexOf('/me/') > -1) hookFrame(); if (n > 40 || (d && d.__protoHooked)) clearInterval(t); }, 50);
  }

  /* ---------- 시안 · 탭 ---------- */
  var V = /[?&]v=b\b/i.test(location.search) ? 'B' : 'A';
  function setV(v, push) {
    V = v;
    [].forEach.call(document.querySelectorAll('.seg__b'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === v)); });
    $('#homeA').hidden = v !== 'A'; $('#homeB').hidden = v !== 'B';
    $('#page').hidden = true;
    if (v === 'A') { startFrame(); setTimeout(fitFrame, 30); } else drawB();
    if (push) { try { history.replaceState(null, '', location.pathname + '?v=' + v); } catch (e) {} }
    $('#scr').scrollTop = 0;
  }
  var SOON = { class: ['🎬', '클래스'], hw: ['📝', '숙제'], files: ['📁', '자료'], qna: ['💬', 'Q&A'] };
  function setTab(t) {
    [].forEach.call(document.querySelectorAll('.nav__b'), function (b) { b.classList.toggle('is-on', b.getAttribute('data-tab') === t); });
    $('#viewHome').hidden = t !== 'home'; $('#viewOther').hidden = t === 'home';
    $('#page').hidden = true;
    if (t !== 'home') $('#viewOther').innerHTML = '<div class="soon"><div class="soon__i">' + SOON[t][0] + '</div><b>' + SOON[t][1] + '</b>시뮬에서는 준비 중이에요 · 실제 앱 화면이 들어갈 자리</div>';
    else setTimeout(fitFrame, 30);
    $('#scr').scrollTop = 0;
  }
  var toastT = 0;
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 1800); }

  document.querySelector('.seg').addEventListener('click', function (e) { var b = e.target.closest('[data-v]'); if (b) setV(b.getAttribute('data-v'), true); });
  $('#nav').addEventListener('click', function (e) { var b = e.target.closest('[data-tab]'); if (b) setTab(b.getAttribute('data-tab')); });
  $('#clsBtn').addEventListener('click', function () { toast('반 고르기 — 시뮬에서는 이 반 하나만'); });
  $('#bellBtn').addEventListener('click', function () { toast('알림 — 시뮬에서는 비어 있어요'); });

  setV(V, false);
})();
