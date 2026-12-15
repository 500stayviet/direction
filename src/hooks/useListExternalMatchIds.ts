"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { getAuthEpoch, peekCurrentUser, subscribeAuthChange } from "@/lib/auth";
import {
  emitMatchCountsDiscard,
  startPoolPolling,
  subscribeMatchCountsDiscard,
  subscribeMatchPoolEvents,
} from "@/lib/matchPoolFreshness";
import { fetchCustomerExternalMatchIds, fetchPropertyExternalMatchIds } from "@/lib/networkMatchClient";
import {
  createListMatchCountCache,
  createListMatchDisplayCache,
  EMPTY_LIST_MATCH_SNAPSHOT,
  type ListMatchDisplayRow,
  type ListMatchKind,
  type ListMatchRequestItem,
} from "@/lib/listMatchCountCache";
import { invalidateMatchPoolCache, subscribeWorkspaceIdCache } from "@/lib/storage";

const display = createListMatchDisplayCache();
const store = createListMatchCountCache({ onAuthFailure: () => emitMatchCountsDiscard("auth") });
const currentScope = () => {
  const id = peekCurrentUser()?.id;
  return id ? `${id}:${getAuthEpoch()}` : null;
};
if (typeof window !== "undefined") {
  // 목록이 닫혀 있는 동안에도 계정·원본 변경 이벤트는 캐시와 진행 중 응답을 폐기한다.
  subscribeAuthChange(() => {
    display.setScope(currentScope());
    store.setScope(currentScope());
  });
  // 일반 갱신은 표시 숫자를 유지한 채 다시 확인하고, 철회·완료·삭제는 숫자까지 버린다.
  subscribeMatchPoolEvents((e) => {
    if (e.type === "removed") display.clear();
    store.invalidate();
  });
  // 팀 참여·생성 등 권한 범위 변경
  subscribeWorkspaceIdCache(() => {
    display.clear();
    invalidateMatchPoolCache();
  });
  // 공유 해제(access)는 숫자를 버리고 다시 확인하며, 확인된 401(auth)은 재요청 없이 버린다.
  subscribeMatchCountsDiscard((reason) => {
    display.clear();
    if (reason === "auth") store.discard();
    else store.invalidate();
  });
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

  return { snapshot, scope, ids: store.ids, confirmedAt: store.confirmedAt };
}

/** 확정 숫자는 보관하고, 확인 중·일시 실패인 카드는 같은 조건의 이전 숫자를 보여 준다. */
export function useStableListMatchCounts(
  kind: ListMatchKind,
  scope: string | null,
  rows: readonly ListMatchDisplayRow[]
): ReadonlyMap<string, number | undefined> {
  const revision = useSyncExternalStore(display.subscribe, display.getRevision, () => 0);
  // 계산 시점의 폐기 세대를 함께 잡아, 그 뒤 폐기되면 저장하지 않는다.
  const stamped = useMemo(() => ({ rows, at: display.getRevision() }), [rows]);

  useEffect(() => {
    if (!scope || currentScope() !== scope) return;
    display.setScope(scope);
    display.commit(stamped.at, kind, scope, stamped.rows);
  }, [kind, scope, stamped]);

  useEffect(() => {
    const timer = setInterval(() => display.prune(), 10_000);
    return () => clearInterval(timer);
  }, []);

  return useMemo(() => {
    void revision; // 폐기·만료 시 다시 읽는다
    return display.resolve(kind, scope, rows);
  }, [kind, scope, rows, revision]);
}
