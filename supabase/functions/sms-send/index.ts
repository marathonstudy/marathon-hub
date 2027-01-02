// ============================================================
//  sms-send — 사이트에서 문자 보내기 (SMS · LMS · 솔라피)
//
//  코치룸 「문자 보내기」 창 · [설정]의 문자 칸이 부른다. 로그인한 직원만 (조교 · 선생님 같다).
//    action "status" — 키 세 개가 들어갔는지(있음/없음)와 발신번호(숫자만 · 문자 창 「보내는 번호: 02-…」 · 20261031e)를 돌려준다.
//                      API 키 · 시크릿 값은 절대 돌려주지 않는다.
//    action "send"   — { items: [{ student_id, to: "parent1" | "parent2" | "student" }], body, ad, lessons, siblings, markWeek,
//                        label(묶음 이름 · 보낸 기록), purpose(app 앱 안내 · entry 입구 안내 · welcome 웰컴 안내 …),
//                        vars({ 학생 id: { code: 입장코드, first: 첫수업일 } }) }   (label · purpose · vars 는 migration-040 · first 는 052)
//                      화면은 학생 id 와 보낼 곳만 보낸다. 번호 · 링크 코드는 부른 직원의 로그인으로 DB 함수 sms_prepare 가 찾는다
//                      (같은 번호는 한 번만 · 한 번 · 하루 상한 · 광고 문구). 보낸 결과는 sms_record 로 기록(번호는 뒤 4자리만).
//    action "test"   — 같은 내용을 첫 사람 것으로 바꿔, 설정에 넣은 내 시험 번호에 한 건만. 맨 앞 「[테스트] 」 (사본 「[사본] 」과 구분 · 20261106g)
//  20261226e(migration-225) — 보내는 번호 고르기: body.from(숫자) — app_settings 'sms_senders' 목록(원장만 더하기 · 지우기) 또는 SOLAPI_SENDER 에 있을 때만 · 없으면 목록의 기본 → SOLAPI_SENDER
//    시험 발송(action "test")도 고른 번호로 · 솔라피가 미등록 번호로 거절하면 쉬운 말 + 솔라피 원문
//    밤 9시 ~ 아침 8시(한국) — 광고 문자는 막음(법) · 일반 문자는 화면에서 「그래도 보내기」를 눌러 body.nightOk = true 일 때만(실제 발송 · 우수자 축하 문자는 그 규칙 그대로)
//  20261218j — purpose "king"(코치룸 「이번 주 우수자 보고서」 [축하 문자 보내기] · body.kings = king_weeks id) — king_sms_check(승인 · 학생 본인 · 시험 먼저 · 밤 막음) 뒤 온라인 반에도
//  20261114j — purpose "finish"(코치룸 완주증 [완주증 보내기])는 발송이 꺼진 온라인 반 학생에게도 보낸다 · 다른 발송은 그대로 막음
//  사본 — 보낸 뒤 msg_copy_note 로 첫 사람 글을 맡긴다. 보내는 일은 note-remind 가 매분 한 곳에서 (migration-064 · 원래 발송과 따로)
//  솔라피는 「접수」 결과만 바로 알려 준다 (실제 도착 여부는 솔라피 콘솔의 발송 내역에서 본다).
//
//  키 — Supabase 대시보드 → Edge Functions → Secrets 에만 넣는다 (알림톡과 같은 값). 이 파일 · 저장소 · 화면에는 어떤 키도 없다.
//    SOLAPI_API_KEY · SOLAPI_API_SECRET · SOLAPI_SENDER(등록된 발신번호)
//    service_role 키는 쓰지 않는다.
//
//  배포: 대시보드 → Edge Functions → Deploy a new function → Via Editor → 이름 sms-send → 이 파일 전체 → Deploy
//        → Verify JWT 끄기 (로그인 확인은 이 함수가 DB 에 직접 한다 — README 참고)
// ============================================================

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const SITE = "https://marathonstudy.github.io/marathon-hub";          // #{링크} 앞부분 (assets/config.js 의 siteUrl 과 같다)
const SOLAPI = "https://api.solapi.com/messages/v4/send-many/detail";
const KEYS = ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_SENDER"];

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
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// deno-lint-ignore no-explicit-any
type Any = any;

const URL_ = Deno.env.get("SUPABASE_URL") ?? "";
const env = (k: string) => (Deno.env.get(k) ?? "").trim();

