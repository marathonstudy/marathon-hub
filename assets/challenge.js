/* ============================================================
   challenge.js — 러닝노트 「🙋 도전하기」 (20261222n · migration-199)
   그 주(월~금) 오답정리왕 · 지문장악왕 중 하나 + 그 주 자기 과제 날짜(여러 개 · 낸 날만) + 한 줄(60자)
   한 주 한 번 · 마감 = 일요일 밤 12시(한국) · 마감 전에는 고치기 · 취소 · 학부모 링크는 보기만(「학생 링크에서 도전할 수 있어요」)
   열기: 홈 「🙋 도전하기」 버튼 · 주소 #코드/challenge(안내 문자 링크) · 대상 반(온라인 마라톤)이 아니면 버튼 없음
   HubChallenge.btnHtml(code) · HubChallenge.peek(code, rpc, done) · HubChallenge.open({ code, rpc, onClose })
   ============================================================ */
(function (global) {
  'use strict';
  if (!global || !global.document || global.HubChallenge) return;
  var D = global.document;
  var KINDS = [
    { k: 'wrong', i: '📝', n: '오답정리왕', d: '나의 생각과 해설의 생각을 나란히 비교해 다음 기준을 세운 오답정리' },
    { k: 'text', i: '🔍', n: '지문장악왕', d: '문단(장면)마다 핵심을 잡아 지문 구조가 한눈에 보이게 정리' }
  ];
  var WD = ['일', '월', '화', '수', '목', '금', '토'];
  var CSS =
    '.hch{max-width:440px;width:calc(100% - 24px);border:0;border-radius:18px;padding:0;color:#1f1d2b;background:#fff;box-shadow:0 12px 40px rgba(0,0,0,.25)}' +
    '.hch::backdrop{background:rgba(20,18,40,.45)}' +
    '.hch__b{padding:18px 16px 16px;max-height:calc(100vh - 40px);overflow:auto;box-sizing:border-box}' +
    '.hch__t{margin:0 0 4px;font-size:18px;font-weight:800}' +
    '.hch__s{margin:0 0 12px;font-size:13px;color:#5c5873}' +
    '.hch__dl{display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;background:#fff1d6;color:#7a4b00;font-weight:700;font-size:12px}' +
    '.hch fieldset{border:0;margin:0 0 12px;padding:0;min-width:0}' +
    '.hch legend{font-weight:700;font-size:14px;margin-bottom:6px;padding:0}' +
    '.hch__k{display:flex;gap:8px;align-items:flex-start;padding:10px;border:1.5px solid #ddd9ee;border-radius:12px;margin-bottom:6px;cursor:pointer}' +
    '.hch__k:has(input:checked){border-color:#6b5bd2;background:#f4f1ff}' +
    '.hch__k input{margin-top:3px}.hch__k b{display:block;font-size:15px}.hch__k small{display:block;color:#5c5873;font-size:12px;line-height:1.4}' +
    '.hch__days{display:flex;flex-wrap:wrap;gap:6px}' +
    '.hch__d{display:inline-flex;align-items:center;gap:4px;padding:8px 10px;border:1.5px solid #ddd9ee;border-radius:10px;font-size:13px;cursor:pointer;min-height:40px;box-sizing:border-box}' +
    '.hch__d:has(input:checked){border-color:#6b5bd2;background:#f4f1ff}' +
    '.hch__d--off{opacity:.45;cursor:default}' +
    '.hch__note{width:100%;box-sizing:border-box;padding:10px;border:1.5px solid #ddd9ee;border-radius:10px;font:inherit;font-size:14px}' +
    '.hch__cnt{display:block;text-align:right;font-size:12px;color:#5c5873}' +
    '.hch__acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}' +
    '.hch__btn{flex:1 1 auto;min-height:44px;padding:10px 14px;border-radius:12px;border:0;font:inherit;font-weight:700;cursor:pointer;background:#6b5bd2;color:#fff}' +
    '.hch__btn--g{background:#eeeaf9;color:#3d3566}.hch__btn--x{background:transparent;color:#a3324a;flex:0 0 auto}' +
    '.hch__btn[disabled]{opacity:.5;cursor:default}' +
    '.hch__msg{margin:10px 0 0;font-size:13px}.hch__msg--bad{color:#a3324a}.hch__msg--ok{color:#1d6b3a}' +
    '.hch__mine{padding:10px;border-radius:12px;background:#f4f1ff;font-size:14px;margin:0 0 12px}' +
    '.gm-ch{background:linear-gradient(135deg,#ffe8b3,#ffd1dc);color:#4a2a00}';
  var cache = {};

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function md(iso) { var s = String(iso || ''); return s ? (+s.slice(5, 7)) + '/' + (+s.slice(8, 10)) : ''; }
  function wd(iso) { var t = new Date(String(iso).slice(0, 10) + 'T00:00:00Z'); return isNaN(t) ? '' : WD[t.getUTCDay()]; }
  function style() {
    if (D.getElementById('hchStyle')) return;
    var s = D.createElement('style'); s.id = 'hchStyle'; s.textContent = CSS; D.head.appendChild(s);
  }
  function defRpc(name, args) {
    var C = global.CONFIG && global.CONFIG.supabase;
    if (!C) return Promise.reject(new Error('config'));
    return fetch(C.url + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: C.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function load(code, rpc) {
    return (rpc || defRpc)('hub_challenge_get', { p_code: code }).then(function (d) { cache[code] = d || null; return cache[code]; }, function () { return null; });
  }
  /* 홈 버튼 — 대상 반일 때만 · 이미 도전했으면 「🙋 도전 중 · 상이름」 */
  function btnHtml(code) {
    var d = cache[code];
    if (!d || !d.ok || !d.cls) return '';
    var m = d.mine, K = m && KINDS.filter(function (x) { return x.k === m.kind; })[0];
    var sub = m ? '도전 중 · ' + (K ? K.n : '') + (d.open ? ' · 고치기 ›' : '') : d.open ? '이번 주 우수자 · 일요일 밤 12시까지 ›' : '이번 주 마감 · 다음 주에 다시 ›';
    return '<button type="button" class="gm-deep gm-ch" id="gmCh" data-gm-go="challenge">🙋 ' + (m ? '내 도전' : '도전하기') + ' <small>' + esc(sub) + '</small></button>';
  }
  function peek(code, rpc, done) {
    if (!code) return;
    load(code, rpc).then(function () {
      var slot = D.getElementById('gmChSlot');
      if (slot) slot.innerHTML = btnHtml(code);
      if (done) done(cache[code]);
    });
  }

  function formHtml(d, role) {
    var m = d.mine, student = role === 'student';
    var head = '<h2 class="hch__t" id="hchT">🙋 이번 주 우수자 도전</h2>' +
      '<p class="hch__s">' + md(d.from) + '(월) ~ ' + md(d.to) + '(금) 과제 · 한 주에 한 상 한 번<br><span class="hch__dl">마감: 일요일 밤 12시까지</span></p>';
    if (!d.cls) return head + '<p class="hch__mine">이번 주는 우수자 대상 반이 아니에요.</p>' + closeBtn();
    var K = m && KINDS.filter(function (x) { return x.k === m.kind; })[0];
    var mine = m ? '<p class="hch__mine" id="hchMine">✅ <b>' + esc(K ? K.i + ' ' + K.n : '') + '</b>에 도전했어요 · ' +
      (m.days || []).map(function (x) { return md(x) + '(' + wd(x) + ')'; }).join(' · ') + (m.note ? '<br>「' + esc(m.note) + '」' : '') + '</p>' : '';
    if (!student) return head + mine + '<p class="hch__mine">도전은 <b>학생 링크</b>에서만 할 수 있어요.</p>' + closeBtn();
    if (!d.open) return head + mine + '<p class="hch__mine">이번 주 도전은 마감됐어요. 다음 주에 다시 도전해 주세요!</p>' + closeBtn();
    var any = (d.days || []).some(function (x) { return x.has; });
    var pick = m ? m.days || [] : [];
    return head + mine + '<form id="hchForm" novalidate>' +
      '<fieldset><legend>어떤 상에 도전할까요?</legend>' + KINDS.map(function (x) {
        return '<label class="hch__k"><input type="radio" name="hchKind" value="' + x.k + '"' + (m && m.kind === x.k ? ' checked' : '') + '><span><b>' + x.i + ' ' + x.n + '</b><small>' + esc(x.d) + '</small></span></label>';
      }).join('') + '</fieldset>' +
      '<fieldset><legend>자신 있는 과제 날짜 <small>(여러 개 골라도 돼요)</small></legend><div class="hch__days">' + (d.days || []).map(function (x) {
        var on = pick.indexOf(x.d) >= 0;
        return '<label class="hch__d' + (x.has ? '' : ' hch__d--off') + '"><input type="checkbox" name="hchDay" value="' + esc(x.d) + '"' + (on ? ' checked' : '') + (x.has ? '' : ' disabled') + '>' +
          md(x.d) + '(' + wd(x.d) + ')' + (x.has ? '' : ' <small>없음</small>') + '</label>';
      }).join('') + '</div>' + (any ? '' : '<p class="hch__msg hch__msg--bad">이번 주에 낸 과제가 아직 없어요 — 과제를 내면 고를 수 있어요.</p>') + '</fieldset>' +
      '<fieldset><legend><label for="hchNote">한 줄 남기기 <small>(60자까지 · 선택)</small></label></legend>' +
      '<input class="hch__note" id="hchNote" maxlength="60" autocomplete="off" placeholder="예) 틀린 이유를 끝까지 써 봤어요" value="' + esc(m ? m.note : '') + '">' +
      '<span class="hch__cnt num" id="hchCnt">' + (m ? String(m.note || '').length : 0) + '/60</span></fieldset>' +
      '<div class="hch__acts"><button type="submit" class="hch__btn" id="hchSave"' + (any ? '' : ' disabled') + '>' + (m ? '고치기' : '🙋 도전하기') + '</button>' +
      '<button type="button" class="hch__btn hch__btn--g" data-hch-close>닫기</button>' +
      (m ? '<button type="button" class="hch__btn hch__btn--x" id="hchCancel">도전 취소</button>' : '') + '</div>' +
      '<p class="hch__msg" id="hchMsg" role="status" aria-live="polite"></p></form>';
  }
  function closeBtn() { return '<div class="hch__acts"><button type="button" class="hch__btn hch__btn--g" data-hch-close>닫기</button></div>'; }
  var WHY = { closed: '마감됐어요(일요일 밤 12시)', role: '도전은 학생 링크에서만 할 수 있어요', class: '이번 주 우수자 대상 반이 아니에요', kind: '상을 골라 주세요', days: '이번 주에 낸 과제 날짜를 하나 이상 골라 주세요', code: '링크를 다시 확인해 주세요' };

  function open(o) {
    o = o || {};
    var code = o.code, rpc = o.rpc || defRpc;
    if (!code) return null;
    style();
    var dlg = D.getElementById('hchDlg');
    if (dlg) { try { if (global.Layer) global.Layer.hide(dlg); else dlg.close(); } catch (e) { /* 그대로 */ } if (dlg.parentNode) dlg.parentNode.removeChild(dlg); }
    dlg = D.createElement('dialog');
    dlg.id = 'hchDlg'; dlg.className = 'hch'; dlg.setAttribute('aria-labelledby', 'hchT');
    dlg.innerHTML = '<div class="hch__b"><p class="hch__s" role="status">불러오는 중…</p></div>';
    D.body.appendChild(dlg);
    var closed = false;
    var done = function () { if (closed) return; closed = true; if (o.onClose) o.onClose(); };
    if (global.Layer) global.Layer.show(dlg, { remove: true, onClose: done }); else { dlg.addEventListener('close', function () { if (dlg.parentNode) dlg.parentNode.removeChild(dlg); done(); }); dlg.showModal(); }
    var box = dlg.firstChild;
    var hide = function () { try { if (global.Layer) global.Layer.hide(dlg); else dlg.close(); } catch (e) { /* 그대로 */ } };
    var paint = function (d) {
      if (!d || !d.ok) { box.innerHTML = '<p class="hch__msg hch__msg--bad">도전 정보를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>' + closeBtn(); return; }
      box.innerHTML = formHtml(d, d.role || o.role || '');
      var slot = D.getElementById('gmChSlot'); if (slot) slot.innerHTML = btnHtml(code);
    };
    var msg = function (t, ok) { var p = D.getElementById('hchMsg'); if (p) { p.textContent = t; p.className = 'hch__msg ' + (ok ? 'hch__msg--ok' : 'hch__msg--bad'); } };
    var busy = function (on) { Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) { if (!b.hasAttribute('data-hch-close')) b.disabled = on; }); };
    box.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest && t.closest('[data-hch-close]')) { hide(); return; }
      if (t.id === 'hchCancel') {
        busy(true);
        rpc('hub_challenge_cancel', { p_code: code }).then(function (r) {
          if (!r || !r.ok) { busy(false); msg(WHY[r && r.reason] || '취소하지 못했어요'); return; }
          return load(code, rpc).then(function (d) { paint(d); msg('도전을 취소했어요. 마감 전에는 다시 도전할 수 있어요.', true); });
        }, function () { busy(false); msg('취소하지 못했어요 — 인터넷 연결을 확인해 주세요'); });
      }
    });
    box.addEventListener('input', function (e) { if (e.target.id === 'hchNote') { var c = D.getElementById('hchCnt'); if (c) c.textContent = e.target.value.length + '/60'; } });
    box.addEventListener('submit', function (e) {
      e.preventDefault();
      var k = box.querySelector('input[name="hchKind"]:checked');
      var days = Array.prototype.map.call(box.querySelectorAll('input[name="hchDay"]:checked'), function (x) { return x.value; });
      var note = (D.getElementById('hchNote') || {}).value || '';
      if (!k) { msg(WHY.kind); return; }
      if (!days.length) { msg(WHY.days); return; }
      busy(true);
      rpc('hub_challenge_save', { p_code: code, p_kind: k.value, p_days: days, p_note: note.slice(0, 60) }).then(function (r) {
        if (!r || !r.ok) { busy(false); msg(WHY[r && r.reason] || '저장하지 못했어요'); return; }
        return load(code, rpc).then(function (d) { paint(d); msg('도전했어요! 일요일 밤 12시 전에는 고치거나 취소할 수 있어요. 🙌', true); });
      }, function () { busy(false); msg('저장하지 못했어요 — 인터넷 연결을 확인해 주세요'); });
    });
    load(code, rpc).then(paint);
    return dlg;
  }

  global.HubChallenge = { open: open, peek: peek, btnHtml: btnHtml, _cache: cache, _formHtml: formHtml };
})(typeof window !== 'undefined' ? window : this);
