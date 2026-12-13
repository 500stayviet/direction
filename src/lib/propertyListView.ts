import { buildPropertyListEntries, listEntriesContain, type PropertyListEntry } from "@/lib/duplicateEntity";
import { filterByDeal, matchesDealFilter, type DealFilter } from "@/lib/listDealFilter";
import { listViewForItem, splitByListShareView, type ListShareView } from "@/lib/networkShare";
import type { ListedProperty } from "@/lib/types";

export function matchesPropertyListQuery(p: ListedProperty, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [p.address, p.roomNo, p.buildingName, p.roomType, p.dealType, p.moveInFrom, p.moveInTo, p.moveInDate]
    .some((value) => (value ?? "").toLowerCase().includes(q));
}

/** 거래 필터를 묶음 생성 전에 적용한다. 같은 호실의 다른 거래 원본을 끌어오지 않는다. */
export function selectPropertyList(
  items: readonly ListedProperty[],
  share: ListShareView,
  deal: DealFilter,
  query: string
): { entries: PropertyListEntry[]; completed: PropertyListEntry[] } {
  const split = splitByListShareView(filterByDeal(items, deal), share);
  const matches = (p: ListedProperty) => matchesPropertyListQuery(p, query);
  return {
    entries: buildPropertyListEntries(split.active, matches, { group: share === "all" || share === "team" }),
    completed: split.completed.filter(matches).map((property) => ({ kind: "single", property })),
  };
}

/** 알림 대상이 보이는 공유/거래/검색 조건을 계산한다. 원본은 인가된 현재 목록에서만 찾는다. */
export function planPropertyListReveal(
  items: readonly ListedProperty[],
  targetId: string,
  share: ListShareView,
  deal: DealFilter,
  query: string
): { share: ListShareView; clearDeal: boolean; clearSearch: boolean } | null {
  const target = items.find((p) => p.id === targetId);
  if (!target) return null;
  const nextShare = listViewForItem(target, share);
  const clearDeal = !matchesDealFilter(target, deal);
  const next = selectPropertyList(items, nextShare, clearDeal ? "all" : deal, query);
  return {
    share: nextShare,
    clearDeal,
    clearSearch: !listEntriesContain(next.entries, targetId) && !listEntriesContain(next.completed, targetId),
  };
}
