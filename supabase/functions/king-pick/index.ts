// ============================================================
//  king-pick — 이번 주 「오답정리왕」 · 「지문 장악왕」 후보 계산 (20261110i · migration-099)
//
//  무엇을 보나 — 코치룸이 이미 가진 앱 공유 코드로 app-sync 가 받아 둔 제출 사진 주소(app_records.subs)
//    그 반 학생마다 수업 전 예고와 같은 기간(수업일 7일 전 ~ 전날)에 낸 과제 사진을 최대 6장까지
//    사진은 복사해 쌓지 않는다 — 계산할 때만 잠깐 읽어 AI 에 보내고 버린다 (주소만 후보에 남김)
//    AI 에는 학생 이름 · 번호를 보내지 않는다 (사진만)
//  AI — 코치룸 AI 요약 · 다듬기와 같은 Claude(ANTHROPIC_API_KEY · Supabase Secrets) · claude-haiku-5-5
//    한 학생 한 번 부름 · 두 점수를 같이:
//      오답정리(wrong) — 「내가 틀린 이유 · 정답이 정답인 이유 · 깨달은 점」 세 가지가 모두 · 구체적으로 있는지 0~100
//      지문 장악(text) — 지문 위 표시 · 메모가 지문 전체에 빼곡한지(모양만) 0~100
//  결과 — 반 · 수업일 · 종류마다 1~3위 { sid, score, why(근거 한 줄), img(가장 잘 보이는 사진 주소) } → king_save
//    사진이 하나도 없는 종류는 「none」(사람이 고름) · 문자 · 알림톡은 보내지 않는다
//
//  20261218j(migration-173) — 온라인 월별 마라톤 반은 「이번 주 우수자 보고서」(runReport · 토요일 0시 · 그 주 월 ~ 금)
//    정시 꾸준함 · 앱 두 점수 · 미리보기 잉크 면적 · 수상 이력 · AI(오답정리 1 · 2단계 필수 · 3단계 가산) → 초안 1 + 예비 2 · 한 줄 이유 · 이상 표시
//    AI 키가 없거나 실패해도 보고서는 만든다(AI 칸만 빔) · 승인은 코치룸에서 사람이
//
//  부르는 길
//    1) 15분마다 자동 — 헤더 x-cron-key(DB 에만 있는 값 · 필기 알림과 같음) · king_auto(설정한 시간이 지나면 1위 자동 확정 · 기본 끔) → king_due 반 2개까지
//    2) 코치룸 [후보 다시 계산] { action: "calc", class, lesson } — 로그인한 운영진
//    3) 20261219m — 예약 deep-sort(10분마다 · migration-182) { action: "sort" } + x-cron-key — 정밀 분석 사진 종류(지문 장악 · 오답정리 · 둘 다 · 기타)
//       미리보기 한 장씩 · 사진마다 한 번만 · 하루 상한(SQL 설정 · 기본 1500장) · 한 장 약 0.0002달러(입력 약 1,500토큰 · 출력 약 30토큰)
//    4) 20261223a(migration-200) — 예약 king-redo(2분마다) { action: "redo" } + x-cron-key — 코치룸 [PDF 포함 다시 판정] 차례(서버에서 · 창을 닫아도 계속)
//       20261223b(migration-201) — 차례 mode 'ev' = 근거 채우기(AI 없이 · 판정 기억 그대로 · 승인된 학생 중 기억이 아예 없는 학생만 AI)
//    단계마다 판정한 학생 전부의 근거 → king_evidence_save(고치기만 · 지우지 않음 · 승인 고정본 pick_ev 은 트리거가)
//  20261224a(migration-202) — 판정 v5: 페이지(사진 한 장 · PDF 한 쪽)마다 먼저 종류 A 지문 장악 · B 오답정리 · C 풀이만 · D 빈 페이지 · 판별 불가
//    페이지마다 점수 → 지문장악왕은 A 페이지만 · 오답정리왕은 B 페이지만(가장 좋은 장 = 근거 페이지 · 대표 사진) · A 가 없으면 지문 장악 conf no
//    코드 규칙: 인쇄된 문제가 보이면 A 아님(C) · 이유 · 요약을 직접 쓰지 않았으면 A · B 아님 · 예시 사진 8장(king_refs) + 선생님이 고친 페이지 4장
//    선생님이 고친 페이지 종류(king_page_fix)는 판정 결과 위에 덮어씀 · 고친 학생은 그 종류를 알려 주고 다시 판정
//
//  20261223a(migration-200) — PDF 는 앱에서 서버로 받아 Claude 에 PDF 문서 그대로(쪽 그림 · 브라우저 변환 없이)
//    한도(100쪽 · 20MB)를 넘으면 pdf-lib 로 앞쪽만 잘라 보냄(그림 그리기 없음) · 받기 실패 · 한도 초과는 이유를 남기고 3번까지 다시
//    1차(미리보기 600px)로 반 · 상마다 앞 5명 → 그 학생 사진은 큰 사진(앱 /api/hub/thumb 긴 변 1280px · 안 되면 원본 3.7MB 까지 · 원본은 읽기만)으로 다시 판정
//    부를 때마다 비용 기록 king_ai_runs(미리보기 · PDF 포함 · 큰 사진 · PDF 받기 실패)
//  배포: Edge Functions → Deploy a new function → 이름 king-pick → 이 파일 전체 → Verify JWT 끄기
// ============================================================

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const APP_BASE = "https://marathonstudy.com";
const MODEL = "claude-haiku-5-5";
const PRICE_IN = 0.1 / 1_000_000;   // 달러 / 입력 토큰 (text-polish 와 같은 값)
const PRICE_OUT = 0.5 / 1_000_000;  // 달러 / 출력 토큰
const MAX_IMG = 6, MAX_DOC = 2, MAX_BYTES = 4_500_000, AT_ONCE = 3, BUDGET_MS = 120000, CRON_CLASSES = 2;
/* 20261223a — 판정 판(v4 · PDF 문서 · 큰 사진) · PDF 한도(Claude 요청 32MB · 한 번에 보내는 쪽 수 100) · 큰 사진 */
export const JUDGE_V = 7;      /* 20261224c — v7 처음부터 큰 사진(긴 변 1400px) · D 빈 페이지 / 판별 불가 따로 · 판별 불가는 그 장만 2000px 로 한 번 더 */      /* 20261224a — v5 페이지마다 종류 A · B · C · D · 20261224b — v6 학생 사진 이름표 P1 · 예시 R1 · 답에 없는 페이지는 판정 실패(D 아님) */
export const PDF_DOCS = 5, PDF_PG_CAP = 100, PDF_SEND_MAX = 20_000_000, PDF_GET_MAX = 50_000_000, PDF_TRIES = 3;
/* 20261224c(migration-204) — 첫 판정부터 큰 사진 JUDGE_W · 판별 불가 장은 ZOOM_W 로 한 번 더 · 한 요청 한도 REQ_IMGS 장 · REQ_KB(넘으면 나눠 보냄) */
export const JUDGE_W = 1400, ZOOM_W = 2000, REQ_IMGS = 6, REQ_KB = 12000;
export const BIG_N = 5, BIG_W = 1280, BIG_RAW_MAX = 3_700_000, BIG_TRIES = 2, AI_MS = 110000, REDO_BUDGET_MS = 60000;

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

/* ---------- 사진 ---------- */
/* 앱 사진 주소만 — 「/objects/…」 「/uploads/…」 또는 marathonstudy.com 주소 (다른 곳은 열지 않는다) */
export function absUrl(u: unknown): string {
  const s = String(u ?? "").trim();
  if (!s || /[\s"'<>]/.test(s) || s.length > 400) return "";
  if (/^\/(objects|uploads)\//.test(s)) return APP_BASE + s;
  try { const x = new URL(s); return x.protocol === "https:" && /(^|\.)marathonstudy\.com$/.test(x.hostname) ? x.toString() : ""; } catch { return ""; }
}
const IMG_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export function isImage(f: Any): boolean {
  const t = String(f?.type ?? "").toLowerCase();
  if (t) return IMG_TYPES.includes(t === "image/jpg" ? "image/jpeg" : t);
  return /\.(jpe?g|png|webp|gif)(\?|$)/i.test(String(f?.url ?? ""));
}
/* 그 학생 그 주 사진 — 최근 낸 것부터 최대 6장 */
export function photosOf(subs: Any[]): string[] {
  const out: string[] = [];
  (subs || []).slice().sort((a: Any, b: Any) => String(b?.submittedAt ?? "").localeCompare(String(a?.submittedAt ?? ""))).forEach((s: Any) => {
    (Array.isArray(s?.files) ? s.files : []).forEach((f: Any) => { const u = absUrl(f?.url); if (u && isImage(f) && out.length < MAX_IMG && !out.includes(u)) out.push(u); });
  });
  return out;
}
/* PDF — 같은 AI 호출에 문서로 넣어 「풀이 흔적이 가장 많은 쪽」을 고른다 (20261110j · 추가 호출 없음) · 최근 것 2개까지 */
export function docsOf(subs: Any[]): string[] {
  const out: string[] = [];
  (subs || []).slice().sort((a: Any, b: Any) => String(b?.submittedAt ?? "").localeCompare(String(a?.submittedAt ?? ""))).forEach((s: Any) => {
    (Array.isArray(s?.files) ? s.files : []).forEach((f: Any) => {
      const u = absUrl(f?.url), pdf = String(f?.type ?? "").toLowerCase() === "application/pdf" || /\.pdf(\?|$)/i.test(String(f?.url ?? ""));
      if (u && pdf && out.length < MAX_DOC && !out.includes(u)) out.push(u);
    });
  });
  return out;
}
/* 제출물 표(sub_files.src)는 앱이 준 그대로(「/objects/…」) — 보낼 때 앞 주소를 뗀다 */
export function rawOf(u: string): string { return u.startsWith(APP_BASE + "/objects/") || u.startsWith(APP_BASE + "/uploads/") ? u.slice(APP_BASE.length) : u; }
async function loadDoc(url: string): Promise<string | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok || !/application\/pdf/i.test(String(r.headers.get("content-type") || ""))) return null;
    const buf = await r.arrayBuffer();
    return buf.byteLength && buf.byteLength <= MAX_BYTES ? b64(buf) : null;
  } catch { return null; }
}
function b64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
async function loadImage(url: string, max = MAX_BYTES): Promise<{ type: string; data: string } | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12000);
    const r = await fetch(url, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) { await r.body?.cancel().catch(() => 0); return null; }
    let type = String(r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (type === "image/jpg") type = "image/jpeg";
    if (!IMG_TYPES.includes(type)) { await r.body?.cancel().catch(() => 0); return null; }
    const buf = await r.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > max) return null;
    return { type, data: b64(buf) };
  } catch { return null; }
}

/* ---------- 20261223a(migration-200) — PDF 문서 그대로 · 큰 사진 ----------
   PDF — 앱 주소(공개 파일)에서 서버로 받음 · 50MB 넘으면 받지 않음 · %PDF 로 시작해야 PDF
   한도 — 한 번에 보내는 PDF 는 학생마다 5개 · 문서마다 쪽 수(100 ÷ 문서 수 · 적어도 10쪽) · 크기(20MB ÷ 문서 수)를 넘으면 앞쪽만 잘라 새 PDF 로(pdf-lib · 그림 그리기 없음)
   pdf-lib 로 못 여는 PDF(암호 · 깨짐)는 한도 안이면 그대로 보냄(쪽 수 모름 · AI 가 판단) · 한도 밖이면 「열기 실패」 */
async function PL(): Promise<Any> { return (globalThis as Any).__pdflib ?? await import("https://esm.sh/pdf-lib@1.17.1"); }
export async function getPdf(src: unknown): Promise<{ buf?: Uint8Array; why: string; ms: number }> {
  const u = absUrl(src), t0 = Date.now();
  if (!u) return { why: "주소 없음", ms: 0 };
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 30000);
    const r = await fetch(u, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) { await r.body?.cancel().catch(() => 0); return { why: "받기 실패(" + r.status + ")", ms: Date.now() - t0 }; }
    const len = Number(r.headers.get("content-length") || 0);
    if (len > PDF_GET_MAX) { await r.body?.cancel().catch(() => 0); return { why: "용량 초과(" + Math.round(len / 1e6) + "MB)", ms: Date.now() - t0 }; }
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.byteLength) return { why: "빈 파일", ms: Date.now() - t0 };
    if (buf.byteLength > PDF_GET_MAX) return { why: "용량 초과(" + Math.round(buf.byteLength / 1e6) + "MB)", ms: Date.now() - t0 };
    if (!(buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46)) return { why: "PDF 아님", ms: Date.now() - t0 };
    return { buf, why: "", ms: Date.now() - t0 };
  } catch (e) { return { why: (e as Error)?.name === "AbortError" ? "받기 시간 초과" : "받기 실패(연결)", ms: Date.now() - t0 }; }
}
export async function cutPdf(buf: Uint8Array, maxPages: number, maxBytes: number): Promise<{ bytes?: Uint8Array; sent: number; all: number; cut: boolean; why: string }> {
  let src: Any = null, all = 0;
  try { const L = await PL(); src = await L.PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false }); all = src.getPageCount(); } catch { src = null; }
  if (!src) return buf.byteLength <= maxBytes ? { bytes: buf, sent: 0, all: 0, cut: false, why: "" } : { sent: 0, all: 0, cut: false, why: "열기 실패(깨짐 · 암호 · " + Math.round(buf.byteLength / 1e6) + "MB)" };
  if (all <= maxPages && buf.byteLength <= maxBytes) return { bytes: buf, sent: all, all, cut: false, why: "" };
  let k = Math.min(all, maxPages);
  try {
    const L = await PL();
    while (k >= 1) {
      const out = await L.PDFDocument.create();
      const pages = await out.copyPages(src, Array.from({ length: k }, (_, i) => i));
      pages.forEach((p: Any) => out.addPage(p));
      const bytes: Uint8Array = await out.save();
      if (bytes.byteLength <= maxBytes) return { bytes, sent: k, all, cut: true, why: "" };
      k = k === 1 ? 0 : Math.max(1, Math.floor(k / 2));
    }
  } catch { return { sent: 0, all, cut: false, why: "자르기 실패(" + all + "쪽)" }; }
  return { sent: 0, all, cut: false, why: "용량 초과(첫 쪽도 " + Math.round(maxBytes / 1e6) + "MB 넘음)" };
}
/* 학생 한 명 · 그 주 PDF — 도전자가 고른 날 먼저 · 최근 것부터 PDF_DOCS 개 */
export function docsPick(x: Any): Any[] {
  const L: Any[] = Array.isArray(x?.docsL) ? x.docsL : [];
  const days: string[] = x?.ch && Array.isArray(x.ch.days) ? x.ch.days.map(String) : [];
  return L.filter((d) => days.includes(String(d.day))).concat(L.filter((d) => !days.includes(String(d.day)))).slice(0, PDF_DOCS);
}
/* 그 학생 PDF 를 받아 한도에 맞춤 → { docs(보낼 것), errs(이유) } */
export async function loadDocs(x: Any): Promise<{ docs: Any[]; errs: Any[] }> {
  const pick = docsPick(x), docs: Any[] = [], errs: Any[] = [];
  const perPages = Math.max(10, Math.floor(PDF_PG_CAP / Math.max(1, pick.length))), perBytes = Math.floor(PDF_SEND_MAX / Math.max(1, pick.length));
  for (const d of pick) {
    const g = await getPdf(d.src);
    if (!g.buf) { errs.push({ id: d.id, why: g.why, ms: g.ms }); continue; }
    const c = await cutPdf(g.buf, perPages, perBytes);
    if (!c.bytes) { errs.push({ id: d.id, why: c.why, ms: g.ms, all: c.all }); continue; }
    docs.push({ id: d.id, day: String(d.day || ""), data: b64(c.bytes.buffer.slice(c.bytes.byteOffset, c.bytes.byteOffset + c.bytes.byteLength) as ArrayBuffer), kb: Math.round(c.bytes.byteLength / 1024), sent: c.sent, all: c.all, cut: c.cut });
  }
  return { docs, errs };
}
/* 큰 사진 — 앱이 만든 긴 변 1280px JPEG(미리보기와 같은 길 · 원본은 앱에서 읽기만) → 안 되면 원본(3.7MB 까지 · 사진 형식만) → 없으면 null(미리보기 그대로) */
export async function bigImage(src: unknown, w = BIG_W): Promise<{ type: string; data: string; how: string } | null> {
  const raw = String(src ?? "").trim(), u = absUrl(raw);
  if (!u) return null;
  const key = env("HUB_READ_KEY");
  if (key) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 25000);
      const r = await fetch(`${APP_BASE}/api/hub/thumb?u=${encodeURIComponent(rawOf(u))}&w=${w}`, { headers: { "x-hub-key": key }, signal: ctl.signal });
      clearTimeout(t);
      if (r.ok) {
        const buf = new Uint8Array(await r.arrayBuffer());
        if (buf.byteLength && buf.byteLength <= BIG_RAW_MAX && buf[0] === 0xFF && buf[1] === 0xD8) return { type: "image/jpeg", data: b64(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer), how: "app" };
      } else await r.body?.cancel().catch(() => 0);
    } catch { /* 아래 원본 */ }
  }
  const o = await loadImage(u, BIG_RAW_MAX);
  return o ? { ...o, how: "raw" } : null;
}

/* ---------- AI ---------- */
export const PROMPT = `아래 사진들은 한 학생이 일주일 동안 낸 국어 과제 사진입니다. 학생 이름은 모릅니다. 두 가지를 0~100 점으로 매겨 주세요.

1) 오답정리(wrong): 틀린 문제에 대해 ① 내가 틀린 이유 ② 정답이 정답인 이유 ③ 깨달은 점 — 세 가지를 모두, 구체적으로 썼는지.
   세 가지가 다 있고 지문 · 선지 근거를 들어 구체적이면 높게(80~100). 하나라도 빠지거나 「실수」 「몰랐음」처럼 짧으면 낮게. 오답정리가 안 보이면 0.
2) 지문 장악(text): 지문 위 밑줄 · 동그라미 · 네모 · 화살표 · 여백 메모 같은 학생 표시가 지문 전체에 걸쳐 빼곡한지 — 모양만 보고 판단(글 내용은 읽지 않아도 됨).
   지문 처음부터 끝까지 고르게 빼곡하면 높게(80~100), 일부만 표시면 중간, 거의 없으면 낮게. 인쇄된 밑줄 · 기호는 학생 표시가 아닙니다. 지문 사진이 없으면 0.

근거(why)는 40자 이내 한 줄로, 학생이 쓴 글을 그대로 옮기지 말고 무엇이 좋았는지만 적어 주세요.
best 는 그 점수를 가장 잘 보여 주는 사진 번호(1부터)입니다.
문서(PDF)가 있으면 문서마다 학생의 풀이 흔적(밑줄 · 메모 · 답 표시)이 가장 많은 쪽 번호를 pages 에 적어 주세요(보통 지문 쪽 · 첫 장이 아니어도 됨).
답은 report 도구로만 주세요. 도구를 쓸 수 없으면 설명 문장 · 코드 블록 없이 JSON 하나만 답하세요:
{"wrong":{"score":0,"items":{"why_wrong":false,"why_right":false,"insight":false},"why":"","best":1},"text":{"score":0,"why":"","best":1},"pages":[{"doc":1,"page":1}]}`;

export function parseAi(text: string): Any {
  const m = /\{[\s\S]*\}/.exec(String(text || ""));
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const one = (x: Any) => ({ score: Math.max(0, Math.min(100, Math.round(Number(x?.score) || 0))), why: String(x?.why ?? "").replace(/\s+/g, " ").trim().slice(0, 60), best: Math.max(1, Math.round(Number(x?.best) || 1)) });
    const pages = (Array.isArray(j.pages) ? j.pages : []).map((p: Any) => ({ doc: Math.round(Number(p?.doc) || 0), page: Math.round(Number(p?.page) || 0) })).filter((p: Any) => p.doc >= 1 && p.page >= 1 && p.page <= 999);
    return { wrong: one(j.wrong), text: one(j.text), pages };
  } catch { return null; }
}

async function scoreOne(key: string, urls: string[], docUrls: string[] = []): Promise<{ r: Any; cost: number; used: string[]; docs: string[] }> {
  const imgs: { url: string; img: { type: string; data: string } }[] = [];
  for (const u of urls) { const img = await loadImage(u); if (img) imgs.push({ url: u, img }); }
  const docs: { url: string; data: string }[] = [];
  for (const u of docUrls) { const d = await loadDoc(u); if (d) docs.push({ url: u, data: d }); }
  if (!imgs.length && !docs.length) return { r: null, cost: 0, used: [], docs: [] };
  const content: Any[] = [];
  imgs.forEach((x, i) => { content.push({ type: "text", text: "사진 " + (i + 1) }); content.push({ type: "image", source: { type: "base64", media_type: x.img.type, data: x.img.data } }); });
  docs.forEach((x, i) => { content.push({ type: "text", text: "문서 " + (i + 1) }); content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: x.data } }); });
  content.push({ type: "text", text: PROMPT });
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: 300, messages: [{ role: "user", content }] }),
  });
  const body: Any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(res.status === 401 ? "badkey" : "ai" + res.status);
  const text = (body?.content || []).filter((c: Any) => c?.type === "text").map((c: Any) => c.text).join("\n");
  const inTok = Number(body?.usage?.input_tokens) || 0, outTok = Number(body?.usage?.output_tokens) || 0;
  return { r: parseAi(text), cost: inTok * PRICE_IN + outTok * PRICE_OUT, used: imgs.map((x) => x.url), docs: docs.map((x) => x.url) };
}

