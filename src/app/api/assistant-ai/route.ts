import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withApiErrorLog, writeAppErrorLog } from "@/lib/appErrorLog";
import { getClientIp } from "@/lib/adminAuth";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { callAiJson, describeAiResult, hasAnyAiKey } from "@/lib/aiProvider";
import { AGENDA_AI_SYSTEM, AGENDA_KIND_SYSTEM, ASSISTANT_TASK_SYSTEM, buildAgendaAiUser, maskPhones, sanitizeAssistantStats, sanitizeAssistantChat, sanitizeAgendaAiPatch, sanitizeAgendaKind, sanitizeAssistantAsk, sanitizeAssistantTask } from "@/lib/aiAssistantAi";
import { AI_NAV_TARGETS } from "@/lib/aiAssistantActions";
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
    const body = (await request.json()) as { text?: unknown; kind?: unknown; asked?: unknown; empty?: unknown; today?: unknown; mode?: unknown; ctx?: unknown; budget?: unknown };
    // 사용 통계: 건수만 서버 기록(로그)에 남긴다. 문장·사용자 번호는 담지 않는다
    if (body.mode === "stat") {
      const counts = sanitizeAssistantStats((body as { counts?: unknown }).counts);
      if (Object.keys(counts).length > 0) {
        console.info("[AI비서 통계]", JSON.stringify(counts));
        // 날짜별 건수 저장(053). 표가 아직 없거나 실패해도 비서 동작에는 영향이 없다(로그만 남김)
        try {
          const admin = createAdminClient();
          await Promise.all(Object.entries(counts).map(([event, n]) => admin.rpc("ai_assistant_stat_add", { p_event: event, p_n: n })));
        } catch {
          console.info("[AI비서 통계] 저장 실패(로그만 남김)");
        }
      }
      return NextResponse.json({ ok: true });
    }
    // 일정 종류 분류: 종류만 고르고 확신하지 못하면 null을 돌려 사용자에게 되묻게 한다
    if (body.mode === "classify") {
      const sentence = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, 400) : "";
      if (sentence.length < 2 || !hasAnyAiKey() || !allow(auth.user.id)) return NextResponse.json({ ok: true, kind: null });
      preview = `len=${sentence.length}`;
      const picked = await callAiJson({ system: AGENDA_KIND_SYSTEM, user: JSON.stringify({ text: sentence }), maxTokens: 64, temperature: 0 });
      console.info(describeAiResult("비서 일정 종류 분류", picked));
      if (!picked.ok) {
        log(picked.status === 504 ? 504 : 502, "[AI] 비서 일정 종류 분류 호출 실패");
        return NextResponse.json({ ok: true, kind: null });
      }
      try {
        return NextResponse.json({ ok: true, kind: sanitizeAgendaKind(extractJson(picked.content)) });
      } catch {
        return NextResponse.json({ ok: true, kind: null });
      }
    }
    // 입구 작업 고르기: 규칙이 못 푼 일 문장에서 작업 이름만 고른다. 확신하지 못하면 null
    if (body.mode === "task") {
      const sentence = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, 400) : "";
      if (sentence.length < 2 || !hasAnyAiKey() || !allow(auth.user.id)) return NextResponse.json({ ok: true, task: null });
      preview = `len=${sentence.length}`;
      // 직전 대화 1~2줄(전화번호는 가린다). 사람 이름·내용 전체가 아니라 흐름만 본다
      const ctx = Array.isArray(body.ctx)
        ? body.ctx.filter((x: unknown): x is string => typeof x === "string").slice(-4).map((x: string) => maskPhones(x.replace(/\s+/g, " ").trim()).slice(0, 120))
        : [];
      // 이번 흐름에서 남은 AI 호출 횟수와 이미 되물은 횟수(앱이 센다). 숫자만 받는다
      const b = (body.budget && typeof body.budget === "object" ? body.budget : {}) as { left?: unknown; asked?: unknown };
      const num = (v: unknown, max: number) => (typeof v === "number" && Number.isInteger(v) ? Math.max(0, Math.min(max, v)) : undefined);
      const left = num(b.left, 4);
      const asked = num(b.asked, 4);
      const picked = await callAiJson({
        system: ASSISTANT_TASK_SYSTEM,
        user: JSON.stringify({ text: sentence, ...(ctx.length ? { ctx } : {}), ...(left !== undefined ? { left } : {}), ...(asked !== undefined ? { asked } : {}) }),
        maxTokens: 320,
        temperature: 0,
      });
      console.info(describeAiResult("비서 입구 작업 고르기", picked));
      if (!picked.ok) {
        log(picked.status === 504 ? 504 : 502, "[AI] 비서 입구 작업 고르기 호출 실패");
        return NextResponse.json({ ok: true, task: null });
      }
      try {
        const json = extractJson(picked.content);
        const navIds = AI_NAV_TARGETS.map((t) => t.id);
        const task = sanitizeAssistantTask(json, navIds);
        const chat = task ? null : sanitizeAssistantChat(json);
        return NextResponse.json({ ok: true, task, chat, ask: task || chat ? null : sanitizeAssistantAsk(json, navIds) });
      } catch {
        return NextResponse.json({ ok: true, task: null });
      }
    }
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
