import { getAccessToken } from "@/lib/auth";
import { StatQueue } from "@/lib/aiAssistantStats";
import { maskPhones, type AssistantStatEvent, sanitizeAssistantAsk, sanitizeAssistantChat, sanitizeAssistantTask, type AgendaAiRequest, type AssistantAsk, type AssistantChat, type AssistantTask } from "@/lib/aiAssistantAi";
import { AI_NAV_TARGETS } from "@/lib/aiAssistantActions";
import type { ReadAgenda } from "@/lib/aiAssistantAgenda";
import type { ScheduleKind } from "@/lib/types";

/**
 * 비서 일정 만들기에서 AI 서비스에 문장을 보내 칸 값을 받는다. 실패·시간 초과·키 없음이면 null(규칙으로 진행).
 * 전화번호는 보내기 전에 "[전화번호]"로 가린다.
 */
export async function requestAgendaAi(req: AgendaAiRequest, signal?: AbortSignal): Promise<ReadAgenda | null> {
  if (typeof window === "undefined") return null;
  try {
    const token = (await getAccessToken())?.trim();
    if (!token) return null;
    const res = await fetch("/api/assistant-ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      signal: signal ?? AbortSignal.timeout(14_000),
      body: JSON.stringify({ ...req, text: maskPhones(req.text) }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { ok?: boolean; patch?: unknown };
    return body?.ok && body.patch && typeof body.patch === "object" ? (body.patch as ReadAgenda) : null;
  } catch {
    return null;
  }
}

/** 종류를 말하지 않은 만들기 문장의 일정 종류를 AI에게 묻는다. 실패·시간 초과·확신 없음이면 null(사용자에게 되묻는다). */
export async function requestAgendaKindAi(text: string, signal?: AbortSignal): Promise<ScheduleKind | null> {
  if (typeof window === "undefined") return null;
  try {
    const token = (await getAccessToken())?.trim();
    if (!token) return null;
    const res = await fetch("/api/assistant-ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      signal: signal ?? AbortSignal.timeout(10_000),
      body: JSON.stringify({ mode: "classify", text: maskPhones(text) }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { ok?: boolean; kind?: unknown };
    const kinds = ["visit", "contract", "balance", "moveIn", "outing", "other"];
    return body?.ok && typeof body.kind === "string" && kinds.includes(body.kind) ? (body.kind as ScheduleKind) : null;
  } catch {
    return null;
  }
}

/** 규칙이 못 푼 일 문장의 작업(화면 이동·일정 만들기)을 AI에게 한 번 묻는다. 실패·시간 초과·확신 없음이면 null(다시 말해 달라고 한다). */
export type AssistantAiAnswer = { task: AssistantTask } | { ask: AssistantAsk } | { chat: AssistantChat };
/** 이번 흐름의 AI 호출 예산: left 남은 횟수, asked 이미 되물은 횟수 */
export type AssistantAiBudget = { left: number; asked: number };

/** 규칙이 못 푼 말을 AI에게 한 번 묻는다. ctx는 직전 대화 1~2줄(전화번호는 가린다). 작업을 골랐으면 task, 못 정해 되묻는 말을 줬으면 ask, 실패·확신 없음이면 null */
/** AI 서비스로 보내는 요청 본문. 전화번호는 가리고, 앞 대화는 마지막 4줄·줄마다 120자까지만 보낸다(값·금액·주소는 따로 담지 않는다) */
export function buildTaskBody(text: string, ctx: readonly string[] = [], budget?: AssistantAiBudget) {
  return { mode: "task" as const, text: maskPhones(text), ctx: ctx.slice(-4).map((x) => maskPhones(x).slice(0, 120)), ...(budget ? { budget } : {}) };
}

export async function requestAssistantTaskAi(text: string, ctx: readonly string[] = [], budget?: AssistantAiBudget, signal?: AbortSignal): Promise<AssistantAiAnswer | null> {
  if (typeof window === "undefined") return null;
  try {
    const token = (await getAccessToken())?.trim();
    if (!token) return null;
    const res = await fetch("/api/assistant-ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      signal: signal ?? AbortSignal.timeout(10_000),
      body: JSON.stringify(buildTaskBody(text, ctx, budget)),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { ok?: boolean; task?: unknown; ask?: unknown; chat?: unknown };
    if (!body?.ok) return null;
    const navIds = AI_NAV_TARGETS.map((x) => x.id);
    // 서버 응답도 한 번 더 검사한다
    if (body.task && typeof body.task === "object") {
      const t = body.task as { type?: unknown; id?: unknown; kind?: unknown };
      const task = sanitizeAssistantTask({ task: t.type === "go" ? `go:${String(t.id)}` : t.type === "do" ? `do:${String(t.id)}` : `make:${String(t.kind)}`, confident: true }, navIds);
      if (task) return { task };
    }
    if (body.chat && typeof body.chat === "object") {
      const chat = sanitizeAssistantChat({ task: "chat", reply: (body.chat as { text?: unknown }).text });
      if (chat) return { chat };
    }
    if (body.ask && typeof body.ask === "object") {
      const a = body.ask as { text?: unknown; options?: unknown };
      const ask = sanitizeAssistantAsk(
        { ask: a.text, options: Array.isArray(a.options) ? a.options.map((o: { type?: unknown; id?: unknown; kind?: unknown }) => (o?.type === "go" ? `go:${String(o.id)}` : o?.type === "do" ? `do:${String(o.id)}` : `make:${String(o?.kind)}`)) : [] },
        navIds,
      );
      if (ask) return { ask };
    }
    return null;
  } catch {
    return null;
  }
}

let statQueue: StatQueue | null = null;

/** 비서 사용 통계 한 건을 센다(내용 없이 건수만, 20초마다·창을 닫을 때 한꺼번에 보낸다) */
export function countAssistantEvent(event: AssistantStatEvent): void {
  if (typeof window === "undefined") return;
  if (!statQueue) {
    statQueue = new StatQueue(async (counts) => {
      const token = (await getAccessToken())?.trim();
      if (!token) return;
      await fetch("/api/assistant-ai", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ mode: "stat", counts }),
      });
    });
    window.addEventListener("pagehide", () => statQueue?.flush());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") statQueue?.flush();
    });
  }
  statQueue.add(event);
}

/** 창을 닫을 때 모은 통계를 바로 보낸다 */
export function flushAssistantEvents(): void {
  statQueue?.flush();
}
