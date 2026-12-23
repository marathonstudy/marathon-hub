// ============================================================
//  king-card — 짧은 카드 링크 열기 (20261222f · migration-191)
//    카드 페이지(https://marathonstudy.github.io/marathon-hub/c/?k=8자리)가 부름 · 로그인 없음 · 코드만 받음
//    코드 → king_link_get(서버만) → 그때 새로 서명한 주소(1시간)만 돌려줌: 카드(비공개 저장소 king-cards) · 고른 과제 사진(보정본 sub-scan · 미리보기 sub-thumbs · 없으면 앱 원본 주소)
//    만료 · 없는 코드 · 수상자가 바뀐 줄 → { ok:false, reason:"expired" } (화면은 「링크가 만료되었습니다」만)
//    이름 · 번호 · 점수 · 보관함 경로는 돌려주지 않음 · 학생 원본 사진은 읽기(서명 주소)만 · 로그에 코드 · 주소를 남기지 않음
//  배포: npx supabase functions deploy king-card --no-verify-jwt
// ============================================================

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const APP_BASE = "https://marathonstudy.com";
const SIGN_SEC = 3600;
const AWARD: Record<string, string> = { wrong: "오답정리왕", text: "지문장악왕" };

// deno-lint-ignore no-explicit-any
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
export function corsHeaders(origin: string | null): Record<string, string> {
  const ok = !!origin && (ALLOWED_ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  return { "Access-Control-Allow-Origin": ok ? origin! : ALLOWED_ORIGINS[0], "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info", "Vary": "Origin" };
}
function json(body: unknown, cors: Record<string, string>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
async function rpc(name: string, args: Record<string, unknown>): Promise<Any> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`rpc ${name} ${r.status}`);
  return body;
}
/* 앱 사진 주소만(「/objects/…」 · 「/uploads/…」 · marathonstudy.com) */
export function absUrl(u: unknown): string {
  const s = String(u ?? "").trim();
  if (!s || /[\s"'<>]/.test(s) || s.length > 400) return "";
  if (/^\/(objects|uploads)\//.test(s)) return APP_BASE + s;
  try { const x = new URL(s); return x.protocol === "https:" && /(^|\.)marathonstudy\.com$/.test(x.hostname) ? x.toString() : ""; } catch { return ""; }
}
async function sign(bucket: string, paths: string[]): Promise<Record<string, string>> {
  const by: Record<string, string> = {}, list = paths.filter(Boolean);
  if (!list.length) return by;
  try {
    const key = env("SUPABASE_SERVICE_ROLE_KEY");
    const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/sign/${bucket}`, { method: "POST", headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: SIGN_SEC, paths: list }) });
    const out: Any[] = r.ok ? await r.json().catch(() => []) : [];
    for (const x of Array.isArray(out) ? out : []) {
      const s = String(x?.signedURL ?? x?.signedUrl ?? "");
      if (x?.path && s) by[x.path] = /^https?:/.test(s) ? s : `${env("SUPABASE_URL")}/storage/v1${s.startsWith("/") ? s : "/" + s}`;
    }
  } catch { /* 서명 실패 — 그 사진만 빠짐 */ }
  return by;
}
export function weekLabel(to: string) { const d = +String(to).slice(8, 10); return (+String(to).slice(5, 7)) + "월 " + Math.max(1, Math.ceil(d / 7)) + "주"; }

export async function openCard(code: unknown): Promise<Any> {
  const k = String(code ?? "");
  if (!/^[A-Za-z0-9]{8}$/.test(k)) return { ok: false, reason: "expired" };
  const d: Any = await rpc("king_link_get", { p_code: k });
  if (!d || typeof d !== "object") return { ok: false, reason: "expired" };
  const photos: Any[] = Array.isArray(d.photos) ? d.photos.slice(0, 2) : [];
  const cards = await sign("king-cards", [String(d.card_png || ""), String(d.card_jpg || "")]);
  const scans = await sign("sub-scan", photos.map((p) => String(p?.scan || "")));
  const thumbs = await sign("sub-thumbs", photos.map((p) => String(p?.path || "")));
  return {
    /* 20261224a(migration-202) — 사진 아래 근거 페이지 이름(「12/18 사진 2」) */
    evd: String(d.evd || "").replace(/[<>"\r\n\t]+/g, " ").slice(0, 40),
    ok: true, award: AWARD[d.kind] || "", week: d.to ? weekLabel(String(d.to)) : "", expires: d.expires || null,
    card: cards[String(d.card_png || "")] || cards[String(d.card_jpg || "")] || "",
    photos: photos.map((p) => {
      const big = scans[String(p?.scan || "")] || absUrl(p?.src) || thumbs[String(p?.path || "")] || "";
      return big ? { big, small: thumbs[String(p?.path || "")] || big, w: Number(p?.w) || null, h: Number(p?.h) || null } : null;
    }).filter(Boolean),
    /* 20261223a(migration-200) — PDF 로 낸 과제(쪽 그림이 없는 쪽) — 앱의 PDF 그 쪽으로 여는 링크만(PDF 는 읽기만) */
    pdfs: (Array.isArray(d.pdfs) ? d.pdfs : []).slice(0, 4).map((p: Any) => {
      const u = absUrl(p?.src), pg = Math.max(1, Math.min(9999, Math.round(Number(p?.pg) || 1)));
      return u ? { url: u + "#page=" + pg, pg } : null;
    }).filter(Boolean),
  };
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, cors, 405);
  try {
    if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ ok: false, reason: "config" }, cors);
    const body: Any = await req.json().catch(() => ({}));
    return json(await openCard(body?.k), cors);
  } catch {
    console.error("king-card error");
    return json({ ok: false, reason: "error" }, cors);
  }
});
