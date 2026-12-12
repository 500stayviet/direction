"use client";

import { useEffect, useSyncExternalStore } from "react";
import { peekCurrentUser } from "@/lib/auth";
import {
  getTeamAlertsSnapshot,
  getTeamAlertsOwner,
  markShareDetailViewed,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";

/** 상세 내용이 실제로 준비된 현재 계정에서만 확인. 늦은 원격 알림에도 반응한다. */
export function useTeamShareDetailSeen(
  tab: "customers" | "properties",
  entity: { id: string; createdBy?: string; workspaceShared?: boolean } | null,
  routeId: string,
  viewerId: string | null,
  loadedForUserId: string | null
): boolean {
  const snapshot = useSyncExternalStore(subscribeTeamAlerts, getTeamAlertsSnapshot, getTeamAlertsSnapshot);
  useEffect(() => {
    if (!entity || entity.id !== routeId || !viewerId || loadedForUserId !== viewerId ||
        peekCurrentUser()?.id !== viewerId) return;
    markShareDetailViewed(tab, entity, viewerId);
  }, [tab, entity, routeId, viewerId, loadedForUserId, snapshot]);
  return Boolean(entity && entity.id === routeId && viewerId && loadedForUserId === viewerId &&
    getTeamAlertsOwner() === viewerId && snapshot.unseenShare[tab].includes(entity.id));
}
