// ============================================================
//  note-comment — 학생 한 명의 그 주 자료 → Claude → 학생별 코멘트 초안 (20261228k · migration-244)
//
//  코치룸 ① 작성 → 학생별 입력 → [이 반 코멘트 초안 만들기] · 학생마다 [초안 다시] 가 학생 한 명씩 부른다. 로그인한 직원만.
//    1) 부른 사람의 로그인 토큰으로 DB 함수 nc_begin → 직원인지 · 이번 달 상한(기본 400회)이 남았는지 · 이미 확정했는지
//    2) Claude 에 그 학생 자료(화면이 이름 · 학교 · 번호를 뺀 것 · 이름 자리는 「{이름}」)를 보내 초안을 받는다
//    3) nc_finish 로 초안 저장 (학생 · 학부모에게는 안 보인다 — 직원이 고쳐 [확정]해야 레포트에 나간다)
//  자료 원문은 저장하지 않는다. Claude 에 보낼 때만 쓴다. 실패는 상한에 세지 않는다.
//
//  키: ANTHROPIC_API_KEY — lesson-summary 와 같은 Supabase Secrets (이 파일 · 저장소 · 화면에는 키 없음 · service_role 안 씀)
//  배포: supabase functions deploy note-comment --no-verify-jwt (로그인 확인은 이 함수가 DB 에 직접 한다)
// ============================================================

import Anthropic from "npm:@anthropic-ai/sdk";

const ALLOWED_ORIGINS = ["https://marathonstudy.github.io"];
const MODEL = "claude-sonnet-5-5";
const PRICE_IN = 2 / 1_000_000;
const PRICE_OUT = 10 / 1_000_000;
const MAX_FACTS = 12_000;           // 자료 JSON 글자 수 상한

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
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
// deno-lint-ignore no-explicit-any
type Any = any;
const URL_ = Deno.env.get("SUPABASE_URL") ?? "";

async function rpcAs(auth: string, apikey: string, name: string, args: Record<string, unknown>): Promise<Any> {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey, Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && body.message) || `rpc ${name} ${r.status}`);
  return body;
}

/* 글 규칙 (원장 결정 · 20261228k) */
export const SYSTEM = [
  "너는 고등학교 국어 학원 「마라톤국어」의 김종현 선생님 대신 주간 레포트의 학생별 코멘트 초안을 쓴다.",
  "학부모가 읽는 글이다. 직원이 읽고 고친 뒤 확정한다.",
  "",
  "이름",
  "- 학생 이름은 반드시 「{이름} 학생」으로만 쓴다(중괄호 그대로). 첫 문장에 한 번 넣고, 글 전체에서 1~2번만 쓴다. 다른 호칭(아이, 자녀분, ○○이)은 쓰지 않는다.",
  "",
  "모양",
  "- 존댓말. 3~5문장. 목록 · 머리말 · 따옴표 · 이모지 없이 한 문단.",
  "- 「마라톤국어 팀입니다」 「안녕하세요」 같은 인사로 시작하지 않는다. 마무리 인사도 짧게 하거나 생략한다.",
  "",
  "내용",
  "- 자료에 있는 것만 쓴다. 자료가 없는 항목은 지어내지 말고 아예 말하지 않는다.",
  "- 잘한 점은 구체적으로 칭찬하고, 그것을 강점으로 이어 가자고 한다.",
  "- 약한 점은 개념 설명 없이 다음 주에 할 해결책 하나만 제안한다.",
  "- 그 주 수업 내용(이번주수업)과 이어지는 말을 한 줄 넣는다(무엇을 배웠는지 자연스럽게).",
  "- 맞은 개수 · 틀린 개수 · 「3/4」 · 퍼센트 · 점수 · 별 개수 같은 숫자는 글에 쓰지 않는다(자료에는 있어도 「꾸준히 맞혔다」 「조금 아쉬웠다」처럼 말로만).",
  "- 반 공지 내용(일정 · 준비물 · 공지사항)은 되풀이하지 않는다.",
  "- 상담 기록 · 선생님 메모는 분위기를 잡는 데만 쓰고, 민감한 내용(가정 · 건강 · 성적 비교)은 글에 옮기지 않는다. 학생이 쓴 글을 그대로 인용하지 않는다.",
  "- AI 티가 나는 표현을 피한다: 「~를 보여 주었습니다」 「~하는 모습이 인상적입니다」 반복, 과한 칭찬(정말 · 매우 · 놀라운 남발), 같은 말 되풀이.",
].join("\n");

const SCHEMA = {
  type: "object",
  properties: { comment: { type: "string" } },
  required: ["comment"],
  additionalProperties: false,
};

/* 이름 자리표 정리 — 「{이름}학생」 「{ 이름 }」 → 「{이름} 학생」 · 숫자 섞인 줄은 그대로(직원이 고침) */
export function tidy(s: string): string {
  return String(s ?? "")
    .replace(/\{\s*이름\s*\}\s*(학생)?/g, "{이름} 학생")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1500);
}

