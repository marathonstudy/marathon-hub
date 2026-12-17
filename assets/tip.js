/* ============================================================
   tip.js — 카드 제목 옆 작은 ⓘ → 누르면 작은 창으로 기호 설명 (20261217e · 팀 피드백 「기호 설명은 본문에서 빼고 ⓘ 로」)
   러닝노트(/me) · 코치룸 미리보기가 같이 쓴다 (app-week.js 표 · hub.js 레포트 · online-run.js 이번 주 · hub-home.js 레벨)
     InfoTip.btn(글, 이름) → '<button class="tip-i" …>ⓘ</button>' · 글은 줄바꿈(\n)마다 한 줄 · 글자만(HTML 아님)
   창은 문서 안(absolute)이라 앱 상자(iframe) 높이 안에 들어간다 · 바깥 · Esc · 다시 누르면 닫힘
   ============================================================ */
(function (global) {
  'use strict';
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var CSS = '.tip-i{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin:0 0 0 4px;padding:0;border:0;border-radius:50%;' +
    'background:none;color:#9A98AE;font:500 15px/1 inherit;font-family:inherit;vertical-align:middle;cursor:pointer;flex:none}' +
    '.tip-i:hover,.tip-i[aria-expanded="true"]{color:#7858FE}' +
    '.tip-i:focus-visible{outline:2px solid #7858FE;outline-offset:1px}' +
    '.tip-pop{position:absolute;z-index:60;max-width:min(300px,calc(100vw - 24px));padding:12px 14px;border-radius:12px;background:#fff;color:#3A3A48;' +
    'box-shadow:0 6px 24px rgba(40,30,90,.18);font-size:13px;line-height:1.55;font-weight:500;letter-spacing:-.01em;text-align:left;word-break:keep-all}' +
    '.tip-pop p{margin:0}.tip-pop p+p{margin-top:4px}';
  var pop = null, cur = null;
  function style() {
    if (document.getElementById('tipCss')) return;
    var s = document.createElement('style'); s.id = 'tipCss'; s.textContent = CSS; (document.head || document.documentElement).appendChild(s);
  }
  function btn(text, label) {
    if (!text) return '';
    style();
    return '<button type="button" class="tip-i" data-info="' + esc(text) + '" aria-label="' + esc((label || '') + ' 기호 설명') + '" aria-expanded="false">ⓘ</button>';
  }
  function close() {
    if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
    if (cur) cur.setAttribute('aria-expanded', 'false');
    pop = null; cur = null;
  }
  function open(b) {
    close();
    style();
    cur = b;
    pop = document.createElement('div');
    pop.className = 'tip-pop'; pop.id = 'tipPop'; pop.setAttribute('role', 'dialog');
    pop.innerHTML = String(b.getAttribute('data-info') || '').split('\n').map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('');
    document.body.appendChild(pop);
    var r = b.getBoundingClientRect(), sx = global.pageXOffset || 0, sy = global.pageYOffset || 0, w = pop.offsetWidth, h = pop.offsetHeight;
    var vw = document.documentElement.clientWidth || global.innerWidth;
    var left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, vw - w - 12));
    var top = r.bottom + 6;
    var docH = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    if (top + sy + h > docH - 4 && r.top - h - 6 + sy > 0) top = r.top - h - 6;
    pop.style.left = (left + sx) + 'px'; pop.style.top = (top + sy) + 'px';
    b.setAttribute('aria-expanded', 'true');
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.tip-i');
    if (b) { e.preventDefault(); e.stopPropagation(); if (cur === b) close(); else open(b); return; }
    if (pop && !(e.target.closest && e.target.closest('#tipPop'))) close();
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && pop) { var b = cur; close(); if (b) b.focus(); } });
  global.InfoTip = { btn: btn, close: close };   /* 이름 InfoTip — 코치룸 admin/tip.js 의 window.Tip(마우스 안내)과 겹치지 않게 */
})(window);
