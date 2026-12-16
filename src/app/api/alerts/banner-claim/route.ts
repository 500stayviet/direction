import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { parseBannerClaim } from "@/lib/inAppBannerClaim";
import { readBodyLimited } from "@/lib/readBodyLimited";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const BODY_MAX_BYTES = 2 * 1024;

/**
 * 인앱 배너 서버 선점 — 같은 계정의 여러 기기 중 한 곳만 배너를 표시하도록 서버가 먼저 승인한다.
 * - 인증 사용자만. 받는 사람은 항상 토큰의 사용자다(본문의 사용자 값은 받지 않는다).
 * - 공유 권한·현재 공유 세대 / 방 참여·수신·미읽음·숨김·수명·실제 메시지 위치는 DB 함수(049)가 같은 트랜잭션에서
 *   검증하고 "더 최신인 값에만" 기록한다. 응답은 won / lost(200) 또는 rejected(409)만 담는다.
 * - 요청·응답에 본문·전화번호·이름을 담지 않는다. 읽음·배지 집계는 건드리지 않는다.
 */
async function __POST_handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });

  // 요청 크기 제한 — 선점 요청은 수백 바이트면 충분하다
  const text = await readBodyLimited(request, BODY_MAX_BYTES).catch(() => null);
  if (text === null) return NextResponse.json({ ok: false, message: "요청이 너무 큽니다." }, { status: 413, headers: NO_STORE });
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = null;
  }
  const claim = parseBannerClaim(raw);
  if (!claim) return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: NO_STORE });

  const { data, error } =
    claim.type === "share"
      ? await auth.admin.rpc("claim_share_banner", {
          p_user: auth.user.id,
          p_kind: claim.kind,
          p_owner: claim.ownerId,
          p_item: claim.itemId,
          p_generation: claim.generation,
        })
      : await auth.admin.rpc("claim_chat_banner", {
          p_user: auth.user.id,
          p_thread_id: claim.threadId,
          p_at: claim.at,
          p_message_id: claim.messageId,
        });

  if (error) {
    const code = (error as { code?: string }).code;
    if (code === "PB002") {
      return NextResponse.json({ ok: false, result: "rejected" }, { status: 409, headers: NO_STORE });
    }
    if (code === "PB001") {
      return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: NO_STORE });
    }
    // 049 미적용(함수·테이블 없음) — 승인하지 않는다. 클라이언트는 표시하지 않고 나중에 다시 시도한다.
    if (code === "42883" || code === "42P01" || code === "PGRST202" || code === "PGRST205") {
      return NextResponse.json({ ok: false, message: "배너 선점을 사용할 수 없습니다." }, { status: 503, headers: NO_STORE });
    }
    return NextResponse.json({ ok: false, message: "배너 선점에 실패했습니다." }, { status: 500, headers: NO_STORE });
  }
  if (data !== "won" && data !== "lost") {
    return NextResponse.json({ ok: false, message: "배너 선점에 실패했습니다." }, { status: 500, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true, result: data }, { headers: NO_STORE });
}

export const POST = withApiErrorLog(__POST_handler);