/* 반 하나 — 학생마다 점수 → 종류마다 1~3위 · 시간이 모자라면 저장하지 않고 다음 차례로 */
export async function runClass(key: string, cls: string, lesson: string, started = Date.now()) {
  const inp: Any = await rpc("king_inputs", { p_class: cls, p_lesson: lesson });
  const studs: Any[] = (inp?.students || []).map((s: Any) => ({ sid: String(s.sid), urls: photosOf(s.subs || []), docs: docsOf(s.subs || []) }));
  const withPhoto = studs.filter((s) => s.urls.length || s.docs.length);
  const rows: Any[] = [];
  let cost = 0, failed = 0;
  for (let i = 0; i < withPhoto.length; i += AT_ONCE) {
    if (Date.now() - started > BUDGET_MS) return { ok: false, reason: "time", class: cls };
    const part = withPhoto.slice(i, i + AT_ONCE);
    const got = await Promise.all(part.map(async (s) => {
      try { return { s, ...(await scoreOne(key, s.urls, s.docs)) }; } catch (e) {
        if (String((e as Error).message) === "badkey") throw e;
        failed++; return { s, r: null, cost: 0, used: [], docs: [] };
      }
    }));
    got.forEach((g) => { cost += g.cost; if (g.r) rows.push({ sid: g.s.sid, r: g.r, used: g.used, docs: g.docs || [] }); });
  }
  const pickKind = (k: "wrong" | "text") => rows.filter((x) => x.r[k].score > 0)
    .sort((a, b) => b.r[k].score - a.r[k].score).slice(0, 3)
    .map((x) => ({ sid: x.sid, score: x.r[k].score, why: x.r[k].why, img: x.used[Math.min(x.used.length, x.r[k].best) - 1] || x.used[0] || "" }));
  const c = Math.round(cost * 100000) / 100000;
  /* 제출물 보기(100) — PDF 대표 쪽 · 가장 잘 보이는 사진의 정성 점수(대표 고르기 · 코치룸에만) · 100 전이면 조용히 넘어감 */
  const pg: Any[] = [];
  rows.forEach((x) => {
    (x.r.pages || []).forEach((p: Any) => { const d = x.docs[p.doc - 1]; if (d) pg.push({ sid: x.sid, src: rawOf(d), page: p.page }); });
    const care = Math.max(x.r.wrong.score, x.r.text.score), bi = x.r.text.score >= x.r.wrong.score ? x.r.text.best : x.r.wrong.best, bu = x.used[Math.min(x.used.length, bi) - 1];
    if (bu) pg.push({ sid: x.sid, src: rawOf(bu), care });
  });
  if (pg.length) await rpc("sub_page_set", { p_rows: pg }).catch(() => 0);
  /* 학습 분석(101) — 학생마다 두 점수 숫자만 (근거 · 사진 없음) · 101 전이면 조용히 넘어감 */
  if (rows.length) await rpc("king_scores_save", { p_class: cls, p_lesson: lesson, p_rows: rows.map((x) => ({ sid: x.sid, wrong: x.r.wrong.score, text: x.r.text.score })) }).catch(() => 0);
  await rpc("king_save", { p_class: cls, p_lesson: lesson, p_kind: "wrong", p_cands: pickKind("wrong"), p_students: withPhoto.length, p_cost: c });
  await rpc("king_save", { p_class: cls, p_lesson: lesson, p_kind: "text", p_cands: pickKind("text"), p_students: withPhoto.length, p_cost: 0 });
  return { ok: true, class: cls, lesson, students: studs.length, photos: withPhoto.length, scored: rows.length, failed, cost: c };
}

/* ============================================================
   이번 주 우수자 보고서 (20261218j · migration-173) — 온라인 월별 마라톤 반 · 토요일 0시 · 그 주 월 ~ 금
   반마다 오답정리왕 · 지문장악왕 초안 1명 + 예비 2명 · 학생마다 한 줄 이유 · 이상 표시 → king_report_save(사람이 코치룸에서 승인)
   점수(0 ~ 100) = 정시 꾸준함 50 + 앱 점수 15(100 이 흔해 보조) + 사진 빼곡함 20(미리보기 잉크 면적 · 반에서 가장 빼곡한 학생 = 100) + AI 15
   순서 = 기준을 넘은 학생(정시 60% 이상 · 점수 50 이상 · 오답정리는 1 · 2단계) → 한 번도 안 받은 학생 → 가장 오래전 수상자 → 점수
   같은 학생이 두 상 초안에 오르지 않게 · 문자 · 알림톡은 보내지 않는다 · 이름 · 번호는 AI 에 안 감
   ============================================================ */
/* 20261219a(migration-175) — 단계형: 한 번 부를 때 학생 STEP_STUDENTS 명만 사진을 봄(작은 미리보기 THUMBS_PER 장 · 한 장씩 받고 바로 버림)
   사진을 볼 학생 = 정시 · 앱 점수 · 수상 이력으로만 매긴 순서에서 상 종류마다 앞 FOCUS 명 · 원본 사진 · PDF 는 받지 않음 */
const AI_TRIES = 2;
const WILD_KEEP = 6, WILD_N = 2;   /* 20261219h — 오답정리왕: 사진 · AI 로 볼 8명 = 꾸준함 순 6명 + 와일드카드 2명 */
const kstDay = (at: unknown) => { const t = Date.parse(String(at ?? "")); return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : ""; };      /* 20261219f — AI 실패는 두 번까지 다시 */
const THUMB_BUCKET = "sub-thumbs", INK_LOW = 0.03, INK_HIGH = 0.15, FOCUS = 8, STEP_STUDENTS = 2, THUMBS_PER = 3, THUMB_MAX = 1_500_000, STEP_MS = 60000;
async function IS(): Promise<Any> { return (globalThis as Any).__imagescript ?? await import("https://deno.land/x/imagescript@1.3.0/mod.ts"); }
/* 잉크 면적 — 코치룸 PDF 대표 쪽 고르기(assets/sub-view.js inkOf)와 같은 셈: 네 점마다 하나 · R+G+B < 360 이면 어두운 점 */
export function inkOfRgba(d: ArrayLike<number>): number {
  let n = 0, all = 0;
  for (let i = 0; i + 2 < d.length; i += 16) { all++; if (d[i] + d[i + 1] + d[i + 2] < 360) n++; }
  return all ? n / all : 0;
}
/* 미리보기 한 장 받기(서버 키 · 작은 JPEG) — 실패하면 null */
async function thumbBytes(path: string): Promise<Uint8Array | null> {
  try {
    const key = env("SUPABASE_SERVICE_ROLE_KEY");
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10000);
    const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${THUMB_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: { apikey: key, Authorization: "Bearer " + key }, signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    return buf.byteLength && buf.byteLength <= THUMB_MAX ? buf : null;
  } catch { return null; }
}
async function inkOfBytes(bytes: Uint8Array): Promise<number | null> {
  try {
    const img: Any = await (await IS()).decode(bytes);
    return img && img.bitmap ? Math.round(inkOfRgba(img.bitmap) * 10000) / 10000 : null;
  } catch { return null; }
}

/* 20261219c(migration-176) — 선정 이유 외부용(ext_reason · 학생 · 학부모가 봄) · 내부용(int_note · 코치룸만) · 판단 방식(readable → 내용 확인 / 형태만 확인)
   20261219g — 지문 장악은 가이드북 정석(문단 · 장면별 핵심 · 비문학 / 소설 / 시가 · 마지막 체크) · 오답정리 3단계는 그대로 */
export const PROMPT2 = `아래 사진들은 한 학생이 이번 주(월 ~ 금) 낸 국어 과제 사진입니다. 학생 이름은 모릅니다. 두 가지를 0~100 점으로 매기고 선정 이유를 써 주세요.

1) 오답정리(wrong) — 정석 3단계
   1단계(나의 생각): 내가 왜 그 답을 골랐는지 근거를 적었는지 (s1)
   2단계(해설지의 생각): 정답의 근거가 되는 지문 문장 · 해설 논리를 적었는지 (s2)
   3단계 「비교 → 앞으로의 행동 기준」: 둘을 비교해 다음에 어떻게 읽고 풀지 한 줄로 정했는지 (s3 · 있으면 가산)
   1 · 2단계가 모두 있으면 70 이상, 3단계까지 구체적이면 90~100. 1 · 2단계 중 하나라도 없으면 50 이하. 오답정리가 안 보이면 0.
2) 지문 장악(text) — 가이드북 정석
   공통: 모든 정보를 요약하지 않고 문단(장면)별 핵심만 잡습니다. 글 · 그림 · 구조도 · 화살표 모두 좋습니다. 목적은 「이 지문이 어떤 구조로 전개됐는지」를 남기는 것입니다.
   비문학: 문단마다 한 줄 요약 + 문단의 역할(정의 / 원리 제시 / 과정 설명 / 비교 / 예시 / 반박 / 결론 등) + 마지막에 전체 중심 한 줄.
   소설: 장면 단위로 나누고 장면마다 이름 붙이기(예: 「주인공이 ○○와 갈등을 겪는 장면」) + 인물 심리를 함께 묶어 정리.
   시가: 화자(대상)의 「상황(객관적 사실) → 반응(주관적 정서)」 두 축으로 정리.
   마지막 체크: 쌤의 지문 장악과 비교해 놓친 핵심 · 다음 지문에 적용할 1가지를 적었으면 가산.
   정석대로 지문 전체 구조가 보이게 정리했으면 80~100, 일부 문단만이면 중간, 거의 없거나 정보를 그대로 옮겨 적기만 했으면 낮게. 인쇄된 밑줄 · 기호는 학생 표시가 아닙니다. 지문 사진이 없으면 0.

칸마다:
- readable: 손글씨 내용을 읽고 판단했으면 true, 글씨를 읽을 수 없어 모양(빼곡함 · 칸 채움 · 표시)만 봤으면 readable=false 로 두고 형태로 점수를 주세요.
- ext_reason: 학생 · 학부모가 볼 존댓말 1문장(80자 이내). 위 정석을 이 학생이 어떻게 보여 줬는지만 써 주세요(예: 「1단계에서 고른 이유를 자기 말로 적고, 2단계에서 정답 근거 문장을 정확히 찾아 비교했습니다」 / 「문단마다 역할을 적고 마지막에 전체 중심을 한 줄로 정리했습니다」).
  readable=true 일 때만 내용을 말하고, false 면 내용을 지어내지 말고 기준에 맞춘 칭찬만 쓰세요(예: 「모든 단계를 끝까지 채운 정성스러운 오답정리입니다」). 학생이 쓴 글을 그대로 옮기지 마세요.
  빼곡함 · 점수 · 정시 · 제출 · 순위 · AI · 사진 같은 선정 과정 말은 쓰지 마세요.
- int_note: 선생님만 볼 판단 근거 40자 이내(빠진 단계 · 아쉬운 점 포함).
- best: 그 점수를 가장 잘 보여 주는 사진 번호(1부터).
JSON 하나만 답하세요:
{"wrong":{"score":0,"s1":false,"s2":false,"s3":false,"readable":true,"ext_reason":"","int_note":"","best":1},"text":{"score":0,"readable":true,"ext_reason":"","int_note":"","best":1}}`;

/* 20261219j — AI 답 읽기: 코드 블록 · 앞뒤 설명 문장을 벗기고 첫 { ~ 마지막 } 만 · 잘린 답은 닫히지 않은 따옴표 · 괄호를 닫아
   마지막 온전한 칸까지 살림 · 그래도 안 되면 칸 이름으로 하나씩 찾음 */
function closeJson(t: string): Any {
  const stack: string[] = [], cuts: { at: number; st: string[] }[] = [];
  let inS = false, esc = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inS) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inS = false; continue; }
    if (ch === '"') inS = true;
    else if (ch === "{" || ch === "[") stack.push(ch === "{" ? "}" : "]");
    else if (ch === "}" || ch === "]") { stack.pop(); cuts.push({ at: i + 1, st: stack.slice() }); }
    else if (ch === ",") cuts.push({ at: i, st: stack.slice() });
  }
  const tries = [t + (inS ? '"' : "") + stack.slice().reverse().join("")];
  for (let k = cuts.length - 1; k >= 0 && tries.length < 40; k--) tries.push(t.slice(0, cuts[k].at) + cuts[k].st.slice().reverse().join(""));
  for (const c of tries) { try { const j = JSON.parse(c); if (j && typeof j === "object") return j; } catch { /* 다음 */ } }
  return null;
}
function pickFields(t: string, key: string): Any {
  const i = t.indexOf('"' + key + '"');
  if (i < 0) return null;
  const other = key === "wrong" ? t.indexOf('"text"', i) : -1, seg = t.slice(i, other > i ? other : undefined);
  const num = (k: string) => { const m = new RegExp('"' + k + '"\\s*:\\s*(-?\\d+)').exec(seg); return m ? Number(m[1]) : undefined; };
  const bool = (k: string) => { const m = new RegExp('"' + k + '"\\s*:\\s*(true|false)').exec(seg); return m ? m[1] === "true" : undefined; };
  const str = (k: string) => { const m = new RegExp('"' + k + '"\\s*:\\s*"([^"\\n]*)').exec(seg); return m ? m[1] : undefined; };
  const o: Any = { score: num("score"), s1: bool("s1"), s2: bool("s2"), s3: bool("s3"), readable: bool("readable"), ext_reason: str("ext_reason"), int_note: str("int_note"), best: num("best") };
  return Object.values(o).some((v) => v !== undefined) ? o : null;
}
export function aiJson(raw: unknown): Any {
  if (raw && typeof raw === "object") return raw;
  const t0 = String(raw ?? "").replace(/```(?:json|JSON)?/g, " ");
  const a = t0.indexOf("{");
  if (a < 0) return null;
  const b = t0.lastIndexOf("}");
  if (b > a) { try { return JSON.parse(t0.slice(a, b + 1)); } catch { /* 아래 */ } }
  const t = t0.slice(a), j = closeJson(t) || {};
  /* 닫아서 읽은 칸이 없으면 칸 이름으로 찾은 것으로 채움 */
  const w = j.wrong || pickFields(t, "wrong"), x = j.text || pickFields(t, "text");
  return w || x ? { wrong: w || undefined, text: x || undefined } : null;
}
export function parseAi2(text: unknown): Any {
  const j = aiJson(text);
  if (!j || typeof j !== "object") return null;
  const sc = (v: unknown) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
  const line = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const has = (o: unknown) => !!o && typeof o === "object" && Object.keys(o as object).length > 0;
  if (!has(j.wrong) && !has(j.text)) return null;
  const one = (o: Any, rd: boolean) => ({ ext: rd || o.ext_reason ? line(o.ext_reason, 200) : "", note: line(o.int_note ?? o.why, 60), best: Math.max(1, Math.round(Number(o.best) || 1)) });
  let wrong: Any = null, txt: Any = null;
  if (has(j.wrong)) {
    const w = j.wrong, s1 = w.s1 === true, s2 = w.s2 === true, s3 = w.s3 === true, readable = w.readable !== false;
    let ws = w.score == null ? null : sc(w.score);
    if (ws != null && readable && !(s1 && s2)) ws = Math.min(ws, 50);          /* 1 · 2단계 필수 — 읽을 수 있는데 빠지면 50 이하 */
    const wo = one(w, readable);
    wrong = { score: ws, s1, s2, s3, readable, why: wo.note, ...wo };
  }
  if (has(j.text)) {
    const t = j.text, rd = t.readable !== false, to = one(t, rd);
    txt = { score: t.score == null ? null : sc(t.score), readable: rd, why: to.note, ...to };
  }
  /* 한 칸만 읽혔으면 다른 칸은 null(그 상은 판단 없음으로 봄) */
  return { v: 2, wrong, text: txt, part: !wrong || !txt || undefined };
}
/* ============================================================
   20261222f(migration-191) — 사진마다 종류 판정 · 판정 예시 사진(few-shot) · 두 상은 각자 해당 사진으로만
   사진 종류(코드 값 · 기존 sub_files.cls 의 text · wrong 와 같은 이름 + 새 값 blank · shape · etc)
     text  = 지문 장악(확인됨) — 상자 안 · 인쇄된 문제 없이 학생이 직접 쓴 페이지(형식 자유 · 종이 · 태블릿 · 보라색 띠는 참고만)
     wrong = 오답정리(확인됨) — 인쇄된 문제(① ~ ⑤ · <보기> · 문항 번호 · 발문) + 채점 표시 + 손글씨 설명
     blank = 빈 페이지(상자는 있는데 글이 거의 없음 · 점수 0) · shape = 형태만 확인(불확실) · etc = 해당 없음
   코드 규칙 — 인쇄된 문제가 보이면 지문 장악 → 오답정리 · 손글씨 없음(지문 장악은 「조금」도) → 빈 페이지
   ============================================================ */
export const PHOTO_KINDS = ["text", "wrong", "blank", "shape", "etc", "solve"];      /* 20261224a — solve = C 풀이만(v5) */
const PK_MAP: Record<string, string> = { "지문 장악": "text", "오답정리": "wrong", "빈 페이지": "blank", "형태만 확인": "shape", "해당 없음": "etc" };
export const PROMPT3 = `「판정할 사진」은 한 학생이 이번 주(월 ~ 금) 낸 국어 과제 사진입니다. 학생 이름은 모릅니다.
먼저 사진마다 종류를 하나 고르고(photos), 그다음 두 상의 점수를 매기세요.

[사진 종류]
- 지문 장악: 테두리 상자 안에 인쇄된 문제 없이 학생이 직접 쓴 페이지. 요약 · 구조도 · 화살표 · 표 등 형식은 자유이고, 종이 손글씨와 태블릿 필기 모두 인정합니다. 맨 위 보라색 띠 「1일 1지문 장악의 힘」은 있으면 참고 단서일 뿐 꼭 있어야 하는 것은 아닙니다.
- 오답정리: 인쇄된 문제(①~⑤ 선지, <보기> 상자, 문항 번호 · 발문)가 있는 페이지에, 채점 표시와 「틀린 이유 / 맞은 이유 / 깨달음 / 느낀점」 같은 손글씨 설명이 있는 사진.
- 인쇄된 문제가 보이면 메모가 아무리 많아도 지문 장악이 아니라 오답정리입니다.
- 빈 페이지: 상자(칸)는 있는데 학생이 쓴 글이 거의 없는 사진.
- 형태만 확인: 흐리거나 작거나 멀어서 무엇인지 확실히 판독하기 어려운 사진.
- 해당 없음: 위 어느 것도 아닌 사진.
- PDF 로 낸 과제는 쪽마다 한 장씩 「사진」으로 보입니다. 같은 기준으로 고르세요. 교재 표지 · 안내 · 인쇄된 해설 · 인쇄된 지문 본문처럼 학생이 직접 쓴 글씨가 없는 쪽은 hand 「없음」입니다(인쇄된 글씨는 손글씨로 세지 마세요).
사진마다 n(사진 번호) · kind(지문 장악 / 오답정리 / 빈 페이지 / 형태만 확인 / 해당 없음) · printed_q(인쇄된 문제 · 선지 · <보기>가 보이면 true) · hand(학생 손글씨 양: 없음 / 조금 / 많음)를 적으세요.
「예시」로 먼저 보인 사진은 선생님이 고른 판정 예시입니다. 판정 대상이 아니니 번호 · 점수에 넣지 마세요.

[점수 — 두 상은 각자 해당 종류 사진만 보고 매깁니다. 서로 섞지 마세요]
1) 오답정리(wrong) — 「오답정리」로 고른 사진만 · 정석 3단계
   1단계(나의 생각): 내가 왜 그 답을 골랐는지 근거를 적었는지 (s1)
   2단계(해설지의 생각): 정답의 근거가 되는 지문 문장 · 해설 논리를 적었는지 (s2)
   3단계 「비교 → 앞으로의 행동 기준」: 둘을 비교해 다음에 어떻게 읽고 풀지 한 줄로 정했는지 (s3 · 있으면 가산)
   1 · 2단계가 모두 있으면 70 이상, 3단계까지 구체적이면 90~100. 1 · 2단계 중 하나라도 없으면 50 이하.
2) 지문 장악(text) — 「지문 장악」으로 고른 사진만 · 가이드북 정석
   공통: 모든 정보를 요약하지 않고 문단(장면)별 핵심만 잡습니다. 글 · 그림 · 구조도 · 화살표 · 표 모두 좋습니다. 목적은 「이 지문이 어떤 구조로 전개됐는지」를 남기는 것입니다.
   비문학: 문단마다 한 줄 요약 + 문단의 역할(정의 / 원리 제시 / 과정 설명 / 비교 / 예시 / 반박 / 결론 등) + 마지막에 전체 중심 한 줄.
   소설: 장면 단위로 나누고 장면마다 이름 붙이기 + 인물 심리를 함께 묶어 정리.
   시가: 화자(대상)의 「상황(객관적 사실) → 반응(주관적 정서)」 두 축으로 정리.
   마지막 체크: 쌤의 지문 장악과 비교해 놓친 핵심 · 다음 지문에 적용할 1가지를 적었으면 가산.
   지문 전체 구조가 보이게 정리했으면 80~100, 일부 문단만이면 중간, 정보를 그대로 옮겨 적기만 했으면 낮게.
그 종류 사진이 하나도 없으면 그 칸은 score 0 · best 0.

