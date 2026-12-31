/* 메달 달력 (20261231f 4단계) — 러닝노트 온라인 「달력」 탭 · 현강 「과제」 탭이 같이 쓰는 한 달 달력
   그리기만 한다 — 칸 판정(정시 · 지각 · 미제출 · 영상 · 수업 · 어휘)은 부르는 쪽이 지금 쓰는 셈을 그대로 넘긴다(온라인 OnlineRun.cellParts · 현강 AppWeek.compute)
   칸: 🥇 완주(과제 + 영상 · 영상 없는 날은 과제만) · 🥈 하나만 · 빈 칸 = 미제출 · 실선 = 정시 · 점선 = 지각 · 오늘 = 점선 빈 동그라미
       주말 「어휘」(냈으면 「어휘 ✓」) · 「복습」 글만 · 현강 수업일 보라 채움 「수업」 · 보라 테두리 「결석」 · 보라 채움 「보강」
   날짜를 누르면 달력 아래 한 줄(과제 · 영상 · 정답 · 오답정리 · 지문 장악) + 「DAY 카드 보기 ›」
   cells: [{ date, hw: 'on'|'late'|'' , lec: 'done'|'todo'|'today'|'' , today, future, txt, sub, les: { k: 'class'|'absent'|'makeup'|'canceled', t }, pre, tap }] */
