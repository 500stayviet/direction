/**
 * 기기 배너 이력 — 2-D0.
 * 같은 브라우저 프로필(같은 IndexedDB)을 공유하는 탭은 한 기기다. 이 모듈은 탭 간에 원자적으로
 *   1) 입장 직전 짧은 만료 예약(reserve) → 2) 실제 DOM 입장 뒤 확정(confirm) / 숨김·대기·중단 시 해제(release)
 * 를 관리한다. 예약은 표시 이력과 분리되어 있고, "shown" 이 된 사건만 이 기기에서 표시한 것으로 본다.
 * - 계정(uid)이 키의 일부라 다른 계정의 기록과 섞이지 않는다.
 * - IndexedDB 를 쓸 수 없으면 이 탭 메모리로 대체하고(status().persistent=false) 탭 간·재접속 보장은 하지 않는다.
 * - 기존 inAppAlerts 의 localStorage 이력을 대체하지 않는다(D0 는 별도 모듈로 준비만 한다).
 */

export type DeviceRecord = {
  key: string;
  uid: string;
  eventKey: string;
  state: "reserved" | "shown";
  owner: string;
  /** 예약 만료 시각(ms) — shown 이면 의미 없음 */
  expiresAt: number;
  shownAt: number | null;
};

export type ReserveResult = "reserved" | "shown" | "busy";
export type ConfirmResult = "confirmed" | "duplicate" | "lost";

export const DEFAULT_RESERVATION_TTL_MS = 10_000;
export const DEVICE_HISTORY_DB = "direction-alert-device-history-v1";
export const DEVICE_HISTORY_CHANNEL = "direction-alert-device-history";

export function deviceRecordKey(uid: string, eventKey: string): string {
  return `${uid}|${eventKey}`;
}

type Mutation<T> = { next: DeviceRecord | null | undefined; result: T };

/* ───────── 순수 전이(백엔드와 무관 — 테스트 대상) ───────── */

export function reserveTransition(
  cur: DeviceRecord | undefined,
  uid: string,
  eventKey: string,
  owner: string,
  now: number,
  ttlMs: number
): Mutation<ReserveResult> {
  if (cur?.state === "shown") return { next: undefined, result: "shown" };
  if (cur && cur.owner !== owner && cur.expiresAt > now) return { next: undefined, result: "busy" };
  return {
    next: { key: deviceRecordKey(uid, eventKey), uid, eventKey, state: "reserved", owner, expiresAt: now + ttlMs, shownAt: null },
    result: "reserved",
  };
}

export function confirmTransition(
  cur: DeviceRecord | undefined,
  uid: string,
  eventKey: string,
  owner: string,
  now: number
): Mutation<ConfirmResult> {
  if (cur?.state === "shown") return { next: undefined, result: "duplicate" };
  // 본인의 유효한 예약일 때만 확정한다. 예약이 없거나(해제·정리) 만료됐거나 다른 탭이 가져갔다면
  // 이 탭의 입장은 중복 위험이므로 표시 이력을 만들지 않고 호출부가 카드를 거둔다.
  if (!cur || cur.owner !== owner || cur.expiresAt <= now) return { next: undefined, result: "lost" };
  return {
    next: { key: deviceRecordKey(uid, eventKey), uid, eventKey, state: "shown", owner, expiresAt: 0, shownAt: now },
    result: "confirmed",
  };
}

export function releaseTransition(cur: DeviceRecord | undefined, owner: string): Mutation<boolean> {
  if (cur?.state === "reserved" && cur.owner === owner) return { next: null, result: true };
  return { next: undefined, result: false };
}

/* ───────── 백엔드 ───────── */

export interface DeviceHistoryBackend {
  /** 한 키에 대한 원자적 읽기-수정-쓰기(next: undefined 변경 없음 / null 삭제 / 레코드 저장) */
  mutate<T>(key: string, fn: (cur: DeviceRecord | undefined) => Mutation<T>): Promise<T>;
  listByUser(uid: string): Promise<DeviceRecord[]>;
  /** 같은 트랜잭션 안에서 현재 기록을 다시 읽어 shouldDelete 가 참인 것만 지운다(오래된 스냅샷으로 지우지 않는다). 지운 수를 돌려준다. */
  deleteWhere(keys: readonly string[], shouldDelete: (cur: DeviceRecord) => boolean): Promise<number>;
  readonly persistent: boolean;
}

