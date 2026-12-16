/**
 * 알림(푸시·웹 알림) 클릭 목적지 — 같은 서비스의 안전한 내부 경로만 허용한다.
 *
 * - 허용: 홈, 고객/매물(목록·상세), 네비, 채팅(목록·스레드)과 그 화면이 쓰는 최소 쿼리.
 * - 제외: 관리자·API·로그인/가입, 다른 origin, 프로토콜 상대(//)·역슬래시·제어문자·`..`.
 * - 서버 푸시에는 상대 경로만 싣고, 이전에 발송된 같은 서비스 절대 링크는 origin 비교로 호환한다.
 * - 인증 정보·토큰·상대 데이터는 경로·메시지에 싣지 않는다.
 *
 * public/sw.js 는 번들 밖이라 같은 규칙을 직접 구현한다 — 이 파일과 항상 맞춰 수정한다.
 */

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const VALUE = /^[A-Za-z0-9_.:-]{1,128}$/;
/** 목적지 화면이 실제로 읽는 쿼리만 */
const ALLOWED_QUERY = new Set(["scrollMatch", "match", "scrollShare", "extAlert", "extTarget"]);
const LIST_ROOTS = new Set(["customers", "properties", "schedules", "navi", "chat"]);
const DETAIL_ROOTS = new Set(["customers", "properties", "chat"]);

export const NOTIFICATION_NAV_EVENT = "app:notification-navigate";
export const NOTIFICATION_MESSAGE_TYPE = "NOTIFICATION_NAVIGATE";
export const NOTIFICATION_STATUS_TYPE = "NOTIFICATION_STATUS";

/** 경로(+허용 쿼리)만 정리해 돌려준다. 안전하지 않으면 null. */
export function normalizeNotificationPath(raw: unknown, origin?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const input = raw.trim();
  if (!input || input.length > 1024) return null;
  if (/[\u0000-\u001f\u007f\\]/.test(input)) return null;

  let rest = input;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(input)) {
    // 절대 링크 — 같은 서비스 origin 인 경우만 경로로 바꾼다
    if (!origin) return null;
    let u: URL;
    let o: URL;
    try {
      u = new URL(input);
      o = new URL(origin);
    } catch {
      return null;
    }
    if (u.origin !== o.origin || (u.protocol !== "https:" && u.protocol !== "http:")) return null;
    if (u.username || u.password) return null;
    rest = `${u.pathname}${u.search}`;
  } else if (!input.startsWith("/") || input.startsWith("//")) {
    return null;
  }

  const hashAt = rest.indexOf("#");
  if (hashAt >= 0) rest = rest.slice(0, hashAt);
  const qAt = rest.indexOf("?");
  const pathPart = qAt >= 0 ? rest.slice(0, qAt) : rest;
  const queryPart = qAt >= 0 ? rest.slice(qAt + 1) : "";

  // 끝의 / 하나는 허용, 그 외 빈 조각·./.. 은 거부
  const trimmed = pathPart.length > 1 && pathPart.endsWith("/") ? pathPart.slice(0, -1) : pathPart;
  const parts = trimmed === "/" ? [] : trimmed.slice(1).split("/");
  if (!trimmed.startsWith("/") || parts.some((s) => s === "" || s === "." || s === "..")) return null;

  let path: string;
  if (parts.length === 0) {
    path = "/";
  } else if (parts.length === 1 && LIST_ROOTS.has(parts[0])) {
    // 옛 일정 목록 루트(/navi)는 /schedules 로 정규화한다
    path = parts[0] === "navi" ? "/schedules" : `/${parts[0]}`;
  } else if (parts.length === 2 && DETAIL_ROOTS.has(parts[0]) && ID.test(decodeSafe(parts[1]) ?? "")) {
    path = `/${parts[0]}/${encodeURIComponent(decodeSafe(parts[1])!)}`;
  } else {
    return null;
  }

  const out = new URLSearchParams();
  if (queryPart) {
    const sp = new URLSearchParams(queryPart);
    for (const [k, v] of sp) {
      if (!ALLOWED_QUERY.has(k) || out.has(k)) continue;
      if (VALUE.test(v)) out.set(k, v);
    }
  }
  const qs = out.toString();
  return qs ? `${path}?${qs}` : path;
}

