// ============================================================
//  sub-view — 학생 제출물 보기 · 작은 미리보기 (20261110j · migration-100)
//
//  새 데이터는 모으지 않는다 — app-sync 가 저장한 제출물 주소(sub_files.src · 앱 공유 리포트 응답 그대로)만
//  미리보기 — 제출물마다 긴 변 600px 안팎 JPEG 하나를 처음 한 번만 만들어 보관함 sub-thumbs(비공개)에 둔다 · 원본은 누를 때 앱 주소로
//    이미지 — 10분마다 예약(x-cron-key)으로 한 번에 10장씩 조금씩 (레포트 여는 데는 쓰지 않는다)
//    PDF — 서버에서 그리지 않는다. 코치룸 화면이 PDF 를 열 때 대표 쪽(king-pick AI 가 고른 쪽 · 없으면 잉크가 가장 많은 쪽)을 그려 올린다(action put)
//
//  부르는 길
//    1) 예약 { action: "cron" } + x-cron-key — 미리보기 만들기
//    2) 러닝노트 { action: "hub", code, from, to } — 그 학생 링크로만 · 그 학생 것만(hub_sub_list) · 점수 · 근거 없음 · 10분짜리 서명 주소
//    2-2) 실제 사례 사본 { action: "case", k: 사본코드(40자), ids } — 사본(trial_case)에 든 사진만 · 40장까지 (case_rows · migration-218 · 20261225i)
//    2-1) 러닝노트 「📊 정밀 분석」 { action: "deep", code, ids } — 그 학생 사진만 · 화면에 보이는 것만 40장까지(hub_deep_rows · migration-180 · 20261219k)
//         20261219m — big = 보정본(sub-scan · 10분 서명 · migration-182) · 없으면 앱 원본 주소 (순간 포착 · 크게 보기)
//    3-1) 코치룸 { action: "scan_put", id, state, jpeg, w, h, blur, ow, oh } — 보정본 올리기(admin/deep-scan.js · 사진마다 한 번 · 원본은 그대로)
//    3) 코치룸(로그인한 운영진 · 사용자 권한으로 부름)
//         { action: "staff", student, from, to } · { action: "class", class, day } — 서명 주소
//         { action: "pdf", id } — PDF 원본을 대신 받아 준다(앱 주소는 다른 사이트라 화면이 직접 못 읽음 · 15MB 까지)
//         { action: "img", id } — 사진 원본을 대신 받아 준다(20261203c · 코치룸이 미리보기 없는 사진을 하루 한 번 브라우저에서 그림 · migration-136)
//         { action: "put", id, jpeg(base64), w, h, page, by } — PDF 대표 쪽 · 사진 미리보기 올리기
//           20261224g(migration-208) — by: hand(손 흔적이 가장 많은 쪽) · staff(직원이 [이 쪽을 대표로]) · ai · ink(예전 화면)
//           v: 2 면 새 기준으로 고른 것 — sub_cover_note(뺀 해설 쪽 수 skip · 손 흔적 비율 hand) · 예전 화면(v 없음)은 기록 안 함 → 밤에 다시 고름
//         { action: "page_put", id(PDF), pg, jpeg(긴 변 1280px · 600KB), w, h, ink, hand } — PDF 쪽 그림 한 장(20261222j · migration-195 · 주간 우수자 심사용 · 원본 PDF 는 그대로)
//         { action: "pages", ids } — 쪽 그림 서명 주소(코치룸 후보 카드 쪽 미리보기 · 8장까지)
//         { action: "img", id } 가 쪽 줄이면 — 저장해 둔 쪽 그림(수상 카드 · 사진 받기)
//  배포: Edge Functions → Deploy a new function → 이름 sub-view → 이 파일 전체 → Verify JWT 끄기
// ============================================================

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const APP_BASE = "https://marathonstudy.com";
const SCAN_BUCKET = "sub-scan", MAX_SCAN = 2_000_000, MAX_PAGE = 600_000;
const BUCKET = "sub-thumbs", SIGN_SECONDS = 600, LONG = 600, MAX_SRC = 15_000_000, MAX_THUMB = 300_000, CRON_N = 10, BUDGET_MS = 100000;

