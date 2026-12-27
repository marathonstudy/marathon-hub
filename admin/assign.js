/* ============================================================
   assign.js — 「반 배정 필요」 (20261226b · migration-222)

   앱 반 하나(예: 「[현장] 윈터 국어 마라톤」)에 여러 학원 학생이 섞여 들어올 때
   코치룸에 없는 앱 학생 → 「오늘」 맨 위 「반 배정 필요 n명 [배정하기]」 → 창에서 반 이름 버튼을 눌러 배정(운영진 · 조교 모두)
     · 이름이 같은 학생이 이어진 반에 있으면 서버가 자동 연결 · 이어진 반이 하나뿐이면(대전) 자동 — 이 목록에 오지 않음
     · 보관된 반(작년) · 퇴원 학생 중 이름 + 번호가 같으면 「작년 기록 이어 붙이기」(그 학생을 이 반으로 옮겨 지난 기록이 이어짐)
     · [배정 안 함] — 우리 학원 학생이 아니면 목록에서 뺌(다시 묻지 않음)
   배정 전 학생은 students 에 없어서 어느 반 발송 · 우수자 · 레포트에도 들어가지 않는다
   번호는 뒤 4자리만 보인다 · 이 목록은 코치룸(운영진)에서만(app_assign_list 는 운영진만)
   ============================================================ */
