// pdf-cover — PDF 제출물 대표 쪽 다시 고르기를 서버에서 (20261225b · migration-211)
//    예전(20261224g · migration-208): 코치룸 브라우저가 밤에 열려 있어야만 하룻밤 100 ~ 300개 → 1/1 부터 14,000개가 2 ~ 5개월 · 브라우저를 닫으면 멈춤
//    지금: 예약(pg_cron 「pdf-cover」 · 5분마다 1분째 · 4분째)이 sub_cover_cron 으로 이 함수를 몇 번 부름(시간대별 · 546 이 나면 스스로 줄임)
//      · 한 번에 PDF 하나 — sub_cover_srv_take(최근 달부터 · 그 달 안에서 지금 수업 중인 학생 먼저 · 직원이 고른 쪽은 빼고)
//      · 원본 PDF 를 앱에서 받아(읽기만 · 고치거나 지우지 않음) pdfium(WASM)으로 쪽마다 작게(320px) 그려 208 과 같은 기준으로 고름
//        형광펜(노랑 · 주황 · 연두 · 분홍) · 빨강 · 파랑 펜 색만 「손 흔적」 · 보라 바탕 18% 이상 또는 머리글 「정답 및 해설」 · 「1일 1코칭의 힘」 쪽은 뺌
//      · 고른 쪽을 600px JPEG 로 미리보기 보관함(sub-thumbs)에 새 이름({학생}/{id}-s.jpg)으로 올리고 sub_cover_srv_done
//        (그 사이 직원이 [이 쪽을 대표로] 고르면 서버 결과는 버림 — 직원 그림은 덮어쓰지 않음)
//      · 계산 시간 — 쪽 그리기는 1.2초 안에서만(넘으면 그때까지 본 쪽에서 고름) · 서버에서 못 그리는 PDF(2번)는 브라우저 작업으로 남김
//    헤더 x-cron-key(note_cron_secret) 만 · 직원 화면에서는 부르지 않음
// deno-lint-ignore-file no-explicit-any
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const admin = (h: Record<string, string> = {}) => ({ apikey: env("SUPABASE_SERVICE_ROLE_KEY"), Authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"), ...h });
const APP_BASE = "https://marathonstudy.com", BUCKET = "sub-thumbs", MAX_SRC = 15_000_000, MAX_THUMB = 300_000;
export const CV = { SCAN: 20, SMALL: 320, BIG: 600, HAND_MIN: 0.0015, PURPLE: 0.18, SCAN_MS: 1200, WAIT_MAX: 50000, SOLV: /정답\s*및\s*해설|1일\s*1\s*코칭의\s*힘/ };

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
    if (len && len > MAX_SRC) return { buf: null, why: "too_big" };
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
/* 머리글 — 글자가 있는 PDF 만(쪽 글자의 앞부분 · 사진으로 찍은 PDF 는 글자가 없어 색으로만) */
export function headOf(text: string) { return String(text || "").replace(/\s+/g, " ").trim().slice(0, 160); }

/* ---------- 그리기(pdfium WASM · 한 번 불러 다시 씀) · JPEG(jpeg-js) — 시험에서는 globalThis.__pdfium · __jpeg ---------- */
let LIB: Any = null;
async function pdfium(): Promise<Any> {
  if (LIB) return LIB;
  const P: Any = (globalThis as Any).__pdfium ?? (await import("npm:@hyzyla/pdfium@3.0.1/inline")).PDFiumLibrary;
  LIB = await P.init({ disableBase64Warning: true });
  return LIB;
}
async function jpegOf(rgba: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const J: Any = (globalThis as Any).__jpeg ?? (await import("npm:jpeg-js@0.4.4")).default;
  let out = J.encode({ data: rgba, width: w, height: h }, 72).data;
  if (out.byteLength > MAX_THUMB) out = J.encode({ data: rgba, width: w, height: h }, 50).data;
  return new Uint8Array(out);
}
function draw(page: Any, long: number) {
  const sz = page.getOriginalSize(), k = long / Math.max(sz.originalWidth || 1, sz.originalHeight || 1);
  return page.render({ scale: k, render: "bitmap" });
}
/* 한 PDF — 돌려줌 { ok, why?, pick?, jpeg?, w?, h?, pages?, seen? } */
export async function chooseCover(buf: Uint8Array, ai: number, now = () => performance.now()) {
  const lib = await pdfium();
  let doc: Any = null;
  try {
    try { doc = await lib.loadDocument(buf); } catch { return { ok: false, why: "format" }; }
    const total = doc.getPageCount();
    if (!total) return { ok: false, why: "format" };
    const t0 = now(), n = Math.min(total, CV.SCAN), out: Pg[] = [];
    const look = async (k: number) => {
      const page = doc.getPage(k - 1);
      try {
        let head = ""; try { head = headOf(page.getText()); } catch { head = ""; }
        const r = await draw(page, CV.SMALL), fx = colorFacts(r.data);
        out.push({ pg: k, head, ...fx });
      } finally { try { page.close(); } catch { /* 그대로 */ } }
    };
    for (let k = 1; k <= n; k++) { await look(k); if (now() - t0 > CV.SCAN_MS) break; }
    if (ai > n && ai <= total && now() - t0 <= CV.SCAN_MS * 1.5) await look(ai);
    if (!out.length) return { ok: false, why: "draw" };
    const pick = coverChoose(out, ai);
    const page = doc.getPage(pick.pg - 1);
    try {
      const big = await draw(page, CV.BIG), jpeg = await jpegOf(big.data, big.width, big.height);
      if (!jpeg.byteLength || jpeg.byteLength > MAX_THUMB) return { ok: false, why: "draw" };
      return { ok: true, pick, jpeg, w: big.width, h: big.height, pages: total, seen: out.length };
    } finally { try { page.close(); } catch { /* 그대로 */ } }
  } catch { return { ok: false, why: "draw" }; }
  finally { try { if (doc) doc.destroy(); } catch { /* 그대로 */ } }
}

/* ---------- 한 번 부를 때 PDF 하나 ---------- */
export async function runOne(opt: { wait?: number } = {}) {
  const w = Math.max(0, Math.min(Number(opt.wait) || 0, CV.WAIT_MAX));
  if (w) await new Promise((r) => setTimeout(r, w));                        /* 같은 회차 안에서 몇 초씩 나눠 시작(앱 서버 · 계산이 한꺼번에 몰리지 않게) */
  const row: Any = await rpc("sub_cover_srv_take", {});
  if (!row || !row.id) return { ok: true, none: true };
  const url = absUrl(row.src);
  if (!url) { await rpc("sub_cover_srv_done", { p_id: row.id, p_ok: false, p_why: "format" }); return { ok: false, id: row.id, why: "format" }; }
  const got = await fetchPdf(url);
  if (!got.buf) { await rpc("sub_cover_srv_done", { p_id: row.id, p_ok: false, p_why: got.why }); return { ok: false, id: row.id, why: got.why }; }
  const ai = row.page_by === "ai" && Number(row.page) >= 1 ? Math.round(Number(row.page)) : 0;
  const r: Any = await chooseCover(got.buf, ai);
  if (!r.ok) { await rpc("sub_cover_srv_done", { p_id: row.id, p_ok: false, p_why: r.why }); return { ok: false, id: row.id, why: r.why }; }
  const path = `${row.sid}/${row.id}-s.jpg`;
  if (!await upload(path, r.jpeg)) { await rpc("sub_cover_srv_done", { p_id: row.id, p_ok: false, p_why: "upload" }); return { ok: false, id: row.id, why: "upload" }; }
  const done: Any = await rpc("sub_cover_srv_done", { p_id: row.id, p_ok: true, p_why: "", p_path: path, p_w: r.w, p_h: r.h, p_page: r.pick.pg, p_by: r.pick.by, p_skip: r.pick.skip, p_hand: r.pick.hand });
  return { ok: done === true, id: row.id, pg: r.pick.pg, by: r.pick.by, seen: r.seen, pages: r.pages, staff: done === false };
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
    return new Response(JSON.stringify(await runOne({ wait: Number(body.wait) || 0 })), { headers: H });
  } catch (e) {
    console.error("pdf-cover error", String((e as Error).message || e).slice(0, 200));
    return new Response(JSON.stringify({ ok: false, reason: "error" }), { headers: H });
  }
});
