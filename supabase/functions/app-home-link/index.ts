// ============================================================
//  app-home-link — 마라톤 앱 학생 홈 맨 위 「내 러닝노트」 상자 (앱 연결 통로 · 20261216e · migration-164)
//
//  앱 서버가 만든 서명된 일회용 주소만 받는다. 로그인 없음 · 학생 1명 값만.
//    t = "h1.<앱 학생번호>.<만료 유닉스초>.<서명>"
//      서명 = base64url( HMAC-SHA256( APP_HOME_LINK_SECRET, "h1.<앱 학생번호>.<만료 유닉스초>" ) )   (= 끝없음 · + → - · / → _)
//      만료는 만든 때부터 5분 (지금보다 뒤 · 지금 + 5분 30초보다 앞) · 한 번 쓴 서명은 다시 못 씀(migration-164)
//    비밀값 APP_HOME_LINK_SECRET 은 Supabase Secrets 에만 (앱은 Replit Secrets 에 같은 값). 이 파일 · 응답 · 로그에 값을 남기지 않는다
//    앱 모드(?e= · 함수 hub-embed · HUB_EMBED_SECRET)와는 따로다 — 그쪽은 그대로
//
//  POST { t }  ← 러닝노트 페이지(/me/?app=서명&embed=app · assets/app-home-link.js)가 부른다
//    → { ok: true, code }          그 학생의 「학생 링크」 코드 — 러닝노트가 이 창 메모리에서만 쓴다(주소에 안 남김)
//    → { ok: false, reason: "none" }  서명 틀림 · 만료 · 이미 쓴 주소 · 학생 없음 · 값 실패 — 모두 같은 「없음」(개인정보 없음)
//  오류 기록(app_note_log · migration-133 의 app_embed_log — 시각 · 횟수만): bad · expired(만료 · 이미 씀) · nolink · fail
//
//  배포: Edge Functions → Deploy a new function → Via Editor → 이름 app-home-link → 이 파일 전체 → Verify JWT 끄기
//        (러닝노트 상자는 Supabase 로그인이 없다 · 대신 이 함수가 서명을 확인한다)
//        Secrets 에 APP_HOME_LINK_SECRET (32자 이상 무작위) — 없거나 짧으면 모든 요청을 「없음」으로 막는다
// ============================================================

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const MAX_AHEAD_SEC = 330;          // 5분 + 시계 차이 30초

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
// deno-lint-ignore no-explicit-any
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();

async function rpc(name: string, args: Record<string, unknown>): Promise<Any> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { "apikey": key, "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error("rpc " + name + " " + r.status);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
async function logKind(kind: string) {
  try { await rpc("app_embed_log", { p_kind: kind }); } catch (_) { /* 기록 실패는 응답에 영향 없음 */ }
}

/* ---------- 서명 확인 ---------- */
function b64url(buf: ArrayBuffer): string {
  let s = "";
  new Uint8Array(buf).forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/* → { uid, exp, sig } | { err: "bad" | "expired" } */
async function verify(t: unknown, nowSec: number): Promise<{ uid?: number; exp?: number; sig?: string; err?: string }> {
  const secret = env("APP_HOME_LINK_SECRET");
  const m = /^h1\.([0-9]{1,18})\.([0-9]{9,11})\.([A-Za-z0-9_-]{40,90})$/.exec(String(t ?? ""));
  if (!secret || secret.length < 32 || !m) return { err: "bad" };
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`h1.${m[1]}.${m[2]}`)));
  if (!sameText(want, m[3])) return { err: "bad" };
  const exp = Number(m[2]);
  if (exp < nowSec) return { err: "expired" };
  if (exp > nowSec + MAX_AHEAD_SEC) return { err: "bad" };     // 5분보다 긴 서명은 받지 않는다
  return { uid: Number(m[1]), exp, sig: m[3] };
}

const NONE = { ok: false, reason: "none" };

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(NONE, cors, 405);
  let body: Any = {};
  try { body = await req.json(); } catch (_) { body = {}; }
  const v = await verify(body && body.t, Math.floor(Date.now() / 1000));
  if (v.err) { await logKind(v.err); return json(NONE, cors); }
  try {
    const r = await rpc("app_home_link_open", { p_uid: v.uid, p_sig: v.sig, p_exp: v.exp });
    const st = r && r.state;
    if (st === "ok" && typeof r.code === "string" && /^[A-Za-z0-9]{20,64}$/.test(r.code)) return json({ ok: true, code: r.code }, cors);
    await logKind(st === "used" ? "expired" : "nolink");
    return json(NONE, cors);
  } catch (_) {
    await logKind("fail");
    return json(NONE, cors);
  }
});
