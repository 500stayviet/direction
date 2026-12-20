import { ALERT_PREVIEW_HOST } from "./alertPreviewClient";
import { ALERT_D1_BUILD_ENABLED } from "./alertAcknowledgements";
import type { AlertTab } from "./teamAlerts";

// 별도 승인과 전환 기준 준비 전까지 기존 발송 경로만 사용한다.
export const RESHARE_PUSH_ENABLED = !!ALERT_PREVIEW_HOST ||
  (ALERT_D1_BUILD_ENABLED && process.env.NEXT_PUBLIC_RESHARE_PUSH_TEST_ENABLED === "1");
export const SHARE_WINDOW_MS = 60_000;

export type ShareIdentity = { tab: AlertTab; id: string; ownerId: string; generation: number };
export type ShareWatermarks = Record<string, number>;

export function shareScope({ tab, id, ownerId }: Omit<ShareIdentity, "generation">): string {
  return JSON.stringify([tab, ownerId, id]);
}

export function validGeneration(g: unknown): g is number {
  return typeof g === "number" && Number.isSafeInteger(g) && g >= 0;
}

// 기존 knownShare와 달리 실제 확인한 세대(또는 최초 목록 기준)까지만 제외한다.
export function shareWatermarks(...sources: unknown[]): { shareReadThrough?: ShareWatermarks } {
  const result: ShareWatermarks = {};
  for (const source of sources) {
    if (!source || typeof source !== "object") continue;
    for (const [key, value] of Object.entries(source)) {
      if (!validGeneration(value) || key.length > 512 || !key.startsWith("[")) continue;
      result[key] = Math.max(result[key] ?? 0, value);
    }
  }
  return Object.keys(result).length ? { shareReadThrough: result } : {};
}

export function shareWindow(now: number, previous?: number) {
  const replace = previous !== undefined && now >= previous && now - previous < SHARE_WINDOW_MS;
  return { start: replace ? previous : now, replace };
}

export type ShareDisplay = { tag: string; generation: number; replace: boolean };

// 태그에는 수신 계정 해시, 항목 범위 해시, 첫 발송 시각만 담는다.
export function closeConfirmedShares(
  list: readonly Notification[], account: string, through: Map<string, number>
) {
  for (const item of list) {
    const data = item.data;
    const match = /^rs2:([a-f0-9]{16}):([a-f0-9]{16}):\d+$/.exec(item.tag);
    if (data?.v != null || !match || match[1] !== account || data?.account !== account || !validGeneration(data.shareGeneration)) continue;
    if (data.shareGeneration <= (through.get(match[2]) ?? -1)) item.close();
  }
}
