/* ============================================================
   🎁 기프티콘 보관함 (20261222e · migration-190 · 함수 king-gift)
   · 온라인 탭 「이번 주 우수자 보고서」 바로 아래 · 직원 누구나 같은 권한
   · 여러 장 · 폴더째 끌어다 놓기 → 파일 이름 순서 → 문자용 JPG(200KB 이하 · 긴 변 유지 → 화질 먼저 낮춤 → 그래도 크면 조금씩 줄임) 미리보기
     → 비공개 저장소 king-gifts 에 원본(orig/) + 문자용(mms/) → AI 가 상품명 · 유효기간 · 바코드 뒤 4자리 읽기 → 직원이 확인 · 고침 → [저장]
   · 같은 바코드(뒤 4자리 + 상품 + 유효기간)는 「이미 있음」 · 바코드 전체 번호는 어디에도 저장하지 않음
   · 표: 번호 · 상품 · 유효기간 · 상태 · 받은 학생(반 · 상 · 이름 · 뒤 4자리) · 보낸 날 · [보기] [사용 중지 · 되살리기] [다시 보내기] 메모
   ============================================================ */
(function () {
  'use strict';
  var BUCKET = 'king-gifts', MMS_MAX = 195000, MIN_SIDE = 480;
  /* 20261224h(migration-209) — 문자용 이미지 가로 · 세로 한도(휴대폰 캡처 원래 크기 그대로면 솔라피 MMS 첨부가 막힘 · 수상 카드 1080 × 1350 은 됨)
     처음부터 가로 1000 · 세로 1440 안으로 고르게 줄임(바코드 흐려지지 않게 · 고화질로 줄이고 화질은 높은 것부터) · 원본(orig/)은 그대로 */
  var MAX_W = 1000, MAX_H = 1440;
  var ST = { wait: '대기', sending: '보내는 중', sent: '발송됨', fail: '발송 실패', soon: '기간 임박', expired: '기간 만료', stop: '사용 중지' };
  var AWARD = { wrong: '오답정리왕', text: '지문장악왕' };
  var st = { sql: null, loading: false, rows: [], sum: null, open: false, items: [], busy: false, msg: '', err: false, arm: {} };

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI) UI.toast(m, k); }
  function kb(n) { return Math.round((+n || 0) / 1024) + 'KB'; }
  function md(d) { var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[1] + '.' + m[2] + '.' + m[3] : ''; }
  function mdt(t) { if (!t) return ''; var d = new Date(t); if (isNaN(d)) return ''; var k = new Date(d.getTime() + 9 * 3600e3).toISOString(); return k.slice(5, 7) + '.' + k.slice(8, 10) + ' ' + k.slice(11, 16); }
  function rid() { var a = new Uint8Array(12); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 256 | 0; }); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function byName(a, b) { return String(a.name).localeCompare(String(b.name), 'ko', { numeric: true }); }

  /* ---------- 불러오기 ---------- */
  function load() {
    if (!sb() || st.loading) return Promise.resolve();
    st.loading = true;
    return Promise.resolve(sb().rpc('king_gift_list')).then(function (r) {
      st.loading = false;
      if (!r || r.error || !r.data) { st.sql = false; paint(); return; }
      st.sql = true; st.rows = r.data.rows || []; st.sum = r.data.sum || null;
      paint();
      /* 20261224h — 예전 문자용 이미지가 있으면 다시 만들고 → 상품권 대기 학생이 있으면 이어서 */
      if (+(st.sum && st.sum.fix) > 0 && !RM.busy) remake().then(function (n) { if (RM.done) { if (+(st.sum && st.sum.waiting) > 0) fill(); else load(); } });
      if (window.Kings && Kings.paint && document.getElementById('krHost')) Kings.paint();     /* 수상자 줄에 「기프티콘 G-0002」 */
    }, function () { st.loading = false; st.sql = false; paint(); });
  }
  function codeOf(weekId) {
    var g = st.rows.find(function (x) { return String(x.week) === String(weekId) && (x.status === 'sent' || x.status === 'sending'); });
    return g ? g.code : '';
  }

  /* ---------- 화면 ---------- */
  function sumLine() {
    var s = st.sum || {};
    var low = (+s.wait || 0) < (+s.need || 0);
    return '<span class="' + (low ? 'kg-need' : 'kg-s__n') + ' num">대기 ' + (+s.wait || 0) + '장</span> · <span class="kg-s__n num">이번 달 발송 ' + (+s.month || 0) + '장</span> · ' +
      '<span class="' + (+s.soon ? 'kg-need' : 'kg-s__n') + ' num">기간 임박 ' + (+s.soon || 0) + '장</span> · <span class="kg-s__n num">다음 주 필요 ' + (+s.need || 0) + '장</span>' +
      /* 20261224f(migration-207) — 이미지가 모자라 기다리는 학생 · 올리면 바로 이어서 보냄 */
      (+s.waiting ? ' · <span class="kg-need num">🎁 상품권 대기 ' + (+s.waiting) + '명 — 올리면 자동 발송</span>' : '') +
      (+s.fix ? ' · <span class="kg-need num">문자용 이미지 다시 만들기 ' + (+s.fix) + '장' + (RM.busy ? ' — 만드는 중…' : ' — 이 창을 열면 자동') + '</span>' : '');
  }
  function itemHtml(it, i) {
    var stt = it.state === 'read' ? '<span class="muted-note">읽는 중…</span>' : it.state === 'up' ? '<span class="muted-note">올리는 중…</span>' : it.state === 'prep' ? '<span class="muted-note">줄이는 중…</span>'
      : it.state === 'saved' ? '<span class="kg-done">✓ ' + esc(it.code) + ' 저장</span>' : it.state === 'dup' ? '<span class="kg-need">이미 있음' + (it.dup ? ' (' + esc(it.dup) + ')' : '') + '</span>'
      : it.state === 'bad' ? '<span class="kg-need">' + esc(it.err || '실패') + '</span>' : it.check ? '<span class="kg-need">확인 필요</span>' : '<span class="muted-note">확인 뒤 저장</span>';
    var lock = it.state === 'saved' || it.state === 'dup' || it.state === 'bad';
    return '<li class="gf-it" data-gf-i="' + i + '">' + (it.url ? '<img class="gf-it__img" src="' + esc(it.url) + '" alt="문자용 미리보기">' : '<span class="gf-it__img"></span>') +
      '<div class="gf-it__b"><p class="gf-it__n"><b>' + esc(it.name) + '</b> ' + stt + '</p>' +
      (it.jpg ? '<p class="muted-note num">이미지 ' + kb(it.size) + ' → 문자용 JPG ' + kb(it.jpg.size) + (it.w ? ' · ' + it.w + '×' + it.h : '') + (it.q ? ' · 화질 ' + Math.round(it.q * 100) : '') + '</p>' : '') +
      '<div class="gf-it__f"><input class="input" data-gf-f="goods" maxlength="80" placeholder="상품명" value="' + esc(it.goods) + '"' + (lock ? ' disabled' : '') + '>' +
      '<input class="input num" data-gf-f="expires" type="date" value="' + esc(it.expires) + '"' + (lock ? ' disabled' : '') + ' aria-label="유효기간">' +
      '<input class="input num" data-gf-f="bar4" maxlength="4" inputmode="numeric" placeholder="바코드 뒤 4자리" value="' + esc(it.bar4) + '"' + (lock ? ' disabled' : '') + '></div></div></li>';
  }
  function rowHtml(g) {
    var who = g.name ? '[' + esc(g.cls || '') + '] · ' + esc(AWARD[g.kind] || '') + ' · ' + esc(g.name) + (g.to4 ? ' · …' + esc(g.to4) : '') : '';
    var cls = g.status === 'sent' ? 'kg-done' : g.status === 'fail' || g.status === 'soon' || g.status === 'expired' ? 'kg-need' : g.status === 'stop' ? 'kr-skip' : 'muted-note';
    var btns = '<button type="button" class="btn btn--sm btn--ghost" data-gf-view="' + g.id + '">보기</button>';
    if (/^(wait|soon|expired|fail)$/.test(g.status)) btns += ' <button type="button" class="btn btn--sm btn--ghost" data-gf-hold="' + g.id + '" data-gf-on="1">사용 중지</button>';
    if (g.status === 'stop' || g.status === 'fail') btns += ' <button type="button" class="btn btn--sm btn--ghost" data-gf-hold="' + g.id + '" data-gf-on="0">되살리기</button>';
    if (g.status === 'sent' && !(+g.resend_n)) btns += ' <button type="button" class="btn btn--sm btn--ghost" data-gf-resend="' + g.id + '">' + (st.arm[g.id] ? '한 번 더 누르면 보냄' : '다시 보내기') + '</button>';
    if (+g.resend_n) btns += ' <span class="muted-note">다시 보냄 ' + esc(mdt(g.resend_at)) + '</span>';
    return '<tr><td class="num"><b>' + esc(g.code) + '</b></td><td>' + esc(g.goods) + '</td><td class="num">' + esc(md(g.expires)) + '</td>' +
      '<td><span class="' + cls + '">' + esc(ST[g.status] || g.status) + '</span>' + (g.error ? '<br><small class="muted-note">' + esc(g.error) + '</small>' : '') + '</td>' +
      '<td>' + who + '</td><td class="num">' + esc(g.status === 'sent' || g.status === 'sending' ? mdt(g.sent_at) : '') + '</td>' +
      '<td class="gf-act">' + btns + '<input class="input gf-memo" data-gf-memo="' + g.id + '" maxlength="200" placeholder="메모" value="' + esc(g.memo || '') + '"></td></tr>';
  }
  function html() {
    if (st.sql === null && !st.loading) setTimeout(load, 0);
    if (st.sql === false) return '<section class="kr gf" id="gfHost" hidden></section>';
    var ready = st.items.filter(function (x) { return x.state === 'ok'; }).length;
    return '<section class="kr gf" id="gfHost" aria-label="기프티콘 보관함"><details class="kr-d gf-d"' + (st.open ? ' open' : '') + ' data-gf-d>' +
      '<summary class="kr-s">🎁 기프티콘 보관함 ' + (st.sum ? sumLine() : '<span class="kg-s__n">불러오는 중…</span>') + '</summary><div class="kr-b">' +
      '<div class="gf-drop" data-gf-drop><p><b>기프티콘 이미지를 여기에 끌어다 놓으세요</b> — 여러 장 · 폴더째 가능 · 파일 이름 순서로 번호가 붙어요</p>' +
      '<p class="muted-note">문자용 JPG(200KB 이하)로 줄여 미리 보여 주고, 원본도 함께 비공개로 보관해요 · AI 가 상품명 · 유효기간 · 바코드 뒤 4자리를 읽어 칸을 채워요(확인 뒤 저장)</p>' +
      '<label class="btn btn--sm">이미지 고르기<input type="file" accept="image/png,image/jpeg,image/webp" multiple data-gf-file hidden></label> ' +
      '<label class="btn btn--sm btn--ghost">폴더 고르기<input type="file" webkitdirectory multiple data-gf-file hidden></label></div>' +
      (st.items.length ? '<ul class="gf-items">' + st.items.map(itemHtml).join('') + '</ul><div class="kr-after"><button type="button" class="btn btn--sm btn--primary" data-gf-save' + (st.busy || !ready ? ' disabled' : '') + '>저장 (' + ready + '장)</button> ' +
        '<button type="button" class="btn btn--sm btn--ghost" data-gf-clear' + (st.busy ? ' disabled' : '') + '>목록 비우기</button></div>' : '') +
      (st.msg ? '<p class="' + (st.err ? 'cs-err' : 'fa-fs__res') + '" role="status">' + esc(st.msg) + '</p>' : '') +
      '<div class="kr-after gf-probe"><button type="button" class="btn btn--sm btn--ghost" data-gf-probe="new">이미지 시험(솔라피 업로드만)</button> ' +
        '<button type="button" class="btn btn--sm btn--ghost" data-gf-probe="old">예전 이미지 시험</button> ' +
        '<button type="button" class="btn btn--sm" data-gf-probe="test">상품권 문자 시험(원장 번호 1통)</button>' +
        (st.probe ? '<p class="muted-note" role="status">' + esc(st.probe) + '</p>' : '') + '<p class="muted-note">원장만 · 시험은 장을 쓰지 않아요 · 학생에게 안 가요</p></div>' +
      (st.rows.length ? '<div class="gf-tw"><table class="gf-t"><thead><tr><th>번호</th><th>상품</th><th>유효기간</th><th>상태</th><th>받은 학생</th><th>보낸 날</th><th></th></tr></thead><tbody>' + st.rows.map(rowHtml).join('') + '</tbody></table></div>'
        : '<p class="muted-note">아직 넣은 기프티콘이 없어요.</p>') +
      '<p class="muted-note">월요일 12:00 — 수상자마다 대기 중 유효기간이 가장 짧은 것(오늘 + 14일 이후)부터 학생 번호로 보내요 · 실패하면 다시 대기 · 부족하거나 기간 임박이면 관리자 번호로 알림(하루 한 번)</p>' +
      '</div></details></section>';
  }
  function paint() {
    var host = document.getElementById('gfHost');
    if (!host) return;
    var ae = document.activeElement, keep = ae && host.contains(ae) && ae.getAttribute && (ae.getAttribute('data-gf-memo') || ae.getAttribute('data-gf-f')) ? ae : null;
    if (keep) return;      /* 적는 중이면 그리지 않음 — 다음 변경 때 */
    host.outerHTML = html();
  }

  /* ---------- 문자용 JPG — 긴 변 유지 · 화질 먼저 · 그래도 크면 0.9배씩 ---------- */
  function loadImg(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () { ok({ im: im, url: url }); };
      im.onerror = function () { URL.revokeObjectURL(url); no(new Error('img')); };
      im.src = url;
    });
  }
  function blobOf(cv, q) { return new Promise(function (ok, no) { cv.toBlob(function (b) { b ? ok(b) : no(new Error('blob')); }, 'image/jpeg', q); }); }
  var QS = [0.92, 0.86, 0.8, 0.74, 0.68, 0.62];
  function toJpg(file) {
    return loadImg(file).then(function (x) {
      var W = x.im.naturalWidth || x.im.width, H = x.im.naturalHeight || x.im.height;
      URL.revokeObjectURL(x.url);
      if (!W || !H) throw new Error('size');
      var scale = Math.min(1, MAX_W / W, MAX_H / H);
      function draw() {
        var w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale)), cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        var c = cv.getContext('2d');
        c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
        c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
        c.drawImage(x.im, 0, 0, w, h);
        return { cv: cv, w: w, h: h };
      }
      function tryQ(d, i) {
        return blobOf(d.cv, QS[i]).then(function (b) {
          if (b.size <= MMS_MAX) return { blob: b, w: d.w, h: d.h, q: QS[i] };
          if (i + 1 < QS.length) return tryQ(d, i + 1);
          if (Math.min(d.w, d.h) * 0.9 < MIN_SIDE) throw new Error('big');
          scale *= 0.9;
          return tryQ(draw(), 2);      /* 줄인 뒤에는 0.80 부터 */
        });
      }
      return tryQ(draw(), 0);
    });
  }

  /* ---------- 올리기 · 읽기 ---------- */
  var IMG_RE = /\.(png|jpe?g|webp)$/i;
  function addFiles(files) {
    var list = Array.prototype.slice.call(files || []).filter(function (f) { return f && IMG_RE.test(f.name || ''); }).sort(byName);
    if (!list.length) { toast('이미지(png · jpg · webp)가 없어요', 'bad'); return; }
    st.open = true; st.msg = ''; st.err = false;
    var base = st.items.length;
    list.forEach(function (f) { st.items.push({ file: f, name: f.name, size: f.size, state: 'prep', goods: '', expires: '', bar4: '', check: false }); });
    paint();
    (function next(i) {
      var it = st.items[base + i];
      if (!it) { paint(); return; }
      prep(it).then(function () { paint(); next(i + 1); }, function () { paint(); next(i + 1); });
    })(0);
  }
  function prep(it) {
    return toJpg(it.file).then(function (j) {
      it.jpg = j.blob; it.w = j.w; it.h = j.h; it.q = j.q; it.url = URL.createObjectURL(j.blob); it.state = 'up'; paint();
      var ext = (String(it.name).match(IMG_RE) || ['', 'png'])[1].toLowerCase(), id = rid();
      it.orig = 'orig/' + id + '.' + ext; it.mms = 'mms/' + id + '.jpg';
      var stg = sb().storage.from(BUCKET);
      var up = function (p, b, t) { return Promise.resolve(stg.upload(p, b, { contentType: t, upsert: false })).then(function (x) { if (x && x.error) throw new Error('upload'); }); };
      return up(it.orig, it.file, it.file.type || (ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg')).then(function () { return up(it.mms, it.jpg, 'image/jpeg'); });
    }).then(function () {
      it.state = 'read'; paint();
      var fns = sb().functions;
      return fns ? Promise.resolve(fns.invoke('king-gift', { body: { action: 'read', path: it.orig } })).then(function (x) { return (x && x.data) || {}; }, function () { return {}; }) : {};
    }).then(function (d) {
      if (d && d.ok) { it.goods = d.goods || ''; it.expires = d.expires || ''; it.bar4 = d.bar4 || ''; }
      it.check = !(it.goods && /^\d{4}-\d{2}-\d{2}$/.test(it.expires) && /^\d{4}$/.test(it.bar4));
      it.state = 'ok';
      return dupCheck(it);
    }, function (e) {
      it.state = 'bad'; it.err = String(e && e.message) === 'big' ? '200KB 이하로 줄이지 못했어요' : String(e && e.message) === 'upload' ? '올리지 못했어요(직원 로그인 · migration-190 확인)' : '이미지를 읽지 못했어요';
    });
  }
  function dupCheck(it) {
    if (it.state !== 'ok' && it.state !== 'dup') return Promise.resolve();
    if (!/^\d{4}$/.test(it.bar4) || !it.goods || !it.expires) { if (it.state === 'dup') it.state = 'ok'; return Promise.resolve(); }
    var twin = st.items.find(function (x) { return x !== it && (x.state === 'ok' || x.state === 'saved') && x.bar4 === it.bar4 && x.goods.trim() === it.goods.trim() && x.expires === it.expires && st.items.indexOf(x) < st.items.indexOf(it); });
    if (twin) { it.state = 'dup'; it.dup = twin.code || twin.name; return Promise.resolve(); }
    return Promise.resolve(sb().rpc('king_gift_check', { p_bar4: it.bar4, p_goods: it.goods.trim(), p_expires: it.expires })).then(function (r) {
      if (r && !r.error && r.data) { it.state = 'dup'; it.dup = r.data; } else if (it.state === 'dup') it.state = 'ok';
    }, function () { /* 저장 때 다시 막힘 */ });
  }
  function saveAll() {
    if (st.busy) return;
    var todo = st.items.filter(function (x) { return x.state === 'ok'; });
    var bad = todo.find(function (x) { return !x.goods.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(x.expires) || !/^\d{4}$/.test(x.bar4); });
    if (bad) { toast('「' + bad.name + '」 — 상품명 · 유효기간 · 바코드 뒤 4자리를 모두 넣어 주세요', 'bad'); return; }
    st.busy = true; paint();
    var ok = 0, dup = 0, fail = 0;
    (function next(i) {
      var it = todo[i];
      if (!it) {
        st.busy = false; st.err = !!fail; st.msg = '저장 ' + ok + '장' + (dup ? ' · 이미 있음 ' + dup + '장' : '') + (fail ? ' · 실패 ' + fail + '장' : '');
        toast(st.msg, fail ? 'bad' : 'good');
        if (ok && st.sum && +st.sum.waiting > 0) fill(); else load();
        return;
      }
      Promise.resolve(sb().rpc('king_gift_add', { p: { goods: it.goods.trim(), expires: it.expires, bar4: it.bar4, img_path: it.orig, mms_path: it.mms, img_kb: Math.round(it.size / 1024), mms_kb: Math.round(it.jpg.size / 1024) } })).then(function (r) {
        var d = r && !r.error ? r.data : null;
        if (d && d.ok) { it.state = 'saved'; it.code = d.code; ok++; if (d.id) sb().rpc('king_gift_mms_set', { p_id: d.id, p_path: it.mms, p_kb: Math.max(1, Math.round(it.jpg.size / 1024)), p_w: it.w, p_h: it.h }).then(function () {}, function () {}); } else if (d && d.reason === 'dup') { it.state = 'dup'; it.dup = d.code || ''; dup++; } else { it.state = 'bad'; it.err = '저장하지 못했어요'; fail++; }
        next(i + 1);
      }, function () { it.state = 'bad'; it.err = '저장하지 못했어요'; fail++; next(i + 1); });
    })(0);
  }

  /* 20261224f — 충전 직후 상품권 대기 학생에게 이어서 보냄(king-send gift_fill · 직원 · 밤 10시 ~ 아침 8시면 아침 9시에 예약이 보냄) */
  function fill() {
    var fns = sb() && sb().functions;
    if (!fns) { load(); return; }
    Promise.resolve(fns.invoke('king-send', { body: { action: 'gift_fill' } })).then(function (x) {
      var d = (x && x.data) || {};
      if (d.night) toast('지금은 밤이라 상품권 대기 학생에게 아침 9시에 보내요', 'good');
      else if (d.fill) toast('상품권 대기 학생 ' + d.fill + '명에게 보냈어요' + (d.left ? ' · 아직 ' + d.left + '명 대기' : ''), 'good');
      else if (d.ok === false) toast('상품권 대기 학생에게 보내지 못했어요 — 5분 안에 예약이 다시 보내요', 'bad');
    }, function () { toast('상품권 대기 학생에게 보내지 못했어요 — 5분 안에 예약이 다시 보내요', 'bad'); }).then(function () { load(); });
  }

  /* ---------- 20261224h(migration-209) — 예전 문자용 이미지 다시 만들기(보관함을 불러올 때 · 원본 orig/ 를 읽어 새 경로 mms2/ · 원본은 그대로) ---------- */
  var RM = { busy: false, done: 0, fail: 0 };
  function remake() {
    if (RM.busy || !sb()) return Promise.resolve(null);
    RM.busy = true; RM.done = 0; RM.fail = 0;
    return Promise.resolve(sb().rpc('king_gift_mms_due')).then(function (r) {
      var list = r && !r.error && Array.isArray(r.data) ? r.data : [];
      var stg = sb().storage.from(BUCKET);
      return list.reduce(function (p, g) {
        return p.then(function () {
          return Promise.resolve(stg.download(g.img)).then(function (x) {
            if (!x || x.error || !x.data) throw new Error('read');
            return toJpg(x.data);
          }).then(function (j) {
            var path = 'mms2/' + rid() + '.jpg';
            return Promise.resolve(stg.upload(path, j.blob, { contentType: 'image/jpeg', upsert: false })).then(function (u) {
              if (u && u.error) throw new Error('upload');
              return sb().rpc('king_gift_mms_set', { p_id: g.id, p_path: path, p_kb: Math.max(1, Math.round(j.blob.size / 1024)), p_w: j.w, p_h: j.h });
            });
          }).then(function (m) { if (m && !m.error && m.data && m.data.ok) RM.done++; else RM.fail++; }, function () { RM.fail++; });
        });
      }, Promise.resolve()).then(function () { return list.length; });
    }, function () { return 0; }).then(function (n) {
      RM.busy = false;
      if (RM.done) toast('문자용 이미지 ' + RM.done + '장을 다시 만들었어요(원본은 그대로)' + (RM.fail ? ' · ' + RM.fail + '장 실패' : ''), RM.fail ? 'bad' : 'good');
      else if (RM.fail) toast('문자용 이미지를 다시 만들지 못했어요 ' + RM.fail + '장', 'bad');
      return n;
    });
  }
  /* 원장 — 솔라피 업로드만 시험(문자 안 보냄) · 원장 시험 번호로 상품권 문자 1통(장은 소모 안 함) */
  function probe(kind) {
    var fns = sb() && sb().functions;
    if (!fns) return;
    st.probe = kind === 'test' ? '원장 시험 번호로 보내는 중…' : '솔라피에 올려 보는 중…'; paint();
    Promise.resolve(fns.invoke('king-send', { body: kind === 'test' ? { action: 'gift_test' } : { action: 'gift_probe', old: kind === 'old' } })).then(function (x) {
      var d = (x && x.data) || {};
      var dim = d.w ? ' · ' + d.w + '×' + d.h : '';
      st.probe = d.reason === 'owner' ? '원장 계정만 할 수 있어요' : d.reason === 'none' ? (kind === 'old' ? '예전 이미지 장이 없어요(모두 다시 만듦)' : '새로 만든 대기 장이 없어요') :
        kind === 'test' ? (d.ok ? '✓ 원장 시험 번호로 상품권 문자를 보냈어요(' + (d.code || '') + ' · 장은 그대로) — 받아 보고 바코드가 잘 보이면 학생에게 보내세요' : '✕ 시험 문자 실패 — ' + (d.error || d.reason || '이유 모름')) :
        (d.ok ? '✓ 솔라피 업로드 성공(' + (d.code || '') + ' · ' + (d.kb || 0) + 'KB' + dim + ' · 문자는 안 보냄)' : '✕ 솔라피 업로드 실패(' + (d.code || '') + ' · ' + (d.kb || 0) + 'KB' + dim + ') — ' + (d.error || d.reason || '이유 모름'));
      paint();
    }, function () { st.probe = '시험하지 못했어요(연결)'; paint(); });
  }

  /* ---------- 표 버튼 ---------- */
  function rowOf(id) { return st.rows.find(function (x) { return String(x.id) === String(id); }); }
  function view(id) {
    var g = rowOf(id);
    if (!g) return;
    var w = window.open('', '_blank');
    Promise.resolve(sb().storage.from(BUCKET).createSignedUrl(g.img || g.mms, 120)).then(function (r) {
      var u = r && !r.error && r.data ? r.data.signedUrl : '';
      if (!u) { if (w) w.close(); toast('이미지를 열지 못했어요', 'bad'); return; }
      if (w) w.location.href = u; else location.assign(u);
    }, function () { if (w) w.close(); toast('이미지를 열지 못했어요', 'bad'); });
  }
  function hold(id, on) {
    Promise.resolve(sb().rpc('king_gift_hold', { p_id: +id, p_on: on })).then(function (r) {
      if (!r || r.error || !r.data || !r.data.ok) { toast('바꾸지 못했어요', 'bad'); return; }
      toast(on ? '사용 중지했어요 — 자동으로 안 나가요' : '되살렸어요', 'good'); load();
    }, function () { toast('바꾸지 못했어요', 'bad'); });
  }
  function resend(id) {
    if (!st.arm[id]) { st.arm[id] = true; paint(); setTimeout(function () { if (st.arm[id]) { delete st.arm[id]; paint(); } }, 6000); return; }
    delete st.arm[id];
    var fns = sb() && sb().functions;
    if (!fns) return;
    toast('다시 보내는 중…');
    Promise.resolve(fns.invoke('king-gift', { body: { action: 'resend', id: +id } })).then(function (x) {
      var d = (x && x.data) || {};
      toast(d.ok ? d.code + ' — 같은 학생에게 한 번 더 보냈어요' : (d.message || '다시 보내지 못했어요'), d.ok ? 'good' : 'bad'); load();
    }, function () { toast('다시 보내지 못했어요', 'bad'); });
  }
  function memo(id, v) {
    Promise.resolve(sb().rpc('king_gift_memo', { p_id: +id, p_text: v })).then(function (r) {
      if (!r || r.error || !r.data || !r.data.ok) { toast('메모를 저장하지 못했어요', 'bad'); return; }
      var g = rowOf(id); if (g) g.memo = v; toast('메모를 저장했어요', 'good');
    }, function () { toast('메모를 저장하지 못했어요', 'bad'); });
  }

  /* ---------- 폴더째 끌어다 놓기 ---------- */
  function readEntry(en, out) {
    if (!en) return Promise.resolve();
    if (en.isFile) return new Promise(function (ok) { en.file(function (f) { out.push(f); ok(); }, function () { ok(); }); });
    if (!en.isDirectory) return Promise.resolve();
    var rd = en.createReader();
    return new Promise(function (ok) {
      (function more() {
        rd.readEntries(function (ents) {
          if (!ents.length) { ok(); return; }
          Promise.all(Array.prototype.map.call(ents, function (e) { return readEntry(e, out); })).then(more);
        }, function () { ok(); });
      })();
    });
  }
  function dropFiles(dt) {
    var items = dt && dt.items ? Array.prototype.slice.call(dt.items) : [];
    var ents = items.map(function (x) { return x.webkitGetAsEntry ? x.webkitGetAsEntry() : null; }).filter(Boolean);
    if (!ents.length) return Promise.resolve(Array.prototype.slice.call((dt && dt.files) || []));
    var out = [];
    return Promise.all(ents.map(function (e) { return readEntry(e, out); })).then(function () { return out; });
  }

  function inHost(t) { return t && t.closest && t.closest('#gfHost'); }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!inHost(t)) return;
    var b;
    if ((b = t.closest('[data-gf-save]'))) { saveAll(); return; }
    if ((b = t.closest('[data-gf-clear]'))) { st.items.forEach(function (x) { if (x.url) URL.revokeObjectURL(x.url); }); st.items = []; st.msg = ''; paint(); return; }
    if ((b = t.closest('[data-gf-view]'))) { view(b.getAttribute('data-gf-view')); return; }
    if ((b = t.closest('[data-gf-hold]'))) { hold(b.getAttribute('data-gf-hold'), b.getAttribute('data-gf-on') === '1'); return; }
    if ((b = t.closest('[data-gf-resend]'))) { resend(b.getAttribute('data-gf-resend')); return; }
    if ((b = t.closest('[data-gf-probe]'))) { probe(b.getAttribute('data-gf-probe')); return; }
  });
  document.addEventListener('toggle', function (e) { if (e.target && e.target.matches && e.target.matches('[data-gf-d]')) st.open = e.target.open; }, true);
  document.addEventListener('input', function (e) {
    var t = e.target, f = t && t.getAttribute && t.getAttribute('data-gf-f');
    if (!f || !inHost(t)) return;
    var li = t.closest('[data-gf-i]'), it = li ? st.items[+li.getAttribute('data-gf-i')] : null;
    if (it) it[f] = f === 'bar4' ? t.value.replace(/\D/g, '').slice(0, 4) : t.value;
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!inHost(t)) return;
    if (t.matches('[data-gf-file]')) { addFiles(t.files); t.value = ''; return; }
    if (t.hasAttribute('data-gf-memo')) { memo(t.getAttribute('data-gf-memo'), t.value); return; }
    if (t.hasAttribute('data-gf-f')) {
      var li = t.closest('[data-gf-i]'), it = li ? st.items[+li.getAttribute('data-gf-i')] : null;
      if (!it) return;
      it.check = !(it.goods && /^\d{4}-\d{2}-\d{2}$/.test(it.expires) && /^\d{4}$/.test(it.bar4));
      t.blur();
      dupCheck(it).then(paint);
    }
  });
  document.addEventListener('dragover', function (e) { if (e.target && e.target.closest && e.target.closest('[data-gf-drop]')) { e.preventDefault(); e.target.closest('[data-gf-drop]').classList.add('is-over'); } });
  document.addEventListener('dragleave', function (e) { var d = e.target && e.target.closest && e.target.closest('[data-gf-drop]'); if (d) d.classList.remove('is-over'); });
  document.addEventListener('drop', function (e) {
    var d = e.target && e.target.closest && e.target.closest('[data-gf-drop]');
    if (!d) return;
    e.preventDefault(); d.classList.remove('is-over');
    dropFiles(e.dataTransfer).then(addFiles);
  });

  window.Gifts = { html: html, load: load, paint: paint, codeOf: codeOf, toJpg: toJpg, remake: remake, _RM: RM, state: function () { return st; } };
})();
