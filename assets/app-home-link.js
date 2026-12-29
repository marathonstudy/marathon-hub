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
   4) 과제로 이끌기 (20261216f)
      · 홈 「이번 주」 칸에서 「오늘」 · ✕(아직 안 낸 날)을 누르면 그날 활동 대신 앱에 { type: 'hub-home-go', to: 'homework', date: 'YYYY-MM-DD' }
        (개인 링크(?app= 없음)는 이 파일이 아무것도 안 하므로 예전처럼 그날 활동)
      · ?embed=app&compact=1 — 처음엔 한 줄 요약(이름 · Lv. · 🔥연속 · 이번 주 칸 ● ▲ ✕ 오늘 · 「오늘 과제 →」 · 「펼치기」)만 (html.hub-compact)
        「펼치기」 → 지금의 러닝노트 전체(탭 포함) · 「접기」 → 다시 요약 · 높이가 바뀔 때마다 hub-home-height · ready 는 똑같이
        접힌 동안 뜬 창(레벨 업 등)은 잠시 닫아 두었다가 펼칠 때 다시 연다
   5) 20261217d — compact=1 이어도 처음엔 펼친 상태(오른쪽 위 작은 「접기 ▴」) · 접고 편 상태는 이 폰에 기억(localStorage mhub.ah.fold · 못 쓰면 펼침)
      높이 메시지는 120ms 묶어서 · 탭(또는 홈 바로가기 카드)을 누르면 0.7초 동안 줄어들지 않게 + 부모에 { type: 'hub-home-scroll' }(상자 맨 위로 · 앱이 처리 안 해도 문제없음)
   ============================================================ */
