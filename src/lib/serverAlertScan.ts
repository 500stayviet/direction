import {
  buildMatchAlertSideMaps,
  computeMatchPairKeys,
  indexCustomers,
  indexProperties,
} from "@/lib/matchPools";
import type { MatchEntityKind } from "@/lib/matchPools";
import { filterHiddenFromPool, type HideState } from "@/lib/teamShareHideGens";
import type { Customer, ListedProperty } from "@/lib/types";

/** 푸시 수신자가 '내 목록에서 숨긴' 팀 공유 항목을 매칭 풀에서 뺀다(클라이언트 투영과 같은 필터) */
export function applyHidesToMatchPool(
  customers: Customer[],
  properties: ListedProperty[],
  userId: string,
  hides: HideState | null | undefined
): { customers: Customer[]; properties: ListedProperty[] } {
  return {
    customers: filterHiddenFromPool(customers, "customers", userId, hides) as Customer[],
    properties: filterHiddenFromPool(properties, "properties", userId, hides) as ListedProperty[],
  };
}

export function computeWorkspaceMatchPairs(
  customers: Customer[],
  properties: ListedProperty[],
  userId: string
): {
  own: string[];
  partner: string[];
  ownSides: Map<string, MatchEntityKind>;
  siteSides: Map<string, MatchEntityKind>;
} {
  const { ownKeys, siteKeys } = computeMatchPairKeys({
    customers,
    properties,
    userId,
  });
  const sideMaps = buildMatchAlertSideMaps({
    userId,
    ownKeys,
    siteKeys,
    customersById: indexCustomers(customers),
    propertiesById: indexProperties(properties),
  });
  return {
    own: ownKeys,
    partner: siteKeys,
    ownSides: sideMaps.ownSides,
    siteSides: sideMaps.siteSides,
  };
}

export type PushCandidate = {
  pairKey: string;
  kind: "match" | "newMatch";
  customerId: string;
  propertyId: string;
  side: MatchEntityKind;
};

export function pairKeysToCandidates(input: {
  own: string[];
  partner: string[];
  ownSides: Map<string, MatchEntityKind>;
  siteSides: Map<string, MatchEntityKind>;
}): PushCandidate[] {
  const out: PushCandidate[] = [];
  for (const pairKey of input.own) {
    const side = input.ownSides.get(pairKey);
    if (!side) continue;
    const i = pairKey.indexOf("::");
    if (i <= 0) continue;
    out.push({
      pairKey,
      kind: "match",
      customerId: pairKey.slice(0, i),
      propertyId: pairKey.slice(i + 2),
      side,
    });
  }
  for (const pairKey of input.partner) {
    const side = input.siteSides.get(pairKey);
    if (!side) continue;
    const i = pairKey.indexOf("::");
    if (i <= 0) continue;
    out.push({
      pairKey,
      kind: "newMatch",
      customerId: pairKey.slice(0, i),
      propertyId: pairKey.slice(i + 2),
      side,
    });
  }
  return out;
}
