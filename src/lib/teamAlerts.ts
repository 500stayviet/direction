"use client";

import { RESHARE_PUSH_ENABLED, shareScope, shareWatermarks, type ShareWatermarks } from "./resharePush";

import {
  formatOwnMatchBadgeLabel,
  formatSiteMatchBadgeLabel,
} from "@/lib/alertLabels";
import {
  matchPairKey as matchPairKeyFromMessaging,
  parseMatchPairKey as parseMatchPairKeyFromMessaging,
} from "@/lib/alertMessaging";
import { isLegacyDemoId, isLegacyDemoPairKey, isLegacyDemoSinceKey } from "@/lib/legacyDemoIds";
import type { MatchEntityKind } from "@/lib/matchPools";
import { isShareGeneration } from "@/lib/inAppBannerClaim";

export type AlertTab = "customers" | "properties" | "navi";
/** 고객 상세에서 본 매칭 vs 매물 상세에서 본 매칭 — 서로 독립 */
export type MatchAlertSide = "customer" | "property";

export type AlertState = {
  shareReadThrough?: ShareWatermarks;
  shareSeeded: Record<AlertTab, boolean>;
  matchSeeded: boolean;
  newMatchSeeded: boolean;
  knownShare: Record<AlertTab, string[]>;
  unseenShare: Record<AlertTab, string[]>;
  knownMatch: string[];
  knownNewMatch: string[];
  /** 고객 상세 → 조건에 맞는 매물 미열람 (내 리스트) */
  unseenMatchCustomer: string[];
  /** 매물 상세 → 조건에 맞는 고객 미열람 (내 리스트) */
  unseenMatchProperty: string[];
  /** 고객 상세 → 사이트내 공유 매물 미열람 */
  unseenNewMatchCustomer: string[];
  /** 매물 상세 → 사이트내 공유 고객 미열람 */
  unseenNewMatchProperty: string[];
  /** 뱃지 등장 시각 — key 예: share:customers:id, match:c:id, newMatch:p:id */
  alertSince: Record<string, number>;
};

export type ListCardBadgeKind = "share" | "match" | "newMatch" | "deadline";

export type ListCardBadge = {
  kind: ListCardBadgeKind;
  label: string;
  at: number;
};

const STORAGE_PREFIX = "realty_team_alerts_v2";

const emptyTabLists = (): Record<AlertTab, string[]> => ({
  customers: [],
  properties: [],
  navi: [],
});

const emptyTabFlags = (): Record<AlertTab, boolean> => ({
  customers: false,
  properties: false,
  navi: false,
});

const emptyState = (): AlertState => ({
  shareSeeded: emptyTabFlags(),
  matchSeeded: false,
  newMatchSeeded: false,
  knownShare: emptyTabLists(),
  unseenShare: emptyTabLists(),
  knownMatch: [],
  knownNewMatch: [],
  unseenMatchCustomer: [],
  unseenMatchProperty: [],
  unseenNewMatchCustomer: [],
  unseenNewMatchProperty: [],
  alertSince: {},
});

type Listener = () => void;
const listeners = new Set<Listener>();

let userId: string | null = null;
let state: AlertState = emptyState();
let skipRemoteUiPrefsSync = false;

/**
 * 사용자가 실제로 "확인"한 사건(markShareSeen/markMatchSeen) — OS 알림 정리의 유일한 근거.
 * 공유 철회·매칭 조건 소멸·원격 동기화로 목록에서 사라진 것은 확인이 아니므로 기록하지 않는다.
 * 메모리 전용·계정 전환 시 비움. tag 는 OS 알림 태그(match:/newMatch:/share:) 형식, at 은 확인 시각.
 */
type SeenShare = { scope: string; generation: number };
export type SeenEvent = { seq: number; uid: string; tag: string; at: number; share?: SeenShare };
const EMPTY_SEEN: readonly SeenEvent[] = Object.freeze([]);
let seenEvents: readonly SeenEvent[] = EMPTY_SEEN;
let seenSeq = 0;

function noteSeen(tag: string, share?: SeenShare) {
  if (!userId) return;
  seenSeq += 1;
  seenEvents = [...seenEvents.slice(-199), { seq: seenSeq, uid: userId, tag, at: Date.now(), ...(share && { share }) }];
}

/** 현재 계정의 확인 사건 — 참조는 새 사건이 생길 때만 바뀐다 */
export function getSeenEvents(): readonly SeenEvent[] {
  return seenEvents;
}

/**
 * 상세에서 먼저 확인한 쌍 — 전역 스캔이 같은 쌍을 신규로 되살리지 않게 한다(메모리 전용, 계정 전환 시 비움).
 * 키: `${match|newMatch}:${pairKey}`
 */
const seenPairs = new Set<string>();
/** 본인 소유끼리 확인된 내 매칭 키 — 최근 동기화 기준(메모리 전용, 계정 전환 시 비움) */
let ownMutualKeys: ReadonlySet<string> = new Set();
/** 상세가 정상 조회로 확인한 신규 쌍의 상대 ID — 메모리 전용. 키: `${tab}:${baseId}` */
const detailObserved = new Map<string, { sig: string; ids: string[] }>();
let observedVersion = 0;

function notify() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* ignore */
    }
  });
}

function storageKey(uid: string) {
  return `${STORAGE_PREFIX}:${uid}`;
}

function persist() {
  if (typeof window === "undefined" || !userId) return;
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(state));
  } catch {
    /* ignore */
  }
  if (!skipRemoteUiPrefsSync) {
    void import("./userUiPrefs").then((m) => m.scheduleUiPrefsPush());
  }
}

function loadFromStorage(uid: string): AlertState {
  if (typeof window === "undefined") return emptyState();
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<AlertState>;
    return dropLegacyDemoAlertState({
      shareSeeded: {
        customers: Boolean(parsed.shareSeeded?.customers),
        properties: Boolean(parsed.shareSeeded?.properties),
        navi: Boolean(parsed.shareSeeded?.navi),
      },
      ...shareWatermarks(parsed.shareReadThrough),
      matchSeeded: Boolean(parsed.matchSeeded),
      newMatchSeeded: Boolean(parsed.newMatchSeeded),
      knownShare: {
        customers: parsed.knownShare?.customers ?? [],
        properties: parsed.knownShare?.properties ?? [],
        navi: parsed.knownShare?.navi ?? [],
      },
      unseenShare: {
        customers: parsed.unseenShare?.customers ?? [],
        properties: parsed.unseenShare?.properties ?? [],
        navi: parsed.unseenShare?.navi ?? [],
      },
      knownMatch: parsed.knownMatch ?? [],
      knownNewMatch: parsed.knownNewMatch ?? [],
      unseenMatchCustomer: parsed.unseenMatchCustomer ?? [],
      unseenMatchProperty: parsed.unseenMatchProperty ?? [],
      unseenNewMatchCustomer: parsed.unseenNewMatchCustomer ?? [],
      unseenNewMatchProperty: parsed.unseenNewMatchProperty ?? [],
      alertSince:
        parsed.alertSince && typeof parsed.alertSince === "object"
          ? (parsed.alertSince as Record<string, number>)
          : {},
    });
  } catch {
    return emptyState();
  }
}

