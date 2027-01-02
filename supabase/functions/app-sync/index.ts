// ============================================================
//  app-sync — 과제 기록을 서버가 미리 받아 저장 (migration-065 · 20261106h)
//
//  왜 — 코치룸 「오늘」이 열릴 때마다 브라우저가 앱 서버에 학생 수만큼 묻지 않게.
//       이 함수가 받아 app_records 에 저장하고, 화면은 저장본만 읽는다.
//  두 가지로 부른다
//    1) 5분마다 자동 (migration-066 의 pg_cron) — 헤더 x-cron-key (DB 에만 있는 값)
//       app_sync_due — 받을 차례 (진행 중인 반 30분 · 그 밖 하루 · 실패한 학생 · 밤 1~6시 쉼) 한 번에 60명까지
//    2) 코치룸 [새로고침] — { action: "refresh", students: [id] } 또는 { action: "refresh", class } · 로그인한 운영진만 · 60명까지
//  앱 서버에 무리가 가지 않게 3명씩 나눠 0.3초 쉬며 받는다. 실패한 학생은 다음 차례에 다시 (5 · 10 · 20 · 30분).
//  저장하는 것은 app-report 와 같은 모양 (제목 · 날짜 · 지각 · 정답률 · 강의 · 영역별). 사진 · 피드백 · 학생 글은 없다.
//  과제 칸 수동 수정(hw_fixes)은 건드리지 않는다.
//  20261110m — 앱 학생 기준 읽기 주소: 앱 학생 id(student_links.app_user_id · migration-102)가 있으면 GET /api/hub/student-records 로 50명씩
//    (반이 바뀌어도 그대로 · 반 여러 개는 날짜 기준으로 합침) · 실패하면 그 학생은 공유 코드로(이유는 app_records.user_fail)
//    앱 id 연결 — 공유 응답의 student.id · 없으면 GET /api/hub/find-student(이름 + 학생 번호 → 학부모 번호) · 코치룸 [다시 찾기] { action: "link", students }
//    연결된 학생은 처음 한 번 지난 주간 배지 채움(app_fill_save · 문자 · 알림톡 없음)
//    열쇠 — Supabase Secrets HUB_READ_KEY (원장님이 넣음 · 이 함수 안에서만 · 로그 · 응답 · 저장에 남기지 않음 · 없으면 예전 방식만)
//  20261111a — 옛 기록 한 번 채우기(runOld · 앱 id 학생 · 2026-01-01부터 · 수강 시작일 앞만 app_records.old · migration-104)
//  20261111b — 옛 기록 결과를 학생마다(ok · empty · none · fail · 이유 · 요청 기간 · 앱이 준 가장 이른 날짜) · 받기 방법과 상관없이 앱 id 학생 모두
//    · 실패해도 조용히 넘어가지 않음 · 동기화 기록 app_sync_runs(숫자 · 이유 코드만 · migration-105)
//    앱 연결 못 찾은 이유(번호 없음 · 번호 불일치 · 이름 불일치 · 앱 계정 없음 · 후보 여러 명 · 짐작 표시) — runLink · whyNone
//  20261113a — 옛 기록 timeout(50명 전원 · 11-13): 1명 × 한 달씩 나눠 받고 학생마다 마지막으로 받은 달을 남겨 이어서(runOldMonths · migration-106)
//    · 옛 기록은 밤 1~6시에도(평소 동기화의 밤 쉼은 그대로) · 분당 28회 한도(hubGate) · 요청마다 걸린 시간(app_hub_calls)
//    · 평소 동기화 50명 → 10명씩 · 수강 시작일이 비슷한 학생끼리 · timeout 이면 다시 묻지 않고 다음 묶음을 반으로 · 실패하면 지금처럼 공유 코드로
//  20261113b — 앱 반 목록 · 반 명단 { action: "app_classes" } · { action: "app_roster", classId } (직원만 · 앱에 주소가 없으면 noapi · 온라인 반 가져오기)
//  20261114j — 온라인 반만 듣는 학생(app_sync_due 의 online · migration-114)은 1시간마다 · 받은 뒤 주간 배지 칸(app_online_weeks · 월~금 한 주)
//    옛 기록 순서는 DB(app_old_due2)가 종강 반 → 현강 → 온라인 · 분당 28회 한도(hubGate)는 그대로
//  20261226b — 반 배정(runAssign · migration-222) — 한 시간에 한 번 · 현강 반에 이어진 앱 반 명단 → 이름 같은 학생 연결 · 이어진 반이 하나면 그 반 학생 · 여럿이면 「반 배정 필요」(코치룸 「오늘」)
//  20261219m — 앱 연결 채우기(runRosterLink · migration-182) — 하루 한 번 · 반 앱 명단 이름 · 번호가 확실할 때만 연결 · 애매하면 「연결 확인 필요」 · 명단을 열 때도
//  20261203a — 온라인 반 명단 맞추기(runRosterAuto · migration-134 · 코치룸 스위치 기본 꺼짐) — 5분 자동 실행 안에서 하루 한 번
//    적용 반의 앱 명단 → 허브에 없는 앱 학생번호만 그 반 학생으로 추가 · 기록은 숫자 · 종류만(roster_fix_log)
//  20261203b — 빈 기록 다시 받기(runStaleAuto · migration-135 · 스위치 stale 기본 꺼짐) — 지문 목록 「기록 다시 받는 중」 학생을 하루 한 번씩 직원 [다시 받기]와 같은 길로
//
//  키 — 새로 넣을 키 없음. Supabase 가 함수에 기본으로 주는 SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY (이 함수 안에서만)
//  배포: 대시보드 → Edge Functions → Deploy a new function → Via Editor → 이름 app-sync → 이 파일 전체 → Deploy
//        → Verify JWT 끄기 (자동 실행은 x-cron-key · 새로고침은 이 함수가 직원인지 DB 에 확인)
//  pick · lite 는 app-report 와 같아야 한다 — 그쪽을 고치면 여기도.
// ============================================================

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const APP_API = "https://marathonstudy.com/api/share/report/";
const AT_ONCE = 3, PAUSE_MS = 300, BUDGET_MS = 110000;
const SAVE_KB = 900, CUT_DAYS = 125;      /* 20261222i · 194 — 저장 한 번에 보내는 양 · 저장본을 자르는 날(오늘 - 125일) */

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
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
// deno-lint-ignore no-explicit-any
type Any = any;
const env = (k: string) => (Deno.env.get(k) ?? "").trim();

/* 20261222k — 보내는 JSON 다듬기: 글자를 길이로 자르다(slice) 이모지 반쪽(짝 없는 서로게이트)이 남으면
   JSON.stringify 가 「\ud83d」처럼 써 주는데 DB 앞 PostgREST 는 그런 JSON 을 못 읽어 「Empty or invalid json」으로 거절함(옛 기록 22명이 매번 실패하던 원인)
   · NUL(\u0000)은 jsonb 가 못 담음 → 둘 다 다듬음(반쪽 → �, NUL → 지움) · 보통은 그대로(빠른 길) */
const BAD_SUR = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export function cleanText(s: string): string { return s.replace(BAD_SUR, "\uFFFD").replace(/\u0000/g, ""); }
export function jsonBody(v: unknown): string {
  const s = JSON.stringify(v);
  if (!/\\u(?:d[89a-f]|0000)/i.test(s)) return s;
  return JSON.stringify(v, (_k, x) => typeof x === "string" ? cleanText(x) : x);
}
/* 20261222l — rpc 주고받은 크기(글자 수 ≈ 바이트) · 이름별(app_sync_prev_cut = 저장본 읽기 · app_sync_save = 저장) */
export const rpcIn: Record<string, number> = {}, rpcOut: Record<string, number> = {};
async function rpcText(name: string, text: string, auth?: string, apikey?: string): Promise<Any> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  rpcOut[name] = (rpcOut[name] || 0) + text.length;
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: apikey || key, Authorization: auth || "Bearer " + key, "Content-Type": "application/json" },
    body: text,
  });
  let body: Any = null;
  if (typeof (r as Any).text === "function") {
    const s = await r.text().catch(() => "");
    rpcIn[name] = (rpcIn[name] || 0) + s.length;
    try { body = s ? JSON.parse(s) : null; } catch { body = null; }
  } else body = await (r as Any).json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}
async function rpc(name: string, args: Record<string, unknown>, auth?: string, apikey?: string): Promise<Any> {
  return await rpcText(name, jsonBody(args), auth, apikey);
}
/* 20261222l · 197 — 회차 기록(fn_runs): 시작 · 단계 · 끝 · 메모리(MB) — 끝 기록이 없으면 중간에 죽은 회차(어느 단계였는지) · 197 전이면 조용히 건너뜀 */
export function memMb(): number {
  try { const m = (Deno as Any).memoryUsage?.(); return m ? Math.round(Number(m.rss || m.heapUsed || 0) / 1048576) : 0; } catch { return 0; }
}
export async function runStart(job: string): Promise<number> {
  try { return Number(await rpc("fn_run_start", { p_fn: "app-sync", p_job: job, p_mem: memMb() })) || 0; } catch { return 0; }
}
export async function runStage(id: number, stage: string) {
  if (id) await rpc("fn_run_stage", { p_id: id, p_stage: stage, p_mem: memMb() }).catch(() => 0);
}
export async function runDone(id: number, info: Any) {
  if (id) await rpc("fn_run_done", { p_id: id, p_info: info, p_mem: memMb() }).catch(() => 0);
}
/* 20261222l — 같은 일꾼(worker) 안에서 기록 받기(cron)와 곁일(side)이 겹치면 메모리 · 계산 시간을 나눠 써 둘 다 546 으로 죽음
   → 한 일꾼 안에서는 차례로(먼저 온 일이 끝나면 다음) · 다른 일꾼이면 그대로 따로 */
let isoTail: Promise<void> = Promise.resolve();
export async function isoTurn(): Promise<{ wait: number; done: () => void }> {
  const t0 = Date.now();
  let done!: () => void;
  const mine = new Promise<void>((res) => { done = res; });
  const prev = isoTail;
  isoTail = prev.then(() => mine);
  await prev;
  return { wait: Date.now() - t0, done };
}

/* ---------- app-report 와 같은 모양 ---------- */
function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
/* 풀이 시간(초) — 20261225f: 앱은 분 칸(solvingTimeMinutes) + 초 칸(solvingTimeSeconds · 0 ~ 59)으로 나눠 저장(총 = 분 × 60 + 초 · 앱 routes.ts)
   예전엔 초 칸이 있으면 초 칸만 넣어(12분 34초 → 34초) 화면이 「1분 미만」으로 버림 → 「평균 풀이 시간 —」
   초 칸이 60 이상이면 이미 총 초로 봄 · 과제 칸이 비면 문항 범위별(categoryResults) 시간을 더함 · 1초 미만 · 6시간 넘으면 없음 */
export function secOf(h: any): number {
  const m = num(h?.solvingTimeMinutes), s = num(h?.solvingTimeSeconds);
  let t = s >= 60 ? s : Math.max(0, m) * 60 + Math.max(0, s);
  if (!(t > 0) && Array.isArray(h?.categoryResults)) {
    t = h.categoryResults.reduce((a: number, r: any) => { const rm = num(r?.solvingTimeMinutes), rs = num(r?.solvingTimeSeconds); return a + (rs >= 60 ? rs : Math.max(0, rm) * 60 + Math.max(0, rs)); }, 0);
  }
  t = Math.round(t);
  return t >= 1 && t <= 6 * 3600 ? t : 0;
}

/* 항목 이름만 — 영문 · 숫자 · _ 로 된 이름 40개까지 (값 · 내용은 넣지 않는다) */
function keysOf(o: Any): string[] {
  if (!o || typeof o !== "object" || Array.isArray(o)) return [];
  return Object.keys(o).filter((k) => /^[A-Za-z0-9_]{1,40}$/.test(k)).slice(0, 40);
}
function itemKeys(list: Any): string[] {
  const set = new Set<string>();
  (Array.isArray(list) ? list.slice(0, 30) : []).forEach((x: Any) => keysOf(x).forEach((k) => set.add(k)));
  return [...set].slice(0, 40);
}
function shapeOf(src: Any) {
  return {
    top: keysOf(src).filter((k: string) => k !== "__cals"),          /* 반마다 달력(20261229h · 서버가 붙인 칸)은 앱 응답 모양에 안 넣음 — 예전 그대로 */
    stats: keysOf(src?.stats),
    classInfo: keysOf(src?.classInfo),
    student: keysOf(src?.student ?? src?.studentInfo ?? src?.user ?? src?.profile),
    lectures: itemKeys(src?.lectures),
    calendarData: itemKeys(src?.calendarData),
    categoryStats: itemKeys(src?.categoryStats),
    homeworkHistory: itemKeys(src?.homeworkHistory),
    /* 과제 안 영역별 결과의 칸 이름 (20261113d · 확인용 SQL 이 경로별로 영역 정보가 오는지 본다 · 값은 넣지 않음) */
    categoryResults: itemKeys((Array.isArray(src?.homeworkHistory) ? src.homeworkHistory : []).slice(-60).flatMap((h: Any) => (Array.isArray(h?.categoryResults) ? h.categoryResults.slice(0, 3) : []))),
  };
}

/* 맞힌 수 · 문제 수 — 앱이 줄 때만 (이름은 코치룸 미리보기 「앱이 보내는 항목 이름」에서 확인 · 20261106e) */
function countOf(h: Any, names: string[]): number | null {
  for (const k of names) {
    const v = h?.[k];
    if (typeof v === "number" && Number.isInteger(v) && v >= 0) return v;
    if (typeof v === "string" && /^\d{1,4}$/.test(v)) return Number(v);
  }
  return null;
}
const CORRECT_KEYS = ["correctCount", "correctAnswerCount", "correctAnswers", "correctNum", "correct"];
const TOTAL_KEYS = ["correctTotal", "totalQuestions", "questionCount", "totalQuestionCount", "problemCount", "quizCount", "totalCount"];
/* 과제 한 개 안의 영역별 결과 (앱 categoryResults — 「독서-과학기술 3/4 · 문학-현대시 2/3」) — 영역 이름 · 맞힌 수 · 문제 수만 (20261110l)
   앱 「영역별 정답률」(categoryStats)과 같은 재료 — 능력치 · 학습 분석이 날짜별로 다시 센다 · 맞힌 수가 비어 있는 칸은 뺀다(앱과 같음) */
/* 20261113d — 맞힌 수가 null · "" 이면 예전에는 Number(null) = 0 으로 「0개 맞힘」이 되어 능력치가 0 으로 나왔다 → 숫자(또는 숫자 글자)일 때만
   칸 이름이 조금 달라도(correct · correctAnswers · total · questionCount …) 읽는다 · 영역 이름은 category · name · categoryName */
const PART_K = ["correctCount", "correct", "correctAnswers", "correctAnswerCount", "correctNum"];
const PART_N = ["totalCount", "totalQuestions", "total", "questionCount", "count"];
export function partsOf(h: Any): { parts?: { c: string; k: number; n: number }[] } {
  const cr = Array.isArray(h?.categoryResults) ? h.categoryResults : Array.isArray(h?.categoryStats) ? h.categoryStats : [];
  const out = cr.map((r: Any) => ({ c: (String(r?.category ?? r?.name ?? r?.categoryName ?? "").trim() || "기타").slice(0, 30), k: countOf(r, PART_K), n: countOf(r, PART_N) }))
    .filter((x: Any) => x.k != null && x.n != null && x.n > 0 && x.k <= x.n).slice(0, 12);
  return out.length ? { parts: out } : {};
}
function countsOf(h: Any): { correct?: number; total?: number } {
  const c = countOf(h, CORRECT_KEYS), n = countOf(h, TOTAL_KEYS);
  return c != null && n != null && n > 0 && c <= n ? { correct: c, total: n } : {};
}

/* 앱에 등록된 학생 이름 — 흔한 자리를 차례로 (없으면 '') */
function whoOf(src: Any): string {
  const c = [src?.studentName, src?.userName, src?.student?.name, src?.studentInfo?.name, src?.user?.name,
             src?.profile?.name, src?.member?.name, src?.classInfo?.studentName, src?.name];
  const v = c.find((x) => typeof x === "string" && x.trim());
  return v ? String(v).trim().slice(0, 40) : "";
}

/* 20261117b — 앱 반 정보(구간 계산용) — 있는 칸만: 반 id · 이름 · 시작 · 종료일 · 구간 반 여부 · 환급 기준(%) · 강 번호 띄움(off)
   앱 「구간」은 shared/sections.ts calculateSections(총 일수 27일 이상 · has_sections 반만) · 판정은 getSectionOnTimeStats(구간 안 열린 숙제 중 정시 제출 비율 ≥ 기준)
   지금 앱 응답(공유 리포트 · 학생 기준 주소)의 classInfo 에는 id · title · openType 만 있어 나머지는 비어 있다 → 앱이 보내 주면 그대로 저장(.local/replit_구간요청.md) */
/* 20270102a — 반 날짜 한 곳: 앱 classInfo 의 openDate · closeDate 는 세계 표준시 시각(예: 2026-12-31T15:00:00Z = 한국 1/1 0시)
   → 시각(Z · +09:00 같은 시간대 표시)이 붙어 오면 한국 시간(UTC+9) 날짜로 · 날짜만 오면 그대로(앱 반 목록 koreanDate · 저장본)
   · 앱도 같은 규칙(routes openKST · closeKST · storage generateCalendarData) — 예전엔 앞 10글자만 잘라 시작일이 하루 앞당겨짐(윈터 반 12/31 ✕) */
export const dayStr = (v: unknown) => {
  const s = String(v ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(s)) { const t = Date.parse(s); if (Number.isFinite(t)) return new Date(t + 9 * 3600000).toISOString().slice(0, 10); }
  const d = s.slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "";
};
export function classMeta(ci: Any, off: number, rec?: Any): Any {
  if (!ci || typeof ci !== "object") return null;
  if (rec && rec.sectionStats !== undefined && ci.sectionStats === undefined) ci = { ...ci, sectionStats: rec.sectionStats };
  const o: Any = { off, id: ci.id ?? ci.classId ?? null, title: String(ci.title ?? ci.classTitle ?? "").slice(0, 80) };
  const od = dayStr(ci.openDate ?? ci.open_date), cd = dayStr(ci.closeDate ?? ci.close_date);
  if (od) o.openDate = od;
  if (cd) o.closeDate = cd;
  const hs = ci.hasSections ?? ci.has_sections;
  if (typeof hs === "boolean") o.hasSections = hs;
  const th = ci.refundThreshold ?? ci.refund_threshold;
  if (th != null && th !== "" && Number.isFinite(Number(th))) o.refundThreshold = Number(th);
  if (ci.openType) o.openType = String(ci.openType).slice(0, 20);
  /* 앱이 직접 계산한 구간 정시 제출(getSectionOnTimeStats) — 주면 그대로(숫자만) */
  const ss = ci.sectionStats ?? ci.section_stats;
  if (Array.isArray(ss)) o.sectionStats = ss.slice(0, 3).map((s: Any) => ({ section: num(s?.section), on: num(s?.onTimeCount), n: num(s?.totalCount), rate: num(s?.onTimeRate) })).filter((s: Any) => s.section >= 1 && s.section <= 3);
  if (susOf(rec)) o.sus = 1;              /* 20261209d — 앱 「클래스 정지」(반마다 student.isSuspended) — 지금 반 · 관리 대상에서 뺌 */
  return o;
}
/* 20261209d — 앱이 반마다 보내는 정지 표시: hubReport student.isSuspended(= enrollments.is_suspended · 그 반만) · 학생 계정 정지(users.suspended)는 이 값이 아님 */
export function susOf(rec: Any): boolean {
  return rec?.student?.isSuspended === true || rec?.isSuspended === true || rec?.enrollment?.isSuspended === true;
}
/* 20261121a — 「숙제 한 건」 카드 · 하루 활동 타임라인(러닝노트 · 그 학생 링크로만) — 앱이 주는데 버리던 값 + 앱이 보내 주면 받을 값
   wa · tc = 오답정리 · 지문 장악 점수(wrongAnswerScore · textComprehensionScore · 0~100 · 숫자일 때만) · g = 채점 끝(status graded · 점수가 비면 「채점 전」 판단용)
   rj = 지금 반려 상태(status rejected · 반려 사유 글은 받지 않음) · re = 반려됐다 다시 냄(앱이 resubmitted · resubmittedAt · resubmitCount 를 보내 줄 때 · Replit 1회차)
   fb · fbAt · ai · msg — 아래 20261215d(그해 1월 1일부터 · 선생님 피드백 · 마라토니 코멘트 · 학생 메시지)
   fc = 첨부 수 · sp · im · qa = 스스로 칭찬해 주고 싶은 점 · 발전하고 싶은 점 · 영상 강의 퀴즈 답변(학생 글 그대로 · 500자 · 앱이 보내 줄 때만 · 지금 공유 리포트는 빼고 보냄)
   글(sp · im · qa · fb · ai · msg)은 그해 1월 1일부터 낸 것만(저장 크기) · 점수 · 표시는 전부 */
