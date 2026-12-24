import { ASSISTANT_STAT_EVENTS, type AssistantStatEvent } from "@/lib/aiAssistantAi";

/** AI 호출 한 번의 추정 비용(달러). 실제 값은 OpenAI 사용량 화면이 정확하다 */
export const AI_CALL_COST_USD = 0.0002;

export type StatRow = { day: string; event: string; count: number };

/** 관리자 화면에 보여 줄 이름(시안 B) */
export const STAT_EVENT_LABEL: Record<AssistantStatEvent, string> = {
  rule: "규칙이 바로 처리",
  rule_ask: "규칙이 되물음",
  rule_refuse: "규칙이 거절",
  ai_task: "AI가 작업 고름",
  ai_ask: "AI가 되물음",
  ai_chat: "AI가 잡담 답",
  ai_unknown: "AI도 모름",
  ask_button: "되묻기 버튼 선택",
  ask_typed: "되묻기 직접 답",
};

const isEvent = (e: string): e is AssistantStatEvent => (ASSISTANT_STAT_EVENTS as readonly string[]).includes(e);

export type StatSummary = {
  days: string[];
  /** 날짜별 총 요청 수·규칙 처리 비율·AI 호출 수 */
  daily: { day: string; total: number; rule: number; ai: number }[];
  total: number;
  ruleCount: number;
  ruleRatio: number | null;
  aiCalls: number;
  costUsd: number;
  events: { event: AssistantStatEvent; label: string; count: number; ratio: number }[];
};

/** 요청 한 건 = 규칙 처리(rule·rule_ask·rule_refuse) 또는 AI 결과(ai_*) 한 건. 되묻기 뒤 선택(ask_*)은 요청이 아니라 응답이다 */
const RULE_EVENTS: AssistantStatEvent[] = ["rule", "rule_ask", "rule_refuse"];
const AI_EVENTS: AssistantStatEvent[] = ["ai_task", "ai_ask", "ai_chat", "ai_unknown"];

/** 오늘부터 거꾸로 n일의 날짜(YYYY-MM-DD, 한국 시간 기준 오늘을 넘겨 받는다) */
export function lastDays(today: string, n: number): string[] {
  const out: string[] = [];
  const base = new Date(`${today}T00:00:00Z`);
  for (let i = n - 1; i >= 0; i -= 1) out.push(new Date(base.getTime() - i * 86_400_000).toISOString().slice(0, 10));
  return out;
}

export function summarizeStats(rows: readonly StatRow[], days: readonly string[]): StatSummary {
  const per = new Map<string, Record<string, number>>(days.map((d) => [d, {}]));
  const sum: Record<string, number> = {};
  for (const r of rows) {
    const day = per.get(r.day);
    if (!day || !isEvent(r.event) || !Number.isFinite(r.count) || r.count < 0) continue;
    day[r.event] = (day[r.event] ?? 0) + r.count;
    sum[r.event] = (sum[r.event] ?? 0) + r.count;
  }
  const add = (m: Record<string, number>, list: readonly AssistantStatEvent[]) => list.reduce((a, e) => a + (m[e] ?? 0), 0);
  const daily = days.map((d) => {
    const m = per.get(d)!;
    const rule = add(m, RULE_EVENTS);
    const ai = add(m, AI_EVENTS);
    return { day: d, total: rule + ai, rule, ai };
  });
  const ruleCount = add(sum, RULE_EVENTS);
  const aiCalls = add(sum, AI_EVENTS);
  const total = ruleCount + aiCalls;
  const all = ASSISTANT_STAT_EVENTS.reduce((a, e) => a + (sum[e] ?? 0), 0);
  return {
    days: [...days],
    daily,
    total,
    ruleCount,
    ruleRatio: total > 0 ? ruleCount / total : null,
    aiCalls,
    costUsd: aiCalls * AI_CALL_COST_USD,
    events: ASSISTANT_STAT_EVENTS.map((e) => ({ event: e, label: STAT_EVENT_LABEL[e], count: sum[e] ?? 0, ratio: all > 0 ? (sum[e] ?? 0) / all : 0 })).sort((a, b) => b.count - a.count),
  };
}
