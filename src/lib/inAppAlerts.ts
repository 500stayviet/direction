/**
 * 앱 내부 알림 단일 큐(8-11) — 매칭·팀공유·협업·채팅을 같은 카드 형식의 개별 알림으로 만든다.
 * - 알림마다 고유 ID·유형·정확한 기존 상세 링크를 가진다(총 건수 + 첫 대상 이동이 아니다).
 * - 문구에는 이름·번호·주소·메시지 본문을 쓰지 않는다(유형과 건수만).
 * - 표시 이력은 읽음/미확인 기록과 독립이다: 카드를 실제로 보여 준 알림은 다시 자동 표시하지 않는다.
 */
import {
  deepLinkForMatchPair,
  deepLinkForShareAlert,
  formatChatAlertText,
  cleanAlertShopName,
  formatShareAlertBody,
  parseMatchPairKey,
} from "@/lib/alertMessaging";
import { externalAlertHref, type ExternalAlertState } from "@/lib/externalMatchAlerts";
import { pairAlertSinceKey, type AlertState } from "@/lib/teamAlerts";
import { bannerKeyOfAlertId, externalBannerKey, internalBannerKey } from "@/lib/matchBannerHistory";

export type InAppAlertKind = "match" | "newMatch" | "share" | "external" | "chat";

export type InAppAlertTarget = "customer" | "property" | "schedule" | "chat";

export type InAppAlert = {
  /** 발생 건을 구분하는 식별자 — 같은 대상이 사라졌다 다시 생기면(발생 시각이 다르면) 다른 ID */
  id: string;
  kind: InAppAlertKind;
  /** 이동 대상에 맞는 작은 아이콘 */
  target: InAppAlertTarget;
  /** 알림 종류(와 협업·채팅의 상대 업체명) — 카드 첫 줄 */
  title: string;
  /** 본문 — 종류별 한 문장과 건수 */
  text: string;
  href: string;
  /** 발생 시각(작을수록 먼저) */
  since: number;
  /** 채팅 — 이 카드가 묶은 증가 이벤트 ID(카드를 끝낼 때 이것만 소비한다) */
  eventIds?: string[];
  /** 매칭(match/newMatch/external) — 계정별 쌍 키. 발생 시각·종류·방향이 달라도 같은 쌍은 같은 키(최초 1회만 표시) */
  bannerKey?: string;
};

/** id 는 발생 시각 기반 문자열이라 새로고침 뒤 번호가 다시 시작해도 이전 표시 이력과 겹치지 않는다 */
export type ChatEvent = { id: string; threadId: string; added: number; at: number };

export const MAX_QUEUE = 20;
export const MAX_VISIBLE_ALERTS = 3;
export const AUTO_HIDE_MS = 5_000;
/** 화면 최상단에서 safe-area 다음 8px. 헤더나 스크롤 위치에 의존하지 않는다. */
export const ALERT_STACK_TOP = "calc(env(safe-area-inset-top, 0px) + 8px)";
/** 한 카드의 300ms 입장 애니메이션이 끝난 뒤 다음 카드를 실제 마운트한다. */
export const ALERT_ENTER_INTERVAL_MS = 320;
export const SWIPE_DISMISS_PX = 36;
export const TAP_SLOP_PX = 10;
export const SWIPE_VELOCITY = 0.45;

/** 발생 시각 — 기록이 없는 기존 데이터는 0(ID 가 재계산마다 바뀌지 않게). 정렬에는 fallback 을 쓴다. */
function subjectLabel(side: "customer" | "property"): string {
  return side === "customer" ? "고객" : "매물";
}

function matchDescription(side: "customer" | "property", external = false): string {
  if (external) return side === "customer" ? "협업 조건에 맞는 매물 1건이 있어요." : "협업 조건에 맞는 고객 1명이 있어요.";
  return side === "customer" ? "내 고객 조건에 맞는 매물 1건이 있어요." : "내 매물 조건에 맞는 고객 1명이 있어요.";
}

function namedTitle(title: string, raw: unknown): string {
  const name = cleanAlertShopName(raw);
  return name ? `${title} · ${name}` : title;
}

const shareTargets = { customers: "customer", properties: "property", navi: "schedule" } as const;
const shareLabels = { customers: "고객", properties: "매물", navi: "일정" } as const;

