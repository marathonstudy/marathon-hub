/* ============================================================
   app-mode.js — 마라톤 앱 안 「내 러닝노트」 (앱 모드 · 20261127a · migration-133 · 함수 hub-embed)

   앱이 서버에서 만든 서명 링크 /me/?e=v1.<앱 학생번호>.<만료>.<서명> 으로 열 때만 켜진다.
     일반 링크(#코드 · ?c=코드 · 기억한 기기) · 코치룸 미리보기 · 현강 화면은 이 파일이 아무것도 하지 않는다 (AppMode.on = false)
   1) 함수 hub-embed { do: "open", t } → 그 학생의 학생 링크 코드 → 러닝노트가 지금처럼 그 코드로 연다 (#코드/home)
      만료 · 위조 → 「앱에서 다시 열어 주세요」 · 스위치 꺼짐 · 대상 아님 → 「잠시 쉬는 중」 (코치룸 설정 「앱 러닝노트」)
      같은 창에서 다시 열면(새로고침) 이 창(sessionStorage)에 남긴 코드로 — 서버에 다시 묻지 않는다 · 이 기기(localStorage)에는 남기지 않는다
   2) 모습(app-mode.css · 통과 시안 .local/앱모드시안) — 앱 위쪽 막대(닫기 + 「내 러닝노트」) → 보라 프로필 카드 → 알약 탭 →
      오늘 할 일(완주 현황 · 이번 주 퀘스트) → 이번 달 완주 달력 미리보기(온라인 반) → 나머지
      휴대폰 1단 · 패드(768~1279) · 노트북(1280~) 2단(왼쪽 프로필 · 탭 · 오늘 / 오른쪽 나머지 · 최대 1100)
   3) 뒤로(닫기) — 앱에 「닫기」 신호만 보낸다 (React Native · iOS · 안드로이드 · iframe 부모). 받는 곳이 없으면 아무 일도 없다
   ============================================================ */
