// achieve — 러닝노트 달성 목표 계산 (20261225d · migration-213 · 20261225e · migration-214)
//    예약(pg_cron 「achieve」 · 10초마다 — SQL 이 10분 중 8분째에만 부름 · 동기화 0 · 2 · 3분 · pdf-cover 1 · 4분과 안 겹침)이 계산 대기(ach_due)가 있을 때만 부름
//    한 요청 안에서 학생 몇 명씩 여러 번(ach_take → 계산 → ach_save) — 잰 계산 시간(받은 기록 풀기 + 계산 + 보낼 것 만들기) 1초 · 걸린 시간 7초 안
//      넘으면 남은 학생은 다음 요청(10초 뒤) · 한 요청이 다음 요청과 겹치지 않음(546 막기)
//    앱 기록 · 옛 기록 · 조교가 고친 칸을 화면과 같은 JS(vendor/ = assets 의 app-week · ability · note-stats 그대로)로 셈
//    214 — 모든 목표가 같은 기간(설정 표 rules.from · 처음 2026-01-01 = 옛 기록 받는 첫날)과 같은 기록
//      과제 제출 · 100점은 제출 시각(한국)이 기간 안인 과제 · 정시 연속 · 주말 복습은 날짜 칸이 기간 안인 날
//      날짜 칸은 기존 「연속 제출」(NoteStats.streakAll · _note_streak)과 똑같이 고름 — 옛 기록 다음 지금 기록 · 같은 날은 한 칸(뒤의 것)
//        · 토 · 일 · 면제 · 집계 중(wait)은 건너뜀(낸 날로 안 셈) · 오늘 아직은 건너뜀 · 정시만 이어짐(늦게 내면 끊김)
//    학생 정보 · 이름은 남기지 않음
//    vendor/ 는 assets 의 같은 이름 파일 복사본 — assets 를 고치면 복사하고 이 함수를 다시 배포(시험 e2e237 이 같은지 확인)
// deno-lint-ignore-file no-explicit-any
import "./vendor/shim.js";
import "./vendor/app-cls.js";
import "./vendor/app-week.js";
import "./vendor/ability.js";
import "./vendor/note-stats.js";
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const admin = (h: Record<string, string> = {}) => ({ apikey: env("SUPABASE_SERVICE_ROLE_KEY"), Authorization: "Bearer " + env("SUPABASE_SERVICE_ROLE_KEY"), ...h });
export const CFG = { CPU_MS: 1000, WALL_MS: 7000, N_MAX: 60, BATCH: 10, FIRST: 4, FROM: "2026-01-01" };
const W: Any = globalThis as Any;

/* 받은 글을 푸는 시간도 계산 시간으로 셈(큰 앱 기록) */
async function rpc(name: string, args: Record<string, unknown>, cpu?: { ms: number }): Promise<Any> {
  const t0 = performance.now(), payload = JSON.stringify(args);
  if (cpu) cpu.ms += performance.now() - t0;
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, { method: "POST", headers: admin({ "Content-Type": "application/json" }), body: payload });
  const text = await r.text().catch(() => "");
  const t1 = performance.now();
  let body: Any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  if (cpu) cpu.ms += performance.now() - t1;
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
/* 기간 시작 — 설정 표 rules.from(없으면 2026-01-01) */
export const fromOf = (rules: Any) => (rules && valid(rules.from) ? String(rules.from) : CFG.FROM);

/* 날짜 칸 — 기존 「연속 제출」(NoteStats.streakAll)과 같은 고르기: 옛 기록 다음 지금 기록 · 같은 날은 한 칸(뒤의 것) */
export function dayCells(base: Any, rest: (src: Any, c: Any) => boolean = () => false): { date: string; st: string }[] {
  const by: Record<string, string> = {}, o = base && base.old && typeof base.old === "object" ? base.old : {};
  const put = (src: Any) => (c: Any) => { if (c && typeof c === "object" && valid(c.date) && !rest(src, c)) by[c.date] = String(c.status || ""); };   /* 쉬는 날(평일 수업 현강 반) 빼고 · 20261229e */
  (Array.isArray(o.calendar) ? o.calendar : []).forEach(put(o));
  (Array.isArray(base && base.calendar) ? base.calendar : []).forEach(put(base));
  return Object.keys(by).sort().map((d) => ({ date: d, st: by[d] }));
}

