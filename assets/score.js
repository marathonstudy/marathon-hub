/* ============================================================
   score.js — 복습테스트 시험지 QR 「내 점수 입력하기」 (/me/score/ · migration-248 · 20261228o)

   QR 주소: 현강 묶음 ?g=묶음 코드 · 묶음에 안 든 반 ?c=반 코드
   1) 이 기기에 그 범위 학생의 점수 열쇠나 학생 개인 링크(이 기기에 기억한 것)가 있으면 → 「○○ 학생 맞나요? [맞아요] [다른 학생]」
   2) 아니면 반 고르기(묶음만) → 이름 고르기(가린 이름) → 휴대폰 번호 뒤 4자리 → 맞으면 이 기기에 점수 열쇠만 기억
      (점수 입력에만 쓰는 열쇠 · 러닝노트를 여는 열쇠가 아니다) · 틀림이 많으면 서버가 10분 잠금
   3) 그 반 오늘 · 어제 수업의 켜진 복습테스트 → 맞은 개수 → [제출] → 「제출했어요 ✓」 · 낸 시험은 「제출함 · 고치기」
   이 화면에는 이름(가린) · 점수 말고 다른 학생 정보 · 러닝노트 내용이 없다
   ============================================================ */
(function (global) {
  'use strict';

  var CFG = global.CONFIG || {};
  var PRE = (CFG.storagePrefix || 'mhub.');
  var KEYS = PRE + 'score.keys';
  var DEV = PRE + 'score.dev';
  var doc = global.document;

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ls(k, v) {
    try {
      if (v === undefined) return global.localStorage.getItem(k) || '';
      if (v === null) global.localStorage.removeItem(k); else global.localStorage.setItem(k, v);
    } catch (e) { /* 저장 못 하는 기기 — 이번만 */ }
    return '';
  }
  function md(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return '';
    var dow = ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
    return (+m[2]) + '/' + (+m[3]) + '(' + dow + ') 수업';
  }

  /* ---------- 주소 · 이 기기 ---------- */
  var q = String(global.location.search || '');
  var mg = /[?&]g=([0-9a-f]{12})(?:&|$)/.exec(q), mc = /[?&]c=([0-9a-f]{12})(?:&|$)/.exec(q);
  var KIND = mg ? 'g' : (mc ? 'c' : ''), CODE = mg ? mg[1] : (mc ? mc[1] : '');
  var SCOPE = KIND + ':' + CODE;

  function keyMap() { try { var o = JSON.parse(ls(KEYS) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function keyList() {
    var o = keyMap(), out = [];
    if (o[SCOPE]) out.push(o[SCOPE]);
    Object.keys(o).forEach(function (k) { if (k !== SCOPE && out.indexOf(o[k]) === -1) out.push(o[k]); });
    return out.slice(0, 5);
  }
  function keySave(key) {
    var o = keyMap();
    if (key) o[SCOPE] = key; else delete o[SCOPE];
    var ks = Object.keys(o);
    while (ks.length > 8) { delete o[ks.shift()]; }
    ls(KEYS, JSON.stringify(o));
  }
  /* 이 기기에 기억한 학생 개인 링크(러닝노트 「기억」 · 학생 입구 로그인 유지) — 서버가 그 범위 학생 링크인지 본다 */
  function hubList() {
    var out = [];
    [PRE + 'lastme', PRE + 'slogin'].forEach(function (k) {
      var v = ls(k);
      if (!v) { try { v = global.sessionStorage.getItem(k) || ''; } catch (e) { v = ''; } }
      if (v && out.indexOf(v) === -1) out.push(v);
    });
    return out;
  }
  function device() {
    var d = ls(DEV);
    if (!/^[0-9a-z]{16,40}$/.test(d)) {
      d = '';
      for (var i = 0; i < 24; i++) d += '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 36)];
      ls(DEV, d);
    }
    return d;
  }

  /* ---------- 서버 ---------- */
  function rpc(name, args) {
    var sb = CFG.supabase || {};
    return global.fetch(sb.url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { 'apikey': sb.key, 'Authorization': 'Bearer ' + sb.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(args)
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok) return { ok: false, reason: 'server' };
        return j || { ok: false, reason: 'server' };
      });
    }, function () { return { ok: false, reason: 'net' }; });
  }

  /* ---------- 화면 ---------- */
  var st = { open: null, cls: '', names: null, pick: null, who: null, tests: null, edit: {}, busy: false, msg: '', done: false };
  var body = function () { return doc.getElementById('scBody'); };
  function draw(html) { body().innerHTML = html; }
  function msgHtml() { return st.msg ? '<p class="sc-msg sc-msg--bad" role="alert">' + esc(st.msg) + '</p>' : ''; }
  var REASON = {
    qr: 'QR 을 다시 찍어 주세요. (이 QR 은 지금 쓸 수 없어요)',
    net: '인터넷 연결을 확인하고 다시 해 주세요.',
    server: '잠시 뒤 다시 해 주세요.',
    wrong: '번호가 맞지 않아요.',
    same: '같은 번호를 쓰는 학생이 있어요. 선생님께 말해 주세요.',
    nophone: '등록된 번호가 없어요. 선생님께 말해 주세요.',
    closed_test: '지금은 이 시험을 입력할 수 없어요.',
    locked: '선생님이 확인한 점수라 고칠 수 없어요.',
    count: '맞은 개수를 다시 확인해 주세요.'
  };

  function start() {
    if (!KIND) { doc.getElementById('scSub').textContent = ''; draw('<p class="sc-msg sc-msg--bad">' + REASON.qr + '</p>'); return; }
    draw('<p class="sc-msg">불러오는 중…</p>');
    rpc('score_open', { p_kind: KIND, p_code: CODE, p_keys: keyList(), p_hubs: hubList() }).then(function (r) {
      if (!r || !r.ok) { draw('<p class="sc-msg sc-msg--bad">' + esc(REASON[r && r.reason] || REASON.qr) + '</p>'); return; }
      st.open = r;
      doc.getElementById('scSub').textContent = (r.title ? r.title + ' · ' : '') + '복습테스트';
      if (r.known) { st.who = r.known; askMe(); return; }
      chooseStart();
    });
  }
  function chooseStart() {
    st.who = null; st.pick = null; st.names = null; st.msg = '';
    if (st.open.classes.length === 1) { st.cls = st.open.classes[0]; loadNames(); } else { st.cls = ''; drawClasses(); }
  }

  /* 1) 이 기기에 기억한 학생 */
  function askMe() {
    draw('<p class="sc-q">' + esc(st.who.name) + ' 학생 맞나요?</p>' +
      '<div class="sc-row"><button type="button" class="sc-btn" data-a="me-yes">맞아요</button>' +
      '<button type="button" class="sc-btn sc-btn--ghost" data-a="me-no">다른 학생</button></div>');
  }

  /* 2) 반 · 이름 · 번호 */
  function drawClasses() {
    draw('<p class="sc-q">반을 골라 주세요</p><ul class="sc-list sc-list--one">' + st.open.classes.map(function (c, i) {
      return '<li><button type="button" class="sc-pick" data-a="cls" data-i="' + i + '">' + esc(c) + '</button></li>';
    }).join('') + '</ul>');
  }
  function loadNames() {
    draw('<p class="sc-msg">불러오는 중…</p>');
    rpc('score_names', { p_kind: KIND, p_code: CODE, p_class: st.cls }).then(function (r) {
      if (!r || !r.ok) { draw('<p class="sc-msg sc-msg--bad">' + esc(REASON[r && r.reason] || REASON.qr) + '</p>'); return; }
      st.names = r.names || [];
      drawNames();
    });
  }
  function backBtn() { return st.open.classes.length > 1 ? '<button type="button" class="sc-back" data-a="back-cls">← 반 다시 고르기</button>' : ''; }
  function drawNames() {
    draw(backBtn() + '<p class="sc-q">' + esc(st.cls) + ' · 내 이름을 골라 주세요</p>' +
      (st.names.length ? '<ul class="sc-list">' + st.names.map(function (n, i) {
        return '<li><button type="button" class="sc-pick" data-a="name" data-i="' + i + '">' + esc(n.name) + '</button></li>';
      }).join('') + '</ul>' : '<p class="sc-msg">이 반 학생 명단이 없어요. 선생님께 말해 주세요.</p>'));
  }
  function drawPin() {
    draw('<button type="button" class="sc-back" data-a="back-name">← 이름 다시 고르기</button>' +
      '<p class="sc-q">' + esc(st.pick.name) + ' · 휴대폰 번호 뒤 4자리</p>' +
      '<input class="sc-pin" id="scPin" type="tel" inputmode="numeric" autocomplete="off" maxlength="4" pattern="[0-9]*" aria-label="휴대폰 번호 뒤 4자리">' +
      '<p class="sc-hint">내 휴대폰 번호(없으면 부모님 번호) 뒤 4자리예요.</p>' + msgHtml() +
      '<div class="sc-row"><button type="button" class="sc-btn sc-btn--wide" data-a="pin"' + (st.busy ? ' disabled' : '') + '>확인</button></div>');
    var p = doc.getElementById('scPin');
    if (p) { try { p.focus(); } catch (e) {} }
  }
  function sendPin() {
    var p = doc.getElementById('scPin'), v = p ? String(p.value || '').replace(/\D/g, '') : '';
    if (v.length !== 4) { st.msg = '숫자 4자리를 넣어 주세요.'; drawPin(); return; }
    st.busy = true; st.msg = ''; drawPin();
    rpc('score_login', { p_kind: KIND, p_code: CODE, p_class: st.cls, p_ids: st.pick.ids, p_last4: v, p_device: device() }).then(function (r) {
      st.busy = false;
      if (r && r.ok) {
        keySave(r.key);
        /* 이 기기의 개인 링크가 이 학생 것인지 함께 보려고 다시 연다 */
        rpc('score_open', { p_kind: KIND, p_code: CODE, p_keys: [r.key], p_hubs: hubList() }).then(function (o) {
          st.who = (o && o.ok && o.known) ? o.known : { key: r.key, name: r.name, class: r.class };
          loadTests();
        });
        return;
      }
      if (r && r.reason === 'locked') st.msg = '여러 번 틀려서 잠시 막았어요. ' + (r.wait || 10) + '분 뒤에 다시 해 주세요.';
      else st.msg = REASON[r && r.reason] || REASON.server;
      drawPin();
    });
  }

  /* 3) 점수 칸 */
  function loadTests(okMsg) {
    draw('<p class="sc-msg">불러오는 중…</p>');
    rpc('score_tests', { p_kind: KIND, p_code: CODE, p_key: st.who.key }).then(function (r) {
      if (r && r.reason === 'key') { keySave(null); chooseStart(); return; }
      if (!r || !r.ok) { draw('<p class="sc-msg sc-msg--bad">' + esc(REASON[r && r.reason] || REASON.server) + '</p>'); return; }
      st.tests = r.tests || []; st.edit = {}; st.msg = ''; st.done = !!okMsg;
      if (r.name) st.who.name = r.name;
      drawTests();
    });
  }
  function open(t) { return !t.done || !!st.edit[t.id]; }
  function drawTests() {
    var head = '<p class="sc-q">' + esc(st.who.name) + ' 학생</p>';
    var foot = '<div class="sc-foot">' +
      (st.who.hub ? '<a class="sc-link" href="../#' + esc(st.who.hub) + '">내 러닝노트에서 보기</a><br>' : '') +
      '<button type="button" class="sc-link" data-a="me-no">다른 학생이에요</button></div>';
    if (!st.tests.length) { draw(head + '<p class="sc-msg">오늘은 입력할 시험이 없어요.</p>' + foot); return; }
    var any = false;
    var cards = st.tests.map(function (t) {
      var h = '<div class="sc-test" data-tid="' + esc(t.id) + '"><p class="sc-test__t">' + esc(t.name) + '</p><p class="sc-test__d">' + esc(md(t.date)) + ' · ' + t.q + '문항</p>';
      if (open(t)) {
        any = true;
        h += '<label class="sc-test__in">맞은 개수 <input class="sc-num" type="tel" inputmode="numeric" maxlength="3" data-q="' + t.q + '" data-tid="' + esc(t.id) + '"' +
             (st.edit[t.id] && t.correct != null ? ' value="' + t.correct + '"' : '') + ' aria-label="' + esc(t.name) + ' 맞은 개수"> / ' + t.q + '</label>';
      } else {
        h += '<div class="sc-done"><span>제출함 · ' + t.correct + ' / ' + t.q + '</span>' +
             (t.locked ? '<span class="sc-hint">선생님 확인</span>' : '<button type="button" class="sc-link" data-a="edit" data-tid="' + esc(t.id) + '">고치기</button>') + '</div>';
      }
      return h + '</div>';
    }).join('');
    draw(head + (st.done ? '<p class="sc-msg sc-msg--ok">제출했어요 ✓</p>' : '') + cards + msgHtml() +
      (any ? '<button type="button" class="sc-btn sc-btn--wide" data-a="submit"' + (st.busy ? ' disabled' : '') + '>제출</button>' : '') + foot);
  }
  function submit() {
    var items = [], bad = false;
    Array.prototype.forEach.call(body().querySelectorAll('.sc-num'), function (el) {
      var v = String(el.value || '').trim(), qn = +el.getAttribute('data-q');
      el.classList.remove('sc-num--bad');
      if (v === '') return;
      if (!/^\d{1,3}$/.test(v) || +v > qn) { bad = true; el.classList.add('sc-num--bad'); return; }
      items.push({ test: el.getAttribute('data-tid'), correct: +v });
    });
    if (bad) { st.msg = '맞은 개수는 0부터 문항 수까지예요.'; keepInputs(drawTests); return; }
    if (!items.length) { st.msg = '맞은 개수를 넣어 주세요.'; keepInputs(drawTests); return; }
    st.busy = true; st.msg = ''; keepInputs(drawTests);
    rpc('score_submit', { p_kind: KIND, p_code: CODE, p_key: st.who.key, p_items: items }).then(function (r) {
      st.busy = false;
      if (r && r.ok) { loadTests(true); return; }
      if (r && r.reason === 'key') { keySave(null); chooseStart(); return; }
      st.msg = REASON[r && r.reason] || REASON.server;
      if (r && /closed_test|locked/.test(r.reason || '')) { loadTests(); return; }
      keepInputs(drawTests);
    });
  }
  /* 다시 그려도 넣던 숫자는 그대로 */
  function keepInputs(fn) {
    var vals = {};
    Array.prototype.forEach.call(body().querySelectorAll('.sc-num'), function (el) { vals[el.getAttribute('data-tid')] = el.value; });
    fn();
    Array.prototype.forEach.call(body().querySelectorAll('.sc-num'), function (el) {
      var v = vals[el.getAttribute('data-tid')];
      if (v != null) el.value = v;
    });
  }

  doc.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-a]');
    if (!b || st.busy) return;
    var a = b.getAttribute('data-a'), i = +b.getAttribute('data-i');
    if (a === 'me-yes') loadTests();
    else if (a === 'me-no') { keySave(null); chooseStart(); }
    else if (a === 'cls') { st.cls = st.open.classes[i]; loadNames(); }
    else if (a === 'back-cls') drawClasses();
    else if (a === 'name') { st.pick = st.names[i]; st.msg = ''; drawPin(); }
    else if (a === 'back-name') { st.msg = ''; drawNames(); }
    else if (a === 'pin') sendPin();
    else if (a === 'edit') { st.edit[b.getAttribute('data-tid')] = true; st.done = false; keepInputs(drawTests); }
    else if (a === 'submit') submit();
  });
  doc.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || st.busy) return;
    if (e.target && e.target.id === 'scPin') { e.preventDefault(); sendPin(); }
  });
  doc.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'scPin' && String(e.target.value).replace(/\D/g, '').length === 4 && !st.busy) sendPin();
  });

  global.ScoreQR = { start: start };
  start();
})(window);
