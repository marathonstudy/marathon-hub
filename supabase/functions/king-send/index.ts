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
//    20261222e(migration-190) — 기프티콘 기본 = 🎁 보관함(king_gifts · 비공개 저장소 king-gifts): 수상자마다 대기 중 유효기간 가장 짧은 것(오늘 + 14일 이후) 1장
//      먼저 잡고 학생 번호로 MMS(바코드 이미지) · 실패하면 다시 대기 · 설정 「기프티쇼」면 예전 길 · 매일 09:00 「daily」 = 상태 바꾸기 + 부족 · 임박 알림(하루 한 번)
//    20261222f(migration-191) — 고화질 카드 링크를 짧은 링크로(https://marathonstudy.github.io/marathon-hub/c/?k=8자리 · 14일 · king_link_make)
//      학생 「고화질 카드 ▶ 짧은링크」 · 학부모 「수상 카드 ▶ 짧은링크」 · 11시 [테스트]도 같은 짧은 링크 · 191 전이면 예전 서명 링크
//    20261222g(migration-192) — 11시 [테스트]: 관리자 번호(king_send_cfg.admin_phones) 전체에 · 비어 있으면 원장 시험 번호 · 수상자 1명당 1통 · 제목 [테스트]
//      내용 = 반 · 상 · 학생명 + 실제 학생 문구 · 학부모 문구 그대로 + 「선정된 과제 사진 보기 ▶ 짧은 링크」(테스트 링크 · 24시간 · king_link_test)
//      「테스트가 나가야 본발송」 규칙 그대로(그 반에 [테스트] 성공이 한 줄이라도 있어야 12시 발송)
//    20261222n(migration-199) — 🙋 우수자 도전 안내: 금 20:00(한국 · 예약 king-challenge-sms · action challenge) 스위치 challenge_sms(기본 꺼짐)가 켜져 있으면
//      우수자 보고서 대상 반 학생 전원(학생 번호)에게 짧은 문자 1통 「마감 일요일 밤 12시까지」 + 각자 러닝노트 개인 링크(/me/#학생코드/challenge)
//      학생마다 그 주 한 번(king_ch_claim) · 보낸 · 실패 · 번호 없음 기록(뒤 4자리만) · 시간이 모자라면 다음 예약(10분 뒤)이 이어서
//      코치룸 [테스트 발송](원장 로그인 · action challenge_test) — 관리자 번호(없으면 원장 시험 번호)로 같은 문구 1통 · 링크는 예시
//    20261223b(migration-201) — 승인 학생 사진이 없는 줄(king_send_plan photo false)은 시험 · 실제 · 기프티콘 모두 보류 · 관리자 목록에 「사진 없음 — 발송 보류」
//      카드는 사진 있는 새 판(card_v 3)만 계획에 들어옴 → 사진 없는 카드는 첨부되지 않음
//    20261224a(migration-202) — 다시 판정 뒤 사람이 [다시 확인 완료]를 누르기 전인 줄(recheck)도 시험 · 실제 · 기프티콘 모두 보류 · 관리자 목록 「다시 확인 전 — 발송 보류」
//  비밀값(Supabase Secrets · 이름만 · 값은 원장님이 넣음)
//    SOLAPI_API_KEY · SOLAPI_API_SECRET · SOLAPI_SENDER — 문자(이미 있음)
//    GIFTISHOW_AUTH_CODE · GIFTISHOW_AUTH_TOKEN · GIFTISHOW_USER_ID — 기프티콘(없으면 기프티콘 단계는 건너뛰고 「기프티콘 미설정」)
//  배포: npx supabase functions deploy king-send --no-verify-jwt   (예약 키로만 받음 · 로그인 토큰 없음)
// ============================================================

