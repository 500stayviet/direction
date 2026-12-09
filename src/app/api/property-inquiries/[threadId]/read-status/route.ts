import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { loadParticipantThread, loadReadStatuses, parseReadStatusBody } from "@/lib/propertyInquiry";

type Params = { params: Promise<{ threadId: string }> };

/**
 * 내가 보낸 메시지를 상대가 실제로 확인했는지 — 읽기 전용(저장·갱신 없음).
 * 요청은 메시지 ID 최대 100개 단위. 응답은 내 발신·보관 기간 안의 메시지에 대한 boolean 만 담는다
 * (상대 계정 ID·읽음 시각·메시지 본문은 반환하지 않는다). POST 인 이유는 ID 목록을 본문으로 받기 위해서일 뿐이다.
 */
async function __POST_handler(request: Request, { params }: Params) {
  const noStore = { "Cache-Control": "no-store" };
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401, headers: noStore });
  const { threadId } = await params;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않아요." }, { status: 400, headers: noStore });
  }
  const parsed = parseReadStatusBody(raw);
  if (!parsed.ok) return NextResponse.json({ ok: false, message: parsed.message }, { status: 400, headers: noStore });

  try {
    // 참여자·보관 기간 확인 — 아니면 존재 여부를 알리지 않고 404
    const thread = await loadParticipantThread(auth.admin, threadId, auth.user.id);
    if (!thread) return NextResponse.json({ ok: false, message: "대화를 찾을 수 없습니다." }, { status: 404, headers: noStore });

    const statuses = await loadReadStatuses(auth.admin, thread, auth.user.id, parsed.messageIds);
    return NextResponse.json({ ok: true, statuses }, { headers: noStore });
  } catch {
    // 조회 실패는 빈 성공이나 "미확인"으로 숨기지 않는다
    return NextResponse.json({ ok: false, message: "읽음 상태를 불러오지 못했습니다." }, { status: 500, headers: noStore });
  }
}

export const POST = withApiErrorLog(__POST_handler);