/**
 * 체험 샘플 폐지(8-24) 일회성 호환 정규화 — 예전 로컬/원격 알림 상태에 남은 샘플 항목만 정확한 ID로 제거한다.
 * 같은 입력에 몇 번을 적용해도 결과가 같다(멱등). 정상 항목·읽음 상태·다른 키·다른 계정 상태는 건드리지 않는다.
 */
export function dropLegacyDemoAlertState(s: AlertState): AlertState {
  const ids = (list: string[]) => list.filter((id) => !isLegacyDemoId(id));
  const keys = (list: string[]) =>
    list.filter((key) => !isLegacyDemoPairKey(key) && !isLegacyDemoId(key));
  const nextAlertSince: Record<string, number> = {};
  for (const [key, value] of Object.entries(s.alertSince ?? {})) {
    if (!isLegacyDemoSinceKey(key)) nextAlertSince[key] = value;
  }
  const legacy = s as AlertState & { preserveDemoMatchAlerts?: unknown };
  const { preserveDemoMatchAlerts: _drop, ...rest } = legacy;
  void _drop;
  return {
    ...rest,
    knownShare: {
      customers: ids(s.knownShare.customers),
      properties: ids(s.knownShare.properties),
      navi: ids(s.knownShare.navi),
    },
    unseenShare: {
      customers: ids(s.unseenShare.customers),
      properties: ids(s.unseenShare.properties),
      navi: ids(s.unseenShare.navi),
    },
    knownMatch: keys(s.knownMatch),
    knownNewMatch: keys(s.knownNewMatch),
    unseenMatchCustomer: keys(s.unseenMatchCustomer),
    unseenMatchProperty: keys(s.unseenMatchProperty),
    unseenNewMatchCustomer: keys(s.unseenNewMatchCustomer),
    unseenNewMatchProperty: keys(s.unseenNewMatchProperty),
    alertSince: nextAlertSince,
  };
}

function sortedUnique(ids: Iterable<string>): string[] {
  return [...new Set([...ids].filter(Boolean))].sort();
}

