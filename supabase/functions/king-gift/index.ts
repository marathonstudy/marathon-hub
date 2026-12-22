// ============================================================
//  king-gift — 🎁 기프티콘 보관함 도우미 (20261222e · migration-190)
//
//  코치룸 직원만(로그인 · is_staff) — 직원 누구나 같은 권한
//    1) { action: "read", path: "orig/…" } — 올린 원본 이미지에서 상품명 · 유효기간 · 바코드 뒤 4자리를 AI 로 읽음
//       결과는 코치룸 칸에 미리 채울 뿐 · 직원이 확인 · 고친 뒤 저장(king_gift_add) · 바코드 전체 번호는 받지도 저장하지도 않음
//       AI 는 코치룸 AI 요약과 같은 Claude(ANTHROPIC_API_KEY · Supabase Secrets) · claude-haiku-5-5 · 학생 정보는 보내지 않음
//    2) { action: "resend", id } — 이미 보낸 기프티콘을 같은 학생에게 1번 더(새 이미지 없이 · 한 장에 한 번만)
//       솔라피 MMS(문자용 JPG) · 실패하면 다시 보내기 횟수를 되돌림
//  배포: npx supabase functions deploy king-gift --no-verify-jwt
// ============================================================

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const MODEL = "claude-haiku-5-5";
const BUCKET = "king-gifts", MMS_MAX = 200_000, READ_MAX = 4_500_000;
const SOLAPI_SEND = "https://api.solapi.com/messages/v4/send-many/detail";
const SOLAPI_FILE = "https://api.solapi.com/storage/v1/files";
const AWARD: Record<string, string> = { wrong: "오답정리왕", text: "지문장악왕" };

// deno-lint-ignore no-explicit-any
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const digits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const phoneOk = (s: unknown) => /^01[016789][0-9]{7,8}$/.test(digits(s));

function corsHeaders(origin: string | null): Record<string, string> {
  const ok = !!origin && (ALLOWED_ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  return {
    "Access-Control-Allow-Origin": ok ? origin! : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}
function json(body: unknown, cors: Record<string, string>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
async function rpc(name: string, args: Record<string, unknown>, auth?: string, apikey?: string): Promise<Any> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey: apikey || key, Authorization: auth || "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}
function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
async function getObject(path: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: { apikey: key, Authorization: "Bearer " + key } });
  if (!r.ok) return null;
  const bytes = new Uint8Array(await r.arrayBuffer());
  const type = /\.png$/i.test(path) ? "image/png" : /\.webp$/i.test(path) ? "image/webp" : "image/jpeg";
  return bytes.byteLength ? { bytes, type } : null;
}

/* ---------- 1) 이미지 읽기 ---------- */
const PROMPT = `이 이미지는 모바일 기프티콘(교환권)입니다. 아래 세 가지만 JSON 한 줄로 답하세요. 다른 말은 쓰지 마세요.
{"goods":"브랜드와 상품명(예: 메가MGC커피 모바일 금액권 5천원권)","expires":"YYYY-MM-DD","bar4":"바코드 숫자의 마지막 4자리"}
- 바코드 전체 번호는 절대 쓰지 말고 마지막 4자리만 쓰세요.
- 읽을 수 없는 칸은 빈 문자열로 두세요.`;
export function parseRead(text: string) {
  const m = String(text || "").match(/\{[\s\S]*\}/);
  let j: Any = {};
  try { j = m ? JSON.parse(m[0]) : {}; } catch { j = {}; }
  const goods = String(j.goods ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const d = String(j.expires ?? "").replace(/[.\/년월]\s*/g, "-").replace(/일/g, "").replace(/\s+/g, "").match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const expires = d ? `${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}` : "";
  const b = digits(j.bar4);
  return { goods, expires, bar4: b.length >= 4 ? b.slice(-4) : "" };
}
export async function readGift(path: string) {
  const key = env("ANTHROPIC_API_KEY");
  if (!key) return { ok: false, reason: "nokey", message: "AI 연결이 아직 설정되지 않았습니다. 직접 적어 주세요." };
  const o = await getObject(path);
  if (!o) return { ok: false, reason: "file", message: "올린 이미지를 찾지 못했습니다." };
  if (o.bytes.byteLength > READ_MAX) return { ok: false, reason: "big", message: "이미지가 너무 큽니다. 직접 적어 주세요." };
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: 200, messages: [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: o.type, data: b64(o.bytes) } }, { type: "text", text: PROMPT }] }] }),
  });
  const body: Any = await res.json().catch(() => null);
  if (!res.ok) return { ok: false, reason: res.status === 401 ? "badkey" : "ai", message: "AI 가 읽지 못했습니다. 직접 적어 주세요." };
  const text = (body?.content || []).filter((c: Any) => c?.type === "text").map((c: Any) => c.text).join("\n");
  return { ok: true, ...parseRead(text) };
}

