/* ============================================================
   achieve.js — 러닝노트 달성 목표 (20261225d · migration-213 · 함수 achieve)
   화면은 서버에 저장된 결과(hub_achieve)만 읽는다 — 페이지 열 때 계산 없음
   · 홈 맨 위 「🎯 곧 달성」 — 가장 가까운 3개(「100개 제출하기 — 86/100 · 14개 남음」 · 진행 막대) · [달성함 n/m ›]
   · 「달성함」 창 — 분류별 딴 것은 색 · 날짜, 못 딴 것은 회색 + 「앞으로 n개」 (배지 탭 [🎯 달성함 보기] · 곧 달성 칸)
   · 축하 창 — 학생 링크만 · 새로 달성한 것을 한 화면에(여러 개도 한 화면) · 처음 공개 때는 「지금까지 n개 달성」 한 화면
               [공유 카드 저장](이름은 학생 화면에서만) · [좋아요] → hub_achieve_seen
   · 학부모 링크 — 축하 창 없음 · 곧 달성 칸 아래 「이번 주 새로 달성」 줄
   안전: 칸마다 try 로 감쌈 — 데이터가 없거나(공개 전 · 계산 전) 오류면 그 칸만 숨김, 나머지 러닝노트는 그대로
   HubAchieve.slotHtml() · HubAchieve.paint(ctx) · HubAchieve.btnSlot() · HubAchieve.open() · HubAchieve.data(code)
   ============================================================ */
