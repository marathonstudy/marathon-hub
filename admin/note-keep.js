/* ============================================================
   note-keep.js — 「오늘」 설정 창 「러닝노트 끊기 싫게」 (20261203b · migration-135 · 함수 app-sync · 20261204a 스위치 없앰)
   늘 켜짐 (되돌리기 git revert)
     레벨 설명 · 시작 N일째 · 지금까지 쌓은 것 · 「기록 다시 받는 중」 숨김 + 빈 기록 하루 한 번 다시 받기 · 나가기 정리
   여기 남은 것: 오늘 다시 받은 학생 수 · 최근 7일 기록 (날짜 · 종류 · 횟수만 · 학생 이름 · 번호 없음)
   ============================================================ */
(function () {
  'use strict';

  function $(s) { return document.querySelector(s); }
  function sb() { return window.SB && SB.client; }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function missingFn(e) { return /Could not find the function|does not exist|schema cache/i.test((e && e.message) || ''); }

  var KIND = { stale_run: '빈 기록 확인', stale_due: '다시 받을 학생', stale_ok: '다시 받음', stale_fail: '다시 받기 실패', stale_err: '다시 받기 오류', skip_off: '건너뜀(139 실행 전)',
               ui_level: '화면 오류 · 레벨 설명', ui_start: '화면 오류 · 시작 N일째', ui_keep: '화면 오류 · 쌓은 것', ui_stale: '화면 오류 · 지문 목록', ui_exit: '화면 오류 · 나가기' };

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
      if (r.error) { $('#nkState').textContent = missingFn(r.error) ? 'migration-135 SQL 을 먼저 실행해 주세요' : r.error.message; return; }
      $('#nkState').textContent = '오늘 다시 받은 학생 ' + (+(r.data && r.data.tried_today) || 0) + '명';
    }, function () {});
    c.rpc('note_keep_log7').then(function (r) { paintLog(r.error ? null : r.data); }, function () { paintLog(null); });
  }

  var btn = $('#tdSettingsBtn');
  if (btn) btn.addEventListener('click', load);

  window.NoteKeep = { load: load };
})();