(function (global) {
  'use strict';

  var SEARCH = String(global.location.search || '');
  var HAS = /[?&]app=/.test(SEARCH);
  var TOKEN_RE = /[?&]app=(h1\.[0-9]{1,18}\.[0-9]{9,11}\.[A-Za-z0-9_-]{40,90})(?:&|$)/;
  var EMBED = /[?&]embed=app(?:&|$)/.test(SEARCH);
  var COMPACT = EMBED && /[?&]compact=1(?:&|$)/.test(SEARCH);
  var ORIGINS = ['https://marathonstudy.com', 'https://www.marathonstudy.com'];
  var REPLIT = /^https:\/\/([a-z0-9-]+\.)+replit\.dev$/i;
  var OPEN_TIMEOUT = 8000, READY_LIMIT = 15000;
  var AH = { on: HAS, embed: HAS && EMBED, compact: HAS && COMPACT, state: '' };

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
    global.document.documentElement.classList.remove('hub-compact', 'hub-fold');
    var hd = $('hubHead'), tb = $('hubTabs');
    if (hd) hd.hidden = true;
    if (tb) tb.hidden = true;
    post({ type: 'hub-home-fail' });
  }
  /* 높이 알리기 (20261217d) — 바뀔 때마다 바로 보내지 않고 120ms 묶어서 · 2px 넘게 바뀔 때만
     탭을 누른 직후 0.7초는 줄어들지 않게(새 탭이 그려지는 동안 짧아졌다 길어지며 화면이 튀지 않게) — 그 뒤 진짜 높이 */
  var HT = { last: 0, tm: 0, floor: 0, hold: 0, n: 0 };
  function sendHeight() {
    HT.tm = 0;
    var h = heightNow();
    if (HT.hold && h < HT.floor) h = HT.floor;
    if (Math.abs(h - HT.last) > 2) { HT.last = h; HT.n++; post({ type: 'hub-home-height', height: h }); }
  }
  function queueHeight(ms) { if (!HT.tm) HT.tm = global.setTimeout(sendHeight, ms == null ? 120 : ms); }
  /* 탭 바꿈 — 높이 0.7초 붙잡기(시계 대신 타이머) + 부모에 「상자 맨 위로 스크롤」 요청(앱이 처리 안 해도 문제없음) */
  function tabMoved() {
    if (AH.state !== 'ready' || (AH.compact && !OPEN)) return;
    HT.floor = HT.last;
    if (HT.hold) global.clearTimeout(HT.hold);
    HT.hold = global.setTimeout(function () { HT.hold = 0; queueHeight(0); }, 700);
    post({ type: 'hub-home-scroll' });
    queueHeight();
  }
  function ready() {
    if (done) return;
    done = true; AH.state = 'ready';
    if (AH.compact) { paintSum(); hold(); }
    HT.last = heightNow();
    post({ type: 'hub-home-ready', height: HT.last });
    try { new global.ResizeObserver(function () { queueHeight(); }).observe(global.document.body); } catch (e) { global.setInterval(sendHeight, 800); }
  }
  /* 다 떴는지 — 탭 줄이 보이고 홈 칸에 내용이 있으면 · 러닝노트가 멈춤 화면(링크 못 찾음 등)을 그리면 실패 */
  function watch() {
    var t0 = Date.now();
    (function tick() {
      if (done) return;
      var root = $('hubRoot'), tabs = $('hubTabs'), home = $('panelHome');
      var stop = root && root.firstElementChild && root.firstElementChild.classList.contains('empty') && !/불러오는/.test(root.textContent || '');
      if (stop) { fail(); return; }
      if (tabs && !tabs.hidden && home && !home.hidden && home.querySelector('.gm-home > *') && (!AH.compact || OPEN || sumReady())) { global.setTimeout(ready, 250); return; }
      if (Date.now() - t0 > READY_LIMIT) { fail(); return; }
      global.setTimeout(tick, 150);
    })();
  }

  function open(t) {
    var cfg = global.CONFIG && global.CONFIG.supabase;
    if (!cfg || !cfg.url) return Promise.resolve({ ok: false });
    var url = cfg.url + '/functions/v1/' + ((global.CONFIG && global.CONFIG.appHomeFunction) || 'app-home-link');
    /* 머리에서 미리 부른 열쇠 확인(me/index.html · 20261217d) — 있으면 그것을 한 번만(일회용 주소라 두 번 부르면 「이미 씀」) */
    var early = global.__ahEarly;
    global.__ahEarly = null;
    return Promise.race([
      early ? Promise.resolve(early) : global.fetch(url, { method: 'POST', headers: { 'apikey': cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ t: t }) })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); }),
      new Promise(function (res) { global.setTimeout(function () { res({ ok: false }); }, OPEN_TIMEOUT); })
    ]).catch(function () { return { ok: false }; });
  }

  /* ---------- 4) 과제로 이끌기 ---------- */
  function go(date) { if (/^\d{4}-\d{2}-\d{2}$/.test(date || '')) post({ type: 'hub-home-go', to: 'homework', date: date }); }
  function plusDay(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  /* 이번 주 칸 — 홈 「이번 주」 표(#ocw · online-run.js cellHtml)를 그대로 읽는다(같은 판정 · 같은 기호) · 지난주를 보는 중이면 앞서 읽은 것 */
  var KIND = /\bocx--(ok|late|miss|today|we|rv|class|off|future|golden|excused|pad)\b/, SYM = { ok: '●', late: '▲', miss: '✕', today: '오늘', golden: '●', excused: '●', we: '어휘', rv: '복습', class: '수업' };
  /* 월 ~ 일 7칸 (20261229f · DayCell) — 현강 수업일 「수업」 · 표시만
     20261229g 앱 달력 따라 — 강 번호 있는 주말 「어휘」 · 강 번호 0 · 달력에 없는 주말 · 쉬는 날 「복습」 */
  var WD = ['월', '화', '수', '목', '금', '토', '일'], CELLS = null;   /* 평일만 5칸 (20261217e · 팀 피드백) — 토 · 일엔 「오늘」 칸이 없어 「오늘 과제 →」도 없음(접기 알약만 오른쪽) */
  /* 20261217d — 현강 학생(홈에 「이번 주」 표 없음)도 같은 칸: 앱 과제 기록(calendar)으로 · 온라인 표와 같은 기호
     주말 · · 안 온 날 빈칸 · 정시 ● · 늦게 ▲ · 오늘(아직) 「오늘」 · 지난 날 안 냄 ✕ · 그날 숙제 없음 빈칸 */
  function weekCellsData() {
    var H = global.HubHome && global.HubHome._state ? global.HubHome._state() : null;
    var cal = H && H.data && Array.isArray(H.data.calendar) ? H.data.calendar : null, today = H && H.ctx ? String(H.ctx.today || '') : '';
    if (!cal || !cal.length || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
    var by = {};
    cal.forEach(function (c) { if (c && /^\d{4}-\d{2}-\d{2}$/.test(c.date || '')) by[c.date] = c; });
    var mon = global.AppWeek && AppWeek.weekNow ? AppWeek.weekNow(today).mon : plusDay(today, -((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7));   /* 20261227b — 한 주 기준 하나 */
    return WD.map(function (w, j) {
      var d = plusDay(mon, j), c = by[d], st = c ? c.status : '';
      var AW = global.AppWeek;
      var rest = !!(c && AW && AW.restDay && AW.restDay(H.data, c));
      if (rest) c = null, st = '';                                                            /* 쉬는 날(강 번호 0) — 「복습」 */
      var wkd = AW && AW.isWeekend ? AW.isWeekend(d) : j >= 5;
      var les = (!c || wkd) && global.DayCell && DayCell.lessonAt ? DayCell.lessonAt(d) : null;   /* 과제일이면 과제 칸 그대로 */
      var of = global.DayCell && DayCell.ordOf ? DayCell.ordOf(H.data) : null, ord = of ? of(d) : false, past = !!(of && of.last && d > of.last);   /* 앱 달력 밖 = 빈칸 (20261229h) */
      var k = les ? 'class' : wkd ? (past ? 'off' : ord ? 'we' : 'rv') : rest ? 'rv' : d > today ? 'future' : st === 'onTime' ? 'ok' : st === 'late' ? 'late' : d === today ? 'today' : c ? 'miss' : 'off';
      return { date: d, k: k };
    });
  }
  function weekCells() {
    var t = global.document.querySelector('#ocw .ocw-t'), g = global.document.querySelector('#ocw .ocx-grid--wk');
    if (!global.document.getElementById('ocw')) return weekCellsData();
    if (!t || !g || !/이번 주/.test(t.textContent || '')) return CELLS;
    var els = [].slice.call(g.querySelectorAll('.ocx')).slice(0, 7), mon = '';
    els.forEach(function (el, j) { var d = el.getAttribute('data-ocw-day'); if (!mon && d) mon = plusDay(d, -j); });
    if (!mon) return CELLS;
    CELLS = els.map(function (el, j) { var m = KIND.exec(el.className || ''); return { date: plusDay(mon, j), k: m ? m[1] : 'off' }; });
    return CELLS;
  }
  function info() { return global.HubHome && global.HubHome.shareData ? global.HubHome.shareData() : null; }
  function sumReady() { var i = info(); return !!(i && i.ready) && !!(global.HubHome && global.HubHome.heroHtml && global.HubHome.heroHtml()); }
  var OPEN = false;
  function sumHtml() {
    var i = info() || {}, cells = weekCells() || [], today = cells.filter(function (c) { return c.k === 'today'; })[0];
    /* 빈 기록 문구(hub.js emptyKind · 20261217a) — 홈에 그려진 것을 그대로 읽는다(같은 문구) */
    var em = global.document.querySelector('#panelHome [data-empty]'), emT = em ? (em.textContent || '').trim() : '';
    var cell = function (c, j) {
      var sym = SYM[c.k] || '', tap = c.k === 'today' || c.k === 'miss';
      var lab = WD[j] + ' ' + (+c.date.slice(5, 7)) + '/' + (+c.date.slice(8)) + (c.k === 'today' ? ' 오늘 과제 하러 가기' : c.k === 'miss' ? ' 아직 안 냄 · 과제 하러 가기' : '');
      var inner = '<i>' + WD[j] + '</i><b>' + sym + '</b>';
      return tap ? '<button type="button" class="ah-c ah-c--' + c.k + '" data-ah-go="' + c.date + '" aria-label="' + esc(lab) + '">' + inner + '</button>'
                 : '<span class="ah-c ah-c--' + c.k + '" aria-label="' + esc(lab) + '">' + inner + '</span>';
    };
    /* 20261217b 3안 — 맨 위 러닝노트 홈 보라 캐릭터 카드(hub-home.js heroHtml 그대로 · id 는 빼서 홈 카드와 안 겹치게) → 이번 주 7칸 → 「오늘 과제 →」 + 「펼치기 ▾」 */
    var hero = '';
    try { hero = global.HubHome && global.HubHome.heroHtml ? global.HubHome.heroHtml() || '' : ''; } catch (e) { hero = ''; }
    hero = hero.replace(/\sid="[^"]*"/g, '');
    if (!hero) hero = '<div class="ah-sum__who"><b class="ah-sum__nm">' + esc(i.name || '내 러닝노트') + '</b></div>';
    /* 20261217c — 「펼치기 ▾」는 카드 안 오른쪽 아래 작은 알약(배지 알약 줄 오른쪽 끝) · 카드 아무 곳이나 눌러도 펼침 */
    var pill = '<button type="button" class="ah-pill" data-ah-fold aria-expanded="false">펼치기 ▾</button>';
    var hero2 = hero.replace(/(<p class="gm-hero__c[^"]*">[\s\S]*?)(<\/p>)/, '$1' + pill + '$2');
    if (hero2 === hero) hero2 = hero.replace(/(<\/section>)\s*$/, pill + '$1');
    return '<div class="ah-sum__hero" data-ah-card>' + hero2 + '</div>' +
      (emT ? '<p class="ah-sum__empty">' + esc(emT) + '</p>' : '') +
      (cells.length ? '<div class="ah-sum__wk" role="group" aria-label="이번 주">' + cells.map(cell).join('') + '</div>' : '') +
      '<div class="ah-sum__row' + (today ? '' : ' ah-sum__row--nogo') + '">' +
        (today ? '<button type="button" class="ah-sum__go" data-ah-go="' + today.date + '">오늘 과제 →</button>' : '') +
        '<button type="button" class="ah-sum__fold" data-ah-fold aria-expanded="' + OPEN + '">' + (OPEN ? '접기 ▴' : '펼치기 ▾') + '</button>' +
      '</div>';
  }
  var lastSum = '';
  function paintSum() {
    var c = global.document.querySelector('.container');
    if (!c) return;
    var box = $('ahSum');
    if (!box) { box = global.document.createElement('section'); box.id = 'ahSum'; box.className = 'ah-sum'; box.setAttribute('aria-label', '내 러닝노트 요약'); c.insertBefore(box, c.firstChild); }
    var h = sumHtml();
    if (h !== lastSum) { box.innerHTML = h; lastSum = h; }
  }
  /* 접힌 동안 뜬 창(레벨 업 · 주간 배지 등) — 작은 상자에선 못 보니 닫아 두었다가 펼칠 때 다시 */
  var HELD = [];
  function hold() {
    if (!AH.compact || OPEN) return;
    [].forEach.call(global.document.querySelectorAll('dialog[open]'), function (d) {
      try { if (global.Layer) global.Layer.hide(d); else d.close(); } catch (e) {}
      if (HELD.indexOf(d) < 0) HELD.push(d);
    });
  }
  /* 접고 편 상태 — 이 폰에 기억(20261217d · 처음은 펼침 · 저장소를 못 쓰면 그냥 펼침) · 학생 코드 · 이름은 넣지 않는다 */
  var FOLD_KEY = 'mhub.ah.fold';
  function foldedSaved() { try { return global.localStorage.getItem(FOLD_KEY) === '1'; } catch (e) { return false; } }
  function saveFold(folded) { try { if (folded) global.localStorage.setItem(FOLD_KEY, '1'); else global.localStorage.removeItem(FOLD_KEY); } catch (e) {} }
  function setOpen(v, keep) {
    OPEN = !!v;
    if (!keep) saveFold(!OPEN);
    global.document.documentElement.classList.toggle('hub-compact', !OPEN);
    paintSum();
    if (OPEN && HELD.length) {
      var list = HELD; HELD = [];
      list.forEach(function (d) { try { if (!d.parentNode) global.document.body.appendChild(d); if (global.Layer) global.Layer.show(d, { full: true, remove: true }); else d.showModal(); } catch (e) {} });
    }
  }
  function hooks() {
    /* 칸 누르기 — 그날 활동(hub.js) 보다 먼저(캡처) · 「오늘」 · ✕ 만 앱으로 */
    global.document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      var c = t.closest('#ocw [data-ocw-day]');
      if (c && /\bocx--(today|miss)\b/.test(c.className || '')) { e.preventDefault(); e.stopPropagation(); go(c.getAttribute('data-ocw-day')); return; }
      var g = t.closest('[data-ah-go]');
      if (g) { e.preventDefault(); go(g.getAttribute('data-ah-go')); return; }
      if (t.closest('[data-ah-fold]')) { setOpen(!OPEN); return; }
      if (!OPEN && AH.compact && t.closest('#ahSum [data-ah-card]')) { setOpen(true); return; }   /* 카드 아무 곳이나 → 펼침 (20261217c) */
      /* 탭 · 홈 바로가기 카드로 다른 화면 — 높이 잠깐 붙잡기 + 상자 맨 위로 스크롤 요청 (20261217d) */
      if (t.closest('#hubTabs .hub-tab, [data-gm-go]')) tabMoved();
    }, true);
    if (!AH.compact) return;
    /* 20261217d — 처음부터 펼침(러닝노트 전체 · 탭) · 이 폰에서 접어 두었으면 접힌 모양으로 */
    OPEN = !foldedSaved();
    global.document.documentElement.classList.add('hub-fold');
    if (!OPEN) global.document.documentElement.classList.add('hub-compact');
    /* 홈이 다시 그려지면(배지 · 레벨 늦게 옴) 요약도 · 접힌 동안 창은 잠시 닫음 */
    var tm = 0;
    try {
      new global.MutationObserver(function () {
        if (tm) return;
        tm = global.setTimeout(function () { tm = 0; if (AH.state === 'ready' && !OPEN) paintSum(); hold(); }, 120);   /* 펼친 동안은 요약을 다시 그리지 않음(접을 때 새로) · 20261217d */
      }).observe(global.document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'class'] });
    } catch (e) {}
  }

  /* boot = Hub.bootMe · ?app= 이 없으면 false(부른 쪽이 예전 길로) */
  function start(boot) {
    if (!HAS) return false;
    var m = TOKEN_RE.exec(SEARCH);
    if (EMBED) global.document.documentElement.classList.add('hub-embed');
    if (global.AppMode) global.AppMode.on = true;               /* 앱 안 규칙 — 기억하기 · 나가기 · 공유 · 새 창 막기 (모습은 바꾸지 않음) */
    /* 주소창에서 서명 지우기 — 홈부터(#/home · 코드 없음) */
    try { global.history.replaceState(null, '', global.location.pathname + (EMBED ? '?embed=app' + (COMPACT ? '&compact=1' : '') : '') + '#/home'); } catch (e) {}
    if (!m) { fail(); return true; }
    open(m[1]).then(function (r) {
      var code = r && r.ok && typeof r.code === 'string' && /^[A-Za-z0-9]{20,64}$/.test(r.code) ? r.code : '';
      if (!code) { fail(); return; }
      hooks();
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
  AH.setOpen = setOpen;
  AH.isOpen = function () { return OPEN; };
  AH.ht = HT;
  AH.allowed = allowed;
  global.AppHome = AH;
})(typeof window !== 'undefined' ? window : globalThis);
