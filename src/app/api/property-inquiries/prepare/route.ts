import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getAuthUserFromToken, getBearerToken } from "@/lib/serverAuth";
import { resolveInquiryTarget } from "@/lib/publicNetworkMatch";
import { parseInquiryCreateBody, loadCounterparts } from "@/lib/propertyInquiry";
import { existingInquiryForTarget } from "@/lib/serverInquiryOwnCard";
import { ownInquiryCardOf } from "@/lib/inquiryOwnCard";

/** 준비만 한다: 방 생성·메시지·알림·숨김 변경이 없다. */
async function handler(request: Request) {
  const auth = await getAuthUserFromToken(getBearerToken(request));
  if (!auth) return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  const parsed = parseInquiryCreateBody(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });
  try {
    const result = await resolveInquiryTarget(auth.admin, auth.user.id, parsed.input);
    if (!result.ok) return NextResponse.json({ ok: false, message: "더 이상 문의할 수 없는 건입니다." }, { status: result.reason === "base_not_found" ? 404 : 409 });
    const target = result.target;
    const [threadId, names] = await Promise.all([
      existingInquiryForTarget(auth.admin, auth.user.id, target),
      loadCounterparts(auth.admin, [target.ownerId]),
    ]);
    const ownRecord = ownInquiryCardOf(target.baseKind, target.baseId, target.baseState.payload);
    return NextResponse.json({ ok: true, threadId, ownRecord,
      counterpartName: names.get(target.ownerId)?.name ?? "등록 업체",
      counterpartPhone: names.get(target.ownerId)?.phone ?? null,
      initiatorKind: target.baseKind,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, message: "문의를 준비하지 못했습니다." }, { status: 500 });
  }
}
export const POST = withApiErrorLog(handler);