/* 20261215d — 결산 「선생님과 주고받은 말」: 학생이 앱에서 실제로 받은 글을 그해 1월 1일부터 받는다
   fb = 선생님 피드백(teacherFeedback · 작성자 이름이 없어도 · 앱 화면도 이름 없으면 「선생님」) · HTML 은 글만(태그 · &amp; 정리) · 500자
   ai = 마라토니 코멘트(learningComment = 앱 aiFeedback · 학생 앱 「마라토니 코멘트」로 보이는 글) · 400자 — 러닝노트 결산에는 「마라톤 코치」로
   msg = 학생 메시지(studentMessage = 앱 제출 message · 학생이 선생님께 남긴 말) · 400자
   글 기간 — 그해 1월 1일부터(오늘에서 45일 전 날짜의 해 · 1 ~ 2월 중순에는 지난해 1월 1일부터) · 점수 · 표시는 전부 그대로 */
export function txtFrom(nowMs = Date.now()): string {
  const y = new Date(nowMs + 9 * 3600000 - 45 * 86400000).getUTCFullYear();
  return `${y}-01-01T00:00:00`;
}
const txtOf = (v: unknown, n = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : "");
/* 앱 피드백은 편집기 HTML — 줄바꿈만 살리고 태그를 뺀 글 */
export function plainOf(v: unknown, n = 500): string {
  if (typeof v !== "string" || !v.trim()) return "";
  const s = v.replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, "\n").replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return s.slice(0, n);
}
const scOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null);
export function hwMore(h: Any, from = txtFrom()): Any {
  const o: Any = {};
  const wa = scOf(h?.wrongAnswerScore), tc = scOf(h?.textComprehensionScore);
  if (wa != null) o.wa = wa;
  if (tc != null) o.tc = tc;
  const st = String(h?.status ?? "");
  if (st === "graded") o.g = 1;
  if (st === "rejected") o.rj = 1;
  const rc = num(h?.resubmitCount ?? h?.resubmissionCount);
  if (h?.resubmitted === true || h?.isResubmitted === true || rc > 0 || (typeof h?.resubmittedAt === "string" && h.resubmittedAt)) o.re = 1;
  if (Array.isArray(h?.files) && h.files.length) o.fc = Math.min(99, h.files.length);
  const recent = typeof h?.submittedAt === "string" && h.submittedAt >= from;
  if (recent) {
    const fb = plainOf(h?.teacherFeedback);
    if (fb) {
      o.fb = fb;
      const at = String(h?.teacherFeedbackUpdatedAt ?? h?.feedbackAt ?? h?.gradedAt ?? "");
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at)) o.fbAt = at.slice(0, 25);
    }
    const ai = plainOf(h?.learningComment ?? h?.marathonyComment, 400), msg = plainOf(h?.studentMessage ?? h?.message, 400);
    if (ai) o.ai = ai;
    if (msg) o.msg = msg;
    const sp = txtOf(h?.selfPraise ?? h?.self_praise), im = txtOf(h?.improvement), qa = txtOf(h?.quizAnswer ?? h?.quiz_answer);
    if (sp) o.sp = sp;
    if (im) o.im = im;
    if (qa) o.qa = qa;
  }
  return o;
}
/* 강의 한 줄 — 영상 · 필기노트를 처음 연 시각(앱이 보내 줄 때만 · Replit 1회차 · 지금은 없음) */
function lecMore(l: Any): Any {
  const o: Any = {};
  const va = String(l?.videoOpenedAt ?? l?.videoCompletedAt ?? ""), na = String(l?.noteOpenedAt ?? l?.materialOpenedAt ?? "");
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(va)) o.va = va.slice(0, 25);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(na)) o.na = na.slice(0, 25);
  if (typeof l?.noteOpenedAt === "string" || l?.noteOpenedAt === null) o.nk = 1;     /* 앱이 필기노트 칸을 보냄(안 열었으면 0회로 셈) */
  return o;
}
/* 20270101g — 먼 미래 빈 칸 빼기(디스크 I/O) — 앱이 반 종료일(2028년까지)까지 날마다 「안 낸 날」(none) 칸을 줘서 학생마다 기록이 커졌다
   저장할 때 오늘 + FUT_DAYS(62일) 뒤의 none 칸은 뺀다(낸 칸은 그대로) · 가까운 미래 칸은 남김 — 이번 달 · 다음 달 「남은 숙제」(SQL 216 환급 구간)
   · 이번 주 주말 어휘 칸(DayCell) · 수업 전 과제 현황이 앞으로 올 강 번호를 읽음 · pick(받은 기록) · mergeRecent(저장본과 합친 기록) 두 곳에서 */
export const FUT_DAYS = 62;
export function futLim(): string { return addDaysIso(kstToday(), FUT_DAYS); }
export function trimFut(list: Any, lim = futLim()): Any[] {
  return (Array.isArray(list) ? list : []).filter((c: Any) => !(String(c?.date ?? "") > lim && c?.status !== "onTime" && c?.status !== "late"));
}
/* 20270101h — 정규 반 기간 밖 「안 낸 날」 칸 빼기(한 곳) — 지금 반 정보(classes)의 정규 반(정지 · 덤 반 제외) 어느 기간에도 들지 않는 날의 none 칸은 저장하지 않음
   · 기간 = 반 기간 규칙(monthSpan · 「N월」 반은 그 달 1일 ~ 말일 · SQL _mh_span 과 같음) · 강 번호가 있는 칸(order > 0)은 앱 날짜(openDate ~ closeDate) 안이어도 남김(「1 ~ 2월」 같은 긴 반)
   · 낸 칸(onTime · late)은 어떤 경우에도 그대로 · 정규 반이 없거나(덤 반뿐 · 모두 정지) 날짜 없는 정규 반이 있으면 아무것도 안 뺌(예전 그대로)
   · 예전 저장본에 남은 칸(강 번호 0 · 정지한 반 · 지난 덤 반 · 다시 받은 범위 앞)이 합치기(mergeRecent)에서 살아남아 12/28 ~ 31 ✕ 가 되던 것
   · pick(받은 기록 · 옛 기록 달마다 · oldMonthOf 는 그달 반 정보로) · mergeRecent(저장본과 합친 기록) 두 곳 · SQL migration-267 _cal_span_keep 과 같은 규칙 */
export function regSpans(classes: Any): Any[] | null {
  const cl = (Array.isArray(classes) ? classes : []).filter((c: Any) => c && typeof c === "object" && !c.sus && !auxCls(c));
  if (!cl.length) return null;
  const out: Any[] = [];
  for (const c of cl) {
    const ao = dayStr(c.appOpenDate ?? c.openDate), ac = dayStr(c.appCloseDate ?? c.closeDate);
    if (!ao && !ac) return null;
    const ms = monthSpan(monthOfName(c.title ?? c.classTitle), c.openDate ?? ao, c.closeDate ?? ac);
    out.push({ mo: ms.open || ao, mc: ms.close || ac, ao, ac });
  }
  return out;
}
export function inSpans(c: Any, sp: Any[]): boolean {
  const d = String(c?.date ?? ""), o = num(c?.order);
  return sp.some((s: Any) => ((!s.mo || d >= s.mo) && (!s.mc || d <= s.mc)) || (o > 0 && (!s.ao || d >= s.ao) && (!s.ac || d <= s.ac)));
}
export function spanClean(d: Any): Any {
  if (!d || typeof d !== "object") return d;
  const sp = regSpans(d.classes);
  if (!sp) return d;
  const keep = (c: Any) => c?.status === "onTime" || c?.status === "late" || inSpans(c, sp);
  const out: Any = { ...d };
  if (Array.isArray(d.calendar)) out.calendar = d.calendar.filter(keep);
  if (Array.isArray(d.cals)) out.cals = d.cals.map((x: Any) => x && Array.isArray(x.cal) ? { ...x, cal: x.cal.filter(keep) } : x);
  return out;
}
/* 앱 달력 칸 → 저장 모양 { date, order, status } (calendar · cals 같은 모양) */
export function calOf(list: Any): Any[] {
  return trimFut(list)
    .filter((c: Any) => /^\d{4}-\d{2}-\d{2}$/.test(String(c?.date ?? "")))
    .map((c: Any) => ({ date: String(c.date), order: num(c.lectureOrder), status: ["onTime", "late", "none"].includes(c.status) ? c.status : "none" }))
    .sort((a: Any, b: Any) => a.date.localeCompare(b.date));
}
export function pick(src: Any) {
  const st = src?.stats ?? {};
  const lectures = Array.isArray(src?.lectures) ? src.lectures : [];
  const cal = Array.isArray(src?.calendarData) ? src.calendarData : [];
  const cats = Array.isArray(src?.categoryStats) ? src.categoryStats : [];
  const hist = Array.isArray(src?.homeworkHistory) ? src.homeworkHistory : [];
  /* 과제 기록 — 제목 · 날짜 · 지각 여부 · 정답률 · 강 번호 · 점수 · 사람이 쓴 피드백 · 학생 글(hwMore · 20261121a · 사진 주소는 넘기지 않는다). 오래된 것부터 */
  const hw = hist
    .slice()
    .sort((a: Any, b: Any) => String(a?.submittedAt ?? "").localeCompare(String(b?.submittedAt ?? "")))
    .slice(-2000)
    .map((h: Any) => ({
      title: String(h?.title ?? "").slice(0, 200),
      order: num(h?.lectureOrder),
      /* 숙제 id · 강 안 순서 — 강 하나에 숙제가 여럿이면 지문 목록에 모두 · 같은 숙제는 한 번 (20261120d) */
      ...(num(h?.id) > 0 ? { id: num(h.id) } : {}),
      ...(h?.itemOrder != null && Number.isFinite(Number(h.itemOrder)) ? { io: num(h.itemOrder) } : {}),
      submittedAt: String(h?.submittedAt ?? ""),
      late: !!h?.isLate,
      correctRate: h?.correctRate == null ? null : Math.round(num(h.correctRate)),
      ...countsOf(h),
      ...partsOf(h),
      /* DAY 번호 · 풀이 시간(초) — 앱 공유 리포트의 lectureDay · 풀이 시간은 secOf(분 × 60 + 초 · 20261225f) · 있을 때만 (20261117c) */
      ...(num(h?.lectureDay) > 0 ? { day: num(h.lectureDay) } : {}),
      ...(secOf(h) > 0 ? { sec: secOf(h) } : {}),
      /* 퀴즈 — 답을 냈는지(참 · 거짓)만 · 글은 넘기지 않는다 · 앱이 보낼 때만 (20261117b) */
      ...(typeof h?.quizAnswered === "boolean" ? { quiz: h.quizAnswered } : (h?.quizAnswer ?? h?.quiz_answer) != null ? { quiz: String(h?.quizAnswer ?? h?.quiz_answer).trim() !== "" } : {}),
      ...hwMore(h),
    }));

  /* 선생님 피드백 — 사람(작성자 이름이 있는 것)이 쓴 teacherFeedback 최근 2개만 · 200자까지 · AI 피드백(learningComment · aiFeedback)은 받지 않는다 (20261117c · 온라인 학부모 화면) */
  const fb = hist
    .filter((h: Any) => plainOf(h?.teacherFeedback, 200) !== "")     /* 20261215d — 작성자 이름이 없어도(앱 화면도 「선생님」) · HTML 은 글만 */
    .sort((a: Any, b: Any) => String(b?.gradedAt ?? b?.submittedAt ?? "").localeCompare(String(a?.gradedAt ?? a?.submittedAt ?? "")))
    .slice(0, 2)
    .map((h: Any) => ({ at: String(h?.gradedAt ?? h?.submittedAt ?? "").slice(0, 10), title: String(h?.title ?? "").slice(0, 60), t: plainOf(h.teacherFeedback, 200) }));
  return spanClean({                                    /* 20270101h — 정규 반 기간 밖 안 낸 날 칸 뺌 */
    classTitle: String(src?.classInfo?.title ?? ""),
    fb,
    ax: AX,                                    /* 20270101f — 덤 반(체험 · 조건달성형) 규칙으로 합친 기록(mergeClasses · needsAx) */
    tv: 2,                                     /* 20261215d — 글을 새 규칙(그해 1월 1일부터 · 선생님 피드백 · 마라토니 코멘트 · 학생 메시지)으로 받은 기록 · 코치룸 ③ 피드백 다시 받기는 이 표시가 없는 학생만 */
    classes: (Array.isArray(src?.__classes) ? src.__classes : [classMeta(src?.classInfo, 0, src)]).filter(Boolean),
    /* 20261209d — 앱에서 「클래스 정지」된 반 — classes 에 넣지 않고(요약표 · 구간 · 러닝노트가 반으로 세지 않게) 이름만 따로(같이 듣는 반 · 점검이 코치룸 반과 맞춰 뺌) */
    ...(Array.isArray(src?.__sus) && src.__sus.length ? { susCls: src.__sus } : {}),
    who: whoOf(src),
    stats: {
      submissionRate: Math.round(num(st.homeworkSubmissionRate)),
      onTimeRate: Math.round(num(st.onTimeSubmissionRate)),
      lectureRate: Math.round(num(st.lectureCompletionRate)),
      totalSubmitted: num(st.totalSubmitted),
      totalHomework: num(st.totalHomework),
      totalOnTime: num(st.totalOnTime),
      totalCompleted: num(st.totalCompleted),
      totalVideos: num(st.totalVideos),
    },
    /* 20261229h — 반이 둘 이상이면 반마다 달력을 따로도 저장(cals · 강 번호는 합친 달력과 같은 띄움 값) — 합친 달력(calendar)은 날짜마다 한 칸뿐이라
       셈 반(국어 마라톤) 달력과 특강 달력이 섞임 · 셈 반 고르기는 화면 AppCls.view · SQL _mh_cnt(migration-254) 한 규칙 · 특강 달력도 그대로 보관 */
    ...(Array.isArray(src?.__cals) && src.__cals.length > 1 ? { cals: src.__cals.map((x: Any) => ({ off: num(x.off), cal: calOf(x.cal) })) } : {}),
    calendar: trimFut(cal)                                   /* 20270101g — 먼 미래 빈 칸 뺌 */
      .filter((c: Any) => /^\d{4}-\d{2}-\d{2}$/.test(String(c?.date ?? "")))
      .map((c: Any) => ({
        date: String(c.date),
        order: num(c.lectureOrder),
        status: ["onTime", "late", "none"].includes(c.status) ? c.status : "none",
      })),
    categories: cats.map((c: Any) => ({
      name: String(c?.category ?? ""),
      rate: Math.round(num(c?.correctRate)),
      count: num(c?.count),
    })).filter((c: Any) => c.name),
    lectures: lectures.map((l: Any) => ({
      order: num(l?.order),
      title: String(l?.title ?? ""),
      videosDone: num(l?.completedVideos),
      videosTotal: num(l?.totalVideos),
      hwSubmitted: num(l?.submittedHomework),
      hwOnTime: num(l?.onTimeHomework),
      hwTotal: num(l?.totalHomework),
      ...lecMore(l),
    })),
    /* 앱이 점수 칸을 보냄(비어 있으면 「채점 전」) · 20261121a */
    ...(hist.some((h: Any) => h && typeof h === "object" && ("wrongAnswerScore" in h || "textComprehensionScore" in h)) ? { sk: 1 } : {}),
    history: hw,
    recent: hw.slice().reverse().slice(0, 10),
    shape: shapeOf(src),
  });
}

/* 「오늘」 첫 화면용 — 날짜별 제출 · 강의 · 과제 기록 중 최근 120일만 (통계 · 영역별 · shape 는 뺀다) */
export function lite(full: Any) {
  const cut = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
  const cal = (full.calendar || []).filter((c: Any) => c.date >= cut);
  const orders = new Set(cal.map((c: Any) => c.order));
  return {
    who: full.who || "",
    classTitle: full.classTitle || "",          /* 앱 클래스 이름 — 반 카드 「앱 클래스」 · 클래스 바뀜 알림 (20261101p · migration-060) */
    calendar: cal,
    lectures: (full.lectures || []).filter((l: Any) => orders.has(l.order)).map((l: Any) => ({ order: l.order, title: l.title, videosDone: l.videosDone, videosTotal: l.videosTotal })),
    history: (full.history || []).filter((h: Any) => orders.has(h.order) || String(h.submittedAt).slice(0, 10) >= cut)
      .map((h: Any) => ({ title: h.title, order: h.order, submittedAt: h.submittedAt, late: h.late })),
    ...liteCls(full, cut),
  };
}
/* 앱 반이 둘 이상(국어 마라톤 + 문법 특강)이면 반 정보(제목 · off) · 반별 달력(cals · 120일)도 — 코치룸 「오늘」 · 수업 전 과제 현황 · 주간 노트가 저장본에서도
   셈 반만 고르게(AppCls.view · SQL _mh_cnt 가 읽음 · 20261229i) · 반이 하나면 아무것도 더하지 않음(예전 모양 그대로) · assets/app-cls.js AppCls.keep 과 같은 모양 */
function liteCls(full: Any, cut: string): Any {
  const cl: Any[] = Array.isArray(full?.classes) ? full.classes.filter(Boolean) : [];
  if (cl.length < 2) return {};
  const meta = (c: Any) => ({ title: String(c?.title ?? c?.classTitle ?? "").slice(0, 120), off: c?.off, ...(c?.sus ? { sus: c.sus } : {}) });
  const sus: Any[] = Array.isArray(full?.susCls) ? full.susCls.filter(Boolean).map(meta) : [];
  const cals: Any[] = (Array.isArray(full?.cals) ? full.cals : []).filter((x: Any) => x && x.off != null && Array.isArray(x.cal))
    .map((x: Any) => ({ off: x.off, cal: x.cal.filter((c: Any) => c && String(c.date) >= cut) }));
  return { classes: cl.map(meta), ...(sus.length ? { susCls: sus } : {}), ...(cals.length ? { cals } : {}) };
}


const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/* 왕 후보 · 제출물 보기용 (20261110i · 099 · 20261110j · 100) — 최근 120일 낸 과제의 제출물 주소(이미지 · PDF · 8개) · 앱 점수(wrongAnswerScore · textComprehensionScore)만
   학생 글 · 파일 이름은 넣지 않는다 · 사진은 주소만(복사하지 않음) · app_records.subs(직원 · 서버만)
   20261118b — 온라인 「우수 수행」(migration-120 hub_best · 그 학생 것만 · 점수 높은 3개): DAY 번호 · 사람이 쓴 선생님 피드백(작성자 이름이 있는 teacherFeedback · 200자) · AI 피드백은 받지 않는다 */
const SUB_IMG = /^image\/(jpe?g|png|webp|gif)$/i;
/* 20261120d — 우수 수행 사진(앱 /api/hub/submission-file?submissionId=…&index=… · online-best 함수)용으로 제출 id(sub) · 파일 순서(i · 앱 files 배열 그대로) ·
   정답 수(k · n · AI 선정 이유 재료) · 숙제 id 도 · 앱이 나중에 url 없이 「개수 · index · name · type」만 보내도(Replit 요청서 1회차) 파일 칸을 남긴다(이름은 받지 않음) */
const SUB_URL = /^(\/(objects|uploads)\/|https:\/\/(www\.)?marathonstudy\.com\/)/;
function subFileOk(x: Any): boolean {
  const t = String(x?.type ?? "").toLowerCase(), u = typeof x?.url === "string" ? x.url : "";
  const typeOk = SUB_IMG.test(t) || t === "application/pdf";
  if (u) return u.length <= 400 && SUB_URL.test(u) && (typeOk || (!t && /\.(jpe?g|png|webp|gif|pdf)(\?|$)/i.test(u)));     /* PDF 도 (20261110j · 대표 쪽 미리보기) */
  return typeOk;                                                                                                        /* 주소 없이 index · type 만 */
}
export function subsOf(src: Any) {
  const cut = new Date(Date.now() - 120 * 86400000).toISOString();
  const hist = Array.isArray(src?.homeworkHistory) ? src.homeworkHistory : [];
  const sc = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null);
  return hist
    .filter((h: Any) => typeof h?.submittedAt === "string" && h.submittedAt >= cut)
    .map((h: Any) => ({
      title: String(h?.title ?? "").slice(0, 200),
      order: num(h?.lectureOrder),
      submittedAt: String(h.submittedAt),
      wa: sc(h?.wrongAnswerScore),
      tc: sc(h?.textComprehensionScore),
      ...(num(h?.submissionId) > 0 ? { sub: num(h.submissionId) } : {}),
      ...(num(h?.id) > 0 ? { id: num(h.id) } : {}),
      ...(() => { const c = countsOf(h); return c.total ? { k: c.correct, n: c.total } : {}; })(),
      ...(num(h?.lectureDay) > 0 ? { day: num(h.lectureDay) } : {}),
      ...(typeof h?.teacherFeedback === "string" && h.teacherFeedback.trim() && typeof h?.feedbackAuthorName === "string" && h.feedbackAuthorName.trim()
        ? { fb: String(h.teacherFeedback).trim().slice(0, 200) } : {}),
      files: (Array.isArray(h?.files) ? h.files : [])
        .map((x: Any, i: number) => ({ x, i: x && Number.isInteger(Number(x.index)) && Number(x.index) >= 0 ? Number(x.index) : i }))
        .filter((y: Any) => y.x && typeof y.x === "object" && subFileOk(y.x))
        .slice(0, 8).map((y: Any) => ({ ...(typeof y.x.url === "string" && y.x.url ? { url: String(y.x.url) } : {}), type: String(y.x?.type ?? ""), i: y.i })),
    }))
    .slice(-200);
}

