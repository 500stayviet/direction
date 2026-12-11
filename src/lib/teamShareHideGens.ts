/** 서버·클라이언트 공용 순수 헬퍼 ("use client" 모듈과 분리) */
export type HideBucket = "customers" | "properties" | "schedules";

/**
 * 숨김 상태. customerGens 는 고객별 "숨긴 시점의 공유 세대(workspace_share_generation)".
 * 없거나 id가 빠져 있으면(레거시) 세대 0 으로 본다. 행의 세대가 더 크면(재공유) 다시 보인다.
 */
export type HideState = Record<HideBucket, string[]> & {
  customerGens?: Record<string, number>;
  /** 040 — 매물도 고객과 같은 규칙(숨긴 시점의 공유 세대). 없으면 세대 0 */
  propertyGens?: Record<string, number>;
};

export function sanitizeGens(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "number" && Number.isFinite(v) && v > 0) out[id] = Math.floor(v);
  }
  return out;
}

/** 두 세대 맵을 id별 최댓값으로 합친다(오래된 값이 새 세대를 덮지 못함). */
export function mergeGens(
  a: Record<string, number> | undefined,
  b: Record<string, number> | undefined
): Record<string, number> {
  const out: Record<string, number> = { ...sanitizeGens(a) };
  for (const [id, v] of Object.entries(sanitizeGens(b))) {
    out[id] = Math.max(out[id] ?? 0, v);
  }
  return out;
}

/** 숨김 목록 + 세대로 "이 행이 지금 숨김인가" 판단 (서버·클라이언트 공용) */
export function isHiddenByState(
  hides: HideState | null | undefined,
  bucket: HideBucket,
  id: string,
  generation = 0
): boolean {
  if (!hides || !id || !hides[bucket].includes(id)) return false;
  if (bucket === "schedules") return true;
  const gens = bucket === "customers" ? hides.customerGens : hides.propertyGens;
  return generation <= (gens?.[id] ?? 0);
}

/** 매칭 풀 한 행(고객·매물 공통)에서 숨김 판정에 필요한 값 */
export type HideFilterItem = {
  id: string;
  createdBy?: string;
  ownerUserId?: string;
  workspaceShared?: boolean;
  workspaceShareGeneration?: number;
};

/**
 * 내부 매칭 풀에서 "내가 숨긴 팀 공유 항목"을 뺀다 (상세·총수·알림이 같은 투영을 쓰도록 한 곳에 둔다).
 * - 조회자가 없거나 내 소유·팀 공유가 아닌 항목은 그대로 둔다(내 항목은 숨김 대상이 아니다).
 * - 숨기지 않은 항목뿐이면 원본 배열을 그대로 돌려준다(불필요한 재계산 방지).
 * - 원본 배열·항목은 바꾸지 않고 순서를 보존한다.
 */
export function filterHiddenFromPool<T extends HideFilterItem>(
  items: readonly T[],
  bucket: "customers" | "properties",
  viewerId: string | null | undefined,
  hides: HideState | null | undefined
): readonly T[] {
  if (!viewerId || !hides || hides[bucket].length === 0) return items;
  const hidden = new Set(hides[bucket]);
  let removed = false;
  const out = items.filter((item) => {
    if (!hidden.has(item.id)) return true;
    if ((item.ownerUserId ?? item.createdBy) === viewerId || item.workspaceShared !== true) return true;
    const drop = isHiddenByState(hides, bucket, item.id, item.workspaceShareGeneration ?? 0);
    if (drop) removed = true;
    return !drop;
  });
  return removed ? out : items;
}
