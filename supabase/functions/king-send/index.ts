// ============================================================
//  king-send — 이번 주 우수자 축하 문자(MMS) · 기프티콘 자동 발송 (20261219e · migration-178)
//    예약(pg_cron 「king-send」 · 5분마다 · 「king-nudge」 매일 10:00 · 16:00 · 헤더 x-cron-key) · 코치룸(직원 로그인) [발송하기] · 검수 완료 직후 · [테스트 발송]
//    (예전 11시대 · 12시 고정 발송은 20261224e 에서 없앰 — 아래 runFlow)
//    20261224f(migration-207) — 기프티콘은 항상 켜짐 · 보관함 고정 · 보관함이 비면 그 학생은 「상품권 대기」(king_sends gift = 'wait' · skip 아님)
//      → 관리자 번호로 「상품권 이미지가 부족합니다. 충전해주세요. (대기 n명)」(같은 날 같은 글 한 번) · 검수 완료(시험 문자) 때 모자라면 미리 같은 글
//      → 코치룸에서 이미지를 올리면(gift_fill · 직원) 또는 예약(아침 9시 ~ 밤 10시)이 대기 학생에게 오래 기다린 순으로 이어서 보냄(runGiftFill)
//    20261224h(migration-209) — 이미지 첨부 실패 이유를 남김(cardImage: 저장소 읽기 · 크기 · 솔라피 업로드 응답 코드 · 메시지)
//    20261225a(migration-210) — 검수 독려(10:00)에 「앱 공지 대기」 한 줄(발송 다음 날부터 앱에 발표를 안 올린 반 · 관리자 번호 · 같은 날 한 번)
//      기프티콘 이미지가 막히면 그 장은 「다시 만들기」(king_gift_bad) · 학생은 「상품권 대기」 → 코치룸 보관함이 다시 만들면 자동으로 이어서
//      코치룸(원장) — gift_probe(솔라피 업로드만 · 문자 안 보냄) · gift_test(원장 시험 번호로 1통 · 장은 소모 안 함) · gift_retry(실패한 칸 → 상품권 대기 → 이어서)
//    축하 문자 · 기프티콘 · 관리자 목록 규칙은 그대로(승인 안 된 줄 · 「이번 주 없음」 줄은 계획에 없음)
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
//    20261224e(migration-206) — 월요일 11:00 · 12:00 고정 발송 없앰 → 조교 검수 흐름(runFlow)
//      반의 두 칸이 모두 [조교 검수 완료]면 원장 시험 번호로 시험 문자(카드 확인용) → 코치룸 [발송하기](action go · 바로) 또는 마지막 검수 2시간 뒤 자동
//      (밤 10시 ~ 아침 8시에 걸리면 아침 9시 · [보류]면 자동 안 함) · 예약 king-send 5분마다(할 일이 있을 때만) · 검수 완료 직후 action kick(시험 문자 바로)
//      검수 독려(action nudge · 매일 10:00 · 16:00) — 검수 안 끝난 반 이름을 관리자 번호로 · 학생에게는 안 감 · 관리자 목록은 반마다 1통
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
/* 20261224e(migration-206) — 끝 줄 = 자동 발송 예정 시각(반 흐름 f) · [발송하기] · [보류] */
export function testText(r: Any, url: string, testUrl: string, n: number, f: Any = null) {
  const tail = f && f.hold ? `(이 반 수상자 ${n}명 · 보류 중 — 자동으로 안 나가요 · 코치룸 [발송하기]로 보낼 수 있어요)`
    : f && f.due ? `(이 반 수상자 ${n}명 · 자동 발송 예정 ${whenKst(f.due)} · 바로 보내려면 코치룸 [발송하기] · 멈추려면 [보류])`
    : `(이 반 수상자 ${n}명 · 자동 발송 꺼짐 — 코치룸 [발송하기]로 보내요)`;
  return [`[테스트] [${r.class}] · ${AWARD[r.kind]} · ${r.name}`, "",
    "— 학생에게 갈 문자 —", studentText(r, url), "",
    "— 학부모에게 갈 문자 —", parentText(r, url), "",
    testUrl ? `선정된 과제 사진 보기 ▶ ${testUrl}` : "선정된 과제 사진 보기 — 링크를 만들지 못했어요",
    testUrl ? "(이 링크는 24시간 유효)" : null, tail].filter((x) => x !== null).join("\n");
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
/* 20261224a(migration-202) — 다시 판정 뒤 사람이 다시 확인하기 전(recheck) · 사진 없음 = 이 줄은 보류
   20261224e(migration-206) — recheck = 조교 검수 전(review_at 없음) */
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
    if (reCheck(r)) { lines.push(`[${r.class}] · ${AWARD[r.kind]} · ${r.name} · 조교 검수 전 — 발송 보류(코치룸 [조교 검수 완료])`); return; }
    if (noPhoto(r)) { lines.push(`[${r.class}] · ${AWARD[r.kind]} · ${r.name} · 사진 없음 — 발송 보류(코치룸에서 사진 확인)`); return; }
    const sp = digits(r.student_phone), pp = [r.parent_phone].map(digits).find(phoneOk) || "";   /* 229 — 학부모는 첫 번째 번호만 */
    const who = phoneOk(sp) ? phoneFmt(sp) : "학생 번호 없음 · " + (pp ? "학부모 " + phoneFmt(pp) : "학부모 번호 없음");
    const x = gift === "on" ? (g[String(r.id)] || {}) : {}, er = String(x.error || "").replace(/\s+/g, " ").slice(0, 30);
    const tail = x.status === "wait" ? (/^상품권 이미지 문제/.test(String(x.error || "")) ? " · 🎁 상품권 대기 — 이미지를 다시 만들면 자동 발송" : " · 🎁 상품권 대기 — 충전하면 자동 발송") : x.status === "ok" ? (x.code ? ` · 기프티콘 ${x.code} 발송` : x.coupon4 ? ` · 기프티콘 발송(쿠폰 …${x.coupon4})` : " · 기프티콘 발송")
      : x.status === "fail" ? ` · 기프티콘 실패(${er || "이유 모름"}) — 직접 보내 주세요`
      : x.status === "skip" && er && !/미설정|번호 없음/.test(er) ? ` · 기프티콘 미발송(${er}) — 직접 보내 주세요` : " · 기프티콘 미발송 — 직접 보내 주세요";
    lines.push(`[${r.class}] · ${AWARD[r.kind]} · ${r.name} · ${who}${tail}`);
  });
  return [`[마라톤국어 · 이번 주 우수자 ${mdOf(from)}~${mdOf(to)}]`, ...lines, ...held.map((c) => `보류: [${c}]`),
    box != null ? `보관함 대기 ${box}장` : null].filter((x) => x !== null).join("\n");
}
/* 사진 명단 줄 — 학생 id 목록 → 코치룸 사진 카드 주소(photo_list_make) · 실패하면 빈 글자 */
export function photoLine(n: number, url: string) {
  return n > 0 && /^https:\/\//.test(url) ? `\n\n우수자 ${n}명 사진 명단 보기\n${url}` : "";
}
async function photoListLine(title: string, cls: string, day: string, sids: string[]): Promise<string> {
  const ids = sids.filter((x, i, a) => /^[0-9a-f-]{36}$/i.test(x) && a.indexOf(x) === i);
  if (!ids.length) return "";
  const url = await rpc("photo_list_make", { p_title: title, p_class: cls, p_day: day || null, p_sids: ids }).catch(() => "");
  return photoLine(ids.length, String(url || ""));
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
/* 첨부 이미지 → 솔라피 파일 id · 실패하면 단계 · 응답 코드 · 메시지(20261224h — 예전엔 빈 값만 돌려줘 이유가 안 남음) */
export async function cardImage(path: string, bucket = CARD_BUCKET): Promise<{ id: string; err: string; kb: number }> {
  if (!path) return { id: "", err: "이미지 경로 없음", kb: 0 };
  try {
    const key = env("SUPABASE_SERVICE_ROLE_KEY");
    const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: { apikey: key, Authorization: "Bearer " + key } });
    if (!r.ok) return { id: "", err: `저장소 읽기 실패(${r.status})`, kb: 0 };
    let bytes: Uint8Array | null = new Uint8Array(await r.arrayBuffer());
    const kb = Math.round(bytes.byteLength / 1024);
    if (!bytes.byteLength) return { id: "", err: "저장소 이미지 크기 0", kb };
    if (bytes.byteLength > MMS_MAX) return { id: "", err: `이미지 크기 초과(${kb}KB · 200KB 까지)`, kb };
    const up = await fetch(SOLAPI_FILE, {
      method: "POST", headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({ file: b64(bytes), type: "MMS", name: "card.jpg" }),
    });
    bytes = null;
    const j: Any = await up.json().catch(() => null);
    if (up.ok && j?.fileId) return { id: String(j.fileId), err: "", kb };
    const why = [j?.errorCode, j?.errorMessage || j?.message].filter(Boolean).join(" · ");
    return { id: "", err: `솔라피 업로드 실패(${up.status}${why ? " · " + why : ""})`.slice(0, 180), kb };
  } catch (e) { return { id: "", err: ("이미지 첨부 오류 · " + String((e as Error)?.message || e)).slice(0, 180), kb: 0 }; }
}
async function cardImageId(path: string, bucket = CARD_BUCKET): Promise<string> { return (await cardImage(path, bucket)).id; }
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