export function createMemoryBackend(): DeviceHistoryBackend {
  const map = new Map<string, DeviceRecord>();
  return {
    persistent: false,
    async mutate(key, fn) {
      await Promise.resolve();
      const m = fn(map.get(key));
      if (m.next === null) map.delete(key);
      else if (m.next) map.set(key, m.next);
      return m.result;
    },
    async listByUser(uid) {
      await Promise.resolve();
      return [...map.values()].filter((r) => r.uid === uid);
    },
    async deleteWhere(keys, shouldDelete) {
      await Promise.resolve();
      let n = 0;
      for (const k of keys) {
        const cur = map.get(k);
        if (cur && shouldDelete(cur)) { map.delete(k); n += 1; }
      }
      return n;
    },
  };
}

const STORE = "records";

/** IndexedDB 백엔드 — 읽기-수정-쓰기를 한 readwrite 트랜잭션에서 수행하므로 탭 간에도 직렬화된다. 열 수 없으면 null. */
export async function openIndexedDbBackend(dbName = DEVICE_HISTORY_DB): Promise<DeviceHistoryBackend | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "key" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  if (!db) return null;
  // 다른 탭의 버전 업그레이드 요청에는 연결을 닫아 막지 않는다
  db.onversionchange = () => db.close();

  return {
    persistent: true,
    mutate<T>(key: string, fn: (cur: DeviceRecord | undefined) => Mutation<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        let result: T;
        let tx: IDBTransaction;
        try {
          tx = db.transaction(STORE, "readwrite");
        } catch (e) {
          reject(e);
          return;
        }
        const store = tx.objectStore(STORE);
        const get = store.get(key);
        get.onsuccess = () => {
          const m = fn(get.result as DeviceRecord | undefined);
          result = m.result;
          if (m.next === null) store.delete(key);
          else if (m.next) store.put(m.next);
        };
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error("aborted"));
      });
    },
    listByUser(uid: string): Promise<DeviceRecord[]> {
      return new Promise((resolve, reject) => {
        try {
          const tx = db.transaction(STORE, "readonly");
          const req = tx.objectStore(STORE).getAll(IDBKeyRange.bound(`${uid}|`, `${uid}|￿`));
          req.onsuccess = () => resolve(req.result as DeviceRecord[]);
          req.onerror = () => reject(req.error);
        } catch (e) {
          reject(e);
        }
      });
    },
    deleteWhere(keys: readonly string[], shouldDelete: (cur: DeviceRecord) => boolean): Promise<number> {
      return new Promise((resolve, reject) => {
        try {
          const tx = db.transaction(STORE, "readwrite");
          const store = tx.objectStore(STORE);
          let n = 0;
          for (const k of keys) {
            const get = store.get(k);
            get.onsuccess = () => {
              const cur = get.result as DeviceRecord | undefined;
              if (cur && shouldDelete(cur)) { store.delete(k); n += 1; }
            };
          }
          tx.oncomplete = () => resolve(n);
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new Error("aborted"));
        } catch (e) {
          reject(e);
        }
      });
    },
  };
}

/* ───────── 이력 객체 ───────── */

export type DeviceHistoryEvent = { type: "shown" | "released"; uid: string; eventKey: string };

type ChannelLike = {
  postMessage(m: unknown): void;
  addEventListener(type: "message", l: (e: { data: unknown }) => void): void;
  close(): void;
};

export type DeviceBannerHistoryOptions = {
  /** 테스트·특수 환경용 — 생략하면 IndexedDB 를 열고 실패하면 메모리로 대체한다 */
  backend?: DeviceHistoryBackend;
  now?: () => number;
  ttlMs?: number;
  owner?: string;
  channel?: ChannelLike | null;
};

