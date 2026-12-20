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
import { pairAlertSinceKey, type AlertState, type ShareMeta } from "@/lib/teamAlerts";
import { bannerKeyOfAlertId, externalBannerKey, internalBannerKey } from "@/lib/matchBannerHistory";
import type { ShareEvent } from "@/lib/shareAck";
import { buildShareClaim, type ChatBannerClaim, type ServerBannerClaim } from "@/lib/inAppBannerClaim";
import { compareUnreadPosition, type UnreadPosition } from "@/lib/inquiryUnread";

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
  /** D4의 카드에 실제로 포함된 메시지 키. 이후 수신은 별도 카드다. */
  chatKeys?: string[];
  /** 매칭(match/newMatch/external) — 계정별 쌍 키. 발생 시각·종류·방향이 달라도 같은 쌍은 같은 키(최초 1회만 표시) */
  bannerKey?: string;
  /**
   * 공유·채팅 — 입장 직전 서버에 요청할 선점 내용(세대/위치). 기존 공유·채팅 카드는 항상 가진다(없으면 후보가 되지 않는다 — 로컬 승인 없음).
   * 카드 ID 에 같은 세대/위치가 들어 있어, 새 세대·새 위치는 별도 카드(새 ID)가 된다 — 늦은 승패가 새 카드에 적용되지 않는다.
   */
  serverClaim?: ServerBannerClaim;
  /** 공유 — 소유자·세대가 없던 구 표시 이력 ID. 이 이력이 남아 있으면 같은 건을 다시 보여 주지 않는다(서버로 이관하지 않음) */
  legacyId?: string;
};

/** id 는 발생 시각 기반 문자열이라 새로고침 뒤 번호가 다시 시작해도 이전 표시 이력과 겹치지 않는다 */
export type ChatEvent = { id: string; threadId: string; added: number; at: number; position?: UnreadPosition; groupKey?: string };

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

