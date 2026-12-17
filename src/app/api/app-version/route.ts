import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** 공개 조회. 로그인·DB·쿠키를 읽거나 쓰지 않고 빌드 시 고정된 버전 표식만 돌려준다. */
async function __GET_handler() {
  const buildId = process.env.NEXT_PUBLIC_APP_BUILD_ID;
  if (!buildId) {
    return NextResponse.json(
      { ok: false, message: "버전 정보를 확인할 수 없습니다." },
      { status: 503, headers: NO_STORE }
    );
  }
  return NextResponse.json({ buildId }, { headers: NO_STORE });
}

export const GET = withApiErrorLog(__GET_handler, { expectedStatuses: [503] });