function decodeSafe(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 세션이 없을 때 목적지 보존(경로만, 토큰·계정 정보 없음)
// ---------------------------------------------------------------------------

const PENDING_KEY = "realty_pending_notification_path_v1";
const PENDING_TTL_MS = 30 * 60 * 1000;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function session(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** guest: 세션 없이 막힌 경로 / click: 알림 클릭으로 받은 목적지 */
export type PendingVia = "guest" | "click";
/** 알림 클릭 직후 재마운트 등으로 끊긴 이동을 이어갈 수 있는 시간 */
export const PENDING_RESUME_MS = 15_000;

/**
 * 내부 목적지를 보관한다. 도착이 확인될 때까지 유지한다(가장 마지막 값이 이긴다).
 * 홈("/")도 click 이면 보관한다 — 로그인 뒤 홈으로 가는 것이 목적지다.
 */
export function savePendingNotificationPath(
  raw: string,
  now: number = Date.now(),
  store: StorageLike | null = session(),
  via: PendingVia = "guest"
): boolean {
  const path = normalizeNotificationPath(raw);
  if (!path || (path === "/" && via === "guest") || !store) return false;
  try {
    store.setItem(PENDING_KEY, JSON.stringify({ path, at: now, via }));
    return true;
  } catch {
    return false;
  }
}

export type PendingNotification = { path: string; at: number; via: PendingVia };

/** 보관한 목적지를 지우지 않고 읽는다(만료·손상 시 제거 후 null). */
export function peekPendingNotification(
  now: number = Date.now(),
  store: StorageLike | null = session()
): PendingNotification | null {
  if (!store) return null;
  try {
    const raw = store.getItem(PENDING_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { path?: unknown; at?: unknown; via?: unknown };
    if (typeof v.at !== "number" || now - v.at > PENDING_TTL_MS || now < v.at) {
      store.removeItem(PENDING_KEY);
      return null;
    }
    const path = normalizeNotificationPath(v.path);
    if (!path) {
      store.removeItem(PENDING_KEY);
      return null;
    }
    return { path, at: v.at, via: v.via === "click" ? "click" : "guest" };
  } catch {
    try {
      store.removeItem(PENDING_KEY);
    } catch {
      /* ignore */
    }
    return null;
  }
}

/** 로그인된 앱 화면에 도착하면 보관한 목적지를 지운다(다음 로그인에 남지 않게). */
export function discardPendingNotificationPath(store: StorageLike | null = session()) {
  try {
    store?.removeItem(PENDING_KEY);
  } catch {
    /* ignore */
  }
}

/** 경로만 필요한 호출부용 */
export function peekPendingNotificationPath(
  now: number = Date.now(),
  store: StorageLike | null = session()
): string | null {
  return peekPendingNotification(now, store)?.path ?? null;
}

/** 현재 위치(경로+쿼리)가 목적지에 도착했는가 — 경로가 같고 목적지의 쿼리가 모두 같을 때 */
export function hasArrivedAt(current: string, target: string): boolean {
  const a = normalizeNotificationPath(current);
  const b = normalizeNotificationPath(target);
  if (!a || !b) return false;
  const [ap, aq = ""] = a.split("?");
  const [bp, bq = ""] = b.split("?");
  if (ap !== bp) return false;
  const have = new URLSearchParams(aq);
  for (const [k, v] of new URLSearchParams(bq)) if (have.get(k) !== v) return false;
  return true;
}

/** 실제 도착이 확인될 때만 보관 목적지를 지운다. 지웠으면 true. */
export function discardPendingIfArrived(
  current: string,
  now: number = Date.now(),
  store: StorageLike | null = session()
): boolean {
  const p = peekPendingNotification(now, store);
  if (!p || !hasArrivedAt(current, p.path)) return false;
  discardPendingNotificationPath(store);
  return true;
}

/** 한 번만 꺼낸다 */
export function takePendingNotificationPath(
  now: number = Date.now(),
  store: StorageLike | null = session()
): string | null {
  const path = peekPendingNotificationPath(now, store);
  discardPendingNotificationPath(store);
  return path;
}

/** 일반 페이지의 Notification 클릭 등 — 앱 안 이동을 요청한다(유효한 내부 목적지만). */
export function requestInAppNavigation(raw: unknown): boolean {
  if (typeof window === "undefined") return false;
  const path = normalizeNotificationPath(raw, window.location.origin);
  if (!path) return false;
  window.dispatchEvent(new CustomEvent(NOTIFICATION_NAV_EVENT, { detail: { path } }));
  return true;
}

// ---------------------------------------------------------------------------
// 목적지 복원 흐름(단일) — 알림 클릭·재마운트·로그인 복원이 모두 이 흐름을 지난다
// ---------------------------------------------------------------------------

/** 문서 전체에서 가장 최근 요청만 이동한다(컴포넌트가 다시 마운트돼도 이전 비동기 콜백은 무효) */
let navSeq = 0;

export type NotificationRestorerDeps = {
  /** 인증 확인 — 로그인된 사용자(또는 null). 부팅 중 세션 복원을 기다린다 */
  resolveUser: () => Promise<unknown>;
  push: (path: string) => void;
  toLogin: () => void;
  /** 현재 위치(경로+쿼리) */
  location: () => string;
  origin?: string;
  store?: StorageLike | null;
  now?: () => number;
  /** 도착 확인 감시 간격·최대 시간 */
  watchIntervalMs?: number;
  watchMs?: number;
};

export function createNotificationRestorer(d: NotificationRestorerDeps) {
  const now = d.now ?? Date.now;
  const store = d.store === undefined ? session() : d.store;
  let alive = true;
  let timer: ReturnType<typeof setInterval> | null = null;

  const stopWatch = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  /** 이동 뒤 실제 경로·쿼리 도착이 확인될 때까지 지켜보다가 그때만 보관 목적지를 지운다 */
  const watchArrival = (mine: number) => {
    stopWatch();
    const started = now();
    timer = setInterval(() => {
      if (!alive || mine !== navSeq || now() - started > (d.watchMs ?? 5000)) {
        stopWatch();
        return;
      }
      if (discardPendingIfArrived(d.location(), now(), store)) stopWatch();
    }, d.watchIntervalMs ?? 100);
  };

  const run = (path: string, mine: number) => {
    void d.resolveUser().then((user) => {
      if (!alive || mine !== navSeq) return; // 이전 콜백·정리된 인스턴스는 이동하지 않는다
      if (!user) {
        d.toLogin(); // 목적지는 보관한 채 로그인 화면으로
        return;
      }
      if (discardPendingIfArrived(d.location(), now(), store)) return; // 이미 도착
      d.push(path);
      watchArrival(mine);
    });
  };

  return {
    /** 알림 클릭 — 먼저 보관하고 인증 확인 뒤 최신 목적지로 이동 */
    handle(raw: unknown) {
      const path = normalizeNotificationPath(raw, d.origin);
      if (!path) return false;
      if (!savePendingNotificationPath(path, now(), store, "click")) return false;
      run(path, ++navSeq);
      return true;
    },
    /** 재마운트·부팅 직후 — 최근 클릭으로 보관된 목적지가 남아 있으면 이어서 처리 */
    resume() {
      const p = peekPendingNotification(now(), store);
      if (!p || p.via !== "click" || now() - p.at > PENDING_RESUME_MS) return false;
      run(p.path, ++navSeq);
      return true;
    },
    /** 언마운트 — 진행 중 이동·감시를 끊는다(보관 목적지는 유지, 다음 마운트가 이어간다) */
    dispose() {
      alive = false;
      stopWatch();
    },
  };
}