/* 한 명 — 앱 서버가 바쁘거나 응답이 없으면 0.7초 · 1.8초 쉬었다가 2번까지 다시 */
async function fetchShare(share: string): Promise<Any> {
  let last: Any = { ok: false, reason: "upstream" };
  for (let k = 0; k < 3; k++) {
    if (k) await sleep(k === 1 ? 700 : 1800);
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 10000);
      const r = await fetch(APP_API + encodeURIComponent(share), { headers: { "Accept": "application/json" }, signal: ctl.signal });
      clearTimeout(t);
      if (r.status === 404) return { ok: false, reason: "expired" };
      if (r.ok) { const raw = await r.json(); const data = pick(raw); const uid = num(raw?.student?.id); return { ok: true, src: "share", data, lite: lite(data), subs: subsOf(raw), ...(() => { const pstat = photoStat(); return { photos: photosOf(raw, pstat), pstat }; })(), ...(uid > 0 ? { uid } : {}) }; }
      last = { ok: false, reason: r.status === 429 || r.status === 503 ? "busy" : "upstream" };
    } catch (e) {
      last = { ok: false, reason: (e as Error)?.name === "AbortError" ? "timeout" : "upstream" };
    }
  }
  return last;
}
/* ============================================================
   영역 정보 채우기 (20261113d) — 받은 경로에 과제 안 영역별 결과(parts)가 없으면 다른 경로에서 같은 과제의 것만 가져와 붙인다
     학생 기준 주소로 받았는데 최근 4주 과제에 영역 정보가 없으면 → 공유 코드(그 반 리포트)로
     공유 코드로 받았는데(학생 기준 주소 실패) 없으면 → 학생 기준 주소로 그 학생 1명 × 최근 4주만 (짧게 물어 timeout 을 피함)
     같은 과제 = 제출 시각 + 제목 (없으면 제목 + 한국 날짜) · 영역 · 맞힌 수 · 문제 수만 · 한 번에 PARTS_MAX 명까지
   ============================================================ */
const PARTS_DAYS = 28, PARTS_MAX = 6;
function kstDay0(v: unknown): string { const t = Date.parse(String(v ?? "")); return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : ""; }
/* 최근 n일 낸 과제 중 영역 정보가 없는 것 수 */
export function partsMissing(data: Any, days = PARTS_DAYS): number {
  const cut = addDaysIso(kstToday(), -(days - 1));
  return (data?.history || []).filter((h: Any) => h && h.submittedAt && kstDay0(h.submittedAt) >= cut && !(Array.isArray(h.parts) && h.parts.length)).length;
}
/* src 의 영역 정보를 dst 의 같은 과제에 붙인다 — 붙인 과제 수 */
export function fillParts(dst: Any, src: Any): number {
  const a = new Map<string, Any>(), b = new Map<string, Any>();
  (src?.history || []).forEach((h: Any) => {
    if (!h || !(Array.isArray(h.parts) && h.parts.length)) return;
    a.set(String(h.submittedAt) + "|" + String(h.title ?? ""), h);
    b.set(String(h.title ?? "") + "|" + kstDay0(h.submittedAt), h);
  });
  if (!a.size) return 0;
  let n = 0;
  (dst?.history || []).forEach((h: Any) => {
    if (!h || !h.submittedAt || (Array.isArray(h.parts) && h.parts.length)) return;
    const s = a.get(String(h.submittedAt) + "|" + String(h.title ?? "")) || b.get(String(h.title ?? "") + "|" + kstDay0(h.submittedAt));
    if (!s) return;
    h.parts = s.parts.map((p: Any) => ({ c: p.c, k: p.k, n: p.n }));
    if (h.correct == null && s.correct != null && s.total != null) { h.correct = s.correct; h.total = s.total; }
    n++;
  });
  return n;
}

/* ============================================================
   최근 것만 받아 합치기 (20261222h · migration-193 · 방법 A)
   저장본(data)이 있는 학생은 최근 RECENT_DAYS(14)일만 받는다 · 밤 1 ~ 6시는 NIGHT_DAYS(60)일(빠진 것 보정)
   합치는 규칙 — 과제(history)는 숙제 id(없으면 제출 시각 + 제목)로 덮어쓰기 · 달력은 날짜로 · 강의는 (반 id + 반 안 회차)로 덮어쓰기
                 받은 범위 밖의 저장본은 그대로 · 범위 안이라도 새로 안 온 것은 지우지 않음(지우는 일은 드물고 잃는 쪽이 더 나쁨)
   강 번호 — 반이 여럿이면 반마다 1000씩 띄움(mergeClasses) · 받은 반 수가 저장본과 다르면 띄움 값이 달라지므로 반 id 로 저장본 값에 맞춤
   통계(stats) · 영역(categories) — 앱이 범위로 달력을 줄이지 않았으면(범위 앞 날짜가 같이 옴) 새 값 · 줄였으면 합친 강의에서 다시 셈 · 영역은 저장본
   ============================================================ */
export const RECENT_DAYS = 14, NIGHT_DAYS = 60;
type OffRow = { id: string; off: number };
function offRows(cs: Any): OffRow[] {
  return (Array.isArray(cs) ? cs : []).filter((c: Any) => c && c.id != null && c.id !== "").map((c: Any) => ({ id: String(c.id), off: num(c.off) }))
    .sort((a: OffRow, b: OffRow) => a.off - b.off);
}
/* 새로 받은 강 번호 → 저장본 강 번호 */
export function orderMapper(freshCls: Any, oldCls: Any, newOff: Map<string, number> = new Map()) {
  const fr = offRows(freshCls), od = new Map<string, number>(offRows(oldCls).map((r) => [r.id, r.off]));
  if (!fr.length || !od.size) return (o: number) => o;
  return (o: number) => {
    if (!(o > 0)) return o;
    let c: OffRow | null = null;
    for (const r of fr) if (r.off <= o) c = r;
    if (!c) return o;
    const to = od.has(c.id) ? od.get(c.id)! : newOff.get(c.id);
    return to == null ? o : o - c.off + to;
  };
}
export function histKey(h: Any): string {
  return num(h?.id) > 0 ? "i" + num(h.id) : "t" + String(h?.submittedAt ?? "") + "|" + String(h?.title ?? "");
}
/* 20261222l — 앱이 범위를 무시하고 달력 · 강의를 전체로 줘도(whole) 하루 한 번(그날 첫 회차 · _fullDay)만 전체 반영
   그 밖 회차(light)는 범위 안 달력 날짜 · 그 날짜와 범위 안 과제에 걸린 강의 · 과제 기록만 반영(통계는 합친 강의로 다시 셈 · 영역은 저장본) */
export function lightFresh(fresh: Any, from: string): Any {
  if (!fresh || typeof fresh !== "object" || !from) return fresh;
  const cal = (Array.isArray(fresh.calendar) ? fresh.calendar : []).filter((c: Any) => String(c?.date ?? "") >= from);
  const ords = new Set<number>();
  cal.forEach((c: Any) => { if (num(c?.order) > 0) ords.add(num(c.order)); });
  (Array.isArray(fresh.history) ? fresh.history : []).forEach((h: Any) => { if (String(h?.submittedAt ?? "") >= from && num(h?.order) > 0) ords.add(num(h.order)); });
  const lectures = (Array.isArray(fresh.lectures) ? fresh.lectures : []).filter((l: Any) => ords.has(num(l?.order)));
  const out: Any = { ...fresh, calendar: cal, lectures };
  delete out.stats; delete out.categories;
  return out;
}
export function isWhole(fresh: Any, from: string): boolean {
  return !!from && (Array.isArray(fresh?.calendar) ? fresh.calendar : []).some((c: Any) => String(c?.date ?? "") < from);
}
/* 20270101f — 덤 반(auxCls) 규칙 전에 저장된 기록 — 덤 반과 정규 반이 같이 있고 ax 표시가 없으면 한 번 처음부터 다시 받아 고침(runList redo) */
export function needsAx(d: Any): boolean {
  if (!d || typeof d !== "object" || num(d.ax) >= AX) return false;
  const cl = (Array.isArray(d.classes) ? d.classes : []).filter((c: Any) => c && typeof c === "object" && !c.sus);
  return cl.some(auxCls) && cl.some((c: Any) => !auxCls(c));
}
/* 반 정보 → 덤 반 강 번호 가르기 — 강 번호는 그 반 띄움 값(off)보다 큰 첫 반(app-cls.js offOf 와 같음) · 정규 반이 없으면 가르지 않음 */
export function auxOrder(classes: Any, susCls?: Any): (o: number) => boolean {
  const cl = (Array.isArray(classes) ? classes : []).filter((c: Any) => c && typeof c === "object" && !c.sus && c.off != null);
  if (!cl.some(auxCls) || !cl.some((c: Any) => !auxCls(c))) return () => false;
  const offs = cl.concat((Array.isArray(susCls) ? susCls : []).filter((c: Any) => c && c.off != null)).map((c: Any) => num(c.off)).sort((a: number, b: number) => a - b);
  const ax = new Set<number>(cl.filter(auxCls).map((c: Any) => num(c.off)));
  return (o: number) => {
    if (!(num(o) > 0)) return false;
    let b: number | null = null;
    for (const f of offs) if (f < num(o)) b = f;
    return b != null && ax.has(b);
  };
}
/* 저장본에서 덤 반의 「안 낸 날」 칸 빼기 — 합친 달력(강 번호로 그 반을 아는 칸) · 반별 달력(cals)의 덤 반 칸 · 낸 날 칸은 그대로 */
export function auxClean(d: Any): Any {
  if (!d || typeof d !== "object") return d;
  const isAx = auxOrder(d.classes, d.susCls);
  const axOff = new Set<number>((Array.isArray(d.classes) ? d.classes : []).filter((c: Any) => c && !c.sus && c.off != null && auxCls(c)).map((c: Any) => num(c.off)));
  if (!needsAx({ classes: d.classes })) return d;
  const out: Any = { ...d };
  if (Array.isArray(d.calendar)) out.calendar = d.calendar.filter((c: Any) => submitted(c) || !isAx(num(c?.order)));
  if (Array.isArray(d.cals)) out.cals = d.cals.map((x: Any) => x && axOff.has(num(x.off)) && Array.isArray(x.cal) ? { ...x, cal: x.cal.filter(submitted) } : x);
  return out;
}
export function mergeRecent(old: Any, fresh: Any, from: string, light = false, redo = false): Any {
  if (!old || typeof old !== "object" || !Array.isArray(old.history)) return fresh;
  if (!fresh || typeof fresh !== "object") return old;
  if (light) fresh = lightFresh(fresh, from);
  if (redo) old = auxClean(old);                                           /* 20270101f — 덤 반 규칙으로 처음부터 다시 받을 때 */
  /* 반 — 저장본 반은 띄움 값 그대로 · 새 반은 맨 뒤 띄움 값 다음(1000씩) · 정지된 반(새 susCls)은 빼고 · 이번에 안 온 지난 반은 남김 */
  const oldCls: Any[] = Array.isArray(old.classes) ? old.classes : [], frCls: Any[] = Array.isArray(fresh.classes) ? fresh.classes : [];
  const sus = new Set<string>((Array.isArray(fresh.susCls) ? fresh.susCls : []).map((c: Any) => String(c?.id ?? "")));
  const usedOff = [...offRows(oldCls), ...offRows(old.susCls)].map((r) => r.off);
  let nextOff = (usedOff.length ? Math.max(...usedOff) : 0) + 1000;
  const oldIds = new Set<string>(offRows(oldCls).map((r) => r.id).concat(offRows(old.susCls).map((r) => r.id)));
  const newOff = new Map<string, number>();
  offRows(frCls).forEach((r) => { if (!oldIds.has(r.id)) { newOff.set(r.id, nextOff); nextOff += 1000; } });
  const oldOffById = new Map<string, number>([...offRows(old.susCls), ...offRows(oldCls)].map((r) => [r.id, r.off]));
  const mo = oldCls.length || (Array.isArray(old.susCls) && old.susCls.length) ? orderMapper(frCls, [...oldCls, ...(Array.isArray(old.susCls) ? old.susCls : [])], newOff) : (o: number) => o;
  const frById = new Map<string, Any>(frCls.filter((c: Any) => c && c.id != null).map((c: Any) => [String(c.id), c]));
  const classes = oldCls.filter((c: Any) => !sus.has(String(c?.id ?? ""))).map((c: Any) => {
    const f = frById.get(String(c?.id ?? ""));
    return f ? { ...f, off: num(c.off) } : c;
  });
  frCls.forEach((c: Any) => { const k = String(c?.id ?? ""); if (k && newOff.has(k)) classes.push({ ...c, off: newOff.get(k) }); });
  if (!oldCls.length && frCls.length) classes.splice(0, classes.length, ...frCls);
  const susCls = (Array.isArray(fresh.susCls) ? fresh.susCls : []).map((c: Any) => {
    const k = String(c?.id ?? ""); return oldOffById.has(k) ? { ...c, off: oldOffById.get(k) } : newOff.has(k) ? { ...c, off: newOff.get(k) } : c;
  });
  /* 달력 — 날짜로 */
  const cal = new Map<string, Any>();
  (Array.isArray(old.calendar) ? old.calendar : []).forEach((c: Any) => { if (c && c.date) cal.set(String(c.date), c); });
  const frCal: Any[] = Array.isArray(fresh.calendar) ? fresh.calendar : [];
  frCal.forEach((c: Any) => { if (c && c.date) cal.set(String(c.date), { ...c, order: mo(num(c.order)) }); });
  /* 20270101f — 처음부터 다시 받은 범위(from 부터) 안에서 새 기록에 없는 날의 「안 낸 날」 칸은 뺌(덤 반이 만든 칸 · 낸 날 칸은 그대로) */
  if (redo && from) { const fd = new Set<string>(frCal.map((c: Any) => String(c?.date ?? ""))); Array.from(cal.keys()).forEach((k) => { if (k >= from && !fd.has(k) && !submitted(cal.get(k))) cal.delete(k); }); }
  /* 반마다 달력(cals · 20261229h) — 저장본 반은 그대로 · 새 반 칸은 맞춘 띄움 값으로 · 날짜로 새것이 덮음 · 이번에 안 온 반 · 날짜는 남김 */
  const cm = new Map<number, Map<string, Any>>();
  (Array.isArray(old.cals) ? old.cals : []).forEach((x: Any) => {
    if (!x || !Array.isArray(x.cal)) return;
    const m = cm.get(num(x.off)) || new Map<string, Any>(); x.cal.forEach((c: Any) => { if (c && c.date) m.set(String(c.date), c); }); cm.set(num(x.off), m);
  });
  (Array.isArray(fresh.cals) ? fresh.cals : []).forEach((x: Any) => {
    if (!x || !Array.isArray(x.cal)) return;
    const to = mo(num(x.off) + 1) - 1, m = cm.get(to) || new Map<string, Any>();
    x.cal.forEach((c: Any) => { if (c && c.date) m.set(String(c.date), { ...c, order: num(c.order) > 0 ? mo(num(c.order)) : 0 }); });
    cm.set(to, m);
  });
  const lim = futLim();                                                   /* 20270101g — 저장본에 남은 먼 미래 빈 칸도 뺌 */
  const cals = Array.from(cm.entries()).sort((a, b) => a[0] - b[0]).map(([off, m]) => ({ off, cal: trimFut(Array.from(m.values()).sort((a: Any, b: Any) => String(a.date).localeCompare(String(b.date))), lim) }));
  /* 강의 — (반 + 회차) = 맞춘 강 번호로 */
  const lec = new Map<number, Any>();
  (Array.isArray(old.lectures) ? old.lectures : []).forEach((l: Any) => lec.set(num(l?.order), l));
  const frLec: Any[] = Array.isArray(fresh.lectures) ? fresh.lectures : [];
  frLec.forEach((l: Any) => { const o = mo(num(l?.order)); lec.set(o, { ...l, order: o }); });
  /* 과제 — 숙제 id(없으면 제출 시각 + 제목)로 */
  const hist = new Map<string, Any>();
  old.history.forEach((h: Any) => hist.set(histKey(h), h));
  (Array.isArray(fresh.history) ? fresh.history : []).forEach((h: Any) => hist.set(histKey(h), { ...h, order: mo(num(h?.order)) }));
  const history = Array.from(hist.values()).sort((a: Any, b: Any) => String(a?.submittedAt ?? "").localeCompare(String(b?.submittedAt ?? ""))).slice(-2000);
  const lectures = Array.from(lec.values()).sort((a: Any, b: Any) => num(a?.order) - num(b?.order));
  /* 앱이 달력을 범위로 줄였는지 — 범위 앞 날짜가 같이 왔으면 안 줄인 것(통계 · 영역도 전체 값) */
  const whole = !!from && frCal.some((c: Any) => String(c?.date ?? "") < from);
  let stats = old.stats || fresh.stats;
  if (whole && fresh.stats) stats = fresh.stats;
  else {
    const t = { totalSubmitted: 0, totalHomework: 0, totalOnTime: 0, totalCompleted: 0, totalVideos: 0 };
    const axL = auxOrder(classes, susCls);                                  /* 20270101f — 덤 반 강의 숙제 수는 전체 숫자에 안 보탬(mergeClasses 와 같음) */
    lectures.filter((l: Any) => !axL(num(l?.order))).forEach((l: Any) => { t.totalSubmitted += num(l?.hwSubmitted); t.totalHomework += num(l?.hwTotal); t.totalOnTime += num(l?.hwOnTime); t.totalCompleted += num(l?.videosDone); t.totalVideos += num(l?.videosTotal); });
    const pct = (a: number, b: number) => (b > 0 ? Math.round(a * 100 / b) : 0);
    if (t.totalHomework > 0 || t.totalVideos > 0)
      stats = { submissionRate: pct(t.totalSubmitted, t.totalHomework), onTimeRate: pct(t.totalOnTime, t.totalHomework), lectureRate: pct(t.totalCompleted, t.totalVideos), ...t };
  }
  /* 선생님 피드백 최근 2개 — 둘을 합쳐 최근 순 */
  const fbSeen = new Set<string>();
  const fb = [...(Array.isArray(fresh.fb) ? fresh.fb : []), ...(Array.isArray(old.fb) ? old.fb : [])]
    .filter((f: Any) => { const k = String(f?.at ?? "") + "|" + String(f?.title ?? ""); if (fbSeen.has(k)) return false; fbSeen.add(k); return true; })
    .sort((a: Any, b: Any) => String(b?.at ?? "").localeCompare(String(a?.at ?? ""))).slice(0, 2);
  const out: Any = {
    ...old, ...fresh,
    fb, classes, stats,
    calendar: trimFut(Array.from(cal.values()).sort((a: Any, b: Any) => String(a.date).localeCompare(String(b.date))), lim),
    categories: whole && Array.isArray(fresh.categories) && fresh.categories.length ? fresh.categories : (old.categories || fresh.categories || []),
    lectures, history,
    recent: history.slice().reverse().slice(0, 10),
  };
  if (susCls.length) out.susCls = susCls; else delete out.susCls;
  if (cals.length > 1) out.cals = cals; else delete out.cals;
  if (old.sk || fresh.sk) out.sk = 1;
  if (old.old !== undefined && fresh.old === undefined) out.old = old.old;
  return spanClean(out);                                                    /* 20270101h — 저장본에 남은 정규 반 기간 밖 안 낸 날 칸도 뺌 */
}
/* 제출물 목록(subs · 최근 120일 · 200개) — 받은 범위 것은 새것으로 · 나머지는 저장본 */
export function mergeSubs(old: Any, fresh: Any): Any[] {
  const cut = new Date(Date.now() - 120 * 86400000).toISOString();
  const m = new Map<string, Any>();
  const key = (s: Any) => num(s?.sub) > 0 ? "s" + num(s.sub) : num(s?.id) > 0 ? "i" + num(s.id) : "t" + String(s?.submittedAt ?? "") + "|" + String(s?.title ?? "");
  (Array.isArray(old) ? old : []).forEach((s: Any) => m.set(key(s), s));
  (Array.isArray(fresh) ? fresh : []).forEach((s: Any) => {
    const k = key(s), o = m.get(k);
    /* 새 주소가 파일 주소를 안 주면 저장본 파일을 그대로 (king_subs_save 규칙과 같음) */
    m.set(k, o && Array.isArray(o.files) && o.files.length && !(Array.isArray(s.files) && s.files.length) ? { ...s, files: o.files } : s);
  });
  return Array.from(m.values()).filter((s: Any) => String(s?.submittedAt ?? "") >= cut)
    .sort((a: Any, b: Any) => String(a?.submittedAt ?? "").localeCompare(String(b?.submittedAt ?? ""))).slice(-200);
}

