/**
 * 비서의 고객·매물 검색(2단계). 읽기만 하고 아무것도 저장하지 않는다. AI를 부르지 않는다.
 * - 찾는 규칙은 고객·매물 목록 화면의 글자 검색과 같다(말한 단어가 모두 들어 있는 항목).
 * - 본인 것이고 팀·협업·사이트내로 공유하지 않은 진행 중 항목만 보여 준다.
 *   공유 중이거나 남의 항목은 내용도 건수도 말하지 않고 목록 화면 안내만 한다.
 * - 전화번호는 찾을 때만 쓰고 카드에도 소리로도 내보내지 않는다.
 */
import { agendaCustomerCondition, agendaCustomerLines, agendaDealLine } from "@/lib/scheduleAgenda";
import { matchesBudgetSearch, matchesPhoneSearch } from "@/lib/format";
import { customerListBasicFacts, propertyListBasicFacts } from "@/lib/listCardPresentation";
import { matchesPropertyListQuery } from "@/lib/propertyListView";
import { propertyAddressView } from "@/lib/propertyRoomNo";
import type { Customer, ListedProperty, PropertyWithUnit } from "@/lib/types";

export type SearchTarget = "customer" | "property";

export type SearchEntry = {
  id: string;
  target: SearchTarget;
  /** 누르면 갈 상세 화면 */
  href: string;
  /** 고객 이름·매물 주소(지번까지) */
  title: string;
  /** 거래 종류와 금액(예: "월세 · 보증금 5,000만 / 월세 85만"). 없으면 빈 글 */
  deal: string;
  /** 방 종류·건물·호실 같은 보조 줄. 전화번호는 넣지 않는다 */
  sub: string;
};

export type SearchResult = {
  target: SearchTarget;
  entries: SearchEntry[];
  /** 보여 줄 수 있는 항목 전체 건수(보여 주는 건 앞쪽 일부) */
  total: number;
  /** 공유 중이거나 남의 항목이라 뺀 것이 있었는지(건수는 말하지 않는다) */
  hasHidden: boolean;
};

export const SEARCH_LIMIT = 5;
export const SEARCH_HIDDEN_NOTE = "공유된 항목은 목록 화면에서 확인해 주세요.";
export const SEARCH_LOADING = "목록을 불러오는 중이에요. 잠시 뒤에 다시 말씀해 주세요.";
export const SEARCH_FAILED = "목록을 불러오지 못했어요. 목록 화면에서 확인해 주세요.";

const LABEL: Record<SearchTarget, string> = { customer: "고객", property: "매물" };
const COUNTER: Record<SearchTarget, string> = { customer: "명", property: "건" };
const LIST_HREF: Record<SearchTarget, string> = { customer: "/customers", property: "/properties" };

/** 고객 목록 화면의 검색과 같은 규칙(이름·번호·금액·입주일) */
export function matchesCustomerWord(c: Customer, word: string): boolean {
  const q = word.trim().toLowerCase();
  if (!q) return true;
  return (
    c.name.toLowerCase().includes(q) ||
    matchesPhoneSearch(c.phone, q) ||
    matchesBudgetSearch(c, q) ||
    (c.moveInFrom ?? "").includes(q) ||
    (c.moveInTo ?? "").includes(q) ||
    (c.moveInDate ?? "").toLowerCase().includes(q)
  );
}

/** 본인 것이고 팀·협업·사이트내로 공유하지 않았는지 */
function isPrivateOwn(
  item: { ownerUserId?: string; workspaceShared?: boolean; networkShared?: boolean; siteShared?: boolean },
  myId: string | null
): boolean {
  if (!myId) return false;
  if (item.ownerUserId && item.ownerUserId !== myId) return false;
  return !item.workspaceShared && !item.networkShared && !item.siteShared;
}

function customerEntry(c: Customer): SearchEntry {
  return {
    id: c.id,
    target: "customer",
    href: `/customers/${c.id}`,
    title: c.name.trim() || "이름 없음",
    deal: agendaCustomerCondition(c),
    sub: customerListBasicFacts(c).filter(Boolean).join(" · "),
  };
}

function propertyEntry(p: ListedProperty): SearchEntry {
  const view = propertyAddressView(p as PropertyWithUnit);
  const deal = p.dealType ? agendaDealLine({ dealType: p.dealType, terms: agendaCustomerLines(p).terms }) : "";
  return {
    id: p.id,
    target: "property",
    href: `/properties/${p.id}`,
    title: view.base || view.display || "주소 미입력",
    deal,
    sub: [view.detail, ...propertyListBasicFacts(p)].filter(Boolean).join(" · "),
  };
}

export function searchCustomers(o: {
  items: readonly Customer[];
  words: readonly string[];
  myId: string | null;
  limit?: number;
}): SearchResult {
  const matched = o.items.filter((c) => o.words.every((w) => matchesCustomerWord(c, w)));
  const mine = matched.filter((c) => isPrivateOwn(c, o.myId) && !c.contractCompleted);
  const hidden = matched.some((c) => !isPrivateOwn(c, o.myId));
  return {
    target: "customer",
    entries: mine.slice(0, o.limit ?? SEARCH_LIMIT).map(customerEntry),
    total: mine.length,
    hasHidden: hidden,
  };
}

export function searchProperties(o: {
  items: readonly ListedProperty[];
  words: readonly string[];
  myId: string | null;
  limit?: number;
}): SearchResult {
  const matched = o.items.filter((p) => o.words.every((w) => matchesPropertyListQuery(p, w)));
  const mine = matched.filter((p) => isPrivateOwn(p, o.myId) && !p.contractCompleted);
  const hidden = matched.some((p) => !isPrivateOwn(p, o.myId));
  return {
    target: "property",
    entries: mine.slice(0, o.limit ?? SEARCH_LIMIT).map(propertyEntry),
    total: mine.length,
    hasHidden: hidden,
  };
}

/** 화면에 보이고 기본으로 소리 내는 짧은 요약. 이름·주소·전화번호는 말하지 않는다 */
export function searchSummary(r: SearchResult, withNote = true): string {
  const label = LABEL[r.target];
  let base: string;
  if (r.total === 0) base = `찾는 ${label}이 없어요.`;
  else if (r.total <= r.entries.length) base = `${label} ${r.total}${COUNTER[r.target]}을 찾았어요.`;
  else base = `${label} ${r.total}${COUNTER[r.target]} 중 ${r.entries.length}${COUNTER[r.target]}만 보여 드려요. 나머지는 목록 화면에서 찾아 주세요.`;
  return withNote && r.hasHidden ? `${base} ${SEARCH_HIDDEN_NOTE}` : base;
}

/** 고객·매물을 함께 찾았을 때의 요약(공유 안내는 한 번만) */
export function searchSummaryAll(parts: readonly SearchResult[]): string {
  const text = parts.map((r) => searchSummary(r, false)).join(" ");
  return parts.some((r) => r.hasHidden) ? `${text} ${SEARCH_HIDDEN_NOTE}` : text;
}

export function searchListHref(target: SearchTarget): string {
  return LIST_HREF[target];
}
