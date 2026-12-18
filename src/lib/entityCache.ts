"use client";

import type { Customer, ListedProperty, Schedule } from "@/lib/types";

export type EntityBucket = "customers" | "properties" | "schedules";

type CacheState = {
  userId: string | null;
  customers: Customer[] | null;
  properties: ListedProperty[] | null;
  schedules: Schedule[] | null;
  updatedAt: Record<EntityBucket, number>;
};

const STORAGE_KEY = "realty_entity_cache_v1";

type Listener = () => void;
const listeners = new Set<Listener>();

let state: CacheState = {
  userId: null,
  customers: null,
  properties: null,
  schedules: null,
  updatedAt: { customers: 0, properties: 0, schedules: 0 },
};

function notify() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* ignore */
    }
  });
}

type StoredCache = {
  customers?: Customer[] | null;
  properties?: ListedProperty[] | null;
  schedules?: Schedule[] | null;
  updatedAt?: Partial<Record<EntityBucket, number>>;
};

/** 최근 7일보다 오래된 날짜의 일정(개인·공유 이전 기록)은 세션 영속 캐시에 저장·복원하지 않는다. 날짜 미정·미래는 유지. */
export const SCHEDULE_PERSIST_PAST_DAYS = 7;
const seoulToday = (now = new Date()) => new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
export function stripOldScheduleHistory(list: Schedule[] | null | undefined, today = seoulToday()): Schedule[] | null {
  if (!list) return null;
  const floor = new Date(Date.parse(today + "T00:00:00Z") - SCHEDULE_PERSIST_PAST_DAYS * 86400000).toISOString().slice(0, 10);
  // 날짜 형식이 아닌 값(미정)은 문자열 비교로 걸리지 않게 형식부터 확인한다
  return list.filter((s) => !(s.visitDate && /^\d{4}-\d{2}-\d{2}$/.test(s.visitDate) && s.visitDate < floor));
}

function readStored(userId: string): StoredCache | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(`${STORAGE_KEY}:${userId}`);
    if (!raw) return null;
    return JSON.parse(raw) as StoredCache;
  } catch {
    return null;
  }
}

function persist() {
  if (typeof window === "undefined" || !state.userId) return;
  try {
    // null 버킷은 기존 session 값을 유지 — 고객만 갱신해도 매물·네비 캐시가 지워지지 않게
    const prev = readStored(state.userId) ?? {};
    const cur = {
      customers: partial.customers ? null : state.customers,
      properties: partial.properties ? null : state.properties,
      schedules: partial.schedules ? null : stripOldScheduleHistory(state.schedules),
    };
    sessionStorage.setItem(
      `${STORAGE_KEY}:${state.userId}`,
      JSON.stringify({
        customers: cur.customers ?? prev.customers ?? null,
        properties: cur.properties ?? prev.properties ?? null,
        schedules: cur.schedules ?? stripOldScheduleHistory(prev.schedules) ?? null,
        updatedAt: {
          customers:
            cur.customers !== null
              ? state.updatedAt.customers
              : (prev.updatedAt?.customers ?? 0),
          properties:
            cur.properties !== null
              ? state.updatedAt.properties
              : (prev.updatedAt?.properties ?? 0),
          schedules:
            cur.schedules !== null
              ? state.updatedAt.schedules
              : (prev.updatedAt?.schedules ?? 0),
        },
      })
    );
  } catch {
    /* quota / private mode */
  }
}

/** sessionStorage에서 아직 비어 있는 버킷만 채움 */
function fillMissingFromSession(userId: string) {
  if (typeof window === "undefined") return false;
  if (state.userId !== userId) {
    partial.customers = false;
    partial.properties = false;
    partial.schedules = false;
  }
  const parsed = readStored(userId);
  if (!parsed) {
    if (state.userId !== userId) {
      state = {
        userId,
        customers: null,
        properties: null,
        schedules: null,
        updatedAt: { customers: 0, properties: 0, schedules: 0 },
      };
      return true;
    }
    return false;
  }

  let changed = state.userId !== userId;
  const next: CacheState = {
    userId,
    customers: state.userId === userId ? state.customers : null,
    properties: state.userId === userId ? state.properties : null,
    schedules: state.userId === userId ? state.schedules : null,
    updatedAt:
      state.userId === userId
        ? { ...state.updatedAt }
        : { customers: 0, properties: 0, schedules: 0 },
  };

  if (next.customers === null && parsed.customers) {
    next.customers = parsed.customers;
    next.updatedAt.customers = parsed.updatedAt?.customers ?? 0;
    changed = true;
  }
  if (next.properties === null && parsed.properties) {
    next.properties = parsed.properties;
    next.updatedAt.properties = parsed.updatedAt?.properties ?? 0;
    changed = true;
  }
  if (next.schedules === null && parsed.schedules) {
    next.schedules = stripOldScheduleHistory(parsed.schedules);
    next.updatedAt.schedules = parsed.updatedAt?.schedules ?? 0;
    changed = true;
  }

  if (changed) state = next;
  return changed;
}

