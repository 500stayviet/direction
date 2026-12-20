/**
 * 앱 확인 상태 ↔ OS 알림센터·홈 화면 배지 동기화(순수 로직).
 * 원칙: 사용자가 실제로 "확인"한 사건(markShareSeen/markMatchSeen)에 해당하고 그 전에 표시된 알림만 닫는다.
 * 목록에서 사라진 것(공유 철회·매칭 소멸·초기 미로드·조회 실패)은 근거가 아니며, 다른 계정·형식 불명·후속 알림은 보존한다.
 * 앱 내부 카드 닫기·스와이프·자동 숨김은 읽음이 아니므로 여기서 쓰지 않는다.
 */
import { parseShareEventKey } from "./shareAck";
import { shareScope } from "./resharePush";
import type { AckSync } from "@/lib/alertAcknowledgements";
import { browserIdentity, validIdentity, type PushIdentity } from "@/lib/pushEventIdentity";
import { peekPendingNotification } from "@/lib/notificationNavigation";
import type { AlertState } from "@/lib/teamAlerts";

export type OsTagKind = "match" | "newMatch" | "share";

export const ACCOUNT_KEY_RE = /^[0-9a-f]{16}$/;

/** 계정 귀속 키 — userId 의 SHA-256 앞 16자(서버 pushAccountKey 와 같은 값). 원본 ID 는 알림에 싣지 않는다. */
export async function pushAccountKey(userId: string): Promise<string | null> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return null;
    const buf = await subtle.digest("SHA-256", new TextEncoder().encode(userId));
    return Array.from(new Uint8Array(buf))
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

/** 알림 태그 정규화 — 페이지 알림의 `web:`/`push:` 접두를 떼고, 지원하는 형식(match·newMatch·share)만 돌려준다 */
export function parseOsTag(tag: string | null | undefined): { kind: OsTagKind; tag: string } | null {
  if (typeof tag !== "string" || tag.length === 0 || tag.length > 300) return null;
  const t = tag.replace(/^(web|push):/, "");
  const m = /^(match|newMatch|share):/.exec(t);
  if (!m) return null;
  if (m[1] === "share" && !/^share:(customers|properties|navi):[^:\s]+$/.test(t)) return null;
  if (m[1] !== "share" && !/^(match|newMatch):[^:\s]+::[^:\s]+$/.test(t)) return null;
  return { kind: m[1] as OsTagKind, tag: t };
}

/** 사용자의 실제 확인 사건(teamAlerts.SeenEvent) — 계정·태그·확인 시각 */
export type SeenEventLike = { uid: string; tag: string; at: number };

export type OsNotificationLike = { tag?: string | null; account?: string | null; timestamp?: number | null };

/**
 * 닫을 알림 선택 — 현재 계정의 "실제 확인 사건"과 같은 태그이고, 알림이 확인 시각 이전에 표시된 것만 닫는다.
 * - 목록에서 사라졌다는 이유(공유 철회·매칭 조건 소멸·원격 동기화)는 근거가 아니다.
 * - 같은 태그의 후속 알림(확인 뒤에 도착, timestamp > 확인 시각)은 보존한다.
 * - 계정 키가 다르거나 없는(레거시) 알림, 형식 불명·시각 불명 알림은 보존한다.
 * - 양방향 태그는 teamAlerts 가 양쪽 모두 확인된 뒤에만 사건을 만든다.
 */
export function selectNotificationsToClose<T extends OsNotificationLike>(args: {
  notifications: readonly T[];
  account: string | null;
  uid: string | null;
  events: readonly SeenEventLike[];
}): T[] {
  const { notifications, account, uid, events } = args;
  if (!uid || !account || !ACCOUNT_KEY_RE.test(account)) return [];
  const confirmedAt = new Map<string, number>();
  for (const e of events) {
    if (e.uid !== uid) continue;
    const p = parseOsTag(e.tag);
    if (p) confirmedAt.set(p.tag, Math.max(confirmedAt.get(p.tag) ?? 0, e.at));
  }
  if (confirmedAt.size === 0) return [];
  return notifications.filter((n) => {
    if (n.account !== account) return false;
    const p = parseOsTag(n.tag);
    if (!p) return false;
    const at = confirmedAt.get(p.tag);
    if (at === undefined) return false;
    return typeof n.timestamp === "number" && Number.isFinite(n.timestamp) && n.timestamp > 0 && n.timestamp <= at;
  });
}

