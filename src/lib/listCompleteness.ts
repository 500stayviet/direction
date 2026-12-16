/**
 * 서버 전체 목록의 완전성·공유 세대 해석 — 부수 효과 없는 순수 함수(storage.ts 와 단위 테스트가 함께 쓴다).
 */

/** 응답이 정확한 전체 건수(count=exact)를 모두 담았는가 — 건수를 모르면(null·undefined) 완전하다고 보지 않는다 */
export function isFullResponse(count: number | null | undefined, received: number): boolean {
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 && received >= count;
}

/**
 * 서버가 준 공유 세대 — 0 은 038·040 이전부터 공유된 행의 유효한 값이고, 필드가 없거나 형식이 다르면 undefined(미확정).
 * 배너 선점은 미확정 값으로 하지 않는다.
 */
export function rowShareGenerationOrUndefined(row: {
  workspace_share_generation?: number | string | null;
}): number | undefined {
  const v = row.workspace_share_generation;
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}
