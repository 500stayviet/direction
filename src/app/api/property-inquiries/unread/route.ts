import { isAlertD1ServerRequestAllowed } from "@/lib/alertAcknowledgements";
import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { loadUnreadCounterpartNames, loadUnreadCounts, loadUnreadMatchLinks } from "@/lib/propertyInquiry";

/**
 * 내 채팅 미읽음 — 전체 합계와 방별 건수(미읽음이 있는 방만).
 * 목록 페이지 크기와 무관하게 DB 가 집계한다. 응답에는 방 ID·건수, 선택적 상대 업체명, 본인 기준 ID 및 상대 공개 ID만 담는다(상대 원본 ID·계정·본문 없음).
 */
async function __GET_handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  try {
    // DB 가 합계와 방별 건수를 한 응답으로 계산한다(행 제한으로 잘리지 않고, 검증 실패는 500)
    const notifications = isAlertD1ServerRequestAllowed(request);
    const result = notifications
      ? await loadUnreadCounts(auth.admin, auth.user.id, undefined, true)
      : await loadUnreadCounts(auth.admin, auth.user.id);
    // 앱 안 알림 제목용 상대 업체명(선택) — 실패·결측이면 이름만 생략하고 집계는 그대로 돌려준다
    const ids = result.threads.map((t) => t.threadId);
    const [names, links] = await Promise.all([
      loadUnreadCounterpartNames(auth.admin, auth.user.id, ids),
      loadUnreadMatchLinks(auth.admin, auth.user.id, ids),
    ]);
    const threads = result.threads.map((t) => {
      const name = names.get(t.threadId.toLowerCase());
      const match = links.get(t.threadId.toLowerCase());
      return { ...t, ...(name ? { counterpartShopName: name } : {}), ...(match ? { match } : {}) };
    });
    return NextResponse.json(
      { ok: true, total: result.total, threads, ...(notifications ? { exact: true } : {}) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json({ ok: false, message: "미읽음 정보를 불러오지 못했습니다." }, { status: 500 });
  }
}

export const GET = withApiErrorLog(__GET_handler);