/* 받기 (20261110m) — 앱 id 가 있는 학생은 새 주소로 50명씩(묶음 사이 1.5초) · 없으면 공유 코드로 3명씩
   새 주소가 실패하면(403 · 429 · 오류 · 그 학생 없음) 그 학생은 공유 코드로 받고 이유를 남긴다(user_fail) · 공유 코드도 없으면 실패
   시간이 모자라면 남은 학생은 다음 차례로 (next_try 10분) · 묶음마다 저장 (중간에 끊겨도 받은 것은 남는다) */
export async function runList(list: Any[], started = Date.now(), opt: { days?: number; rid?: number } = {}) {
  const out = { saved: 0, failed: 0, left: 0, reasons: {} as Record<string, number>, user: 0, fallback: 0, filled: 0, userWhy: {} as Record<string, number>,
                parts: { tried: 0, got: 0, share: 0, user: 0 }, onlineWeeks: 0, photo: photoStat(), photoAdded: 0,
                win: 0, full: 0, winDays: num(opt.days), noPrev: 0, saveErr: 0, solo: 0,
                /* 20261222l — 학생당 받는 양 나눠 보기: 최근 창(win) · 처음(full) 응답 바이트 · 범위 무시(wide) · 범위 안만 반영(light) · 바뀐 게 없어 저장 건너뜀(same) · 칸별 크기 표본 */
                rxWin: 0, rxFull: 0, wide: 0, light: 0, same: 0, redo: 0, part: { n: 0, cal: 0, lec: 0, hw: 0, other: 0 } };   /* 20261222h — 최근 것만 받아 합친 학생 · 처음이라 수강 시작일부터 받은 학생 · 창(일) */
  /* 20261209f — 앱 학생번호는 있는데 공유 토큰이 비어 있는 학생 · 그 학생 앱 반 번호(받은 기록의 classes) — 코치룸 [새로고침]이 그 반 명단에서 토큰을 채움(fillMissingShare)
     숨김 칸(펼치기 · 기록 · 응답에 안 나감 · 앱 번호만) */
  Object.defineProperty(out, "noShare", { value: [] as Any[], enumerable: false });
  const onl =new Set<string>(list.filter((x: Any) => x && x.online).map((x: Any) => String(x.id)));     /* 온라인 반만 듣는 학생 (app_sync_due · 114) */
  /* 영역 정보 채우기 (20261113d) — 한 번에 PARTS_MAX 명 · 시간이 모자라면 건너뜀 */
  let userStop = false;
  const partsFrom = async (r: Any, x: Any, way: "share" | "user", why = "") => {
    if (!r?.ok || !r.data || out.parts.tried >= PARTS_MAX || Date.now() - started > BUDGET_MS * 0.6 || !partsMissing(r.data)) return;
    let src: Any = null;
    if (way === "share") {
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(String(x.share || ""))) return;
      out.parts.tried++;
      const s = await fetchShare(String(x.share));
      if (s.ok) { src = s.data; if (Array.isArray(s.photos) && s.photos.length) r.photos = (Array.isArray(r.photos) ? r.photos : []).concat(s.photos); }   /* 20261220a — 공유 코드 사진도 쌓음 */
    } else {
      if (!(num(x.uid) > 0) || !hubKey() || userStop || /^http40[13]$/.test(why) || why === "busy") return;
      out.parts.tried++;
      const t = kstToday(), g = await fetchUsers([num(x.uid)], addDaysIso(t, -PARTS_DAYS), t, "parts");
      if (!g.ok) userStop = true;                                       /* 1명 × 4주도 안 되면 이번 차례에는 더 묻지 않음 (timeout 이 쌓이지 않게) */
      const recs = g.ok ? g.by.get(num(x.uid)) : null;
      if (recs && recs.length) src = pick(mergeClasses(recs));
    }
    const n = src ? fillParts(r.data, src) : 0;
    if (n) { out.parts.got += n; out.parts[way]++; }
  };
  const userList = list.filter((x: Any) => num(x.uid) > 0 && hubKey());
  const shareList = list.filter((x: Any) => !(num(x.uid) > 0 && hubKey()));
  const save = async (results: Any[]) => {
    results.forEach((r: Any) => {
      if (r.ok) out.saved++;
      else { out.failed++; out.reasons[r.reason] = (out.reasons[r.reason] || 0) + 1; console.error("app-sync fail", r.reason); }
    });
    /* 20261222i · 194 — 한 번에 보내는 양을 SAVE_KB 안으로(큰 학생은 혼자) · 한 묶음이 실패해도 다른 묶음은 저장 */
    const rows = results.map(({ subs: _s, days: _d, fill: _f, photos: _p, ...x }: Any) => x);
    let chunk: Any[] = [], strs: string[] = [], len = 0;
    const flush = async () => {
      if (!chunk.length) return;
      const c = chunk, ss = strs; chunk = []; strs = []; len = 0;
      try {
        const res: Any = await rpcText("app_sync_save", '{"p_results":[' + ss.join(",") + "]}");
        out.same += num(res?.same);
        return;
      } catch (e) { console.error("app-sync save", short(e)); }
      /* 묶음 저장이 실패하면(시간 · 크기 초과) 한 명씩 · 그래도 안 되면 그 학생만 「save_err」 실패로(5분 뒤부터 다시 · 다른 학생은 저장) */
      for (const x of c) {
        try { const res: Any = await rpc("app_sync_save", { p_results: [x] }); out.same += num(res?.same); }
        catch (e) {
          out.saveErr++; if (x.ok) { out.saved--; out.failed++; out.reasons.save_err = (out.reasons.save_err || 0) + 1; }
          await rpc("app_sync_save", { p_results: [{ id: x.id, ok: false, reason: "save_err" }] }).catch(() => 0);
          console.error("app-sync save1", short(e));
        }
      }
    };
    for (const x of rows) {
      const s = jsonBody(x), l = s.length;
      if (chunk.length && len + l > SAVE_KB * 1024) await flush();
      chunk.push(x); strs.push(s); len += l;
    }
    rows.length = 0;
    await flush();
    /* 20261220a — 사진은 받을 때마다 기간 제한 없이 sub_files 에 더함(같은 주소면 건너뜀 · 지우지 않음) · 186 전이면 함수가 없어 조용히 넘어감 */
    const photoRows = results.filter((x: Any) => x.ok && Array.isArray(x.photos) && x.photos.length).map((x: Any) => ({ id: x.id, photos: x.photos }));
    if (photoRows.length) out.photoAdded += Number(await rpc("sub_files_add", { p_rows: photoRows }).catch(() => 0)) || 0;
    /* 왕 후보용 사진 주소 · 앱 점수 (099 전이면 함수가 없어 조용히 넘어간다) · 새 주소가 제출물 주소를 주지 않으면 있던 것을 그대로 둔다 */
    const subRows = results.filter((x: Any) => x.ok && Array.isArray(x.subs) && (x.src !== "user" || x.subs.some((h: Any) => h.files && h.files.length))).map((x: Any) => ({ id: x.id, subs: x.subs }));
    if (subRows.length) await rpc("king_subs_save", { p_rows: subRows }).catch(() => 0);
    /* 지난 주간 배지 채움 — 연결된 학생 한 번 (102 · 문자 · 알림톡 없음) */
    for (const x of results.filter((y: Any) => y.ok && y.fill && Array.isArray(y.days))) {
      const n = await rpc("app_fill_save", { p_student: x.id, p_days: x.days }).catch(() => 0);
      out.filled += Number(n) || 0;
    }
    /* 온라인 반만 듣는 학생 — 수업 요일이 없으니 월~금 한 주로 주간 배지 칸 (20261114j · migration-114 · 114 전이면 함수가 없어 조용히 넘어감) */
    for (const x of results.filter((y: Any) => y.ok && onl.has(String(y.id)) && y.data)) {
      const n = await rpc("app_online_weeks", { p_student: x.id, p_days: Array.isArray(x.days) ? x.days : daysOf(x.data) }).catch(() => 0);
      out.onlineWeeks += Number(n) || 0;
    }
  };
  /* 20261222h — 저장본이 있는 학생은 최근 opt.days 일만 받아 저장본에 합친다(mergeRecent) · 저장본이 없으면(처음) 예전처럼 수강 시작일부터
     193 전이면(app_sync_has 없음) 예전처럼 모두 수강 시작일부터 */
  const has = new Set<string>();
  if (num(opt.days) > 0 && userList.length) {
    try { const h: Any = await rpc("app_sync_has", { p_ids: userList.map((x: Any) => x.id) }); (Array.isArray(h) ? h : []).forEach((id: Any) => has.add(String(id))); }
    catch (e) { console.error("app-sync has", short(e)); }
  }
  const winFrom = num(opt.days) > 0 ? addDaysIso(kstToday(), -(num(opt.days) - 1)) : "";
  /* 20261222i · 194 — 저장본 중 CUT_DAYS(125일 · 화면 가벼운 기록 120일 + 여유) 앞 과제는 주고받지 않고 DB 안에서 붙임(_app_hist_splice) */
  const today0 = kstToday(), cut = winFrom && winFrom < addDaysIso(today0, -CUT_DAYS) ? winFrom : addDaysIso(today0, -CUT_DAYS);
  const retry = (x: Any) => num(x?.try) > 0;                          /* 뽑혔는데 끝내지 못한 적이 있는 학생 — 한 명씩 따로 · 맨 뒤 */
  const winAll = userList.filter((x: Any) => has.has(String(x.id)));
  const winList = winAll.filter((x: Any) => !retry(x));
  /* 20261113a — 한 번에 USER_AT_ONCE 명(10) · 수강 시작일이 비슷한 학생끼리 묶어 기간을 짧게 · timeout 이 나면 다음 묶음은 반으로(1명까지) */
  const fullAll = userList.filter((x: Any) => !has.has(String(x.id))).sort((a: Any, b: Any) => String(b.start || "").localeCompare(String(a.start || "")));
  const fullList = fullAll.filter((x: Any) => !retry(x));
  /* 20270101f — 다섯째 묶음 redo: 덤 반 규칙 전 저장본(needsAx)은 수강 시작일부터 다시 받아 저장본과 합침(덤 반 「안 낸 날」 칸을 빼고) · 최근 창 묶음에서 옮겨 옴 */
  const groups: [Any[], boolean, boolean, boolean][] = [[winList, true, false, false], [fullList, false, false, false],
    [winAll.filter(retry), true, true, false], [fullAll.filter(retry), false, true, false], [[], true, false, true]];
  out.solo = groups[2][0].length + groups[3][0].length;
  let size = USER_AT_ONCE;
  for (let gi = 0; gi < groups.length; gi++) for (let i = 0, grp = groups[gi][0], win = groups[gi][1], solo = groups[gi][2], redo = groups[gi][3]; i < grp.length;) {
    if (Date.now() - started > BUDGET_MS) { for (let k = gi; k < groups.length; k++) out.left += (k === gi ? grp.length - i : groups[k][0].length); gi = groups.length; break; }
    let part = grp.slice(i, i + (solo ? 1 : size));
    i += part.length;
    if (opt.rid) await runStage(opt.rid, (redo ? "redo " : win ? "win " : "full ") + (solo ? "solo " : "") + i + "/" + grp.length);
    /* 합칠 저장본 — 못 읽으면 이번 묶음은 건너뜀(다음 차례 · 저장본을 새 범위만으로 덮지 않게) */
    const prev = new Map<string, Any>();
    if (win) {
      try {
        let p: Any;
        try { p = await rpc("app_sync_prev_cut", { p_ids: part.map((x: Any) => x.id), p_cut: cut }); }
        catch (_e) { p = await rpc("app_sync_prev", { p_ids: part.map((x: Any) => x.id) }); }      /* 194 전 — 예전처럼 통째로 */
        (Array.isArray(p) ? p : []).forEach((y: Any) => { if (y && y.id && y.data) prev.set(String(y.id), y); });
      }
      catch (e) { console.error("app-sync prev", short(e)); out.left += part.length; continue; }
      if (!redo) {
        const rd = part.filter((x: Any) => needsAx(prev.get(String(x.id))?.data));
        if (rd.length) { groups[4][0].push(...rd); out.redo += rd.length; part = part.filter((x: Any) => !rd.includes(x)); if (!part.length) continue; }
      }
    }
    const f0 = fromOf(part), from = win && !redo && winFrom > f0 ? winFrom : f0;
    const rx0 = hubBytes.sync || 0;
    const got = await fetchUsers(part.map((x: Any) => num(x.uid)), from, kstToday());
    if (win) out.rxWin += (hubBytes.sync || 0) - rx0; else out.rxFull += (hubBytes.sync || 0) - rx0;
    if (!got.ok && got.reason === "timeout") size = Math.max(1, Math.floor(size / 2));
    const results: Any[] = [];
    for (const x of part) {
      const recs = got.ok ? got.by.get(num(x.uid)) : null;
      const pv = win ? prev.get(String(x.id)) : null;
      if (win && !pv) { out.noPrev++; out.left++; continue; }
      if (recs && recs.length) {
        if (win && out.part.n < 5) { out.part.n++; partSize(recs, out.part); }
        got.by.delete(num(x.uid));
        const raw = mergeClasses(recs), got1 = pick(raw), today = kstToday();
        const wide = !!pv && isWhole(got1, from), light = !!pv && !redo && pv.data?._fullDay === today;
        if (wide) out.wide++;
        if (light) out.light++;
        const data = pv ? mergeRecent(pv.data, got1, from, light, redo) : got1;
        if (pv && !light) data._fullDay = today;
        if (pv && typeof pv.cut === "string" && pv.cut) { data._cut = pv.cut; delete data.histN; }   /* 194 — 자른 날 앞 과제는 저장 때 DB 가 붙임 */
        if (pv) out.win++; else out.full++;
        if (!shareTok(x.share)) { const cs = shareClassIds(data); if (cs.length) (out as Any).noShare.push({ uid: num(x.uid), cls: cs }); }
        const r: Any = { id: x.id, ok: true, src: "user", data, subs: pv ? mergeSubs(pv.subs, subsOf(raw)) : subsOf(raw), photos: photosOfRecs(recs, out.photo), fill: !!x.fill, days: daysOf(data) };
        await partsFrom(r, x, "share");                                 /* 학생 기준 주소에 영역 정보가 없으면 공유 코드에서 (20261113d) */
        results.push({ ...r, lite: lite(data) });
        out.user++;
        continue;
      }
      const why = got.ok ? "notfound" : got.reason;
      out.userWhy[why] = (out.userWhy[why] || 0) + 1;                 /* 학생 기준 주소로 못 받은 이유 (동기화 기록 · 105) */
      if (/^[A-Za-z0-9_-]{8,128}$/.test(String(x.share || ""))) {
        const r = await fetchShare(String(x.share));
        await partsFrom(r, x, "user", why);                             /* 공유 코드에 영역 정보가 없으면 학생 기준 주소 1명 × 4주로 (20261113d) */
        results.push({ id: x.id, ...r, user_fail: why, fill: false });
        out.fallback++;
      } else results.push({ id: x.id, ok: false, reason: "user_" + why, user_fail: why });
    }
    await save(results);
    if (i < grp.length || gi < groups.length - 1) await sleep(USER_PAUSE_MS);
  }
  for (let i = 0; i < shareList.length; i += AT_ONCE) {
    if (Date.now() - started > BUDGET_MS) { out.left += shareList.length - i; break; }
    const part = shareList.slice(i, i + AT_ONCE).filter((x: Any) => /^[A-Za-z0-9_-]{8,128}$/.test(String(x.share || "")));
    const results = await Promise.all(part.map(async (x: Any) => ({ id: x.id, ...(await fetchShare(String(x.share))) })));
    await save(results);
    if (i + AT_ONCE < shareList.length) await sleep(PAUSE_MS);
  }
  return out;
}

/* ============================================================
   앱 학생 기준 읽기 주소 (20261110m) — 서버 열쇠는 Supabase Secrets HUB_READ_KEY (이 함수 안에서만 · 로그 · 응답에 남기지 않음)
   ============================================================ */
const APP_BASE = APP_API.replace(/\/api\/share\/report\/?$/, "");
const USER_AT_ONCE = 10, USER_PAUSE_MS = 1500, MAX_DAYS = 400;     /* 50 → 10 (20261113a · 50명 · 긴 기간을 한 번에 물어 timeout) */
function hubKey(): string { return env("HUB_READ_KEY"); }
function kstToday(): string { return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); }
function addDaysIso(d: string, n: number): string { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
/* 기간 — 묶음 학생 중 가장 이른 수강 시작일부터(없으면 1년) · 앱 한도 400일 */
function fromOf(part: Any[]): string {
  const t = kstToday(), lim = addDaysIso(t, -(MAX_DAYS - 1));
  const st = part.map((x: Any) => String(x.start || "")).filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()[0] || addDaysIso(t, -364);
  return st < lim ? lim : st;
}
/* 분당 30회 한도 (20261113a) — 지난 60초 안에 HUB_PER_MIN 번 물었으면 가장 오래된 요청이 60초를 넘길 때까지 기다린다 (찾기 · 받기 · 옛 기록 모두) */
const HUB_PER_MIN = 28, HUB_TIMEOUT_MS = 25000;
const hubTimes: number[] = [];
async function hubGate() {
  for (;;) {
    const now = Date.now();
    while (hubTimes.length && now - hubTimes[0] >= 60000) hubTimes.shift();
    if (hubTimes.length < HUB_PER_MIN) { hubTimes.push(now); return; }
    await sleep(60000 - (now - hubTimes[0]) + 50);
  }
}
/* 요청마다 걸린 시간 (106 · app_hub_calls) — 종류 · 학생 수 · 날짜 수 · ms · 성공 · 이유 코드만 (주소 · 이름 · 열쇠 값 없음) · 함수 끝에 한 번에 저장 */
const hubCalls: Any[] = [];
export const hubBytes: Record<string, number> = {};
function dayCount(from: string, to: string): number {
  const a = Date.parse(from + "T00:00:00Z"), b = Date.parse(to + "T00:00:00Z");
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? Math.round((b - a) / 86400000) + 1 : 0;
}
async function flushCalls() {
  if (!hubCalls.length) return;
  const rows = hubCalls.splice(0, hubCalls.length);
  await rpc("app_hub_log", { p_rows: rows }).catch(() => 0);       /* 106 전이면 함수가 없어 그냥 넘어간다 */
}
/* 반 목록 · 반 명단은 앱이 따로 분당 10회 제한 (Replit 작업 #33) → 우리는 분당 9회 (20261113h) */
const ROSTER_PER_MIN = 9;
const rosterTimes: number[] = [];
async function rosterGate() {
  for (;;) {
    const now = Date.now();
    while (rosterTimes.length && now - rosterTimes[0] >= 60000) rosterTimes.shift();
    if (rosterTimes.length < ROSTER_PER_MIN) { rosterTimes.push(now); return; }
    await sleep(60000 - (now - rosterTimes[0]) + 50);
  }
}
async function hubGet(path: string, meta: { kind?: string; students?: number; days?: number } = {}): Promise<{ ok: boolean; status: number; body: Any; ms: number; retry?: number; ctype?: string }> {
  await hubGate();
  if (meta.kind === "classes" || meta.kind === "roster") await rosterGate();
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), HUB_TIMEOUT_MS);
  const t0 = Date.now();
  const log = (ok: boolean, reason: string) => hubCalls.push({ kind: meta.kind || "find", students: meta.students || 0, days: meta.days || 0, ms: Date.now() - t0, ok, reason });
  try {
    const r = await fetch(APP_BASE + path, { headers: { "Accept": "application/json", "x-hub-key": hubKey() }, signal: ctl.signal });
    /* 20261222h — 받은 크기(글자 수 ≈ 바이트)를 종류별로 셈 · 동기화 기록에 KB 로 (check-app-sync-1222.sql 「학생당 평균 받은 KB」) */
    let body: Any = null;
    if (typeof (r as Any).text === "function") {
      const txt = await r.text().catch(() => "");
      hubBytes[meta.kind || "find"] = (hubBytes[meta.kind || "find"] || 0) + txt.length;
      try { body = txt ? JSON.parse(txt) : null; } catch { body = null; }
    } else body = await (r as Any).json().catch(() => null);
    const ok = r.ok && !(body && body.ok === false);
    log(ok, ok ? "" : failWhy(r.status, body));
    const ra = Number(r.headers?.get?.("retry-after") ?? "");
    return { ok, status: r.status, body, ms: Date.now() - t0, retry: Number.isFinite(ra) && ra > 0 ? Math.min(600, Math.round(ra)) : undefined, ctype: String(r.headers?.get?.("content-type") ?? "").slice(0, 40) };
  } catch (e) {
    log(false, (e as Error)?.name === "AbortError" ? "timeout" : "upstream");
    throw e;
  } finally { clearTimeout(t); }
}
function failWhy(status: number, body: Any): string {
  if (status === 401 || status === 403) return "http" + status;
  if (status === 429) return "busy";
  const rs = String(body?.reason ?? "").toLowerCase().replace(/[^a-z_]/g, "").slice(0, 20);
  return rs || (status ? "http" + status : "upstream");
}
/* 학생마다 반 기록 목록 — 응답 모양이 조금 달라도 읽는다 ({ students | records | data | results: [{ userId, classes | enrollments | records }] } · 학생 id 를 열쇠로 한 모양 · 반 한 개짜리) */
export function recordsByUser(j: Any): Map<number, Any[]> {
  const by = new Map<number, Any[]>();
  const put = (uid: number, recs: Any) => {
    if (!(uid > 0)) return;
    const list = (Array.isArray(recs) ? recs : recs ? [recs] : []).filter((c: Any) => c && typeof c === "object" && (c.classInfo || c.calendarData || c.homeworkHistory));
    if (list.length) by.set(uid, (by.get(uid) || []).concat(list));
  };
  const one = (s: Any, key?: string) => {
    if (!s || typeof s !== "object") return;
    const uid = num(s.userId ?? s.user_id ?? s.studentId ?? s.student?.id ?? s.id ?? key);
    const recs = s.classes ?? s.enrollments ?? s.records ?? s.reports ?? (s.classInfo || s.calendarData ? s : null);
    put(uid, recs);
  };
  const arr = Array.isArray(j) ? j : (j?.students ?? j?.records ?? j?.data ?? j?.results ?? j?.users);
  if (Array.isArray(arr)) arr.forEach((s: Any) => one(s));
  else if (arr && typeof arr === "object") Object.keys(arr).forEach((k) => one(arr[k], k));
  return by;
}
/* timeout 은 다시 묻지 않는다 (20261113a — 같은 요청은 또 25초를 넘겨 함수 시간만 쓴다 · 묶음을 줄이거나 다음 차례로) */
export async function fetchUsers(ids: number[], from: string, to: string, kind = "sync"): Promise<{ ok: boolean; reason: string; by: Map<number, Any[]> }> {
  let last = { ok: false, reason: "upstream", by: new Map<number, Any[]>() };
  for (let k = 0; k < 2; k++) {
    if (k) await sleep(2000);
    try {
      const q = "/api/hub/student-records?userIds=" + ids.join(",") + "&from=" + from + "&to=" + to;
      const r = await hubGet(q, { kind, students: ids.length, days: dayCount(from, to) });
      if (r.ok) return { ok: true, reason: "", by: recordsByUser(r.body) };
      last = { ok: false, reason: failWhy(r.status, r.body), by: new Map() };
      if (r.status === 401 || r.status === 403 || r.status === 400) break;        /* 열쇠 · 입력 문제는 다시 해도 같다 */
    } catch (e) {
      last = { ok: false, reason: (e as Error)?.name === "AbortError" ? "timeout" : "upstream", by: new Map() };
      if (last.reason === "timeout") break;
    }
  }
  return last;
}
/* 반 여러 개 → 공유 리포트 한 개 모양으로 (날짜 기준) — 강 번호는 반마다 1000씩 띄워 겹치지 않게 · 같은 날 여러 반이면 낸 쪽 */
/* stable — 옛 기록을 달마다 받을 때(20261113a): 달마다 오는 반 수가 달라도 같은 반은 같은 강 번호가 되게 반 id(없으면 이름)로 띄움 */
function classOff(ci: Any): number {
  const k = String(ci?.id ?? ci?.classId ?? ci?.title ?? "");
  let h = 0;
  for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0;
  return (h % 89 + 1) * 1000;
}
/* 20261204f · migration-143 — 월별 마라톤 기간 규칙(서버 _mh_month · _mh_span · 화면 OnlineRun.span 과 같음)
   반 이름에 「N월」 → 그 달 1일 ~ 말일(앱에서 11/30 에 미리 열어도 12월 반은 12/1 부터) · 시즌 반은 앱 날짜 그대로 · 저장하는 앱 기록(openDate)은 그대로 */
