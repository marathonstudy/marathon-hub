// ============================================================
//  kakao-send — 레포트 알림톡 발송 (솔라피)
//
//  코치룸 ④ 발송 → [알림톡 보내기] · [나에게 시험 발송] · [설정]의 알림톡 칸이 부른다. 로그인한 직원만 (조교 · 선생님 같다).
//    action "health" — 「문자 발송 → 연결 상태」 (20261031m) · 필요한 Secrets 가 들어갔는지 true/false 만 돌려준다. 값은 절대 돌려주지 않는다.
//    action "status" — health 와 같고 알림톡 설정(cfg)을 더한다. 템플릿 ID 도 값이 아니라 있음/없음(templateSet)만.
//    action "send"   — { week, students: [학생 id], resend } 화면은 학생 id 만 보낸다. 번호 · 링크 코드 · 이름 · 수업일은
//                      부른 직원의 로그인으로 DB 함수 kakao_prepare 가 찾는다 (공개 전 · 이미 보냄 · 번호 없음은 건너뛴다,
//                      한 번에 100명 · 하루 최대 건수). 보낸 결과는 kakao_record 로 기록(번호는 뒤 4자리만).
//                      fallback: true — 「카톡으로 보내기(안 받는 사람은 문자로)」 · 설정의 「문자로 대신 보내기」가 꺼져 있어도 이번만 문자로 대신
//    action "test"   — { week, students } 그 주 레포트가 공개된 첫 학생 내용으로, 설정에 넣은 내 번호에 한 건만.
//    who: "student" (send · test) — 학생 본인에게 학생용 알림톡 (migration-071 · 20261108c)
//                      test (20261229i · migration-255 kakao_prepare_student_test) — 학생 번호가 아니라 [설정]의 내 시험 번호로만 한 통 · 고른 학생 중 공개 · 학생 링크 있는 첫 학생 내용
//                      { latest: true, tpl } — 설정 칸 옆 [시험 발송](원장만 · 칸의 코드로 · 가장 최근 공개 레포트)
//                      템플릿 코드는 코드 파일이 아니라 설정(app_settings 'kakao_tpl' · 원장만 고침)에서 DB 함수 kakao_prepare_student 가 돌려준다
//                      변수 #{날짜} #{이름} #{링크}(학생 링크 전체 주소) · 버튼 [레포트 보기](웹링크 #{링크}) · 코드가 비어 있으면 reason notpl
//                      20261229b (migration-251) — 새 템플릿 「주간레포트안내_학생」은 학부모 v2 와 같은 변수라 #{수업일} · #{코드}(학생 링크 코드 · 학부모 코드 아님)도 넘김
//                      버튼 = /me/?c=#{코드} · 251 전에는 줄의 link(…/me/#학생코드)에서 코드를 꺼냄 · 예전 변수 #{날짜} · #{링크}도 그대로
//                      학부모(기본 who)는 그대로 기존 템플릿(SOLAPI_TEMPLATE_ID · #{이름} #{수업일} #{코드}) — 기존 템플릿은 건드리지 않는다
//                      대체 문자는 학부모와 같다 (아래 084)
//    대체 문자 (migration-084 · 20261108p) — 솔라피 자동 대체(disableSms false)는 쓰지 않는다 (버튼 링크가 빠진 템플릿 글만 가서)
//                      대체 문자를 쓰는 때(fallback: true · 설정 「알림톡이 실패하면 문자로 대신 보내기」)는 보낸 줄마다 kakao_alt_put 으로
//                      「다시 보낼 문자」(번호 · 글)를 남기고 → note-remind 가 매분 결과를 물어 실패한 사람만 그 글(본문에 링크)로 문자
//                      글 = body.alt [{ student_id, target, text }](문자 발송 화면의 그 사람 문자 글) · 없으면 문구 관리 「레포트 안내」로 채움
//                      altClient: true — 솔라피가 바로 받지 않은 줄은 화면이 바로 다시 보내므로 남기지 않는다
//    학부모 템플릿 코드 (migration-072 · 20261108d) — 설정(app_settings 'kakao_tpl' parent · 원장만 고침)에 있으면 그 코드,
//                      비어 있으면 지금처럼 Secrets 의 SOLAPI_TEMPLATE_ID. 새 템플릿(「주간레포트안내_v2」)은 설정에 코드만 넣으면 바로 바뀐다
//    action "test" { tpl, latest: true } — 설정 칸 옆 [시험 발송]: 원장만 · 칸에 넣은 코드(저장 전에도)로 · 가장 최근 공개 레포트 내용으로 내 시험 번호에 한 통
//    kind "online" (migration-129 · 20261126a) — 온라인 반 레포트 알림톡(학생 / 학부모 × 다 완주 · 1~n일 빠짐 · 더 빠짐 = 템플릿 6개)
//                      템플릿 코드는 설정(app_settings 'online_report' · 원장만) · 줄은 online_report_prepare · 기록 online_report_record
//                      test = 내 시험 번호로 경우마다 한 통 · 대체 문자는 위 084 와 같은 길(kakao_alt) · 현강 흐름은 그대로
//    kind "trial" (migration-218 · 20261225i) — 체험 학생 자동 레포트 알림(첫 제출 · 체험 완주 × 학생 · 학부모 · 평생 한 번)
//                      예약(헤더 x-cron-key · trial_notify_cron 10분마다 3분째 · 스위치 「체험 자동 알림」이 켜져 있을 때만) action "auto" — 줄 · 글은 trial_notify_due(service_role)
//                      코치룸 🧪 체험반 [시험 발송](원장 로그인) action "test" — 원장 시험 번호로 네 가지 · 실제 양식(staff_trial_notify_test)
//                      템플릿 코드(설정 app_settings 'trial' tpl)가 있으면 알림톡(#{이름} #{링크} · 대체 문자 없음) · 없으면 링크 든 문자(LMS)
//                      온라인 반 발송 꺼짐(send_quiet)과 상관없이 이 알림만 나감 — 지금도 체험 학생인지 · 밤 시간 · 번호는 SQL 이 보내기 직전에 다시 봄
//    kind "yearend" (migration-153 · 20261210c) — N년 결산 알림톡(channel kt · 정보성 템플릿 4개 · 대체 문자 없음) · 1월 마라톤 신청 광고 문자(channel sms · LMS)
//                      줄 · 글은 yearend_prepare(밤 9시 ~ 아침 8시 막음 · 같은 번호 학부모 한 통 · 이미 보냄 · 하루 한도 · 변수 광고어 뺌) · 기록 yearend_record
//  솔라피는 「접수」 결과만 바로 알려 준다 (실제 도착 여부는 솔라피 콘솔의 발송 내역에서 본다).
//
//  키 — Supabase 대시보드 → Edge Functions → Secrets 에만 넣는다. 이 파일 · 저장소 · 화면에는 어떤 키도 없다.
//    SOLAPI_API_KEY · SOLAPI_API_SECRET · SOLAPI_PFID(카카오 채널 pfId) · SOLAPI_TEMPLATE_ID · SOLAPI_SENDER(등록된 발신번호)
//    service_role 키는 쓰지 않는다 — 체험 알림 예약(kind "trial" · 예약 키)만 함수 환경에 기본으로 있는 SUPABASE_SERVICE_ROLE_KEY 로 DB 를 부른다(king-send 와 같음).
//
//  배포: 대시보드 → Edge Functions → Deploy a new function → Via Editor → 이름 kakao-send → 이 파일 전체 → Deploy
//        → Verify JWT 끄기 (로그인 확인은 이 함수가 DB 에 직접 한다 — README 참고)
// ============================================================

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const SOLAPI = "https://api.solapi.com/messages/v4/send-many/detail";
const KEYS = ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_PFID", "SOLAPI_TEMPLATE_ID", "SOLAPI_SENDER"];
const TPL_RE = /^[A-Za-z0-9_-]{4,80}$/;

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

