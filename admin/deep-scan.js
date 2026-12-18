/* ============================================================
   deep-scan.js — 「📊 정밀 분석」 필기 사진 보정본 만들기 (20261219m · migration-182 · 코치룸 직원 브라우저)
   하루 한 번(이 브라우저에서 오늘 아직 안 했으면 · 로그인한 직원 · 미리보기 만들기 다음) · 하루 상한은 SQL(deep_photo_cfg.scan_day · 기본 200장)
   차례: deep_scan_batch(지문 장악 · 오답정리 · 둘 다로 나뉜 사진 · 아직 보정본 없음 · 10장씩)
   한 장: 원본(함수 sub-view img · 직원만) → 긴 변 3000px 까지 줄여 읽기 → Scan.process(종이 찾기 · 반듯하게 · 그림자 지우기 · 하얀 바탕 · 글씨 진하게 · 색 펜 유지)
          → 이상하면(종이를 못 찾음 · 너무 어두움 · 빈 종이) 원본 사용(state orig · 흐림 수치 · 원본 크기만 기록)
          → 괜찮으면 긴 변 2000px JPEG(2MB 까지) 를 sub-scan 보관함에 따로 저장(state ok) · 원본 · 미리보기는 그대로
   사진마다 한 번만 · 다시 만들지 않음(실패는 3번까지 다른 날 다시)
   ============================================================ */
(function (global) {
  'use strict';
  var KEY = 'mh.deep.scan', BUSY = false, READ_LONG = 3000, OUT_LONG = 2000, MAX_B64 = 2600000;
  function sb() { return global.SB && global.SB.client; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function today() { return global.DDay && global.DDay.today ? global.DDay.today() : new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
  function rpcSafe(name, args) { var c = sb(); return c ? Promise.resolve(c.rpc(name, args)).then(function (r) { return r && !r.error ? r.data : null; }, function () { return null; }) : Promise.resolve(null); }
  function invoke(body) { var c = sb(); return c && c.functions ? c.functions.invoke('sub-view', { body: body }).then(function (r) { return r && r.data ? r.data : null; }, function () { return null; }) : Promise.resolve(null); }

  /* 원본 → ImageData(긴 변 3000px 까지) */
  function readOrig(id) {
    var c = sb();
    if (!c || !c.functions || typeof global.createImageBitmap !== 'function') return Promise.resolve(null);
    return c.functions.invoke('sub-view', { body: { action: 'img', id: id } }).then(function (r) {
      var blob = r && r.data;
      if (!blob || typeof blob.size !== 'number' || !blob.size) return null;
      return global.createImageBitmap(blob).then(function (bm) {
        var k = Math.min(1, READ_LONG / Math.max(bm.width, bm.height)), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(bm.width * k)); cv.height = Math.max(1, Math.round(bm.height * k));
        var ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(bm, 0, 0, cv.width, cv.height);
        var d = ctx.getImageData(0, 0, cv.width, cv.height);
        return { data: d.data, width: d.width, height: d.height, ow: bm.width, oh: bm.height };
      });
    }).catch(function () { return null; });
  }
  function toJpeg(img) {
    var cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    var ctx = cv.getContext('2d'), id = ctx.createImageData(img.width, img.height);
    id.data.set(img.data); ctx.putImageData(id, 0, 0);
    var url = cv.toDataURL('image/jpeg', 0.82);
    if (url.length > MAX_B64) url = cv.toDataURL('image/jpeg', 0.7);
    if (url.length > MAX_B64) url = cv.toDataURL('image/jpeg', 0.55);
    return url.length > MAX_B64 ? '' : url;
  }
  /* 한 장 — 'ok' | 'orig' | 'fail' */
  function one(f) {
    if (!global.Scan) return Promise.resolve('fail');
    return readOrig(f.id).then(function (src) {
      if (!src) return 'fail';
      var r = null;
      try { r = global.Scan.process(src, { long: OUT_LONG }); } catch (e) { r = null; }
      var blur = r && isFinite(r.blur) ? Math.round(r.blur * 10) / 10 : null;
      var jpeg = r && r.ok && r.img ? toJpeg(r.img) : '';
      if (!jpeg) return invoke({ action: 'scan_put', id: f.id, state: 'orig', blur: blur, ow: src.ow, oh: src.oh }).then(function (x) { return x && x.ok ? 'orig' : 'fail'; });
      /* 20261219n — 빼곡함(보정본에서 필기가 있는 칸의 비율 · 순간 포착 · 기억에 남는 필기 고르기) */
      return invoke({ action: 'scan_put', id: f.id, state: 'ok', jpeg: jpeg, w: r.img.width, h: r.img.height, blur: blur, ow: src.ow, oh: src.oh, dense: isFinite(r.dense) ? r.dense : null })
        .then(function (x) { return x && x.ok ? 'ok' : 'fail'; });
    }, function () { return 'fail'; });
  }
  /* 돌려줌: { ok, orig, fail } — 같은 날 상한을 넘으면 서버가 빈 목록 */
  function run(opt) {
    opt = opt || {};
    if (BUSY || !global.Scan) return Promise.resolve(null);
    BUSY = true;
    var out = { ok: 0, orig: 0, fail: 0 }, rounds = 0, gap = opt.gap == null ? 1500 : opt.gap;
    function round() {
      if (rounds++ >= 20) return Promise.resolve();
      return rpcSafe('deep_scan_batch', { p_limit: 10 }).then(function (list) {
        if (!Array.isArray(list) || !list.length) return;
        var i = 0;
        function next() {
          if (i >= list.length) return Promise.resolve();
          return one(list[i++]).then(function (k) { out[k] = (out[k] || 0) + 1; }).then(function () { return wait(gap); }).then(next);
        }
        return next().then(round);
      });
    }
    return round().then(function () {
      BUSY = false;
      ['ok', 'orig', 'fail'].forEach(function (k) { if (out[k]) rpcSafe('deep_scan_note', { p_kind: 'scan_' + k, p_n: out[k] }); });
      return out;
    }, function () { BUSY = false; rpcSafe('deep_scan_note', { p_kind: 'scan_err', p_n: 1 }); return out; });
  }
  function daily() {
    var d = today();
    try { if (localStorage.getItem(KEY) === d) return Promise.resolve(null); localStorage.setItem(KEY, d); } catch (e) { /* 그대로 */ }
    return run().then(function (out) { if (out && (out.ok || out.orig || out.fail)) console.info('[deep-scan] 보정본', out.ok, '· 원본 사용', out.orig, '· 실패', out.fail); return out; });
  }
  global.DeepScan = { run: run, daily: daily, _one: one };
})(window);