export function monthOfName(name: unknown): number | null {
  const m = /(?:^|[^0-9])([0-9]{1,2})\s*월/.exec(String(name ?? "")); const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= 12 ? n : null;
}
const dayNo = (d: string) => Math.round(Date.parse(d + "T00:00:00Z") / 864e5);
const isoOf = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
export function monthSpan(m: number | null, open: unknown, close: unknown): { open: string; close: string } {
  const o = dayStr(open), c = dayStr(close);
  const ref = o && c ? isoOf(dayNo(o) + Math.floor((dayNo(c) - dayNo(o)) / 2)) : (o || c);
  if (!m || m < 1 || m > 12 || !ref) return { open: o, close: c };
  let best = "";
  const y0 = Number(ref.slice(0, 4));
  for (let k = -1; k <= 1; k++) {
    const s = `${y0 + k}-${String(m).padStart(2, "0")}-01`;
    if (!best || Math.abs(dayNo(s) - dayNo(ref)) < Math.abs(dayNo(best) - dayNo(ref))) best = s;
  }
  const y = Number(best.slice(0, 4)), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { open: best, close: `${best.slice(0, 8)}${String(last).padStart(2, "0")}` };
}
/* 20270101f — 덤 반(체험반 · 조건달성형 반) 한 곳: 반 이름에 「체험」(체험마라톤) 또는 앱 openType completion(약점 정복 · 언매 8주완성 · 문법 서랍장 같은 조건달성형)
   정규 반(덤 반 아닌 · 정지 아닌 반)이 하나라도 있으면 합칠 때 덤 반은 「낸 날」 칸(onTime · late)과 제출 기록(history) · 강의만 보태고
   「안 낸 날」 칸(none) · 숙제 수(stats) · 「지금 반」 후보에서 뺀다 — 체험반이 7월부터 매일 none 칸을 만들어 1월 반 학생의 12/28 ~ 31 이 ✕ 가 되던 것
   · 덤 반뿐인 학생(체험만 · 약점 정복만)은 예전처럼 다 합침(체험 화면 trial-view · 그 학생 화면 그대로) · 반 정보(classes)에는 aux 1 로 남김(반 구분 · 체험 화면)
   · 러닝노트 · 코치룸 · 과제율 · 연속(_note_streak) · 주간 배지(app_fill_old · app_online_weeks) · 옛 기록(oldOf · oldMonthOf)은 모두 이 합친 기록을 읽는다
   · AX = 이 규칙으로 받은 기록 표시(pick · data.ax) — 표시가 없고 덤 반 + 정규 반이 같이 있는 저장본은 한 번 처음부터 다시 받아 고침(needsAx · runList redo) */
export const AX = 1;
export function auxCls(ci: Any): boolean {
  if (!ci || typeof ci !== "object") return false;
  return /체험/.test(String(ci.title ?? ci.classTitle ?? "")) || String(ci.openType ?? "").toLowerCase() === "completion";
}
const submitted = (d: Any) => d?.status === "onTime" || d?.status === "late";
export function mergeClasses(recs: Any[], stable = false): Any {
  const sorted = recs.slice().sort((a: Any, b: Any) => String(a?.classInfo?.openDate ?? a?.enrolledAt ?? "").localeCompare(String(b?.classInfo?.openDate ?? b?.enrolledAt ?? "")));
  if (sorted.length === 1 && !stable) return { ...sorted[0], __classes: [classMeta(sorted[0]?.classInfo, 0, sorted[0])].filter(Boolean) };
  const rank: Record<string, number> = { onTime: 3, late: 2, none: 1 };
  const cal = new Map<string, Any>(), hist: Any[] = [], lec: Any[] = [], cats = new Map<string, Any>();
  const st = { totalSubmitted: 0, totalHomework: 0, totalOnTime: 0, totalCompleted: 0, totalVideos: 0 };
  const today = kstToday();
  let cur: Any = null;
  const metas: Any[] = [], cals: Any[] = [];
  /* 20261209d — 정지된 반(앱 「클래스 정지」)은 날짜 칸 · 숙제 · 강 · 숫자 · 반 정보(classes)에 합치지 않고 이름만 __sus 로 · 지금 반으로 고르지 않는다
     (반을 잘못 넣었다가 정지한 반이 같은 날 「안 냄」 칸 · 숙제 수 · 겸반을 보태지 않게) · 모든 반이 정지면 예전처럼 다 합침 · 강 번호 띄움(off)은 그대로 */
  const keep = sorted.some((c: Any) => !susOf(c));
  const live = (c: Any) => !(keep && susOf(c));
  const reg = sorted.some((c: Any) => live(c) && !auxCls(c?.classInfo));          /* 20270101f — 정규 반이 있으면 덤 반은 낸 것만 */
  const isAux = (c: Any) => reg && auxCls(c?.classInfo);
  sorted.forEach((c: Any, i: number) => {
    const ci = c?.classInfo ?? {};
    const off = stable ? classOff(ci) : i * 1000;
    const ax = isAux(c);
    const mt = classMeta(c?.classInfo, off, c); if (mt) { if (ax && live(c)) mt.aux = 1; metas.push(mt); }
    if (!live(c)) return;
    const sp = monthSpan(monthOfName(ci.title ?? ci.classTitle), ci.openDate ?? ci.open_date, ci.closeDate ?? ci.close_date);   /* 143 — 12월 반은 12/1 부터 「지금 반」 */
    if (!ax && (!cur || (sp.open <= today && (!sp.close || sp.close >= today)))) cur = c;      /* 20270101f — 덤 반은 지금 반 후보 아님 */
    const cd = (Array.isArray(c?.calendarData) ? c.calendarData : []).filter((d: Any) => !ax || submitted(d));   /* 덤 반 — 낸 날 칸만 */
    cals.push({ off, cal: cd.map((d: Any) => ({ ...d, lectureOrder: num(d?.lectureOrder) ? num(d.lectureOrder) + off : 0 })) });
    cd.forEach((d: Any) => {
      const k = String(d?.date ?? ""), x = { ...d, lectureOrder: num(d?.lectureOrder) ? num(d.lectureOrder) + off : 0 };
      const old = cal.get(k);
      if (!old || (rank[x.status] || 0) > (rank[old.status] || 0)) cal.set(k, x);
    });
    (Array.isArray(c?.homeworkHistory) ? c.homeworkHistory : []).forEach((h: Any) => hist.push({ ...h, lectureOrder: num(h?.lectureOrder) ? num(h.lectureOrder) + off : 0 }));
    (Array.isArray(c?.lectures) ? c.lectures : []).forEach((l: Any) => lec.push({ ...l, order: num(l?.order) + off }));
    (Array.isArray(c?.categoryStats) ? c.categoryStats : []).forEach((g: Any) => {
      const k = String(g?.category ?? ""), n = num(g?.count), o = cats.get(k) || { category: k, w: 0, count: 0 };
      o.w += num(g?.correctRate) * n; o.count += n; cats.set(k, o);
    });
    if (ax) return;                                                        /* 덤 반 숙제 수 · 정시 · 영상 수는 전체 숫자에 안 보탬 */
    const s0 = c?.stats ?? {};
    (Object.keys(st) as (keyof typeof st)[]).forEach((k) => { st[k] += num(s0[k]); });
  });
  const pct = (a: number, b: number) => (b > 0 ? Math.round(a * 100 / b) : 0);
  return {
    ...(cur || sorted.filter((c: Any) => live(c) && !isAux(c)).pop() || sorted.filter(live).pop() || sorted[sorted.length - 1]),
    stats: { ...st, homeworkSubmissionRate: pct(st.totalSubmitted, st.totalHomework), onTimeSubmissionRate: pct(st.totalOnTime, st.totalHomework), lectureCompletionRate: pct(st.totalCompleted, st.totalVideos) },
    calendarData: Array.from(cal.values()).sort((a: Any, b: Any) => String(a.date).localeCompare(String(b.date))),
    homeworkHistory: hist,
    lectures: lec,
    __classes: metas.filter((m: Any) => !keep || !m.sus),
    __cals: cals,                                                         /* 반마다 달력(20261229h) — pick 이 cals 로 */
    __sus: keep ? metas.filter((m: Any) => m.sus).map((m: Any) => ({ id: m.id, title: m.title, off: m.off })) : [],
    categoryStats: Array.from(cats.values()).map((g: Any) => ({ category: g.category, correctRate: g.count ? Math.round(g.w / g.count) : 0, count: g.count })),
  };
}
/* 지난 주간 배지 채움용 — 날짜별 제출 [{ d, s }] (셈은 DB app_fill_save 가 과제 수정값 · 시작일과 같이) */
function daysOf(data: Any): Any[] { return (data?.calendar || []).map((c: Any) => ({ d: c.date, s: c.status })); }
/* 학생 찾기 — 앱 학생 id 만 돌려받는다 (모양이 조금 달라도) */
export function idsOf(j: Any): number[] {
  const out: number[] = [];
  const add = (v: unknown) => { const n = num(v); if (n > 0 && !out.includes(n)) out.push(n); };
  if (Array.isArray(j)) j.forEach((x: Any) => (x && typeof x === "object" ? add(x.id ?? x.userId) : add(x)));
  else if (j && typeof j === "object") {
    [j.userIds, j.ids].forEach((a: Any) => Array.isArray(a) && a.forEach(add));
    [j.students, j.users, j.matches, j.results, j.data].forEach((a: Any) => Array.isArray(a) && a.forEach((x: Any) => (x && typeof x === "object" ? add(x.id ?? x.userId) : add(x))));
    if (!out.length) add(j.userId ?? j.id);
  }
  return out;
}
/* 못 찾은 이유 — 앱이 응답에 이유를 적어 주면 그것으로 (모양을 모르니 흔한 칸 이름 · 낱말로만 · 20261111a) */
export function hintOf(body: Any): string {
  if (!body || typeof body !== "object") return "";
  const t = [body.reason, body.code, body.error, body.why, body.status, body.message].filter((v) => typeof v === "string").join(" ").toLowerCase();
  if (!t) return "";
  if (/name/.test(t) && /(mismatch|wrong|differ|not.?match|invalid)/.test(t)) return "name_mismatch";
  if (/(phone|tel|mobile|number)/.test(t)) return "phone_mismatch";
  if (/(no.?(user|account|student|member)|not.?found|unknown|none|not.?exist)/.test(t)) return "no_account";
  return "";
}
async function findOne(name: string, phone: string): Promise<{ ok: boolean; ids: number[]; reason: string; hint: string; bad?: boolean }> {
  try {
    const r = await hubGet("/api/hub/find-student?name=" + encodeURIComponent(name) + "&phone=" + encodeURIComponent(phone));
    if (r.ok) return { ok: true, ids: idsOf(r.body), reason: "", hint: hintOf(r.body) };
    if (r.status === 404) return { ok: true, ids: [], reason: "", hint: hintOf(r.body) };
    if (r.status === 400 || r.status === 422) return { ok: true, ids: [], reason: "", hint: "", bad: true };   /* 이 모양으로는 못 물음(빈 이름 · 빈 번호) */
    return { ok: false, ids: [], reason: failWhy(r.status, r.body), hint: "" };
  } catch (e) { return { ok: false, ids: [], reason: (e as Error)?.name === "AbortError" ? "timeout" : "upstream", hint: "" }; }
}
/* 이름 + 번호로 하나도 안 나왔을 때 — 무엇이 틀렸는지 가르기 (앱 응답만으로 확실하지 않으면 가장 가까운 것 + 짐작)
   1) 앱이 이유를 주면 그대로(확실)
   2) 번호만으로 물어 나오면 → 번호는 맞고 이름이 다름 「이름 불일치」(확실 · 나온 학생을 후보로)
   3) 이름만으로 물어 나오면 → 「번호 불일치」(짐작 — 같은 이름의 다른 학생일 수 있음 · 후보로)
   4) 둘 다 없으면(또는 앱이 그렇게 묻는 것을 받지 않으면) → 「앱 계정 없음」(짐작 — 번호가 다른 계정일 수도) */
async function whyNone(nm: string, phones: string[], hint: string): Promise<Any> {
  if (hint) return { why: hint, guess: false };
  for (const p of phones) {
    await sleep(LINK_PAUSE_MS);
    const r = await findOne("", p);
    if (!r.ok || r.bad) break;
    if (r.ids.length) return { why: "name_mismatch", guess: false, cands: r.ids.slice(0, 5) };
  }
  await sleep(LINK_PAUSE_MS);
  const n = await findOne(nm, "");
  if (n.ok && !n.bad && n.ids.length) return { why: "phone_mismatch", guess: true, cands: n.ids.length <= 5 ? n.ids : [] };
  return { why: "no_account", guess: true };
}
/* 앱 id 가 없는 학생 찾기 — 이름 + 학생 번호 → 없으면 이름 + 학부모 번호(→ 학부모 번호 2) · 한 명씩 0.4초 쉼 · 앱이 거절하면 멈춤
   못 찾으면 이유(번호 없음 · 번호 불일치 · 이름 불일치 · 앱 계정 없음 · 후보 여러 명)를 같이 저장 (20261111a) · 번호 없는 학생은 앱에 묻지 않는다 */
export async function runLink(list: Any[], started = Date.now()) {
  const out = { tried: 0, linked: 0, need: 0, many: 0, stopped: "", why: {} as Record<string, number> };
  const rows: Any[] = [];
  for (const x of list) {
    if (Date.now() - started > BUDGET_MS || !hubKey()) break;
    const nm = String(x.name || "").trim();
    const phones = [x.phone, x.parent, x.parent2].map((v) => String(v || "").replace(/\D/g, "")).filter((v, i, a) => v.length >= 9 && a.indexOf(v) === i);
    if (!phones.length) { rows.push({ id: x.id, ids: [], why: "no_phone", guess: false }); out.why.no_phone = (out.why.no_phone || 0) + 1; out.tried++; continue; }
    let r = { ok: true, ids: [] as number[], reason: "", hint: "" };
    for (let i = 0; i < phones.length; i++) {
      if (i) await sleep(LINK_PAUSE_MS);
      r = await findOne(nm, phones[i]);
      if (!r.ok || r.ids.length) break;
    }
    if (!r.ok) { out.stopped = r.reason; break; }
    let row: Any = { id: x.id, ids: r.ids };
    if (r.ids.length > 1) row.why = "many";
    else if (!r.ids.length) {
      const w = await whyNone(nm, phones, r.hint);
      row = { ...row, ...w };
    }
    if (row.why) out.why[row.why] = (out.why[row.why] || 0) + 1;
    rows.push(row);
    out.tried++;
    await sleep(LINK_PAUSE_MS);
  }
  if (rows.length) {
    const s2: Any = await rpc("app_link_save", { p_rows: rows }).catch(() => null);
    if (s2) { out.linked = num(s2.linked); out.need = num(s2.need); out.many = num(s2.many); }
  }
  return out;
}
const LINK_PAUSE_MS = 400;

/* ============================================================
   옛 기록 한 번 채우기 (20261111a · migration-104) — 앱 id 로 받는 학생만 · 2026-01-01 ~ 오늘(400일 한도 안)
   수강 시작일(없으면 1년 전) 앞 기록만 app_records.old 에 · 덮어쓰기(겹쳐 쌓이지 않음) · 강 번호는 100000 을 더해 지금 기록과 섞이지 않게
   옛 주 주간 배지 칸은 app_fill_old(채움 · 문자 · 알림톡 없음) · 한 번에 25명 · 묶음 사이 1.5초 (분당 30회 한도 — 5분에 한두 번)
   ============================================================ */
const OLD_FROM = "2026-01-01", OLD_AT_ONCE = 25, OLD_OFF = 100000;
function kstDayOf(v: unknown): string {
  const t = Date.parse(String(v ?? ""));
  return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : "";
}
export function oldOf(data: Any, cut: string): { old: Any; n: number; first: string } {
  const hist = (data?.history || []).filter((h: Any) => { const d = kstDayOf(h?.submittedAt); return d && d < cut; })
    .map((h: Any) => ({ ...h, order: num(h.order) ? num(h.order) + OLD_OFF : 0 }));
  const cal = (data?.calendar || []).filter((c: Any) => /^\d{4}-\d{2}-\d{2}$/.test(String(c?.date ?? "")) && c.date < cut)
    .map((c: Any) => ({ ...c, order: num(c.order) ? num(c.order) + OLD_OFF : 0 }));
  const firsts = [hist.map((h: Any) => kstDayOf(h.submittedAt)).sort()[0], cal.filter((c: Any) => c.status === "onTime" || c.status === "late").map((c: Any) => c.date).sort()[0]].filter(Boolean).sort();
  return { old: { history: hist, calendar: cal, cut }, n: hist.length, first: firsts[0] || "" };
}
/* 앱이 실제로 준 가장 이른 날짜 — 낸 과제(한국 날짜) · 날짜별 칸 중 가장 이른 것 (「지금 반 기간만 준다」를 가르는 값 · 105) */
export function spanOf(data: Any): { first: string; n: number } {
  const ds = [...(data?.history || []).map((h: Any) => kstDayOf(h?.submittedAt)), ...(data?.calendar || []).map((c: Any) => String(c?.date ?? ""))]
    .filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return { first: ds[0] || "", n: (data?.history || []).length };
}
/* 오류 글 — 한 줄 · 짧게 (열쇠 · 번호는 들어가지 않는 값만: 앱 실패 이유 코드 · DB 오류 글) */
function short(e: unknown): string { return String((e as Error)?.message ?? e ?? "").replace(/[\r\n]+/g, " ").slice(0, 120); }
/* 학생마다 결과를 남긴다 (105) — ok 옛 기록 받음 · empty 받았지만 수강 시작일 앞 기록 없음 · none 앱이 이 학생 기록을 안 줌 · fail 받기 실패(이유)
   실패한 묶음도 학생마다 「fail · 이유」로 저장(예전에는 아무것도 안 남기고 멈췄다) · 고르기 · 저장이 실패하면 err 로 돌려준다(동기화 기록에 남음) */