/** notify 없이 session→메모리 복원 (getSnapshot 등 렌더 중 호출용) */
export function hydrateEntityCacheIfNeeded(userId: string | null | undefined) {
  if (!userId) return;
  fillMissingFromSession(userId);
}

/** 로그아웃은 clearAuthRuntimeCache → clearEntityCache. userId null = 아직 모름 → 캐시 유지 */
export function ensureEntityCacheUser(userId: string | null) {
  if (!userId) return;
  if (fillMissingFromSession(userId)) {
    notify();
  }
}

/**
 * 화면 진입용 조회 TTL — 서버 조회 성공 시각만 기록(메모리 전용, 저장하지 않음).
 * 로컬 수정·Realtime 변경은 갱신하지 않는다. 계정이 바뀌면 자동 무효.
 */
export const ENTITY_ENTRY_TTL_MS = 15_000;

const fetchedAt: Record<EntityBucket, number> = {
  customers: 0,
  properties: 0,
  schedules: 0,
};
let fetchedUser: string | null = null;

export function markEntityFetched(bucket: EntityBucket, now = Date.now()) {
  if (!state.userId) return;
  if (fetchedUser !== state.userId) {
    fetchedAt.customers = 0;
    fetchedAt.properties = 0;
    fetchedAt.schedules = 0;
    fetchedUser = state.userId;
  }
  fetchedAt[bucket] = now;
  partial[bucket] = false;
}

/**
 * 서버 전체 조회가 성공해 캐시에 쓴 목록의 참조(신선도 fetchedAt 과 같은 시점에 한 번에 기록).
 * 세션 복원본·부분 목록·로컬 수정(새 배열)·계정 전환 뒤에는 현재 목록과 달라져 검증본이 아니다.
 */
const verifiedList: Record<EntityBucket, unknown[] | null> = { customers: null, properties: null, schedules: null };

/** 서버 전체 조회 성공 목록을 신선도 기록과 검증본 참조까지 한 번에 반영 (mark→set 사이 상태 없음) */
export function commitEntityServerList(
  ...[bucket, list, now, verified]:
    | ["customers", Customer[], number?, boolean?]
    | ["properties", ListedProperty[], number?, boolean?]
    | ["schedules", Schedule[], number?, boolean?]
) {
  markEntityFetched(bucket, now);
  // verified=false: 팀 확인 실패·공유 결과 일부만 받은 목록 — 화면 목록·캐시·신선도는 그대로 쓰되 '공유 대상 없음' 근거로는 쓰지 않는다
  verifiedList[bucket] = state.userId && verified !== false ? list : null;
  if (bucket === "customers") setCustomersCache(list);
  else if (bucket === "properties") setPropertiesCache(list);
  else setSchedulesCache(list);
}

/** 서버 전체 조회가 실패했을 때 — 이전 성공본을 더는 검증본·신선본으로 보지 않는다(캐시 데이터는 유지) */
export function markEntityFetchFailed(bucket: EntityBucket) {
  fetchedAt[bucket] = 0;
  verifiedList[bucket] = null;
}

/**
 * 이 계정의 서버 전체 조회 성공본이 TTL 안이고 그대로 현재 목록일 때만 true — 알림 이력의 '부재' 판단 근거.
 * 무효화·시간 경과·후속 조회 실패·로컬 수정·계정 전환이면 false(이력 보존).
 */
export function isEntityServerVerified(
  bucket: EntityBucket,
  userId: string | null | undefined,
  now = Date.now()
): boolean {
  if (!isEntityFresh(bucket, userId, now)) return false;
  const cur = bucket === "customers" ? state.customers : bucket === "properties" ? state.properties : state.schedules;
  return cur !== null && verifiedList[bucket] === cur;
}

