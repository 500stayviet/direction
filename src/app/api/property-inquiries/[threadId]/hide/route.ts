import { isAlertD1ServerRequestAllowed } from "@/lib/alertAcknowledgements";
import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { loadParticipantThread, mapInquiryRpcError, normalizeHideResult, parseHideBody } from "@/lib/propertyInquiry";

type Params = { params: Promise<{ threadId: string }> };

/**
 * 내 목록에서 숨기기 — 방·메시지·상대 목록·읽음 기록은 삭제하지 않는다(멱등).
 * 목록 스냅샷의 lastMessageId(빈 방이면 명시적 null)와 clientRequestId 가 필수다. 경계는 그 메시지이며
 * 처리 시점의 최신 메시지로 대체하지 않으므로 동시에 도착한 새 메시지는 보이고 미읽음으로 남는다.
 * 같은 clientRequestId 재전송은 상태를 바꾸지 않는다(재문의로 다시 표시한 방을 되숨기지 않음).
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
  const parsed = parseHideBody(raw);
  if (!parsed.ok) return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });

  try {
    // 참여자 확인 — 아니면 존재 여부를 알리지 않고 404
    const thread = await loadParticipantThread(auth.admin, threadId, auth.user.id);
    if (!thread) return NextResponse.json({ ok: false, message: "대화를 찾을 수 없습니다." }, { status: 404 });

    const { data, error } = await auth.admin.rpc(isAlertD1ServerRequestAllowed(request) ? "hide_inquiry_with_notification_count" : "hide_property_inquiry", {
      p_actor: auth.user.id,
      p_thread_id: thread.id,
      p_seen_message_id: parsed.lastMessageId,
      p_request_id: parsed.clientRequestId,
    });
    if (error) {
      const mapped = mapInquiryRpcError(error as { code?: string; hint?: string | null });
      return NextResponse.json({ ok: false, message: mapped.message }, { status: mapped.status });
    }
    const result = normalizeHideResult(data);
    return NextResponse.json(
      { ok: true, hidden: result.hidden, unreadCount: result.unreadCount, replayed: result.replayed },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json({ ok: false, message: "대화를 숨기지 못했습니다." }, { status: 500 });
  }
}

export const POST = withApiErrorLog(__POST_handler);