/* 한 학생 — 화면과 같은 데이터 모양(hub.js appData: data + old · AppWeek.withFix) */
export function metricsOf(row: Any, rules: Any, today: string) {
  const A = W.Ability, N = W.NoteStats, AW = W.AppWeek;
  const v: Record<string, number> = {}, hits: Record<string, string> = {};
  let base: Any = row && row.data && typeof row.data === "object" ? row.data : null;
  if (!base) return { v, hits };
  if (W.AppCls) base = W.AppCls.view(base, row.onl === true);             /* 앱 반이 둘 이상이면 셈 반(특강 아닌 반) 기록만 — 화면과 같은 AppCls (20261229h) · 온라인 반 학생은 그대로(ach_take onl · migration-256 · 20261229i) */
  if (row.old && typeof row.old === "object" && Array.isArray(row.old.history)) base = Object.assign({}, base, { old: row.old });
  base = AW && AW.withFix ? AW.withFix(base, row.fix && typeof row.fix === "object" ? row.fix : {}) : base;
  /* 그 학생 현강 반 수업 요일(ach_take dow · migration-253 _hy_rest_dow) — 평일이면 AppWeek 규칙(화면과 같은 조건) · 그 밖은 예전 그대로 (20261229e) */
  const rd = Number(row && row.dow), rule = rd >= 1 && rd <= 5 ? { dow: rd } : null;
  if (rule && AW && AW.bind) base = AW.bind(Object.assign({}, base), rule);
  const isWd = (d: string) => rule ? AW.under(base, () => !AW.isWeekend(d)) : weekday(d);
  const restOf = (src: Any, c: Any) => !!rule && AW.under(base, () => AW.restDay(src, c));
  const from = fromOf(rules), inP = (d: string) => valid(d) && d >= from && d <= today;
  const all: Any = A.withOld(base);
  /* 같은 과제 기록(Ability.withOld — 옛 기록 · 지금 기록 · 같은 과제는 하나) 중 제출 시각이 기간 안인 것 */
  const hist: Any[] = ((all && (all.history || all.recent)) || []).filter((h: Any) => h && h.submittedAt && inP(kst(h.submittedAt)));
  /* 과제 제출 — 1일 1지문만(주말 어휘 제출 뺌 · AppCls.hw · 현강 · 온라인 모두 · 문법 특강은 view 에서 이미 빠짐 · 20261229j) · 기간 안만
     주말 = 정시 연속과 같은 판정(isWd · 평일 수업 현강 반은 수업 전날만) · 이미 받은 달성(ach_done)은 그대로 — 앞으로의 셈만 */
  const hwAll: Any = W.AppCls && W.AppCls.hw ? A.withOld(W.AppCls.hw(base, (d: string) => !isWd(d))) : all;
  const subs: Any[] = ((hwAll && (hwAll.history || hwAll.recent)) || []).filter((h: Any) => h && h.submittedAt && inP(kst(h.submittedAt)));
  v.sub = subs.length;
  nth("sub", subs.map((h) => kst(h.submittedAt)).sort(), levels(rules, "sub"), hits);
  /* 정시 연속 — 날짜 칸(dayCells = 연속 제출과 같은 날) · 기간 안 · 토 · 일 · 면제 · 집계 중 건너뜀 · 정시만 · 오늘 아직(안 냄)은 건너뜀 */
  const lvO = levels(rules, "ontime");
  const cal = dayCells(base, restOf).filter((c) => inP(c.date));
  let run = 0, best = 0;
  for (const c of cal) {
    if (!isWd(c.date) || c.st === "exempt" || c.st === "wait") continue;
    if (c.st === "onTime") {
      run++; if (run > best) best = run;
      for (const n of lvO) if (run === n && !hits["ontime_" + n]) hits["ontime_" + n] = c.date;
    } else if (c.date === today && c.st !== "late") continue;
    else run = 0;
  }
  v.ontime_best = best; v.ontime_cur = run;
  /* 오답정리 · 지문 장악 100점 */
  for (const [cat, f] of [["wa100", "wa"], ["tc100", "tc"]] as const) {
    const ds = hist.filter((h) => Number(h[f]) === 100).map((h) => kst(h.submittedAt)).sort();
    v[cat] = ds.length; nth(cat, ds, levels(rules, cat), hits);
  }
  /* 한 달 정답률 — 끝난 달만 · 기간 안의 달 · NoteStats.rateIn(화면 정답률) · 그 달 문항 수가 min_q 이상 */
  const minQ = Math.max(0, Number(rules && rules.rate && rules.rate.min_q) || 0), its: Any[] = A.items(base) || [], q: Record<string, number> = {};
  for (const it of its) if (it && valid(it.date)) q[it.date.slice(0, 7)] = (q[it.date.slice(0, 7)] || 0) + (Number(it.n) || 0);
  const months = Object.keys(q).filter((ym) => ym >= from.slice(0, 7) && ym < today.slice(0, 7) && q[ym] >= minQ).sort();
  let rb = 0, rn = 0;
  for (const ym of months) {
    const r = N.rateIn(base, ym + "-01", lastDay(ym));
    if (r == null || !Number.isFinite(Number(r))) continue;
    rn++; if (Number(r) > rb) rb = Number(r);
    for (const n of levels(rules, "rate")) if (Number(r) >= n && !hits["rate_" + n]) hits["rate_" + n] = lastDay(ym);
  }
  v.rate_best = rb; v.rate_months = rn;
  /* 주말 복습 제출 — 토 · 일 칸(같은 날은 한 칸) 정시 · 늦게 */
  const wk = cal.filter((c) => !isWd(c.date) && (c.st === "onTime" || c.st === "late")).map((c) => c.date);   /* 평일 수업 현강 반은 수업 전날(일요일)만 주말 */
  v.wkend = wk.length; nth("wkend", wk, levels(rules, "wkend"), hits);
  return { v, hits };
}