/** 같은 계정의 캐시가 있고 최근 서버 조회 성공이 TTL 안일 때만 true */
export function isEntityFresh(
  bucket: EntityBucket,
  userId: string | null | undefined,
  now = Date.now(),
  ttlMs = ENTITY_ENTRY_TTL_MS
): boolean {
  if (!userId || state.userId !== userId || fetchedUser !== userId) return false;
  const hasData =
    bucket === "customers"
      ? state.customers !== null
      : bucket === "properties"
        ? state.properties !== null
        : state.schedules !== null;
  if (!hasData || partial[bucket]) return false;
  const at = fetchedAt[bucket];
  return at > 0 && now - at >= 0 && now - at < ttlMs;
}

/** 다음 진입 조회가 TTL을 무시하고 서버에서 다시 읽게 함 (재연결·공유 변경 등) */
export function invalidateEntityFresh() {
  fetchedAt.customers = 0;
  fetchedAt.properties = 0;
  fetchedAt.schedules = 0;
}

/**
 * 버킷별 조회 세대 — 로컬 저장/삭제·Realtime 반영·무효화 때 올린다.
 * 조회 시작 때 캡처한 세대와 응답 시점 세대가 다르면 그 응답은 캐시에 쓰지 않는다.
 */
/** 로컬 upsert/Realtime 만으로 생긴 부분 목록 — 서버 전체 조회 성공 전에는 완전한 목록으로 보지 않는다 */
const partial: Record<EntityBucket, boolean> = {
  customers: false,
  properties: false,
  schedules: false,
};

export function isEntityListComplete(bucket: EntityBucket): boolean {
  const has =
    bucket === "customers"
      ? state.customers !== null
      : bucket === "properties"
        ? state.properties !== null
        : state.schedules !== null;
  return has && !partial[bucket];
}

const generation: Record<EntityBucket, number> = {
  customers: 0,
  properties: 0,
  schedules: 0,
};

export function getEntityGen(bucket: EntityBucket): number {
  return generation[bucket];
}

export function bumpEntityGen(bucket?: EntityBucket) {
  if (bucket) generation[bucket] += 1;
  else {
    generation.customers += 1;
    generation.properties += 1;
    generation.schedules += 1;
  }
}

/**
 * 같은 시점에 몰린 호출(visibilitychange·pageshow·재연결)을 통합한다.
 * - 같은 키(계정·인증 세대·버킷 세대)의 진행 중 실행에만 합류, 키가 다르면 끝난 뒤 최신 키로 후속 1회 실행(유실 없음)
 * - 성공 직후 windowMs 안의 같은 키 호출만 생략. 실패(throw 또는 false)는 차단하지 않아 즉시 재시도 가능
 */
export function createCoalescedRunner(
  fn: () => Promise<void | boolean>,
  windowMs: number,
  now: () => number = Date.now,
  getKey: () => string = () => ""
): () => Promise<void> {
  let running: { key: string; promise: Promise<void> } | null = null;
  let queued: Promise<void> | null = null;
  let lastOk: { key: string; at: number } | null = null;

  const run = (): Promise<void> => {
    const key = getKey();
    if (running) {
      if (running.key === key) return running.promise;
      if (!queued) {
        queued = running.promise.then(() => {
          queued = null;
          return run();
        });
      }
      return queued;
    }
    if (lastOk && lastOk.key === key && now() - lastOk.at < windowMs) {
      return Promise.resolve();
    }
    const entry: { key: string; promise: Promise<void> } = {
      key,
      promise: null as never,
    };
    entry.promise = fn()
      .then(
        (r) => r !== false,
        () => false
      )
      .then((ok) => {
        if (running === entry) running = null;
        lastOk = ok && getKey() === key ? { key, at: now() } : null;
      });
    running = entry;
    return entry.promise;
  };
  return run;
}

/** 응답이 캐시에 써도 되는지 (조회 시작 때의 세대와 같은지) */
export function isEntityGenCurrent(bucket: EntityBucket, captured: number) {
  return generation[bucket] === captured;
}

