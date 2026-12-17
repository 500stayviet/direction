"use client";

import { useCallback, useSyncExternalStore } from "react";
import { peekCurrentUser } from "@/lib/auth";
import {
  matchFilterKey,
  type MatchAmountFilter,
  type MatchAmountSelection,
  type MatchFilterKind,
  type MatchFilterPrefs,
} from "@/lib/matchAmountFilter";
import {
  readMatchFiltersFor,
  saveMatchFilter,
  subscribeMatchFilters,
} from "@/lib/userUiPrefs";

const SERVER_SNAPSHOT: MatchFilterPrefs = {};

/**
 * 상세(고객/매물 + ID)별 저장된 금액 조정 범위.
 * filter=null 이면 기본 자동 결과. save(null)은 초기화(기록 유지).
 */
export function useMatchAmountFilter(kind: MatchFilterKind, id: string) {
  const prefs = useSyncExternalStore(
    subscribeMatchFilters,
    () => readMatchFiltersFor(peekCurrentUser()?.id ?? null),
    () => SERVER_SNAPSHOT
  );
  const entry = prefs[matchFilterKey(kind, id)];
  const filter = entry?.filter ?? null;
  const save = useCallback(
    (next: MatchAmountFilter | null, selection?: MatchAmountSelection) =>
      saveMatchFilter(kind, id, next, selection),
    [kind, id]
  );
  return { filter, selection: entry?.selection, save };
}
