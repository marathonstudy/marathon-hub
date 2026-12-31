/* ============================================================
   roster-fix.js — 「오늘」 설정 창 「온라인 반 명단 맞추기」 (20261203a · migration-134 · 함수 app-sync · 20261204a 스위치 없앰)
   늘 켜짐 · 온라인 반 전체 (되돌리기 git revert)
     ① 명단 맞추기 — 하루 한 번 앱 반 명단에서 허브에 없는 앱 학생번호만 그 반 학생으로 추가(이미 있는 학생은 그대로)
     ② 끊긴 연결 보이기 — 앱에서 3회 넘게 못 찾은 학생을 「앱 연결 필요」에 · 러닝노트 앱 숫자 옆 「○월 ○일 기준」
   여기 남은 것: 마지막 확인 시각 · 지금 끊긴 연결 수 · 최근 7일 기록
   기록은 날짜 · 종류 · 횟수만 (학생 이름 · 번호 · 앱 학생번호 없음)
   ============================================================ */
(function () {
  'use strict';

  function $(s) { return document.querySelector(s); }
  function sb() { return window.SB && SB.client; }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function missingFn(e) { return /Could not find the function|does not exist|schema cache/i.test((e && e.message) || ''); }

  var KIND = { run: '반 확인', created: '새로 추가', cand: '이름 같음 → 후보', have: '이미 있음', err_roster: '앱 명단 못 받음', err_save: '추가 실패', skip_off: '건너뜀(139 실행 전)', share: '공유 레포트 토큰 채움', relink: '같은 학생 · 새 앱 아이디 → 원래 아이디로 안내' };

  function hm(v) { var t = v ? new Date(v) : null; return t && !isNaN(t) ? (t.getMonth() + 1) + '/' + t.getDate() + ' ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0') : ''; }
  function paint(v) {
    $('#rfState').textContent = (v.last_run ? '마지막 확인 ' + hm(v.last_run) : '아직 확인 전') + ' · 지금 끊긴 연결 ' + (v.lost_n || 0) + '명';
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
      if (r.error) { $('#rfState').textContent = missingFn(r.error) ? 'migration-134 SQL 을 먼저 실행해 주세요' : r.error.message; return; }
      paint(r.data || {});
    }, function () {});
    c.rpc('roster_fix_log7').then(function (r) { paintLog(r.error ? null : r.data); }, function () { paintLog(null); });
  }

  var btn = $('#tdSettingsBtn');
  if (btn) btn.addEventListener('click', load);

  window.RosterFix = { load: load };
})();
