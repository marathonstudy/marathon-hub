// ============================================================
//  king-send — 이번 주 우수자 축하 문자(MMS) · 기프티콘 자동 발송 (20261219e · migration-178)
//    예약(pg_cron 「king-send」 · 월요일 11:00 ~ 14:50 KST 10분마다 · 헤더 x-cron-key)만 받는다 · 코치룸 · 학생 화면에서는 부르지 않음
//    11시대  — 원장 시험 번호로 반마다 1통 「[테스트]」(그 반 첫 수상자 문구 · 카드 첨부)
//    12시부터 — [보류]가 없고 시험이 나간 반의 승인된 수상자 전원(승인 안 된 줄 · 「이번 주 없음」 줄은 계획에 없음)
//      축하 문자 = 학생 · 학부모(번호 있는 쪽 · 같은 번호는 한 번) · 개인 카드 JPG 첨부(MMS) · 고화질 카드 링크(14일 서명 URL)
//      기프티콘 = 기프티쇼 비즈 오픈API · 학생 번호로만 1장 · 실패하면 원장 번호로 알림 1통 · 잔액 부족이면 그 주 전체 멈춤
//    줄 · 받는 사람마다 먼저 「보내는 중」으로 잡고 보냄(king_send_claim) → 같은 줄은 두 번 안 나감 · 번호는 기록하지 않음(뒤 4자리만)
//    스위치(코치룸 원장 설정): 「축하 문자 자동」 · 「기프티콘 자동」 둘 다 기본 꺼짐 → 꺼져 있고 관리자 번호도 없으면 아무것도 안 함
//    20261222d(migration-189) — 12시 단계 끝에 관리자 번호마다 「이번 주 우수자 목록」 1통(LMS · 학생 번호 · 기프티콘 결과 · 보류 반)
//      축하 문자 자동이 꺼져 있어도 승인된 수상자가 있으면 보냄 · 번호마다 그 주 한 번(king_send_claim_to) · 기록은 뒤 4자리만
//  비밀값(Supabase Secrets · 이름만 · 값은 원장님이 넣음)
//    SOLAPI_API_KEY · SOLAPI_API_SECRET · SOLAPI_SENDER — 문자(이미 있음)
//    GIFTISHOW_AUTH_CODE · GIFTISHOW_AUTH_TOKEN · GIFTISHOW_USER_ID — 기프티콘(없으면 기프티콘 단계는 건너뛰고 「기프티콘 미설정」)
//  배포: npx supabase functions deploy king-send --no-verify-jwt   (예약 키로만 받음 · 로그인 토큰 없음)
// ============================================================

const SOLAPI_SEND = "https://api.solapi.com/messages/v4/send-many/detail";
const SOLAPI_FILE = "https://api.solapi.com/storage/v1/files";
const GIFT_URL = "https://bizapi.giftishow.com/bizApi/send";
const CARD_BUCKET = "king-cards", LINK_SEC = 14 * 86400, MMS_MAX = 200_000;
const AWARD: Record<string, string> = { wrong: "오답정리왕", text: "지문장악왕" };
/* 20261219i — 발표 글 · 카드와 같은 기준 문장 · 선정 과정 말은 넣지 않음 */
export const STD: Record<string, string> = {
  wrong: "오답정리왕의 기준은 「나의 생각」과 「해설지의 생각」을 나란히 비교해, 다음에 어떻게 읽고 판단할지 기준을 세우는 것입니다.",
  text: "지문장악왕의 기준은 문단(장면)마다 핵심을 잡아, 지문이 어떤 구조로 전개됐는지 한눈에 보이게 정리하는 것입니다.",
};
export const BANNED = /빼곡|점수|정시|제때|제출 ?일수|순위|AI|사진 ?계산|형태만 확인|와일드카드/;
export function extClean(kind: string, ext: unknown) {
  const t = String(ext ?? "").replace(/\s+/g, " ").trim();
  if (t && !BANNED.test(t)) return t;
  return kind === "wrong" ? "모든 단계를 끝까지 채운 정성스러운 오답정리입니다." : "문단마다 핵심을 놓치지 않고 정리한 지문 장악입니다.";
}

