/* ============================================================
   handout.js — 배부 자료 (레포트 ① 작성의 「배부 자료 · 과제 파일」 · class_files · migration-234 · 20261227k)
   · 학생 · 학부모 화면(레포트 안 · 러닝노트 홈 이번 주 칸 · 영상 · 지난 주 · 반 공지 화면)과 코치룸 미리보기가 같은 그림
       📚 수업(정규 교재) → ✏️ 과제(필수 먼저 · 그다음 선택) → 🎁 기타 · 자료가 없는 묶음은 제목도 숨김
       꼬리표 — book 수업 · required 필수 과제 · optional 선택 과제 · 그 밖(gift · 예전 material · 모르는 값)은 모두 「기타」 (절대 필수로 안 보임)
       자료마다 표지 · 이름 · 설명 · 쪽수 · 표지를 누르면 크게 · 파일 있는 자료는 누르면 파일 열기(hub.js 의 [data-file])
       20261228a · migration-237 — 카드 오른쪽은 둘 중 하나만
         파일 있는 자료(20261228b · migration-238 부터 올린 파일은 늘 받기) — [PDF 받기 ↓] 보라 버튼 · 표지 오른쪽 아래 작은 「PDF」 딱지 · 카드 어디를 눌러도 받기 · 용량은 설명 아래 작게
         파일 없는 실물 — 회색 「실물로만 배부」 · 눌러도 파일은 안 열림(표지가 있으면 크게 보기만) · 서버도 꺼진 파일은 막음
         237 전(open 값이 없음)에는 예전처럼 파일 있으면 받기
       표지 — 사람이 고른 표지 사진(cover · hub_file_covers 개인 · 반 링크로만) → PDF 첫 장 그림(thumb · class-file 함수) → 꼬리표 그림
     그림 · 모양은 알림장(week-note.css)과 같은 칸 이름을 쓴다
   · 배부용 A4 인쇄본(printDoc) — 머리(반 · 수업일 · 다음 수업) → 묶음 → 반 공지 → 문의처 → QR
       반 공용 1장(QR = 그 주 수업 영상) · 학생별 1장씩(이름 + 그 학생 러닝노트 QR · 인쇄 순간에만 만든다)
       A4 한 장에 꼭 — 넘치면 차례로 표지 작게 → 설명 한 줄 → 두 줄 배치 → 그래도 넘치면 전체를 줄이고 data-over="1"
       흑백에서도 꼬리표가 모양으로 — 필수 실선 · 선택 점선(긴) · 수업 겹선 · 기타 점(작은)
   ============================================================ */