const SOLAPI_SEND = "https://api.solapi.com/messages/v4/send-many/detail";
const SOLAPI_FILE = "https://api.solapi.com/storage/v1/files";
const GIFT_URL = "https://bizapi.giftishow.com/bizApi/send";
const GIFT_BUCKET = "king-gifts";
const CARD_BUCKET = "king-cards", LINK_SEC = 14 * 86400, MMS_MAX = 200_000;
export const SHORT_BASE = "https://marathonstudy.github.io/marathon-hub/c/?k=";
export function shortUrl(code: unknown) { const c = String(code ?? ""); return /^[A-Za-z0-9]{8}$/.test(c) ? SHORT_BASE + c : ""; }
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
/* 20261222g — 11시 [테스트] 한 통(수상자 1명) — 반 · 상 · 학생명 · 실제 학생 · 학부모 문구 그대로 · 테스트 링크(24시간) */
export function testText(r: Any, url: string, testUrl: string, n: number) {
  return [`[테스트] [${r.class}] · ${AWARD[r.kind]} · ${r.name}`, "",
    "— 학생에게 갈 문자 —", studentText(r, url), "",
    "— 학부모에게 갈 문자 —", parentText(r, url), "",
    testUrl ? `선정된 과제 사진 보기 ▶ ${testUrl}` : "선정된 과제 사진 보기 — 링크를 만들지 못했어요",
    testUrl ? "(이 링크는 24시간 유효)" : null,
    `(이 반 수상자 ${n}명 · 12:00 자동 발송 · 멈추려면 코치룸 [보류])`].filter((x) => x !== null).join("\n");
}
export const TEST_SUBJECT = "[테스트]";
/* 받는 사람 — 관리자 번호 전체(최대 5 · 같은 번호 한 번) · 비어 있으면 원장 시험 번호 */
export function testTargets(admins: { phone: string }[], owner: string): string[] {
  const a = admins.map((x) => x.phone).filter(phoneOk);
  return a.length ? a : phoneOk(owner) ? [digits(owner)] : [];
}

/* ---------- 20261222d(migration-189) — 관리자 목록 문자 ----------
   12시 발송 단계에서 수상자 문자 · 기프티콘을 처리한 뒤 · 관리자 번호(king_send_cfg.admin_phones · 최대 5)마다 그 주 1통(LMS · 카드 없음)
   축하 문자 자동이 꺼져 있어도 승인된 수상자가 있으면 보냄 · 받는 사람 열쇠 = 번호 뒤 4자리(같은 뒤 4자리면 「-n」) · 기록에는 뒤 4자리만 */
export function phoneFmt(p: unknown) {
  const d = digits(p);
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d;
}
const mdOf = (d: string) => `${+String(d).slice(5, 7)}/${+String(d).slice(8, 10)}`;
/* 20261223b(migration-201) — 승인 학생 사진(그 종류 사진 · 쪽 그림)이 없는 줄 = 발송 보류(시험 · 실제 · 기프티콘 · 사진 없는 카드는 절대 안 나감) · 201 전 계획(photo 없음)은 예전처럼 */
export const noPhoto = (r: Any) => !!r && r.photo === false;
/* 20261224a(migration-202) — 다시 판정 뒤 사람이 다시 확인하기 전(recheck) · 사진 없음 = 이 줄은 보류 */
export const reCheck = (r: Any) => !!r && r.recheck === true;
export const held = (r: Any) => noPhoto(r) || reCheck(r);
export function adminKeys(phones: unknown): { phone: string; key: string }[] {
  const seen: Record<string, number> = {}, out: { phone: string; key: string }[] = [];
  (Array.isArray(phones) ? phones : []).map(digits).filter((p, i, a) => phoneOk(p) && a.indexOf(p) === i).slice(0, 5).forEach((p) => {
    const l4 = p.slice(-4), n = seen[l4] = (seen[l4] || 0) + 1;
    out.push({ phone: p, key: n > 1 ? `${l4}-${n - 1}` : l4 });
  });
  return out;
}
/* 20261222e(migration-190) — 줄마다 기프티콘 결과 · 끝에 「보관함 대기 n장」
   g[id] = { status(ok · fail · skip), code(보관함 번호), coupon4(기프티쇼), error } · gift 'off' = 기프티콘 자동 꺼짐 · 미설정 */