/* 한 요청 — 학생 몇 명씩 여러 번 · 잰 계산 시간 CPU_MS · 걸린 시간 WALL_MS 안 · 최대 n 명 */
export async function runRound(n: number) {
  const want = Math.max(1, Math.min(Math.round(Number(n) || 8), CFG.N_MAX));
  const t0 = Date.now(), cpu = { ms: 0 };
  let done = 0, fresh = 0, rounds = 0, per = 0, k = Math.min(CFG.FIRST, want), more = true;
  while (more && done < want && cpu.ms < CFG.CPU_MS && Date.now() - t0 < CFG.WALL_MS) {
    const got: Any = await rpc("ach_take", { p_limit: k }, cpu);
    const rows: Any[] = got && Array.isArray(got.rows) ? got.rows : [];
    if (!rows.length) break;
    rounds++;
    const today = valid(got.today) ? got.today : kst(new Date().toISOString()), rules = got.rules || {};
    const out: Any[] = [], tc = performance.now();
    for (const row of rows) {
      try { const r = metricsOf(row, rules, today); out.push({ sid: row.sid, v: r.v, hits: r.hits }); }
      catch (e) { out.push({ sid: row.sid, err: String((e as Error)?.message || e).slice(0, 100) }); }
    }
    cpu.ms += performance.now() - tc;
    fresh += Number(await rpc("ach_save", { p_rows: out }, cpu)) || 0;
    done += rows.length;
    more = rows.length >= k;                                                   /* 덜 왔으면 대기 줄이 빔 */
    per = cpu.ms / done;                                                       /* 학생 한 명 평균 계산 시간 → 다음 묶음 크기 */
    k = Math.max(1, Math.min(CFG.BATCH, want - done, Math.floor((CFG.CPU_MS - cpu.ms) / Math.max(per, 1))));
  }
  if (!rounds) return { ok: true, none: true };
  return { ok: true, n: done, rounds, fresh, cpu: Math.round(cpu.ms), per: Math.round(per), ms: Date.now() - t0 };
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
