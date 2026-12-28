/* ============================================================
   score.js — 복습테스트 시험지 QR 「내 점수 입력하기」 (/me/score/ · migration-248 · 20261228o)

   QR 주소: 현강 묶음 ?g=묶음 코드 · 묶음에 안 든 반 ?c=반 코드
   1) 이 기기에 그 범위 학생의 점수 열쇠나 학생 개인 링크(이 기기에 기억한 것)가 있으면 → 「○○ 학생 맞나요? [맞아요] [다른 학생]」
   2) 아니면 반 고르기(묶음만) → 이름 고르기(가린 이름) → 휴대폰 번호 뒤 4자리 → 맞으면 이 기기에 점수 열쇠만 기억
      (점수 입력에만 쓰는 열쇠 · 러닝노트를 여는 열쇠가 아니다) · 틀림이 많으면 서버가 10분 잠금
   3) 그 반 오늘 · 어제 수업의 켜진 복습테스트 → 러닝노트 입력 부품(review-card.js) 그대로: 번호 동그라미(그 주 문항 수)에서 틀린 번호만 ·
      [다 맞았어요] · 시험지 사진(선택) → [제출] → 「제출했어요 ✓」 · 낸 시험은 [고치기] (20261228p · migration-249)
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

  /* 3) 점수 칸 — 러닝노트 입력 부품(review-card.js) 그대로 · 서버만 점수 열쇠용 (migration-249 · 20261228p)
     시험마다 번호 동그라미(그 주 문항 수) → 틀린 번호만 누름 · [다 맞았어요] · 사진은 선택 */
  function mdOnly(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? md(iso).replace(' 수업', '') : ''; }
  function toCard(r) {
    return {
      ok: true, today: '',
      tests: (r.tests || []).map(function (t) {
        return {
          id: t.id, test_name: t.name, label: mdOnly(t.date) + ' ' + t.name, lesson_date: t.date, q_count: t.q, absent: null,
          submission: t.done ? { q_count: t.q, wrong: t.wrong || [], wrong_n: t.wrong_n != null ? t.wrong_n : t.q - t.correct, correct: t.correct,
            score: t.score != null ? t.score : Math.round(t.correct / t.q * 100), status: t.locked ? 'confirmed' : 'submitted', source: 'student',
            has_photo: !!t.has_photo, photo_urls: [] } : null
        };
      })
    };
  }
  var api = {
    status: function () {
      return rpc('score_tests', { p_kind: KIND, p_code: CODE, p_key: st.who.key }).then(function (r) {
        if (r && r.reason === 'key') { keySave(null); setTimeout(chooseStart, 0); return { ok: false }; }
        if (!r || !r.ok) { st.msg = REASON[r && r.reason] || REASON.server; return { ok: false }; }
        if (r.name) st.who.name = r.name;
        st.count = (r.tests || []).length;
        return toCard(r);
      });
    },
    submit: function (items, blobs) {
      var list = items.map(function (it) {
        if (it.nums) return { test: it.test, wrong: it.nums };
        return { test: it.test, correct: it.q - it.wrong };
      });
      if (blobs && blobs.length) {
        if (list.some(function (x) { return !x.wrong; })) return Promise.resolve({ ok: false, reason: 'count', message: REASON.count });
        var fd = new FormData();
        fd.append('skey', st.who.key); fd.append('kind', KIND); fd.append('scode', CODE);
        fd.append('items', JSON.stringify(list));
        blobs.forEach(function (bl, i) { fd.append('file', bl, 'review-' + (i + 1) + '.jpg'); });
        var sb = CFG.supabase || {};
        return global.fetch(sb.url + '/functions/v1/' + (CFG.reviewFunction || 'review-test'), { method: 'POST', headers: { 'apikey': sb.key }, body: fd })
          .then(function (r) { return r.json().catch(function () { return { ok: false }; }); }, function () { return { ok: false, reason: 'net', message: REASON.net }; });
      }
      return rpc('score_submit', { p_kind: KIND, p_code: CODE, p_key: st.who.key, p_items: list }).then(function (r) {
        if (r && !r.ok && !r.message) r.message = REASON[r.reason] || REASON.server;
        return r;
      });
    }
  };
  function loadTests() {
    st.done = false; st.msg = ''; st.count = 0;
    draw('<p class="sc-q">' + esc(st.who.name) + ' 학생</p>' +
      '<p class="sc-msg sc-msg--ok" id="scOk" hidden>제출했어요 ✓</p>' +
      '<div id="scCard"><p class="sc-msg">불러오는 중…</p></div>' +
      '<p class="sc-msg" id="scNone" hidden>오늘은 입력할 시험이 없어요.</p>' +
      '<div class="sc-foot">' +
        (st.who.hub ? '<a class="sc-link" href="../#' + esc(st.who.hub) + '">내 러닝노트에서 보기</a><br>' : '') +
        '<button type="button" class="sc-link" data-a="me-no">다른 학생이에요</button></div>');
    if (!global.ReviewCard) { doc.getElementById('scCard').innerHTML = '<p class="sc-msg sc-msg--bad">' + REASON.server + '</p>'; return; }
    var host = doc.getElementById('scCard');
    if (!st.bound) { ReviewCard.bind(host); st.bound = host; }
    else if (st.bound !== host) { ReviewCard.bind(host); st.bound = host; }
    ReviewCard.mount(host, '', function (d) {
      var none = doc.getElementById('scNone');
      if (!none) return;
      if (!d) { if (st.msg) { host.innerHTML = '<p class="sc-msg sc-msg--bad">' + esc(st.msg) + '</p>'; } return; }
      none.hidden = !!(d.tests && d.tests.length);
      var q = doc.querySelector('.sc-q');
      if (q) q.textContent = st.who.name + ' 학생';
    }, {
      api: api, photoRequired: false,
      note: function () { return '수업 다음 날 밤 12시까지 고칠 수 있어요.'; },
      editNote: '수업 다음 날 밤 12시까지 고칠 수 있어요. 낸 점수가 그대로 레포트에 들어갑니다.',
      onSubmitted: function () { var ok = doc.getElementById('scOk'); if (ok) ok.hidden = false; }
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
