// 실제 AI에게 "규칙이 AI로 넘긴 합성 문장"을 보내 작업 고르기를 시험한다(개인정보 없는 만든 문장만 보낸다).
//   node --env-file=.env.local --import tsx src/lib/aiAssistantLive.ts
import { callAiJson } from "@/lib/aiProvider";
import { ASSISTANT_TASK_SYSTEM, sanitizeAssistantAsk, sanitizeAssistantChat, sanitizeAssistantTask } from "@/lib/aiAssistantAi";
import { AI_NAV_TARGETS } from "@/lib/aiAssistantActions";
import { AI_CASES, type Case, type Intent } from "@/lib/aiAssistantCases";
import { HOLDOUT2_CASES, HOLDOUT3_CASES, HOLDOUT4_CASES, HOLDOUT5_CASES, HOLDOUT6_CASES, HOLDOUT_CASES } from "@/lib/aiAssistantHoldout";
import { routeAiText } from "@/lib/aiAssistantRouter";

/** 서버(route.ts)의 extractJson 과 같은 읽기 */
function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const raw = (trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] ?? trimmed).trim();
  try {
    return JSON.parse(raw);
  } catch {
    const s = raw.indexOf("{");
    const e = raw.lastIndexOf("}");
    if (s >= 0 && e > s) return JSON.parse(raw.slice(s, e + 1));
    throw new Error("not json");
  }
}

const NOW = new Date("2026-12-23T03:00:00Z");
const all: Case[] = [...AI_CASES, ...HOLDOUT_CASES, ...HOLDOUT2_CASES, ...HOLDOUT3_CASES, ...HOLDOUT4_CASES, ...HOLDOUT5_CASES, ...HOLDOUT6_CASES];
const seen = new Set<string>();
const targets = all.filter((k) => {
  if (seen.has(k.t)) return false;
  seen.add(k.t);
  return routeAiText(k.t, [], NOW).kind === "aiTask";
});
const navIds = AI_NAV_TARGETS.map((t) => t.id);
const CTX = ["사용자: 내일 9시 방문 일정 만들어줘", "비서: 내일 오전 9시 방문 일정을 만들었어요."];
const chats: string[] = [];
let chatN = 0;
const toIntent = (t: ReturnType<typeof sanitizeAssistantTask>): Intent | null => (!t ? null : t.type === "go" ? `nav:${t.id}` : t.type === "make" ? `make:${t.kind}` : ({ edit: "edit", done: "done", restore: "restore", delete: "delete", contract: "contract", chatRead: "chatRead", chatSend: "chatSend", alert: "alert", query: "query", search: "search", value: "value", help: "help" } as Record<string, Intent>)[t.id]!);

async function main() {
let usageIn = 0, usageOut = 0, usageN = 0;
let task = 0, asked = 0, none = 0, right = 0, wrongN = 0, noAi = 0, tokensIn = 0;
const wrong: string[] = [], askedList: string[] = [], noneList: string[] = [];
for (const k of targets) {
  const wants = Array.isArray(k.want) ? k.want : [k.want];
  const withCtx = k.style === "이어받기";
  const user = JSON.stringify(withCtx ? { text: k.t, ctx: CTX } : { text: k.t });
  tokensIn += ASSISTANT_TASK_SYSTEM.length + user.length;
  const r = await callAiJson({ system: ASSISTANT_TASK_SYSTEM, user, maxTokens: 320, temperature: 0 });
  if (!r.ok) { noAi++; continue; }
  if (r.usage) { usageIn += r.usage.prompt; usageOut += r.usage.completion; usageN++; }
  let json: unknown = null;
  try { json = extractJson(r.content); } catch { /* none */ }
  const t = sanitizeAssistantTask(json, navIds);
  if (t) {
    task++;
    const got = toIntent(t)!;
    if (wants.includes(got)) right++;
    else { wrongN++; wrong.push(`"${k.t}" 정답=${wants.join("|")} AI=${got}`); }
    continue;
  }
  const ch = sanitizeAssistantChat(json);
  if (ch) { chatN++; chats.push(`"${k.t}" → ${ch.text}`); if (wants.includes("chitchat") || wants.includes("ai")) right++; else { wrongN++; wrong.push(`"${k.t}" 정답=${wants.join("|")} AI=잡담`); } continue; }
  const a = sanitizeAssistantAsk(json, navIds);
  if (a) { asked++; askedList.push(`"${k.t}" → ${a.text} [${a.options.map((o) => toIntent(sanitizeAssistantTask({ task: o.type === "go" ? `go:${o.id}` : o.type === "make" ? `make:${o.kind}` : `do:${o.id}`, confident: true }, navIds))).join(", ")}]`); }
  else { none++; noneList.push(`"${k.t}" 정답=${wants.join("|")}`); }
}
console.log(`규칙이 AI로 넘긴 ${targets.length}문장 → 작업 고름 ${task} (정답과 같음 ${right}, 다름 ${wrongN}), 되물음 ${asked}, 못 정함/없음 ${none}, 호출 실패 ${noAi}`);
console.log(`보낸 글자 수 약 ${tokensIn}`);
if (usageN) console.log(`실제 사용량(${usageN}회): 입력 평균 ${Math.round(usageIn / usageN)}토큰, 출력 평균 ${Math.round(usageOut / usageN)}토큰, 호출당 약 $${((usageIn * 0.1 + usageOut * 0.5) / 1e6 / usageN).toFixed(5)}`);
console.log(`잡담 답 ${chatN}개`);
console.log("\n[잡담 답]"); for (const w of chats) console.log("  " + w);
console.log("\n[정답과 다르게 고른 것]"); for (const w of wrong) console.log("  " + w);
console.log("\n[되물은 것]"); for (const w of askedList) console.log("  " + w);
console.log("\n[못 정한 것]"); for (const w of noneList) console.log("  " + w);
}
void main();
