import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { readBodyLimited } from "@/lib/readBodyLimited";
import {
  ACK_BODY_MAX_BYTES,
  ACK_PAGE_LIMIT,
  isAlertD0TestEnabled,
  parseAckRequest,
  syntheticEventKey,
  type AckKind,
} from "@/lib/alertAcknowledgements";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * 알림 확인 기록 — 2-D0 공통 기반(격리 환경 전용).
 * - 서버측 테스트 게이트(ALERT_D0_TEST_ENABLED=1 + localhost Supabase)가 아니면 존재하지 않는 것처럼 404 를 돌려준다.
 * - 받는 사람은 항상 bearer 토큰의 사용자다. 본문에 사용자 지정 키가 있으면 거절한다.
 * - 쓰기는 DB 함수(050 ack_alert)만 한다 — 본인 소유·현재 세대·유효기간 내 합성 사건만 인정하고 실서비스 종류는 거절한다.
 * - 본문·연락처·이름을 받지도 돌려주지도 않는다.
 */
function disabled() {
  return NextResponse.json({ ok: false, message: "Not Found" }, { status: 404, headers: NO_STORE });
}

function gateOpen(): boolean {
  return isAlertD0TestEnabled({
    ALERT_D0_TEST_ENABLED: process.env.ALERT_D0_TEST_ENABLED,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
}

async function __POST_handler(request: Request) {
  if (!gateOpen()) return disabled();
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
  const parsed = parseAckRequest(raw);
  if (!parsed.ok) return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: NO_STORE });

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
      if (code === "PA001") {
        return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: NO_STORE });
      }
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
  if (!gateOpen()) return disabled();
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401, headers: NO_STORE });

  const url = new URL(request.url);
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
