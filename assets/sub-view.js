/* ============================================================
   sub-view.js — 학생 제출물 보기 (러닝노트 레포트 「✍️ 이번 주 풀이 흔적」 · 코치룸 학생 카드 · 반 카드 · 20261110j · migration-100 · 함수 sub-view)

   가볍게 — 화면에는 작은 미리보기(긴 변 600px 안팎)만 · 원본은 [원본 열기 ↗]을 눌렀을 때만 앱 주소로
     러닝노트는 그 칸이 화면에 들어올 때만 부른다(지연 불러오기 · 레포트 여는 속도 그대로) · 사진은 loading="lazy"
     크게 보기는 지금 장 하나만 그린다(앞뒤 장은 넘길 때)
   러닝노트 — 그 학생 링크로만 · 그 학생 것만(hub_sub_list) · 점수 · 순위 · AI 근거 없음
     「✍️ 이번 주 풀이 흔적」 — 대표 1~2장(정성 점수가 높은 것 · 없으면 최근 것) 크게 · 그 아래 날짜별 작은 칸 · 누르면 크게 보기
   코치룸 — SubView.openStaff({ student, from, to, title }) · SubView.openClass(반, 날짜) — 학생별로 넘겨 보기
     PDF 미리보기가 아직 없으면 그 장을 열 때 한 번 그려 올린다(king-pick AI 가 고른 쪽 · 없으면 잉크가 가장 많은 쪽 · pdf.js)
   사진이 안 열리면 「앱에서 열기」 안내만 (앱 로그인이 필요한 길은 쓰지 않는다)
   ============================================================ */