export async function runOld(started = Date.now(), limit = 50) {
  const out: Any = { tried: 0, saved: 0, records: 0, weeks: 0, failed: 0, ok: 0, empty: 0, none: 0, reasons: {} as Record<string, number> };
  if (!hubKey()) { out.skip = "nokey"; return out; }
  let list: Any[] = [];
  try { list = (await rpc("app_old_due", { p_limit: limit })) || []; }
  catch (e) { out.err = "due: " + short(e); console.error("app-sync old due", out.err); return out; }
  if (!Array.isArray(list)) list = [];
  out.due = list.length;
  const t = kstToday(), lim = addDaysIso(t, -(MAX_DAYS - 1)), from = OLD_FROM < lim ? lim : OLD_FROM;
  out.from = from; out.to = t;
  for (let i = 0; i < list.length; i += OLD_AT_ONCE) {
    if (Date.now() - started > BUDGET_MS) { out.left = list.length - i; break; }      /* 남은 학생은 다음 차례 (old_try) */
    const part = list.slice(i, i + OLD_AT_ONCE);
    const got = await fetchUsers(part.map((x: Any) => num(x.uid)), from, t);
    out.tried += part.length;
    const rows: Any[] = [];
    if (!got.ok) {
      out.failed += part.length;
      out.reasons[got.reason] = (out.reasons[got.reason] || 0) + part.length;
      console.error("app-sync old fail", got.reason);
      part.forEach((x: Any) => rows.push({ id: x.id, status: "fail", err: "앱 " + got.reason, from, to: t }));
    } else {
      for (const x of part) {
        const recs = got.by.get(num(x.uid));
        if (!recs || !recs.length) { rows.push({ id: x.id, status: "none", from, to: t, got_n: 0, classes: 0 }); out.none++; continue; }
        const cut = /^\d{4}-\d{2}-\d{2}$/.test(String(x.start || "")) ? String(x.start) : addDaysIso(t, -364);
        const data = pick(mergeClasses(recs)), sp = spanOf(data), o = oldOf(data, cut);
        const st = o.n ? "ok" : "empty";
        out[st]++;
        rows.push({ id: x.id, status: st, old: o.n ? o.old : null, n: o.n, first: o.first, from, to: t, got_first: sp.first, got_n: sp.n, classes: recs.length });
        out.records += o.n;
        if (o.old && o.old.calendar.length) {
          try { out.weeks += Number(await rpc("app_fill_old", { p_student: x.id, p_days: o.old.calendar.map((c: Any) => ({ d: c.date, s: c.status })) })) || 0; }
          catch (e) { out.fillErr = short(e); }
        }
      }
    }
    try { const s: Any = await rpc("app_old_save", { p_rows: rows }); out.saved += s ? num(s.saved) : 0; }
    catch (e) { out.err = "save: " + short(e); console.error("app-sync old save", out.err); break; }
    if (!got.ok && /^http40[13]$/.test(got.reason)) break;                               /* 열쇠 문제 — 다시 해도 같다 */
    if (i + OLD_AT_ONCE < list.length) await sleep(USER_PAUSE_MS);
  }
  return out;
}
/* ============================================================
   옛 기록 1명 × 한 달씩 (20261113a · migration-106) — 한 번에 10달을 물으면 앱이 25초 안에 답을 못 했다(50명 전원 timeout · 11-13)
   · 학생마다 마지막으로 받은 달(old_month) 다음 달부터 · 수강 시작일 앞 달까지 · 달마다 저장(app_old_month_save · 통째로 바꿈)
   · 요청 기간은 그 달 앞뒤로 하루씩 넓혀 묻고(앱이 UTC 날짜로 자를 때 빠지지 않게) 한국 날짜로 그 달 것만 남긴다
   · 실패하면 그 학생은 그 달에서 멈추고 다음 학생으로 (연속 실패만큼 10분 → 6시간 쉼 · DB 가 정함) · 열쇠 문제면 모두 멈춤
   · 요청 사이 OLD_GAP_MS 쉼 + 분당 28회 한도(hubGate) · until(함수 시작부터 ms)까지만 새 요청을 시작
   · 106 전이면(app_old_due2 없음) 예전 방식(runOld · 밤에는 쉼)
   ============================================================ */
const OLD_GAP_MS = 250, OLD_DUE = 40;                                          /* 20261114c — 1000 → 250ms (분당 28회 한도는 hubGate 가 그대로 지킴) */
const isDay = (d: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(d ?? ""));
function monthOf(d: string): string { return d.slice(0, 7) + "-01"; }
function nextMonth(m: string): string { const x = new Date(m + "T00:00:00Z"); x.setUTCMonth(x.getUTCMonth() + 1); return x.toISOString().slice(0, 10); }
function monthLast(m: string): string { return addDaysIso(nextMonth(m), -1); }
/* 한 달 몫 — 한국 날짜로 [f, e] 안 · 수강 시작일(cut) 앞만 */
export function oldMonthOf(data: Any, cut: string, f: string, e: string) {
  const o = oldOf(data, cut);
  const hist = o.old.history.filter((h: Any) => { const d = kstDayOf(h?.submittedAt); return d >= f && d <= e; });
  const cal = o.old.calendar.filter((c: Any) => c.date >= f && c.date <= e);
  return { history: hist, calendar: cal, n: hist.length };
}
export async function runOldMonths(started = Date.now(), until = BUDGET_MS, night = false) {
  const out: Any = { mode: "month", students: 0, tried: 0, months: 0, done: 0, ok: 0, empty: 0, failed: 0, records: 0, weeks: 0, reasons: {} as Record<string, number> };
  if (!hubKey()) { out.skip = "nokey"; return out; }
  let list: Any[] = [];
  try { list = (await rpc("app_old_due2", { p_limit: OLD_DUE })) || []; }
  catch (e) {
    if (/app_old_due2/.test(short(e))) {                                          /* 106 전 — 예전 방식 */
      if (night) return { skip: "night" };
      return await runOld(started);
    }
    out.err = "due: " + short(e); console.error("app-sync old due", out.err); return out;
  }
  if (!Array.isArray(list)) list = [];
  out.due = list.length;
  const t = kstToday(), lim = addDaysIso(t, -(MAX_DAYS - 2)), from0 = OLD_FROM < lim ? lim : OLD_FROM;
  out.from = from0; out.to = t;
  let stop = false;
  for (const x of list) {
    if (stop || Date.now() - started > until) { out.left = (out.left || 0) + 1; continue; }
    const uid = num(x.uid);
    /* 20261114c — 받는 끝 = 지금 기록이 시작하는 날(dfirst · migration-111) · 없으면 수강 시작일 (예전엔 수강 시작일 → 1월 개강 학생은 1 ~ 9월이 비었음) */
    const cut = isDay(x.dfirst) ? String(x.dfirst) : isDay(x.start) ? String(x.start) : addDaysIso(t, -364);
    const last = addDaysIso(cut, -1);
    let m = isDay(x.month) ? nextMonth(monthOf(String(x.month))) : monthOf(from0);
    out.students++;
    /* 20261222k — 저장이 실패해도 회차를 멈추지 않음: 그 학생만 「실패」로 남기고(작은 줄 · DB 가 연속 실패만큼 10분 → 6시간 간격) 다음 학생으로
       (예전엔 실패가 기록되지 않아 같은 학생이 매 회차 맨 앞에서 실패하고 나머지가 left 로 남음) · 실패 기록마저 안 되면 DB 문제라 그때만 멈춤 */
    const save = async (row: Any) => {
      const pr = { id: x.id, from: from0, to: t, cut, ...row };
      try { return await rpc("app_old_month_save", { p_row: pr }); }
      catch (e) {
        const kb = Math.ceil(jsonBody(pr).length / 1024);
        out.err = "save(" + kb + "KB): " + short(e); console.error("app-sync old save", out.err);
        out.saveErr = (out.saveErr || 0) + 1; out.reasons.save_err = (out.reasons.save_err || 0) + 1;
        if (row.status === "fail") { stop = true; return null; }
        try { await rpc("app_old_month_save", { p_row: { id: x.id, status: "fail", err: ("저장 " + kb + "KB " + short(e)).slice(0, 150) } }); }
        catch { stop = true; }
        return null;
      }
    };
    if (from0 > last || m > last) {                                                /* 받을 달이 없음(수강 시작이 1월 1일 앞 · 이미 다 받음) */
      const s: Any = await save({ status: "done" });
      if (s) { out.done++; num(s.n) > 0 ? out.ok++ : out.empty++; }
      continue;
    }
    while (m <= last && !stop) {
      if (Date.now() - started > until) { out.left = (out.left || 0) + 1; break; }
      const f = m < from0 ? from0 : m, e = monthLast(m) < last ? monthLast(m) : last;
      const got = await fetchUsers([uid], addDaysIso(f, -1), addDaysIso(e, 1) > t ? t : addDaysIso(e, 1), "old");
      out.tried++;
      if (!got.ok) {
        out.failed++;
        out.reasons[got.reason] = (out.reasons[got.reason] || 0) + 1;
        console.error("app-sync old fail", got.reason);
        await save({ status: "fail", err: "앱 " + got.reason });
        if (/^http40[13]$/.test(got.reason)) stop = true;                           /* 열쇠 문제 — 다시 해도 같다 */
        break;
      }
      const recs = got.by.get(uid) || [];
      /* 20261222a — 옛 기록으로 받은 과제 사진도 sub_files 에(예전에는 버렸음 · 같은 주소면 건너뜀) · 187 전이면 조용히 넘어감 */
      { const ph = photosOfRecs(recs); if (ph.length) await rpc("sub_files_add", { p_rows: [{ id: x.id, photos: ph }] }).catch(() => 0); }
      const data = recs.length ? pick(mergeClasses(recs, true)) : { history: [], calendar: [] };
      const part = oldMonthOf(data, cut, f, e), sp = spanOf(data);
      const end = nextMonth(m) > last;
      const s: Any = await save({ status: end ? "done" : "month", month: m, history: part.history, calendar: part.calendar, n: part.n, got_n: sp.n, got_first: sp.first, classes: recs.length });
      if (!s) break;
      out.months++; out.records += part.n;
      if (part.calendar.length) {
        try { out.weeks += Number(await rpc("app_fill_old", { p_student: x.id, p_days: part.calendar.map((c: Any) => ({ d: c.date, s: c.status })) })) || 0; }
        catch (e2) { out.fillErr = short(e2); }
      }
      if (end) { out.done++; num(s.n) > 0 ? out.ok++ : out.empty++; }
      m = nextMonth(m);
      await sleep(OLD_GAP_MS);
    }
  }
  return out;
}

/* ============================================================
   1년 치 필기 사진 목록 (20261220a · migration-186)
   · 사진 목록(subs)은 왕 후보용으로 「최근 120일」만 app_records.subs 에 두고(그대로), 사진 자체(sub_files)는 기간 제한 없이 쌓는다
   · 받을 때마다(학생 기준 주소 · 공유 코드 · 영역 정보 채우기 · 1년 치 반 리포트) 받은 과제의 사진을 sub_files 에 더함(같은 주소면 건너뜀 · 지우지 않음)
   · 사진 칸 셈(photoStat) — 과제 수 · 사진 칸이 있는 과제 · 사진 수 · 받은 사진 · 못 받은 이유(주소 없음 · 다른 주소 · 종류) · 숫자만(주소는 남기지 않음)
   ============================================================ */
/* 칸별 크기 표본(KB · 학생 5명) — 앱 응답에서 달력 · 강의 · 과제 · 나머지 */
export function partSize(recs: Any[], acc: Any) {
  for (const c of Array.isArray(recs) ? recs : []) {
    if (!c || typeof c !== "object") continue;
    let all = 0;
    try { all = JSON.stringify(c).length; } catch { all = 0; }
    const sz = (v: Any) => { try { return v == null ? 0 : JSON.stringify(v).length; } catch { return 0; } };
    const cal = sz(c.calendarData), lec = sz(c.lectures), hw = sz(c.homeworkHistory);
    acc.cal += cal / 1024; acc.lec += lec / 1024; acc.hw += hw / 1024; acc.other += Math.max(0, all - cal - lec - hw) / 1024;
  }
}
export function photoStat() { return { hw: 0, hwFiles: 0, files: 0, ok: 0, nourl: 0, badurl: 0, badtype: 0 }; }
export function photosOf(src: Any, st?: Any): Any[] {
  const hist = Array.isArray(src?.homeworkHistory) ? src.homeworkHistory : [];
  const out: Any[] = [];
  for (const h of hist) {
    const at = h && typeof h.submittedAt === "string" && /^\d{4}-\d{2}-\d{2}T/.test(h.submittedAt) ? h.submittedAt
             : h && typeof h.gradedAt === "string" && /^\d{4}-\d{2}-\d{2}T/.test(h.gradedAt) ? h.gradedAt : "";      /* 20261222a — 낸 시각이 없으면 채점 시각 */
    if (!at || at < OLD_FROM) continue;
    if (st) st.hw++;
    const fs = Array.isArray(h.files) ? h.files : [];
    if (st && fs.length) st.hwFiles++;
    const files: Any[] = [];
    fs.forEach((x: Any, i: number) => {
      if (!x || typeof x !== "object") return;
      if (st) st.files++;
      const t = String(x.type ?? "").toLowerCase(), u = typeof x.url === "string" ? x.url : "";
      if (!u) { if (st) st.nourl++; return; }
      if (u.length > 400 || !SUB_URL.test(u)) { if (st) st.badurl++; return; }
      if (!(SUB_IMG.test(t) || t === "application/pdf" || (!t && /\.(jpe?g|png|webp|gif|pdf)(\?|$)/i.test(u)))) { if (st) st.badtype++; return; }
      if (st) st.ok++;
      if (files.length < 30) files.push({ url: u, type: t, i: Number.isInteger(Number(x.index)) && Number(x.index) >= 0 ? Number(x.index) : i });
    });
    if (files.length) out.push({ submittedAt: at, title: String(h.title ?? "").slice(0, 200), files });
  }
  return out;
}
const addStat = (a: Any, b: Any) => { if (a && b) Object.keys(b).forEach((k) => { a[k] = (a[k] || 0) + (Number(b[k]) || 0); }); };

/* 1년 치 사진 — 반 리포트(공유 토큰) 하나씩 (20261220a · migration-186)
   · 학생 기준 주소(앱 학생 번호)로 받은 기록에는 쓸 수 있는 사진 주소가 오지 않음(12/19 · 12/20 다시 받아도 사진 목록 그대로) →
     사진이 실제로 들어 있는 「반 공유 리포트」를 씀. 학생마다 지금 반 토큰 · 지난 반 토큰(student_share_hist) · 앱 반 명단 토큰(app_roster_share)
   · 리포트 1개 = 그 반 한 달 과제 전부 → 반(달)마다 한 번 · 이미 받은 반은 다시 묻지 않음 · 실패하면 그 반만 나중에 다시(10분 → 6시간 · DB 가 정함)
   · 아직 진행 중인 반(최근 45일 안에 낸 과제가 있는 리포트)은 하루에 한 번 다시 → 새 과제 사진도 매일 쌓임
   · 한 번에 PHOTO_REQ 번까지 · 요청 사이 PHOTO_GAP_MS 쉼 · 함수 시간 안에서만 · 토큰 값은 기록 · 응답에 남기지 않음 */
const PHOTO_DUE = 30, PHOTO_REQ = 30, PHOTO_GAP_MS = 300;
export async function runPhotoShares(started = Date.now(), until = BUDGET_MS) {
  const out: Any = { students: 0, tried: 0, ok: 0, failed: 0, added: 0, reasons: {} as Record<string, number>, stat: photoStat() };
  let list: Any[] = [];
  try { list = (await rpc("photo_due", { p_limit: PHOTO_DUE })) || []; }
  catch (e) { if (/photo_due/.test(short(e))) return { skip: "nosql" }; out.err = "due: " + short(e); return out; }
  if (!Array.isArray(list)) list = [];
  out.due = list.length;
  let req = 0;
  for (const x of list) {
    if (req >= PHOTO_REQ || Date.now() - started > until) { out.left = (out.left || 0) + 1; continue; }
    out.students++;
    for (const tok of (Array.isArray(x.toks) ? x.toks : [])) {
      if (req >= PHOTO_REQ || Date.now() - started > until) { out.left = (out.left || 0) + 1; break; }
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(String(tok || ""))) continue;
      req++; out.tried++;
      const r: Any = await fetchShare(String(tok));
      let row: Any;
      if (r && r.ok) {
        const rows = Array.isArray(r.photos) ? r.photos : [];
        addStat(out.stat, r.pstat);
        const last = (Array.isArray(r.data?.history) ? r.data.history : []).map((h: Any) => String(h?.submittedAt || "")).filter(Boolean).sort().pop() || "";
        row = { id: x.id, token: tok, status: "ok", photos: rows, last };
        out.ok++;
      } else {
        const why = String(r?.reason || "upstream");
        out.failed++; out.reasons[why] = (out.reasons[why] || 0) + 1;
        row = { id: x.id, token: tok, status: why === "expired" ? "gone" : "fail", err: "앱 " + why };
      }
      try { const s: Any = await rpc("photo_share_save", { p_row: row }); out.added += num(s?.added); }
      catch (e) { out.err = "save: " + short(e); return out; }
      await sleep(PHOTO_GAP_MS);
    }
  }
  return out;
}


/* 1년 치 사진 목록 — 학생 기준 주소(앱 학생 번호)로 학생 × 달 (20261222a · migration-187)
   · 앱 /api/hub/student-records 는 과제마다 files 를 보냄 — 예전에는 받은 뒤 버렸음
     (pick 은 data 에 사진 주소를 넣지 않음 · subs 는 최근 120일 · 과제당 8장 · 옛 기록 달별 받기는 files 를 sub_files 로 넘기지 않음 · 정지 반 과제는 합칠 때 빠짐)
   · 같은 달 학생 PHOTO_AT_ONCE 명씩 한 번에 · 이미 받은 달은 다시 안 물음(지난달 · 이번 달만 하루 한 번 다시) · 실패한 달만 나중에(DB 가 정함)
   · 사진 주소는 sub_files 에만(app_records 에 쌓지 않음) · 달마다 앱이 보낸 사진 수를 남겨 대조 · 분당 28회 한도(hubGate)는 다른 받기와 같이 씀 */
const PHOTO_AT_ONCE = 10, PHOTO_M_DUE = 200, PHOTO_M_GAP_MS = 400;
export function photosOfRecs(recs: Any[], st?: Any): Any[] {
  const hist: Any[] = [];
  for (const c of Array.isArray(recs) ? recs : []) (Array.isArray(c?.homeworkHistory) ? c.homeworkHistory : []).forEach((h: Any) => hist.push(h));
  return photosOf({ homeworkHistory: hist }, st);
}
export async function runPhotoMonths(started = Date.now(), until = BUDGET_MS) {
  const out: Any = { due: 0, req: 0, ok: 0, failed: 0, months: 0, files: 0, added: 0, left: 0, reasons: {} as Record<string, number>, stat: photoStat() };
  let list: Any[] = [];
  try { list = (await rpc("photo_user_due", { p_limit: PHOTO_M_DUE })) || []; }
  catch (e) { if (/photo_user_due/.test(short(e))) return { skip: "nosql" }; out.err = "due: " + short(e); return out; }
  if (!Array.isArray(list)) list = [];
  out.due = list.length;
  const byM = new Map<string, Any[]>();
  for (const x of list) {
    if (!isDay(x?.month) || !(num(x?.uid) > 0)) continue;
    const k = String(x.month).slice(0, 7) + "-01";
    byM.set(k, (byM.get(k) || []).concat([x]));
  }
  const t = kstToday();
  let size = PHOTO_AT_ONCE;
  for (const [m, xs] of byM) {
    for (let i = 0; i < xs.length;) {
      if (Date.now() - started > until) { out.left += xs.length - i; break; }
      const part = xs.slice(i, i + size);
      i += part.length;
      const e = monthLast(m) > t ? t : monthLast(m);
      out.req++;
      const got = await fetchUsers(part.map((x: Any) => num(x.uid)), m, e, "photo");
      const rows: Any[] = [];
      if (got.ok) {
        out.ok++;
        for (const x of part) {
          const st = photoStat();
          const photos = photosOfRecs(got.by.get(num(x.uid)) || [], st);
          const n = photos.reduce((a: number, p: Any) => a + p.files.length, 0);
          addStat(out.stat, st);
          rows.push({ id: x.id, month: m, status: "ok", files: n, photos });
          out.files += n; out.months++;
        }
      } else {
        out.failed++; out.reasons[got.reason] = (out.reasons[got.reason] || 0) + 1;
        for (const x of part) rows.push({ id: x.id, month: m, status: "fail", err: "앱 " + got.reason });
        if (got.reason === "timeout") size = Math.max(1, Math.floor(size / 2));
      }
      try { const s: Any = await rpc("photo_user_save", { p_rows: rows }); out.added += num(s?.added); }
      catch (e2) { out.err = "save: " + short(e2); return out; }
      if (!got.ok && /^http40[13]$/.test(got.reason)) { out.stop = got.reason; return out; }      /* 열쇠 문제 — 이번 차례 멈춤 */
      await sleep(PHOTO_M_GAP_MS);
    }
    if (Date.now() - started > until) break;
  }
  return out;
}