(function () {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function noSql(r) { return r && r.error && /Could not find the function|does not exist|schema cache/i.test(r.error.message || ''); }

  var S = { rows: null, apps: [], at: 0, busy: false, loading: null };

  function load(force) {
    var c = sb();
    if (!c) return Promise.resolve(null);
    if (!force && S.rows && Date.now() - S.at < 60000) return Promise.resolve(S.rows);
    if (S.loading) return S.loading;
    S.loading = Promise.resolve(c.rpc('app_assign_list')).then(function (r) {
      S.loading = null;
      if (!r || r.error) { S.rows = noSql(r) ? [] : (S.rows || []); return S.rows; }
      S.rows = (r.data && r.data.rows) || [];
      S.apps = (r.data && r.data.apps) || [];
      S.at = Date.now();
      return S.rows;
    }, function () { S.loading = null; return S.rows || []; });
    return S.loading;
  }

  /* 「오늘」 맨 위 띠 */
  function paint() {
    var box = document.getElementById('tdAssign');
    if (!box) return;
    load(false).then(function (rows) {
      box = document.getElementById('tdAssign');
      if (!box) return;
      var n = (rows || []).length;
      box.hidden = !n;
      box.innerHTML = n ? '<div class="td-assign" role="status">🧭 <b>반 배정 필요 ' + n + '명</b> — 앱 반에 들어왔는데 코치룸 반이 아직 정해지지 않은 학생 ' +
        '<button class="btn btn--sm btn--primary" type="button" data-asg="open">배정하기</button></div>' : '';
    });
  }

  var dlg = null;
  function build() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'modal modal--wide';
    dlg.id = 'assignModal';
    dlg.setAttribute('aria-label', '반 배정 필요');
    dlg.innerHTML = '<div class="modal__head"><h2 class="modal__title">🧭 반 배정 필요</h2></div>' +
      '<div class="modal__body"><p class="field__hint">앱 반 명단에 있는데 코치룸에 없는 학생입니다. 다니는 학원 반을 누르면 그 반 학생이 되고, 그때부터 그 반 레포트 · 발송 · 우수자에 들어갑니다. ' +
      '이름이 같은 학생이 이미 반에 있으면 자동으로 연결되어 여기에 오지 않습니다.</p><div id="asgBody" class="asg-list">불러오는 중…</div></div>' +
      '<div class="modal__foot"><button class="btn btn--sm" type="button" data-asg="scan">앱 명단 지금 확인</button><span class="field__hint" id="asgMsg" role="status"></span>' +
      '<div class="spacer"></div><button class="btn" type="button" data-asg="close">닫기</button></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', onClick);
    return dlg;
  }
  function rowHtml(q) {
    var cands = q.cands || [];
    var prev = q.prev ? '<label class="asg-prev"><input type="checkbox" data-asg-prev="' + esc(q.prev.id) + '" checked> 작년 기록 이어 붙이기 ' +
      '<small>(이름 · 번호가 같은 학생 — ' + esc(q.prev.cls || '반 없음') + (q.prev.left ? ' · 퇴원' : '') + ' · 그 학생을 고른 반으로 옮겨 지난 기록이 이어집니다)</small></label>' : '';
    return '<div class="asg-row" data-uid="' + esc(q.uid) + '">' +
      '<div class="asg-who">' + (window.Profile ? Profile.avatar({ id: '', name: q.name }, 's') : '') + '<b>' + esc(q.name) + '</b>' + (q.grade ? ' <span class="muted-note">' + esc(q.grade) + '</span>' : '') +
      (q.tail ? ' <span class="muted-note num">번호 뒤 ' + esc(q.tail) + '</span>' : '') +
      (q.app ? '<br><span class="muted-note">앱 반 ' + esc(q.app) + '</span>' : '') + '</div>' + prev +
      '<div class="asg-acts">' + (cands.length ? cands.map(function (c) {
        return '<button class="btn btn--sm btn--primary" type="button" data-asg="set" data-cls="' + esc(c) + '">' + esc(c) + '</button>';
      }).join('') : '<span class="muted-note">배정할 반이 없습니다(반 관리에서 앱 반을 이어 주세요)</span>') +
      '<button class="btn btn--sm btn--ghost" type="button" data-asg="skip">배정 안 함</button></div></div>';
  }
  function render() {
    var b = dlg && dlg.querySelector('#asgBody');
    if (!b) return;
    var rows = S.rows || [];
    b.innerHTML = rows.length ? rows.map(rowHtml).join('') : '<p class="panel__hint">배정할 학생이 없습니다.</p>';
  }
  function open() {
    build();
    if (window.Layer) Layer.show(dlg); else dlg.showModal();
    dlg.querySelector('#asgBody').textContent = '불러오는 중…';
    load(true).then(render);
  }
  function after(msg) {
    toast(msg, 'good');
    return load(true).then(function () {
      render(); paint();
      if (window.Store && Store.refreshAll) Store.refreshAll().catch(function () {}).then(function () { window.dispatchEvent(new CustomEvent('jt:roster-changed')); });
    });
  }
  function say(t) { var m = dlg && dlg.querySelector('#asgMsg'); if (m) m.textContent = t; }

  function onClick(e) {
    var b = e.target.closest('[data-asg]');
    if (!b) return;
    var act = b.dataset.asg;
    if (act === 'close') { if (window.Layer) Layer.hide(dlg); else dlg.close(); return; }
    if (S.busy) return;
    var c = sb();
    if (!c) return;
    if (act === 'scan') {
      /* 이어진 앱 반 명단을 지금 읽기(app-sync app_roster — 읽는 김에 서버가 연결 · 배정 대기를 채움) */
      var ids = (S.apps || []).slice(0, 6);
      if (!ids.length) { say('이어진 앱 반이 없습니다 — 반 관리에서 앱 반을 이어 주세요'); return; }
      S.busy = true; say('앱 명단 읽는 중…');
      ids.reduce(function (p, id) {
        return p.then(function () { return Promise.resolve(c.functions.invoke('app-sync', { body: { action: 'app_roster', classId: id } })).catch(function () { return null; }); });
      }, Promise.resolve()).then(function () { S.busy = false; say(''); return after('앱 명단을 다시 확인했습니다'); }, function () { S.busy = false; say(''); });
      return;
    }
    var row = b.closest('.asg-row');
    if (!row) return;
    var uid = Number(row.dataset.uid);
    var q = (S.rows || []).filter(function (x) { return Number(x.uid) === uid; })[0];
    if (!q) return;
    if (act === 'set') {
      var cls = b.dataset.cls, pv = row.querySelector('[data-asg-prev]');
      var prev = pv && pv.checked ? pv.dataset.asgPrev : null;
      S.busy = true;
      Promise.resolve(c.rpc('app_assign_set', { p_uid: uid, p_class: cls, p_prev: prev })).then(function (r) {
        S.busy = false;
        if (r.error) { toast(noSql(r) ? 'migration-222 SQL 을 먼저 실행해 주세요' : r.error.message, 'bad'); return load(true).then(render); }
        return after(q.name + ' → ' + cls + (prev ? ' (작년 기록 이어 붙임)' : ''));
      }, function () { S.busy = false; });
      return;
    }
    if (act === 'skip') {
      UI.confirmAsk('배정 안 함', q.name + ' 학생을 배정하지 않습니다. 우리 학원 학생이 아니면 이렇게 빼 두세요. 다시 묻지 않습니다.', '배정 안 함').then(function (ok) {
        if (!ok) return;
        S.busy = true;
        return Promise.resolve(c.rpc('app_assign_set', { p_uid: uid, p_class: null, p_prev: null })).then(function (r) {
          S.busy = false;
          if (r.error) { toast(r.error.message, 'bad'); return; }
          return after(q.name + ' — 배정 안 함');
        });
      }).catch(function () { S.busy = false; });
    }
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('#tdAssign [data-asg="open"]');
    if (b) open();
  });

  window.Assign = { paint: paint, open: open, load: load };
})();
