"use client";

import { shareWatermarks } from "./resharePush";

import { createClient } from "@/lib/supabase/client";
import { getAuthEpoch, peekCurrentUser } from "@/lib/auth";
import {
  applyAlertStateFromRemote,
  ensureTeamAlertsUser,
  dropLegacyDemoAlertState,
  getTeamAlertsSnapshot,
  sharePrefsForSync,
  isOwnMutualMatchKey,
  type AlertState,
} from "@/lib/teamAlerts";
import {
  mergeMatchFilterPrefs,
  matchFilterKey,
  sanitizeMatchFilterPrefs,
  type MatchAmountFilter,
  type MatchAmountSelection,
  type MatchFilterKind,
  type MatchFilterPrefs,
} from "@/lib/matchAmountFilter";
import {
  mergeExcludePrefs,
  mergeSeenPrefs,
  markSeenEntry,
  markSeenMirrorEntry,
  reconcileSeen,
  sanitizeExcludePrefs,
  sanitizeSeenPrefs,
  type MatchExcludePrefs,
  type MatchSeenPrefs,
} from "@/lib/matchNewMatch";
import { matchPairKey } from "@/lib/alertMessaging";
import {
  MATCH_BANNER_FIELD,
  UI_PREFS_REV_FIELD,
  bannerShownHasExtra,
  externalBannerKey,
  internalBannerKey,
  mergeBannerShown,
  pruneBannerShown,
  newPrefsRev,
  readUiPrefsMeta,
  sanitizeBannerShown,
  type MatchBannerShown,
} from "@/lib/matchBannerHistory";
import {
  applyHideStateFromRemote,
  dropLegacyDemoHideState,
  ensureTeamShareHidesUser,
  getHideSnapshot,
  mergeGens,
  sanitizeGens,
  type HideState,
} from "@/lib/teamShareHides";

import {
  applyExternalPrefsFromRemote,
  ensureExternalAlertsUser,
  getExternalPrefsSnapshot,
  hasPendingExternalBaseline,
  markExternalServerReady,
  mergeExternalPrefsValues,
  sanitizeExternalPrefs,
  setExternalAlertsChangeHandler,
  setExternalServerNeededHandler,
  type ExternalAlertPrefs,
} from "@/lib/externalMatchAlerts";

export type UiPrefs = {
  hides: HideState;
  alerts: AlertState;
  /** 고객·매물 상세별 수동 금액 조정(계정별). 없으면 빈 값으로 취급 */
  matchFilters?: MatchFilterPrefs;
  /** 상세별 신규 매칭 기록(계정별) */
  matchSeen?: MatchSeenPrefs;
  /** 제외한 고객·매물 쌍(계정별, 실행 취소 기록 포함) */
  matchExcludes?: MatchExcludePrefs;
  /** 외부 협업 매칭 알림의 기준·known·읽음 기록(계정별) — 기기 간 병합 */
  externalAlerts?: ExternalAlertPrefs;
};

// ─────────────────────────────────────────────
// 상세별 매칭 금액 조정 설정 — 계정별 localStorage + profiles.ui_prefs 동기화
// ─────────────────────────────────────────────

const MATCH_FILTER_STORAGE_PREFIX = "realty_match_amount_filters_v1";
const EMPTY_MATCH_FILTERS: MatchFilterPrefs = {};
let matchFilterUserId: string | null = null;
let matchFilters: MatchFilterPrefs = EMPTY_MATCH_FILTERS;
const matchFilterListeners = new Set<() => void>();

function emitMatchFilters() {
  matchFilterListeners.forEach((fn) => fn());
}

function persistMatchFilters() {
  if (typeof window === "undefined" || !matchFilterUserId) return;
  try {
    localStorage.setItem(
      `${MATCH_FILTER_STORAGE_PREFIX}:${matchFilterUserId}`,
      JSON.stringify(matchFilters)
    );
  } catch {
    /* ignore */
  }
}

export function ensureMatchFiltersUser(uid: string | null, emit = true) {
  if (matchFilterUserId === uid) return;
  matchFilterUserId = uid;
  if (!uid || typeof window === "undefined") {
    matchFilters = EMPTY_MATCH_FILTERS;
  } else {
    try {
      const raw = localStorage.getItem(`${MATCH_FILTER_STORAGE_PREFIX}:${uid}`);
      matchFilters = raw
        ? sanitizeMatchFilterPrefs(JSON.parse(raw))
        : EMPTY_MATCH_FILTERS;
    } catch {
      matchFilters = EMPTY_MATCH_FILTERS;
    }
  }
  if (emit) emitMatchFilters();
}

export function getMatchFiltersSnapshot(): MatchFilterPrefs {
  return matchFilters;
}

/** 렌더 중 읽기용 — 계정이 바뀌었으면 해당 계정의 저장값을 먼저 불러온다(알림 없음). */
export function readMatchFiltersFor(uid: string | null): MatchFilterPrefs {
  ensureMatchFiltersUser(uid, false);
  return matchFilters;
}

export function subscribeMatchFilters(fn: () => void): () => void {
  matchFilterListeners.add(fn);
  return () => {
    matchFilterListeners.delete(fn);
  };
}

/** 저장된 조정 범위. 없거나 초기화한 상세는 null(기본 자동 결과) */
export function getMatchFilter(
  kind: MatchFilterKind,
  id: string
): MatchAmountFilter | null {
  return matchFilters[matchFilterKey(kind, id)]?.filter ?? null;
}

/** filter=null 은 초기화 — 지운 사실도 기록해 다른 기기의 이전 값이 되살아나지 않게 한다. */
export function saveMatchFilter(
  kind: MatchFilterKind,
  id: string,
  filter: MatchAmountFilter | null,
  selection?: MatchAmountSelection
) {
  ensureMatchFiltersUser(deps.userId() ?? matchFilterUserId);
  if (!matchFilterUserId || !id) return;
  matchFilters = {
    ...matchFilters,
    [matchFilterKey(kind, id)]: {
      filter,
      updatedAt: Date.now(),
      ...(filter && selection && { selection }),
    },
  };
  persistMatchFilters();
  emitMatchFilters();
  scheduleUiPrefsPush();
}

