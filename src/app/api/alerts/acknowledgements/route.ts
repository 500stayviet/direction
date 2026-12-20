import { parseChatAckRequest } from "@/lib/chatAck";
import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { readBodyLimited } from "@/lib/readBodyLimited";
import {
  ACK_BODY_MAX_BYTES,
  ACK_MAX_ITEMS,
  ACK_PAGE_LIMIT,
  isAlertD0TestEnabled,
  isAlertD1ServerRequestAllowed,
  interpretAckPostResponse,
  parseAckRequest,
  syntheticEventKey,
  type AckKind,
} from "@/lib/alertAcknowledgements";
import { classifyAckRequest, parseInternalAckRequest } from "@/lib/internalMatchAck";
import { ackInternalItems } from "@/lib/serverInternalMatchAck";
import { parseExternalAckRequest } from "@/lib/externalMatchAck";
import { parseShareAckRequest, parseShareSnapshot } from "@/lib/shareAck";
import { ackShareItems } from "@/lib/serverShareAck";
import { ackExternalItems } from "@/lib/serverExternalMatchAck";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * 알림 확인 기록 — 격리 환경 전용(합성 사건·내부 매칭·협업 매칭·팀 공유).
 * - 두 게이트 중 어느 것도 열려 있지 않으면 존재하지 않는 것처럼 404 를 돌려준다(운영 기본).
 *   · D0: ALERT_D0_TEST_ENABLED=1 + localhost Supabase(합성 사건만)
 *   · D1/D2/D3: NEXT_PUBLIC_ALERT_D1_TEST_ENABLED=1 + localhost Supabase + 요청 hostname 이 로컬
 * - 받는 사람은 항상 bearer 토큰의 사용자다. 본문에 사용자 지정 키가 있으면 거절한다.
 * - 쓰기는 050 DB 함수만 한다. 매칭은 서버가 현재 허용되는 쌍인지 먼저 검증한다.
 * - 본문·연락처·이름을 받지도 돌려주지도 않는다.
 */
function disabled() {
  return NextResponse.json({ ok: false, message: "Not Found" }, { status: 404, headers: NO_STORE });
}

function d0GateOpen(): boolean {
  return isAlertD0TestEnabled({
    ALERT_D0_TEST_ENABLED: process.env.ALERT_D0_TEST_ENABLED,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
}

async function __POST_handler(request: Request) {
  const d1Open = isAlertD1ServerRequestAllowed(request);
  if (!d0GateOpen() && !d1Open) return disabled();
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401, headers: NO_STORE });

  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") {
    return NextResponse.json({ ok: false, message: "지원하지 않는 형식입니다." }, { status: 415, headers: NO_STORE });
  }
  const text = await readBodyLimited(request, ACK_BODY_MAX_BYTES).catch(() => null);
  if (text === null) return NextResponse.json({ ok: false, message: "요청이 너무 큽니다." }, { status: 413, headers: NO_STORE });
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = null;
  }
  const badRequest = () => NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: NO_STORE });

  const mode = classifyAckRequest(raw);
  if (mode === "invalid") return badRequest();

  if (mode === "chat") {
    if (!d1Open) return d0GateOpen() ? badRequest() : disabled();
    const keys = parseChatAckRequest(raw, ACK_MAX_ITEMS);
    if (!keys) return badRequest();
    const { data, error } = await auth.admin.rpc("ack_inquiry_notifications", {
      p_user: auth.user.id, p_keys: keys,
    });
    const outcome = interpretAckPostResponse(200, { ok: true, results: data });
    if (error || outcome.type !== "ok" || outcome.results.length !== keys.length ||
        !keys.every(key => outcome.results.some(r => r.key === key))) {
      return NextResponse.json({ ok: false }, { status: 503, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true, results: outcome.results }, { headers: NO_STORE });
  }

  if (mode === "internal" || mode === "external" || mode === "share") {
    if (!d1Open) return d0GateOpen() ? badRequest() : disabled();
    let outcome;
    if (mode === "share") {
      const items = parseShareAckRequest(raw, ACK_MAX_ITEMS);
      if (!items) return badRequest();
      outcome = await ackShareItems(auth.admin, auth.user.id, items);
    } else if (mode === "external") {
      const items = parseExternalAckRequest(raw, ACK_MAX_ITEMS);
      if (!items) return badRequest();
      outcome = await ackExternalItems(auth.admin, auth.user.id, items);
    } else {
      const parsedInternal = parseInternalAckRequest(raw);
      if (!parsedInternal.ok) return badRequest();
      outcome = await ackInternalItems(auth.admin, auth.user.id, parsedInternal.items);
    }
    if (!outcome.ok) {
      if (outcome.status === 400) return badRequest();
      // 풀·숨김 조회 실패·050 미적용 — 읽음으로 확정하지 않는다. 같은 요청은 멱등이라 클라이언트가 다시 보내도 된다.
      return NextResponse.json({ ok: false, message: "확인 기록을 저장하지 못했습니다." }, { status: outcome.status, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true, results: outcome.results }, { headers: NO_STORE });
  }

  // 합성(D0)
  if (!d0GateOpen()) return disabled();
  const parsed = parseAckRequest(raw);
  if (!parsed.ok) return badRequest();

  const results: Array<{ key: string; result: "acked" | "duplicate" | "rejected"; seq: number | null }> = [];
  for (const item of parsed.items) {
    const key = syntheticEventKey(item.eventId, item.generation);
    const { data, error } = await auth.admin.rpc("ack_alert", {
      p_user: auth.user.id,
      p_kind: item.kind,
      p_event: item.eventId,
      p_generation: item.generation,
    });
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === "PA002") {
        results.push({ key, result: "rejected", seq: null });
        continue;
      }
      if (code === "PA001") return badRequest();
      // 050 미적용 등 — 승인하지 않는다. 같은 요청은 멱등이라 클라이언트가 다시 보내도 된다.
      return NextResponse.json({ ok: false, message: "확인 기록을 저장하지 못했습니다." }, { status: 503, headers: NO_STORE });
    }
    const row = (Array.isArray(data) ? data[0] : data) as { seq?: unknown; created?: unknown } | null;
    const seq = row && typeof row.seq === "number" ? row.seq : row && typeof row.seq === "string" ? Number(row.seq) : NaN;
    if (!Number.isSafeInteger(seq)) {
      return NextResponse.json({ ok: false, message: "확인 기록을 저장하지 못했습니다." }, { status: 500, headers: NO_STORE });
    }
    results.push({ key, result: row?.created === true ? "acked" : "duplicate", seq });
  }
  return NextResponse.json({ ok: true, results }, { headers: NO_STORE });
}

