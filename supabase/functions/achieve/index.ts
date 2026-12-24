// achieve — 러닝노트 달성 목표 계산 (20261225d · migration-213)
//    예약(pg_cron 「achieve」 · 10분마다 8분째 — 동기화 0 · 2 · 3분 · pdf-cover 1 · 4분과 안 겹침)이 계산 대기(ach_due)가 있을 때만 부름
//    학생 몇 명씩(ach_take) — 앱 기록 · 옛 기록 · 조교가 고친 칸을 화면과 같은 JS(vendor/ = assets 의 app-week · ability · note-stats 그대로)로 셈
//      과제 제출 수(Ability.submitted) · 정시 연속(주말 · 과제 없던 날 · 면제는 건너뜀 · 정시만 · 오늘 아직은 건너뜀)
//      오답정리 · 지문 장악 100점 횟수 · 한 달 정답률(NoteStats.rateIn · 끝난 달 · 문항 min_q 이상) · 주말 복습 제출(토 · 일 칸 정시 · 늦게)
//      목표마다 처음 넘은 날(hits) → ach_save(월간 배지 · 우수자는 SQL 의 기존 계산이 더함 · 달성 저장 · 한 번 달성한 것은 유지)
//    계산 시간은 재서 1초 안에서만(넘으면 남은 학생은 다음 회차) · 학생 정보 · 이름은 남기지 않음
//    vendor/ 는 assets 의 같은 이름 파일 복사본 — assets 를 고치면 복사하고 이 함수를 다시 배포(시험 e2e237 이 같은지 확인)
// deno-lint-ignore-file no-explicit-any
import "./vendor/shim.js";
import "./vendor/app-week.js";
import "./vendor/ability.js";
import "./vendor/note-stats.js";
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const admin = (h: Record<string, string> = {}) => ({ apikey: env("SUPABASE_SERVICE_ROLE_KEY"), Authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"), ...h });
export const CFG = { CPU_MS: 1000, N_MAX: 30 };
const W: Any = globalThis as Any;

async function rpc(name: string, args: Record<string, unknown>): Promise<Any> {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, { method: "POST", headers: admin({ "Content-Type": "application/json" }), body: JSON.stringify(args) });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}
const valid = (s: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const kst = (v: unknown) => { const t = Date.parse(String(v || "")); return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : ""; };
const weekday = (d: string) => { const w = new Date(d + "T00:00:00Z").getUTCDay(); return w !== 0 && w !== 6; };
const lastDay = (ym: string) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
function levels(rules: Any, cat: string): number[] {
  const l = rules && rules[cat] && Array.isArray(rules[cat].levels) ? rules[cat].levels : [];
  return l.map((x: unknown) => Math.round(Number(x))).filter((x: number) => x > 0).sort((a: number, b: number) => a - b);
}
/* 날짜 목록(오름차순)에서 n 번째 날 */
function nth(cat: string, days: string[], lv: number[], hits: Record<string, string>) {
  for (const n of lv) if (days.length >= n) hits[cat + "_" + n] = days[n - 1];
}

/* 한 학생 — 화면과 같은 데이터 모양(hub.js appData: data + old · AppWeek.withFix) */
export function metricsOf(row: Any, rules: Any, today: string) {
  const A = W.Ability, N = W.NoteStats, AW = W.AppWeek;
  const v: Record<string, number> = {}, hits: Record<string, string> = {};
  let base: Any = row && row.data && typeof row.data === "object" ? row.data : null;
  if (!base) return { v, hits };
  if (row.old && typeof row.old === "object" && Array.isArray(row.old.history)) base = Object.assign({}, base, { old: row.old });
  base = AW && AW.withFix ? AW.withFix(base, row.fix && typeof row.fix === "object" ? row.fix : {}) : base;
  const all: Any = A.withOld(base);
  const hist: Any[] = ((all && (all.history || all.recent)) || []).filter((h: Any) => h && h.submittedAt);
  /* 과제 제출 — Ability.submitted(화면 「누적 제출」) · 날짜는 제출 시각(한국) */
  v.sub = A.submitted(base);
  nth("sub", hist.map((h) => kst(h.submittedAt)).filter((d) => valid(d) && d <= today).sort(), levels(rules, "sub"), hits);
  /* 정시 연속 — 달력(옛 기록 + 지금 · 같은 날은 지금 것) · 주말 · 면제 건너뜀 · 정시만 이어짐 · 오늘 아직(안 냄)은 건너뜀 */
  const lvO = levels(rules, "ontime");
  const cal: Any[] = ((all && all.calendar) || []).filter((c: Any) => c && valid(c.date) && c.date <= today).slice().sort((a: Any, b: Any) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let run = 0, best = 0;
  for (const c of cal) {
    if (!weekday(c.date) || c.status === "exempt") continue;
    if (c.status === "onTime") {
      run++; if (run > best) best = run;
      for (const n of lvO) if (run === n && !hits["ontime_" + n]) hits["ontime_" + n] = c.date;
    } else if (c.date === today && c.status !== "late") continue;
    else run = 0;
  }
  v.ontime_best = best; v.ontime_cur = run;
  /* 오답정리 · 지문 장악 100점 */
  for (const [cat, f] of [["wa100", "wa"], ["tc100", "tc"]] as const) {
    const ds = hist.filter((h) => Number(h[f]) === 100).map((h) => kst(h.submittedAt)).filter((d) => valid(d) && d <= today).sort();
    v[cat] = ds.length; nth(cat, ds, levels(rules, cat), hits);
  }
  /* 한 달 정답률 — 끝난 달만 · NoteStats.rateIn(화면 정답률) · 그 달 문항 수가 min_q 이상 */
  const minQ = Math.max(0, Number(rules && rules.rate && rules.rate.min_q) || 0), its: Any[] = A.items(base) || [], q: Record<string, number> = {};
  for (const it of its) if (it && valid(it.date)) q[it.date.slice(0, 7)] = (q[it.date.slice(0, 7)] || 0) + (Number(it.n) || 0);
  const months = Object.keys(q).filter((ym) => ym < today.slice(0, 7) && q[ym] >= minQ).sort();
  let rb = 0, rn = 0;
  for (const ym of months) {
    const r = N.rateIn(base, ym + "-01", lastDay(ym));
    if (r == null || !Number.isFinite(Number(r))) continue;
    rn++; if (Number(r) > rb) rb = Number(r);
    for (const n of levels(rules, "rate")) if (Number(r) >= n && !hits["rate_" + n]) hits["rate_" + n] = lastDay(ym);
  }
  v.rate_best = rb; v.rate_months = rn;
  /* 주말 복습 제출 — 토 · 일 칸 정시 · 늦게 */
  const wk = cal.filter((c) => !weekday(c.date) && (c.status === "onTime" || c.status === "late")).map((c) => c.date);
  v.wkend = wk.length; nth("wkend", wk, levels(rules, "wkend"), hits);
  return { v, hits };
}

export async function runRound(n: number) {
  const want = Math.max(1, Math.min(Math.round(Number(n) || 8), CFG.N_MAX));
  const got: Any = await rpc("ach_take", { p_limit: want });
  const rows: Any[] = got && Array.isArray(got.rows) ? got.rows : [];
  if (!rows.length) return { ok: true, none: true };
  const today = valid(got.today) ? got.today : kst(new Date().toISOString()), rules = got.rules || {};
  const out: Any[] = [];
  let used = 0, later = 0;
  for (const row of rows) {
    if (used >= CFG.CPU_MS) { later++; continue; }                         /* 남은 학생은 10분 뒤(가져감 표시가 풀리면) */
    const t = performance.now();
    try { const r = metricsOf(row, rules, today); out.push({ sid: row.sid, v: r.v, hits: r.hits }); }
    catch (e) { out.push({ sid: row.sid, err: String((e as Error)?.message || e).slice(0, 100) }); }
    used += performance.now() - t;
  }
  const saved = out.length ? Number(await rpc("ach_save", { p_rows: out })) || 0 : 0;
  return { ok: true, n: out.length, later, fresh: saved, cpu: Math.round(used) };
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
    return new Response(JSON.stringify(await runRound(Number(body && body.n) || 8)), { headers: H });
  } catch (e) {
    console.error("achieve error", String((e as Error).message || e).slice(0, 200));
    return new Response(JSON.stringify({ ok: false, reason: "error" }), { headers: H });
  }
});
