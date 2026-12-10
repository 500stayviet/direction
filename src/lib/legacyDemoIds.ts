/**
 * 체험 샘플 폐지(8-24) 일회성 호환 — 예전 상태(로컬/원격 알림·숨김)에 남은 샘플 흔적만 정확한 ID로 걸러낸다.
 * 접두어·부분 문자열로 판정하지 않는다(정상 항목 ID 보존). 샘플은 더 이상 생성되지 않으며 영구 기능이 아니다.
 */
export const LEGACY_DEMO_IDS: ReadonlySet<string> = new Set([
  "demo_cust_1",
  "demo_prop_1",
  "demo_sch_1",
  "demo_sch_prop_1a",
]);

export function isLegacyDemoId(id: string): boolean {
  return LEGACY_DEMO_IDS.has(id);
}

/** `customerId::propertyId` 쌍 키 — 어느 한쪽이 샘플 ID와 정확히 같으면 샘플 쌍 */
export function isLegacyDemoPairKey(key: string): boolean {
  const i = key.indexOf("::");
  if (i <= 0) return false;
  return isLegacyDemoId(key.slice(0, i)) || isLegacyDemoId(key.slice(i + 2));
}

/**
 * alertSince 키 — `share:<tab>:<id>` · `match|newMatch:c|p:<id>` · `match|newMatch:pair:<pair>` ·
 * `deadline:<tab>:<id>` 형태의 마지막 부분이 샘플 ID 또는 샘플 쌍일 때만 해당.
 */
export function isLegacyDemoSinceKey(key: string): boolean {
  const parts = key.split(":");
  if (parts.length < 3) return false;
  const tail = parts.slice(2).join(":");
  return isLegacyDemoId(tail) || isLegacyDemoPairKey(tail);
}
