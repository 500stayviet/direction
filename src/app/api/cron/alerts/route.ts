import { isAlertD1ServerRequestAllowed } from "@/lib/alertAcknowledgements";
import { productionRecipients, alertScope, alertDenied, trialLogOptions } from "@/lib/serverAlertPreview";
import { completeRows } from "@/lib/serverWorkspaceEntities";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withApiErrorLog } from "@/lib/appErrorLog";
import {
  dispatchAllAlertsForUsers,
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

  const scope = await alertScope(request);
  if (scope === false) return alertDenied();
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
  const query = () => admin.from("push_subscriptions").select("user_id", {count:"exact"});
  const subRows = await completeRows(query(), start => query().order("user_id").order("endpoint").range(start, start+499));
  const userIds = [...new Set((subRows ?? []).map((r) => r.user_id as string))];
  const recipients = scope ? userIds.filter(id => scope.has(id)) : userIds;
  const pilot = await productionRecipients(admin, recipients);
  const total = await dispatchAllAlertsForUsers(admin, recipients, origin, pilot ?? (!!scope || isAlertD1ServerRequestAllowed(request)));

  return NextResponse.json({
    ok: true,
    users: recipients.length,
    sent: total.sent,
    skipped: total.skipped,
    shareSent: total.shareSent,
    shareSkipped: total.shareSkipped,
    skippedUsers: total.skippedUsers,
  });
}

export const GET = withApiErrorLog(__GET_handler, trialLogOptions);
