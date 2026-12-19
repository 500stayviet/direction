import { customerListConditions, listCardBudgetText, propertyListConditions, conditionDetailText, type ListConditionRows } from "@/lib/listCardPresentation";
import { getCustomerMoveInListLabel, getPropertyMoveInLabel } from "@/lib/format";
import type { MatchAmountFilter } from "@/lib/matchAmountFilter";
import { groupedMatchesForCustomer, groupedMatchesForProperty } from "@/lib/matchDisplay";
import { isForeignTeamItem } from "@/lib/teamActionGuard";
import { agendaCustomerTitle } from "@/lib/scheduleAgenda";
import { visitPriceLabel } from "@/lib/visitScheduleProperties";
import type { Customer, ListedProperty } from "@/lib/types";

/** 불러오기 시트 탭. 매물은 match/mine/team, 고객은 match/mine/recent를 쓴다. */
export type LoadSheetTab = "match" | "mine" | "team" | "recent";
export const PROPERTY_LOAD_TABS: readonly LoadSheetTab[] = ["match", "mine", "team"];
export const CUSTOMER_LOAD_TABS: readonly LoadSheetTab[] = ["match", "mine", "recent"];
export const LOAD_TAB_LABEL: Record<LoadSheetTab, { property: string; customer: string }> = {
  match: { property: "매칭", customer: "매칭" },
  mine: { property: "내 매물", customer: "내 고객" },
  team: { property: "팀 공유", customer: "팀 공유" },
  recent: { property: "최근", customer: "최근" },
};

export type LoadRow = {
  id: string;
  /** 거래 배지(매물) 또는 이름 첫 글자(고객) */
  badge: string;
  title: string;
  sub: string;
  price: string;
  note: string;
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
  const address = (p.address ?? "").trim();
  const area = p.roomType === "토지" ? p.landArea : p.usableArea ?? p.buildingArea ?? p.landArea;
  const move = getPropertyMoveInLabel(p);
  return {
    id: p.id,
    badge: p.dealType || "매물",
    title: address || "주소 미입력",
    sub: [p.buildingName, p.roomNo, p.roomType, area != null && area > 0 ? `${area}평` : ""].map(v => (v ?? "").toString().trim()).filter(Boolean).join(" · "),
    price: visitPriceLabel(p),
    note: [moveInNote(move), ...positiveNotes(propertyListConditions(p))].filter(Boolean).join(" · "),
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

/** 매물 불러오기 탭별 목록. 매칭은 기존 groupedMatchesForCustomer 결과(제외 반영)를 그대로 쓴다. */
export function propertyLoadTabs(input: PropertyLoadInput): Record<"match" | "mine" | "team", ListedProperty[]> {
  const { properties, customer, userId, excluded, filter } = input;
  const unique = [...new Map(properties.map(p => [p.id, p])).values()];
  return {
    match: customer ? groupedMatchesForCustomer(customer, unique, userId, filter, excluded).ownAll : [],
    mine: unique.filter(p => !isTeam(p, userId)),
    team: unique.filter(p => isTeam(p, userId)),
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
    match: property ? groupedMatchesForProperty(property, unique, userId, filter, excluded).ownAll : [],
    mine: unique.filter(c => !isTeam(c, userId)),
    recent: [...unique].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")),
  };
}
