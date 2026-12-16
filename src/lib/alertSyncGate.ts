/**
 * 내부 알림 동기화 조건 — 순수 판정.
 * - 매칭 알림은 인증된 매칭 풀이 실제로 로드된 뒤에만 동기화한다(일정·리스트 캐시 준비와 무관).
 *   풀이 null(미로드·조회 실패)과 빈 배열(실제로 없음)을 구분해, 실패를 빈 목록으로 오인해
 *   알림 기록이 비었다가 부활하는 일을 막는다.
 * - 공유 ID(팀원 항목) 동기화는 세 캐시가 모두 로드된 뒤에만 한다.
 * - 풀 데이터는 현재 계정의 것일 때만 쓴다(계정 전환 직후 이전 계정 데이터 차단).
 */
export function canSyncMatchAlerts(
  userId: string | null | undefined,
  pool: { customers: unknown[] | null; properties: unknown[] | null }
): boolean {
  return Boolean(userId) && pool.customers !== null && pool.properties !== null;
}

export function canSyncShareAlerts(
  userId: string | null | undefined,
  caches: { customers: unknown[] | null; properties: unknown[] | null; schedules: unknown[] | null }
): boolean {
  return (
    Boolean(userId) &&
    caches.customers !== null &&
    caches.properties !== null &&
    caches.schedules !== null
  );
}

/**
 * 공유 표시 이력의 '부재' 판단 — 현재 계정의 서버 전체 조회 성공본에서 항목이 없을 때만 true.
 * 미조회·실패·부분 목록·세션 복원본·로컬 수정본(verified=false)이거나 항목이 있으면 false(이력 보존).
 */
export function isShareHistoryAbsent(
  verified: boolean,
  list: ReadonlyArray<{ id: string }> | null,
  itemId: string
): boolean {
  return verified && list !== null && !list.some((x) => x.id === itemId);
}

/** 풀을 불러온 계정이 현재 계정과 같을 때만 데이터를 돌려준다. */
export function poolForUser<T>(
  ownerId: string | null,
  userId: string | null | undefined,
  data: T | null
): T | null {
  return ownerId !== null && ownerId === (userId ?? null) ? data : null;
}
