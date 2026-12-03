/* ============================================================
   note-keep.js — 「오늘」 설정 창 「러닝노트 끊기 싫게」 (20261203b · migration-135 · 함수 app-sync)
   스위치 다섯 개(처음엔 모두 꺼짐) · 최근 7일 기록
     level — 홈 레벨 카드 「레벨은 이렇게 올라요」 펼치기
     start — 이름 아래 「마라톤 시작 N일째 · 첫 기록 날짜」
     keep  — 「지금까지 쌓은 것」 한 줄 · 다음 한 걸음
     stale — 학생 · 학부모 지문 목록 「기록 다시 받는 중」 숨김 + 빈 기록 하루 한 번 다시 받기(직원 [다시 받기]는 그대로)
     exit  — 학부모 링크 나가기 줄 숨김 · 학생 링크는 「이 기기에서 나가기」 한 줄
   기록은 날짜 · 종류 · 횟수만 (학생 이름 · 번호 없음)
   ============================================================ */
(function () {
  'use strict';

  function $(s) { return document.querySelector(s); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function missingFn(e) { return /Could not find the function|does not exist|schema cache/i.test((e && e.message) || ''); }

  var KEYS = [['level', '#nkLevel', '레벨 설명'], ['start', '#nkStart', '시작 N일째'], ['keep', '#nkKeep', '쌓은 것'], ['stale', '#nkStale', '다시 받는 중 숨김'], ['exit', '#nkExit', '나가기 정리']];
  var KIND = { stale_run: '빈 기록 확인', stale_due: '다시 받을 학생', stale_ok: '다시 받음', stale_fail: '다시 받기 실패', stale_err: '다시 받기 오류', skip_off: '꺼져 있어 건너뜀',
               ui_level: '화면 오류 · 레벨 설명', ui_start: '화면 오류 · 시작 N일째', ui_keep: '화면 오류 · 쌓은 것', ui_stale: '화면 오류 · 지문 목록', ui_exit: '화면 오류 · 나가기' };

  function paint(v) {
    KEYS.forEach(function (k) { var el = $(k[1]); if (el) el.checked = v[k[0]] === true; });
    var on = KEYS.filter(function (k) { return v[k[0]] === true; }).map(function (k) { return k[2]; });
    $('#nkState').textContent = on.length ? '켜짐: ' + on.join(' · ') + (v.stale ? ' · 오늘 다시 받은 학생 ' + (+v.tried_today || 0) + '명' : '') : '모두 꺼짐 (예전 화면)';
  }
  function paintLog(rows) {
    var box = $('#nkLog');
    if (!Array.isArray(rows)) { box.textContent = '기록을 불러오지 못했습니다'; return; }
    if (!rows.length) { box.textContent = '최근 7일 기록 없음'; return; }
    box.innerHTML = '<table class="an-log"><thead><tr><th>날짜</th><th>종류</th><th>횟수</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var bad = /_err$|_fail$|^ui_/.test(r.kind);
        return '<tr' + (bad ? ' class="rf-bad"' : '') + '><td>' + esc(String(r.day || '').slice(5)) + '</td><td>' + esc(KIND[r.kind] || r.kind) + '</td><td>' + (+r.n || 0) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  function load() {
    var c = sb();
    if (!c || !$('#nkBox')) return;
    $('#nkLog').textContent = '불러오는 중…';
    c.rpc('note_keep_get').then(function (r) {
      if (r.error) { $('#nkState').textContent = missingFn(r.error) ? 'migration-135 SQL 을 먼저 실행해 주세요' : r.error.message; $('#nkSave').disabled = true; return; }
      $('#nkSave').disabled = false;
      paint(r.data || {});
    }, function () {});
    c.rpc('note_keep_log7').then(function (r) { paintLog(r.error ? null : r.data); }, function () { paintLog(null); });
  }
  function save() {
    var v = {};
    KEYS.forEach(function (k) { var el = $(k[1]); v[k[0]] = !!(el && el.checked); });
    $('#nkSave').disabled = true;
    sb().rpc('note_keep_set', { p: v }).then(function (r) {
      $('#nkSave').disabled = false;
      if (r.error) { toast(missingFn(r.error) ? 'migration-135 SQL 을 먼저 실행해 주세요' : r.error.message, 'bad'); return; }
      paint(r.data || v);
      toast('러닝노트 스위치를 저장했습니다 — 학생 · 학부모가 다음에 열 때부터', 'good');
    }, function () { $('#nkSave').disabled = false; });
  }

  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#nkSave')) save(); });
  var btn = $('#tdSettingsBtn');
  if (btn) btn.addEventListener('click', load);

  window.NoteKeep = { load: load };
})();
