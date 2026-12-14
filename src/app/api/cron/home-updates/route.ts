import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withApiErrorLog } from "@/lib/appErrorLog";
import { runHomeUpdatesIngest } from "@/lib/homeUpdatesIngest";
import { createFeedStore } from "@/lib/serverHomeUpdates";

export const maxDuration = 60;

/** 기존 cron 과 같은 방식 — Authorization: Bearer CRON_SECRET */
function authorizeCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${secret}`;
}

/**
 * 홈 소식 수집 — 기본 OFF(HOME_UPDATES_INGEST_ENABLED=true 일 때만).
 * LAW_API_OC(법제처 공동활용 인증값)가 없으면 법령 수집만 건너뛴다. 응답에는 상태와 건수만 담는다.
 */
async function __GET_handler(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (process.env.HOME_UPDATES_INGEST_ENABLED !== "true") {
    return NextResponse.json({ ok: true, skipped: true, disabled: true });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ ok: false, message: "Admin client unavailable" }, { status: 503 });
  }

  const result = await runHomeUpdatesIngest({
    store: createFeedStore(admin),
    lawOc: process.env.LAW_API_OC?.trim(),
  });
  const ok =
    result.news.status === "ok" ||
    result.legal.status === "ok" ||
    result.legal.status === "partial";
  console.info(
    `[home-updates] news=${result.news.status}:${result.news.inserted} legal=${result.legal.status}:${result.legal.inserted} failed=${result.legal.failed} reasons=${JSON.stringify(result.legal.reasons ?? {})}`
  );
  return NextResponse.json({ ok, ...result }, { status: ok ? 200 : 502 });
}

export const GET = withApiErrorLog(__GET_handler);
