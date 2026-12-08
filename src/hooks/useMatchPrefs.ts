"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { peekCurrentUser } from "@/lib/auth";
import {
  excludedPairSet,
  type MatchExcludePrefs,
  type MatchSeenEntry,
  type MatchSeenPrefs,
} from "@/lib/matchNewMatch";
import {
  markMatchNewSeen,
  reconcileMatchSeen,
  readMatchExcludesFor,
  readMatchSeenFor,
  setMatchExcluded,
  subscribeMatchExcludes,
  subscribeMatchSeen,
} from "@/lib/userUiPrefs";

const EMPTY_SEEN: MatchSeenPrefs = {};
const EMPTY_EXCLUDES: MatchExcludePrefs = {};

/** 이 계정이 제외한 고객·매물 쌍과 제외·실행 취소 */
export function useMatchExcludes() {
  const prefs = useSyncExternalStore(
    subscribeMatchExcludes,
    () => readMatchExcludesFor(peekCurrentUser()?.id ?? null),
    () => EMPTY_EXCLUDES
  );
  const excluded = useMemo(() => excludedPairSet(prefs), [prefs]);
  const exclude = useCallback(
    (customerId: string, propertyId: string) => setMatchExcluded(customerId, propertyId, true),
    []
  );
  const undo = useCallback(
    (customerId: string, propertyId: string) => setMatchExcluded(customerId, propertyId, false),
    []
  );
  return { excluded, exclude, undo };
}

/** 상세(고객/매물+ID)별 신규 매칭 기록 */
export function useMatchSeen(detailKey: string) {
  const prefs = useSyncExternalStore(
    subscribeMatchSeen,
    () => readMatchSeenFor(peekCurrentUser()?.id ?? null),
    () => EMPTY_SEEN
  );
  const entry: MatchSeenEntry | undefined = prefs[detailKey];
  const reconcile = useCallback(
    (sig: string, ids: string[], suppressIds: string[] = []) =>
      reconcileMatchSeen(detailKey, sig, ids, suppressIds),
    [detailKey]
  );
  const markSeen = useCallback(
    (id: string) => markMatchNewSeen(detailKey, id),
    [detailKey]
  );
  return { entry, reconcile, markSeen };
}
