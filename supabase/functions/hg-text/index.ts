// ============================================================
//  hg-text — 현강 묶음 경고용 PDF 앞 3쪽 글자 읽기 (20261228c · migration-239)
//
//  코치룸 직원만(로그인 · is_staff) — { class, week } 를 받아 그 회차 묶음 반들의 PDF 중 아직 안 읽은 것(hg_text_todo)을
//    한 번에 3개까지 보관함에서 받아 앞 3쪽 글자를 읽고 hg_text_set 으로 넣는다(같은 파일을 가리키는 줄 모두)
//  글자가 없는 PDF(사진뿐)는 '' 로 넣어 다시 읽지 않는다 · 읽지 못한 파일도 '' (경고는 이름 · 설명으로만)
//  원본 PDF 는 읽기만(고치거나 지우지 않음) · 글자는 DB 에만(로그에 남기지 않음)
//  배포: npx supabase functions deploy hg-text --no-verify-jwt
// ============================================================

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const BUCKET = "class-files", MAX_SRC = 20_000_000, PAGES = 3, PER_CALL = 3, MAX_TEXT = 6000;

// deno-lint-ignore no-explicit-any
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();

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
async function rpc(name: string, args: Record<string, unknown>, auth: string, apikey: string): Promise<Any> {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey, Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}

/* ---------- PDF 글자 (pdfium WASM · 한 번 불러 다시 씀) — 시험에서는 globalThis.__pdfium ---------- */
let LIB: Any = null;
async function pdfium(): Promise<Any> {
  if (LIB) return LIB;
  const P: Any = (globalThis as Any).__pdfium ?? (await import("npm:@hyzyla/pdfium@3.0.1/inline")).PDFiumLibrary;
  LIB = await P.init({ disableBase64Warning: true });
  return LIB;
}
/* 앞 3쪽 글자 — 빈칸은 하나로 · 최대 6000자 */
export async function pdfText(buf: Uint8Array, lib?: Any): Promise<string> {
  const L = lib ?? await pdfium();
  let doc: Any = null;
  try {
    doc = await L.loadDocument(buf);
    const n = Math.min(PAGES, doc.getPageCount());
    const out: string[] = [];
    for (let k = 0; k < n; k++) {
      try { out.push(String(doc.getPage(k).getText() ?? "")); } catch { /* 그 쪽만 건너뜀 */ }
    }
    return out.join(" ").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
  } finally { try { if (doc) doc.destroy(); } catch { /* 그대로 */ } }
}

async function download(path: string): Promise<Uint8Array | null> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const url = `${env("SUPABASE_URL")}/storage/v1/object/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
  const r = await fetch(url, { headers: { apikey: key, Authorization: "Bearer " + key } });
  if (!r.ok) return null;
  const b = new Uint8Array(await r.arrayBuffer());
  return b.byteLength > MAX_SRC ? null : b;
}

export async function handle(req: Request, cors: Record<string, string>): Promise<Response> {
  const body: Any = await req.json().catch(() => null);
  const auth = req.headers.get("authorization") ?? "", apikey = req.headers.get("apikey") ?? "";
  if (!/^Bearer\s+\S+/.test(auth) || !apikey) return json({ ok: false, reason: "login", message: "코치룸에 다시 로그인해 주세요." }, cors, 401);
  let staff = false;
  try { staff = (await rpc("is_staff", {}, auth, apikey)) === true; } catch { staff = false; }
  if (!staff) return json({ ok: false, reason: "auth", message: "운영진만 할 수 있습니다." }, cors, 403);
  const cls = String(body?.class ?? "").slice(0, 60), week = String(body?.week ?? "");
  if (!cls || !/^\d{4}-\d{2}-\d{2}$/.test(week)) return json({ ok: false, reason: "input" }, cors, 400);
  const todo: Any[] = (await rpc("hg_text_todo", { p_class: cls, p_week: week }, auth, apikey)) || [];
  let done = 0;
  for (const t of todo.slice(0, PER_CALL)) {
    let text = "";
    try {
      const buf = await download(String(t.path || ""));
      if (buf) text = await pdfText(buf);
    } catch { text = ""; }
    await rpc("hg_text_set", { p_id: t.id, p_text: text }, auth, apikey).catch(() => null);
    done++;
  }
  console.log("hg-text", JSON.stringify({ done, left: Math.max(0, todo.length - done) }));
  return json({ ok: true, done, left: Math.max(0, todo.length - done) }, cors);
}

if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, cors, 405);
  try {
    return await handle(req, cors);
  } catch (e) {
    console.error("hg-text error", String((e as Error).message || e).slice(0, 120));
    return json({ ok: false, reason: "error" }, cors, 200);
  }
});