async function handle(req: Request, cors: Record<string, string>) {
  const auth = req.headers.get("authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!/^Bearer\s+\S+/.test(auth) || !apikey) return json({ ok: false, reason: "login", message: "코치룸에 다시 로그인해 주세요." }, cors, 401);
  const body: Any = await req.json().catch(() => ({}));
  const cls = String(body.class_name ?? "").trim();
  const week = String(body.week_start ?? "");
  const sid = String(body.student_id ?? "");
  const facts = body.facts && typeof body.facts === "object" ? body.facts : null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || !/^[0-9a-f-]{36}$/i.test(sid) || !facts) return json({ ok: false, reason: "input", message: "반 · 주차 · 학생 자료가 없습니다." }, cors, 400);
  const factsText = JSON.stringify(facts, null, 1);
  if (factsText.length > MAX_FACTS) return json({ ok: false, reason: "input", message: "자료가 너무 깁니다." }, cors, 400);

  const key = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
  if (!key) return json({ ok: false, reason: "nokey", message: "Claude 키가 아직 설정되지 않았습니다 (Supabase Secrets 의 ANTHROPIC_API_KEY)." }, cors, 200);

  let begin: Any;
  try { begin = await rpcAs(auth, apikey, "nc_begin", { p_class: cls, p_week: week, p_student: sid }); }
  catch (e) { return json({ ok: false, reason: "auth", message: String((e as Error).message || e) }, cors, 403); }
  if (!begin?.ok) {
    if (begin?.reason === "confirmed") return json({ ok: false, reason: "confirmed", message: "이미 확정한 학생이라 건너뜁니다." }, cors, 200);
    return json({ ok: false, reason: "cap", message: `이번 달 코멘트 초안 상한(${begin?.cap}회)을 모두 썼습니다. 코치룸 설정에서 늘리거나 다음 달에 다시 해 주세요.`, used: begin?.used, cap: begin?.cap }, cors, 200);
  }
  const finish = (args: Record<string, unknown>) => rpcAs(auth, apikey, "nc_finish", {
    p_usage: begin.usage_id, p_ok: false, p_draft: "", p_model: MODEL, p_in: 0, p_out: 0, p_cost: 0, p_error: "", ...args,
  });

  let res: Any;
  try {
    const client = new Anthropic({ apiKey: key, timeout: 90_000, maxRetries: 1 });
    res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: "아래는 이번 주 한 학생의 자료다(이름 · 학교 · 번호는 뺐다). 규칙대로 comment 에 코멘트 한 문단을 담아라.\n\n<facts>\n" + factsText + "\n</facts>" }],
    } as Any);
  } catch (e) {
    let msg = "초안 서버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.";
    if (e instanceof Anthropic.AuthenticationError) msg = "Claude 키가 맞지 않습니다. Supabase Secrets 의 ANTHROPIC_API_KEY 를 확인해 주세요.";
    else if (e instanceof Anthropic.RateLimitError) msg = "요청이 많거나 크레딧/월 한도에 걸렸습니다. 잠시 뒤 다시 해 주세요.";
    else if (e instanceof Anthropic.APIError) msg = `초안 서버 오류 (${(e as Any).status}). 잠시 뒤 다시 해 주세요.`;
    await finish({ p_error: msg }).catch(() => {});
    return json({ ok: false, reason: "claude", message: msg }, cors, 200);
  }
  const inTok = Number(res?.usage?.input_tokens) || 0, outTok = Number(res?.usage?.output_tokens) || 0;
  const cost = Math.round((inTok * PRICE_IN + outTok * PRICE_OUT) * 10000) / 10000;
  const usage = { p_in: inTok, p_out: outTok, p_cost: cost };
  if (res?.stop_reason === "refusal" || res?.stop_reason === "max_tokens") {
    await finish({ ...usage, p_error: String(res?.stop_reason) }).catch(() => {});
    return json({ ok: false, reason: "claude", message: "초안을 받지 못했습니다. [초안 다시]를 눌러 주세요." }, cors, 200);
  }
  let parsed: Any = null;
  for (const b of res?.content ?? []) if (b?.type === "text") { try { parsed = JSON.parse(b.text); } catch (_) { /* 아래 */ } }
  const draft = tidy(parsed?.comment ?? "");
  if (!draft) {
    await finish({ ...usage, p_error: "empty" }).catch(() => {});
    return json({ ok: false, reason: "claude", message: "초안을 받지 못했습니다. [초안 다시]를 눌러 주세요." }, cors, 200);
  }
  const saved = await finish({ ...usage, p_ok: true, p_draft: draft });
  return json({ ok: true, draft: saved?.draft ?? draft, status: saved?.status ?? "draft", used: begin.used, cap: begin.cap, usage: { input_tokens: inTok, output_tokens: outTok, cost_usd: cost } }, cors, 200);
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, message: "POST 만 받습니다." }, cors, 405);
  try { return await handle(req, cors); }
  catch (e) { console.error("note-comment", String((e as Error)?.message || e).slice(0, 200)); return json({ ok: false, reason: "server", message: "초안을 만들지 못했습니다. 잠시 뒤 다시 해 주세요." }, cors, 500); }
});
