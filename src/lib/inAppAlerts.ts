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
  formatChatAlertTitle,
  formatExternalMatchAlertText,
  formatExternalMatchAlertTitle,
  formatMatchAlertText,
  formatMatchAlertTitle,
  formatShareAlertBody,
  formatShareAlertTitle,
  parseMatchPairKey,
} from "@/lib/alertMessaging";
import { externalAlertHref, type ExternalAlertState } from "@/lib/externalMatchAlerts";
import { pairAlertSinceKey, type AlertState } from "@/lib/teamAlerts";

export type InAppAlertKind = "match" | "newMatch" | "share" | "external" | "chat";

export type InAppAlert = {
  /** 발생 건을 구분하는 식별자 — 같은 대상이 사라졌다 다시 생기면(발생 시각이 다르면) 다른 ID */
  id: string;
  kind: InAppAlertKind;
  /** 알림 종류(와 협업·채팅의 상대 업체명) — 카드 첫 줄 */
  title: string;
  /** 본문 — 종류별 한 문장과 건수 */
  text: string;
  href: string;
  /** 발생 시각(작을수록 먼저) */
  since: number;
  /** 채팅 — 이 카드가 묶은 증가 이벤트 ID(카드를 끝낼 때 이것만 소비한다) */
  eventIds?: string[];
};

/** id 는 발생 시각 기반 문자열이라 새로고침 뒤 번호가 다시 시작해도 이전 표시 이력과 겹치지 않는다 */
export type ChatEvent = { id: string; threadId: string; added: number; at: number };

export const MAX_QUEUE = 20;
export const AUTO_HIDE_MS = 5_000;
export const SWIPE_DISMISS_PX = 36;
export const TAP_SLOP_PX = 10;
export const SWIPE_VELOCITY = 0.45;

/** 발생 시각 — 기록이 없는 기존 데이터는 0(ID 가 재계산마다 바뀌지 않게). 정렬에는 fallback 을 쓴다. */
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
        title: formatMatchAlertTitle(g.kind),
        text: formatMatchAlertText(g.kind),
        href: deepLinkForMatchPair(parsed.customerId, parsed.propertyId, g.side),
        since: since || now,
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
        title: formatShareAlertTitle(tab),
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
      title: formatExternalMatchAlertTitle(names?.external?.get(u.key)),
      text: formatExternalMatchAlertText(),
      href: externalAlertHref(u),
      since: u.since,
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
      title: formatChatAlertTitle(names?.chat?.get(g.first.threadId)),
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
// 큐 — 한 번에 한 카드(맨 앞), 나머지는 대기. 아직 표시하지 않은 대기 항목은 소비하지 않는다.
// ---------------------------------------------------------------------------

/**
 * 새 후보를 큐에 합친다.
 * - 이미 표시한 이력(shown)에 있는 알림은 넣지 않는다.
 * - 후보에서 사라진 대기 항목(다른 곳에서 확인·해제됨)은 뺀다. 단 채팅 이벤트는 상태가 아니라 사건이라 유지한다.
 * - 이미 큐에 있는 항목의 순서는 유지하고 새 항목은 뒤에 붙는다(합류). 큐 길이는 MAX_QUEUE.
 */
export function mergeQueue(queue: readonly InAppAlert[], candidates: readonly InAppAlert[], shown: ReadonlySet<string>): InAppAlert[] {
  const candIds = new Set(candidates.map((c) => c.id));
  const byId = new Map(candidates.map((c) => [c.id, c]));
  // 대기 중 카드의 제목만 최신으로 맞춘다(상대 업체명이 나중에 도착해도 반영) — ID·순서·링크·본문은 그대로
  const kept = queue
    .filter((q) => candIds.has(q.id) && !shown.has(q.id))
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

/** 맨 앞 카드를 끝낸다(탭 이동·닫기·자동 종료·스와이프 모두 같다). 다른 대기 항목은 그대로. */
export function dismissHead(queue: readonly InAppAlert[], id: string): InAppAlert[] {
  return queue[0]?.id === id ? queue.slice(1) : (queue as InAppAlert[]);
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
      .sort((a, b) => cur[a] - cur[b])
      .slice(0, keys.length - HISTORY_MAX);
    if (drop.length > 0) {
      next = { ...cur };
      for (const k of drop) delete next[k];
    }
  }
  return next ?? history;
}

// ---------------------------------------------------------------------------
// 제스처 — 탭(이동)과 위로 쓸기(닫기)를 구분한다. 쓸어 올린 뒤에는 이동하지 않는다.
// ---------------------------------------------------------------------------

export type GestureResult = "dismiss" | "tap" | "none";

export function classifyGesture(input: { dy: number; dx?: number; elapsedMs: number }): GestureResult {
  const dy = Number.isFinite(input.dy) ? input.dy : 0;
  const dx = Number.isFinite(input.dx ?? 0) ? Math.abs(input.dx ?? 0) : 0;
  const elapsed = Math.max(input.elapsedMs, 1);
  const velocity = -dy / elapsed;
  // 가로가 더 큰 움직임은 닫기도 이동도 아니다
  if (dx > TAP_SLOP_PX * 2 || (dx > TAP_SLOP_PX && dx > Math.abs(dy))) return "none";
  if (dy < -SWIPE_DISMISS_PX || (dy < -TAP_SLOP_PX && velocity > SWIPE_VELOCITY)) return "dismiss";
  if (Math.abs(dy) <= TAP_SLOP_PX && dx <= TAP_SLOP_PX) return "tap";
  return "none"; // 조금 끌었다 놓음/아래로 끎 — 이동도 닫기도 하지 않는다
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
 * 현재 경로의 헤더 위치 측정 완료)일 때만. 그 전에는 미표시 알림을 소비하지 않는다.
 */
export function canRecordShown(s: { hasHead: boolean; mounted: boolean; hiddenPath: boolean; docVisible: boolean; headerMeasured: boolean }): boolean {
  return s.hasHead && s.mounted && !s.hiddenPath && s.docVisible && s.headerMeasured;
}
