/* ============================================================
   deep-diary.js — 코치룸 「성장 일기」 카드 숨기기 · 보이기 (20261219m · migration-182 · 원장 · 담당자)
   학생 목록 줄 [성장 일기] → 그 학생이 과제를 내며 쓴 「잘한 점」 · 「발전하고 싶은 점」 카드 목록(최근 순)
   카드마다 [숨기기] / [다시 보이기] — 숨긴 카드는 러닝노트 정밀 분석(학생 · 학부모 링크) 서버 응답에서부터 빠짐(staff_deep_hide)
   ============================================================ */
(function () {
  'use strict';
  function sb() { return window.SB && SB.client; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function kday(s) { var t = Date.parse(s); return isFinite(t) ? new Date(t + 9 * 3600e3).toISOString().slice(0, 10) : ''; }
  var dlg = null, CUR = { sid: '', rows: [] };
  function modal() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'modal modal--wide gd-modal';
    dlg.id = 'deepDiaryModal';
    dlg.setAttribute('aria-labelledby', 'ddTitle');
    dlg.innerHTML = '<div class="modal__head"><h2 class="modal__title" id="ddTitle">📔 성장 일기</h2>' +
      '<p class="modal__desc">학생이 과제를 내며 쓴 잘한 점 · 발전하고 싶은 점입니다. 숨긴 카드는 러닝노트 정밀 분석(학생 · 학부모 화면)에 나오지 않아요.</p></div>' +
      '<div class="modal__body" id="ddBody"></div>' +
      '<div class="modal__foot"><div class="spacer"></div><button type="button" class="btn" data-dd-close>닫기</button></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', onClick);
    return dlg;
  }
  function paint() {
    var b = document.getElementById('ddBody');
    if (!b) return;
    var rows = CUR.rows;
    if (!rows.length) { b.innerHTML = '<p class="muted-note">아직 받은 성장 일기가 없어요. (앱 기록에 잘한 점 · 발전하고 싶은 점이 들어오면 여기에 보여요)</p>'; return; }
    var nh = rows.filter(function (r) { return r.hide; }).length;
    b.innerHTML = '<p class="muted-note">' + rows.length + '장 · 숨김 ' + nh + '장</p><ul class="gd-list">' + rows.map(function (r, i) {
      return '<li class="gd-row' + (r.hide ? ' gd-row--off' : '') + '"><span class="gd-k gd-k--' + r.k + '">' + (r.k === 'sp' ? '잘한 점' : '발전하고 싶은 점') + '</span>' +
        '<span class="gd-d">' + esc(kday(r.at)) + '</span><span class="gd-t">' + esc(r.t) + '</span>' +
        '<button type="button" class="btn btn--sm' + (r.hide ? ' btn--primary' : ' btn--ghost') + '" data-dd-i="' + i + '">' + (r.hide ? '다시 보이기' : '숨기기') + '</button></li>';
    }).join('') + '</ul>';
  }
  function open(sid, name) {
    var c = sb();
    if (!c || !sid) return;
    CUR = { sid: sid, rows: [] };
    var d = modal();
    document.getElementById('ddTitle').textContent = '📔 성장 일기' + (name ? ' — ' + name : '');
    document.getElementById('ddBody').innerHTML = '<p class="muted-note">불러오는 중…</p>';
    if (!d.open) d.showModal();
    Promise.resolve(c.rpc('staff_deep_diary', { p_student: sid })).then(function (r) {
      if (CUR.sid !== sid) return;
      if (r.error) { document.getElementById('ddBody').innerHTML = '<p class="muted-note">' + (/staff_deep_diary/.test(r.error.message || '') ? 'migration-182 SQL 을 먼저 실행해 주세요' : esc(r.error.message)) + '</p>'; return; }
      CUR.rows = Array.isArray(r.data) ? r.data : [];
      paint();
    }, function () { document.getElementById('ddBody').innerHTML = '<p class="muted-note">불러오지 못했습니다</p>'; });
  }
  function onClick(e) {
    var t = e.target;
    if (t.closest('[data-dd-close]')) { dlg.close(); return; }
    var b = t.closest('[data-dd-i]');
    if (!b) return;
    var r = CUR.rows[+b.getAttribute('data-dd-i')];
    if (!r) return;
    b.disabled = true;
    var on = !r.hide;
    Promise.resolve(sb().rpc('staff_deep_hide', { p_student: CUR.sid, p_ref: r.ref, p_on: on })).then(function (x) {
      if (x.error || x.data !== true) { toast('바꾸지 못했습니다' + (x.error ? ' — ' + x.error.message : ''), 'bad'); b.disabled = false; return; }
      r.hide = on; paint();
      toast(on ? '숨겼어요 · 러닝노트에 나오지 않아요' : '다시 보여요', 'good');
    }, function () { b.disabled = false; });
  }
  /* 학생 목록 줄 [성장 일기] (app.js 줄 버튼 · data-act="diary") */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-act="diary"]');
    if (!b) return;
    var tr = b.closest('tr');
    var name = tr && tr.querySelector('.roster__name');
    open(tr && tr.dataset.id, name ? name.textContent.trim() : '');
  });
  window.DeepDiary = { open: open };
})();
