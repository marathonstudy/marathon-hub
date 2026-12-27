/* ============================================================
   qr.js — QR 코드 그림 (20261227k · 배부용 인쇄본)
   · 바깥 서버 없이 브라우저 안에서 만든다 — 주소가 어디에도 보내지지 않는다 (학생별 러닝노트 링크도 인쇄 순간에만)
   · 바이트 모드(UTF-8) · 오류 고침 M · 버전 1~40 중 들어가는 가장 작은 것 · 마스크 8가지 중 벌점이 가장 낮은 것 (QR 표준 ISO/IEC 18004)
   · MiniQR.svg(글, 픽셀) → <svg> 글자 · MiniQR.matrix(글) → { size, dark(x, y) }
   ============================================================ */
(function (global) {
  'use strict';

  /* 버전마다 — 묶음 하나의 오류 고침 글자 수 · 묶음 수 (오류 고침 M) */
  var ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
  var BLK_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];
  var ECL_BITS = 0;   /* M */

  function rawModules(v) {
    var r = (16 * v + 128) * v + 64;
    if (v >= 2) { var na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; }
    return r;
  }
  function dataCodewords(v) { return Math.floor(rawModules(v) / 8) - ECC_M[v] * BLK_M[v]; }

  /* GF(256) 곱셈 · 리드-솔로몬 */
  function mul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; }
    return z & 0xFF;
  }
  function rsDivisor(deg) {
    var r = [], root = 1, i, j;
    for (i = 0; i < deg - 1; i++) r.push(0);
    r.push(1);
    for (i = 0; i < deg; i++) {
      for (j = 0; j < r.length; j++) { r[j] = mul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
      root = mul(root, 0x02);
    }
    return r;
  }
  function rsRemainder(data, div) {
    var r = div.map(function () { return 0; });
    data.forEach(function (b) {
      var f = b ^ r.shift();
      r.push(0);
      div.forEach(function (c, i) { r[i] ^= mul(c, f); });
    });
    return r;
  }

  function utf8(s) {
    var out = [], t = unescape(encodeURIComponent(String(s == null ? '' : s)));
    for (var i = 0; i < t.length; i++) out.push(t.charCodeAt(i));
    return out;
  }

  function encode(text) {
    var bytes = utf8(text), ver, cap, i;
    for (ver = 1; ver <= 40; ver++) {
      cap = dataCodewords(ver) * 8;
      var need = 4 + (ver <= 9 ? 8 : 16) + bytes.length * 8;
      if (need <= cap) break;
    }
    if (ver > 40) throw new Error('QR 에 넣기에 너무 긴 글입니다');
    /* 비트 줄 */
    var bits = [];
    function put(val, len) { for (var k = len - 1; k >= 0; k--) bits.push((val >>> k) & 1); }
    put(4, 4);
    put(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach(function (b) { put(b, 8); });
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var data = [];
    for (i = 0; i < bits.length; i += 8) {
      var b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    /* 묶음으로 나누고 오류 고침 붙여 섞기 */
    var nb = BLK_M[ver], el = ECC_M[ver], raw = Math.floor(rawModules(ver) / 8);
    var nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = rsDivisor(el), blocks = [], k2 = 0;
    for (i = 0; i < nb; i++) {
      var dat = data.slice(k2, k2 + shortLen - el + (i < nShort ? 0 : 1));
      k2 += dat.length;
      var ecc = rsRemainder(dat, div);
      if (i < nShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    var all = [];
    for (i = 0; i < blocks[0].length; i++) {
      blocks.forEach(function (bl, j) { if (i !== shortLen - el || j >= nShort) all.push(bl[i]); });
    }
    return { ver: ver, cw: all };
  }

  function build(text) {
    var en = encode(text), ver = en.ver, size = ver * 4 + 17;
    var mod = [], fn = [], y, x, i;
    for (y = 0; y < size; y++) { mod.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    function setF(x, y, d) { mod[y][x] = !!d; fn[y][x] = true; }
    /* 시간 줄 */
    for (i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
    /* 찾기 무늬 */
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) setF(xx, yy, d !== 2 && d !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    /* 맞춤 무늬 */
    var pos = [];
    if (ver > 1) {
      var na = Math.floor(ver / 7) + 2, step = Math.floor((ver * 8 + na * 3 + 5) / (na * 4 - 4)) * 2;
      pos = [6];
      for (var p = size - 7; pos.length < na; p -= step) pos.splice(1, 0, p);
    }
    pos.forEach(function (a, ia) {
      pos.forEach(function (b, ib) {
        if ((ia === 0 && ib === 0) || (ia === 0 && ib === pos.length - 1) || (ia === pos.length - 1 && ib === 0)) return;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) setF(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      });
    });
    /* 형식 정보 자리(임시) · 버전 정보 */
    function drawFormat(mask) {
      var d = (ECL_BITS << 3) | mask, rem = d;
      for (var k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bits = ((d << 10) | rem) ^ 0x5412;
      function g(n) { return ((bits >>> n) & 1) !== 0; }
      for (k = 0; k <= 5; k++) setF(8, k, g(k));
      setF(8, 7, g(6)); setF(8, 8, g(7)); setF(7, 8, g(8));
      for (k = 9; k < 15; k++) setF(14 - k, 8, g(k));
      for (k = 0; k < 8; k++) setF(size - 1 - k, 8, g(k));
      for (k = 8; k < 15; k++) setF(8, size - 15 + k, g(k));
      setF(8, size - 8, true);
    }
    drawFormat(0);
    if (ver >= 7) {
      var rem = ver;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = (ver << 12) | rem;
      for (i = 0; i < 18; i++) {
        var bit = ((vb >>> i) & 1) !== 0, a = size - 11 + i % 3, b = Math.floor(i / 3);
        setF(a, b, bit); setF(b, a, bit);
      }
    }
    /* 글자 넣기 (지그재그) */
    var cw = en.cw, n = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var jj = 0; jj < 2; jj++) {
          x = right - jj;
          var up = ((right + 1) & 2) === 0;
          y = up ? size - 1 - vert : vert;
          if (!fn[y][x] && n < cw.length * 8) { mod[y][x] = ((cw[n >>> 3] >>> (7 - (n & 7))) & 1) !== 0; n++; }
        }
      }
    }
    /* 마스크 고르기 */
    function maskBit(m, x, y) {
      switch (m) {
        case 0: return (x + y) % 2 === 0;
        case 1: return y % 2 === 0;
        case 2: return x % 3 === 0;
        case 3: return (x + y) % 3 === 0;
        case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
        case 5: return x * y % 2 + x * y % 3 === 0;
        case 6: return (x * y % 2 + x * y % 3) % 2 === 0;
        default: return ((x + y) % 2 + x * y % 3) % 2 === 0;
      }
    }
    function applyMask(m) {
      for (var yy = 0; yy < size; yy++) for (var xx = 0; xx < size; xx++) if (!fn[yy][xx] && maskBit(m, xx, yy)) mod[yy][xx] = !mod[yy][xx];
    }
    function addHist(len, h) { if (h[0] === 0) len += size; h.pop(); h.unshift(len); }
    function countPat(h) {
      var q = h[1], core = q > 0 && h[2] === q && h[3] === q * 3 && h[4] === q && h[5] === q;
      return (core && h[0] >= q * 4 && h[6] >= q ? 1 : 0) + (core && h[6] >= q * 4 && h[0] >= q ? 1 : 0);
    }
    function termCount(color, len, h) { if (color) { addHist(len, h); len = 0; } len += size; addHist(len, h); return countPat(h); }
    function penalty() {
      var r = 0, yy, xx, color, run, h, dark = 0;
      for (yy = 0; yy < size; yy++) {
        color = false; run = 0; h = [0, 0, 0, 0, 0, 0, 0];
        for (xx = 0; xx < size; xx++) {
          if (mod[yy][xx] === color) { run++; if (run === 5) r += 3; else if (run > 5) r++; }
          else { addHist(run, h); if (!color) r += countPat(h) * 40; color = mod[yy][xx]; run = 1; }
        }
        r += termCount(color, run, h) * 40;
      }
      for (xx = 0; xx < size; xx++) {
        color = false; run = 0; h = [0, 0, 0, 0, 0, 0, 0];
        for (yy = 0; yy < size; yy++) {
          if (mod[yy][xx] === color) { run++; if (run === 5) r += 3; else if (run > 5) r++; }
          else { addHist(run, h); if (!color) r += countPat(h) * 40; color = mod[yy][xx]; run = 1; }
        }
        r += termCount(color, run, h) * 40;
      }
      for (yy = 0; yy < size - 1; yy++) for (xx = 0; xx < size - 1; xx++) {
        var c = mod[yy][xx];
        if (c === mod[yy][xx + 1] && c === mod[yy + 1][xx] && c === mod[yy + 1][xx + 1]) r += 3;
      }
      for (yy = 0; yy < size; yy++) for (xx = 0; xx < size; xx++) if (mod[yy][xx]) dark++;
      var total = size * size;
      r += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
      return r;
    }
    var best = 0, bestP = Infinity;
    for (var m = 0; m < 8; m++) {
      applyMask(m); drawFormat(m);
      var pp = penalty();
      if (pp < bestP) { bestP = pp; best = m; }
      applyMask(m);
    }
    applyMask(best); drawFormat(best);
    return { size: size, ver: ver, mask: best, dark: function (x, y) { return x >= 0 && y >= 0 && x < size && y < size && mod[y][x]; } };
  }

  /* <svg> — 둘레 여백 2칸 · 검은 칸만 한 줄 경로 */
  function svg(text, px, label) {
    var q = build(text), Q = 2, n = q.size + Q * 2, d = '';
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.dark(x, y)) d += 'M' + (x + Q) + ' ' + (y + Q) + 'h1v1h-1z';
    var e = function (v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" width="' + (px || 96) + '" height="' + (px || 96) + '" shape-rendering="crispEdges" role="img" aria-label="' + e(label || 'QR 코드') + '">' +
      '<rect width="' + n + '" height="' + n + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  global.MiniQR = { matrix: build, svg: svg };
})(typeof window !== 'undefined' ? window : globalThis);
