"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getAuthEpoch, peekCurrentUser, subscribeAuthChange } from "@/lib/auth";
import { startPoolPolling, subscribeMatchPoolEvents } from "@/lib/matchPoolFreshness";
import { fetchCustomerExternalMatchIds, fetchPropertyExternalMatchIds } from "@/lib/networkMatchClient";
import {
  createListMatchCountCache,
  EMPTY_LIST_MATCH_SNAPSHOT,
  type ListMatchKind,
  type ListMatchRequestItem,
} from "@/lib/listMatchCountCache";

const store = createListMatchCountCache();
const currentScope = () => {
  const id = peekCurrentUser()?.id;
  return id ? `${id}:${getAuthEpoch()}` : null;
};
if (typeof window !== "undefined") {
  // 목록이 닫혀 있는 동안에도 계정·원본 변경 이벤트는 캐시와 진행 중 응답을 폐기한다.
  subscribeAuthChange(() => store.setScope(currentScope()));
  subscribeMatchPoolEvents(() => store.invalidate());
}

/** 고객·매물 목록 공통. 같은 조건의 진행 중 요청은 화면 이동 후에도 재사용한다. */
export function useListExternalMatchIds(
  kind: ListMatchKind,
  userId: string | null | undefined,
  requestKey: string,
  requestJson: string
) {
  const authEpoch = useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  const scope = userId && peekCurrentUser()?.id === userId ? `${userId}:${authEpoch}` : null;
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, () => EMPTY_LIST_MATCH_SNAPSHOT);
  const revision = snapshot.revision;

  useEffect(() => {
    if (!scope || !requestKey || currentScope() !== scope) return;
    store.setScope(scope);
    const items = JSON.parse(requestJson) as ListMatchRequestItem[];
    const fetchBatch = kind === "customer" ? fetchCustomerExternalMatchIds : fetchPropertyExternalMatchIds;
    const load = () => {
      if (currentScope() === scope) void store.refresh(kind, scope, requestKey, items, fetchBatch);
    };
    load();
    const stop = startPoolPolling({
      refresh: load,
      intervalMs: 60_000,
      minGapMs: 10_000,
      now: Date.now,
      isActive: () => document.visibilityState === "visible",
      setTimer: (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); },
      onResume: (fn) => {
        document.addEventListener("visibilitychange", fn);
        window.addEventListener("focus", fn);
        return () => {
          document.removeEventListener("visibilitychange", fn);
          window.removeEventListener("focus", fn);
        };
      },
    });
    const expiryTimer = setInterval(() => store.pruneExpired(), 10_000);
    return () => { stop(); clearInterval(expiryTimer); };
  }, [kind, scope, requestKey, requestJson, revision]);

  return { snapshot, scope, ids: store.ids };
}
