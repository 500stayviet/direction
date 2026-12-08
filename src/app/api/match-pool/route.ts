import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { applyMatchPoolRedaction } from "@/lib/matchPoolRedaction";
import {
  loadMatchPoolCustomersForUser,
  loadMatchPoolPropertiesForUser,
} from "@/lib/serverWorkspaceEntities";

/** 매칭 풀 — 본인 진행 건 + 팀 공유 건만(타인 비공유·완료·삭제 제외). RLS 우회는 서버에서만 */
async function __GET_handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) {
    return NextResponse.json(
      { ok: false, message: "로그인이 필요합니다." },
      { status: 401 }
    );
  }

  try {
    const [rawCustomers, rawProperties] = await Promise.all([
      loadMatchPoolCustomersForUser(auth.admin, auth.user.id, { strict: true }),
      loadMatchPoolPropertiesForUser(auth.admin, auth.user.id, { strict: true }),
    ]);
    const { customers, properties } = applyMatchPoolRedaction({
      customers: rawCustomers,
      properties: rawProperties,
      viewerUserId: auth.user.id,
    });
    return NextResponse.json({ ok: true, customers, properties });
  } catch (e) {
    // 필수 조회 실패는 빈 결과가 아니라 오류로 — 클라이언트가 기존 카드를 유지한다.
    return NextResponse.json(
      {
        ok: false,
        message:
          e instanceof Error
            ? e.message
            : "매칭 풀을 불러오지 못했습니다.",
      },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
