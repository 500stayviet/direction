"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useMatchPoolEntities } from "@/hooks/useMatchPool";
import { useMatchExcludes } from "@/hooks/useMatchPrefs";
import { useListExternalMatchIds, useStableListMatchCounts } from "@/hooks/useListExternalMatchIds";
import {
  listMatchCountKey,
  listMatchDisplaySignature,
  type ListMatchDisplayRow,
} from "@/lib/listMatchCountCache";
import { getHideSnapshot, subscribeHideChanges } from "@/lib/teamShareHides";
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
  const hides = useSyncExternalStore(subscribeHideChanges, getHideSnapshot, getHideSnapshot);
  const { snapshot, scope, ids, confirmedAt } = useListExternalMatchIds("customer", userId, requestKey, request?.json ?? "");

  const candidates = pool.properties;
  const internalReady = Boolean(userId) && candidates !== null && !pool.lastFailed;
  // 진입용 캐시 풀이 아니라 이 화면에서 최신으로 확인한 풀일 때만 숫자를 확정한다.
  const internalConfirmed = internalReady && pool.rawProperties !== null;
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

  const rows = useMemo(() => {
    const hidden = JSON.stringify([[...hides.properties].sort(), hides.propertyGens]);
    return customers.map((c): ListMatchDisplayRow => {
      const applicable = Boolean(userId) && isExternalCountTarget(c, userId);
      const internalIds = internalById.get(c.id) ?? [];
      const cached = applicable ? ids(snapshot, "customer", scope, requestKey, c.id) : undefined;
      const externalIds = cached === undefined ? undefined : externalValidMatchIds(c.id, cached, excluded);
      const count = combineMatchCount({
        internalReady, internalIds, externalApplicable: applicable, externalIds,
      });
      return {
        id: c.id,
        signature: listMatchDisplaySignature({
          version: c.updatedAt,
          owned: c.createdBy === userId,
          completed: c.contractCompleted === true,
          teamShared: c.workspaceShared === true,
          networkShared: c.networkShared === true,
          amount: externalCountRequestItem(c.id, filters[matchFilterKey("customer", c.id)]?.filter ?? null),
          excluded: [...excluded].filter((key) => key.startsWith(`${c.id}::`)),
          hidden,
        }),
        count,
        confirmed: internalConfirmed && count !== undefined,
        confirmedAt: applicable ? confirmedAt(snapshot, "customer", c.id) : undefined,
      };
    });
  }, [customers, userId, filters, hides, internalReady, internalConfirmed, internalById, excluded, ids, confirmedAt, snapshot, scope, requestKey]);

  return useStableListMatchCounts("customer", scope, rows);
}
