/**
 * 매물 목록 카드의 "매칭 N" — 삭제·제외한 매칭을 뺀 유효 매칭 총수(내부 + 외부 협업).
 * 고객 쪽(customerMatchCounts)과 같은 규칙. 확정 못 하면 undefined(가짜 0 금지).
 */
import { groupedMatchesForProperty } from "@/lib/matchDisplay";
import { isFilterActive, type MatchAmountFilter } from "@/lib/matchAmountFilter";
import { networkPairKey } from "@/lib/networkMatchClient";
import { externalCountRequestItem, externalCountRequestKey } from "@/lib/customerMatchCounts";
import type { Customer, ListedProperty } from "@/lib/types";

/** 외부 협업 매칭을 조회하는 매물인지 — 본인 소유·진행 중 */
export function isExternalPropertyCountTarget(
  property: Pick<ListedProperty, "createdBy" | "contractCompleted">,
  viewerId: string | null | undefined
): boolean {
  if (!viewerId) return false;
  if (property.contractCompleted === true) return false;
  return property.createdBy === viewerId;
}

/** 내부 유효 매칭 ID(제외 반영, 표시 제한 이전) — 같은 고객은 한 번만 센다 */
export function internalValidPropertyMatchIds(
  property: ListedProperty,
  customers: Customer[],
  userId: string | null | undefined,
  filter: MatchAmountFilter | null | undefined,
  excludedPairs: ReadonlySet<string>
): string[] {
  const g = groupedMatchesForProperty(
    property,
    customers,
    userId,
    isFilterActive(filter) ? filter : null,
    excludedPairs
  );
  return [...new Set([...g.ownAll, ...g.partnerAll].map((c) => c.id))];
}

/** 외부 공개 ID 중 제외하지 않은 것 */
export function externalValidPropertyMatchIds(
  propertyId: string,
  publicIds: readonly string[],
  excludedPairs: ReadonlySet<string>
): string[] {
  const out = new Set<string>();
  for (const id of publicIds) {
    if (!excludedPairs.has(networkPairKey("property", propertyId, id))) out.add(id);
  }
  return [...out];
}

export { externalCountRequestItem, externalCountRequestKey };