export function adminText(sat: string, rows: Any[], gift: "off" | "on", g: Record<string, Any>, box: number | null = null) {
  const from = String(rows[0]?.from || addDays(sat, -5)).slice(0, 10), to = String(rows[0]?.to || addDays(sat, -1)).slice(0, 10);
  const held: string[] = [], lines: string[] = [];
  rows.forEach((r) => { if (r.hold) { if (!held.includes(r.class)) held.push(r.class); return; }
    if (reCheck(r)) { lines.push(`[${r.class}] · ${AWARD[r.kind]} · ${r.name} · 다시 확인 전 — 발송 보류(코치룸 [다시 확인 완료])`); return; }
    if (noPhoto(r)) { lines.push(`[${r.class}] · ${AWARD[r.kind]} · ${r.name} · 사진 없음 — 발송 보류(코치룸에서 사진 확인)`); return; }
    const sp = digits(r.student_phone), pp = [r.parent_phone, r.parent_phone2].map(digits).find(phoneOk) || "";
    const who = phoneOk(sp) ? phoneFmt(sp) : "학생 번호 없음 · " + (pp ? "학부모 " + phoneFmt(pp) : "학부모 번호 없음");
    const x = gift === "on" ? (g[String(r.id)] || {}) : {}, er = String(x.error || "").replace(/\s+/g, " ").slice(0, 30);
    const tail = x.status === "ok" ? (x.code ? ` · 기프티콘 ${x.code} 발송` : x.coupon4 ? ` · 기프티콘 발송(쿠폰 …${x.coupon4})` : " · 기프티콘 발송")
      : x.status === "fail" ? ` · 기프티콘 실패(${er || "이유 모름"}) — 직접 보내 주세요`
      : x.status === "skip" && er && !/미설정|번호 없음/.test(er) ? ` · 기프티콘 미발송(${er}) — 직접 보내 주세요` : " · 기프티콘 미발송 — 직접 보내 주세요";
    lines.push(`[${r.class}] · ${AWARD[r.kind]} · ${r.name} · ${who}${tail}`);
  });
  return [`[마라톤국어 · 이번 주 우수자 ${mdOf(from)}~${mdOf(to)}]`, ...lines, ...held.map((c) => `보류: [${c}]`),
    box != null ? `보관함 대기 ${box}장` : null].filter((x) => x !== null).join("\n");
}
/* 보관함 기프티콘 문자(MMS · 이미지 = 바코드) */
export function giftText(r: Any, g: Any) {
  const e = String(g?.expires || "").slice(0, 10).replace(/-/g, ".");
  return `[마라톤국어] ${r.name} 학생, 이번 주 ${AWARD[r.kind]} 축하 상품입니다. 매장에서 바코드를 보여 주세요.` + (e ? ` 유효기간 ~${e}` : "");
}
export function alertText(s: Any) {
  return `[마라톤국어 알림] 기프티콘 대기 ${s.wait}장(필요 ${s.need}장) · 기간 임박 ${s.soon}장 — 보관함 채워 주세요`;
}