/* 부른 사람의 로그인 토큰으로 DB 함수를 부른다 — is_staff() 가 그대로 적용된다 */
async function rpcAs(auth: string, apikey: string, name: string, args: Record<string, unknown>): Promise<Any> {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey, Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}

/* 솔라피 인증 — HMAC-SHA256(시크릿, 날짜 + salt) */
async function solapiAuth(key: string, secret: string): Promise<string> {
  const date = new Date().toISOString();
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, "0")).join("");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(date + salt)));
  const hex = Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `HMAC-SHA256 apiKey=${key}, date=${date}, salt=${salt}, signature=${hex}`;
}

const REASON: Record<string, string> = {
  nophone: "번호 없음",
  nolink: "링크 없음",
  nocode: "입장코드 없음",
  noentry: "반 입장 링크 없음",          /* 269 — {입장링크} 인데 그 반 입장 링크가 비어 있음 */
  sibling: "같은 번호(형제) — 한 번만",
  toolong: "너무 김",
};

async function handle(req: Request, cors: Record<string, string>) {
  const auth = req.headers.get("authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!/^Bearer\s+\S+/.test(auth) || !apikey) return json({ ok: false, reason: "login", message: "코치룸에 다시 로그인해 주세요." }, cors, 401);
  const body: Any = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  /* 직원 확인 (설정 읽기로) */
  let cfg: Any;
  try {
    cfg = await rpcAs(auth, apikey, "sms_settings_get", {});
  } catch (e) {
    const m = String((e as Error).message || e);
    if (/Could not find the function|schema cache/i.test(m)) return json({ ok: false, reason: "nosql", message: "migration-023 SQL 을 먼저 실행해 주세요." }, cors, 200);
    return json({ ok: false, reason: "auth", message: m }, cors, 403);
  }

  const have: Record<string, boolean> = {};
  KEYS.forEach((k) => { have[k] = !!env(k); });
  /* 발신번호는 숫자만 (받는 사람이 보는 번호라 비밀이 아니다 · 로그인한 직원에게만) */
  if (action === "status") {
    const sd = await senders(auth, apikey);
    return json({ ok: true, keys: have, cfg, sender: env("SOLAPI_SENDER").replace(/\D/g, ""), senders: sd.list, sendersOwner: sd.owner, sendersSql: sd.sql }, cors);
  }
  if (action !== "send" && action !== "test") return json({ ok: false, reason: "input", message: "알 수 없는 요청입니다." }, cors, 400);

  const items = (Array.isArray(body.items) ? body.items : [])
    .map((x: Any) => ({ student_id: String(x?.student_id ?? ""), to: String(x?.to ?? "") }))
    .filter((x: Any) => /^[0-9a-f-]{36}$/i.test(x.student_id) && ["parent1", "parent2", "student"].includes(x.to));
  const text = String(body.body ?? "");
  if (!items.length) return json({ ok: false, reason: "input", message: "받는 사람을 골라 주세요." }, cors, 400);
  if (items.length > 3000) return json({ ok: false, reason: "max", message: "받는 사람이 너무 많습니다." }, cors, 400);
  if (!text.trim()) return json({ ok: false, reason: "input", message: "내용을 적어 주세요." }, cors, 400);
  const lessons: Record<string, string> = {};
  if (body.lessons && typeof body.lessons === "object") {
    Object.keys(body.lessons).slice(0, 200).forEach((k) => { lessons[String(k).slice(0, 60)] = String(body.lessons[k] ?? "").slice(0, 30); });
  }
  const markWeek = /^\d{4}-\d{2}-\d{2}$/.test(String(body.markWeek ?? "")) ? String(body.markWeek) : null;
  /* 묶음 이름 · 목적 · 학생마다 입장코드 (migration-040) */
  const label = String(body.label ?? "").slice(0, 60);
  const purpose = String(body.purpose ?? "").replace(/[^a-z]/g, "").slice(0, 20);
  const vars: Record<string, { code?: string; first?: string }> = {};
  if (body.vars && typeof body.vars === "object") {
    Object.keys(body.vars).slice(0, 3000).forEach((k) => {
      if (!/^[0-9a-f-]{36}$/i.test(k)) return;
      const c = String(body.vars[k]?.code ?? "").trim();
      /* {첫수업일} — 「11월 1일(토)」 같은 짧은 글 (줄바꿈 · 제어 문자 없이 30자 · 052) */
      const first = String(body.vars[k]?.first ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 30);
      const v: { code?: string; first?: string } = {};
      if (/^[A-Za-z0-9가-힣_-]{2,30}$/.test(c)) v.code = c;
      if (first) v.first = first;
      if (v.code || v.first) vars[k] = v;
    });
  }
  const missing = KEYS.filter((k) => !have[k]);
  if (missing.length) {
    return json({ ok: false, reason: "nokeys", missing, message: "문자 키가 아직 다 들어가지 않았습니다 (" + missing.join(", ") + "). Supabase Secrets 에 넣어 주세요." }, cors, 200);
  }

  /* 20261226e — 밤 9시 ~ 아침 8시(한국): 광고는 막음 · 일반 안내 문자는 화면 확인(nightOk)이 있을 때만 · 시험 발송 · 우수자 축하 문자(따로 막음)는 그대로 */
  if (action === "send" && purpose !== "king" && nightKst(Date.now())) {
    if (body.ad) return json({ ok: false, reason: "night", message: "광고 문자는 밤 9시 ~ 아침 8시에 보낼 수 없습니다." }, cors, 200);
    if (body.nightOk !== true) return json({ ok: false, reason: "night_confirm", message: "지금은 밤 시간입니다(밤 9시 ~ 아침 8시). 화면에서 「그래도 보내기」를 눌러야 보낼 수 있어요." }, cors, 200);
  }
  /* 20261226e — 보내는 번호: 고른 번호가 목록(또는 SOLAPI_SENDER)에 있을 때만 */
  const sd = await senders(auth, apikey);
  const base = env("SOLAPI_SENDER").replace(/\D/g, "");
  const want = String(body.from ?? "").replace(/\D/g, "");
  const okNums = sd.list.map((x: Any) => String(x.num)).concat(base ? [base] : []);
  if (want && !okNums.includes(want)) return json({ ok: false, reason: "sender", message: "고른 보내는 번호가 목록에 없습니다. 「문자 발송」 → 연결 상태에서 보내는 번호를 확인해 주세요." }, cors, 200);
  const from = want || String((sd.list.find((x: Any) => x.def) || sd.list[0] || {}).num || "") || base;

  /* 20261218j(migration-173) — 이번 주 우수자 축하 문자(purpose "king") — 승인된 학생 · 학생 본인 번호만 · 실제 발송은 시험 발송 먼저(24시간 안) · 밤 9시 ~ 아침 8시 막음 */
  if (purpose === "king") {
    const kids = (Array.isArray(body.kings) ? body.kings : []).map((x: unknown) => Math.round(Number(x))).filter((x: number) => x > 0).slice(0, 20);
    if (!kids.length || items.some((x: Any) => x.to !== "student")) return json({ ok: false, reason: "input", message: "승인된 학생 본인에게만 보낼 수 있어요." }, cors, 400);
    let kc: Any = null;
    try { kc = await rpcAs(auth, apikey, "king_sms_check", { p_ids: kids, p_students: items.map((x: Any) => x.student_id), p_test: action === "test" }); } catch { kc = null; }
    if (!kc?.ok) {
      const KM: Record<string, string> = { night: "밤 9시 ~ 아침 8시에는 보내지 않아요.", test: "먼저 원장님 번호로 시험 발송을 해 주세요(24시간 안).",
        notpicked: "승인이 끝난 상만 보낼 수 있어요.", student: "승인된 학생에게만 보낼 수 있어요." };
      return json({ ok: false, reason: kc?.reason || "king", message: KM[kc?.reason] || "축하 문자를 보낼 수 없습니다(migration-173 확인)." }, cors, 200);
    }
  }

  /* 1) 보낼 줄 — 기록 줄을 먼저 만든다 */
  let prep: Any;
  const args: Record<string, unknown> = {
    p_items: items, p_body: text, p_ad: !!body.ad, p_lessons: lessons, p_siblings: !!body.siblings,
    p_test: action === "test", p_mark_week: action === "test" ? null : markWeek, p_site: SITE,
  };
  try {
    prep = await rpcAs(auth, apikey, "sms_prepare", { ...args, p_label: label, p_purpose: purpose, p_vars: vars });
  } catch (e) {
    const m = String((e as Error).message || e);
    const old = /Could not find the function|schema cache|function (public\.)?sms_prepare\(.*\) does not exist/i.test(m);
    /* migration-040 전 — 새 칸 없이 예전처럼 (입장코드 · 앱 설치 링크를 쓴 글은 보낼 수 없다) */
    if (old && /#\{입장코드\}|#\{앱 설치 링크\}/.test(text)) {
      return json({ ok: false, reason: "nosql", message: "입장코드 · 앱 설치 링크를 쓰려면 migration-040 SQL 을 먼저 실행해 주세요." }, cors, 200);
    }
    if (!old) return json({ ok: false, reason: "prepare", message: m }, cors, 200);
    try {
      prep = await rpcAs(auth, apikey, "sms_prepare", args);
    } catch (e2) {
      return json({ ok: false, reason: "prepare", message: String((e2 as Error).message || e2) }, cors, 200);
    }
  }
  const skipped = (prep?.skipped || []).map((s: Any) => ({ student_id: s.student_id, name: s.name, to: s.to, reason: s.reason, label: REASON[s.reason] || s.reason }));
  if (!prep?.ok) return json({ ok: false, reason: prep?.reason || "prepare", message: prep?.message || "보낼 수 없습니다.", skipped }, cors, 200);
  const all: Any[] = (prep.rows || []).map((r: Any) => {
    if (action !== "test") return r;
    const tx = "[테스트] " + String(r.text || "");
    return { ...r, text: tx, kind: bytes(tx) > 90 ? "LMS" : r.kind };
  });
  /* 바뀌지 않은 칸이 남은 줄은 보내지 않는다 (20261101m) */
  const blocked: Any[] = all.filter((r) => leftOf(r.text).length);
  /* 온라인 반 · 발송 꺼짐 (20261113b · migration-107) — 원장님이 켜기 전까지 보내지 않는다 · 107 전이면 함수가 없어 그대로 */
  const quiet: Any = await rpcAs(auth, apikey, "send_quiet", {}).catch(() => null);
  const qS = new Set<string>((quiet?.students || []).map(String)), qP = new Set<string>((quiet?.phones || []).map(String));
  /* 20261114j — 코치룸 완주증 화면 [완주증 보내기](purpose "finish")만 온라인 반에도 나간다(원장님이 확인 창에서 누름 · 자동 발송은 계속 꺼짐) */
  /* 20261218j — 이번 주 우수자 축하 문자(purpose "king" · 승인 · 시험 발송 먼저 · 밤 막음 확인 뒤)도 온라인 반 학생에게 나간다 */
  const isQuiet = (r: Any) => purpose !== "finish" && purpose !== "king" && (qS.has(String(r.student_id)) || qP.has(String(r.to).replace(/\D/g, "")));
  const quietRows: Any[] = all.filter((r) => !leftOf(r.text).length && isQuiet(r));
  const rows: Any[] = all.filter((r) => !leftOf(r.text).length && !isQuiet(r));

  /* 2) 솔라피 — 단문은 SMS, 90바이트를 넘으면 LMS */
  const messages = rows.map((r) => ({
    to: String(r.to),
    from,
    text: String(r.text || ""),
    type: r.kind === "LMS" ? "LMS" : "SMS",
    customFields: { log: String(r.log_id) },
  }));
  const results: Any[] = rows.map((r) => ({ log_id: r.log_id, student_id: r.student_id, to: r.target, name: r.name, ok: true, error: "", message_id: "" }));
  if (rows.length) try {
    const res = await fetch(SOLAPI, {
      method: "POST",
      headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({ messages, allowDuplicates: true, showMessageList: true }),
    });
    const out: Any = await res.json().catch(() => null);
    if (!res.ok) {
      const why = easySolapi(String((out && [out.errorCode, out.errorMessage || out.message].filter(Boolean).join(" ")) || `솔라피 오류 (${res.status})`), from);
      results.forEach((x) => { x.ok = false; x.error = String(why).slice(0, 200); });
    } else {
      const failed = new Map<string, string>();
      (out?.failedMessageList || []).forEach((f: Any) => {
        const id = f?.customFields?.log;
        if (id) failed.set(String(id), easySolapi(`${f.statusCode || ""} ${f.statusMessage || ""}`.trim() || "접수 실패", from));
      });
      const ids = new Map<string, string>();
      (out?.messageList || []).forEach((m: Any) => { if (m?.customFields?.log) ids.set(String(m.customFields.log), String(m.messageId || "")); });
      results.forEach((x) => {
        if (failed.has(String(x.log_id))) { x.ok = false; x.error = failed.get(String(x.log_id)); }
        x.message_id = ids.get(String(x.log_id)) || "";
      });
    }
  } catch {
    results.forEach((x) => { x.ok = false; x.error = "솔라피에 연결하지 못했습니다."; });
  }

  blocked.forEach((r) => results.push({ log_id: r.log_id, student_id: r.student_id, to: r.target, name: r.name, ok: false, error: leftMsg(leftOf(r.text)), message_id: "" }));
  quietRows.forEach((r) => results.push({ log_id: r.log_id, student_id: r.student_id, to: r.target, name: r.name, ok: false, error: "온라인 반 · 발송 꺼짐", message_id: "" }));

  /* 3) 기록 (번호는 기록에 뒤 4자리만 — DB 가 처음부터 뒤 4자리만 받았다) */
  await rpcAs(auth, apikey, "sms_record", { p_results: results.map(({ log_id, ok, error, message_id }) => ({ log_id, ok, error, message_id })) }).catch(() => {});
  /* 사본 — 글만 맡긴다 (실패해도 원래 발송과 상관없다) */
  if (action !== "test") await rpcAs(auth, apikey, "msg_copy_note", { p_rows: all.map((r) => ({ log_id: r.log_id, text: r.text, name: r.name })) }).catch(() => {});
  const sent = results.filter((x) => x.ok).length;
  return json({
    ok: true, test: action === "test", fromTail: from.slice(-4), sent, failed: results.length - sent, skipped,
    lms: rows.filter((r) => r.kind === "LMS").length, blocked: blocked.length, quiet: quietRows.length,
    results: results.map((x) => ({ student_id: x.student_id, to: x.to, name: x.name, ok: x.ok, error: x.error })),
  }, cors);
}

/* 20261226e — 보내는 번호 목록(migration-225 · 없으면 빈 목록 → SOLAPI_SENDER 하나) */
async function senders(auth: string, apikey: string): Promise<{ list: Any[]; owner: boolean; sql: boolean }> {
  try {
    const r: Any = await rpcAs(auth, apikey, "sms_senders_get", {});
    return { list: Array.isArray(r?.list) ? r.list : [], owner: !!r?.owner, sql: true };
  } catch { return { list: [], owner: false, sql: false }; }
}
/* 밤 9시 ~ 아침 8시(한국 시간) */
export function nightKst(ms: number): boolean { const h = new Date(ms + 9 * 3600e3).getUTCHours(); return h >= 21 || h < 8; }
/* 솔라피 거절 — 미등록 발신번호면 쉬운 말 + 원문(번호는 뒤 4자리만) */
export function easySolapi(raw: string, from: string): string {
  const r = String(raw || "").replace(/\s+/g, " ").trim();
  if (/1062|발신\s*번호|sender|from|NotRegistered|unregistered|미등록|등록되지/i.test(r)) {
    return ("보내는 번호(…" + String(from || "").slice(-4) + ")가 솔라피에 등록된 발신번호가 아니라고 솔라피가 거절했어요. 솔라피 → 발신번호 관리에서 확인해 주세요. (솔라피: " + r + ")").slice(0, 200);
  }
  return r.slice(0, 200);
}

/* 문자 바이트 — 한글 등은 2, 영문 · 숫자는 1 */
function bytes(t: string): number {
  let n = 0;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); n += (c > 0 && c < 128) ? 1 : 2; }
  return n;
}

/* 바뀌지 않은 칸 — 보내기 직전 글에 {밀린날짜} · #{링크} 같은 칸이 남아 있으면 그 사람에게는 보내지 않는다 (20261101m)
   「바뀌지 않은 칸이 있어 보내지 않음: {밀린날짜}」로 실패 기록 */
const LEFT_RE = /#?\{[^{}\r\n]{1,20}\}/g;
export function leftOf(text: string): string[] {
  const out: string[] = [];
  (String(text || "").match(LEFT_RE) || []).forEach((m) => { if (!out.includes(m)) out.push(m); });
  return out;
}
export const leftMsg = (left: string[]) => "바뀌지 않은 칸이 있어 보내지 않음: " + left.join(" ");

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, cors, 405);
  try {
    return await handle(req, cors);
  } catch (e) {
    return json({ ok: false, reason: "error", message: "문자 처리 중 오류가 났습니다 — " + String((e as Error).message || e).slice(0, 160) }, cors, 200);
  }
});