(function (global) {
  'use strict';
  if (!global || !global.document || global.HubAchieve) return;
  var D = global.document;
  var CAT = { sub: '📚 과제 제출', ontime: '⏰ 정시 제출 연속', month: '🏅 월간 배지', wa100: '📝 오답정리 100점', tc100: '🔍 지문 장악 100점',
              rate: '🎯 한 달 정답률', king_try: '🙋 우수자 도전', king_win: '👑 우수자 수상', wkend: '🗓️ 주말 복습' };
  var CSS =
    '.ach-soon{margin:0 0 12px;padding:14px 14px 12px;border-radius:16px;background:#fff;box-shadow:0 2px 10px rgba(40,30,90,.08);border:1px solid #ece8fa}' +
    '.ach-soon__h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px}' +
    '.ach-soon__t{margin:0;font-size:15px;font-weight:800;color:#2a2550}' +
    '.ach-link{border:0;background:#f1eefc;color:#4b3fa6;font:inherit;font-size:12px;font-weight:700;padding:6px 10px;border-radius:999px;cursor:pointer;min-height:32px;white-space:nowrap}' +
    '.ach-row{margin:0 0 9px}.ach-row:last-child{margin-bottom:0}' +
    '.ach-row__l{display:flex;justify-content:space-between;gap:8px;font-size:13px;line-height:1.35}' +
    '.ach-row__n{font-weight:700;color:#2a2550;min-width:0;overflow-wrap:anywhere}.ach-row__v{color:#5c5873;white-space:nowrap;font-variant-numeric:tabular-nums}' +
    '.ach-bar{height:8px;border-radius:999px;background:#eeebf8;overflow:hidden;margin-top:4px}' +
    '.ach-bar>i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#7c6cf0,#b06cf0)}' +
    '.ach-week{margin:10px 0 0;padding:8px 10px;border-radius:10px;background:#fff7e3;color:#6b4a00;font-size:13px;line-height:1.45}' +
    '.ach-dl{max-width:460px;width:calc(100% - 24px);border:0;border-radius:18px;padding:0;color:#1f1d2b;background:#fff;box-shadow:0 12px 40px rgba(0,0,0,.25)}' +
    '.ach-dl::backdrop{background:rgba(20,18,40,.45)}' +
    '.ach-dl__b{padding:18px 16px 16px;max-height:calc(100vh - 40px);overflow:auto;box-sizing:border-box}' +
    '.ach-dl__t{margin:0 0 4px;font-size:18px;font-weight:800}.ach-dl__s{margin:0 0 12px;font-size:13px;color:#5c5873}' +
    '.ach-cat{margin:0 0 14px}.ach-cat__t{margin:0 0 6px;font-size:14px;font-weight:800;color:#2a2550}' +
    '.ach-chips{display:flex;flex-wrap:wrap;gap:6px}' +
    '.ach-chip{display:inline-flex;flex-direction:column;gap:1px;padding:7px 10px;border-radius:12px;font-size:12.5px;line-height:1.3;max-width:100%;box-sizing:border-box}' +
    '.ach-chip b{font-size:13px}.ach-chip small{font-size:11.5px}' +
    '.ach-chip--on{background:linear-gradient(135deg,#efeaff,#ffe9f3);color:#3a2d8f;border:1.5px solid #c9bdf7}' +
    '.ach-chip--off{background:#f3f3f5;color:#8b8a94;border:1.5px dashed #d6d5dc}' +
    '.ach-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}' +
    '.ach-btn{flex:1 1 auto;min-height:44px;padding:10px 14px;border-radius:12px;border:0;font:inherit;font-weight:700;cursor:pointer;background:#6b5bd2;color:#fff}' +
    '.ach-btn--g{background:#eeeaf9;color:#3d3566}' +
    '.ach-cel{text-align:center}.ach-cel__i{font-size:44px;line-height:1;margin:4px 0 8px}' +
    '.ach-cel__l{list-style:none;margin:10px 0 0;padding:0;text-align:left}' +
    '.ach-cel__l li{display:flex;justify-content:space-between;gap:8px;padding:8px 10px;margin-bottom:6px;border-radius:10px;background:#f4f1ff;font-size:14px}' +
    '.ach-cel__l li span{color:#5c5873;white-space:nowrap;font-size:12.5px}' +
    '.ach-msg{margin:8px 0 0;font-size:12.5px;color:#5c5873;text-align:center}' +
    '.gm-ach-go{display:block;width:100%;margin:10px 0 0;min-height:44px;border:0;border-radius:14px;background:#f1eefc;color:#3a2d8f;font:inherit;font-weight:800;font-size:14px;cursor:pointer}';
  var cache = {}, busy = {}, celShown = {}, ctxNow = null;

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function md(iso) { var s = String(iso || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? (+s.slice(5, 7)) + '/' + (+s.slice(8, 10)) : ''; }
  function ymd(iso) { var s = String(iso || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 4) + '. ' + (+s.slice(5, 7)) + '. ' + (+s.slice(8, 10)) + '.' : ''; }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function style() {
    if (D.getElementById('achStyle')) return;
    var s = D.createElement('style'); s.id = 'achStyle'; s.textContent = CSS; D.head.appendChild(s);
  }
  /* 서버 값이 바른 모양일 때만(아니면 null → 칸 숨김) */
  function ok(d) { return !!(d && typeof d === 'object' && Array.isArray(d.goals) && d.goals.length && Array.isArray(d.soon)); }
  function load(code, rpc) {
    if (!code || typeof rpc !== 'function') return Promise.resolve(null);
    if (code in cache) return Promise.resolve(cache[code]);
    if (busy[code]) return busy[code];
    busy[code] = Promise.resolve().then(function () { return rpc('hub_achieve', { p_code: code }); })
      .then(function (d) { cache[code] = ok(d) ? d : null; return cache[code]; }, function () { cache[code] = null; return null; })
      .then(function (v) { delete busy[code]; return v; });
    return busy[code];
  }
  /* 「무엇을 몇 번」 — 남은 수 */
  function unitOf(g) { return g.unit || (g.cat === 'sub' ? '개' : g.cat === 'ontime' ? '일' : g.cat === 'month' ? '달' : g.cat === 'rate' ? '%' : '회'); }
  function leftText(g) {
    var u = unitOf(g), n = num(g.n), v = Math.min(num(g.val), n);
    if (g.cat === 'rate') return '최고 ' + Math.round(num(g.val)) + '% · 목표 ' + n + '%';
    var left = Math.max(0, n - v);
    return Math.round(v) + '/' + n + ' · ' + left + (u === '%' ? '%p' : u) + ' 남음';
  }
  function pct(g) { var n = num(g.n); return n > 0 ? Math.max(0, Math.min(100, Math.round(Math.min(num(g.val), n) / n * 100))) : 0; }

  /* ---------- 홈 맨 위 칸 ---------- */
  function slotHtml() { return '<div id="gmAchSlot" class="gm-ach-slot" hidden></div>'; }
  function soonHtml(d, role) {
    var rows = d.soon.slice(0, 3).map(function (g) {
      return '<div class="ach-row"><div class="ach-row__l"><span class="ach-row__n">' + esc(g.act || g.label) + '</span><span class="ach-row__v">' + esc(leftText(g)) + '</span></div>' +
        '<div class="ach-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct(g) + '" aria-label="' + esc(g.act || g.label) + '"><i style="width:' + pct(g) + '%"></i></div></div>';
    }).join('');
    var week = role === 'parent' && Array.isArray(d.week) && d.week.length
      ? '<p class="ach-week" id="achWeek">이번 주 새로 달성: ' + d.week.map(function (w) { return esc(w.label) + (w.on ? ' (' + md(w.on) + ')' : ''); }).join(' · ') + '</p>'
      : role === 'parent' ? '<p class="ach-week" id="achWeek">이번 주 새로 달성: 아직 없어요</p>' : '';
    return '<section class="ach-soon" id="achSoon" aria-label="곧 달성">' +
      '<div class="ach-soon__h"><h2 class="ach-soon__t">🎯 곧 달성</h2><button type="button" class="ach-link" data-ach-open>달성함 ' + num(d.done_n) + '/' + num(d.total) + ' ›</button></div>' +
      (rows || '<p class="ach-row__l">모든 목표를 달성했어요</p>') + week + '</section>';
  }
  function hide(el) { if (el) { el.innerHTML = ''; el.hidden = true; } }
  function paint(ctx) {
    ctxNow = ctx || ctxNow;
    var c = ctxNow;
    try {
      style(); bind();
      var slot = D.getElementById('gmAchSlot');
      if (!c || !c.code || !c.rpc) { hide(slot); return; }
      var code = c.code, role = c.role === 'parent' ? 'parent' : 'student';
      var draw = function (d) {
        var s = D.getElementById('gmAchSlot'), b = D.getElementById('gmAchBtn');
        try {
          if (!ok(d)) { hide(s); hide(b); return; }
          if (s) { s.innerHTML = soonHtml(d, role); s.hidden = false; }
          if (b) { b.innerHTML = '<button type="button" class="gm-ach-go" data-ach-open>🎯 달성함 보기 · ' + num(d.done_n) + '/' + num(d.total) + ' ›</button>'; b.hidden = false; }
          if (role === 'student' && !c.preview) celebrate(d, c);
        } catch (e) { hide(s); hide(b); }
      };
      if (code in cache) draw(cache[code]); else { hide(slot); load(code, c.rpc).then(draw, function () { hide(D.getElementById('gmAchSlot')); }); }
    } catch (e) { hide(D.getElementById('gmAchSlot')); }
  }
  /* 배지 탭 · 내 정보 탭 버튼 자리 */
  function btnSlot() { return '<div id="gmAchBtn" hidden></div>'; }

  /* ---------- 창 ---------- */
  function dialog(id, label) {
    var old = D.getElementById(id);
    if (old) { try { global.Layer.hide(old); } catch (e) { /* 닫힌 창 */ } if (old.parentNode) old.parentNode.removeChild(old); }
    var el = D.createElement('dialog');
    el.className = 'ach-dl'; el.id = id; el.setAttribute('aria-label', label);
    D.body.appendChild(el);
    return el;
  }
  function show(el) { if (global.Layer && global.Layer.show) global.Layer.show(el, { remove: true }); else if (el.showModal) el.showModal(); else el.setAttribute('open', ''); }
  function close(el) { if (!el) return; if (global.Layer && global.Layer.hide) global.Layer.hide(el); else if (el.close) el.close(); if (el.parentNode && !el.open) el.parentNode.removeChild(el); }
  function listHtml(d) {
    var cats = [], by = {};
    d.goals.forEach(function (g) { if (!by[g.cat]) { by[g.cat] = []; cats.push(g.cat); } by[g.cat].push(g); });
    return cats.map(function (k) {
      return '<section class="ach-cat"><h3 class="ach-cat__t">' + esc(CAT[k] || k) + '</h3><div class="ach-chips">' + by[k].map(function (g) {
        if (g.done) return '<span class="ach-chip ach-chip--on" data-ach-k="' + esc(g.key) + '"><b>' + esc(g.label) + '</b><small>' + esc(ymd(g.on)) + ' 달성</small></span>';
        var u = unitOf(g), left = Math.max(0, num(g.n) - Math.min(num(g.val), num(g.n)));
        var more = g.cat === 'rate' ? '앞으로 ' + Math.max(0, num(g.n) - Math.round(num(g.val))) + '%p' : '앞으로 ' + Math.round(left) + u;
        return '<span class="ach-chip ach-chip--off" data-ach-k="' + esc(g.key) + '"><b>' + esc(g.label) + '</b><small>' + esc(more) + '</small></span>';
      }).join('') + '</div></section>';
    }).join('');
  }
  function open() {
    try {
      var c = ctxNow, d = c && cache[c.code];
      if (!ok(d)) return false;
      style();
      var el = dialog('achList', '달성함');
      el.innerHTML = '<div class="ach-dl__b"><h2 class="ach-dl__t">🏅 달성함</h2><p class="ach-dl__s">' + num(d.done_n) + '개 달성 · 전체 ' + num(d.total) + '개</p>' +
        listHtml(d) + '<div class="ach-acts"><button type="button" class="ach-btn ach-btn--g" data-ach-x>닫기</button></div></div>';
      show(el);
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 축하 — 다음에 열 때 한 번 · 여러 개 · 처음 공개는 한 화면 ---------- */
  function celebrate(d, c) {
    var fresh = Array.isArray(d.fresh) ? d.fresh : [];
    if (!fresh.length || celShown[c.code]) return;
    if (D.getElementById('gmPop') && D.getElementById('gmPop').open) return;      /* 레벨 업 창이 떠 있으면 다음에 */
    celShown[c.code] = 1;
    var el = dialog('achCel', '달성 축하'), first = !!d.first, one = fresh.length === 1 && !first;
    var title = first ? '지금까지 ' + fresh.length + '개 달성' : one ? fresh[0].label + ' 달성!' : fresh.length + '개 새로 달성!';
    var sub = first ? '지금까지 해 온 기록으로 달성한 목표예요' : one ? ymd(fresh[0].on) : '새로 달성한 목표예요';
    var list = one ? '' : '<ul class="ach-cel__l">' + fresh.slice(0, 30).map(function (f) { return '<li>' + esc(f.label) + '<span>' + esc(md(f.on)) + '</span></li>'; }).join('') +
      (fresh.length > 30 ? '<li>외 ' + (fresh.length - 30) + '개<span></span></li>' : '') + '</ul>';
    el.innerHTML = '<div class="ach-dl__b ach-cel"><div class="ach-cel__i" aria-hidden="true">🏅</div><h2 class="ach-dl__t" id="achCelT">' + esc(title) + '</h2>' +
      '<p class="ach-dl__s">' + esc(sub) + '</p>' + list +
      '<div class="ach-acts"><button type="button" class="ach-btn ach-btn--g" data-ach-card>공유 카드 저장</button><button type="button" class="ach-btn" data-ach-seen>좋아요</button></div>' +
      '<p class="ach-msg" id="achMsg" role="status"></p></div>';
    el._ach = { title: title, sub: sub, items: fresh, first: first, one: one };
    show(el);
    el.addEventListener('close', function () { seen(c); });
  }
  function seen(c) {
    if (!c || c._achSeen) return;
    c._achSeen = 1;
    Promise.resolve().then(function () { return c.rpc('hub_achieve_seen', { p_code: c.code }); }).then(function () {}, function () {});
  }

  /* ---------- 공유 카드(1080 × 1350) — 우수자 카드처럼 이미지로 저장 · 이름은 학생 화면에서만 ---------- */
  function cardBlob(info, name) {
    return new Promise(function (res) {
      try {
        var W = 1080, H = 1350, cv = D.createElement('canvas'); cv.width = W; cv.height = H;
        var g = cv.getContext('2d');
        if (!g) return res(null);
        var bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#6b5bd2'); bg.addColorStop(1, '#c86cd8');
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(255,255,255,.96)';
        var r = 48, x = 70, y = 150, w = W - 140, h = H - 300;
        g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fill();
        var F = '"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
        g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '700 44px ' + F; g.fillText('마라톤국어 러닝노트', W / 2, 100);
        g.font = '150px ' + F; g.fillStyle = '#000'; g.fillText('🏅', W / 2, 360);
        g.fillStyle = '#2a2550'; g.font = '800 64px ' + F;
        var fit = function (t, size, max) { var s = size; g.font = '800 ' + s + 'px ' + F; while (s > 30 && g.measureText(t).width > max) { s -= 4; g.font = '800 ' + s + 'px ' + F; } };
        fit(info.title, 72, w - 80); g.fillText(info.title, W / 2, 490);
        g.font = '500 40px ' + F; g.fillStyle = '#5c5873'; g.fillText(info.sub, W / 2, 560);
        var items = info.one ? [] : info.items.slice(0, 8), yy = 660;
        items.forEach(function (it) {
          g.font = '700 40px ' + F; g.fillStyle = '#3a2d8f'; g.fillText(it.label + (it.on ? '  ·  ' + md(it.on) : ''), W / 2, yy); yy += 66;
        });
        if (info.items.length > 8 && !info.one) { g.font = '500 36px ' + F; g.fillStyle = '#5c5873'; g.fillText('외 ' + (info.items.length - 8) + '개', W / 2, yy); }
        if (name) { g.font = '800 52px ' + F; g.fillStyle = '#2a2550'; g.fillText(name, W / 2, H - 200); }
        cv.toBlob(function (b) { res(b); }, 'image/png');
      } catch (e) { res(null); }
    });
  }
  function saveCard(el) {
    var info = el && el._ach, c = ctxNow, msg = D.getElementById('achMsg');
    if (!info) return;
    var name = c && c.role !== 'parent' && c.name ? String(c.name) : '';     /* 학생 화면에서만 이름 */
    if (msg) msg.textContent = '카드를 만드는 중…';
    cardBlob(info, name).then(function (b) {
      if (!b) { if (msg) msg.textContent = '카드를 만들지 못했어요'; return; }
      var fname = '러닝노트-달성.png', nav = global.navigator, f = null;
      try { f = new File([b], fname, { type: 'image/png' }); } catch (e) { f = null; }
      var down = function () {
        var a = D.createElement('a'), u = URL.createObjectURL(b);
        a.href = u; a.download = fname; D.body.appendChild(a); a.click(); a.parentNode.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
        if (msg) msg.textContent = '카드를 저장했어요';
      };
      var can = false;
      try { can = !!(f && nav && nav.canShare && nav.share && nav.canShare({ files: [f] })); } catch (e) { can = false; }
      if (!can) return down();
      nav.share({ files: [f], title: '마라톤국어 러닝노트' }).then(function () { if (msg) msg.textContent = '보냈어요'; },
        function (e) { if (e && e.name === 'AbortError') { if (msg) msg.textContent = ''; } else down(); });   /* 공유 창을 못 열면 저장으로 */
    });
  }

  var bound = false;
  function bind() {
    if (bound) return;
    bound = true;
    D.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      try {
        if (t.closest('[data-ach-open]')) { e.preventDefault(); open(); return; }
        var dl = t.closest('.ach-dl');
        if (!dl) return;
        if (t.closest('[data-ach-x]') || t.closest('[data-ach-seen]')) { close(dl); return; }
        if (t.closest('[data-ach-card]')) saveCard(dl);
      } catch (er) { /* 달성 칸 오류는 다른 화면에 영향 없음 */ }
    });
  }

  /* 체험 화면 (20261225h · trial-view.js) — 같은 hub_achieve 결과를 읽기만 · 공유 카드도 같은 모양(이름은 학생 화면에서만) */
  function load2(code, rpc) { return code in cache ? Promise.resolve(cache[code]) : load(code, rpc); }
  function share(info, c) { if (c) ctxNow = c; saveCard({ _ach: info }); }
  global.HubAchieve = { slotHtml: slotHtml, btnSlot: btnSlot, paint: paint, open: open, data: function (code) { return cache[code] || null; }, load: load2, share: share,
                        reset: function (code) { if (code) delete cache[code]; else cache = {}; }, _soonHtml: soonHtml, _listHtml: listHtml, _left: leftText };
})(window);
