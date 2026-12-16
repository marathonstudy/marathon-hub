/* ============================================================
   app-home-link.js — 마라톤 앱 학생 홈 맨 위 「내 러닝노트」 상자 (앱 연결 통로 · 20261216e · migration-164 · 함수 app-home-link)

   앱 서버가 만든 서명된 일회용 주소 /me/?app=h1.<앱 학생번호>.<만료>.<서명>&embed=app 으로 열 때만 켜진다.
     ?app= 이 없으면 이 파일은 아무것도 하지 않는다 — 개인 링크 · 앱 모드(?e=) · 코치룸 미리보기 · 결산 화면은 예전 그대로
   1) 주소창에서 서명을 바로 지운다(?embed=app 만 남김) → 함수 app-home-link { t } → 학생 링크 코드
      코드는 이 창 메모리에만(Hub.bootMe({ code })) — 주소 · sessionStorage · localStorage 에 남기지 않는다
      서명 틀림 · 만료 · 이미 쓴 주소 · 학생 없음 → 함수는 「없음」만 → 화면엔 짧은 안내 · 앱에 hub-home-fail
   2) ?embed=app — 앱 안 모습(app-home-link.css · html.hub-embed): 러닝노트 탭을 위로(앱 아래 메뉴와 안 겹치게) ·
      이 기기에서 나가기 · 링크 없이 바로 열기 · 홈 화면에 추가 · 공유 · 바닥 글 숨김 (앱 안 규칙은 AppMode.on 그대로 — 새 창 · 내려받기 막기)
   3) 다 뜨면 부모 창(앱)에 postMessage { type: 'hub-home-ready', height } · 그 뒤 높이가 바뀌면 { type: 'hub-home-height', height }
      실패 · 15초 안에 안 뜨면 { type: 'hub-home-fail' }
      받는 곳(origin)은 https://marathonstudy.com · https://www.marathonstudy.com · https://*.replit.dev 만 — 그 밖이면 보내지 않는다
   ============================================================ */
