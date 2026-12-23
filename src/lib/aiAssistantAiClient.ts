import { getAccessToken } from "@/lib/auth";
import { maskPhones, sanitizeAssistantTask, type AgendaAiRequest, type AssistantTask } from "@/lib/aiAssistantAi";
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
export async function requestAssistantTaskAi(text: string, signal?: AbortSignal): Promise<AssistantTask | null> {
  if (typeof window === "undefined") return null;
  try {
    const token = (await getAccessToken())?.trim();
    if (!token) return null;
    const res = await fetch("/api/assistant-ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      signal: signal ?? AbortSignal.timeout(10_000),
      body: JSON.stringify({ mode: "task", text: maskPhones(text) }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { ok?: boolean; task?: unknown };
    if (!body?.ok || !body.task || typeof body.task !== "object") return null;
    const t = body.task as { type?: unknown; id?: unknown; kind?: unknown };
    // 서버 응답도 한 번 더 검사한다
    return sanitizeAssistantTask({ task: t.type === "go" ? `go:${String(t.id)}` : `make:${String(t.kind)}`, confident: true }, AI_NAV_TARGETS.map((x) => x.id));
  } catch {
    return null;
  }
}