// ─────────────────────────────────────────────
// 신규 매칭 기록·매칭 제외 — 같은 계정별 저장·병합·동기화 경로를 쓰는 키-값 저장소
// ─────────────────────────────────────────────

function createKeyedPrefsStore<T>(
  storagePrefix: string,
  sanitize: (raw: unknown) => Record<string, T>
) {
  const EMPTY: Record<string, T> = {};
  let storeUserId: string | null = null;
  let data: Record<string, T> = EMPTY;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((fn) => fn());

  const persist = () => {
    if (typeof window === "undefined" || !storeUserId) return;
    try {
      localStorage.setItem(`${storagePrefix}:${storeUserId}`, JSON.stringify(data));
    } catch {
      /* ignore */
    }
  };

  function ensureUser(uid: string | null, doEmit = true) {
    if (storeUserId === uid) return;
    storeUserId = uid;
    if (!uid || typeof window === "undefined") {
      data = EMPTY;
    } else {
      try {
        const raw = localStorage.getItem(`${storagePrefix}:${uid}`);
        data = raw ? sanitize(JSON.parse(raw)) : EMPTY;
      } catch {
        data = EMPTY;
      }
    }
    if (doEmit) emit();
  }

  return {
    ensureUser,
    snapshot: () => data,
    /** 렌더 중 읽기용 — 계정이 바뀌었으면 해당 계정 저장값을 먼저 불러온다. */
    readFor(uid: string | null) {
      ensureUser(uid, false);
      return data;
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    get(key: string): T | undefined {
      return data[key];
    },
    /** 로컬 변경 — 저장하고 서버 동기화를 예약한다. */
    set(key: string, value: T) {
      ensureUser(deps.userId() ?? storeUserId);
      if (!storeUserId || !key) return;
      data = { ...data, [key]: value };
      persist();
      emit();
      scheduleUiPrefsPush();
    },
    /** 원격 병합 결과 반영 — 서버로 되보내지 않는다. */
    apply(next: Record<string, T>) {
      data = next;
      persist();
      emit();
    },
  };
}

const seenStore = createKeyedPrefsStore<MatchSeenPrefs[string]>(
  "realty_match_seen_v1",
  sanitizeSeenPrefs
);
const excludeStore = createKeyedPrefsStore<MatchExcludePrefs[string]>(
  "realty_match_excludes_v1",
  sanitizeExcludePrefs
);

// ─────────────────────────────────────────────
// 상단 매칭 배너 계정별 표시 기록(U5) — UiPrefs 비교와 분리된 메타데이터.
// profiles.ui_prefs 안의 matchBanner.shown + revision(metaRev) 으로 저장하고,
// 모든 쓰기(일반 저장·선점)는 revision 을 새로 갱신하며 이전 revision 을 조건으로 건다.
// ─────────────────────────────────────────────

const MATCH_BANNER_STORAGE_PREFIX = "realty_match_banner_shown_v1";
const CLAIM_ATTEMPTS = 4;
const MAX_CONFLICT_RETRIES = 5;
let bannerUserId: string | null = null;
let bannerShown: MatchBannerShown = {};
const bannerListeners = new Set<() => void>();
/** 마지막으로 서버와 병합한 revision 을 알고 있는 계정 — 모르면 쓰기 전에 읽어 병합한다 */
let revKnownFor: string | null = null;
let knownRev: string | null = null;
let conflictRetries = 0;

function persistBanner() {
  if (typeof window === "undefined" || !bannerUserId) return;
  try {
    localStorage.setItem(`${MATCH_BANNER_STORAGE_PREFIX}:${bannerUserId}`, JSON.stringify(bannerShown));
  } catch {
    /* ignore */
  }
}

function ensureBannerUser(uid: string | null) {
  if (bannerUserId === uid) return;
  bannerUserId = uid;
  bannerShown = {};
  if (!uid || typeof localStorage === "undefined") return;
  try {
    const raw = localStorage.getItem(`${MATCH_BANNER_STORAGE_PREFIX}:${uid}`);
    bannerShown = raw ? sanitizeBannerShown(JSON.parse(raw)) : {};
  } catch {
    bannerShown = {};
  }
}

/**
 * 표시 기록 정리에서 보호할 키 — 실제 읽음이 확인된 쌍(알려졌고 미확인이 아니거나 명시적 read)만 정리 대상이다.
 * 미확인·일시 누락·아직 모르는 쌍은 그대로 보호한다(누락을 읽음으로 간주하지 않는다).
 */
function protectedBannerKeys(shown: Readonly<MatchBannerShown>, extra?: string): Set<string> {
  const unseen = new Set<string>();
  const read = new Set<string>();
  const strip = (id: string) => {
    const at = id.lastIndexOf("@");
    return internalBannerKey(at > 0 ? id.slice(0, at) : id);
  };
  const a = getTeamAlertsSnapshot();
  for (const id of [
    ...a.unseenMatchCustomer,
    ...a.unseenMatchProperty,
    ...a.unseenNewMatchCustomer,
    ...a.unseenNewMatchProperty,
  ]) {
    const k = strip(id);
    if (k) unseen.add(k);
  }
  for (const id of [...a.knownMatch, ...a.knownNewMatch]) {
    const k = strip(id);
    if (k) read.add(k);
  }
  const ext = getExternalPrefsSnapshot();
  for (const u of ext.unseen) {
    const k = externalBannerKey(u.key);
    if (k) unseen.add(k);
  }
  for (const key of ext.read) {
    const k = externalBannerKey(key);
    if (k) read.add(k);
  }
  const keys = new Set<string>();
  for (const k of Object.keys(shown)) {
    if (unseen.has(k) || !read.has(k)) keys.add(k);
  }
  if (extra) keys.add(extra);
  return keys;
}

/** 서버/로컬 기록을 합집합으로 반영 — 서버로 되보내지 않고 자르지도 않는다. 바뀌었으면 구독자에게 알린다. */
function absorbBannerShown(uid: string, incoming: MatchBannerShown): boolean {
  ensureBannerUser(uid);
  const merged = mergeBannerShown(bannerShown, incoming);
  if (Object.keys(merged).length === Object.keys(bannerShown).length && !bannerShownHasExtra(merged, bannerShown)) {
    return false;
  }
  bannerShown = merged;
  persistBanner();
  bannerListeners.forEach((fn) => fn());
  return true;
}

export function subscribeMatchBanner(fn: () => void): () => void {
  bannerListeners.add(fn);
  return () => {
    bannerListeners.delete(fn);
  };
}

export function readMatchBannerShown(uid: string | null): MatchBannerShown {
  ensureBannerUser(uid);
  return bannerShown;
}

// ─────────────────────────────────────────────
// 서버 설정 준비 상태(APP-FRESH 2) — 사용자 + 인증 세대 기준으로, 실제 프로필 응답의
// 표시 기록·읽음 병합이 끝난 뒤에만 공개한다. revKnownFor 는 선점 성공 뒤 초기화되므로 재사용하지 않는다.
// ─────────────────────────────────────────────

let readyKey: string | null = null;
let readyGeneration = 0;
const readyListeners = new Set<() => void>();

function sessionKey(uid: string): string {
  return `${uid}|${deps.epoch()}`;
}

export function isUiPrefsReady(uid: string | null): boolean {
  return !!uid && readyKey === sessionKey(uid);
}

export function subscribeUiPrefsReady(fn: () => void): () => void {
  readyListeners.add(fn);
  return () => {
    readyListeners.delete(fn);
  };
}

export function invalidateUiPrefsReadiness() {
  readyGeneration += 1;
  if (readyKey === null) return;
  readyKey = null;
  readyListeners.forEach((fn) => fn());
}

function markUiPrefsReady(uid: string, epochAtStart: number, generation: number) {
  // 기다리는 동안 계정·인증 세대가 바뀌었다면 이전 세션의 응답이므로 준비로 인정하지 않는다
  if (currentUserId() !== uid || deps.epoch() !== epochAtStart || readyGeneration !== generation) return;
  const key = `${uid}|${epochAtStart}`;
  if (readyKey === key) return;
  readyKey = key;
  readyListeners.forEach((fn) => fn());
}

export function isMatchBannerShown(uid: string | null, key: string): boolean {
  return readMatchBannerShown(uid)[key] !== undefined;
}

/** 기존 로컬 표시 이력을 변환해 반영(재표시 방지). 새로 늘어난 것만 서버 저장을 예약한다. */
export function seedMatchBannerShown(uid: string, keys: MatchBannerShown) {
  if (!absorbBannerShown(uid, keys)) return;
  if (currentUserId() === uid) scheduleUiPrefsPush();
}

export type MatchBannerClaim = "won" | "lost" | "error";
const bannerClaims = new Map<string, Promise<MatchBannerClaim>>();

type ConditionalUpdate = {
  eq(column: string, value: string): ConditionalUpdate;
  is(column: string, value: null): ConditionalUpdate;
  select(columns: string): PromiseLike<{ data: unknown[] | null; error: { message?: string } | null }>;
};

function withRevCondition(q: ConditionalUpdate, rev: string | null): ConditionalUpdate {
  const col = `ui_prefs->>${UI_PREFS_REV_FIELD}`;
  return rev === null ? q.is(col, null) : q.eq(col, rev);
}

/**
 * 이 계정에서 이 쌍의 배너를 처음 표시할 권리를 서버에 원자적으로 선점한다.
 * - won: 선점 성공(이 기기가 표시) / lost: 이미 다른 곳에서 표시됨 / error: 확정 못 함(나중에 재시도, 표시하지 않음)
 * - 같은 계정·키의 동시 호출은 하나의 요청을 공유한다.
 * - 다른 설정은 서버의 최신 원본 위에 표시 기록만 얹어 쓰므로 덮어쓰지 않는다. 충돌하면 재조회·병합 후 제한 재시도.
 */
export function claimMatchBanner(uid: string, key: string): Promise<MatchBannerClaim> {
  if (!uid || !key || currentUserId() !== uid) return Promise.resolve("error");
  ensureBannerUser(uid);
  if (bannerShown[key] !== undefined) return Promise.resolve("lost");
  const id = `${uid}|${deps.epoch()}|${key}`;
  const hit = bannerClaims.get(id);
  if (hit) return hit;
  const p = runBannerClaim(uid, key).finally(() => bannerClaims.delete(id));
  bannerClaims.set(id, p);
  return p;
}

/** 오류 뒤 재시도 결과 — recoverable: 미확인 상태에서 같은 키가 이미 선점돼 있음(복구 표시 가능) / lost: 읽음·비활성 등 복구 금지 */
export type MatchBannerRetry = "won" | "recoverable" | "lost" | "error";
const bannerRetries = new Map<string, Promise<MatchBannerRetry>>();

/**
 * 선점 오류를 겪은 같은 쌍의 재시도. 로컬 bannerShown 만 보고 결론 내리지 않고 최신 설정을 다시 읽는다.
 * - 읽음 → lost(복구 금지) / 조회 실패 → error(보류) / 미확인이고 같은 키가 이미 선점 → recoverable / 키 없음 → 기존 조건부 선점
 */
export function retryMatchBanner(uid: string, key: string): Promise<MatchBannerRetry> {
  if (!uid || !key || currentUserId() !== uid) return Promise.resolve("error");
  const id = `${uid}|${deps.epoch()}|${key}`;
  const hit = bannerRetries.get(id);
  if (hit) return hit;
  const p = runBannerClaim(uid, key, true).finally(() => bannerRetries.delete(id));
  bannerRetries.set(id, p);
  return p;
}

/**
 * retry=true(오류 뒤 재시도): 매 읽기마다 읽음 우선 → 이미 선점+미확인만 recoverable.
 * 읽음 여부를 판독할 수 없으면(prefs 파싱 불가) 복구하지 않고 error(보류).
 */
async function runBannerClaim(uid: string, key: string): Promise<MatchBannerClaim>;
async function runBannerClaim(uid: string, key: string, retry: true): Promise<MatchBannerRetry>;
async function runBannerClaim(uid: string, key: string, retry = false): Promise<MatchBannerRetry> {
  // 같은 uid 로 재로그인해도(인증 세대 변경) 이전 응답의 absorb·쓰기를 막는다
  const epoch = deps.epoch();
  const stale = () => currentUserId() !== uid || deps.epoch() !== epoch;
  for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt += 1) {
    if (stale()) return "error";
    try {
      const supabase = deps.client();
      const read = await supabase.from("profiles").select("ui_prefs").eq("id", uid).maybeSingle();
      if (read.error || !read.data || stale()) return "error";
      const raw = read.data?.ui_prefs as unknown;
      const meta = readUiPrefsMeta(raw);
      const prefs = parseRemoteUiPrefs(raw);
      if (retry) {
        if (prefs && matchAlertAlreadyRead(key, prefs)) return "lost";
        if (meta.shown[key] !== undefined) {
          absorbBannerShown(uid, meta.shown);
          return prefs ? "recoverable" : "error";
        }
      } else {
        if (meta.shown[key] !== undefined) {
          absorbBannerShown(uid, meta.shown);
          return "lost";
        }
        if (prefs && matchAlertAlreadyRead(key, prefs)) return "lost";
      }
      ensureBannerUser(uid);
      const combined = mergeBannerShown(mergeBannerShown(bannerShown, meta.shown), { [key]: Date.now() });
      const nextShown = pruneBannerShown(combined, protectedBannerKeys(combined, key));
      const base = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
      const next = {
        ...base,
        [UI_PREFS_REV_FIELD]: newPrefsRev(),
        [MATCH_BANNER_FIELD]: { shown: nextShown },
      };
      const base0 = supabase.from("profiles").update({ ui_prefs: next }).eq("id", uid) as unknown as ConditionalUpdate;
      const res = await withRevCondition(base0, meta.rev).select("id");
      if (res.error) return "error";
      if (stale()) return "error";
      if (res.data && res.data.length > 0) {
        absorbBannerShown(uid, nextShown);
        // 서버에는 우리가 읽은 다른 기기의 설정이 아직 로컬에 병합되지 않았을 수 있다 — 다음 일반 저장 전에 다시 읽어 병합한다
        revKnownFor = null;
        return "won";
      }
      // 조건 불일치(다른 쓰기가 먼저 반영됨): 최신값 재조회·병합 후 재시도
    } catch {
      return "error";
    }
  }
  return "error";
}