/* ---------- 카드 · 문자 ---------- */
/* 20261222f — 짧은 링크(그 줄 수상자 · 14일) · 191 전 · 실패면 예전 서명 링크(카드가 있을 때) */
async function shortLink(r: Any): Promise<string> {
  if (!r.card_png) return "";          /* 카드가 없으면 예전처럼 링크 없이 글만(LMS) */
  const code = await rpc("king_link_make", { p_week: r.id }).catch(() => "");
  return shortUrl(code) || await cardLink(String(r.card_png || ""));
}
async function testLink(r: Any): Promise<string> {
  const code = await rpc("king_link_test", { p_week: r.id }).catch(() => "");
  return shortUrl(code);
}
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
async function cardImageId(path: string, bucket = CARD_BUCKET): Promise<string> {
  if (!path) return "";
  try {
    const key = env("SUPABASE_SERVICE_ROLE_KEY");
    const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: { apikey: key, Authorization: "Bearer " + key } });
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
  rows.forEach((r) => { if (r.sent?.gift) giftNow[String(r.id)] = { status: r.sent.gift, coupon4: String(r.gift4 || ""), code: String(r.gift_code || ""), error: String(r.gift_err || "") }; });
  const box = (cfg.gift_mode || "box") !== "giftishow";
  const claim = (id: number, t: string) => rpc("king_send_claim", { p_week: id, p_target: t }).then((x: unknown) => x === true, () => false);
  const done = (id: number, t: string, st: string, err = "", last4 = "", coupon4 = "") => {
    if (t === "gift") giftNow[String(id)] = { ...(giftNow[String(id)] || {}), status: st, coupon4, error: err };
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
      if (!(r.id in linkOf)) linkOf[r.id] = await shortLink(r);
      if (!(r.id in imgOf)) imgOf[r.id] = await cardImageId(String(r.card_jpg || ""));
    };
    /* 11시대 — 20261222g: 관리자 번호 전체(없으면 원장 시험 번호)에 수상자 1명당 1통 「[테스트]」 */
    if (phase === "test") {
      if (!cfg.sms_auto) continue;
      const tos = testTargets(admins, owner);
      const todo = list.filter((r) => !r.sent?.test && !held(r));
      if (list.some(noPhoto)) res.nophoto = list.filter(noPhoto).length;
      if (list.some(reCheck)) res.recheck = list.filter(reCheck).length;
      if (!todo.length) { res.test = list.every(reCheck) ? "recheck" : list.every(held) ? "nophoto" : "already"; continue; }
      res.test = []; res.testTo = tos.length;
      for (const r of todo) {
        if (!(await claim(r.id, "test"))) { res.test.push("already"); continue; }
        if (!haveSms) { await done(r.id, "test", "fail", "문자 키 없음"); res.test.push("nokeys"); continue; }
        if (!tos.length) { await done(r.id, "test", "fail", "테스트 받을 번호 없음(관리자 번호 · 원장 시험 번호)"); res.test.push("notest"); continue; }
        await media(r);
        const text = testText(r, linkOf[r.id], await testLink(r), list.length);
        let okTo = "", err = "";
        for (const ph of tos) {
          const x = await sendOne(ph, text, TEST_SUBJECT, imgOf[r.id]);
          if (x.ok && !okTo) okTo = ph; else if (!x.ok && !err) err = x.error || "";
        }
        await done(r.id, "test", okTo ? "ok" : "fail", okTo ? "" : err, okTo.slice(-4));
        res.test.push(okTo ? "ok" : "fail");
      }
      res.test = res.test.every((x: string) => x === "already") ? "already" : res.test.includes("ok") ? "ok" : res.test[0];
      continue;
    }
    /* 12시부터 — 수상자 전원 */
    const testOk = list.some((r) => r.sent?.test === "ok");
    res.sms = 0; res.gift = 0;
    for (const r of list) {
      if (reCheck(r)) { res.recheck = (res.recheck || 0) + 1; continue; }      /* 다시 확인 전 — 이 줄은 문자 · 기프티콘 모두 보류 */
      if (noPhoto(r)) { res.nophoto = (res.nophoto || 0) + 1; continue; }      /* 사진 없음 — 이 줄은 문자 · 기프티콘 모두 보류 */
      if (r.retest === true && r.sent?.test !== "ok") { res.retest = (res.retest || 0) + 1; continue; }      /* 20261224a — 학생을 바꿨는데 다시 시험 발송 전 */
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
      /* 20261222e — 보관함(기본): 대기 중 유효기간 가장 짧은 것 1장 · 학생 번호로 MMS(바코드 이미지) */
      if (cfg.gift_auto && box && !r.sent?.gift) {
        if (!phoneOk(r.student_phone)) { if (await claim(r.id, "gift")) await done(r.id, "gift", "skip", "학생 번호 없음"); continue; }
        if (!haveSms) { if (await claim(r.id, "gift")) await done(r.id, "gift", "skip", "문자 키 없음"); continue; }
        if (!(await claim(r.id, "gift"))) continue;
        const g: Any = await rpc("king_gift_take", { p_week: r.id, p_student: r.sid }).catch(() => null);
        if (!g || !g.id) { await done(r.id, "gift", "skip", "보관함에 보낼 기프티콘 없음"); continue; }
        const img = await cardImageId(String(g.mms_path || ""), GIFT_BUCKET);
        const sp = digits(r.student_phone);
        const x = img ? await sendOne(sp, giftText(r, g), `[마라톤국어] ${AWARD[r.kind]} 축하 상품`, img) : { ok: false, error: "기프티콘 이미지를 읽지 못함" };
        await rpc("king_gift_done", { p_id: g.id, p_ok: x.ok, p_to4: sp.slice(-4), p_error: x.error }).catch(() => false);
        await done(r.id, "gift", x.ok ? "ok" : "fail", x.error, sp.slice(-4), "");
        if (x.ok) { giftNow[String(r.id)].code = g.code; res.gift++; }
        continue;
      }
      if (cfg.gift_auto && !box && !r.sent?.gift) {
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
      const giftOn = !!(cfg.gift_auto && (box ? haveSms : cfg.gift_goods && haveGift));
      const st: Any = box ? await rpc("king_gift_stat", {}).catch(() => null) : null;
      const text = adminText(sat, rows, giftOn ? "on" : "off", giftNow, st ? Number(st.wait) || 0 : null);
      for (const a of todo) {
        const got = await rpc("king_send_claim_to", { p_week: anchor, p_target: "admin", p_key: a.key }).then((x: unknown) => x === true, () => false);
        if (!got) continue;
        const x = await sendOne(a.phone, text, "[마라톤국어] 이번 주 우수자 목록", "");
        await rpc("king_send_done_to", { p_week: anchor, p_target: "admin", p_key: a.key, p_status: x.ok ? "ok" : "fail", p_error: x.error }).catch(() => false);
        if (x.ok) admin.n++;
      }
    }
  }
  /* 월요일 발송 뒤 — 보관함 부족 · 임박 알림(같은 내용 하루 한 번) */
  const alerted = phase === "send" && box && cfg.gift_auto ? await giftAlert(cfg, k.d, haveSms) : null;
  return { ok: true, phase, sat, classes: out, admin, alerted };
}

