/**
 * 열린 매칭 목록의 최신성 — 상태 변경 알림, 오래된 응답 차단, 대상 가용성 판정(순수 로직).
 */

export type MatchPoolEvent =
  | { type: "changed" }
  | { type: "removed"; table: "customers" | "listed_properties"; id: string };

const listeners = new Set<(e: MatchPoolEvent) => void>();
let poolRevision = 0;

export function getMatchPoolRevision(): number {
  return poolRevision;
}

export function subscribeMatchPoolEvents(fn: (e: MatchPoolEvent) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emitMatchPoolEvent(e: MatchPoolEvent) {
  poolRevision += 1;
  listeners.forEach((fn) => fn(e));
}

/**
 * 목록 매칭 숫자 폐기 신호 — 풀 갱신 이벤트와 달리 세대·재조회를 만들지 않는다(재요청 루프 방지).
 * - "auth": 내부 매칭 풀·외부 조회의 확인된 401. 이후 풀 조회가 성공하기 전에는 이전 풀을 확정값으로 쓰지 않는다.
 * - "access": 공유 해제·권한 범위 변경.
 */
export type MatchCountsDiscardReason = "auth" | "access";
const discardListeners = new Set<(reason: MatchCountsDiscardReason) => void>();
let authLossGen = 0;

export function getMatchPoolAuthLossGen(): number {
  return authLossGen;
}

export function subscribeMatchCountsDiscard(fn: (reason: MatchCountsDiscardReason) => void): () => void {
  discardListeners.add(fn);
  return () => {
    discardListeners.delete(fn);
  };
}

export function emitMatchCountsDiscard(reason: MatchCountsDiscardReason) {
  if (reason === "auth") authLossGen += 1;
  discardListeners.forEach((fn) => fn(reason));
}

/** 가장 마지막에 시작한 요청의 응답만 반영하도록 하는 토큰 — 오래된 응답이 제거된 카드를 되살리지 못하게 한다. */
export function createLatestGuard() {
  let latest = 0;
  return {
    next(): number {
      latest += 1;
      return latest;
    },
    isLatest(token: number): boolean {
      return token === latest;
    },
  };
}

/** 실시간 행 변경이 매칭 목록에서 카드를 즉시 빼야 하는 변경인지(삭제·계약완료). 비공개 철회·광고 종료는 별도 단계. */
export function isRemovalChange(input: {
  eventType: string;
  deletedAt?: string | null;
  payload?: unknown;
}): boolean {
  if (input.eventType.toUpperCase() === "DELETE") return true;
  if (input.deletedAt) return true;
  const p = input.payload;
  return !!p && typeof p === "object" && (p as { contractCompleted?: unknown }).contractCompleted === true;
}

export function dropIds<T extends { id: string }>(items: T[], id: string): T[] {
  return items.some((x) => x.id === id) ? items.filter((x) => x.id !== id) : items;
}

/** 풀에서 지금도 조회 가능한(삭제·계약완료 아님) ID */
export function availableIdSet<T extends { id: string; contractCompleted?: boolean }>(
  items: T[] | null
): Set<string> | undefined {
  if (!items) return undefined;
  return new Set(items.filter((x) => !x.contractCompleted).map((x) => x.id));
}

export type CardCheck = "ok" | "gone" | "error";

/**
 * 카드를 누를 때 최신 풀로 상태 확인. 조회 자체가 실패하면 철회로 단정하지 않는다.
 */
export function checkCardAvailability<T extends { id: string; contractCompleted?: boolean }>(
  fresh: { ok: true; items: T[] } | { ok: false },
  id: string
): CardCheck {
  if (!fresh.ok) return "error";
  const found = fresh.items.find((x) => x.id === id);
  return found && !found.contractCompleted ? "ok" : "gone";
}

/**
 * 알림으로 들어온 대상의 조회 가능 여부.
 * - 풀이 아직 준비되지 않았으면(로딩·일시 오류) 판단하지 않는다("unknown").
 * - 대상 ID가 있으면 자동 결과의 적격 목록에 있는지, 없는 옛 링크(scrollMatch만)는 목록이 비었는지 본다.
 * - 내가 제외한 쌍도 적격 목록에는 남아 있어 "조회 불가"로 오인하지 않는다.
 */
export function judgeAlertTarget(input: {
  poolReady: boolean;
  targetId: string | null;
  wantScroll: boolean;
  eligibleIds: string[];
}): "ok" | "unavailable" | "unknown" | "none" {
  if (!input.poolReady) return "unknown";
  if (input.targetId) return input.eligibleIds.includes(input.targetId) ? "ok" : "unavailable";
  if (input.wantScroll) return input.eligibleIds.length === 0 ? "unavailable" : "ok";
  return "none";
}

// ─────────────────────────────────────────────
// 4-보완: 오류 구별 · 세대 관리 · 이벤트 없는 변경 감지
// ─────────────────────────────────────────────

/** reason: 호출부가 실패 종류를 구별할 때 쓰는 선택 값(예: 철회·인증 실패·일시 오류) */
export type PoolLoadResult<S> = { ok: true; data: S } | { ok: false; reason?: string };

export type PoolRefreshResult<S> =
  | { status: "applied"; data: S }
  /** 응답이 오는 사이 더 새로운 요청·제거 이벤트로 세대가 바뀜 — 이 응답은 쓰지 않는다 */
  | { status: "stale" }
  /** 서버·네트워크 오류 — 최신 세대의 실패만 여기에 온다. 기존 목록을 그대로 둔다 */
  | { status: "error"; reason?: string };

/**
 * 매칭 풀 읽기 세대 관리. 가장 마지막에 시작한 요청의 응답만 반영한다.
 * invalidate()는 진행 중인 모든 응답을 무효화한다(제거 이벤트 등).
 */
export function createPoolRefresher<S>(
  load: (options?: { force?: boolean }) => Promise<PoolLoadResult<S>>,
  apply: (data: S) => void
) {
  const guard = createLatestGuard();
  return {
    invalidate() {
      guard.next();
    },
    async refresh(options?: { force?: boolean }): Promise<PoolRefreshResult<S>> {
      const token = guard.next();
      let result: PoolLoadResult<S>;
      try {
        result = await load(options);
      } catch {
        // 취소·세대가 지난 요청의 실패는 현재 상태를 바꾸지 않는다
        return guard.isLatest(token) ? { status: "error" } : { status: "stale" };
      }
      if (!guard.isLatest(token)) return { status: "stale" };
      if (!result.ok) {
        return result.reason === undefined
          ? { status: "error" }
          : { status: "error", reason: result.reason };
      }
      apply(result.data);
      return { status: "applied", data: result.data };
    },
  };
}

/**
 * 카드 탭 확인 — 세대가 무효화된 응답은 쓰지 않고 다시 읽는다.
 * 서버 오류이거나 끝내 최신 응답을 못 받으면 "error"(카드 유지, 미리보기 열지 않음).
 */
export async function verifyCardFresh<S, T extends { id: string; contractCompleted?: boolean }>(
  refresher: { refresh: (o?: { force?: boolean }) => Promise<PoolRefreshResult<S>> },
  pick: (data: S) => T[],
  id: string,
  maxAttempts = 3,
  /** 훅 세션이 폐기되면 true — 이후 새 요청을 시작하지 않고 결과도 쓰지 않는다 */
  isClosed: () => boolean = () => false
): Promise<CardCheck> {
  for (let i = 0; i < maxAttempts; i++) {
    if (isClosed()) return "error";
    const r = await refresher.refresh({ force: true });
    if (isClosed()) return "error";
    if (r.status === "error") return "error";
    if (r.status === "applied") {
      return checkCardAvailability({ ok: true, items: pick(r.data) }, id);
    }
    // stale → 최신 세대로 다시 확인
  }
  return "error";
}

/**
 * 상대 원본 이벤트를 RLS 때문에 못 받아도 열린 상세가 인증된 매칭 풀을 주기적으로 확인한다.
 * - 화면이 활성일 때만 제한된 주기로 갱신하고, 다시 보이거나 포커스를 얻으면(최소 간격 이후) 갱신한다.
 */
export function startPoolPolling(deps: {
  refresh: () => void;
  intervalMs: number;
  minGapMs: number;
  now: () => number;
  isActive: () => boolean;
  setTimer: (fn: () => void, ms: number) => () => void;
  onResume: (fn: () => void) => () => void;
}): () => void {
  let lastAt = deps.now();
  const tick = () => {
    if (!deps.isActive()) return;
    lastAt = deps.now();
    deps.refresh();
  };
  const stopTimer = deps.setTimer(tick, deps.intervalMs);
  const stopResume = deps.onResume(() => {
    if (!deps.isActive()) return;
    if (deps.now() - lastAt >= deps.minGapMs) tick();
  });
  return () => {
    stopTimer();
    stopResume();
  };
}
