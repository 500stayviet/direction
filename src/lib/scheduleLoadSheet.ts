import { customerListConditions, listCardBudgetText, conditionDetailText, type ListConditionRows } from "@/lib/listCardPresentation";
import { getCustomerMoveInListLabel } from "@/lib/format";
import type { MatchAmountFilter } from "@/lib/matchAmountFilter";
import { groupedMatchesForCustomer, groupedMatchesForProperty } from "@/lib/matchDisplay";
import { isForeignTeamItem } from "@/lib/teamActionGuard";
import { agendaCustomerTitle } from "@/lib/scheduleAgenda";
import { propertyAddressView } from "@/lib/propertyRoomNo";
import { normalizeRoomType } from "@/lib/constants";
import { schedulePropertyPrice } from "@/lib/visitScheduleProperties";
import type { Customer, ListedProperty } from "@/lib/types";

/** 불러오기 시트 탭. 매물은 match/mine, 고객은 match/mine/recent를 쓴다. */
export type LoadSheetTab = "match" | "mine" | "recent";
export const PROPERTY_LOAD_TABS = ["match", "mine"] as const;
export const CUSTOMER_LOAD_TABS: readonly LoadSheetTab[] = ["match", "mine", "recent"];
export const LOAD_TAB_LABEL: Record<LoadSheetTab, { property: string; customer: string }> = {
  match: { property: "매칭", customer: "매칭" },
  mine: { property: "내 매물", customer: "내 고객" },
  recent: { property: "최근", customer: "최근" },
};

export type LoadRow = {
  id: string;
  /** 거래 배지(매물) 또는 이름 첫 글자(고객) */
  badge: string;
  title: string;
  sub: string;
  price: string;
  note?: string;
  author?: string;
  team: boolean;
};

const ownerOf = (x: { ownerUserId?: string; createdBy?: string }) => x.ownerUserId || x.createdBy;
const isTeam = (x: { ownerUserId?: string; createdBy?: string }, userId: string | null | undefined) => isForeignTeamItem(ownerOf(x), userId);

/** 기본 탭: 상대(고객/매물)가 이미 골라졌으면 매칭, 아니면 내 것. */
export function defaultLoadTab(counterpartSelected: boolean): LoadSheetTab {
  return counterpartSelected ? "match" : "mine";
}

/** 입주 정보가 없으면 "-"가 돌아오므로 빈 값으로 본다. */
const moveInNote = (label: string) => (label && label !== "-" ? `입주 ${label}` : "");

const positiveNotes =(rows: ListConditionRows) =>
  rows.flat().filter(c => c.tone === "yes").map(conditionDetailText);

export function propertyLoadRow(p: ListedProperty, userId: string | null | undefined): LoadRow {
  const { base, detail } = propertyAddressView(p);
  return {
    id: p.id,
    badge: p.dealType || "매물",
    title: base || "주소 미입력",
    sub: [detail, normalizeRoomType(p.roomType) ?? p.roomType].filter(Boolean).join(" · "),
    price: schedulePropertyPrice(p),
    author: isTeam(p, userId) ? p.createdByName?.trim() : undefined,
    team: isTeam(p, userId),
  };
}

export function customerLoadRow(c: Customer, userId: string | null | undefined): LoadRow {
  const name = (c.name ?? "").trim();
  const regions = (c.preferredDongs ?? []).map(v => v.split("|").pop() ?? "").filter(Boolean);
  const move = getCustomerMoveInListLabel(c);
  return {
    id: c.id,
    badge: name.slice(0, 1) || "?",
    title: agendaCustomerTitle(name,c.phone),
    sub: [name ? (c.phone ?? "").trim() || "전화번호 없음" : "", c.roomType, (regions.length ? regions : c.preferredGus ?? []).join("·")].filter(Boolean).join(" · "),
    price: listCardBudgetText(c),
    note: [moveInNote(move), ...positiveNotes(customerListConditions(c))].filter(Boolean).join(" · "),
    author: isTeam(c, userId) ? c.createdByName?.trim() : undefined,
    team: isTeam(c, userId),
  };
}

const digits = (v: string) => v.replace(/\D/g, "");
const norm = (v: string) => v.replace(/\s+/g, "").toLowerCase();

/** 매물 검색: 주소·건물명. */
export function propertyMatchesQuery(p: ListedProperty, query: string): boolean {
  const q = norm(query);
  if (!q) return true;
  return norm(`${p.address ?? ""}${p.buildingName ?? ""}`).includes(q);
}

/** 고객 검색: 이름·전화번호(숫자만 비교). */
export function customerMatchesQuery(c: Customer, query: string): boolean {
  const q = norm(query);
  if (!q) return true;
  if (norm(c.name ?? "").includes(q)) return true;
  const d = digits(query);
  return d.length > 0 && digits(c.phone ?? "").includes(d);
}

export type PropertyLoadInput = {
  properties: ListedProperty[];
  customer?: Customer;
  userId: string | null | undefined;
  excluded?: ReadonlySet<string>;
  filter?: MatchAmountFilter | null;
};

// ownAll은 내 항목과 공유받은 팀 항목을 모두 포함한다. 각 그룹 내 매칭 순서는 유지한다.
function mineFirst<T extends Customer | ListedProperty>(items:T[], userId:string|null|undefined) {
  return [...items].sort((a,b) => Number(isTeam(a,userId)) - Number(isTeam(b,userId)));
}

/** 매물 불러오기 탭별 목록. 매칭은 기존 groupedMatchesForCustomer 결과(제외 반영)를 그대로 쓴다. */
export function propertyLoadTabs(input: PropertyLoadInput): Record<"match" | "mine", ListedProperty[]> {
  const { properties, customer, userId, excluded, filter } = input;
  const unique = [...new Map(properties.map(p => [p.id, p])).values()];
  return {
    match: customer ? mineFirst(groupedMatchesForCustomer(customer, unique, userId, filter, excluded).ownAll, userId) : [],
    mine: unique.filter(p => !isTeam(p, userId)),
  };
}

export type CustomerLoadInput = {
  customers: Customer[];
  property?: ListedProperty;
  userId: string | null | undefined;
  excluded?: ReadonlySet<string>;
  filter?: MatchAmountFilter | null;
};

/** 고객 불러오기 탭별 목록. "최근"은 updatedAt 최신순(새 저장 없음). */
export function customerLoadTabs(input: CustomerLoadInput): Record<"match" | "mine" | "recent", Customer[]> {
  const { customers, property, userId, excluded, filter } = input;
  const unique = [...new Map(customers.map(c => [c.id, c])).values()];
  return {
    match: property ? mineFirst(groupedMatchesForProperty(property, unique, userId, filter, excluded).ownAll, userId) : [],
    mine: unique.filter(c => !isTeam(c, userId)),
    recent: [...unique].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")),
  };
}