/* ============================================================
   앱 반 목록 · 반 명단 (20261113b · 온라인 반 가져오기 · .local/replit_반명단_요청.md 의 주소)
     GET /api/hub/classes               → { classes: [{ id, title, openDate, closeDate }] }
     GET /api/hub/classes/{id}/students → { students: [{ userId, name, grade, phone, parentPhone }] }
   모양이 조금 달라도 읽는다 · 주소가 없거나(404 · 405 · 501) 앱 화면(html)이 오면 「noapi」
   ============================================================ */
/* 20261113h — 앱이 화면(html)이나 JSON 이 아닌 것을 돌려주면 noapi(주소 없음 · 앱 업데이트 필요) · 404 · 405 · 501 은 상태 번호 그대로(「앱 응답 404 (/api/hub/classes)」)
   실패하면 { ok:false, reason, status, path, retry?, sec? } — 키 값 · 학생 정보는 넣지 않는다 · 함수 Logs 에 한 줄(종류 · 상태 · 이유 · ms) */
const APP_VER = "20261113h";
const isNoApi = (_status: number, body: Any) => body == null || typeof body !== "object";
const strOf = (v: unknown, n: number) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, n) : "");
const pickArr = (j: Any, keys: string[]): Any[] | null => {
  if (Array.isArray(j)) return j;
  for (const k of keys) { if (Array.isArray(j?.[k])) return j[k]; }
  for (const w of ["data", "result", "payload", "body"]) {                 /* { data: { classes: [...] } } 처럼 한 겹 더 감싼 모양 */
    const x = j?.[w];
    if (Array.isArray(x)) return x;
    if (x && typeof x === "object") for (const k of keys) { if (Array.isArray(x[k])) return x[k]; }
  }
  return null;
};
const shapeKeys = (j: Any) => (j && typeof j === "object" && !Array.isArray(j) ? Object.keys(j).slice(0, 8).map((k) => k.replace(/[^\w]/g, "").slice(0, 20)).join(",") : Array.isArray(j) ? "[배열]" : "");
const yes = (v: unknown) => v === true || v === 1 || /^(true|y|yes|1|ended|closed|done|finished|archived)$/i.test(String(v ?? ""));
const dateOf = (v: unknown) => dayStr(strOf(v, 40));   /* 20270102a — 반 날짜 한 곳(dayStr · 한국 날짜) */
export function classesOf(j: Any): Any[] {
  const arr = pickArr(j, ["classes", "items", "results", "list", "rows", "data"]);
  if (!arr) return [];
  return arr.map((c: Any) => {
    const idRaw = c?.id ?? c?.classId ?? c?.class_id ?? c?.uuid;
    const id = typeof idRaw === "number" ? idRaw : strOf(idRaw, 40);
    return {
      id: typeof id === "string" && /^\d+$/.test(id) ? Number(id) : id,
      title: strOf(c?.title ?? c?.name ?? c?.className ?? c?.class_name ?? c?.classTitle, 80),
      open: dateOf(c?.openDate ?? c?.open_date ?? c?.startDate ?? c?.start_date ?? c?.start ?? c?.startsAt),
      close: dateOf(c?.closeDate ?? c?.close_date ?? c?.endDate ?? c?.end_date ?? c?.end ?? c?.endsAt),
      count: num(c?.studentCount ?? c?.student_count ?? c?.studentsCount ?? c?.memberCount ?? (Array.isArray(c?.students) ? c.students.length : c?.students) ?? c?.count),
      ended: yes(c?.ended ?? c?.isEnded ?? c?.is_ended ?? c?.closed ?? c?.status),
    };
  }).filter((c: Any) => (typeof c.id === "number" ? c.id > 0 : /^[\w-]{1,40}$/.test(c.id)) && c.title).slice(0, 300);
}
export function rosterOf(j: Any): Any[] {
  const arr = pickArr(j, ["students", "members", "users", "items", "results", "list", "rows", "data"]);
  if (!arr) return [];
  return arr.map((s: Any) => ({
    uid: num(s?.userId ?? s?.user_id ?? s?.studentId ?? s?.student_id ?? s?.id ?? s?.user?.id),
    name: strOf(s?.name ?? s?.studentName ?? s?.student_name ?? s?.userName ?? s?.displayName ?? s?.user?.name, 40),
    grade: strOf(s?.grade ?? s?.schoolGrade ?? s?.school_grade ?? s?.gradeLevel, 10),
    phone: strOf(s?.phone ?? s?.studentPhone ?? s?.student_phone ?? s?.phoneNumber ?? s?.phone_number ?? s?.mobile, 20).replace(/\D/g, ""),
    parent: strOf(s?.parentPhone ?? s?.parent_phone ?? s?.guardianPhone ?? s?.parentPhoneNumber ?? s?.parent_phone_number, 20).replace(/\D/g, ""),
    /* 20261204c · 리플릿 1번 — 공유 레포트 토큰(이미 있는 것만 · 없으면 null) · 모양이 맞을 때만 */
    share: shareTok(s?.reportShareToken ?? s?.report_share_token ?? s?.shareToken ?? s?.share_token),
  })).filter((s: Any) => s.uid > 0 && s.name).slice(0, 500);
}
/* 20261209f — 공유 토큰이 빈 학생의 앱 반 번호(지금 반 먼저 · 정지 반은 이미 classes 에 없음 · 2개까지) */
export function shareClassIds(data: Any): number[] {
  const cur = String(data?.classTitle ?? "");
  return (Array.isArray(data?.classes) ? data.classes : []).filter((c: Any) => c && num(c.id) > 0 && !c.sus)
    .sort((a: Any, b: Any) => (Number(b.title === cur) - Number(a.title === cur)) || (Number(auxCls(a)) - Number(auxCls(b))) || (num(b.off) - num(a.off)))   /* 20270101f — 덤 반은 뒤로 */
    .map((c: Any) => num(c.id)).filter((v: number, i: number, a: number[]) => a.indexOf(v) === i).slice(0, 2);
}
/* 20261209f — 코치룸 [새로고침]: 공유 토큰이 빈 학생만, 그 학생 앱 반 명단을 읽어 그 학생 줄만 shareFill(밤 명단 맞추기 · 명단 열기와 같은 저장 · 비어 있거나 명단에서 채운 것만 바꿈)
   반 4개까지 · 앱 학생번호 · 토큰만 넘김(이름 · 번호 없음) */
export async function fillMissingShare(miss: Any[], maxCls = 4): Promise<Any> {
  const by = new Map<number, Set<number>>();
  for (const m of Array.isArray(miss) ? miss : []) for (const c of (m?.cls || [])) {
    if (!(num(m.uid) > 0) || !(num(c) > 0)) continue;
    if (!by.has(num(c))) by.set(num(c), new Set());
    by.get(num(c))!.add(num(m.uid));
  }
  const out = { want: 0, classes: 0, filled: 0, err: 0, got: [] as number[] };
  out.want = new Set((Array.isArray(miss) ? miss : []).map((m: Any) => num(m?.uid))).size;
  if (!by.size || !hubKey()) return out;
  const left = new Set<number>((Array.isArray(miss) ? miss : []).map((m: Any) => num(m?.uid)));
  for (const [c, uids] of [...by].slice(0, maxCls)) {
    if (![...uids].some((u) => left.has(u))) continue;                 /* 앞 반에서 이미 채운 학생만 남았으면 건너뜀 */
    const r = await appRoster(c);
    if (!r || !r.ok) { out.err++; continue; }
    out.classes++;
    const rows = (r.students || []).filter((s: Any) => s && uids.has(num(s.uid)) && left.has(num(s.uid)) && s.share);
    if (!rows.length) continue;
    const n = await shareFill(rows, c);
    out.filled += n;
    if (n > 0) rows.forEach((s: Any) => { left.delete(num(s.uid)); out.got.push(num(s.uid)); });
  }
  return out;
}
export function shareTok(v: unknown): string { const t = strOf(v, 130); return /^[A-Za-z0-9_-]{8,128}$/.test(t) ? t : ""; }
/* 명단의 공유 토큰 → student_links.app_share_code (migration-140 · 비어 있거나 명단에서 채운 것만 · 손으로 넣은 것은 그대로) · 140 전이면 조용히 0 */
/* 20261204e · migration-142 — 앱 반 번호를 같이 넘김: 반마다 토큰을 받아 두고 온라인 반 학생은 「지금 반」 토큰으로(예전 것은 지난 반 레포트) · 142 전이면 140 방식으로 */
export async function shareFill(rows: Any[], appClass?: unknown): Promise<number> {
  const list = (Array.isArray(rows) ? rows : []).filter((s: Any) => s && s.uid > 0 && s.share).map((s: Any) => ({ uid: s.uid, share: s.share }));
  if (!list.length) return 0;
  const ac = Number(appClass);
  if (Number.isFinite(ac) && ac > 0) {
    try { return Number(await rpc("app_roster_share_fill", { p_rows: list, p_app_class: ac })) || 0; } catch (e) { console.error("app-sync share fill2", short(e)); }
  }
  try { return Number(await rpc("app_roster_share_fill", { p_rows: list })) || 0; } catch (e) { console.error("app-sync share fill", short(e)); return 0; }
}
function hubFail(kind: string, path: string, r: { status: number; body: Any; ms: number; retry?: number; ctype?: string }): Any {
  const reason = isNoApi(r.status, r.body) ? "noapi" : failWhy(r.status, r.body);
  console.log("app-sync hub", kind, r.status, reason, r.ms + "ms", r.ctype || "");
  return { ok: false, reason, status: r.status, path, ...(r.status === 429 || reason === "busy" ? { retry: r.retry || 60 } : {}), ver: APP_VER };
}
function hubThrow(kind: string, path: string, e: unknown): Any {
  const to = (e as Error)?.name === "AbortError";
  console.log("app-sync hub", kind, 0, to ? "timeout" : "network", short(e));
  return to ? { ok: false, reason: "timeout", sec: Math.round(HUB_TIMEOUT_MS / 1000), path, ver: APP_VER } : { ok: false, reason: "network", path, ver: APP_VER };
}
async function appClasses(): Promise<Any> {
  const path = "/api/hub/classes";
  try {
    const r = await hubGet(path, { kind: "classes" });
    if (isNoApi(r.status, r.body) || !r.ok) return hubFail("classes", path, r);
    const list = classesOf(r.body);
    if (!list.length && !pickArr(r.body, ["classes", "items", "results", "list", "rows", "data"])) {
      console.log("app-sync hub classes shape", shapeKeys(r.body));
      return { ok: false, reason: "shape", status: r.status, path, keys: shapeKeys(r.body), ver: APP_VER };
    }
    return { ok: true, classes: list, ver: APP_VER };
  } catch (e) { return hubThrow("classes", path, e); }
}
async function appRoster(idIn: unknown): Promise<Any> {
  const id = typeof idIn === "number" ? idIn : strOf(idIn, 40);
  if (!(typeof id === "number" ? id > 0 : /^[\w-]{1,40}$/.test(id))) return { ok: false, reason: "input", ver: APP_VER };
  const path = "/api/hub/classes/" + encodeURIComponent(String(id)) + "/students";
  try {
    const r = await hubGet(path, { kind: "roster" });
    if (isNoApi(r.status, r.body) || !r.ok) return hubFail("roster", "/api/hub/classes/{id}/students", r);
    if (!pickArr(r.body, ["students", "members", "users", "items", "results", "list", "rows", "data"])) {
      console.log("app-sync hub roster shape", shapeKeys(r.body));
      return { ok: false, reason: "shape", status: r.status, path: "/api/hub/classes/{id}/students", keys: shapeKeys(r.body), ver: APP_VER };
    }
    return { ok: true, classId: id, students: rosterOf(r.body), ver: APP_VER };
  } catch (e) { return hubThrow("roster", "/api/hub/classes/{id}/students", e); }
}

/* 러닝노트 「지난 달 과제」 채우기 (20261204f · migration-143) — 학생 앱 기록(classes)에 있는 반 id 마다 앱 반 명단을 한 번 불러
   그 학생 토큰을 student_share_hist 에(반 id · 반 이름) · 이미 부른 반은 다시 부르지 않음(share_class_seen) · 5분마다 3반 · 하루 30번까지(SQL 이 셈)
   143 전이면 share_past_due 가 없어 조용히 넘어감 · 학생 이름 · 번호는 넘기지 않음(앱 학생번호 · 토큰만) */
export async function runSharePast(started = Date.now()): Promise<Any> {
  let due: Any[] = [];
  try { due = (await rpc("share_past_due", { p_limit: 3 })) || []; } catch (_e) { return null; }
  if (!Array.isArray(due) || !due.length) return null;
  const out = { classes: 0, n: 0, err: 0 };
  for (const c of due) {
    if (Date.now() - started > BUDGET_MS * 0.6) break;
    const r = await appRoster(Number(c.id));
    const rows = r && r.ok ? (r.students || []).filter((s: Any) => s && s.uid > 0 && s.share).map((s: Any) => ({ uid: s.uid, share: s.share })) : null;
    try {
      const v: Any = await rpc("share_past_save", { p_app_class: Number(c.id), p_title: String(c.title ?? "").slice(0, 80), p_rows: rows });
      if (rows) { out.classes++; out.n += Number(v?.n) || 0; } else out.err++;
    } catch (e) { out.err++; console.error("app-sync share past", short(e)); }
  }
  return out;
}

/* 온라인 반 명단 맞추기 (20261203a · migration-134 · 스위치 roster 기본 꺼짐) — 하루 한 번 · 적용 반만
   앱 반 명단을 받아 허브에 없는 앱 학생번호만 그 반 학생으로 추가(app_roster_auto_save) · 있는 학생은 건드리지 않음
   기록은 숫자 · 종류만(roster_fix_log) · 134 전이면 함수가 없어 조용히 넘어간다 */
export async function runRosterAuto(started = Date.now()): Promise<Any> {
  let due: Any[] = [];
  try { due = (await rpc("app_roster_auto_due", {})) || []; } catch (e) { return { err: "due: " + short(e) }; }
  if (!Array.isArray(due) || !due.length) return null;
  /* relink — 이름 + 번호가 같은 학생의 새 앱 아이디(새 학생을 만들지 않고 「앱 연결 필요」로 · migration-262) — 숫자만 셈
     (20270101e · migration-264 — 예전 아이디를 같이 받아 합치기는 하지 않음 · 지금 이어진 아이디 하나만 받음 · 원래 아이디로 안내) */
  const out = { classes: 0, created: 0, cand: 0, have: 0, relink: 0, err: 0, left: 0, share: 0, carry: 0 };
  for (const c of due) {
    if (Date.now() - started > BUDGET_MS * 0.85) { out.left++; continue; }
    const r = await appRoster(Number(c.app_class));
    if (!r.ok) { out.err++; await rpc("roster_fix_note", { p_kind: "err_roster", p_n: 1 }).catch(() => 0); continue; }
    try {
      const s: Any = await rpc("app_roster_auto_save", { p_class: String(c.name), p_app_class: Number(c.app_class), p_rows: r.students });
      if (s && s.ok) { out.classes++; out.created += Number(s.created) || 0; out.cand += Number(s.cand) || 0; out.have += Number(s.have) || 0; out.relink += Number(s.relink) || 0; out.err += Number(s.err) || 0; }
    } catch (e) { out.err++; console.error("app-sync roster save", short(e)); await rpc("roster_fix_note", { p_kind: "err_save", p_n: 1 }).catch(() => 0); }
    out.share += await shareFill(r.students, c.app_class);                       /* 새로 넣은 학생 · 있던 학생 모두 — 새로 생긴 토큰도 (20261204c) */
    /* 지난 달(종강) 반에 남아 있는 학생 중 이 반을 이어 듣는 학생 → 이 반으로 (migration-142 · 지난 반은 남김 · 142 전이면 조용히 0 · 20261204e) */
    try { const cv: Any = await rpc("online_carry_auto", { p_class: String(c.name) }); out.carry += Number(cv?.moved) || 0; } catch (e) { console.error("app-sync carry", short(e)); }
  }
  return out;
}

/* 20261219m — 앱 연결 채우기(migration-182) — 하루 한 번 · 앱 반 번호가 있고 앱 연결이 빈 학생이 있는 반(현강 · 온라인 모두)
   그 반 앱 명단(이름 · 번호)으로 · 확실하면 연결 · 애매하면 「연결 확인 필요」(코치룸 앱 연결 필요) · 기록은 숫자만 · 182 전이면 조용히 넘어감 */
export async function runRosterLink(started = Date.now()): Promise<Any> {
  let due: Any[] = [];
  try { due = (await rpc("app_roster_link_due", {})) || []; } catch (e) { return { err: "due: " + short(e) }; }
  if (!Array.isArray(due) || !due.length) return null;
  const out = { classes: 0, linked: 0, check: 0, err: 0, left: 0, share: 0 };
  for (const id of due.slice(0, 30)) {
    if (Date.now() - started > BUDGET_MS * 0.85) { out.left++; continue; }
    const r = await appRoster(Number(id));
    if (!r.ok) { out.err++; continue; }
    try {
      const x: Any = await rpc("app_roster_link", { p_app_class: Number(id), p_rows: r.students });
      if (x && x.ok) { out.classes++; out.linked += Number(x.linked) || 0; out.check += Number(x.check) || 0; }
      if (x && Number(x.linked) > 0) out.share += await shareFill(r.students, Number(id));
    } catch (e) { out.err++; console.error("app-sync roster link", short(e)); }
  }
  return out;
}

/* 20261226b — 반 배정(migration-222) — 한 시간에 한 번 · 코치룸 반에 이어진 앱 반(class_app_links) 명단
   코치룸에 없는 앱 학생 → 이름 같은 학생 연결 · 이어진 반이 하나면 그 반으로 · 여럿이면 「반 배정 필요」(코치룸 「오늘」) · 기록은 숫자만 · 222 전이면 조용히 넘어감 */
export async function runAssign(started = Date.now()): Promise<Any> {
  let due: Any[] = [];
  try { due = (await rpc("app_assign_due", {})) || []; } catch (e) { return { err: "due: " + short(e) }; }
  if (!Array.isArray(due) || !due.length) return null;
  const out = { classes: 0, linked: 0, created: 0, wait: 0, err: 0, left: 0 };
  for (const c of due.slice(0, 12)) {
    if (Date.now() - started > BUDGET_MS * 0.85) { out.left++; continue; }
    const r = await appRoster(Number(c.id));
    if (!r.ok) { out.err++; continue; }
    try {
      const x: Any = await rpc("app_assign_save", { p_app_class: Number(c.id), p_title: String(c.title || ""), p_rows: r.students });
      if (x && x.ok) { out.classes++; out.linked += Number(x.linked) || 0; out.created += Number(x.created) || 0; out.wait += Number(x.wait) || 0; }
    } catch (e) { out.err++; console.error("app-sync assign", short(e)); }
  }
  return out;
}

/* 빈 기록 다시 받기 (20261203b · migration-135 · 스위치 stale 기본 꺼짐) — 지문 목록 「기록 다시 받는 중」 줄이 있는 온라인 학생을 하루 한 번씩
   app_stale_due 가 고른 학생(오늘 아직 안 받은)만 · 직원 [다시 받기]와 같은 길(runList) · 기록은 숫자만(note_keep_log) · 135 전이면 함수가 없어 조용히 넘어간다 */
export async function runStaleAuto(started = Date.now()): Promise<Any> {
  let list: Any[] = [];
  try { list = (await rpc("app_stale_due", { p_limit: 10 })) || []; } catch (e) { return { err: "due: " + short(e) }; }
  if (!Array.isArray(list) || !list.length) return null;
  await rpc("note_keep_note", { p_kind: "stale_run", p_n: 1 }).catch(() => 0);
  try {
    const r: Any = await runList(list, started);
    const okN = Number(r?.saved) || 0, badN = Number(r?.failed) || 0;
    if (okN) await rpc("note_keep_note", { p_kind: "stale_ok", p_n: okN }).catch(() => 0);
    if (badN) await rpc("note_keep_note", { p_kind: "stale_fail", p_n: badN }).catch(() => 0);
    return { due: list.length, ok: okN, fail: badN };
  } catch (e) {
    console.error("app-sync stale", short(e));
    await rpc("note_keep_note", { p_kind: "stale_err", p_n: 1 }).catch(() => 0);
    return { due: list.length, err: "run: " + short(e) };
  }
}