function corsHeaders(origin: string | null): Record<string, string> {
  const ok = !!origin && (ALLOWED_ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  return {
    "Access-Control-Allow-Origin": ok ? origin! : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
    "Vary": "Origin",
  };
}
function json(body: unknown, cors: Record<string, string>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
// deno-lint-ignore no-explicit-any
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const admin = (h: Record<string, string> = {}) => ({ apikey: env("SUPABASE_SERVICE_ROLE_KEY"), Authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"), ...h });

async function rpc(name: string, args: Record<string, unknown>, auth?: string, apikey?: string): Promise<Any> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: apikey || key, Authorization: auth || "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}

/* 앱 제출물 주소만 — 「/objects/…」 「/uploads/…」 또는 marathonstudy.com (다른 곳은 열지 않는다) */
export function absUrl(u: unknown): string {
  const s = String(u ?? "").trim();
  if (!s || /[\s"'<>]/.test(s) || s.length > 400) return "";
  if (/^\/(objects|uploads)\//.test(s)) return APP_BASE + s;
  try { const x = new URL(s); return x.protocol === "https:" && /(^|\.)marathonstudy\.com$/.test(x.hostname) ? x.toString() : ""; } catch { return ""; }
}
const validDate = (d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const validCode = (c: unknown) => typeof c === "string" && /^[A-Za-z0-9]{20,64}$/.test(c);

/* ---------- 미리보기 만들기 (이미지) ---------- */
// imagescript — 순수 JS (Deno). 시험에서는 globalThis.__imagescript 로 바꿔 끼운다
async function IS(): Promise<Any> { return (globalThis as Any).__imagescript ?? await import("https://deno.land/x/imagescript@1.3.0/mod.ts"); }
export function fitSize(w: number, h: number, long = LONG): [number, number] {
  const m = Math.max(w, h);
  if (m <= long) return [w, h];
  const k = long / m;
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}
async function fetchBytes(url: string, max: number, ms = 15000): Promise<{ type: string; buf: Uint8Array } | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const len = Number(r.headers.get("content-length") || 0);
    if (len && len > max) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.byteLength || buf.byteLength > max) return null;
    return { type: String(r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase(), buf };
  } catch { return null; }
}
/* 보관함에 저장해 둔 그림 받기(서버 권한) — 쪽 그림 */
async function stored(path: string, bucket = BUCKET): Promise<Uint8Array | null> {
  try {
    const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${bucket}/${path}`, { headers: admin({}) });
    if (!r.ok) return null;
    const b = new Uint8Array(await r.arrayBuffer());
    return b.byteLength && b.byteLength <= MAX_PAGE ? b : null;
  } catch { return null; }
}
async function upload(path: string, jpeg: Uint8Array, bucket = BUCKET): Promise<boolean> {
  const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${bucket}/${path}`, {
    method: "POST", headers: admin({ "Content-Type": "image/jpeg", "x-upsert": "true", "Cache-Control": "max-age=31536000" }), body: jpeg,
  });
  return r.ok;
}
export async function makeThumb(buf: Uint8Array): Promise<{ jpeg: Uint8Array; w: number; h: number } | null> {
  const lib = await IS();
  const img: Any = await lib.decode(buf);
  if (!img || !img.width || !img.height) return null;
  const [w, h] = fitSize(img.width, img.height);
  const small = w === img.width && h === img.height ? img : img.resize(w, h);
  let jpeg: Uint8Array = await small.encodeJPEG(72);
  if (jpeg.byteLength > MAX_THUMB) jpeg = await small.encodeJPEG(50);
  return jpeg.byteLength <= MAX_THUMB ? { jpeg, w, h } : null;
}
/* ---------- 예약 미리보기 (20261222a · migration-187) ----------
   서버 함수에서 원본(휴대폰 사진 수 MB)을 풀면 계산 한도(WORKER_RESOURCE_LIMIT)로 강제 종료 → 앱이 만든 600px JPEG(/api/hub/thumb)를 받아 저장만
   · 꺼내기 전에 시도 횟수를 먼저 올림(sub_thumb_take · 가져감 표시 15분) — 도중에 끊겨도 막힌 사진이 줄을 막지 않음
   · 앱 답 → 이유: gone · too_big · format 은 다시 안 함 / busy · off · unauthorized 는 이번 회차 멈춤(시도 수 안 셈) / timeout · http · bad 는 나중에 다시
   · 앱 한도(동시 2장 · 분당 60장 · 한국 18~24시 15장) 안 — 예약이 1분마다 2번 부름 · 한 번에 한 장씩 · 회차마다 시간대별 상한
   · 작은 사진으로 빼곡함(dense_t · assets/scan.js 와 같은 셈) — 계산 시간(THUMB_CPU_MS)을 넘기면 그 회차는 거기까지 */
const THUMB_MS = 45000, THUMB_CPU_MS = 900, THUMB_TAKE = 4, THUMB_GAP_MS = 100, THUMB_W = 600, THUMB_MAX = 600_000;
const THUMB_WHY = ["unauthorized", "gone", "too_big", "format", "busy", "off", "timeout"];
/* 20261222k(migration-196) — 한 회차 장수는 설정 app_settings 'thumb_speed'(낮 day_cap · 밤 night_cap · 밤 night_from ~ night_to 한국 시간)
   × 느려짐 줄임(factor · 15분) · 앱 한도 안: 한 회차 30장 · 한국 18 ~ 24시 7장(1분 2회차 = 14장 · 앱 분당 15장) · 1장 아래로는 안 내림 */
export const THUMB_SPEED = { day_cap: 3, night_cap: 12, night_from: 23, night_to: 7, factor: 1 };
export function isNight(h: number, from: number, to: number): boolean { return from === to ? false : from > to ? (h >= from || h < to) : (h >= from && h < to); }
export function thumbCap(now = Date.now(), conf: Any = THUMB_SPEED): number {
  const c = { ...THUMB_SPEED, ...(conf || {}) }, h = new Date(now + 9 * 3600000).getUTCHours();
  let cap = Number(isNight(h, Number(c.night_from), Number(c.night_to)) ? c.night_cap : c.day_cap) || 1;
  if (h >= 18) cap = Math.min(cap, 7);
  cap = Math.floor(cap * Math.max(0.125, Math.min(1, Number(c.factor) || 1)));
  return Math.max(1, Math.min(30, cap));
}
/* 느려짐 — 두 장 이상 물어본 뒤 평균 응답 2초 넘음 · 실패(시간 초과 · 연결 · 깨진 사진)가 2장 이상이고 3분의 1 이상 */
export const SLOW_MS = 2000;
export function slowWhy(ms: number[], fails: number): string {
  const n = ms.length;
  if (n < 2) return "";
  if (ms.reduce((a, b) => a + b, 0) / n > SLOW_MS) return "slow";
  return fails >= 2 && fails * 3 >= n ? "fail" : "";
}
export function thumbWhy(status: number, head: string): string {
  const h = String(head || "").trim().toLowerCase();
  if (THUMB_WHY.includes(h)) return h;
  return status === 401 || status === 403 ? "unauthorized" : status === 404 ? "gone" : status === 413 ? "too_big" : status === 415 ? "format"
    : status === 429 ? "busy" : status === 503 ? "off" : status === 504 ? "timeout" : "http";
}
async function appThumb(src: string): Promise<{ ok: boolean; why: string; buf?: Uint8Array }> {
  const key = env("HUB_READ_KEY");
  if (!key) return { ok: false, why: "off" };
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 25000);
    const r = await fetch(`${APP_BASE}/api/hub/thumb?u=${encodeURIComponent(src)}&w=${THUMB_W}`, { headers: { "x-hub-key": key }, signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) { await r.body?.cancel().catch(() => 0); return { ok: false, why: thumbWhy(r.status, r.headers.get("x-thumb-reason") || "") }; }
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.byteLength || buf.byteLength > THUMB_MAX || buf[0] !== 0xFF || buf[1] !== 0xD8) return { ok: false, why: "bad" };
    return { ok: true, why: "", buf };
  } catch (e) { return { ok: false, why: (e as Error)?.name === "AbortError" ? "timeout" : "http" }; }
}
/* 빼곡함 0 ~ 100 — assets/scan.js background · density 와 같은 셈(바탕 밝기로 나눠 칸마다 필기 흔적) */
function bgOf(d: Uint8Array | Uint8ClampedArray, W: number, H: number, ch: number) {
  const bs = Math.max(8, Math.round(Math.max(W, H) / 60)), gw = Math.ceil(W / bs), gh = Math.ceil(H / bs);
  let grid = new Float32Array(gw * gh);
  const buf: number[] = [];
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    buf.length = 0;
    for (let y = gy * bs; y < Math.min(H, gy * bs + bs); y += 2) for (let x = gx * bs; x < Math.min(W, gx * bs + bs); x += 2) buf.push(d[(y * W + x) * 4 + ch]);
    buf.sort((a, b) => b - a);
    grid[gy * gw + gx] = buf.length ? buf[Math.floor(buf.length * 0.1)] : 255;
  }
  for (let pass = 0; pass < 2; pass++) {
    const t = new Float32Array(gw * gh);
    for (let yy = 0; yy < gh; yy++) for (let xx = 0; xx < gw; xx++) {
      let s = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = xx + dx, Y = yy + dy; if (X >= 0 && Y >= 0 && X < gw && Y < gh) { s += grid[Y * gw + X]; n++; } }
      t[yy * gw + xx] = s / n;
    }
    grid = t;
  }
  return (x: number, y: number) => {
    const fx = Math.max(0, Math.min(gw - 1.001, x / bs - 0.5)), fy = Math.max(0, Math.min(gh - 1.001, y / bs - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    const x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1);
    return (grid[y0 * gw + x0] * (1 - ax) + grid[y0 * gw + x1] * ax) * (1 - ay) + (grid[y1 * gw + x0] * (1 - ax) + grid[y1 * gw + x1] * ax) * ay;
  };
}
export function denseOf(d: Uint8Array | Uint8ClampedArray, W: number, H: number): number {
  if (!(W > 0 && H > 0) || d.length < W * H * 4) return NaN;
  const bg = [bgOf(d, W, H, 0), bgOf(d, W, H, 1), bgOf(d, W, H, 2)];
  const cs = Math.max(4, Math.round(Math.max(W, H) / 40)), nx = Math.ceil(W / cs), ny = Math.ceil(H / cs), C = nx * ny;
  const col = new Uint16Array(C), gry = new Uint16Array(C), blk = new Uint16Array(C), tot = new Uint16Array(C);
  const mx0 = Math.floor(W * 0.02), my0 = Math.floor(H * 0.02);
  for (let y = my0; y < H - my0; y += 2) for (let x = mx0; x < W - mx0; x += 2) {
    const i = (y * W + x) * 4;
    const n0 = Math.min(1, d[i] / Math.max(40, bg[0](x, y))), n1 = Math.min(1, d[i + 1] / Math.max(40, bg[1](x, y))), n2 = Math.min(1, d[i + 2] / Math.max(40, bg[2](x, y)));
    const L = 0.299 * n0 + 0.587 * n1 + 0.114 * n2, mx = Math.max(n0, n1, n2), mn = Math.min(n0, n1, n2), sat = mx ? (mx - mn) / mx : 0, c = Math.floor(y / cs) * nx + Math.floor(x / cs);
    tot[c]++;
    if (sat > 0.25 && L < 0.93) col[c]++;
    else if (L < 0.35) blk[c]++;
    else if (L < 0.72) gry[c]++;
  }
  let s = 0, used = 0;
  for (let k = 0; k < C; k++) {
    if (!tot[k]) continue;
    used++;
    const t = tot[k];
    if (col[k] / t >= 0.02) s += 1;
    else if (gry[k] / t >= 0.03 && gry[k] >= blk[k]) s += 0.8;
    else if ((blk[k] + gry[k]) / t >= 0.03) s += 0.35;
  }
  return used ? Math.round(1000 * s / used) / 10 : 0;
}
/* 20261222l — 예약이 1분에 두 번(n1 · n2) 부르면 같은 일꾼(worker)에서 겹쳐 돌 수 있음 → 메모리 · 계산 시간을 나눠 써 둘 다 546 으로 죽던 것
   · 한 일꾼 안에서는 사진 한 장씩만(받기 · 풀기 · 저장 — 메모리에 올리는 사진 1장) · 계산 시간은 일꾼 전체로 셈(THUMB_ISO_CPU_MS · 일이 하나도 없으면 0 부터)
   · 장수(cap)는 그대로 · 회차 기록 fn_runs(시작 · 단계 · 끝 · 메모리) — 197 전이면 조용히 건너뜀 */
const THUMB_ISO_CPU_MS = 1200;
export const ISO = { active: 0, cpu: 0 };
let imgTail: Promise<void> = Promise.resolve();
async function oneImage<T>(f: () => Promise<T>): Promise<T> {
  let done!: () => void;
  const mine = new Promise<void>((res) => { done = res; });
  const prev = imgTail;
  imgTail = prev.then(() => mine);
  await prev;
  try { return await f(); } finally { done(); }
}
export function memMb(): number {
  try { const m = (Deno as Any).memoryUsage?.(); return m ? Math.round(Number(m.rss || m.heapUsed || 0) / 1048576) : 0; } catch { return 0; }
}
export async function runThumbs(started = Date.now(), job = "") {
  if (ISO.active++ === 0) ISO.cpu = 0;
  let rid = 0;
  try { rid = Number(await rpc("fn_run_start", { p_fn: "sub-view", p_job: job || "thumb", p_mem: memMb() })) || 0; } catch { rid = 0; }
  try {
    const out = await thumbsBody(started, rid);
    if (rid) await rpc("fn_run_done", { p_id: rid, p_info: { took: out.took, made: out.made, failed: out.failed, cap: out.cap, cpu: out.cpu, iso: ISO.active }, p_mem: memMb() }).catch(() => 0);
    return out;
  } catch (e) {
    if (rid) await rpc("fn_run_done", { p_id: rid, p_info: { err: String((e as Error)?.message || e).slice(0, 120) }, p_mem: memMb() }).catch(() => 0);
    throw e;
  } finally { ISO.active--; }
}
async function thumbsBody(started: number, rid: number) {
  let conf: Any = null;
  try { conf = await rpc("thumb_speed_get", {}); } catch { conf = null; }       /* 196 전 — 기본값 */
  const out: Any = { took: 0, made: 0, dense: 0, failed: 0, cap: thumbCap(Date.now(), conf || THUMB_SPEED), cpu: 0, why: {} as Record<string, number> };
  if (conf && Number(conf.factor) < 1) out.factor = Number(conf.factor);
  const note = (w: string) => { out.why[w] = (out.why[w] || 0) + 1; };
  const ms: number[] = []; let bad = 0;
  let lib: Any = null;
  while (out.took < out.cap && Date.now() - started < THUMB_MS && out.cpu < THUMB_CPU_MS && ISO.cpu < THUMB_ISO_CPU_MS && !out.stop) {
    let due: Any[] = [];
    if (rid) await rpc("fn_run_stage", { p_id: rid, p_stage: "take " + out.took + "/" + out.cap, p_mem: memMb() }).catch(() => 0);
    try { due = await rpc("sub_thumb_take", { p_limit: Math.min(THUMB_TAKE, out.cap - out.took) }) || []; }
    catch (e) { out.err = /sub_thumb_take/.test(String((e as Error)?.message)) ? "nosql" : "take"; break; }
    if (!Array.isArray(due) || !due.length) break;
    for (const d of due) {
      out.took++;
      /* 20261222l — 한 일꾼 안에서는 사진 한 장씩(앞 장이 끝나야 받기 시작) */
      const did = await oneImage(async () => {
        if (out.stop || out.took > out.cap || Date.now() - started > THUMB_MS || out.cpu >= THUMB_CPU_MS || ISO.cpu >= THUMB_ISO_CPU_MS) {     /* 못 한 것(줄인 장수를 넘은 것 포함) — 시도 수를 돌려놓고 곧 다시 */
          await rpc("sub_thumb_put", { p_id: d.id, p_ok: false, p_why: "later" }).catch(() => 0);
          return false;
        }
        const q0 = Date.now();
        const g = await appThumb(String(d.src || ""));
        ms.push(Date.now() - q0);
        if (!g.ok && (g.why === "timeout" || g.why === "http" || g.why === "bad")) bad++;
        /* 20261222k — 앱이 느려지거나 실패가 늘면 이 회차부터 장수를 반으로 · 15분 동안 다음 회차도(thumb_slow_note · 다시 느리면 또 반) */
        if (!out.slow) {
          const sw = slowWhy(ms, bad);
          if (sw) {
            out.slow = sw; out.cap = Math.max(out.took, Math.ceil(out.cap / 2));
            const avg = Math.round(ms.reduce((a, b) => a + b, 0) / ms.length);
            await rpc("thumb_slow_note", { p_sum: { why: sw, avg, n: ms.length, fails: bad, cap: out.cap } }).catch(() => 0);
          }
        }
        if (!g.ok || !g.buf) {
          out.failed++; note(g.why);
          await rpc("sub_thumb_put", { p_id: d.id, p_ok: false, p_why: g.why }).catch(() => 0);
          if (g.why === "off" || g.why === "busy" || g.why === "unauthorized") out.stop = g.why;   /* 앱 쪽 꺼짐 · 바쁨 · 열쇠 — 이번 회차 바로 멈춤 */
          return false;
        }
        let w: number | null = null, h: number | null = null, dense: number | null = null;
        const t0 = performance.now();
        try {
          lib = lib || await IS();
          const img: Any = await lib.decode(g.buf);
          if (img && img.width && img.height) {
            w = img.width; h = img.height;
            const v = denseOf(img.bitmap, img.width, img.height);
            if (Number.isFinite(v)) { dense = v; out.dense++; }
          }
        } catch { /* 빼곡함 없이 저장 */ }
        const used = Math.round(performance.now() - t0);
        out.cpu += used; ISO.cpu += used;
        const path = `${d.sid}/${d.id}.jpg`;
        if (!await upload(path, g.buf)) { out.failed++; note("store"); await rpc("sub_thumb_put", { p_id: d.id, p_ok: false, p_why: "store" }).catch(() => 0); return false; }
        await rpc("sub_thumb_put", { p_id: d.id, p_ok: true, p_path: path, p_w: w, p_h: h, p_dense: dense });
        out.made++;
        return true;
      });
      if (!did) continue;
      await new Promise((r) => setTimeout(r, THUMB_GAP_MS));
    }
  }
  if (ms.length) out.avg = Math.round(ms.reduce((a, b) => a + b, 0) / ms.length);
  await rpc("thumb_run_note", { p_sum: { took: out.took, made: out.made, failed: out.failed, cap: out.cap, avg: out.avg ?? null, slow: out.slow || "", factor: out.factor ?? 1, why: out.why } }).catch(() => 0);
  return out;
}

/* ---------- 보기 — 서명 주소 (보관함 경로는 화면에 보내지 않는다) ---------- */
/* 경로 → 10분 서명 주소 (20261219m · 보정본) */
async function signPaths(bucket: string, paths: string[]): Promise<Record<string, string>> {
  const by: Record<string, string> = {};
  if (!paths.length) return by;
  const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/sign/${bucket}`, { method: "POST", headers: admin({ "Content-Type": "application/json" }), body: JSON.stringify({ expiresIn: SIGN_SECONDS, paths }) });
  const signed: Any[] = r.ok ? await r.json().catch(() => []) : [];
  for (const x of signed) if (x?.signedURL) by[x.path] = `${env("SUPABASE_URL")}/storage/v1${x.signedURL}`;
  return by;
}
async function signAll(rows: Any[]): Promise<Any[]> {
  const paths = rows.filter((x) => x && x.status === "ok" && x.path).map((x) => x.path);
  const by: Record<string, string> = {};
  if (paths.length) {
    const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/sign/${BUCKET}`, {
      method: "POST", headers: admin({ "Content-Type": "application/json" }), body: JSON.stringify({ expiresIn: SIGN_SECONDS, paths }),
    });
    const signed: Any[] = r.ok ? await r.json().catch(() => []) : [];
    for (const s of signed) if (s?.signedURL) by[s.path] = `${env("SUPABASE_URL")}/storage/v1${s.signedURL}`;
  }
  return rows.map((x) => {
    const { path: _p, sid: _s, care: _c, status, ...y } = x || {};
    return { ...y, thumb: x && x.path ? by[x.path] || "" : "", open: absUrl(x && x.src), wait: status === "wait" || status === "pdf" };
  });
}
/* 코치룸은 sid · care 를 화면에 쓴다 (러닝노트에는 원래 없음) */
async function signStaff(rows: Any[]): Promise<Any[]> {
  const s = await signAll(rows);
  return s.map((x, i) => ({ ...x, sid: rows[i].sid, care: rows[i].care, page_by: rows[i].page_by, status: rows[i].status }));
}
function fromB64(s: string): Uint8Array | null {
  try { const bin = atob(s.replace(/^data:image\/jpeg;base64,/, "")); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; } catch { return null; }
}

async function handle(req: Request, cors: Record<string, string>) {
  if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ ok: false, reason: "config" }, cors);
  const body: Any = await req.json().catch(() => ({}));
  const cronKey = req.headers.get("x-cron-key") ?? "";

  /* 1) 예약 — 미리보기 조금씩 */
  if (cronKey) {
    let okKey = false;
    try { okKey = (await rpc("note_cron_ok", { p_key: cronKey })) === true; } catch { okKey = false; }
    if (!okKey) return json({ ok: false, reason: "auth" }, cors, 403);
    return json({ ok: true, ...(await runThumbs(Date.now(), "thumb" + (Number(body.n) > 0 ? Number(body.n) : ""))) }, cors);
  }

  /* 2) 러닝노트 — 그 학생 링크로만 */
  if (body.action === "hub") {
    if (!validCode(body.code) || !validDate(body.from) || !validDate(body.to)) return json({ ok: false, reason: "input" }, cors, 400);
    const r: Any = await rpc("hub_sub_list", { p_code: body.code, p_from: body.from, p_to: body.to });
    if (!r) return json({ ok: false, reason: "notfound" }, cors, 403);
    return json({ ok: true, files: await signAll(r.files || []), rep: r.rep || [] }, cors);
  }

  /* 2-1) 러닝노트 「📊 정밀 분석」 (20261219k · migration-180) — 그 학생 링크로만 · 화면에 보이는 사진 id 만(한 번에 40장) · 점수 · 빼곡함 없음 */
  if (body.action === "deep") {
    const ids = Array.isArray(body.ids) ? body.ids.map((x: unknown) => Number(x)).filter((x: number) => Number.isInteger(x) && x > 0).slice(0, 40) : [];
    if (!validCode(body.code) || !ids.length) return json({ ok: false, reason: "input" }, cors, 400);
    const r: Any = await rpc("hub_deep_rows", { p_code: body.code, p_ids: ids });
    if (!Array.isArray(r)) return json({ ok: false, reason: "notfound" }, cors, 403);
    /* 20261219m — 크게 보기 · 순간 포착: 보정본(sub-scan · 10분 서명) · 없으면 앱 원본 주소 */
    const big = await signPaths(SCAN_BUCKET, r.map((x: Any) => x && x.scan).filter(Boolean));
    const sg = await signAll(r.map((x: Any) => { const { scan: _s, ...y } = x || {}; return y; }));
    return json({ ok: true, files: sg.map((x, i) => ({ ...x, big: (r[i] && r[i].scan && big[r[i].scan]) || x.open || "" })) }, cors);
  }

  /* 2-2) 실제 사례 사본 (20261225i · migration-218) — 사본코드로만 · 사본에 든 사진 id 만 · 학생 링크 코드 없음 */
  if (body.action === "case") {
    const ids = Array.isArray(body.ids) ? body.ids.map((x: unknown) => Number(x)).filter((x: number) => Number.isInteger(x) && x > 0).slice(0, 40) : [];
    if (!/^[a-f0-9]{40}$/.test(String(body.k ?? "")) || !ids.length) return json({ ok: false, reason: "input" }, cors, 400);
    const r: Any = await rpc("case_rows", { p_k: String(body.k), p_ids: ids });
    if (!Array.isArray(r)) return json({ ok: false, reason: "notfound" }, cors, 403);
    const big = await signPaths(SCAN_BUCKET, r.map((x: Any) => x && x.scan).filter(Boolean));
    const sg = await signAll(r.map((x: Any) => { const { scan: _s, ...y } = x || {}; return y; }));
    return json({ ok: true, files: sg.map((x, i) => ({ ...x, big: (r[i] && r[i].scan && big[r[i].scan]) || x.open || "" })) }, cors);
  }

  /* 3) 코치룸 — 로그인한 운영진 (사용자 권한으로 부른다 · 함수 안에서도 운영진인지 본다) */
  const auth = req.headers.get("authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? "";
  if (!/^Bearer\s+\S+/.test(auth) || !apikey) return json({ ok: false, reason: "login" }, cors, 401);
  if (body.action === "staff") {
    if (!/^[0-9a-f-]{36}$/i.test(String(body.student ?? "")) || !validDate(body.from) || !validDate(body.to)) return json({ ok: false, reason: "input" }, cors, 400);
    const r: Any = await rpc("sub_list_staff", { p_student: body.student, p_from: body.from, p_to: body.to }, auth, apikey);
    if (!Array.isArray(r)) return json({ ok: false, reason: "auth" }, cors, 403);
    return json({ ok: true, files: await signStaff(r) }, cors);
  }
  if (body.action === "class") {
    if (!String(body.class ?? "").trim() || !validDate(body.day)) return json({ ok: false, reason: "input" }, cors, 400);
    const r: Any = await rpc("sub_list_class", { p_class: String(body.class).slice(0, 60), p_day: body.day }, auth, apikey);
    if (!Array.isArray(r)) return json({ ok: false, reason: "auth" }, cors, 403);
    const out = [];
    for (const s of r) out.push({ sid: s.sid, name: s.name, files: await signStaff(s.files || []) });
    return json({ ok: true, students: out }, cors);
  }
  /* 20261219m — 정밀 분석 보정본 올리기(코치룸 브라우저 · 사진마다 한 번 · admin/deep-scan.js · migration-182)
     { action: "scan_put", id, state: "ok" | "orig", jpeg?(base64 · 2MB 까지 · ok 일 때), w, h, blur(0~100), ow, oh } — 원본은 건드리지 않는다 */
  if (body.action === "scan_put") {
    const f: Any = await rpc("sub_file_get", { p_id: Number(body.id) || 0 }, auth, apikey);
    if (!f || !f.id) return json({ ok: false, reason: "auth" }, cors, 403);
    if (f.kind !== "image") return json({ ok: false, reason: "input" }, cors, 400);
    const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);
    const blur = Number.isFinite(Number(body.blur)) ? Math.max(0, Math.min(100, Number(body.blur))) : null;
    if (body.state === "orig") {
      await rpc("deep_scan_save", { p_id: f.id, p_state: "orig", p_path: "", p_w: null, p_h: null, p_blur: blur, p_ow: n(body.ow), p_oh: n(body.oh) });
      return json({ ok: true }, cors);
    }
    const jpeg = fromB64(String(body.jpeg ?? ""));
    if (body.state !== "ok" || !jpeg || jpeg.byteLength > MAX_SCAN || jpeg[0] !== 0xFF || jpeg[1] !== 0xD8) return json({ ok: false, reason: "input" }, cors, 400);
    const path = `${f.sid}/${f.id}.jpg`;
    if (!await upload(path, jpeg, SCAN_BUCKET)) return json({ ok: false, reason: "upload" }, cors);
    await rpc("deep_scan_save", { p_id: f.id, p_state: "ok", p_path: path, p_w: n(body.w) || null, p_h: n(body.h) || null, p_blur: blur, p_ow: n(body.ow), p_oh: n(body.oh) });
    /* 20261219n — 빼곡함(0 ~ 100 · 보정본에서 필기가 있는 칸의 비율 · migration-183) */
    const dense = Number(body.dense);
    if (body.dense != null && Number.isFinite(dense) && dense >= 0 && dense <= 100) await rpc("deep_scan_dense", { p_id: f.id, p_dense: dense });
    return json({ ok: true }, cors);
  }
  /* 20261222j(migration-195) — PDF 쪽 미리보기(후보 카드) · 쪽 줄만 · 8장까지 */
  if (body.action === "pages") {
    const ids = Array.isArray(body.ids) ? body.ids.map((x: unknown) => Number(x)).filter((x: number) => Number.isInteger(x) && x > 0).slice(0, 8) : [];
    if (!ids.length) return json({ ok: false, reason: "input" }, cors, 400);
    const r: Any = await rpc("sub_pages_staff", { p_ids: ids }, auth, apikey);
    if (!Array.isArray(r)) return json({ ok: false, reason: "auth" }, cors, 403);
    const by = await signPaths(BUCKET, r.map((x: Any) => String(x?.path || "")).filter(Boolean));
    return json({ ok: true, pages: r.map((x: Any) => ({ id: x.id, pg: x.pg, pages: x.pages ?? null, day: x.day, w: x.w, h: x.h, url: by[String(x.path)] || "" })) }, cors);
  }
  if (body.action === "pdf" || body.action === "put" || body.action === "img" || body.action === "page_put") {
    const f: Any = await rpc("sub_file_get", { p_id: Number(body.id) || 0 }, auth, apikey);
    if (!f || !f.id) return json({ ok: false, reason: "auth" }, cors, 403);
    /* 20261203c — 사진 원본을 대신 받아 준다(코치룸이 브라우저에서 미리보기를 그림 · 직원만 · 15MB · 20초) */
    if (body.action === "img" && f.kind === "page") {
      /* 20261222j — 쪽 줄은 앱 원본이 아니라 저장해 둔 쪽 그림 */
      const got = f.path ? await stored(String(f.path)) : null;
      if (!got) return json({ ok: false, reason: "open", message: "쪽 그림이 없어요" }, cors);
      return new Response(got, { status: 200, headers: { ...cors, "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
    }
    /* 20261222j(migration-195) — PDF 쪽 그림 한 장(코치룸 브라우저가 pdf.js 로 그림) · 원본 PDF 줄은 그대로 · 쪽 줄을 따로 */
    if (body.action === "page_put") {
      if (f.kind !== "pdf") return json({ ok: false, reason: "input" }, cors, 400);
      const pg = Math.round(Number(body.pg) || 0), jpeg = fromB64(String(body.jpeg ?? ""));
      if (pg < 1 || pg > 999 || !jpeg || jpeg.byteLength > MAX_PAGE || jpeg[0] !== 0xFF || jpeg[1] !== 0xD8) return json({ ok: false, reason: "input" }, cors, 400);
      const path = `${f.sid}/${f.id}-p${pg}.jpg`;
      if (!await upload(path, jpeg)) return json({ ok: false, reason: "upload" }, cors);
      const ink = Number(body.ink), hand = Math.round(Number(body.hand));
      const id = await rpc("sub_page_put", { p_pdf: f.id, p_pg: pg, p_path: path, p_w: Math.round(Number(body.w) || 0) || null, p_h: Math.round(Number(body.h) || 0) || null,
                                             p_ink: Number.isFinite(ink) && ink >= 0 && ink <= 1 ? ink : null, p_hand: hand === 2 || hand === 1 ? hand : 1 });
      return json({ ok: !!id, id: id || null }, cors);
    }
    if (body.action === "img") {
      const u = absUrl(f.src), got = u && f.kind === "image" ? await fetchBytes(u, MAX_SRC, 20000) : null;
      if (!got || !/^image\//.test(got.type)) return json({ ok: false, reason: "open", message: "앱에서 열어 주세요" }, cors);
      return new Response(got.buf, { status: 200, headers: { ...cors, "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
    }
    if (body.action === "pdf") {
      const u = absUrl(f.src), got = u && f.kind === "pdf" ? await fetchBytes(u, MAX_SRC, 20000) : null;
      if (!got || !/application\/pdf/.test(got.type)) return json({ ok: false, reason: "open", message: "앱에서 열어 주세요" }, cors);
      /* octet-stream — 코치룸(supabase-js invoke)이 Blob 으로 받는다 */
      return new Response(got.buf, { status: 200, headers: { ...cors, "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
    }
    const jpeg = fromB64(String(body.jpeg ?? ""));
    if (!jpeg || jpeg.byteLength > MAX_THUMB || jpeg[0] !== 0xFF || jpeg[1] !== 0xD8) return json({ ok: false, reason: "input" }, cors, 400);
    const path = `${f.sid}/${f.id}.jpg`;
    if (!await upload(path, jpeg)) return json({ ok: false, reason: "upload" }, cors);
    const page = Number(body.page) >= 1 ? Math.round(Number(body.page)) : null, by = ["ink", "ai", "hand", "staff"].includes(String(body.by)) ? String(body.by) : null;
    await rpc("sub_thumb_done", { p_id: f.id, p_ok: true, p_path: path, p_w: Math.round(Number(body.w) || 0) || null, p_h: Math.round(Number(body.h) || 0) || null, p_page: page, p_by: by });
    if (Number(body.v) === 2 && f.kind === "pdf" && page && (by === "hand" || by === "staff" || by === "ai")) {
      const skip = Number(body.skip), hand = Number(body.hand);
      await rpc("sub_cover_note", { p_id: f.id, p_by: by, p_skip: Number.isInteger(skip) && skip >= 0 && skip <= 999 ? skip : null,
                                     p_hand: Number.isFinite(hand) && hand >= 0 && hand <= 1 ? hand : null }).catch(() => null);   /* 208 전이면 그냥 넘어감 */
    }
    return json({ ok: true }, cors);
  }
  return json({ ok: false, reason: "input" }, cors, 400);
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, cors, 405);
  try {
    return await handle(req, cors);
  } catch (e) {
    console.error("sub-view error", String((e as Error).message || e).slice(0, 200));
    return json({ ok: false, reason: "error", message: "제출물을 불러오지 못했습니다." }, cors, 200);
  }
});
