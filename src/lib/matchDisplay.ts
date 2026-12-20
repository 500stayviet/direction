import {
  findMatchingCustomersGrouped,
  findMatchingPropertiesGrouped,
} from "@/lib/matchCustomerProperty";
import { isFilterActive, type MatchAmountFilter } from "@/lib/matchAmountFilter";
import {
  matchPairKey,
  splitCustomersForMatching,
  splitPropertiesForMatching,
} from "@/lib/matchPools";
import type { Customer, ListedProperty } from "@/lib/types";

/** 표시 전용. 원본 소유자가 없는 구 행은 기존 등록자 정보가 명확할 때만 분류한다. */
export function isTeamPropertyForMyCustomer(
  customer: Pick<Customer, "createdBy" | "ownerUserId"> | undefined,
  property: Pick<ListedProperty, "createdBy" | "ownerUserId" | "workspaceShared"> | undefined,
  userId: string | null | undefined
) {
  const owner = property?.ownerUserId ?? property?.createdBy;
  return Boolean(userId && (customer?.ownerUserId ?? customer?.createdBy) === userId &&
    property?.workspaceShared && owner?.trim() && owner !== userId);
}

/** 제외·정렬·표시 상한·신규 예외까지 적용한 내부 매칭만 나눈다. */
export function splitVisiblePropertyLabels(customer: Customer, visible: ListedProperty[], userId?: string | null) {
  const mine: ListedProperty[] = [];
  const team: ListedProperty[] = [];
  for (const property of visible) {
    (isTeamPropertyForMyCustomer(customer, property, userId) ? team : mine).push(property);
  }
  return { mine, team };
}

/**
 * 고객 상세 한 목록에 보여 줄 최대 매물 수.
 * 후보 판정이 끝난 뒤 정렬된 목록에만 적용하며 알림 후보에는 영향을 주지 않는다.
 */
export const MAX_DISPLAY_PROPERTY_MATCHES = 10;

/**
 * 표시용 own/partner(제외·10개 제한 적용) + 신규 판정용 전체 목록.
 * eligibleIds: 제외·개수 제한 전의 모든 적격 ID — 신규 여부는 이 목록으로 판정한다.
 * excludedIds: 그중 지금 제외된 쌍의 ID.
 */
export type GroupedMatches<T> = {
  own: T[];
  partner: T[];
  /** 제외는 뺐지만 10개 제한은 적용하지 않은 전체 — 알림 진입 대상 확인용 */
  ownAll: T[];
  partnerAll: T[];
  eligibleIds: string[];
  excludedIds: string[];
};

/** 상세·모달용 — own/site 풀 분리 후 grouped 매칭 (개수 제한은 표시 단계에서만) */
export function groupedMatchesForCustomer(
  customer: Customer,
  properties: ListedProperty[],
  userId: string | null | undefined,
  manualFilter?: MatchAmountFilter | null,
  /** 제외한 고객·매물 쌍(고객ID::매물ID) — 기본·금액 조정 결과 모두에서 뺀다 */
  excludedPairs?: ReadonlySet<string>
): GroupedMatches<ListedProperty> {
  const { ownPool, sitePool } = splitPropertiesForMatching(properties, userId);
  const { own, partner } = findMatchingPropertiesGrouped(
    customer,
    ownPool,
    sitePool,
    isFilterActive(manualFilter)
      ? { detail: "customer", filter: manualFilter }
      : undefined
  );
  const keep = (p: ListedProperty) =>
    !excludedPairs?.has(matchPairKey(customer.id, p.id));
  const all = [...own, ...partner];
  const ownAll = own.filter(keep);
  const partnerAll = partner.filter(keep);
  return {
    own: ownAll.slice(0, MAX_DISPLAY_PROPERTY_MATCHES),
    partner: partnerAll.slice(0, MAX_DISPLAY_PROPERTY_MATCHES),
    ownAll,
    partnerAll,
    eligibleIds: all.map((p) => p.id),
    excludedIds: all.filter((p) => !keep(p)).map((p) => p.id),
  };
}

export function groupedMatchesForProperty(
  property: ListedProperty,
  customers: Customer[],
  userId: string | null | undefined,
  manualFilter?: MatchAmountFilter | null,
  excludedPairs?: ReadonlySet<string>
): GroupedMatches<Customer> {
  const { ownPool, sitePool } = splitCustomersForMatching(customers, userId);
  const { own, partner } = findMatchingCustomersGrouped(
    property,
    ownPool,
    sitePool,
    isFilterActive(manualFilter)
      ? { detail: "property", filter: manualFilter }
      : undefined
  );
  const keep = (c: Customer) =>
    !excludedPairs?.has(matchPairKey(c.id, property.id));
  const all = [...own, ...partner];
  return {
    own: own.filter(keep),
    partner: partner.filter(keep),
    ownAll: own.filter(keep),
    partnerAll: partner.filter(keep),
    eligibleIds: all.map((c) => c.id),
    excludedIds: all.filter((c) => !keep(c)).map((c) => c.id),
  };
}
