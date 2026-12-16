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

/** 건수 — 유효한 양의 정수만, 아니면 1 */
export function safeAlertCount(n: unknown): number {
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : 1;
}

const MAX_SHOP_NAME_CHARS = 30;

/**
 * 알림 제목에 쓸 상대 업체명 — 문자열만, 제어문자·연속 공백 정리, 너무 길면 줄임. 비어 있으면 undefined(제목은 종류만).
 * 개인 이름·원본 ID 로 대체하지 않는다. React 가 텍스트로 그리므로 HTML 이 아니다.
 */
export function cleanAlertShopName(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  // 제어문자·보이지 않는 서식 문자(0-31, 127, 0x200b-0x200f, 0x202a-0x202e)는 공백으로
  const spaced = [...raw]
    .map((ch) => {
      const c = ch.codePointAt(0) ?? 0;
      const bad = c < 32 || c === 127 || (c >= 0x200b && c <= 0x200f) || (c >= 0x202a && c <= 0x202e);
      return bad ? " " : ch;
    })
    .join("");
  const cleaned = spaced.replace(/\s+/g, " ").trim();
  if (!cleaned) return undefined;
  const chars = [...cleaned];
  return chars.length > MAX_SHOP_NAME_CHARS ? `${chars.slice(0, MAX_SHOP_NAME_CHARS).join("")}…` : cleaned;
}

/** 내부 매칭 제목 — 내 고객·매물끼리는 '내매칭', 사이트내 공유 건은 '내매칭 · 사이트내' */
export function formatMatchAlertTitle(kind: MatchAlertKind): string {
  return kind === "newMatch" ? "내매칭 · 사이트내" : "내매칭";
}

/** 협업(외부) 매칭 제목 — 상대 업체명이 있으면 함께, 없으면 종류만 */
export function formatExternalMatchAlertTitle(shopName?: unknown): string {
  const name = cleanAlertShopName(shopName);
  return name ? `협업매칭 · ${name}` : "협업매칭";
}

/** 채팅 제목 — 상대 업체명이 있으면 함께, 없으면 종류만 */
export function formatChatAlertTitle(shopName?: unknown): string {
  const name = cleanAlertShopName(shopName);
  return name ? `채팅 · ${name}` : "채팅";
}

/**
 * 알림 문구 공통 formatter(8-21-6) — OS 알림 기본 문장과 앱 내부 알림의 공유·채팅 문장. 앱 내부 매칭은 대상별 설명을 별도로 쓴다.
 * 개인정보 보호: 고객명·전화번호·상세 주소·메시지 본문은 넣지 않는다(유형과 건수만).
 * 정확한 대상은 알림을 눌러 기존 카드·상세에서 확인한다.
 */
export type ShareAlertTab = "customers" | "properties" | "navi";

const SHARE_ALERT_NOUN: Record<ShareAlertTab, string> = {
  customers: "고객",
  properties: "매물",
  navi: "일정",
};

/** 매칭 알림 본문 — 유형 구분은 제목이 하고, 본문은 건수만(이름·주소 없음) */
export function formatMatchAlertText(_kind?: MatchAlertKind, count = 1): string {
  return `새로운 매칭 ${safeAlertCount(count)}건이 있어요.`;
}

/** 협력업체(외부 협업) 매칭 알림 문장 */
export function formatExternalMatchAlertText(count = 1): string {
  return `새로운 매칭 ${safeAlertCount(count)}건이 있어요.`;
}

/** 채팅 알림 문장 — 메시지 본문이 아니라 건수만 */
export function formatChatAlertText(added: number): string {
  return `새 메시지 ${safeAlertCount(added)}건이 도착했어요.`;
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
  if (tab === "navi") return `/schedules?scrollShare=${entityId}`;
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
  return tab ? `팀공유 ${SHARE_ALERT_NOUN[tab]}` : "팀공유";
}

/** 팀공유 본문 — 고객·매물·일정 모두 같은 문장 틀, 이름·주소 없음 */
export function formatShareAlertBody(tab?: ShareAlertTab, count = 1): string {
  const n = safeAlertCount(count);
  if (!tab) return `팀원이 항목 ${n}건을 공유했어요.`;
  return `팀원이 ${SHARE_ALERT_NOUN[tab]} ${n}건을 공유했어요.`;
}

export function propertyBriefLine(property: ListedProperty): string {
  return property.address?.trim() || "";
}
