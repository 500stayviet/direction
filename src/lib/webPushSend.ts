import { createHash } from "node:crypto";
import webpush from "web-push";
import type { ShareDisplay } from "./resharePush";
import {
  deepLinkForMatchPair,
  deepLinkForShareAlert,
  formatMatchAlertBody,
  formatMatchAlertTitle,
  formatShareAlertBody,
  formatShareAlertTitle,
} from "@/lib/alertMessaging";
import { normalizeNotificationPath } from "@/lib/notificationNavigation";
import type { Customer, ListedProperty } from "@/lib/types";

import { pushEventInput, pushIdentity, type PushKind } from "@/lib/pushEventIdentity";

export const PUSH_TTL_SECONDS = {
  match: 3600, newMatch: 3600, customers: 14400, properties: 14400, navi: 1800,
  chat: 300, external: 3600,
} as const;

export type CheckedPush = { eventKey: string; expiresAt: number };
function metadata(uid: string | undefined, kind: PushKind, checked?: CheckedPush) {
  if (!uid || !checked) return {};
  const hash = createHash("sha256").update(pushEventInput(uid, kind, checked.eventKey)).digest("hex");
  return pushIdentity(pushAccountKey(uid), kind, hash);
}

export type PushSubscriptionRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

let configured = false;

/** 알림의 계정 귀속 키 — userId 의 SHA-256 앞 16자(클라이언트 pushAccountKey 와 같은 값). 원본 ID·상대 정보는 싣지 않는다. */
export function pushAccountKey(userId: string): string {
  return createHash("sha256").update(userId).digest("hex").slice(0, 16);
}

/** 푸시에는 같은 서비스의 안전한 상대 경로만 싣는다(origin 은 클라이언트가 자기 것으로 해석). */
function pushPath(path: string): string {
  return normalizeNotificationPath(path) ?? "/";
}

export function isWebPushConfigured(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  return Boolean(publicKey && privateKey && subject);
}

function ensureWebPushConfigured(): boolean {
  if (configured) return true;
  if (!isWebPushConfigured()) return false;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT!.trim(),
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim(),
    process.env.VAPID_PRIVATE_KEY!.trim()
  );
  configured = true;
  return true;
}

export async function sendMatchWebPush(input: {
  subscription: PushSubscriptionRow;
  kind: "match" | "newMatch";
  customer: Customer;
  property: ListedProperty;
  customerId: string;
  propertyId: string;
  side?: "customer" | "property";
  /** 수신 계정 — 알림에 해시 키로만 귀속한다 */
  userId?: string;
  /** 호환용 — 더 이상 링크에 쓰지 않는다 */
  origin?: string;
  checked?: CheckedPush;
}): Promise<boolean> {
  if (!ensureWebPushConfigured()) return false;

  const path = deepLinkForMatchPair(
    input.customerId,
    input.propertyId,
    input.side ?? "customer"
  );
  const payload = JSON.stringify({
    title: formatMatchAlertTitle(input.kind),
    body: formatMatchAlertBody(input.customer, input.property, {
      kind: input.kind,
      side: input.side,
    }),
    url: pushPath(path),
    tag: `${input.kind}:${input.customerId}::${input.propertyId}`,
    ...(input.userId ? { account: pushAccountKey(input.userId) } : {}),
    ...metadata(input.userId, input.kind, input.checked),
  });

  const ttl = input.checked ? Math.floor((input.checked.expiresAt - Date.now()) / 1000) : undefined;
  if (ttl !== undefined && ttl <= 0) return false;
  try {
    await webpush.sendNotification(
      {
        endpoint: input.subscription.endpoint,
        keys: {
          p256dh: input.subscription.p256dh,
          auth: input.subscription.auth,
        },
      },
      payload,
      ttl === undefined ? undefined : { TTL: ttl }
    );
    return true;
  } catch (err: unknown) {
    const status = (err as { statusCode?: number })?.statusCode;
    if (status === 404 || status === 410) throw new SubscriptionExpired();
    throw err;
  }
}

export async function sendShareWebPush(input: {
  subscription: PushSubscriptionRow;
  display?: ShareDisplay;
  tab: "customers" | "properties" | "navi";
  entityId: string;
  label: string;
  /** 수신 계정 — 알림에 해시 키로만 귀속한다 */
  userId?: string;
  /** 호환용 — 더 이상 링크에 쓰지 않는다 */
  origin?: string;
  checked?: CheckedPush;
}): Promise<boolean> {
  if (!ensureWebPushConfigured()) {
    if (input.display) throw Error("Web Push not configured");
    return false;
  }

  const path = deepLinkForShareAlert(input.tab, input.entityId);
  const payload = JSON.stringify({
    // 이름·주소(label)는 잠금화면에 싣지 않는다 — 유형 문구만(8-21-6)
    title: formatShareAlertTitle(input.tab),
    body: formatShareAlertBody(input.tab),
    url: pushPath(path),
    ...metadata(input.userId, "share", input.checked),
    ...(input.display
      ? { tag: input.display.tag, shareGeneration: input.display.generation, replace: input.display.replace }
      : input.checked ? {} : { tag: `share:${input.tab}:${input.entityId}` }),
    ...(input.userId ? { account: pushAccountKey(input.userId) } : {}),
  });

  const ttl = input.checked ? Math.floor((input.checked.expiresAt - Date.now()) / 1000) : undefined;
  if (ttl !== undefined && ttl <= 0) return false;
  try {
    await webpush.sendNotification(
      {
        endpoint: input.subscription.endpoint,
        keys: {
          p256dh: input.subscription.p256dh,
          auth: input.subscription.auth,
        },
      },
      payload,
      ttl === undefined ? undefined : { TTL: ttl }
    );
    return true;
  } catch (err: unknown) {
    const status = (err as { statusCode?: number })?.statusCode;
    if (status === 404 || status === 410) throw new SubscriptionExpired();
    throw err;
  }
}

export class SubscriptionExpired extends Error {}

export function resolveOrigin(request: Request): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") || "https";
  if (host) return `${proto}://${host}`;
  return "https://localhost:3000";
}
