"use client";

import { browserIdentity } from "@/lib/pushEventIdentity";
import { pushAccountKey } from "@/lib/notificationBadgeSync";
import { hasRegisteredPush } from "@/lib/pushClient";
import { getActiveAckSync } from "@/components/AlertAcknowledgementSync";
import { isAlertD1ActiveInBrowser, pairEventKey } from "@/lib/alertAcknowledgements";
import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  collectUnseenMatchPairKeys,
} from "@/lib/alertCounts";
import {
  deepLinkForMatchPair,
} from "@/lib/alertMessaging";
import {
  peekCustomers,
  peekProperties,
  subscribeEntityCache,
} from "@/lib/entityCache";
import {
  getTeamAlertsOwner,
  getTeamAlertsSnapshot,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";
import {
  getAuthEpoch,
  peekCurrentUser,
  subscribeAuthChange,
} from "@/lib/auth";
import {
  resolveEntitiesForPair,
  showMatchWebNotification,
} from "@/lib/webNotifications";
import type { Customer, ListedProperty } from "@/lib/types";

function useAlertSnap() {
  return useSyncExternalStore(
    subscribeTeamAlerts,
    getTeamAlertsSnapshot,
    getTeamAlertsSnapshot
  );
}

function useAuthUserId(): string | null {
  const epoch = useSyncExternalStore(
    subscribeAuthChange,
    getAuthEpoch,
    () => 0
  );
  return peekCurrentUser()?.id ?? null;
}

function useEntityLists(): {
  customers: Customer[] | null;
  properties: ListedProperty[] | null;
} {
  const customers = useSyncExternalStore(
    subscribeEntityCache,
    peekCustomers,
    () => null
  );
  const properties = useSyncExternalStore(
    subscribeEntityCache,
    peekProperties,
    () => null
  );
  return { customers, properties };
}

async function showUnlessSubscribed(input: Parameters<typeof showMatchWebNotification>[0]) {
  const epoch = getAuthEpoch();
  if (isAlertD1ActiveInBrowser()) {
    if (await hasRegisteredPush(input.userId)) return;
    if (epoch !== getAuthEpoch() || peekCurrentUser()?.id !== input.userId) return;
    const key = pairEventKey(input.customer.id, input.property.id);
    const account = await pushAccountKey(input.userId);
    const identity = account
      ? await browserIdentity(input.userId, account, input.kind, key).catch(() => undefined)
      : undefined;
    if (epoch !== getAuthEpoch() || peekCurrentUser()?.id !== input.userId) return;
    const sync = getActiveAckSync(input.userId);
    if (sync?.isAcknowledged(input.kind, key)) return;
    showMatchWebNotification({ ...input, osTag: identity?.tag });
    return;
  }
  showMatchWebNotification(input);
}

/** 탭이 열려 있을 때 새 매칭 — Notification API (markMatchSeen 호출 없음) */
export function WebNotificationSync() {
  const snap = useAlertSnap();
  const userId = useAuthUserId();
  const { customers, properties } = useEntityLists();
  const prevRef = useRef<{ own: Set<string>; partner: Set<string> } | null>(
    null
  );

  const ownerRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) {
      prevRef.current = null;
      ownerRef.current = null;
      return;
    }
    // 현재 계정의 팀 상태일 때만 사용 — 계정 전환 직후 이전 계정 상태로 알림을 만들지 않고, 전환 시 기준을 초기화한다
    if (getTeamAlertsOwner() !== userId) {
      prevRef.current = null;
      return;
    }
    if (ownerRef.current !== userId) {
      ownerRef.current = userId;
      prevRef.current = null;
    }
    if (customers === null || properties === null) return;

    const current = collectUnseenMatchPairKeys(snap);
    const prev = prevRef.current;

    if (prev) {
      for (const pairKey of current.own) {
        if (prev.own.has(pairKey)) continue;
        const entities = resolveEntitiesForPair(pairKey, customers, properties);
        if (!entities) continue;
        void showUnlessSubscribed({
          userId,
          kind: "match",
          pairKey,
          customer: entities.customer,
          property: entities.property,
          url: deepLinkForMatchPair(
            entities.customer.id,
            entities.property.id,
            "customer"
          ),
        });
      }
      for (const pairKey of current.partner) {
        if (prev.partner.has(pairKey)) continue;
        const entities = resolveEntitiesForPair(pairKey, customers, properties);
        if (!entities) continue;
        const onCustomerSide = snap.unseenNewMatchCustomer.includes(pairKey);
        const side: "customer" | "property" = onCustomerSide
          ? "customer"
          : "property";
        void showUnlessSubscribed({
          userId,
          kind: "newMatch",
          pairKey,
          customer: entities.customer,
          property: entities.property,
          side,
          url: deepLinkForMatchPair(
            entities.customer.id,
            entities.property.id,
            side
          ),
        });
      }
    }

    prevRef.current = {
      own: new Set(current.own),
      partner: new Set(current.partner),
    };
  }, [snap, userId, customers, properties]);

  return null;
}
