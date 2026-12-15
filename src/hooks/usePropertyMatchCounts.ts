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
import { combineMatchCount } from "@/lib/customerMatchCounts";
import {
  externalCountRequestItem,
  externalValidPropertyMatchIds,
  internalValidPropertyMatchIds,
  isExternalPropertyCountTarget,
} from "@/lib/propertyMatchCounts";
import type { ListedProperty } from "@/lib/types";

const SERVER_FILTERS: MatchFilterPrefs = {};

/** 목록 전체에서 한 번 호출. 유효 캐시를 먼저 표시하고 최신 내부·외부 결과로 갱신한다. */
export function usePropertyMatchCounts(
  properties: readonly ListedProperty[],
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
    const items = properties.filter((p) => isExternalPropertyCountTarget(p, userId))
      .map((p) => externalCountRequestItem(p.id, filters[matchFilterKey("property", p.id)]?.filter ?? null))
      .sort((a, b) => a.id.localeCompare(b.id));
    if (!items.length) return null;
    const versions = new Map(properties.map((p) => [p.id, p.updatedAt] as const));
    return { key: listMatchCountKey(items, versions), json: JSON.stringify(items) };
  }, [properties, filters, userId]);
  const requestKey = request?.key ?? "";
  const hides = useSyncExternalStore(subscribeHideChanges, getHideSnapshot, getHideSnapshot);
  const { snapshot, scope, ids, confirmedAt } = useListExternalMatchIds("property", userId, requestKey, request?.json ?? "");

  const candidates = pool.customers;
  const internalReady = Boolean(userId) && candidates !== null && !pool.lastFailed;
  // 진입용 캐시 풀이 아니라 이 화면에서 최신으로 확인한 풀일 때만 숫자를 확정한다.
  const internalConfirmed = internalReady && pool.rawCustomers !== null;
  // 외부 배치 응답마다 내부 전체 후보의 매칭/정렬을 반복하지 않는다.
  const internalById = useMemo(() => {
    const out = new Map<string, string[]>();
    if (internalReady && candidates) {
      for (const p of properties) {
        out.set(p.id, internalValidPropertyMatchIds(p, candidates, userId, filters[matchFilterKey("property", p.id)]?.filter ?? null, excluded));
      }
    }
    return out;
  }, [properties, userId, internalReady, candidates, filters, excluded]);

  const rows = useMemo(() => {
    const hidden = JSON.stringify([[...hides.customers].sort(), hides.customerGens]);
    return properties.map((p): ListMatchDisplayRow => {
      const applicable = Boolean(userId) && isExternalPropertyCountTarget(p, userId);
      const internalIds = internalById.get(p.id) ?? [];
      const cached = applicable ? ids(snapshot, "property", scope, requestKey, p.id) : undefined;
      const externalIds = cached === undefined ? undefined : externalValidPropertyMatchIds(p.id, cached, excluded);
      const count = combineMatchCount({
        internalReady, internalIds, externalApplicable: applicable, externalIds,
      });
      return {
        id: p.id,
        signature: listMatchDisplaySignature({
          version: p.updatedAt,
          owned: p.createdBy === userId,
          completed: p.contractCompleted === true,
          teamShared: p.workspaceShared === true,
          networkShared: p.networkShared === true,
          amount: externalCountRequestItem(p.id, filters[matchFilterKey("property", p.id)]?.filter ?? null),
          excluded: [...excluded].filter((key) => key.endsWith(`::${p.id}`)),
          hidden,
        }),
        count,
        confirmed: internalConfirmed && count !== undefined,
        confirmedAt: applicable ? confirmedAt(snapshot, "property", p.id) : undefined,
      };
    });
  }, [properties, userId, filters, hides, internalReady, internalConfirmed, internalById, excluded, ids, confirmedAt, snapshot, scope, requestKey]);

  return useStableListMatchCounts("property", scope, rows);
}
