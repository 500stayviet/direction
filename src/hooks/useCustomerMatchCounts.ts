"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useMatchPoolEntities } from "@/hooks/useMatchPool";
import { useMatchExcludes } from "@/hooks/useMatchPrefs";
import { useListExternalMatchIds } from "@/hooks/useListExternalMatchIds";
import { listMatchCountKey } from "@/lib/listMatchCountCache";
import { matchFilterKey, type MatchFilterPrefs } from "@/lib/matchAmountFilter";
import { readMatchFiltersFor, subscribeMatchFilters } from "@/lib/userUiPrefs";
import {
  combineMatchCount,
  externalCountRequestItem,
  externalValidMatchIds,
  internalValidMatchIds,
  isExternalCountTarget,
} from "@/lib/customerMatchCounts";
import type { Customer } from "@/lib/types";

const SERVER_FILTERS: MatchFilterPrefs = {};

/** 목록 전체에서 한 번 호출. 유효 캐시를 먼저 표시하고 최신 내부·외부 결과로 갱신한다. */
export function useCustomerMatchCounts(
  customers: readonly Customer[],
  userId: string | null | undefined
): ReadonlyMap<string, number | undefined> {
  const pool = useMatchPoolEntities(userId, { poll: true, cachedCounts: true });
  const { excluded } = useMatchExcludes();
  const filters = useSyncExternalStore(
    subscribeMatchFilters,
    () => readMatchFiltersFor(userId ?? null),
    () => SERVER_FILTERS
  );

  const request = useMemo(() => {
    if (!userId) return null;
    const items = customers.filter((c) => isExternalCountTarget(c, userId))
      .map((c) => externalCountRequestItem(c.id, filters[matchFilterKey("customer", c.id)]?.filter ?? null))
      .sort((a, b) => a.id.localeCompare(b.id));
    if (!items.length) return null;
    const versions = new Map(customers.map((c) => [c.id, c.updatedAt] as const));
    return { key: listMatchCountKey(items, versions), json: JSON.stringify(items) };
  }, [customers, filters, userId]);
  const requestKey = request?.key ?? "";
  const { snapshot, scope, ids } = useListExternalMatchIds("customer", userId, requestKey, request?.json ?? "");

  const candidates = pool.properties;
  const internalReady = Boolean(userId) && candidates !== null && !pool.lastFailed;
  // 외부 배치 응답마다 내부 전체 후보의 매칭/정렬을 반복하지 않는다.
  const internalById = useMemo(() => {
    const out = new Map<string, string[]>();
    if (internalReady && candidates) {
      for (const c of customers) {
        out.set(c.id, internalValidMatchIds(c, candidates, userId, filters[matchFilterKey("customer", c.id)]?.filter ?? null, excluded));
      }
    }
    return out;
  }, [customers, userId, internalReady, candidates, filters, excluded]);

  return useMemo(() => {
    const out = new Map<string, number | undefined>();
    for (const c of customers) {
      const applicable = Boolean(userId) && isExternalCountTarget(c, userId);
      const internalIds = internalById.get(c.id) ?? [];
      const cached = applicable ? ids(snapshot, "customer", scope, requestKey, c.id) : undefined;
      const externalIds = cached === undefined ? undefined : externalValidMatchIds(c.id, cached, excluded);
      out.set(c.id, combineMatchCount({
        internalReady, internalIds, externalApplicable: applicable, externalIds,
      }));
    }
    return out;
  }, [customers, userId, internalReady, internalById, excluded, ids, snapshot, scope, requestKey]);
}
