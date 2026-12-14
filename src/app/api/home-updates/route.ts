import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getPublicHomeUpdates } from "@/lib/serverHomeUpdates";

export const dynamic = "force-dynamic";

/** 공개 게시물 — 승인된 항목의 허용 필드만 담는다 */
async function __GET_handler() {
  const items = await getPublicHomeUpdates();
  return NextResponse.json(
    { ok: true, items },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export const GET = withApiErrorLog(__GET_handler);
