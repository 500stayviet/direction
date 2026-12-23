import { getAccessToken } from "@/lib/auth";
import { maskPhones, type AgendaAiRequest } from "@/lib/aiAssistantAi";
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
