/* ============================================================
   photos.js — 러닝노트(/me/) 「내 필기」 (예전 「필기 노트」 · 20261029i)

   학생이 수업 시간에 직접 쓴 필기를 사진으로 모아 두는 곳이다 (선생님 자료가 아니다).
   · 올리기: 휴대폰 카메라로 찍거나 앨범에서 여러 장 고르기.
     올리기 전에 이 화면에서 긴 변 1600px · JPEG · 장당 0.3MB 안팎으로 줄이고,
     목록에 쓸 작은 그림(긴 변 480px 안팎)도 같이 만들어 보낸다 (note-photo 함수가 「…_s.jpg」로 둔다).
     수업 날짜 처음 값 = 그 학생 반의 가장 최근 수업일(오늘 포함 · 20261229m · migration-258) — 서버(photo_list 의 lesson)가
       반 수업일 규칙 한 곳(_cls_lesson_days: 수업 요일 · 첫 수업 · 종강일 · 휴강 · 바꾼 날)으로 정해 준다.
       토요일 수업을 일요일에 · 월요일 수업을 화요일에 · 자정 넘어 올려도 그 수업일로 저장된다.
       수업이 없는 날을 고르면 「이 날은 수업이 없어요」 + 가장 가까운 수업일로 바꾸기 단추(올리기도 막음 · 서버도 한 번 더 막음).
       수업 요일이 없는 반(온라인 반 등)은 예전처럼 처음 값 오늘 · 지난 날짜 아무 날.
   · 제출 완료 표시 (20270102c) — 확인 버튼 없이 올리는 순간 제출 · 올리기 전에 「어느 수업 필기로 들어가는지」 크게(#phDest)
     처음 값 = 보고 있던 수업 날짜(레포트 「내 필기에서 전체 보기」 · opts.focus) · 없으면 가장 최근 수업일
     오늘 수업 시작 시각(lesson.start) 전이면 「보강 · 복습 필기」(바로 앞 수업에 붙음 · 서버 _np_pre 와 같은 판단 · 저장 뒤 표시는 서버 값)
     올리면 큰 완료 상자(#phDone) 「✓ m/d(요일) 수업 필기 제출 완료 · N장」 — 다시 들어와도 그 수업에 올린 장수로 보이고 지워서 0장이면 사라짐
   · 보기: 날짜별 앨범. 학생 본인은 언제든 지울 수 있다(파일까지). 학부모 링크는 보기만.
   · 보강 · 복습 필기 (20270102b · migration-268) — 그날 수업 시작 시각 전에 올린 사진은 그날 수업 필기가 아니다
     (규칙은 서버 _np_pre 한 곳 · photo_list 가 pre_class · review_of 를 준다) → 바로 앞 수업일(review_of)에 「보강 · 복습 필기」로 따로 보임
     · 그날 필기 장수 · 「오늘 올려 주세요」 · 필기 알림에는 안 셈 · 사진은 지우거나 옮기지 않는다
   · 레포트: 그 수업일에 올라온 필기를 「오늘 수업 필기」 칸으로 (lessonCard — 첫 장 크게 · 나머지 2열 · 4장 넘으면 펼치기)
   · 크게 보기: 화면 가득 · 손가락으로 넘기기 · 두 손가락으로 확대 · 두 번 눌러 확대 (gallery).
     목록에는 작은 그림, 크게 볼 때 원본을 불러온다.

   서버는 Edge Function(note-photo) 하나만 부른다. 개인 링크 코드로 그 학생인지 확인하고,
   사진 주소는 10분만 유효한 서명 주소다. 보관함 경로 · 다른 학생 사진은 오지 않는다.
   ============================================================ */

