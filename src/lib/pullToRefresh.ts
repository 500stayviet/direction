/** 목록 '당겨서 새로고침'의 판정(화면과 분리한 순수 계산) */

/** 이만큼 움직인 뒤 방향을 정한다. 카드 밀기(SwipeRevealRow)와 같은 값 */
export const PULL_LOCK_PX = 6;
/** 놓았을 때 새로고침하는 당김 높이(화면에 보이는 높이) */
export const PULL_TRIGGER_PX = 56;
export const PULL_MAX_PX = 80;
/** 손가락 이동의 절반만 따라온다 */
const PULL_RATIO = 0.5;

/** 처음 움직인 방향. 아래로 뚜렷하게 당길 때만 pull이고, 가로·위쪽은 other(그 터치가 끝날 때까지 관여하지 않음) */
export function pullIntent(dx: number, dy: number): "wait" | "pull" | "other" {
  if (Math.abs(dx) < PULL_LOCK_PX && Math.abs(dy) < PULL_LOCK_PX) return "wait";
  return dy > Math.abs(dx) * 1.2 ? "pull" : "other";
}

export function pullHeight(dy: number): number {
  return Math.max(0, Math.min(PULL_MAX_PX, Math.round(dy * PULL_RATIO)));
}

export const shouldRefresh = (height: number): boolean => height >= PULL_TRIGGER_PX;

type LoadResult = { ok: boolean; stale?: boolean };

/**
 * 목록을 다시 불러온다. 조회 중 저장·실시간 변경이 있어 버려진 응답(stale)은 한 번 더 조회한다.
 * 실패·시간 초과는 false. 기존 목록은 그대로 둔다.
 */
export async function runPullRefresh(load: () => Promise<LoadResult>, timeoutMs = 15_000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  const run = async () => {
    const first = await load();
    if (first.ok || !first.stale) return first.ok;
    return (await load()).ok;
  };
  try {
    return await Promise.race([run().catch(() => false), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
