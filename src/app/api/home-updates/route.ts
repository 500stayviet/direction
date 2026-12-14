import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getLegalPage, getPublicHomePreview } from "@/lib/serverHomeUpdates";

import { parseLegalAgency, parseLegalCursor, parseLegalStatus } from "@/lib/homeUpdates";

export const dynamic = "force-dynamic";

/** 공개 게시물 — 승인된 항목의 허용 필드만 담는다 */
async function __GET_handler(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("view") === "legal") {
    const page = await getLegalPage(parseLegalStatus(params.get("status")), parseLegalAgency(params.get("agency")), parseLegalCursor(params.get("cursor")), false);
    return NextResponse.json({ ok: !page.unavailable, ...page }, { headers: { "Cache-Control": "no-store" } });
  }
  const items = await getPublicHomePreview();
  {
    // 매 요청 승인/숨김 확인 후에만 동일 응답 재사용. 정정/숨김을 캐시가 우회하지 않는다.
    const etag = `"${createHash("sha256").update(JSON.stringify(items)).digest("hex")}"`;
    const headers = { "Cache-Control": "no-store", ETag: etag };
    if (request.headers.get("if-none-match") === etag) return new NextResponse(null, { status: 304, headers });
    return NextResponse.json({ ok: true, items }, { headers });
  }
}

export const GET = withApiErrorLog(__GET_handler);
