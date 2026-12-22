/* ============================================================
   online-final.js — 「오늘」 설정 창 「온라인 정리 · 제출물 · 영상」 (20261203c · migration-136 · 20261204a 스위치 없앰)
   날짜별 영상(📝 과제 + 🎬 영상 ✓ 시청 · ✕ 미시청) · 제출물 미리보기(없으면 원본 사진 · 카톡 안 PDF 는 바깥 브라우저)는 늘 켜짐
   여기 남은 것: [미리보기 지금 만들기] · 미리보기 없는 제출물 수 · 최근 7일 기록 · 코치룸이 열려 있을 때 하루 한 번 미리보기 만들기(하루 120개 한도 그대로)
   기록은 날짜 · 종류 · 횟수만 (학생 이름 · 번호 · 파일 이름 없음)
   ============================================================ */
(function () {
  'use strict';

  function $(s) { return document.querySelector(s); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI && UI.toast) UI.toast(m, k); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function missingFn(e) { return /Could not find the function|does not exist|schema cache/i.test((e && e.message) || ''); }
  function today() { return window.DDay ? DDay.today() : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }

  var KIND = { thumb_pick: '미리보기 만들 제출물', thumb_ok: '미리보기 만듦', thumb_fail: '미리보기 실패', thumb_err: '미리보기 오류',
               ui_vid2: '화면 오류 · 날짜별 영상', ui_thumbs: '화면 오류 · 제출물',
               /* B 종강반 · 새 달 반 (137) — 같은 기록 표 */
               final_made: '종강반 최종본 만듦', final_err: '최종본 오류', move: '새 달 반으로 옮김', carry: '이어 듣는 학생 옮김', carry_tok: '바뀐 공유 토큰(지금 반으로)',
               /* 143 — 지난 달 과제 토큰 채우기(하루 30번까지) · 월별 기간 규칙으로 최종본 날짜 고침 */
               share_call: '앱 반 명단 부름(지난 달 과제)', share_past: '지난 달 과제 토큰 채움', final_span: '최종본 기간 고침(월별 규칙)', ui_ended: '화면 오류 · 종강반', ui_newmonth: '화면 오류 · 새 달 반', ui_view: '화면 오류 · 종강반 화면' };

  /* 코치룸 화면(러닝노트 미리보기 · 제출물 보기)이 쓰는 window.MH_FLAGS — 늘 켜짐 · 코치룸 화면 오류는 남기지 않음(러닝노트 쪽만) */
  function setFlags() {
    var o = { level: true, start: true, keep: true, stale: true, exit: true, vid2: true, thumbs: true, err: function () {} };
    window.MH_FLAGS = o;
    return o;
  }
  setFlags();

  /* ---------- 하루 한 번 미리보기 만들기 (이 브라우저에서 오늘 아직 안 했으면 · 로그인한 직원) ---------- */
  var TKEY = 'mh.of.thumbs';
  function thumbsDaily() {
    if (!window.SubView || !SubView.batchThumbs) return;
    var d = today();
    try { if (localStorage.getItem(TKEY) === d) return; localStorage.setItem(TKEY, d); } catch (e) { /* 그대로 */ }
    SubView.batchThumbs().then(function (out) { if (out && (out.ok || out.fail)) console.info('[online-final] 미리보기', out.ok, '만듦 ·', out.fail, '실패'); })
      /* 20261219m — 정밀 분석 필기 보정본(deep-scan.js · migration-182) — 미리보기 다음 · 하루 한 번 */
      .then(function () { if (window.DeepScan) return DeepScan.daily(); });
  }
  function boot() {
    if (!window.SB || !SB.getSession) return;
    SB.getSession().then(function (s) { if (s) { setTimeout(thumbsDaily, 20000); setTimeout(pdfPages, 45000); } }, function () {});
  }
  /* 20261222j(migration-195) — PDF 쪽 그림(주간 우수자 심사용) · 코치룸을 열 때마다 최근 21일 새 PDF 20개까지(같은 PDF 는 하루 한 번만 시도) */
  function pdfPages() {
    if (!window.SubView || !SubView.batchPdfPages) return;
    SubView.batchPdfPages({ max: 20 }).then(function (o) { if (o && o.done) console.info('[online-final] PDF 쪽', o.ok, '개 PDF ·', o.pages, '쪽 · 실패', o.fail); });
  }

  /* ---------- 설정 창 (상태 · 기록만) ---------- */
  function paint(v) {
    $('#ofState').textContent = v.no_thumb != null ? '미리보기 없는 제출물 ' + (+v.no_thumb || 0) + '개(PDF ' + (+v.no_thumb_pdf || 0) + ')' + (+v.gave_up ? ' · 3번 실패 ' + v.gave_up + '개' : '') : '';
  }
  function paintLog(rows) {
    var box = $('#ofLog');
    if (!Array.isArray(rows)) { box.textContent = '기록을 불러오지 못했습니다'; return; }
    rows = rows.filter(function (r) { return KIND[r.kind] || /^carry:/.test(r.kind); });   /* carry:반 이름 — 반별 옮긴 학생 수 (20261204e) */
    if (!rows.length) { box.textContent = '최근 7일 기록 없음'; return; }
    box.innerHTML = '<table class="an-log"><thead><tr><th>날짜</th><th>종류</th><th>횟수</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var bad = /_err$|_fail$|^ui_/.test(r.kind);
        return '<tr' + (bad ? ' class="rf-bad"' : '') + '><td>' + esc(String(r.day || '').slice(5)) + '</td><td>' + esc(KIND[r.kind] || (/^carry:/.test(r.kind) ? '이어 듣는 학생 옮김 · ' + r.kind.slice(6) : r.kind)) + '</td><td>' + (+r.n || 0) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  function load() {
    var c = sb();
    if (!c || !$('#ofBox')) return;
    $('#ofLog').textContent = '불러오는 중…';
    c.rpc('online_a_get').then(function (r) {
      if (r.error) { $('#ofState').textContent = missingFn(r.error) ? 'migration-136 SQL 을 먼저 실행해 주세요' : r.error.message; return; }
      paint(r.data || {});
    }, function () {});
    c.rpc('online_final_log7').then(function (r) { paintLog(r.error ? null : r.data); }, function () { paintLog(null); });
  }
  function runNow() {
    if (!window.SubView || !SubView.batchThumbs) return;
    toast('미리보기를 만드는 중… (창을 닫아도 계속됩니다)', '');
    SubView.batchThumbs().then(function (out) { if (out) toast('미리보기 ' + out.ok + '개 만듦' + (out.fail ? ' · ' + out.fail + '개 실패' : '') + (out.ok + out.fail === 0 ? ' — 오늘 만들 것이 없거나 하루 한도(120개)를 다 썼어요' : ''), out.fail ? '' : 'good'); load(); });
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#ofRun')) runNow();
  });
  var btn = $('#tdSettingsBtn');
  if (btn) btn.addEventListener('click', load);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 3000); });
  else setTimeout(boot, 3000);

  window.OnlineFinal = { load: load, loadFlags: function () { return Promise.resolve(setFlags()); }, thumbsDaily: thumbsDaily, _setFlags: setFlags };
})();