/* ---------- 20261224e(migration-206) — 조교 검수 완료 → 시험 문자 → [발송하기] / 2시간 뒤 자동 ----------
   예약 king-send(5분마다 · 할 일이 있을 때만) · 코치룸 [발송하기](action go) · 검수 완료 직후(action kick)가 부름
   king_flow_due — 반 · 그 주마다 do_test(두 칸 검수 완료 · 카드 준비 · 시험 문자 전) · do_send([발송하기] 또는 자동 시각 · 보류 아님 · 시험 문자 ok · 8 ~ 22시)
   시험 문자 = 원장 시험 번호(없으면 관리자 번호)로 수상자마다 1통(카드 첨부 · 실제 학생 · 학부모 문구 · 자동 발송 예정 시각)
   실제 발송 = 학생 · 학부모 축하 문자(카드) + 기프티콘 · 자동은 원장 설정 스위치를 따름 · [발송하기]는 둘 다 보냄 · 보낸 줄은 king_flow_done(다시 안 나감) */
export function whenKst(iso: unknown) {
  const t = Date.parse(String(iso ?? ""));
  if (!isFinite(t)) return "";
  const d = new Date(t + 9 * 3600000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
/* 시험 문자 받는 사람 — 원장 시험 번호 · 없으면 관리자 번호 */
export function flowTestTargets(owner: string, admins: { phone: string }[]): string[] {
  return phoneOk(owner) ? [digits(owner)] : testTargets(admins, "");
}
export function nudgeText(classes: string[]) {
  return `[마라톤 코치룸] 이번 주 우수자 조교 검수 대기: ${classes.join(" · ")} — 검수 완료하면 바로 발송됩니다`;
}
/* 20261225a(migration-210) — 발송 다음 날 10:00 까지 앱에 발표를 안 올린 반 */
export function postNudgeText(classes: string[]) {
  return `[마라톤 코치룸] 앱 공지 대기: ${classes.join(" · ")} — 앱에 수상 발표를 올린 뒤 코치룸에서 [앱 공지 올림]을 눌러 주세요`;
}

/* 예약 기본 — 흐름(시험 · 발송) 뒤 상품권 대기 이어 보내기 */
export async function runCron(nowIso: string) {
  const a: Any = await runFlow(nowIso);
  const g: Any = await runGiftFill(nowIso, false);
  return { ...a, giftFill: g };
}
export async function runFlow(nowIso: string, only: { sat?: string; cls?: string } | null = null) {
  const due: Any = await rpc("king_flow_due", { p_now: nowIso, p_sat: only?.sat || null, p_class: only?.cls || null });
  const list: Any[] = Array.isArray(due) ? due : [];
  if (!list.length) return { ok: true, idle: true };
  const haveSms = !!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET") && env("SOLAPI_SENDER"));
  const haveGift = !!(env("GIFTISHOW_AUTH_CODE") && env("GIFTISHOW_AUTH_TOKEN") && env("GIFTISHOW_USER_ID"));
  const plans: Record<string, Any> = {}, out: Any[] = [];
  let alerted: Any = null, boxSat = "", anyWait = false;
  for (const f of list) {
    const sat = String(f.sat).slice(0, 10), cls = String(f.class || "");
    if (!plans[sat]) plans[sat] = await rpc("king_send_plan", { p_sat: sat });
    const r = await flowClass(plans[sat], sat, cls, { ...f, now_day: kst(nowIso).d }, haveSms, haveGift);
    out.push(r);
    if (r.giftBox && !boxSat) boxSat = sat;
    if (r.giftWait) anyWait = true;
  }
  /* 보관함 부족 알림 — 이번에 보낸 반을 모두 마친 뒤 한 번(남은 장 수가 맞게) */
  /* 20261224f — 상품권 대기가 생겼으면 충전 알림(giftShortAlert)이 이미 감 → 예전 「기프티콘 대기 n장」 알림은 겹치지 않게 뺌 */
  if (boxSat && !anyWait) alerted = await giftAlert(plans[boxSat]?.cfg || {}, kst(nowIso).d, haveSms);
  return { ok: true, classes: out, alerted };
}

async function flowClass(plan: Any, sat: string, cls: string, f: Any, haveSms: boolean, haveGift: boolean) {
  const cfg: Any = plan?.cfg || {}, owner = String(plan?.owner_phone || ""), admins = adminKeys(cfg.admin_phones);
  const list: Any[] = (Array.isArray(plan?.rows) ? plan.rows : []).filter((r: Any) => r.class === cls);
  const res: Any = { class: cls, sat, n: list.length };
  const giftNow: Record<string, Any> = {};
  list.forEach((r) => { if (r.sent?.gift) giftNow[String(r.id)] = { status: r.sent.gift, coupon4: String(r.gift4 || ""), code: String(r.gift_code || ""), error: String(r.gift_err || "") }; });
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
  const linkOf: Record<number, string> = {}, imgOf: Record<number, string> = {};
  const media = async (r: Any) => {
    if (!(r.id in linkOf)) linkOf[r.id] = await shortLink(r);
    if (!(r.id in imgOf)) imgOf[r.id] = await cardImageId(String(r.card_jpg || ""));
  };
  if (list.some(noPhoto)) res.nophoto = list.filter(noPhoto).length;

  /* 시험 문자 — 두 칸 검수 완료 직후 · 수상자마다 1통(카드 첨부) */
  if (f.do_test) {
    const tos = flowTestTargets(owner, admins);
    const todo = list.filter((r) => !r.sent?.test && !held(r) && !r.flow_done);      /* 카드는 서버가 검수 뒤 30분까지 기다림 · 그 뒤엔 카드 없이(LMS) */
    res.test = [];
    for (const r of todo) {
      if (!(await claim(r.id, "test"))) { res.test.push("already"); continue; }
      if (!haveSms) { await done(r.id, "test", "fail", "문자 키 없음"); res.test.push("nokeys"); continue; }
      if (!tos.length) { await done(r.id, "test", "fail", "시험 문자 받을 번호 없음(원장 시험 번호 · 관리자 번호)"); res.test.push("notest"); continue; }
      await media(r);
      const text = testText(r, linkOf[r.id], await testLink(r), list.length, f);
      let okTo = "", err = "";
      for (const ph of tos) {
        const x = await sendOne(ph, text, TEST_SUBJECT, imgOf[r.id]);
        if (x.ok && !okTo) okTo = ph; else if (!x.ok && !err) err = x.error || "";
      }
      await done(r.id, "test", okTo ? "ok" : "fail", okTo ? "" : err, okTo.slice(-4));
      res.test.push(okTo ? "ok" : "fail");
      if (okTo) r.sent = { ...(r.sent || {}), test: "ok" };
    }
    res.test = !res.test.length ? "none" : res.test.includes("ok") ? "ok" : res.test[0];
    /* 20261224f — 미리 알림: 보낼 수 있는 상품권 이미지가 이 반에 필요한 장수(+ 이미 기다리는 학생)보다 적으면 */
    if (box) {
      const need = list.filter((r) => !r.sent?.gift && !held(r) && !r.flow_done && phoneOk(r.student_phone)).length;
      if (need) {
        const stt: Any = await rpc("king_gift_stat", {}).catch(() => null);
        const ready = stt ? Number(stt.ready) || 0 : 0, waiting = stt ? Number(stt.waiting) || 0 : 0;
        if (stt && ready < need + waiting) res.short = await giftShortAlert(cfg, owner, f.now_day || "", haveSms, need + waiting - ready);
      }
    }
  }

  /* 실제 발송 — [발송하기](manual) 또는 자동 시각 */
  if (f.do_send) {
    /* 20261227m(migration-236) — 현강 반은 현강 스위치(hy_sms_auto · hy_gift_auto) · 꺼진 쪽은 계획(sent)에 'off' 라 [발송하기]로도 안 나감 */
    const hy = list.some((r: Any) => r.hy === true);
    const manual = !!f.manual, smsOn = manual || !!(hy ? cfg.hy_sms_auto : cfg.sms_auto), giftOn = manual || !!(hy ? cfg.hy_gift_auto : cfg.gift_auto);
    res.manual = manual; res.sms = 0; res.gift = 0;
    const doneIds: number[] = [];
    for (const r of list) {
      if (held(r) || r.flow_done) continue;
      if (!manual && r.retest === true && r.sent?.test !== "ok") { res.retest = (res.retest || 0) + 1; continue; }
      if (smsOn && !haveSms) { res.nokeys = true; continue; }
      if (smsOn) {
        await media(r);
        const sp = digits(r.student_phone), p1 = digits(r.parent_phone);
        /* 229 — 학부모는 첫 번째 번호(보통 어머님)로만 · 두 번째 번호는 자동 발송에 쓰지 않는다 */
        const targets: [string, string, string][] = [["student", sp, studentText(r, linkOf[r.id])], ["parent1", p1, parentText(r, linkOf[r.id])]];
        for (const [t, ph, text] of targets) {
          if (!phoneOk(ph) || (t !== "student" && ph === sp) || r.sent?.[t] || !(await claim(r.id, t))) continue;
          const x = await sendOne(ph, text, subjectOf(r), imgOf[r.id]);
          await done(r.id, t, x.ok ? "ok" : "fail", x.error, ph.slice(-4));
          if (x.ok) res.sms++;
        }
      }
      if (giftOn && !r.sent?.gift) {
        if (box) {
          res.giftBox = true;
          const gb = await giftBoxOne(r, haveSms, claim, done, giftNow);
          if (gb === "ok") res.gift++; else if (gb === "wait") res.giftWait = (res.giftWait || 0) + 1;
        }
        else {
          const g = await giftShowOne(r, cfg, sat, haveGift, claim, done, alert, cls);
          if (g === "ok") res.gift++; else if (g === "off") res.giftOff = true;
        }
      }
      doneIds.push(Number(r.id));
    }
    if (doneIds.length) await rpc("king_flow_done", { p_ids: doneIds }).catch(() => 0);
    res.done = doneIds.length;
    /* 20261224f — 상품권 대기가 생기면 바로 충전 알림(관리자 번호 · 같은 날 같은 글 한 번) */
    if (res.giftWait) res.short = await giftShortAlert(cfg, owner, f.now_day || "", haveSms, null);
    /* 관리자 목록 — 반마다 번호마다 한 번(카드 없음) */
    if (admins.length && doneIds.length) {
      res.admin = 0;
      const anchor = list.map((r) => Number(r.id)).sort((a, b) => a - b)[0];
      const giftOnly = !!(giftOn && (box ? haveSms : cfg.gift_goods && haveGift));
      const stt: Any = box ? await rpc("king_gift_stat", {}).catch(() => null) : null;
      let text = adminText(sat, list.map((r) => ({ ...r, hold: false })), giftOnly ? "on" : "off", giftNow, stt ? Number(stt.wait) || 0 : null);
      /* 20261227f(migration-230) — 끝에 「우수자 n명 사진 명단 보기」(코치룸 · 직원 로그인 뒤 · 문자에는 학생 id 도 없음) · 230 전이면 그대로 */
      text += await photoListLine(`${cls} · ${mdOf(sat)} 주간 우수자`, cls, sat, list.map((r) => String(r.sid || "")));
      for (const a of admins) {
        const got = await rpc("king_send_claim_to", { p_week: anchor, p_target: "admin", p_key: a.key }).then((x: unknown) => x === true, () => false);
        if (!got) continue;
        const x = await sendOne(a.phone, text, "[마라톤국어] 이번 주 우수자 목록", "");
        await rpc("king_send_done_to", { p_week: anchor, p_target: "admin", p_key: a.key, p_status: x.ok ? "ok" : "fail", p_error: x.error }).catch(() => false);
        if (x.ok) res.admin++;
      }
    }
  }
  return res;
}

/* 보관함(기본): 대기 중 유효기간 가장 짧은 것 1장 · 학생 번호로 MMS(바코드 이미지) */
export const GIFT_WAIT_ERR = "상품권 이미지 부족 — 충전하면 자동 발송";
export const GIFT_IMG_ERR = "상품권 이미지 문제 — 보관함에서 다시 만들면 자동 발송";
async function giftBoxOne(r: Any, haveSms: boolean, claim: (id: number, t: string) => Promise<boolean>, done: Any, giftNow: Record<string, Any>): Promise<string> {
  if (!phoneOk(r.student_phone)) { if (await claim(r.id, "gift")) await done(r.id, "gift", "skip", "학생 번호 없음"); return "skip"; }
  if (!haveSms) { if (await claim(r.id, "gift")) await done(r.id, "gift", "skip", "문자 키 없음"); return "skip"; }
  if (!(await claim(r.id, "gift"))) return "already";
  return await giftBoxSend(r, done, giftNow);
}
/* 보관함 1장 보내기(잡은 뒤) — 이미지가 없으면 「상품권 대기」로 남김(20261224f) */
async function giftBoxSend(r: Any, done: Any, giftNow: Record<string, Any>): Promise<string> {
  const g: Any = await rpc("king_gift_take", { p_week: r.id, p_student: r.sid }).catch(() => null);
  if (!g || !g.id) { await done(r.id, "gift", "wait", GIFT_WAIT_ERR); giftNow[String(r.id)] = { ...(giftNow[String(r.id)] || {}), status: "wait", error: GIFT_WAIT_ERR }; return "wait"; }
  const im = await cardImage(String(g.mms_path || ""), GIFT_BUCKET);
  if (!im.id) {
    /* 20261224h — 이미지 문제: 그 장은 다시 만들기(king_gift_bad) · 학생은 「상품권 대기」(다시 만들면 자동으로 이어서 · 축하 문자는 그대로) */
    await rpc("king_gift_bad", { p_id: g.id, p_error: im.err }).catch(() => false);
    const er = (GIFT_IMG_ERR + " (" + im.err + ")").slice(0, 200);
    await done(r.id, "gift", "wait", er);
    giftNow[String(r.id)] = { ...(giftNow[String(r.id)] || {}), status: "wait", error: er };
    return "wait";
  }
  const img = im.id;
  const sp = digits(r.student_phone);
  const x = await sendOne(sp, giftText(r, g), `[마라톤국어] ${AWARD[r.kind]} 축하 상품`, img);
  await rpc("king_gift_done", { p_id: g.id, p_ok: x.ok, p_to4: sp.slice(-4), p_error: x.error }).catch(() => false);
  await done(r.id, "gift", x.ok ? "ok" : "fail", x.error, sp.slice(-4), "");
  if (x.ok && giftNow[String(r.id)]) giftNow[String(r.id)].code = g.code;
  return x.ok ? "ok" : "fail";
}
/* 기프티쇼(설정 「기프티쇼」) — 잔액 부족이면 그 주 멈춤 · 실패는 원장 번호로 알림 */
async function giftShowOne(r: Any, cfg: Any, sat: string, haveGift: boolean, claim: (id: number, t: string) => Promise<boolean>, done: Any, alert: Any, cls: string): Promise<string> {
  if (!cfg.gift_goods || !haveGift) { if (await claim(r.id, "gift")) await done(r.id, "gift", "skip", "기프티콘 미설정"); return "off"; }
  if (cfg.gift_stop === sat) { if (await claim(r.id, "gift")) await done(r.id, "gift", "skip", "잔액 부족으로 이번 주 멈춤"); return "stop"; }
  if (!(await claim(r.id, "gift"))) return "already";
  if (!phoneOk(r.student_phone)) {
    await done(r.id, "gift", "fail", "학생 번호 없음");
    await alert(r, `[마라톤국어 알림] 기프티콘 발송 실패 — ${cls} ${AWARD[r.kind]} (학생 번호 없음)`);
    return "fail";
  }
  const g = await sendGift(String(r.student_phone), r, String(cfg.gift_goods), ("mk" + r.id + sat.replace(/-/g, "")).slice(0, 25));
  await done(r.id, "gift", g.ok ? "ok" : "fail", g.error, digits(r.student_phone).slice(-4), g.coupon4);
  if (g.ok) return "ok";
  if (g.balance) {
    cfg.gift_stop = sat;
    await rpc("king_gift_stop", { p_sat: sat }).catch(() => false);
    await alert(r, "[마라톤국어 알림] 기프티쇼 잔액 부족 — 이번 주 기프티콘 자동 발송을 멈췄어요. 충전 뒤 코치룸에서 확인해 주세요.");
  } else await alert(r, `[마라톤국어 알림] 기프티콘 발송 실패 — ${cls} ${AWARD[r.kind]} (${g.error.slice(0, 40)})`);
  return "fail";
}

/* ---------- 검수 독려 — 매일 10:00 · 16:00(한국) · 관리자 번호(없으면 원장 시험 번호) · 같은 때 한 번 · 학생에게는 안 감 ---------- */
export async function runNudge(nowIso: string) {
  const p: Any = await rpc("king_nudge_plan", { p_now: nowIso });
  if (!p || p.skip) return { ok: true, skip: p?.skip || "none" };
  const cls: string[] = (Array.isArray(p.classes) ? p.classes : []).map(String).filter(Boolean);
  const posts: string[] = (Array.isArray(p.posts) ? p.posts : []).map(String).filter(Boolean);
  if (!cls.length && !posts.length) return { ok: true, n: 0, classes: 0 };
  if (!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET") && env("SOLAPI_SENDER"))) return { ok: false, reason: "nokeys" };
  const tos = testTargets(adminKeys(p.admin_phones), String(p.owner_phone || ""));
  if (!tos.length) return { ok: false, reason: "notarget" };
  /* 검수 대기 · 앱 공지 대기 — 따로 한 번씩(같은 때 두 번 안 감) */
  const one = async (key: string, kind: string, text: string, count: number) => {
    const got = await rpc("king_flow_claim", { p_key: key, p_kind: kind, p_info: { classes: count } }).then((x: unknown) => x === true, () => false);
    if (!got) return -1;
    let k = 0;
    for (const to of tos) { const x = await sendOne(to, text, "[마라톤 코치룸]", ""); if (x.ok) k++; }
    await rpc("king_flow_note", { p_key: key, p_info: { sent: k, to: tos.length } }).catch(() => false);
    return k;
  };
  const a = cls.length ? await one(String(p.key), "nudge", nudgeText(cls), cls.length) : 0;
  const b = posts.length && p.post_key ? await one(String(p.post_key), "post", postNudgeText(posts), posts.length) : 0;
  if ((!cls.length || a < 0) && (!posts.length || b < 0)) return { ok: true, already: true };
  return { ok: true, n: Math.max(0, a), classes: cls.length, posts: posts.length, pn: Math.max(0, b) };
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
/* 20261227m(migration-236) — 현강 스위치를 켜기 전 원장 번호로 시험 1통(원장만 · 받는 번호 1개 · 학생 · 학부모에게는 안 감 · 같은 분에 두 번 안 나감)
   보여 줄 현강 수상 줄이 있으면 그 학생 · 학부모 문구 그대로(카드 첨부 · 24시간 시험 링크) · 없으면 예시 문구 */
export function hyTestText(r: Any | null, testUrl: string, cfg: Any) {
  const sw = `현강 축하 문자 ${cfg && cfg.hy_sms_auto ? "켜짐" : "꺼짐"} · 현강 기프티콘 ${cfg && cfg.hy_gift_auto ? "켜짐" : "꺼짐"}`;
  const x = r || { name: "(학생 이름)", class: "(현강 반)", kind: "wrong", to: new Date().toISOString().slice(0, 10), ext: "" };
  return [`[테스트] 현강 주간 우수자 — 스위치를 켜면 학생 · 학부모에게 이렇게 갑니다(지금 ${sw})`, r ? "" : "(아직 현강 수상자가 없어 예시 문구예요)", "",
    "— 학생에게 갈 문자 —", studentText(x, ""), "",
    "— 학부모에게 갈 문자 —", parentText(x, ""),
    testUrl ? "\n선정된 과제 사진 보기 ▶ " + testUrl + "\n(이 링크는 24시간 유효)" : null].filter((y) => y !== null).join("\n");
}
export async function runHyTest(nowIso: string) {
  if (!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET") && env("SOLAPI_SENDER"))) return { ok: false, reason: "nokeys", message: "문자 키가 없어요" };
  const p: Any = await rpc("king_hy_test_plan", {});
  const to = digits(Array.isArray(p?.to) ? p.to[0] : "");
  if (!phoneOk(to)) return { ok: false, reason: "nophone", message: "원장 시험 번호가 없어요" };
  const key = "hytest:" + String(nowIso).slice(0, 16);
  const got = await rpc("king_flow_claim", { p_key: key, p_kind: "hytest", p_info: {} }).then((x: unknown) => x === true, () => false);
  if (!got) return { ok: false, reason: "already", message: "방금 보냈어요 — 1분 뒤에 다시 눌러 주세요" };
  const r: Any = p?.row && p.row.id ? p.row : null;
  const img = r && r.card_jpg ? await cardImageId(String(r.card_jpg)) : "";
  const x = await sendOne(to, hyTestText(r, r ? await testLink(r) : "", p?.cfg || {}), TEST_SUBJECT, img);
  await rpc("king_flow_note", { p_key: key, p_info: { ok: x.ok, sample: !r, to4: to.slice(-4) } }).catch(() => false);
  return { ok: x.ok, sent: x.ok ? 1 : 0, to4: to.slice(-4), sample: !r, message: x.ok ? "" : x.error || "보내지 못했어요" };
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
async function rpcUser(name: string, auth: string, apikey: string, args: Record<string, unknown> = {}): Promise<Any> {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey, Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const b = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`rpc ${name} ${r.status}`);
  return b;
}

/* ---------- 20261224f(migration-207) — 상품권 대기 · 충전 알림 · 충전하면 이어서 보냄 ---------- */
export function shortText(n: number) { return `[마라톤국어 알림] 상품권 이미지가 부족합니다. 충전해주세요. (대기 ${n}명)`; }
/* n 이 없으면 지금 대기 학생 수 · 관리자 번호(없으면 원장 시험 번호) · 같은 날 같은 글은 한 번 */
export async function giftShortAlert(cfg: Any, owner: string, day: string, haveSms: boolean, n: number | null) {
  if (!haveSms || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  let k = n;
  if (k === null) { const s: Any = await rpc("king_gift_stat", {}).catch(() => null); k = s ? Number(s.waiting) || 0 : 0; }
  if (!k || k < 1) return { ok: true, n: 0 };
  const tos = adminKeys(cfg?.admin_phones).map((a) => a.phone);
  if (!tos.length && phoneOk(owner)) tos.push(digits(owner));
  if (!tos.length) return { ok: false, reason: "nophone" };
  const text = shortText(k);
  const first = await rpc("king_gift_alert_claim", { p_day: day, p_hash: text }).then((x: unknown) => x === true, () => false);
  if (!first) return { ok: true, n: 0, already: true };
  let sent = 0;
  for (const ph of tos) { const x = await sendOne(ph, text, "[마라톤국어 알림]", ""); if (x.ok) sent++; }
  return { ok: true, n: sent, wait: k };
}
/* 충전하면 이어서 — 오래 기다린 순 · 예약은 아침 9시 ~ 밤 10시 · 코치룸(올린 직후)은 아침 8시 ~ 밤 10시 */
export async function runGiftFill(nowIso: string, browser = false) {
  const k = kst(nowIso);
  if (k.h >= 22 || k.h < (browser ? 8 : 9)) return { ok: true, fill: 0, night: true };
  const list: Any = await rpc("king_gift_wait_list", {}).catch(() => null);
  if (!Array.isArray(list) || !list.length) return { ok: true, fill: 0, idle: true };
  const haveSms = !!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET") && env("SOLAPI_SENDER"));
  if (!haveSms) return { ok: false, reason: "nokeys" };
  const plan: Any = await rpc("king_send_plan", { p_sat: String(list[0].lesson).slice(0, 10) }).catch(() => null);
  const cfg: Any = plan?.cfg || {}, owner = String(plan?.owner_phone || "");
  const done = (id: number, t: string, st: string, err = "", last4 = "", coupon4 = "") =>
    rpc("king_send_done", { p_week: id, p_target: t, p_status: st, p_error: err, p_last4: last4, p_coupon4: coupon4 }).catch(() => false);
  const out: Any = { ok: true, fill: 0, fail: 0, left: 0 };
  for (const r of list) {
    if (!(await rpc("king_gift_wait_claim", { p_week: r.id }).then((x: unknown) => x === true, () => false))) continue;
    if (!phoneOk(r.student_phone)) { await done(r.id, "gift", "skip", "학생 번호 없음"); continue; }
    const g = await giftBoxSend(r, done, {});
    if (g === "ok") out.fill++; else if (g === "wait") break; else out.fail++;
  }
  const s: Any = await rpc("king_gift_stat", {}).catch(() => null);
  out.left = s ? Number(s.waiting) || 0 : 0;
  if (out.left > 0) out.short = await giftShortAlert(cfg, owner, k.d, haveSms, out.left);
  return out;
}

/* ---------- 20261224h — 기프티콘 이미지 시험 · 다시 보내기(원장) ---------- */
/* 솔라피 파일 업로드만(문자 안 보냄 · 장은 그대로) — old: 예전 문자용 이미지 장 · 아니면 새로 만든 장 */
export async function giftProbe(old = false) {
  if (!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET"))) return { ok: false, reason: "nokeys" };
  const g: Any = await rpc("king_gift_probe_pick", { p_new: !old }).catch(() => null);
  if (!g || !g.id) return { ok: false, reason: "none" };
  const im = await cardImage(String(g.mms_path || ""), GIFT_BUCKET);
  return { ok: !!im.id, code: g.code, v: g.mms_v, kb: im.kb, w: g.mms_w ?? null, h: g.mms_h ?? null, error: im.err };
}
/* 원장 시험 번호로 상품권 문자 1통(학생에게 갈 모양 · 장은 소모하지 않음 · 새로 만든 장만) */
export async function giftTest() {
  if (!(env("SOLAPI_API_KEY") && env("SOLAPI_API_SECRET") && env("SOLAPI_SENDER"))) return { ok: false, reason: "nokeys" };
  const plan: Any = await rpc("king_send_plan", { p_sat: kst(new Date().toISOString()).d }).catch(() => null);
  const owner = String(plan?.owner_phone || "");
  if (!phoneOk(owner)) return { ok: false, reason: "nophone" };
  const g: Any = await rpc("king_gift_probe_pick", { p_new: true }).catch(() => null);
  if (!g || !g.id) return { ok: false, reason: "none" };
  const im = await cardImage(String(g.mms_path || ""), GIFT_BUCKET);
  if (!im.id) return { ok: false, reason: "image", error: im.err, code: g.code };
  const text = "[마라톤국어 시험] 상품권 문자 시험 — 학생에게 이 모양으로 갑니다. 이 바코드는 학생 몫이니 사용하지 마세요." + (g.expires ? " 유효기간 ~" + String(g.expires).slice(0, 10).replace(/-/g, ".") : "");
  const x = await sendOne(digits(owner), text, "[마라톤국어 시험] 상품권", im.id);
  return { ok: x.ok, code: g.code, error: x.error || "" };
}
/* 실패한 칸 → 상품권 대기 → 이어서(그 주에 이미 보낸 기프티콘이 있으면 안 함 · 축하 문자는 다시 안 보냄) */
export async function giftRetry(week: number, nowIso: string) {
  if (!(week > 0)) return { ok: false, reason: "input" };
  const r: Any = await rpc("king_gift_retry", { p_week: week }).catch(() => null);
  if (!r || !r.ok) return { ok: false, reason: (r && r.reason) || "error" };
  return { ok: true, retry: true, fill: await runGiftFill(nowIso, true) };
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
      /* 20261224e(migration-206) — [발송하기](직원 · king_flow_go 가 검수 · 밤 시간을 확인하고 표시) · 검수 완료 직후 시험 문자(kick · 직원) */
      if (body.action === "go" || body.action === "kick") {
        const sat = String(body.sat || ""), cls = String(body.class || "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(sat) || !cls || cls.length > 120) return out({ ok: false, reason: "input" }, 400);
        if (body.action === "go") {
          let g: Any = null;
          try { g = await rpcUser("king_flow_go", auth, apikey, { p_class: cls, p_sat: sat }); } catch { g = null; }
          if (!g || !g.ok) return out({ ok: false, reason: (g && g.reason) || "auth" }, g ? 200 : 403);
        } else {
          let can = false;
          try { can = (await rpcUser("king_flow_can", auth, apikey)) === true; } catch { can = false; }
          if (!can) return out({ ok: false, reason: "auth" }, 403);
        }
        return out(await runFlow(new Date().toISOString(), { sat, cls }));
      }
      /* 20261224f — 코치룸 기프티콘 보관함에 올린 직후(직원) — 상품권 대기 학생에게 이어서 */
      if (body.action === "gift_fill") {
        let can = false;
        try { can = (await rpcUser("king_flow_can", auth, apikey)) === true; } catch { can = false; }
        if (!can) return out({ ok: false, reason: "auth" }, 403);
        return out(await runGiftFill(new Date().toISOString(), true));
      }
      if (!["challenge_test", "gift_probe", "gift_test", "gift_retry", "hy_test"].includes(String(body.action))) return out({ ok: false, reason: "input" }, 400);
      let owner = false;
      try { owner = (await rpcUser("king_ch_can_test", auth, apikey)) === true; } catch { owner = false; }
      if (!owner) return out({ ok: false, reason: "owner", message: "원장 계정만 할 수 있어요" }, 403);
      /* 20261224h — 기프티콘 이미지 시험 · 실패한 칸 다시 보내기(원장) */
      if (body.action === "gift_probe") return out(await giftProbe(body.old === true));
      if (body.action === "gift_test") return out(await giftTest());
      if (body.action === "gift_retry") return out(await giftRetry(Number(body.week) || 0, new Date().toISOString()));
      if (body.action === "hy_test") return out(await runHyTest(new Date().toISOString()));
      return out(await runChallengeTest(new Date().toISOString()));
    }
    let okKey = false;
    try { okKey = (await rpc("note_cron_ok", { p_key: cronKey })) === true; } catch { okKey = false; }
    if (!okKey) return json({ ok: false, reason: "auth" }, 403);
    const body: Any = await req.json().catch(() => ({}));
    const now = typeof body.now === "string" && /^\d{4}-\d{2}-\d{2}T/.test(body.now) ? body.now : new Date().toISOString();
    return json(body.action === "daily" ? await runDaily(now) : body.action === "challenge" ? await runChallenge(now)
      : body.action === "nudge" ? await runNudge(now) : await runCron(now));
  } catch (e) {
    console.error("king-send error", String((e as Error).message || e).slice(0, 200));
    return json({ ok: false, reason: "error" });
  }
});
