/**
 * 인앱 배너 서버 선점(여러 기기 중복 표시 방지) — 팀 공유·채팅.
 * - 요청에는 종류·소유자·항목 ID·공유 세대 또는 방 ID·메시지 위치만 담는다(본문·전화번호·이름 없음).
 * - 승인은 서버(049)만 한다. 로컬 캐시·ui_prefs·오프라인 상태를 서버 승인 대신 쓰지 않는다.
 * - 이 파일의 순수 함수는 서버 라우트와 클라이언트가 함께 쓴다(브라우저 전용 모듈은 호출 시점에 동적 import).
 */

export type ShareBannerTab = "customers" | "properties" | "navi";

export type ShareBannerClaim = {
  type: "share";
  kind: ShareBannerTab;
  ownerId: string;
  itemId: string;
  /** 서버 공유 세대(0 이상) — 서버가 현재 세대와 같을 때만 승인한다 */
  generation: number;
};

export type ChatBannerClaim = {
  type: "chat";
  threadId: string;
  /** 메시지 생성 시각 — UTC 고정 폭 마이크로초 문자열(Date 로 바꾸지 않는다) */
  at: string;
  messageId: string;
};

export type ServerBannerClaim = ShareBannerClaim | ChatBannerClaim;

/** won: 이 기기가 표시 / lost: 이미 같거나 더 최신 건이 선점됨 / rejected: 서버가 대상·세대·위치를 인정하지 않음 / error: 확정 못 함 */
export type ServerClaimResult = "won" | "lost" | "rejected" | "error";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const KINDS: readonly ShareBannerTab[] = ["customers", "properties", "navi"];
export const ITEM_ID_MAX = 200;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

/** 요청 본문 검증 — 알 수 없는 필드는 버리고, 형식이 하나라도 다르면 null */
export function parseBannerClaim(raw: unknown): ServerBannerClaim | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.type === "share") {
    const { kind, ownerId, itemId, generation } = o;
    if (!KINDS.includes(kind as ShareBannerTab)) return null;
    if (!isUuid(ownerId)) return null;
    if (typeof itemId !== "string" || itemId.length < 1 || itemId.length > ITEM_ID_MAX) return null;
    if (!isShareGeneration(generation)) return null;
    return { type: "share", kind: kind as ShareBannerTab, ownerId: ownerId.toLowerCase(), itemId, generation };
  }
  if (o.type === "chat") {
    const { threadId, at, messageId } = o;
    if (!isUuid(threadId) || !isUuid(messageId)) return null;
    if (typeof at !== "string" || !AT_RE.test(at)) return null;
    return { type: "chat", threadId: threadId.toLowerCase(), at, messageId: messageId.toLowerCase() };
  }
  return null;
}