/* 학생 알림톡 #{코드} — 학생 링크 코드 (251 의 code · 그 전에는 link …/me/#코드 의 뒤) */
function studentCode(r: Any): string {
  const c = String(r?.code || "").trim();
  if (c) return c;
  const m = /\/me\/#([A-Za-z0-9_-]+)$/.exec(String(r?.link || ""));
  return m ? m[1] : "";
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
  unpublished: "공개 전",
  nolink: "학부모 링크 없음",
  nophone: "번호 없음",
  already: "이미 보냄",
  same: "학부모와 같은 번호",
};
const SITE = "https://marathonstudy.github.io/marathon-hub";          // 학생 링크 앞부분 (assets/config.js 의 siteUrl 과 같다)

async function handle(req: Request, cors: Record<string, string>) {
  /* 체험 알림 예약(20261225i) — 로그인 토큰 대신 예약 키 */
  const cronKey = req.headers.get("x-cron-key") ?? "";
  if (cronKey) return await trialCron(req, cronKey, cors);
  const auth = req.headers.get("authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!/^Bearer\s+\S+/.test(auth) || !apikey) return json({ ok: false, reason: "login", message: "코치룸에 다시 로그인해 주세요." }, cors, 401);
  const body: Any = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  /* 직원 확인 (설정 읽기로) */
  let cfg: Any;
  try {
    cfg = await rpcAs(auth, apikey, "kakao_settings_get", {});
  } catch (e) {
    const m = String((e as Error).message || e);
    if (/Could not find the function|schema cache/i.test(m)) return json({ ok: false, reason: "nosql", message: "migration-020 SQL 을 먼저 실행해 주세요." }, cors, 200);
    return json({ ok: false, reason: "auth", message: m }, cors, 403);
  }

  const have: Record<string, boolean> = {};
  KEYS.forEach((k) => { have[k] = !!env(k); });
  /* 학부모 템플릿 — 설정에 코드가 있으면 Secrets 대신 (072) · 072 전이면 Secrets 그대로 */
  let parentTpl = "";
  try { parentTpl = String((await rpcAs(auth, apikey, "kakao_parent_tpl", {})) || "").trim(); } catch { parentTpl = ""; }
  if (parentTpl && !TPL_RE.test(parentTpl)) parentTpl = "";
  if (parentTpl) have.SOLAPI_TEMPLATE_ID = true;
  const studentTpl = !!cfg?.studentTpl;
  if (action === "health") return json({ ok: true, keys: have, ready: KEYS.every((k) => have[k]), studentTpl }, cors);
  if (action === "status") {
    return json({ ok: true, keys: have, templateSet: have.SOLAPI_TEMPLATE_ID, templateFrom: parentTpl ? "settings" : (env("SOLAPI_TEMPLATE_ID") ? "secrets" : ""), studentTpl, cfg }, cors);
  }
  /* 온라인 반 레포트 알림톡 (migration-129 · 20261126a) — 아래 현강 흐름과 따로 (현강 코드는 그대로) */
  if (body.kind === "online") return await onlineReport(auth, apikey, body, action, have, cors);
  /* 체험 알림 [시험 발송] (migration-218 · 20261225i) — 원장만 */
  if (body.kind === "trial") return await trialTest(auth, apikey, action, cors);
  /* N년 결산 알림톡 · 1월 신청 광고 문자 (migration-153 · 20261210c) — 아래 현강 흐름과 따로 */
  if (body.kind === "yearend") return await yearEnd(auth, apikey, body, action, have, cors);

  /* 설정 칸 옆 [시험 발송] — 원장만 · 칸의 코드로 (저장 전에도) · 가장 최근 공개 레포트 */
  const who = body.who === "student" ? "student" : "parent";
  const latest = action === "test" && body.latest === true;
  let testTpl = "";
  if (latest) {
    if (!cfg?.owner) return json({ ok: false, reason: "auth", message: "템플릿 시험 발송은 원장 계정만 할 수 있습니다." }, cors, 403);
    testTpl = String(body.tpl ?? "").trim();
    if (testTpl && !TPL_RE.test(testTpl)) return json({ ok: false, reason: "input", message: "템플릿 코드는 솔라피에 보이는 영문 · 숫자 코드를 그대로 넣어 주세요." }, cors, 400);
  }
  if (latest && who === "parent") {
    let pick: Any;
    try { pick = await rpcAs(auth, apikey, "kakao_test_pick", {}); } catch (e) {
      return json({ ok: false, reason: "nosql", message: "migration-072 SQL 을 먼저 실행해 주세요 — " + String((e as Error).message || e).slice(0, 120) }, cors, 200);
    }
    if (!pick?.ok) return json({ ok: false, reason: "unpublished", message: pick?.message || "공개된 레포트가 있어야 시험 발송을 할 수 있습니다." }, cors, 200);
    body.week = pick.week; body.students = [pick.student];
  }
  if (action !== "send" && action !== "test") return json({ ok: false, reason: "input", message: "알 수 없는 요청입니다." }, cors, 400);
  const stuTest = who === "student" && action === "test";                 /* 학생 시험 — 내 시험 번호로만 (255) */

  const week = String(body.week ?? "");
  const students: string[] = (Array.isArray(body.students) ? body.students : []).map((x: unknown) => String(x ?? "")).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x));
  if (!(stuTest && latest) && !/^\d{4}-\d{2}-\d{2}$/.test(week)) return json({ ok: false, reason: "input", message: "주차를 골라 주세요." }, cors, 400);
  if (!(stuTest && latest) && !students.length) return json({ ok: false, reason: "input", message: "보낼 학생을 골라 주세요." }, cors, 400);
  if (students.length > 100) return json({ ok: false, reason: "max", message: "한 번에 100명까지 보낼 수 있습니다." }, cors, 400);
  const missing = KEYS.filter((k) => !have[k]);
  if (missing.length) {
    return json({ ok: false, reason: "nokeys", missing, message: "알림톡 키가 아직 다 들어가지 않았습니다 (" + missing.join(", ") + "). Supabase Secrets 에 넣어 주세요." }, cors, 200);
  }

  /* 온라인 반 · 발송 꺼짐 (20261113b · migration-107) — 원장님이 켜기 전까지 보내지 않는다(기록 줄도 안 만듦) · 107 전이면 함수가 없어 그대로 */
  const quiet: Any = await rpcAs(auth, apikey, "send_quiet", {}).catch(() => null);
  const qS = new Set<string>((quiet?.students || []).map(String));
  const quietSkip = students.filter((id) => qS.has(id)).map((id) => ({ id, name: "", reason: "online", label: "온라인 반 · 발송 꺼짐" }));
  const sendIds = students.filter((id) => !qS.has(id));
  if (!sendIds.length && !(stuTest && latest)) return json({ ok: true, sent: 0, failed: 0, skipped: quietSkip, results: [] }, cors);

  /* 1) 보낼 줄 — 기록 줄을 먼저 만든다 */
  let prep: Any;
  try {
    prep = stuTest
      ? await rpcAs(auth, apikey, "kakao_prepare_student_test", { p_week: latest ? null : week, p_students: latest ? [] : sendIds, p_site: SITE })
      : who === "student"
      ? await rpcAs(auth, apikey, "kakao_prepare_student", { p_week: week, p_students: sendIds, p_resend: !!body.resend, p_site: SITE })
      : await rpcAs(auth, apikey, "kakao_prepare", { p_week: week, p_students: sendIds, p_resend: !!body.resend, p_test: action === "test" });
  } catch (e) {
    const m = String((e as Error).message || e);
    if (who === "student" && /Could not find the function|schema cache/i.test(m)) return json({ ok: false, reason: "nosql", message: stuTest ? "migration-255 SQL 을 먼저 실행해 주세요 (학생 알림톡 시험 발송)." : "migration-071 SQL 을 먼저 실행해 주세요." }, cors, 200);
    return json({ ok: false, reason: "prepare", message: m }, cors, 200);
  }
  const tplId = who === "student" ? (testTpl || String(prep?.tpl || "")) : (testTpl || parentTpl || env("SOLAPI_TEMPLATE_ID"));
  if (prep?.ok && !tplId) return json({ ok: false, reason: "notpl", message: "학생용 레포트 알림톡 템플릿 코드가 설정에 없습니다." }, cors, 200);
  const skipped = (prep?.skipped || []).map((s: Any) => ({ id: s.id, name: s.name, reason: s.reason, label: REASON[s.reason] || s.reason })).concat(quietSkip);
  if (!prep?.ok) return json({ ok: false, reason: prep?.reason || "prepare", message: prep?.message || "보낼 수 없습니다.", skipped }, cors, 200);
  const rows: Any[] = prep.rows || [];
  if (!rows.length) return json({ ok: true, sent: 0, failed: 0, skipped, results: [] }, cors);

  /* 2) 솔라피 */
  const messages = rows.map((r) => ({
    to: String(r.to),
    from: env("SOLAPI_SENDER").replace(/\D/g, ""),
    kakaoOptions: {
      pfId: env("SOLAPI_PFID"),
      templateId: tplId,
      variables: who === "student"
        ? { "#{날짜}": String(r.date || ""), "#{이름}": String(r.name || ""), "#{링크}": String(r.link || ""),
            "#{수업일}": String(r.lesson || r.date || ""), "#{코드}": studentCode(r) }
        : { "#{이름}": String(r.name || ""), "#{수업일}": String(r.lesson || ""), "#{코드}": String(r.code || "") },
      disableSms: true,                                   /* 솔라피 자동 대체 끔 — 실패하면 코치룸이 링크 든 문자로 (084) */
    },
    customFields: { log: String(r.log_id) },
  }));
  const results: Any[] = rows.map((r) => ({ log_id: r.log_id, student_id: r.student_id, ok: true, error: "", message_id: "" }));
  try {
    const res = await fetch(SOLAPI, {
      method: "POST",
      headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({ messages, allowDuplicates: true, showMessageList: true }),
    });
    const out: Any = await res.json().catch(() => null);
    if (!res.ok) {
      const why = (out && (out.errorMessage || out.message || out.errorCode)) || `솔라피 오류 (${res.status})`;
      results.forEach((x) => { x.ok = false; x.error = String(why).slice(0, 200); });
    } else {
      const failed = new Map<string, string>();
      (out?.failedMessageList || []).forEach((f: Any) => {
        const id = f?.customFields?.log;
        if (id) failed.set(String(id), `${f.statusCode || ""} ${f.statusMessage || ""}`.trim() || "접수 실패");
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

  /* 3) 기록 (번호는 기록에 뒤 4자리만 — DB 가 처음부터 뒤 4자리만 받았다) */
  await rpcAs(auth, apikey, "kakao_record", { p_results: results.map(({ log_id, ok, error, message_id }) => ({ log_id, ok, error, message_id })) }).catch(() => {});
  /* 4) 대체 문자 남기기 (084) — 실패한 사람만 note-remind 가 링크 든 문자로 다시 · 084 전이면 조용히 넘어간다 */
  if (action === "send" && (prep.smsFallback || body.fallback === true)) {
    const alts: Any[] = Array.isArray(body.alt) ? body.alt : [];
    const altOf = (sid: string) => {
      const a = alts.find((x: Any) => x && String(x.student_id) === sid && (who === "student" ? x.target === "student" : x.target !== "student"));
      return a && typeof a.text === "string" ? a.text.slice(0, 2000) : "";
    };
    const altRows = rows.map((r, i) => ({ r, x: results[i] })).filter(({ x }) => x && (x.ok || body.altClient !== true)).map(({ r, x }) => ({
      src: "report", log_id: r.log_id, student_id: r.student_id, target: who, to: String(r.to), text: altOf(String(r.student_id)),
      name: String(r.name || ""), lesson: String(who === "student" ? r.date || "" : r.lesson || ""),
      link: who === "student" ? String(r.link || "") : SITE + "/me/#" + String(r.code || ""), message_id: x.message_id || "", failed: !x.ok,
    }));
    if (altRows.length) await rpcAs(auth, apikey, "kakao_alt_put", { p_rows: altRows }).catch(() => {});
  }
  const sent = results.filter((x) => x.ok).length;
  return json({
    ok: true, test: action === "test", who, sent, failed: results.length - sent, skipped, tpl: who === "parent" ? (testTpl ? "input" : parentTpl ? "settings" : "secrets") : testTpl ? "input" : "student",
    results: results.map((x) => ({ student_id: x.student_id, ok: x.ok, error: x.error })),
  }, cors);
}

/* ------------------------------------------------------------
   온라인 반 레포트 알림톡 (migration-129 · 20261126a)
   { kind: "online", action: "test" | "send", cls, week, target: "student" | "parent", items: [{ id, case }], resend, fallback }
   번호 · 이름 · 링크 · 템플릿 코드 · 변수는 DB 함수 online_report_prepare 가 부른 직원의 로그인으로 찾는다(화면은 학생 id · 경우만)
   템플릿 코드는 설정 표(app_settings 'online_report' · 원장만 고침) · 키는 Secrets 그대로 (SOLAPI_TEMPLATE_ID 는 쓰지 않음)
   test — 내 시험 번호로 경우마다 한 통 · send — 대체 문자(fallback 또는 설정 「문자로 대신」) 켜져 있으면 kakao_alt 에 남겨
          note-remind 가 실패한 사람만 같은 문구 문자(본문에 링크)로 (현강과 같은 길)
   ------------------------------------------------------------ */
const ONLINE_REASON: Record<string, string> = {
  noname: "이름 없음", nocase: "경우 없음", notpl: "템플릿 등록 전", nophone: "번호 없음", same: "학부모와 같은 번호",
  nolink: "링크 없음", already: "이번 주 이미 보냄", notroster: "이 반 학생 아님",
};
/* 20261209d · migration-151 — 월간 레포트 · period "week" | "month" · start(그 주 월요일 · 그 달 1일) → online_report_prepare2
   (151 전이면 주간은 예전 online_report_prepare 로 · 월간은 「SQL 151 먼저」) · 「같은 기간 이미 보냄」은 다른 반에서 받은 학생도 */
const ONLINE_REASON2: Record<string, string> = { ...ONLINE_REASON, already: "같은 기간 이미 보냄", period: "기간이 맞지 않음" };
async function onlineReport(auth: string, apikey: string, body: Any, action: string, have: Record<string, boolean>, cors: Record<string, string>) {
  if (action !== "send" && action !== "test") return json({ ok: false, reason: "input", message: "알 수 없는 요청입니다." }, cors, 400);
  const period = body.period === "month" ? "month" : body.period === "week" ? "week" : "";
  const week = String(body.start ?? body.week ?? "");
  const cls = String(body.cls ?? "").trim();
  const target = body.target === "parent" ? "parent" : "student";
  const items = (Array.isArray(body.items) ? body.items : [])
    .map((x: Any) => ({ id: String(x?.id ?? ""), case: String(x?.case ?? "") }))
    .filter((x: Any) => /^[0-9a-f-]{36}$/i.test(x.id) && ["full", "some", "many"].includes(x.case));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return json({ ok: false, reason: "input", message: "주를 골라 주세요." }, cors, 400);
  if (!cls || cls.length > 80) return json({ ok: false, reason: "input", message: "반을 골라 주세요." }, cors, 400);
  if (!items.length) return json({ ok: false, reason: "input", message: "보낼 학생을 골라 주세요." }, cors, 400);
  if (items.length > 100) return json({ ok: false, reason: "max", message: "한 번에 100명까지 보낼 수 있습니다." }, cors, 400);
  const need = ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_PFID", "SOLAPI_SENDER"];
  const missing = need.filter((k) => !have[k]);
  if (missing.length) return json({ ok: false, reason: "nokeys", missing, message: "알림톡 키가 아직 다 들어가지 않았습니다 (" + missing.join(", ") + "). Supabase Secrets 에 넣어 주세요." }, cors, 200);

  let prep: Any;
  const noFn = (e: unknown) => /Could not find the function|schema cache/i.test(String((e as Error)?.message || e));
  const old = () => rpcAs(auth, apikey, "online_report_prepare", {
    p_class: cls, p_week: week, p_target: target, p_items: items, p_test: action === "test", p_resend: body.resend === true, p_site: SITE,
  });
  try {
    if (!period) prep = await old();
    else {
      try {
        prep = await rpcAs(auth, apikey, "online_report_prepare2", {
          p_class: cls, p_kind: period, p_start: week, p_target: target, p_items: items, p_test: action === "test", p_resend: body.resend === true, p_site: SITE,
        });
      } catch (e) {
        if (!noFn(e)) throw e;
        if (period === "month") return json({ ok: false, reason: "nosql", message: "migration-151 SQL 을 먼저 실행해 주세요(실시간 레포트)." }, cors, 200);
        prep = await old();
      }
    }
  } catch (e) {
    const m = String((e as Error).message || e);
    if (noFn(e)) return json({ ok: false, reason: "nosql", message: "migration-129 SQL 을 먼저 실행해 주세요." }, cors, 200);
    return json({ ok: false, reason: "prepare", message: m }, cors, 200);
  }
  const RS = period ? ONLINE_REASON2 : ONLINE_REASON;
  const skipped = (prep?.skipped || []).map((s: Any) => ({ id: s.id, name: s.name, reason: s.reason, case: s.case || "", cls: s.cls || "", label: (s.reason === "already" && s.cls && s.cls !== cls ? "다른 반(" + s.cls + ")에서 " : "") + (RS[s.reason] || s.reason) }));
  if (!prep?.ok) return json({ ok: false, reason: prep?.reason || "prepare", message: prep?.message || "보낼 수 없습니다.", skipped }, cors, 200);
  const rows: Any[] = prep.rows || [];
  if (!rows.length) return json({ ok: true, test: action === "test", sent: 0, failed: 0, skipped, results: [] }, cors);

  /* 20261209e — 「#{월} 실시간 레포트」: 월간은 #{월}(보내는 기간의 달 · 예 12월)을 늘 넘김 — SQL 152 가 채우고, 없으면 여기서 기간 첫날로 채움 */
  const monthVar = period === "month" ? (+String(prep.from || week).slice(5, 7) || 0) + "월" : "";
  /* 20261210a — 실시간 레포트 버튼 변수 #{코드} 에 그 달을 붙임(코드&m=2026-12 → 러닝노트 달력 탭 그 달) · 템플릿 버튼 링크(/me/?c=#{코드})는 그대로 · 주간 레포트는 그대로 */
  const monthYm = period === "month" ? (/^\d{4}-\d{2}/.exec(String(prep.from || week || "")) || [""])[0] : "";
  const codeOf = (v: Any) => { const c = String(v || ""); return c && monthYm && !/[?&]m=/.test(c) ? c + "&m=" + monthYm : c; };
  const varsOf = (r: Any) => {
    if (period !== "month") return r.vars || {};
    const v: Any = { ...(r.vars || {}), "#{월}": String(r.vars?.["#{월}"] || monthVar) };
    if (v["#{코드}"] != null) v["#{코드}"] = codeOf(v["#{코드}"]);
    return v;
  };
  const messages = rows.map((r) => ({
    to: String(r.to),
    from: env("SOLAPI_SENDER").replace(/\D/g, ""),
    kakaoOptions: { pfId: env("SOLAPI_PFID"), templateId: String(r.tpl), variables: varsOf(r), disableSms: true },
    customFields: { log: String(r.log_id) },
  }));
  const results: Any[] = rows.map((r) => ({ log_id: r.log_id, student_id: r.student_id, case: r.case, ok: true, error: "", message_id: "" }));
  try {
    const res = await fetch(SOLAPI, {
      method: "POST",
      headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({ messages, allowDuplicates: true, showMessageList: true }),
    });
    const out: Any = await res.json().catch(() => null);
    if (!res.ok) {
      const why = (out && (out.errorMessage || out.message || out.errorCode)) || `솔라피 오류 (${res.status})`;
      results.forEach((x) => { x.ok = false; x.error = String(why).slice(0, 200); });
    } else {
      const failed = new Map<string, string>();
      (out?.failedMessageList || []).forEach((f: Any) => {
        const id = f?.customFields?.log;
        if (id) failed.set(String(id), `${f.statusCode || ""} ${f.statusMessage || ""}`.trim() || "접수 실패");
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
  await rpcAs(auth, apikey, "online_report_record", { p_results: results.map(({ log_id, ok, error, message_id }) => ({ log_id, ok, error, message_id })) }).catch(() => {});
  /* 대체 문자 — 실패한 사람만 note-remind 가 같은 문구 문자로 (바로 받지 않은 줄은 다음 분에 바로 · 084 와 같음) */
  let altN = 0;
  if (action === "send" && (prep.smsFallback || body.fallback === true)) {
    const altRows = rows.map((r, i) => ({
      src: "report", log_id: r.log_id, student_id: r.student_id, target, to: String(r.to), text: String(r.alt || ""),
      name: String(r.name || ""), lesson: "", link: String(r.link || ""), message_id: results[i].message_id || "", failed: !results[i].ok,
    })).filter((x) => x.text);
    if (altRows.length) { await rpcAs(auth, apikey, "kakao_alt_put", { p_rows: altRows }).catch(() => {}); altN = altRows.length; }
  }
  const sent = results.filter((x) => x.ok).length;
  return json({
    ok: true, test: action === "test", kind: "online", target, sent, failed: results.length - sent, skipped, alt: altN,
    results: results.map((x) => ({ student_id: x.student_id, case: x.case, ok: x.ok, error: x.error })),
  }, cors);
}

/* ------------------------------------------------------------
   N년 결산 (migration-153 · 20261210c)
   { kind: "yearend", action: "test" | "send", year, channel: "kt" | "sms", items: [{ id }], resend?: 묶음 번호 }
   resend(20261215e · migration-159) — 「🧾 보낸 기록」 [다시 보내기]: 그 묶음에서 접수된 사람에게만 같은 결산을 한 번 더 · 이미 보냄 검사만 건너뜀(yearend_prepare_resend)
     · 보낸 기록에 resend_of(다시 보냄) · 같은 묶음 하루 한 번 · 밤 막음 · 하루 한도 · 번호 없음 · 광고어는 그대로 · 시험 발송은 다시 보내기가 없음(평소 시험 그대로)
   kt  — 알림톡(정보성 · 템플릿 4개 · 변수 #{이름} #{합계} #{연속} #{강점} #{보완} #{코드}) · 대체 문자 없음
   sms — 광고 문자(LMS · 글은 SQL _yearend_sms_text 하나)
   번호 · 이름 · 링크 · 글 · 템플릿은 DB 함수 yearend_prepare 가 부른 직원의 로그인으로 찾는다(밤 9시 ~ 아침 8시 막음 · 이미 보냄 · 하루 한도 · 광고어 뺌)
   ------------------------------------------------------------ */
const YE_REASON: Record<string, string> = {
  noname: "이름 없음", nostat: "결산 숫자 없음", nohw: "그해 낸 숙제 없음", jan: "1월 반 이미 등록", word: "변수에 광고로 보일 말",
  nophone: "번호 없음", nolink: "링크 없음", already: "이미 보냄", notpl: "템플릿 등록 전", notbatch: "그 묶음에서 받은 사람 아님",
};
/* 변수에 1월 · 신청 · 다시 · 할인 · 등록이 들어가면 보내지 않는다(SQL 이 먼저 거르지만 한 번 더 · #{코드} 는 링크라 뺌) */
const YE_BAN = /(1\s*월|신청|다시|할인|등록)/;
/* 20261215f — 잔액 확인(보내기 전 · 창이 통수 × 단가와 비교) · 단가는 어림(부가세 포함 · 솔라피 기본 요금 기준 · 바뀌면 여기만) */
const YE_PRICE = { kt: 15, sms: 50 };
const SOLAPI_BALANCE = "https://api.solapi.com/cash/v1/balance";
/* 잔액 부족으로 실패한 통 — 솔라피 오류 글 · 코드로 가림(창이 「잔액 부족 실패 n통」 · 다시 누르면 그 학생만) */
export const BAL_RE = /잔액|balance|NotEnough|insufficient|충전/i;
async function yearEnd(auth: string, apikey: string, body: Any, action: string, have: Record<string, boolean>, cors: Record<string, string>) {
  if (action === "balance") {
    if (!have.SOLAPI_API_KEY || !have.SOLAPI_API_SECRET) return json({ ok: false, reason: "nokeys", message: "발송 키가 아직 없습니다." }, cors, 200);
    try {
      const r = await fetch(SOLAPI_BALANCE, { method: "GET", headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")) } });
      const j: Any = await r.json().catch(() => null);
      if (!r.ok || !j) return json({ ok: false, reason: "balance", message: "잔액을 읽지 못했습니다 (" + r.status + ")", price: YE_PRICE }, cors, 200);
      const bal = Number(j.balance) || 0, pt = Number(j.point) || 0;
      return json({ ok: true, balance: bal, point: pt, total: bal + pt, price: YE_PRICE }, cors);
    } catch { return json({ ok: false, reason: "balance", message: "솔라피에 연결하지 못했습니다.", price: YE_PRICE }, cors, 200); }
  }
  if (action !== "send" && action !== "test") return json({ ok: false, reason: "input", message: "알 수 없는 요청입니다." }, cors, 400);
  const ch = body.channel === "sms" ? "sms" : "kt";
  const year = Number(body.year);
  const items = (Array.isArray(body.items) ? body.items : []).map((x: Any) => ({ id: String(x?.id ?? "") })).filter((x: Any) => /^[0-9a-f-]{36}$/i.test(x.id));
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return json({ ok: false, reason: "input", message: "해를 골라 주세요." }, cors, 400);
  if (!items.length) return json({ ok: false, reason: "input", message: "보낼 학생을 골라 주세요." }, cors, 400);
  if (items.length > 100) return json({ ok: false, reason: "max", message: "한 번에 100명까지 보낼 수 있습니다." }, cors, 400);
  const resend = body.resend == null || body.resend === "" ? "" : String(body.resend);
  if (resend && (!/^[0-9a-f-]{36}$/i.test(resend) || action !== "send")) return json({ ok: false, reason: "input", message: "다시 보낼 묶음이 맞지 않습니다." }, cors, 400);
  const need = ch === "kt" ? ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_PFID", "SOLAPI_SENDER"] : ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_SENDER"];
  const missing = need.filter((k) => !have[k]);
  if (missing.length) return json({ ok: false, reason: "nokeys", missing, message: "발송 키가 아직 다 들어가지 않았습니다 (" + missing.join(", ") + "). Supabase Secrets 에 넣어 주세요." }, cors, 200);
  let prep: Any;
  try {
    prep = resend
      ? await rpcAs(auth, apikey, "yearend_prepare_resend", { p_year: year, p_channel: ch, p_batch: resend, p_items: items, p_site: SITE })
      : await rpcAs(auth, apikey, "yearend_prepare", { p_year: year, p_channel: ch, p_items: items, p_test: action === "test", p_site: SITE });
  } catch (e) {
    const m = String((e as Error).message || e);
    if (/Could not find the function|schema cache/i.test(m)) return json({ ok: false, reason: "nosql", message: resend ? "migration-159 SQL 을 먼저 실행해 주세요(다시 보내기)." : "migration-153 SQL 을 먼저 실행해 주세요(결산)." }, cors, 200);
    return json({ ok: false, reason: "prepare", message: m }, cors, 200);
  }
  const skipped = (prep?.skipped || []).map((s: Any) => ({ id: s.id, name: s.name, reason: s.reason, target: s.target || "", label: YE_REASON[s.reason] || s.reason }));
  if (!prep?.ok) return json({ ok: false, reason: prep?.reason || "prepare", message: prep?.message || "보낼 수 없습니다.", left: prep?.left, skipped }, cors, 200);
  let rows: Any[] = prep.rows || [];
  if (ch === "kt") {
    const bad = rows.filter((r) => Object.entries(r.vars || {}).some(([k, v]) => k !== "#{코드}" && YE_BAN.test(String(v ?? ""))));
    bad.forEach((r) => skipped.push({ id: r.student_id, name: r.name, reason: "word", target: r.target, label: YE_REASON.word }));
    rows = rows.filter((r) => !bad.includes(r));
    if (bad.length) await rpcAs(auth, apikey, "yearend_record", { p_results: bad.map((r) => ({ log_id: r.log_id, ok: false, error: "word" })) }).catch(() => {});
  }
  if (!rows.length) return json({ ok: true, test: action === "test", channel: ch, sent: 0, failed: 0, skipped, results: [] }, cors);
  const from = env("SOLAPI_SENDER").replace(/\D/g, "");
  const messages = rows.map((r) => ch === "kt"
    ? { to: String(r.to), from, kakaoOptions: { pfId: env("SOLAPI_PFID"), templateId: String(r.tpl), variables: r.vars || {}, disableSms: true }, customFields: { log: String(r.log_id) } }
    : { to: String(r.to), from, type: "LMS", subject: "[마라톤스터디]", text: (action === "test" ? "[테스트] " : "") + String(r.text || ""), customFields: { log: String(r.log_id) } });
  const results: Any[] = rows.map((r) => ({ log_id: r.log_id, student_id: r.student_id, key: r.key, target: r.target, ok: true, error: "", message_id: "" }));
  try {
    const res = await fetch(SOLAPI, {
      method: "POST",
      headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({ messages, allowDuplicates: true, showMessageList: true }),
    });
    const out: Any = await res.json().catch(() => null);
    if (!res.ok) {
      const why = (out && [out.errorCode, out.errorMessage || out.message].filter(Boolean).join(" ")) || `솔라피 오류 (${res.status})`;
      results.forEach((x) => { x.ok = false; x.error = String(why).slice(0, 200); });
    } else {
      const failed = new Map<string, string>();
      (out?.failedMessageList || []).forEach((f: Any) => { const id = f?.customFields?.log; if (id) failed.set(String(id), `${f.statusCode || ""} ${f.statusMessage || ""}`.trim() || "접수 실패"); });
      const ids = new Map<string, string>();
      (out?.messageList || []).forEach((m: Any) => { if (m?.customFields?.log) ids.set(String(m.customFields.log), String(m.messageId || "")); });
      results.forEach((x) => { if (failed.has(String(x.log_id))) { x.ok = false; x.error = failed.get(String(x.log_id)); } x.message_id = ids.get(String(x.log_id)) || ""; });
    }
  } catch {
    results.forEach((x) => { x.ok = false; x.error = "솔라피에 연결하지 못했습니다."; });
  }
  results.forEach((x) => { if (!x.ok && BAL_RE.test(String(x.error || ""))) x.bal = true; });     /* 20261215f — 잔액 부족 실패 */
  await rpcAs(auth, apikey, "yearend_record", { p_results: results.map(({ log_id, ok, error, message_id }) => ({ log_id, ok, error, message_id })) }).catch(() => {});
  const sent = results.filter((x) => x.ok).length;
  return json({
    ok: true, test: action === "test", kind: "yearend", channel: ch, sent, failed: results.length - sent, skipped, ...(resend ? { resend } : {}),
    balFail: results.filter((x) => x.bal).length,
    results: results.map((x) => ({ student_id: x.student_id, key: x.key, target: x.target, ok: x.ok, error: x.error, ...(x.bal ? { bal: true } : {}) })),
  }, cors);
}

/* ------------------------------------------------------------
   체험 알림 (migration-218 · 20261225i) — 위 kind "trial" 설명
   ------------------------------------------------------------ */
async function rpcSvc(name: string, args: Record<string, unknown>): Promise<Any> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}
/* 줄마다 { id, to, channel kt | sms, tpl, vars, text } → 솔라피 한 번 · 결과 { id, ok, error, message_id } */
export function trialMessages(rows: Any[], from: string, pfId: string, test: boolean): Any[] {
  return rows.map((r) => r.channel === "kt"
    ? { to: String(r.to), from, kakaoOptions: { pfId, templateId: String(r.tpl), variables: r.vars || {}, disableSms: true }, customFields: { log: String(r.id) } }
    : { to: String(r.to), from, type: "LMS", subject: "[마라톤국어]", text: (test ? "[테스트] " : "") + String(r.text || ""), customFields: { log: String(r.id) } });
}
async function trialSend(rows: Any[], test: boolean): Promise<Any[]> {
  const results: Any[] = rows.map((r) => ({ id: r.id, ok: true, error: "", message_id: "" }));
  if (!rows.length) return results;
  const miss = ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_SENDER"].filter((k) => !env(k));
  const noKt = !env("SOLAPI_PFID");
  const sendable = rows.filter((r) => !miss.length && !(r.channel === "kt" && noKt));
  results.forEach((x, i) => {
    if (miss.length) { x.ok = false; x.error = "발송 키 없음"; }
    else if (rows[i].channel === "kt" && noKt) { x.ok = false; x.error = "카카오 채널 키 없음"; }
  });
  if (!sendable.length) return results;
  const by = new Map<string, Any>(results.map((x) => [String(x.id), x]));
  try {
    const res = await fetch(SOLAPI, {
      method: "POST",
      headers: { Authorization: await solapiAuth(env("SOLAPI_API_KEY"), env("SOLAPI_API_SECRET")), "Content-Type": "application/json" },
      body: JSON.stringify({ messages: trialMessages(sendable, env("SOLAPI_SENDER").replace(/\D/g, ""), env("SOLAPI_PFID"), test), allowDuplicates: true, showMessageList: true }),
    });
    const out: Any = await res.json().catch(() => null);
    if (!res.ok) {
      const why = String((out && (out.errorMessage || out.message || out.errorCode)) || `솔라피 오류 (${res.status})`).slice(0, 200);
      sendable.forEach((r) => { const x = by.get(String(r.id)); if (x) { x.ok = false; x.error = why; } });
    } else {
      (out?.failedMessageList || []).forEach((f: Any) => {
        const x = by.get(String(f?.customFields?.log ?? ""));
        if (x) { x.ok = false; x.error = `${f.statusCode || ""} ${f.statusMessage || ""}`.trim() || "접수 실패"; }
      });
      (out?.messageList || []).forEach((m: Any) => { const x = by.get(String(m?.customFields?.log ?? "")); if (x) x.message_id = String(m.messageId || ""); });
    }
  } catch {
    sendable.forEach((r) => { const x = by.get(String(r.id)); if (x) { x.ok = false; x.error = "솔라피에 연결하지 못했습니다."; } });
  }
  return results;
}
async function trialCron(req: Request, cronKey: string, cors: Record<string, string>) {
  if (!env("SUPABASE_SERVICE_ROLE_KEY")) return json({ ok: false, reason: "config" }, cors, 200);
  let okKey = false;
  try { okKey = (await rpcSvc("note_cron_ok", { p_key: cronKey })) === true; } catch { okKey = false; }
  if (!okKey) return json({ ok: false, reason: "auth" }, cors, 403);
  const body: Any = await req.json().catch(() => ({}));
  if (body.kind !== "trial" || body.action !== "auto") return json({ ok: false, reason: "input" }, cors, 400);
  const due: Any = await rpcSvc("trial_notify_due", { p_site: SITE, p_limit: 20 });
  const rows: Any[] = Array.isArray(due?.rows) ? due.rows : [];
  if (!rows.length) return json({ ok: true, sent: 0, failed: 0, off: !!due?.off, night: !!due?.night }, cors);
  const results = await trialSend(rows, false);
  await rpcSvc("trial_notify_record", { p_results: results }).catch(() => {});
  const sent = results.filter((x) => x.ok).length;
  return json({ ok: true, sent, failed: results.length - sent }, cors);
}
async function trialTest(auth: string, apikey: string, action: string, cors: Record<string, string>) {
  if (action !== "test") return json({ ok: false, reason: "input", message: "체험 알림은 시험 발송만 여기서 합니다." }, cors, 400);
  let prep: Any;
  try { prep = await rpcAs(auth, apikey, "staff_trial_notify_test", { p_site: SITE }); } catch (e) {
    const m = String((e as Error).message || e);
    return json({ ok: false, reason: /Could not find the function|schema cache/i.test(m) ? "nosql" : "prepare", message: /Could not find|schema cache/i.test(m) ? "migration-218 SQL 을 먼저 실행해 주세요." : m }, cors, 200);
  }
  if (!prep?.ok) {
    const M: Record<string, string> = { owner: "원장 계정만 할 수 있어요.", night: "밤 10시 ~ 아침 8시에는 시험 발송도 하지 않아요.", nophone: "설정에 원장님 시험 번호를 먼저 넣어 주세요." };
    return json({ ok: false, reason: prep?.reason || "prepare", message: M[prep?.reason] || "시험 발송을 할 수 없습니다." }, cors, 200);
  }
  const rows: Any[] = Array.isArray(prep.rows) ? prep.rows : [];
  const results = await trialSend(rows, true);
  await rpcAs(auth, apikey, "staff_trial_notify_record", { p_results: results }).catch(() => {});
  const sent = results.filter((x) => x.ok).length;
  return json({ ok: true, test: true, sent, failed: results.length - sent,
    results: results.map((x, i) => ({ kind: rows[i].kind, target: rows[i].target, channel: rows[i].channel, ok: x.ok, error: x.error })) }, cors);
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "method" }, cors, 405);
  try {
    return await handle(req, cors);
  } catch (e) {
    return json({ ok: false, reason: "error", message: "알림톡 처리 중 오류가 났습니다 — " + String((e as Error).message || e).slice(0, 160) }, cors, 200);
  }
});