function sameList(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function noteAlertSince(key: string) {
  if (!state.alertSince[key]) {
    state.alertSince = { ...state.alertSince, [key]: Date.now() };
  }
}

export function pairAlertSinceKey(
  kind: "match" | "newMatch",
  pairKey: string
): string {
  return `${kind}:pair:${pairKey}`;
}

function notePairAlertSince(kind: "match" | "newMatch", pairKey: string) {
  const key = pairAlertSinceKey(kind, pairKey);
  if (!state.alertSince[key]) {
    state.alertSince = { ...state.alertSince, [key]: Date.now() };
  }
}

function clearAlertSince(key: string) {
  if (!(key in state.alertSince)) return;
  const next = { ...state.alertSince };
  delete next[key];
  state.alertSince = next;
}

function alertSinceOrNow(key: string): number {
  return state.alertSince[key] ?? Date.now();
}

function shareAlertKey(tab: AlertTab, id: string) {
  return `share:${tab}:${id}`;
}

function matchAlertKey(side: "customer" | "property", id: string) {
  return side === "customer" ? `match:c:${id}` : `match:p:${id}`;
}

function newMatchAlertKey(side: "customer" | "property", id: string) {
  return side === "customer" ? `newMatch:c:${id}` : `newMatch:p:${id}`;
}

function deadlineAlertKey(tab: AlertTab, id: string) {
  return `deadline:${tab}:${id}`;
}


function applyOneSidedUnseen(
  key: string,
  side: MatchEntityKind | undefined,
  unseenC: Set<string>,
  unseenP: Set<string>,
  sinceKey: (side: "customer" | "property", id: string) => string,
  fallbackBoth: boolean,
  pairKind: "match" | "newMatch"
) {
  const customerSeen = seenPairs.has(`${pairKind}:customer:${key}`);
  const propertySeen = seenPairs.has(`${pairKind}:property:${key}`);
  const parsed = parseMatchPairKey(key);
  if (side === "customer") {
    if (customerSeen) return;
    unseenC.add(key);
    if (parsed) noteAlertSince(sinceKey("customer", parsed.customerId));
    notePairAlertSince(pairKind, key);
    return;
  }
  if (side === "property") {
    if (propertySeen) return;
    unseenP.add(key);
    if (parsed) noteAlertSince(sinceKey("property", parsed.propertyId));
    notePairAlertSince(pairKind, key);
    return;
  }
  if (!fallbackBoth || (customerSeen && propertySeen)) return;
  if (!customerSeen) unseenC.add(key);
  if (!propertySeen) unseenP.add(key);
  if (parsed) {
    if (!customerSeen) noteAlertSince(sinceKey("customer", parsed.customerId));
    if (!propertySeen) noteAlertSince(sinceKey("property", parsed.propertyId));
  }
  notePairAlertSince(pairKind, key);
}

function buildOneSidedUnseen(
  keys: Iterable<string>,
  sides: Map<string, MatchEntityKind> | undefined,
  sinceKey: (side: "customer" | "property", id: string) => string,
  fallbackBoth: boolean,
  pairKind: "match" | "newMatch"
): { customer: string[]; property: string[] } {
  const unseenC = new Set<string>();
  const unseenP = new Set<string>();
  for (const key of keys) {
    applyOneSidedUnseen(
      key,
      sides?.get(key),
      unseenC,
      unseenP,
      sinceKey,
      fallbackBoth,
      pairKind
    );
  }
  return {
    customer: sortedUnique(unseenC),
    property: sortedUnique(unseenP),
  };
}

export {
  formatOwnMatchBadgeLabel,
  formatSiteMatchBadgeLabel,
} from "@/lib/alertLabels";

export function subscribeTeamAlerts(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getTeamAlertsSnapshot(): AlertState {
  return state;
}

/** 현재 계정에서 실제 syncMatchPairs 가 한 번 완료됐는지 — 캐시 matchSeeded 와 무관(메모리 전용) */
let matchSyncedOwner: string | null = null;

export function hasMatchPairsSynced(uid: string | null | undefined): boolean {
  return !!uid && userId === uid && matchSyncedOwner === uid;
}

/** 목록 정렬용 내부 준비 — 소유 계정 일치 + 시드 완료 + 본인 첫 실제 동기화 완료 */
export function isInternalMatchOrderReady(uid: string | null | undefined): boolean {
  return (
    !!uid && userId === uid && state.matchSeeded && state.newMatchSeeded && matchSyncedOwner === uid
  );
}

/** 현재 상태가 속한 계정 — 다른 계정 상태를 후보로 쓰지 않기 위한 확인용 */
export function getTeamAlertsOwner(): string | null {
  return userId;
}

export function applyAlertStateFromRemote(next: AlertState) {
  skipRemoteUiPrefsSync = true;
  state = dropLegacyDemoAlertState(next);
  persist();
  notify();
  skipRemoteUiPrefsSync = false;
}

export function ensureTeamAlertsUser(uid: string | null | undefined) {
  const next = uid?.trim() || null;
  if (next === userId) return;
  userId = next;
  state = next ? loadFromStorage(next) : emptyState();
  seenEvents = EMPTY_SEEN; // 이전 계정의 확인 사건은 버린다
  seenPairs.clear();
  shareMeta = EMPTY_SHARE_META; // 선점 메타는 이번 계정의 전체 목록 동기화 뒤에만 채운다
  genRecord = next ? loadGenRecord(next) : emptyGenRecord();
  ownMutualKeys = new Set();
  matchSyncedOwner = null;
  detailObserved.clear();
  observedVersion += 1;
  notify();
}

export function matchPairKey(customerId: string, propertyId: string): string {
  return matchPairKeyFromMessaging(customerId, propertyId);
}

export function parseMatchPairKey(
  key: string
): { customerId: string; propertyId: string } | null {
  return parseMatchPairKeyFromMessaging(key);
}

// ---------------------------------------------------------------------------
// 공유 배너 서버 선점용 메타 — 소유자·서버 공유 세대. 표시 판단 입력일 뿐 승인 근거가 아니다(승인은 서버 049).
// ---------------------------------------------------------------------------

/** 공유 항목 한 건의 서버 매핑값 — 필드가 없으면 생략(구 DB). 세대 0 은 038·040 이전 공유 행의 유효한 값이다 */
export type ShareItemInput = string | { id: string; ownerId?: string | null; generation?: number | null };
/** generation null = 서버가 세대를 주지 않음(미확정) — 0 과 다르다. 미확정 항목은 배너 후보가 되지 못한다(로컬 승인 없음) */
export type ShareMeta = { ownerId: string | null; generation: number | null };

const EMPTY_SHARE_META: ReadonlyMap<string, ShareMeta> = new Map();
/** 이번 세션의 전체 목록 동기화에서 얻은 값 — 키 `${tab}:${id}`. 바뀔 때만 새 Map 으로 교체한다 */
let shareMeta: ReadonlyMap<string, ShareMeta> = EMPTY_SHARE_META;

/**
 * 계정별 로컬 기록: 각 공유 항목에서 마지막으로 관측한 서버 세대 — 세대 증가(재공유) 감지용(동기화하지 않음).
 * 서버 선점(049)의 근거가 아니다. 구 표시 이력을 이 기록의 시각과 비교해 서버 기록으로 이관하지 않는다.
 */
export type ShareGenRecord = Record<AlertTab, Record<string, { g: number; at: number }>>;
const GEN_PREFIX = "realty_share_gen_v1";
const emptyGenRecord = (): ShareGenRecord => ({ customers: {}, properties: {}, navi: {} });
let genRecord: ShareGenRecord = emptyGenRecord();

function loadGenRecord(uid: string): ShareGenRecord {
  const out = emptyGenRecord();
  if (typeof localStorage === "undefined") return out; // 서버(SSR)에는 localStorage 가 없다 — window 존재 여부에 묶지 않는다
  try {
    const raw = localStorage.getItem(`${GEN_PREFIX}:${uid}`);
    if (!raw) return out;
    const parsed = JSON.parse(raw) as Partial<Record<AlertTab, Record<string, { g?: unknown; at?: unknown }>>>;
    for (const tab of ["customers", "properties", "navi"] as const) {
      for (const [id, v] of Object.entries(parsed?.[tab] ?? {})) {
        if (v && typeof v.g === "number" && Number.isSafeInteger(v.g) && v.g >= 0 && typeof v.at === "number" && Number.isFinite(v.at)) {
          out[tab][id] = { g: v.g, at: v.at };
        }
      }
    }
  } catch {
    /* 손상된 기록은 무시 — 세대 증가를 감지하지 못할 뿐 표시 이력은 영향 없음 */
  }
  return out;
}

function saveGenRecord() {
  if (typeof localStorage === "undefined" || !userId) return;
  try {
    localStorage.setItem(`${GEN_PREFIX}:${userId}`, JSON.stringify(genRecord));
  } catch {
    /* ignore */
  }
}

export function getShareClaimMeta(): ReadonlyMap<string, ShareMeta> {
  return shareMeta;
}

export function getShareGenRecord(): ShareGenRecord {
  return genRecord;
}

function normalizeShareInputs(items: readonly ShareItemInput[]): Map<string, ShareMeta> {
  const out = new Map<string, ShareMeta>();
  for (const it of items) {
    const id = typeof it === "string" ? it : it?.id;
    if (!id) continue;
    const g = typeof it === "string" ? null : it.generation;
    out.set(id, {
      ownerId: typeof it === "string" ? null : it.ownerId ?? null,
      generation: isShareGeneration(g) ? g : null,
    });
  }
  return out;
}

/** 이 탭의 메타를 교체한다. 바뀐 경우에만 true(구독자가 후보를 다시 계산하도록 상태 참조를 바꿀 때 쓴다) */
function replaceShareMeta(tab: AlertTab, incoming: ReadonlyMap<string, ShareMeta>): boolean {
  const prefix = `${tab}:`;
  let changed = false;
  const next = new Map<string, ShareMeta>();
  for (const [k, v] of shareMeta) {
    if (!k.startsWith(prefix)) next.set(k, v);
    else if (!incoming.has(k.slice(prefix.length))) changed = true;
  }
  for (const [id, m] of incoming) {
    const prev = shareMeta.get(prefix + id);
    if (!prev || prev.ownerId !== m.ownerId || prev.generation !== m.generation) changed = true;
    next.set(prefix + id, m);
  }
  if (changed) shareMeta = next;
  return changed;
}

/**
 * 팀원 공유·생성으로 내 리스트에 보이는 항목 동기화.
 * - 첫 동기화는 기준만 잡는다(과거 공유를 새 알림으로 만들지 않음).
 * - 이후 새로 나타난 항목, 또는 이미 알던 항목의 서버 공유 세대가 실제로 증가한 경우(재공유)를 새 알림으로 본다.
 *   세대를 모르는(필드 없음) 항목은 세대 증가를 판단하지 않는다. 세대 0 은 유효한 값이다.
 */
export function syncShareIds(
  tab: AlertTab,
  foreign: readonly ShareItemInput[],
  /** complete=false(재연결·느린/부분 목록·계정 미확인) — 새 항목 감지만 하고 부재 항목의 기록은 지우지 않는다. 기본 true */
  opts?: { complete?: boolean }
) {
  if (!userId) return;
  const complete = opts?.complete !== false;
  // 완전하지 않은 목록으로는 기준(seed)을 잡지 않는다 — 빠진 항목이 나중에 신규 알림으로 오인된다
  if (!complete && !state.shareSeeded[tab]) return;
  const entries = normalizeShareInputs(foreign);
  const incoming = new Set(entries.keys());
  if (!complete) {
    // 목록에 없는 기존 항목의 메타는 유지(교체하지 않고 병합)
    const prefix = `${tab}:`;
    for (const [k, v] of shareMeta) {
      const id = k.slice(prefix.length);
      if (k.startsWith(prefix) && !entries.has(id)) entries.set(id, v);
    }
  }
  const metaChanged = replaceShareMeta(tab, entries);

  // 세대 기록 갱신 — 처음 보는 세대만 현재 시각으로, 사라진 항목은 지운다
  const now = Date.now();
  const rec = { ...genRecord[tab] };
  const raised = new Set<string>();
  let recChanged = false;
  for (const [id, m] of entries) {
    const prev = rec[id];
    if (m.generation === null) continue; // 세대 미확정 — 증가 여부를 판단하지 않는다(0 은 유효한 값: 0→1 재공유 감지)
    if (!prev) {
      rec[id] = { g: m.generation, at: now };
      recChanged = true;
    } else if (m.generation > prev.g) {
      rec[id] = { g: m.generation, at: now };
      raised.add(id);
      recChanged = true;
    }
  }
  for (const id of Object.keys(rec)) {
    if (complete && !incoming.has(id)) {
      delete rec[id];
      recChanged = true;
    }
  }
  if (recChanged) {
    genRecord = { ...genRecord, [tab]: rec };
    saveGenRecord();
  }

  if (!state.shareSeeded[tab]) {
    const baseline: ShareWatermarks = {};
    if (RESHARE_PUSH_ENABLED) {
      for (const [id, meta] of entries) {
        if (meta.ownerId && meta.generation !== null) {
          baseline[shareScope({ tab, id, ownerId: meta.ownerId })] = meta.generation;
        }
      }
    }
    state = {
      ...state,
      ...shareWatermarks(state.shareReadThrough, baseline),
      shareSeeded: { ...state.shareSeeded, [tab]: true },
      knownShare: {
        ...state.knownShare,
        [tab]: sortedUnique(incoming),
      },
      unseenShare: { ...state.unseenShare, [tab]: [] },
    };
    persist();
    notify();
    return;
  }

  const known = new Set(state.knownShare[tab]);
  const unseen = new Set(state.unseenShare[tab]);

  for (const id of incoming) {
    if (!known.has(id)) {
      known.add(id);
      unseen.add(id);
      noteAlertSince(shareAlertKey(tab, id));
    } else if (raised.has(id)) {
      // 사라졌다 돌아온 것을 보지 못했어도(오프라인·사이 동기화 누락) 서버 세대가 올랐으면 재공유 — 새 발생 건으로 만든다
      unseen.add(id);
      clearAlertSince(shareAlertKey(tab, id));
      noteAlertSince(shareAlertKey(tab, id));
    }
  }
  if (complete) {
    for (const id of [...known]) {
      if (!incoming.has(id)) {
        known.delete(id);
        unseen.delete(id);
        clearAlertSince(shareAlertKey(tab, id));
      }
    }
    for (const id of [...unseen]) {
      if (!incoming.has(id)) unseen.delete(id);
    }
  }

  const nextKnown = sortedUnique(known);
  const nextUnseen = sortedUnique(unseen);
  if (
    sameList(nextKnown, state.knownShare[tab]) &&
    sameList(nextUnseen, state.unseenShare[tab]) &&
    raised.size === 0
  ) {
    if (metaChanged) {
      // 저장 상태는 같지만 선점 메타가 바뀌었다 — 후보를 다시 계산하도록 참조만 바꾼다(저장·원격 동기화 없음)
      state = { ...state };
      notify();
    }
    return;
  }

  state = {
    ...state,
    knownShare: { ...state.knownShare, [tab]: nextKnown },
    unseenShare: { ...state.unseenShare, [tab]: nextUnseen },
  };
  persist();
  notify();
}

/** 현재 성립 매칭 쌍 동기화 — own=내 리스트, partner=사이트내 공유(새매칭) */
export function syncMatchPairs(
  ownKeys: string[],
  partnerKeys: string[] = [],
  sideMaps?: {
    ownSides?: Map<string, MatchEntityKind>;
    siteSides?: Map<string, MatchEntityKind>;
    /** 본인 소유끼리 확인된 내 매칭 키 */
    ownMutual?: ReadonlySet<string>;
  },
  /** 내가 숨긴 항목 때문에만 빠진 쌍 — 알림 기록(known)은 보존해 숨김을 풀어도 다시 알리지 않는다 */
  preserved?: { own?: ReadonlySet<string>; partner?: ReadonlySet<string> }
) {
  if (!userId) return;
  // 표시 전용 투영 키 — 현재 성립 중인 본인 소유 쌍만 유지(저장 배열은 단방향 원본 그대로)
  const incomingOwn = new Set(ownKeys);
  const nextMutual = new Set(
    [...(sideMaps?.ownMutual ?? [])].filter((k) => incomingOwn.has(k))
  );
  const mutualChanged = !sameList(sortedUnique(nextMutual), sortedUnique(ownMutualKeys));
  ownMutualKeys = nextMutual;
  syncOwnMatchPairs(ownKeys, sideMaps?.ownSides, preserved?.own);
  syncPartnerMatchPairs(partnerKeys, sideMaps?.siteSides, preserved?.partner);
  const firstSync = matchSyncedOwner !== userId;
  matchSyncedOwner = userId;
  if (mutualChanged) {
    observedVersion += 1;
  }
  if (mutualChanged || firstSync) notify();
}

function syncOwnMatchPairs(
  pairKeys: string[],
  ownSides?: Map<string, MatchEntityKind>,
  preserved?: ReadonlySet<string>
) {
  if (!userId) return;
  const incoming = new Set(pairKeys.filter(Boolean));

  if (!state.matchSeeded) {
    const unseen = buildOneSidedUnseen(
      incoming,
      ownSides,
      matchAlertKey,
      !ownSides,
      "match"
    );
    state = {
      ...state,
      matchSeeded: true,
      knownMatch: sortedUnique(incoming),
      unseenMatchCustomer: unseen.customer,
      unseenMatchProperty: unseen.property,
    };
    persist();
    notify();
    return;
  }

  const known = new Set(state.knownMatch);
  const unseenC = new Set(state.unseenMatchCustomer);
  const unseenP = new Set(state.unseenMatchProperty);

  for (const key of incoming) {
    if (!known.has(key)) {
      known.add(key);
      applyOneSidedUnseen(
        key,
        ownSides?.get(key),
        unseenC,
        unseenP,
        matchAlertKey,
        !ownSides,
        "match"
      );
    }
  }
  for (const key of [...known]) {
    if (!incoming.has(key)) {
      if (!preserved?.has(key)) {
        known.delete(key);
        seenPairs.delete(`match:customer:${key}`);
        seenPairs.delete(`match:property:${key}`);
      }
      unseenC.delete(key);
      unseenP.delete(key);
      const parsed = parseMatchPairKey(key);
      if (parsed) {
        if (!hasUnseenOwnMatchForCustomer(parsed.customerId)) {
          clearAlertSince(matchAlertKey("customer", parsed.customerId));
        }
        if (!hasUnseenOwnMatchForProperty(parsed.propertyId)) {
          clearAlertSince(matchAlertKey("property", parsed.propertyId));
        }
      }
    }
  }
  for (const key of [...unseenC]) {
    if (!incoming.has(key)) unseenC.delete(key);
  }
  for (const key of [...unseenP]) {
    if (!incoming.has(key)) unseenP.delete(key);
  }

  const nextKnown = sortedUnique(known);
  const nextC = sortedUnique(unseenC);
  const nextP = sortedUnique(unseenP);
  if (
    sameList(nextKnown, state.knownMatch) &&
    sameList(nextC, state.unseenMatchCustomer) &&
    sameList(nextP, state.unseenMatchProperty)
  ) {
    return;
  }

  state = {
    ...state,
    knownMatch: nextKnown,
    unseenMatchCustomer: nextC,
    unseenMatchProperty: nextP,
  };
  persist();
  notify();
}

function syncPartnerMatchPairs(
  pairKeys: string[],
  siteSides?: Map<string, MatchEntityKind>,
  preserved?: ReadonlySet<string>
) {
  if (!userId) return;
  const incoming = new Set(pairKeys.filter(Boolean));

  if (!state.newMatchSeeded) {
    const unseen = buildOneSidedUnseen(
      incoming,
      siteSides,
      newMatchAlertKey,
      !siteSides,
      "newMatch"
    );
    state = {
      ...state,
      newMatchSeeded: true,
      knownNewMatch: sortedUnique(incoming),
      unseenNewMatchCustomer: unseen.customer,
      unseenNewMatchProperty: unseen.property,
    };
    persist();
    notify();
    return;
  }

  const known = new Set(state.knownNewMatch);
  const unseenC = new Set(state.unseenNewMatchCustomer);
  const unseenP = new Set(state.unseenNewMatchProperty);

  for (const key of incoming) {
    if (!known.has(key)) {
      known.add(key);
      applyOneSidedUnseen(
        key,
        siteSides?.get(key),
        unseenC,
        unseenP,
        newMatchAlertKey,
        !siteSides,
        "newMatch"
      );
    }
  }
  for (const key of [...known]) {
    if (!incoming.has(key)) {
      if (!preserved?.has(key)) {
        known.delete(key);
        seenPairs.delete(`newMatch:customer:${key}`);
        seenPairs.delete(`newMatch:property:${key}`);
      }
      unseenC.delete(key);
      unseenP.delete(key);
      const parsed = parseMatchPairKey(key);
      if (parsed) {
        if (!hasUnseenNewMatchForCustomer(parsed.customerId)) {
          clearAlertSince(newMatchAlertKey("customer", parsed.customerId));
        }
        if (!hasUnseenNewMatchForProperty(parsed.propertyId)) {
          clearAlertSince(newMatchAlertKey("property", parsed.propertyId));
        }
      }
    }
  }
  for (const key of [...unseenC]) {
    if (!incoming.has(key)) unseenC.delete(key);
  }
  for (const key of [...unseenP]) {
    if (!incoming.has(key)) unseenP.delete(key);
  }

  const nextKnown = sortedUnique(known);
  const nextC = sortedUnique(unseenC);
  const nextP = sortedUnique(unseenP);
  if (
    sameList(nextKnown, state.knownNewMatch) &&
    sameList(nextC, state.unseenNewMatchCustomer) &&
    sameList(nextP, state.unseenNewMatchProperty)
  ) {
    return;
  }

  state = {
    ...state,
    knownNewMatch: nextKnown,
    unseenNewMatchCustomer: nextC,
    unseenNewMatchProperty: nextP,
  };
  persist();
  notify();
}

function recordShareView(tab: AlertTab, id: string, meta = shareMeta.get(tab + ":" + id)): SeenShare | undefined {
  if (!RESHARE_PUSH_ENABLED || !meta?.ownerId || !isShareGeneration(meta.generation)) return;
  const scope = shareScope({ tab, id, ownerId: meta.ownerId });
  if ((state.shareReadThrough?.[scope] ?? -1) < meta.generation) {
    state = { ...state, shareReadThrough: { ...state.shareReadThrough, [scope]: meta.generation } };
  }
  return { scope, generation: meta.generation };
}

export function markShareSeen(tab: AlertTab, id: string, meta?: ShareMeta) {
  if (!userId || !id) return;
  if (!state.unseenShare[tab].includes(id)) return;
  state = {
    ...state,
    unseenShare: {
      ...state.unseenShare,
      [tab]: state.unseenShare[tab].filter((x) => x !== id),
    },
  };
  clearAlertSince(shareAlertKey(tab, id));
  noteSeen(`share:${tab}:${id}`, recordShareView(tab, id, meta));
  persist();
  notify();
}

/** 실제로 열린 팀공유 상세를 확인 처리한다. 알림 초기/원격 동기화보다 상세가 먼저
 * 로드돼도 알려진 읽음 ID를 기록해 뒤늦게 온 신규 알림이 되살아나지 않게 한다. */
export function markShareDetailViewed(
  tab: "customers" | "properties",
  entity: { id: string; createdBy?: string; workspaceShared?: boolean; ownerUserId?: string; workspaceShareGeneration?: number },
  viewerId: string | null
) {
  if (!viewerId || viewerId !== userId || !entity.id || !entity.createdBy ||
      entity.createdBy === viewerId || entity.workspaceShared !== true) return;
  const id = entity.id;
  const meta = { ownerId: entity.ownerUserId ?? null, generation: entity.workspaceShareGeneration ?? null };
  const latest = shareMeta.get(tab + ":" + id);
  if (RESHARE_PUSH_ENABLED && latest && (latest.ownerId !== meta.ownerId ||
      (latest.generation ?? -1) > (meta.generation ?? -1))) return;
  if (state.unseenShare[tab].includes(id)) {
    if (!state.knownShare[tab].includes(id)) {
      state = { ...state, knownShare: { ...state.knownShare, [tab]: sortedUnique([...state.knownShare[tab], id]) } };
    }
    markShareSeen(tab, id, meta);
    return;
  }
  const before = state;
  const viewed = recordShareView(tab, id, meta);
  if (viewed && state !== before) noteSeen(shareAlertKey(tab, id), viewed);
  if (state.knownShare[tab].includes(id)) {
    if (before !== state) { persist(); notify(); }
    return;
  }
  state = {
    ...state,
    knownShare: { ...state.knownShare, [tab]: sortedUnique([...state.knownShare[tab], id]) },
  };
  persist();
  notify();
}

function rememberSeenPair(
  kind: "match" | "newMatch", key: string, side: MatchAlertSide, customerId: string, propertyId: string
) {
  seenPairs.add(`${kind}:${side}:${key}`);
  if (seenPairs.size > 300) {
    const oldest = seenPairs.values().next().value;
    if (oldest !== undefined) seenPairs.delete(oldest);
  }
  const [mapKey, other] = side === "customer"
    ? [`customers:${customerId}`, propertyId]
    : [`properties:${propertyId}`, customerId];
  const prev = detailObserved.get(mapKey);
  if (!prev || !prev.ids.includes(other)) return;
  const rest = prev.ids.filter((id) => id !== other);
  if (rest.length) detailObserved.set(mapKey, { ...prev, ids: rest });
  else detailObserved.delete(mapKey);
  observedVersion += 1;
  notify();
}

/** 상세 관측 변경 버전 — 리스트가 상세 확인 기록 변경을 구독하는 데 쓴다 */
export function getInternalObservedVersion(): number {
  return observedVersion;
}

/**
 * 상세가 정상 조회로 확인한 신규 상대 ID를 기록한다(조건 서명 단위). ids 가 비면 해당 기준의 관측을 지운다.
 * 숨긴 정보는 저장하지 않으며 ID 만 메모리에 둔다.
 */
export function setInternalDetailObserved(
  tab: "customers" | "properties",
  baseId: string,
  sig: string,
  ids: readonly string[]
) {
  if (!userId) return;
  const key = `${tab}:${baseId}`;
  const prev = detailObserved.get(key);
  const next = sortedUnique(ids);
  if (next.length === 0) {
    if (!prev) return;
    detailObserved.delete(key);
  } else {
    if (prev && prev.sig === sig && sameList(prev.ids, next)) return;
    detailObserved.delete(key);
    detailObserved.set(key, { sig, ids: next });
    if (detailObserved.size > 100) {
      const oldest = detailObserved.keys().next().value;
      if (oldest !== undefined) detailObserved.delete(oldest);
    }
  }
  observedVersion += 1;
  notify();
}

/**
 * 리스트·상세 공통 내부 미확인 상대 ID — 전역 미확인 쌍(내 매칭·공유 매칭 모두)에 상세 관측을 더하고
 * 같은 ID 는 한 번만 센다. 이미 확인한 쌍은 제외한다.
 */
export function selectInternalUnseenIds(
  tab: "customers" | "properties",
  baseId: string,
  sig: string
): string[] {
  const out = new Set<string>();
  const lists =
    tab === "customers"
      ? [state.unseenMatchCustomer, state.unseenNewMatchCustomer]
      : [state.unseenMatchProperty, state.unseenNewMatchProperty];
  // 본인 소유끼리 확인된 쌍은 저장된 반대쪽 원본도 이 쪽에 표시한다(저장 배열은 그대로)
  const side = tab === "customers" ? "customer" : "property";
  const mirrored = (tab === "customers" ? state.unseenMatchProperty : state.unseenMatchCustomer).filter(
    (k) => ownMutualKeys.has(k) && !seenPairs.has(`match:${side}:${k}`)
  );
  for (const list of [...lists, mirrored]) {
    for (const key of list) {
      const parsed = parseMatchPairKey(key);
      if (!parsed) continue;
      if (tab === "customers" && parsed.customerId === baseId) out.add(parsed.propertyId);
      if (tab === "properties" && parsed.propertyId === baseId) out.add(parsed.customerId);
    }
  }
  const observed = detailObserved.get(`${tab}:${baseId}`);
  if (observed && observed.sig === sig) {
    for (const other of observed.ids) {
      const key = tab === "customers" ? matchPairKey(baseId, other) : matchPairKey(other, baseId);
      if (seenPairs.has(`match:${side}:${key}`) || seenPairs.has(`newMatch:${side}:${key}`)) continue;
      out.add(other);
    }
  }
  return [...out].sort();
}

/** 미확인 상대 ID 들의 가장 최근 발생 시각(읽기 전용) — 시각 기록이 없으면 0 */
export function internalUnseenSince(
  tab: "customers" | "properties",
  baseId: string,
  others: readonly string[]
): number {
  let max = 0;
  for (const other of others) {
    const key = tab === "customers" ? matchPairKey(baseId, other) : matchPairKey(other, baseId);
    for (const kind of ["match", "newMatch"] as const) {
      max = Math.max(max, state.alertSince[pairAlertSinceKey(kind, key)] ?? 0);
    }
  }
  return max;
}

/** 본인 소유끼리 확인된 내 매칭 쌍인지 — 한쪽 읽음을 반대쪽에도 적용하는 근거 */
export function isOwnMutualMatchKey(key: string): boolean {
  return ownMutualKeys.has(key);
}

export function markMatchSeen(
  customerId: string,
  propertyId: string,
  side: MatchAlertSide,
  partner = false
) {
  if (!userId) return;
  const uid = userId;
  const key = matchPairKey(customerId, propertyId);
  void import("./userUiPrefs").then(({ seedMatchBannerShown }) => {
    if (userId === uid) seedMatchBannerShown(uid, { ["pair:" + key]: Date.now() });
  });
  if (!partner && ownMutualKeys.has(matchPairKey(customerId, propertyId))) {
    markMatchSeenOne(customerId, propertyId, side, false);
    markMatchSeenOne(
      customerId,
      propertyId,
      side === "customer" ? "property" : "customer",
      false
    );
    // 양쪽 저장 배열 중 한쪽만 바뀌므로 표시 쪽 알림 시각도 함께 정리한다
    const hadSince =
      matchAlertKey("customer", customerId) in state.alertSince ||
      matchAlertKey("property", propertyId) in state.alertSince;
    if (!hasUnseenOwnMatchForCustomer(customerId)) clearAlertSince(matchAlertKey("customer", customerId));
    if (!hasUnseenOwnMatchForProperty(propertyId)) clearAlertSince(matchAlertKey("property", propertyId));
    if (hadSince) {
      persist();
      notify();
    }
    return;
  }
  markMatchSeenOne(customerId, propertyId, side, partner);
}

function markMatchSeenOne(
  customerId: string,
  propertyId: string,
  side: MatchAlertSide,
  partner: boolean
) {
  if (!userId) return;
  const key = matchPairKey(customerId, propertyId);
  rememberSeenPair(partner ? "newMatch" : "match", key, side, customerId, propertyId);
  if (partner) {
    if (side === "customer") {
      if (!state.unseenNewMatchCustomer.includes(key)) return;
      state = {
        ...state,
        unseenNewMatchCustomer: state.unseenNewMatchCustomer.filter(
          (x) => x !== key
        ),
      };
      if (!hasUnseenNewMatchForCustomer(customerId)) {
        clearAlertSince(newMatchAlertKey("customer", customerId));
      }
    } else {
      if (!state.unseenNewMatchProperty.includes(key)) return;
      state = {
        ...state,
        unseenNewMatchProperty: state.unseenNewMatchProperty.filter(
          (x) => x !== key
        ),
      };
      if (!hasUnseenNewMatchForProperty(propertyId)) {
        clearAlertSince(newMatchAlertKey("property", propertyId));
      }
    }
  } else if (side === "customer") {
    if (!state.unseenMatchCustomer.includes(key)) return;
    state = {
      ...state,
      unseenMatchCustomer: state.unseenMatchCustomer.filter((x) => x !== key),
    };
    if (!hasUnseenOwnMatchForCustomer(customerId)) {
      clearAlertSince(matchAlertKey("customer", customerId));
    }
  } else {
    if (!state.unseenMatchProperty.includes(key)) return;
    state = {
      ...state,
      unseenMatchProperty: state.unseenMatchProperty.filter((x) => x !== key),
    };
    if (!hasUnseenOwnMatchForProperty(propertyId)) {
      clearAlertSince(matchAlertKey("property", propertyId));
    }
  }
  // 같은 태그가 양쪽(고객·매물 방향)에 미확인으로 남아 있으면 아직 확인 완료가 아니다
  if (partner) {
    if (!state.unseenNewMatchCustomer.includes(key) && !state.unseenNewMatchProperty.includes(key)) noteSeen(`newMatch:${key}`);
  } else if (!state.unseenMatchCustomer.includes(key) && !state.unseenMatchProperty.includes(key)) {
    noteSeen(`match:${key}`);
  }
  persist();
  notify();
}

export function isShareUnseen(tab: AlertTab, id: string): boolean {
  return state.unseenShare[tab].includes(id);
}

export function isMatchUnseen(
  customerId: string,
  propertyId: string,
  side: MatchAlertSide,
  partner = false
): boolean {
  const key = matchPairKey(customerId, propertyId);
  if (partner) {
    return side === "customer"
      ? state.unseenNewMatchCustomer.includes(key)
      : state.unseenNewMatchProperty.includes(key);
  }
  const own = side === "customer" ? state.unseenMatchCustomer : state.unseenMatchProperty;
  if (own.includes(key)) return true;
  // 본인 소유끼리 확인된 쌍은 반대쪽 저장 원본도 이 쪽에 표시한다
  if (!ownMutualKeys.has(key) || seenPairs.has(`match:${side}:${key}`)) return false;
  return (side === "customer" ? state.unseenMatchProperty : state.unseenMatchCustomer).includes(key);
}

export function hasUnseenOwnMatchForCustomer(customerId: string): boolean {
  return countUnseenOwnMatchForCustomer(customerId) > 0;
}

export function hasUnseenOwnMatchForProperty(propertyId: string): boolean {
  return countUnseenOwnMatchForProperty(propertyId) > 0;
}

export function hasUnseenNewMatchForCustomer(customerId: string): boolean {
  return countUnseenNewMatchForCustomer(customerId) > 0;
}

export function hasUnseenNewMatchForProperty(propertyId: string): boolean {
  return countUnseenNewMatchForProperty(propertyId) > 0;
}

export function countUnseenOwnMatchForCustomer(customerId: string): number {
  const prefix = `${customerId}::`;
  const keys = new Set(state.unseenMatchCustomer.filter((k) => k.startsWith(prefix)));
  for (const k of state.unseenMatchProperty) {
    if (k.startsWith(prefix) && ownMutualKeys.has(k) && !seenPairs.has(`match:customer:${k}`)) keys.add(k);
  }
  return keys.size;
}

export function countUnseenOwnMatchForProperty(propertyId: string): number {
  const suffix = `::${propertyId}`;
  const keys = new Set(state.unseenMatchProperty.filter((k) => k.endsWith(suffix)));
  for (const k of state.unseenMatchCustomer) {
    if (k.endsWith(suffix) && ownMutualKeys.has(k) && !seenPairs.has(`match:property:${k}`)) keys.add(k);
  }
  return keys.size;
}

export function countUnseenNewMatchForCustomer(customerId: string): number {
  const prefix = `${customerId}::`;
  return state.unseenNewMatchCustomer.filter((k) => k.startsWith(prefix)).length;
}

export function countUnseenNewMatchForProperty(propertyId: string): number {
  const suffix = `::${propertyId}`;
  return state.unseenNewMatchProperty.filter((k) => k.endsWith(suffix)).length;
}

/** @deprecated use hasUnseenOwnMatchForCustomer */
export function hasUnseenMatchForCustomer(customerId: string): boolean {
  return hasAnyUnseenMatchForCustomer(customerId);
}

/** @deprecated use hasUnseenOwnMatchForProperty */
export function hasUnseenMatchForProperty(propertyId: string): boolean {
  return hasAnyUnseenMatchForProperty(propertyId);
}

export function hasAnyUnseenMatchForCustomer(customerId: string): boolean {
  return (
    hasUnseenOwnMatchForCustomer(customerId) ||
    hasUnseenNewMatchForCustomer(customerId)
  );
}

export function hasAnyUnseenMatchForProperty(propertyId: string): boolean {
  return (
    hasUnseenOwnMatchForProperty(propertyId) ||
    hasUnseenNewMatchForProperty(propertyId)
  );
}

export function firstUnseenMatchPropertyId(
  customerId: string,
  propertyIdsInOrder: string[],
  partner = false
): string | null {
  for (const pid of propertyIdsInOrder) {
    if (isMatchUnseen(customerId, pid, "customer", partner)) return pid;
  }
  return null;
}

/** 알람 시각(먼저 온 순) — 사이트내 매물 여러 건 포함 */
export function firstUnseenMatchPropertyIdByAlertSince(
  customerId: string,
  propertyIdsInOrder: string[],
  alertSince: Record<string, number>,
  partner = false
): string | null {
  const kind = partner ? "newMatch" : "match";
  let bestId: string | null = null;
  let bestAt = Number.POSITIVE_INFINITY;
  for (const propertyId of propertyIdsInOrder) {
    if (!isMatchUnseen(customerId, propertyId, "customer", partner)) continue;
    const at =
      alertSince[pairAlertSinceKey(kind, matchPairKey(customerId, propertyId))] ??
      Number.POSITIVE_INFINITY;
    if (at < bestAt) {
      bestAt = at;
      bestId = propertyId;
    }
  }
  return bestId;
}

export function pickEarlierUnseenMatchPropertyId(
  customerId: string,
  ownPropertyIds: string[],
  partnerPropertyIds: string[],
  alertSince: Record<string, number>
): string | null {
  const ownId = firstUnseenMatchPropertyIdByAlertSince(
    customerId,
    ownPropertyIds,
    alertSince,
    false
  );
  const partnerId = firstUnseenMatchPropertyIdByAlertSince(
    customerId,
    partnerPropertyIds,
    alertSince,
    true
  );
  if (!ownId) return partnerId;
  if (!partnerId) return ownId;
  const ownAt =
    alertSince[
      pairAlertSinceKey("match", matchPairKey(customerId, ownId))
    ] ?? Number.POSITIVE_INFINITY;
  const partnerAt =
    alertSince[
      pairAlertSinceKey("newMatch", matchPairKey(customerId, partnerId))
    ] ?? Number.POSITIVE_INFINITY;
  return ownAt <= partnerAt ? ownId : partnerId;
}

export function firstUnseenMatchCustomerId(
  propertyId: string,
  customerIdsInOrder: string[],
  partner = false
): string | null {
  for (const cid of customerIdsInOrder) {
    if (isMatchUnseen(cid, propertyId, "property", partner)) return cid;
  }
  return null;
}

export function firstUnseenMatchCustomerIdByAlertSince(
  propertyId: string,
  customerIdsInOrder: string[],
  alertSince: Record<string, number>,
  partner = false
): string | null {
  const kind = partner ? "newMatch" : "match";
  let bestId: string | null = null;
  let bestAt = Number.POSITIVE_INFINITY;
  for (const customerId of customerIdsInOrder) {
    if (!isMatchUnseen(customerId, propertyId, "property", partner)) continue;
    const at =
      alertSince[pairAlertSinceKey(kind, matchPairKey(customerId, propertyId))] ??
      Number.POSITIVE_INFINITY;
    if (at < bestAt) {
      bestAt = at;
      bestId = customerId;
    }
  }
  return bestId;
}

export function pickEarlierUnseenMatchCustomerId(
  propertyId: string,
  ownCustomerIds: string[],
  partnerCustomerIds: string[],
  alertSince: Record<string, number>
): string | null {
  const ownId = firstUnseenMatchCustomerIdByAlertSince(
    propertyId,
    ownCustomerIds,
    alertSince,
    false
  );
  const partnerId = firstUnseenMatchCustomerIdByAlertSince(
    propertyId,
    partnerCustomerIds,
    alertSince,
    true
  );
  if (!ownId) return partnerId;
  if (!partnerId) return ownId;
  const ownAt =
    alertSince[
      pairAlertSinceKey("match", matchPairKey(ownId, propertyId))
    ] ?? Number.POSITIVE_INFINITY;
  const partnerAt =
    alertSince[
      pairAlertSinceKey("newMatch", matchPairKey(partnerId, propertyId))
    ] ?? Number.POSITIVE_INFINITY;
  return ownAt <= partnerAt ? ownId : partnerId;
}

export function getAlertBadgeCounts(): {
  customers: number;
  properties: number;
  navi: number;
} {
  return {
    customers:
      state.unseenShare.customers.length +
      state.unseenMatchCustomer.length +
      state.unseenNewMatchCustomer.length,
    properties:
      state.unseenShare.properties.length +
      state.unseenMatchProperty.length +
      state.unseenNewMatchProperty.length,
    navi: state.unseenShare.navi.length,
  };
}

export function getTotalUnseenAlertCount(): number {
  const c = getAlertBadgeCounts();
  return c.customers + c.properties + c.navi;
}

export function getListCardAlertBadges(input: {
  tab: AlertTab;
  id: string;
  deadlineLabel?: string | null;
  deadlineAt?: number;
}): ListCardBadge[] {
  const badges: ListCardBadge[] = [];
  const { tab, id, deadlineLabel, deadlineAt = 0 } = input;

  if (isShareUnseen(tab, id)) {
    badges.push({
      kind: "share",
      label: "팀공유",
      at: alertSinceOrNow(shareAlertKey(tab, id)),
    });
  }

  if (tab === "customers") {
    const ownCount = countUnseenOwnMatchForCustomer(id);
    if (ownCount > 0) {
      badges.push({
        kind: "match",
        label: formatOwnMatchBadgeLabel(ownCount),
        at: alertSinceOrNow(matchAlertKey("customer", id)),
      });
    }
  }
  if (tab === "properties") {
    const ownCount = countUnseenOwnMatchForProperty(id);
    if (ownCount > 0) {
      badges.push({
        kind: "match",
        label: formatOwnMatchBadgeLabel(ownCount),
        at: alertSinceOrNow(matchAlertKey("property", id)),
      });
    }
  }

  if (tab === "customers") {
    const siteCount = countUnseenNewMatchForCustomer(id);
    if (siteCount > 0) {
      badges.push({
        kind: "newMatch",
        label: formatSiteMatchBadgeLabel(siteCount),
        at: alertSinceOrNow(newMatchAlertKey("customer", id)),
      });
    }
  }
  if (tab === "properties") {
    const siteCount = countUnseenNewMatchForProperty(id);
    if (siteCount > 0) {
      badges.push({
        kind: "newMatch",
        label: formatSiteMatchBadgeLabel(siteCount),
        at: alertSinceOrNow(newMatchAlertKey("property", id)),
      });
    }
  }

  if (deadlineLabel) {
    badges.push({
      kind: "deadline",
      label: deadlineLabel,
      at: deadlineAt > 0 ? deadlineAt : 0,
    });
  }

  return badges.sort((a, b) => a.at - b.at || a.kind.localeCompare(b.kind));
}

const ALERT_EFFECT_PRIORITY: Record<ListCardBadgeKind, number> = {
  newMatch: 40,
  match: 30,
  share: 20,
  deadline: 10,
};

const ALERT_FRAME_CLASS: Record<ListCardBadgeKind, string> = {
  share: "animate-share-alert-stage",
  match: "animate-match-alert-stage",
  newMatch: "animate-newmatch-alert-stage",
  deadline: "animate-deadline-alert-stage",
};

/** 뱃지 목록에서 카드 테두리·배경 효과용 종류 (복수일 때 우선순위) */
export function listCardAlertEffectFromBadges(
  badges: ListCardBadge[]
): ListCardBadgeKind | null {
  if (badges.length === 0) return null;
  const sorted = [...badges].sort(
    (a, b) =>
      ALERT_EFFECT_PRIORITY[b.kind] - ALERT_EFFECT_PRIORITY[a.kind] ||
      a.at - b.at
  );
  return sorted[0]!.kind;
}

/** 리스트 카드 알람 강조 (뱃지와 동일 조건) */
export function listCardHighlight(
  tab: AlertTab,
  id: string,
  deadlineLabel?: string | null,
  deadlineAt?: number
): ListCardBadgeKind | null {
  return listCardAlertEffectFromBadges(
    getListCardAlertBadges({ tab, id, deadlineLabel, deadlineAt })
  );
}

/** 리스트 카드 테두리 — 알람 시 뱃지 색과 맞는 2.5초 단계 애니메이션 */
export function listCardFrameClass(
  done: boolean,
  effect: ListCardBadgeKind | null | undefined
): string {
  if (done) return "border border-gray-200 bg-gray-50";
  if (effect && ALERT_FRAME_CLASS[effect]) return ALERT_FRAME_CLASS[effect];
  return "border border-gray-200 bg-white";
}

export function alertHighlightClass(
  highlight: ListCardBadgeKind | null | undefined,
  done?: boolean
): string {
  if (done) {
    return "!border-2 !border-solid !bg-gray-200 !border-gray-300 !shadow-none text-gray-500";
  }
  if (highlight && ALERT_FRAME_CLASS[highlight]) {
    return `!shadow-none ${ALERT_FRAME_CLASS[highlight]}`;
  }
  return "!border-2 !border-solid !border-slate-400 !bg-white !shadow-[0_1px_2px_rgba(15,23,42,0.06)]";
}
