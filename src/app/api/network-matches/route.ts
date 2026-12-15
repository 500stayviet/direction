import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import {
  loadNetworkMatchesIfChanged,
  loadPublicNetworkMatches,
  parseNetworkMatchFilter,
} from "@/lib/publicNetworkMatch";

/**
 * 외부 협력업체 매칭 — 내 고객(customerId) 또는 내 매물(propertyId) 하나를 기준으로 조회한다.
 * 기준 ID 없는 둘러보기·타인 ID 요청은 거부한다. 응답은 공개 DTO만 담는다.
 */
async function __GET_handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) {
    return NextResponse.json(
      { ok: false, message: "로그인이 필요합니다." },
      { status: 401 }
    );
  }

  const params = new URL(request.url).searchParams;
  const customerId = params.get("customerId")?.trim() || "";
  const propertyId = params.get("propertyId")?.trim() || "";
  if ((customerId ? 1 : 0) + (propertyId ? 1 : 0) !== 1) {
    return NextResponse.json(
      { ok: false, message: "customerId 또는 propertyId 하나가 필요합니다." },
      { status: 400 }
    );
  }

  const parsed = parseNetworkMatchFilter(params);
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });
  }

  // version 이 있으면(빈 값 포함) 상세 화면의 변경 확인 요청이다. 없으면 기존 전체 조회.
  const version = params.get("version");
  const target = customerId
    ? { kind: "customer" as const, id: customerId, filter: parsed.filter }
    : { kind: "property" as const, id: propertyId, filter: parsed.filter };

  try {
    const result =
      version === null
        ? await loadPublicNetworkMatches(auth.admin, auth.user.id, target)
        : await loadNetworkMatchesIfChanged(auth.admin, auth.user.id, target, version);
    if (!result) {
      // 없는 ID·타인 ID·삭제·완료 건을 구별하지 않는다.
      return NextResponse.json(
        { ok: false, message: "기준 기록을 찾을 수 없습니다." },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch {
    return NextResponse.json(
      { ok: false, message: "외부 매칭을 불러오지 못했습니다." },
      { status: 500 }
    );
  }
}

export const GET = withApiErrorLog(__GET_handler);
