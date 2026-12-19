import { buildShareClaim, type ShareBannerClaim, type ShareBannerTab } from "@/lib/inAppBannerClaim";
import { isLegacyDemoId } from "@/lib/legacyDemoIds";

export type ShareAckItem = { kind: "share"; key: string };
export type ShareEvent = ShareBannerClaim & { key: string; unread: boolean; acked: boolean };

/** 기존 카드 ID에서 로컬 발생 시각만 뺀다. 항목 ID 자체에 ':'나 '@'가 있어도 보존한다. */
export function shareEventKey(c: ShareBannerClaim): string {
  return `share:${c.kind}:${c.ownerId.toLowerCase()}:g${c.generation}:${c.itemId}`;
}

export function parseShareEventKey(key: unknown): ShareBannerClaim | null {
  if (typeof key !== "string" || key.length > 300 || Array.from(key).some((ch) => ch.charCodeAt(0) < 32)) return null;
  const m = /^share:(customers|properties|navi):([^:]+):g(\d+):(.+)$/.exec(key);
  if (!m || isLegacyDemoId(m[4])) return null;
  const claim = buildShareClaim(m[1] as ShareBannerTab, m[4], { ownerId: m[2], generation: Number(m[3]) });
  return claim && shareEventKey(claim) === key ? claim : null;
}

export function parseShareAckRequest(raw: unknown, limit: number): ShareAckItem[] | null {
  if (!raw || typeof raw !== "object" || Object.keys(raw).length !== 1) return null;
  const { acks } = raw as { acks?: unknown };
  if (!Array.isArray(acks) || !acks.length || acks.length > limit) return null;
  const keys = new Set<string>();
  for (const item of acks) {
    if (!item || Object.keys(item).length !== 2 || item.kind !== "share" || !parseShareEventKey(item.key)) return null;
    keys.add(item.key);
  }
  return [...keys].map((key) => ({ kind: "share", key }));
}

/** 050의 단일 MVCC 스냅샷만 수용한다. 일부 응답을 빈 목록이나 새 기준으로 쓰지 않는다. */
export function parseShareSnapshot(raw: unknown): ShareEvent[] | null {
  if (!raw || typeof raw !== "object") return null;
  const { events, count } = raw as { events?: unknown; count?: unknown };
  if (!Array.isArray(events) || events.length !== count) return null;
  const result: ShareEvent[] = [];
  const seen = new Set<string>();
  for (const e of events) {
    const claim = parseShareEventKey(e?.key);
    if (!claim || seen.has(e.key) || typeof e.unread !== "boolean" || typeof e.acked !== "boolean") return null;
    seen.add(e.key);
    result.push({ ...claim, key: e.key, unread: e.unread, acked: e.acked });
  }
  return result;
}

export function hasShownShare(history: Record<string, number>, key: string): boolean {
  return Object.keys(history).some((id) =>
    id.startsWith(key + "@") && /^\d+$/.test(id.slice(key.length + 1)));
}
