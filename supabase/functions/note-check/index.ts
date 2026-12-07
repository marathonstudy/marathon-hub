// ============================================================
//  note-check — 러닝노트 자동 점검 · 밤 (20261207b · migration-149)
//
//  매일 밤 00:40(한국 시간 · 명단 맞추기 다음) pg_cron(note-check-night)이 x-cron-key 로 부른다.
//  러닝노트 화면과 같은 파일(사이트의 assets/app-week · online-run · ability · note-stats · hw-card · note-check.js)을 그대로 읽어
//  저장해 둔 앱 기록(app_records)으로 학생마다 점검 → 경고가 있는 학생만 note_check_warns(id · 항목 코드 · 숫자) · 요약 한 줄
//  앱 호출 없음 · AI 없음 · 문자 · 알림톡 없음 · 이름 · 전화 · 글은 읽지도 남기지도 않는다 · 1분 안(넘으면 거기까지)
//  배포: Edge Functions → Deploy a new function → 이름 note-check → 이 파일 전체 → Verify JWT 끄기(pg_cron 은 x-cron-key 로 확인)
//  코치룸 버튼 · 온라인 반 가져오기 직후 점검은 이 함수 없이 코치룸 화면이 같은 파일로 돌린다(note_check_*_staff)
// ============================================================

const SITE = "https://marathonstudy.github.io/marathon-hub";          // assets/config.js siteUrl 과 같다
const FILES = ["app-week", "online-run", "ability", "note-stats", "hw-card", "note-check"];
const BUDGET_MS = 55000, PAGE = 40;

// deno-lint-ignore no-explicit-any
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
async function rpc(name: string, args: Record<string, unknown>): Promise<Any> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}

/* 화면 파일을 그대로 — 이 함수의 전역(globalThis)을 window 로(화면 파일끼리 OnlineRun 같은 이름을 전역으로 부른다) · document · localStorage 는 빈 것 · 버전은 사이트 index 의 ?v= */
export async function loadChecker(fetcher: typeof fetch = fetch): Promise<{ W: Any; ver: string }> {
  const idx = await fetcher(SITE + "/me/index.html", { cache: "no-store" }).then((r) => r.text()).catch(() => "");
  const ver = (/note-stats\.js\?v=([0-9a-z]+)/.exec(idx) || [])[1] || String(Date.now());
  const noop = () => {};
  const W: Any = globalThis;
  const ls = { getItem: () => null, setItem: noop, removeItem: noop };
  W.window = W;
  if (!W.document) W.document = { querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, getElementById: () => null, createElement: () => ({ style: {} }) };
  const loc = { href: SITE, hash: "", search: "" };
  for (const f of FILES) {
    const src = await fetcher(`${SITE}/assets/${f}.js?v=${ver}`, { cache: "no-store" }).then((r) => (r.ok ? r.text() : Promise.reject(new Error("asset " + f + " " + r.status))));
    new Function("window", "document", "localStorage", "navigator", "location", "self", src)(W, W.document, ls, W.navigator || {}, loc, W);
  }
  if (!W.NoteCheck || !W.NoteStats || !W.HwCard || !W.OnlineRun) throw new Error("checker");
  return { W, ver };
}

export async function runNight(started = Date.now(), fetcher: typeof fetch = fetch, call = rpc): Promise<Any> {
  let W: Any, ver = "";
  try { ({ W, ver } = await loadChecker(fetcher)); }
  catch (e) {
    await call("note_check_save", { p_trig: "night", p_sum: { n: 0, counts: {}, ms: Date.now() - started, ver, err: "load" }, p_rows: [], p_streaks: [] }).catch(() => 0);
    return { ok: false, reason: "load", message: String((e as Error)?.message || e).slice(0, 80) };
  }
  const NC = W.NoteCheck, today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  let acc: Any = { n: 0, counts: {}, rows: [], streaks: [] }, after: string | null = null, left = false;
  for (let k = 0; k < 500; k++) {
    if (Date.now() - started > BUDGET_MS) { left = true; break; }
    const list: Any[] = (await call("note_check_targets", { p_after: after, p_limit: PAGE })) || [];
    if (!Array.isArray(list) || !list.length) break;
    acc = NC.merge(acc, NC.run(list, today));
    after = String(list[list.length - 1].id);
    if (list.length < PAGE) break;
  }
  const sum = { n: acc.n, counts: acc.counts, ms: Date.now() - started, ver, ...(left ? { err: "time" } : {}) };
  const s = await call("note_check_save", { p_trig: "night", p_sum: sum, p_rows: acc.rows, p_streaks: acc.streaks });
  return { ok: true, n: acc.n, warn: acc.rows.length, counts: acc.counts, ms: sum.ms, left, run: s?.run ?? null };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, 405);
  try {
    if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ ok: false, reason: "config" });
    const cronKey = req.headers.get("x-cron-key") ?? "";
    let okKey = false;
    try { okKey = !!cronKey && (await rpc("note_cron_ok", { p_key: cronKey })) === true; } catch { okKey = false; }
    if (!okKey) return json({ ok: false, reason: "auth" }, 403);
    const r = await runNight();
    console.log("note-check", JSON.stringify({ n: r.n, warn: r.warn, ms: r.ms, left: r.left, reason: r.reason }));   // 숫자만
    return json(r);
  } catch (e) {
    console.error("note-check error", String((e as Error).message || e).slice(0, 200));
    return json({ ok: false, reason: "error" }, 200);
  }
});
