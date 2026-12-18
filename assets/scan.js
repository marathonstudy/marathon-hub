/* ============================================================
   scan.js — 필기 사진 「스캔처럼」 보정 · 흐림 정도 (20261219m · 정밀 분석 2차)

   쓰는 곳
     - 코치룸(직원 브라우저) admin/deep-scan.js — 하루 한 번 · 사진마다 한 번만 만들어 보관함 sub-scan 에 저장(원본은 그대로)
     - 시험(node) · 비교 이미지 만들기(Chrome)
   순수 계산만(화면 · 네트워크 없음) — 입력 · 출력은 { data: RGBA, width, height }

   Scan.process(img, opt) → { ok, img, reason, quad, crop, blur, ow, oh }
     1) 종이 찾기 — 작게 줄인 그림에서 밝고(오츠 기준) 색이 옅은 점 → 닫기(구멍 메우기) → 가장 큰 덩어리 → 네 모서리
        덩어리가 그림의 30% 미만 · 모서리 각이 이상하면 자르지 않음(전체 그대로) · 97% 이상이면 이미 꽉 참
     2) 반듯하게 — 네 모서리 → 직사각형(원근 펴기 · 양선형) · 긴 변 opt.long(기본 2000px · 원본보다 크게는 안 함)
     3) 그림자 지우기 · 바탕 하얗게 — 칸(블록)마다 밝은 값(바탕) → 부드럽게 → 점마다 나눔(채널마다 · 그림자 · 누런 빛 함께 지움)
     4) 글씨 진하게 — 밝기 곡선(바탕 → 흰색 · 글씨 → 더 진하게) · 색 펜 · 형광펜(채도 있는 점)은 색을 살림(색상 그대로 · 채도 조금 올림)
     5) 확인 — 진한 점 비율이 0.1% 미만이거나 45% 넘으면 실패(원본 사용)
   Scan.blur(img) → 0 ~ 100 (높을수록 선명) — 긴 변 1000px 회색 · 라플라시안 절댓값 상위 1% 평균(글씨 가장자리의 날카로움)
     Scan.BLUR_MIN 미만이면 「초점이 크게 나간 사진」 — 순간 포착 · 갤러리 대표에서 빼고 갤러리 뒤쪽으로(서버가 b 표시)
   ============================================================ */
