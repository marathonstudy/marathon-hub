/* ============================================================
   parent2.js — 학부모 두 번째 번호(보통 아버님)는 일부러 열 때만 (20261227e · migration-229)

   학부모 연락은 모두 첫 번째 번호(보통 어머님)로만 간다 — 두 번째 번호는 자동 · 일괄 발송에 절대 쓰지 않는다
   학생 한 명 화면(학생 상세 · 학생 명단 줄 · 미제출 사진 카드)에서만 [아버님 번호 보기] → 펼치면
     「아버님 010-…」 + [아버님 전화] [아버님 문자] (직원 휴대폰으로 직접 · 누를 때만)
   호칭은 students.parent_title2 (비었으면 첫 번째의 반대 — Store.parentTitle2Of)
   ============================================================ */
(function (global) {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  /* s = 학생 (Store 모양) · 두 번째 번호가 없으면 '' */
  function html(s, cls) {
    var p = s && global.Store && Store.parent2Of ? Store.parent2Of(s) : null;
    if (!p) return '';
    var d = Store.phoneDigits(p.number), t = p.label;
    var mob = /^01\d{8,9}$/.test(d);
    return '<span class="p2' + (cls ? ' ' + cls : '') + '" data-p2>' +
      '<button type="button" class="p2-btn" data-p2-open aria-expanded="false">' + esc(t) + ' 번호 보기</button>' +
      '<span class="p2-box" hidden><b class="p2-t">' + esc(t) + '</b> <span class="p2-n num">' + esc(Store.phoneMask ? Store.phoneMask(p.number) : p.number) + '</span>' +
        ' <a class="btn btn--sm p2-call" href="tel:' + d + '">' + esc(t) + ' 전화</a>' +
        (mob ? ' <a class="btn btn--sm p2-sms" href="sms:' + d + '">' + esc(t) + '께 문자</a>' : '') +
        ' <button type="button" class="p2-close" data-p2-open aria-label="' + esc(t) + ' 번호 접기">접기</button></span></span>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-p2-open]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var w = b.closest('[data-p2]'), box = w && w.querySelector('.p2-box'), btn = w && w.querySelector('.p2-btn');
    if (!box) return;
    var open = box.hidden;
    box.hidden = !open; btn.hidden = open; btn.setAttribute('aria-expanded', String(open));
  }, true);

  global.Parent2 = { html: html };
})(window);
