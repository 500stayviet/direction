import {
  formatOwnMatchBadgeLabel,
  formatSiteMatchBadgeLabel,
} from "@/lib/alertLabels";
import { resolveMatchAgencyContact } from "@/lib/matchAgencyContact";
import { formatPreferredLocationLabel } from "@/lib/preferredLocation";
import type { Customer, ListedProperty } from "@/lib/types";

export type MatchAlertKind = "match" | "newMatch";

export function matchPairKey(customerId: string, propertyId: string): string {
  return `${customerId}::${propertyId}`;
}

export function parseMatchPairKey(
  key: string
): { customerId: string; propertyId: string } | null {
  const i = key.indexOf("::");
  if (i <= 0) return null;
  const customerId = key.slice(0, i);
  const propertyId = key.slice(i + 2);
  if (!customerId || !propertyId) return null;
  return { customerId, propertyId };
}

export function formatMatchAlertTitle(
  kind: MatchAlertKind,
  count = 1
): string {
  const label =
    kind === "newMatch"
      ? formatSiteMatchBadgeLabel(count)
      : formatOwnMatchBadgeLabel(count);
  return `현장동선 · ${label}`;
}

export function formatMatchAlertBody(
  customer: Customer,
  property: ListedProperty,
  input?: { kind?: MatchAlertKind; side?: "customer" | "property" }
): string {
  const kind = input?.kind ?? "match";
  if (kind === "newMatch") {
    const side = input?.side ?? "customer";
    const partnerEntity = side === "customer" ? property : customer;
    const agency = resolveMatchAgencyContact(partnerEntity);
    const head = agency.dong
      ? `${agency.shopName} · ${agency.dong}`
      : agency.shopName;
    if (side === "customer") {
      const addr = property.address?.trim() || "";
      const pLabel = addr || property.roomType?.trim() || "매물";
      return `${head} · ${pLabel}`;
    }
    const pref =
      formatPreferredLocationLabel(customer) ||
      customer.dealType?.trim() ||
      "매칭 조건";
    return `${head} · ${pref}`;
  }
  const cName = customer.name?.trim() || "고객";
  const addr = property.address?.trim() || "";
  const pLabel = addr || property.roomType?.trim() || "매물";
  return `${cName} · ${pLabel}`;
}

export function deepLinkForMatchPair(
  customerId: string,
  propertyId: string,
  prefer: "customer" | "property" = "customer"
): string {
  // 대상 식별 정보(match)는 상세가 현재 매칭 결과에서 확인한다. 옛 링크(scrollMatch만)도 계속 동작한다.
  if (prefer === "property") {
    return `/properties/${propertyId}?scrollMatch=1&match=${encodeURIComponent(customerId)}`;
  }
  return `/customers/${customerId}?scrollMatch=1&match=${encodeURIComponent(propertyId)}`;
}

/** 팀공유 알람 — 리스트에서 카드 반짝임까지. 탭(상세 진입) 시 markShareSeen */
export function deepLinkForShareAlert(
  tab: "customers" | "properties" | "navi",
  entityId: string
): string {
  if (tab === "navi") return `/navi?scrollShare=${entityId}`;
  return `/${tab}?scrollShare=${entityId}`;
}

export function sharePairKey(
  tab: "customers" | "properties" | "navi",
  entityId: string
): string {
  return `share:${tab}:${entityId}`;
}

export function formatShareAlertTitle(): string {
  return "현장동선 · 팀공유";
}

export function formatShareAlertBody(label: string): string {
  return label.trim() || "팀에서 공유한 항목";
}

export function propertyBriefLine(property: ListedProperty): string {
  return property.address?.trim() || "";
}