export type BadgeInputs = {
  team: AlertState;
  /** 외부 매칭 — 첫 기준(baseline) 완료 여부와 미확인 개수 */
  externalReady: boolean;
  externalTotal: number;
  /** 채팅 미읽음 총합 — 첫 성공 응답 전이면 null */
  unreadTotal: number | null;
};

/** 팀 알림 세 종류(공유 3탭·내 매칭·사이트내 매칭)가 모두 첫 스냅샷을 마쳤는가 */
export function isTeamSeeded(state: AlertState): boolean {
  return (
    state.matchSeeded === true &&
    state.newMatchSeeded === true &&
    state.shareSeeded?.customers === true &&
    state.shareSeeded?.properties === true &&
    state.shareSeeded?.navi === true
  );
}

/**
 * 홈 화면 배지 수 — 내부 매칭·팀 공유(고객/매물/네비)·외부 매칭·채팅 미읽음의 기존 집계 합.
 * 하나라도 확정되지 않았으면 null(배지를 바꾸지 않는다 — 가짜 0 으로 지우지 않는다).
 */
export function computeBadgeCount(i: BadgeInputs): number | null {
  if (!isTeamSeeded(i.team) || !i.externalReady || i.unreadTotal === null) return null;
  const s = i.team;
  const team =
    s.unseenShare.customers.length +
    s.unseenShare.properties.length +
    s.unseenShare.navi.length +
    s.unseenMatchCustomer.length +
    s.unseenMatchProperty.length +
    s.unseenNewMatchCustomer.length +
    s.unseenNewMatchProperty.length;
  const n = team + Math.max(0, Math.floor(i.externalTotal)) + Math.max(0, Math.floor(i.unreadTotal));
  return Number.isFinite(n) ? n : null;
}

