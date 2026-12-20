/**
 * 내부 매칭(match / newMatch) 확인 — 2-D1 순수 로직(서버·브라우저·단위 테스트 공용).
 * - 확인 단위는 기존 `pair:고객ID::매물ID` 쌍. 서버 권한 검사는 종류(match/newMatch)별로 독립이지만,
 *   기기 표시 이력은 종류·방향·발생 시각과 무관하게 쌍 하나가 한 건이다.
 * - 본문·연락처·이름은 다루지 않는다. 요청은 종류와 고객·매물 UUID 만 갖는다.
 * - 외부 협업·공유·채팅·일정·푸시는 이 모듈의 대상이 아니다(2-D2 이후).
 */
import { parseChatEventKey } from "@/lib/chatAck";
import { ACK_MAX_ITEMS, isAckUuid, pairEventKey, type InternalAckKind } from "@/lib/alertAcknowledgements";
import { bannerKeyOfAlertId, pairKeyOfBannerKey } from "@/lib/matchBannerHistory";
import { parseMatchPairKey } from "@/lib/alertMessaging";

export type { InternalAckKind } from "@/lib/alertAcknowledgements";
export type InternalAckItem = { kind: InternalAckKind; customerId: string; propertyId: string };

export function isInternalAckKind(v: unknown): v is InternalAckKind {
  return v === "match" || v === "newMatch";
}

/** 이 카드가 D1 내부 매칭 경로 대상인가 — 협업(ext:)·공유·채팅은 아니다 */
export function isInternalAckCard(card: { kind: string; bannerKey?: string | null }): boolean {
  return isInternalAckKind(card.kind) && pairKeyOfBannerKey(card.bannerKey ?? null) !== null;
}

/** 쌍 키 → 확인 요청 항목(UUID 가 아니면 null — 레거시·잘못된 키는 확인하지 않는다) */
export function internalAckItemOf(kind: InternalAckKind, pairKey: string): InternalAckItem | null {
  const parsed = parseMatchPairKey(pairKey);
  if (!parsed || !isAckUuid(parsed.customerId) || !isAckUuid(parsed.propertyId)) return null;
  return { kind, customerId: parsed.customerId.toLowerCase(), propertyId: parsed.propertyId.toLowerCase() };
}

export type ParsedInternalAckRequest =
  | { ok: true; items: InternalAckItem[] }
  | { ok: false; reason: "shape" | "count" | "item" | "kind" };

function hasOnlyKeys(o: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(o).every((k) => keys.includes(k));
}

/** 합성·내부·협업·팀 공유는 각각 독립 검증한다. 종류를 섞은 요청은 거절한다. */
export function classifyAckRequest(raw: unknown): "synthetic" | "internal" | "external" | "share" | "chat" | "invalid" {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "invalid";
  const acks = (raw as { acks?: unknown }).acks;
  if (!Array.isArray(acks) || acks.length === 0) return "invalid";
  let mode: "synthetic" | "internal" | "external" | "share" | "chat" | undefined;
  for (const a of acks) {
    const kind = a && typeof a === "object" ? (a as { kind?: unknown }).kind : undefined;
    const group = kind === "chat" && parseChatEventKey(a.key) ? "chat" : isInternalAckKind(kind) ? "internal" : kind === "external" || kind === "share" || kind === "synthetic" ? kind : null;
    if (!group) return "invalid";
    if (mode && mode !== group) return "invalid";
    mode = group;
  }
  return mode ?? "invalid";
}

/** 요청 본문 검증 — 알 수 없는 키(다른 사용자 지정 등)는 거절하고 같은 사건의 중복은 하나로 합친다 */
export function parseInternalAckRequest(raw: unknown): ParsedInternalAckRequest {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "shape" };
  const top = raw as Record<string, unknown>;
  if (!hasOnlyKeys(top, ["acks"]) || !Array.isArray(top.acks)) return { ok: false, reason: "shape" };
  if (top.acks.length < 1 || top.acks.length > ACK_MAX_ITEMS) return { ok: false, reason: "count" };
  const seen = new Set<string>();
  const items: InternalAckItem[] = [];
  for (const entry of top.acks) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return { ok: false, reason: "item" };
    const o = entry as Record<string, unknown>;
    if (!hasOnlyKeys(o, ["kind", "customerId", "propertyId"])) return { ok: false, reason: "item" };
    if (!isInternalAckKind(o.kind)) return { ok: false, reason: "kind" };
    if (!isAckUuid(o.customerId) || !isAckUuid(o.propertyId)) return { ok: false, reason: "item" };
    const key = `${o.kind}|${pairEventKey(o.customerId, o.propertyId)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ kind: o.kind, customerId: o.customerId.toLowerCase(), propertyId: o.propertyId.toLowerCase() });
  }
  return { ok: true, items };
}

/** 응답·상태에서 쓰는 항목 식별자 — 전송 대기 키(internalOutboxKey)와 같은 형식 */
export function internalResultKey(item: InternalAckItem): string {
  return `${item.kind}|${pairEventKey(item.customerId, item.propertyId)}`;
}

/** 확인 사건 키(`pair:고객::매물`) 목록 → 쌍 키(`고객::매물`) 집합. 형식이 다른 키는 무시한다 */
export function pairsFromEventKeys(eventKeys: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const k of eventKeys) {
    const pair = pairKeyOfBannerKey(k);
    if (pair) out.add(pair);
  }
  return out;
}

export function addedPairs(prev: ReadonlySet<string>, next: ReadonlySet<string>): string[] {
  return [...next].filter((k) => !prev.has(k));
}

/**
 * 이 기기에서 실제로 표시했던(2-C 이전 로컬 표시 이력) 같은 쌍의 카드가 있는지 — 이 기기 승계 근거.
 * 계정 공통 선점 기록(matchBanner.shown)은 이 기기의 노출 이력이 아니므로 여기서 보지 않는다.
 */
export function hasLocalShownForPair(history: Readonly<Record<string, number>>, bannerKey: string): boolean {
  for (const id of Object.keys(history)) if (bannerKeyOfAlertId(id) === bannerKey) return true;
  return false;
}

export type InternalAdmissionInput = {
  /** 확인 동기화가 서버와 맞춰져 있는가(시작 직후·복귀 중이면 false) */
  ready: boolean;
  /** 이 사건이 이미 확인됐는가(서버 확정 또는 전송 대기) */
  acked: boolean;
  /** 후보가 지금도 유효한가(읽음·해제·교체·숨김으로 사라지지 않았는가) */
  stillCandidate: boolean;
  /** 인증 세대가 예약 때와 같은가 */
  sameEpoch: boolean;
  /** 이 기기에서 이미 표시했는가(기기 이력·2-C 이전 로컬 이력 승계) */
  shownOnDevice: boolean;
  /** 같은 탭에 같은 쌍의 다른 종류 카드가 이미 입장했거나 확정 중인가(기기 이력은 쌍당 1건) */
  duplicateInTab?: boolean;
};

/**
 * 입장 판정 — drop: 표시하지 않고 거둔다(확인·표시 이력은 만들지 않는다) / wait: 서버와 맞춘 뒤 다시 판단 / proceed: 예약·입장 진행.
 * 오래된 후보를 동기화 전에 입장시키지 않는다.
 */
export function decideInternalAdmission(i: InternalAdmissionInput): "drop" | "wait" | "proceed" {
  if (!i.stillCandidate || !i.sameEpoch) return "drop";
  if (i.acked) return "drop";
  if (!i.ready) return "wait";
  if (i.shownOnDevice || i.duplicateInTab) return "drop";
  return "proceed";
}