칸마다:
- readable: 손글씨 내용을 읽고 판단했으면 true, 글씨를 읽을 수 없어 모양만 봤으면 false.
- ext_reason: 학생 · 학부모가 볼 존댓말 1문장(80자 이내). 정석을 이 학생이 어떻게 보여 줬는지만. readable=false 면 내용을 지어내지 말고 기준에 맞춘 칭찬만. 학생이 쓴 글을 그대로 옮기지 마세요. 빼곡함 · 점수 · 정시 · 제출 · 순위 · AI · 사진 같은 선정 과정 말은 쓰지 마세요.
- int_note: 선생님만 볼 판단 근거 40자 이내(빠진 단계 · 아쉬운 점 포함).
- best: 그 종류 사진 중 가장 잘 보여 주는 사진 번호(판정할 사진 번호 · 1부터).
report 도구로 답하세요.`;
const KIND_ENUM = ["지문 장악", "오답정리", "빈 페이지", "형태만 확인", "해당 없음"];
const AI_TOOL3 = {
  name: "report",
  description: "사진마다 종류 · 오답정리(wrong) · 지문 장악(text) 판단 결과",
  input_schema: {
    type: "object",
    properties: {
      photos: { type: "array", items: { type: "object", properties: { n: { type: "integer" }, kind: { type: "string", enum: KIND_ENUM }, printed_q: { type: "boolean" }, hand: { type: "string", enum: ["없음", "조금", "많음"] } }, required: ["n", "kind", "printed_q", "hand"] } },
      wrong: { type: "object", properties: { score: { type: "integer" }, s1: { type: "boolean" }, s2: { type: "boolean" }, s3: { type: "boolean" }, readable: { type: "boolean" }, ext_reason: { type: "string" }, int_note: { type: "string" }, best: { type: "integer" } }, required: ["score", "s1", "s2", "s3", "readable", "ext_reason", "int_note", "best"] },
      text: { type: "object", properties: { score: { type: "integer" }, readable: { type: "boolean" }, ext_reason: { type: "string" }, int_note: { type: "string" }, best: { type: "integer" } }, required: ["score", "readable", "ext_reason", "int_note", "best"] },
    },
    required: ["photos", "wrong", "text"],
  },
};
/* 사진 한 장 — AI 가 고른 종류에 코드 규칙을 덧씌움 · 답이 없으면 형태만 확인(불확실) */
export function photoKind(p: Any): string {
  if (!p || typeof p !== "object") return "shape";
  let k = PK_MAP[String(p.kind ?? "").trim()] || (PHOTO_KINDS.includes(String(p.kind)) ? String(p.kind) : "shape");
  const hand = String(p.hand ?? "").trim();
  if (k === "text" && p.printed_q === true) k = "wrong";                       /* 인쇄된 문제가 보이면 오답정리 */
  if ((k === "text" || k === "wrong") && hand === "없음") k = "blank";
  if (k === "text" && hand === "조금") k = "blank";                            /* 상자는 있는데 글이 거의 없음 */
  return k;
}
/* 두 상마다 확인 여부 — yes(그 종류 사진 1장 이상) · shape(불확실 사진만) · blank(빈 페이지만) · no */
export function confOf(kinds: string[], kind: "wrong" | "text"): string {
  return kinds.includes(kind) ? "yes" : kinds.includes("shape") ? "shape" : kinds.includes("blank") ? "blank" : "no";
}
export function parseAi3(raw: unknown, n: number): Any {
  const j = aiJson(raw);
  const base = parseAi2(j);
  if (!base || !j) return null;
  const arr: Any[] = Array.isArray(j.photos) ? j.photos : [];
  const kinds: string[] = [];
  for (let i = 1; i <= Math.max(1, n); i++) kinds.push(photoKind(arr.find((p: Any) => Math.round(Number(p?.n)) === i) || arr[i - 1]));
  const conf = { wrong: confOf(kinds, "wrong"), text: confOf(kinds, "text") };
  (["wrong", "text"] as const).forEach((k) => {
    const o = base[k];
    if (!o) return;
    if (conf[k] !== "yes") { o.score = 0; o.best = 0; return; }
    if (!(o.best >= 1 && kinds[o.best - 1] === k)) o.best = kinds.indexOf(k) + 1;      /* best 는 그 종류 사진만 */
  });
  return { ...base, v: 3, photos: kinds, conf };
}

/* ============================================================
   20261223a(migration-200) — 판정 v4: 사진 + PDF 문서 그대로
   PDF 쪽도 사진과 같은 종류(지문 장악 · 오답정리 · 빈 페이지 · 형태만 확인 · 해당 없음) · 판정에 쓴 쪽 번호(pdf_pages)
   best — 사진 번호(PDF 쪽이 더 잘 보여 주면 0 + best_doc · best_page)
   ============================================================ */
export const PDF_RULE4 = [
  "[PDF 문서]",
  "- 「문서 k」로 붙인 PDF 는 학생이 낸 과제 파일 그대로입니다. 이 PDF에서 학생이 손으로 쓴 오답정리 쪽과 지문 장악 쪽을 찾아, 사진과 같은 기준 · 위 예시 사진과 같은 방식으로 평가하세요.",
  "- 인쇄된 표지 · 안내 · 해설 · 지문 본문은 손글씨로 세지 마세요(인쇄된 밑줄 · 기호도 학생 표시가 아닙니다). 태블릿으로 쓴 필기는 손글씨입니다.",
  "- 판정에 쓴 쪽은 pdf_pages 에 doc(문서 번호) · page(그 문서 안 쪽 번호 · 1부터) · kind · printed_q · hand 로 적으세요(손글씨가 있는 쪽 위주 · 12쪽까지).",
  "- 그 상을 가장 잘 보여 주는 것이 PDF 쪽이면 best 는 0 으로 두고 best_doc · best_page 에 그 쪽을 적으세요(사진이면 best_doc · best_page 는 0).",
].join("\n") + "\n";
export const PROMPT4 = PROMPT3.replace(/- PDF 로 낸 과제는[^\n]*\n/, "") .replace("[점수 — ", PDF_RULE4 + "\n[점수 — ")
  .replace("그 종류 사진이 하나도 없으면 그 칸은 score 0 · best 0.", "그 종류 사진 · PDF 쪽이 하나도 없으면 그 칸은 score 0 · best 0.");
const PP_ITEM = { type: "object", properties: { doc: { type: "integer" }, page: { type: "integer" }, kind: { type: "string", enum: KIND_ENUM }, printed_q: { type: "boolean" }, hand: { type: "string", enum: ["없음", "조금", "많음"] } }, required: ["doc", "page", "kind", "printed_q", "hand"] };
export const AI_TOOL4 = {
  name: "report",
  description: "사진 · PDF 쪽마다 종류 · 오답정리(wrong) · 지문 장악(text) 판단 결과",
  input_schema: {
    type: "object",
    properties: {
      photos: AI_TOOL3.input_schema.properties.photos,
      pdf_pages: { type: "array", items: PP_ITEM },
      wrong: { ...AI_TOOL3.input_schema.properties.wrong, properties: { ...AI_TOOL3.input_schema.properties.wrong.properties, best_doc: { type: "integer" }, best_page: { type: "integer" } } },
      text: { ...AI_TOOL3.input_schema.properties.text, properties: { ...AI_TOOL3.input_schema.properties.text.properties, best_doc: { type: "integer" }, best_page: { type: "integer" } } },
    },
    required: ["photos", "pdf_pages", "wrong", "text"],
  },
};
/* n = 판정한 사진 수 · docPages = 문서마다 보낸 쪽 수(모르면 0 · 쪽 번호 확인 안 함) */
export function parseAi4(raw: unknown, n: number, docPages: number[] = []): Any {
  const j = aiJson(raw);
  const base = parseAi2(j);
  if (!base || !j) return null;
  const arr: Any[] = Array.isArray(j.photos) ? j.photos : [];
  const kinds: string[] = [];
  for (let i = 1; i <= n; i++) kinds.push(photoKind(arr.find((p: Any) => Math.round(Number(p?.n)) === i) || arr[i - 1]));
  const pp: Any[] = [];
  (Array.isArray(j.pdf_pages) ? j.pdf_pages : []).forEach((p: Any) => {
    const d = Math.round(Number(p?.doc)), g = Math.round(Number(p?.page));
    if (!(d >= 1 && d <= docPages.length && g >= 1 && g <= 9999 && (!docPages[d - 1] || g <= docPages[d - 1]))) return;
    if (pp.length >= 24 || pp.some((q) => q.d === d && q.pg === g)) return;
    pp.push({ d, pg: g, k: photoKind(p) });
  });
  const all = [...kinds, ...pp.map((q) => q.k)];
  const conf = { wrong: confOf(all, "wrong"), text: confOf(all, "text") };
  (["wrong", "text"] as const).forEach((k) => {
    const o = base[k];
    if (!o) return;
    o.bd = 0; o.bp = 0;
    if (conf[k] !== "yes") { o.score = 0; o.best = 0; return; }
    const src: Any = j[k] || {}, b = Math.round(Number(src.best)) || 0, bd = Math.round(Number(src.best_doc)) || 0, bp = Math.round(Number(src.best_page)) || 0;
    const hit = pp.find((q) => q.d === bd && q.pg === bp && q.k === k);
    if (b >= 1 && kinds[b - 1] === k) o.best = b;
    else if (hit) { o.best = 0; o.bd = bd; o.bp = bp; }
    else {
      const i = kinds.indexOf(k);
      if (i >= 0) o.best = i + 1;
      else { const q = pp.find((z) => z.k === k); o.best = 0; o.bd = q ? q.d : 0; o.bp = q ? q.pg : 0; }
    }
  });
  return { ...base, v: 4, photos: kinds, pp, conf };
}

/* ============================================================
   20261224a(migration-202) — 판정 v5: 페이지(사진 한 장 · PDF 한 쪽)마다 먼저 종류를 가름
     A 지문 장악(text) = 인쇄된 문제가 없는 박스(빈칸) 페이지에 학생이 지문 구조 · 요약을 직접 쓴 것
     B 오답정리(wrong) = 틀린 문제를 다시 따져 이유 · 근거를 글로 쓴 것(문제 인쇄 페이지 위나 옆 빈칸이어도 됨)
     C 풀이만(solve)   = O/X · 정답 표시 · 밑줄 위주 → 어느 상에도 안 셈
     D 빈 페이지 · 판별 불가(blank)
   페이지마다 점수 → 지문장악왕은 A 페이지만 · 오답정리왕은 B 페이지만(가장 좋은 장 = 근거 페이지) · 그 종류 페이지가 없으면 conf no
   ============================================================ */
export const KIND5 = ["A 지문 장악", "B 오답정리", "C 풀이만", "D 빈 페이지·판별 불가"];
const PK5: Record<string, string> = { "A 지문 장악": "text", "B 오답정리": "wrong", "C 풀이만": "solve", "D 빈 페이지·판별 불가": "blank", A: "text", B: "wrong", C: "solve", D: "blank" };
export const KIND5_NAME: Record<string, string> = { text: "A 지문 장악", wrong: "B 오답정리", solve: "C 풀이만", blank: "D 빈 페이지·판별 불가" };
export const PROMPT5 = `「판정할 사진」은 한 학생이 이번 주(월 ~ 금) 낸 국어 과제입니다(사진과 PDF 문서). 학생 이름은 모릅니다.
먼저 페이지(사진 한 장 · PDF 한 쪽)마다 하나씩 따로 보고 종류를 고르세요. 묶음 전체의 인상으로 정하지 마세요.

[페이지 종류]
- A 지문 장악: 인쇄된 문제(① ~ ⑤ 선지 · <보기> 상자 · 문항 번호 · 발문)가 없는 박스(빈칸) 페이지에, 학생이 지문의 구조 · 요약을 직접 써서 정리한 페이지. 형식은 자유(글 · 구조도 · 화살표 · 표 · 태블릿 필기). 맨 위 보라색 띠 「1일 1지문 장악의 힘」은 참고 단서일 뿐입니다.
- B 오답정리: 틀린 문제를 다시 따져, 왜 그 답을 골랐는지 · 정답의 근거가 무엇인지를 학생이 문장으로 쓴 페이지. 문제가 인쇄된 페이지 위나 옆 빈칸에 썼어도 B 입니다.
- C 풀이만: 문제를 푼 흔적뿐인 페이지 — O/X · 정답 표시 · 채점 · 밑줄 · 동그라미 · 짧은 기호 · 지문 위 짧은 메모 위주. 문제가 인쇄된 페이지에 밑줄과 메모를 많이 했어도, 이유를 문장으로 따진 글이 없으면 C 입니다. 어느 상에도 세지 않습니다.
- D 빈 페이지 · 판별 불가: 학생이 쓴 것이 거의 없거나, 흐리거나 작거나 멀어서 판단할 수 없는 페이지. 교재 표지 · 안내 · 인쇄된 해설 · 인쇄된 지문 본문만 있는 쪽도 D 입니다(인쇄된 글씨 · 밑줄은 학생 글씨가 아닙니다).
- 헷갈리면: 인쇄된 문제가 보이면 A 가 아닙니다. 요약 · 이유를 직접 쓰지 않았으면 A 도 B 도 아닙니다.
페이지마다 kind(A 지문 장악 / B 오답정리 / C 풀이만 / D 빈 페이지·판별 불가) · printed_q(인쇄된 문제 · 선지 · <보기>가 보이면 true) · hand(학생 손글씨 양: 없음 / 조금 / 많음) · wrote(학생이 요약 · 구조 · 이유를 문장이나 구조도로 직접 썼으면 true · 기호 · 밑줄 · O/X 만이면 false) · score(아래 기준으로 그 페이지 하나만 본 점수 · C · D 는 0)를 적으세요. 사진은 photos 에 n(사진 번호)으로, PDF 쪽은 pdf_pages 에 doc(문서 번호) · page(그 문서 안 쪽 번호 · 1부터)로 적습니다(학생 글씨가 있는 쪽 위주 · 12쪽까지).
「예시」로 먼저 보인 사진은 선생님이 고른 판정 예시입니다(그 종류의 기준). 판정 대상이 아니니 번호 · 점수에 넣지 마세요.

[페이지 점수 — 그 페이지 종류의 기준으로 · 페이지마다 따로]
1) B 오답정리 — 정석 3단계
   1단계(나의 생각): 내가 왜 그 답을 골랐는지 근거를 적었는지 (s1)
   2단계(해설지의 생각): 정답의 근거가 되는 지문 문장 · 해설 논리를 적었는지 (s2)
   3단계 「비교 → 앞으로의 행동 기준」: 둘을 비교해 다음에 어떻게 읽고 풀지 한 줄로 정했는지 (s3 · 있으면 가산)
   1 · 2단계가 모두 있으면 70 이상, 3단계까지 구체적이면 90~100. 1 · 2단계 중 하나라도 없으면 50 이하.
2) A 지문 장악 — 가이드북 정석
   공통: 모든 정보를 요약하지 않고 문단(장면)별 핵심만 잡습니다. 목적은 「이 지문이 어떤 구조로 전개됐는지」를 남기는 것입니다.
   비문학: 문단마다 한 줄 요약 + 문단의 역할(정의 / 원리 제시 / 과정 설명 / 비교 / 예시 / 반박 / 결론 등) + 마지막에 전체 중심 한 줄.
   소설: 장면 단위로 나누고 장면마다 이름 붙이기 + 인물 심리를 함께 묶어 정리.
   시가: 화자(대상)의 「상황(객관적 사실) → 반응(주관적 정서)」 두 축으로 정리.
   지문 전체 구조가 보이게 정리했으면 80~100, 일부 문단만이면 중간, 정보를 그대로 옮겨 적기만 했으면 낮게.

