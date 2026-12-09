"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  getAccessToken,
  getAuthEpoch,
  getSessionUserId,
  peekCurrentUser,
  subscribeAuthChange,
} from "@/lib/auth";
import {
  ensureEntityCacheUser,
  hydrateEntityCacheIfNeeded,
  isEntityListComplete,
  type EntityBucket,
  peekCustomers,
  peekProperties,
  peekSchedules,
  subscribeEntityCache,
} from "@/lib/entityCache";
import {
  loadCustomersListForEntry,
  loadListedPropertiesListForEntry,
  loadSchedulesListForEntry,
  type EntityListLoadResult,
} from "@/lib/storage";
import type { Customer, ListedProperty, Schedule } from "@/lib/types";

/** pending = 아직 확정 전(로딩). ready = fetch 성공 또는 캐시로 표시 가능 */
export type EntityListStatus = "pending" | "ready";

/** 부분 갱신만 있는 캐시는 완전한 목록으로 보지 않는다 */
function hasListCache(bucket: EntityBucket): boolean {
  return isEntityListComplete(bucket);
}

/** 카드 없을 때 「불러오는 중」 */
export function showEntityListLoading(
  status: EntityListStatus,
  count: number
): boolean {
  return status === "pending" && count === 0;
}

/** fetch·캐시로 「등록된 … 없습니다」 확정 */
export function isEntityListEmptyConfirmed(
  status: EntityListStatus,
  count: number
): boolean {
  return status === "ready" && count === 0;
}

function resolveStatusAfterFetch<T>(
  bucket: EntityBucket,
  result: EntityListLoadResult<T>
): EntityListStatus {
  if (result.ok) return "ready";
  if (hasListCache(bucket)) return "ready";
  return "pending";
}

/**
 * sessionStorage/메모리 캐시는 클라이언트 전용.
 * fetch 실패 + 캐시 없음 → pending 유지(auth 재시도).
 * 캐시 있으면 즉시 ready( stale-while-revalidate ).
 */
function useEntityListState<T>(
  bucket: EntityBucket,
  peek: () => T[] | null,
  loadFresh: () => Promise<EntityListLoadResult<T>>
) {
  const [authEpoch, setAuthEpoch] = useState(0);

  const readSnapshot = useMemo(
    () => () => {
      // 인증 확인 전에는 이전 캐시를 표시하지 않음
      const uid = peekCurrentUser()?.id ?? null;
      if (!uid) return null;
      if (typeof window !== "undefined") hydrateEntityCacheIfNeeded(uid);
      return peek();
    },
    // authEpoch 변경(로그인/로그아웃/계정 교체) 시 스냅샷 재평가
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [peek, authEpoch]
  );

  const cached = useSyncExternalStore(
    subscribeEntityCache,
    readSnapshot,
    () => null
  );

  const [override, setOverride] = useState<T[] | null>(null);
  const [status, setStatus] = useState<EntityListStatus>("pending");
  const items = override ?? cached ?? [];
  // 재시도 후에도 최초 조회가 실패하면 무한 로딩 대신 failed — retry() 로 다시 조회
  const [failed, setFailed] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const loading = showEntityListLoading(status, items.length) && !failed;
  const retry = useCallback(() => {
    setFailed(false);
    setReloadTick((n) => n + 1);
  }, []);

  const setItems = useCallback<Dispatch<SetStateAction<T[]>>>(
    (action) => {
      setOverride((prev) => {
        const base = prev ?? cached ?? [];
        return typeof action === "function" ? action(base) : action;
      });
    },
    [cached]
  );

  useEffect(() => {
    if (cached !== null && hasListCache(bucket)) {
      setOverride(null);
      setFailed(false);
      setStatus("ready");
      return;
    }
    if (!hasListCache(bucket)) {
      setStatus("pending");
    }
  }, [cached, peek, bucket]);

  useEffect(() => {
    const syncedId = peekCurrentUser()?.id ?? null;
    if (syncedId) ensureEntityCacheUser(syncedId);
  }, []);

  useEffect(
    () =>
      subscribeAuthChange(() => {
        // 계정 변경: 이전 계정 화면 상태 정리 (진행 중 조회 결과는 effect cleanup 으로 무시)
        setOverride(null);
        setFailed(false);
        setStatus("pending");
        setAuthEpoch(getAuthEpoch());
      }),
    []
  );

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const userId = await getSessionUserId();
      if (userId) ensureEntityCacheUser(userId);
      if (cancelled) return;

      const user = peekCurrentUser();
      const token = await getAccessToken();
      if (!user?.id || !token) {
        setStatus(hasListCache(bucket) ? "ready" : "pending");
        return;
      }

      if (!hasListCache(bucket)) {
        setStatus("pending");
      }

      try {
        const result = await loadFresh();
        if (cancelled) return;
        setStatus(resolveStatusAfterFetch(bucket, result));
        setFailed(!result.ok && !hasListCache(bucket));
      } catch {
        if (cancelled) return;
        setStatus(hasListCache(bucket) ? "ready" : "pending");
        setFailed(!hasListCache(bucket));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadFresh, peek, bucket, authEpoch, reloadTick]);

  return { items, status, loading, failed, retry, setItems };
}

export function useCustomersList() {
  return useEntityListState<Customer>("customers", peekCustomers, loadCustomersListForEntry);
}

export function usePropertiesList() {
  return useEntityListState<ListedProperty>(
    "properties",
    peekProperties,
    loadListedPropertiesListForEntry
  );
}

export function useSchedulesList() {
  return useEntityListState<Schedule>("schedules", peekSchedules, loadSchedulesListForEntry);
}
