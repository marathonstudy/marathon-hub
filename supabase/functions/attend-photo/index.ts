// ============================================================
//  attend-photo — 📷 출석부 사진으로 출석 체크 채우기 (20261226c · migration-223)
//
//  코치룸 직원만(로그인 · is_staff) — 반 · 수업일 · 사진 1 ~ 6장(화면에서 줄인 JPEG · base64)
//    ① 그 반 그날 명단은 서버가 직접(attend_photo_roster · 화면이 보낸 명단을 믿지 않음)
//    ② 사진 1장에 AI 1번 — 표에서 이름 · 표시를 읽어 출석 · 지각 · 결석 · 모름
//    ③ 읽은 이름 ↔ 명단: 같으면 그 학생 · 비슷하면 가장 가까운 학생 + 「확인 필요」 · 너무 다르면 「명단에 없는 이름」(저장 안 함)
//    ④ 돌려줌 = 학생마다 판정 · 근거(읽은 글자) · 확인 필요 / 명단에 없는 이름 — 저장은 화면에서 직원이 [이대로 저장]을 눌러야(출석 체크와 같은 길)
//  사진은 이 함수 메모리에서만 쓰고 버림(저장소 · DB · 로그 어디에도 남기지 않음)
//  기록(attend_photo_runs)은 반 · 날짜 · 사진 수 · 판정 수 · 토큰 · 비용만(이름 · 글자 · 사진 없음)
//  AI 는 코치룸 다른 AI 와 같은 Claude(ANTHROPIC_API_KEY · Supabase Secrets) · claude-haiku-5-5
//  배포: npx supabase functions deploy attend-photo --no-verify-jwt
// ============================================================

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const MODEL = "claude-haiku-5-5";
const PRICE_IN = 0.1 / 1_000_000;    // 달러 / 입력 토큰 (다른 함수와 같은 값)
const PRICE_OUT = 0.5 / 1_000_000;   // 달러 / 출력 토큰
const MAX_PHOTOS = 6, MAX_B64 = 4_000_000;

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
async function rpc(name: string, args: Record<string, unknown>, auth?: string, apikey?: string): Promise<Any> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey: apikey || key, Authorization: auth || "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}

/* ---------- 이름 맞추기 ---------- */
export function nameKey(s: unknown): string { return String(s ?? "").normalize("NFC").replace(/[^가-힣A-Za-z]/g, "").toLowerCase(); }
export function dist(a: string, b: string): number {
  const x = [...a], y = [...b];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[y.length];
}
/* 읽은 이름 → 명단 { sid, name } 중 하나 · { sid, exact } 또는 null(명단에 없는 이름) */
export function matchName(read: string, roster: { sid: string; name: string }[]): { sid: string; exact: boolean } | null {
  const k = nameKey(read);
  if (!k) return null;
  const same = roster.filter((r) => nameKey(r.name) === k);
  if (same.length === 1) return { sid: same[0].sid, exact: true };
  if (same.length > 1) return { sid: same[0].sid, exact: false };            /* 같은 이름이 둘 — 확인 필요 */
  let best: { sid: string; s: number } | null = null, second = 0;
  for (const r of roster) {
    const rk = nameKey(r.name);
    if (!rk) continue;
    const s = 1 - dist(k, rk) / Math.max([...k].length, [...rk].length);
    if (!best || s > best.s) { second = best ? best.s : second; best = { sid: r.sid, s }; } else if (s > second) second = s;
  }
  if (!best || best.s < 0.5 || best.s === second) return null;
  return { sid: best.sid, exact: false };
}

