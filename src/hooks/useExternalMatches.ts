"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { getAuthEpoch, peekCurrentUser, subscribeAuthChange } from "@/lib/auth";
import { useNetworkMatches } from "@/hooks/useNetworkMatches";
import { useExternalUnseenFor } from "@/hooks/useExternalMatchAlerts";
import {
  clearExternalDetailObserved,
  markExternalPairSeenNow,
  setExternalDetailObserved,
} from "@/lib/externalMatchAlerts";
import { useMatchExcludes, useMatchSeen } from "@/hooks/useMatchPrefs";
import { isFilterActive, type MatchAmountFilter } from "@/lib/matchAmountFilter";
import {
  networkDetailKey,
  networkPairArgs,
  networkPairKey,
  splitExcluded,
  splitFreshKeepOrder,
  type NetworkBaseKind,
  type NetworkMatchItem,
} from "@/lib/networkMatchClient";

/**
 * 상세 화면의 외부 협력업체 매칭 — 조회·신규 표시·제외를 외부 공개 ID 기준으로 묶는다.
 * 저장은 기존 계정별 신규 기록·제외 저장소를 쓰되 키는 외부 전용이다.
 * - 첫 성공 조회가 기준 기록이며, 같은 조건의 실제 신규만 상단 그룹으로 올린다.
 * - 조회 오류에서는 기준 기록을 바꾸지 않고, 금액 조건이 바뀌면 새 기준으로 삼는다.
 * - 제외를 되돌려도 신규로 표시하지 않는다(제외된 ID는 신규에서 제외해 기록).
 */
export function useExternalMatches<T extends NetworkMatchItem>(
  kind: NetworkBaseKind,
  baseId: string,
  filter: MatchAmountFilter | null,
  enabled: boolean,
  userId: string | null | undefined,
  temporaryRange = false
) {
  const net = useNetworkMatches<T>(kind, baseId, filter, enabled, userId, true);
  const { excluded, exclude } = useMatchExcludes();
  const { entry, reconcile, markSeen } = useMatchSeen(networkDetailKey(kind, baseId));
  const epoch = useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  const unseen = useExternalUnseenFor(kind, baseId, net.sig);

  const parts = useMemo(
    () =>
      splitExcluded(net.matches ?? [], (id) => excluded.has(networkPairKey(kind, baseId, id))),
    [net.matches, excluded, kind, baseId]
  );
  const eligibleKey = [...parts.eligibleIds].sort().join(",");
  const excludedKey = [...parts.excludedIds].sort().join(",");

  useEffect(() => {
    if (!enabled || temporaryRange || net.status !== "ready" || !net.matches) return;
    reconcile(
      net.sig,
      eligibleKey ? eligibleKey.split(",") : [],
      excludedKey ? excludedKey.split(",") : []
    );
  }, [enabled, temporaryRange, net.status, net.matches, net.sig, eligibleKey, excludedKey, reconcile]);

  // 상세에서 정상 조회로 확인된 신규 ID — 리스트가 전역 알림 도착 전에도 같은 기준으로 세도록 공유한다
  const detailFreshKey = useMemo(() => {
    if (!entry || entry.sig !== net.sig) return "";
    const visible = new Set(parts.visible.map((i) => i.publicId));
    return entry.unseen.filter((id) => visible.has(id)).sort().join(",");
  }, [entry, net.sig, parts.visible]);

  useEffect(() => {
    if (!enabled || net.status === "gone" || net.status === "auth" || net.status === "idle") {
      clearExternalDetailObserved(userId, kind, baseId);
    } else if (!temporaryRange && net.status === "ready") {
      setExternalDetailObserved(userId, kind, baseId, net.sig, detailFreshKey ? detailFreshKey.split(",") : [], epoch);
    } // 로딩·갱신·오류는 기존 관측을 유지한다(0으로 만들지 않음)
  }, [enabled, temporaryRange, net.status, net.sig, detailFreshKey, userId, kind, baseId, epoch]);

  const view = useMemo(() => {
    const split = splitFreshKeepOrder(parts.visible, new Set(unseen));
    return { fresh: split.fresh, items: split.rest };
  }, [parts.visible, unseen]);

  /** 카드를 열면 신규 기록과 앱 내부 외부 알림을 함께 확인 처리한다. */
  const markSeenAndAlert = useCallback(
    (publicId: string) => {
      if (!userId || peekCurrentUser()?.id !== userId || epoch !== getAuthEpoch()) return;
      markSeen(publicId);
      markExternalPairSeenNow(userId, kind, baseId, publicId, isFilterActive(filter));
    },
    [markSeen, userId, epoch, kind, baseId, filter]
  );

  /** 제외 확정 — 저장 후 실행 취소에 쓸 쌍을 돌려준다. */
  const excludeItem = useCallback(
    (publicId: string) => {
      const args = networkPairArgs(kind, baseId, publicId);
      markSeenAndAlert(publicId);
      if (userId && peekCurrentUser()?.id === userId && epoch === getAuthEpoch()) exclude(args.customerId, args.propertyId);
      return args;
    },
    [kind, baseId, userId, epoch, markSeenAndAlert, exclude]
  );

  return {
    status: net.status,
    verify: net.verify,
    sessionKey: net.sessionKey,
    fresh: view.fresh as NetworkMatchItem[],
    items: view.items as NetworkMatchItem[],
    markSeen: markSeenAndAlert,
    excludeItem,
  };
}