function randomOwner(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return c?.randomUUID ? c.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function createDeviceBannerHistory(options: DeviceBannerHistoryOptions = {}) {
  const now = options.now ?? (() => Date.now());
  const ttlMs = options.ttlMs ?? DEFAULT_RESERVATION_TTL_MS;
  const owner = options.owner ?? randomOwner();
  const memory = createMemoryBackend();
  let backendReady: Promise<DeviceHistoryBackend> | null = options.backend ? Promise.resolve(options.backend) : null;
  let degraded = false;
  const listeners = new Set<(e: DeviceHistoryEvent) => void>();

  let channel: ChannelLike | null | undefined = options.channel;
  if (channel === undefined) {
    try {
      channel = typeof BroadcastChannel !== "undefined" ? (new BroadcastChannel(DEVICE_HISTORY_CHANNEL) as unknown as ChannelLike) : null;
    } catch {
      channel = null;
    }
  }
  channel?.addEventListener("message", (e) => {
    const d = e.data as Partial<DeviceHistoryEvent> | null;
    if (!d || (d.type !== "shown" && d.type !== "released") || typeof d.uid !== "string" || typeof d.eventKey !== "string") return;
    for (const l of [...listeners]) { try { l({ type: d.type, uid: d.uid, eventKey: d.eventKey }); } catch { /* ignore */ } }
  });

  function emit(e: DeviceHistoryEvent) {
    try { channel?.postMessage(e); } catch { /* ignore */ }
  }

  async function getBackend(): Promise<DeviceHistoryBackend> {
    if (degraded) return memory;
    if (!backendReady) {
      backendReady = openIndexedDbBackend().then((b) => {
        if (!b) degraded = true;
        return b ?? memory;
      }).catch(() => { degraded = true; return memory; });
    }
    return backendReady;
  }

  /** 저장소 오류 시 이 탭 메모리로 대체해 같은 연산을 다시 수행한다(지속 보장은 잃는다) */
  async function run<T>(op: (b: DeviceHistoryBackend) => Promise<T>): Promise<T> {
    const b = await getBackend();
    try {
      return await op(b);
    } catch {
      degraded = true;
      return op(memory);
    }
  }

  return {
    /** 입장 직전 예약 — shown: 이 기기에서 이미 표시함 / busy: 다른 탭이 입장 중 / reserved: 입장 가능 */
    reserve(uid: string, eventKey: string): Promise<ReserveResult> {
      return run((b) => b.mutate(deviceRecordKey(uid, eventKey), (cur) => reserveTransition(cur, uid, eventKey, owner, now(), ttlMs)));
    },
    /** 실제 보이는 DOM 입장 뒤에만 호출한다. 다른 탭에 알린다. */
    async confirm(uid: string, eventKey: string): Promise<ConfirmResult> {
      const r = await run((b) => b.mutate(deviceRecordKey(uid, eventKey), (cur) => confirmTransition(cur, uid, eventKey, owner, now())));
      if (r === "confirmed") {
        emit({ type: "shown", uid, eventKey });
        for (const l of [...listeners]) { try { l({ type: "shown", uid, eventKey }); } catch { /* ignore */ } }
      }
      return r;
    },
    /** 숨김·대기·중단 — 예약만 해제하고 표시 이력은 만들지 않는다 */
    async release(uid: string, eventKey: string): Promise<boolean> {
      const r = await run((b) => b.mutate(deviceRecordKey(uid, eventKey), (cur) => releaseTransition(cur, owner)));
      if (r) emit({ type: "released", uid, eventKey });
      return r;
    },
    async isShown(uid: string, eventKey: string): Promise<boolean> {
      const list = await run((b) => b.listByUser(uid));
      return list.some((r) => r.eventKey === eventKey && r.state === "shown");
    },
    async listShown(uid: string): Promise<string[]> {
      const list = await run((b) => b.listByUser(uid));
      return list.filter((r) => r.state === "shown").map((r) => r.eventKey);
    },
    /** 오래된 표시 기록·만료된 예약만 정리한다(목록 부재·조회 실패는 삭제 근거가 아니다) */
    async prune(uid: string, maxAgeMs: number): Promise<number> {
      const t = now();
      const isStale = (r: DeviceRecord) => (r.state === "shown" ? (r.shownAt ?? 0) < t - maxAgeMs : r.expiresAt <= t);
      const list = await run((b) => b.listByUser(uid));
      const candidates = list.filter(isStale).map((r) => r.key);
      // 목록은 오래된 스냅샷일 수 있다 — 삭제 트랜잭션에서 현재 기록으로 다시 판정한다(갱신된 예약·표시 기록은 남긴다)
      return candidates.length ? run((b) => b.deleteWhere(candidates, isStale)) : 0;
    },
    /** 다른 탭(또는 이 탭)의 표시 확정·예약 해제 통지 */
    subscribe(listener: (e: DeviceHistoryEvent) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** persistent=false 이면 탭 간 보장과 재접속 유지가 없다(저장 불가 fallback) */
    async status(): Promise<{ persistent: boolean; degraded: boolean }> {
      const b = await getBackend();
      return { persistent: b.persistent && !degraded, degraded };
    },
    owner,
    close(): void {
      listeners.clear();
      try { channel?.close(); } catch { /* ignore */ }
    },
  };
}

export type DeviceBannerHistory = ReturnType<typeof createDeviceBannerHistory>;
