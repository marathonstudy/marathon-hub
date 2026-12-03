/* ============================================================
   online-final.js — 「오늘」 설정 창 「온라인 정리」 (20261203c · migration-136)
   A. 제출물 · 영상 — 스위치 두 개(처음엔 모두 꺼짐) · 최근 7일 기록
     vid2   — 날짜마다 두 줄 📝 과제 + 🎬 영상(✓ 시청 · ✕ 미시청 · 빈칸 · 오늘) · 요약 「과제 n/n일 · 영상 n/n일 시청」 (계산 · 판정 그대로)
     thumbs — 미리보기 없는 사진은 원본 그대로 · 카톡 안 PDF 는 카톡 밖 브라우저로 · 코치룸이 열려 있을 때 하루 한 번 미리보기 만들기
   코치룸 화면(러닝노트 미리보기 · 제출물 보기)도 같은 스위치를 본다 — window.MH_FLAGS (hub_note_flags · 없으면 모두 꺼짐)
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

  var A_KEYS = [['vid2', '#ofVid2', '날짜별 영상'], ['thumbs', '#ofThumbs', '제출물 미리보기']];
  var KIND = { thumb_pick: '미리보기 만들 제출물', thumb_ok: '미리보기 만듦', thumb_fail: '미리보기 실패', thumb_err: '미리보기 오류',
               ui_vid2: '화면 오류 · 날짜별 영상', ui_thumbs: '화면 오류 · 제출물' };

  /* ---------- 코치룸 화면도 같은 스위치 (러닝노트 미리보기 · 제출물 크게 보기) ---------- */
  function setFlags(v) {
    var o = {}, src = v && typeof v === 'object' ? v : {};
    Object.keys(src).forEach(function (k) { o[k] = src[k]; });
    o.err = function () {};                               /* 코치룸 화면 오류는 남기지 않는다(러닝노트 쪽만) */
    window.MH_FLAGS = o;
    return o;
  }
  function loadFlags() {
    var c = sb();
    if (!c) return Promise.resolve(setFlags({}));
    return Promise.resolve(c.rpc('hub_note_flags', {})).then(function (r) { return setFlags(r && !r.error ? r.data : {}); }, function () { return setFlags({}); });
  }

  /* ---------- 하루 한 번 미리보기 만들기 (이 브라우저에서 오늘 아직 안 했으면 · 로그인한 직원) ---------- */
  var TKEY = 'mh.of.thumbs';
  function thumbsDaily() {
    var f = window.MH_FLAGS || {};
    if (f.thumbs !== true || !window.SubView || !SubView.batchThumbs) return;
    var d = today();
    try { if (localStorage.getItem(TKEY) === d) return; localStorage.setItem(TKEY, d); } catch (e) { /* 그대로 */ }
    SubView.batchThumbs().then(function (out) { if (out && (out.ok || out.fail)) console.info('[online-final] 미리보기', out.ok, '만듦 ·', out.fail, '실패'); });
  }
  function boot() {
    if (!window.SB || !SB.getSession) return;
    SB.getSession().then(function (s) {
      if (!s) return;
      loadFlags().then(function () { setTimeout(thumbsDaily, 20000); });
    }, function () {});
  }

  /* ---------- 설정 창 ---------- */
  function paint(v) {
    A_KEYS.forEach(function (k) { var el = $(k[1]); if (el) el.checked = v[k[0]] === true; });
    var on = A_KEYS.filter(function (k) { return v[k[0]] === true; }).map(function (k) { return k[2]; });
    $('#ofState').textContent = (on.length ? '켜짐: ' + on.join(' · ') : '모두 꺼짐 (예전 화면)') +
      (v.no_thumb != null ? ' · 미리보기 없는 제출물 ' + (+v.no_thumb || 0) + '개(PDF ' + (+v.no_thumb_pdf || 0) + ')' + (+v.gave_up ? ' · 3번 실패 ' + v.gave_up + '개' : '') : '');
  }
  function paintLog(rows) {
    var box = $('#ofLog');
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
    if (!c || !$('#ofBox')) return;
    $('#ofLog').textContent = '불러오는 중…';
    c.rpc('online_a_get').then(function (r) {
      if (r.error) { $('#ofState').textContent = missingFn(r.error) ? 'migration-136 SQL 을 먼저 실행해 주세요' : r.error.message; $('#ofSave').disabled = true; return; }
      $('#ofSave').disabled = false;
      paint(r.data || {});
    }, function () {});
    c.rpc('online_final_log7').then(function (r) { paintLog(r.error ? null : r.data); }, function () { paintLog(null); });
  }
  function save() {
    var v = {};
    A_KEYS.forEach(function (k) { var el = $(k[1]); v[k[0]] = !!(el && el.checked); });
    $('#ofSave').disabled = true;
    sb().rpc('online_a_set', { p: v }).then(function (r) {
      $('#ofSave').disabled = false;
      if (r.error) { toast(missingFn(r.error) ? 'migration-136 SQL 을 먼저 실행해 주세요' : r.error.message, 'bad'); return; }
      paint(r.data || v);
      loadFlags();
      toast('온라인 정리 스위치를 저장했습니다 — 학생 · 학부모가 다음에 열 때부터', 'good');
    }, function () { $('#ofSave').disabled = false; });
  }
  function runNow() {
    if (!window.SubView || !SubView.batchThumbs) return;
    loadFlags().then(function (f) {
      if (f.thumbs !== true) { toast('「제출물 미리보기」 스위치를 먼저 켜고 저장해 주세요', 'bad'); return; }
      toast('미리보기를 만드는 중… (창을 닫아도 계속됩니다)', '');
      SubView.batchThumbs().then(function (out) { if (out) toast('미리보기 ' + out.ok + '개 만듦' + (out.fail ? ' · ' + out.fail + '개 실패' : '') + (out.ok + out.fail === 0 ? ' — 오늘 만들 것이 없거나 하루 한도(120개)를 다 썼어요' : ''), out.fail ? '' : 'good'); load(); });
    });
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('#ofSave')) save();
    else if (e.target.closest('#ofRun')) runNow();
  });
  var btn = $('#tdSettingsBtn');
  if (btn) btn.addEventListener('click', load);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 3000); });
  else setTimeout(boot, 3000);

  window.OnlineFinal = { load: load, loadFlags: loadFlags, thumbsDaily: thumbsDaily, _setFlags: setFlags };
})();
