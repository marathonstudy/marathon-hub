/* ============================================================
   🧭 판정 예시 사진 (20261222f · migration-191 · 함수 king-pick)
   · 온라인 탭 「🎁 기프티콘 보관함」 바로 옆(아래) · 직원 누구나
   · 여러 장 끌어다 놓기(폴더째도) → 브라우저에서 긴 변 768px JPG 로 줄임 → 사진마다 「지문 장악 / 오답정리 / 해당 없음」 고르기 → [저장]
     비공개 저장소 king-ref(ref/무작위.jpg) + 표 king_refs · 학생 원본 사진과는 상관없음(줄인 사본만)
   · 목록: 작은 사진(10분 서명) · 종류 바꾸기 · 지우기(두 번 눌러) · AI 판정은 종류마다 최근 2장 · 모두 4장까지 함께 봄(함수 10분 캐시)
   · [이번 주 다시 판정](원장) — 예시를 올린 뒤 가장 최근 보고서 주(월 ~ 금) 후보 사진만 새 기준으로 다시 봄(Kings.rejudge)
     승인된 줄은 그대로 · 조건에 안 맞으면 ⚠ 경고만
   ============================================================ */
(function () {
  'use strict';
  var BUCKET = 'king-ref', LONG = 768, Q = 0.85;
  var KIND = { text: '지문 장악', wrong: '오답정리', none: '해당 없음' };
  var st = { sql: null, loading: false, rows: [], urls: {}, open: false, items: [], busy: false, msg: '', err: false, arm: {} };

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function sb() { return window.SB && SB.client; }
  function toast(m, k) { if (window.UI) UI.toast(m, k); }
  function rid() { var a = new Uint8Array(12); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 256 | 0; }); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }

  function load() {
    if (!sb() || st.loading) return Promise.resolve();
    st.loading = true;
    return Promise.resolve(sb().rpc('king_ref_list')).then(function (r) {
      st.loading = false;
      if (!r || r.error || !Array.isArray(r.data)) { st.sql = false; paint(); return; }
      st.sql = true; st.rows = r.data;
      paint();
      return sign();
    }, function () { st.loading = false; st.sql = false; paint(); });
  }
  /* 작은 사진 — 10분 서명(직원만 · 저장소 정책) */
  function sign() {
    var need = st.rows.map(function (x) { return x.path; }).filter(function (p) { return p && !st.urls[p]; });
    if (!need.length) return Promise.resolve();
    var b = sb().storage.from(BUCKET);
    if (!b.createSignedUrls) return Promise.resolve();
    return Promise.resolve(b.createSignedUrls(need, 600)).then(function (r) {
      (r && !r.error && Array.isArray(r.data) ? r.data : []).forEach(function (x) { if (x && x.path && x.signedUrl) st.urls[x.path] = x.signedUrl; });
      paint();
    }, function () { /* 사진 없이 목록만 */ });
  }

  function counts() { var c = { text: 0, wrong: 0, none: 0 }; st.rows.forEach(function (x) { if (c[x.kind] != null) c[x.kind]++; }); return c; }
  function radios(name, val, attr) {
    return '<span class="rf-k" role="radiogroup" aria-label="판정 종류">' + ['text', 'wrong', 'none'].map(function (k) {
      return '<label><input type="radio" name="' + esc(name) + '" value="' + k + '"' + (val === k ? ' checked' : '') + ' ' + attr + '> ' + KIND[k] + '</label>';
    }).join('') + '</span>';
  }
  function itemHtml(it, i) {
    var s = it.state === 'prep' ? '<span class="muted-note">줄이는 중…</span>' : it.state === 'up' ? '<span class="muted-note">올리는 중…</span>' : it.state === 'saved' ? '<span class="kg-done">✓ 저장</span>'
      : it.state === 'bad' ? '<span class="kg-need">' + esc(it.err || '실패') + '</span>' : it.kind ? '' : '<span class="kg-need">종류를 골라 주세요</span>';
    return '<li class="rf-it" data-rf-i="' + i + '">' + (it.url ? '<img class="rf-img" src="' + esc(it.url) + '" alt="예시 미리보기">' : '<span class="rf-img"></span>') +
      '<div class="rf-it__b"><p><b>' + esc(it.name) + '</b> ' + s + '</p>' + (it.w ? '<p class="muted-note num">' + it.w + '×' + it.h + ' · ' + Math.round(it.blob.size / 1024) + 'KB</p>' : '') +
      (it.state === 'ok' ? radios('rfn' + i, it.kind, 'data-rf-new="' + i + '"') : '') + '</div></li>';
  }
  function rowHtml(x) {
    var u = st.urls[x.path];
    return '<li class="rf-it">' + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener"><img class="rf-img" src="' + esc(u) + '" alt="' + esc(KIND[x.kind] || '') + ' 예시" loading="lazy"></a>' : '<span class="rf-img"></span>') +
      '<div class="rf-it__b">' + radios('rfr' + x.id, x.kind, 'data-rf-kind="' + x.id + '"') +
      '<p class="muted-note num">' + (x.w ? x.w + '×' + x.h + ' · ' : '') + (x.kb ? x.kb + 'KB · ' : '') + esc(x.by || '') + '</p>' +
      '<button type="button" class="btn btn--sm btn--ghost" data-rf-del="' + x.id + '">' + (st.arm[x.id] ? '한 번 더 누르면 지움' : '지우기') + '</button></div></li>';
  }
  function html() {
    if (st.sql === null && !st.loading) setTimeout(load, 0);
    if (st.sql === false) return '<section class="kr rf" id="rfHost" hidden></section>';
    var c = counts(), ready = st.items.filter(function (x) { return x.state === 'ok'; }).length;
    var owner = !!(window.Kings && Kings.state && Kings.state().owner), rj = window.Kings && Kings.rejudgeState ? Kings.rejudgeState() : {};
    return '<section class="kr rf" id="rfHost" aria-label="판정 예시 사진"><details class="kr-d"' + (st.open ? ' open' : '') + ' data-rf-d>' +
      '<summary class="kr-s">🧭 판정 예시 사진 <span class="kg-s__n num">지문 장악 ' + c.text + ' · 오답정리 ' + c.wrong + ' · 해당 없음 ' + c.none + '</span></summary><div class="kr-b">' +
      '<p class="panel__hint">AI 가 과제 사진을 판정할 때 종류마다 최근 2장(모두 4장까지)을 「아래는 지문 장악 예시 / 오답정리 예시」로 함께 봐요. 예시가 없으면 글 기준만으로 판정해요.</p>' +
      '<div class="gf-drop" data-rf-drop><p><b>예시 사진을 여기에 끌어다 놓으세요</b> — 여러 장 · 폴더째 가능 · 긴 변 768px JPG 로 줄여 비공개로 보관</p>' +
      '<label class="btn btn--sm">사진 고르기<input type="file" accept="image/png,image/jpeg,image/webp" multiple data-rf-file hidden></label></div>' +
      (st.items.length ? '<ul class="rf-items">' + st.items.map(itemHtml).join('') + '</ul><div class="kr-after"><button type="button" class="btn btn--sm btn--primary" data-rf-save' + (st.busy || !ready ? ' disabled' : '') + '>저장 (' + ready + '장)</button> ' +
        '<button type="button" class="btn btn--sm btn--ghost" data-rf-clear' + (st.busy ? ' disabled' : '') + '>목록 비우기</button></div>' : '') +
      (st.msg ? '<p class="' + (st.err ? 'cs-err' : 'fa-fs__res') + '" role="status">' + esc(st.msg) + '</p>' : '') +
      (st.rows.length ? '<ul class="rf-items">' + st.rows.map(rowHtml).join('') + '</ul>' : '<p class="muted-note">아직 예시 사진이 없어요.</p>') +
      '<div class="kr-mk"><button type="button" class="btn btn--sm" data-rf-rejudge' + (!owner || rj.busy ? ' disabled' : '') + '>' + (rj.busy ? '다시 판정하는 중…' : '이번 주 다시 판정') + '</button>' +
      '<span class="muted-note">원장만 · 가장 최근 보고서 주(월 ~ 금) 후보 사진만 새 기준 · 예시로 다시 봐요 · 승인된 줄은 그대로(맞지 않으면 ⚠ 경고만)</span>' +
      (rj.msg ? '<p class="' + (rj.err ? 'cs-err' : 'fa-fs__res') + '" role="status">' + esc(rj.msg) + '</p>' : '') + '</div>' +
      '</div></details></section>';
  }
  function paint() {
    var host = document.getElementById('rfHost');
    if (host) host.outerHTML = html();
  }

  /* 긴 변 768px JPG */
  function toJpg(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        URL.revokeObjectURL(url);
        var W = im.naturalWidth || im.width, H = im.naturalHeight || im.height;
        if (!W || !H) { no(new Error('size')); return; }
        var s = Math.min(1, LONG / Math.max(W, H)), w = Math.max(1, Math.round(W * s)), h = Math.max(1, Math.round(H * s));
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        var c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
        c.drawImage(im, 0, 0, w, h);
        cv.toBlob(function (b) { if (b && b.size) ok({ blob: b, w: w, h: h }); else no(new Error('blob')); }, 'image/jpeg', Q);
      };
      im.onerror = function () { URL.revokeObjectURL(url); no(new Error('img')); };
      im.src = url;
    });
  }
  var IMG_RE = /\.(png|jpe?g|webp)$/i;
  function addFiles(files) {
    var list = Array.prototype.slice.call(files || []).filter(function (f) { return f && IMG_RE.test(f.name || ''); })
      .sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ko', { numeric: true }); });
    if (!list.length) { toast('이미지(png · jpg · webp)가 없어요', 'bad'); return; }
    st.open = true; st.msg = ''; st.err = false;
    var base = st.items.length;
    list.forEach(function (f) { st.items.push({ file: f, name: f.name, state: 'prep', kind: '' }); });
    paint();
    (function next(i) {
      var it = st.items[base + i];
      if (!it) { paint(); return; }
      toJpg(it.file).then(function (j) { it.blob = j.blob; it.w = j.w; it.h = j.h; it.url = URL.createObjectURL(j.blob); it.state = 'ok'; it.file = null; },
        function () { it.state = 'bad'; it.err = '이미지를 읽지 못했어요'; it.file = null; }).then(function () { paint(); next(i + 1); });
    })(0);
  }
  function saveAll() {
    if (st.busy) return;
    var todo = st.items.filter(function (x) { return x.state === 'ok'; });
    var miss = todo.find(function (x) { return !KIND[x.kind]; });
    if (miss) { toast('「' + miss.name + '」 — 지문 장악 / 오답정리 / 해당 없음 중 하나를 골라 주세요', 'bad'); return; }
    st.busy = true; paint();
    var ok = 0, fail = 0, stg = sb().storage.from(BUCKET);
    (function next(i) {
      var it = todo[i];
      if (!it) { st.busy = false; st.err = !!fail; st.msg = '저장 ' + ok + '장' + (fail ? ' · 실패 ' + fail + '장' : ''); toast(st.msg, fail ? 'bad' : 'good'); load(); return; }
      it.state = 'up'; paint();
      var path = 'ref/' + rid() + '.jpg';
      Promise.resolve(stg.upload(path, it.blob, { contentType: 'image/jpeg', upsert: false })).then(function (x) {
        if (x && x.error) throw new Error('upload');
        return sb().rpc('king_ref_add', { p: { path: path, kind: it.kind, w: it.w, h: it.h, kb: Math.round(it.blob.size / 1024) } });
      }).then(function (r) {
        var d = r && !r.error ? r.data : null;
        if (d && d.ok) { it.state = 'saved'; ok++; } else { it.state = 'bad'; it.err = d && d.reason === 'max' ? '60장까지만 둘 수 있어요' : '저장하지 못했어요'; fail++; }
        next(i + 1);
      }, function () { it.state = 'bad'; it.err = '올리지 못했어요(직원 로그인 · migration-191 확인)'; fail++; next(i + 1); });
    })(0);
  }
  function setKind(id, k) {
    Promise.resolve(sb().rpc('king_ref_kind', { p_id: +id, p_kind: k })).then(function (r) {
      if (!r || r.error || !r.data || !r.data.ok) { toast('종류를 바꾸지 못했어요', 'bad'); return; }
      toast('「' + KIND[k] + '」 예시로 바꿨어요', 'good'); load();
    }, function () { toast('종류를 바꾸지 못했어요', 'bad'); });
  }
  function del(id) {
    if (!st.arm[id]) { st.arm[id] = true; paint(); setTimeout(function () { if (st.arm[id]) { delete st.arm[id]; paint(); } }, 6000); return; }
    delete st.arm[id];
    Promise.resolve(sb().rpc('king_ref_del', { p_id: +id })).then(function (r) {
      var d = r && !r.error ? r.data : null;
      if (!d || !d.ok) { toast('지우지 못했어요', 'bad'); return; }
      /* 예시 사본 파일도 지움(실패해도 목록에서는 빠짐 · 판정에 안 쓰임) */
      return Promise.resolve(d.path ? sb().storage.from(BUCKET).remove([d.path]) : null).then(null, function () { return null; }).then(function () { delete st.urls[d.path]; toast('예시 사진을 지웠어요', 'good'); return load(); });
    }, function () { toast('지우지 못했어요', 'bad'); });
  }

  function readEntry(en, out) {
    if (!en) return Promise.resolve();
    if (en.isFile) return new Promise(function (ok) { en.file(function (f) { out.push(f); ok(); }, function () { ok(); }); });
    if (!en.isDirectory) return Promise.resolve();
    var rd = en.createReader();
    return new Promise(function (ok) { (function more() { rd.readEntries(function (es) { if (!es.length) { ok(); return; } Promise.all(Array.prototype.map.call(es, function (e) { return readEntry(e, out); })).then(more); }, function () { ok(); }); })(); });
  }
  function dropFiles(dt) {
    var ents = (dt && dt.items ? Array.prototype.slice.call(dt.items) : []).map(function (x) { return x.webkitGetAsEntry ? x.webkitGetAsEntry() : null; }).filter(Boolean);
    if (!ents.length) return Promise.resolve(Array.prototype.slice.call((dt && dt.files) || []));
    var out = [];
    return Promise.all(ents.map(function (e) { return readEntry(e, out); })).then(function () { return out; });
  }

  function inHost(t) { return t && t.closest && t.closest('#rfHost'); }
  document.addEventListener('click', function (e) {
    var t = e.target, b;
    if (!inHost(t)) return;
    if (t.closest('[data-rf-save]')) { saveAll(); return; }
    if (t.closest('[data-rf-clear]')) { st.items.forEach(function (x) { if (x.url) URL.revokeObjectURL(x.url); }); st.items = []; st.msg = ''; paint(); return; }
    if ((b = t.closest('[data-rf-del]'))) { del(b.getAttribute('data-rf-del')); return; }
    if (t.closest('[data-rf-rejudge]')) { if (window.Kings && Kings.rejudge) Kings.rejudge(paint); return; }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!inHost(t)) return;
    if (t.matches('[data-rf-file]')) { addFiles(t.files); t.value = ''; return; }
    if (t.hasAttribute('data-rf-new')) { var it = st.items[+t.getAttribute('data-rf-new')]; if (it) { it.kind = t.value; paint(); } return; }
    if (t.hasAttribute('data-rf-kind')) { setKind(t.getAttribute('data-rf-kind'), t.value); return; }
  });
  document.addEventListener('toggle', function (e) { if (e.target && e.target.matches && e.target.matches('[data-rf-d]')) st.open = e.target.open; }, true);
  document.addEventListener('dragover', function (e) { var d = e.target && e.target.closest && e.target.closest('[data-rf-drop]'); if (d) { e.preventDefault(); d.classList.add('is-over'); } });
  document.addEventListener('dragleave', function (e) { var d = e.target && e.target.closest && e.target.closest('[data-rf-drop]'); if (d) d.classList.remove('is-over'); });
  document.addEventListener('drop', function (e) {
    var d = e.target && e.target.closest && e.target.closest('[data-rf-drop]');
    if (!d) return;
    e.preventDefault(); d.classList.remove('is-over');
    dropFiles(e.dataTransfer).then(addFiles);
  });

  window.Refs = { html: html, load: load, paint: paint, toJpg: toJpg, state: function () { return st; } };
})();
