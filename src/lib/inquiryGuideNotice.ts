/**
 * 채팅 안내(8-18) — 계정별로 이 기기에서 마지막으로 보여 준 시각(숫자 하나)만 기록한다.
 * 최초 진입과 24시간이 지난 뒤 한 번 자동 표시하고, 목록·채팅방이 같은 기록을 공유한다.
 * 대화·연락처 등 다른 데이터는 저장하지 않는다.
 */

export const GUIDE_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const GUIDE_AUTO_HIDE_MS = 5_000;
export const GUIDE_SWIPE_UP_PX = 24;

export type GuideStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export function guideStorageKey(userId: string): string {
  return `inquiry_guide_shown_v1:${userId}`;
}

/** 기록이 없거나 읽을 수 없거나 시계가 거꾸로 갔으면 표시, 아니면 24시간 경과 시에만 표시 */
export function shouldShowGuide(lastShownAt: number | null, now: number): boolean {
  if (lastShownAt === null || !Number.isFinite(lastShownAt)) return true;
  if (lastShownAt > now) return true;
  return now - lastShownAt >= GUIDE_INTERVAL_MS;
}

export function readGuideShownAt(storage: GuideStorage | null | undefined, userId: string): number | null {
  if (!storage || !userId) return null;
  try {
    const raw = storage.getItem(guideStorageKey(userId));
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function writeGuideShownAt(storage: GuideStorage | null | undefined, userId: string, now: number): void {
  if (!storage || !userId) return;
  try {
    storage.setItem(guideStorageKey(userId), String(Math.floor(now)));
  } catch {
    /* 저장 실패 — 다음 진입에 다시 판단 */
  }
}

/** 위로 쓸어 올린 거리가 기준 이상이면 닫는다 */
export function shouldDismissOnSwipe(startY: number, currentY: number, threshold: number = GUIDE_SWIPE_UP_PX): boolean {
  return startY - currentY >= threshold;
}
