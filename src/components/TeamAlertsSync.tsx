"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  getAuthEpoch,
  peekCurrentUser,
  subscribeAuthChange,
} from "@/lib/auth";
import { isTeamPropertyForMyCustomer } from "@/lib/matchDisplay";
import { parseMatchPairKey } from "@/lib/alertMessaging";
import { useMatchPoolEntities } from "@/hooks/useMatchPool";
import { useExternalBadgeCounts, useExternalMatchAlerts } from "@/hooks/useExternalMatchAlerts";
import { canSyncMatchAlerts, canSyncShareAlerts } from "@/lib/alertSyncGate";
import { getInternalAckSync, isInternalD1Active } from "@/lib/matchDeviceSync";
import { isForeignTeamItem } from "@/lib/teamActionGuard";
import {
  buildMatchAlertSideMaps,
  computeMatchPairKeys,
  indexCustomers,
  indexProperties,
} from "@/lib/matchPools";
import {
  isEntityServerVerified,
  peekCustomers,
  peekProperties,
  peekSchedules,
  subscribeEntityCache,
} from "@/lib/entityCache";
import {
  ensureTeamAlertsUser,
  getAlertBadgeCounts,
  getTeamAlertsSnapshot,
  subscribeTeamAlerts,
  syncMatchPairs,
  syncShareIds,
} from "@/lib/teamAlerts";
import type { Customer, ListedProperty, Schedule } from "@/lib/types";

function useTeamAlertsState() {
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
  return useMemo(() => {
    void epoch;
    return peekCurrentUser()?.id ?? null;
  }, [epoch]);
}

function useCachedCustomers() {
  return useSyncExternalStore(
    subscribeEntityCache,
    peekCustomers,
    () => null as Customer[] | null
  );
}

function useCachedProperties() {
  return useSyncExternalStore(
    subscribeEntityCache,
    peekProperties,
    () => null as ListedProperty[] | null
  );
}

function useCachedSchedules() {
  return useSyncExternalStore(
    subscribeEntityCache,
    peekSchedules,
    () => null as Schedule[] | null
  );
}

export function useAlertBadgeCounts() {
  const snap = useTeamAlertsState();
  const userId = useAuthUserId();
  // 외부 협업 매칭 알림은 내부 알림과 별도 상태 — 탭 배지에만 합산한다(푸시·내부 집계 함수는 그대로)
  const external = useExternalBadgeCounts(userId);
  return useMemo(() => {
    if (!userId) {
      return { customers: 0, properties: 0, navi: 0 };
    }
    void snap;
    const own = getAlertBadgeCounts();
    return {
      customers: own.customers + external.customers,
      properties: own.properties + external.properties,
      navi: own.navi,
    };
  }, [snap, userId, external]);
}

// 현재 매칭 풀에서 확인한 표시용 쌍만 전달한다. 선점·미읽음·저장 이력과 독립적이다.
let labels: { userId: string; pairs: ReadonlySet<string> } | null = null;
const labelListeners = new Set<() => void>();
function subscribeLabels(listener: () => void) {
  labelListeners.add(listener);
  return () => { labelListeners.delete(listener); };
}
export function useTeamPropertyPairs(userId: string) {
  return useSyncExternalStore(subscribeLabels,
    () => labels?.userId === userId ? labels.pairs : undefined, () => undefined);
}

function publishLabels(next: typeof labels) {
  if (next && labels?.userId === next.userId && next.pairs.size === labels.pairs.size &&
      [...next.pairs].every(key => labels?.pairs.has(key))) return;
  labels = next;
  labelListeners.forEach(listener => listener());
}

/**
 * 로그인 후 공유·매칭 알람 동기화.
 * - 매칭 알림은 인증된 매칭 풀만 기준으로 한다 — 리스트·일정 캐시 준비나 상세 진입과 무관하다.
 * - 풀은 이벤트와 함께, 화면이 활성인 동안 제한된 주기(30초)·재포커스 때 다시 읽는다.
 * - 풀 조회 실패(null)와 빈 목록([])을 구분한다. 실패하면 기존 알림 기록을 건드리지 않는다.
 */
