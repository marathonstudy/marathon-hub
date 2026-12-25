// pdf-cover — PDF 대표 쪽 다시 고르기 · 사진 해설 쪽 표시를 서버에서 (20261225b · migration-211 → 20261225c · migration-212)
//    예전(20261224g · migration-208): 코치룸 브라우저가 밤에 열려 있어야만 하룻밤 100 ~ 300개 → 2 ~ 5개월 · 브라우저를 닫으면 멈춤
//    20261225b: 예약이 한 회차에 3 ~ 4번을 한꺼번에 부르고(12초씩 기다려 시작) 한 번에 PDF 하나를 끝까지(최대 20쪽) 그림
//    20261225c — 546(계산 한도) 원인 고침
//      ① 한꺼번에 부른 요청이 같은 일꾼(worker)에 몰려 겹쳐 돌면 계산 시간 · 메모리를 나눠 씀(sub-view 미리보기가 20261222l 에 겪은 것과 같음)
//         → 예약은 한 번에 한 요청만(20초마다 · 5분 중 1 · 4분째) · 일꾼 안에서는 한 번에 하나씩(앞 요청이 끝나야 시작) · 계산 시간은 일꾼 전체로 셈
//      ② 사진을 찍어 만든 PDF 는 쪽마다 큰 사진을 풀어 쪽당 0.05 ~ 0.2초 + 엔진 준비 0.2 ~ 0.5초 — 20쪽을 한 요청에 그리면 2초를 넘김
//         (예전 SCAN_MS 1.2초는 쪽 그리기만 셌고 엔진 준비 · 600px 그리기 · JPEG 를 세지 않았음)
//         → 한 요청의 계산 시간(엔진 준비 · 쪽 그리기 · 색 세기 · JPEG · 사진 풀기 모두) CPU_MS 안에서만 · 남은 쪽은 이어서(cover_facts · cover_next 에 쪽별 값 저장)
//      ③ 단계 기록 — fn_runs(migration-197)에 시작 · 단계(받기 fetch · 그리기 draw · JPEG · 저장 save · 사진 photo) · 메모리 · 끝
//         546 으로 끊긴 요청은 끝 없이 단계만 남음 → check-pdf-cover-1224.sql 이 어느 단계에서 끊겼는지 셈
//    20261225j(migration-219) — 표지 필기량(AI · king-pick)이 낮으면 SQL 이 다시 그릴 차례로 돌려놓음: avoid(이미 본 쪽은 빼고 고름 · 남은 쪽이 없으면 nomore)
//                               · want(쪽 미리보기 · 본 쪽 중 필기량 가장 높은 쪽 — 색 세기 없이 그 쪽만 그림)
//    사진(정밀 분석 사진 카드 · 풀이 흔적 대표) — 미리보기(600px)로 208 과 같은 색 세기 → 보라 바탕 18% 이상이면 해설 쪽(photo_solv) · 대표 고를 때 뒤로
//    원본 PDF · 사진은 읽기만(고치거나 지우지 않음) · 헤더 x-cron-key(note_cron_secret) 만
// deno-lint-ignore-file no-explicit-any
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const admin = (h: Record<string, string> = {}) => ({ apikey: env("SUPABASE_SERVICE_ROLE_KEY"), Authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"), ...h });
const APP_BASE = "https://marathonstudy.com", BUCKET = "sub-thumbs", MAX_SRC = 15_000_000, MAX_THUMB = 300_000, MAX_PHOTO = 1_500_000;
/* CPU_MS — 한 요청(일꾼 전체)이 재서 쓰는 계산 시간 · 한도 2초에서 재지 못하는 일(받은 PDF 복사 · 문서 열기 · JSON)을 넉넉히 남김
   PHOTO_MS — 그중 사진 해설 쪽 표시에 쓰는 몫 · RESERVE — 대표 쪽 600px 그리기 + JPEG 몫(마지막 쪽 시간 × 2 + 80ms) */
export const CV = { SCAN: 20, SMALL: 320, BIG: 600, HAND_MIN: 0.0015, PURPLE: 0.18, CPU_MS: 1000, PHOTO_MS: 300, HAND_MS: 300, N_MAX: 4, PHOTO_MAX: 12, SOLV: /정답\s*및\s*해설|1일\s*1\s*코칭의\s*힘/ };

async function rpc(name: string, args: Record<string, unknown>): Promise<Any> {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, { method: "POST", headers: admin({ "Content-Type": "application/json" }), body: JSON.stringify(args) });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}
/* 앱 제출물 주소만(sub-view 와 같은 규칙) */
export function absUrl(u: unknown): string {
  const s = String(u ?? "").trim();
  if (!s || /[\s"'<>]/.test(s) || s.length > 400) return "";
  if (/^\/(objects|uploads)\//.test(s)) return APP_BASE + s;
  try { const x = new URL(s); return x.protocol === "https:" && /(^|\.)marathonstudy\.com$/.test(x.hostname) ? x.toString() : ""; } catch { return ""; }
}
async function fetchPdf(url: string, ms = 20000): Promise<{ buf: Uint8Array | null; why: string }> {
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(t);
    if (r.status === 404 || r.status === 410) return { buf: null, why: "gone" };
    if (!r.ok) return { buf: null, why: "http" };
    const len = Number(r.headers.get("content-length") || 0);
    if (len && len > MAX_SRC) { try { await r.body?.cancel(); } catch { /* 그대로 */ } return { buf: null, why: "too_big" }; }
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.byteLength) return { buf: null, why: "http" };
    if (buf.byteLength > MAX_SRC) return { buf: null, why: "too_big" };
    if (!(buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46)) return { buf: null, why: "format" };   /* %PDF */
    return { buf, why: "" };
  } catch { return { buf: null, why: "timeout" }; }
}
async function upload(path: string, jpeg: Uint8Array): Promise<boolean> {
  const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST", headers: admin({ "Content-Type": "image/jpeg", "x-upsert": "true", "Cache-Control": "max-age=31536000" }), body: jpeg,
  });
  return r.ok;
}
/* 미리보기 보관함의 600px 사진 받기(읽기만) */
async function thumbGet(path: string): Promise<Uint8Array | null> {
  if (!/^[0-9a-f-]{36}\/[\w.-]{1,60}\.jpg$/.test(path)) return null;
  try {
    const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/authenticated/${BUCKET}/${path}`, { headers: admin() });
    if (!r.ok) return null;
    const b = new Uint8Array(await r.arrayBuffer());
    return b.byteLength && b.byteLength <= MAX_PHOTO ? b : null;
  } catch { return null; }
}

/* ---------- 208 과 같은 기준(assets/sub-view.js colorFacts · coverChoose 를 그대로 옮김) ---------- */
function hueOf(r: number, g: number, b: number, mx: number, s: number) {
  let h = mx === r ? ((g - b) / s) % 6 : mx === g ? (b - r) / s + 2 : (r - g) / s + 4;
  h *= 60; return h < 0 ? h + 360 : h;
}
export function colorFacts(d: Uint8Array | Uint8ClampedArray) {
  let n = 0, hl = 0, red = 0, blue = 0, pu = 0, ink = 0;
  for (let i = 0; i + 2 < d.length; i += 8) {
    const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx - mn; n++;
    if (s < 12) { if (mx < 130) ink++; continue; }
    const h = hueOf(r, g, b, mx, s);
    if (h >= 250 && h < 300) { pu++; continue; }
    if (s < 45) { if (mx < 130) ink++; continue; }
    if (h >= 20 && h < 70 && mx > 170) { hl++; continue; }
    if (h >= 70 && h < 160 && g > 150) { hl++; continue; }
    if (h >= 300 && h < 340 && r > 190) { hl++; continue; }
    if ((h >= 340 || h < 20) && r > 120 && s > 70) { red++; continue; }
    if (h >= 195 && h < 250 && b > 100 && s > 50) { blue++; continue; }
    if (mx < 130) ink++;
  }
  n = n || 1;
  return { hand: (hl + 1.5 * red + 1.5 * blue) / n, ink: ink / n, purple: pu / n, hl: hl / n, red: red / n, blue: blue / n };
}
type Pg = { pg: number; hand: number; ink: number; purple: number; head: string; sol?: boolean };
export function isSolution(p: Pg, head: string) { return p.purple >= CV.PURPLE || CV.SOLV.test(head || ""); }
export function coverChoose(pages: Pg[], ai: number) {
  if (!pages.length) return { pg: 1, by: "hand", skip: 0, hand: 0 };
  pages.forEach((p) => { p.sol = isSolution(p, p.head); });
  let ok = pages.filter((p) => !p.sol);
  if (!ok.length) { pages.forEach((p) => { p.sol = p.purple >= CV.PURPLE; }); ok = pages.filter((p) => !p.sol); }
  const skip = ok.length ? pages.length - ok.length : 0;
  if (!ok.length) ok = pages;
  let best = ok.slice().sort((x, y) => (y.hand - x.hand) || (x.pg - y.pg))[0];
  if (best.hand < CV.HAND_MIN) best = ok.slice().sort((x, y) => (y.ink - x.ink) || (x.pg - y.pg))[0];
  const a = ai ? ok.filter((p) => p.pg === ai)[0] : null;
  if (a && a !== best && a.hand >= CV.HAND_MIN && a.hand >= best.hand * 0.5) return { pg: a.pg, by: "ai", skip, hand: Math.round(a.hand * 10000) / 10000 };
  return { pg: best.pg, by: best === a ? "ai" : "hand", skip, hand: Math.round(best.hand * 10000) / 10000 };
}
/* ---------- 20261225k(migration-220) — 필기량 = 색 획 비율(AI 없음) ----------
   검정 · 회색 · 흰색이 아닌 색 점(채도 높음)을 2×2 칸으로 모아 이어진 덩어리마다 봄
   빼는 것: 넓고 고른 색 면(교재 머리띠 · 색 박스 · 누런 종이 · 책상) · 곧고 가는 인쇄 줄 · 큰 상자 테두리 · 아주 작은 점
   남는 것(가늘고 불규칙한 색 선 · 동그라미 · 밑줄 · 손글씨 · 형광)의 넓이 비율 r → 필기량 0 ~ 100
   r 이 아주 작으면(연필 · 검정 펜 · 인쇄만) 모름(null) · 보라 바탕 해설 쪽은 0 */
export const HC = { SAT: 45, MXMIN: 70, MIN_A: 3, RULE_THIN: 2, RULE_LONG: 25, FILL_A: 0.01, FILL_R: 0.7, BOX_EDGE: 0.8, BOX_MIN: 20, NONE: 0.0015, FULL: 0.10, DIM: 95 };
export function strokeFacts(d: Uint8Array | Uint8ClampedArray, w: number, h: number) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), N = W * H, m = new Uint8Array(N);
  let lum = 0, ln = 0, pu = 0;
  for (let y = 0; y < H * 2 && y < h; y++) {
    const row = y * w * 4, gy = (y >> 1) * W;
    for (let x = 0; x < W * 2 && x < w; x++) {
      const i = row + x * 4, r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn;
      if ((x & 3) === 0 && (y & 3) === 0) { lum += (r * 3 + g * 6 + b) / 10; ln++; if (sat >= 12) { const hh = hueOf(r, g, b, mx, sat); if (hh >= 250 && hh < 300) pu++; } }
      if (sat >= HC.SAT && mx >= HC.MXMIN) m[gy + (x >> 1)] = 1;
    }
  }
  const purple = ln ? pu / ln : 0, dim = ln ? lum / ln < HC.DIM : false;
  const seen = new Uint8Array(N), st = new Int32Array(N);
  let keep = 0, comps = 0, drop = 0;
  for (let s0 = 0; s0 < N; s0++) {
    if (!m[s0] || seen[s0]) continue;
    let top = 0, a = 0, x0 = W, x1 = -1, y0 = H, y1 = -1; const cells: number[] = [];
    st[top++] = s0; seen[s0] = 1;
    while (top) {
      const c = st[--top], cx = c % W, cy = (c - cx) / W; a++; cells.push(c);
      if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
      if (cx > 0 && m[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; st[top++] = c - 1; }
      if (cx < W - 1 && m[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; st[top++] = c + 1; }
      if (cy > 0 && m[c - W] && !seen[c - W]) { seen[c - W] = 1; st[top++] = c - W; }
      if (cy < H - 1 && m[c + W] && !seen[c + W]) { seen[c + W] = 1; st[top++] = c + W; }
    }
    if (a < HC.MIN_A) continue;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, fill = a / (bw * bh);
    let printed = false;
    if (Math.min(bw, bh) <= HC.RULE_THIN && Math.max(bw, bh) >= HC.RULE_LONG) printed = true;                 /* 곧고 가는 인쇄 줄 */
    else if (a >= N * HC.FILL_A && fill >= HC.FILL_R) printed = true;                                          /* 넓고 고른 색 면 */
    else if (bw >= HC.BOX_MIN && bh >= HC.BOX_MIN && fill < 0.3) {                                             /* 큰 상자 테두리 */
      let edge = 0;
      for (const c of cells) { const cx = c % W, cy = (c - cx) / W; if (cx - x0 <= 2 || x1 - cx <= 2 || cy - y0 <= 2 || y1 - cy <= 2) edge++; }
      if (edge / a >= HC.BOX_EDGE) printed = true;
    }
    if (printed) { drop += a; continue; }
    keep += a; comps++;
  }
  const r = keep / N;
  let hand: number | null;
  if (purple >= CV.PURPLE) hand = 0;
  else if (r < HC.NONE) hand = null;
  else hand = Math.max(1, Math.min(100, Math.round(100 * Math.sqrt(r / HC.FULL))));
  return { hand, r: r4(r), dim, purple: r4(purple), comps, drop: r4(drop / N) };
}
/* 머리글 — 글자가 있는 PDF 만(쪽 글자의 앞부분) · 저장은 「해설 머리글인지」(sv)만 — 쪽 글자 자체는 남기지 않음 */
export function headOf(text: string) { return String(text || "").replace(/\s+/g, " ").trim().slice(0, 160); }
/* 저장용 쪽 값 — { pg, hand, ink, purple, sv } (숫자 · 참거짓만) */
export type Fact = { pg: number; hand: number; ink: number; purple: number; sv: boolean };
const r4 = (v: number) => Math.round((Number(v) || 0) * 10000) / 10000;
export function factOf(pg: number, fx: { hand: number; ink: number; purple: number }, head: string): Fact {
  return { pg, hand: r4(fx.hand), ink: r4(fx.ink), purple: r4(fx.purple), sv: CV.SOLV.test(head || "") };
}
/* 이미 본 쪽(avoid) 빼고 — 남은 쪽이 없으면 null(nomore) */
export function chooseAvoid(facts: Fact[], ai: number, avoid: number[]) {
  const av = new Set((avoid || []).map((v) => Math.round(Number(v))).filter((v) => v >= 1));
  if (!av.size) return chooseFacts(facts, ai);
  const rest = facts.filter((f) => !av.has(f.pg));
  if (!rest.length) return null;
  return chooseFacts(rest, av.has(ai) ? 0 : ai);
}
export function chooseFacts(facts: Fact[], ai: number) {
  return coverChoose(facts.map((f) => ({ pg: f.pg, hand: f.hand, ink: f.ink, purple: f.purple, head: f.sv ? "정답 및 해설" : "" })), ai);
}
/* 볼 쪽 — 앞 20쪽 + AI 가 고른 쪽(20쪽 뒤면) */
export function todoPages(total: number, ai: number): number[] {
  const n = Math.min(total, CV.SCAN), out: number[] = [];
  for (let k = 1; k <= n; k++) out.push(k);
  if (ai > n && ai <= total) out.push(ai);
  return out;
}

/* ---------- 그리기(pdfium WASM · 한 번 불러 다시 씀) · JPEG(jpeg-js) — 시험에서는 globalThis.__pdfium · __jpeg ---------- */
let LIB: Any = null;
async function pdfium(): Promise<Any> {
  if (LIB) return LIB;
  const P: Any = (globalThis as Any).__pdfium ?? (await import("npm:@hyzyla/pdfium@3.0.1/inline")).PDFiumLibrary;
  LIB = await P.init({ disableBase64Warning: true });
  return LIB;
}
async function J(): Promise<Any> { return (globalThis as Any).__jpeg ?? (await import("npm:jpeg-js@0.4.4")).default; }
async function jpegOf(rgba: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const j = await J();
  let out = j.encode({ data: rgba, width: w, height: h }, 72).data;
  if (out.byteLength > MAX_THUMB) out = j.encode({ data: rgba, width: w, height: h }, 50).data;
  return new Uint8Array(out);
}
function draw(page: Any, long: number) {
  const sz = page.getOriginalSize(), k = long / Math.max(sz.originalWidth || 1, sz.originalHeight || 1);
  return page.render({ scale: k, render: "bitmap" });
}

/* 한 PDF 를 한 번에 다 그려 고르기(시험 · 이어 하기 결과와 비교용 — 예약은 pdfOne 으로 나눠 그림) */
export async function chooseCover(buf: Uint8Array, ai: number) {
  const lib = await pdfium();
  let doc: Any = null;
  try {
    try { doc = await lib.loadDocument(buf); } catch { return { ok: false, why: "format" }; }
    const total = doc.getPageCount();
    if (!total) return { ok: false, why: "format" };
    const facts: Fact[] = [];
    for (const k of todoPages(total, ai)) {
      const page = doc.getPage(k - 1);
      try { let head = ""; try { head = headOf(page.getText()); } catch { head = ""; } const r = await draw(page, CV.SMALL); facts.push(factOf(k, colorFacts(r.data), head)); }
      finally { try { page.close(); } catch { /* 그대로 */ } }
    }
    const pick = chooseFacts(facts, ai), page = doc.getPage(pick.pg - 1);
    try { const b = await draw(page, CV.BIG); return { ok: true, pick, jpeg: await jpegOf(b.data, b.width, b.height), w: b.width, h: b.height, pages: total, seen: facts.length }; }
    finally { try { page.close(); } catch { /* 그대로 */ } }
  } catch { return { ok: false, why: "draw" }; }
  finally { try { if (doc) doc.destroy(); } catch { /* 그대로 */ } }
}

/* ---------- 일꾼 안에서 한 번에 하나 · 계산 시간은 일꾼 전체로(sub-view 20261222l 과 같은 방식) ---------- */
export const ISO = { active: 0, cpu: 0 };
let tail: Promise<void> = Promise.resolve();
async function oneAtATime<T>(f: () => Promise<T>): Promise<T> {
  let done!: () => void;
  const mine = new Promise<void>((res) => { done = res; });
  const prev = tail;
  tail = prev.then(() => mine);
  await prev;
  try { return await f(); } finally { done(); }
}
export function memMb(): number {
  try { const m = (Deno as Any).memoryUsage?.(); return m ? Math.round(Number(m.rss || m.heapUsed || 0) / 1048576) : 0; } catch { return 0; }
}
/* 계산 시간 재기 — 잰 시간은 이 요청 · 일꾼 전체에 더함 */
function meter(budget: number) {
  const m = {
    used: 0,
    async run<T>(f: () => Promise<T> | T): Promise<T> {
      const t = performance.now();
      try { return await f(); } finally { const d = performance.now() - t; m.used += d; ISO.cpu += d; }
    },
    left() { return Math.min(budget - m.used, budget - ISO.cpu); },
  };
  return m;
}

/* ---------- 사진 — 해설 쪽(보라 바탕) 표시 ---------- */
async function photoPass(M: ReturnType<typeof meter>, want: number, stage: (s: string) => Promise<void>) {
  const out = { took: 0, done: 0, solv: 0, fail: 0 };
  if (want <= 0) return out;
  let rows: Any[] = [];
  try { rows = await rpc("sub_photo_take", { p_limit: Math.min(want, CV.PHOTO_MAX) }) || []; } catch { return out; }
  if (!Array.isArray(rows) || !rows.length) return out;
  await stage("photo " + rows.length);
  const notes: Any[] = [], j = await J();
  for (const row of rows) {
    out.took++;
    if (M.used >= CV.PHOTO_MS || M.left() < CV.CPU_MS * 0.4) { notes.push({ id: row.id, later: true }); continue; }   /* 이번엔 여기까지 — 다음에 */
    const buf = await thumbGet(String(row.path || ""));
    if (!buf) { notes.push({ id: row.id, fail: true }); out.fail++; continue; }
    try {
      const fx = await M.run(() => { const img = j.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 64, maxResolutionInMP: 4 }); return colorFacts(img.data); });
      const solv = fx.purple >= CV.PURPLE;
      notes.push({ id: row.id, purple: r4(fx.purple), hand: r4(fx.hand), solv });
      out.done++; if (solv) out.solv++;
    } catch { notes.push({ id: row.id, fail: true }); out.fail++; }
  }
  await rpc("sub_photo_note", { p_rows: notes }).catch(() => 0);
  return out;
}

/* ---------- 20261225k — 필기량(색 획) · 대표 후보만(SQL hand_queue) · 미리보기 이미지 읽기만 ---------- */
async function handPass(M: ReturnType<typeof meter>, want: number, stage: (s: string) => Promise<void>) {
  const out = { took: 0, done: 0, none: 0, fail: 0 };
  if (want <= 0) return out;
  let rows: Any[] = [];
  try { rows = await rpc("sub_hand_take", { p_limit: Math.min(want, CV.PHOTO_MAX) }) || []; } catch { return out; }
  if (!Array.isArray(rows) || !rows.length) return out;
  await stage("hand " + rows.length);
  const notes: Any[] = [], j = await J();
  let used = 0;
  for (const row of rows) {
    out.took++;
    if (used >= CV.HAND_MS || M.left() < CV.CPU_MS * 0.4) { notes.push({ id: row.id, later: true }); continue; }
    const buf = await thumbGet(String(row.path || ""));
    if (!buf) { notes.push({ id: row.id, fail: true }); out.fail++; continue; }
    const t = M.used;
    try {
      const fx = await M.run(() => { const img = j.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 64, maxResolutionInMP: 4 }); return strokeFacts(img.data, img.width, img.height); });
      notes.push({ id: row.id, hand: fx.hand, r: fx.r, dim: fx.dim });
      out.done++; if (fx.hand == null) out.none++;
    } catch { notes.push({ id: row.id, fail: true }); out.fail++; }
    used += M.used - t;
  }
  await rpc("sub_hand_note", { p_rows: notes }).catch(() => 0);
  return out;
}

/* ---------- PDF 하나(이어 하기) — 돌려줌 { id, ok?, why?, step?, pg?, by?, seen?, pages? } ---------- */
async function pdfOne(M: ReturnType<typeof meter>, stage: (s: string) => Promise<void>): Promise<Any> {
  await stage("take");
  const row: Any = await rpc("sub_cover_srv_take", {});
  if (!row || !row.id) return { none: true };
  const fail = async (why: string) => { await rpc("sub_cover_srv_done", { p_id: row.id, p_ok: false, p_why: why }); return { id: row.id, ok: false, why }; };
  const url = absUrl(row.src);
  if (!url) return fail("format");
  await stage("fetch");
  const got = await fetchPdf(url);
  if (!got.buf) return fail(got.why);
  await stage("open " + Math.round(got.buf.byteLength / 100000) / 10 + "MB");
  const lib = await M.run(() => pdfium());
  let doc: Any = null;
  try {
    try { doc = await M.run(() => lib.loadDocument(got.buf)); } catch { return fail("format"); }
    got.buf = null;                                                       /* 문서에 옮겼으니 놓음(메모리) */
    const total = doc.getPageCount();
    if (!total) return fail("format");
    const ai = row.page_by === "ai" && Number(row.page) >= 1 ? Math.round(Number(row.page)) : 0;
    const avoid: number[] = Array.isArray(row.avoid) ? row.avoid.map((v: Any) => Math.round(Number(v))).filter((v: number) => v >= 1) : [];
    const want = Math.round(Number(row.want) || 0);
    let pick: Any = null, facts: Fact[] = [];
    if (want >= 1 && want <= total) pick = { pg: want, by: "hand", skip: 0, hand: null };       /* 219 — 정해 준 쪽만 그림 */
    else {
    const todo = todoPages(total, ai);
    facts = Array.isArray(row.facts) ? row.facts.filter((f: Any) => f && todo.includes(Number(f.pg))) : [];
    const start = Math.max(0, Math.min(Number(row.next) || 0, todo.length));
    let i = start, last = 0;
    while (i < todo.length) {
      const per = Math.max(last, 40);
      if (i > start && M.left() < per * 1.3 + per * 2 + 80) break;     /* 이번 요청은 여기까지(적어도 한 쪽은 그림 · 다음 쪽 + 600px 몫이 안 남으면) */
      const k = todo[i];
      await stage("draw p" + k + "/" + total);
      const t = performance.now();
      const f = await M.run(async () => {
        const page = doc.getPage(k - 1);
        try {
          let head = ""; try { head = headOf(page.getText()); } catch { head = ""; }
          const r = await draw(page, CV.SMALL);
          return factOf(k, colorFacts(r.data), head);
        } finally { try { page.close(); } catch { /* 그대로 */ } }
      });
      last = performance.now() - t;
      facts.push(f); i++;
    }
    if (i < todo.length || (i > start && M.left() < Math.max(last, 40) * 2 + 80)) {     /* 남은 쪽 · 600px 그리기는 다음 요청에(쪽을 다 본 뒤 온 요청은 바로 600px) */
      await rpc("sub_cover_srv_step", { p_id: row.id, p_facts: facts, p_next: i });
      return { id: row.id, step: true, seen: facts.length, pages: total };
    }
    pick = chooseAvoid(facts, ai, avoid);
    if (!pick) return fail("nomore");
    }
    await stage("jpeg p" + pick.pg);
    const big: Any = await M.run(async () => {
      const page = doc.getPage(pick.pg - 1);
      try { const b = await draw(page, CV.BIG); return { w: b.width, h: b.height, jpeg: await jpegOf(b.data, b.width, b.height) }; }
      finally { try { page.close(); } catch { /* 그대로 */ } }
    });
    if (!big.jpeg.byteLength || big.jpeg.byteLength > MAX_THUMB) return fail("draw");
    try { doc.destroy(); } catch { /* 그대로 */ } doc = null;
    await stage("save");
    const path = `${row.sid}/${row.id}-s.jpg`;
    if (!await upload(path, big.jpeg)) return fail("upload");
    const done: Any = await rpc("sub_cover_srv_done", { p_id: row.id, p_ok: true, p_why: "", p_path: path, p_w: big.w, p_h: big.h, p_page: pick.pg, p_by: pick.by, p_skip: pick.skip, p_hand: pick.hand });
    return { id: row.id, ok: done === true, pg: pick.pg, by: pick.by, seen: facts.length, pages: total, staff: done === false };
  } catch { return fail("draw"); }
  finally { try { if (doc) doc.destroy(); } catch { /* 그대로 */ } }
}

/* ---------- 한 요청 — 사진 몇 장 → PDF 몇 개(계산 시간 안에서) ---------- */
export async function runRound(opt: { n?: number; photos?: number; hands?: number } = {}) {
  const n = Math.max(0, Math.min(Math.round(Number(opt.n) || 0), CV.N_MAX)), photos = Math.max(0, Math.min(Math.round(Number(opt.photos) || 0), CV.PHOTO_MAX));
  const hands = Math.max(0, Math.min(Math.round(Number(opt.hands) || 0), CV.PHOTO_MAX));
  if (ISO.active++ === 0) ISO.cpu = 0;
  try {
    return await oneAtATime(async () => {
      const M = meter(CV.CPU_MS);
      let rid = 0;
      try { rid = Number(await rpc("fn_run_start", { p_fn: "pdf-cover", p_job: "cover", p_mem: memMb() })) || 0; } catch { rid = 0; }
      const stage = async (s: string) => { if (rid) await rpc("fn_run_stage", { p_id: rid, p_stage: s, p_mem: memMb() }).catch(() => 0); };
      const out: Any = { ok: true, pdf: [], photo: null, hand: null };
      try {
        if (M.left() < CV.CPU_MS * 0.5) { out.later = true; return out; }     /* 같은 일꾼의 앞 요청이 이미 많이 씀 — 다음 회차에 */
        out.photo = await photoPass(M, photos, stage);
        out.hand = await handPass(M, hands, stage);
        for (let k = 0; k < n; k++) {
          if (M.left() < CV.CPU_MS * 0.35) break;
          const r = await pdfOne(M, stage);
          if (r.none) { out.none = !out.pdf.length; break; }
          out.pdf.push(r);
          if (r.step) break;                                                   /* 이어 하기로 넘겼으면 이번 요청은 끝 */
        }
        out.cpu = Math.round(M.used);
        if (rid) await rpc("fn_run_done", { p_id: rid, p_info: { pdf: out.pdf.length, ok: out.pdf.filter((x: Any) => x.ok).length, step: out.pdf.filter((x: Any) => x.step).length, photo: out.photo?.done ?? 0, hand: out.hand?.done ?? 0, cpu: out.cpu }, p_mem: memMb() }).catch(() => 0);
        return out;
      } catch (e) {
        if (rid) await rpc("fn_run_done", { p_id: rid, p_info: { err: String((e as Error)?.message || e).slice(0, 120), cpu: Math.round(M.used) }, p_mem: memMb() }).catch(() => 0);
        throw e;
      }
    });
  } finally { ISO.active--; }
}

Deno.serve(async (req: Request) => {
  const H = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (req.method !== "POST") return new Response(JSON.stringify({ ok: false, reason: "method" }), { status: 405, headers: H });
  try {
    if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return new Response(JSON.stringify({ ok: false, reason: "config" }), { headers: H });
    const key = req.headers.get("x-cron-key") ?? "";
    let okKey = false;
    if (key) { try { okKey = (await rpc("note_cron_ok", { p_key: key })) === true; } catch { okKey = false; } }
    if (!okKey) return new Response(JSON.stringify({ ok: false, reason: "auth" }), { status: 403, headers: H });
    const body: Any = await req.json().catch(() => ({}));
    /* 211 의 { wait } 만 오는 예전 예약 — PDF 하나 · 사진 없음 */
    const n = body && body.n != null ? Number(body.n) : 1, photos = body && body.photos != null ? Number(body.photos) : 0, hands = body && body.hands != null ? Number(body.hands) : 0;
    return new Response(JSON.stringify(await runRound({ n, photos, hands })), { headers: H });
  } catch (e) {
    console.error("pdf-cover error", String((e as Error).message || e).slice(0, 200));
    return new Response(JSON.stringify({ ok: false, reason: "error" }), { headers: H });
  }
});