/* ---------- 20261222n(migration-199) — 🙋 우수자 도전 안내 ---------- */
export const SITE = "https://marathonstudy.github.io/marathon-hub";
export const CH_SUBJECT = "[마라톤국어] 🙋 이번 주 우수자 도전";
export function chLink(code: unknown) { const c = String(code ?? ""); return /^[A-Za-z0-9]{20,64}$/.test(c) ? SITE + "/me/#" + c + "/challenge" : ""; }
export function challengeText(url: string) {
  return ["[마라톤국어] 🙋 이번 주 우수자에 직접 도전해 보세요!",
    "오답정리왕 · 지문장악왕 중 하나를 고르고, 자신 있는 과제 날짜와 한 줄을 남기면 돼요.",
    "마감: 일요일 밤 12시까지", "", "▶ " + url].join("\n");
}
const CH_BUDGET = 110_000;
export async function runChallenge(nowIso: string, started = Date.now()) {
  const k = kst(nowIso);
  if (k.dow !== 5) return { ok: true, skip: "day" };
  if (k.h !== 20) return { ok: true, skip: "time" };
  const sat = addDays(k.d, 1);
  const plan: Any = await rpc("king_ch_plan", { p_sat: sat });
  const cfg: Any = plan?.cfg || {};
  if (!cfg.challenge_sms) return { ok: true, off: true, sat };
  if (!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET") && env("SOLAPI_SENDER"))) return { ok: false, reason: "nokeys", sat };
  const sent: string[] = (Array.isArray(plan?.sent) ? plan.sent : []).map(String);
  const rows: Any[] = (Array.isArray(plan?.rows) ? plan.rows : []).filter((r: Any) => r && r.sid && !sent.includes(String(r.sid)));
  const res: Any = { ok: true, sat, todo: rows.length, sent: 0, fail: 0, skip: 0, more: false };
  for (const r of rows) {
    if (Date.now() - started > CH_BUDGET) { res.more = true; break; }
    const sid = String(r.sid);
    const got = await rpc("king_ch_claim", { p_sat: sat, p_key: sid, p_sid: sid, p_class: String(r.class || "") }).then((x: unknown) => x === true, () => false);
    if (!got) continue;
    const url = chLink(r.code);
    if (!phoneOk(r.phone) || !url) {
      await rpc("king_ch_done", { p_sat: sat, p_key: sid, p_status: "skip", p_error: !url ? "개인 링크 없음" : "학생 번호 없음", p_last4: "" }).catch(() => false);
      res.skip++; continue;
    }
    const x = await sendOne(String(r.phone), challengeText(url), CH_SUBJECT, "");
    await rpc("king_ch_done", { p_sat: sat, p_key: sid, p_status: x.ok ? "ok" : "fail", p_error: x.error, p_last4: digits(r.phone).slice(-4) }).catch(() => false);
    if (x.ok) res.sent++; else res.fail++;
  }
  return res;
}
/* 코치룸 [테스트 발송] — 원장만 · 관리자 번호 전체(없으면 원장 시험 번호) · 학생에게는 안 감 */
export async function runChallengeTest(nowIso: string) {
  const k = kst(nowIso);
  const sat = addDays(k.d, (6 - k.dow + 7) % 7);
  const plan: Any = await rpc("king_ch_plan", { p_sat: sat });
  const cfg: Any = plan?.cfg || {};
  if (!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET") && env("SOLAPI_SENDER"))) return { ok: false, reason: "nokeys", message: "문자 키가 없어요" };
  const tos = testTargets(adminKeys(cfg.admin_phones), String(plan?.owner_phone || ""));
  if (!tos.length) return { ok: false, reason: "notest", message: "관리자 번호 · 원장 시험 번호가 없어요" };
  const n = (Array.isArray(plan?.rows) ? plan.rows : []).length;
  const text = [`[테스트] 🙋 우수자 도전 안내 — 금 20:00 학생 ${n}명에게 갈 문자(${cfg.challenge_sms ? "자동 켜짐" : "자동 꺼짐"})`, "",
    challengeText(SITE + "/me/#(학생마다 개인 링크)/challenge")].join("\n");
  const key = "test:" + Date.now();
  await rpc("king_ch_claim", { p_sat: sat, p_key: key, p_sid: null, p_class: "" }).catch(() => false);
  let ok = 0, err = "";
  for (const to of tos) { const x = await sendOne(to, text, TEST_SUBJECT, ""); if (x.ok) ok++; else err = x.error; }
  await rpc("king_ch_done", { p_sat: sat, p_key: key, p_status: ok ? "ok" : "fail", p_error: ok ? "" : err, p_last4: tos[0].slice(-4) }).catch(() => false);
  return { ok: ok > 0, to: tos.length, sent: ok, students: n, message: ok ? "" : err || "보내지 못했어요" };
}
const ORIGINS = ["https://marathonstudy.github.io"];
function corsOf(origin: string | null): Record<string, string> {
  const ok = !!origin && (ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  return { "Access-Control-Allow-Origin": ok ? origin! : ORIGINS[0], "Access-Control-Allow-Methods": "POST, OPTIONS",
           "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key", "Vary": "Origin" };
}
async function rpcUser(name: string, auth: string, apikey: string): Promise<Any> {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey, Authorization: auth, "Content-Type": "application/json" }, body: "{}" });
  const b = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`rpc ${name} ${r.status}`);
  return b;
}