/* ---------- 2) 다시 보내기 ---------- */
async function solapiAuth(key: string, secret: string): Promise<string> {
  const date = new Date().toISOString();
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, "0")).join("");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(date + salt)));
  return `HMAC-SHA256 apiKey=${key}, date=${date}, salt=${salt}, signature=${Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
export function giftText(name: string, kind: string, expires: string) {
  const e = String(expires || "").slice(0, 10).replace(/-/g, ".");
  return `[마라톤국어] ${name} 학생, 이번 주 ${AWARD[kind] || "우수자"} 축하 상품입니다. 매장에서 바코드를 보여 주세요.` + (e ? ` 유효기간 ~${e}` : "");
}
async function mms(to: string, text: string, subject: string, path: string): Promise<{ ok: boolean; error: string }> {
  try {
    const auth = () => solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET"));
    const o = await getObject(path);
    if (!o || o.bytes.byteLength > MMS_MAX) return { ok: false, error: "기프티콘 이미지를 읽지 못함" };
    const up = await fetch(SOLAPI_FILE, { method: "POST", headers: { Authorization: await auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ file: b64(o.bytes), type: "MMS", name: "gift.jpg" }) });
    const f: Any = await up.json().catch(() => null);
    if (!up.ok || !f?.fileId) return { ok: false, error: "이미지 올리기 실패" };
    const res = await fetch(SOLAPI_SEND, { method: "POST", headers: { Authorization: await auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ to: digits(to), from: digits(env("SOLAPI_SENDER")), text, subject, type: "MMS", imageId: String(f.fileId) }], allowDuplicates: true }) });
    const out: Any = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: String((out && (out.errorMessage || out.message || out.errorCode)) || `솔라피 오류 (${res.status})`).slice(0, 160) };
    const x = (out?.failedMessageList || [])[0];
    return x ? { ok: false, error: `${x.statusCode || ""} ${x.statusMessage || ""}`.trim() || "접수 실패" } : { ok: true, error: "" };
  } catch { return { ok: false, error: "솔라피에 연결하지 못했습니다." }; }
}
export async function resendGift(id: number) {
  if (!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET") && env("SOLAPI_SENDER"))) return { ok: false, reason: "nokeys", message: "문자 키가 아직 설정되지 않았습니다." };
  const g: Any = await rpc("king_gift_resend_take", { p_id: id });
  if (!g?.ok) return { ok: false, reason: "state", message: "보낸 기프티콘만 · 한 번만 다시 보낼 수 있어요." };
  if (!phoneOk(g.phone)) { await rpc("king_gift_resend_undo", { p_id: id, p_error: "학생 번호 없음" }).catch(() => false); return { ok: false, reason: "phone", message: "학생 번호가 없어 보내지 못했습니다." }; }
  const x = await mms(String(g.phone), giftText(String(g.name || ""), String(g.kind || ""), String(g.expires || "")), `[마라톤국어] ${AWARD[g.kind] || "우수자"} 축하 상품`, String(g.mms_path || ""));
  if (!x.ok) { await rpc("king_gift_resend_undo", { p_id: id, p_error: x.error }).catch(() => false); return { ok: false, reason: "send", message: "다시 보내지 못했습니다: " + x.error }; }
  return { ok: true, code: g.code, to4: digits(g.phone).slice(-4) };
}

async function handle(req: Request, cors: Record<string, string>) {
  if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ ok: false, reason: "config" }, cors);
  const auth = req.headers.get("authorization") ?? "", apikey = req.headers.get("apikey") ?? "";
  if (!/^Bearer\s+\S+/.test(auth) || !apikey) return json({ ok: false, reason: "login", message: "코치룸에 다시 로그인해 주세요." }, cors, 401);
  let staff = false;
  try { staff = (await rpc("is_staff", {}, auth, apikey)) === true; } catch { staff = false; }
  if (!staff) return json({ ok: false, reason: "auth", message: "운영진만 할 수 있습니다." }, cors, 403);
  const body: Any = await req.json().catch(() => ({}));
  if (body.action === "read") {
    const path = String(body.path ?? "");
    if (!/^orig\/[A-Za-z0-9_-]{8,60}\.(png|jpg|jpeg|webp)$/.test(path)) return json({ ok: false, reason: "input" }, cors, 400);
    return json(await readGift(path), cors);
  }
  if (body.action === "resend") {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return json({ ok: false, reason: "input" }, cors, 400);
    return json(await resendGift(id), cors);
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
    console.error("king-gift error", String((e as Error).message || e).slice(0, 200));
    return json({ ok: false, reason: "error", message: "처리하지 못했습니다." }, cors, 200);
  }
});
