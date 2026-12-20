"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { peekCurrentUser } from "@/lib/auth";
import {
  getTeamAlertsSnapshot,
  getTeamAlertsOwner,
  isShareUnseen,
  markShareDetailViewed,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";

/** 상세 내용이 실제로 준비된 현재 계정에서만 확인. 늦은 원격 알림에도 반응한다. */
export function useTeamShareDetailSeen(
  tab: "customers" | "properties",
  entity: Parameters<typeof markShareDetailViewed>[1] | null,
  routeId: string,
  viewerId: string | null,
  loadedForUserId: string | null
): boolean {
  const submitted = useRef<string | null>(null);
  const snapshot = useSyncExternalStore(subscribeTeamAlerts, getTeamAlertsSnapshot, getTeamAlertsSnapshot);
  useEffect(() => {
    if (!entity || entity.id !== routeId || !viewerId || loadedForUserId !== viewerId ||
        peekCurrentUser()?.id !== viewerId) return;
    const key = JSON.stringify([viewerId, tab, entity.id, entity.ownerUserId, entity.workspaceShareGeneration]);
    if (submitted.current !== key && markShareDetailViewed(tab, entity, viewerId)) submitted.current = key;
  }, [tab, entity, routeId, viewerId, loadedForUserId, snapshot]);
  return Boolean(entity && entity.id === routeId && viewerId && loadedForUserId === viewerId &&
    getTeamAlertsOwner() === viewerId && isShareUnseen(tab, entity.id, entity));
}