/** 증분 조회 — after 보다 큰 본인 확인을 순번 오름차순으로 한 페이지. after 가 서버 최신보다 크면 reset(전체 재조회). */
async function __GET_handler(request: Request) {
  if (!d0GateOpen() && !isAlertD1ServerRequestAllowed(request)) return disabled();
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401, headers: NO_STORE });

  const url = new URL(request.url);
  if (url.searchParams.has("shares")) {
    if (!isAlertD1ServerRequestAllowed(request)) return disabled();
    if (url.searchParams.get("shares") !== "1" || url.searchParams.size !== 1) {
      return NextResponse.json({ ok: false }, { status: 400, headers: NO_STORE });
    }
    const { data, error } = await auth.admin.rpc("alert_share_snapshot", { p_user: auth.user.id });
    const events = !error && parseShareSnapshot(data);
    if (!events) return NextResponse.json({ ok: false }, { status: 503, headers: NO_STORE });
    return NextResponse.json({
      count: events.length, events: events.map(({ key, unread, acked }) => ({ key, unread, acked })),
    }, { headers: NO_STORE });
  }
  const afterRaw = url.searchParams.get("after") ?? "0";
  const limitRaw = url.searchParams.get("limit") ?? String(ACK_PAGE_LIMIT);
  if (!/^\d{1,15}$/.test(afterRaw) || !/^\d{1,4}$/.test(limitRaw)) {
    return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: NO_STORE });
  }
  const limit = Math.min(Math.max(Number(limitRaw), 1), ACK_PAGE_LIMIT);
  let after = Number(afterRaw);

  const { data: cur, error: curErr } = await auth.admin
    .from("alert_ack_cursors")
    .select("last_seq")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (curErr) return NextResponse.json({ ok: false, message: "조회에 실패했습니다." }, { status: 503, headers: NO_STORE });
  const latest = Number((cur as { last_seq?: unknown } | null)?.last_seq ?? 0);
  // 클라이언트 기준이 서버보다 앞서면(초기화·복원) 기준을 버리고 처음부터 다시 읽게 한다
  const reset = after > latest;
  if (reset) after = 0;

  const { data, error } = await auth.admin
    .from("alert_acknowledgements")
    .select("kind, event_key, seq, acked_at")
    .eq("user_id", auth.user.id)
    .gt("seq", after)
    .lte("seq", latest) // latest 조회 뒤 커밋된 행은 이번 응답에 넣지 않는다(latest 와 행 집합을 일치시킨다)
    .order("seq", { ascending: true })
    .limit(limit + 1);
  if (error) return NextResponse.json({ ok: false, message: "조회에 실패했습니다." }, { status: 503, headers: NO_STORE });

  const rows = (data ?? []) as Array<{ kind: AckKind; event_key: string; seq: number; acked_at: string }>;
  const hasMore = rows.length > limit;
  const acks = rows.slice(0, limit).map((r) => ({ kind: r.kind, key: r.event_key, seq: Number(r.seq), ackedAt: r.acked_at }));
  return NextResponse.json({ ok: true, acks, latest, hasMore, reset }, { headers: NO_STORE });
}

export const POST = withApiErrorLog(__POST_handler);
export const GET = withApiErrorLog(__GET_handler);
