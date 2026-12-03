/* ============================================================
   roster-fix.js — 「오늘」 설정 창 「온라인 반 명단 맞추기」 (20261203a · migration-134 · 함수 app-sync)
   스위치 두 개(처음엔 둘 다 꺼짐) · 적용 반(처음엔 앱 반 163 에 연결된 반만) · 최근 7일 기록
     ① 명단 맞추기 — 하루 한 번 앱 반 명단에서 허브에 없는 앱 학생번호만 그 반 학생으로 추가(이미 있는 학생은 그대로)
     ② 끊긴 연결 보이기 — 앱에서 3회 넘게 못 찾은 학생을 「앱 연결 필요」에 · 러닝노트 앱 숫자 옆 「○월 ○일 기준」
   기록은 날짜 · 종류 · 횟수만 (학생 이름 · 번호 · 앱 학생번호 없음)
   ============================================================ */
(function () {
  'use strict';

  function $(s) { return document.querySelector(s); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function missingFn(e) { return /Could not find the function|does not exist|schema cache/i.test((e && e.message) || ''); }

  var KIND = { run: '반 확인', created: '새로 추가', cand: '이름 같음 → 후보', have: '이미 있음', err_roster: '앱 명단 못 받음', err_save: '추가 실패', skip_off: '꺼져 있어 건너뜀' };
  var cur = null;

  function target() { var r = document.querySelector('input[name="rfTarget"]:checked'); return r ? r.value : 'classes'; }
  function showParts() { var b = $('#rfClsBox'); if (b) b.hidden = target() !== 'classes'; }
  function hm(v) { var t = v ? new Date(v) : null; return t && !isNaN(t) ? (t.getMonth() + 1) + '/' + t.getDate() + ' ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0') : ''; }
  function paint(v) {
    cur = v;
    $('#rfRoster').checked = !!v.roster;
    $('#rfLost').checked = !!v.lost;
    Array.prototype.forEach.call(document.querySelectorAll('input[name="rfTarget"]'), function (r) { r.checked = r.value === (v.target || 'classes'); });
    var pick = {};
    (v.classes || []).forEach(function (c) { pick[c] = 1; });
    var all = (v.online_classes || []).map(function (c) { return c.name; });
    (v.classes || []).forEach(function (c) { if (all.indexOf(c) < 0) all.push(c); });
    var app = {};
    (v.online_classes || []).forEach(function (c) { app[c.name] = c.app; });
    $('#rfCls').innerHTML = all.length ? all.map(function (c) {
      return '<label class="check-line an-cls__i"><input type="checkbox" data-rf-cls value="' + esc(c) + '"' + (pick[c] ? ' checked' : '') + '><span>' + esc(c) +
        (app[c] ? ' <small class="field__opt">앱 반 #' + esc(app[c]) + '</small>' : ' <small class="field__opt">앱 반 없음</small>') + '</span></label>';
    }).join('') : '<span class="field__hint">온라인 반이 없습니다</span>';
    $('#rfState').textContent = '명단 맞추기 ' + (v.roster ? '켜짐' : '꺼짐') + ' · 끊긴 연결 ' + (v.lost ? '켜짐' : '꺼짐') +
      (v.last_run ? ' · 마지막 확인 ' + hm(v.last_run) : '') + (v.lost ? ' · 지금 끊긴 연결 ' + (v.lost_n || 0) + '명' : '');
    showParts();
  }
  function paintLog(rows) {
    var box = $('#rfLog');
    if (!Array.isArray(rows)) { box.textContent = '기록을 불러오지 못했습니다'; return; }
    if (!rows.length) { box.textContent = '최근 7일 기록 없음'; return; }
    box.innerHTML = '<table class="an-log"><thead><tr><th>날짜</th><th>종류</th><th>횟수</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var bad = /^err_/.test(r.kind);
        return '<tr' + (bad ? ' class="rf-bad"' : '') + '><td>' + esc(String(r.day || '').slice(5)) + '</td><td>' + esc(KIND[r.kind] || r.kind) + '</td><td>' + (+r.n || 0) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  function load() {
    var c = sb();
    if (!c || !$('#rfBox')) return;
    $('#rfLog').textContent = '불러오는 중…';
    c.rpc('roster_fix_get').then(function (r) {
      if (r.error) { $('#rfState').textContent = missingFn(r.error) ? 'migration-134 SQL 을 먼저 실행해 주세요' : r.error.message; $('#rfSave').disabled = true; return; }
      $('#rfSave').disabled = false;
      paint(r.data || {});
    }, function () {});
    c.rpc('roster_fix_log7').then(function (r) { paintLog(r.error ? null : r.data); }, function () { paintLog(null); });
  }
  function save() {
    var classes = Array.prototype.map.call(document.querySelectorAll('[data-rf-cls]:checked'), function (c) { return c.value; });
    var v = { roster: $('#rfRoster').checked, lost: $('#rfLost').checked, target: target(), classes: classes };
    if ((v.roster || v.lost) && v.target === 'classes' && !classes.length) { toast('적용할 반을 하나 이상 골라 주세요', 'bad'); return; }
    $('#rfSave').disabled = true;
    sb().rpc('roster_fix_set', { p: v }).then(function (r) {
      $('#rfSave').disabled = false;
      if (r.error) { toast(missingFn(r.error) ? 'migration-134 SQL 을 먼저 실행해 주세요' : r.error.message, 'bad'); return; }
      paint(Object.assign({}, cur || {}, r.data || v));
      toast('온라인 반 명단 맞추기를 저장했습니다 — ' + (v.target === 'all' ? '전체 온라인 반' : '고른 반 ' + classes.length + '개'), 'good');
      if (window.AppNeed && AppNeed.load) AppNeed.load();
    }, function () { $('#rfSave').disabled = false; });
  }

  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#rfSave')) save(); });
  document.addEventListener('change', function (e) { if (e.target && e.target.name === 'rfTarget') showParts(); });
  var btn = $('#tdSettingsBtn');
  if (btn) btn.addEventListener('click', load);

  window.RosterFix = { load: load };
})();
