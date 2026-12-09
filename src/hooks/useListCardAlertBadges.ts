"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useExternalUnseenCount } from "@/hooks/useExternalMatchAlerts";
import {
  getListCardAlertBadges,
  getTeamAlertsSnapshot,
  subscribeTeamAlerts,
  type AlertTab,
  type ListCardBadge,
} from "@/lib/teamAlerts";

export function useListCardAlertBadges(input: {
  tab: AlertTab;
  id: string;
  deadlineLabel?: string | null;
  deadlineAt?: number;
}): ListCardBadge[] {
  const snap = useSyncExternalStore(
    subscribeTeamAlerts,
    getTeamAlertsSnapshot,
    getTeamAlertsSnapshot
  );
  const { tab, id, deadlineLabel, deadlineAt } = input;
  const userId = useAuthUserId();
  // 외부 협업 신규 매칭 — 내부 알림과 별도 상태이며 고객·매물 카드에만 붙는다
  const externalCount = useExternalUnseenCount(tab === "properties" ? "property" : "customer", id);
  return useMemo(() => {
    void snap;
    const badges = getListCardAlertBadges({ tab, id, deadlineLabel, deadlineAt });
    if (!userId || tab === "navi" || externalCount <= 0) return badges;
    const external: ListCardBadge = {
      kind: "newMatch",
      label: `협업 신규 ${externalCount}`,
      at: Number.MAX_SAFE_INTEGER - 1, // 내부 알림 뒤에 표시 — 기존 순서 유지
    };
    return [...badges, external];
  }, [snap, tab, id, deadlineLabel, deadlineAt, userId, externalCount]);
}
