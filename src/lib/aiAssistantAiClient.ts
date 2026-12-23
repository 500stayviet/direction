import { getAccessToken } from "@/lib/auth";
import { maskPhones, type AgendaAiRequest } from "@/lib/aiAssistantAi";
import type { ReadAgenda } from "@/lib/aiAssistantAgenda";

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