[상마다 — 서로 섞지 마세요]
- wrong(오답정리왕)은 B 페이지만, text(지문장악왕)은 A 페이지만 근거로 씁니다. 그 종류 페이지가 하나도 없으면 그 칸은 score 0 · best 0.
- score: 그 종류 페이지 중 가장 좋은 페이지의 점수. best: 그 페이지의 사진 번호(PDF 쪽이면 best 0 + best_doc · best_page).
- readable: 손글씨 내용을 읽고 판단했으면 true, 글씨를 읽을 수 없어 모양만 봤으면 false.
- ext_reason: 학생 · 학부모가 볼 존댓말 1문장(80자 이내). 근거 페이지에서 정석을 어떻게 보여 줬는지만. readable=false 면 내용을 지어내지 말고 기준에 맞춘 칭찬만. 학생이 쓴 글을 그대로 옮기지 마세요. 빼곡함 · 점수 · 정시 · 제출 · 순위 · AI · 사진 같은 선정 과정 말은 쓰지 마세요.
- int_note: 선생님만 볼 판단 근거 40자 이내(빠진 단계 · 아쉬운 점 포함).
report 도구로 답하세요.`;
const PAGE5 = { kind: { type: "string", enum: KIND5 }, printed_q: { type: "boolean" }, hand: { type: "string", enum: ["없음", "조금", "많음"] }, wrote: { type: "boolean" }, score: { type: "integer" } };
const PAGE5_REQ = ["kind", "printed_q", "hand", "wrote", "score"];
export const AI_TOOL5 = {
  name: "report",
  description: "페이지(사진 · PDF 쪽)마다 종류 A · B · C · D 와 점수 · 오답정리왕(wrong) · 지문장악왕(text) 판단 결과",
  input_schema: {
    type: "object",
    properties: {
      photos: { type: "array", items: { type: "object", properties: { n: { type: "integer" }, ...PAGE5 }, required: ["n", ...PAGE5_REQ] } },
      pdf_pages: { type: "array", items: { type: "object", properties: { doc: { type: "integer" }, page: { type: "integer" }, ...PAGE5 }, required: ["doc", "page", ...PAGE5_REQ] } },
      wrong: AI_TOOL4.input_schema.properties.wrong,
      text: AI_TOOL4.input_schema.properties.text,
    },
    required: ["photos", "pdf_pages", "wrong", "text"],
  },
};
/* 페이지 한 장 — AI 가 고른 종류에 코드 규칙을 덧씌움(인쇄된 문제가 보이면 A 아님 · 직접 쓴 글이 없으면 A · B 아님) · 답이 없으면 D */
export function photoKind5(p: Any): string {
  if (!p || typeof p !== "object") return "blank";
  const raw = String(p.kind ?? "").trim();
  let k = PK5[raw] || PK5[raw.charAt(0)] || PK_MAP[raw] || (PHOTO_KINDS.includes(raw) ? raw : "blank");
  if (k === "shape" || k === "etc") k = "blank";
  const hand = String(p.hand ?? "").trim(), wrote = p.wrote === true, printed = p.printed_q === true;
  if (k === "text" && (printed || hand === "없음" || !wrote)) k = printed ? "solve" : "blank";
  if (k === "wrong" && (!wrote || hand === "없음")) k = printed ? "solve" : "blank";
  return k;
}
const pageScore = (p: Any, k: string) => (k === "text" || k === "wrong") ? Math.max(0, Math.min(100, Math.round(Number(p?.score) || 0))) : 0;
/* 두 상 — 그 종류 페이지만 · 가장 점수 높은 장 = 근거 페이지(best · bd · bp) · 없으면 conf no · 오답정리 1 · 2단계가 빠지면 50 이하 */
export function awardFrom(r: Any): Any {
  const all = [...(r.photos || []).map((k: string, i: number) => ({ k, s: Number(r.ps?.[i]) || 0, b: i + 1, bd: 0, bp: 0 })),
               ...(r.pp || []).map((q: Any) => ({ k: q.k, s: Number(q.s) || 0, b: 0, bd: q.d, bp: q.pg }))];
  r.conf = {};
  const seen = all.filter((z) => z.k !== "fail");      /* 20261224b — 판정 실패 페이지는 빼고 */
  (["wrong", "text"] as const).forEach((kind) => {
    const L = all.filter((z) => z.k === kind);
    /* 그 종류 페이지가 없으면 no · 모든 페이지가 D(빈 페이지 · 판별 불가)면 blank(코치룸 「빈 페이지」) · 모두 판정 실패면 unseen */
    r.conf[kind] = L.length ? "yes" : seen.length && seen.every((z) => z.k === "blank") ? "blank" : seen.length ? "no" : "unseen";
    const o = r[kind];
    if (!o) return;
    if (!L.length) { o.score = 0; o.best = 0; o.bd = 0; o.bp = 0; return; }
    const top = L.reduce((a, b) => (b.s > a.s ? b : a));
    o.best = top.b; o.bd = top.bd; o.bp = top.bp;
    o.score = kind === "wrong" && o.readable !== false && !(o.s1 && o.s2) ? Math.min(top.s, 50) : top.s;
  });
  return r;
}
export function parseAi5(raw: unknown, n: number, docPages: number[] = []): Any {
  const j = aiJson(raw);
  const base = parseAi2(j);
  if (!base || !j) return null;
  const arr: Any[] = Array.isArray(j.photos) ? j.photos : [];
  /* rs — AI 가 그 페이지에 준 점수 그대로(선생님이 A · B 로 고치면 그 점수를 씀) */
  const kinds: string[] = [], ps: number[] = [], rs: number[] = [];
  for (let i = 1; i <= n; i++) { const p = arr.find((q: Any) => Math.round(Number(q?.n)) === i) || arr[i - 1]; const k = photoKind5(p); kinds.push(k); ps.push(pageScore(p, k)); rs.push(pageScore(p, "text")); }
  const pp: Any[] = [];
  (Array.isArray(j.pdf_pages) ? j.pdf_pages : []).forEach((p: Any) => {
    const d = Math.round(Number(p?.doc)), g = Math.round(Number(p?.page));
    if (!(d >= 1 && d <= docPages.length && g >= 1 && g <= 9999 && (!docPages[d - 1] || g <= docPages[d - 1]))) return;
    if (pp.length >= 24 || pp.some((q) => q.d === d && q.pg === g)) return;
    const k = photoKind5(p);
    pp.push({ d, pg: g, k, s: pageScore(p, k), rs: pageScore(p, "text") });
  });
  return awardFrom({ ...base, v: 5, photos: kinds, ps, rs, pp });
}
/* 선생님이 고친 페이지 종류 — 판정 결과 위에 덮어씀(사진은 미리보기 id · PDF 쪽은 문서 id + 쪽) · v5 결과만 */
export function fixApply(ai: Any, fixes: Any[]): Any {
  if (!ai || !(Number(ai.v) >= 5) || !Array.isArray(fixes) || !fixes.length) return ai;
  const r: Any = { ...ai, photos: (ai.photos || []).slice(), ps: (ai.ps || []).slice(), pp: (ai.pp || []).map((q: Any) => ({ ...q })),
                   wrong: ai.wrong ? { ...ai.wrong } : ai.wrong, text: ai.text ? { ...ai.text } : ai.text, hp: [] as number[] };
  const pids = (r.pids || []).map(String), dids = (r.dids || []).map(String);
  fixes.forEach((fx: Any) => {
    const k = String(fx?.k || "");
    if (!["text", "wrong", "solve", "blank"].includes(k)) return;
    const i = fx.f != null ? pids.indexOf(String(fx.f)) : -1;
    const sc = (raw: unknown) => (k === "text" || k === "wrong") ? Math.max(0, Math.min(100, Math.round(Number(raw) || 0))) : 0;
    if (i >= 0) { r.photos[i] = k; r.ps[i] = sc(Array.isArray(r.rs) ? r.rs[i] : 0); if (!r.hp.includes(i)) r.hp.push(i); return; }
    const di = fx.d != null ? dids.indexOf(String(fx.d)) : -1, pg = Math.round(Number(fx.pg)) || 0;
    if (di >= 0 && pg >= 1) {
      const q = r.pp.find((z: Any) => z.d === di + 1 && z.pg === pg);
      if (q) { q.k = k; q.s = sc(q.rs); q.h = true; } else r.pp.push({ d: di + 1, pg, k, s: 0, h: true });
    }
  });
  return awardFrom(r);
}
/* 선생님이 고친 종류를 다시 판정 때 알려 줌(그대로 따르게) */
export function fixHint(fixes: Any[], pids: string[], dids: string[]): string {
  const out: string[] = [];
  (fixes || []).forEach((fx: Any) => {
    const nm = KIND5_NAME[String(fx?.k || "")];
    if (!nm) return;
    const i = fx.f != null ? pids.map(String).indexOf(String(fx.f)) : -1;
    if (i >= 0) { out.push("학생 사진 P" + (i + 1) + " = " + nm); return; }
    const di = fx.d != null ? dids.map(String).indexOf(String(fx.d)) : -1;
    if (di >= 0 && Number(fx.pg) >= 1) out.push("문서 " + (di + 1) + "의 " + Math.round(Number(fx.pg)) + "쪽 = " + nm);
  });
  return out.length ? "[선생님 확인] 아래 페이지 종류는 선생님이 직접 확인했습니다. 그대로 따르고 그 종류 기준으로 점수를 매기세요: " + out.slice(0, 12).join(" · ") + "\n" : "";
}
/* ============================================================
   20261224b(migration-203) — 판정 v6: 실제 AI 답을 페이지에 잇는 방식 고침
   원인(12/19 재판정 · 페이지 대부분 D): 학생 사진 이름표가 「사진 1」뿐이고 예시 사진(「예시」 · 번호 없음)이 같은 요청 앞에 섞임 →
     AI 가 예시까지 세어 번호를 매기거나(9 · 10 · 11) · 0부터 세거나 · 칸 이름을 바꾸면 코드가 그 페이지를 못 찾아 「D 빈 페이지」(s 0)로 채움
     · A · B 라고 답했어도 wrote 칸이 빠지면 D 로 내림
   고침: 학생 사진마다 「학생 사진 P1」 · 예시마다 「예시 R1」 이름표 → 답도 page 칸에 「P1」로 받음
     · 번호만 온 답(1부터 · 0부터 · 예시 포함 번호) · 칸 이름이 다른 답 · 순서만 맞는 답도 읽음 · 예시(R) 답은 버림
     · 답에 없거나 읽을 수 없는 페이지는 D 가 아니라 「판정 실패(fail)」 → 다시 시도(AI_TRIES 번까지) · 빈 페이지로 확정하지 않음
     · wrote 가 빠지면 AI 가 고른 종류를 믿음(false 일 때만 내림 · 손글씨 많음이면 C · 아니면 인쇄된 문제 → C · 없으면 D)
   ============================================================ */
/* 20261224c — D 를 둘로: blank = D 빈 페이지(학생이 거의 안 씀) · unread = D 판별 불가(글씨는 있는데 못 읽음 → 그 장만 더 크게 한 번 더) */
export const KIND7 = ["A 지문 장악", "B 오답정리", "C 풀이만", "D 빈 페이지", "D 판별 불가"];
const PAGE7 = { ...PAGE5, kind: { type: "string", enum: KIND7 } };
const P_LABEL = (i: number) => "학생 사진 P" + (i + 1);
const R_LABEL = (i: number) => "예시 R" + (i + 1);
export const PROMPT6 = PROMPT5
  .replace("사진은 photos 에 n(사진 번호)으로,", "학생 사진은 photos 에 page(사진 앞 이름표 「학생 사진 P1」의 P1 · P2 … 그대로)로 학생 사진마다 하나씩,")
  .replace("kind(A 지문 장악 / B 오답정리 / C 풀이만 / D 빈 페이지·판별 불가)", "kind(A 지문 장악 / B 오답정리 / C 풀이만 / D 빈 페이지 / D 판별 불가)")
  + "\n[번호] 학생 사진은 「학생 사진 P1」처럼 이름표가 붙어 있습니다. photos 의 page 칸에 P1 · P2 … 를 그대로 적으세요. 「예시 R1」 같은 예시 사진은 photos 에 넣지 마세요."
  + "\n[D 나누기] D 는 둘로 나눠 적으세요. 「D 빈 페이지」 = 학생이 쓴 것이 거의 없음(표지 · 안내 · 인쇄된 해설 · 인쇄된 지문만 있는 쪽 포함). 「D 판별 불가」 = 학생 글씨는 보이는데 흐리거나 작거나 멀어서 읽을 수 없음. 손글씨를 읽을 수 있으면 먼저 A · B · C 중에서 고르고, 정말 읽을 수 없을 때만 「D 판별 불가」로 적으세요.";
export const AI_TOOL6 = {
  name: "report",
  description: AI_TOOL5.description,
  input_schema: {
    type: "object",
    properties: {
      photos: { type: "array", items: { type: "object", properties: { page: { type: "string", description: "학생 사진 이름표 P1 · P2 …" }, ...PAGE7 }, required: ["page", ...PAGE5_REQ] } },
      pdf_pages: { type: "array", items: { type: "object", properties: { doc: { type: "integer" }, page: { type: "integer" }, ...PAGE7 }, required: ["doc", "page", ...PAGE5_REQ] } },
      wrong: AI_TOOL4.input_schema.properties.wrong,
      text: AI_TOOL4.input_schema.properties.text,
    },
    required: ["photos", "pdf_pages", "wrong", "text"],
  },
};
const pickKey = (o: Any, keys: string[]) => { for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k]; return undefined; };
const bool6 = (v: unknown) => v === true || v === "true" ? true : v === false || v === "false" ? false : undefined;
/* 페이지 이름 — 「P3」 · 「R2」 · 「#3」(번호만) · 「」 */
export function pageKey(o: Any): string {
  const v = pickKey(o, ["page", "id", "label", "photo", "name", "image", "n", "index", "no", "num", "number"]);
  if (typeof v === "number" && Number.isFinite(v)) return "#" + Math.round(v);
  const s = String(v ?? "").replace(/\s+/g, "").toUpperCase();
  let m = /^(?:학생사진|학생|사진|PHOTO|IMAGE)?P(\d{1,3})$/.exec(s); if (m) return "P" + Number(m[1]);
  m = /^(?:예시|EXAMPLE|REF)?R(\d{1,3})$/.exec(s); if (m) return "R" + Number(m[1]);
  if (/^예시/.test(s)) return "R0";
  m = /^(?:학생사진|학생|사진|PHOTO|IMAGE)?#?(\d{1,3})(?:번)?$/.exec(s); if (m) return "#" + Number(m[1]);
  return "";
}
/* 페이지 한 장 — 종류(칸 이름이 달라도) · 코드 규칙 · 모르는 종류 · 빈 답은 fail(빈 페이지로 확정하지 않음) */
export function photoKind6(p: Any): string {
  if (!p || typeof p !== "object") return "fail";
  const raw = String(pickKey(p, ["kind", "type", "category", "page_kind", "class", "label_kind"]) ?? "").trim();
  if (!raw) return "fail";
  const hand0 = String(pickKey(p, ["hand", "handwriting", "hand_amount"]) ?? "").trim();
  /* 20261224c — 판별 불가(글씨는 있는데 못 읽음)는 D 빈 페이지와 따로 · 예전 한 칸 「D 빈 페이지·판별 불가」는 손글씨가 있으면 판별 불가 */
  if (/판별\s*불가|읽을\s*수\s*없|unread|unreadable/i.test(raw) && (!/빈\s*페이지/.test(raw) || (hand0 && hand0 !== "없음"))) return "unread";
  let k = PK5[raw] || PK5[raw.charAt(0).toUpperCase()] || PK_MAP[raw] || (PHOTO_KINDS.includes(raw) ? raw : "")
    || (/지문\s*장악/.test(raw) ? "text" : /오답/.test(raw) ? "wrong" : /풀이/.test(raw) ? "solve" : /빈|판별/.test(raw) ? "blank" : "");
  if (!k) return "fail";
  if (k === "shape" || k === "etc") k = "blank";
  const hand = String(pickKey(p, ["hand", "handwriting", "hand_amount"]) ?? "").trim();
  const wrote = bool6(pickKey(p, ["wrote", "written", "self_written", "wrote_summary"])), printed = bool6(pickKey(p, ["printed_q", "printed", "printed_question"]));
  if (k === "text" && printed === true) k = "solve";
  /* 직접 쓴 글이 없다고 한 A · B — 손글씨 많음이면 C(빈 페이지 아님) · 아니면 v5 그대로(인쇄된 문제 → C · 없으면 D) */
  if ((k === "text" || k === "wrong") && (wrote === false || hand === "없음")) k = hand === "많음" || printed === true ? "solve" : "blank";
  return k;
}
const score6 = (p: Any, k: string) => (k === "text" || k === "wrong") ? Math.max(0, Math.min(100, Math.round(Number(pickKey(p, ["score", "page_score", "points"])) || 0))) : 0;
/* 학생 사진 n 장에 답 잇기 — refN = 같은 요청에 넣은 예시 장 수 */
export function photoMap(j: Any, n: number, refN = 0): Any[] {
  const arr0 = pickKey(j, ["photos", "photo_pages", "student_photos", "images", "pages"]);
  const arr: Any[] = (Array.isArray(arr0) ? arr0 : []).filter((o: Any) => o && typeof o === "object");
  const keyed = arr.map((o) => ({ o, k: pageKey(o) })).filter((z) => !z.k.startsWith("R"));
  const out: Any[] = Array.from({ length: n }, () => null);
  const ps = keyed.filter((z) => z.k.startsWith("P"));
  if (ps.length) { ps.forEach((z) => { const i = Number(z.k.slice(1)) - 1; if (i >= 0 && i < n && !out[i]) out[i] = z.o; }); return out; }
  const nums = keyed.filter((z) => z.k.startsWith("#")).map((z) => ({ o: z.o, v: Number(z.k.slice(1)) }));
  if (nums.length) {
    const has = (lo: number) => Array.from({ length: n }, (_, i) => lo + i).every((v) => nums.some((z) => z.v === v));
    /* 1부터 · 0부터 · 예시까지 센 번호(R + 1 부터) — 학생 사진이 모두 맞는 쪽 · 없으면 1부터로 맞는 것만 */
    const base = has(1) && !nums.some((z) => z.v > n) ? 1 : refN > 0 && has(refN + 1) ? refN + 1 : has(0) ? 0 : has(1) ? 1 : nums.some((z) => z.v > n) && refN > 0 ? refN + 1 : 1;
    nums.forEach((z) => { const i = z.v - base; if (i >= 0 && i < n && !out[i]) out[i] = z.o; });
    return out;
  }
  /* 이름 · 번호가 없는 답 — 개수가 맞을 때만 순서로(예시까지 답했으면 뒤쪽 n 개) */
  const plain = keyed.map((z) => z.o);
  if (plain.length === n) return plain;
  if (refN > 0 && plain.length === n + refN) return plain.slice(refN);
  return out;
}
export function parseAi6(raw: unknown, n: number, docPages: number[] = [], refN = 0): Any {
  const j = aiJson(raw);
  const base = parseAi2(j);
  if (!base || !j) return null;
  const mp = photoMap(j, n, refN);
  const kinds: string[] = [], ps: number[] = [], rs: number[] = [];
  mp.forEach((p) => { const k = photoKind6(p); kinds.push(k); ps.push(score6(p, k)); rs.push(score6(p, "text")); });
  const pp: Any[] = [];
  const pa0 = pickKey(j, ["pdf_pages", "pdf", "documents", "doc_pages"]);
  (Array.isArray(pa0) ? pa0 : []).forEach((p: Any) => {
    const d = Math.round(Number(pickKey(p, ["doc", "document", "d", "file"]))), g = Math.round(Number(pickKey(p, ["page", "pg", "p", "page_no"])));
    if (!(d >= 1 && d <= docPages.length && g >= 1 && g <= 9999 && (!docPages[d - 1] || g <= docPages[d - 1]))) return;
    if (pp.length >= 24 || pp.some((q) => q.d === d && q.pg === g)) return;
    const k = photoKind6(p);
    pp.push({ d, pg: g, k, s: score6(p, k), rs: score6(p, "text") });
  });
  const pf = kinds.filter((k) => k === "fail").length + pp.filter((q) => q.k === "fail").length;
  return awardFrom({ ...base, v: JUDGE_V, photos: kinds, ps, rs, pp, pf });
}
/* 답 원문 — 학생 정보 없이 모양만(king_ai_runs.raw · 원인 추적) · 글 칸(이유 · 메모)은 글자 수만 · 6000자까지 */
export function rawShape(input: unknown, labels: string): Any {
  const FREE = /^(ext_reason|int_note|why|ext|note|reason|comment|text_note)$/;
  const walk = (v: Any, key = "", d = 0): Any => {
    if (d > 5) return "…";
    if (Array.isArray(v)) return v.slice(0, 40).map((x) => walk(x, key, d + 1));
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).slice(0, 20).map((k) => [k.slice(0, 30), walk(v[k], k, d + 1)]));
    if (typeof v === "string") return FREE.test(key) || v.length > 30 ? "<글 " + v.length + "자>" : v.replace(/\d{6,}/g, "###");
    return typeof v === "number" || typeof v === "boolean" || v === null ? v : String(v).slice(0, 20);
  };
  let s = "";
  try { s = JSON.stringify(walk(input)); } catch { s = ""; }
  if (s.length > 6000) s = s.slice(0, 6000);
  try { return { labels, ans: JSON.parse(s) }; } catch { return { labels, cut: true, ans: s }; }
}
/* 근거 페이지 이름 — 「12/18 사진 2」(그 날 낸 사진 순서) · 「12/18 PDF 3쪽」 */
export function evdOf(x: Any, t: Any, pq: Any = null): string {
  const T: Any[] = x.allT || x.thumbs || [];
  if (t) {
    const day = String(t.day || "");
    if (t.kind === "page") return (mdOf(day) + " PDF " + (Number(t.pg) || 1) + "쪽").trim();
    const same = T.filter((z: Any) => z.kind === "image" && String(z.day) === day).reverse();
    const n = same.findIndex((z: Any) => String(z.id) === String(t.id)) + 1;
    return (mdOf(day) + " 사진 " + (n || 1)).trim();
  }
  if (pq) { const d = (x.docsL || []).find((z: Any) => String(z.id) === String(pq.id)); return (mdOf(String(d?.day || "")) + " PDF " + pq.pg + "쪽").trim(); }
  return "";
}
/* 근거 표에 남길 페이지 목록(12장까지) · 종류 수(A · B · C · D) */
export function pagesOf(x: Any): Any[] {
  const ai = x.ai;
  if (!ai || !(Number(ai.v) >= 5)) return [];
  const T: Any[] = x.allT || x.thumbs || [];
  const hp: number[] = Array.isArray(ai.hp) ? ai.hp : [];
  const pl = (ai.pids || []).map((id: unknown, i: number) => { const t = T.find((z: Any) => String(z.id) === String(id)); return { f: Number(id), k: ai.photos[i], s: Number(ai.ps?.[i]) || 0, day: t ? String(t.day || "") : "", h: hp.includes(i) || undefined }; });
  const dl = (ai.pp || []).map((q: Any) => {
    const did = (ai.dids || [])[q.d - 1], t = T.find((z: Any) => z.kind === "page" && String(z.par) === String(did) && Number(z.pg) === Number(q.pg)), doc = (x.docsL || []).find((z: Any) => String(z.id) === String(did));
    return { f: t ? Number(t.id) : null, d: did != null ? Number(did) : null, pg: q.pg, k: q.k, s: Number(q.s) || 0, day: String(doc?.day || t?.day || ""), h: q.h || undefined };
  });
  return [...pl, ...dl].slice(0, 12);
}
export function kcOf(pages: Any[]): Any { const n = (k: string) => pages.filter((p) => p.k === k).length; return { a: n("text"), b: n("wrong"), c: n("solve"), d: n("blank"), u: n("unread"), f: n("fail") }; }      /* u — D 판별 불가(20261224c) */      /* f — 판정 실패(20261224b) */

/* ---------- 판정 예시 사진(비공개 저장소 king-ref · 직원이 코치룸에서 올림) — 함수 안 10분 캐시
     20261224a(migration-202) — 예시 8장(종류마다 4장까지 · 모두 8장) + 선생님이 고친 페이지 4장(미리보기 · sub-thumbs · 그 종류 이름표)
     판정 기억을 다시 볼지 가르는 표시(stamp)는 king_refs 만으로(고친 페이지가 늘 때마다 모든 학생을 다시 보지 않게) ---------- */
const REF_BUCKET = "king-ref", REF_TTL = 10 * 60000, REF_PER = 4, REF_MAX = 8, FIX_MAX = 4, REF_BYTES = 1_500_000;
const REF_LABEL: Record<string, string> = { text: "아래는 A 지문 장악 예시입니다(판정 대상 아님).", wrong: "아래는 B 오답정리 예시입니다(판정 대상 아님).",
  none: "아래는 C 풀이만 · D 빈 페이지 예시입니다 — 어느 상에도 세지 않습니다(판정 대상 아님)." };
const FIX_LABEL: Record<string, string> = { text: "선생님이 바로잡은 예시 — A 지문 장악입니다(판정 대상 아님).", wrong: "선생님이 바로잡은 예시 — B 오답정리입니다(판정 대상 아님).",
  solve: "선생님이 바로잡은 예시 — C 풀이만입니다. 어느 상에도 세지 않습니다(판정 대상 아님).", blank: "선생님이 바로잡은 예시 — D 빈 페이지 · 판별 불가입니다(판정 대상 아님)." };
type Ref = { kind: string; data: string; fix?: boolean };
let refCache: { at: number; stamp: string; list: Ref[] } | null = null;
export function refReset() { refCache = null; }
/* 예시 고르기 — 지문 장악 · 오답정리 · 해당 없음 순(종류마다 4장까지) · 모두 8장 */
export function refChoose(rows: Any[]): Any[] {
  const by = (k: string) => (Array.isArray(rows) ? rows : []).filter((r: Any) => r && r.kind === k && r.path).slice(0, REF_PER);
  return [...by("text"), ...by("wrong"), ...by("none")].slice(0, REF_MAX);
}
export function fixChoose(rows: Any[]): Any[] {
  return (Array.isArray(rows) ? rows : []).filter((r: Any) => r && FIX_LABEL[r.kind] && r.path && /^[A-Za-z0-9_./-]{1,300}$/.test(String(r.path)) && !String(r.path).includes("..")).slice(0, FIX_MAX);
}
async function refBytes(path: string, bucket = REF_BUCKET): Promise<string | null> {
  try {
    const key = env("SUPABASE_SERVICE_ROLE_KEY");
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10000);
    const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: { apikey: key, Authorization: "Bearer " + key }, signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const buf = await r.arrayBuffer();
    return buf.byteLength && buf.byteLength <= REF_BYTES ? b64(buf) : null;
  } catch { return null; }
}
export async function refsGet(now = Date.now()): Promise<{ stamp: string; list: Ref[] }> {
  if (refCache && now - refCache.at < REF_TTL) return refCache;
  let got: Any = null;
  try { got = await rpc("king_ref_pick", {}); } catch { got = null; }      /* 191 전 · 실패 — 예시 없이 글 기준만 */
  const list: Ref[] = [];
  for (const r of refChoose(got && Array.isArray(got.rows) ? got.rows : [])) { const d = await refBytes(String(r.path)); if (d) list.push({ kind: String(r.kind), data: d }); }
  const stamp = list.length ? String(got?.stamp || "") : "";
  for (const r of fixChoose(got && Array.isArray(got.fix) ? got.fix : [])) { const d = await refBytes(String(r.path), "sub-thumbs"); if (d) list.push({ kind: String(r.kind), data: d, fix: true }); }
  refCache = { at: now, stamp, list };
  return refCache;
}
/* 예시 블록 — 종류마다 이름표 + 사진 · 예시(king_refs) 마지막에 캐시 표시(같은 예시로 여러 학생을 볼 때 입력 비용을 줄임) · 고친 페이지는 그 뒤 */
export function refBlocks(list: Ref[]): Any[] {
  const out: Any[] = [];
  let last = "", cacheAt = -1;
  list.forEach((r, ri) => {
    const lb = r.fix ? FIX_LABEL[r.kind] || FIX_LABEL.blank : REF_LABEL[r.kind] || REF_LABEL.none;
    if (lb !== last) { out.push({ type: "text", text: lb }); last = lb; }
    out.push({ type: "text", text: R_LABEL(ri) });      /* 20261224b — 예시 R1 · R2 …(학생 사진 P1 과 섞이지 않게) */
    out.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: r.data } });
    if (!r.fix) cacheAt = out.length - 1;
  });
  if (cacheAt < 0 && out.length) cacheAt = out.length - 1;
  if (cacheAt >= 0) out[cacheAt] = { ...out[cacheAt], cache_control: { type: "ephemeral" } };
  return out;
}

/* 실패했을 때 내부 근거에 남길 답 앞부분 — 전화번호 같은 숫자 줄은 가림 */
export function rawHead(text: unknown): string {
  return String(text ?? "").replace(/\d[\d\s-]{6,}\d/g, "###").replace(/\s+/g, " ").trim().slice(0, 200);
}
const AI_TOOL = {
  name: "report",
  description: "오답정리(wrong) · 지문 장악(text) 판단 결과",
  input_schema: {
    type: "object",
    properties: {
      wrong: { type: "object", properties: { score: { type: "integer" }, s1: { type: "boolean" }, s2: { type: "boolean" }, s3: { type: "boolean" }, readable: { type: "boolean" }, ext_reason: { type: "string" }, int_note: { type: "string" }, best: { type: "integer" } }, required: ["score", "s1", "s2", "s3", "readable", "ext_reason", "int_note", "best"] },
      text: { type: "object", properties: { score: { type: "integer" }, readable: { type: "boolean" }, ext_reason: { type: "string" }, int_note: { type: "string" }, best: { type: "integer" } }, required: ["score", "readable", "ext_reason", "int_note", "best"] },
    },
    required: ["wrong", "text"],
  },
};

/* imgs — base64 JPEG 글 또는 { type, data }(큰 사진 원본은 png · webp 일 수 있음) · docs — { data(base64 PDF), day, sent, all, cut } */
export function docLabel(d: Any, i: number): string {
  const md = /^\d{4}-\d{2}-\d{2}$/.test(String(d?.day || "")) ? (+d.day.slice(5, 7)) + "/" + (+d.day.slice(8, 10)) + " 제출 · " : "";
  return "문서 " + (i + 1) + " — " + md + (d?.cut ? "전체 " + d.all + "쪽 중 앞 " + d.sent + "쪽만 붙임" : d?.sent ? d.sent + "쪽" : "쪽 수 모름");
}
/* 20261224c — 한 요청 한도(REQ_IMGS 장 · REQ_KB) 넘으면 나눠 보냄 · PDF 문서는 첫 묶음에 · 결과를 이어 붙여 상 다시 계산 */
type Img = string | { type: string; data: string };
const imgKb = (d: Img) => Math.round((typeof d === "string" ? d : d.data).length * 0.75 / 1024);
export function imgChunks(imgs: Img[], cap = REQ_IMGS, capKb = REQ_KB): number[][] {
  const out: number[][] = []; let cur: number[] = [], kb = 0;
  imgs.forEach((d, i) => { const k = imgKb(d); if (cur.length && (cur.length >= cap || kb + k > capKb)) { out.push(cur); cur = []; kb = 0; } cur.push(i); kb += k; });
  if (cur.length || !out.length) out.push(cur);
  return out;
}
export function mergeAi(parts: Any[]): Any {
  if (parts.length === 1) return parts[0];
  const r: Any = { ...parts[0], photos: [], ps: [], rs: [], pp: [], pf: 0 };
  for (const p of parts) {
    r.photos.push(...(p.photos || [])); r.ps.push(...(p.ps || [])); r.rs.push(...(p.rs || [])); r.pp.push(...(p.pp || [])); r.pf += Number(p.pf) || 0;
    if (p.wrong && r.wrong) { r.wrong = { ...r.wrong, s1: !!(r.wrong.s1 || p.wrong.s1), s2: !!(r.wrong.s2 || p.wrong.s2), s3: !!(r.wrong.s3 || p.wrong.s3), readable: r.wrong.readable !== false || p.wrong.readable !== false }; }
  }
  r.parts = parts.length;
  return awardFrom(r);
}
async function scoreAll(key: string, imgs: Img[], refs: Ref[], docs: Any[], hintOf: (ix: number[], withDocs: boolean) => string): Promise<{ r: Any; cost: number; inTok: number; outTok: number; raw: Any; parts: number }> {
  const ch = imgChunks(imgs);
  if (ch.length === 1) { const g = await scoreImgs(key, imgs, refs, docs, hintOf(ch[0], true)); return { ...g, parts: 1 }; }
  const rs: Any[] = [], raws: Any[] = []; let cost = 0, inTok = 0, outTok = 0;
  for (let c = 0; c < ch.length; c++) {
    try {
      const g = await scoreImgs(key, ch[c].map((i) => imgs[i]), refs, c === 0 ? docs : [], hintOf(ch[c], c === 0));
      rs.push(g.r); raws.push(g.raw); cost += g.cost; inTok += g.inTok; outTok += g.outTok;
    } catch (e) { (e as Any).cost = cost + (Number((e as Any).cost) || 0); (e as Any).inTok = inTok + (Number((e as Any).inTok) || 0); (e as Any).outTok = outTok + (Number((e as Any).outTok) || 0); throw e; }
  }
  const raw = { labels: raws.map((x) => String(x?.labels || "")).join(" | "), parts: ch.length, ans: raws[0]?.ans ?? null };
  return { r: mergeAi(rs), cost, inTok, outTok, raw, parts: ch.length };
}
async function scoreImgs(key: string, imgs: (string | { type: string; data: string })[], refs: Ref[] = [], docs: Any[] = [], hint = ""): Promise<{ r: Any; cost: number; inTok: number; outTok: number; raw: Any }> {
  if (!imgs.length && !docs.length) return { r: null, cost: 0, inTok: 0, outTok: 0, raw: null };
  /* 20261222f — 예시(있으면 · 이름표) → 판정할 사진 → 지시문(사진마다 종류)
     20261223a — 사진 뒤에 PDF 문서 그대로(문서마다 이름표 · 날짜 · 붙인 쪽 수) · 지시문 PROMPT4 · 도구 AI_TOOL4 */
  const content: Any[] = refBlocks(refs);
  if (content.length) content.push({ type: "text", text: docs.length ? "아래부터 판정할 사진 · 문서입니다." : "아래부터 판정할 사진입니다." });
  imgs.forEach((d, i) => {
    const o = typeof d === "string" ? { type: "image/jpeg", data: d } : d;
    content.push({ type: "text", text: P_LABEL(i) }); content.push({ type: "image", source: { type: "base64", media_type: o.type, data: o.data } });      /* 20261224b — 학생 사진 P1 · P2 … */
  });
  docs.forEach((d, i) => { content.push({ type: "text", text: docLabel(d, i) }); content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: d.data } }); });
  content.push({ type: "text", text: (imgs.length ? "" : "이번에는 사진이 없습니다(photos 는 빈 배열). ") + (docs.length ? "" : "이번에는 PDF 문서가 없습니다(pdf_pages 는 빈 배열). ") + hint + PROMPT6 });      /* 20261224a — v5 페이지마다 종류 · 선생님 확인 · 20261224b — v6 이름표 */
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), AI_MS);
  let res: Response;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      /* 20261219j — report 도구로 답을 강제(형식이 정해진 칸으로 받음) · 20261223a PDF 쪽 목록까지 3000 토큰 */
      body: JSON.stringify({ model: MODEL, max_tokens: 4000, tools: [AI_TOOL6], tool_choice: { type: "tool", name: "report" }, messages: [{ role: "user", content }] }),
      signal: ctl.signal,
    });
  } catch (e) {
    clearTimeout(tm);
    throw new Error((e as Error)?.name === "AbortError" ? "AI 시간 초과" : "AI 연결 실패");
  }
  clearTimeout(tm);
  const body: Any = await res.json().catch(() => null);
  if (!res.ok) {
    /* 20261219f — 실패 이유를 남김(로그 · 내부 근거) · 키 값은 남기지 않음 */
    const why = res.status === 401 ? "badkey" : "ai" + res.status + (body?.error?.message ? " " + String(body.error.message).replace(/\s+/g, " ").slice(0, 80) : "");
    console.error("king-pick ai", why);
    throw new Error(why);
  }
  const blocks: Any[] = Array.isArray(body?.content) ? body.content : [];
  const tool = blocks.find((c: Any) => c?.type === "tool_use" && c.input && typeof c.input === "object");
  const text = blocks.filter((c: Any) => c?.type === "text").map((c: Any) => c.text).join("\n");
  const inTok = Number(body?.usage?.input_tokens) || 0, outTok = Number(body?.usage?.output_tokens) || 0;
  /* 캐시 — 쓰기 1.25배 · 읽기 0.1배 */
  const cw = Number(body?.usage?.cache_creation_input_tokens) || 0, cr = Number(body?.usage?.cache_read_input_tokens) || 0;
  const cost = inTok * PRICE_IN + cw * PRICE_IN * 1.25 + cr * PRICE_IN * 0.1 + outTok * PRICE_OUT;
  const dp = docs.map((d) => Number(d.sent) || 0);
  const labels = "R" + refs.length + " P" + imgs.length + " D" + docs.length + " " + String(body?.stop_reason || "");
  const raw = rawShape(tool ? tool.input : text.slice(0, 4000), labels);
  const r = (tool && parseAi6(tool.input, imgs.length, dp, refs.length)) || parseAi6(text, imgs.length, dp, refs.length);
  if (!r) {
    /* 답 원문은 로그에 남기지 않음 · 앞 200자만 내부 근거(aiRaw)에 */
    console.error("king-pick ai parse", String(body?.stop_reason || ""));
    const e: Any = new Error("AI 답을 읽지 못함" + (body?.stop_reason === "max_tokens" ? "(답이 잘림)" : ""));
    e.raw = rawHead(tool ? JSON.stringify(tool.input) : text); e.rawShape = raw; e.cost = cost; e.inTok = inTok + cw + cr; e.outTok = outTok;
    throw e;
  }
  return { r, cost, inTok: inTok + cw + cr, outTok, raw };
}

/* ---------- 20261219m — 「📊 정밀 분석」 사진 종류(지문 장악 / 오답정리) · 사진마다 한 번만 (migration-182) ----------
   앱 제출 화면에 사진 칸이 하나뿐(종류 칸 없음) → 미리보기(긴 변 600px)를 이 함수와 같은 키 · 모델 · 도구 강제 방식으로 한 장씩 판별
   차례 · 하루 상한은 SQL(deep_sort_due · 설정 deep_photo_cfg.sort_day · 기본 1500) · 결과는 네 값만(text · wrong · both · etc)
   지시문의 기준은 원장 확정 문장 그대로 · 답 원문 · 학생 정보는 로그에 남기지 않음 */
export const SORT_PROMPT = [
  "이 사진은 국어 학원 학생이 과제를 내며 올린 필기 사진입니다. 아래 기준으로 종류를 하나 고르세요.",
  "· 지문 장악: 지문 본문에 표시(밑줄 · 동그라미 · 메모)가 있거나, 지문 장악 빈칸에 문단 요약 · 구조도를 그린 사진.",
  "· 오답정리: 틀린 문항 위 · 옆에 끄적이고 정리한 사진, 오답정리 칸을 채운 사진.",
  "· 둘 다 있으면 「둘 다」, 둘 다 아니면 「기타」.",
  "결과는 네 값 중 하나로만: 지문 장악 · 오답정리 · 둘 다 · 기타.",
  "",
  "필기량(hand, 0 ~ 100) — 학생이 손으로 남긴 흔적의 넓이와 양만 셉니다(인쇄된 글자 · 인쇄된 해설 · 인쇄된 표는 세지 않음).",
  "· 70 ~ 100: 밑줄 · 동그라미 · 손글씨 요약 · 메모가 페이지 여러 곳에 넓고 많음(지문 구조도 · 문단 요약 · 오답 풀이를 손으로 씀).",
  "· 40 ~ 69: 밑줄 · 표시와 짧은 메모가 몇 군데 있음.",
  "· 15 ~ 39: 표시가 조금(밑줄 몇 개 · 짧은 메모 한두 줄).",
  "· 0 ~ 14: 답 칸에 몇 글자만 씀 · 체크(✓ · O · X)만 함 · 인쇄된 해설 · 정답 페이지 · 손 흔적이 거의 없음.",
  "흐림(dim): 사진이 흐리거나 어둡거나 기울어 글씨를 알아보기 어려우면 true.",
  "report 도구로 kind · hand · dim 을 답하세요.",
].join("\n");
const SORT_TOOL = {
  name: "report",
  description: "사진 종류 하나 · 필기량 · 흐림",
  input_schema: { type: "object", properties: { kind: { type: "string", enum: ["지문 장악", "오답정리", "둘 다", "기타"] }, hand: { type: "integer", minimum: 0, maximum: 100 }, dim: { type: "boolean" } }, required: ["kind", "hand"] },
};
const SORT_MAP: Record<string, string> = { "지문 장악": "text", "오답정리": "wrong", "둘 다": "both", "기타": "etc" };
export function sortOf(input: Any): string | null { const k = input && typeof input.kind === "string" ? input.kind.trim() : ""; return SORT_MAP[k] || null; }
/* 20261225j(migration-219) — 필기량 0 ~ 100(정수) · 흐림/어두움 — 틀린 값이면 null(저장 안 함 · 다음 차례에 다시) */
export function handOf(input: Any): { hand: number; dim: boolean } | null {
  const h = Number(input?.hand);
  if (!Number.isFinite(h) || h < 0 || h > 100) return null;
  return { hand: Math.round(h), dim: input?.dim === true };
}
async function sortOne(key: string, jpegB64: string): Promise<{ cls: string | null; cost: number; hand: { hand: number; dim: boolean } | null }> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: 200, tools: [SORT_TOOL], tool_choice: { type: "tool", name: "report" },
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpegB64 } }, { type: "text", text: SORT_PROMPT }] }] }),
  });
  const body: Any = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("badkey");
  if (!res.ok) { console.error("king-pick sort ai", res.status); return { cls: null, cost: 0, hand: null }; }
  const tool = (Array.isArray(body?.content) ? body.content : []).find((c: Any) => c?.type === "tool_use");
  const cost = (Number(body?.usage?.input_tokens) || 0) * PRICE_IN + (Number(body?.usage?.output_tokens) || 0) * PRICE_OUT;
  return { cls: sortOf(tool?.input), cost, hand: handOf(tool?.input) };
}
/* 한 묶음(종류 차례 · 필기량 차례 같은 판별) — 결과 { id, cls?, hand?, dim? } */
async function sortBatch(key: string, due: Any[], started: number, budget: number, out: Any): Promise<Any[]> {
  const save: Any[] = [];
  for (let i = 0; i < due.length; i += SORT_PAR) {
    if (Date.now() - started > budget) { out.left += due.length - i; break; }
    await Promise.all(due.slice(i, i + SORT_PAR).map(async (f: Any) => {
      const bytes = f && f.path ? await thumbBytes(String(f.path)) : null;
      if (!bytes) { out.fail++; return; }
      const r = await sortOne(key, b64(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer));
      out.cost += r.cost;
      if (r.cls || r.hand) save.push({ id: f.id, ...(r.cls ? { cls: r.cls } : {}), ...(r.hand ? { hand: r.hand.hand, dim: r.hand.dim } : {}) }); else out.fail++;
    }));
  }
  return save;
}
const SORT_PAR = 6;
export async function runSort(key: string, started: number, budget = BUDGET_MS * 0.8): Promise<Any> {
  const out = { done: 0, hand: 0, fail: 0, cost: 0, left: 0 };
  for (let round = 0; round < 40; round++) {
    if (Date.now() - started > budget) break;
    const due: Any[] = await rpc("deep_sort_due", { p_limit: 12 }).catch(() => []) || [];
    if (!Array.isArray(due) || !due.length) break;
    /* 20261222a — 밀린 사진(하루 20,000장까지)을 위해 SORT_PAR 장씩 함께(차례로 하면 10분에 30장쯤) · 하루 한도 · 순서(최근부터)는 SQL deep_sort_due 그대로 */
    const save = await sortBatch(key, due, started, budget, out);
    if (save.length) out.done += Number(await rpc("deep_sort_save", { p_rows: save }).catch(() => 0)) || 0;
  }
  /* 20261225j(migration-219) — 종류가 정해진 사진 · PDF 표지 · PDF 쪽의 필기량(같은 판별 · 하루 한도 deep_photo_cfg.hand_day) — 219 전이면 차례가 없어 건너뜀 */
  const seen = new Set<number>();       /* 한 번 부를 때 같은 사진은 한 번만(못 매기면 다음 예약 · 3번까지 — SQL hand_tries) */
  for (let round = 0; round < 40; round++) {
    if (Date.now() - started > budget) break;
    const got: Any[] = await rpc("deep_hand_due", { p_limit: 12 }).catch(() => []) || [];
    const due = Array.isArray(got) ? got.filter((f: Any) => f && !seen.has(Number(f.id))) : [];
    if (!due.length) break;
    due.forEach((f: Any) => seen.add(Number(f.id)));
    const save = await sortBatch(key, due, started, budget, out);
    if (save.length) out.hand += Number(await rpc("deep_sort_save", { p_rows: save }).catch(() => 0)) || 0;
  }
  out.cost = Math.round(out.cost * 10000) / 10000;
  return out;
}

const KNAME: Record<string, string> = { wrong: "오답정리", text: "지문 장악" };
const avg = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const isNum = (v: unknown) => typeof v === "number" && Number.isFinite(v);
function mdOf(d: string) { return /^\d{4}-\d{2}-\d{2}$/.test(d) ? (+d.slice(5, 7)) + "/" + (+d.slice(8, 10)) : ""; }

/* 학생 한 명 — 입력(king_report_inputs 한 줄) → 정시 · 앱 점수 · 이상 표시 · 사진 (AI · 잉크는 나중에 채움) */
export function statOf(s: Any): Any {
  const cal: Any[] = Array.isArray(s?.cal) ? s.cal : [], hist: Any[] = Array.isArray(s?.hist) ? s.hist : [], subs: Any[] = Array.isArray(s?.subs) ? s.subs : [];
  let days = cal.length, on = cal.filter((c) => c?.status === "onTime").length;
  if (!days && hist.length) {
    const by: Record<string, boolean> = {};
    hist.forEach((h) => { const d = String(h?.at ?? "").slice(0, 10); if (d) by[d] = by[d] || !h.late; });
    days = Object.keys(by).length; on = Object.values(by).filter(Boolean).length;
  }
  const sent = hist.length || subs.length || cal.some((c) => c?.status === "onTime" || c?.status === "late");
  const wa = hist.map((h) => h?.wa).filter(isNum) as number[], tc = hist.map((h) => h?.tc).filter(isNum) as number[];
  const ungraded = hist.filter((h) => !h?.rj && !isNum(h?.wa) && !isNum(h?.tc)).length, rejected = hist.filter((h) => h?.rj).length;
  const thumbs: Any[] = (Array.isArray(s?.thumbs) ? s.thumbs : []).filter((f: Any) => f && f.path);
  /* 20261219h — 제출 일수(제때 · 늦게) · 대표 한 장(그 주 앱 오답정리 점수가 가장 높은 날 · 동점이면 빼곡함 → 늦은 날짜) */
  let subDays = cal.filter((c) => c?.status === "onTime" || c?.status === "late").length;
  if (!subDays) subDays = new Set(hist.filter((h) => !h?.rj).map((h) => kstDay(h?.at)).filter(Boolean)).size;
  const inkDay = (d: string) => avg(thumbs.filter((t) => t.day === d).map((t) => t.ink).filter((v: unknown) => isNum(v) && (v as number) >= 0));
  const reps = hist.filter((h) => isNum(h?.wa) && !h?.rj).map((h) => { const day = kstDay(h.at); return { day, wa: h.wa as number, ink: inkDay(day) }; }).filter((r) => r.day);
  reps.sort((a, b) => (b.wa - a.wa) || ((b.ink ?? -1) - (a.ink ?? -1)) || b.day.localeCompare(a.day));
  return { subDays, rep: reps[0] || null,
    sid: String(s?.sid ?? ""), days, on, late: hist.filter((h) => h?.late).length, sent: !!sent, rate: days ? on / days : 0,
    app: { wrong: avg(wa), text: avg(tc) }, has100: { wrong: wa.includes(100), text: tc.includes(100) }, has0: { wrong: wa.includes(0), text: tc.includes(0) },
    ungraded, rejected, thumbs, subs, urls: photosOf(subs), docs: docsOf(subs), pdfs: Math.max(0, Number(s?.pdfs) || 0),
    /* 20261223a(migration-200) — 그 주 PDF 줄(id · 앱 주소 · 날짜) · 200 전이면 빈 목록(예전처럼 쪽 그림 · 대표 그림만) */
    docsL: (Array.isArray(s?.docs) ? s.docs : []).filter((d: Any) => d && /^\d{1,18}$/.test(String(d.id)) && absUrl(d.src)),
    last: /^\d{4}-\d{2}-\d{2}$/.test(String(s?.award?.last ?? "")) ? String(s.award.last) : null, times: Math.max(0, Number(s?.award?.times) || 0),
    ink: null as number | null, ai: null as Any,
  };
}
/* 이상 표시 — 종류마다 · 짧은 글 */
export const STALE_FLAG = "기록 미반영(금요일 밤 12시 뒤 앱 기록 없음)";
export async function staleOf(cls: string, sat: string, stats: Any[]): Promise<Set<string>> {
  const ids = stats.map((x) => String(x?.sid ?? "")).filter((v) => /^[0-9a-f-]{36}$/i.test(v));
  try {
    const r: Any = ids.length ? await rpc("king_week_stale", { p_class: cls, p_sat: sat, p_ids: ids }) : null;
    return new Set<string>((Array.isArray(r?.ids) ? r.ids : []).map(String));
  } catch { return new Set<string>(); }
}
export function flagsOf(x: Any, kind: "wrong" | "text"): string[] {
  const f: string[] = [];
  if (x.stale) f.push(STALE_FLAG);
  if (x.photoFail) f.push("사진 계산 실패");
  if (x.has100[kind] && x.ink != null && x.ink < INK_LOW) f.push("100점인데 사진 흔적이 거의 없음");
  if (x.has0[kind] && x.ink != null && x.ink >= INK_HIGH) f.push("0점인데 빼곡함");
  if (x.ungraded) f.push("채점 전 " + x.ungraded + "건");
  if (x.rejected) f.push("반려 " + x.rejected + "건");
  if (x.sent && !x.thumbs.length) f.push("미리보기 없음(빼곡함 못 잼)");
  return f.slice(0, 5);
}
/* 반 전체 → 종류마다 순서 · 초안 1명 + 예비 2명 */
/* 외부용 이유 — AI 문장이 있으면 그것 · 없으면 판단 방식에 맞춘 문장(읽지 못한 내용은 지어내지 않음) */
/* 20261219i — 학생 · 학부모에게 나가는 글에는 선정 과정 말을 넣지 않음(들어 있으면 기준에 맞춘 칭찬으로 바꿈) */
export const BANNED = /빼곡|점수|정시|제때|제출 ?일수|순위|AI|사진 ?계산|형태만 확인|와일드카드/;
export function extOf(x: Any, kind: "wrong" | "text", ai: Any, mode: string): string {
  const own = ai && ai.ext ? String(ai.ext).replace(/\s+/g, " ").trim().slice(0, 200) : "";
  if (own && !BANNED.test(own)) return own;
  if (mode === "content" && kind === "wrong" && ai && ai.s1 && ai.s2)
    return ai.s3 ? "1단계에서 고른 이유를 자기 말로 적고, 2단계에서 정답 근거 문장을 찾아 비교한 뒤 3단계에서 앞으로의 행동 기준까지 세웠습니다."
      : "1단계에서 고른 이유를 자기 말로 적고, 2단계에서 정답 근거 문장을 정확히 찾아 비교했습니다.";
  if (mode === "content" && kind === "text") return "문단마다 역할을 적고 마지막에 전체 중심을 한 줄로 정리했습니다.";
  /* 형태만 확인 · 사진 없음 · 계산 실패 — 내용을 지어내지 않음 · 판단 방식은 내부 근거에만 */
  return kind === "wrong" ? "모든 단계를 끝까지 채운 정성스러운 오답정리입니다." : "문단마다 핵심을 놓치지 않고 정리한 지문 장악입니다.";
}
const dayN = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
/* ---------- 20261222f — 사진 종류로 후보 자격 ----------
   confX — 그 상 종류 사진 확인 여부(yes · shape · blank · no) · AI 가 아직 안 본 학생은 null
   eligible — 1순위(초안) · 월요일 자동 승인이 될 수 있는 학생 = 확인됨(yes) + 내용을 읽음(형태만 확인은 안 됨) */
export const NOCONF: Record<string, string> = { text: "지문 장악 페이지 확인 안 됨", wrong: "오답정리 확인 안 됨" };
const aiV3 = (x: Any) => !!(x && x.ai && Number(x.ai.v) >= 3 && Array.isArray(x.ai.photos));      /* v3 · v4 · v5(20261224a) */
/* 20261223a — 그 상 종류로 확인된 PDF 쪽이 있음(PDF 문서 그대로 판정) */
export const pdfKind = (x: Any, kind: "wrong" | "text") => !!(aiV3(x) && Array.isArray(x.ai.pp) && x.ai.pp.some((q: Any) => q && q.k === kind));
export function confX(x: Any, kind: "wrong" | "text"): string | null {
  if (!x || !x.ai) return null;
  return aiV3(x) && x.ai.conf ? String(x.ai.conf[kind] || "no") : "no";
}
export function eligible(x: Any, kind: "wrong" | "text"): boolean {
  return confX(x, kind) === "yes" && !!x.ai[kind] && x.ai[kind].readable !== false;
}
/* 사진(미리보기 id)마다 종류 — AI 결과의 pids(판정한 사진 순서의 미리보기 id)로 */
export function kindOfThumb(x: Any, id: unknown): string {
  if (!aiV3(x) || !Array.isArray(x.ai.pids)) return "";
  const i = x.ai.pids.map(String).indexOf(String(id));
  if (i >= 0) return String(x.ai.photos[i] || "");
  /* 20261223a — PDF 쪽 그림(쪽 줄 · 화면용)은 AI 가 PDF 에서 판정한 쪽(pp · 문서 id dids)과 맞춤 */
  const t = (x.thumbs || []).find((z: Any) => String(z.id) === String(id));
  if (t && t.kind === "page" && Array.isArray(x.ai.pp) && Array.isArray(x.ai.dids)) {
    const q = x.ai.pp.find((z: Any) => String(x.ai.dids[z.d - 1]) === String(t.par) && Number(z.pg) === Number(t.pg));
    return q ? String(q.k || "") : "";
  }
  return "";
}
/* 그 상의 잉크 — 그 종류 사진만(섞지 않음) · 아직 안 본 학생은 전체 평균(예전 그대로 · 초안은 될 수 없음)
   20261223a — PDF 쪽으로만 확인되고 잴 그림이 없으면 null(점수에서 AI 점수로 대신 · 0 으로 깎지 않음) */
export function inkK(x: Any, kind: "wrong" | "text"): number | null {
  if (!aiV3(x) || !Array.isArray(x.ai.pids)) return x.ink;
  return avg((x.thumbs || []).filter((t: Any) => kindOfThumb(x, t.id) === kind).map((t: Any) => t.ink).filter((v: unknown) => isNum(v) && (v as number) >= 0)) ?? (pdfKind(x, kind) ? null : 0);
}
const tierOf = (y: Any, kind: "wrong" | "text") => eligible(y.x, kind) ? 2 : (!y.x.ai && ((y.x.thumbs || []).length || (y.x.docsL || []).length) && !y.x.aiFail && !y.x.photoFail) ? 1 : 0;
/* 확인됨 → 아직 안 봄(사진 있음) → 나머지 · 같은 칸 안에서는 예전 순서 그대로(안정 정렬) */
function tierSort(list: Any[], kind: "wrong" | "text"): Any[] {
  return list.map((y, i) => ({ y, i, t: tierOf(y, kind) })).sort((a, b) => (b.t - a.t) || (a.i - b.i)).map((z) => z.y);
}
/* 건너뛴 학생 이유 — 이름은 넣지 않음(코치룸이 sid 로 이름을 붙임) */
function skipWhy(z: Any, kind: "wrong" | "text", other: string | null, sat: string): string {
  const x = z.x;
  if (other && x.sid === other) return "같은 주 다른 상 수상";
  if (!eligible(x, kind)) { const cf = confX(x, kind); return cf === null ? ((x.aiWhy || x.aiFail || x.photoFail) && (x.thumbs || []).length ? "사진 계산 실패" + (x.aiWhy ? "(" + String(x.aiWhy).slice(0, 40) + ")" : "") : "사진을 아직 안 봄(확인 전)") : cf === "shape" ? "형태만 확인(불확실)" : cf === "blank" ? "빈 페이지" : cf === "yes" ? "형태만 확인(불확실)" : NOCONF[kind]; }
  if (!z.q) return x.rate < 0.6 ? "정시 60% 미만(" + x.on + "/" + x.days + "일)" : z.sc < 50 ? "점수 50 미만" : "오답정리 1 · 2단계 빠짐";
  if (x.last && sat) { const w = Math.max(1, Math.round(dayN(x.last, sat) / 7)); return w <= 1 ? "지난주(" + mdOf(x.last) + ") 수상" : w + "주 전(" + mdOf(x.last) + ") 수상 · 미수상자 우선"; }
  if (!x.thumbs.length && !x.urls.length) return "사진 없음";
  return "순서 규칙(미수상 · 오래전 수상 우선)";
}
export function rankReport(stats: Any[], ctx: Any = {}): Any {
  const sat = String(ctx.sat || ""), hist: Any = ctx.hist || {};
  /* 20261222n(migration-199) — 🙋 도전자는 제출 일수와 상관없이 후보 줄에 */
  const pool = stats.filter((x) => (x.sent && x.days > 0) || !!x.ch);
  /* 20261222f — 잉크는 상마다 그 종류 사진으로만 */
  const maxInkK: Any = { wrong: Math.max(0, ...pool.map((x) => inkK(x, "wrong") ?? 0)), text: Math.max(0, ...pool.map((x) => inkK(x, "text") ?? 0)) };
  const out: Any = {};
  const scoreOf = (x: Any, kind: "wrong" | "text") => {
    const app = x.app[kind], ai = x.ai && x.ai[kind] ? x.ai[kind].score : null;
    const ik = inkK(x, kind), maxInk = maxInkK[kind];
    const appN = app != null ? app / 100 : 0.5, aiN = ai != null ? ai / 100 : appN;
    /* 20261223a — PDF 쪽으로만 확인(잴 그림 없음) → 빼곡함 자리는 AI 점수로(PDF 학생이 0 으로 깎이지 않게) */
    const inkN = ik != null && maxInk > 0 ? ik / maxInk : ik == null && pdfKind(x, kind) ? aiN : 0;
    return Math.round(50 * x.rate + 15 * appN + 20 * inkN + 15 * aiN);
  };
  const qual = (x: Any, kind: "wrong" | "text", sc: number) => x.rate >= 0.6 && sc >= 50
    && (kind !== "wrong" || !x.ai || !x.ai.wrong || !x.ai.wrong.readable || (x.ai.wrong.s1 && x.ai.wrong.s2));
  const cmp = (a: Any, b: Any) => (Number(b.q) - Number(a.q)) || (Number(!b.x.last) - Number(!a.x.last)) || String(a.x.last || "").localeCompare(String(b.x.last || "")) || (b.sc - a.sc);
  const rankOf = (xs: Any[], kind: "wrong" | "text") => xs.map((x) => { const sc = scoreOf(x, kind); return { x, sc, q: qual(x, kind, sc) }; }).sort(cmp);
  /* 20261219h — 오답정리왕 와일드카드: 꾸준함 순(사진 · AI 없이 · 늘 같음) 앞 6명을 빼고 대표 한 장 점수가 높은 2명(미수상 우선) */
  const base = rankOf(pool.map((x) => ({ ...x, ink: null, ai: null })), "wrong").slice(0, WILD_KEEP).map((y: Any) => y.x.sid);
  const wild: string[] = pool.filter((x) => !base.includes(x.sid) && x.rep && x.rep.day)
    .sort((a, b) => (Number(!b.last) - Number(!a.last)) || (b.rep.wa - a.rep.wa) || ((b.rep.ink ?? -1) - (a.rep.ink ?? -1)) || String(b.rep.day).localeCompare(String(a.rep.day)))
    .slice(0, WILD_N).map((x) => x.sid);
  out.text = rankOf(pool, "text");
  {
    const aw = (x: Any) => x.ai && x.ai.wrong ? x.ai.wrong : null;
    /* 정석 3단계 충실 = 내용 확인 · 1 · 2 · 3단계 모두 */
    const strong = (x: Any) => { const a = aw(x); return !!(a && a.readable && a.s1 && a.s2 && a.s3); };
    /* 꾸준한 학생 중 「형태만 확인」이거나 1 · 2단계가 부실한 학생 */
    const weak = (y: Any) => { const a = aw(y.x); return !y.q || !!(a && (a.readable === false || !(a.s1 && a.s2))); };
    const better = (a: Any, b: Any) => (!a.last && !!b.last) || (!!a.last && !!b.last && a.last < b.last);
    const same = (a: Any, b: Any) => String(a.last || "") === String(b.last || "");
    const L = rankOf(pool.filter((x) => !wild.includes(x.sid)), "wrong");
    const W = pool.filter((x) => wild.includes(x.sid)).map((x) => {
      const sc = scoreOf(x, "wrong"), a = aw(x);
      return { x, sc, wild: true, strong: strong(x), q: x.rep.wa >= 50 && (!a || !a.readable || (a.s1 && a.s2)) };
    }).sort((a: Any, b: Any) => (Number(b.strong) - Number(a.strong)) || (b.sc - a.sc));
    for (const y of W) {
      /* 충실한 와일드카드 — 미수상 우선은 그대로 · 같은 수상 순서에서는 약한 꾸준한 학생보다 앞 · 나머지 와일드카드 — 꾸준한 학생 뒤 */
      let i = !y.q ? L.length : y.strong ? L.findIndex((e: Any) => !e.q || better(y.x, e.x) || (same(y.x, e.x) && weak(e))) : L.findIndex((e: Any) => !e.q);
      if (i < 0) i = L.length;
      L.splice(i, 0, y);
    }
    out.wrong = L;
  }
  /* 20261222f — 그 종류 사진 확인된 학생 먼저 · 초안(1순위)은 확인된 학생만(형태만 확인 · 빈 페이지 · 확인 안 됨은 예비까지만) */
  out.wrong = tierSort(out.wrong, "wrong"); out.text = tierSort(out.text, "text");
  const el = (y: Any, kind: "wrong" | "text") => !!y && eligible(y.x, kind);
  /* 같은 학생이 두 상 초안에 오르면 — 그 학생 점수가 더 높은 쪽에 두고 다른 쪽은 다음 학생 */
  let w = out.wrong.find((y: Any) => el(y, "wrong")), t = out.text.find((y: Any) => el(y, "text"));
  if (w && t && w.x.sid === t.x.sid) {
    if (w.sc >= t.sc) t = out.text.find((y: Any) => el(y, "text") && y.x.sid !== w.x.sid); else w = out.wrong.find((y: Any) => el(y, "wrong") && y.x.sid !== t.x.sid);
  }
  const taken = [w, t].filter(Boolean).map((y: Any) => y.x.sid);
  const bySc: Any = {}, win: Any = { wrong: w ? w.x.sid : null, text: t ? t.x.sid : null };
  (["wrong", "text"] as const).forEach((kind) => { bySc[kind] = out[kind].slice().sort((a: Any, b: Any) => b.sc - a.sc); });
  const intOf = (y: Any, kind: "wrong" | "text", ai: Any, repPhoto = false) => {
    const list = bySc[kind], i = list.findIndex((z: Any) => z.x.sid === y.x.sid), other = kind === "wrong" ? win.text : win.wrong;
    const h: Any[] = (Array.isArray(hist[y.x.sid]) ? hist[y.x.sid] : []).slice(0, 10);
    return { rank: i + 1, of: list.length,
             skip: list.slice(0, Math.max(0, i)).filter((z: Any) => z.x.sid !== win[kind]).slice(0, 5).map((z: Any) => ({ sid: z.x.sid, rank: list.indexOf(z) + 1, why: skipWhy(z, kind, other, sat) })),
             hist: h, nth: h.filter((a: Any) => a && a.k === kind).length + 1,
             next: pool.filter((p) => p.sid !== y.x.sid && !(Array.isArray(hist[p.sid]) ? hist[p.sid] : []).some((a: Any) => a && a.k === kind)).length,
             note: ai && ai.note ? String(ai.note).slice(0, 60) : "",
             photos: y.x.thumbs.length, aiWhy: y.x.aiWhy ? String(y.x.aiWhy).slice(0, 100) : "", aiRaw: y.x.aiWhy && y.x.aiRaw ? String(y.x.aiRaw).slice(0, 200) : "",
             sub: y.x.subDays || 0, wild: kind === "wrong" && !!y.wild,
             pk: aiV3(y.x) ? PHOTO_KINDS.reduce((o: Any, k) => { const n = y.x.ai.photos.filter((p: string) => p === k).length; if (n) o[k] = n; return o; }, {}) : null,
             rep: kind === "wrong" && y.x.rep ? { day: y.x.rep.day, wa: Math.round(y.x.rep.wa), photo: repPhoto } : null,
             /* 20261223a — 큰 사진으로 다시 판정 · PDF 문서 그대로(보낸 수 · 쪽 · 잘림 · 실패 이유) */
             big: !!(y.x.ai && y.x.ai.big), pdfd: y.x.ai && y.x.ai.pdfInfo ? y.x.ai.pdfInfo : null, pdfWhy: y.x.ai && Array.isArray(y.x.ai.pdfErr) ? y.x.ai.pdfErr.join(" · ").slice(0, 80) : "" };
  };
  const cand = (y: Any, kind: "wrong" | "text") => {
    const x = y.x, app = x.app[kind], ai = x.ai && x.ai[kind] ? x.ai[kind] : null;
    /* 20261219h — 오답정리왕은 대표 한 장(그 날 사진) · 없으면 지금처럼 */
    const repTs = kind === "wrong" && x.rep ? x.thumbs.filter((t: Any) => t.day === x.rep.day) : [];
    const cf = confX(x, kind), ok = eligible(x, kind);
    /* 20261222f — 확인된 학생은 그 종류 사진만(AI 가 고른 사진 먼저 · 대표 한 장 날 · 빼곡한 순) · 최대 2장(카드 · 카드 페이지) */
    const kts = cf === "yes" ? x.thumbs.filter((t: Any) => kindOfThumb(x, t.id) === kind) : [];
    /* 20261223a — AI 가 PDF 쪽을 가장 잘 보여 준다고 고르면(bd · bp) 그 쪽 그림(있으면)을 먼저 */
    const dids: string[] = cf === "yes" && Array.isArray(x.ai.dids) ? x.ai.dids.map(String) : [];
    const bdId = ai && ai.bd >= 1 ? String(dids[ai.bd - 1] ?? "") : "";
    const aiBestPg = bdId ? x.thumbs.find((t: Any) => t.kind === "page" && String(t.par) === bdId && Number(t.pg) === Number(ai.bp)) : null;
    const aiBest = aiBestPg ? String(aiBestPg.id) : cf === "yes" && ai && ai.best >= 1 && Array.isArray(x.ai.pids) ? String(x.ai.pids[ai.best - 1] ?? "") : "";
    const ordered = kts.slice().sort((a: Any, b: Any) => (Number(String(b.id) === aiBest) - Number(String(a.id) === aiBest)) || (Number(repTs.includes(b)) - Number(repTs.includes(a))) || ((b.ink ?? -1) - (a.ink ?? -1)));
    /* 20261223a(migration-200) — 판정에 쓴 그 종류 PDF 쪽(가장 잘 보여 주는 쪽 먼저 · 4개까지) · 쪽 그림이 없어도 PDF 해당 쪽 링크로(앱 주소 + 쪽) */
    const pdfp: Any[] = cf === "yes" && Array.isArray(x.ai.pp) ? x.ai.pp.filter((q: Any) => q && q.k === kind)
      .sort((a: Any, b: Any) => Number(b.d === ai?.bd && b.pg === ai?.bp) - Number(a.d === ai?.bd && a.pg === ai?.bp))
      .map((q: Any) => { const id = dids[q.d - 1], d = (x.docsL || []).find((z: Any) => String(z.id) === String(id)); return id && d ? { id: Number(id), pg: q.pg, u: absUrl(d.src) } : null; })
      .filter((q: Any) => q && q.u).slice(0, 4) : [];
    const pdfOnly = cf === "yes" && !ordered.length && pdfp.length > 0;
    const best = ordered[0] || (pdfOnly ? null : (repTs.length ? repTs : x.thumbs.slice(0, THUMBS_PER)).slice().sort((a: Any, b: Any) => (b.ink ?? -1) - (a.ink ?? -1))[0]);
    const fids = (ordered.length ? ordered : best ? [best] : []).slice(0, 2).map((t: Any) => t.id);
    /* 20261222j(migration-195) — PDF 쪽(kind page)은 앱 주소가 PDF 라 그림 주소로 못 씀 → img 없이 · 쪽 미리보기 id(pgs · 판정한 쪽 · 그 종류 쪽 먼저) · PDF 제출 표시 */
    const img = best && (best.kind === "page" || best.kind === "pdf") ? "" : best ? absUrl(best.src) : pdfOnly ? "" : (x.urls[0] || "");
    const pageTs = x.thumbs.filter((t: Any) => t.kind === "page");
    const pgs = [...kts.filter((t: Any) => t.kind === "page"), ...pageTs.filter((t: Any) => !kts.includes(t))].slice(0, 4).map((t: Any) => t.id);
    const pdf = x.pdfs > 0 || (x.docs || []).length > 0 || (x.docsL || []).length > 0 || pageTs.length > 0;
    const ik = inkK(x, kind), maxInk = maxInkK[kind];
    const inkPct = ik != null && maxInk > 0 ? Math.round(100 * ik / maxInk) : null;
    const steps = kind === "wrong" && ai && ai.readable ? " · 1단계 " + (ai.s1 ? "✓" : "✕") + " 2단계 " + (ai.s2 ? "✓" : "✕") + " 3단계 " + (ai.s3 ? "✓" : "✕") : "";
    const why = ("정시 " + x.on + "/" + x.days + "일" + (app != null ? " · 앱 " + KNAME[kind] + " " + Math.round(app) + "점" : "") +
      (inkPct != null ? " · 빼곡함 " + inkPct + "%" : "") + (x.times ? " · 수상 " + x.times + "회(마지막 " + mdOf(x.last) + ")" : " · 첫 수상") + steps +
      (ai && ai.why ? " — " + ai.why : "")).slice(0, 160);
    /* 판단 방식 — 기존 content · shape · score · fail + 새 값 blank(빈 페이지) · 형태만 확인(불확실)은 shape */
    const mode = ai ? (cf === "blank" ? "blank" : cf === "shape" || ai.readable === false ? "shape" : "content")
      : (x.ai && cf === "blank") ? "blank" : (x.ai && cf === "shape") ? "shape"
      : (x.thumbs.length && (x.aiWhy || x.photoFail || x.aiFail)) ? "fail" : "score";
    const flags = flagsOf(x, kind);
    if (!ok) flags.unshift(NOCONF[kind]);
    /* 20261224a(migration-202) — 근거 페이지 이름(「12/18 사진 2」 · 그 상 확인된 학생만) · 판정한 페이지 목록(A · B · C · D · 점수 · 선생님 고침) · 종류 수 */
    const pages = pagesOf(x), evd = cf === "yes" ? evdOf(x, best, pdfOnly ? pdfp[0] : null) : "";
    return { sid: x.sid, score: y.sc, why, img, fid: best ? best.id : pdfp.length ? pdfp[0].id : null, fids, pdf, pgs, pdfp, conf: ok ? "yes" : (cf === "yes" ? "shape" : cf || "unseen"), on: x.on, days: x.days, app: app != null ? Math.round(app) : null,
             v: x.ai ? Number(x.ai.v) || 0 : 0, evd, pages, kc: pages.length ? kcOf(pages) : null,
             ink: inkPct, ai: ai ? ai.score : null, last: x.last, times: x.times, flags: flags.slice(0, 5),
             mode, ext: extOf(x, kind, ai, mode), int: intOf(y, kind, ai, repTs.length > 0) };
  };
  const res: Any = {};
  (["wrong", "text"] as const).forEach((kind) => {
    const d = kind === "wrong" ? w : t;
    res[kind] = { draft: d ? [cand(d, kind)] : [], spares: out[kind].filter((y: Any) => !taken.includes(y.x.sid)).slice(0, 2).map((y: Any) => cand(y, kind)) };
  });
  /* 20261223b(migration-201) — 그 주에 판정한 학생 전부의 근거(상 종류마다 · 사진 · PDF 쪽 · fid · 점수 · 이유 · conf) → king_evidence
     j = AI 로 본 근거(안 본 근거가 AI 로 본 근거를 덮지 않게) */
  res.all = (["wrong", "text"] as const).flatMap((kind) => out[kind].map((y: Any) => ({ kind, j: !!y.x.ai, cand: cand(y, kind) })));
  res.order = { wrong: out.wrong.map((y: Any) => y.x.sid), text: out.text.map((y: Any) => y.x.sid) };
  res.base = base; res.wild = wild;
  res.score = { wrong: Object.fromEntries(out.wrong.map((y: Any) => [y.x.sid, y.sc])), text: Object.fromEntries(out.text.map((y: Any) => [y.x.sid, y.sc])) };
  /* 20261222f — 학생마다 두 상 확인 여부(승인된 줄의 경고 · 자동 승인 막기) · yes · shape · blank · no · unseen */
  res.conf = {};
  pool.forEach((x) => { const c = (k: "wrong" | "text") => eligible(x, k) ? "yes" : confX(x, k) === "yes" ? "shape" : (confX(x, k) || "unseen"); res.conf[x.sid] = { wrong: c("wrong"), text: c("text") }; });
  return res;
}

/* 20261222n(migration-199) — 🙋 도전자 { sid: { kind, days, note, late } } · 199 전이면 {} */
export async function chOf(cls: string, sat: string): Promise<Any> {
  const out: Any = {};
  try {
    const r = await rpc("king_ch_list", { p_class: cls, p_sat: sat });
    (Array.isArray(r) ? r : []).forEach((c: Any) => {
      const sid = String(c?.sid ?? ""); if (!sid) return;
      out[sid] = { kind: c.kind === "text" ? "text" : "wrong", days: (Array.isArray(c.days) ? c.days : []).map(String), note: String(c.note ?? "").slice(0, 60), late: !!c.late };
    });
  } catch { /* 199 전 */ }
  return out;
}
/* 도전자마다 — 그 상 순서(rank / of) · 점수 · 확인 여부(yes · shape · blank · no · unseen) · AI 점수 · 초안/예비 여부 */
export function chalOf(pool: Any[], res: Any): Any {
  const o: Any = {};
  pool.filter((x) => x.ch).forEach((x) => {
    const k: "wrong" | "text" = x.ch.kind, ord: string[] = (res.order && res.order[k]) || [];
    const i = ord.indexOf(x.sid), r = res[k] || { draft: [], spares: [] };
    o[x.sid] = { k, rank: i >= 0 ? i + 1 : null, of: ord.length, sc: res.score && res.score[k] ? res.score[k][x.sid] ?? null : null,
                 conf: res.conf && res.conf[x.sid] ? res.conf[x.sid][k] : "unseen", ai: x.ai && x.ai[k] ? x.ai[k].score ?? null : null,
                 pick: (r.draft || []).some((c: Any) => c.sid === x.sid) ? "draft" : (r.spares || []).some((c: Any) => c.sid === x.sid) ? "spare" : "",
                 photos: (x.thumbs || []).length, late: !!x.ch.late };
  });
  return o;
}

/* 사진을 볼 학생 — 정시 · 앱 점수 · 수상 이력으로만 매긴 순서(사진 결과와 상관없이 늘 같음)에서 상마다 앞 FOCUS 명 · 번갈아 */
export function focusOf(pool: Any[]): Any[] {
  const r = rankReport(pool.map((x) => ({ ...x, ink: null, ai: null, photoFail: false }))), o = r.order, ids: string[] = [];
  /* 20261219h — 오답정리왕은 꾸준함 순 6명 + 와일드카드 2명 · 지문장악왕은 그대로 앞 8명 */
  const wf = [...r.base, ...r.wild];
  for (let i = 0; i < FOCUS; i++) [wf[i], o.text[i]].forEach((sid) => { if (sid && !ids.includes(sid)) ids.push(sid); });
  return ids.map((sid) => pool.find((x) => x.sid === sid)).filter(Boolean);
}
const sameIds = (a: unknown, b: string[]) => Array.isArray(a) && a.length === b.length && a.every((v, i) => String(v) === b[i]);

/* 반 하나 · 토요일 · 한 단계 (20261219a · migration-175)
   ① 입력 · 보관된 잉크 · AI 결과를 붙임(계산 중 표시(-2 · trying)가 남아 있으면 지난 단계가 죽은 것 → 실패로 보고 넘어감)
   ② 사진을 볼 학생 중 아직 못 본 학생 STEP_STUDENTS 명만 — 미리보기 THUMBS_PER 장을 한 장씩 받아 잉크를 재고(받은 바이트는 바로 버림) AI 는 그 몇 장으로
   ③ 매번 초안을 저장(정시 · 앱 점수만으로도) · 남은 학생 수(calc_left)를 남김 → 코치룸 [지금 만들기] · 15분 예약이 이어 부름
   opt.finish — 사진은 더 안 보고 지금 있는 것으로 마무리 · 못 본 학생은 「사진 계산 실패」 */
export async function runReport(key: string, cls: string, sat: string, started = Date.now(), opt: Any = {}) {
  const inp: Any = await rpc("king_report_inputs", { p_class: cls, p_sat: sat });
  const stats: Any[] = (inp?.students || []).map(statOf);
  /* 20261222h · migration-193 ⑩ — 그 주 금요일 밤 12시 뒤에 받은 앱 기록이 없는 학생 = 「기록 미반영」 · 앱 기록 받기에서 맨 앞으로(먼저 받게)
     단계마다 다시 물어서 받기가 따라잡으면 표시가 사라짐 · 193 전이면 조용히 넘어감 */
  const stale = await staleOf(cls, sat, stats);
  stats.forEach((x) => { x.stale = stale.has(x.sid); });
  /* 20261222n(migration-199) — 🙋 도전자(그 반 · 그 주 · 취소 안 한) · 점수와 상관없이 사진 · PDF 쪽 AI 판정 · 고른 날짜 사진 먼저 · 199 전이면 없음 */
  const chs = await chOf(cls, sat);
  stats.forEach((x) => { const c = chs[x.sid]; if (c) x.ch = c; });
  const pool = stats.filter((x) => (x.sent && x.days > 0) || !!x.ch);
  let cache: Any = {};
  try { cache = (await rpc("king_ai_get", { p_class: cls, p_sat: sat })) || {}; } catch { cache = {}; }
  /* 20261222f — 판정 예시 사진(10분 캐시) · 예시가 바뀌면(stamp) 그 주 AI 결과를 다시 봄 */
  const refs = key ? await refsGet() : { stamp: "", list: [] };
  const fix: Any[] = [];
  /* 20261224a(migration-202) — 선생님이 고친 페이지 종류 { sid: [{ f, d, pg, k }] } · 202 전이면 {} */
  let fixes: Any = {};
  try { fixes = (await rpc("king_page_fix_get", { p_class: cls, p_sat: sat })) || {}; } catch { fixes = {}; }
  const fixOn = (x: Any) => { const L = fixes[x.sid]; if (x.ai && Array.isArray(L) && L.length) x.ai = fixApply(x.ai, L); };
  /* 판정 기억이 맞는지 — 미리보기 id + PDF id(d…) */
  const idsOf = (x: Any) => [...x.thumbs.map((t: Any) => String(t.id)), ...docsPick(x).map((d: Any) => "d" + d.id)];
  for (const x of pool) {
    x.allT = x.thumbs.slice();      /* 20261224a — 그 주 사진 전부(근거 페이지 이름 「12/18 사진 2」) */
    /* 20261219h — 대표 한 장 날의 사진을 먼저 */
    { const cd = x.ch ? x.thumbs.filter((t: Any) => x.ch.days.includes(String(t.day))) : [];
      const rd = x.rep ? x.thumbs.filter((t: Any) => t.day === x.rep.day && !cd.includes(t)) : [];
      const all = [...cd, ...rd, ...x.thumbs.filter((t: Any) => !cd.includes(t) && !rd.includes(t))];
      /* 20261223a — PDF 는 문서 그대로 판정 → 미리보기는 사진(image) THUMBS_PER 장 + 쪽 그림 · PDF 대표 그림 THUMBS_PER 장(빼곡함 · 화면용) */
      x.thumbs = docsPick(x).length ? [...all.filter((t: Any) => t.kind === "image").slice(0, THUMBS_PER), ...all.filter((t: Any) => t.kind !== "image").slice(0, THUMBS_PER)] : all.slice(0, THUMBS_PER); }
    x.thumbs.forEach((t: Any) => { if (t.ink === -2) { t.ink = -1; fix.push({ id: t.id, ink: -1 }); } });
    const ids = idsOf(x), c = cache[x.sid];
    const same = (z: Any) => sameIds(z.used, ids) && String(z.ex || "") === refs.stamp && !z.stale;
    /* 20261219f — 실패는 이유 · 횟수를 남기고 AI_TRIES 번까지 다시 봄(한 번 실패로 그 주 내내 「사진 없음」이 되지 않게) */
    /* 20261223b(migration-201) — 근거 채우기(AI 없이 · opt.ev): 판정 기억을 그대로(「다시 볼 것」 표시 · 예시 바뀜 · 사진 목록 바뀜이어도) · 기억에 아무것도 안 씀 */
    const evR = opt.ev && c ? (c.r && Number(c.r.v) >= 3 ? c.r : c.trying && c.keep && Number(c.keep.v) >= 3 ? c.keep : null) : null;
    if (evR) x.ai = evR;
    else if (opt.ev && c && (c.trying || c.fail)) {
      /* 기억 없음 — 아래에서 승인된 학생만 AI · 실패는 AI_TRIES 번까지(계속 실패해도 2분마다 돈이 새지 않게) */
      x.aiTries = (Number(c.n) || 0) + (c.trying ? 1 : 0); if (x.aiTries >= AI_TRIES) x.aiFail = true;
    }
    else if (c && c.trying) {
      if (c.keep && c.keep.v === JUDGE_V && same(c)) {
        /* 20261223a — 큰 사진 다시 판정 중에 멈춤 → 1차 결과는 살리고 큰 사진 시도 수만 올림 */
        x.ai = { ...c.keep, bigTry: (Number(c.keep.bigTry) || 0) + 1 };
        await rpc("king_ai_put", { p_class: cls, p_sat: sat, p_student: x.sid, p_result: { r: x.ai, used: ids, ex: refs.stamp }, p_cost: 0 }).catch(() => 0);
      } else {
        const n = (Number(c.n) || 0) + 1;
        x.aiWhy = "AI 계산 중 멈춤"; x.aiTries = n; if (n >= AI_TRIES) x.aiFail = true;
        await rpc("king_ai_put", { p_class: cls, p_sat: sat, p_student: x.sid, p_result: { fail: true, fv: JUDGE_V, ex: refs.stamp, used: ids, n, why: x.aiWhy }, p_cost: 0 }).catch(() => 0);
      }
    } else if (c && c.fail && c.fv === JUDGE_V && same(c)) { x.aiTries = Number(c.n) || 1; x.aiWhy = String(c.why || "AI 실패"); x.aiRaw = String(c.raw || ""); if (x.aiTries >= AI_TRIES) x.aiFail = true; }
    else if (c && c.r && c.r.v === JUDGE_V && same(c)) {
      x.ai = c.r;      /* 20261223a — 예전 판정(v3 · PDF 문서 없음 · 미리보기만) · 예시가 바뀐 판정 · [PDF 포함 다시 판정](stale)은 다시 봄 */
      /* PDF 를 못 받아 쪽 그림으로 대신 본 판정 — PDF_TRIES 번까지 다시 */
      if (Array.isArray(c.r.pdfErr) && c.r.pdfErr.length && (Number(c.r.pdfTry) || 1) < PDF_TRIES) x.pdfRetry = true;
      /* 20261224b — 답에 없던 페이지(판정 실패)가 있으면 다시(빈 페이지로 확정하지 않음) */
      if ((Number(c.r.pf) || 0) > 0 && (Number(c.r.pfTry) || 1) < AI_TRIES) x.pageRetry = true;
    }
    if (!key && (x.thumbs.length || docsPick(x).length)) x.aiWhy = "AI 키 없음(ANTHROPIC_API_KEY)";
    /* 20261224a — 선생님이 고친 학생: 판정 기억이 없거나 「다시 볼 것」이면 꼭 다시 판정(고친 종류를 알려 줌) */
    if (Array.isArray(fixes[x.sid]) && fixes[x.sid].length && (!c || c.stale)) x.fixWant = true;
    fixOn(x);
  }
  if (fix.length) await rpc("king_ink_set", { p_rows: fix }).catch(() => 0);
  const inkOf = (x: Any) => { x.ink = avg(x.thumbs.map((t: Any) => t.ink).filter((v: unknown) => isNum(v) && (v as number) >= 0)); x.inkFail = x.thumbs.some((t: Any) => t.ink === -1); };
  pool.forEach(inkOf);
  /* 볼 학생 = 사진 볼 순서(focus) + 지금 순위의 초안 · 예비(사진이 있으면 AI 를 반드시 봄) */
  const focus = focusOf(pool);
  /* 20261222n — 🙋 도전자는 꼭 봄(점수 순서와 상관없이 · 승인된 학생 다음) */
  pool.filter((x) => x.ch).reverse().forEach((x) => { if (!focus.includes(x)) focus.unshift(x); });
  /* 20261224a — 선생님이 페이지 종류를 고친 학생(다시 판정 대상) */
  pool.filter((x) => x.fixWant).forEach((x) => { if (!focus.includes(x)) focus.unshift(x); });
  /* 20261222f — 이미 승인된 학생도 새 기준으로 봄(상태는 그대로 · 맞지 않으면 코치룸 경고만) */
  try {
    const pk: Any = await rpc("king_week_picked", { p_class: cls, p_sat: sat });
    (Array.isArray(pk) ? pk : []).map(String).reverse().forEach((sid: string) => { const x = pool.find((p) => p.sid === sid); if (x) { x.pickedNow = true; if (!focus.includes(x)) focus.unshift(x); } });
  } catch { /* 191 전 */ }
  try {
    const pre = rankReport(pool);
    (["wrong", "text"] as const).forEach((k) => [...pre[k].draft, ...pre[k].spares].forEach((c: Any) => { const x = pool.find((p) => p.sid === c.sid); if (x && !focus.includes(x)) focus.push(x); }));
  } catch { /* 그대로 */ }
  const needInk = (x: Any) => x.thumbs.some((t: Any) => !isNum(t.ink));
  const needAi = (x: Any) => !!key && (x.thumbs.length > 0 || docsPick(x).length > 0) && (!x.ai || !!x.pdfRetry || !!x.pageRetry) && !x.aiFail;
  const need = (x: Any) => needInk(x) || needAi(x);
  /* 20261223a — 큰 사진 다시 판정: 1차가 모두 끝난 뒤 · 지금 순서(1차 점수)로 반 · 상마다 앞 BIG_N 명 · 사진(image)이 있는 학생만(PDF 는 이미 원본 그대로) */
  const hasImg = (x: Any) => x.thumbs.some((t: Any) => t.kind === "image" && absUrl(t.src));
  /* 큰 사진 몇 명(반 · 상마다) — 함수 설정 KING_BIG_N(0 ~ 10 · 0 = 끔) · 없으면 BIG_N(5) */
  const bigRaw = String(env("KING_BIG_N") ?? "").trim(), bigCap = /^\d{1,2}$/.test(bigRaw) ? Math.min(10, Number(bigRaw)) : BIG_N;
  const needBig = (x: Any) => bigCap > 0 && !!key && !!x.ai && !x.ai.big && !x.aiFail && hasImg(x) && (Number(x.ai.bigTry) || 0) < BIG_TRIES;
  const bigTargets = (): Any[] => {
    const r = rankReport(pool), out: Any[] = [];
    (["wrong", "text"] as const).forEach((k) => (r.order[k] || []).map((sid: string) => pool.find((p) => p.sid === sid)).filter((x: Any) => x && x.ai).slice(0, bigCap).forEach((x: Any) => { if (!out.includes(x)) out.push(x); }));
    return out;
  };
  let cost = 0, aiN = 0, inkN = 0, aiFail = "", worked = 0, crashed = false, bigN = 0, pdfN = 0;
  /* 학생 한 명 판정 — big = 큰 사진 다시 판정(1차 결과는 실패해도 그대로) */
  const judge = async (x: Any, big: boolean) => {
    const wantAi = big || (needAi(x) && aiFail !== "badkey"), imgs: (string | { type: string; data: string })[] = [], pids: string[] = [], ids = idsOf(x);
    const prev = x.ai && x.ai.v === JUDGE_V ? x.ai : null;
    if (wantAi) await rpc("king_ai_put", { p_class: cls, p_sat: sat, p_student: x.sid, p_result: { trying: true, used: ids, n: x.aiTries || 0, ...(big && prev ? { keep: prev, ex: refs.stamp } : {}) }, p_cost: 0 });
    /* PDF — 문서 그대로(받기 · 한도에 맞춰 자르기) · 실패하면 쪽 그림 · 대표 그림을 사진으로 대신 */
    const ld = wantAi && docsPick(x).length ? await loadDocs(x) : { docs: [], errs: [] };
    for (const e of ld.errs) await rpc("king_ai_run_put", { p_row: { sat, class: cls, sid: x.sid, kind: "pdf_get", docs: 1, pages_all: e.all || 0, ok: false, err: e.why, ms: e.ms || 0 } }).catch(() => 0);
    const useDoc = new Set(ld.docs.map((d: Any) => String(d.id)));
    const zsrc: string[] = [];      /* 20261224c — 사진마다 원본 주소(판별 불가 장 다시 보기 · 사진(image)만) */
    let bigMiss = 0, kb = ld.docs.reduce((a: number, d: Any) => a + (Number(d.kb) || 0), 0);
    for (const t of x.thumbs) {
      const wantInk = !isNum(t.ink);
      /* 문서로 보낸 PDF 의 쪽 그림 · 대표 그림은 AI 에 다시 보내지 않음(같은 쪽을 두 번 세지 않게) */
      const asImg = wantAi && !(t.kind === "page" && useDoc.has(String(t.par))) && !(t.kind === "pdf" && useDoc.has(String(t.id)));
      if (!wantInk && !asImg) continue;
      if (wantInk) await rpc("king_ink_set", { p_rows: [{ id: t.id, ink: -2 }] });
      let bytes: Uint8Array | null = (wantInk || t.kind !== "image") ? await thumbBytes(String(t.path)) : null;
      if (wantInk) {
        const v = bytes ? await inkOfBytes(bytes) : null;
        t.ink = v ?? -1; inkN++;
        await rpc("king_ink_set", { p_rows: [{ id: t.id, ink: t.ink }] });
      }
      if (asImg) {
        /* 20261224c — 사진(image)은 처음부터 큰 사진(앱 긴 변 JUDGE_W · 원래 작은 사진은 원본 그대로 · 원본은 읽기만) · 안 되면 미리보기 */
        const bg = t.kind === "image" ? await bigImage(t.src, JUDGE_W) : null;
        if (bg) { imgs.push({ type: bg.type, data: bg.data }); kb += Math.round(bg.data.length * 0.75 / 1024); zsrc.push(String(t.src || "")); }
        else {
          if (!bytes) bytes = await thumbBytes(String(t.path));
          if (bytes) { imgs.push(b64(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)); kb += Math.round(bytes.byteLength / 1024); zsrc.push(t.kind === "image" ? String(t.src || "") : ""); if (t.kind === "image") bigMiss++; }
        }
        if (imgs.length > pids.length) pids.push(String(t.id));
      }
      bytes = null;
    }
    inkOf(x);
    if (!wantAi) return;
    let r: Any = null, c = 0, why = "", inTok = 0, outTok = 0, rawS: Any = null;
    const t0 = Date.now();
    if (!imgs.length && !ld.docs.length) why = ld.errs.length ? "PDF " + String(ld.errs[0].why) : "미리보기를 받지 못함";
    else {
      try {
        const dids = ld.docs.map((d: Any) => String(d.id));
        const g = await scoreAll(key, imgs, refs.list, ld.docs, (ix, wd) => fixHint(fixes[x.sid] || [], ix.map((i) => pids[i]), wd ? dids : []));
        r = g.r; c = g.cost; inTok = g.inTok; outTok = g.outTok; rawS = g.raw;
      }
      catch (e) { why = String((e as Error).message || "ai"); rawS = (e as Any).rawShape || null; if (!big) { aiFail = why; x.aiRaw = String((e as Any).raw || ""); } c = Number((e as Any).cost) || 0; inTok = Number((e as Any).inTok) || 0; outTok = Number((e as Any).outTok) || 0; }
    }
    if (imgs.length || ld.docs.length) {
      const sent = ld.docs.reduce((a: number, d: Any) => a + (Number(d.sent) || 0), 0), all = ld.docs.reduce((a: number, d: Any) => a + (Number(d.all) || 0), 0);
      await rpc("king_ai_run_put", { p_row: { sat, class: cls, sid: x.sid, kind: big ? "big" : ld.docs.length ? "pdf" : "thumb", imgs: imgs.length, docs: ld.docs.length, pages: sent, pages_all: all,
        cut: ld.docs.some((d: Any) => d.cut), kb, in_tok: inTok, out_tok: outTok, cost: Math.round(c * 1e6) / 1e6, ok: !!r, err: r ? (Number(r.pf) > 0 ? "판정 실패 페이지 " + r.pf : "") : why.slice(0, 80), ms: Date.now() - t0, raw: rawS } }).catch(() => 0);
    }
    imgs.length = 0;
    cost += c;
    /* 20261224c — D 판별 불가 사진은 그 장만 더 크게(앱 긴 변 ZOOM_W · 안 되면 원본) 한 번 더 · 그래도 판별 불가면 그대로(빈 페이지로 바꾸지 않음) */
    if (r && Array.isArray(r.photos) && r.photos.some((k: string, i: number) => k === "unread" && zsrc[i])) {
      const ix: number[] = [], zi: Img[] = []; let zkb = 0;
      for (let i = 0; i < r.photos.length; i++) {
        if (r.photos[i] !== "unread" || !zsrc[i]) continue;
        const z = await bigImage(zsrc[i], ZOOM_W);
        if (z) { ix.push(i); zi.push({ type: z.type, data: z.data }); zkb += imgKb(z); }
      }
      let zc = 0, zin = 0, zout = 0, zr: Any = null, zwhy = "", zraw: Any = null; const z0 = Date.now();
      if (zi.length) {
        try { const g = await scoreAll(key, zi, refs.list, [], () => ""); zr = g.r; zc = g.cost; zin = g.inTok; zout = g.outTok; zraw = g.raw; }
        catch (e) { zwhy = String((e as Error).message || "ai"); zc = Number((e as Any).cost) || 0; zin = Number((e as Any).inTok) || 0; zout = Number((e as Any).outTok) || 0; zraw = (e as Any).rawShape || null; }
        await rpc("king_ai_run_put", { p_row: { sat, class: cls, sid: x.sid, kind: "zoom", imgs: zi.length, kb: zkb, in_tok: zin, out_tok: zout, cost: Math.round(zc * 1e6) / 1e6, ok: !!zr, err: zr ? "" : zwhy.slice(0, 80), ms: Date.now() - z0, raw: zraw } }).catch(() => 0);
        c += zc; cost += zc;
        if (zr && Array.isArray(zr.photos)) {
          ix.forEach((i, j) => { const k = zr.photos[j]; if (!k || k === "fail") return; r.photos[i] = k; r.ps[i] = Number(zr.ps?.[j]) || 0; r.rs[i] = Number(zr.rs?.[j]) || 0; });
          r.pf = r.photos.filter((k: string) => k === "fail").length + (r.pp || []).filter((q: Any) => q.k === "fail").length;
          awardFrom(r);
        }
        r.zoom = { n: zi.length, left: r.photos.filter((k: string) => k === "unread").length };
      }
    }
    if (r) {
      r.pids = pids.slice();
      r.dids = ld.docs.map((d: Any) => String(d.id));
      if (ld.docs.length || ld.errs.length) {
        r.pdfInfo = { n: ld.docs.length, sent: ld.docs.reduce((a: number, d: Any) => a + (Number(d.sent) || 0), 0), all: ld.docs.reduce((a: number, d: Any) => a + (Number(d.all) || 0), 0), cut: ld.docs.some((d: Any) => d.cut), err: ld.errs.length };
        pdfN += ld.docs.length;
      }
      if (ld.errs.length) { r.pdfErr = ld.errs.map((e: Any) => String(e.why)).slice(0, 3); r.pdfTry = (Number(prev?.pdfTry) || 0) + 1; }
      if (big) { r.big = true; r.bigMiss = bigMiss; bigN++; }
      else if (!bigMiss) r.big = true;      /* 20261224c — 첫 판정에서 이미 큰 사진 → 앞 5명 큰 사진 다시 판정은 하지 않음(같은 크기 · 돈만 나감) */
      r.px = JUDGE_W;
      /* 20261224b — 판정 실패 페이지 다시 시도 수 */
      if (Number(r.pf) > 0) r.pfTry = (x.pageRetry && prev ? Number(prev.pfTry) || 1 : 0) + 1;
      x.ai = r; x.aiWhy = ""; x.pdfRetry = false; x.pageRetry = false; aiN++;
      await rpc("king_ai_put", { p_class: cls, p_sat: sat, p_student: x.sid, p_result: { r, used: ids, ex: refs.stamp }, p_cost: c });
      fixOn(x);
    } else if (big && prev) {
      /* 큰 사진 다시 판정 실패 — 1차 결과 그대로 · 시도 수만 */
      x.ai = { ...prev, bigTry: (Number(prev.bigTry) || 0) + 1, bigWhy: why.slice(0, 60) };
      await rpc("king_ai_put", { p_class: cls, p_sat: sat, p_student: x.sid, p_result: { r: x.ai, used: ids, ex: refs.stamp }, p_cost: c });
    } else if (prev && x.pageRetry) {
      /* 판정 실패 페이지 다시 시도가 실패 — 예전 판정 그대로 · 시도 수만 */
      x.ai = { ...prev, pfTry: (Number(prev.pfTry) || 1) + 1 }; x.pageRetry = false;
      await rpc("king_ai_put", { p_class: cls, p_sat: sat, p_student: x.sid, p_result: { r: x.ai, used: ids, ex: refs.stamp }, p_cost: c });
    } else if (prev && x.pdfRetry) {
      /* PDF 다시 시도가 실패 — 예전 판정 그대로 · PDF 시도 수만 */
      x.ai = { ...prev, pdfTry: (Number(prev.pdfTry) || 1) + 1 }; x.pdfRetry = false;
      await rpc("king_ai_put", { p_class: cls, p_sat: sat, p_student: x.sid, p_result: { r: x.ai, used: ids, ex: refs.stamp }, p_cost: c });
    } else {
      const n = (x.aiTries || 0) + 1;
      x.aiWhy = why === "badkey" ? "AI 키가 맞지 않음" : why; x.aiTries = n; if (n >= AI_TRIES || why === "badkey") x.aiFail = true;
      await rpc("king_ai_put", { p_class: cls, p_sat: sat, p_student: x.sid, p_result: { fail: true, fv: JUDGE_V, ex: refs.stamp, used: ids, n, why: x.aiWhy, raw: x.aiRaw || "" }, p_cost: c });
    }
  };
  const timeUp = () => worked >= STEP_STUDENTS || Date.now() - started > STEP_MS;
  /* 20261223b — 근거 채우기(opt.ev)는 승인된 학생 중 판정 기억이 아예 없는 학생만 AI(새 비용은 꼭 필요한 학생만) · 큰 사진 없음 */
  const evNeed = (x: Any) => !!x.pickedNow && !x.ai && needAi(x);
  if (opt.ev && !opt.finish) {
    try {
      for (const x of focus) {
        if (timeUp()) break;
        if (!evNeed(x)) continue;
        worked += docsPick(x).length ? STEP_STUDENTS : 1;
        await judge(x, false);
      }
    } catch { crashed = true; }
  } else if (!opt.finish) {
    try {
      for (const x of focus) {
        if (timeUp()) break;
        if (!need(x)) continue;
        /* PDF 학생은 한 단계에 혼자(받기 · 큰 요청) */
        worked += needAi(x) && docsPick(x).length ? STEP_STUDENTS : 1;
        await judge(x, false);
      }
      /* 1차가 모두 끝났으면 큰 사진 — 순서가 바뀌면 새로 앞 5명에 든 학생도(정해질 때까지) */
      if (!focus.some(need) && aiFail !== "badkey") {
        for (let round = 0; round < 4 && !timeUp(); round++) {
          const tg = bigTargets().filter(needBig);
          if (!tg.length) break;
          for (const x of tg) { if (timeUp()) break; worked++; await judge(x, true); }
        }
      }
    } catch { crashed = true; }
  }
  const finish = !!opt.finish || crashed;
  const bigLeft = opt.ev || finish || focus.some(need) ? 0 : bigTargets().filter(needBig).length;
  const left = finish ? 0 : opt.ev ? focus.filter(evNeed).length : focus.filter(need).length + bigLeft;
  pool.forEach((x) => { x.photoFail = x.inkFail || (!opt.ev && finish && focus.includes(x) && need(x)); });
  let hist: Any = {};
  try { hist = (await rpc("king_hist", { p_class: cls, p_sat: sat })) || {}; } catch { hist = {}; }
  const res = rankReport(pool, { sat, hist });
  const c = Math.round(cost * 100000) / 100000;
  /* 20261223b(migration-201) — 판정한 학생 전부의 근거(고치기만 · 지우지 않음) · 사진이 없던 승인 고정본은 여기서 채워짐 */
  const evN = await rpc("king_evidence_save", { p_class: cls, p_sat: sat, p_rows: res.all }).catch(() => null);
  if (opt.ev) {
    /* 근거 채우기 — 초안 · 예비 · 확인 여부 · 도전 결과는 그대로(근거와 비용 기록만) */
    return { ok: true, report: true, ev: typeof evN === "number" ? evN : null, class: cls, lesson: sat, students: stats.length, pool: pool.length, worked, ai: aiN, pdf: pdfN || undefined,
             left, done: left === 0, finish: finish || undefined, aiFail: aiFail || undefined, cost: c };
  }
  await rpc("king_report_save", { p_class: cls, p_sat: sat, p_kind: "wrong", p_draft: res.wrong.draft, p_spares: res.wrong.spares, p_students: stats.length, p_cost: c });
  await rpc("king_report_save", { p_class: cls, p_sat: sat, p_kind: "text", p_draft: res.text.draft, p_spares: res.text.spares, p_students: stats.length, p_cost: 0 });
  await rpc("king_report_left", { p_class: cls, p_sat: sat, p_left: left }).catch(() => 0);
  /* 20261222f — 학생마다 두 상 확인 여부(승인된 줄도 · 상태는 안 바꿈) */
  await rpc("king_conf_save", { p_class: cls, p_sat: sat, p_conf: res.conf }).catch(() => 0);
  /* 20261222n — 도전자 결과(순위 · 점수 · 확인 여부 · 초안/예비) · 도전 반영 시각(chal_at · 월요일 다시 계산 판단) */
  const chal = chalOf(pool, res);
  await rpc("king_chal_save", { p_class: cls, p_sat: sat, p_chal: chal }).catch(() => 0);
  return { ok: true, report: true, ch: Object.keys(chal).length || undefined, class: cls, lesson: sat, students: stats.length, pool: pool.length, focus: focus.length, worked, ink: inkN, ai: aiN, nokey: !key || undefined,
           pdf: pdfN || undefined, big: bigN || undefined, bigLeft: bigLeft || undefined,
           left, done: left === 0, finish: finish || undefined, aiFail: aiFail || undefined, cost: c, stale: stale.size || undefined };
}

/* 15분 예약 — 반마다 한 단계씩 자기 자신을 새로 불러(단계마다 따로 계산 한도) 끝날 때까지 · 단계가 죽으면 그 반은 마무리(정시 · 앱 점수 · 「사진 계산 실패」) */
async function stepSelf(cronKey: string, body: Any): Promise<Any> {
  try {
    const r = await fetch(`${env("SUPABASE_URL")}/functions/v1/king-pick`, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-key": cronKey }, body: JSON.stringify(body) });
    const j: Any = await r.json().catch(() => null);
    return r.ok && j ? j : { ok: false, reason: "step", status: r.status };
  } catch { return { ok: false, reason: "step" }; }
}
async function runReportCron(key: string, cronKey: string, cls: string, sat: string, started: number, budget = BUDGET_MS, ev = false) {
  let last: Any = null;
  /* 20261223a — 단계마다 판정 수(AI · PDF · 큰 사진)를 더해 돌려줌(다시 판정 진행 표시) */
  const sum = { ai: 0, pdf: 0, big: 0 };
  const tot = (r: Any) => ({ ...r, ai: sum.ai + (Number(r?.ai) || 0), pdf: sum.pdf + (Number(r?.pdf) || 0), big: sum.big + (Number(r?.big) || 0) });
  for (let i = 0; i < 40; i++) {
    if (Date.now() - started > budget) return { ...(last || {}), ...sum, ok: true, report: true, class: cls, lesson: sat, done: false, more: true };
    last = await stepSelf(cronKey, { action: "step", class: cls, lesson: sat, ...(ev ? { ev: true } : {}) });
    if (!last.ok) return tot(await runReport(key, cls, sat, started, { finish: true, ev }));
    if (last.done) return tot(last);
    sum.ai += Number(last.ai) || 0; sum.pdf += Number(last.pdf) || 0; sum.big += Number(last.big) || 0;
  }
  return tot(await runReport(key, cls, sat, started, { finish: true, ev }));
}

async function handle(req: Request, cors: Record<string, string>) {
  if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ ok: false, reason: "config", message: "서버 설정을 읽지 못했습니다." }, cors);
  const body: Any = await req.json().catch(() => ({}));
  const cronKey = req.headers.get("x-cron-key") ?? "";
  const key = env("ANTHROPIC_API_KEY");
  const started = Date.now();

  /* 1) 15분마다 자동 */
  if (cronKey) {
    let okKey = false;
    try { okKey = (await rpc("note_cron_ok", { p_key: cronKey })) === true; } catch (e) {
      return json({ ok: false, reason: "nosql", message: String((e as Error).message || e).slice(0, 160) }, cors);
    }
    if (!okKey) return json({ ok: false, reason: "auth" }, cors, 403);
    /* 20261219m — 정밀 분석 사진 종류(예약 deep-sort · 10분마다 · migration-182) */
    if (body.action === "sort") {
      if (!key) return json({ ok: false, reason: "nokey" }, cors);
      try { return json({ ok: true, sort: await runSort(key, started) }, cors); } catch (e) {
        return json({ ok: false, reason: String((e as Error).message) === "badkey" ? "badkey" : "error" }, cors);
      }
    }
    /* 20261223a(migration-200) — [PDF 포함 다시 판정] 차례(2분마다 · 한 반 · 가져감 표시 5분 · 60초 안에 시작한 단계까지) */
    if (body.action === "redo") {
      const tk: Any = await rpc("king_redo_take", { p_now: new Date().toISOString() }).catch(() => null);
      if (!tk || !tk.class || !/^\d{4}-\d{2}-\d{2}$/.test(String(tk.lesson))) return json({ ok: true, redo: null }, cors);
      const rc = String(tk.class), rl = String(tk.lesson), ev = tk.mode === "ev";
      let r: Any = null;
      try { r = await runReportCron(key, cronKey, rc, rl, started, REDO_BUDGET_MS, ev); } catch (e) { r = { ok: false, reason: String((e as Error).message) === "badkey" ? "badkey" : "error" }; }
      const done = !!(r && r.ok && r.done);
      await rpc("king_redo_mark", { p_sat: rl, p_class: rc, p_done: done, p_last: { left: r && typeof r.left === "number" ? r.left : null, ai: Number(r?.ai) || 0, pdf: Number(r?.pdf) || 0, big: Number(r?.big) || 0, ...(ev ? { ev: typeof r?.ev === "number" ? r.ev : null } : {}),
        fail: r?.aiFail ? String(r.aiFail).slice(0, 60) : r && !r.ok ? String(r.reason || "error") : "" } }).catch(() => 0);
      return json({ ok: true, redo: { class: rc, lesson: rl, mode: ev ? "ev" : "judge", done, left: r?.left ?? null } }, cors);
    }
    /* 20261219a — 보고서 한 단계(예약이 자기 자신을 부름 · 단계마다 따로 계산 한도) */
    if (body.action === "step") {
      const sc = String(body.class ?? "").trim().slice(0, 60), sl = String(body.lesson ?? "");
      if (!sc || !/^\d{4}-\d{2}-\d{2}$/.test(sl) || new Date(sl + "T00:00:00Z").getUTCDay() !== 6) return json({ ok: false, reason: "input" }, cors, 400);
      return json(await runReport(key, sc, sl, started, { finish: body.finish === true, ev: body.ev === true }), cors);
    }
    const now = typeof body.now === "string" && /^\d{4}-\d{2}-\d{2}T/.test(body.now) ? body.now : new Date().toISOString();
    const auto = await rpc("king_auto", { p_now: now }).catch(() => 0);
    const due: Any[] = await rpc("king_due", { p_now: now, p_limit: CRON_CLASSES }) || [];
    /* 이번 주 우수자 보고서(report · 173)는 AI 키가 없어도 정시 · 앱 점수 · 잉크로 만든다 · 현강 반 길은 예전처럼 AI 키가 있어야 */
    if (!key && !due.some((d: Any) => d.report)) return json({ ok: false, reason: "nokey", message: "설정 필요 — ANTHROPIC_API_KEY", auto }, cors);
    const done: Any[] = [];
    for (const d of due) {
      if (Date.now() - started > BUDGET_MS) break;
      if (!d.report && !key) continue;
      try { done.push(d.report ? await runReportCron(key, cronKey, String(d.class), String(d.lesson), started) : await runClass(key, String(d.class), String(d.lesson), started)); } catch (e) {
        if (String((e as Error).message) === "badkey") return json({ ok: false, reason: "badkey", auto }, cors);
        done.push({ ok: false, class: d.class, reason: "error" });
      }
    }
    return json({ ok: true, auto, due: due.length, done }, cors);
  }

  /* 2) 코치룸 [후보 다시 계산] — 로그인한 운영진 */
  const auth = req.headers.get("authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? "";
  if (!/^Bearer\s+\S+/.test(auth) || !apikey) return json({ ok: false, reason: "login", message: "코치룸에 다시 로그인해 주세요." }, cors, 401);
  let staff = false;
  try { staff = (await rpc("is_staff", {}, auth, apikey)) === true; } catch { staff = false; }
  if (!staff) return json({ ok: false, reason: "auth", message: "운영진만 할 수 있습니다." }, cors, 403);
  if (body.action !== "calc") return json({ ok: false, reason: "input" }, cors, 400);
  const cls = String(body.class ?? "").trim().slice(0, 60), lesson = String(body.lesson ?? "");
  if (!cls || !/^\d{4}-\d{2}-\d{2}$/.test(lesson)) return json({ ok: false, reason: "input", message: "반과 수업일이 필요합니다." }, cors, 400);
  /* 이번 주 우수자 보고서 다시 계산(173) — lesson = 그 주 토요일 · 승인 · 「이번 주 없음」은 그대로 */
  if (body.report === true) {
    if (new Date(lesson + "T00:00:00Z").getUTCDay() !== 6) return json({ ok: false, reason: "input", message: "보고서는 토요일 날짜로만 다시 계산합니다." }, cors, 400);
    /* 20261218l(migration-174) — [지금 만들기]는 원장만 · 그 주 보고서 대상 반만(king_report_targets) */
    let tg: Any = null;
    try { tg = await rpc("king_report_targets", { p_sat: lesson }, auth, apikey); } catch { tg = null; }
    if (!Array.isArray(tg)) return json({ ok: false, reason: "auth", message: "원장 계정만 지금 만들 수 있습니다(migration-174 확인)." }, cors, 403);
    if (!tg.some((x: Any) => x && x.class === cls)) return json({ ok: false, reason: "class", message: "이번 주 보고서 대상 반이 아닙니다." }, cors, 400);
    /* 20261219a — 한 번에 한 단계(학생 2명) · done 이 될 때까지 코치룸이 이어 부름 · finish = 사진 없이 마무리 */
    return json(await runReport(key, cls, lesson, started, { finish: body.finish === true }), cors);
  }
  if (!key) return json({ ok: false, reason: "nokey", message: "AI 연결이 아직 설정되지 않았습니다 (ANTHROPIC_API_KEY)." }, cors);
  try { return json(await runClass(key, cls, lesson, started), cors); } catch (e) {
    if (String((e as Error).message) === "badkey") return json({ ok: false, reason: "badkey", message: "AI 키가 맞지 않습니다." }, cors);
    throw e;
  }
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, cors, 405);
  try {
    return await handle(req, cors);
  } catch (e) {
    console.error("king-pick error", String((e as Error).message || e).slice(0, 200));
    return json({ ok: false, reason: "error", message: "후보를 계산하지 못했습니다." }, cors, 200);
  }
});