/** 서버 공유 세대 — 0 은 038·040 이전 공유 행의 유효한 값. 필드 없음(undefined/null)은 미확정이라 이 검사를 통과하지 못한다 */
export function isShareGeneration(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

/** 공유 배너 요청 — 소유자·서버 세대(0 이상, 필드 없음은 미확정)를 모르면 null. null 이면 표시 후보도 만들지 않는다(로컬 승인 없음) */
export function buildShareClaim(
  kind: ShareBannerTab,
  itemId: string,
  meta: { ownerId?: string | null; generation?: number | null } | undefined
): ShareBannerClaim | null {
  if (!meta || !isUuid(meta.ownerId)) return null;
  const generation = meta.generation;
  if (!isShareGeneration(generation)) return null;
  if (!itemId || itemId.length > ITEM_ID_MAX) return null;
  return { type: "share", kind, ownerId: meta.ownerId.toLowerCase(), itemId, generation };
}

/** 요청 한 건을 식별하는 키(같은 요청의 동시 호출을 하나로 합친다) */
export function bannerClaimKey(c: ServerBannerClaim): string {
  return c.type === "share"
    ? `share|${c.kind}|${c.ownerId}|${c.itemId}|${c.generation}`
    : `chat|${c.threadId}|${c.at}|${c.messageId}`;
}

/** 서버 응답 → 결과. 형식이 다르면 error(승인으로 취급하지 않는다) */
export function interpretClaimResponse(status: number, json: unknown): ServerClaimResult {
  const o = (json && typeof json === "object" ? json : {}) as { ok?: unknown; result?: unknown };
  if (status === 200 && o.ok === true) {
    return o.result === "won" ? "won" : o.result === "lost" ? "lost" : "error";
  }
  if (status === 409 && o.result === "rejected") return "rejected";
  return "error";
}

/**
 * 클라이언트 재시도 판정(서버 응답 해석과 분리된 순수 함수) — 2-C.
 * 같은 사건·같은 인증 세대에서 선점 오류(시간 초과·네트워크 포함)를 1회 이상 겪은 뒤 받은 유효한 lost 만
 * 이 기기에서 한 번 표시(recover)한다. 서버 결과는 lost 로 유지된다. 처음부터 lost·rejected 는 표시하지 않는다.
 * - admit: 표시(won) / recover: 오류 뒤 lost → 표시 / drop: 표시 없이 정리 / defer: 보류(뒤로 보내고 재시도)
 * - errored: 이 판정 뒤 사건에 남길 오류 여부(defer 일 때만 true — 나머지는 사건이 종결되므로 정리)
 */
export type ClaimRetryAction = "admit" | "recover" | "drop" | "defer";
export function decideClaimRetry(erroredBefore: boolean, result: ServerClaimResult): { action: ClaimRetryAction; errored: boolean } {
  switch (result) {
    case "won":
      return { action: "admit", errored: false };
    case "error":
      return { action: "defer", errored: true };
    case "lost":
      return erroredBefore ? { action: "recover", errored: false } : { action: "drop", errored: false };
    default:
      // rejected: 거절은 과거 오류와 무관하게 표시 0회
      return { action: "drop", errored: false };
  }
}

/** 같은 사건 키로 오류를 추적하는 메모리 전용 상태(탭 간 공유·저장 없음). 인증 세대가 달라지면 통째로 폐기한다. */
export type ClaimErrorTracker = { epoch: number; events: Map<string, { errored: boolean }> };
export function createClaimErrorTracker(epoch: number): ClaimErrorTracker {
  return { epoch, events: new Map() };
}
/** 현재 인증 세대와 다르면 새 추적기를 돌려준다(이전 응답·재시도 상태 폐기). */
export function trackerForEpoch(tracker: ClaimErrorTracker, epoch: number): ClaimErrorTracker {
  return tracker.epoch === epoch ? tracker : createClaimErrorTracker(epoch);
}
/** 활성 사건만 남긴다(종결된 항목 정리). */
export function pruneClaimErrorTracker(tracker: ClaimErrorTracker, activeEventKeys: ReadonlySet<string>): void {
  for (const key of [...tracker.events.keys()]) if (!activeEventKeys.has(key)) tracker.events.delete(key);
}

const inflight = new Map<string, Promise<ServerClaimResult>>();

/**
 * 서버에 표시 권리를 요청한다. 같은 계정·같은 인증 세대·같은 요청의 동시 호출은 하나를 공유한다.
 * epoch 는 호출부가 읽은 인증 세대(필수) — 인증 세대가 바뀌면 이전 세대의 진행 중 요청을 재사용하지 않는다.
 * 응답이 돌아왔을 때 인증 세대(계정)가 달라졌으면 error — 이전 계정의 승인을 쓰지 않는다.
 */
export function claimServerBanner(uid: string, claim: ServerBannerClaim, epoch: number): Promise<ServerClaimResult> {
  const id = `${uid}|${epoch}|${bannerClaimKey(claim)}`;
  const hit = inflight.get(id);
  if (hit) return hit;
  const p = runClaim(uid, claim, epoch).finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

/** 선점 요청의 유한 시간 제한 — 응답이 영영 오지 않아도 대기열이 막히지 않는다(초과는 error → 표시 없이 재시도) */
export const CLAIM_TIMEOUT_MS = 8_000;

async function runClaim(uid: string, claim: ServerBannerClaim, epoch: number): Promise<ServerClaimResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLAIM_TIMEOUT_MS);
  try {
    const auth = await import("./auth");
    // 호출부가 넘긴 세대와 모듈 로드 직후의 현재 세대·계정이 다르면 요청하지 않는다
    if (auth.getAuthEpoch() !== epoch || auth.peekCurrentUser()?.id !== uid) return "error";
    const token = await auth.getAccessToken();
    if (!token) return "error";
    // 토큰을 가져오는 사이 계정·인증 세대가 바뀌었다면 요청하지 않는다
    if (auth.getAuthEpoch() !== epoch || auth.peekCurrentUser()?.id !== uid) return "error";
    const res = await fetch("/api/alerts/banner-claim", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(claim),
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    });
    const json = await res.json().catch(() => null);
    if (auth.getAuthEpoch() !== epoch || auth.peekCurrentUser()?.id !== uid) return "error";
    return interpretClaimResponse(res.status, json);
  } catch {
    return "error";
  } finally {
    clearTimeout(timer);
  }
}
