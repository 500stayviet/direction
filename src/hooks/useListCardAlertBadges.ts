"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useMatchExcludes } from "@/hooks/useMatchPrefs";
import { useExternalUnseenFor } from "@/hooks/useExternalMatchAlerts";
import { matchFilterKey } from "@/lib/matchAmountFilter";
import { filterSignature } from "@/lib/matchNewMatch";
import {
  getInternalObservedVersion,
  getListCardAlertBadges,
  getTeamAlertsOwner,
  getTeamAlertsSnapshot,
  matchPairKey,
  selectInternalUnseenIds,
  subscribeTeamAlerts,
  type AlertTab,
  type ShareEntity,
  type ListCardBadge,
} from "@/lib/teamAlerts";
import { readMatchFiltersFor, subscribeMatchFilters } from "@/lib/userUiPrefs";

/** 한 기준 기록의 내부(내 매칭·공유 매칭) 미확인 상대 ID — 리스트와 상세가 같은 선택기를 쓴다 */
export function useInternalUnseenIds(
  tab: "customers" | "properties",
  baseId: string,
  activeSignature?: string
): string[] {
  const snap = useSyncExternalStore(subscribeTeamAlerts, getTeamAlertsSnapshot, getTeamAlertsSnapshot);
  const version = useSyncExternalStore(subscribeTeamAlerts, getInternalObservedVersion, getInternalObservedVersion);
  const uid = useAuthUserId();
  const { excluded } = useMatchExcludes();
  const kind = tab === "customers" ? "customer" : "property";
  const savedFilter = useSyncExternalStore(
    subscribeMatchFilters,
    () => readMatchFiltersFor(uid)[matchFilterKey(kind, baseId)]?.filter ?? null,
    () => null
  );
  const signature = activeSignature ?? filterSignature(savedFilter);
  return useMemo(() => {
    void snap;
    void version;
    if (!uid || getTeamAlertsOwner() !== uid) return [];
    return selectInternalUnseenIds(tab, baseId, signature).filter((other) =>
      !excluded.has(kind === "customer" ? matchPairKey(baseId, other) : matchPairKey(other, baseId))
    );
  }, [snap, version, uid, tab, baseId, signature, excluded, kind]);
}

export function useListCardAlertBadges(input: {
  tab: AlertTab;
  entity?: ShareEntity;
  id: string;
  deadlineLabel?: string | null;
  deadlineAt?: number;
}): ListCardBadge[] {
  const snap = useSyncExternalStore(
    subscribeTeamAlerts,
    getTeamAlertsSnapshot,
    getTeamAlertsSnapshot
  );
  const { tab, id, deadlineLabel, deadlineAt, entity } = input;
  const userId = useAuthUserId();
  const matchTab = tab === "customers" || tab === "properties" ? tab : "customers";
  // 내 매칭·공유 매칭(내부)과 협업(외부) 미확인을 같은 기준으로 합산한다 — 상세와 같은 선택기
  const internalIds = useInternalUnseenIds(matchTab, id);
  const externalIds = useExternalUnseenFor(tab === "properties" ? "property" : "customer", id);
  const combined = tab === "navi" || !userId ? 0 : internalIds.length + externalIds.length;
  return useMemo(() => {
    void snap;
    const all = getListCardAlertBadges({ tab, id, deadlineLabel, deadlineAt, entity });
    if (tab === "navi" || !userId) return all;
    const rest = all.filter((b) => b.kind !== "match" && b.kind !== "newMatch");
    if (combined <= 0) return rest;
    const earliest = all
      .filter((b) => b.kind === "match" || b.kind === "newMatch")
      .reduce((min, b) => Math.min(min, b.at), Number.MAX_SAFE_INTEGER - 1);
    const merged: ListCardBadge = { kind: "newMatch", label: `새 매칭 ${combined}건`, at: earliest };
    return [...rest, merged].sort((a, b) => a.at - b.at || a.kind.localeCompare(b.kind));
  }, [snap, tab, id, deadlineLabel, deadlineAt, userId, combined, entity]);
}
