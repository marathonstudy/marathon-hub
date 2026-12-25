/* ============================================================
   trial-admin.js — 코치룸 「🧪 체험반」 (20261225h · migration-217 staff_trial_list · 직원만)
   체험 마라톤(체험마라톤 3일 · 5일) 학생 목록 — 지금 러닝노트 홈이 「체험 홈 · 체험 레포트」로 보이는 학생만(_hub_trial)
   한 줄 = 이름 · 체험 반 · 기간 · 낸 날 · [체험 레포트 미리보기](학생 화면) · [학부모 화면] — 미리보기는 admin/preview.js(#코드/trial)
   이름은 코치룸 화면에만 · 로그 · 저장 없음
   ============================================================ */
(function () {
  'use strict';
  function sb() { return window.SB && SB.client; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function md(d) { return /^\d{4}-\d{2}-\d{2}/.test(d || '') ? (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)) : ''; }
  function days(a, b) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a || '') || !/^\d{4}-\d{2}-\d{2}$/.test(b || '') || b < a) return 0;
    var n = 0, t = new Date(a + 'T00:00:00Z'), z = new Date(b + 'T00:00:00Z');
    for (var i = 0; t <= z && i < 40; i++, t.setUTCDate(t.getUTCDate() + 1)) { var w = t.getUTCDay(); if (w >= 1 && w <= 5) n++; }
    return n;
  }
  function rowHtml(x) {
    var n = days(x.from, x.to);
    return '<li class="tr-row" data-id="' + esc(x.id) + '"><div class="tr-row__t"><b>' + esc(x.name || '') + '</b><small>' + esc((x.title || '') + ' · ' + md(x.from) + '~' + md(x.to)) + '</small></div>' +
      '<span class="tr-row__n">' + esc((+x.done || 0) + (n ? '/' + n : '') + '일 제출') + '</span>' +
      '<span class="tr-row__b"><button type="button" class="btn btn--sm" data-pv="student" data-pv-view="trial" data-sid="' + esc(x.id) + '">체험 레포트 미리보기</button>' +
      '<button type="button" class="btn btn--sm btn--ghost" data-pv="parent" data-pv-view="trial" data-sid="' + esc(x.id) + '">학부모 화면</button></span></li>';
  }
  function listHtml(rows) {
    if (!rows.length) return '<p class="field__hint">지금 체험 홈으로 보이는 학생이 없습니다.</p>';
    return '<ul class="tr-list">' + rows.map(rowHtml).join('') + '</ul>';
  }
  var dlg = null;
  function build() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'modal';
    dlg.id = 'trialModal';
    dlg.setAttribute('aria-label', '체험반');
    dlg.innerHTML = '<div class="modal__head"><h2 class="modal__title">🧪 체험반</h2></div>' +
      '<div class="modal__body"><p class="field__hint">체험 마라톤 학생 — 러닝노트 홈이 「체험 홈 · 체험 레포트」로 보이는 학생입니다. 미리보기는 학생이 보는 화면 그대로(바뀌는 것 없음).</p>' +
      '<div id="trialBody" class="field__hint">불러오는 중…</div></div>' +
      '<div class="modal__foot"><div class="spacer"></div><button class="btn" type="button" id="trialClose">닫기</button></div>';
    document.body.appendChild(dlg);
    dlg.querySelector('#trialClose').addEventListener('click', function () { if (window.Layer) Layer.hide(dlg); else dlg.close(); });
    return dlg;
  }
  function open() {
    var el = build(), body = el.querySelector('#trialBody'), c = sb();
    if (window.Layer) Layer.show(el); else if (el.showModal) el.showModal();
    body.textContent = '불러오는 중…';
    if (!c) { body.textContent = '로그인 정보를 확인하지 못했습니다'; return; }
    Promise.resolve(c.rpc('staff_trial_list')).then(function (r) {
      if (!r || r.error) {
        body.textContent = r && r.error && /Could not find the function|does not exist|schema cache/i.test(r.error.message || '') ? 'migration-217 SQL 을 먼저 실행해 주세요' : '목록을 불러오지 못했습니다';
        return;
      }
      body.innerHTML = listHtml(Array.isArray(r.data) ? r.data : []);
    }, function () { body.textContent = '목록을 불러오지 못했습니다'; });
  }
  window.TrialAdmin = { open: open, listHtml: listHtml, rowHtml: rowHtml, days: days };
})();