export function subscribeEntityCache(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function peekCustomers(): Customer[] | null {
  return state.customers;
}

export function peekProperties(): ListedProperty[] | null {
  return state.properties;
}

export function peekSchedules(): Schedule[] | null {
  return state.schedules;
}

export function setCustomersCache(list: Customer[]) {
  state.customers = list;
  state.updatedAt.customers = Date.now();
  persist();
  notify();
}

export function setPropertiesCache(list: ListedProperty[]) {
  state.properties = list;
  state.updatedAt.properties = Date.now();
  persist();
  notify();
}

export function setSchedulesCache(list: Schedule[]) {
  state.schedules = list;
  state.updatedAt.schedules = Date.now();
  persist();
  notify();
}

export function upsertCustomerInCache(customer: Customer) {
  bumpEntityGen("customers");
  if (state.customers === null) partial.customers = true;
  const prev = state.customers ?? [];
  const idx = prev.findIndex((c) => c.id === customer.id);
  const next =
    idx >= 0
      ? prev.map((c, i) => (i === idx ? customer : c))
      : [customer, ...prev];
  setCustomersCache(next);
}

export function removeCustomerFromCache(id: string) {
  bumpEntityGen("customers");
  if (!state.customers) return;
  setCustomersCache(state.customers.filter((c) => c.id !== id));
  if (state.schedules) {
    bumpEntityGen("schedules");
    setSchedulesCache(state.schedules.filter((s) => s.customerId !== id));
  }
}

export function upsertPropertyInCache(property: ListedProperty) {
  bumpEntityGen("properties");
  if (state.properties === null) partial.properties = true;
  const prev = state.properties ?? [];
  const idx = prev.findIndex((p) => p.id === property.id);
  const next =
    idx >= 0
      ? prev.map((p, i) => (i === idx ? property : p))
      : [property, ...prev];
  setPropertiesCache(next);
}

export function removePropertyFromCache(id: string) {
  bumpEntityGen("properties");
  if (!state.properties) return;
  setPropertiesCache(state.properties.filter((p) => p.id !== id));
}

export function upsertScheduleInCache(schedule: Schedule) {
  bumpEntityGen("schedules");
  if (state.schedules === null) partial.schedules = true;
  const prev = state.schedules ?? [];
  const idx = prev.findIndex((s) => s.id === schedule.id);
  const next =
    idx >= 0
      ? prev.map((s, i) => (i === idx ? schedule : s))
      : [schedule, ...prev];
  setSchedulesCache(next);
}

export function removeScheduleFromCache(id: string) {
  bumpEntityGen("schedules");
  if (!state.schedules) return;
  setSchedulesCache(state.schedules.filter((s) => s.id !== id));
}

export function clearEntityCache() {
  bumpEntityGen();
  partial.customers = false;
  partial.properties = false;
  partial.schedules = false;
  invalidateEntityFresh();
  fetchedUser = null;
  for (const b of ["customers", "properties", "schedules"] as const) {
    verifiedList[b] = null;
  }
  if (state.userId && typeof window !== "undefined") {
    try {
      sessionStorage.removeItem(`${STORAGE_KEY}:${state.userId}`);
    } catch {
      /* ignore */
    }
  }
  state = {
    userId: null,
    customers: null,
    properties: null,
    schedules: null,
    updatedAt: { customers: 0, properties: 0, schedules: 0 },
  };
  notify();
}

export function findCustomerInCache(id: string): Customer | undefined {
  return state.customers?.find((c) => c.id === id);
}

export function findPropertyInCache(id: string): ListedProperty | undefined {
  return state.properties?.find((p) => p.id === id);
}

export function findScheduleInCache(id: string): Schedule | undefined {
  return state.schedules?.find((s) => s.id === id);
}

/** 내정보 이름 변경 시 캐시에 찍힌 공유자 이름도 맞춤 */
export function patchCreatedByNameInCache(ownerUserId: string, name: string) {
  const next = name.trim();
  if (!ownerUserId || !next) return;
  bumpEntityGen();
  if (state.customers) {
    setCustomersCache(
      state.customers.map((c) =>
        c.createdBy === ownerUserId
          ? { ...c, createdByName: next }
          : c
      )
    );
  }
  if (state.properties) {
    setPropertiesCache(
      state.properties.map((p) =>
        p.createdBy === ownerUserId
          ? { ...p, createdByName: next }
          : p
      )
    );
  }
  if (state.schedules) {
    setSchedulesCache(
      state.schedules.map((s) =>
        s.createdBy === ownerUserId
          ? { ...s, createdByName: next }
          : s
      )
    );
  }
}