/* 💬 학생 한마디 (138 · 20261203e) — 스위치 notes 켜짐 · 한 번에 50명 · 학생마다 한 시간에 한 번 · 최근 3일 제출의 학생 글
   앱 허브 전용 통로 GET /api/hub/submission-notes(리플릿 작업 뒤)가 없으면(404 · 405) 「notes_noapi」만 남기고 조용히 넘어간다
   받는 것: 제출 번호 · 앱 학생 번호 · 글 · 점수 · 파일 목록 — 허브는 앱 학생 번호로 학생을 찾아 저장(이름 · 전화번호는 받지도 저장하지도 않음) · 로그에는 숫자만 */
export function notesOf(j: Any): Any[] {
  const arr = Array.isArray(j) ? j : (j?.notes ?? j?.submissions ?? j?.data ?? j?.results ?? []);
  return (Array.isArray(arr) ? arr : []).filter((x: Any) => x && typeof x === "object" && num(x.submissionId ?? x.id) > 0 && num(x.userId ?? x.user_id) > 0)
    .slice(0, 2000)
    .map((x: Any) => ({
      submissionId: num(x.submissionId ?? x.id), userId: num(x.userId ?? x.user_id), classId: x.classId == null ? "" : String(x.classId).slice(0, 20),
      lectureItemId: x.lectureItemId ?? null, submittedAt: String(x.submittedAt ?? ""), category: String(x.category ?? "").slice(0, 60),
      message: typeof x.message === "string" ? x.message.slice(0, 2000) : "", selfPraise: typeof x.selfPraise === "string" ? x.selfPraise.slice(0, 2000) : "",
      improvement: typeof x.improvement === "string" ? x.improvement.slice(0, 2000) : "", quizAnswer: typeof x.quizAnswer === "string" ? x.quizAnswer.slice(0, 2000) : "",
      categoryResults: x.categoryResults ?? null, correctCount: x.correctCount ?? null, correctTotal: x.correctTotal ?? null,
      solvingTimeMinutes: x.solvingTimeMinutes ?? null, solvingTimeSeconds: x.solvingTimeSeconds ?? null,
      wrongAnswerScore: x.wrongAnswerScore ?? null, textComprehensionScore: x.textComprehensionScore ?? null,
      hasTeacherFeedback: x.hasTeacherFeedback === true || (typeof x.teacherFeedback === "string" && x.teacherFeedback.trim() !== ""),
      files: Array.isArray(x.files) ? x.files.slice(0, 20) : typeof x.files === "string" ? x.files.slice(0, 20000) : [],
    }));
}
export async function runNotesAuto(started = Date.now()): Promise<Any> {
  if (!hubKey()) return null;
  let list: Any[] = [];
  try { list = (await rpc("app_notes_due", { p_limit: 50 })) || []; } catch (_e) { return null; }    /* 138 전이면 함수가 없음 → 그냥 넘어감 */
  if (!Array.isArray(list) || !list.length) return null;
  const ids = list.map((x: Any) => num(x?.uid)).filter((n: number) => n > 0);
  if (!ids.length) return null;
  const day = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
  const q = "/api/hub/submission-notes?userIds=" + ids.join(",") + "&from=" + day(Date.now() - 3 * 86400000) + "&to=" + day(Date.now());
  await rpc("class_c_note", { p_kind: "notes_run", p_n: 1 }).catch(() => 0);
  try {
    const r = await hubGet(q, { kind: "notes", students: ids.length, days: 4 });
    if (r.status === 404 || r.status === 405 || (r.ok && !/json/i.test(r.ctype || ""))) {
      await rpc("class_c_note", { p_kind: "notes_noapi", p_n: 1 }).catch(() => 0);
      return { due: ids.length, noapi: true };
    }
    if (!r.ok) { await rpc("class_c_note", { p_kind: "notes_fail", p_n: 1 }).catch(() => 0); return { due: ids.length, fail: r.status }; }
    const rows = notesOf(r.body);
    const saved = rows.length ? Number(await rpc("app_notes_save", { p_rows: rows, p_origin: APP_BASE.replace(/\/+$/, "") })) || 0 : 0;
    if (saved) await rpc("class_c_note", { p_kind: "notes_saved", p_n: saved }).catch(() => 0);
    return { due: ids.length, got: rows.length, saved, ms: Date.now() - started };
  } catch (e) {
    console.error("app-sync notes", short(e));
    await rpc("class_c_note", { p_kind: "notes_err", p_n: 1 }).catch(() => 0);
    return { due: ids.length, err: short(e) };
  }
}

/* 받은 크기 — 이번 실행에서 앱에서 받은 글자 수 합(KB · 소수 한 자리) */
export function kbOf(): number { return Math.round(Object.values(hubBytes).reduce((a, b) => a + b, 0) / 102.4) / 10; }
/* 동기화 기록 (105) — 숫자 · 이유 코드만 (이름 · 번호 · 열쇠 값 없음) · 105 전이면 함수가 없어 그냥 넘어간다 */
async function logRun(kind: string, sum: Any) {
  try { await rpc("app_sync_log", { p_kind: kind, p_sum: { ...sum, hub: !!hubKey() } }); }
  catch (e) { console.error("app-sync log", short(e)); }
}

async function handle(req: Request, cors: Record<string, string>) {
  if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ ok: false, reason: "config", message: "서버 설정을 읽지 못했습니다." }, cors);
  const body: Any = await req.json().catch(() => ({}));
  const cronKey = req.headers.get("x-cron-key") ?? "";

  /* 1) 5분마다 자동 */
  if (cronKey) {
    let okKey = false;
    try { okKey = (await rpc("note_cron_ok", { p_key: cronKey })) === true; } catch (e) {
      return json({ ok: false, reason: "nosql", message: String((e as Error).message || e).slice(0, 160) }, cors);
    }
    if (!okKey) return json({ ok: false, reason: "auth" }, cors, 403);
    const now = typeof body.now === "string" && /^\d{4}-\d{2}-\d{2}T/.test(body.now) ? body.now : new Date().toISOString();
    const started = Date.now();
    const turn = await isoTurn();                                         /* 20261222l — 같은 일꾼에서 겹치지 않게 */
    const rid = await runStart(body.job === "side" ? "side" : "cron");
    try {
      return await cronJob(body, now, started, rid, turn.wait, cors);
    } catch (e) {
      await runDone(rid, { err: short(e), wait: turn.wait });
      throw e;
    } finally { turn.done(); }
  }
  return await staffJob(body, req, cors);
}

async function cronJob(body: Any, now: string, started: number, rid: number, wait: number, cors: Record<string, string>): Promise<Response> {
  {
    /* 20261222h · 193 — 일 나누기: 예약 'app-sync'(기록만) · 예약 'app-sync-side'(job: "side" — 명단 · 토큰 · 연결 · 빈 기록 · 한마디 · 옛 기록 · 사진 목록 · 사진 공유)
       서로 다른 함수 실행이라 시간 · 메모리를 나눠 쓰지 않는다 */
    if (body.job === "side") {
      const hr = (new Date(Date.parse(now) + 9 * 3600000)).getUTCHours(), night = hr >= 1 && hr < 6;
      let link: Any = null, old: Any = null, roster: Any = null, stale: Any = null, notes: Any = null, past: Any = null, photo: Any = null, photoM: Any = null;
      /* 온라인 반 명단 맞추기 — 하루 한 번(스위치 켜짐 · 적용 반) (20261203a) */
      await runStage(rid, "roster");
      if (hubKey()) roster = await runRosterAuto(started).catch((e) => ({ err: "run: " + short(e) }));
      /* 러닝노트 「지난 달 과제」 토큰 채우기 — 안 부른 반만 · 하루 30번까지 (143 · 20261204f) */
      if (hubKey() && Date.now() - started < BUDGET_MS * 0.2) past = await runSharePast(started).catch((e) => ({ err: "run: " + short(e) }));
      if (past) roster = { ...(roster || {}), past };
      /* 앱 연결 채우기 — 하루 한 번 · 반 앱 명단 이름 · 번호 (182 · 20261219m) */
      if (hubKey() && Date.now() - started < BUDGET_MS * 0.25) { const rl = await runRosterLink(started).catch((e) => ({ err: "run: " + short(e) })); if (rl) roster = { ...(roster || {}), link: rl }; }
      /* 반 배정 — 한 시간에 한 번 · 현강 반에 이어진 앱 반 명단 (222 · 20261226b) */
      if (hubKey() && Date.now() - started < BUDGET_MS * 0.28) { const ra = await runAssign(started).catch((e) => ({ err: "run: " + short(e) })); if (ra) roster = { ...(roster || {}), assign: ra }; }
      /* 빈 기록 다시 받기 — 하루 한 번 · 학생마다(스위치 stale · 20261203b) */
      await runStage(rid, "stale");
      if (Date.now() - started < BUDGET_MS * 0.3) stale = await runStaleAuto(started).catch((e) => ({ err: "run: " + short(e) }));
      /* 💬 학생 한마디 — 스위치 notes · 앱 통로가 없으면 조용히 건너뜀 (138 · 20261203e) */
      if (Date.now() - started < BUDGET_MS * 0.35) notes = await runNotesAuto(started).catch((e) => ({ err: "run: " + short(e) }));
      /* 옛 기록 (104 · 105 · 106) — 1명 × 한 달씩 · 함수 시간 60% 까지(밤에는 80%) */
      await runStage(rid, "old");
      if (!hubKey()) old = { skip: "nokey" };
      else if (Date.now() - started >= BUDGET_MS * 0.5) old = { skip: "time" };
      else old = await runOldMonths(started, night ? BUDGET_MS * 0.8 : BUDGET_MS * 0.6, night).catch((e) => ({ err: "run: " + short(e) }));
      /* 1년 치 사진 목록 — 학생 × 달(187) · 사진 공유(186) · 함수 시간 끝까지 */
      await runStage(rid, "photoMonths");
      if (hubKey() && Date.now() - started < BUDGET_MS * 0.8) photoM = await runPhotoMonths(started, BUDGET_MS * 0.9).catch((e) => ({ err: "run: " + short(e) }));
      await runStage(rid, "photoShares");
      if (Date.now() - started < BUDGET_MS * 0.85) photo = await runPhotoShares(started, BUDGET_MS).catch((e) => ({ err: "run: " + short(e) }));
      /* 앱 연결 찾기(app_link_due) — 낮에만 */
      if (!night && hubKey() && Date.now() - started < BUDGET_MS * 0.9) {
        let ll: Any[] = [];
        try { ll = (await rpc("app_link_due", { p_limit: 20 })) || []; } catch (e) { link = { err: "due: " + short(e) }; }
        if (ll.length) link = await runLink(ll, started);
      }
      await flushCalls();
      await logRun("side", { night, link, old, ...(photoM ? { photoMonths: photoM } : {}), ...(photo ? { photoShares: photo } : {}), ...(roster ? { roster } : {}), ...(stale ? { stale } : {}), ...(notes ? { notes } : {}), kb: kbOf(), wait, mem: memMb(), ms: Date.now() - started });
      await runDone(rid, { kb: kbOf(), wait, old: old ? { done: old.done ?? null, left: old.left ?? null } : null, ms: Date.now() - started });
      return json({ ok: true, job: "side", night, ...(link ? { link } : {}), ...(old && (old.tried || old.err || old.skip) ? { old } : {}), ...(roster ? { roster } : {}), ...(stale ? { stale } : {}) }, cors);
    }
    /* 기록 받기 — 오래 안 받은 학생부터(193) · 저장본이 있으면 최근 14일만(밤 1 ~ 6시는 60일) 받아 합침 */
    await runStage(rid, "due");
    const due: Any = await rpc("app_sync_due", { p_now: now, p_limit: 120 });
    const list: Any[] = due?.students || [];
    /* 20261222i — 회차 시작 표시(끝 기록 cron 이 없으면 중간에 죽은 회차 · check-app-sync-1222.sql) · 오류가 나도 끝 기록을 남김 */
    await logRun("cron_start", { due: list.length, retry: list.filter((x: Any) => num(x?.try) > 0).length });
    let r: Any;
    await runStage(rid, "list " + list.length);
    try { r = await runList(list, started, { days: due?.night ? NIGHT_DAYS : RECENT_DAYS, rid }); }
    catch (e) { r = { err: "run: " + short(e), saved: 0, win: 0, full: 0 }; console.error("app-sync run", short(e)); }
    await flushCalls();
    const kb = kbOf(), n = (r as Any).win + (r as Any).full;
    const sizes = kbParts(r as Any);
    await logRun("cron", { night: !!due?.night, due: list.length, ...r, kb, kbPer: n ? Math.round(kb * 10 / n) / 10 : 0, ...sizes, wait, mem: memMb(), ms: Date.now() - started });
    await runDone(rid, { saved: num((r as Any).saved), left: num((r as Any).left), same: num((r as Any).same), kb, wait, ms: Date.now() - started });
    return json({ ok: true, night: !!due?.night, due: list.length, ...r, kb }, cors);
  }
}

/* 20261222l — 학생 1명당 KB 나눠 보기(check-app-sync-1222.sql 30 · 31): 앱 응답(창 · 처음 · 영역 채우기) · 저장본 읽기 · 저장 보내기 */
export function kbParts(r: Any) {
  const k = (b: number, n: number) => n > 0 ? Math.round(b / 102.4 / n) / 10 : 0;
  const win = num(r?.win), full = num(r?.full), n = win + full, p = r?.part || {};
  const pn = num(p.n) || 0;
  return {
    kbWin: k(num(r?.rxWin), win), kbFull: k(num(r?.rxFull), full), kbParts: k(hubBytes.parts || 0, n),
    prevKb: k(rpcIn.app_sync_prev_cut || rpcIn.app_sync_prev || 0, win), saveKb: k(rpcOut.app_sync_save || 0, n),
    partKb: pn ? { cal: Math.round(p.cal * 10 / pn) / 10, lec: Math.round(p.lec * 10 / pn) / 10, hw: Math.round(p.hw * 10 / pn) / 10, other: Math.round(p.other * 10 / pn) / 10 } : null,
  };
}

async function staffJob(body: Any, req: Request, cors: Record<string, string>): Promise<Response> {

  /* 2) 코치룸 [새로고침] — 로그인한 운영진 */
  if (body.action !== "refresh" && body.action !== "link" && body.action !== "app_classes" && body.action !== "app_roster" && body.action !== "share_fill") return json({ ok: false, reason: "input" }, cors, 400);
  const auth = req.headers.get("authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? "";
  if (!/^Bearer\s+\S+/.test(auth) || !apikey) return json({ ok: false, reason: "login", message: "코치룸에 다시 로그인해 주세요." }, cors, 401);
  let staff = false;
  try { staff = (await rpc("is_staff", {}, auth, apikey)) === true; } catch { staff = false; }
  if (!staff) return json({ ok: false, reason: "auth", message: "운영진만 할 수 있습니다." }, cors, 403);
  const ids: string[] = (Array.isArray(body.students) ? body.students : []).map((x: unknown) => String(x ?? "")).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 60);
  const cls = String(body.class ?? "").slice(0, 60);
  /* 앱 반 목록 · 반 명단 (20261113b · 온라인 반 가져오기) — 앱에 주소가 아직 없으면 { ok: false, reason: "noapi" } (화면 「앱 업데이트 필요」 · 아무것도 넣지 않음) */
  if (body.action === "app_classes" || body.action === "app_roster") {
    if (!hubKey()) return json({ ok: false, reason: "nokey", message: "앱 읽기 열쇠(HUB_READ_KEY)가 아직 없습니다.", ver: APP_VER }, cors);
    const r = body.action === "app_classes" ? await appClasses() : await appRoster(body.classId);
    /* 명단을 볼 때마다 — 이미 연결된 학생의 빈 공유 토큰을 채움 (20261204c · 손으로 넣은 것은 그대로) */
    /* 20261219m — 명단을 볼 때 그 반 빈 앱 연결도 채움(이름 · 번호가 확실할 때만 · 애매하면 「연결 확인 필요」 · 182 전이면 조용히 넘어감) */
    if (body.action === "app_roster" && r && r.ok) {
      try { const x: Any = await rpc("app_roster_link", { p_app_class: Number(body.classId), p_rows: r.students }); if (x && x.ok) { r.linked = Number(x.linked) || 0; r.linkCheck = Number(x.check) || 0; } } catch (e) { console.error("app-sync roster link", short(e)); }
    }
    if (body.action === "app_roster" && r && r.ok) r.shareFilled = await shareFill(r.students, body.classId);
    /* 20261226b — 현강 반에 이어진 앱 반이면 반 배정도(222 · 이어진 반이 없으면 ok:false 로 조용히 · 222 전이면 넘어감) */
    if (body.action === "app_roster" && r && r.ok) {
      try { const x: Any = await rpc("app_assign_save", { p_app_class: Number(body.classId), p_title: "", p_rows: r.students }); if (x && x.ok) r.assign = { linked: Number(x.linked) || 0, created: Number(x.created) || 0, wait: Number(x.wait) || 0 }; } catch (e) { console.error("app-sync assign", short(e)); }
    }
    /* 이어 듣는 학생 옮기기 — 명단을 열 때도 자동(버튼 없음 · 일지에만 · 20261204e · migration-142) · 142 전이면 조용히 넘어감 */
    if (body.action === "app_roster" && r && r.ok) {
      try { const cv: Any = await rpc("online_carry_auto", { p_class: null }); r.carried = Number(cv?.moved) || 0; } catch (e) { console.error("app-sync carry", short(e)); }
    }
    await flushCalls();
    return json(r, cors);
  }
  /* 20261215e — 결산 ③ 풀이 흔적 링크: 공유 토큰이 빈 학생의 앱 반 명단만 읽어 채움(기록은 다시 받지 않음 · 예전엔 학생마다 [새로고침] 1년치)
     { action: "share_fill", rows: [{ uid, cls: [앱 반 번호] }] } · 20명 · 반 12개까지 · 앱 학생번호 · 반 번호만(이름 · 번호 없음) · 돌려줌 = 숫자 + 채운 앱 학생번호 */
  if (body.action === "share_fill") {
    if (!hubKey()) return json({ ok: false, reason: "nokey", message: "앱 읽기 열쇠(HUB_READ_KEY)가 아직 없습니다." }, cors);
    const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 20).map((x: Any) => ({ uid: num(x?.uid), cls: (Array.isArray(x?.cls) ? x.cls : []).map(num).filter((c: number) => c > 0).slice(0, 3) }))
      .filter((x: Any) => x.uid > 0 && x.cls.length);
    if (!rows.length) return json({ ok: false, reason: "input" }, cors, 400);
    const r = await fillMissingShare(rows, 12).catch((e) => ({ err: short(e) }));
    await flushCalls();
    return json({ ok: true, ...r }, cors);
  }
  /* 학생 카드 [다시 찾기] — 그 학생만 앱에서 찾기 (20261110m) */
  if (body.action === "link") {
    if (!ids.length) return json({ ok: false, reason: "input" }, cors, 400);
    if (!hubKey()) return json({ ok: false, reason: "nokey", message: "앱 읽기 열쇠(HUB_READ_KEY)가 아직 없습니다." }, cors);
    const ll: Any[] = await rpc("app_link_due", { p_limit: ids.length, p_students: ids }) || [];
    const lr = await runLink(ll);
    await flushCalls();
    return json({ ok: true, ...lr }, cors);
  }
  if (!ids.length && !cls) return json({ ok: false, reason: "input", message: "반이나 학생을 골라 주세요." }, cors, 400);
  const list: Any[] = await rpc("app_sync_targets", { p_students: ids.length ? ids : null, p_class: cls || null }) || [];
  const r = await runList(list, Date.now(), { days: NIGHT_DAYS });     /* 20261222h — [새로고침]도 1년 치 대신 최근 60일만 받아 합침(저장본이 없으면 수강 시작일부터) */
  /* 20261209f — 공유 토큰이 빈 학생(앱 학생번호는 있음) → 그 반 명단에서 토큰 채움 · 밤 명단 맞추기를 기다리지 않음 */
  const share = (r as Any).noShare && (r as Any).noShare.length ? await fillMissingShare((r as Any).noShare).catch((e) => ({ err: short(e) })) : null;
  await flushCalls();
  await logRun("refresh", { due: list.length, ...r, ...(share ? { share } : {}) });
  return json({ ok: true, due: list.length, ...r, ...(share ? { share } : {}) }, cors);
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, cors, 405);
  try {
    return await handle(req, cors);
  } catch (e) {
    console.error("app-sync error", String((e as Error).message || e).slice(0, 300));
    return json({ ok: false, reason: "error", message: "과제 기록을 받지 못했습니다." }, cors, 200);
  }
});
