import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { getPublicHomeUpdates } from "@/lib/serverHomeUpdates";

export const dynamic = "force-dynamic";

/** 공개 게시물 — 승인된 항목의 허용 필드만 담는다 */
async function __GET_handler() {
  const items = await getPublicHomeUpdates();
  return NextResponse.json(
    { ok: true, items },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } }
  );
}

export const GET = withApiErrorLog(__GET_handler);