function matchAlertAlreadyRead(key: string, prefs: UiPrefs): boolean {
  if (key.startsWith("ext:")) return prefs.externalAlerts?.read.includes(key.slice(4)) === true;
  if (!key.startsWith("pair:")) return false;
  const pair = key.slice(5);
  const { alerts } = prefs;
  const readInGroup = (known: string[], customer: string[], property: string[]) =>
    known.includes(pair) && !customer.includes(pair) && !property.includes(pair);
  return (
    readInGroup(alerts.knownMatch, alerts.unseenMatchCustomer, alerts.unseenMatchProperty) ||
    readInGroup(alerts.knownNewMatch, alerts.unseenNewMatchCustomer, alerts.unseenNewMatchProperty)
  );
}

function ensureMatchPrefsUsers(uid: string | null) {
  ensureBannerUser(uid);
  ensureExternalAlertsUser(uid);
  ensureMatchFiltersUser(uid);
  seenStore.ensureUser(uid);
  excludeStore.ensureUser(uid);
}

export const subscribeMatchSeen = seenStore.subscribe;
export const readMatchSeenFor = seenStore.readFor;
export const subscribeMatchExcludes = excludeStore.subscribe;
export const readMatchExcludesFor = excludeStore.readFor;

/** 현재 결과를 기록과 대조 — 새로 들어온 ID만 신규로 올리고, 조건이 바뀌면 현재 결과를 기준으로 다시 잡는다. */
export function reconcileMatchSeen(
  detailKey: string,
  sig: string,
  currentIds: string[],
  suppressIds: string[] = []
) {
  const { entry, changed } = reconcileSeen(
    seenStore.get(detailKey),
    sig,
    currentIds,
    Date.now(),
    suppressIds
  );
  if (changed) seenStore.set(detailKey, entry);
}