function matchDescription(side: "customer" | "property", external = false, teamProperty = false): string {
  if (teamProperty) return "내 고객 조건에 맞는 팀원 매물 1건이 있어요.";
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

/** 같은 방 사건 중 가장 최신 위치로 만든 채팅 선점 요청 — 위치가 없으면 null(구 서버: 선점 없이 표시) */
export function chatClaimOf(threadId: string, events: readonly ChatEvent[]): ChatBannerClaim | null {
  let best: UnreadPosition | null = null;
  for (const e of events) {
    if (e.threadId !== threadId || !e.position) continue;
    if (!best || compareUnreadPosition(e.position, best) > 0) best = e.position;
  }
  return best ? { type: "chat", threadId, at: best.at, messageId: best.messageId } : null;
}

/**
 * 구 공유 표시 이력 ID(`share:{tab}:{id}@{since}`) — 소유자·서버 세대가 없던 시절의 로컬 기록.
 * 서버 선점으로 이관하지 않고 로컬에만 보존하며, 같은 항목·같은 발생 시각의 새 카드를 다시 보여 주지 않는 근거로만 쓴다.
 */
export function legacyShareAlertId(tab: "customers" | "properties" | "navi", id: string, since: number): string {
  return `share:${tab}:${id}@${since}`;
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
  teamPropertyPairs?: ReadonlySet<string>;
  /**
   * 이번 세션 전체 목록 동기화에서 얻은 공유 항목의 소유자·서버 세대. 소유자와 세대(0 이상)가 모두 확정된 공유 항목만 후보가 된다
   * (동기화 전 복원본·세대 필드 없는 구 응답·생략은 후보 없음 — 로컬로 표시를 승인하지 않는다. 미확인 배지는 별개로 유지).
   */
  shareMeta?: ReadonlyMap<string, ShareMeta>;
  shareEvents?: readonly ShareEvent[];
}): InAppAlert[] {
  const { team, external, chatEvents, now, names, shareMeta } = input;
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
      const teamProperty = g.kind === "match" && g.side === "customer" && input.teamPropertyPairs?.has(pairKey);
      const since = sinceOf(team.alertSince, pairAlertSinceKey(g.kind, pairKey));
      out.push({
        id: `${g.kind}:${g.side}:${pairKey}@${since}`,
        kind: g.kind,
        target: g.side,
        title: teamProperty ? "새 매칭 · 팀원 매물" : `새 매칭 · ${subjectLabel(g.side)}${g.kind === "newMatch" ? " · 사이트내" : ""}`,
        text: matchDescription(g.side, false, teamProperty),
        href: deepLinkForMatchPair(parsed.customerId, parsed.propertyId, g.side),
        since: since || now,
        bannerKey: internalBannerKey(pairKey) ?? undefined,
      });
    }
  }

  for (const tab of ["customers", "properties", "navi"] as const) {
    if (!team.shareSeeded[tab]) continue;
    const entries = input.shareEvents?.filter((e) => e.kind === tab)
      ?? team.unseenShare[tab].map((id) => buildShareClaim(tab, id, shareMeta?.get(`${tab}:${id}`)));
    for (const serverClaim of entries) {
      // 아직 이번 세션 목록으로 확인되지 않았거나 소유자·세대가 미확정인 건 — 표시하지 않는다(로컬 승인 없음)
      if (!serverClaim) continue;
      const id = serverClaim.itemId;
      const key = "key" in serverClaim && typeof serverClaim.key === "string" ? serverClaim.key : undefined;
      const since = sinceOf(team.alertSince, `share:${tab}:${id}`);
      out.push({
        // 소유자·세대가 ID 에 들어 있어 재공유(새 세대)는 새 카드가 된다
        id: key ? `${key}@0` : `share:${tab}:${serverClaim.ownerId}:g${serverClaim.generation}:${id}@${since}`,
        ...(key ? { bannerKey: key } : { legacyId: legacyShareAlertId(tab, id, since), serverClaim }),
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

  // D4에서는 같은 응답의 같은 방에서 생성된 고정 묶음만 표시한다.
  const batches = new Map<string, ChatEvent[]>();
  for (const e of chatEvents) {
    if (!e.groupKey) continue;
    const batch = batches.get(e.groupKey) ?? [];
    batch.push(e);
    batches.set(e.groupKey, batch);
  }
  for (const [key, batch] of batches) {
    const first = batch[0];
    const keys = batch.map(e => e.id);
    out.push({
      id: `${key}@batch`, bannerKey: key, chatKeys: keys, eventIds: keys,
      kind: "chat", target: "chat", since: first.at,
      title: namedTitle("채팅 · 새 메시지", names?.chat?.get(first.threadId)),
      text: formatChatAlertText(keys.length),
      href: `/chat/${encodeURIComponent(first.threadId)}`,
    });
  }

  // 채팅은 방별 새 증가 이벤트 — 같은 방의 이벤트는 한 카드로 묶는다
  const byThread = new Map<string, { first: ChatEvent; added: number; at: number; ids: string[] }>();
  for (const e of chatEvents) {
    if (e.groupKey) continue;
    const g = byThread.get(e.threadId);
    if (!g) byThread.set(e.threadId, { first: e, added: e.added, at: e.at, ids: [e.id] });
    else {
      g.added += e.added;
      g.at = Math.min(g.at, e.at);
      g.ids.push(e.id);
          }
  }
  for (const g of byThread.values()) {
    // 서버 메시지 위치가 없는 방(구 서버·위치 필드 누락)은 카드를 만들지 않는다 — 로컬 판단으로 승인하지 않는다(배지·읽음은 별개)
    const serverClaim = chatClaimOf(g.first.threadId, chatEvents);
    if (!serverClaim) continue;
    out.push({
      // 최신 메시지 위치가 ID 에 들어 있어 같은 방의 새 수신은 새 카드가 된다(이미 기다리던 카드에 흡수되지 않는다)
      id: `chat:${g.first.threadId}@${g.first.id}#${serverClaim.at}|${serverClaim.messageId}`,
      kind: "chat",
      target: "chat",
      title: namedTitle("채팅 · 새 메시지", names?.chat?.get(g.first.threadId)),
      text: formatChatAlertText(g.added),
      href: `/chat/${encodeURIComponent(g.first.threadId)}`,
      since: g.at,
      eventIds: g.ids,
      serverClaim,
    });
  }

  // 같은 ID·같은 링크 중복 제거(먼저 생긴 것 유지), 발생 순 정렬
  out.sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
  const ids = new Set<string>();
  const hrefs = new Set<string>();
  return out.filter((a) => {
    // 같은 ID를 쓰는 두 소유자의 공유도 각각 확인한다.
    if (ids.has(a.id) || (hrefs.has(a.href) && !(a.kind === "share" && a.bannerKey))) return false;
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
export function mergeQueue(
  queue: readonly InAppAlert[],
  candidates: readonly InAppAlert[],
  shownIn: ReadonlySet<string>,
  activeIds: ReadonlySet<string> = new Set(),
  /** 세션 내 재합류 억제(첫 lost·거절) — 실제 표시 이력(shown)과 구분해 전달하며 저장하지 않는다 */
  suppressed: ReadonlySet<string> = new Set()
): InAppAlert[] {
  const shown: ReadonlySet<string> = suppressed.size === 0 ? shownIn : new Set([...shownIn, ...suppressed]);
  const candIds = new Set(candidates.map((c) => c.id));
  const byId = new Map(candidates.map((c) => [c.id, c]));
  // 늦게 확인한 표시 문구만 반영한다. ID·순서·링크는 유지한다.
  // 채팅 카드 ID 에는 최신 메시지 위치가 들어 있어 같은 방의 새 수신은 새 ID 가 된다. 이미 입장한 카드는 후속 카드가 있어도 유지해
  // 자기 위치·사건만 소비하게 하고(새 위치를 흡수하지 않는다), 아직 입장 전 대기 카드는 새 ID 의 카드로 교체된다.
  const chatSuccessorHref = new Set(candidates.filter((c) => c.kind === "chat").map((c) => c.href));
  const kept = queue
    .filter(
      (q) =>
        (candIds.has(q.id) || (q.kind === "chat" && !q.chatKeys && activeIds.has(q.id) && chatSuccessorHref.has(q.href))) &&
        (!shown.has(q.id) || activeIds.has(q.id))
    )
    .map((q) => {
      const candidate = byId.get(q.id);
      // 일부 메시지만 다른 기기에서 확인한 경우 남은 키와 건수를 함께 갱신한다.
      if (candidate?.chatKeys && candidate.chatKeys.join() !== q.chatKeys?.join()) return candidate;
      if (candidate && q.kind === "match" && q.target === "customer" && candidate.text !== q.text) {
        return { ...q, title: candidate.title, text: candidate.text };
      }
      const title = candidate?.title;
      return title !== undefined && title !== q.title ? { ...q, title } : q;
    });
  const have = new Set(kept.map((q) => q.id));
  const haveHref = new Set(kept.map((q) => q.href));
  const added = candidates.filter((c) => !shown.has(c.id) && !have.has(c.id) && !haveHref.has(c.href));
  const next = [...kept, ...added].slice(0, MAX_QUEUE);
  // 내용이 같으면 같은 배열(불필요한 렌더 방지)
  return next.length === queue.length && next.every((n, i) => n.id === queue[i].id && n.text === queue[i].text && n.title === queue[i].title && n.chatKeys === queue[i].chatKeys) ? (queue as InAppAlert[]) : next;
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
export type PruneGuard = {
  /**
   * 공유 이력의 대상이 해당 종류의 '서버 전체 조회 성공본'에 없다고 확인됐을 때만 true.
   * 없으면(미조회·실패·부분 목록·로컬 수정본·계정 불일치) 항상 false — 공유 이력은 보존된다.
   */
  shareAbsent?: (tab: "customers" | "properties" | "navi", id: string) => boolean;
};

/**
 * `share:{tab}:{owner}:g{generation}:{id}@{since}`(현재) 또는 구 `share:{tab}:{id}@{since}` → 종류와 항목 ID (형식이 다르면 null)
 */
export function parseShareAlertId(alertId: string): { tab: "customers" | "properties" | "navi"; id: string } | null {
  const cur = /^share:(customers|properties|navi):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:g\d+:(.+)@[^@]*$/i.exec(alertId);
  if (cur) return { tab: cur[1] as "customers" | "properties" | "navi", id: cur[2] };
  const m = /^share:(customers|properties|navi):(.+)@[^@]*$/.exec(alertId);
  return m ? { tab: m[1] as "customers" | "properties" | "navi", id: m[2] } : null;
}

/**
 * 정리해도 안전한 이력인가 — 현재 후보·대기·표시 중 카드(present), 매칭 기록, 채팅 사건 이력,
 * 서버로 부재를 확인하지 못한 공유 이력은 절대 지우지 않는다.
 * 채팅은 큐가 비거나 미읽음 합계가 0이라는 사실만으로 특정 사건의 서버 상태를 알 수 없어 보존한다.
 */
function isRemovableHistoryId(id: string, present: ReadonlySet<string>, guard: PruneGuard | undefined): boolean {
  if (present.has(id) || bannerKeyOfAlertId(id)) return false;
  if (id.startsWith("chat:")) return false;
  if (id.startsWith("share:")) {
    const parsed = parseShareAlertId(id);
    return Boolean(parsed && guard?.shareAbsent?.(parsed.tab, parsed.id));
  }
  return true;
}

export function pruneHistory(history: ShownHistory, present: ReadonlySet<string>, now: number, guard?: PruneGuard): ShownHistory {
  let next: ShownHistory | null = null;
  for (const [id, at] of Object.entries(history)) {
    if (!isRemovableHistoryId(id, present, guard)) continue;
    if (now - at > HISTORY_GRACE_MS) {
      next ??= { ...history };
      delete next[id];
    }
  }
  const cur = next ?? history;
  const keys = Object.keys(cur);
  // 상한은 제거 가능한 기록 안에서만 적용한다(보호 대상 때문에 상한을 넘을 수 있다)
  const removable = keys.filter((k) => isRemovableHistoryId(k, present, guard));
  const over = keys.length - HISTORY_MAX;
  if (over > 0 && removable.length > 0) {
    const drop = removable.sort((a, b) => cur[a] - cur[b]).slice(0, over);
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