/* ---------- 20261222e — 보관함 알림 · 매일 ---------- */
export async function giftAlert(cfg: Any, day: string, haveSms: boolean) {
  const admins = adminKeys(cfg?.admin_phones);
  if (!admins.length || !haveSms) return null;
  const s: Any = await rpc("king_gift_stat", {}).catch(() => null);
  if (!s) return null;
  const wait = Number(s.ready ?? s.wait) || 0, need = Number(s.need) || 0, soon = Number(s.soon) || 0;
  if (!(wait < need || soon > 0)) return { ok: true, n: 0 };
  const text = alertText({ wait, need, soon });
  const first = await rpc("king_gift_alert_claim", { p_day: day, p_hash: text }).then((x: unknown) => x === true, () => false);
  if (!first) return { ok: true, n: 0, already: true };
  let n = 0;
  for (const a of admins) { const x = await sendOne(a.phone, text, "[마라톤국어 알림]", ""); if (x.ok) n++; }
  return { ok: true, n };
}
export async function runDaily(nowIso: string) {
  const k = kst(nowIso);
  const ref: Any = await rpc("king_gift_refresh", {}).catch(() => null);
  const plan: Any = await rpc("king_send_plan", { p_sat: addDays(k.d, -((k.dow + 1) % 7)) }).catch(() => null);
  const cfg: Any = plan?.cfg || {};
  if ((cfg.gift_mode || "box") === "giftishow" || !cfg.gift_auto) return { ok: true, daily: true, refresh: ref, alerted: null };     /* 기프티콘 자동이 꺼져 있으면 알림 없음 */
  const haveSms = !!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET") && env("SOLAPI_SENDER"));
  return { ok: true, daily: true, refresh: ref, alerted: await giftAlert(cfg, k.d, haveSms) };
}

