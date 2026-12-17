/* ============================================================
   note-tidy.js — 러닝노트(/me) 제목 · 글 버튼 앞 이모지 빼기 (20261217e · 팀 피드백 「이모지 최소화 · 🔥 연속은 유지」)
   글자는 그대로 두고 화면에서만 — 제목(h1~h4 · 카드 제목 · 접는 칸 제목)과 글이 있는 버튼 맨 앞 그림 글자만 뺀다
     · 🔥 는 남김 · ↗ 같은 화살표 · ◀ ▶ 만 있는 단추는 글자가 없어 그대로 · ● ▲ ✕ ✓ 상태 기호는 그림 글자가 아니라 그대로
     · 그림만 있는 버튼(배지 칸 · 날짜 칸 · 캐릭터)은 건드리지 않음(글자가 남을 때만 뺌)
   새로 그려지는 칸도(탭 이동 · 다시 그리기) 바로 다음 그림 때 한 번 더 — 같은 칸을 두 번 고치지 않음
   ============================================================ */
(function (global) {
  'use strict';
  var doc = global.document;
  var EMO;
  try { EMO = new RegExp('^(?:(?![🔥↗↘↔←→↑↓↩↪])(?:\\p{Extended_Pictographic}|\\p{Regional_Indicator})(?:\\uFE0F|\\u20E3|\\u200D\\p{Extended_Pictographic}|\\p{Emoji_Modifier})*\\s*)+', 'u'); }
  catch (e) { EMO = null; }                       /* 아주 옛 브라우저 — 그대로 둠 */
  var SEL = 'h1, h2, h3, h4, summary, .card-title, .gm-h, .ocw-t, .orn-mnav__t, .awb-cal__t, .awb-wk, .hub-mem__t, ' +
            'button[class*="btn"], button[class*="link"], button[class*="more"], label[class*="btn"], a[class*="btn"], .rw-notes, .rw-trend, .a2hs-b';
  var SKIP = '.tip-i, .bdg-m, .bdg-w, .ocx, .aw-cell, .gm-day, .gm-opt, .gm-char, .ah-c, .hub-tab, .gm-go__i, [data-no-tidy]';
  function hasWord(t) { return /[0-9A-Za-zㄱ-ㆎ가-힣]/.test(t || ''); }
  function onlyEmoji(t) { t = String(t || '').trim(); return !!t && EMO.test(t) && !t.replace(EMO, '').trim(); }
  function tidyOne(el) {
    if (el.__tidy === el.textContent) return;
    if (el.closest(SKIP)) return;
    if (!hasWord(el.textContent)) return;
    /* 맨 앞 글 조각(빈 줄 건너뜀) — 글이면 앞 그림 글자 빼기 · 그림만 든 작은 칸이면 숨김 · 굵은 글 같은 안쪽 칸이면 한 번 더 들어감 */
    var node = el.firstChild, depth = 0;
    while (node && depth < 3) {
      if (node.nodeType === 3) {
        if (!node.nodeValue.trim()) { node = node.nextSibling; continue; }
        var v = node.nodeValue, lead = /^\s*/.exec(v)[0], rest = v.slice(lead.length), out = rest.replace(EMO, '');
        if (out !== rest && hasWord(el.textContent.replace(rest, out))) node.nodeValue = lead + out;
        break;
      }
      if (node.nodeType !== 1) { node = node.nextSibling; continue; }
      if (node.matches && (node.matches(SKIP) || node.matches('button, a, input, select, label, [role], [tabindex], [data-orn-m]'))) break;   /* 누르는 칸(◀ ▶ 등)은 숨기지 않음 */
      if (onlyEmoji(node.textContent)) {
        if (node.style.display !== 'none') { node.style.display = 'none'; node.setAttribute('data-tidy', ''); }
        node = node.nextSibling; continue;
      }
      node = node.firstChild; depth++;
    }
    el.__tidy = el.textContent;
  }
  function run(root) {
    if (!EMO || !root || !root.querySelectorAll) return;
    var list = root.querySelectorAll(SEL);
    for (var i = 0; i < list.length; i++) tidyOne(list[i]);
  }
  var queued = false;
  function later() {
    if (queued) return;
    queued = true;
    (global.requestAnimationFrame || global.setTimeout)(function () { queued = false; run(doc.body); });
  }
  function start() {
    run(doc.body);
    if (global.MutationObserver) new MutationObserver(later).observe(doc.body, { childList: true, subtree: true });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  global.NoteTidy = { run: run, strip: function (t) { return EMO ? String(t || '').replace(EMO, '') : t; } };
})(window);
