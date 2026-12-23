import { NextResponse } from "next/server";
import { withApiErrorLog, writeAppErrorLog } from "@/lib/appErrorLog";
import { getClientIp } from "@/lib/adminAuth";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { callAiJson, describeAiResult, hasAnyAiKey } from "@/lib/aiProvider";
import { AGENDA_AI_SYSTEM, buildAgendaAiUser, sanitizeAgendaAiPatch } from "@/lib/aiAssistantAi";
import { validDate } from "@/lib/scheduleAgenda";
import type { ScheduleKind } from "@/lib/types";

export const maxDuration = 15;

const KINDS: readonly ScheduleKind[] = ["visit", "contract", "balance", "moveIn", "outing", "other"];
/** 한 사람이 1분에 부를 수 있는 횟수(비서 일정 만들기). 넘으면 AI 없이 규칙으로 진행한다. */
const PER_MINUTE = 20;
const calls = new Map<string, number[]>();

function allow(userId: string, now = Date.now()): boolean {
  const recent = (calls.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= PER_MINUTE) {
    calls.set(userId, recent);
    return false;
  }
  recent.push(now);
  calls.set(userId, recent);
  if (calls.size > 2000) for (const [k, v] of calls) if (!v.some((t) => now - t < 60_000)) calls.delete(k);
  return true;
}

const empty = () => NextResponse.json({ ok: true, patch: {} });

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = (fenced?.[1] ?? trimmed).trim();
  try {
    return JSON.parse(raw);
  } catch {
    const s = raw.indexOf("{");
    const e = raw.lastIndexOf("}");
    if (s >= 0 && e > s) return JSON.parse(raw.slice(s, e + 1));
    throw new Error("not json");
  }
}

async function __POST_handler(request: Request) {
  let preview = "";
  const log = (status: number, message: string) =>
    void writeAppErrorLog({
      status,
      method: "POST",
      path: "/api/assistant-ai",
      message,
      bodyPreview: preview.slice(0, 120),
      ip: getClientIp(request),
      userAgent: request.headers.get("user-agent") ?? "",
    });
  try {
    const auth = await getAuthUserFromToken(getBearerToken(request));
    if (!auth) return empty();
    const body = (await request.json()) as { text?: unknown; kind?: unknown; asked?: unknown; empty?: unknown; today?: unknown };
    const kind = KINDS.find((k) => k === body.kind);
    const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, 400) : "";
    const today = typeof body.today === "string" && validDate(body.today) ? body.today : "";
    if (!kind || text.length < 2 || !today) return empty();
    if (!hasAnyAiKey()) return empty();
    if (!allow(auth.user.id)) return empty();
    // 개인정보 보호: 글 내용은 기록에 남기지 않는다(기록에는 길이만)
    preview = `len=${text.length}`;
    const result = await callAiJson({
      system: AGENDA_AI_SYSTEM,
      user: buildAgendaAiUser({
        text,
        kind,
        today,
        asked: typeof body.asked === "string" ? body.asked.slice(0, 30) : undefined,
        empty: Array.isArray(body.empty) ? body.empty.filter((v): v is string => typeof v === "string").slice(0, 12) : undefined,
      }),
      maxTokens: 256,
      temperature: 0,
    });
    console.info(describeAiResult("비서 일정 읽기", result));
    if (!result.ok) {
      log(result.status === 504 ? 504 : 502, "[AI] 비서 일정 읽기 호출 실패");
      return empty();
    }
    try {
      return NextResponse.json({ ok: true, patch: sanitizeAgendaAiPatch(extractJson(result.content), kind) });
    } catch {
      log(502, "[AI] 비서 일정 읽기 응답 형식 오류");
      return empty();
    }
  } catch {
    log(500, "[AI] 비서 일정 읽기 실패");
    return empty();
  }
}

export const POST = withApiErrorLog(__POST_handler);
