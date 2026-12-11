import { MatchPoolLoadError } from "@/lib/serverWorkspaceEntities";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withApiErrorLog } from "@/lib/appErrorLog";
import {
  dispatchAllAlertsForUser,
  isWebPushConfigured,
} from "@/lib/serverAlertDispatch";
import { resolveOrigin } from "@/lib/webPushSend";

function authorizeCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${secret}`;
}

async function __GET_handler(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  if (!isWebPushConfigured()) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      message: "VAPID not configured",
    });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "Admin client unavailable",
      },
      { status: 503 }
    );
  }

  const origin = resolveOrigin(request);
  const { data: subRows, error } = await admin
    .from("push_subscriptions")
    .select("user_id");

  if (error) {
    return NextResponse.json({ ok: false, message: error.message }, { status: 500 });
  }

  const userIds = [...new Set((subRows ?? []).map((r) => r.user_id as string))];
  let totalSent = 0;
  let totalSkipped = 0;
  let totalShareSent = 0;
  let totalShareSkipped = 0;

  for (const userId of userIds) {
    let result;
    try {
      result = await dispatchAllAlertsForUser(admin, userId, origin);
    } catch (e) {
      // 매칭 풀 조회 실패 — 이 사용자는 건너뛴다(발송 이력 정리도 하지 않는다)
      if (e instanceof MatchPoolLoadError) continue;
      throw e;
    }
    totalSent += result.sent;
    totalSkipped += result.skipped;
    totalShareSent += result.shareSent;
    totalShareSkipped += result.shareSkipped;
  }

  return NextResponse.json({
    ok: true,
    users: userIds.length,
    sent: totalSent,
    skipped: totalSkipped,
    shareSent: totalShareSent,
    shareSkipped: totalShareSkipped,
  });
}

export const GET = withApiErrorLog(__GET_handler);