(function (global) {
  'use strict';

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function md(d) { return d ? (+String(d).slice(5, 7)) + '/' + (+String(d).slice(8, 10)) : ''; }
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function mdw(d) { if (!d) return ''; var x = new Date(String(d).slice(0, 10) + 'T00:00:00Z'); return md(d) + '(' + DOW[x.getUTCDay()] + ')'; }
  function okOpen(u) { return /^https:\/\/(www\.)?marathonstudy\.com\//.test(String(u || '')) ? String(u) : ''; }
  function okThumb(u) { return /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/sign\//.test(String(u || '')) ? String(u) : ''; }
  /* 앱 비공개 저장소 서명 주소(5분 · 함수 online-best 가 서버에서 받아 줌 · 20261120d) — https 이미지 주소만 크게 보기에 */
  function okBig(u) { return /^https:\/\/[^\s"'<>]{8,1900}$/.test(String(u || '')) ? String(u) : ''; }
  var FAIL = '사진이 안 열려요 · 앱에서 열어 주세요';
  /* 20261203c · 스위치 thumbs(migration-136 · window.MH_FLAGS) — 꺼져 있으면 예전 그대로
     ① 사진 미리보기가 아직 없으면 원본 주소를 그대로 <img>(늦게 불러오기) ② 카카오톡 안 브라우저는 PDF 를 못 보여 줘서
     PDF 「원본 열기 · 앱에서 열기」는 카톡 밖 기본 브라우저로(kakaotalk://web/openExternal — 안드로이드 · 아이폰 카톡 공통 주소) */
  function thumbsOn() { return true; }   /* 늘 켜짐 (20261204a · 허브는 스위치 없음) */
  function inApp() { return !!(global.AppMode && global.AppMode.on); }   /* 앱 안 모드(20261204b) — 원본 열기 대신 안내 한 줄 */
  function inKakao() { return /KAKAOTALK/i.test((global.navigator && global.navigator.userAgent) || ''); }
  function openAttr(o, kind) {
    if (thumbsOn() && kind === 'pdf' && inKakao()) return 'href="kakaotalk://web/openExternal?url=' + esc(encodeURIComponent(o)) + '" data-sv-ext="1"';
    return 'href="' + esc(o) + '" target="_blank" rel="noopener"';
  }
  function origImg(f) { return thumbsOn() && f && f.kind !== 'pdf' ? okOpen(f.open) : ''; }

  /* ---------- 러닝노트 — 함수 부르기 ---------- */
  function hubFetch(code, from, to) {
    var C = global.CONFIG && global.CONFIG.supabase;
    if (!C) return Promise.resolve(null);
    return fetch(C.url + '/functions/v1/sub-view', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.key }, body: JSON.stringify({ action: 'hub', code: code, from: from, to: to }) })
      .then(function (r) { return r.json(); }).then(function (d) { return d && d.ok ? d : null; }, function () { return null; });
  }
  function thumbHtml(f, big) {
    var t = okThumb(f.thumb), o = okOpen(f.open);
    var label = esc(mdw(f.day) + (f.kind === 'pdf' ? ' · PDF' + (f.page ? ' ' + f.page + '쪽' : '') : ''));
    if (!t && origImg(f)) return '<img class="sv-img sv-img--orig" src="' + esc(o) + '" alt="' + label + ' 제출물" loading="lazy" decoding="async" data-sv-fail="' + esc(o) + '">';
    if (!t) return '<span class="sv-ph' + (big ? ' sv-ph--big' : '') + '">' + (f.kind === 'pdf' ? '📄 PDF' : '🖼️') + '<small>' + (f.wait ? '미리보기 준비 중' : '미리보기 없음') + '</small>' +
      (o ? '<a class="sv-app" ' + openAttr(o, f.kind) + '>앱에서 열기 ↗</a>' : '') + '</span>';
    return '<img class="sv-img" src="' + esc(t) + '" alt="' + label + ' 제출물" loading="lazy" decoding="async" data-sv-fail="' + esc(o) + '"' + (f.w && f.h ? ' width="' + f.w + '" height="' + f.h + '"' : '') + '>';
  }
  /* 「✍️ 이번 주 풀이 흔적」 */
  function weekHtml(d, opt) {
    opt = opt || {};
    var files = (d && d.files) || [];
    if (!files.length) return '';
    var rep = (d.rep || []).map(function (id) { return files.find(function (f) { return f.id === id; }); }).filter(Boolean);
    if (!rep.length) rep = files.slice(-1);
    var days = {}, order = [];
    files.forEach(function (f, i) { var k = String(f.day || ''); if (!days[k]) { days[k] = []; order.push(k); } days[k].push(i); });
    return '<div class="card sv-week" id="svWeek"><h2 class="card-title">✍️ 이번 주 풀이 흔적' + (opt.note ? '<span class="card-note">' + esc(opt.note) + '</span>' : '') + '</h2>' +
      '<div class="sv-rep' + (rep.length > 1 ? ' sv-rep--two' : '') + '">' + rep.map(function (f) { var i = files.indexOf(f); return '<button type="button" class="sv-big" data-sv-i="' + i + '" aria-label="' + esc(mdw(f.day)) + ' 제출물 크게 보기">' + thumbHtml(f, true) + '<span class="sv-cap num">' + esc(mdw(f.day)) + '</span></button>'; }).join('') + '</div>' +
      '<div class="sv-days">' + order.map(function (k) {
        return '<div class="sv-day"><p class="sv-day__t num">' + esc(mdw(k)) + ' <small>' + days[k].length + '장</small></p><div class="sv-day__l">' +
          days[k].map(function (i) { return '<button type="button" class="sv-sm" data-sv-i="' + i + '" aria-label="' + esc(mdw(k) + ' ' + (i + 1)) + '번째 제출물 크게 보기">' + thumbHtml(files[i], false) + '</button>'; }).join('') + '</div></div>';
      }).join('') + '</div></div>';
  }

  /* ---------- 크게 보기 (러닝노트 · 코치룸 같이) — 지금 장 하나만 그림 · 탭하면 확대 · 휴대폰은 두 손가락 확대 ---------- */
  var LB = { list: [], i: 0, el: null, staff: null };
  function lbItem() { return LB.list[LB.i]; }
  /* 20261224g — 코치룸(/admin/)에서 직원이 연 레포트 미리보기만 쪽 넘기기 · 학생 화면은 그대로 */
  function staffHere() { return /\/admin\//.test((global.location && global.location.pathname) || '') && !!sb(); }
  function lbPaint() {
    var it = lbItem();
    if (!LB.el || !it) return;
    /* 20261224g — 방금 그린 대표 쪽(data:image/jpeg)도 보여 줌 · 예전엔 못 받아서 그리기 · 올리기를 계속 되풀이함 */
    var f = it.f, o = okOpen(f.open), t = okThumb(f.thumb) || okBig(f.big) || origImg(f) || (/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(String(f.thumb || '')) ? f.thumb : '');
    var fl = f.kind === 'pdf' && LB.staff && LB.staff.flip && f.id ? (FLIP.id === f.id && FLIP.no ? FLIP : null) : undefined;   /* 20261224g 직원 쪽 넘기기 */
    if (fl && FLIP.url) t = FLIP.url;
    LB.el.innerHTML = '<div class="sv-lb__top"><span class="sv-lb__t">' + esc((it.who ? it.who + ' · ' : '') + mdw(f.day) + (f.kind === 'pdf' ? ' · PDF' + (f.page ? ' ' + f.page + '쪽' : '') : '')) + '</span>' +
        '<span class="sv-lb__n num">' + (LB.i + 1) + ' / ' + LB.list.length + '</span>' + (fl !== undefined ? pdfBar(f, fl) : '') + '<button type="button" class="sv-lb__x" data-sv-close aria-label="닫기">✕</button></div>' +
      '<div class="sv-lb__body" data-sv-zoom>' + (t ? '<img class="sv-lb__img" src="' + esc(t) + '" alt="' + esc(mdw(f.day)) + ' 제출물" data-sv-fail="' + esc(o) + '">'
        : '<p class="sv-lb__none">' + (f.kind === 'pdf' && LB.staff && LB.staff.pdf ? 'PDF 대표 쪽을 그리는 중…' : f.wait ? '미리보기 준비 중이에요' : FAIL) + '</p>') + '</div>' +
      '<div class="sv-lb__bar"><button type="button" class="btn btn--sm" data-sv-step="-1"' + (LB.i ? '' : ' disabled') + '>‹ 앞</button>' +
        (o ? (inApp() ? '<span class="sv-lb__app">' + (f.kind === 'pdf' ? '원본 PDF는 앱 과제 화면에서 보기' : '') + '</span>' : '<a class="btn btn--sm sv-lb__open" ' + openAttr(o, f.kind) + '>원본 열기 ↗</a>') : '') +
        '<button type="button" class="btn btn--sm" data-sv-step="1"' + (LB.i < LB.list.length - 1 ? '' : ' disabled') + '>뒤 ›</button></div>';
    if (!t && !fl && f.kind === 'pdf' && LB.staff && LB.staff.pdf) LB.staff.pdf(f).then(function (url) { if (url && lbItem() && lbItem().f === f) { f.thumb = url; lbPaint(); } else if (lbItem() && lbItem().f === f) { f.wait = false; lbPaint(); } });
  }
  /* 20261224g — 직원만 · PDF 쪽 넘기기 막대(‹ 쪽 · n / N쪽 · 쪽 › · [이 쪽을 대표로]) — 학생 화면에는 없음 */
  function pdfBar(f, fl) {
    var no = fl ? fl.no : (+f.page || 1), n = fl ? fl.n : 0;
    return '<span class="sv-pg"><button type="button" class="sv-pg__b" data-sv-pg="-1"' + (no > 1 ? '' : ' disabled') + ' aria-label="앞 쪽">‹ 쪽</button>' +
      '<span class="sv-pg__n num">' + no + (n ? ' / ' + n : '') + '쪽' + (fl ? '' : (f.page_by === 'staff' ? ' · 직원 고름' : ' · 대표')) + '</span>' +
      '<button type="button" class="sv-pg__b" data-sv-pg="1"' + (!n || no < n ? '' : ' disabled') + ' aria-label="다음 쪽">쪽 ›</button>' +
      (fl && !(f.page_by === 'staff' && +f.page === no) ? '<button type="button" class="sv-pg__b sv-pg__set" data-sv-pgset>이 쪽을 대표로</button>' : '') + '</span>';
  }
  function lbOpen(list, i, staff) {
    LB.list = list; LB.i = Math.max(0, Math.min(list.length - 1, i || 0)); LB.staff = staff || null;
    /* 맨 앞 층 (20261111a) — 학생 카드 창 · 학습 분석 창이 <dialog> 라 body 의 div 는 그 뒤에 깔린다 → 이것도 <dialog>(나중에 연 것이 맨 앞) */
    /* 20261111b — 공통 Layer 로 (Esc · 바깥은 이 창만 · 닫으면 아래 창 스크롤 그대로) */
    if (!LB.el) {
      LB.el = Layer.make('sv-lb', '', '제출물 크게 보기');
      LB.el.addEventListener('close', function () { if (!LB.el.open) { LB.el.innerHTML = ''; LB.list = []; } });
    }
    LB.el.hidden = false;
    Layer.show(LB.el, { full: true });
    lbPaint();
  }
  function lbClose() {
    if (LB.el) { Layer.hide(LB.el); LB.el.hidden = true; LB.el.innerHTML = ''; }
    LB.list = []; flipFree();
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (LB.el && !LB.el.hidden && LB.el.contains(t)) {
      if (t.closest('[data-sv-close]')) { lbClose(); return; }
      var st = t.closest('[data-sv-step]');
      if (st && !st.disabled) { LB.i += +st.getAttribute('data-sv-step'); flipFree(); lbPaint(); return; }
      /* 20261224g — 직원 PDF 쪽 넘기기 · [이 쪽을 대표로] */
      var pgb = t.closest('[data-sv-pg]'), it0 = lbItem();
      if (pgb && !pgb.disabled && it0 && !FLIP.busy) {
        var f0 = it0.f, from = FLIP.id === f0.id && FLIP.no ? FLIP.no : (+f0.page || 1);
        FLIP.busy = true; pgb.disabled = true;
        flipTo(f0, from + +pgb.getAttribute('data-sv-pg')).then(function (u) { FLIP.busy = false; if (!u) toast('그 쪽을 그리지 못했어요 — 잠시 뒤 다시', 'error'); if (lbItem() === it0) lbPaint(); });
        return;
      }
      var pgs = t.closest('[data-sv-pgset]');
      if (pgs && !pgs.disabled && it0 && !FLIP.busy) {
        FLIP.busy = true; pgs.disabled = true; pgs.textContent = '바꾸는 중…';
        flipSet(it0.f).then(function (u) {
          FLIP.busy = false;
          if (u) { it0.f.thumb = u; toast(FLIP.no + '쪽을 대표로 바꿨어요 — 레포트 · 풀이 흔적에 이 쪽이 나와요', 'ok'); } else toast('대표 쪽을 바꾸지 못했어요', 'error');
          if (lbItem() === it0) lbPaint();
        });
        return;
      }
      var z = t.closest('.sv-lb__img');
      if (z) { z.classList.toggle('is-zoom'); return; }
      return;
    }
    var b = t.closest('[data-sv-i]');
    if (b) { var host = b.closest('[data-sv-host]'); if (host && host._sv) lbOpen(host._sv.files.map(function (f) { return { f: f }; }), +b.getAttribute('data-sv-i'), staffHere() ? STAFF : null); return; }
    var c = t.closest('[data-sub-cls]');
    if (c) { openClass(c.getAttribute('data-sub-cls'), c.getAttribute('data-sub-day') || ''); }
  });
  document.addEventListener('keydown', function (e) {
    if (!LB.el || !Layer.isTop(LB.el)) return;                          /* Esc 는 Layer 가 이 창만 닫는다 */
    if (e.key === 'ArrowRight' && LB.i < LB.list.length - 1) { LB.i++; lbPaint(); }
    else if (e.key === 'ArrowLeft' && LB.i > 0) { LB.i--; lbPaint(); }
  });
  /* 사진이 안 열리면 — 「앱에서 열기」 안내만 */
  document.addEventListener('error', function (e) {
    var im = e.target;
    if (!im || im.tagName !== 'IMG' || !im.hasAttribute('data-sv-fail')) return;
    var o = okOpen(im.getAttribute('data-sv-fail'));
    var s = document.createElement('span');
    s.className = 'sv-ph sv-ph--fail';
    s.innerHTML = esc(FAIL) + (o ? ' <a class="sv-app" ' + openAttr(o, 'image') + '>앱에서 열기 ↗</a>' : '');
    im.replaceWith(s);
  }, true);

  /* ---------- 러닝노트 — 그 칸이 화면에 들어올 때만 ---------- */
  function mountHub(host, code, from, to, opt) {
    if (!host || !code || !from || !to) return;
    host.setAttribute('data-sv-host', '');
    var done = false;
    function go() {
      if (done) return; done = true;
      hubFetch(code, from, to).then(function (d) {
        if (!d || !host.isConnected) return;
        host._sv = d;
        host.innerHTML = weekHtml(d, opt);
      });
    }
    if (global.IntersectionObserver) {
      var io = new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); go(); } }, { rootMargin: '200px 0px' });
      io.observe(host);
    } else setTimeout(go, 1500);         /* 지켜보는 기능이 없으면 레포트가 다 열린 뒤에 */
  }

  /* ---------- 코치룸 ---------- */
  function sb() { return global.SB && global.SB.client; }
  function invoke(body) {
    var c = sb();
    if (!c || !c.functions) return Promise.resolve(null);
    return c.functions.invoke('sub-view', { body: body }).then(function (r) { return r && r.data ? r.data : null; }, function () { return null; });
  }
  function toast(m, k) { if (global.UI && global.UI.toast) global.UI.toast(m, k); }
  /* PDF 대표 쪽 그리기 — pdf.js(cdnjs) · AI 가 고른 쪽 · 없으면 잉크가 가장 많은 쪽(12쪽까지 작게 그려 어두운 점을 셈) · 긴 변 600px JPEG 를 올린다 */
  var PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  function pdfLib() {
    if (global.pdfjsLib) return Promise.resolve(global.pdfjsLib);
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = PDFJS; s.onload = function () { if (global.pdfjsLib) { global.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS.replace('pdf.min.js', 'pdf.worker.min.js'); res(global.pdfjsLib); } else rej(); }; s.onerror = rej; document.head.appendChild(s);
    });
  }
  function inkOf(canvas) {
    var ctx = canvas.getContext('2d'), d = ctx.getImageData(0, 0, canvas.width, canvas.height).data, n = 0;
    for (var i = 0; i < d.length; i += 16) if (d[i] + d[i + 1] + d[i + 2] < 360) n++;
    return n / (d.length / 16);
  }
  function renderPage(doc, no, long) {
    return doc.getPage(no).then(function (p) {
      var v1 = p.getViewport({ scale: 1 }), k = long / Math.max(v1.width, v1.height), v = p.getViewport({ scale: k });
      var c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
      var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      return p.render({ canvasContext: ctx, viewport: v }).promise.then(function () { return c; });
    });
  }
  /* 20261224g(migration-208) — 대표 쪽은 「학생이 손으로 한 흔적」이 가장 많은 쪽
     예전(pickInk): 어두운 점(r+g+b < 360)이 많은 쪽 → 보라 바탕으로 인쇄된 「정답 및 해설」 쪽이 가장 「진해서」 대표가 됨
     지금: 쪽마다 작게(320px) 그려 색으로 셈 — 형광펜(노랑 · 주황 · 연두 · 분홍) · 빨강 · 파랑 펜만 「손 흔적」 · 보라 · 검정 · 회색 인쇄 글자는 안 셈
           인쇄 해설 쪽(보라 바탕 비율이 높거나 · 머리글에 「정답 및 해설」 · 「1일 1코칭의 힘」)은 대표에서 뺌(모든 쪽이 그렇게 보이면 빼지 않음)
           직원이 [이 쪽을 대표로] 고른 쪽(page_by staff)은 그대로 · AI 가 고른 쪽은 해설 쪽이 아니고 손 흔적이 가장 많은 쪽의 절반 이상일 때만 */
  var CV = { SCAN: 20, SMALL: 320, HAND_MIN: 0.0015, PURPLE: 0.18, SOLV: /정답\s*및\s*해설|1일\s*1\s*코칭의\s*힘/ };
  function hueOf(r, g, b, mx, s) {
    var h = mx === r ? ((g - b) / s) % 6 : mx === g ? (b - r) / s + 2 : (r - g) / s + 4;
    h *= 60; return h < 0 ? h + 360 : h;
  }
  /* 점 하나씩(두 점마다 하나) — 돌려줌 { hand(손 흔적 비율), ink(검정 · 회색 진한 점), purple(보라 점 · 바탕 포함), hl, red, blue } */
  function colorFacts(img) {
    var d = img.data, n = 0, hl = 0, red = 0, blue = 0, pu = 0, ink = 0;
    for (var i = 0; i + 2 < d.length; i += 8) {
      var r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx - mn; n++;
      if (s < 12) { if (mx < 130) ink++; continue; }
      var h = hueOf(r, g, b, mx, s);
      if (h >= 250 && h < 300) { pu++; continue; }                         /* 보라 — 인쇄 글자 · 해설 바탕(연한 보라도) */
      if (s < 45) { if (mx < 130) ink++; continue; }                        /* 거의 회색(종이 색 · 스캔 그림자) */
      if (h >= 20 && h < 70 && mx > 170) { hl++; continue; }               /* 노랑 · 주황 형광펜 */
      if (h >= 70 && h < 160 && g > 150) { hl++; continue; }               /* 연두 형광펜 */
      if (h >= 300 && h < 340 && r > 190) { hl++; continue; }              /* 분홍 형광펜 */
      if ((h >= 340 || h < 20) && r > 120 && s > 70) { red++; continue; }   /* 빨강 펜 */
      if (h >= 195 && h < 250 && b > 100 && s > 50) { blue++; continue; }   /* 파랑 펜 */
      if (mx < 130) ink++;
    }
    n = n || 1;
    return { hand: (hl + 1.5 * red + 1.5 * blue) / n, ink: ink / n, purple: pu / n, hl: hl / n, red: red / n, blue: blue / n };
  }
  /* 머리글(위쪽 20%)의 인쇄 글자 — 글자가 있는 PDF 만(사진으로 찍은 PDF 는 글자가 없어 색으로만) */
  function headText(pg) {
    if (!pg || typeof pg.getTextContent !== 'function') return Promise.resolve('');
    return pg.getTextContent().then(function (tc) {
      var v = pg.getViewport ? pg.getViewport({ scale: 1 }) : null, top = v ? v.height * 0.8 : 0;
      return (tc && tc.items || []).filter(function (x) { return !v || !x.transform || x.transform[5] >= top; }).map(function (x) { return x.str || ''; }).join(' ');
    }, function () { return ''; });
  }
  function isSolution(fx, head) { return fx.purple >= CV.PURPLE || CV.SOLV.test(head || ''); }
  /* 고르기 — pages: [{ pg, hand, ink, purple, head }] · ai: AI 가 고른 쪽 번호(없으면 0) · 돌려줌 { pg, by, skip, hand } */
  function coverChoose(pages, ai) {
    if (!pages.length) return { pg: 1, by: 'hand', skip: 0, hand: 0 };
    pages.forEach(function (p) { p.sol = isSolution(p, p.head); });
    var ok = pages.filter(function (p) { return !p.sol; });
    if (!ok.length) {                                                       /* 모든 쪽이 해설처럼 보이면 — 머리글 글자는 빼고 보라 바탕으로만 */
      pages.forEach(function (p) { p.sol = p.purple >= CV.PURPLE; });
      ok = pages.filter(function (p) { return !p.sol; });
    }
    var skip = ok.length ? pages.length - ok.length : 0;
    if (!ok.length) ok = pages;
    var best = ok.slice().sort(function (x, y) { return (y.hand - x.hand) || (x.pg - y.pg); })[0];
    if (best.hand < CV.HAND_MIN) best = ok.slice().sort(function (x, y) { return (y.ink - x.ink) || (x.pg - y.pg); })[0];
    var a = ai ? ok.filter(function (p) { return p.pg === ai; })[0] : null;
    if (a && a !== best && a.hand >= CV.HAND_MIN && a.hand >= best.hand * 0.5) return { pg: a.pg, by: 'ai', skip: skip, hand: Math.round(a.hand * 10000) / 10000 };
    return { pg: best.pg, by: best === a ? 'ai' : 'hand', skip: skip, hand: Math.round(best.hand * 10000) / 10000 };
  }
  function pickHand(doc, ai) {
    var n = Math.min(doc.numPages, CV.SCAN), out = [], i = 1;
    function next() {
      if (i > n) {
        if (ai > n && ai <= doc.numPages) { n = ai; i = ai; return look(ai).then(function () { return coverChoose(out, ai); }); }
        return Promise.resolve(coverChoose(out, ai));
      }
      return look(i++).then(next);
    }
    function look(k) {
      return doc.getPage(k).then(function (pg) {
        return headText(pg).then(function (head) {
          return renderPage(doc, k, CV.SMALL).then(function (c) {
            var ctx = c.getContext('2d'), fx = colorFacts(ctx.getImageData(0, 0, c.width, c.height));
            fx.pg = k; fx.head = head; out.push(fx); freeCanvas(c);
          });
        });
      });
    }
    return next();
  }
  /* 받은 PDF 열기(원본은 읽기만) */
  function openPdf(f) {
    var c = sb();
    if (!c || !c.functions) return Promise.resolve(null);
    return Promise.all([pdfLib(), c.functions.invoke('sub-view', { body: { action: 'pdf', id: f.id } })]).then(function (a) {
      var lib = a[0], blob = a[1] && a[1].data;
      if (!blob || typeof blob.arrayBuffer !== 'function') return null;
      return blob.arrayBuffer().then(function (buf) { return lib.getDocument({ data: new Uint8Array(buf) }).promise; });
    });
  }
  /* 대표 쪽 그려 올리기 — pick: { pg, by, skip, hand } */
  function putCover(f, doc, pick) {
    return renderPage(doc, pick.pg, 600).then(function (cv) {
      var url = cv.toDataURL('image/jpeg', 0.72), w = cv.width, h = cv.height; freeCanvas(cv);
      return invoke({ action: 'put', id: f.id, jpeg: url, w: w, h: h, page: pick.pg, by: pick.by, v: 2, skip: pick.skip, hand: pick.hand }).then(function (r) {
        if (r && r.ok) { f.page = pick.pg; f.page_by = pick.by; return url; }
        return '';
      });
    });
  }
  function staffPdf(f) {
    var doc = null;
    return openPdf(f).then(function (d) {
      if (!d) return '';
      doc = d;
      var mine = f.page_by === 'staff' && f.page >= 1 && f.page <= d.numPages;
      return (mine ? Promise.resolve({ pg: f.page, by: 'staff', skip: null, hand: null }) : pickHand(d, f.page_by === 'ai' ? +f.page || 0 : 0)).then(function (pick) { return putCover(f, d, pick); });
    }).catch(function () { return ''; }).then(function (u) { try { if (doc) doc.destroy(); } catch (e) { /* 그대로 */ } return u; });
  }
  /* 20261224g — 이미 만든 대표 쪽 다시 고르기(1/1 부터) — 밤(23시 ~ 아침 6시)에 코치룸이 열려 있을 때 조금씩
     기록 받기(app-sync · 5분마다 0 ~ 3분) · 사진 미리보기(sub-thumbs · 10분마다 0분)와 겹치지 않게 5분마다 4분째에만 새로 가져감(서버 sub_cover_take 가 시각을 봄)
     이 브라우저의 미리보기 만들기 · PDF 쪽 그림 만들기가 도는 중이면 쉼 · 한 PDF 40초 안 · 원본 PDF 는 읽기만 */
  var RC = { busy: false, MS: 40000 };
  function coverOne(f) {
    var t = null, dead = new Promise(function (res) { t = setTimeout(function () { res(''); }, RC.MS); });
    return Promise.race([staffPdf(f), dead]).then(function (u) { clearTimeout(t); return u; });
  }
  function batchCover(opt) {
    opt = opt || {};
    if (RC.busy || BATCH.busy || PB.busy) return Promise.resolve(null);
    RC.busy = true;
    var out = { ok: 0, fail: 0 }, max = Math.max(1, Math.min(+opt.max || 12, 60)), gap = opt.gap == null ? 1500 : +opt.gap, n = 0;
    function step() {
      if (n++ >= max || BATCH.busy || PB.busy) return Promise.resolve();
      return rpcSafe('sub_cover_take', { p_limit: 1 }).then(function (l) {
        if (!Array.isArray(l) || !l.length) return;
        return coverOne(l[0]).then(function (u) { if (u) out.ok++; else out.fail++; }).then(function () { return wait(gap); }).then(step);
      });
    }
    return step().then(function () { RC.busy = false; return out; }, function () { RC.busy = false; return out; });
  }
  /* 직원 넘겨 보기 — 그 쪽 그리기(크게) · [이 쪽을 대표로] */
  var FLIP = { id: 0, doc: null, n: 0, no: 0, url: '', busy: false };
  function flipOpen(f) {
    if (FLIP.id === f.id && FLIP.doc) return Promise.resolve(FLIP.doc);
    flipFree();
    return openPdf(f).then(function (d) { if (d) { FLIP.id = f.id; FLIP.doc = d; FLIP.n = d.numPages; } return d; });
  }
  function flipFree() { try { if (FLIP.doc) FLIP.doc.destroy(); } catch (e) { /* 그대로 */ } FLIP.id = 0; FLIP.doc = null; FLIP.n = 0; FLIP.no = 0; FLIP.url = ''; }
  function flipTo(f, no) {
    return flipOpen(f).then(function (d) {
      if (!d) return '';
      no = Math.max(1, Math.min(d.numPages, no));
      return renderPage(d, no, 1000).then(function (cv) { var u = cv.toDataURL('image/jpeg', 0.8); freeCanvas(cv); FLIP.no = no; FLIP.url = u; return u; });
    }).catch(function () { return ''; });
  }
  function flipSet(f) {
    if (!FLIP.doc || FLIP.id !== f.id || !FLIP.no) return Promise.resolve('');
    return putCover(f, FLIP.doc, { pg: FLIP.no, by: 'staff', skip: null, hand: null }).catch(function () { return ''; });
  }
  var STAFF = { pdf: staffPdf, flip: true };

  /* ---------- 미리보기 없는 제출물 — 하루 한 번 코치룸이 열려 있을 때 차례로 만든다 (20261203c · 스위치 thumbs · migration-136)
     서버(Edge)는 사진을 순수 JS 로 풀어서 큰 사진 · HEIC · WebP 에서 자주 실패 · PDF 는 못 그림 → 브라우저가 그리는 쪽이 더 안정적
     sub_thumb_batch 가 10개씩 넘겨줌(하루 120개까지 · 한 파일 하루 한 번 · 3번 실패하면 그만) · 한 장마다 1.5초 쉼(앱 서버 부담 작게)
     사진 — 함수 sub-view {action:"img"}가 원본을 대신 받아 줌 → 긴 변 600px JPEG → {action:"put"} · PDF — 직원 화면과 같은 방법(staffPdf · 대표 1쪽) */
  function staffImg(f) {
    var c = sb();
    if (!c || !c.functions || typeof global.createImageBitmap !== 'function') return Promise.resolve('');
    return c.functions.invoke('sub-view', { body: { action: 'img', id: f.id } }).then(function (r) {
      var blob = r && r.data;
      if (!blob || typeof blob.size !== 'number' || !blob.size) return '';         /* 원본을 못 받으면 {ok:false} JSON(객체)이 온다 */
      return global.createImageBitmap(blob).then(function (bm) {
        var k = Math.min(1, 600 / Math.max(bm.width, bm.height)), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(bm.width * k)); cv.height = Math.max(1, Math.round(bm.height * k));
        var ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(bm, 0, 0, cv.width, cv.height);
        var url = cv.toDataURL('image/jpeg', 0.72);
        if (url.length > 400000) url = cv.toDataURL('image/jpeg', 0.5);
        return invoke({ action: 'put', id: f.id, jpeg: url, w: cv.width, h: cv.height }).then(function (x) { return x && x.ok ? url : ''; });
      });
    }).catch(function () { return ''; });
  }
  var BATCH = { busy: false };
  function wait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  function rpcSafe(name, args) { var c = sb(); return c ? Promise.resolve(c.rpc(name, args)).then(function (r) { return r && !r.error ? r.data : null; }, function () { return null; }) : Promise.resolve(null); }
  /* 돌려줌: { ok, fail, err } — 같은 날 두 번째부터는 서버가 빈 목록을 준다 */
  function batchThumbs(opt) {
    opt = opt || {};
    if (BATCH.busy) return Promise.resolve(null);
    BATCH.busy = true;
    var out = { ok: 0, fail: 0, err: 0 }, rounds = 0, gap = opt.gap == null ? 1500 : opt.gap;
    function round() {
      if (rounds++ >= 12) return Promise.resolve();
      return rpcSafe('sub_thumb_batch', { p_limit: 10 }).then(function (list) {
        if (!Array.isArray(list) || !list.length) return;
        var i = 0;
        function one() {
          if (i >= list.length) return Promise.resolve();
          var f = list[i++];
          return (f.kind === 'pdf' ? staffPdf(f) : staffImg(f)).then(function (u) { if (u) out.ok++; else out.fail++; }, function () { out.err++; })
            .then(function () { return wait(gap); }).then(one);
        }
        return one().then(round);
      });
    }
    return round().then(function () {
      BATCH.busy = false;
      ['ok', 'fail', 'err'].forEach(function (k) { if (out[k]) rpcSafe('sub_thumb_web_note', { p_kind: 'thumb_' + k, p_n: out[k] }); });
      return out;
    }, function () { BATCH.busy = false; rpcSafe('sub_thumb_web_note', { p_kind: 'thumb_err', p_n: 1 }); return out; });
  }

  /* ---------- 20261222j(migration-195) — PDF 쪽 그림(주간 우수자 심사용) — 코치룸이 열려 있을 때 차례로 ----------
     PDF 원본은 함수 sub-view {action:"pdf"}로 받아 읽기만(고치지 않음) · 쪽마다 작게(160px) 그려 잉크 · 글자 · 선 · 그림 · 주석을 셈
     빈 쪽(잉크 거의 없음) · 인쇄만 된 쪽(글자 많고 · 손 선 · 그림 · 필기 주석 없음 = 표지 · 안내 · 인쇄된 해설)은 뺌(수만 남김)
     남은 쪽 중 필기 흔적(주석 · 손 선이 많음 = 2 · 그림뿐이라 모름 = 1) → 잉크 많은 순으로 PDF 하나에 6쪽까지
     긴 변 1280px JPEG(600KB 안) → {action:"page_put"} · 끝나면 sub_pdf_done(쪽 수 요약) · 실패는 3번까지 다른 날 다시 */
  var PG = { LONG: 1280, MAX: 590000, KEEP: 6, SCAN: 40, SMALL: 160, EMPTY: 0.004, TEXT: 150, HANDPATH: 80 };
  var HAND_ANNOT = { Ink: 1, FreeText: 1, Highlight: 1, Underline: 1, StrikeOut: 1, Squiggly: 1, Square: 1, Circle: 1, Line: 1, Polygon: 1, PolyLine: 1, Caret: 1 };
  /* 쪽 한 장 성질 — 글자 수 · 칠한 선 수 · 그림 수 · 필기 주석 수 */
  function pageFacts(lib, pg) {
    var O = lib.OPS || {};
    var TEXT = [O.showText, O.showSpacedText, O.nextLineShowText, O.nextLineSetSpacingShowText];
    var PAINT = [O.stroke, O.closeStroke, O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke];
    var IMG = [O.paintImageXObject, O.paintInlineImageXObject, O.paintJpegXObject, O.paintImageMaskXObject, O.paintImageXObjectRepeat, O.paintInlineImageXObjectGroup];
    return Promise.all([
      pg.getOperatorList().then(function (ol) {
        var f = { text: 0, paint: 0, img: 0 }, fn = ol.fnArray || [], ar = ol.argsArray || [];
        for (var i = 0; i < fn.length; i++) {
          if (TEXT.indexOf(fn[i]) >= 0) { var a = ar[i] && ar[i][0]; f.text += Array.isArray(a) ? a.length : 1; }
          else if (PAINT.indexOf(fn[i]) >= 0) f.paint++;
          else if (IMG.indexOf(fn[i]) >= 0) f.img++;
          else if (fn[i] === O.constructPath && ar[i] && Array.isArray(ar[i][0])) {   /* pdf.js 3 — 칠하기가 길에 붙어 오는 경우 */
            var ops = ar[i][0]; for (var k = 0; k < ops.length; k++) if (PAINT.indexOf(ops[k]) >= 0) f.paint++;
          }
        }
        return f;
      }, function () { return { text: 0, paint: 0, img: 1 }; }),
      pg.getAnnotations().then(function (an) { return (an || []).filter(function (x) { return x && HAND_ANNOT[x.subtype]; }).length; }, function () { return 0; })
    ]).then(function (a) { a[0].annot = a[1]; return a[0]; });
  }
  /* 판정 — 2(필기 흔적 확인) · print(빼기 · 작게 그리면 인쇄 글자가 흐려 빈 쪽처럼 보여서 빈 쪽보다 먼저) · empty(빼기) · 1(그림뿐 · AI 가 봄) */
  function pageKind(f, ink) {
    if (f.annot > 0 || f.paint >= PG.HANDPATH) return 2;
    if (f.text >= PG.TEXT && f.img === 0) return 'print';
    if (ink < PG.EMPTY) return 'empty';
    return 1;
  }
  function jpegFit(cv) {
    var qs = [0.8, 0.7, 0.6, 0.5, 0.42, 0.35], url = '';
    for (var i = 0; i < qs.length; i++) { url = cv.toDataURL('image/jpeg', qs[i]); if (Math.floor((url.length - 23) * 0.75) <= PG.MAX) return url; }
    return '';
  }
  function freeCanvas(c) { if (c) { c.width = 0; c.height = 0; } }
  /* 20261222m(migration-198) — 그리기 전에 빼기: 글자 · 선 · 그림 · 주석만 먼저 세어(그리지 않음)
     인쇄만(글자 많고 그림 · 손 선 · 주석 없음) · 아무것도 없는 쪽은 작은 그림도 안 그림 → 잉크를 봐야 하는 쪽만 160px 로 그림 */
  function preKind(f) {
    if (f.annot > 0 || f.paint >= PG.HANDPATH) return 0;
    if (f.text >= PG.TEXT && f.img === 0) return 'print';
    if (!f.text && !f.img && !f.paint) return 'empty';
    return 0;
  }
  /* PDF 하나 — 돌려줌 { ok, sum, err } · err: fetch(받기) · open(열기 · 깨짐 · 암호) · put(쪽 저장) · timeout(2분 30초) · none(남길 쪽 없음은 됨) */
  var PDF_MS = 150000;
  function pdfPages(f) {
    var c = sb(), t0 = Date.now();
    if (!c || !c.functions) return Promise.resolve({ ok: false, err: 'fetch' });
    var doc = null, sum = { pages: 0, kept: 0, print: 0, empty: 0, big: 0, ms: 0 }, dead = false, stage = 'fetch';
    var work = Promise.all([pdfLib(), c.functions.invoke('sub-view', { body: { action: 'pdf', id: f.id } })]).then(function (a) {
      var lib = a[0], blob = a[1] && a[1].data;
      if (!blob || typeof blob.arrayBuffer !== 'function') return { ok: false, err: 'fetch' };
      stage = 'open';
      return blob.arrayBuffer().then(function (buf) { return lib.getDocument({ data: new Uint8Array(buf) }).promise; }).then(function (d) {
        doc = d; sum.pages = d.numPages; stage = 'scan';
        var n = Math.min(d.numPages, PG.SCAN), keep = [], i = 1;
        sum.big = Math.max(0, d.numPages - n);
        function look() {
          if (i > n || dead) return Promise.resolve();
          var k = i++;
          return d.getPage(k).then(function (pg) {
            return pageFacts(lib, pg).then(function (fx) {
              var pre = preKind(fx);
              if (pre === 'print') { sum.print++; return; }
              if (pre === 'empty') { sum.empty++; return; }
              return renderPage(d, k, PG.SMALL).then(function (cv) {
                var ink = inkOf(cv); freeCanvas(cv);
                var kd = pageKind(fx, ink);
                if (kd === 'empty') sum.empty++; else if (kd === 'print') sum.print++; else keep.push({ pg: k, hand: kd, ink: ink });
              });
            });
          }).then(look);
        }
        return look().then(function () {
          stage = 'put';
          keep.sort(function (x, y) { return (y.hand - x.hand) || (y.ink - x.ink) || (x.pg - y.pg); });
          sum.big += Math.max(0, keep.length - PG.KEEP);
          keep = keep.slice(0, PG.KEEP).sort(function (x, y) { return x.pg - y.pg; });
          var j = 0, okN = 0;
          function put() {
            if (j >= keep.length || dead) return Promise.resolve();
            var q = keep[j++];
            return renderPage(d, q.pg, PG.LONG).then(function (cv) {
              var url = jpegFit(cv), ink = inkOf(cv), w = cv.width, h = cv.height; freeCanvas(cv);
              if (!url) return;
              return invoke({ action: 'page_put', id: f.id, pg: q.pg, jpeg: url, w: w, h: h, ink: Math.round(ink * 10000) / 10000, hand: q.hand }).then(function (r) { if (r && r.ok) okN++; });
            }).then(put);
          }
          return put().then(function () { sum.kept = okN; return okN === keep.length ? { ok: true, sum: sum } : { ok: false, sum: sum, err: 'put' }; });
        });
      });
    }).catch(function () { return { ok: false, sum: sum, err: stage === 'fetch' ? 'fetch' : stage === 'put' ? 'put' : 'open' }; });
    var timer = null;
    var cap = new Promise(function (res) { timer = setTimeout(function () { dead = true; res({ ok: false, sum: sum, err: 'timeout' }); }, PDF_MS); });
    return Promise.race([work, cap]).then(function (r) {
      clearTimeout(timer);
      sum.ms = Date.now() - t0;
      try { if (doc) doc.destroy(); } catch (e) { /* 그대로 */ }
      return r;
    });
  }
  var PB = { busy: false, stop: false, idle: Promise.resolve(), force: false };
  /* 차례대로 — opt: { from, to(그 주), force(원장 버튼 — 하루 한 번 · 개수 · 시도 수 제한 없이 그 주 남은 것 끝까지 · 누른 뒤 한 번씩),
     max(PDF 수 · 자동 20), par(동시에 · 원장 3 · 자동 1), gap(ms), onStep(out) } · 돌려줌 { done, ok, fail, pages, why }
     원장 버튼이 눌리면 자동으로 하던 일은 지금 PDF 만 끝내고 멈춤 → 원장 일 시작(예전: 「이미 하는 중」이라 바로 끝남) */
  function batchPdfPages(opt) {
    opt = opt || {};
    if (PB.busy) {
      if (!opt.force || PB.force) return Promise.resolve(null);
      PB.stop = true;
      return PB.idle.then(function () { return batchPdfPages(opt); });
    }
    PB.busy = true; PB.stop = false; PB.force = !!opt.force;
    var done;
    PB.idle = new Promise(function (res) { done = res; });
    var out = { done: 0, ok: 0, fail: 0, pages: 0, why: {} }, max = opt.force ? 100000 : Math.max(1, Math.min(+opt.max || 20, 400));
    var gap = opt.gap == null ? 800 : +opt.gap, par = Math.max(1, Math.min(+opt.par || (opt.force ? 3 : 1), 4)), taken = 0;
    var since = new Date().toISOString(), old = false;
    function take() {
      var args = { p_limit: 1, p_force: !!opt.force, p_since: since };
      if (opt.from) { args.p_from = opt.from; args.p_to = opt.to || opt.from; }
      if (old) return rpcSafe('sub_pdf_batch', { p_limit: 1, p_from: args.p_from, p_to: args.p_to });
      return rpcSafe('sub_pdf_take', args).then(function (l) {
        if (l !== null) return l;
        old = true;                                                       /* 198 전 — 예전 고르기 */
        return rpcSafe('sub_pdf_batch', { p_limit: 1, p_from: args.p_from, p_to: args.p_to });
      });
    }
    function end(f, r) {
      if (old) return rpcSafe('sub_pdf_done', { p_id: f.id, p_ok: !!(r && r.ok), p_sum: (r && r.sum) || null });
      return rpcSafe('sub_pdf_end', { p_id: f.id, p_ok: !!(r && r.ok), p_sum: (r && r.sum) || null, p_err: (r && !r.ok && r.err) || '' });
    }
    function worker() {
      if (PB.stop || taken >= max) return Promise.resolve();
      taken++;
      return take().then(function (list) {
        if (!Array.isArray(list) || !list.length) { taken = max; return; }
        var f = list[0];
        return pdfPages(f).then(function (r) {
          out.done++;
          if (r && r.ok) { out.ok++; out.pages += (r.sum && r.sum.kept) || 0; }
          else { out.fail++; var w = (r && r.err) || 'unknown'; out.why[w] = (out.why[w] || 0) + 1; }
          return end(f, r);
        }).then(function () { if (opt.onStep) { try { opt.onStep(out); } catch (e) { /* 그대로 */ } } return wait(gap); }).then(worker);
      });
    }
    var ws = []; for (var k = 0; k < par; k++) ws.push(wait(k * 400).then(worker));
    function fin() { PB.busy = false; PB.force = false; done(); return out; }
    return Promise.all(ws).then(fin, fin);
  }
  /* 코치룸(직원 권한) 그 학생 그 기간 제출물 목록만 — 온라인 우수 수행 사진(20261201a · online-best.js subFetch) */
  function staffFetch(student, from, to) {
    if (!student) return Promise.resolve([]);
    return invoke({ action: 'staff', student: student, from: from, to: to || from }).then(function (d) { return (d && d.files) || []; });
  }
  function openStaff(o) {
    o = o || {};
    return invoke({ action: 'staff', student: o.student, from: o.from, to: o.to || o.from }).then(function (d) {
      var files = (d && d.files) || [];
      if (!files.length) { toast((o.title ? o.title + ' — ' : '') + '제출물이 없어요 (앱에 낸 사진 · PDF)', ''); return; }
      lbOpen(files.map(function (f) { return { f: f, who: o.who || '' }; }), 0, STAFF);
    });
  }
  function today() { return global.DDay && global.DDay.today ? global.DDay.today() : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function openClass(cls, day) {
    day = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? day : today();
    return invoke({ action: 'class', class: cls, day: day }).then(function (d) {
      var list = [];
      ((d && d.students) || []).forEach(function (s) { (s.files || []).forEach(function (f) { list.push({ f: f, who: s.name }); }); });
      if (!list.length) { toast(cls + ' — ' + md(day) + ' 낸 제출물이 아직 없어요', ''); return; }
      lbOpen(list, 0, STAFF);
    });
  }
  function classBtnHtml(cls) { return '<button type="button" class="btn btn--sm sv-cls" data-sub-cls="' + esc(cls) + '">오늘 제출물 보기</button>'; }

  global.SubView = { weekHtml: weekHtml, thumbHtml: thumbHtml /* 러닝노트 DAY 상세 작은 미리보기 (20261130b · hw-card.js) */, mountHub: mountHub, hubFetch: hubFetch /* 온라인 우수 수행 사진 (20261118b) */, openStaff: openStaff, staffFetch: staffFetch, openClass: openClass, classBtnHtml: classBtnHtml, lbOpen: lbOpen, lbClose: lbClose,
                     batchThumbs: batchThumbs /* 20261203c · 미리보기 없는 제출물 하루 한 번 (admin/online-final.js) */,
                     batchCover: batchCover /* 20261224g 대표 쪽 다시 고르기(밤) */, _colorFacts: colorFacts, _coverChoose: coverChoose, _pickHand: pickHand, _CV: CV, _RC: RC, _FLIP: FLIP,
                     batchPdfPages: batchPdfPages /* 20261222j · PDF 쪽 그림(주간 우수자 · admin/online-final.js · kings.js) */, _preKind: preKind, _PB: PB, _pageKind: pageKind, _pageFacts: pageFacts, _PG: PG, _openAttr: openAttr,
                     _inkOf: inkOf, _state: function () { return LB; } };
})(window);