Deno.serve(async (req: Request) => {
  /* 20261222n — 코치룸 [테스트 발송](원장 로그인)만 브라우저에서 부름 · 나머지는 예약 키 */
  const cors = corsOf(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, 405);
  try {
    if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ ok: false, reason: "config" });
    const cronKey = req.headers.get("x-cron-key") ?? "";
    if (!cronKey) {
      const auth = req.headers.get("authorization") ?? "", apikey = req.headers.get("apikey") ?? "";
      const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
      if (!/^Bearer\s+\S+/.test(auth) || !apikey) return out({ ok: false, reason: "auth" }, 403);
      const body: Any = await req.json().catch(() => ({}));
      if (body.action !== "challenge_test") return out({ ok: false, reason: "input" }, 400);
      let owner = false;
      try { owner = (await rpcUser("king_ch_can_test", auth, apikey)) === true; } catch { owner = false; }
      if (!owner) return out({ ok: false, reason: "owner", message: "원장 계정만 테스트 발송할 수 있어요" }, 403);
      return out(await runChallengeTest(new Date().toISOString()));
    }
    let okKey = false;
    try { okKey = (await rpc("note_cron_ok", { p_key: cronKey })) === true; } catch { okKey = false; }
    if (!okKey) return json({ ok: false, reason: "auth" }, 403);
    const body: Any = await req.json().catch(() => ({}));
    const now = typeof body.now === "string" && /^\d{4}-\d{2}-\d{2}T/.test(body.now) ? body.now : new Date().toISOString();
    return json(body.action === "daily" ? await runDaily(now) : body.action === "challenge" ? await runChallenge(now) : await runSend(now));
  } catch (e) {
    console.error("king-send error", String((e as Error).message || e).slice(0, 200));
    return json({ ok: false, reason: "error" });
  }
});
