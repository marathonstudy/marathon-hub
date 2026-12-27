/* ============================================================
   student-merge.js — 「중복 의심」 학생 합치기 (20261228m · migration-245)

   학생 → 명단 위 [중복 의심 n쌍] (같은 반 · 보관 안 함 · 학생 번호가 같은 두 학생 · 형제가 같은 번호를 쓸 수 있어 자동으로 합치지 않음)
     학생 줄 이름 옆 「중복 의심」 표시
     창: 쌍마다 남길 학생 고르기(먼저 등록된 쪽 기본) → [합치기] → 확인
       남길 학생으로 옮김: 앱 연결 · 최신 학년 · 학교 · 수강 시작일(늦은 쪽) · 레포트 입력값(겹치면 비어 있지 않은 쪽 · 둘 다면 새 쪽) ·
       복습테스트 제출 · 필기 사진 · 상담 기록 / 옮긴 쪽은 지우지 않고 보관 + 「합쳐짐 → 남긴 학생」 · 그 쪽 개인 링크로 열어도 남길 학생으로
     최근 합친 기록(누가 · 언제) · [합치기 취소] 30일 안
   번호는 화면에 보이지 않는다(쌍을 찾는 데만 서버에서 씀)
   ============================================================ */
(function () {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function md(v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? (+s.slice(5, 7)) + '/' + (+s.slice(8, 10)) : ''; }
  function kst(v) { var t = v ? new Date(v) : null; if (!t || isNaN(t)) return ''; var k = new Date(t.getTime() + 9 * 3600000); return (k.getUTCMonth() + 1) + '/' + k.getUTCDate() + ' ' + String(k.getUTCHours()).padStart(2, '0') + ':' + String(k.getUTCMinutes()).padStart(2, '0'); }

  var S = { pairs: null, merges: [], busy: false, keep: {}, msg: '' };
  function btn() { return document.getElementById('btnDupPairs'); }

  function load() {
    var c = sb();
    if (!c) return Promise.resolve(null);
    return Promise.resolve(c.rpc('staff_dup_pairs')).then(function (r) {
      if (!r || r.error || !r.data) { S.pairs = null; paintBtn(); return null; }
      S.pairs = r.data.pairs || []; S.merges = r.data.merges || [];
      paintBtn(); tagRows(); paint();
      return S.pairs;
    }, function () { S.pairs = null; paintBtn(); return null; });
  }
  function paintBtn() {
    var b = btn();
    if (!b) return;
    var n = (S.pairs || []).length, u = (S.merges || []).filter(function (m) { return m.undo; }).length;
    b.hidden = !n && !u;
    b.textContent = n ? '중복 의심 ' + n + '쌍' : '합친 학생 ' + u + '명';
    b.classList.toggle('btn--warn', !!n);
  }
  /* 학생 줄 이름 옆 「중복 의심」 */
  function tagRows() {
    var ids = {};
    (S.pairs || []).forEach(function (p) { ids[p.a.id] = 1; ids[p.b.id] = 1; });
    Array.prototype.forEach.call(document.querySelectorAll('#rosterList tr[data-id]'), function (tr) {
      var cell = tr.querySelector('.roster__name');
      if (!cell) return;
      var tag = tr.querySelector('.sm-dup');
      if (ids[tr.dataset.id] && !tag) cell.insertAdjacentHTML('afterend', ' <button type="button" class="sm-dup" data-sm-open title="같은 반 · 같은 학생 번호 학생이 하나 더 있어요 — 눌러서 확인">중복 의심</button>');
      if (!ids[tr.dataset.id] && tag) tag.parentNode.removeChild(tag);
    });
  }

  var dlg = null;
  function build() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'modal modal--wide';
    dlg.id = 'dupModal';
    dlg.setAttribute('aria-label', '중복 의심 학생');
    dlg.innerHTML = '<div class="modal__head"><h2 class="modal__title">중복 의심 학생</h2></div>' +
      '<div class="modal__body"><p class="field__hint">같은 반에서 학생 번호가 같은 두 학생이에요. 형제가 같은 번호를 쓰는 경우가 있어 자동으로 합치지 않아요 — 같은 사람일 때만 남길 학생을 골라 [합치기]를 눌러 주세요. ' +
      '옮긴 쪽은 지우지 않고 보관되며, 30일 안에는 [합치기 취소]로 되돌릴 수 있어요.</p><div id="dupBody">불러오는 중…</div></div>' +
      '<div class="modal__foot"><span class="field__hint" id="dupMsg" role="status"></span><div class="spacer"></div><button class="btn" type="button" data-sm-close>닫기</button></div>';
    document.body.appendChild(dlg);
    return dlg;
  }
  function who(x, k, i) {
    return '<label class="sm-who' + (k ? ' is-keep' : '') + '"><input type="radio" name="smKeep' + i + '" value="' + esc(x.id) + '"' + (k ? ' checked' : '') + ' data-sm-keep="' + i + '"> ' +
      (window.Profile && Profile.nameHtml ? Profile.nameHtml(x) : esc(x.name)) +
      ' <span class="muted-note num">' + esc([x.grade, md(x.created) ? md(x.created) + ' 등록' : '', x.linked ? '앱 연결 있음' : '앱 연결 없음'].filter(Boolean).join(' · ')) + '</span>' +
      (k ? ' <span class="sm-keep">남길 학생</span>' : '') + '</label>';
  }
  function paint() {
    var b = dlg && dlg.querySelector('#dupBody');
    if (!b) return;
    var ps = S.pairs || [];
    var h = ps.length ? '<ul class="sm-list">' + ps.map(function (p, i) {
      var k = S.keep[i] || p.a.id;
      return '<li class="sm-pair" data-sm-i="' + i + '"><p class="sm-cls"><b>' + esc(p.cls) + '</b>' + (p.same_name ? '' : ' <span class="kg-need">이름이 달라요 — 형제일 수 있어요</span>') + '</p>' +
        who(p.a, k === p.a.id, i) + who(p.b, k === p.b.id, i) +
        '<div class="sm-acts"><button type="button" class="btn btn--sm btn--primary" data-sm-merge="' + i + '"' + (S.busy ? ' disabled' : '') + '>합치기</button></div></li>';
    }).join('') + '</ul>' : '<p class="panel__hint">중복 의심 학생이 없어요.</p>';
    var ms = (S.merges || []);
    if (ms.length) h += '<h3 class="sm-h">최근 합친 학생</h3><ul class="sm-list sm-done">' + ms.map(function (m) {
      return '<li class="sm-pair"><span>' + esc(m.drop_name) + ' → <b>' + esc(m.keep_name) + '</b></span> <span class="muted-note">' + esc((m.by || '') + ' · ' + kst(m.at)) + '</span> ' +
        (m.undo ? '<button type="button" class="btn btn--sm btn--ghost" data-sm-undo="' + esc(m.id) + '"' + (S.busy ? ' disabled' : '') + '>합치기 취소</button>' : '<span class="muted-note">30일이 지나 취소 못 함</span>') + '</li>';
    }).join('') + '</ul>';
    b.innerHTML = h;
    var mg = dlg.querySelector('#dupMsg'); if (mg) mg.textContent = S.msg || '';
  }
  function open() {
    build();
    if (window.Layer) Layer.show(dlg); else if (dlg.showModal) dlg.showModal();
    S.msg = ''; paint();
    load();
  }
  function done(msg) {
    toast(msg, 'good');
    S.keep = {};
    return load().then(function () {
      if (window.Store && Store.refreshAll) Store.refreshAll().catch(function () {}).then(function () { window.dispatchEvent(new CustomEvent('jt:roster-changed')); });
    });
  }
  function merge(i) {
    var p = (S.pairs || [])[i], c = sb();
    if (!p || !c || S.busy) return;
    var keep = S.keep[i] || p.a.id, kx = keep === p.a.id ? p.a : p.b, dx = keep === p.a.id ? p.b : p.a;
    Promise.resolve(UI.confirmAsk('두 학생을 합칠까요?',
      dx.name + ' 학생의 앱 연결 · 레포트 입력값 · 복습테스트 · 필기 사진 · 상담 기록을 ' + kx.name + ' 학생(' + md(kx.created) + ' 등록)으로 옮기고, ' + dx.name + ' 학생은 보관합니다. ' +
      '개인 링크는 ' + kx.name + ' 학생 것을 그대로 쓰고, 옮긴 쪽 링크로 열어도 ' + kx.name + ' 학생으로 열려요. 30일 안에는 취소할 수 있어요.', '합치기', '취소')).then(function (ok) {
      if (!ok) return;
      S.busy = true; S.msg = '합치는 중…'; paint();
      return Promise.resolve(c.rpc('student_merge', { p_keep: kx.id, p_drop: dx.id })).then(function (r) {
        S.busy = false;
        if (!r || r.error || !r.data || !r.data.ok) { S.msg = (r && r.error && r.error.message) || '합치지 못했어요'; paint(); return; }
        S.msg = '';
        return done(dx.name + ' → ' + kx.name + ' 합쳤어요 (옮긴 기록 ' + (r.data.moved || 0) + '줄)');
      }, function () { S.busy = false; S.msg = '합치지 못했어요(연결)'; paint(); });
    });
  }
  function undo(id) {
    var c = sb();
    if (!c || S.busy) return;
    Promise.resolve(UI.confirmAsk('합치기를 취소할까요?', '옮긴 기록을 원래 학생으로 돌리고, 보관한 학생을 다시 꺼냅니다.', '합치기 취소', '그대로')).then(function (ok) {
      if (!ok) return;
      S.busy = true; paint();
      return Promise.resolve(c.rpc('student_merge_undo', { p_id: +id })).then(function (r) {
        S.busy = false;
        if (!r || r.error || !r.data || !r.data.ok) { S.msg = (r && r.error && r.error.message) || '취소하지 못했어요'; paint(); return; }
        return done('합치기를 취소했어요 — 두 학생이 원래대로');
      }, function () { S.busy = false; S.msg = '취소하지 못했어요(연결)'; paint(); });
    });
  }

  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    if (t.closest('#btnDupPairs') || t.closest('[data-sm-open]')) { open(); return; }
    if (!dlg || !dlg.contains(t)) return;
    if (t.closest('[data-sm-close]')) { if (window.Layer) Layer.hide(dlg); else dlg.close(); return; }
    var m = t.closest('[data-sm-merge]');
    if (m) { merge(+m.getAttribute('data-sm-merge')); return; }
    var u = t.closest('[data-sm-undo]');
    if (u) undo(u.getAttribute('data-sm-undo'));
  });
  document.addEventListener('change', function (e) {
    var r = e.target && e.target.closest ? e.target.closest('[data-sm-keep]') : null;
    if (!r) return;
    S.keep[+r.getAttribute('data-sm-keep')] = r.value;
    paint();
  });
  /* 명단을 다시 그리면 표시도 다시 */
  var watching = false;
  function watch() {
    var list = document.getElementById('rosterList');
    if (watching || !list || !window.MutationObserver) return;
    watching = true;
    var tm = null;
    new MutationObserver(function () { clearTimeout(tm); tm = setTimeout(tagRows, 50); }).observe(list, { childList: true });
  }
  window.addEventListener('jt:roster-changed', function () { watch(); load(); });
  function boot() { if (sb() && btn()) { watch(); load(); } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 1200); }); else setTimeout(boot, 1200);

  window.StudentMerge = { load: load, open: open, tagRows: tagRows, _state: function () { return S; } };
})();
