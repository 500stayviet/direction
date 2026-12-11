/** 서버·클라이언트 공용 순수 헬퍼 ("use client" 모듈과 분리) */
export type HideBucket = "customers" | "properties" | "schedules";

/**
 * 숨김 상태. customerGens 는 고객별 "숨긴 시점의 공유 세대(workspace_share_generation)".
 * 없거나 id가 빠져 있으면(레거시) 세대 0 으로 본다. 행의 세대가 더 크면(재공유) 다시 보인다.
 */
export type HideState = Record<HideBucket, string[]> & {
  customerGens?: Record<string, number>;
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
  if (bucket !== "customers") return true;
  return generation <= (hides.customerGens?.[id] ?? 0);
}