/** 카드를 열어 확인하면 신규 그룹에서 일반 목록으로 이동 */
export function markMatchNewSeen(detailKey: string, id: string) {
  const { entry, changed } = markSeenEntry(seenStore.get(detailKey), id, Date.now());
  if (changed && entry) seenStore.set(detailKey, entry);
  // 본인 소유끼리의 쌍은 반대 상세에서도 읽은 것으로 기록해 재방문 시 다시 신규로 켜지지 않게 한다
  const m = /^(customer|property):(.+)$/.exec(detailKey);
  if (!m) return;
  const [, kind, baseId] = m;
  const pair = kind === "customer" ? matchPairKey(baseId, id) : matchPairKey(id, baseId);
  if (!isOwnMutualMatchKey(pair)) return;
  const oppositeKey = `${kind === "customer" ? "property" : "customer"}:${id}`;
  const mirrored = markSeenMirrorEntry(seenStore.get(oppositeKey), baseId, Date.now());
  if (mirrored.changed && mirrored.entry) seenStore.set(oppositeKey, mirrored.entry);
}

/**
 * 쌍 단위 확인(배너 닫기·다른 기기의 확인) — 고객 상세·매물 상세 양쪽의 신규 표시를 이 쌍만 일반 목록으로 옮긴다.
 * 다른 쌍·같은 고객의 다른 매물은 건드리지 않는다. 이미 확인된 쌍이면 변경이 없어 저장도 예약하지 않는다.
 */
export function markPairNewSeen(customerId: string, propertyId: string) {
  markMatchNewSeen(`customer:${customerId}`, propertyId);
  markMatchNewSeen(`property:${propertyId}`, customerId);
}

/** 고객·매물 쌍 제외(true) 또는 실행 취소(false). 원본 등록 건은 건드리지 않는다. */
export function setMatchExcluded(customerId: string, propertyId: string, excluded: boolean) {
  excludeStore.set(matchPairKey(customerId, propertyId), { excluded, updatedAt: Date.now() });
}

