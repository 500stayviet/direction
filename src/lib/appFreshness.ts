/**
 * 열린 탭·설치 앱이 이전 빌드에 머무는지 판단하는 순수 로직.
 * 감지 시점 제한, 안전한 갱신 보류 조건, 반복 제안 방지를 담는다(DOM·네트워크는 호출부).
 */

export const APP_VERSION_ENDPOINT = "/api/app-version";
/** 가까이 발생한 확인 이벤트를 묶는 최소 간격 */
export const CHECK_MIN_GAP_MS = 30_000;
/** 전경에서 주기 확인 간격 */
export const CHECK_INTERVAL_MS = 5 * 60_000;
export const CHECK_TIMEOUT_MS = 8_000;
/** 같은 대상 버전을 다시 제안하기까지의 유예 */
export const REFRESH_COOLDOWN_MS = 5 * 60_000;
export const REFRESH_RECORD_KEY = "realty_app_refresh_v1";

export type VersionVerdict = "same" | "different" | "unknown";

export function compareVersions(current: string, server: string | null | undefined): VersionVerdict {
  if (!current || !server) return "unknown";
  return current === server ? "same" : "different";
}

/** 마지막 확인으로부터 간격이 지났는가(시계가 거꾸로 가면 허용). */
export function canCheckNow(lastAt: number | null, now: number, gap: number = CHECK_MIN_GAP_MS): boolean {
  if (lastAt == null) return true;
  if (now < lastAt) return true;
  return now - lastAt >= gap;
}

/** 서버 응답 본문에서 buildId만 꺼낸다. 형식이 다르면 null. */
export function parseBuildIdResponse(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const v = (body as { buildId?: unknown }).buildId;
  return typeof v === "string" && v.length > 0 && v.length <= 200 ? v : null;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** 최신 buildId 조회. 어떤 실패든 null(현재 화면 유지). */
export async function fetchServerBuildId(
  fetchFn: FetchLike,
  timeoutMs: number = CHECK_TIMEOUT_MS
): Promise<string | null> {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(APP_VERSION_ENDPOINT, {
      cache: "no-store",
      credentials: "omit",
      signal: ctrl?.signal,
    });
    if (!res.ok) return null;
    return parseBuildIdResponse(await res.json());
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ---------- 갱신 보류 ---------- */

const PROTECTED_PREFIXES = ["/customers/new", "/properties/new", "/schedules/new", "/account/edit", "/chat", "/signup", "/login"];
const NOTIFICATION_QUERY_KEYS = ["scrollMatch", "match", "scrollShare", "extAlert", "extTarget"];

function pathMatches(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** 신규 등록·계정 편집·채팅·가입 경로인가 */
export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathMatches(pathname, p));
}

/** 알림 목적지를 쫓는 쿼리가 남은 경로인가 */
export function hasNotificationQuery(search: string): boolean {
  const params = new URLSearchParams(search);
  return NOTIFICATION_QUERY_KEYS.some((k) => params.has(k));
}

export type DeferContext = {
  pathname: string;
  search: string;
  /** 상세 화면이 노출한 편집 중 표식 */
  editingMarker: boolean;
  /** 포커스된 입력이 있는가 */
  inputFocused: boolean;
  /** 입력 변경이 남은 폼이 있는가 */
  dirtyForm: boolean;
  /** history.state의 regStepper/__modalBack */
  regStepper: boolean;
  modalBack: boolean;
  regLeaving: boolean;
  modalOpen: boolean;
  /** 보관된 알림 목적지 */
  pendingNotification: boolean;
};

/** 보류해야 하면 이유 문자열, 안전하면 null */
export function getDeferReason(ctx: DeferContext): string | null {
  if (ctx.editingMarker) return "editing";
  if (isProtectedPath(ctx.pathname)) return "protected-path";
  if (hasNotificationQuery(ctx.search)) return "notification-query";
  if (ctx.pendingNotification) return "pending-notification";
  if (ctx.regStepper || ctx.modalBack || ctx.regLeaving) return "history";
  if (ctx.modalOpen) return "modal";
  if (ctx.inputFocused) return "input-focus";
  if (ctx.dirtyForm) return "dirty-form";
  return null;
}

/* ---------- 반복 제안 방지 ---------- */

export type RefreshRecord = { from: string; to: string; at: number };
type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function readRefreshRecord(store: StorageLike | null): RefreshRecord | null {
  if (!store) return null;
  try {
    const raw = store.getItem(REFRESH_RECORD_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<RefreshRecord>;
    if (typeof v.from !== "string" || typeof v.to !== "string" || typeof v.at !== "number") return null;
    return { from: v.from, to: v.to, at: v.at };
  } catch {
    return null;
  }
}

export function writeRefreshRecord(store: StorageLike | null, rec: RefreshRecord): boolean {
  if (!store) return false;
  try {
    store.setItem(REFRESH_RECORD_KEY, JSON.stringify(rec));
    return true;
  } catch {
    return false;
  }
}

/**
 * 같은 현재→대상 조합을 방금 요청했다면 유예 동안 다시 안내하지 않는다.
 * 대상 버전이 바뀌었거나 유예가 지나면 다시 안내한다.
 */
export function shouldOfferRefresh(
  current: string,
  target: string,
  record: RefreshRecord | null,
  now: number,
  cooldown: number = REFRESH_COOLDOWN_MS
): boolean {
  if (compareVersions(current, target) !== "different") return false;
  if (!record) return true;
  if (record.from !== current || record.to !== target) return true;
  if (now < record.at) return true;
  return now - record.at >= cooldown;
}
