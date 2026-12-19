import type { ExternalAlertPair } from "@/lib/externalMatchAlerts";

/** 기준 ID는 앱 생성 문자열 또는 UUID다. 공개 ID의 대소문자를 그대로 보존한다. */
export function parseExternalEventKey(key: unknown): ExternalAlertPair | null {
  if (typeof key !== "string") return null;
  const m = /^ext:(customer|property):([A-Za-z0-9_-]{1,128}):(nm_([cp])_[A-Za-z0-9_-]{32})$/.exec(key);
  if (!m || m[4] !== (m[1] === "customer" ? "p" : "c")) return null;
  return { baseKind: m[1] as ExternalAlertPair["baseKind"], baseId: m[2], publicId: m[3] };
}

export type ExternalAckItem = { kind: "external"; key: string };

export function parseExternalAckRequest(raw: unknown, limit: number): ExternalAckItem[] | null {
  if (!raw || typeof raw !== "object" || Object.keys(raw).length !== 1) return null;
  const items = (raw as { acks?: unknown }).acks;
  if (!Array.isArray(items) || !items.length || items.length > limit) return null;
  const keys = new Set<string>();
  for (const item of items) {
    if (!item || item.kind !== "external" || Object.keys(item).length !== 2 || !parseExternalEventKey(item.key)) return null;
    keys.add(item.key);
  }
  return Array.from(keys, (key) => ({ kind: "external", key }));
}
