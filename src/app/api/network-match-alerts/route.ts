import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { loadNetworkAlertPairs } from "@/lib/publicNetworkMatch";

/**
 * 외부 협업 매칭 알림용 스냅샷 — 본인 진행 고객·매물 전체와 외부 협업 공유 후보를 한 번에 판정한다.
 * 응답은 본인 기준 종류·ID 와 상대의 공개 ID 쌍만 담는다(상대 원본 ID·연락처·주소·메모 없음).
 * 오류는 빈 성공과 구분해 500 으로 돌려준다.
 */
async function __GET_handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) {
    return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  }
  try {
    const pairs = await loadNetworkAlertPairs(auth.admin, auth.user.id);
    return NextResponse.json(
      { ok: true, pairs },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { ok: false, message: "외부 매칭 알림을 불러오지 못했습니다." },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
