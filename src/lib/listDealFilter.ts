import type { DealType } from "./types";

/** 목록 거래종류 필터 — all 은 필터 없음 */
export type DealFilter = "all" | "sale" | "jeonse" | "monthly";

export const DEAL_FILTER_ORDER: readonly DealFilter[] = ["all", "sale", "jeonse", "monthly"];

export const DEAL_FILTER_LABEL: Record<DealFilter, string> = {
  all: "전체 거래",
  sale: "매매",
  jeonse: "전세",
  monthly: "월세",
};

const FILTER_TO_DEAL: Record<Exclude<DealFilter, "all">, DealType> = {
  sale: "매매",
  jeonse: "전세",
  monthly: "월세",
};

/** URL 값 → 필터. 없음/잘못된 값은 all */
export function parseDealFilter(raw: string | null | undefined): DealFilter {
  return raw === "sale" || raw === "jeonse" || raw === "monthly" ? raw : "all";
}

/** all 이면 null(쿼리 삭제) */
export function dealFilterParam(filter: DealFilter): string | null {
  return filter === "all" ? null : filter;
}

export function matchesDealFilter(
  item: { dealType?: string | null },
  filter: DealFilter
): boolean {
  if (filter === "all") return true;
  return item.dealType === FILTER_TO_DEAL[filter];
}

/** 거래종류별 건수 — id 중복은 한 번만 센다. all 은 전체(미입력·legacy 포함) */
export function countByDealFilter(
  items: readonly { id?: string; dealType?: string | null }[]
): Record<DealFilter, number> {
  const counts: Record<DealFilter, number> = { all: 0, sale: 0, jeonse: 0, monthly: 0 };
  const seen = new Set<string>();
  for (const item of items) {
    if (item.id !== undefined) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
    }
    counts.all += 1;
    for (const f of ["sale", "jeonse", "monthly"] as const) {
      if (matchesDealFilter(item, f)) counts[f] += 1;
    }
  }
  return counts;
}

export function filterByDeal<T extends { dealType?: string | null }>(
  items: readonly T[],
  filter: DealFilter
): T[] {
  return filter === "all" ? [...items] : items.filter((i) => matchesDealFilter(i, filter));
}