(function (global) {
  'use strict';

  var SEARCH = String(global.location.search || '');
  var HAS = /[?&]app=/.test(SEARCH);
  var TOKEN_RE = /[?&]app=(h1\.[0-9]{1,18}\.[0-9]{9,11}\.[A-Za-z0-9_-]{40,90})(?:&|$)/;
  var EMBED = /[?&]embed=app(?:&|$)/.test(SEARCH);
  var ORIGINS = ['https://marathonstudy.com', 'https://www.marathonstudy.com'];
  var REPLIT = /^https:\/\/([a-z0-9-]+\.)+replit\.dev$/i;
  var OPEN_TIMEOUT = 8000, READY_LIMIT = 15000;
  var AH = { on: HAS, embed: HAS && EMBED, state: '' };

  function allowed(o) { return ORIGINS.indexOf(o) > -1 || REPLIT.test(o); }
  /* 부모 창 주소 — ancestorOrigins(크롬 · 사파리) → 없으면 referrer */
  function parentOrigin() {
    try { var a = global.location.ancestorOrigins; if (a && a.length) return String(a[0]); } catch (e) {}
    try { if (global.document.referrer) return new URL(global.document.referrer).origin; } catch (e) {}
    return '';
  }
  function post(msg) {
    var p = global.parent;
    if (!p || p === global) return;
    var o = parentOrigin();
    /* 알 수 있으면 허용 목록일 때만 그 주소로 · 모르면 앱 정식 주소 두 곳으로만(다른 곳이면 브라우저가 버린다) */
    var to = o ? (allowed(o) ? [o] : []) : ORIGINS;
    to.forEach(function (t) { try { p.postMessage(msg, t); } catch (e) {} });
    AH.sent = (AH.sent || []).concat([msg.type]);
  }

  function $(id) { return global.document.getElementById(id); }
  function heightNow() {
    var c = global.document.querySelector('.container') || global.document.body;
    return Math.ceil(c.getBoundingClientRect().bottom + (global.scrollY || 0));
  }

  var done = false;
  function fail() {
    if (done) return;
    done = true; AH.state = 'fail';
    var root = $('hubRoot');
    if (root) root.innerHTML = '<div class="empty ah-stop" data-ah-stop>앱에서 다시 열어 주세요.</div>';
    var hd = $('hubHead'), tb = $('hubTabs');
    if (hd) hd.hidden = true;
    if (tb) tb.hidden = true;
    post({ type: 'hub-home-fail' });
  }
  function ready() {
    if (done) return;
    done = true; AH.state = 'ready';
    var last = heightNow();
    post({ type: 'hub-home-ready', height: last });
    var send = function () { var h = heightNow(); if (Math.abs(h - last) > 2) { last = h; post({ type: 'hub-home-height', height: h }); } };
    try { new global.ResizeObserver(send).observe(global.document.body); } catch (e) { global.setInterval(send, 800); }
  }
  /* 다 떴는지 — 탭 줄이 보이고 홈 칸에 내용이 있으면 · 러닝노트가 멈춤 화면(링크 못 찾음 등)을 그리면 실패 */
  function watch() {
    var t0 = Date.now();
    (function tick() {
      if (done) return;
      var root = $('hubRoot'), tabs = $('hubTabs'), home = $('panelHome');
      var stop = root && root.firstElementChild && root.firstElementChild.classList.contains('empty') && !/불러오는/.test(root.textContent || '');
      if (stop) { fail(); return; }
      if (tabs && !tabs.hidden && home && !home.hidden && home.querySelector('.gm-home > *')) { global.setTimeout(ready, 250); return; }
      if (Date.now() - t0 > READY_LIMIT) { fail(); return; }
      global.setTimeout(tick, 150);
    })();
  }

  function open(t) {
    var cfg = global.CONFIG && global.CONFIG.supabase;
    if (!cfg || !cfg.url) return Promise.resolve({ ok: false });
    var url = cfg.url + '/functions/v1/' + ((global.CONFIG && global.CONFIG.appHomeFunction) || 'app-home-link');
    return Promise.race([
      global.fetch(url, { method: 'POST', headers: { 'apikey': cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ t: t }) })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); }),
      new Promise(function (res) { global.setTimeout(function () { res({ ok: false }); }, OPEN_TIMEOUT); })
    ]).catch(function () { return { ok: false }; });
  }

  /* boot = Hub.bootMe · ?app= 이 없으면 false(부른 쪽이 예전 길로) */
  function start(boot) {
    if (!HAS) return false;
    var m = TOKEN_RE.exec(SEARCH);
    if (EMBED) global.document.documentElement.classList.add('hub-embed');
    if (global.AppMode) global.AppMode.on = true;               /* 앱 안 규칙 — 기억하기 · 나가기 · 공유 · 새 창 막기 (모습은 바꾸지 않음) */
    /* 주소창에서 서명 지우기 — 홈부터(#/home · 코드 없음) */
    try { global.history.replaceState(null, '', global.location.pathname + (EMBED ? '?embed=app' : '') + '#/home'); } catch (e) {}
    if (!m) { fail(); return true; }
    open(m[1]).then(function (r) {
      var code = r && r.ok && typeof r.code === 'string' && /^[A-Za-z0-9]{20,64}$/.test(r.code) ? r.code : '';
      if (!code) { fail(); return; }
      watch();
      boot({ code: code });
    });
    return true;
  }

  /* 저장 이름(localStorage 키)의 학생 코드 → 짧은 해시 (hub-home.js · finish-hub.js store · hub.js MKEY 가 ?app= 일 때만 부른다) */
  function key(k) {
    return String(k).replace(/[A-Za-z0-9]{20,64}/g, function (c) {
      var h = 0x811c9dc5;
      for (var i = 0; i < c.length; i++) { h ^= c.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
      return 'ah' + h.toString(16);
    });
  }

  AH.start = start;
  AH.key = key;
  AH.allowed = allowed;
  global.AppHome = AH;
})(typeof window !== 'undefined' ? window : globalThis);