(function (global) {
  'use strict';

  var BLUR_MIN = 12;

  function lumOf(r, g, b) { return 0.299 * r + 0.587 * g + 0.114 * b; }

  /* 줄이기(넓이 평균) — RGBA → { r, g, b, w, h } Float32 */
  function shrink(img, long) {
    var k = Math.min(1, long / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    var r = new Float32Array(w * h), g = new Float32Array(w * h), b = new Float32Array(w * h), n = new Float32Array(w * h), d = img.data, W = img.width, H = img.height;
    for (var y = 0; y < H; y++) {
      var yy = Math.min(h - 1, Math.floor(y * h / H));
      for (var x = 0; x < W; x++) {
        var xx = Math.min(w - 1, Math.floor(x * w / W)), i = (y * W + x) * 4, j = yy * w + xx;
        r[j] += d[i]; g[j] += d[i + 1]; b[j] += d[i + 2]; n[j]++;
      }
    }
    for (var q = 0; q < w * h; q++) { var c = n[q] || 1; r[q] /= c; g[q] /= c; b[q] /= c; }
    return { r: r, g: g, b: b, w: w, h: h, k: w / W };
  }
  function otsu(vals) {
    var hist = new Float64Array(256), n = vals.length, i;
    for (i = 0; i < n; i++) hist[Math.max(0, Math.min(255, Math.round(vals[i])))]++;
    var sum = 0; for (i = 0; i < 256; i++) sum += i * hist[i];
    var sB = 0, wB = 0, best = 0, t = 128;
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      var wF = n - wB; if (!wF) break;
      sB += i * hist[i];
      var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; t = i; }
    }
    return t;
  }
  function morph(m, w, h, grow) {
    var o = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var v = grow ? 0 : 1;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        var X = x + dx, Y = y + dy, s = X < 0 || Y < 0 || X >= w || Y >= h ? 0 : m[Y * w + X];
        if (grow ? s : !s) { v = grow ? 1 : 0; }
      }
      o[y * w + x] = v;
    }
    return o;
  }
  /* 가장 큰 덩어리(4방향) */
  function biggest(m, w, h) {
    var lab = new Int32Array(w * h), best = 0, bestN = 0, id = 0, st = new Int32Array(w * h);
    for (var s = 0; s < w * h; s++) {
      if (!m[s] || lab[s]) continue;
      id++; var top = 0, n = 0; st[top++] = s; lab[s] = id;
      while (top) {
        var p = st[--top]; n++;
        var x = p % w, y = (p - x) / w;
        if (x > 0 && m[p - 1] && !lab[p - 1]) { lab[p - 1] = id; st[top++] = p - 1; }
        if (x < w - 1 && m[p + 1] && !lab[p + 1]) { lab[p + 1] = id; st[top++] = p + 1; }
        if (y > 0 && m[p - w] && !lab[p - w]) { lab[p - w] = id; st[top++] = p - w; }
        if (y < h - 1 && m[p + w] && !lab[p + w]) { lab[p + w] = id; st[top++] = p + w; }
      }
      if (n > bestN) { bestN = n; best = id; }
    }
    return { lab: lab, id: best, n: bestN };
  }
  function angleOk(q) {
    for (var i = 0; i < 4; i++) {
      var a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
      var v1x = a[0] - b[0], v1y = a[1] - b[1], v2x = c[0] - b[0], v2y = c[1] - b[1];
      var l = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y); if (!l) return false;
      var ang = Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / l))) * 180 / Math.PI;
      if (ang < 55 || ang > 125) return false;
    }
    return true;
  }
  function polyArea(q) { var s = 0; for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; }

  /* 1) 종이 찾기 — 돌려줌: { quad: [[x,y]×4](원본 좌표 · 왼위 · 오위 · 오아래 · 왼아래), crop: true | false, why } */
  function findPaper(img) {
    var S = shrink(img, 360), w = S.w, h = S.h, N = w * h, L = new Float32Array(N), m = new Uint8Array(N), i;
    for (i = 0; i < N; i++) L[i] = lumOf(S.r[i], S.g[i], S.b[i]);
    var t = otsu(L);
    for (i = 0; i < N; i++) {
      var mx = Math.max(S.r[i], S.g[i], S.b[i]), mn = Math.min(S.r[i], S.g[i], S.b[i]);
      m[i] = L[i] > t && (mx ? (mx - mn) / mx : 0) < 0.35 ? 1 : 0;
    }
    for (i = 0; i < 3; i++) m = morph(m, w, h, true);
    for (i = 0; i < 3; i++) m = morph(m, w, h, false);
    var full = [[0, 0], [img.width, 0], [img.width, img.height], [0, img.height]];
    var B = biggest(m, w, h);
    if (B.n < N * 0.3) return { quad: full, crop: false, why: 'small' };
    if (B.n > N * 0.97) return { quad: full, crop: false, why: 'full' };
    var tl = null, tr = null, br = null, bl = null, a = Infinity, b = -Infinity, c = -Infinity, d = Infinity;
    for (i = 0; i < N; i++) {
      if (B.lab[i] !== B.id) continue;
      var x = i % w, y = (i - x) / w, s = x + y, df = x - y;
      if (s < a) { a = s; tl = [x, y]; }
      if (s > b) { b = s; br = [x + 1, y + 1]; }
      if (df > c) { c = df; tr = [x + 1, y]; }
      if (df < d) { d = df; bl = [x, y + 1]; }
    }
    var q = [tl, tr, br, bl].map(function (p) { return [Math.min(img.width, p[0] / S.k), Math.min(img.height, p[1] / S.k)]; });
    if (!angleOk(q)) return { quad: full, crop: false, why: 'angle' };
    if (polyArea(q) < img.width * img.height * 0.3) return { quad: full, crop: false, why: 'area' };
    /* 가장자리 책상 줄이 남지 않게 — 가운데 쪽으로 1% */
    var cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    q = q.map(function (p) { return [p[0] + (cx - p[0]) * 0.012, p[1] + (cy - p[1]) * 0.012]; });
    return { quad: q, crop: true, why: '' };
  }

  /* 사각형(0,0)-(W,H) → quad 원근 변환 계수 */
  function homography(W, H, q) {
    var x0 = q[0][0], y0 = q[0][1], x1 = q[1][0], y1 = q[1][1], x2 = q[2][0], y2 = q[2][1], x3 = q[3][0], y3 = q[3][1];
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    var den = dx1 * dy2 - dx2 * dy1, g = den ? (dx3 * dy2 - dx2 * dy3) / den : 0, hh = den ? (dx1 * dy3 - dx3 * dy1) / den : 0;
    var A = x1 - x0 + g * x1, B = x3 - x0 + hh * x3, C = x0, D = y1 - y0 + g * y1, E = y3 - y0 + hh * y3, F = y0;
    return function (u, v) { var s = u / W, t = v / H, z = g * s + hh * t + 1; return [(A * s + B * t + C) / z, (D * s + E * t + F) / z]; };
  }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

  /* 2) 반듯하게 — quad 를 W×H 로 */
  function warp(img, q, long) {
    var wTop = dist(q[0], q[1]), wBot = dist(q[3], q[2]), hL = dist(q[0], q[3]), hR = dist(q[1], q[2]);
    var W0 = (wTop + wBot) / 2, H0 = (hL + hR) / 2, k = Math.min(1, long / Math.max(W0, H0));
    var W = Math.max(1, Math.round(W0 * k)), H = Math.max(1, Math.round(H0 * k)), map = homography(W, H, q);
    var out = new Uint8ClampedArray(W * H * 4), d = img.data, IW = img.width, IH = img.height;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var p = map(x + 0.5, y + 0.5), sx = Math.max(0, Math.min(IW - 1.001, p[0] - 0.5)), sy = Math.max(0, Math.min(IH - 1.001, p[1] - 0.5));
      var x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, i00 = (y0 * IW + x0) * 4, i10 = i00 + 4, i01 = i00 + IW * 4, i11 = i01 + 4, o = (y * W + x) * 4;
      if (x0 + 1 >= IW) i10 = i00;
      if (y0 + 1 >= IH) { i01 = i00; i11 = i10; }
      for (var c = 0; c < 3; c++) out[o + c] = (d[i00 + c] * (1 - fx) + d[i10 + c] * fx) * (1 - fy) + (d[i01 + c] * (1 - fx) + d[i11 + c] * fx) * fy;
      out[o + 3] = 255;
    }
    return { data: out, width: W, height: H };
  }

  /* 3) 바탕(채널마다) — 블록마다 밝은 쪽 값(상위 10%) → 상자 흐림 두 번 → 점마다 양선형 */
  function background(img, ch) {
    var W = img.width, H = img.height, bs = Math.max(8, Math.round(Math.max(W, H) / 60)), gw = Math.ceil(W / bs), gh = Math.ceil(H / bs), grid = new Float32Array(gw * gh), d = img.data;
    var buf = [];
    for (var gy = 0; gy < gh; gy++) for (var gx = 0; gx < gw; gx++) {
      buf.length = 0;
      for (var y = gy * bs; y < Math.min(H, gy * bs + bs); y += 2) for (var x = gx * bs; x < Math.min(W, gx * bs + bs); x += 2) buf.push(d[(y * W + x) * 4 + ch]);
      buf.sort(function (a, b) { return b - a; });
      grid[gy * gw + gx] = buf.length ? buf[Math.floor(buf.length * 0.1)] : 255;
    }
    for (var pass = 0; pass < 2; pass++) {
      var t = new Float32Array(gw * gh);
      for (var yy = 0; yy < gh; yy++) for (var xx = 0; xx < gw; xx++) {
        var s = 0, n = 0;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) { var X = xx + dx, Y = yy + dy; if (X >= 0 && Y >= 0 && X < gw && Y < gh) { s += grid[Y * gw + X]; n++; } }
        t[yy * gw + xx] = s / n;
      }
      grid = t;
    }
    return { at: function (x, y) {
      var fx = Math.max(0, Math.min(gw - 1.001, x / bs - 0.5)), fy = Math.max(0, Math.min(gh - 1.001, y / bs - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
      var x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1);
      return (grid[y0 * gw + x0] * (1 - ax) + grid[y0 * gw + x1] * ax) * (1 - ay) + (grid[y1 * gw + x0] * (1 - ax) + grid[y1 * gw + x1] * ax) * ay;
    } };
  }

  /* 3 · 4) 바탕 하얗게 · 글씨 진하게 · 색 살리기 */
  function clean(img) {
    var W = img.width, H = img.height, d = img.data, out = new Uint8ClampedArray(d.length), bg = [background(img, 0), background(img, 1), background(img, 2)], dark = 0;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var i = (y * W + x) * 4, n = [0, 0, 0];
      for (var c = 0; c < 3; c++) n[c] = Math.min(1, d[i + c] / Math.max(40, bg[c].at(x, y)));
      var L = 0.299 * n[0] + 0.587 * n[1] + 0.114 * n[2], mx = Math.max(n[0], n[1], n[2]), mn = Math.min(n[0], n[1], n[2]), sat = mx ? (mx - mn) / mx : 0;
      var f;
      if (sat > 0.18) {                                       /* 색 펜 · 형광펜 — 색 그대로 · 채도 조금 올림 · 밝기는 덜 건드림 */
        var tgtL = Math.min(1, Math.pow(L, 1.15));
        f = L ? tgtL / L : 0;
        for (c = 0; c < 3; c++) { var v = n[c] * f, gray = tgtL; out[i + c] = Math.max(0, Math.min(255, (gray + (v - gray) * 1.25) * 255)); }
      } else {
        var t = L >= 0.86 ? 1 : Math.pow(Math.max(0, L / 0.86), 1.7);
        f = L ? t / L : 0;
        for (c = 0; c < 3; c++) out[i + c] = Math.max(0, Math.min(255, n[c] * f * 255));
        if (t < 0.5) dark++;
      }
      out[i + 3] = 255;
    }
    return { img: { data: out, width: W, height: H }, dark: dark / (W * H), dense: density(d, W, H, bg) };
  }

  /* 빼곡함 0 ~ 100 (20261219n) — 종이를 정사각 칸(긴 변 40칸)으로 나눠 필기가 있는 칸의 비율
     칸마다 가장 「손이 간」 표시로 셈: 색 펜 · 형광펜(채도 높음) 1 · 연필 · 회색 손글씨(중간 밝기) 0.8 · 검은 글자만(인쇄일 가능성 큼) 0.35
     바탕은 그림자를 지운 밝기(background)로 나눈 값 · 가장자리 2% 는 셈하지 않음(종이 끝 그림자) */
  function density(d, W, H, bg) {
    var cs = Math.max(4, Math.round(Math.max(W, H) / 40)), nx = Math.ceil(W / cs), ny = Math.ceil(H / cs), C = nx * ny;
    var col = new Uint16Array(C), gry = new Uint16Array(C), blk = new Uint16Array(C), tot = new Uint16Array(C);
    var mx0 = Math.floor(W * 0.02), my0 = Math.floor(H * 0.02);
    for (var y = my0; y < H - my0; y += 2) for (var x = mx0; x < W - mx0; x += 2) {
      var i = (y * W + x) * 4, n0 = Math.min(1, d[i] / Math.max(40, bg[0].at(x, y))), n1 = Math.min(1, d[i + 1] / Math.max(40, bg[1].at(x, y))), n2 = Math.min(1, d[i + 2] / Math.max(40, bg[2].at(x, y)));
      var L = 0.299 * n0 + 0.587 * n1 + 0.114 * n2, mx = Math.max(n0, n1, n2), mn = Math.min(n0, n1, n2), sat = mx ? (mx - mn) / mx : 0, c = Math.floor(y / cs) * nx + Math.floor(x / cs);
      tot[c]++;
      if (sat > 0.25 && L < 0.93) col[c]++;
      else if (L < 0.35) blk[c]++;
      else if (L < 0.72) gry[c]++;
    }
    var s = 0, used = 0;
    for (var k = 0; k < C; k++) {
      if (!tot[k]) continue;
      used++;
      var t = tot[k];
      if (col[k] / t >= 0.02) s += 1;
      else if (gry[k] / t >= 0.03 && gry[k] >= blk[k]) s += 0.8;
      else if ((blk[k] + gry[k]) / t >= 0.03) s += 0.35;
    }
    return used ? Math.round(1000 * s / used) / 10 : 0;
  }

  /* 흐림 정도 0 ~ 100 — 긴 변 1000px 회색 · |라플라시안| 상위 1% 평균 (높을수록 선명) */
  function blur(img) {
    var S = shrink(img, 1000), w = S.w, h = S.h, G = new Float32Array(w * h), i;
    for (i = 0; i < w * h; i++) G[i] = lumOf(S.r[i], S.g[i], S.b[i]);
    var vals = [];
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
      var p = y * w + x;
      vals.push(Math.abs(4 * G[p] - G[p - 1] - G[p + 1] - G[p - w] - G[p + w]));
    }
    if (!vals.length) return 0;
    vals.sort(function (a, b) { return b - a; });
    var n = Math.max(1, Math.floor(vals.length * 0.01)), s = 0;
    for (i = 0; i < n; i++) s += vals[i];
    return Math.round(Math.min(100, s / n / 4) * 10) / 10;
  }

  function process(img, opt) {
    opt = opt || {};
    var long = opt.long || 2000, b = blur(img), P = findPaper(img);
    var flat = warp(img, P.quad, Math.min(long, Math.max(img.width, img.height)));
    var C = clean(flat);
    var bad = C.dark < 0.001 ? 'blank' : C.dark > 0.45 ? 'dark' : '';
    return { ok: !bad, img: bad ? null : C.img, reason: bad || P.why, quad: P.quad, crop: P.crop, blur: b, ow: img.width, oh: img.height, dark: Math.round(C.dark * 10000) / 10000, dense: bad ? null : C.dense };
  }

  global.Scan = { process: process, blur: blur, findPaper: findPaper, warp: warp, clean: clean, density: density, BLUR_MIN: BLUR_MIN, _otsu: otsu };
})(typeof window !== 'undefined' ? window : globalThis);
