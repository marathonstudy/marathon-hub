// ============================================================
//  note-remind — 수업 끝나기 몇 분 전 필기 알림 문자 (migration-049 · 050) · 수업 시작 몇 시간 전 예고 문자 (migration-056 · 20261101j)
//
//  두 가지로 부른다
//    1) 매분 자동 (migration-050 의 pg_cron) — 헤더 x-cron-key (DB 에만 있는 값 · note_cron_ok 로 확인)
//       → note_remind_prepare: 지금 보낼 때가 된 반(필기 알림 켬 · 오늘 수업 · 끝 시각 - n분 ~ 끝 시각 뒤 10분)
//         학생 = 그날 필기를 안 낸 · 결석 아닌 · 번호 있는 학생 본인(학부모에게는 안 보냄)
//         운영진 = 그 반 담당 운영진(비어 있으면 사용 중인 운영진 전체 · 사용 중지 제외)
//         같은 날 같은 사람에게는 한 번만 (DB 가 막는다)
//    2) 코치룸 「지금 다시 보내기」 — { action: "now", class } · 로그인한 운영진 토큰으로 note_manual_prepare (그 반 안 낸 학생만)
//  수업 전 예고 — 같은 매분 실행에서 pre_remind_due → 앱 기록으로 밀린 과제 → pre_remind_prepare (학생 본인 · 같은 날 한 번 · 아래 preRemind)
//  보낸 기록 — 문자 발송 → 보낸 기록에 「필기 알림(학생)」 「필기 알림(운영진)」 「수업 전 예고」 (번호는 뒤 4자리만)
//  과제 현황 (migration-069 · 20261108a · 076 부터 30분 전) — 같은 매분 실행에서 수업 30분 전 반마다 운영진에게 명단 한 통(넘치면 나눔)
//    명단 위 「⭐ 이번 주 퍼펙트 n명」 「김승윤(6), 강지호(3)」 (076 · 그 자리에서 모두 낸 학생은 배지도 남김)
//    둘째 줄 「이번 주 11/1~11/7 · 지난주 10/25~10/31」 · 줄마다 「(지난주 80% ↑)」 · 끝에 「2주 연속 60% 미만: …」 (081 · 지난주도 같은 셈)
//    hw_status_due → 과제 기록 저장본(app_records · 없으면 앱에서 직접)으로 학생마다 제출 수 · 전체 수 → hw_status_prepare → 솔라피 → hw_status_record
//    운영진만 받는다(학생 · 학부모 없음) · 사본 없음 · 「오늘」 [미리보기] { action: "hwstat", class, dry: true } · [지금 운영진에게 보내기] { action: "hwstat", class }
//
//  주간 퍼펙트 배지 (migration-075 · 20261108g) — 같은 매분 실행에서 수업 전 예고가 계산되는 시각에 반마다 한 번 hw_badge_due → 셈 → hw_badge_save
//    수업 전 예고 칭찬 문자 끝에 「⭐ 이번 주 퍼펙트 배지를 받았어요! (지금까지 n개)」 (pre_remind_prepare 가 붙인다)
//  루틴 우수자 (migration-077 · 20261108i) — 매달 1일 08:00 지난달 후보 계산(award_due → 셈 → award_save)
//    같은 날 10:00 자동 발송 (migration-083 · award_auto_prepare · 설정에서 끄면 원장이 [보내기])
//    「오늘」 확인 창 [우수자 다시 계산] { action: "award", op: "calc", month } · [보내기] { action: "award", op: "send", month } — 원장만
//    문자 또는 알림톡(설정에 템플릿 코드 · SOLAPI_PFID · 카톡이 없으면 솔라피가 문자로) · 같은 달 한 학생 한 번
//  알림톡 대체 문자 (migration-084 · 20261108p) — 솔라피 자동 대체는 끈다. 매분 kakao_alt 의 알림톡 결과를 솔라피에 물어
//    실패한 사람에게만 링크가 본문에 든 문자(레포트 안내 · 루틴 우수자 문자 문구)로 한 통 (보낸 기록 「대체 문자」)
//  사본 — 매분 copy_due → 묶음마다 1통 → 원장 시험 번호로 → copy_record (migration-064 · 20261106g).
//  레포트 업데이트 문자 (migration-073 · 20261108e) — 매분 report_upd_prepare: 이미 보낸 레포트가 마지막으로 바뀐 뒤 30분 조용하면
//    모아 한 통 (밤 10시 ~ 아침 8시는 8시 · 하루 두 번까지 · 반마다 끄기) → 받은 학생(학부모는 설정을 켰을 때만 · 일반 문자)
//    「업데이트 문자 지금 보내기」 { action: "rupd", week, class } — 로그인한 운영진 · 그 반 그 주 기다리는 것을 바로
//         모든 발송의 사본을 여기 한 곳에서 보낸다. 사본이 실패해도 원래 발송에는 영향이 없다. 064 전이면 조용히 넘어간다.
//  D-day 문자 (migration-094 · 20261110c) — 같은 매분 실행에서 dday_due → 발신번호 솔라피 등록 확인 → dday_prepare → 솔라피(설정의 D-day 발신번호) → dday_record
//    [시험 발송] { action: "dday", op: "test" } · [등록 다시 확인] { action: "dday", op: "check" } — 운영진 · 다른 문자의 발신번호(SOLAPI_SENDER)는 그대로
//  키 — sms-send 와 같은 솔라피 Secrets(SOLAPI_API_KEY · SOLAPI_API_SECRET · SOLAPI_SENDER).
//       DB 는 Supabase 가 함수에 기본으로 주는 SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 로 (이 함수 안에서만). 새로 넣을 키는 없다.
//
//  배포: 대시보드 → Edge Functions → Deploy a new function → Via Editor → 이름 note-remind → 이 파일 전체 → Deploy
//        → Verify JWT 끄기 (자동 실행은 토큰 없이 x-cron-key 로 · 「지금 다시 보내기」는 이 함수가 DB 에 직접 확인)
// ============================================================

import "../achieve/vendor/app-cls.js";                                  /* 셈 반 고르기 규칙 — 화면 assets/app-cls.js 복사본(20261229h) */
/* 앱 반이 둘 이상이면 셈 반(특강 아닌 반) 기록만 — 원본은 그대로 · 온라인 반 학생(onl · migration-256)은 그대로 (20261229i)
   저장본(rec) — 과제 현황은 lite(app-sync 가 반 정보 · 반별 달력을 같이 실음) · 루틴 우수자는 award_due 가 반 정보까지 실음(256) */
function cntView(d: any, onl = false): any { const A = (globalThis as any).AppCls; return d && typeof d === "object" && A ? A.view(d, onl) : d; }
const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const SITE = "https://marathonstudy.github.io/marathon-hub";
const SOLAPI = "https://api.solapi.com/messages/v4/send-many/detail";
const KEYS = ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_SENDER"];

