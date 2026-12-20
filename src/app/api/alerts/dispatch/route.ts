import { productionRecipients, alertAuth, trialLogOptions } from "@/lib/serverAlertPreview";
import { PRODUCTION_ALERT_TRIAL } from "@/lib/alertPreviewClient";
import { NextResponse } from "next/server";
import { withApiErrorLog } from "@/lib/appErrorLog";
import {
  dispatchImmediateEntityAlerts,
  isWebPushConfigured,
} from "@/lib/serverAlertDispatch";
import { resolveAlertDispatchTarget } from "@/lib/serverWorkspaceEntities";
import { resolveOrigin } from "@/lib/webPushSend";

/** 요청 본문은 대상 지정(entityKind·entityId)에만 쓴다 — 워크스페이스·공유 상태·이름은 서버가 저장된 행에서 읽는다. */
type DispatchBody = {
  entityKind?: "customer" | "property" | "schedule";
  entityId?: string;
};

async function __POST_handler(request: Request) {
  const auth = await alertAuth(request, "dispatch");
  if (auth instanceof Response) return auth;
  if (!auth) {
    return NextResponse.json(
      { ok: false, message: "로그인이 필요합니다." },
      { status: 401 }
    );
  }

  if (!isWebPushConfigured()) {
    return NextResponse.json({ ok: true, skipped: true, message: "VAPID not configured" });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "요청 형식이 올바르지 않습니다." },
      { status: 400 }
    );
  }
  // 객체가 아니거나 필드 형식이 틀리면 500 이 아니라 400 으로 거절한다
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json(
      { ok: false, message: "요청 형식이 올바르지 않습니다." },
      { status: 400 }
    );
  }
  const body = raw as DispatchBody;
  const entityId = typeof body.entityId === "string" ? body.entityId.trim() : "";
  const entityKind = body.entityKind;
  if (
    !entityId ||
    entityId.length > 128 ||
    (entityKind !== "customer" && entityKind !== "property" && entityKind !== "schedule")
  ) {
    return NextResponse.json(
      { ok: false, message: "entityKind·entityId가 필요합니다." },
      { status: 400 }
    );
  }

  // 서버가 저장된 엔티티·요청자 접근 권한·팀 소속·공유 상태를 확인한다. 확인되지 않으면 아무것도 보내지 않는다.
  const target = await resolveAlertDispatchTarget(
    auth.admin,
    auth.user.id,
    entityKind,
    entityId
  );
  if (!target) {
    return NextResponse.json({ ok: true, skipped: true, message: "대상을 확인할 수 없어 발송하지 않았습니다." });
  }

  const origin = resolveOrigin(request);
  const stats = await dispatchImmediateEntityAlerts(auth.admin, {
    actorUserId: auth.user.id,
    workspaceId: target.workspaceId,
    entityKind,
    entityId: target.entityId,
    label: target.label,
    workspaceShared: target.workspaceShared,
    ownerUserIds: target.ownerUserIds,
    generation: target.generation,
    ownerId: target.ownerId,
    expiresAt: target.expiresAt,
    sync: auth.sync,
    productionPilot: PRODUCTION_ALERT_TRIAL ? productionRecipients : undefined,
    allowedRecipients: auth.scope,
    origin,
  });

  return NextResponse.json({ ok: true, ...stats });
}

export const POST = withApiErrorLog(__POST_handler, trialLogOptions);