// 외부 알림 상태가 로컬에서 바뀌면 계정 설정 저장을 예약한다
setExternalAlertsChangeHandler(() => scheduleUiPrefsPush());
// 첫 설정 조회가 이미 실패한 뒤 외부 스냅샷이 도착해도 같은 백오프 재조회에 올린다(예약은 한 번만)
setExternalServerNeededHandler((uid) => {
  if (pulling || lastPullFailedFor !== uid || currentUserId() !== uid) return;
  scheduleRetry(uid);
});

let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pushDirty = false;
let deps: {
  client: () => ReturnType<typeof createClient>;
  userId: () => string | null | undefined;
  debounceMs: number;
  retryBaseMs: number;
  retryMaxMs: number;
  testMode: boolean;
  epoch: () => number;
} = {
  client: () => createClient(),
  userId: () => peekCurrentUser()?.id,
  epoch: () => getAuthEpoch(),
  debounceMs: 450,
  retryBaseMs: 5_000,
  retryMaxMs: 300_000,
  testMode: false,
};

// 서버 저장 실패 후 재시도 — 미전송 변경은 로컬(계정별 저장소)과 pushDirty에 남아 있다.
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryUserId: string | null = null;
let retryFails = 0;
/** 마지막 설정 조회가 실패한 계정 — 성공하면 비운다 */
let lastPullFailedFor: string | null = null;

function clearRetry() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  retryUserId = null;
  retryFails = 0;
}

/** 지수 백오프(상한 있음)로 한 번에 하나만 예약 — 지속 오류에도 즉시 반복하지 않는다. */
function scheduleRetry(userId: string) {
  if (retryTimer) return;
  retryUserId = userId;
  const delay = Math.min(deps.retryBaseMs * 2 ** retryFails, deps.retryMaxMs);
  retryFails += 1;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void runRetry();
  }, delay);
}

/** 다른 계정으로 바뀌었으면 포기(그 계정의 변경은 로컬에 남아 다음 읽기 때 병합). 아니면 원격과 병합해 재전송. */
async function runRetry() {
  const target = retryUserId;
  if (!target || currentUserId() !== target) {
    clearRetry();
    return;
  }
  await pullAndMergeUiPrefs();
}

/** 네트워크가 돌아오면 대기 중인 재시도를 바로 실행 */
function kickRetry() {
  if (!retryUserId) return;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  void runRetry();
}

if (typeof window !== "undefined") {
  window.addEventListener("online", kickRetry);
}
let pushing = false;
let pulling: string | null = null;
let pullingGeneration = 0;
let waitingPull: string | null = null;
let applyingRemote = false;
/** 본인 push 에코 — realtime UPDATE 무시용 */
let lastPushedSnapshot: UiPrefs | null = null;