function corsHeaders(origin: string | null): Record<string, string> {
  const ok = !!origin && (ALLOWED_ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  return {
    "Access-Control-Allow-Origin": ok ? origin! : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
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

const env = (k: string) => (Deno.env.get(k) ?? "").trim();

async function rpc(name: string, args: Record<string, unknown>, auth?: string, apikey?: string): Promise<Any> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: apikey || key, Authorization: auth || "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(args),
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
  const hex = Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `HMAC-SHA256 apiKey=${key}, date=${date}, salt=${salt}, signature=${hex}`;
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

/* rows → 솔라피 → 결과 기록 (바뀌지 않은 칸이 남은 줄은 보내지 않고 실패로 · 20261101m) */
async function sendRows(all: Any[], record = "note_remind_record", copy = true, keep?: (results: Any[]) => void, fromOver?: string) {
  if (!all.length) return { sent: 0, failed: 0 };
  const blocked = all.filter((r) => leftOf(r.text).length);
  /* 온라인 반 · 발송 꺼짐 (20261113b · migration-107) — 그 학생 · 그 학생만 쓰는 번호로 가는 줄은 보내지 않고 실패로 남긴다 · 107 전이면 함수가 없어 그대로 */
  const quiet: Any = await rpc("send_quiet", {}).catch(() => null);
  const qS = new Set<string>((quiet?.students || []).map(String)), qP = new Set<string>((quiet?.phones || []).map(String));
  const isQuiet = (r: Any) => (r.student_id && qS.has(String(r.student_id))) || qP.has(String(r.to ?? "").replace(/\D/g, ""));
  const quietRows = all.filter((r) => !leftOf(r.text).length && isQuiet(r));
  const rows = all.filter((r) => !leftOf(r.text).length && !isQuiet(r));
  /* D-day 문자만 설정(DB)의 발신번호로 · 다른 문자는 지금처럼 SOLAPI_SENDER (20261110c) */
  const from = (fromOver || env("SOLAPI_SENDER")).replace(/\D/g, "");
  const results: Any[] = rows.map((r) => ({ log_id: r.log_id, ok: true, error: "", message_id: "" }));
  if (rows.length) try {
    const res = await fetch(SOLAPI, {
      method: "POST",
      headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: rows.map((r) => r.kakao && r.kakao.templateId && env("SOLAPI_PFID")
          ? { to: String(r.to), from, kakaoOptions: { pfId: env("SOLAPI_PFID"), templateId: String(r.kakao.templateId), variables: r.kakao.variables || {}, disableSms: true }, customFields: { log: String(r.log_id) } }
          : { to: String(r.to), from, text: String(r.text || ""), type: r.kind === "LMS" ? "LMS" : "SMS", customFields: { log: String(r.log_id) } }),
        allowDuplicates: true, showMessageList: true,
      }),
    });
    const out: Any = await res.json().catch(() => null);
    if (!res.ok) {
      const why = (out && (out.errorMessage || out.message || out.errorCode)) || `솔라피 오류 (${res.status})`;
      results.forEach((x) => { x.ok = false; x.error = String(why).slice(0, 200); });
    } else {
      const failed = new Map<string, string>();
      (out?.failedMessageList || []).forEach((f: Any) => { const id = f?.customFields?.log; if (id) failed.set(String(id), `${f.statusCode || ""} ${f.statusMessage || ""}`.trim() || "접수 실패"); });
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
  blocked.forEach((r) => results.push({ log_id: r.log_id, ok: false, error: leftMsg(leftOf(r.text)), message_id: "" }));
  quietRows.forEach((r) => results.push({ log_id: r.log_id, ok: false, error: "온라인 반 · 발송 꺼짐", message_id: "" }));
  await rpc(record, { p_results: results }).catch(() => {});
  if (keep) keep(results);
  if (copy) await rpc("msg_copy_note", { p_rows: all.map((r) => ({ log_id: r.log_id, text: r.text, name: r.name })) }).catch(() => {});
  const sent = results.filter((x) => x.ok).length;
  return { sent, failed: results.length - sent, blocked: blocked.length };
}

/* ============================================================
   D-day 문자 (migration-094 · 20261110c) — 매일 정해진 시각(기본 06:00 · 밤 쉬기 규칙 예외) 재원 학생 본인에게 「수능 D-80 {명언}」
     dday_due → 발신번호가 솔라피에 등록됐는지 확인(10분에 한 번까지) → dday_prepare(오늘 한 번 · 학생마다 한 번) → 솔라피(D-day 발신번호) → dday_record
     등록 안 된 번호면 D-day 문자만 막고(설정 화면에 안내) 다음 확인 때 승인됐으면 그대로 보낸다 · 다른 문자의 발신번호는 그대로
   ============================================================ */
const SENDER_CHECK = "https://api.solapi.com/senderid/v1/numbers/active";
/* 'ok' · 'unregistered' · 'unknown'(확인 주소가 답하지 않음 → 보내 보고 결과로 판단) */
export async function senderState(sender: string, fetcher: typeof fetch = fetch): Promise<string> {
  const want = sender.replace(/\D/g, "");
  if (!want) return "unregistered";
  try {
    const res = await fetcher(SENDER_CHECK, { headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")) } });
    if (!res.ok) return "unknown";
    const text = JSON.stringify(await res.json().catch(() => null) ?? "");
    const nums = new Set((text.match(/0\d[\d-]{7,12}\d/g) || []).map((x) => x.replace(/\D/g, "")));
    return nums.has(want) ? "ok" : "unregistered";
  } catch { return "unknown"; }
}
const SENDER_FAIL = /발신번호|발신 번호|sender|senderid|3059|1062|1022/i;
async function ddayRun(now: string) {
  const due: Any = await rpc("dday_due", { p_now: now });
  if (!due?.due) return { reason: due?.reason || "no" };
  let state = String(due.sender_state || "unknown");
  if (due.recheck !== false) {            /* 등록 안 된 번호는 10분에 한 번만 다시 묻는다 (DB 가 정함) */
    state = await senderState(String(due.sender || ""));
    await rpc("dday_sender_set", { p_state: state, p_now: now }).catch(() => {});
  }
  if (state === "unregistered") return { reason: "unregistered" };
  const prep: Any = await rpc("dday_prepare", { p_now: now });
  const rows: Any[] = prep?.rows || [];
  if (!rows.length) return { reason: prep?.reason || "empty", nophone: prep?.nophone || 0 };
  let res: Any[] = [];
  const r = await sendRows(rows, "dday_record", true, (x) => { res = x; }, String(prep.from || due.sender || ""));
  /* 모두 발신번호 때문에 실패 — 막고, 그날 기록을 지워 승인되면 다시 */
  if (res.length && res.every((x) => !x.ok && SENDER_FAIL.test(String(x.error || "")))) {
    await rpc("dday_sender_set", { p_state: "unregistered", p_now: now }).catch(() => {});
    await rpc("dday_reset_day", { p_day: prep.day }).catch(() => {});
    return { reason: "unregistered", rows: rows.length };
  }
  return { day: prep.day, rows: rows.length, ...r, nophone: prep.nophone || 0 };
}

/* 사본 — 보낼 때가 된 것을 한 번에 (모든 발송 · sms-send · kakao-send 포함) */
async function copyFlush(now: string) {
  const due: Any = await rpc("copy_due", { p_now: now });
  const list: Any[] = due?.messages || [];
  if (!list.length || !due?.to) return { copies: 0 };
  const from = env("SOLAPI_SENDER").replace(/\D/g, "");
  const results: Any[] = list.map((m) => ({ id: m.id, ok: true, error: "", message_id: "" }));
  try {
    const res = await fetch(SOLAPI, {
      method: "POST",
      headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: list.map((m) => ({ to: String(due.to), from, text: String(m.text || ""), type: m.kind === "LMS" ? "LMS" : "SMS", customFields: { copy: String(m.id) } })),
        allowDuplicates: true, showMessageList: true,
      }),
    });
    const out: Any = await res.json().catch(() => null);
    if (!res.ok) {
      const why = (out && (out.errorMessage || out.message || out.errorCode)) || `솔라피 오류 (${res.status})`;
      results.forEach((x) => { x.ok = false; x.error = String(why).slice(0, 200); });
    } else {
      const failed = new Map<string, string>();
      (out?.failedMessageList || []).forEach((f: Any) => { const id = f?.customFields?.copy; if (id) failed.set(String(id), `${f.statusCode || ""} ${f.statusMessage || ""}`.trim() || "접수 실패"); });
      const ids = new Map<string, string>();
      (out?.messageList || []).forEach((m: Any) => { if (m?.customFields?.copy) ids.set(String(m.customFields.copy), String(m.messageId || "")); });
      results.forEach((x) => {
        if (failed.has(String(x.id))) { x.ok = false; x.error = failed.get(String(x.id)); }
        x.message_id = ids.get(String(x.id)) || "";
      });
    }
  } catch {
    results.forEach((x) => { x.ok = false; x.error = "솔라피에 연결하지 못했습니다."; });
  }
  await rpc("copy_record", { p_results: results }).catch((e) => console.error("copy_record", String((e as Error).message || e).slice(0, 160)));
  return { copies: list.length, copyFailed: results.filter((x) => !x.ok).length };
}

/* ============================================================
   수업 전 예고 (migration-056 · 20261101j) — 같은 매분 실행에서 함께 본다
     pre_remind_due → 학생마다 앱 기록(marathonstudy.com 공유 리포트)을 받아 제출 수 · 전체 수 · 밀린 날을 센다 → pre_remind_prepare(구간 문구 · 058) → 솔라피 → pre_remind_record
     밀린 과제 = 직전 수업 이후(오늘 수업이면 지난 7일 · D-7 ~ D-1) 마감이 지난 평일 과제 중 「안 냄」
       코치룸 「오늘」 칩과 같은 규칙 (assets/app-week.js — 과제 날짜 맞추기 · 과제 수정값 · 수강 시작일 · 토 · 일 안 셈 · 면제 안 셈)
     앱 링크가 없거나 앱 기록을 못 받은 학생은 판단할 수 없어 이번 분에는 보내지 않는다 (시작 전까지 매분 다시 본다)
   ============================================================ */
const APP_API = "https://marathonstudy.com/api/share/report/";
const DOWK = ["일", "월", "화", "수", "목", "금", "토"];
const isoOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const dowOf = (iso: string) => new Date(iso + "T00:00:00Z").getUTCDay();
const isWeekend = (iso: string) => { const w = dowOf(iso); return w === 0 || w === 6; };
/* 평일 수업 현강 반 규칙 (20261229e · assets/app-week.js AppWeek.restClass 와 같은 조건) — rest = 그 반 수업 요일(1 ~ 5)이면 켬 · 그 밖(토 · 일 수업 · 모름)은 null = 예전 그대로
   켜지면: 주말 = 수업 전날 하루(월요일 수업이면 일요일) · 토요일도 과제일 · 수업 요일의 강 번호 0 날 = 쉬는 날(세지 않음) */
export function restOf(day: string, data: Any = null, dow?: unknown): number | null {
  const w = isoOk(day) ? dowOf(day) : -1;
  if (!(w >= 1 && w <= 5)) return null;
  /* 반 과제 요일(classes.hw_dows · migration-257) — SQL _hy_rest_dow 가 학생마다 준 값(dow)이 있으면 그것이 먼저: null = 그 반은 기본 셈(월 ~ 금 과제 · 토 · 일 주말)
     값이 없으면(257 전) 예전 그대로 (20261229l) */
  if (dow !== undefined && !(Number(dow) >= 1 && Number(dow) <= 5)) return null;
  /* 앱 달력이 수업일(이번 · 지난 수업) 중 하나라도 강 번호 0(과제 없는 날)으로 줄 때만 켬(온라인 같이 듣는 학생 · 20261229f) — 수업일에 강 번호가 있거나 달력에 없으면 예전 그대로 (AppWeek.restDay 와 같은 기준) */
  const cal: Any[] = (data && Array.isArray(data.calendar)) ? data.calendar : [];
  const on = cal.filter((c: Any) => c && (c.date === day || c.date === addDays(day, -7)));
  return on.length && on.some((c: Any) => !(+c.order > 0)) && cal.some((c: Any) => c && +c.order > 0) ? w : null;
}
export const wkOf = (rest: number | null) => (iso: string) => rest == null ? isWeekend(iso) : dowOf(iso) === (rest + 6) % 7;
/* 수업일 day 의 레포트 과제 기간(어제까지) — 예전 D-7 ~ D-1 · 켜지면 지난 수업 다음 날 D-6 ~ D-1 (back = 몇 주 전) */
export function spanOf(day: string, rest: number | null, back = 0): [string, string] {
  return rest == null ? [addDays(day, -7 - 7 * back), addDays(day, -1 - 7 * back)] : [addDays(day, -6 - 7 * back), addDays(day, -1 - 7 * back)];
}
function kstDay(v: unknown): string {
  const x = String(v || "");
  if (/T/.test(x) && /(Z|[+-]\d\d:?\d\d)$/i.test(x)) { const t = Date.parse(x); if (!isNaN(t)) return new Date(t + 9 * 3600000).toISOString().slice(0, 10); }
  return x.slice(0, 10);
}
const TITLE_DATE = /(\d{1,2})\s*[\/.]\s*(\d{1,2})\s*(?:\(\s*[월화수목금토일]\s*\))?/;
function titleDate(title: unknown, ref: string): string {
  const m = TITLE_DATE.exec(String(title || ""));
  if (!m) return "";
  const mo = +m[1], d = +m[2];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return "";
  let y = +(String(ref || "").slice(0, 4)) || new Date().getUTCFullYear();
  const rm = +(String(ref || "").slice(5, 7)) || mo;
  if (mo - rm > 6) y--; else if (rm - mo > 6) y++;
  const iso = y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  return isoOk(iso) ? iso : "";
}
function lateOf(h: Any, date: string): boolean {
  if (h && h.late) return true;
  const sub = kstDay(h && h.submittedAt);
  return isoOk(sub) && isoOk(date) && sub > addDays(date, 1);
}
/* 앱 응답 → 달력 · 과제 기록 (app-report 의 pick 과 같은 모양) */
function appData(src: Any) {
  const cal = Array.isArray(src?.calendarData) ? src.calendarData : [];
  const hist = Array.isArray(src?.homeworkHistory) ? src.homeworkHistory : [];
  return {
    calendar: cal.filter((c: Any) => isoOk(String(c?.date ?? ""))).map((c: Any) => ({
      date: String(c.date), order: Number(c.lectureOrder) || 0, status: ["onTime", "late", "none"].includes(c.status) ? c.status : "none",
    })),
    history: hist.map((h: Any) => ({ title: String(h?.title ?? ""), order: Number(h?.lectureOrder) || 0, submittedAt: String(h?.submittedAt ?? ""), late: !!h?.isLate,
                                     correctRate: h?.correctRate == null || !isFinite(Number(h.correctRate)) ? null : Math.round(Number(h.correctRate)) })),
  };
}
/* 과제 수 — 과제 수정값을 덮고(withFix) · 과제 날짜를 맞춘(normalize) 달력에서 from ~ to 의 평일 (20261101l · migration-058)
   total = 과제가 있던 평일(면제 · 수강 시작 전 제외) · done = 낸 날(늦게 낸 것 포함) · miss = 안 낸 날(오래된 날 먼저)
   to 는 어제까지 — 오늘 과제는 마감 전이라 넣지 않는다 · 토 · 일(주중 복습)은 세지 않는다 */
/* 날짜별 상태 { 날짜: onTime | late | none | exempt } — 과제 수정값을 덮고 과제 날짜를 맞춘 달력 (hwCount · 루틴 우수자가 같이 쓴다 · 20261108i) */
export function dayMap(data: Any, fix: Record<string, string>, rest: number | null = null): Record<string, string> {
  const wk = wkOf(rest), ordered = (data?.calendar || []).some((c: Any) => c && +c.order > 0);
  const OK: Record<string, number> = { onTime: 1, late: 1, none: 1, exempt: 1 };
  const cal: Any[] = (data?.calendar || []).map((c: Any) => fix && OK[fix[c.date]] ? { ...c, status: fix[c.date], fixed: 1 } : c);
  Object.keys(fix || {}).forEach((k) => { if (isoOk(k) && OK[fix[k]] && !cal.some((c) => c.date === k)) cal.push({ date: k, order: 0, status: fix[k], fixed: 1 }); });
  const byOrder: Record<number, string> = {};
  cal.forEach((c) => { if (c.order && isoOk(c.date)) byOrder[c.order] = c.date; });
  const groups: Record<string, Any[]> = {};
  (data?.history || []).forEach((h: Any) => {
    if (!h || !h.submittedAt) return;
    let date = "";
    if (h.order && byOrder[h.order]) date = byOrder[h.order];
    else date = titleDate(h.title, kstDay(h.submittedAt));
    if (isoOk(date)) (groups[date] = groups[date] || []).push(h);
  });
  const by: Record<string, string> = {};
  cal.forEach((c) => {
    const g = groups[c.date];
    let st = c.status;
    if (rest != null && ordered && !c.fixed && isoOk(c.date) && !wk(c.date) && !(+c.order > 0)) { by[c.date] = "rest"; return; }   /* 쉬는 날 — 셈에서 빠짐 */
    if (g && !c.fixed && !wk(c.date) && (c.status === "none" || c.status === "onTime")) {
      const s2 = g.every((h) => lateOf(h, c.date)) ? "late" : "onTime";
      st = c.status === "onTime" && s2 === "onTime" ? "onTime" : s2;
    }
    by[c.date] = st;
  });
  Object.keys(groups).forEach((d) => { if (!(d in by) && !wk(d)) by[d] = "onTime"; });
  return by;
}
export function hwCount(data: Any, fix: Record<string, string>, startOn: string, from: string, to: string, rest: number | null = null): { done: number; total: number; miss: string[] } {
  const by = dayMap(data, fix, rest), wk = wkOf(rest);
  /* 과제 없는 날 (20270102d · assets/app-week.js AppWeek.noHw 와 같은 조건) — 앱 달력 강 번호 0 칸은 어느 반이든 미제출로 안 셈 · 조교가 고친 칸 · 낸 칸은 그대로
     (예전에는 1/1 같은 과제 없는 날이 과제 현황 문자 · 수업 전 예고 「밀린 과제」에 안 낸 날로 들어감 · 코치룸 · 러닝노트 · 미제출 명단 요일 줄과 숫자가 달랐음) */
  const off = new Set(((data?.calendar || []) as Any[]).filter((c: Any) => c && isoOk(String(c.date)) && !(+c.order > 0) && !(fix && fix[c.date])).map((c: Any) => String(c.date)));
  const out = { done: 0, total: 0, miss: [] as string[] };
  for (let d = from, k = 0; d <= to && k < 31; d = addDays(d, 1), k++) {
    if (wk(d) || (startOn && d < startOn)) continue;
    const st = by[d];
    if (st === "none" && off.has(d)) continue;
    if (st === "none") { out.total++; out.miss.push(d); }
    else if (st === "onTime" || st === "late") { out.total++; out.done++; }
  }
  return out;
}
export function missDays(data: Any, fix: Record<string, string>, startOn: string, from: string, to: string): string[] {
  return hwCount(data, fix, startOn, from, to).miss;
}
const mdw = (iso: string) => `${+iso.slice(5, 7)}/${+iso.slice(8, 10)}(${DOWK[dowOf(iso)]})`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/* 앱 서버가 바쁘거나 응답이 없으면 0.7초 · 1.8초 쉬었다가 2번까지 다시 (app-report 와 같다) */
/* 같은 매분 실행 안에서는 한 학생을 한 번만 부른다 (퍼펙트 배지 · 수업 전 예고가 같은 분에 같은 학생을 셈 · 20261108g) */
let TICK: Map<string, Promise<Any>> | null = null;
function fetchApp(share: string): Promise<Any> {
  if (!TICK) return fetchApp0(share);
  if (!TICK.has(share)) TICK.set(share, fetchApp0(share));
  return TICK.get(share) as Promise<Any>;
}
async function fetchApp0(share: string): Promise<Any> {
  for (let k = 0; k < 3; k++) {
    if (k) await sleep(k === 1 ? 700 : 1800);
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 10000);
      const r = await fetch(APP_API + encodeURIComponent(share), { headers: { "Accept": "application/json" }, signal: ctl.signal });
      clearTimeout(t);
      if (r.ok) return appData(await r.json());
      if (r.status !== 429 && r.status < 500) return null;
    } catch { /* 다시 */ }
  }
  return null;
}
async function preRemind(now: string) {
  const due: Any = await rpc("pre_remind_due", { p_now: now });
  const day = String(due?.day || "");
  const items: Any[] = [];
  let unknown = 0;
  for (const c of due?.classes || []) {
    const list: Any[] = c.students || [];
    for (let i = 0; i < list.length; i += 3) {             /* 앱 서버에는 3명씩만 동시에 */
      await Promise.all(list.slice(i, i + 3).map(async (s: Any) => {
        const data = s.share && /^[A-Za-z0-9_-]{8,128}$/.test(s.share) ? await fetchApp(s.share) : null;
        if (!data) { unknown++; return; }
        const rest = restOf(day, data, s.dow), [f0, t0] = spanOf(day, rest);          /* 그 반 수업 요일 기준 (20261229e) · 반 과제 요일(s.dow · 257) */
        const n = hwCount(data, s.fix || {}, s.startOn || "", f0, t0, rest);
        items.push({ id: s.id, done: n.done, total: n.total, miss: n.miss.map(mdw).join(" ") });
      }));
    }
  }
  if (!items.length) return { rows: 0, sent: 0, failed: 0, unknown };
  const prep: Any = await rpc("pre_remind_prepare", { p_now: now, p_items: items });
  const rows: Any[] = prep?.rows || [];
  const r = await sendRows(rows, "pre_remind_record");
  return { rows: rows.length, ...r, unknown };
}

/* ============================================================
   과제 현황 (migration-069 · 20261108a · 076 부터 30분 전) — 수업 30분 전 운영진에게 그 반 학생 완료율 명단
     기간 · 셈은 수업 전 예고와 같다 (D-7 ~ D-1 · hwCount · 늦게 낸 것은 냄 · 면제 · 과제 수정값 · 수강 시작일)
     저장본(rec · app-sync 가 받아 둔 lite)이 있으면 그것으로 · 없으면 앱에서 직접 · 그래도 없으면 「앱 기록 없음」
   ============================================================ */
export async function hwItems(due: Any, fetcher: (share: string) => Promise<Any> = fetchApp, fresh = false): Promise<Record<string, Any[]>> {
  const day = String(due?.day || "");
  const out: Record<string, Any[]> = {};
  for (const c of due?.classes || []) {
    const list: Any[] = c.students || [];
    if (!list.length) continue;
    const items: Any[] = [];
    for (let i = 0; i < list.length; i += 3) {
      await Promise.all(list.slice(i, i + 3).map(async (s: Any) => {
        /* fresh — 앱에서 먼저(수업 전 예고와 같은 값) · 못 받으면 저장본 (퍼펙트 배지 · 075) */
        const rv: Any = cntView(s.rec, s.onl === true);                     /* 셈 반(특강 아닌 반) 기록만 — AppCls (20261229h) */
        const saved: Any = rv && Array.isArray(rv.calendar) ? { calendar: rv.calendar, history: Array.isArray(rv.history) ? rv.history : [] } : null;
        const okShare = !!s.share && /^[A-Za-z0-9_-]{8,128}$/.test(s.share);
        let data: Any = fresh ? (okShare ? await fetcher(s.share) : null) || saved : saved;
        if (!data && !fresh && okShare) data = await fetcher(s.share);
        if (!data) { items.push({ id: s.id, known: false, done: 0, total: 0 }); return; }
        const rest = restOf(day, data, s.dow), [f0, t0] = spanOf(day, rest), [f1, t1] = spanOf(day, rest, 1);   /* 그 반 수업 요일 기준 (20261229e) · 반 과제 요일(s.dow · 257) */
        const n = hwCount(data, s.fix || {}, s.startOn || "", f0, t0, rest);
        /* 지난주 — 바로 앞의 같은 길이 기간 (D-14 ~ D-8 · 081 · 수강 시작 전이면 0개 → 「지난주 없음」) */
        const pv = hwCount(data, s.fix || {}, s.startOn || "", f1, t1, rest);
        items.push({ id: s.id, known: true, done: n.done, total: n.total, pdone: pv.done, ptotal: pv.total });
      }));
    }
    out[c.name] = items;
  }
  return out;
}
/* 주간 퍼펙트 배지 (075 · 20261108g) — 수업 전 예고가 계산되는 시각(시작 n시간 전 · 예고를 끈 반도)에 반마다 한 번
     셈은 과제 현황과 같다 (hwItems · 저장본 · 없으면 앱에서 직접) → hw_badge_save (모두 냈으면 그 주 배지 · 과제 0개는 없음) */
async function badgeRun(now: string) {
  const due: Any = await rpc("hw_badge_due", { p_now: now });
  const cls: Any[] = due?.classes || [];
  if (!cls.length) return { classes: 0 };
  const items = await hwItems(due, fetchApp, true);
  for (const c of cls) if (!items[c.name]) items[c.name] = [];     /* 학생이 없는 반도 그날 셈한 것으로 */
  const r: Any = await rpc("hw_badge_save", { p_now: now, p_items: items });
  return { classes: cls.length, perfect: r?.perfect || 0 };
}
/* ============================================================
   월간 과제 루틴 우수자 (migration-077 · 20261108i)
     매달 1일 08:00 (매분 award_due 가 그때만 학생을 준다) — 지난달 학생마다 셈 → award_save (후보만 남김 · 자동 발송 없음)
       셈은 수업 전 예고와 같다 (dayMap — 과제 수정값 · 늦게 낸 것은 냄 · 면제 뺌 · 토 · 일 안 셈 · 수강 시작일)
       연속 제출 최장 일수 — 과제가 있던 평일을 이어서 (면제 · 과제 없는 날은 건너뜀 · 안 낸 날에서 끊김)
       영역별 정답률 — 그달 과제 이름의 파트(독서-과학기술 · 현대시 …)마다 평균 · 지난달 값도 (오르면 ▲)
     코치룸 [우수자 다시 계산] { action: "award", op: "calc", month } · [보내기] { action: "award", op: "send", month } — 원장만
   ============================================================ */
const READ_PARTS = ["인문예술", "인문", "예술", "사회문화", "사회", "문화", "과학기술", "과학", "기술", "주제통합"];
const LIT_PARTS = ["현대시가", "현대시", "고전시가", "고전시", "현대소설", "고전소설", "수필", "극"];
function genreOf(name: string): string {
  const n = String(name || "").trim(), m = /^(독서|문학)\s*[-–—]/.exec(n);
  if (m) return m[1] === "독서" ? "read" : "lit";
  if (READ_PARTS.includes(n)) return "read";
  if (LIT_PARTS.includes(n)) return "lit";
  return "";
}
function cleanTitle(t: unknown): string {
  const s = String(t || "");
  return s.replace(/^\s*\[[^\]]{1,12}\]\s*/, "").replace(new RegExp("\\s*" + TITLE_DATE.source + "\\s*", "g"), " ").replace(/\s+/g, " ").trim() || s.trim();
}
/* 과제 이름의 파트 — assets/app-week.js partOf 와 같다 */
export function partOf(title: unknown): string {
  const t = cleanTitle(title);
  let m = /^(독서|문학)\s*[-–—]\s*([^\s"'“‘「『(…·,:]{1,12})\s*(.*)$/.exec(t);
  if (m) return m[2];
  m = /^([가-힣]{1,4})(?:\s+(.*)|\s*(["'“‘「『].*))?$/.exec(t);
  if (m && genreOf(m[1])) return m[1];
  return "";
}
function areaAvg(data: Any, from: string, to: string): Record<string, number> {
  const byO: Record<number, string> = {};
  (data?.calendar || []).forEach((c: Any) => { if (c?.order && isoOk(c.date)) byO[c.order] = c.date; });
  const sum: Record<string, { s: number; n: number }> = {};
  (data?.history || []).forEach((h: Any) => {
    if (!h || h.correctRate == null || !isFinite(Number(h.correctRate))) return;
    const d = h.order && byO[h.order] ? byO[h.order] : (titleDate(h.title, kstDay(h.submittedAt)) || kstDay(h.submittedAt));
    if (!isoOk(d) || d < from || d > to) return;
    const p = partOf(h.title);
    if (!p) return;
    const x = sum[p] = sum[p] || { s: 0, n: 0 };
    x.s += Number(h.correctRate); x.n++;
  });
  const out: Record<string, number> = {};
  Object.keys(sum).forEach((k) => { out[k] = Math.round(sum[k].s / sum[k].n); });
  return out;
}
/* 한 달 — 과제 수 · 낸 수 · 날짜별 상태 · 연속 제출 최장 · 영역별 정답률(지난달과 함께) */
export function monthStats(data: Any, fix: Record<string, string>, startOn: string, from: string, to: string, prevFrom: string, prevTo: string) {
  const by = dayMap(data, fix);
  const cal: Record<string, string> = {};
  let done = 0, total = 0, run = 0, streak = 0;
  for (let d = from, k = 0; d <= to && k < 32; d = addDays(d, 1), k++) {
    if (isWeekend(d) || (startOn && d < startOn)) continue;
    const st = by[d];
    if (st === "onTime" || st === "late") { total++; done++; run++; if (run > streak) streak = run; cal[d] = st; }
    else if (st === "none") { total++; run = 0; cal[d] = "none"; }
    else if (st === "exempt") cal[d] = "exempt";
  }
  const now = areaAvg(data, from, to), prev = areaAvg(data, prevFrom, prevTo);
  const areas = Object.keys(now).sort((a, b) => now[b] - now[a] || a.localeCompare(b)).map((k) => ({ name: k, rate: now[k], prev: k in prev ? prev[k] : null }));
  return { done, total, streak, cal, areas };
}
export async function awardCalc(now: string, month?: string, by?: string, fetcher: (share: string) => Promise<Any> = fetchApp) {
  const due: Any = await rpc("award_due", month ? { p_now: now, p_month: month } : { p_now: now });
  if (!due?.month) return { month: null };
  const list: Any[] = due.students || [];
  const items: Any[] = [];
  for (let i = 0; i < list.length; i += 3) {
    await Promise.all(list.slice(i, i + 3).map(async (s: Any) => {
      const rv: Any = cntView(s.rec, s.onl === true);                       /* 셈 반(특강 아닌 반) 기록만 — AppCls (20261229h) */
      let data: Any = rv && Array.isArray(rv.calendar) && rv.calendar.length ? rv : null;
      if (!data && s.share && /^[A-Za-z0-9_-]{8,128}$/.test(s.share)) data = await fetcher(s.share);
      if (!data) { items.push({ id: s.id, known: false }); return; }
      items.push({ id: s.id, known: true, ...monthStats(data, s.fix || {}, s.startOn || "", String(due.from), String(due.to), String(due.prev), addDays(String(due.from), -1)) });
    }));
  }
  const r: Any = await rpc("award_save", { p_month: due.month, p_items: items, p_by: by || "" });
  return { month: due.month, students: list.length, eligible: r?.eligible || 0, candidates: r?.candidates || 0 };
}

/* 알림톡 대체 문자 (084 · 20261108p) — 솔라피 자동 대체는 끄고, 실패한 사람만 코치룸이 링크 든 문자로
     awardSend — 루틴 우수자 줄을 보내고 알림톡 줄은 kakao_alt 에 남긴다 (바로 받지 않은 줄은 fail → 다음 분에 바로)
     altCheck — 매분 kakao_alt_due → 솔라피 결과(GET /messages/v4/list?messageId=) → kakao_alt_prepare → 실패만 문자 */
async function awardSend(rows: Any[], by: string) {
  let got: Any[] = [];
  const r = await sendRows(rows, "note_remind_record", true, (results) => { got = results; });
  const ok = new Map<string, Any>(got.map((x: Any) => [String(x.log_id), x]));
  const alts = rows.filter((w) => w.kakao && w.kakao.templateId && env("SOLAPI_PFID")).map((w) => {
    const x = ok.get(String(w.log_id)) || {};
    return { src: "award", log_id: w.log_id, student_id: w.student_id, target: w.who, to: String(w.to), text: String(w.text || ""), message_id: x.message_id || "", failed: !x.ok };
  });
  if (alts.length) await rpc("kakao_alt_put_svc", { p_rows: alts, p_by: by }).catch(() => {});
  return r;
}
const SOLAPI_LIST = "https://api.solapi.com/messages/v4/list";
/* 솔라피 메시지 상태 — 4000 받음 · 2000 · 3000 · 비어 있음 아직 · 그 밖 실패 */
export function altStatus(code: unknown): "ok" | "wait" | "fail" {
  const c = String(code ?? "").trim();
  if (c === "4000") return "ok";
  if (!c || c === "2000" || c === "3000") return "wait";
  return "fail";
}
async function altCheck(now: string) {
  const due: Any[] = (await rpc("kakao_alt_due", { p_now: now })) || [];
  if (!due.length) return { checked: 0 };
  const results: Any[] = [];
  for (const d of due) {
    if (d.state === "fail") { results.push({ id: d.id, status: "fail" }); continue; }
    try {
      const res = await fetch(SOLAPI_LIST + "?messageId=" + encodeURIComponent(String(d.message_id)), { headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")) } });
      const out: Any = await res.json().catch(() => null);
      const list: Any = out?.messageList || {};
      const m: Any = Array.isArray(list) ? list.find((x: Any) => x?.messageId === d.message_id) : list[d.message_id];
      results.push({ id: d.id, status: res.ok && m ? altStatus(m.statusCode) : "wait" });
    } catch { results.push({ id: d.id, status: "wait" }); }
  }
  const prep: Any = await rpc("kakao_alt_prepare", { p_results: results });
  const rows: Any[] = prep?.rows || [];
  const r = rows.length ? await sendRows(rows, "note_remind_record", false) : { sent: 0, failed: 0 };
  return { checked: due.length, resent: rows.length, ...r };
}
/* 레포트 업데이트 문자 (073) — 보낼 때가 된 것을 한 번에 */
async function reportUpd(now: string, week?: string, cls?: string, by?: string) {
  const prep: Any = await rpc("report_upd_prepare", week ? { p_now: now, p_site: SITE, p_week: week, p_class: cls || "", p_by: by || "" } : { p_now: now, p_site: SITE });
  const rows: Any[] = prep?.rows || [];
  const r = await sendRows(rows);
  return { reports: prep?.reports || 0, rows: rows.length, ...r };
}
async function hwStatus(now: string) {
  const due: Any = await rpc("hw_status_due", { p_now: now });
  if (!(due?.classes || []).length) return { rows: 0 };
  const items = await hwItems(due);
  if (!Object.keys(items).length) return { rows: 0 };
  const prep: Any = await rpc("hw_status_prepare", { p_now: now, p_items: items });
  const rows: Any[] = prep?.rows || [];
  const r = await sendRows(rows, "hw_status_record", false);
  return { rows: rows.length, ...r };
}
/* 로그인 토큰의 이메일 — 운영진 확인(is_staff)을 DB 가 토큰으로 한 뒤에만 쓴다 */
function jwtEmail(auth: string): string {
  try {
    const p = auth.replace(/^Bearer\s+/i, "").split(".")[1] || "";
    const j = JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((p.length + 3) % 4)));
    return String(j?.email || "").toLowerCase().slice(0, 200);
  } catch { return ""; }
}

async function handle(req: Request, cors: Record<string, string>) {
  TICK = null;
  if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ ok: false, reason: "error", message: "서버 설정을 읽지 못했습니다." }, cors);
  const body: Any = await req.json().catch(() => ({}));
  const missing = KEYS.filter((k) => !env(k));
  const cronKey = req.headers.get("x-cron-key") ?? "";

  /* 1) 매분 자동 */
  if (cronKey) {
    let okKey = false;
    try { okKey = (await rpc("note_cron_ok", { p_key: cronKey })) === true; } catch (e) {
      return json({ ok: false, reason: "nosql", message: String((e as Error).message || e).slice(0, 160) }, cors);
    }
    if (!okKey) return json({ ok: false, reason: "auth" }, cors, 403);
    if (missing.length) return json({ ok: false, reason: "nokeys", missing }, cors);       /* 키가 없으면 대상도 만들지 않는다 (같은 날 한 번 막힘이 생기지 않게) */
    const now = typeof body.now === "string" && /^\d{4}-\d{2}-\d{2}T/.test(body.now) ? body.now : new Date().toISOString();
    TICK = new Map();
    const prep: Any = await rpc("note_remind_prepare", { p_now: now, p_site: SITE });
    const rows: Any[] = prep?.rows || [];
    const r = await sendRows(rows);
    /* 과제 현황 — 069 를 아직 안 돌렸거나 오류가 나도 다른 일은 그대로 */
    let hws: Any = null;
    try { hws = await hwStatus(now); } catch (e) { hws = { error: String((e as Error).message || e).slice(0, 160) }; }
    /* 주간 퍼펙트 배지 — 수업 전 예고보다 먼저 (같은 분에 칭찬 문자 끝 한 줄) · 075 전이면 조용히 넘어간다 */
    let badge: Any = null;
    try { badge = await badgeRun(now); } catch (e) { badge = { error: String((e as Error).message || e).slice(0, 160) }; }
    /* 수업 전 예고 — 056 을 아직 안 돌렸거나 오류가 나도 필기 문자는 그대로 */
    let pre: Any = null;
    try { pre = await preRemind(now); } catch (e) { pre = { error: String((e as Error).message || e).slice(0, 160) }; }
    /* 레포트 업데이트 — 073 을 아직 안 돌렸거나 오류가 나도 다른 일은 그대로 (사본보다 먼저 · 같은 분에 사본 묶음으로) */
    let rupd: Any = null;
    try { rupd = await reportUpd(now); } catch (e) { rupd = { error: String((e as Error).message || e).slice(0, 160) }; }
    /* 루틴 우수자 — 매달 1일 08:00 지난달 후보 계산 (보내지는 않음) · 077 전이면 조용히 넘어간다 */
    let award: Any = null;
    try { award = await awardCalc(now); } catch (e) { award = { error: String((e as Error).message || e).slice(0, 160) }; }
    /* 루틴 우수자 자동 발송 — 그달 1일 10:00 (083 · 설정에서 끄면 안 감 · 그사이 원장이 고친 빼기 · 한마디 그대로) */
    let awardAuto: Any = null;
    try {
      const ap: Any = await rpc("award_auto_prepare", { p_now: now, p_site: SITE });
      const arows: Any[] = ap?.rows || [];
      awardAuto = arows.length ? { month: ap.month, students: ap.students || 0, rows: arows.length, ...(await awardSend(arows, "")) } : { month: ap?.month || null };
    } catch (e) { awardAuto = { error: String((e as Error).message || e).slice(0, 160) }; }
    /* 알림톡 대체 문자 — 실패한 사람만 링크 든 문자로 (084 전이면 조용히 넘어간다) */
    let alt: Any = null;
    if (!missing.length) { try { alt = await altCheck(now); } catch (e) { alt = { error: String((e as Error).message || e).slice(0, 160) }; } }
    /* D-day 문자 — 094 를 아직 안 돌렸거나 오류가 나도 다른 일은 그대로 (사본보다 먼저 · 같은 분에 사본) */
    let dday: Any = null;
    try { dday = await ddayRun(now); } catch (e) { dday = { error: String((e as Error).message || e).slice(0, 160) }; }
    /* 사본 — 064 를 아직 안 돌렸거나 오류가 나도 다른 일은 그대로 */
    let copy: Any = null;
    try { copy = await copyFlush(now); } catch (e) { copy = { error: String((e as Error).message || e).slice(0, 160) }; }
    return json({ ok: true, day: prep?.day, rows: rows.length, ...r, hws, badge, pre, rupd, award, awardAuto, alt, dday, copy }, cors);
  }

  /* 2) 「지금 다시 보내기」 — 로그인한 운영진 */
  const auth = req.headers.get("authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? "";
  if (body.action !== "now" && body.action !== "hwstat" && body.action !== "rupd" && body.action !== "award" && body.action !== "dday") return json({ ok: false, reason: "input" }, cors, 400);
  if (!/^Bearer\s+\S+/.test(auth) || !apikey) return json({ ok: false, reason: "login", message: "코치룸에 다시 로그인해 주세요." }, cors, 401);
  /* D-day 문자 [시험 발송](내 시험 번호로만 · 오늘 글 한 통) · [발신번호 다시 확인] — 운영진 */
  if (body.action === "dday") {
    let staff = false;
    try { staff = (await rpc("is_staff", {}, auth, apikey)) === true; } catch { staff = false; }
    if (!staff) return json({ ok: false, reason: "auth", message: "운영진 계정으로 다시 로그인해 주세요." }, cors, 403);
    if (missing.length) return json({ ok: false, reason: "nokeys", missing, message: "문자 키가 아직 다 들어가지 않았습니다 (" + missing.join(", ") + ")." }, cors);
    let st: Any;
    try { st = await rpc("dday_status", {}, auth, apikey); } catch (e) {
      return json({ ok: false, reason: "nosql", message: "migration-094 SQL 을 먼저 실행해 주세요 — " + String((e as Error).message || e).slice(0, 120) }, cors);
    }
    const sender = String(st?.cfg?.sender || "");
    if (!sender) return json({ ok: false, reason: "nosender", message: "D-day 문자 발신번호를 먼저 넣어 주세요." }, cors);
    const state = await senderState(sender);
    await rpc("dday_sender_set", { p_state: state }).catch(() => {});
    if (body.op === "check") return json({ ok: true, sender_state: state }, cors);
    if (state === "unregistered") return json({ ok: false, reason: "unregistered", message: "솔라피에 등록되지 않은 발신번호예요 · 등록 후 보낼 수 있어요" }, cors);
    const prep: Any = await rpc("dday_test_prepare", {}, auth, apikey);
    if (!prep?.ok) return json({ ok: false, reason: prep?.reason || "test", message: prep?.message || "보내지 못했습니다." }, cors);
    const rows: Any[] = prep.rows || [];
    let res: Any[] = [];
    const r = await sendRows(rows, "dday_record", false, (x) => { res = x; }, String(prep.from || sender));
    if (res.length && res.every((x) => !x.ok && SENDER_FAIL.test(String(x.error || "")))) await rpc("dday_sender_set", { p_state: "unregistered" }).catch(() => {});
    return json({ ok: r.sent > 0, ...r, results: res, text: rows[0]?.text || "", message: r.sent > 0 ? "" : (res[0]?.error || "보내지 못했습니다.") }, cors);
  }
  /* 루틴 우수자 [우수자 다시 계산] · [보내기] — 원장만 (award_list 의 owner 를 로그인 토큰으로 본다 · 077) */
  if (body.action === "award") {
    let list: Any = null;
    try { list = await rpc("award_list", {}, auth, apikey); } catch (e) {
      const m = String((e as Error).message || e);
      return json({ ok: false, reason: /Could not find|schema cache/i.test(m) ? "nosql" : "auth", message: /Could not find|schema cache/i.test(m) ? "migration-077 SQL 을 먼저 실행해 주세요." : "운영진 계정으로 다시 로그인해 주세요." }, cors, 403);
    }
    if (!list?.owner) return json({ ok: false, reason: "owner", message: "루틴 우수자 계산 · 보내기는 원장 계정만 할 수 있습니다." }, cors, 403);
    const month = String(body.month ?? "");
    if (body.op === "calc") {
      const r = await awardCalc(new Date().toISOString(), /^\d{4}-\d{2}$/.test(month) ? month + "-01" : String(list.month || "") || undefined, jwtEmail(auth));
      if (!r.month) return json({ ok: false, reason: "month", message: "계산할 달이 없습니다." }, cors);
      return json({ ok: true, ...r }, cors);
    }
    if (body.op !== "send" || !/^\d{4}-\d{2}$/.test(month)) return json({ ok: false, reason: "input", message: "달을 골라 주세요." }, cors, 400);
    if (missing.length) return json({ ok: false, reason: "nokeys", missing, message: "문자 키가 아직 다 들어가지 않았습니다 (" + missing.join(", ") + ")." }, cors);
    const prep: Any = await rpc("award_send_prepare", { p_month: month + "-01", p_by: jwtEmail(auth), p_site: SITE });
    const rows: Any[] = prep?.rows || [];
    const r = await awardSend(rows, jwtEmail(auth));
    return json({ ok: true, month: prep?.month, students: prep?.students || 0, rows: rows.length, kakao: !!prep?.kakao, ...r }, cors);
  }
  /* 레포트 업데이트 문자 [지금 보내기] — 운영진만 · 그 반 그 주 기다리는 것 (반 자동 발송을 꺼 둬도) */
  if (body.action === "rupd") {
    let staff = false;
    try { staff = (await rpc("is_staff", {}, auth, apikey)) === true; } catch { staff = false; }
    if (!staff) return json({ ok: false, reason: "auth", message: "운영진 계정으로 다시 로그인해 주세요." }, cors, 403);
    if (missing.length) return json({ ok: false, reason: "nokeys", missing, message: "문자 키가 아직 다 들어가지 않았습니다 (" + missing.join(", ") + ")." }, cors);
    const week = String(body.week ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return json({ ok: false, reason: "input", message: "주를 골라 주세요." }, cors, 400);
    try {
      const r = await reportUpd(new Date().toISOString(), week, String(body.class ?? "").slice(0, 60), jwtEmail(auth));
      return json({ ok: true, ...r }, cors);
    } catch (e) {
      return json({ ok: false, reason: "nosql", message: "migration-073 SQL 을 먼저 실행해 주세요 — " + String((e as Error).message || e).slice(0, 120) }, cors);
    }
  }
  /* 과제 현황 [미리보기] · [지금 운영진에게 보내기] — 운영진만 · 그 반 · 오늘 수업이 있는 반 */
  if (body.action === "hwstat") {
    let staff = false;
    try { staff = (await rpc("is_staff", {}, auth, apikey)) === true; } catch { staff = false; }
    if (!staff) return json({ ok: false, reason: "auth", message: "운영진 계정으로 다시 로그인해 주세요." }, cors, 403);
    const dry = body.dry === true;
    if (!dry && missing.length) return json({ ok: false, reason: "nokeys", missing, message: "문자 키가 아직 다 들어가지 않았습니다 (" + missing.join(", ") + ")." }, cors);
    const now = new Date().toISOString();
    const cls = String(body.class ?? "").slice(0, 60);
    let one: Any;
    try { one = await rpc("hw_status_class", { p_now: now, p_class: cls }); } catch (e) {
      return json({ ok: false, reason: "nosql", message: "migration-069 SQL 을 먼저 실행해 주세요 — " + String((e as Error).message || e).slice(0, 120) }, cors);
    }
    if (!one?.ok) return json({ ok: false, reason: one?.reason || "class", message: one?.message || "보낼 수 없는 반입니다." }, cors);
    const items = await hwItems(one);
    if (!items[cls]) return json({ ok: false, reason: "empty", message: "이 반에 학생이 없습니다." }, cors);
    const prep: Any = await rpc("hw_status_prepare", { p_now: now, p_items: items, p_class: cls, p_by: jwtEmail(auth), p_dry: dry });
    if (dry) return json({ ok: true, preview: (prep?.previews || [])[0] || null }, cors);
    const rows: Any[] = prep?.rows || [];
    const r = await sendRows(rows, "hw_status_record", false);
    return json({ ok: true, rows: rows.length, ...r }, cors);
  }
  if (missing.length) return json({ ok: false, reason: "nokeys", missing, message: "문자 키가 아직 다 들어가지 않았습니다 (" + missing.join(", ") + ")." }, cors);
  let prep: Any;
  try {
    prep = await rpc("note_manual_prepare", { p_class: String(body.class ?? "").slice(0, 60), p_site: SITE }, auth, apikey);
  } catch (e) {
    return json({ ok: false, reason: "prepare", message: String((e as Error).message || e).slice(0, 200) }, cors);
  }
  const rows: Any[] = prep?.rows || [];
  const r = await sendRows(rows);
  return json({ ok: true, rows: rows.length, ...r }, cors);
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, cors, 405);
  try {
    return await handle(req, cors);
  } catch (e) {
    return json({ ok: false, reason: "error", message: "필기 알림 처리 중 오류가 났습니다 — " + String((e as Error).message || e).slice(0, 160) }, cors, 200);
  }
});