export type BadgeApi = {
  setAppBadge?: (n?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/** 배지 반영 — 지원하지 않거나 실패해도 조용히 넘어간다. 0 은 clearAppBadge. 반영 시도 여부를 돌려준다. */
export async function applyAppBadge(nav: BadgeApi | null | undefined, count: number | null): Promise<boolean> {
  if (!nav || count === null) return false;
  try {
    if (count > 0) {
      if (typeof nav.setAppBadge !== "function") return false;
      await nav.setAppBadge(count);
    } else if (typeof nav.clearAppBadge === "function") {
      await nav.clearAppBadge();
    } else if (typeof nav.setAppBadge === "function") {
      await nav.setAppBadge(0);
    } else return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * 배지 쓰기 직렬화 — 한 번에 하나만 실행하고, 실행 중 들어온 요청은 최신 값 하나만 남겨 이어서 반영한다.
 * 먼저 시작한 호출이 늦게 끝나도 이전 값이 최신 값을 덮지 않는다. dispose 이후에는 더 쓰지 않는다.
 */
export function createBadgeWriter(nav: BadgeApi | null | undefined) {
  let busy = false;
  let disposed = false;
  let pending: { count: number | null } | null = null;
  const drain = async () => {
    if (busy) return;
    busy = true;
    try {
      while (pending && !disposed) {
        const { count } = pending;
        pending = null;
        await applyAppBadge(nav, count);
      }
    } finally {
      busy = false;
    }
  };
  return {
    request(count: number | null) {
      if (disposed || count === null) return;
      pending = { count };
      void drain();
    },
    dispose() {
      disposed = true;
      pending = null;
    },
  };
}

// ---------------------------------------------------------------------------
// 문서 전역 생명주기 — AuthGate 재마운트·StrictMode 에도 writer 와 세션 기록이 끊기지 않게 모듈에 둔다
// ---------------------------------------------------------------------------

let sharedWriter: ReturnType<typeof createBadgeWriter> | null = null;
let currentSession = "";
let signedOutHandled = false;

/** 같은 문서에서는 하나의 writer 만 쓴다 — 컴포넌트가 다시 마운트돼도 진행 중 호출과 새 요청이 순서대로 직렬화된다 */
export function getSharedBadgeWriter(nav: BadgeApi | null | undefined): ReturnType<typeof createBadgeWriter> {
  if (!sharedWriter) sharedWriter = createBadgeWriter(nav);
  return sharedWriter;
}

/**
 * 계정·인증 세대 세션이 바뀌었는가 — 이전 세션이 있었다면 그 배지를 지워야 한다(로그아웃·A→B 전환·세대 변경).
 * 첫 호출(부팅, 이전 세션 없음)은 지우지 않는다 — 인증 미확정을 0 으로 오인하지 않는다.
 */
export function advanceBadgeSession(next: string): { clearPrevious: boolean } {
  const prev = currentSession;
  currentSession = next;
  if (next !== "") signedOutHandled = false;
  if (prev !== "" && prev !== next) {
    if (next === "") signedOutHandled = true; // 로그아웃 전환에서 이미 정리 요청함
    return { clearPrevious: true };
  }
  return { clearPrevious: false };
}

/** 부팅 시 비로그인으로 확정된 경우(인증 확인이 끝나 사용자가 없음) 남은 배지를 한 번 정리해야 하는가 */
export function shouldClearForConfirmedSignedOut(): boolean {
  return !signedOutHandled;
}

/** 비로그인 확정 정리를 마쳤음을 기록 — 확인이 끝나지 않았거나 늦게 취소된 경우에는 기록하지 않아 다시 시도한다 */
export function markSignedOutHandled() {
  signedOutHandled = true;
}

/** 테스트용 초기화 */
export function resetBadgeLifecycleForTests() {
  sharedWriter?.dispose();
  sharedWriter = null;
  currentSession = "";
  signedOutHandled = false;
}

/**
 * 세션 조회 결과가 "확정 비로그인"인가 — 정상 완료된 "세션 없음"만 true.
 * 타임아웃·예외·반환된 error·조회 도중 인증 세대 변경(늦은 응답)·세션 있음은 확정 비로그인이 아니다.
 */
export function isConfirmedSignedOut(r: {
  hasSession: boolean;
  timedOut: boolean;
  threw: boolean;
  /** Supabase 응답의 error 객체(예외가 아니라 반환된 오류) */
  responseError?: boolean;
  epochChanged: boolean;
}): boolean {
  return !r.hasSession && !r.timedOut && !r.threw && !r.responseError && !r.epochChanged;
}

// D5. 닫을 수 있는 근거는 현재 계정에서 서버가 확정한 정확한 키뿐이다.
type StoredClick = PushIdentity & { until: number };

async function storedClicks(consume?: StoredClick): Promise<StoredClick[]> {
  if (typeof indexedDB === "undefined") return [];
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("direction-push-clicks", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("clicks", {keyPath:"eventId"});
    req.onerror = reject;
    req.onblocked = reject;
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction("clicks", "readwrite");
      const store = tx.objectStore("clicks");
      const read = store.getAll();
      const clicks: StoredClick[] = [];
      read.onsuccess = () => {
        for (const c of read.result as StoredClick[]) {
          if (!validIdentity(c,c.tag) || !Number.isFinite(c.until) || c.until <= Date.now() ||
              (consume && c.eventId === consume.eventId && c.until === consume.until)) store.delete(c.eventId);
          else clicks.push(c);
        }
      };
      tx.oncomplete = () => resolve(clicks);
      tx.onabort = reject;
      db.close();
    };
  });
}

async function sameShareScope(item: PushIdentity, key: string) {
  if (!item.tag.startsWith("rs2:")) return true;
  const c = parseShareEventKey(key);
  if (!c || c.generation !== item.shareGeneration) return false;
  const scope = shareScope({ tab:c.kind, id:c.itemId, ownerId:c.ownerId });
  return await pushAccountKey(scope) === item.tag.split(":")[2];
}

export async function confirmedPushIds(uid: string, account: string, sync: Pick<AckSync,"ackedKeys">,
  items: PushIdentity[]) {
  const ids = new Set<string>();
  const current = new Map(items.filter(n => n.account === account && validIdentity(n,n.tag))
    .map(n => [n.eventId,n]));
  for (const kind of new Set(items.map(i => i.kind))) {
    const keys = sync.ackedKeys(kind, false);
    for (let i = 0; i < keys.length; i += 50) {
      const group = await Promise.all(keys.slice(i,i+50).map(k => browserIdentity(uid,account,kind,k)));
      for (const [offset, item] of group.entries()) {
        const n = current.get(item.eventId);
        if (n?.kind === kind && await sameShareScope(n, keys[i+offset])) ids.add(item.kind + ":" + item.eventId);
      }
    }
  }
  return ids;
}

export function attachOsSync(uid: string, sync: AckSync, current: () => boolean,
  pages: () => { userId:string; kind:"match"|"newMatch"; pair:string; close:()=>void }[]) {
  let stopped = false;
  let revision = 0;
  const pending = peekPendingNotification();
  let path = pending?.via === "click" ? pending.path : location.href;
  const deferred = new Set<string>();
  const live = () => !stopped && current();
  async function reconcile() {
    const run = ++revision;
    const active = () => live() && run === revision && sync.isReady();
    if (!active()) return;
    const account = await pushAccountKey(uid);
    if (!account || !active()) return;
    for (const p of pages()) {
      if (p.userId === uid && sync.isServerAcknowledged(p.kind, "pair:" + p.pair.toLowerCase())) p.close();
    }
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    const items = await reg?.getNotifications?.().catch(() => []) ?? [];
    const own = items.filter(n => validIdentity(n.data,n.tag) && n.data.account === account);
    if (!active()) return;
    const ids = await confirmedPushIds(uid, account, sync, own.map(n => n.data));
    for (const n of own) {
      if (!active()) return;
      if (ids.has(n.data.kind + ":" + n.data.eventId) && !deferred.has(n.data.eventId)) n.close();
    }

    for (const click of await storedClicks()) {
      if (click.account !== account || !active()) continue;
      const url = new URL(path, location.origin);
      if (url.origin !== location.origin) continue;
      const match = /^\/(customers|properties)\/([\w-]+)$/.exec(url.pathname);
      const other = url.searchParams.get("match");
      const item = url.searchParams.get("scrollShare");
      if (click.kind === "share") {
        for (const e of sync.shareSnapshot() ?? []) {
          if (e.itemId !== item || url.pathname !== "/" + (e.kind === "navi" ? "schedules" : e.kind)) continue;
          if ((await browserIdentity(uid,account,"share",e.key)).eventId !== click.eventId ||
              !await sameShareScope(click, e.key) || !active()) continue;
          if (e.acked || sync.acknowledge({kind:"share",key:e.key}).accepted) await storedClicks(click);
          break;
        }
      } else if (match && other) {
        const [customerId, propertyId] = match[1] === "customers" ? [match[2], other] : [other, match[2]];
        const key = ("pair:" + customerId + "::" + propertyId).toLowerCase();
        if ((await browserIdentity(uid,account,click.kind,key)).eventId !== click.eventId || !active()) continue;
        if (sync.isServerAcknowledged(click.kind,key) ||
            sync.acknowledge({kind:click.kind,customerId,propertyId}).accepted) await storedClicks(click);
      }
    }
  }
  const refresh = () => { void reconcile().catch(() => undefined); };
  const resume = () => {
    if (document.visibilityState === "visible") deferred.clear();
  };
  const message = (e: MessageEvent) => {
    if (!live() || e.origin !== location.origin || typeof e.data !== "object") return;
    const identity = e.data?.identity;
    if (e.data?.type === "PUSH_SHOWN" && validIdentity(identity,identity?.tag)) {
      // 수신 전에 이미 확인된 건은 표시 직후 닫지 않고 다음 복귀에 정리한다.
      const before = sync.ackedKeys(identity.kind, false);
      const eventId = identity.eventId;
      deferred.add(eventId);
      void (async () => {
        const account = await pushAccountKey(uid);
        if (!account || identity.account !== account || !live()) return;
        const previous = await confirmedPushIds(uid, account, { ackedKeys: () => before }, [identity]);
        if (!previous.has(identity.kind + ":" + identity.eventId)) deferred.delete(eventId);
        if (live()) void sync.resync();
      })().catch(() => undefined);
    }
    if (e.data?.type === "NOTIFICATION_NAVIGATE" && typeof e.data.path === "string") {
      path = e.data.path;
      refresh();
    }
  };
  const pageClick = (e: Event) => {
    const d = (e as CustomEvent).detail;
    if (!live() || d?.uid !== uid || (d.kind !== "match" && d.kind !== "newMatch")) return;
    const [customerId, propertyId] = d.pair.split("::");
    sync.acknowledge({kind:d.kind,customerId,propertyId});
  };
  const off = sync.onChange(refresh);
  navigator.serviceWorker?.addEventListener("message",message);
  document.addEventListener("visibilitychange",resume);
  window.addEventListener("pageshow",resume);
  window.addEventListener("online",resume);
  window.addEventListener("direction-page-click",pageClick);
  return () => {
    stopped = true;
    off();
    navigator.serviceWorker?.removeEventListener("message",message);
    document.removeEventListener("visibilitychange",resume);
    window.removeEventListener("pageshow",resume);
    window.removeEventListener("online",resume);
    window.removeEventListener("direction-page-click",pageClick);
  };
}
