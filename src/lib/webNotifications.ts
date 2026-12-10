"use client";

import { requestInAppNavigation } from "@/lib/notificationNavigation";
import {
  channelKeyForPair,
  loadNotifiedPairKeys,
  rememberNotifiedPairKey,
} from "@/lib/notifiedPairsLocal";
import {
  formatMatchAlertBody,
  formatMatchAlertTitle,
  markDemoAlertText,
  parseMatchPairKey,
  type MatchAlertKind,
} from "@/lib/alertMessaging";
import type { Customer, ListedProperty } from "@/lib/types";

const PROMPT_KEY = "realty_web_notif_prompt_v1";

function localDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function promptStorageKey(userId: string): string {
  return `${PROMPT_KEY}:${userId}`;
}

export function getWebNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

/** 권한이 기본이고, 「나중에」를 누른 당일이 아니면 다시 띄움 */
export function shouldShowWebNotificationPrompt(userId: string | null): boolean {
  if (!userId || typeof window === "undefined") return false;
  if (!("Notification" in window)) return false;
  if (Notification.permission !== "default") return false;
  try {
    const raw = localStorage.getItem(promptStorageKey(userId));
    if (!raw) return true;
    if (raw === "1") return true;
    return raw !== localDateKey();
  } catch {
    return true;
  }
}

/** 「나중에」— 오늘 하루 숨기고 다음날 다시 묻기 */
export function markWebNotificationPromptSeen(userId: string): void {
  try {
    localStorage.setItem(promptStorageKey(userId), localDateKey());
  } catch {
    /* ignore */
  }
}

export async function requestWebNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!("Notification" in window)) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** 이 페이지가 띄운 Notification 객체 — 메모리 전용(계정별로 구분), 앱이 확인 완료한 것만 닫기 위해 보관한다 */
const pageNotifications = new Map<string, { n: Notification; userId: string; shownAt: number }>();

export function listPageNotifications(): { tag: string; userId: string; timestamp: number; close: () => void }[] {
  return [...pageNotifications.entries()].map(([tag, v]) => ({
    tag,
    userId: v.userId,
    timestamp: v.shownAt,
    close: () => {
      try {
        v.n.close();
      } finally {
        // 그 사이 같은 태그로 교체된 새 알림 객체는 지우지 않는다
        if (pageNotifications.get(tag)?.n === v.n) pageNotifications.delete(tag);
      }
    },
  }));
}

/** 로그아웃·계정 전환 — 이전 계정의 페이지 알림 객체 참조를 버린다(OS 알림은 건드리지 않음) */
export function forgetPageNotificationsExcept(userId: string | null): void {
  for (const [tag, v] of pageNotifications) if (v.userId !== userId) pageNotifications.delete(tag);
}

export function showMatchWebNotification(input: {
  userId: string;
  kind: MatchAlertKind;
  pairKey: string;
  customer: Customer;
  property: ListedProperty;
  url: string;
  side?: "customer" | "property";
}): boolean {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  const ck = channelKeyForPair(input.kind, input.pairKey, "web");
  const seen = loadNotifiedPairKeys(input.userId);
  if (seen.has(ck)) return false;

  try {
    // 체험(demo_) 데이터로 만들어진 매칭은 실제 알림과 구분되게 표시한다(발송 정책·태그·링크는 그대로)
    const isDemo = input.pairKey.includes("demo_");
    const n = new Notification(markDemoAlertText(formatMatchAlertTitle(input.kind), isDemo), {
      body: markDemoAlertText(
        formatMatchAlertBody(input.customer, input.property, {
          kind: input.kind,
          side: input.side,
        }),
        isDemo
      ),
      icon: "/icon-192.png?v=20260823d",
      badge: "/notification-badge-96.png?v=20260823f", // 미지원 환경은 무시되어 기본 아이콘 사용
      tag: ck,
      data: { url: input.url },
    });
    pageNotifications.set(ck, { n, userId: input.userId, shownAt: Date.now() });
    n.onclose = () => {
      if (pageNotifications.get(ck)?.n === n) pageNotifications.delete(ck);
    };
    n.onclick = () => {
      window.focus();
      // 유효한 같은 서비스 경로일 때만 앱 안에서 이동(전체 새로고침·임의 주소 이동 없음)
      requestInAppNavigation(input.url);
    };
    rememberNotifiedPairKey(input.userId, ck);
    return true;
  } catch {
    return false;
  }
}

export function resolveEntitiesForPair(
  pairKey: string,
  customers: Customer[],
  properties: ListedProperty[]
): { customer: Customer; property: ListedProperty } | null {
  const parsed = parseMatchPairKey(pairKey);
  if (!parsed) return null;
  const customer = customers.find((c) => c.id === parsed.customerId);
  const property = properties.find((p) => p.id === parsed.propertyId);
  if (!customer || !property) return null;
  return { customer, property };
}