function isMissingUiPrefsColumn(error: { message?: string } | null) {
  const msg = (error?.message || "").toLowerCase();
  return (
    msg.includes("ui_prefs") ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

function sortedUnique(ids: Iterable<string>): string[] {
  return [...new Set([...ids].filter(Boolean))].sort();
}

function mergeHideLists(a: string[], b: string[]): string[] {
  return sortedUnique([...a, ...b]);
}

export function mergeHides(local: HideState, remote: HideState): HideState {
  return {
    customers: mergeHideLists(local.customers, remote.customers),
    properties: mergeHideLists(local.properties, remote.properties),
    schedules: mergeHideLists(local.schedules, remote.schedules),
    customerGens: mergeGens(local.customerGens, remote.customerGens),
    propertyGens: mergeGens(local.propertyGens, remote.propertyGens),
  };
}

function mergeKnownUnseen(
  localKnown: string[],
  localUnseen: string[],
  remoteKnown: string[],
  remoteUnseen: string[]
) {
  const known = sortedUnique([...localKnown, ...remoteKnown]);
  const seen = new Set<string>([
    ...localKnown.filter((id) => !localUnseen.includes(id)),
    ...remoteKnown.filter((id) => !remoteUnseen.includes(id)),
  ]);
  return {
    known,
    unseen: known.filter((id) => !seen.has(id)),
  };
}

export function mergeAlerts(local: AlertState, remote: AlertState): AlertState {
  const customers = mergeKnownUnseen(
    local.knownShare.customers,
    local.unseenShare.customers,
    remote.knownShare.customers,
    remote.unseenShare.customers
  );
  const properties = mergeKnownUnseen(
    local.knownShare.properties,
    local.unseenShare.properties,
    remote.knownShare.properties,
    remote.unseenShare.properties
  );
  const navi = mergeKnownUnseen(
    local.knownShare.navi,
    local.unseenShare.navi,
    remote.knownShare.navi,
    remote.unseenShare.navi
  );
  const knownMatch = mergeKnownUnseen(
    local.knownMatch,
    [],
    remote.knownMatch,
    []
  ).known;
  const matchC = mergeKnownUnseen(
    local.knownMatch,
    local.unseenMatchCustomer,
    remote.knownMatch,
    remote.unseenMatchCustomer
  );
  const matchP = mergeKnownUnseen(
    local.knownMatch,
    local.unseenMatchProperty,
    remote.knownMatch,
    remote.unseenMatchProperty
  );
  const knownNewMatch = mergeKnownUnseen(
    local.knownNewMatch,
    [],
    remote.knownNewMatch,
    []
  ).known;
  const newMatchC = mergeKnownUnseen(
    local.knownNewMatch,
    local.unseenNewMatchCustomer,
    remote.knownNewMatch,
    remote.unseenNewMatchCustomer
  );
  const newMatchP = mergeKnownUnseen(
    local.knownNewMatch,
    local.unseenNewMatchProperty,
    remote.knownNewMatch,
    remote.unseenNewMatchProperty
  );
  const alertSince = { ...remote.alertSince, ...local.alertSince };

  return {
    shareSeeded: {
      customers: local.shareSeeded.customers || remote.shareSeeded.customers,
      properties: local.shareSeeded.properties || remote.shareSeeded.properties,
      navi: local.shareSeeded.navi || remote.shareSeeded.navi,
    },
    ...shareWatermarks(local.shareReadThrough, remote.shareReadThrough),
    matchSeeded: local.matchSeeded || remote.matchSeeded,
    newMatchSeeded: local.newMatchSeeded || remote.newMatchSeeded,
    knownShare: {
      customers: customers.known,
      properties: properties.known,
      navi: navi.known,
    },
    unseenShare: {
      customers: customers.unseen,
      properties: properties.unseen,
      navi: navi.unseen,
    },
    knownMatch,
    knownNewMatch,
    unseenMatchCustomer: matchC.unseen,
    unseenMatchProperty: matchP.unseen,
    unseenNewMatchCustomer: newMatchC.unseen,
    unseenNewMatchProperty: newMatchP.unseen,
    alertSince,
  };
}

export function parseRemoteUiPrefs(raw: unknown): UiPrefs | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as {
    hides?: Partial<HideState>;
    alerts?: Partial<AlertState>;
    matchFilters?: unknown;
    matchSeen?: unknown;
    matchExcludes?: unknown;
    externalAlerts?: unknown;
  };
  const externalAlerts = sanitizeExternalPrefs(o.externalAlerts);
  const matchFilters = sanitizeMatchFilterPrefs(o.matchFilters);
  const matchSeen = sanitizeSeenPrefs(o.matchSeen);
  const matchExcludes = sanitizeExcludePrefs(o.matchExcludes);
  const hides: HideState = {
    customers: Array.isArray(o.hides?.customers) ? o.hides.customers : [],
    properties: Array.isArray(o.hides?.properties) ? o.hides.properties : [],
    schedules: Array.isArray(o.hides?.schedules) ? o.hides.schedules : [],
    customerGens: sanitizeGens(o.hides?.customerGens),
    propertyGens: sanitizeGens(o.hides?.propertyGens),
  };
  const a = o.alerts;
  if (!a) {
    return {
      hides,
      alerts: getTeamAlertsSnapshot(),
      matchFilters,
      matchSeen,
      matchExcludes,
      externalAlerts,
    };
  }
  return {
    hides,
    matchFilters,
    matchSeen,
    matchExcludes,
    externalAlerts,
    alerts: {
      shareSeeded: {
        customers: Boolean(a.shareSeeded?.customers),
        properties: Boolean(a.shareSeeded?.properties),
        navi: Boolean(a.shareSeeded?.navi),
      },
      ...shareWatermarks(a.shareReadThrough),
      matchSeeded: Boolean(a.matchSeeded),
      knownShare: {
        customers: a.knownShare?.customers ?? [],
        properties: a.knownShare?.properties ?? [],
        navi: a.knownShare?.navi ?? [],
      },
      unseenShare: {
        customers: a.unseenShare?.customers ?? [],
        properties: a.unseenShare?.properties ?? [],
        navi: a.unseenShare?.navi ?? [],
      },
      knownMatch: a.knownMatch ?? [],
      knownNewMatch: a.knownNewMatch ?? [],
      unseenMatchCustomer: a.unseenMatchCustomer ?? [],
      unseenMatchProperty: a.unseenMatchProperty ?? [],
      unseenNewMatchCustomer: a.unseenNewMatchCustomer ?? [],
      unseenNewMatchProperty: a.unseenNewMatchProperty ?? [],
      newMatchSeeded: Boolean(a.newMatchSeeded),
      alertSince:
        a.alertSince && typeof a.alertSince === "object"
          ? (a.alertSince as Record<string, number>)
          : {},
    },
  };
}

function currentPrefs(): UiPrefs {
  return {
    hides: getHideSnapshot(),
    alerts: sharePrefsForSync(getTeamAlertsSnapshot()),
    matchFilters: getMatchFiltersSnapshot(),
    matchSeen: seenStore.snapshot(),
    matchExcludes: excludeStore.snapshot(),
    externalAlerts: getExternalPrefsSnapshot(),
  };
}

/** 키 순서와 무관하게 비교 — 서버(jsonb)는 키 순서를 바꿔 돌려준다. */
function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)))
      : v
  );
}

export function sameUiPrefs(a: UiPrefs, b: UiPrefs): boolean {
  return stableStringify(a) === stableStringify(b);
}

// 공유는 서버 전체 성공본이 달라질 때만 저장한다. 오래된 원격 ID·기기별 시각 차이로 재저장을 반복하지 않는다.
function matchesRemotePrefs(merged: UiPrefs, remote: UiPrefs): boolean {
  return sameUiPrefs(merged, { ...remote, alerts: sharePrefsForSync(remote.alerts) });
}

function mergeLocalWithRemote(remote: UiPrefs): UiPrefs {
  const local = currentPrefs();
  // 체험 샘플 폐지(8-24): 병합 결과에서 샘플 흔적을 정확한 ID 로 걸러, 원격과 달라지면 정리된 값이 서버에도 저장되게 한다
  return {
    hides: dropLegacyDemoHideState(mergeHides(local.hides, remote.hides)),
    alerts: sharePrefsForSync(dropLegacyDemoAlertState(mergeAlerts(local.alerts, remote.alerts))),
    matchFilters: mergeMatchFilterPrefs(
      local.matchFilters ?? EMPTY_MATCH_FILTERS,
      remote.matchFilters ?? EMPTY_MATCH_FILTERS
    ),
    matchSeen: mergeSeenPrefs(local.matchSeen ?? {}, remote.matchSeen ?? {}),
    matchExcludes: mergeExcludePrefs(local.matchExcludes ?? {}, remote.matchExcludes ?? {}),
    externalAlerts: mergeExternalPrefsValues(
      local.externalAlerts ?? sanitizeExternalPrefs(null),
      remote.externalAlerts ?? sanitizeExternalPrefs(null)
    ),
  };
}

function applyMergedPrefs(merged: UiPrefs) {
  applyingRemote = true;
  try {
    applyHideStateFromRemote(merged.hides);
    applyAlertStateFromRemote(merged.alerts);
    matchFilters = merged.matchFilters ?? EMPTY_MATCH_FILTERS;
    persistMatchFilters();
    emitMatchFilters();
    seenStore.apply(merged.matchSeen ?? {});
    excludeStore.apply(merged.matchExcludes ?? {});
    applyExternalPrefsFromRemote(merged.externalAlerts ?? sanitizeExternalPrefs(null));
  } finally {
    applyingRemote = false;
  }
}

