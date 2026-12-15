"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useNetworkMatches } from "@/hooks/useNetworkMatches";
import { useExternalUnseenFor } from "@/hooks/useExternalMatchAlerts";
import { markExternalPairSeenNow } from "@/lib/externalMatchAlerts";
import { useMatchExcludes, useMatchSeen } from "@/hooks/useMatchPrefs";
import type { MatchAmountFilter } from "@/lib/matchAmountFilter";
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
  userId: string | null | undefined
) {
  const net = useNetworkMatches<T>(kind, baseId, filter, enabled, userId, true);
  const { excluded, exclude } = useMatchExcludes();
  const { entry, reconcile, markSeen } = useMatchSeen(networkDetailKey(kind, baseId));
  // 앱 알림(전역 스냅샷)으로 새로 생긴 쌍도 신규 그룹에 함께 표시한다
  const alertUnseen = useExternalUnseenFor(kind, baseId);

  const parts = useMemo(
    () =>
      splitExcluded(net.matches ?? [], (id) => excluded.has(networkPairKey(kind, baseId, id))),
    [net.matches, excluded, kind, baseId]
  );
  const eligibleKey = [...parts.eligibleIds].sort().join(",");
  const excludedKey = [...parts.excludedIds].sort().join(",");

  useEffect(() => {
    if (!enabled || net.status !== "ready" || !net.matches) return;
    reconcile(
      net.sig,
      eligibleKey ? eligibleKey.split(",") : [],
      excludedKey ? excludedKey.split(",") : []
    );
  }, [enabled, net.status, net.matches, net.sig, eligibleKey, excludedKey, reconcile]);

  const view = useMemo(() => {
    const unseen = new Set([...(entry && entry.sig === net.sig ? entry.unseen : []), ...alertUnseen]);
    const split = splitFreshKeepOrder(parts.visible, unseen);
    return { fresh: split.fresh, items: split.rest };
  }, [parts.visible, entry, net.sig, alertUnseen]);

  /** 카드를 열면 신규 기록과 앱 내부 외부 알림을 함께 확인 처리한다. */
  const markSeenAndAlert = useCallback(
    (publicId: string) => {
      markSeen(publicId);
      markExternalPairSeenNow(userId, kind, baseId, publicId);
    },
    [markSeen, userId, kind, baseId]
  );

  /** 제외 확정 — 저장 후 실행 취소에 쓸 쌍을 돌려준다. */
  const excludeItem = useCallback(
    (publicId: string) => {
      const args = networkPairArgs(kind, baseId, publicId);
      markSeenAndAlert(publicId);
      exclude(args.customerId, args.propertyId);
      return args;
    },
    [kind, baseId, markSeenAndAlert, exclude]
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
