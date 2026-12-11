/**
 * 고객 목록 카드의 회색 "매칭 N" — 삭제·제외한 매칭을 뺀 유효 매칭 총수(내부 + 외부 협업).
 * 상세 화면과 같은 판정(groupedMatchesForCustomer, splitExcluded)을 재사용하는 순수 계산 모음.
 * 조회가 끝나지 않았거나 실패하면 숫자를 만들지 않는다(undefined — 가짜 0 금지).
 */
import { groupedMatchesForCustomer } from "@/lib/matchDisplay";
import { isFilterActive, type MatchAmountFilter } from "@/lib/matchAmountFilter";
import { networkPairKey } from "@/lib/networkMatchClient";
import type { Customer, ListedProperty } from "@/lib/types";

/** 외부 협업 매칭을 조회하는 고객인지 — 상세와 같다(본인 소유·진행 중) */
export function isExternalCountTarget(
  customer: Pick<Customer, "createdBy" | "contractCompleted">,
  viewerId: string | null | undefined
): boolean {
  if (!viewerId) return false;
  if (customer.contractCompleted === true) return false;
  return customer.createdBy === viewerId;
}

/** 내부 유효 매칭 ID(제외 반영, 10개 표시 제한 이전) — 같은 매물은 한 번만 센다 */
export function internalValidMatchIds(
  customer: Customer,
  properties: ListedProperty[],
  userId: string | null | undefined,
  filter: MatchAmountFilter | null | undefined,
  excludedPairs: ReadonlySet<string>
): string[] {
  const g = groupedMatchesForCustomer(
    customer,
    properties,
    userId,
    isFilterActive(filter) ? filter : null,
    excludedPairs
  );
  return [...new Set([...g.ownAll, ...g.partnerAll].map((p) => p.id))];
}

/** 외부 공개 ID 중 제외하지 않은 것 — 같은 공개 ID 는 한 번만 센다 */
export function externalValidMatchIds(
  customerId: string,
  publicIds: readonly string[],
  excludedPairs: ReadonlySet<string>
): string[] {
  const out = new Set<string>();
  for (const id of publicIds) {
    if (!excludedPairs.has(networkPairKey("customer", customerId, id))) out.add(id);
  }
  return [...out];
}

/**
 * 고객 한 명의 총 유효 매칭 수.
 * - internalReady=false(풀 로딩·실패) 이면 undefined.
 * - 외부 대상이면 externalIds 가 확정(배열)일 때만 합산하고, 미확정(undefined)이면 undefined.
 * - 외부 비대상(타 팀원 고객·계약완료)은 외부를 더하지 않는다.
 */
export function combineMatchCount(input: {
  internalReady: boolean;
  internalIds: readonly string[];
  externalApplicable: boolean;
  externalIds: readonly string[] | undefined;
}): number | undefined {
  if (!input.internalReady) return undefined;
  if (!input.externalApplicable) return input.internalIds.length;
  if (input.externalIds === undefined) return undefined;
  return input.internalIds.length + input.externalIds.length;
}

/** 일괄 조회 요청 본문용 금액 범위 — 활성 범위만 보낸다 */
export function externalCountRequestItem(
  customerId: string,
  filter: MatchAmountFilter | null | undefined
): {
  id: string;
  depositMin?: number;
  depositMax?: number;
  rentMin?: number;
  rentMax?: number;
} {
  const item: {
    id: string;
    depositMin?: number;
    depositMax?: number;
    rentMin?: number;
    rentMax?: number;
  } = { id: customerId };
  if (isFilterActive(filter)) {
    if (filter.deposit?.min !== undefined) item.depositMin = filter.deposit.min;
    if (filter.deposit?.max !== undefined) item.depositMax = filter.deposit.max;
    if (filter.monthlyRent?.min !== undefined) item.rentMin = filter.monthlyRent.min;
    if (filter.monthlyRent?.max !== undefined) item.rentMax = filter.monthlyRent.max;
  }
  return item;
}

/** 일괄 조회 조건 서명 — 대상 고객·금액 범위·계정이 같으면 같은 값 */
export function externalCountRequestKey(
  userId: string,
  items: readonly ReturnType<typeof externalCountRequestItem>[]
): string {
  return `${userId}|${JSON.stringify([...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)))}`;
}