/* ---------- AI 답 읽기 ---------- */
const ST = ["attend", "late", "absent", "unknown"];
export function parseRows(text: string): { read: string; mark: string; status: string }[] {
  const m = String(text || "").match(/\{[\s\S]*\}/);
  let j: Any = {};
  try { j = m ? JSON.parse(m[0]) : {}; } catch { j = {}; }
  const rows = Array.isArray(j.rows) ? j.rows : [];
  return rows.slice(0, 80).map((r: Any) => ({
    read: String(r?.read ?? "").replace(/\s+/g, " ").trim().slice(0, 20),
    mark: String(r?.mark ?? "").replace(/\s+/g, " ").trim().slice(0, 20),
    status: ST.includes(String(r?.status)) ? String(r.status) : "unknown",
  })).filter((r: Any) => r.read);
}
export function prompt(date: string, roster: { name: string }[]): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${+date.slice(5, 7)}/${+date.slice(8, 10)}` : date;
  return `이 사진은 학원 수업 출석부입니다. 표의 줄마다 학생 이름과 ${d} 수업의 출석 표시를 읽으세요.
참고 명단(읽기 도움용 · 사진에 적힌 글자를 명단에 맞춰 고치지 마세요): ${roster.map((r, i) => `${i + 1}.${r.name}`).join(" ")}
JSON 하나로만 답하세요. 다른 말은 쓰지 마세요.
{"rows":[{"read":"사진에 적힌 이름 그대로","mark":"사진의 표시 그대로(예: O, ○, ✓, 서명, 지각, 지, 결, X, 빈칸)","status":"attend|late|absent|unknown"}]}
- 출석 표시(O ○ ✓ 출 서명 시각) → attend · 지각(지각 · 지 · 늦음) → late · 결석(결 · 결석 · X · ✕ · 빗금) → absent · 빈칸이거나 알아볼 수 없으면 unknown
- 날짜 칸이 여러 개면 ${d} 칸만 보세요. 그 날짜 칸을 찾을 수 없으면 status 는 unknown.
- 명단에 없는 이름도 사진에 있으면 그대로 적으세요. 이름이 아닌 줄(제목 · 합계)은 빼세요.`;
}

/* 사진 한 장 — AI 1번 */
export async function readPhoto(key: string, img: { type: string; data: string }, date: string, roster: { name: string }[]) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, messages: [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: img.type, data: img.data } }, { type: "text", text: prompt(date, roster) }] }] }),
  });
  const body: Any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(res.status === 401 ? "badkey" : "ai" + res.status);
  const inTok = Number(body?.usage?.input_tokens) || 0, outTok = Number(body?.usage?.output_tokens) || 0;
  if (body?.stop_reason === "refusal") return { rows: [], inTok, outTok, refused: true };
  const text = (body?.content || []).filter((c: Any) => c?.type === "text").map((c: Any) => c.text).join("\n");
  return { rows: parseRows(text), inTok, outTok, refused: false };
}

/* 사진들 판정 합치기 — 학생마다 하나 · 사진끼리 다르면 「확인 필요」 */
export function merge(roster: { sid: string; name: string }[], photos: { read: string; mark: string; status: string }[][]) {
  const by: Record<string, { status: string; why: string[]; check: boolean; seen: string[] }> = {};
  roster.forEach((r) => { by[r.sid] = { status: "unknown", why: [], check: false, seen: [] }; });
  const extra: string[] = [];
  photos.forEach((rows, pi) => rows.forEach((r) => {
    const m = matchName(r.read, roster);
    if (!m) { if (!extra.includes(r.read)) extra.push(r.read); return; }
    const x = by[m.sid];
    x.why.push((photos.length > 1 ? `사진${pi + 1} ` : "") + `「${r.read}」 ${r.mark || "빈칸"}`);
    if (!m.exact) x.check = true;
    if (r.status !== "unknown") x.seen.push(r.status);
  }));
  const rows = roster.map((r) => {
    const x = by[r.sid];
    const uniq = [...new Set(x.seen)];
    const status = uniq.length ? x.seen[x.seen.length - 1] : "unknown";
    return { sid: r.sid, status, why: x.why.join(" · ").slice(0, 120) || "사진에서 못 찾음", check: x.check || uniq.length > 1 };
  });
  return { rows, extra: extra.slice(0, 40) };
}

const IMG = /^image\/(jpeg|png|webp)$/;
export async function handle(req: Request, cors: Record<string, string>): Promise<Response> {
  const body: Any = await req.json().catch(() => null);
  const auth = req.headers.get("authorization") ?? "", apikey = req.headers.get("apikey") ?? "";
  if (!/^Bearer\s+\S+/.test(auth) || !apikey) return json({ ok: false, reason: "login", message: "코치룸에 다시 로그인해 주세요." }, cors, 401);
  let staff = false;
  try { staff = (await rpc("is_staff", {}, auth, apikey)) === true; } catch { staff = false; }
  if (!staff) return json({ ok: false, reason: "auth", message: "운영진만 할 수 있습니다." }, cors, 403);
  const cls = String(body?.class ?? "").slice(0, 60), date = String(body?.date ?? "");
  const imgs: { type: string; data: string }[] = (Array.isArray(body?.images) ? body.images : []).slice(0, MAX_PHOTOS)
    .map((x: Any) => ({ type: String(x?.type ?? ""), data: String(x?.data ?? "") }))
    .filter((x: Any) => IMG.test(x.type) && x.data.length > 100 && x.data.length <= MAX_B64 && /^[A-Za-z0-9+/=]+$/.test(x.data.slice(0, 200)));
  if (!cls || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !imgs.length) return json({ ok: false, reason: "input", message: "반 · 수업일 · 사진을 확인해 주세요." }, cors, 400);
  const key = env("ANTHROPIC_API_KEY");
  if (!key) return json({ ok: false, reason: "nokey", message: "AI 연결이 아직 설정되지 않았습니다. 하나씩 눌러 체크해 주세요." }, cors);
  /* 명단 — 직원 권한으로(그 반 그날 다니는 학생) */
  const roster: { sid: string; name: string }[] = ((await rpc("attend_photo_roster", { p_class: cls, p_date: date }, auth, apikey)) || [])
    .map((r: Any) => ({ sid: String(r.sid), name: String(r.name || "") })).filter((r: Any) => r.sid && r.name);
  if (!roster.length) return json({ ok: false, reason: "empty", message: "이 반 그날 학생이 없습니다." }, cors);
  let inTok = 0, outTok = 0, failed = 0, err = "";
  const per: { read: string; mark: string; status: string }[][] = [];
  for (const img of imgs) {                                   /* 사진 1장에 AI 1번 */
    try {
      const r = await readPhoto(key, img, date, roster);
      inTok += r.inTok; outTok += r.outTok;
      if (r.refused) { failed++; err = "refused"; continue; }
      per.push(r.rows);
    } catch (e) {
      const m = String((e as Error).message || e);
      if (m === "badkey") return json({ ok: false, reason: "badkey", message: "AI 키를 확인해 주세요." }, cors);
      failed++; err = m.slice(0, 20);
    }
    img.data = "";                                            /* 다 쓴 사진은 바로 버림 */
  }
  const out = merge(roster, per);
  const n = (s: string) => out.rows.filter((r) => r.status === s).length;
  const cost = Math.round((inTok * PRICE_IN + outTok * PRICE_OUT) * 1e6) / 1e6;
  /* 기록 — 반 · 날짜 · 숫자만 */
  await rpc("attend_photo_log", { p_row: { class: cls, date, photos: imgs.length, failed, attend: n("attend"), late: n("late"), absent: n("absent"), unknown: n("unknown"),
    check: out.rows.filter((r) => r.check).length, extra: out.extra.length, in_tok: inTok, out_tok: outTok, cost, ok: per.length > 0, err } }, auth, apikey).catch(() => null);
  console.log("attend-photo", JSON.stringify({ photos: imgs.length, failed, judged: out.rows.length - n("unknown"), cost }));
  if (!per.length) return json({ ok: false, reason: "ai", message: "사진을 읽지 못했습니다. 밝게 · 표 전체가 보이게 다시 찍거나 하나씩 눌러 체크해 주세요." }, cors);
  return json({ ok: true, rows: out.rows, extra: out.extra, photos: imgs.length, failed, cost }, cors);
}

if (typeof Deno !== "undefined" && Deno.serve) Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, cors, 405);
  try {
    return await handle(req, cors);
  } catch (e) {
    console.error("attend-photo error", String((e as Error).message || e).slice(0, 120));
    return json({ ok: false, reason: "error", message: "처리하지 못했습니다." }, cors, 200);
  }
});