function isOwnPushEcho(remote: UiPrefs): boolean {
  if (!lastPushedSnapshot) return false;
  if (!sameUiPrefs(remote, lastPushedSnapshot)) return false;
  lastPushedSnapshot = null;
  return true;
}

/** Realtime·pull 공통 — 원격 ui_prefs를 로컬과 병합해 반영 */
export function applyRemoteUiPrefs(raw: unknown): boolean {
  if (pulling || applyingRemote) return false;
  const remote = parseRemoteUiPrefs(raw);
  if (!remote) return false;
  // 다른 기기의 표시 기록·revision 은 UiPrefs 비교와 무관하게 먼저 반영한다
  // (메타데이터만 바뀐 응답이 본인 에코로 오인되어 버려지지 않게 한다)
  const uid = currentUserId();
  if (uid) {
    const meta = readUiPrefsMeta(raw);
    absorbBannerShown(uid, meta.shown);
    knownRev = meta.rev;
    revKnownFor = uid;
  }
  if (isOwnPushEcho(remote)) return false;

  const local = currentPrefs();
  const merged = mergeLocalWithRemote(remote);
  if (sameUiPrefs(merged, local)) {
    // 로컬은 이미 최신이어도 원격에 정리 대상(체험 샘플 흔적 등)이 남아 있으면 정리된 값을 서버에 저장한다
    if (!matchesRemotePrefs(merged, remote)) void pushUiPrefs();
    return false;
  }

  applyMergedPrefs(merged);
  if (!matchesRemotePrefs(merged, remote)) {
    void pushUiPrefs();
  }
  return true;
}

/**
 * 저장 요청은 버리지 않는다. 읽기·쓰기 중에 들어온 변경은 pushDirty로 남겨
 * 진행 중인 작업이 끝난 직후 최신 상태로 한 번 더 저장한다.
 */
function currentUserId(): string | null {
  return deps.userId() ?? null;
}

function flushDirty() {
  if (!pushDirty || pushing || pulling || applyingRemote) return;
  void pushUiPrefs();
}

export function scheduleUiPrefsPush() {
  if (applyingRemote) return;
  if (typeof window === "undefined" && !deps.testMode) return;
  lastPushedSnapshot = null;
  pushDirty = true;
  // 읽기·쓰기 중이면 타이머 없이 끝난 뒤 flushDirty가 이어서 저장한다.
  if (pulling || pushing) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void pushUiPrefs();
  }, deps.debounceMs);
}

export async function pullAndMergeUiPrefs(): Promise<void> {
  const userId = currentUserId();
  if (!userId) return;
  const epochAtStart = deps.epoch();
  const generation = readyGeneration;
  const session = sessionKey(userId);
  if (pulling) {
    // 기다리는 계정의 실제 조회 요청만 이어서 실행한다.
    if (pulling !== session || pullingGeneration !== generation) waitingPull = session;
    return;
  }
  pulling = session;
  pullingGeneration = generation;
  ensureTeamAlertsUser(userId);
  ensureTeamShareHidesUser(userId);
  ensureMatchPrefsUsers(userId);
  let needPush = false;
  let canFlush = false;
  const stillCurrent = () => currentUserId() === userId && deps.epoch() === epochAtStart;
  try {
    const supabase = deps.client();
    const { data, error } = await supabase
      .from("profiles")
      .select("ui_prefs")
      .eq("id", userId)
      .maybeSingle();
    if (error) {
      // 읽기 실패: 병합 없이 덮어쓰지 않도록 변경은 dirty로 남겨 다음 기회에 저장
      // 외부 알림 최초 기준이 서버 설정을 기다리는 중이면 기준을 잡지 않고 같은 재시도 정책으로 다시 읽는다
      // 지연된 이전 계정·세대의 실패는 현재 계정의 실패 표시·재시도 예약을 덮지 않는다
      if (!isMissingUiPrefsColumn(error) && stillCurrent()) {
        lastPullFailedFor = userId;
        if (pushDirty || hasPendingExternalBaseline(userId) || !isUiPrefsReady(userId)) {
          scheduleRetry(userId);
        }
      }
      return;
    }
    // 읽는 동안 계정·인증 세대가 바뀌면 이전 세션의 서버 값을 새 세션에 섞거나 준비로 인정하지 않는다.
    if (!stillCurrent()) return;
    canFlush = true;
    lastPullFailedFor = null;
    const remote = parseRemoteUiPrefs(data?.ui_prefs);
    // 서버의 revision·표시 기록을 반영(합집합). 로컬에만 있는 표시 기록이 있으면 저장 대상이다.
    const meta = readUiPrefsMeta(data?.ui_prefs);
    absorbBannerShown(userId, meta.shown);
    knownRev = meta.rev;
    revKnownFor = userId;
    const bannerExtra = bannerShownHasExtra(bannerShown, meta.shown);
    // 이 시점의 로컬 — 읽는 동안 생긴 저장·초기화를 포함한다.
    const local = currentPrefs();
    if (!remote) {
      needPush =
        bannerExtra ||
        local.hides.customers.length +
          local.hides.properties.length +
          local.hides.schedules.length >
          0 ||
        local.alerts.shareSeeded.customers ||
        local.alerts.matchSeeded ||
        Object.keys(local.matchFilters ?? {}).length > 0 ||
        Object.keys(local.matchSeen ?? {}).length > 0 ||
        Object.keys(local.matchExcludes ?? {}).length > 0 ||
        Boolean(local.externalAlerts?.baselineDone) ||
        (local.externalAlerts?.read.length ?? 0) > 0 ||
        (local.externalAlerts?.unseen.length ?? 0) > 0;
      // ui_prefs 가 null 인 정상 프로필 행은 빈 기록으로 인정한다(행 자체가 없으면 인정하지 않는다)
      if (data) markUiPrefsReady(userId, epochAtStart, generation);
      return;
    }
    const merged = mergeLocalWithRemote(remote);
    if (!sameUiPrefs(merged, local)) {
      applyMergedPrefs(merged);
    }
    needPush = !matchesRemotePrefs(merged, remote) || bannerExtra;
    // 표시 기록·읽음 병합을 마친 뒤에만 공개
    markUiPrefsReady(userId, epochAtStart, generation);
  } catch {
    if (stillCurrent()) {
      lastPullFailedFor = userId;
      if (pushDirty || hasPendingExternalBaseline(userId) || !isUiPrefsReady(userId)) {
        scheduleRetry(userId);
      }
    }
  } finally {
    pulling = null;
    const next = waitingPull;
    waitingPull = null;
    if (next) {
      queueMicrotask(() => {
        const uid = currentUserId();
        if (uid && sessionKey(uid) === next) void pullAndMergeUiPrefs();
      });
    }
    if (stillCurrent() && canFlush && !isUiPrefsReady(userId)) {
      // 응답은 왔지만 프로필 행이 없다 — 준비로 보지 않고 같은 백오프로 다시 읽는다
      lastPullFailedFor = userId;
      scheduleRetry(userId);
    }
    // 서버 설정을 읽어 병합한 뒤에만 외부 알림의 최초 기준을 잡는다(읽기 실패 시에는 기준을 잡지 않는다)
    if (canFlush && stillCurrent()) markExternalServerReady(userId);
    // 정상 준비 뒤 저장할 것이 없으면 재시도 예약을 끝낸다
    if (canFlush && stillCurrent() && !needPush && !pushDirty && retryUserId === userId && isUiPrefsReady(userId)) clearRetry();
    // pulling이 풀린 뒤에 보내야 병합본·읽는 중 저장분이 버려지지 않는다.
    if (stillCurrent()) {
      if (needPush) pushDirty = true;
      if (canFlush) flushDirty();
    }
  }
}