(function (global) {
  'use strict';

  var CFG = global.CONFIG;
  var MAX_SIDE = 1600;
  var TARGET = 300 * 1024;          /* 목표 0.3MB */
  var HARD = 590 * 1024;            /* 서버 상한 600KB 아래 */
  var THUMB = { maxSide: 480, target: 40 * 1024 };    /* 목록에 쓸 작은 그림 */
  var SHOW = 4;                     /* 레포트 칸 — 처음에 보이는 장수 (첫 장 크게 + 3장) */

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function endpoint() { return CFG.supabase.url + '/functions/v1/' + (CFG.photoFunction || 'note-photo'); }
  function today() { return global.DDay ? DDay.today() : new Date().toISOString().slice(0, 10); }
  function dayLabel(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? (+m[2]) + '월 ' + (+m[3]) + '일' : '';
  }
  /* 「10/22(목)」 */
  function mdDow(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    return (+m[2]) + '/' + (+m[3]) + '(' + ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] + ')';
  }
  function addDays(iso, n) {
    var d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  /* 이번 주 월요일 ~ 일요일 (한국 날짜) */
  function thisWeek() {
    var t = today();
    var dow = new Date(t + 'T00:00:00Z').getUTCDay();
    var mon = addDays(t, -((dow + 6) % 7));
    return { from: mon, to: addDays(mon, 6) };
  }

  function call(body) {
    if (global.HUB_PREVIEW) return global.HUB_PREVIEW.photo(body);
    return fetch(endpoint(), {
      method: 'POST',
      headers: { 'apikey': CFG.supabase.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().catch(function () { return { ok: false, reason: 'http' + r.status }; }); });
  }

  function list(code, from, to) { return call({ action: 'list', code: code, from: from || null, to: to || null }); }

  /* ---------- 사진 줄이기 ---------- */

  function loadBitmap(file) {
    if (global.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return loadImg(file); });
    }
    return loadImg(file);
  }
  function loadImg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve(img); setTimeout(function () { URL.revokeObjectURL(url); }, 1000); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('사진을 열 수 없습니다.')); };
      img.src = url;
    });
  }
  function toBlob(canvas, q) {
    return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', q); });
  }

  /* 긴 변 1600px, JPEG, 0.3MB 가 될 때까지 화질을 낮추고 그래도 크면 크기를 줄인다.
     opts 로 바꿀 수 있다 — 복습테스트 시험지는 { maxSide: 1280, target: 150KB } (review-card.js) · 작은 그림은 THUMB */
  function shrink(file, opts) {
    opts = opts || {};
    var MAXS = opts.maxSide || MAX_SIDE, TGT = opts.target || TARGET;
    return loadBitmap(file).then(function (img) {
      var w0 = img.width, h0 = img.height;
      if (!w0 || !h0) throw new Error('사진을 열 수 없습니다.');
      var side = Math.min(MAXS, Math.max(w0, h0));
      function attempt(maxSide, q) {
        var scale = Math.min(1, maxSide / Math.max(w0, h0));
        var w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        return toBlob(c, q).then(function (b) {
          if (!b) throw new Error('사진을 줄이지 못했습니다.');
          if (b.size <= TGT || (q <= 0.5 && b.size <= HARD)) return { blob: b, width: w, height: h };
          if (q > 0.5) return attempt(maxSide, Math.round((q - 0.08) * 100) / 100);
          if (maxSide > 700) return attempt(Math.round(maxSide * 0.82), 0.72);
          if (b.size <= HARD) return { blob: b, width: w, height: h };
          throw new Error('사진이 너무 큽니다.');
        });
      }
      return attempt(side, 0.82);
    });
  }

  function uploadOne(code, lessonDate, file) {
    if (global.HUB_PREVIEW) return Promise.resolve({ ok: false, message: global.HUB_PREVIEW.blockMsg });
    return global.Photos.shrink(file).then(function (s) {
      /* 작은 그림 — 못 만들어도 원본은 올린다 */
      return global.Photos.shrink(file, THUMB).then(function (t) { return { s: s, t: t }; }, function () { return { s: s, t: null }; });
    }).then(function (x) {
      var fd = new FormData();
      fd.append('code', code);
      fd.append('lesson_date', lessonDate);
      fd.append('width', String(x.s.width));
      fd.append('height', String(x.s.height));
      fd.append('file', x.s.blob, 'note.jpg');
      if (x.t && x.t.blob && x.t.blob.size <= 120 * 1024) fd.append('thumb', x.t.blob, 'note_s.jpg');
      return fetch(endpoint(), { method: 'POST', headers: { 'apikey': CFG.supabase.key }, body: fd })
        .then(function (r) { return r.json().catch(function () { return { ok: false, message: '올리지 못했습니다.' }; }); });
    });
  }

  /* ============================================================
     크게 보기 — 화면 가득 · 손가락으로 넘기기 · 두 손가락 확대 · 두 번 눌러 확대
     items [{ url(원본), thumb(작은 그림) }] — 작은 그림을 먼저 띄우고 원본이 오면 바꾼다.
     .ph-light 이름은 그대로 (hub.js 가 뒤로가기 = 닫기로 쓴다)
     ============================================================ */
  var GAL = { n: 0, sets: {} };
  function register(items) { var id = 'g' + (++GAL.n); GAL.sets[id] = items; return id; }

  function gallery(items, start) {
    items = (items || []).filter(function (p) { return p && (p.url || p.thumb); });
    if (!items.length) return;
    var i = Math.max(0, Math.min(items.length - 1, start || 0));
    /* 맨 앞 층 (20261111b) — 코치룸 창 안에서 열어도 그 위에 (Layer · <dialog>) */
    var box = Layer.make('ph-light ph-gal', '', '필기 크게 보기');
    box.innerHTML =
      '<div class="ph-gal__stage"><img class="ph-gal__img" alt="필기 사진" draggable="false"></div>' +
      (items.length > 1
        ? '<button type="button" class="ph-gal__nav ph-gal__prev" aria-label="이전 사진">‹</button>' +
          '<button type="button" class="ph-gal__nav ph-gal__next" aria-label="다음 사진">›</button>' +
          '<div class="ph-gal__count num" aria-live="polite"></div>'
        : '') +
      '<button type="button" class="ph-light__close" aria-label="닫기">×</button>';
    var img = box.querySelector('.ph-gal__img');
    var z = { s: 1, x: 0, y: 0 };
    function apply() { img.style.transform = 'translate(' + z.x + 'px,' + z.y + 'px) scale(' + z.s + ')'; }
    function reset() { z.s = 1; z.x = 0; z.y = 0; apply(); }
    function show(k) {
      i = (k + items.length) % items.length;
      var p = items[i];
      reset();
      img.src = p.thumb || p.url;
      if (p.url && p.url !== p.thumb) {
        var full = new Image();
        full.onload = function () { if (items[i] === p) img.src = p.url; };
        full.src = p.url;
      }
      var c = box.querySelector('.ph-gal__count');
      if (c) c.textContent = (i + 1) + ' / ' + items.length;
    }
    function close() { Layer.hide(box); }
    function onKey(e) {
      if (!document.body.contains(box)) { document.removeEventListener('keydown', onKey); return; }
      if (!Layer.isTop(box)) return;                                   /* Esc 는 Layer 가 맨 앞 창만 */
      if (e.key === 'ArrowRight' && items.length > 1) show(i + 1);
      else if (e.key === 'ArrowLeft' && items.length > 1) show(i - 1);
    }
    box.addEventListener('click', function (e) {
      if (e.target.closest('.ph-gal__next')) { show(i + 1); return; }
      if (e.target.closest('.ph-gal__prev')) { show(i - 1); return; }
      if (e.target.closest('.ph-light__close')) { close(); return; }
      if (e.target === img) return;
      close();
    });
    /* 두 번 눌러(두 번 클릭) 확대 · 원래대로 */
    var lastTap = 0;
    function toggleZoom() { if (z.s > 1) reset(); else { z.s = 2.2; apply(); } }
    img.addEventListener('dblclick', function (e) { e.preventDefault(); toggleZoom(); });
    /* 손가락 — 한 손가락: 확대 안 했으면 넘기기, 확대했으면 옮기기 · 두 손가락: 확대 */
    var t0 = null;
    function dist(t) { var a = t[0], b = t[1]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }
    box.addEventListener('touchstart', function (e) {
      var t = e.touches || [];
      if (t.length === 2) t0 = { pinch: dist(t), s: z.s };
      else if (t.length === 1) {
        t0 = { x: t[0].clientX, y: t[0].clientY, ox: z.x, oy: z.y, at: Date.now() };
        if (e.target === img && Date.now() - lastTap < 300) { toggleZoom(); t0 = null; lastTap = 0; return; }
        if (e.target === img) lastTap = Date.now();
      }
    }, { passive: true });
    box.addEventListener('touchmove', function (e) {
      if (!t0) return;
      var t = e.touches || [];
      if (t.length === 2 && t0.pinch) {
        z.s = Math.max(1, Math.min(4, t0.s * dist(t) / t0.pinch));
        if (z.s === 1) { z.x = 0; z.y = 0; }
        apply(); e.preventDefault();
      } else if (t.length === 1 && t0.x != null && z.s > 1) {
        z.x = t0.ox + (t[0].clientX - t0.x); z.y = t0.oy + (t[0].clientY - t0.y);
        apply(); e.preventDefault();
      }
    }, { passive: false });
    box.addEventListener('touchend', function (e) {
      if (!t0) return;
      if (t0.x != null && z.s === 1 && items.length > 1 && e.changedTouches && e.changedTouches.length) {
        var dx = e.changedTouches[0].clientX - t0.x, dy = e.changedTouches[0].clientY - t0.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) show(dx < 0 ? i + 1 : i - 1);
      }
      if (!(e.touches && e.touches.length)) t0 = null;
    });
    document.addEventListener('keydown', onKey);
    Layer.show(box, { full: true, remove: true, onClose: function () { document.removeEventListener('keydown', onKey); } });
    show(i);
  }

  /* 예전 이름 — 한 장만 크게 */
  function lightbox(url) { gallery([{ url: url, thumb: url }], 0); }

  /* 목록 그림을 누르면 크게 (그 묶음 안에서 넘긴다) */
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-gal]');
    if (!t) return;
    var set = GAL.sets[t.getAttribute('data-gal')];
    if (set) gallery(set, +t.getAttribute('data-i') || 0);
  });

  /* 268 — 보강 · 복습 필기는 붙인 수업 날짜(review_of · 없으면 올린 수업 날짜)로 · 수업 필기와 따로 묶음 */
  function isReview(p) { return !!(p && p.pre_class); }
  function dayOf(p) { return isReview(p) ? String(p.review_of || p.lesson_date) : p.lesson_date; }
  function groupByDate(photos) {
    var groups = [], idx = {};
    photos.forEach(function (p) {
      var rv = isReview(p), d = dayOf(p), k = (rv ? 'r' : 'l') + d;
      if (!(k in idx)) { idx[k] = groups.length; groups.push({ date: d, review: rv, items: [] }); }
      groups[idx[k]].items.push(p);
    });
    return groups.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.review ? 1 : 0) - (b.review ? 1 : 0); });
  }

  function imgTag(p, alt, cls) {
    var wh = p.width && p.height ? ' width="' + (+p.width) + '" height="' + (+p.height) + '"' : '';
    return '<img class="' + (cls || '') + '" loading="lazy" decoding="async" alt="' + esc(alt) + '" src="' + esc(p.thumb || p.url) + '"' + wh + '>';
  }

  function gridHtml(items, canDelete) {
    var g = register(items);
    return '<div class="ph-grid">' + items.map(function (p, i) {
      return '<div class="ph-cell"><button type="button" class="ph-thumb" data-gal="' + g + '" data-i="' + i + '">' + imgTag(p, '필기 사진 ' + (i + 1)) + '</button>' +
             (canDelete ? '<button type="button" class="ph-del" data-del="' + esc(p.id) + '">지우기</button>' : '') + '</div>';
    }).join('') + '</div>';
  }

  function dayCard(g, canDelete) {
    if (g.review) return '<div class="card ph-day ph-day--rv" data-ph-rv="' + esc(g.date) + '"><h2 class="card-title">' + esc(mdDow(g.date)) + ' 보강 · 복습 필기' +
           '<span class="card-note">' + g.items.length + '장</span></h2><p class="ph-rv-note">수업 시작 전에 올린 필기예요 · 앞 수업에 붙였어요</p>' + gridHtml(g.items, canDelete) + '</div>';
    return '<div class="card ph-day" id="ph-day-' + esc(g.date) + '" data-ph-day="' + esc(g.date) + '"><h2 class="card-title">' + esc(mdDow(g.date)) + ' 수업 필기' +
           '<span class="card-note">' + g.items.length + '장</span></h2>' + gridHtml(g.items, canDelete) + '</div>';
  }

  /* 「내 필기에서 전체 보기」로 들어오면 그 날짜 칸으로 */
  function focusDay(host, date) {
    if (!date) return;
    var el = host.querySelector('[data-ph-day="' + date + '"]');
    if (!el) return;
    el.classList.add('is-focus');
    if (el.scrollIntoView) el.scrollIntoView({ block: 'start' });
    setTimeout(function () { el.classList.remove('is-focus'); }, 2400);
  }

  /* ============================================================
     레포트 「오늘 수업 필기」 — 그 수업일에 올라온 그 학생 필기 (없으면 칸을 숨긴다)
       첫 장은 화면 너비에 가깝게 크게, 나머지는 큼직한 2열. 4장이 넘으면 「+n장 더 보기」.
       맨 아래 「내 필기에서 전체 보기 ›」 → 「내 필기」 탭의 그 날짜 (hub.js 가 data-photo-go 를 받는다)
     ============================================================ */
  function lessonCardHtml(photos, date, reviews) {
    var items = photos.slice(), rvs = (reviews || []).slice();
    if (!items.length && rvs.length) {             /* 그 수업 필기는 없고 보강 · 복습 필기만 */
      return '<div class="card ph-lesson"><h2 class="card-title">📝 보강 · 복습 필기<span class="card-note num">' + esc(mdDow(date)) + ' · ' + rvs.length + '장</span></h2>' +
        '<p class="ph-rv-note">수업 시작 전에 올린 필기예요</p>' + gridHtml(rvs, false) + '</div>';
    }
    if (!items.length) return '';
    var g = register(items);
    var rest = items.slice(1);
    var hidden = Math.max(0, items.length - SHOW);
    return '<div class="card ph-lesson">' +
      '<h2 class="card-title">📝 오늘 수업 필기<span class="card-note num">' + esc(mdDow(date)) + ' · 필기 ' + items.length + '장</span></h2>' +
      '<button type="button" class="ph-paper ph-paper--big" data-gal="' + g + '" data-i="0" aria-label="' + esc(mdDow(date)) + ' 필기 1 크게 보기">' + imgTag(items[0], mdDow(date) + ' 수업 필기 1') + '</button>' +
      (rest.length ? '<div class="ph-two">' + rest.map(function (p, k) {
        var i = k + 1;
        return '<button type="button" class="ph-paper' + (i >= SHOW ? ' is-more' : '') + '"' + (i >= SHOW ? ' hidden' : '') +
               ' data-gal="' + g + '" data-i="' + i + '" aria-label="' + esc(mdDow(date)) + ' 필기 ' + (i + 1) + ' 크게 보기">' + imgTag(p, mdDow(date) + ' 수업 필기 ' + (i + 1)) + '</button>';
      }).join('') + '</div>' : '') +
      (hidden ? '<button type="button" class="ph-more" data-ph-more>+' + hidden + '장 더 보기</button>' : '') +
      (rvs.length ? '<h3 class="ph-rv-h">보강 · 복습 필기 <span class="num">' + rvs.length + '장</span></h3><p class="ph-rv-note">수업 시작 전에 올린 필기예요</p>' + gridHtml(rvs, false) : '') +
      '<button type="button" class="ph-all" data-photo-go="' + esc(date) + '">내 필기에서 전체 보기 ›</button>' +
    '</div>';
  }
  function lessonCard(host, code, date) {
    if (!host || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) { if (host) host.innerHTML = ''; return Promise.resolve(0); }
    return list(code, date, date).then(function (res) {
      var all = res && res.ok ? (res.photos || []) : [];
      var ps = all.filter(function (p) { return !isReview(p) && p.lesson_date === date; });
      var rv = all.filter(function (p) { return isReview(p) && dayOf(p) === date; });
      host.innerHTML = lessonCardHtml(ps, date, rv);
      return ps.length;
    }).catch(function () { host.innerHTML = ''; return 0; });
  }
  document.addEventListener('click', function (e) {
    var m = e.target.closest && e.target.closest('[data-ph-more]');
    if (!m) return;
    var card = m.closest('.ph-lesson');
    Array.prototype.forEach.call(card.querySelectorAll('.ph-paper.is-more'), function (b) { b.hidden = false; });
    m.remove();
  });

  /* ---------- 예전 묶음 카드 (주 단위) — 다른 화면이 부르면 그대로 ---------- */

  function weekCard(host, code, from, to) {
    if (!host) return Promise.resolve();
    return list(code, from, to).then(function (res) {
      if (!res || !res.ok || !(res.photos || []).length) { host.innerHTML = ''; return; }
      host.innerHTML = groupByDate(res.photos).map(function (g) {
        return '<div class="card ph-card"><h2 class="card-title">📝 ' + esc(mdDow(g.date)) + (g.review ? ' 보강 · 복습 필기' : ' 수업 필기') +
               '<span class="card-note">' + g.items.length + '장</span></h2>' + gridHtml(g.items, false) + '</div>';
      }).join('');
    }).catch(function () { host.innerHTML = ''; });
  }

  /* ============================================================
     「내 필기」 탭 — 수업 시간에 쓴 내 필기
       opts.readOnly — 학부모 링크: 보기만 (올리기 · 지우기 없음) · opts.focus — 처음에 보여 줄 날짜
     ============================================================ */
  var TAB_HEAD = '<h2 class="ph-title">수업 시간에 쓴 내 필기</h2>';
  var EMPTY = '아직 올라온 필기가 없습니다';
  var NONE = '아직 올린 필기가 없어요';

  function renderTab(host, code, opts) {
    opts = opts || {};
    if (opts.readOnly) return renderView(host, code, opts);
    host.innerHTML = TAB_HEAD +
      '<div class="card ph-up">' +
        /* 20261217e (팀 피드백) — 제목 「수업 필기 올리기」 · 노란 안내 상자 대신 버튼 위 회색 한 줄 · 버튼 이모지 없음 */
        '<h2 class="card-title">수업 필기 올리기<span class="card-note" id="phToday"></span></h2>' +
        '<p class="ph-stat" id="phStat">불러오는 중…</p>' +
        '<div class="ph-done" id="phDone" role="status" hidden></div>' +
        '<label class="ph-date">수업 날짜 <input type="date" id="phDate" value="' + today() + '" max="' + today() + '" data-auto="1"></label>' +
        '<p class="ph-dest" id="phDest" aria-live="polite"></p>' +
        '<p class="ph-nolesson" id="phNo" role="status" hidden></p>' +
        '<p class="ph-guide ph-guide--line">필기만 찍어 주세요 · 얼굴 X</p>' +
        '<div class="ph-buttons">' +
          '<label class="hub-btn ph-btn">카메라로 찍기<input type="file" accept="image/*" capture="environment" id="phCam" hidden></label>' +
          '<label class="hub-btn ph-btn ph-btn--ghost">앨범에서 고르기<input type="file" accept="image/*" multiple id="phPick" hidden></label>' +
        '</div>' +
        '<p class="ph-msg" id="phMsg" role="status"></p>' +
      '</div>' +
      '<div id="phAlbum"></div>';

    var focus = opts.focus || '';
    var view = /^\d{4}-\d{2}-\d{2}$/.test(focus) && focus <= today() ? focus : '';   /* 보고 있던 수업 날짜 — 날짜 칸 처음 값 */
    var PH = null;            /* 마지막으로 받은 내 필기 목록(완료 표시 · 장수) */
    var LES = null;           /* 서버가 준 반 수업일 { sched, last, days } — 없으면(온라인 반 · 불러오기 전) 예전 그대로 */
    /* 수업일이 아니면 가장 가까운 수업일(서버가 준 목록 안 · 같으면 앞날) · 수업일이면 '' */
    function lessonDays() { return LES && LES.sched && Array.isArray(LES.days) ? LES.days.map(function (x) { return String(x).slice(0, 10); }) : null; }
    function nearOf(date) {
      var ds = lessonDays();
      if (!ds || !ds.length || !date || ds.indexOf(date) !== -1) return '';
      var oldest = ds[ds.length - 1];
      if (date < oldest && date < addDays(today(), -120)) return '';            /* 목록보다 오래된 날 — 서버가 판단 */
      var t = Date.parse(date + 'T00:00:00Z'), best = '', bd = 1e15;
      ds.forEach(function (x) { var dd = Math.abs(Date.parse(x + 'T00:00:00Z') - t); if (dd < bd || (dd === bd && x < best)) { bd = dd; best = x; } });
      return best;
    }
    function noLesson(date, near) {
      var p = $('#phNo', host);
      if (!date || !near) { p.hidden = true; p.innerHTML = ''; return false; }
      p.hidden = false;
      p.innerHTML = '이 날은 수업이 없어요 · 가장 가까운 수업일은 <b>' + esc(mdDow(near)) + '</b>' +
        ' <button type="button" class="btn-ghost ph-use" data-ph-use="' + esc(near) + '">' + esc(mdDow(near)) + '로 바꾸기</button>';
      return true;
    }
    function checkDate() { var v = $('#phDate', host).value; var r = noLesson(v, nearOf(v)); paint(); return r; }
    /* 어느 수업 필기로 들어가는지 — 오늘 · 수업 시작 전이면 보강 · 복습 필기(바로 앞 수업일에 붙음) */
    function nowHM() { return new Date(Date.now() + 9 * 3600000).toISOString().slice(11, 16); }
    function destOf() {
      var date = $('#phDate', host).value || today();
      var st = LES && /^\d{2}:\d{2}$/.test(String(LES.start || '')) ? String(LES.start) : '';
      if (!st || date !== today() || nowHM() >= st) return { date: date, review: false, to: date, start: st };
      var ds = lessonDays() || [], to = ds.filter(function (x) { return x < date; }).sort().reverse()[0] || date;
      return { date: date, review: true, to: to, start: st };
    }
    function countOf(d) {
      return (PH || []).filter(function (p) { return d.review ? isReview(p) && dayOf(p) === d.to : !isReview(p) && p.lesson_date === d.to; }).length;
    }
    function paint() {
      var d = destOf(), el = $('#phDest', host), box = $('#phDone', host);
      if (!el || !box) return;
      el.innerHTML = d.review
        ? '지금 올리면 <b>' + esc(d.to !== d.date ? mdDow(d.to) + ' 수업에 붙는 보강 · 복습 필기' : '보강 · 복습 필기') + '</b>로 들어가요' +
          '<small>오늘 수업 시작(' + esc(d.start) + ') 전이라 오늘 수업 필기로는 세지 않아요 · 오늘 수업 필기는 수업이 시작된 뒤에 올려 주세요</small>'
        : '지금 올리면 <b>' + esc(mdDow(d.to)) + ' 수업 필기</b>로 들어가요<small>다른 수업이면 위에서 날짜를 바꿔 주세요</small>';
      var n = PH ? countOf(d) : 0;
      box.hidden = !n;
      box.innerHTML = n ? '<b class="ph-done__t">✓ ' + esc(mdDow(d.to)) + (d.review ? ' 보강 · 복습 필기' : ' 수업 필기') + ' 제출 완료 · <span class="num">' + n + '</span>장</b>' +
        '<span class="ph-done__s">더 할 일은 없어요. 빠진 장이 있으면 추가로 올리면 돼요.</span>' : '';
    }
    /* 20261217e (팀 피드백) — 올린 필기가 없으면 「아직 올린 필기가 없어요」(오류처럼 보이지 않게) · 진짜 불러오기 실패(연결 · 서버 응답 없음)일 때만 「다시 시도」 */
    function failed() { $('#phStat', host).hidden = false; $('#phStat', host).innerHTML = '불러오지 못했어요 <button type="button" class="btn-ghost ph-retry" data-ph-retry>다시 시도</button>'; $('#phAlbum', host).innerHTML = ''; }
    function refresh() {
      return list(code).then(function (res) {
        if (!res || /^http/.test(String(res.reason || ''))) { failed(); return; }      /* 연결 · 서버 응답 실패만 */
        if (!res.ok) {
          $('#phStat', host).textContent = res.reason === 'closed' ? '더 이상 쓸 수 없는 링크입니다.' : '';   /* 20261228i — 없으면 「아직 올린 필기가 없어요」 줄 없이 버튼만 */
          $('#phStat', host).hidden = res.reason !== 'closed';
          $('#phAlbum', host).innerHTML = '';
          return;
        }
        $('#phStat', host).textContent = res.total ? '지금까지 ' + res.total + '장 · ' + res.days + '회 수업' : '';
        $('#phStat', host).hidden = !res.total;
        $('#phToday', host).textContent = '오늘 ' + (res.today_count || 0) + ' / ' + (res.limit || 10) + '장';
        LES = res.lesson || null;
        PH = res.photos || [];
        var di = $('#phDate', host);
        /* 처음 값 — 보고 있던 수업 날짜(수업일일 때) · 아니면 가장 최근 수업일 (20270102c) */
        if (di.dataset.auto === '1') {
          var ds0 = lessonDays();
          if (view && (!ds0 || ds0.indexOf(view) !== -1)) di.value = view;
          else if (LES && LES.sched && LES.last) di.value = String(LES.last).slice(0, 10);
        }
        if (lessonDays()) checkDate();            /* 수업일을 모르면(서버가 막아 보여 준 알림) 그대로 둠 */
        paint();
        var groups = groupByDate(res.photos || []);
        $('#phAlbum', host).innerHTML = groups.length ? groups.map(function (g) { return dayCard(g, true); }).join('') : '';
        if (focus) { focusDay(host, focus); focus = ''; }
      }).catch(failed);
    }

    function msg(t, bad) {
      var m = $('#phMsg', host);
      m.textContent = t || '';
      m.classList.toggle('is-bad', !!bad);
    }

    function onFiles(input) {
      var files = Array.prototype.slice.call(input.files || []).filter(function (f) { return /^image\//.test(f.type) || !f.type; });
      input.value = '';
      if (!files.length) return;
      var date = $('#phDate', host).value || today();
      if (date > today()) { msg('수업 날짜는 오늘이나 지난 날짜만 고를 수 있어요.', true); return; }
      if (checkDate()) { msg('', false); return; }                              /* 수업 없는 날 — 올리지 않고 가까운 수업일을 권함 */
      var done = 0, i = 0;
      host.classList.add('is-busy');
      function next() {
        if (i >= files.length) {
          host.classList.remove('is-busy');
          msg('', false);                                                   /* 완료는 큰 상자(#phDone)로 — 목록을 다시 받아 그 수업에 올린 장수로 */
          return refresh();
        }
        msg((i + 1) + ' / ' + files.length + ' 올리는 중…');
        return uploadOne(code, date, files[i++]).then(function (r) {
          if (r && r.ok) { try { global.dispatchEvent(new CustomEvent('mhub:photo', { detail: { date: date } })); } catch (e) { /* 표시만 늦음 */ } }   /* 홈 필기 칸 「오늘 올려 주세요」 지우기 (20261228k) */
          if (r && r.ok) { done++; return next(); }
          host.classList.remove('is-busy');
          if (r && r.reason === 'not_lesson') { noLesson(date, r.suggest ? String(r.suggest).slice(0, 10) : ''); msg(done ? done + '장을 올렸습니다.' : '', false); if (!r.suggest) msg(r.message || '이 날은 수업이 없어요.', true); return refresh(); }
          msg((done ? done + '장을 올렸습니다. ' : '') + ((r && r.message) || '올리지 못했습니다.'), true);
          return refresh();
        }, function (e) {
          host.classList.remove('is-busy');
          msg((done ? done + '장을 올렸습니다. ' : '') + (e.message || '올리지 못했습니다.'), true);
          return refresh();
        });
      }
      next();
    }

    $('#phDate', host).addEventListener('change', function (e) { e.target.dataset.auto = '0'; msg('', false); checkDate(); paint(); });
    $('#phCam', host).addEventListener('change', function (e) { onFiles(e.target); });
    $('#phPick', host).addEventListener('change', function (e) { onFiles(e.target); });
    host.addEventListener('click', function (e) {
      if (e.target.closest('[data-ph-retry]')) { $('#phStat', host).textContent = '불러오는 중…'; refresh(); return; }
      var use = e.target.closest('[data-ph-use]');
      if (use) { var di = $('#phDate', host); di.value = use.dataset.phUse; di.dataset.auto = '0'; noLesson('', ''); msg('', false); paint(); return; }
      var d = e.target.closest('[data-del]');
      if (d) {
        if (!global.confirm('이 사진을 지울까요? 지우면 되살릴 수 없습니다.')) return;
        d.disabled = true;
        call({ action: 'delete', code: code, id: d.dataset.del }).then(function (r) {
          msg(r && r.ok ? '사진을 지웠습니다.' : '지우지 못했습니다.', !(r && r.ok));
          refresh();
        });
      }
    });
    host.phFocus = function (date) {
      focus = date;
      var di = $('#phDate', host), ds0 = lessonDays();
      if (/^\d{4}-\d{2}-\d{2}$/.test(date || '') && date <= today() && (!ds0 || ds0.indexOf(date) !== -1)) { view = date; if (di) { di.value = date; di.dataset.auto = '1'; } checkDate(); }   /* 다른 수업에서 들어오면 그 수업으로 */
      if ($('#phAlbum', host).children.length) { focusDay(host, date); focus = ''; }
    };
    refresh();
  }

  /* 학부모 링크 — 날짜별 앨범 보기만 */
  function renderView(host, code, opts) {
    var focus = (opts && opts.focus) || '';
    host.innerHTML = TAB_HEAD + '<div class="card ph-up"><h2 class="card-title">내 필기<span class="card-note">보기 전용</span></h2>' +
      '<p class="ph-stat" id="phStat">불러오는 중…</p></div><div id="phAlbum"></div>';
    host.phFocus = function (date) { focus = date; if ($('#phAlbum', host).children.length) { focusDay(host, date); focus = ''; } };
    list(code).then(function (res) {
      if (!res || /^http/.test(String(res.reason || ''))) { $('#phStat', host).textContent = '불러오지 못했어요 · 잠시 뒤 다시 열어 주세요'; return; }
      /* 20261228i — 학부모(보기만): 올린 필기가 없으면 「수업 시간에 쓴 내 필기」 칸 전체를 숨김 */
      if (!res.ok || !res.total || !(res.photos || []).length) { host.innerHTML = ''; host.classList.add('ph-none'); return; }
      host.classList.remove('ph-none');
      $('#phStat', host).textContent = '지금까지 ' + res.total + '장 · ' + res.days + '회 수업';
      var groups = groupByDate(res.photos || []);
      $('#phAlbum', host).innerHTML = groups.length ? groups.map(function (g) { return dayCard(g, false); }).join('')
        : '';
      if (focus) { focusDay(host, focus); focus = ''; }
    }).catch(function () { $('#phStat', host).textContent = '불러오지 못했어요 · 잠시 뒤 다시 열어 주세요'; });
  }

  global.Photos = {
    renderTab: renderTab, weekCard: weekCard, lessonCard: lessonCard, lessonCardHtml: lessonCardHtml, gallery: gallery, lightbox: lightbox,
    thisWeek: thisWeek, addDays: addDays, shrink: shrink, list: list, mdDow: mdDow
  };

})(window);