function sinceOf(map: Record<string, number>, key: string): number {
  const v = map[key];
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

/** 현재 상태에서 알림 후보를 만든다 — 같은 ID·같은 링크는 한 번만(먼저 생긴 것 유지). */
/** 앱 안 카드에만 쓰는 상대 업체명(표시 전용·메모리) — 협업은 externalAlert key, 채팅은 방 ID 기준 */
export type CounterpartNames = {
  external?: ReadonlyMap<string, string>;
  chat?: ReadonlyMap<string, string>;
};

export function buildInAppCandidates(input: {
  team: AlertState;
  external: ExternalAlertState;
  chatEvents: readonly ChatEvent[];
  now: number;
  names?: CounterpartNames;
}): InAppAlert[] {
  const { team, external, chatEvents, now, names } = input;
  const out: InAppAlert[] = [];

  const matchGroups: { keys: string[]; kind: "match" | "newMatch"; side: "customer" | "property" }[] = [
    { keys: team.unseenMatchCustomer, kind: "match", side: "customer" },
    { keys: team.unseenMatchProperty, kind: "match", side: "property" },
    { keys: team.unseenNewMatchCustomer, kind: "newMatch", side: "customer" },
    { keys: team.unseenNewMatchProperty, kind: "newMatch", side: "property" },
  ];
  for (const g of matchGroups) {
    // 초기화(첫 기준선)가 끝난 상태만 후보 — 기준선 전 목록을 새 알림으로 오인하지 않는다
    if (g.kind === "match" ? !team.matchSeeded : !team.newMatchSeeded) continue;
    for (const pairKey of g.keys) {
      const parsed = parseMatchPairKey(pairKey);
      if (!parsed) continue;
      const since = sinceOf(team.alertSince, pairAlertSinceKey(g.kind, pairKey));
      out.push({
        id: `${g.kind}:${g.side}:${pairKey}@${since}`,
        kind: g.kind,
        target: g.side,
        title: `새 매칭 · ${subjectLabel(g.side)}${g.kind === "newMatch" ? " · 사이트내" : ""}`,
        text: matchDescription(g.side),
        href: deepLinkForMatchPair(parsed.customerId, parsed.propertyId, g.side),
        since: since || now,
        bannerKey: internalBannerKey(pairKey) ?? undefined,
      });
    }
  }

  for (const tab of ["customers", "properties", "navi"] as const) {
    if (!team.shareSeeded[tab]) continue;
    for (const id of team.unseenShare[tab]) {
      const since = sinceOf(team.alertSince, `share:${tab}:${id}`);
      out.push({
        id: `share:${tab}:${id}@${since}`,
        kind: "share",
        target: shareTargets[tab],
        title: `신규 팀공유 · ${shareLabels[tab]}`,
        text: formatShareAlertBody(tab),
        href: deepLinkForShareAlert(tab, id),
        since: since || now,
      });
    }
  }

  for (const u of external.baselineDone ? external.unseen : []) {
    out.push({
      id: `ext:${u.key}@${u.since}`,
      kind: "external",
      target: u.baseKind,
      title: namedTitle(`협업매칭 · ${subjectLabel(u.baseKind)}`, names?.external?.get(u.key)),
      text: matchDescription(u.baseKind, true),
      href: externalAlertHref(u),
      since: u.since,
      bannerKey: externalBannerKey(u.key) ?? undefined,
    });
  }

  // 채팅은 방별 새 증가 이벤트 — 같은 방의 이벤트는 한 카드로 묶는다
  const byThread = new Map<string, { first: ChatEvent; added: number; at: number; ids: string[] }>();
  for (const e of chatEvents) {
    const g = byThread.get(e.threadId);
    if (!g) byThread.set(e.threadId, { first: e, added: e.added, at: e.at, ids: [e.id] });
    else {
      g.added += e.added;
      g.at = Math.min(g.at, e.at);
      g.ids.push(e.id);
          }
  }
  for (const g of byThread.values()) {
    out.push({
      id: `chat:${g.first.threadId}@${g.first.id}`,
      kind: "chat",
      target: "chat",
      title: namedTitle("채팅 · 새 메시지", names?.chat?.get(g.first.threadId)),
      text: formatChatAlertText(g.added),
      href: `/chat/${encodeURIComponent(g.first.threadId)}`,
      since: g.at,
      eventIds: g.ids,
    });
  }

  // 같은 ID·같은 링크 중복 제거(먼저 생긴 것 유지), 발생 순 정렬
  out.sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
  const ids = new Set<string>();
  const hrefs = new Set<string>();
  return out.filter((a) => {
    if (ids.has(a.id) || hrefs.has(a.href)) return false;
    ids.add(a.id);
    hrefs.add(a.href);
    return true;
  });
}

// ---------------------------------------------------------------------------
// 큐 — 앞 3개 표시, 맨 앞만 시간 종료. 아직 표시하지 않은 대기 항목은 소비하지 않는다.
// ---------------------------------------------------------------------------

/**
 * 새 후보를 큐에 합친다.
 * - 이미 표시한 이력(shown)에 있는 알림은 새로 넣지 않는다. 현재 화면의 활성 ID만 큐에 유지한다.
 * - 후보에서 사라진 대기 항목(다른 곳에서 확인·해제됨)은 뺀다. 단 채팅 이벤트는 상태가 아니라 사건이라 유지한다.
 * - 이미 큐에 있는 항목의 순서는 유지하고 새 항목은 뒤에 붙는다(합류). 큐 길이는 MAX_QUEUE.
 */
export function mergeQueue(queue: readonly InAppAlert[], candidates: readonly InAppAlert[], shown: ReadonlySet<string>, activeIds: ReadonlySet<string> = new Set()): InAppAlert[] {
  const candIds = new Set(candidates.map((c) => c.id));
  const byId = new Map(candidates.map((c) => [c.id, c]));
  // 대기 중 카드의 제목만 최신으로 맞춘다(상대 업체명이 나중에 도착해도 반영) — ID·순서·링크·본문은 그대로
  const kept = queue
    .filter((q) => candIds.has(q.id) && (!shown.has(q.id) || activeIds.has(q.id)))
    .map((q) => {
      const title = byId.get(q.id)?.title;
      return title !== undefined && title !== q.title ? { ...q, title } : q;
    });
  const have = new Set(kept.map((q) => q.id));
  const haveHref = new Set(kept.map((q) => q.href));
  const added = candidates.filter((c) => !shown.has(c.id) && !have.has(c.id) && !haveHref.has(c.href));
  const next = [...kept, ...added].slice(0, MAX_QUEUE);
  // 내용이 같으면 같은 배열(불필요한 렌더 방지)
  return next.length === queue.length && next.every((n, i) => n.id === queue[i].id && n.text === queue[i].text && n.title === queue[i].title) ? (queue as InAppAlert[]) : next;
}

/** 표시 순서대로 최대 3개. 자동 종료는 호출부에서 첫 카드만 허용한다. */
export function visibleAlerts(queue: readonly InAppAlert[]): InAppAlert[] {
  return queue.slice(0, MAX_VISIBLE_ALERTS);
}

/** 실제 입장한 ID만 카드로 렌더하고 표시 이력에 기록한다. */
export type AlertAdmission = { ids: readonly string[]; lastAt: number | null };
export const EMPTY_ALERT_ADMISSION: AlertAdmission = { ids: [], lastAt: null };

export function admittedAlerts(queue: readonly InAppAlert[], admission: AlertAdmission): InAppAlert[] {
  const ids = new Set(admission.ids);
  return visibleAlerts(queue).filter((card) => ids.has(card.id));
}

/** 화면이 보일 때만 다음 한 장의 입장을 예약한다. 첫 장은 즉시, 이후 간격은 320ms. */
export function nextAlertAdmission(
  queue: readonly InAppAlert[],
  admission: AlertAdmission,
  now: number,
  eligible: boolean
): { id: string; delayMs: number } | null {
  if (!eligible) return null;
  const next = visibleAlerts(queue).find((card) => !admission.ids.includes(card.id));
  if (!next) return null;
  const delayMs = admission.lastAt === null
    ? 0
    : Math.max(0, ALERT_ENTER_INTERVAL_MS - Math.max(0, now - admission.lastAt));
  return { id: next.id, delayMs };
}

/** 예약 시점의 대상이 여전히 다음 장일 때만 입장. 앞 카드를 다시 마운트하지 않는다. */
export function admitNextAlert(
  queue: readonly InAppAlert[],
  admission: AlertAdmission,
  id: string,
  now: number
): AlertAdmission {
  const next = nextAlertAdmission(queue, admission, now, true);
  if (!next || next.id !== id || next.delayMs > 0) return admission;
  return { ids: [...admittedAlerts(queue, admission).map((card) => card.id), id], lastAt: now };
}

/** 사용자가 어느 표시 카드를 닫아도 그 ID만 제거한다. 다른 건의 순서는 유지한다. */
export function dismissAlert(queue: readonly InAppAlert[], id: string): InAppAlert[] {
  return queue.some((q) => q.id === id) ? queue.filter((q) => q.id !== id) : (queue as InAppAlert[]);
}

// ---------------------------------------------------------------------------
// 표시 이력 — 계정별 로컬, 읽음 기록과 독립
// ---------------------------------------------------------------------------

export type ShownHistory = Record<string, number>;
const HISTORY_PREFIX = "realty_inapp_alert_shown_v1";
/** 사라진 알림의 이력을 지우기 전 유예 — 동기화 지연·일시 빈 상태로 되살아나는 재표시를 막는다 */
export const HISTORY_GRACE_MS = 60 * 60 * 1000;
export const HISTORY_MAX = 500;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function storage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadShownHistory(uid: string, store: StorageLike | null = storage()): ShownHistory {
  if (!store) return {};
  try {
    const raw = store.getItem(`${HISTORY_PREFIX}:${uid}`);
    if (!raw) return {};
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: ShownHistory = {};
    for (const [k, t] of Object.entries(v as Record<string, unknown>)) {
      if (typeof t === "number" && Number.isFinite(t)) out[k] = t;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveShownHistory(uid: string, history: ShownHistory, store: StorageLike | null = storage()) {
  if (!store) return;
  try {
    store.setItem(`${HISTORY_PREFIX}:${uid}`, JSON.stringify(history));
  } catch {
    /* 저장 불가 — 메모리 이력만 */
  }
}

export function recordShown(history: ShownHistory, id: string, now: number): ShownHistory {
  if (history[id] !== undefined) return history;
  return { ...history, [id]: now };
}

/**
 * 현재 존재하는 알림(present)에 없고 유예가 지난 이력을 지운다. 지금 존재하는 알림의 이력은 항상 유지한다.
 * 이력이 너무 많으면 오래된 것부터 줄인다(존재하는 알림 제외).
 */
export function pruneHistory(history: ShownHistory, present: ReadonlySet<string>, now: number): ShownHistory {
  let next: ShownHistory | null = null;
  for (const [id, at] of Object.entries(history)) {
    // 매칭 표시 기록은 일시적으로 후보가 비거나 1시간이 지나도 지우지 않는다(상한에서만 오래된 것부터 정리)
    if (bannerKeyOfAlertId(id)) continue;
    if (!present.has(id) && now - at > HISTORY_GRACE_MS) {
      next ??= { ...history };
      delete next[id];
    }
  }
  const cur = next ?? history;
  const keys = Object.keys(cur);
  if (keys.length > HISTORY_MAX) {
    const drop = keys
      .filter((k) => !present.has(k))
      .sort((a, b) => Number(Boolean(bannerKeyOfAlertId(a))) - Number(Boolean(bannerKeyOfAlertId(b))) || cur[a] - cur[b])
      .slice(0, keys.length - HISTORY_MAX);
    if (drop.length > 0) {
      next = { ...cur };
      for (const k of drop) delete next[k];
    }
  }
  return next ?? history;
}

// ---------------------------------------------------------------------------
// 제스처 — 탭(이동)과 좌·우·위 쓸기(화면만 닫기)를 구분한다.
// ---------------------------------------------------------------------------

export type GestureResult = "dismiss" | "tap" | "none";
export type AlertSwipeDirection = "left" | "right" | "up";

/** 가장 크게 움직인 축으로 방향을 결정한다. 아래로 미는 동작은 닫지 않는다. */
export function alertSwipeDirection(dx: number, dy: number): AlertSwipeDirection | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? "left" : "right";
  return dy < 0 ? "up" : null;
}

export function classifyGesture(input: { dy: number; dx?: number; elapsedMs: number }): GestureResult {
  const dy = Number.isFinite(input.dy) ? input.dy : 0;
  const dx = Number.isFinite(input.dx ?? 0) ? (input.dx ?? 0) : 0;
  const elapsed = Math.max(input.elapsedMs, 1);
  const direction = alertSwipeDirection(dx, dy);
  const distance = direction === "up" ? -dy : Math.abs(dx);
  // 최상단 카드에서도 느린 위쪽 드래그가 가능하도록 위는 24px로 둔다.
  const threshold = direction === "up" ? 24 : SWIPE_DISMISS_PX;
  if (direction && (distance >= threshold || (distance > TAP_SLOP_PX && distance / elapsed > SWIPE_VELOCITY))) return "dismiss";
  if (Math.abs(dy) <= TAP_SLOP_PX && Math.abs(dx) <= TAP_SLOP_PX) return "tap";
  return "none";
}

/** 알림을 표시하지 않는 화면 — 관리자·로그인·가입 */
export function alertsHiddenOnPath(pathname: string): boolean {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/signup" ||
    pathname.startsWith("/signup/")
  );
}

/**
 * 표시 이력을 남겨도 되는가 — 카드가 실제로 그려진 상태(마운트·보이는 화면·숨김 경로 아님·
 * 실제 입장 완료)일 때만. 그 전에는 미표시 알림을 소비하지 않는다.
 */
export function canRecordShown(s: { hasHead: boolean; mounted: boolean; hiddenPath: boolean; docVisible: boolean }): boolean {
  return s.hasHead && s.mounted && !s.hiddenPath && s.docVisible;
}