(function (global) {
  'use strict';

  var TAG = {
    book:     { t: '정규 교재', s: '수업 시간에 쓰는 책', p: '▣', c: 'book' },
    required: { t: '필수 과제', s: '꼭 해 주세요',       p: '★', c: 'must' },
    optional: { t: '선택 과제', s: '필수는 아니지만 수행하는 것을 추천해요!',  p: '☆', c: 'opt' },
    gift:     { t: '기타',     s: '',                   p: '🎁', c: 'gift' }
  };
  var GROUPS = [
    { k: 'class', t: '📚 수업', kinds: ['book'] },
    { k: 'hw', t: '✏️ 과제', kinds: ['required', 'optional'] },
    { k: 'gift', t: '🎁 기타', kinds: ['gift'] }
  ];
  var KIND_OPTIONS = [['book', '📚 수업(정규 교재)'], ['required', '★ 필수 과제'], ['optional', '☆ 선택 과제'], ['gift', '🎁 기타']];
  var THUMB_EXT = { pdf: 1, jpg: 1, jpeg: 1, png: 1 };

  function kindOf(f) { var k = f && f.kind; return k === 'book' || k === 'required' || k === 'optional' ? k : 'gift'; }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function okImg(u) {
    u = String(u || '');
    return /^data:image\/(jpeg|png|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(u) || /^https:\/\/[^\s"<>]+$/.test(u) || /^blob:/.test(u) ? u : '';
  }
  function extName(ext) { ext = String(ext || '').toLowerCase(); return ext === 'jpeg' ? 'JPG' : ext.toUpperCase(); }
  function sizeText(b) { b = Number(b) || 0; return b >= 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB'; }
  function hasFile(f) { return f && (f.file === true || (f.file == null && !!f.ext)); }
  /* 학생이 받을 수 있나 — 학생 화면 open · 코치룸 미리보기 pdf_open · 둘 다 없으면(237 전) 파일 있으면 받기 */
  function openOf(f) {
    if (!hasFile(f)) return false;
    if (f.open == null && f.pdf_open == null) return true;
    return f.open === true || f.pdf_open === true;
  }

  /* 묶음 — 이름 있는 자료만 · 묶음 안 순서는 꼬리표 순서(필수 → 선택) 다음 받은 순서 그대로 */
  function groups(files) {
    var named = (files || []).filter(function (f) { return f && String(f.name || '').trim(); });
    return GROUPS.map(function (g) {
      var list = [];
      g.kinds.forEach(function (k) { named.forEach(function (f) { if (kindOf(f) === k) list.push(f); }); });
      return { g: g, list: list };
    }).filter(function (x) { return x.list.length; });
  }

  /* 전화번호는 누르면 전화 · 공지 https 주소는 새 창 링크(인쇄본은 글자 그대로) */
  var PHONE = /(0\d{1,2})-(\d{3,4})-(\d{4})/g;
  function telify(t) { return esc(t).replace(PHONE, function (m, a, b, c) { return '<a href="tel:' + a + b + c + '">' + m + '</a>'; }); }
  function linkify(line) {
    return esc(line).replace(/https:\/\/[^\s<>"]+/g, function (u) {
      var tail = '', m = u.match(/[).,!?\]」』]+$/);
      if (m) { tail = m[0]; u = u.slice(0, -tail.length); }
      return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + '</a>' + tail;
    });
  }
  function brand() { return global.BRAND || {}; }
  /* 반 문의처 한 줄 — 비면 '' (부르는 쪽이 연구소 문구) */
  function contactLine(contact) {
    var c = String(contact || '').trim();
    return c ? '궁금한 점은 <b class="cf-ask">' + telify(c) + '</b> 로 물어봐 주세요' : '';
  }
  function contactText(contact) {
    var c = String(contact || '').trim(), B = brand();
    return c || ((B.contactName || '연구소') + (B.contactPhone ? ' ' + B.contactPhone : ''));
  }

  /* ---------- 학생 · 학부모 화면 ---------- */
  function itemHtml(f) {
    var k = kindOf(f), T = TAG[k], file = hasFile(f), ext = String(f.ext || '').toLowerCase(), open = openOf(f), xn = esc(extName(ext) || '파일');
    var canImg = !!f.cover || (file && THUMB_EXT[ext]);
    if (open) return openItemHtml(f, k, T, ext, xn, canImg);
    var cover = canImg
      ? '<button type="button" class="wn-cover wn-cover--none cf-cover' + (k === 'gift' ? ' wn-cover--gift' : '') + '" data-cf-big data-cf-id="' + esc(f.id) + '"' +
          (f.cover ? ' data-cf-cv="1"' : '') + (file && THUMB_EXT[ext] ? ' data-cf-thumb="1"' : '') + ' aria-label="' + esc(f.name + ' 표지 크게 보기') + '">' + T.p + '</button>'
      : '<span class="wn-cover wn-cover--none' + (k === 'gift' ? ' wn-cover--gift' : '') + '" aria-hidden="true">' + T.p + '</span>';
    var body = '<span class="wn-tag wn-tag--' + T.c + '">' + T.p + ' ' + T.t + '</span>' + (T.s ? '<small class="wn-tsub">' + T.s + '</small>' : '') +
      '<b class="wn-in">' + esc(f.name) + '</b>' +
      (String(f.descr || '').trim() ? '<p class="wn-id">' + esc(f.descr) + '</p>' : '') +
      (k !== 'gift' && String(f.pages || '').trim() ? '<p class="wn-ip num">' + esc(f.pages) + '</p>' : '');
    return '<li class="wn-it wn-it--' + T.c + ' cf-it cf-it--real">' + cover + '<div class="wn-ib cf-body">' + body + '</div>' +
      '<span class="cf-real">실물로만 배부</span></li>';
  }
  /* 받을 수 있는 파일 — 카드 전체가 받기([data-file]) · 표지 딱지 · 오른쪽 보라 버튼 · 용량은 설명 아래 */
  function openItemHtml(f, k, T, ext, xn, canImg) {
    var id = esc(f.id);
    var cover = '<span class="wn-cover wn-cover--none cf-cover' + (k === 'gift' ? ' wn-cover--gift' : '') + '" aria-hidden="true"' +
      (canImg ? ' data-cf-img data-cf-id="' + id + '"' + (f.cover ? ' data-cf-cv="1"' : '') + (THUMB_EXT[ext] ? ' data-cf-thumb="1"' : '') : '') + '>' + T.p +
      '<i class="cf-pdf">' + xn + '</i></span>';
    var body = '<span class="wn-tag wn-tag--' + T.c + '">' + T.p + ' ' + T.t + '</span>' + (T.s ? '<small class="wn-tsub">' + T.s + '</small>' : '') +
      '<b class="wn-in">' + esc(f.name) + '</b>' +
      (String(f.descr || '').trim() ? '<p class="wn-id">' + esc(f.descr) + '</p>' : '') +
      (k !== 'gift' && String(f.pages || '').trim() ? '<p class="wn-ip num">' + esc(f.pages) + '</p>' : '') +
      '<small class="cf-size num">' + xn + ' · ' + sizeText(f.bytes) + '</small>';
    return '<li class="wn-it wn-it--' + T.c + ' cf-it cf-it--open" data-file="' + id + '">' + cover +
      '<button type="button" class="wn-ib cf-body" data-file="' + id + '" aria-label="' + esc(f.name) + ' ' + xn + ' 받기">' + body + '</button>' +
      '<span class="cf-dl" aria-hidden="true">' + xn + ' 받기 ↓</span></li>';
  }
  function listHtml(files) {
    var G = groups(files);
    if (!G.length) return '';
    return '<div class="cf-list">' + G.map(function (x) {
      return '<div class="wn-sec wn-sec--' + x.g.k + ' cf-sec"><h3 class="wn-s">' + x.g.t + '</h3><ul class="wn-items">' + x.list.map(itemHtml).join('') + '</ul></div>';
    }).join('') + '</div>';
  }

  /* 표지 채우기 — fetch.covers(ids) → [{ id, cover }] · fetch.thumbs(ids) → { ok, urls: { id: 주소 } } (10분 서명 주소 · 9분 기억) */
  var CV = {}, TH = {};
  function put(b, src) {
    if (!b || !okImg(src) || b.querySelector('img')) return;
    var im = document.createElement('img');
    im.alt = ''; im.setAttribute('loading', 'lazy'); im.setAttribute('decoding', 'async');
    im.onerror = function () { im.remove(); };
    im.src = src;
    Array.prototype.slice.call(b.childNodes).forEach(function (n) { if (!(n.classList && n.classList.contains('cf-pdf'))) b.removeChild(n); });   /* 「PDF」 딱지는 남김 */
    b.insertBefore(im, b.firstChild);
    b.classList.remove('wn-cover--none');
  }
  function load(root, fetch) {
    if (!root || !root.querySelectorAll || !fetch) return;
    var bs = Array.prototype.filter.call(root.querySelectorAll('[data-cf-big], [data-cf-img]'), function (b) { return !b.dataset.cfDone; });
    if (!bs.length) return;
    var now = Date.now(), needCv = [], needTh = [];
    bs.forEach(function (b) {
      b.dataset.cfDone = '1';
      var id = b.dataset.cfId;
      if (b.dataset.cfCv) { if (CV[id]) put(b, CV[id]); else if (needCv.indexOf(id) < 0) needCv.push(id); }
      else if (b.dataset.cfThumb) { var t = TH[id]; if (t && now - t.at < 540000) put(b, t.url); else if (needTh.indexOf(id) < 0) needTh.push(id); }
    });
    function each(id, src) { bs.forEach(function (b) { if (b.dataset.cfId === id) put(b, src); }); }
    var k;
    if (needCv.length && fetch.covers) for (k = 0; k < needCv.length; k += 40) {
      Promise.resolve(fetch.covers(needCv.slice(k, k + 40))).then(function (list) {
        (Array.isArray(list) ? list : []).forEach(function (x) { if (x && x.id && okImg(x.cover)) { CV[x.id] = x.cover; each(x.id, x.cover); } });
      }).catch(function () {});
    }
    if (needTh.length && fetch.thumbs) for (k = 0; k < needTh.length; k += 60) {
      Promise.resolve(fetch.thumbs(needTh.slice(k, k + 60))).then(function (res) {
        var urls = (res && res.ok && res.urls) || {};
        Object.keys(urls).forEach(function (id) { TH[id] = { url: urls[id], at: Date.now() }; each(id, urls[id]); });
      }).catch(function () {});
    }
  }

  /* 표지 크게 — 가운데 · 바깥 · 닫기로 닫힘 (알림장과 같은 모양 .wn-big) */
  function big(src, name) {
    var o = document.createElement('div');
    o.className = 'wn-big'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', (name || '자료') + ' 표지');
    o.innerHTML = '<figure class="wn-big__f"><img src="' + esc(src) + '" alt="' + esc((name || '') + ' 표지') + '"><figcaption>' + esc(name || '') + '</figcaption></figure>' +
      '<button type="button" class="wn-big__x" aria-label="닫기">닫기 ✕</button>';
    o.addEventListener('click', function (e) { if (e.target === o || e.target.closest('.wn-big__x')) o.remove(); });
    document.body.appendChild(o);
    var x = o.querySelector('.wn-big__x'); if (x && x.focus) x.focus();
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest && e.target.closest('[data-cf-big]');
      var row0 = !b && e.target && e.target.closest && e.target.closest('.cf-it--real');   /* 실물 카드 — 어디를 눌러도 표지 크게만 */
      if (row0) b = row0.querySelector('[data-cf-big]');
      if (!b) return;
      var im = b.querySelector('img'), src = okImg(im && im.getAttribute('src'));
      if (!src) return;
      e.preventDefault();
      var row = b.closest('.cf-it'), nm = row && row.querySelector('.wn-in') ? row.querySelector('.wn-in').textContent : '';
      big(src, nm);
    });
  }

  /* ---------- 배부용 A4 인쇄본 ---------- */
  var NOTICE_ROWS = [['special', '📌 공지'], ['curriculum', '커리큘럼'], ['literature', '문학 수업'], ['reading', '독서 수업'], ['homework', '다음주까지 과제'], ['notes', '특이사항']];
  function noticeLines(n) {
    if (!n) return [];
    var out = [];
    NOTICE_ROWS.forEach(function (r) {
      var t = String(n[r[0]] || '').trim();
      if (t) out.push({ label: r[1], lines: t.split(/\r?\n/).filter(function (l) { return l.trim(); }) });
    });
    return out;
  }
  var A4_MAX = Math.round((297 - 20) * 96 / 25.4);   /* 위아래 10mm 를 뺀 높이 (px) */
  /* d = { cls, lesson: '12/26(토)', next: '1/2(토) 19:00', files: [{ kind, name, descr, pages, img }], notice, contact,
           qrUrl: 그 주 수업 영상(반 공용 · 없으면 QR 없음), pages: null | [{ name, url }] (학생별 · url 이 없으면 QR 자리만) } */
  function printDoc(d) {
    d = d || {};
    var B = brand(), G = groups(d.files), N = noticeLines(d.notice), per = Array.isArray(d.pages) && d.pages.length;
    var css =
      '@page{size:A4 portrait;margin:10mm 11mm}' +
      '*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}' +
      'body{font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;color:#1d1640;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-size:11.5px;line-height:1.45}' +
      '.pg{width:188mm;margin:0 auto;break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}' +
      '.ph{display:flex;align-items:center;gap:12px;padding:0 0 8px;border-bottom:3px solid #5A3FD0}' +
      '.ph img{height:34px;width:auto}.ph .k{font-size:11px;color:#5A3FD0;font-weight:800;letter-spacing:.06em;margin:0}' +
      '.ph h1{margin:0;font-size:23px;font-weight:900;letter-spacing:-.02em;color:#2A1E73}.ph .r{margin-left:auto;text-align:right}' +
      '.ph .c{font-size:15px;font-weight:900;margin:0}.ph .w{font-size:12.5px;margin:2px 0 0;font-weight:700;color:#4A34B8}' +
      '.who{margin:8px 0 0;padding:7px 12px;border:2px solid #2A1E73;border-radius:10px;font-size:16px;font-weight:900;display:flex;justify-content:space-between;align-items:center}' +
      '.who small{font-size:11px;font-weight:700;color:#4b4566}' +
      'h2{font-size:13px;margin:11px 0 6px;color:#2A1E73;display:flex;align-items:center;gap:6px}h2:before{content:"";width:6px;height:14px;border-radius:2px;background:#5A3FD0}' +
      '.its{display:grid;gap:7px;grid-template-columns:1fr}' +
      '.it{display:flex;gap:9px;padding:7px 9px;border-radius:10px;break-inside:avoid;align-items:flex-start;background:#fff}' +
      '.it--must{border:2.5px solid #2A1E73}.it--opt{border:2px dashed #5A3FD0}.it--book{border:4px double #1d1640}.it--gift{border:2px dotted #8E1F47;background:#FFF7FA}' +
      '.it .cv{width:58px;height:80px;object-fit:cover;border-radius:4px;border:1px solid #bbb;flex:none;display:grid;place-items:center;font-size:24px;color:#5A3FD0;background:#F3F0FD}' +
      '.tg{display:inline-block;font-size:10.5px;font-weight:900;padding:1px 7px;margin:0 4px 2px 0}' +
      '.tg--must{background:#2A1E73;color:#fff;border:2px solid #2A1E73;border-radius:4px}' +
      '.tg--opt{background:#fff;color:#2A1E73;border:2px dashed #2A1E73;border-radius:999px}' +
      '.tg--book{background:#fff;color:#1d1640;border:3px double #1d1640;border-radius:0}' +
      '.tg--gift{background:#fff;color:#8E1F47;border:2px dotted #8E1F47;border-radius:8px}' +
      '.it b{display:block;font-size:12.5px;word-break:keep-all;overflow-wrap:anywhere}.it p{margin:2px 0 0;font-size:10.5px;color:#4b4566}' +
      '.it .pp{font-weight:800;color:#2A1E73}.it .ts{font-size:10px;color:#6b6585;font-style:italic}' +
      '.bt{display:grid;grid-template-columns:1fr auto;gap:12px;margin-top:10px;align-items:start}' +
      '.nb{border:1px solid #CFC6F2;border-radius:10px;padding:8px 10px}.nb p{margin:0 0 3px;overflow-wrap:anywhere}.nb .lb{font-weight:900;color:#2A1E73;margin-top:4px}' +
      '.qr{text-align:center;font-size:10.5px;font-weight:800;color:#2A1E73;width:104px}.qr svg{display:block;margin:0 auto 3px;border:1px solid #CFC6F2;border-radius:6px}' +
      '.qr .ph0{width:96px;height:96px;margin:0 auto 3px;border:2px dashed #9A8FD0;border-radius:6px;display:grid;place-items:center;font-size:10px;color:#6b6585;padding:6px}' +
      '.ft{margin-top:8px;padding-top:6px;border-top:1px solid #DDD5FA;font-size:11px;color:#2A1E73;display:flex;justify-content:space-between;gap:10px}.ft b{font-weight:900}' +
      /* 한 장에 맞추기 단계 — f1 표지 작게 · f2 설명 한 줄 · f3 두 줄 배치 */
      'html.f1 .it .cv{width:36px;height:50px;font-size:16px}html.f1 .its{gap:5px}html.f1 .it{padding:5px 8px}' +
      /* f2 — 설명 한 줄 · 꼬리표 · 이름 · 쪽수를 한 줄에 (글자 높이가 칸 높이를 정하므로) */
      'html.f2 .it p.ds{display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}html.f2 .it .ts{display:none}' +
      'html.f2 .it b{display:inline;font-size:12px}html.f2 .it p.pp{display:inline;margin:0 0 0 6px}html.f2 .it .tg{margin-bottom:0}html.f2 h2{margin:8px 0 5px}' +
      'html.f3 .its{grid-template-columns:1fr 1fr}' +
      '@media screen{body{background:#ECE9F6;padding:16px 0}.pg{background:#fff;padding:10mm 11mm;width:210mm;min-height:297mm;margin:0 auto 16px;box-shadow:0 4px 20px rgba(40,20,120,.18)}}';

    function groupHtml() {
      return G.map(function (x) {
        return '<h2>' + x.g.t + '</h2><div class="its">' + x.list.map(function (f) {
          var k = kindOf(f), T = TAG[k], img = okImg(f.img);
          return '<div class="it it--' + T.c + '" data-nm="' + esc(f.name) + '">' + (img ? '<img class="cv" src="' + esc(img) + '" alt="">' : '<span class="cv">' + T.p + '</span>') +
            '<div><span class="tg tg--' + T.c + '">' + T.p + ' ' + T.t + '</span>' + (T.s ? '<span class="ts">' + T.s + '</span>' : '') +
            '<b>' + esc(f.name) + '</b>' +
            (String(f.descr || '').trim() ? '<p class="ds">' + esc(f.descr) + '</p>' : '') +
            (k !== 'gift' && String(f.pages || '').trim() ? '<p class="pp">' + esc(f.pages) + '</p>' : '') + '</div></div>';
        }).join('') + '</div>';
      }).join('');
    }
    var mid = groupHtml();
    var notice = N.length ? N.map(function (r) { return '<p class="lb">' + esc(r.label) + '</p>' + r.lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join(''); }).join('') : '';
    function qrHtml(url, label) {
      if (url === null) return '<div class="qr"><div class="ph0">QR 은 인쇄할 때 넣어요</div>' + esc(label) + '</div>';
      if (!url || !global.MiniQR) return '';
      return '<div class="qr">' + global.MiniQR.svg(url, 96, label) + esc(label) + '</div>';
    }
    function page(p) {
      var qr = per ? qrHtml(p.url || null, '내 러닝노트') : qrHtml(d.qrUrl || '', '수업 영상 보기');
      return '<section class="pg"><div class="pi">' +
        '<header class="ph">' + (B.logoUrl ? '<img src="' + esc(B.logoUrl) + '" alt="" onerror="this.remove()">' : '') +
          '<div><p class="k">' + esc((B.brandName || '마라톤국어') + (B.tagline ? ' · ' + B.tagline : '')) + '</p><h1>이번 수업 배부 자료</h1></div>' +
          '<div class="r"><p class="c">' + esc(d.cls || '') + '</p>' +
            (d.lesson ? '<p class="w">수업 ' + esc(d.lesson) + '</p>' : '') +
            (d.next ? '<p class="w">다음 수업 ' + esc(d.next) + '</p>' : '') + '</div></header>' +
        (per ? '<div class="who"><span>' + esc(p.name || '') + ' 학생</span><small>QR 로 내 러닝노트에 들어가요</small></div>' : '') +
        mid +
        ((notice || qr) ? '<div class="bt">' + (notice ? '<div class="nb">' + notice + '</div>' : '<div></div>') + qr + '</div>' : '') +
        '<footer class="ft"><span>' + esc(B.brandName || '마라톤국어') + (B.mottoShort ? ' · ' + esc(B.mottoShort) : '') + '</span><span>문의 <b>' + esc(contactText(d.contact)) + '</b></span></footer>' +
      '</div></section>';
    }
    var body = per ? d.pages.map(page).join('') : page({});
    /* A4 한 장 — 단계마다 재어 보고 넘으면 다음 단계 · 마지막엔 전체 줄이기 + data-over (코치룸이 「한 장을 넘습니다」) */
    var fit = '<script>(function(){var MAX=' + A4_MAX + ',L=["","f1","f1 f2","f1 f2 f3"];' +
      'function H(){var m=0,P=document.querySelectorAll(".pi");for(var i=0;i<P.length;i++)m=Math.max(m,P[i].scrollHeight);return m;}' +
      'function f(){var R=document.documentElement,P=document.querySelectorAll(".pi"),i,lv=0,z=1;for(i=0;i<P.length;i++)P[i].style.zoom="";' +
      /* 줄이면 좋은 자료 — 줄이기 전(설명 전체) 높이로 가장 긴 셋 */
      'R.className="";var it=P.length?Array.prototype.slice.call(P[0].querySelectorAll(".it")):[];' +
      'var tall=JSON.stringify(it.map(function(e){return{n:e.getAttribute("data-nm"),h:e.offsetHeight};}).sort(function(a,b){return b.h-a.h;}).slice(0,3).map(function(x){return x.n;}));' +
      'for(lv=0;lv<L.length;lv++){R.className=L[lv];if(H()<=MAX)break;}var over=lv>=L.length;if(over){lv=L.length-1;R.className=L[lv];z=Math.max(.5,Math.floor(MAX/H()*100)/100);for(i=0;i<P.length;i++)P[i].style.zoom=String(z);}' +
      'R.setAttribute("data-fit",String(lv));R.setAttribute("data-over",over?"1":"0");R.setAttribute("data-zoom",String(z));R.setAttribute("data-tall",tall);}' +
      'if(document.readyState==="complete")f();else window.addEventListener("load",f);window.addEventListener("beforeprint",f);window.__hoFit=f;})();<\/script>';
    return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + esc('배부 자료 · ' + (d.cls || '') + (d.lesson ? ' · ' + d.lesson : '')) + '</title><style>' + css + '</style></head><body>' + body + fit + '</body></html>';
  }

  global.Handout = {
    TAG: TAG, GROUPS: GROUPS, KIND_OPTIONS: KIND_OPTIONS, kindOf: kindOf, groups: groups,
    listHtml: listHtml, load: load, contactLine: contactLine, contactText: contactText, telify: telify, linkify: linkify,
    printDoc: printDoc, A4_MAX: A4_MAX
  };
})(typeof window !== 'undefined' ? window : globalThis);