// deno-lint-ignore no-explicit-any
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
async function rpc(name: string, args: Record<string, unknown>): Promise<Any> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}
async function solapiAuth(key: string, secret: string): Promise<string> {
  const date = new Date().toISOString();
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, "0")).join("");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(date + salt)));
  return `HMAC-SHA256 apiKey=${key}, date=${date}, salt=${salt}, signature=${Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/* ---------- 시각 · 글 ---------- */
export function kst(iso: string) {
  const t = new Date(Date.parse(iso) + 9 * 3600000);
  return { d: t.toISOString().slice(0, 10), dow: t.getUTCDay(), h: t.getUTCHours() };
}
export function addDays(d: string, n: number) { return new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10); }
export function weekLabel(to: string) { const d = +String(to).slice(8, 10); return (+String(to).slice(5, 7)) + "월 " + Math.max(1, Math.ceil(d / 7)) + "주차"; }
export const phoneOk = (p: unknown) => /^01[016789]\d{7,8}$/.test(String(p ?? "").replace(/\D/g, ""));
const digits = (p: unknown) => String(p ?? "").replace(/\D/g, "");
export function studentText(r: Any, url: string) {
  return [`[마라톤국어] 🏆 ${r.name} 학생, 축하해요!`, `${r.class}에서 ${weekLabel(r.to)} ${AWARD[r.kind]}으로 선정됐어요.`, "",
    STD[r.kind] || null, "→ " + extClean(r.kind, r.ext), "",
    url ? `고화질 카드 ▶ ${url}` : null, "스토리에 공유해 보세요! @marathonstudy"].filter((x) => x !== null).join("\n");
}
export function parentText(r: Any, url: string) {
  return ["[마라톤국어] 안녕하세요, 학부모님.", `자녀분(${r.name})이 ${r.class}에서 ${weekLabel(r.to)} ${AWARD[r.kind]}으로 선정되었습니다.`, "",
    STD[r.kind] || null, "→ " + extClean(r.kind, r.ext), "",
    url ? `수상 카드 ▶ ${url}` : null, "늘 응원해 주셔서 감사합니다."].filter((x) => x !== null).join("\n");
}
const subjectOf = (r: Any) => `[마라톤국어] ${AWARD[r.kind]} 선정`;

/* ---------- 20261222d(migration-189) — 관리자 목록 문자 ----------
   12시 발송 단계에서 수상자 문자 · 기프티콘을 처리한 뒤 · 관리자 번호(king_send_cfg.admin_phones · 최대 5)마다 그 주 1통(LMS · 카드 없음)
   축하 문자 자동이 꺼져 있어도 승인된 수상자가 있으면 보냄 · 받는 사람 열쇠 = 번호 뒤 4자리(같은 뒤 4자리면 「-n」) · 기록에는 뒤 4자리만 */
export function phoneFmt(p: unknown) {
  const d = digits(p);
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d;
}
const mdOf = (d: string) => `${+String(d).slice(5, 7)}/${+String(d).slice(8, 10)}`;
export function adminKeys(phones: unknown): { phone: string; key: string }[] {
  const seen: Record<string, number> = {}, out: { phone: string; key: string }[] = [];
  (Array.isArray(phones) ? phones : []).map(digits).filter((p, i, a) => phoneOk(p) && a.indexOf(p) === i).slice(0, 5).forEach((p) => {
    const l4 = p.slice(-4), n = seen[l4] = (seen[l4] || 0) + 1;
    out.push({ phone: p, key: n > 1 ? `${l4}-${n - 1}` : l4 });
  });
  return out;
}
/* gift — 'off'(자동 꺼짐 · 미설정) 이면 맨 끝 한 줄 · 아니면 줄마다 결과(g[id] = { status, coupon4 }) */
export function adminText(sat: string, rows: Any[], gift: "off" | "on", g: Record<string, Any>) {
  const from = String(rows[0]?.from || addDays(sat, -5)).slice(0, 10), to = String(rows[0]?.to || addDays(sat, -1)).slice(0, 10);
  const held: string[] = [], lines: string[] = [];
  rows.forEach((r) => { if (r.hold) { if (!held.includes(r.class)) held.push(r.class); return; }
    const sp = digits(r.student_phone), pp = [r.parent_phone, r.parent_phone2].map(digits).find(phoneOk) || "";
    const who = phoneOk(sp) ? phoneFmt(sp) : "학생 번호 없음 · " + (pp ? "학부모 " + phoneFmt(pp) : "학부모 번호 없음");
    let tail = "";
    if (gift === "on") { const x = g[String(r.id)] || {}; tail = x.status === "ok" ? ` · 기프티콘 완료(쿠폰 …${x.coupon4 || "????"})` : " · 기프티콘 실패 — 직접 보내 주세요"; }
    lines.push(`[${r.class}] · ${AWARD[r.kind]} · ${r.name} · ${who}${tail}`);
  });
  return [`[마라톤국어 · 이번 주 우수자 ${mdOf(from)}~${mdOf(to)}]`, ...lines, ...held.map((c) => `보류: [${c}]`),
    gift === "off" ? "기프티콘: 미발송 — 위 번호로 직접 보내 주세요" : null].filter((x) => x !== null).join("\n");
}

/* ---------- 카드 · 문자 ---------- */
async function cardLink(path: string): Promise<string> {
  if (!path) return "";
  try {
    const key = env("SUPABASE_SERVICE_ROLE_KEY");
    const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/sign/${CARD_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST", headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: LINK_SEC }),
    });
    const j: Any = await r.json().catch(() => null);
    const s = String(j?.signedURL ?? j?.signedUrl ?? "");
    return r.ok && s ? (/^https?:/.test(s) ? s : `${env("SUPABASE_URL")}/storage/v1${s.startsWith("/") ? s : "/" + s}`) : "";
  } catch { return ""; }
}
async function cardImageId(path: string): Promise<string> {
  if (!path) return "";
  try {
    const key = env("SUPABASE_SERVICE_ROLE_KEY");
    const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${CARD_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: { apikey: key, Authorization: "Bearer " + key } });
    if (!r.ok) return "";
    let bytes: Uint8Array | null = new Uint8Array(await r.arrayBuffer());
    if (!bytes.byteLength || bytes.byteLength > MMS_MAX) return "";
    const up = await fetch(SOLAPI_FILE, {
      method: "POST", headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({ file: b64(bytes), type: "MMS", name: "card.jpg" }),
    });
    bytes = null;
    const j: Any = await up.json().catch(() => null);
    return up.ok && j?.fileId ? String(j.fileId) : "";
  } catch { return ""; }
}
async function sendOne(to: string, text: string, subject: string, imageId: string): Promise<{ ok: boolean; error: string }> {
  try {
    const msg: Any = { to: digits(to), from: digits(env("SOLAPI_SENDER")), text, subject, type: imageId ? "MMS" : "LMS" };
    if (imageId) msg.imageId = imageId;
    const res = await fetch(SOLAPI_SEND, {
      method: "POST", headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [msg], allowDuplicates: true }),
    });
    const out: Any = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: String((out && (out.errorMessage || out.message || out.errorCode)) || `솔라피 오류 (${res.status})`).slice(0, 160) };
    const f = (out?.failedMessageList || [])[0];
    return f ? { ok: false, error: `${f.statusCode || ""} ${f.statusMessage || ""}`.trim() || "접수 실패" } : { ok: true, error: "" };
  } catch { return { ok: false, error: "솔라피에 연결하지 못했습니다." }; }
}

/* ---------- 기프티쇼 비즈 — 상품 발송(api_code 0204 · gubun N = 기프티쇼가 MMS 로 보냄) ---------- */
export async function sendGift(phone: string, r: Any, goods: string, trId: string): Promise<{ ok: boolean; coupon4: string; error: string; balance: boolean }> {
  try {
    const form = new URLSearchParams({
      api_code: "0204", custom_auth_code: env("GIFTISHOW_AUTH_CODE"), custom_auth_token: env("GIFTISHOW_AUTH_TOKEN"), dev_yn: "N",
      goods_code: goods, mms_msg: `[마라톤국어] 이번 주 ${AWARD[r.kind]} 축하 기프티콘이에요. 다음 주도 응원해요!`, mms_title: `${AWARD[r.kind]} 축하`,
      callback_no: digits(env("SOLAPI_SENDER")), phone_no: digits(phone), tr_id: trId, user_id: env("GIFTISHOW_USER_ID"), gubun: "N",
    });
    const res = await fetch(GIFT_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() });
    const j: Any = await res.json().catch(() => null);
    const code = String(j?.code ?? ""), inner: Any = j?.result || {}, innerCode = String(inner?.code ?? code);
    const msg = String(j?.message || inner?.message || "").slice(0, 120);
    const ok = res.ok && code === "0000" && innerCode === "0000";
    const pin = String(inner?.result?.pinNo || inner?.result?.orderNo || "").replace(/[^0-9A-Za-z]/g, "");
    const balance = !ok && /잔액|비즈머니|충전|balance/i.test(msg);
    return { ok, coupon4: ok ? pin.slice(-4) : "", error: ok ? "" : (msg || `기프티쇼 오류 (${code || res.status})`), balance };
  } catch { return { ok: false, coupon4: "", error: "기프티쇼에 연결하지 못했습니다.", balance: false }; }
}

/* ---------- 한 번 실행 ---------- */
export async function runSend(nowIso: string) {
  const k = kst(nowIso);
  if (k.dow !== 1) return { ok: true, skip: "day" };
  if (k.h < 11 || k.h >= 15) return { ok: true, skip: "time" };
  const sat = addDays(k.d, -2), phase = k.h === 11 ? "test" : "send";
  const plan: Any = await rpc("king_send_plan", { p_sat: sat });
  const cfg: Any = plan?.cfg || {}, rows: Any[] = plan?.rows || [], owner = String(plan?.owner_phone || "");
  const admins = adminKeys(cfg.admin_phones);
  if (!cfg.sms_auto && !cfg.gift_auto && !admins.length) return { ok: true, off: true, sat };
  const haveSms = !!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET") && env("SOLAPI_SENDER"));
  const haveGift = !!(env("GIFTISHOW_AUTH_CODE") && env("GIFTISHOW_AUTH_TOKEN") && env("GIFTISHOW_USER_ID"));
  const giftNow: Record<string, Any> = {};
  rows.forEach((r) => { if (r.sent?.gift) giftNow[String(r.id)] = { status: r.sent.gift, coupon4: String(r.gift4 || "") }; });
  const claim = (id: number, t: string) => rpc("king_send_claim", { p_week: id, p_target: t }).then((x: unknown) => x === true, () => false);
  const done = (id: number, t: string, st: string, err = "", last4 = "", coupon4 = "") => {
    if (t === "gift") giftNow[String(id)] = { status: st, coupon4 };
    return rpc("king_send_done", { p_week: id, p_target: t, p_status: st, p_error: err, p_last4: last4, p_coupon4: coupon4 }).catch(() => false);
  };
  const alert = async (r: Any, text: string) => {
    if (!haveSms || !phoneOk(owner) || !(await claim(r.id, "alert"))) return;
    const x = await sendOne(owner, text, "[마라톤국어 알림]", "");
    await done(r.id, "alert", x.ok ? "ok" : "fail", x.error);
  };
  const byCls: Record<string, Any[]> = {};
  rows.forEach((r) => { (byCls[r.class] = byCls[r.class] || []).push(r); });
  const out: Any[] = [];
  let giftStop = cfg.gift_stop === sat;
  for (const cls of Object.keys(byCls).sort()) {
    const list = byCls[cls], res: Any = { class: cls, n: list.length };
    out.push(res);
    if (list.some((r) => r.hold)) { res.hold = true; continue; }
    const linkOf: Record<number, string> = {}, imgOf: Record<number, string> = {};
    const media = async (r: Any) => {
      if (!(r.id in linkOf)) linkOf[r.id] = await cardLink(String(r.card_png || ""));
      if (!(r.id in imgOf)) imgOf[r.id] = await cardImageId(String(r.card_jpg || ""));
    };
    /* 11시대 — 원장 시험 번호로 반마다 1통 */
    if (phase === "test") {
      if (!cfg.sms_auto) continue;
      const first = list.find((r) => r.card_jpg) || list[0];      /* 카드가 있는 줄부터 — 원장님이 첨부까지 확인 */
      if (list.some((r) => r.sent?.test) || !(await claim(first.id, "test"))) { res.test = "already"; continue; }
      if (!haveSms) { await done(first.id, "test", "fail", "문자 키 없음"); res.test = "nokeys"; continue; }
      if (!phoneOk(owner)) { await done(first.id, "test", "fail", "원장 시험 번호 없음(설정 → 문자)"); res.test = "notest"; continue; }
      await media(first);
      const x = await sendOne(owner, "[테스트] " + studentText(first, linkOf[first.id]) + `\n\n(이 반 수상자 ${list.length}명 · 12:00 자동 발송 · 멈추려면 코치룸 [보류])`, subjectOf(first), imgOf[first.id]);
      await done(first.id, "test", x.ok ? "ok" : "fail", x.error, digits(owner).slice(-4));
      res.test = x.ok ? "ok" : "fail";
      continue;
    }
    /* 12시부터 — 수상자 전원 */
    const testOk = list.some((r) => r.sent?.test === "ok");
    res.sms = 0; res.gift = 0;
    for (const r of list) {
      if (cfg.sms_auto && haveSms && testOk) {
        await media(r);
        const sp = digits(r.student_phone), p1 = digits(r.parent_phone), p2 = digits(r.parent_phone2);
        const targets: [string, string, string][] = [["student", sp, studentText(r, linkOf[r.id])], ["parent1", p1, parentText(r, linkOf[r.id])],
          ["parent2", p2 !== p1 ? p2 : "", parentText(r, linkOf[r.id])]];
        for (const [t, ph, text] of targets) {
          if (!phoneOk(ph) || (t !== "student" && ph === sp) || r.sent?.[t] || !(await claim(r.id, t))) continue;
          const x = await sendOne(ph, text, subjectOf(r), imgOf[r.id]);
          await done(r.id, t, x.ok ? "ok" : "fail", x.error, ph.slice(-4));
          if (x.ok) res.sms++;
        }
      } else if (cfg.sms_auto && !testOk) res.smsWait = "notest";
      if (cfg.gift_auto && !r.sent?.gift) {
        if (!cfg.gift_goods || !haveGift) { if (await claim(r.id, "gift")) await done(r.id, "gift", "skip", "기프티콘 미설정"); res.giftOff = true; continue; }
        if (giftStop) { if (await claim(r.id, "gift")) await done(r.id, "gift", "skip", "잔액 부족으로 이번 주 멈춤"); continue; }
        if (!(await claim(r.id, "gift"))) continue;
        if (!phoneOk(r.student_phone)) {
          await done(r.id, "gift", "fail", "학생 번호 없음");
          await alert(r, `[마라톤국어 알림] 기프티콘 발송 실패 — ${cls} ${AWARD[r.kind]} (학생 번호 없음)`);
          continue;
        }
        const g = await sendGift(String(r.student_phone), r, String(cfg.gift_goods), ("mk" + r.id + sat.replace(/-/g, "")).slice(0, 25));
        await done(r.id, "gift", g.ok ? "ok" : "fail", g.error, digits(r.student_phone).slice(-4), g.coupon4);
        if (g.ok) { res.gift++; continue; }
        if (g.balance) {
          giftStop = true;
          await rpc("king_gift_stop", { p_sat: sat }).catch(() => false);
          await alert(r, "[마라톤국어 알림] 기프티쇼 잔액 부족 — 이번 주 기프티콘 자동 발송을 멈췄어요. 충전 뒤 코치룸에서 확인해 주세요.");
        } else await alert(r, `[마라톤국어 알림] 기프티콘 발송 실패 — ${cls} ${AWARD[r.kind]} (${g.error.slice(0, 40)})`);
      }
    }
  }
  /* 관리자 목록 — 12시부터 · 수상자 처리 뒤 · 번호마다 그 주 한 번 */
  let admin: Any = null;
  if (phase === "send" && admins.length && rows.length) {
    admin = { n: 0 };
    const sentKeys: string[] = (Array.isArray(plan?.admin_sent) ? plan.admin_sent : []).map(String);
    const todo = admins.filter((a) => !sentKeys.includes(a.key));
    if (todo.length && !haveSms) admin.nokeys = true;
    else if (todo.length) {
      const anchor = rows.map((r) => Number(r.id)).sort((a, b) => a - b)[0];
      const giftOn = !!(cfg.gift_auto && cfg.gift_goods && haveGift);
      const text = adminText(sat, rows, giftOn ? "on" : "off", giftNow);
      for (const a of todo) {
        const got = await rpc("king_send_claim_to", { p_week: anchor, p_target: "admin", p_key: a.key }).then((x: unknown) => x === true, () => false);
        if (!got) continue;
        const x = await sendOne(a.phone, text, "[마라톤국어] 이번 주 우수자 목록", "");
        await rpc("king_send_done_to", { p_week: anchor, p_target: "admin", p_key: a.key, p_status: x.ok ? "ok" : "fail", p_error: x.error }).catch(() => false);
        if (x.ok) admin.n++;
      }
    }
  }
  return { ok: true, phase, sat, classes: out, admin };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, 405);
  try {
    if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ ok: false, reason: "config" });
    const cronKey = req.headers.get("x-cron-key") ?? "";
    if (!cronKey) return json({ ok: false, reason: "auth" }, 403);
    let okKey = false;
    try { okKey = (await rpc("note_cron_ok", { p_key: cronKey })) === true; } catch { okKey = false; }
    if (!okKey) return json({ ok: false, reason: "auth" }, 403);
    const body: Any = await req.json().catch(() => ({}));
    const now = typeof body.now === "string" && /^\d{4}-\d{2}-\d{2}T/.test(body.now) ? body.now : new Date().toISOString();
    return json(await runSend(now));
  } catch (e) {
    console.error("king-send error", String((e as Error).message || e).slice(0, 200));
    return json({ ok: false, reason: "error" });
  }
});
