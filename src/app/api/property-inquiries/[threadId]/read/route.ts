import { isAlertD1ServerRequestAllowed } from "@/lib/alertAcknowledgements";
import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { loadParticipantThread, mapInquiryRpcError, normalizeReadResult, parseReadBody } from "@/lib/propertyInquiry";

type Params = { params: Promise<{ threadId: string }> };

/**
 * 읽음 저장 — 화면에서 실제로 확인한 상대 메시지 ID 만 받는다(멱등, 여러 기기 합집합).
 * 참여자·메시지의 방 소속·본인 발신 제외는 DB 가 다시 확인한다. 읽지 않은 과거 페이지나
 * 나중에 도착한 메시지는 요청에 없으면 읽음이 되지 않는다.
 */
async function __POST_handler(request: Request, { params }: Params) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  const { threadId } = await params;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }
  const parsed = parseReadBody(raw);
  if (!parsed.ok) return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });

  try {
    // 참여자 확인 — 아니면 존재 여부를 알리지 않고 404
    const thread = await loadParticipantThread(auth.admin, threadId, auth.user.id);
    if (!thread) return NextResponse.json({ ok: false, message: "대화를 찾을 수 없습니다." }, { status: 404 });

    const { data, error } = await auth.admin.rpc(isAlertD1ServerRequestAllowed(request) ? "mark_inquiry_read_and_ack" : "mark_property_inquiry_read", {
      p_actor: auth.user.id,
      p_thread_id: thread.id,
      p_message_ids: parsed.messageIds,
    });
    if (error) {
      const mapped = mapInquiryRpcError(error as { code?: string; hint?: string | null });
      return NextResponse.json({ ok: false, message: mapped.message }, { status: mapped.status });
    }
    // 결과가 비정상(음수·비정수·요청보다 많은 저장 수 등)이면 성공으로 보지 않는다
    const result = normalizeReadResult(data, parsed.messageIds.length);
    return NextResponse.json({ ok: true, marked: result.marked, unreadCount: result.unreadCount }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, message: "읽음 상태를 저장하지 못했습니다." }, { status: 500 });
  }
}

export const POST = withApiErrorLog(__POST_handler);
