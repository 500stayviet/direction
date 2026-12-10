import {
  formatOwnMatchBadgeLabel,
  formatSiteMatchBadgeLabel,
} from "@/lib/alertLabels";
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

/**
 * 알림 문구 공통 formatter(8-21-6) — 앱 내부 카드와 OS 알림이 같은 문장을 쓴다.
 * 개인정보 보호: 고객명·전화번호·상세 주소·메시지 본문은 넣지 않는다(유형과 건수만).
 * 정확한 대상은 알림을 눌러 기존 카드·상세에서 확인한다.
 */
export type ShareAlertTab = "customers" | "properties" | "navi";

const SHARE_ALERT_NOUN: Record<ShareAlertTab, string> = {
  customers: "고객",
  properties: "매물",
  navi: "일정",
};

/** 체험(데모) 데이터로 만들어진 알림 — 실제 작업으로 오인하지 않도록 문구 앞에 붙인다 */
export function markDemoAlertText(text: string, isDemo: boolean): string {
  return isDemo ? `체험 · ${text}` : text;
}

/** 매칭 알림 본문 — 유형별 한 문장(이름·주소 없음) */
export function formatMatchAlertText(kind: MatchAlertKind): string {
  return kind === "newMatch" ? "공유된 새 매칭이 있어요." : "새 매칭이 있어요.";
}

/** 협력업체(외부 협업) 매칭 알림 문장 */
export function formatExternalMatchAlertText(): string {
  return "협력업체의 새 매칭이 있어요.";
}

/** 채팅 알림 문장 — 메시지 본문이 아니라 건수만 */
export function formatChatAlertText(added: number): string {
  return `새 채팅 메시지 ${added}건이 도착했어요.`;
}

/**
 * 호환용 시그니처 — 예전에는 고객명·주소를 본문에 넣었으나 개인정보 보호를 위해 유형 문장만 반환한다.
 * (인자는 호출부 호환을 위해 남겨 두며 문구에 사용하지 않는다.)
 */
export function formatMatchAlertBody(
  _customer: Customer,
  _property: ListedProperty,
  input?: { kind?: MatchAlertKind; side?: "customer" | "property" }
): string {
  return formatMatchAlertText(input?.kind ?? "match");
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

/** 팀공유 제목 — 무엇이 공유됐는지(고객·매물·일정) 제목에서 바로 알 수 있게 한다 */
export function formatShareAlertTitle(tab?: ShareAlertTab): string {
  return tab ? `현장동선 · 팀공유 ${SHARE_ALERT_NOUN[tab]}` : "현장동선 · 팀공유";
}

/** 팀공유 본문 — 고객·매물·일정 모두 같은 문장 틀, 이름·주소 없음 */
export function formatShareAlertBody(tab?: ShareAlertTab): string {
  if (!tab) return "팀원이 항목을 공유했어요.";
  return `팀원이 ${SHARE_ALERT_NOUN[tab]}을 공유했어요.`;
}

export function propertyBriefLine(property: ListedProperty): string {
  return property.address?.trim() || "";
}