(function (global) {
  'use strict';
  var LIST = {};
  var DOW = ['월', '화', '수', '목', '금', '토', '일'];
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function md(d) { return (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)); }
  function dow(d) { return new Date(d + 'T00:00:00Z').getUTCDay(); }
  function mdw(d) { return md(d) + '(' + '일월화수목금토'.charAt(dow(d)) + ')'; }

  /* 메달 — 과제를 냈고(정시 · 지각) 영상도 다 봤으면(영상 없는 날은 과제만) 🥇 · 둘 중 하나만 🥈 */
  function medalOf(c) {
    var hw = c.hw === 'on' || c.hw === 'late', needV = c.lec === 'done' || c.lec === 'todo' || c.lec === 'today', v = c.lec === 'done';
    if (hw && (v || !needV)) return 'gold';
    if (hw || v) return 'silver';
    return '';
  }
  function cellHtml(c, id, open) {
    var d = +c.date.slice(8), m = medalOf(c), les = c.les, cls = 'mc-c';
    var line = c.hw === 'late' ? 'dot' : m ? 'solid' : '';
    if (les) cls += ' mc-c--' + les.k;
    if (c.pre) cls += ' mc-c--pre';
    if (c.future) cls += ' mc-c--future';
    if (open) cls += ' is-open';
    var mark = m ? '<i class="mc-m mc-m--' + line + '" aria-hidden="true">' + (m === 'gold' ? '🥇' : '🥈') + '</i>'
      : c.today ? '<i class="mc-m mc-m--today" aria-hidden="true"></i>'
      : c.txt ? '<small class="mc-t">' + esc(c.txt) + (c.sub ? ' ' + esc(c.sub) : '') + '</small>' : '';
    var lab = mdw(c.date) + (les ? ' · ' + les.t : '') + (m === 'gold' ? ' · 완주' : m === 'silver' ? ' · 하나만' : '') +
      (c.hw === 'on' ? ' · 정시 제출' : c.hw === 'late' ? ' · 지각 제출' : '') + (c.today && !m ? ' · 오늘' : '') + (c.txt && !m && !c.today ? ' · ' + c.txt + (c.sub ? ' ' + c.sub : '') : '');
    var inner = '<b class="mc-d num">' + d + '</b>' + mark + (les ? '<span class="mc-l">' + esc(les.t) + '</span>' : '');
    return c.tap
      ? '<button type="button" class="' + cls + '" data-mc="' + esc(id) + '" data-mc-day="' + esc(c.date) + '" aria-label="' + esc(lab) + '"' + (open ? ' aria-pressed="true"' : '') + '>' + inner + '</button>'
      : '<span class="' + cls + '" title="' + esc(lab) + '">' + inner + '</span>';
  }
  /* 설명 — 줄마다 맞춰서 · 한 항목이 혼자 줄을 넘지 않게(항목마다 한 덩어리) */
  function legendHtml(o) {
    var it = function (h) { return '<span class="mc-lg__i">' + h + '</span>'; };
    return '<div class="mc-lg">' +
      '<p class="mc-lg__r">' + it('<i class="mc-k">🥇</i>완주 (과제+영상)') + it('<i class="mc-k">🥈</i>하나만 (과제 or 영상)') + '</p>' +
      (o.hy ? '<p class="mc-lg__r">' + it('<i class="mc-sw mc-sw--class"></i>수업 출석') + it('<i class="mc-sw mc-sw--absent"></i>결석 보강 전') + it('<i class="mc-sw mc-sw--makeup"></i>보강 보강 봄') + '</p>' : '') +
      '<p class="mc-lg__r">' + it('<i class="mc-ln mc-ln--solid"></i>실선 = 정시 제출') + it('<i class="mc-ln mc-ln--dot"></i>점선 = 지각 제출') + it('<i class="mc-ln mc-ln--none"></i>빈 칸 = 미제출') + '</p>' +
    '</div>';
  }
  /* o: { id, ym, cells, open, nav(◀ ▶ html), line(date) → 한 줄 html, wk(그 주 월요일) → 그 주 줄 머리 html(n주차 · 없으면 ''), weeks(예전 맨 아래 줄 · 안 씀), hy(현강 설명 줄), title } */
  function plusD(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function html(o) {
    LIST[o.id] = o;
    var first = o.cells[0] ? (dow(o.cells[0].date) + 6) % 7 : 0, out = [];
    for (var k = 0; k < first; k++) out.push('<span class="mc-c mc-c--pad" aria-hidden="true"></span>');
    o.cells.forEach(function (c) { out.push(cellHtml(c, o.id, o.open === c.date)); });
    for (var tl = (7 - (first + o.cells.length) % 7) % 7; tl > 0; tl--) out.push('<span class="mc-c mc-c--pad" aria-hidden="true"></span>');
    /* 20270101f — 주마다 그 줄 위에 머리 한 줄(7칸 너비) 「n주차 n/n일」 */
    if (o.wk && o.cells[0]) {
      var mon0 = plusD(o.cells[0].date, -first), rows = [];
      for (var r = 0; r * 7 < out.length; r++) {
        var h = o.wk(plusD(mon0, r * 7)) || '';
        if (h) rows.push('<span class="mc-wkr">' + h + '</span>');
        rows.push.apply(rows, out.slice(r * 7, r * 7 + 7));
      }
      out = rows;
    }
    return '<div class="mc" id="' + esc(o.id) + '">' + (o.nav || '') +
      '<div class="mc-g" role="group" aria-label="날짜별 과제 · 영상">' + DOW.map(function (w, i) { return '<span class="mc-w' + (i >= 5 ? ' mc-w--we' : '') + '">' + w + '</span>'; }).join('') + out.join('') + '</div>' +
      '<div class="mc-line" data-mc-line' + (o.open && o.line ? '' : ' hidden') + '>' + (o.open && o.line ? o.line(o.open) : '') + '</div>' +
      (o.weeks || '') + legendHtml(o) + '</div>';
  }
  /* 날짜 누르기 — 그 달력 아래 한 줄만 바꿈(다시 누르면 닫음) */
  function tap(btn) {
    var id = btn.getAttribute('data-mc'), o = LIST[id], box = document.getElementById(id), date = btn.getAttribute('data-mc-day');
    if (!o || !box) return;
    var ln = box.querySelector('[data-mc-line]'), again = o.open === date;
    box.querySelectorAll('[data-mc-day].is-open').forEach(function (x) { x.classList.remove('is-open'); x.removeAttribute('aria-pressed'); });
    o.open = again ? '' : date;
    if (again || !o.line) { ln.hidden = true; ln.innerHTML = ''; return; }
    btn.classList.add('is-open'); btn.setAttribute('aria-pressed', 'true');
    ln.innerHTML = o.line(date); ln.hidden = false;
  }
  if (global.document) global.document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-mc-day]');
    if (b) tap(b);
  });

  global.MedalCal = { html: html, medalOf: medalOf, legendHtml: legendHtml, mdw: mdw };
})(window);
