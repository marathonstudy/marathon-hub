/* ============================================================
   entry.js — 학생 공용 입구 /s/ (migration-024) · 20261218e 닫음

   20261218e — 공용 입구(반 · 이름 고르기 + 번호 뒤 8자리 로그인)는 닫았다. 학생 · 학부모는 개인 링크(레포트 · 결산)와 마라톤 앱 안 러닝노트 상자로만.
     · /s/ 화면 — 「선생님께 받은 개인 링크나 마라톤 앱으로 들어와 주세요 · 문의 …」 한 줄만 (반 · 이름 목록 · 로그인 서버 함수는 부르지 않음 · migration-171 이 닫음)
     · 이 기기에 이미 기억된 내 러닝노트 코드(예전 로그인 유지 · 개인 링크를 연 기기)가 있으면 그대로 열어 준다
       — 홈 화면 앱(시작 주소 /s/?app=1) · 예전 필기 · 복습 문자 링크(?note= · ?review= · ?todo=)가 끊기지 않게. 로그아웃하고 오면(?out=1) 안내만
   아래 EntryLogin(이 기기에 남긴 코드 · 마지막으로 연 러닝노트)은 러닝노트(/me/ · hub.js)가 그대로 쓴다
   ============================================================ */

(function (global) {
  'use strict';

  var CFG = global.CONFIG;
  var KEY = (CFG && CFG.storagePrefix || 'mhub.') + 'slogin';
  var CODE_RE = /^[A-Za-z0-9]{20,64}$/;

  /* ---------- 이 기기에 남긴 코드 (러닝노트 [로그아웃]도 같이 쓴다) ---------- */
  function get() {
    var v = '';
    try { v = global.localStorage.getItem(KEY) || ''; } catch (e) {}
    if (!v) { try { v = global.sessionStorage.getItem(KEY) || ''; } catch (e) {} }
    return CODE_RE.test(v) ? v : '';
  }
  function save(code, keep) {
    clear();
    try { (keep ? global.localStorage : global.sessionStorage).setItem(KEY, code); } catch (e) {}
  }
  function clear() {
    try { global.localStorage.removeItem(KEY); } catch (e) {}
    try { global.sessionStorage.removeItem(KEY); } catch (e) {}
  }
  /* 이 기기에서 마지막으로 연 러닝노트 (학부모 링크 포함 · 20261101k) — 홈 화면 앱(시작 주소 /s/?app=1)이 남긴 코드가 없을 때 그리로 */
  var LAST = (CFG && CFG.storagePrefix || 'mhub.') + 'lastme';
  function last(code) {
    try { if (code === '') global.localStorage.removeItem(LAST); else if (code) global.localStorage.setItem(LAST, code); else { var v = global.localStorage.getItem(LAST) || ''; return CODE_RE.test(v) ? v : ''; } } catch (e) {}
    return '';
  }
  global.EntryLogin = { KEY: KEY, get: get, save: save, clear: clear, last: last };

  var root = global.document && global.document.getElementById('enClosed');
  if (!root) return;                                   /* 러닝노트(/me/)에서는 위 도구만 쓴다 */

  /* 예전 필기 · 복습 문자 링크 (?note= · ?review= · ?todo= · migration-056) — 기억된 코드로 열면 그 칸으로 */
  function qp(k) { var m = new RegExp('[?&]' + k + '=([^&]+)').exec(global.location.search || ''); try { return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : ''; } catch (e) { return ''; } }
  var WANT = qp('todo') ? 'todo' : qp('review') ? 'review' : qp('note') ? 'note' : '';
  function kstToday() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function go(code) { global.location.replace('../me/#' + code + (WANT === 'note' ? '/photo/' + kstToday() : WANT === 'review' ? '/review' : WANT === 'todo' ? '/todo/' + kstToday() : '/home')); }

  var out = /[?&]out=1\b/.test(global.location.search || '');
  if (!out && get()) { go(get()); return; }
  if (!out && last()) { go(last()); return; }
  /* 그 밖에는 안내 한 줄만 (s/index.html) */
})(window);