export function TeamAlertsSync() {
  const userId = useAuthUserId();
  const customers = useCachedCustomers();
  const properties = useCachedProperties();
  const schedules = useCachedSchedules();
  const matchPool = useMatchPoolEntities(userId, { poll: true });
  // 외부 협업 매칭 알림 — 내부 siteKeys 동기화와 별도로 읽고 저장한다
  useExternalMatchAlerts(userId);

  useEffect(() => {
    ensureTeamAlertsUser(userId);
    return () => publishLabels(null);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    // 캐시 미로드(null)일 때 []로 동기화하면 known/unseen이 비었다가
    // 다시 채워지며 꺼둔 알람이 신규처럼 부활함
    if (!canSyncShareAlerts(userId, { customers, properties, schedules })) return;
    if (isInternalD1Active(userId)) {
      // D3에서 캐시 변경은 재조회 신호만 보낸다. 세 목록·소속·숨김·세대는 서버 전체 성공본으로 함께 검증한다.
      const timer = window.setTimeout(() => { void getInternalAckSync(userId)?.resync(); }, 100);
      return () => window.clearTimeout(timer);
    }
    // 부재 항목 정리는 현재 계정의 서버 전체 조회 성공본(TTL 안, 로컬 수정·부분 목록 아님)일 때만 — 아니면 신규 감지만
    const done = (b: "customers" | "properties" | "schedules") => ({
      complete: isEntityServerVerified(b, userId),
    });
    // 소유자·서버 공유 세대를 함께 넘긴다 — 새 배너 식별과 서버 선점 요청에 쓰인다(승인은 서버가 한다)
    syncShareIds(
      "customers",
      customers!
        .filter((c) => isForeignTeamItem(c.createdBy, userId))
        .map((c) => ({ id: c.id, ownerId: c.ownerUserId, generation: c.workspaceShareGeneration })),
      done("customers")
    );
    syncShareIds(
      "properties",
      properties!
        .filter((p) => isForeignTeamItem(p.createdBy, userId))
        .map((p) => ({ id: p.id, ownerId: p.ownerUserId, generation: p.workspaceShareGeneration })),
      done("properties")
    );
    syncShareIds(
      "navi",
      schedules!
        .filter((s) => isForeignTeamItem(s.createdBy, userId))
        .map((s) => ({ id: s.id, ownerId: s.ownerUserId, generation: s.workspaceShareGeneration })),
      done("schedules")
    );
  }, [userId, customers, properties, schedules]);

  useEffect(() => {
    const poolCustomers = matchPool.customers;
    const poolProperties = matchPool.properties;
    if (!userId || poolCustomers === null || poolProperties === null) return;
    if (!canSyncMatchAlerts(userId, { customers: poolCustomers, properties: poolProperties })) return;

    const runMatch = () => {
      const { ownKeys, siteKeys } = computeMatchPairKeys({
        customers: poolCustomers,
        properties: poolProperties,
        userId,
      });
      const customersById = indexCustomers(poolCustomers);
      const propertiesById = indexProperties(poolProperties);
      const pairs = new Set(ownKeys.filter(key => {
        const pair = parseMatchPairKey(key);
        return pair && isTeamPropertyForMyCustomer(
          customersById.get(pair.customerId), propertiesById.get(pair.propertyId), userId
        );
      }));
      publishLabels({ userId, pairs });
      const sideMaps = buildMatchAlertSideMaps({
        userId,
        ownKeys,
        siteKeys,
        customersById,
        propertiesById,
      });
      // 내가 숨긴 항목 때문에만 빠진 쌍은 알림 기록을 보존한다(숨김을 풀어도 다시 알리지 않음)
      let preserved: { own: Set<string>; partner: Set<string> } | undefined;
      const rawCustomers = matchPool.rawCustomers;
      const rawProperties = matchPool.rawProperties;
      if (
        rawCustomers &&
        rawProperties &&
        (rawCustomers !== poolCustomers || rawProperties !== poolProperties)
      ) {
        const raw = computeMatchPairKeys({
          customers: rawCustomers,
          properties: rawProperties,
          userId,
        });
        const visibleOwn = new Set(ownKeys);
        const visiblePartner = new Set(siteKeys);
        preserved = {
          own: new Set(raw.ownKeys.filter((k) => !visibleOwn.has(k))),
          partner: new Set(raw.siteKeys.filter((k) => !visiblePartner.has(k))),
        };
      }
      syncMatchPairs(ownKeys, siteKeys, sideMaps, preserved);
    };

    // N×M 매칭은 첫 페인트 이후. 뱃지는 idle 또는 0.8초 안에 맞춰진다.
    if (typeof requestIdleCallback === "function") {
      const idleId = requestIdleCallback(runMatch, { timeout: 800 });
      return () => cancelIdleCallback(idleId);
    }
    const timer = window.setTimeout(runMatch, 0);
    return () => window.clearTimeout(timer);
  }, [userId, matchPool.customers, matchPool.properties, matchPool.rawCustomers, matchPool.rawProperties]);

  return null;
}