async function pushUiPrefs(): Promise<void> {
  const userId = currentUserId();
  if (!userId) return;
  if (pushing || pulling || applyingRemote) {
    pushDirty = true; // 진행 중인 작업이 끝나면 이어서 저장
    return;
  }
  // 서버 revision 을 모르면 먼저 읽어 병합한다(조건부 저장의 기준). 읽기 뒤 pull 이 저장을 이어간다.
  if (revKnownFor !== userId) {
    pushDirty = true;
    await pullAndMergeUiPrefs();
    return;
  }
  pushing = true;
  pushDirty = false;
  // 메모리 상태가 이 계정 것인지 보장 — 다른 계정 값이 섞여 전송되지 않게 한다.
  ensureTeamAlertsUser(userId);
  ensureTeamShareHidesUser(userId);
  ensureMatchPrefsUsers(userId);
  const prefs = currentPrefs();
  lastPushedSnapshot = prefs;
  const sentRev = newPrefsRev();
  const sentFromRev = knownRev;
  let ok = false;
  let conflict = false;
  try {
    const supabase = deps.client();
    // 표시 기록·revision 은 UiPrefs 비교와 분리된 메타데이터 — 매번 revision 을 갱신하고 이전 revision 을 조건으로 건다
    const payload = {
      ...prefs,
      [UI_PREFS_REV_FIELD]: sentRev,
      [MATCH_BANNER_FIELD]: { shown: bannerShown },
    };
    const q = supabase.from("profiles").update({ ui_prefs: payload }).eq("id", userId) as unknown as ConditionalUpdate;
    const { data, error } = await withRevCondition(q, sentFromRev).select("id");
    if (error) {
      if (isMissingUiPrefsColumn(error)) return; // 재시도해도 소용없는 구성 오류
      lastPushedSnapshot = null;
    } else if (!data || data.length === 0) {
      conflict = true; // 다른 쓰기가 먼저 반영됨 — 덮어쓰지 않는다
      lastPushedSnapshot = null;
    } else {
      ok = true;
    }
  } catch {
    lastPushedSnapshot = null;
  } finally {
    pushing = false;
  }
  if (ok) {
    knownRev = sentRev;
    revKnownFor = userId;
    conflictRetries = 0;
    if (retryUserId === userId) clearRetry();
    flushDirty();
    return;
  }
  if (conflict) {
    // 최신값을 다시 읽어 병합한 뒤 제한된 횟수만 재시도, 계속 충돌하면 백오프
    revKnownFor = null;
    pushDirty = true;
    conflictRetries += 1;
    if (conflictRetries > MAX_CONFLICT_RETRIES) {
      conflictRetries = 0;
      scheduleRetry(userId);
      return;
    }
    await pullAndMergeUiPrefs();
    return;
  }
  // 일시 오류: 미전송 변경을 유지하고 즉시 반복하지 않고 백오프 후 병합 재시도
  pushDirty = true;
  scheduleRetry(userId);
}

/** 테스트 전용 — 네트워크·계정·타이머를 대체한다. null이면 원래대로 복구. */
export function setUiPrefsDepsForTest(
  next: {
    client: () => ReturnType<typeof createClient>;
    userId: () => string | null | undefined;
    epoch?: () => number;
    debounceMs?: number;
    retryBaseMs?: number;
    retryMaxMs?: number;
  } | null
) {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = null;
  pushing = false;
  pulling = null;
  waitingPull = null;
  applyingRemote = false;
  pushDirty = false;
  lastPushedSnapshot = null;
  revKnownFor = null;
  knownRev = null;
  conflictRetries = 0;
  bannerUserId = null;
  bannerShown = {};
  bannerClaims.clear();
  readyKey = null;
  clearRetry();
  deps = next
    ? {
        client: next.client,
        userId: next.userId,
        epoch: next.epoch ?? (() => 0),
        debounceMs: next.debounceMs ?? 0,
        retryBaseMs: next.retryBaseMs ?? 40,
        retryMaxMs: next.retryMaxMs ?? 400,
        testMode: true,
      }
    : {
        client: () => createClient(),
        userId: () => peekCurrentUser()?.id,
        epoch: () => getAuthEpoch(),
        debounceMs: 450,
        retryBaseMs: 5_000,
        retryMaxMs: 300_000,
        testMode: false,
      };
}
