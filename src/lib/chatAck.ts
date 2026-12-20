/** 048의 UTC 마이크로초를 그대로 보존한다. 051과 동일한 정규형만 허용한다. */
import type { DeviceBannerHistory } from "@/lib/deviceBannerHistory";

export type ChatAckItem = { kind: "chat"; key: string };
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const CHAT_KEY = new RegExp(`^chat:(${UUID})@(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z)\\|(${UUID})$`);

export function parseChatEventKey(key: unknown) {
  const m = typeof key === "string" && CHAT_KEY.exec(key);
  if (!m || !Number.isFinite(Date.parse(m[2]))) return null;
  return { threadId: m[1], at: m[2], messageId: m[3] };
}

export function parseChatAckRequest(raw: unknown, max: number): string[] | null {
  const body = raw as { acks?: unknown } | null;
  if (!body || Object.keys(body).length !== 1 || !Array.isArray(body.acks) ||
      !body.acks.length || body.acks.length > max) return null;
  const keys = new Set<string>();
  for (const item of body.acks) {
    if (item?.kind !== "chat" || Object.keys(item).length !== 2 || !parseChatEventKey(item.key)) return null;
    keys.add(item.key);
  }
  return [...keys];
}

/** 마지막 위치로 범위를 추정하지 않는다. 각 방의 키는 서버가 순서대로 돌려준 실제 수신 건이다. */
export function validateChatKeys(threadId: string, keys: unknown, count: number, last?: { at: string; messageId: string }): keys is string[] {
  if (!Array.isArray(keys) || !last || keys.length !== count || !count) return false;
  const ids = new Set<string>();
  for (const [i, key] of keys.entries()) {
    const pos = parseChatEventKey(key);
    if (!pos || pos.threadId !== threadId || ids.has(pos.messageId) || (i && keys[i - 1] >= key)) return false;
    ids.add(pos.messageId);
  }
  return keys[count - 1] === `chat:${threadId}@${last.at}|${last.messageId}`;
}

/** 탭마다 수신 묶음이 달라도 각 메시지를 한 번만 표시한다. 겹치는 건만 빼고 나머지는 다시 예약한다. */
export async function reserveChatBatch(
  history: DeviceBannerHistory, uid: string, keys: readonly string[],
  local: Readonly<Record<string, number>>, consume: (shown: string[]) => void
): Promise<"reserved" | "busy" | "shown"> {
  const results = await Promise.all(keys.map(k => hasShownChat(local, k) ? "shown" as const : history.reserve(uid, k)));
  if (results.every(r => r === "reserved")) return "reserved";
  await Promise.all(keys.map((k, i) => results[i] === "reserved" && history.release(uid, k)));
  const shown = keys.filter((_, i) => results[i] === "shown");
  if (shown.length) consume(shown);
  return shown.length === keys.length ? "shown" : "busy";
}

export function hasShownChat(history: Readonly<Record<string, number>>, key: string) {
  if (Object.hasOwn(history, key)) return true;
  // 2-C의 방@로컬사건#원문시각|ID 중 대표 메시지만 식별할 수 있다.
  const pos = parseChatEventKey(key);
  return !!pos && Object.keys(history).some(id =>
    id.startsWith(`chat:${pos.threadId}@`) && id.endsWith(`#${pos.at}|${pos.messageId}`));
}