(function (global) {
  'use strict';

  var TOKEN_RE = /[?&]e=(v1\.[0-9]{1,18}\.[0-9]{9,11}\.[A-Za-z0-9_-]{40,90})(?:&|$)/;
  var SKEY = 'mh.inapp';
  var OPEN_TIMEOUT = 8000;
  var AM = { on: false, runPreview: null };

  function token() { var m = TOKEN_RE.exec(String(global.location.search || '')); return m ? m[1] : ''; }
  function sess(v) {
    try {
      if (v === undefined) return JSON.parse(global.sessionStorage.getItem(SKEY) || 'null');
      global.sessionStorage.setItem(SKEY, JSON.stringify(v));
    } catch (e) { /* 그대로 */ }
    return null;
  }
  function $(id) { return document.getElementById(id); }

  /* ---------- 앱에 「닫기」 신호 ---------- */
  function close() {
    var msg = { type: 'hub:close' };
    try { if (global.ReactNativeWebView && global.ReactNativeWebView.postMessage) { global.ReactNativeWebView.postMessage(JSON.stringify(msg)); return; } } catch (e) {}
    try { if (global.webkit && global.webkit.messageHandlers && global.webkit.messageHandlers.hubClose) { global.webkit.messageHandlers.hubClose.postMessage('close'); return; } } catch (e) {}
    try { if (global.HubBridge && typeof global.HubBridge.close === 'function') { global.HubBridge.close(); return; } } catch (e) {}
    try { if (global.parent && global.parent !== global) global.parent.postMessage(msg, '*'); } catch (e) {}
    /* 받는 곳이 없으면 아무 일도 하지 않는다 */
  }

  /* ---------- 모습 ---------- */
  var BACK_SVG = '<svg width="24" height="24" viewBox="0 0 512 512" aria-hidden="true"><path fill="none" stroke="#212121" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="M328 112L184 256l144 144"/></svg>';
  var L = null, R = null, slotP = null, slotT = null, lay = null;
  function look() {
    document.documentElement.classList.add('in-app');
    var c = document.querySelector('.container');
    if (!c || $('appTop')) return;
    var top = document.createElement('header');
    top.className = 'app-topbar'; top.id = 'appTop';
    top.innerHTML = '<div class="app-topbar__in"><button class="app-topbar__back" id="appBack" type="button" aria-label="닫기 (앱으로)">' + BACK_SVG + '</button>' +
      '<h1 class="app-topbar__t">내 러닝노트</h1><span class="app-topbar__sp"></span></div>';
    document.body.insertBefore(top, document.body.firstChild);
    $('appBack').addEventListener('click', close);
    /* 2단 틀 — 왼쪽(프로필 · 상단 바 · 탭 · 오늘) / 오른쪽(본문) */
    lay = document.createElement('div'); lay.className = 'lay'; lay.id = 'appLay';
    L = document.createElement('div'); L.className = 'lay__l';
    R = document.createElement('div'); R.className = 'lay__r';
    slotP = document.createElement('div'); slotP.className = 'gm-home app-slot'; slotP.id = 'appProf';
    slotT = document.createElement('div'); slotT.className = 'gm-home app-slot'; slotT.id = 'appToday';
    var bar = $('hubBar'), tabs = $('hubTabs'), root = $('hubRoot');
    c.insertBefore(lay, tabs || root);
    L.appendChild(slotP);
    if (bar) L.appendChild(bar);
    if (tabs) L.appendChild(tabs);
    L.appendChild(slotT);
    lay.appendChild(L); lay.appendChild(R);
    if (root) R.appendChild(root);
  }

  /* 홈이 다시 그려질 때마다 — 프로필 카드는 왼쪽 맨 위 · 오늘 할 일은 탭 아래 · 완주 달력 미리보기는 오른쪽 맨 위 */
  var moving = false, calHtml = null, calAsked = false;
  function sync() {
    if (moving || !slotP) return;
    moving = true;
    try {
      var ph = $('panelHome');
      if (ph) {
        var prof = ph.querySelector('#gmProfile');
        if (prof) { slotP.innerHTML = ''; slotP.appendChild(prof); }
        var today = ph.querySelector('#ornCard') || ph.querySelector('#gmQuest');
        if (today) { slotT.innerHTML = ''; slotT.appendChild(today); }
        var home = ph.querySelector('.gm-home');
        if (home && !home.querySelector('#appCalPrev')) {
          if (calHtml) home.insertBefore(calCard(calHtml), home.firstChild);
          else askCal();
        }
      }
      var onHome = !!(ph && !ph.hidden);
      slotT.hidden = !onHome;
      L.classList.toggle('has-prof', !!slotP.firstChild);
    } finally { moving = false; }
  }
  function calCard(html) {
    var box = document.createElement('div');
    box.innerHTML = html;
    var cal = box.querySelector('.orn-cal');
    var card = document.createElement('section');
    card.className = 'card calprev'; card.id = 'appCalPrev';
    card.innerHTML = '<div class="card-title">🗓️ 이번 달 완주 달력</div>';
    if (cal) { cal.setAttribute('aria-hidden', 'true'); card.appendChild(cal); }
    var go = document.createElement('button');
    go.type = 'button'; go.className = 'hub-btn hub-btn--ghost calprev__go'; go.setAttribute('data-app-go', 'run'); go.textContent = '완주 달력 보기 ›';
    card.appendChild(go);
    return card;
  }
  function askCal() {
    if (calAsked || typeof AM.runPreview !== 'function') return;
    calAsked = true;
    Promise.resolve().then(function () { return AM.runPreview(); }).then(function (html) {
      if (!html || !/orn-cal/.test(html)) { calAsked = false; return; }      /* 온라인 반이 아니거나 아직 — 다음에 다시 */
      calHtml = html;
      sync();
    }, function () { calAsked = false; });
  }
  function watch() {
    var root = $('hubRoot');
    if (!root || !global.MutationObserver) return;
    new MutationObserver(function () { sync(); }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    /* 미리보기 달력 · 「완주 달력 보기 ›」 → 완주 달력 탭 */
    document.addEventListener('click', function (e) {
      var g = e.target.closest && e.target.closest('[data-app-go], #appCalPrev .orn-cal');
      if (!g) return;
      var t = $('tabRun');
      if (t && !t.hidden) { t.click(); global.scrollTo(0, 0); }
    });
  }

  /* ---------- 앱 안 모드 규칙 — 한 곳 (20261204b) ----------
     러닝노트의 새 버튼 · 링크는 여기 규칙을 같이 따른다 (시스템지도 개발 원칙)
     1) 숨김(app-mode.css 「앱 안 숨김」 한 줄) — 앱에서 자세히 보기 ↗ · 공유 · 홈 화면에 추가 · 이 기기에서 나가기 · 기억하기 · 카톡 바깥 열기
     2) 새 창 · 카톡 바깥 · 내려받기 링크 → 앱 밖으로 나가지 않게
        사진 → 러닝노트 안 「크게 보기」 창 · 그 밖(원본 PDF 등) → 그 자리에 「앱 과제 화면에서 보기」 한 줄
     3) 앱 안은 학생 링크 코드로만 열린다(hub-embed) → 늘 학생용 화면 */
  var IMG_RE = /\.(jpe?g|png|gif|webp|heic|heif|avif)(\?|#|$)/i;
  var NOTE = '앱 안에서는 열 수 없어요 · 앱 과제 화면에서 보기';
  function isImg(url) { return IMG_RE.test(url) || /\/storage\/v1\/object\/sign\/sub-thumbs\//.test(url); }
  function note(near) {
    var old = document.getElementById('appNote');
    if (old) old.parentNode.removeChild(old);
    var p = document.createElement('p');
    p.className = 'app-note'; p.id = 'appNote'; p.setAttribute('role', 'status');
    p.textContent = NOTE;
    if (near && near.parentNode) near.parentNode.insertBefore(p, near.nextSibling);
    else document.body.appendChild(p);
    setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, 6000);
  }
  /* 화면 안에서 보기 — 사진은 크게 보기 창(sub-view.js) · 아니면 안내 한 줄 */
  function view(url, near) {
    var u = String(url || '');
    if (/^https:\/\//.test(u) && isImg(u) && global.SubView && global.SubView.lbOpen) {
      global.SubView.lbOpen([{ f: { day: '', kind: 'image', big: u, open: '' } }], 0);
      return 'img';
    }
    note(near);
    return 'note';
  }
  function guard(e) {
    if (!AM.on || !e.target || !e.target.closest) return;
    var a = e.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (a.target !== '_blank' && !/^(kakaotalk|intent|market|itms-apps?):/i.test(href) && !a.hasAttribute('download')) return;
    e.preventDefault(); e.stopPropagation();
    var real = /^kakaotalk:\/\/web\/openExternal\?url=/.test(href) ? decodeURIComponent(href.replace(/^kakaotalk:\/\/web\/openExternal\?url=/, '')) : a.href;
    view(real, a);
  }
  document.addEventListener('click', guard, true);
  /* 일반 링크면 앱 밖 주소로 가던 곳(레포트 자료 내려받기 등) — 앱 안이면 view 로 */
  AM.go = function (url, near) { if (AM.on) return view(url, near); global.location.href = url; return 'go'; };
  AM.view = view;
  AM.NOTE = NOTE;

  /* ---------- 막혔을 때 ---------- */
  var MSG = {
    paused:  '앱 러닝노트가 잠시 쉬는 중이에요.<br>조금 뒤에 다시 열어 주세요.',
    expired: '앱에서 다시 열어 주세요.',
    bad:     '앱에서 다시 열어 주세요.',
    nolink:  '러닝노트 연결이 아직 안 됐어요.<br>선생님께 알려 주세요.',
    fail:    '불러오지 못했어요.<br>앱에서 다시 열어 주세요.'
  };
  function stop(reason) {
    var root = $('hubRoot');
    if (root) root.innerHTML = '<div class="empty app-stop" role="alert" data-app-stop="' + (MSG[reason] ? reason : 'fail') + '">' + (MSG[reason] || MSG.fail) + '</div>';
  }

  /* ---------- 서명 확인 → 코드 ---------- */
  function open(t) {
    var cfg = global.CONFIG && global.CONFIG.supabase;
    if (!cfg || !cfg.url) return Promise.resolve({ ok: false, reason: 'fail' });
    var url = cfg.url + '/functions/v1/' + ((global.CONFIG && global.CONFIG.embedFunction) || 'hub-embed');
    return Promise.race([
      fetch(url, { method: 'POST', headers: { 'apikey': cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ do: 'open', t: t }) })
        .then(function (r) { return r.json().catch(function () { return { ok: false, reason: 'fail' }; }); }),
      new Promise(function (res) { setTimeout(function () { res({ ok: false, reason: 'fail' }); }, OPEN_TIMEOUT); })
    ]).catch(function () { return { ok: false, reason: 'fail' }; });
  }

  /* boot = Hub.bootMe — 앱 모드가 아니면 바로 부른다 (지금과 같음) */
  function start(boot) {
    var t = token();
    if (!t) { boot(); return; }
    AM.on = true;
    look();
    watch();
    var go = function (code) {
      var want = /^[A-Za-z0-9]{20,64}$/.test(code) ? code : '';
      if (!want) { stop('fail'); return; }
      var cur = String(global.location.hash || '').replace(/^#/, '').split('/');
      var view = cur[0] === want && cur[1] ? cur.slice(1).join('/') : 'home';
      try { global.history.replaceState(null, '', global.location.pathname + global.location.search + '#' + want + '/' + view); } catch (e) { global.location.hash = want + '/' + view; }
      boot();
    };
    var kept = sess();
    if (kept && kept.t === t && kept.code) { go(kept.code); return; }
    open(t).then(function (r) {
      if (r && r.ok && r.code) { sess({ t: t, code: r.code }); go(r.code); return; }
      stop((r && r.reason) || 'fail');
    });
  }

  /* 서명 링크로 열렸는지는 처음부터 안다 — 다른 파일이 그리기 전에 AppMode.on 을 볼 수 있게 */
  if (token()) AM.on = true;

  AM.start = start;
  AM.close = close;
  AM.sync = sync;
  global.AppMode = AM;
})(typeof window !== 'undefined' ? window : globalThis);
