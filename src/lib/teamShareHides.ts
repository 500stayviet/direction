"use client";

import { peekCurrentUser } from "@/lib/auth";
import { isLegacyDemoId } from "@/lib/legacyDemoIds";

import {
  isHiddenByState,
  sanitizeGens,
  type HideBucket,
  type HideState,
} from "@/lib/teamShareHideGens";

export { isHiddenByState, mergeGens, sanitizeGens } from "@/lib/teamShareHideGens";
export type { HideBucket, HideState } from "@/lib/teamShareHideGens";

let skipRemotePush = false;

const STORAGE_PREFIX = "realty_team_share_hides_v1";

const emptyState = (): HideState => ({
  customers: [],
  properties: [],
  schedules: [],
  customerGens: {},
});

let userId: string | null = null;
let state: HideState = emptyState();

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
  if (!skipRemotePush) {
    void import("./userUiPrefs").then((m) => m.scheduleUiPrefsPush());
  }
}

export function getHideSnapshot(): HideState {
  return state;
}

/** 체험 샘플 폐지(8-24) 호환 — 예전 숨김 목록에서 샘플 ID(정확히 일치)만 걸러낸다 */
function withoutLegacyDemo(list: unknown): string[] {
  return Array.isArray(list)
    ? list.filter((id): id is string => typeof id === "string" && !isLegacyDemoId(id))
    : [];
}

export function dropLegacyDemoHideState(h: HideState): HideState {
  return {
    customers: withoutLegacyDemo(h.customers),
    properties: withoutLegacyDemo(h.properties),
    schedules: withoutLegacyDemo(h.schedules),
    customerGens: sanitizeGens(h.customerGens),
  };
}

export function applyHideStateFromRemote(next: HideState) {
  skipRemotePush = true;
  state = {
    customers: withoutLegacyDemo(next.customers),
    properties: withoutLegacyDemo(next.properties),
    schedules: withoutLegacyDemo(next.schedules),
    customerGens: sanitizeGens(next.customerGens),
  };
  persist();
  skipRemotePush = false;
}

function load(uid: string): HideState {
  if (typeof window === "undefined") return emptyState();
  try {
    const raw = localStorage.getItem(storageKey(uid));
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<HideState>;
    return {
      customers: withoutLegacyDemo(parsed.customers),
      properties: withoutLegacyDemo(parsed.properties),
      schedules: withoutLegacyDemo(parsed.schedules),
      customerGens: sanitizeGens(parsed.customerGens),
    };
  } catch {
    return emptyState();
  }
}

export function ensureTeamShareHidesUser(uid: string | null) {
  if (!uid) {
    userId = null;
    state = emptyState();
    return;
  }
  if (userId === uid) return;
  userId = uid;
  state = load(uid);
}

function ready(): boolean {
  const uid = peekCurrentUser()?.id ?? userId;
  ensureTeamShareHidesUser(uid ?? null);
  return Boolean(userId);
}

export function hideBucketForTable(
  table: "customers" | "listed_properties" | "schedules"
): HideBucket {
  if (table === "listed_properties") return "properties";
  if (table === "schedules") return "schedules";
  return "customers";
}

export function isSharedEntityHidden(
  bucket: HideBucket,
  id: string,
  generation = 0
): boolean {
  if (!ready() || !id) return false;
  return isHiddenByState(state, bucket, id, generation);
}

export function hideSharedEntity(bucket: HideBucket, id: string, generation = 0) {
  if (!ready() || !id) return;
  const gen = Math.max(0, Math.floor(generation) || 0);
  const has = state[bucket].includes(id);
  if (bucket === "customers") {
    const prev = state.customerGens?.[id] ?? 0;
    if (has && prev >= gen) return;
    const gens = { ...state.customerGens };
    if (Math.max(prev, gen) > 0) gens[id] = Math.max(prev, gen);
    state = {
      ...state,
      customers: has ? state.customers : [...state.customers, id],
      customerGens: gens,
    };
    persist();
    return;
  }
  if (has) return;
  state = { ...state, [bucket]: [...state[bucket], id] };
  persist();
}

function withoutGen(gens: Record<string, number> | undefined, drop: (id: string) => boolean) {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(gens ?? {})) if (!drop(k)) out[k] = v;
  return out;
}

export function unhideSharedEntity(bucket: HideBucket, id: string) {
  if (!ready() || !id) return;
  if (!state[bucket].includes(id)) return;
  state = { ...state, [bucket]: state[bucket].filter((x) => x !== id) };
  if (bucket === "customers") {
    state.customerGens = withoutGen(state.customerGens, (k) => k === id);
  }
  persist();
}

/** 서버에 더 이상 공유되지 않는 id는 숨김 해제 → 다시 켜면 보임 */
export function pruneHiddenToLiveIds(bucket: HideBucket, liveIds: string[]) {
  if (!ready()) return;
  const live = new Set(liveIds);
  const next = state[bucket].filter((id) => live.has(id));
  if (next.length === state[bucket].length) return;
  state = { ...state, [bucket]: next };
  if (bucket === "customers") {
    state.customerGens = withoutGen(state.customerGens, (k) => !live.has(k));
  }
  persist();
}
