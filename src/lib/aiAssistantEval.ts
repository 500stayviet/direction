// 문장 표 채점: 규칙(routeAiText)만 썼을 때 얼마나 맞히는지 잰다. AI는 부르지 않는다.
//   node --import tsx src/lib/aiAssistantEval.ts
import { routeAiText } from "@/lib/aiAssistantRouter";
import { HOLDOUT2_CASES, HOLDOUT3_CASES, HOLDOUT4_CASES, HOLDOUT5_CASES, HOLDOUT6_CASES, HOLDOUT_CASES } from "@/lib/aiAssistantHoldout";
import { W5_ASK, W5_CASES, W5_FILL, W5_FIND, W5_SAFE } from "@/lib/aiAssistantW5Cases";
import { AI_CASES as TUNED_CASES, intentOf, isRight, type Intent } from "@/lib/aiAssistantCases";

// 인자 holdout: 규칙을 맞출 때 보지 않은 채점용 표로 잰다
const AI_CASES = process.argv[2] === "w5" ? W5_CASES : process.argv[2] === "w5ask" ? W5_ASK : process.argv[2] === "w5fill" ? W5_FILL : process.argv[2] === "w5find" ? W5_FIND : process.argv[2] === "w5safe" ? W5_SAFE : process.argv[2] === "holdout6" ? HOLDOUT6_CASES : process.argv[2] === "holdout5" ? HOLDOUT5_CASES : process.argv[2] === "holdout4" ? HOLDOUT4_CASES : process.argv[2] === "holdout3" ? HOLDOUT3_CASES : process.argv[2] === "holdout2" ? HOLDOUT2_CASES : process.argv[2] === "holdout" ? HOLDOUT_CASES : TUNED_CASES;
const NOW = new Date("2026-12-23T03:00:00Z");
let right = 0;
let aiCount = 0;
const wrong: { t: string; want: string; got: Intent; style: string }[] = [];
const byStyle = new Map<string, { n: number; ok: number }>();
const byWant = new Map<string, { n: number; ok: number }>();

for (const k of AI_CASES) {
  const got = intentOf(routeAiText(k.t, [], NOW));
  const ok = isRight(k.want, got) || got === "ai";
  if (got === "ai") aiCount++;
  const key = Array.isArray(k.want) ? k.want[0]! : k.want;
  const group = key.split(":")[0]!;
  for (const [m, name] of [[byStyle, k.style], [byWant, group]] as const) {
    const s = m.get(name) ?? { n: 0, ok: 0 };
    s.n++;
    if (ok) s.ok++;
    m.set(name, s);
  }
  if (ok) right++;
  else wrong.push({ t: k.t, want: Array.isArray(k.want) ? k.want.join("|") : k.want, got, style: k.style });
}

const pct = (a: number, b: number) => `${Math.round((a / b) * 100)}%`;
console.log(`총 ${AI_CASES.length}문장: 규칙이 맞게/AI로 넘김 ${right} (${pct(right, AI_CASES.length)}), 규칙이 엉뚱하게 처리 ${wrong.length}, AI로 넘긴 말 ${aiCount} (${pct(aiCount, AI_CASES.length)})`);
console.log("\n[말투별]");
for (const [k, v] of byStyle) console.log(`  ${k.padEnd(6)} ${v.ok}/${v.n} (${pct(v.ok, v.n)})`);
console.log("\n[의도별]");
for (const [k, v] of byWant) console.log(`  ${k.padEnd(16)} ${v.ok}/${v.n} (${pct(v.ok, v.n)})`);
console.log("\n[틀린 문장] 정답 ← 규칙이 한 일");
for (const w of wrong) console.log(`  "${w.t}" [${w.style}]  정답=${w.want}  실제=${w.got}`);
