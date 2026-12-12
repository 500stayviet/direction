/** 목록 외부 매칭 결과의 짧은 세션 메모리 캐시. 공개 ID만 보관하며 실패는 0건으로 저장하지 않는다. */
export type ListMatchKind = "customer" | "property";
export type ListMatchRequestItem = {
  id: string;
  depositMin?: number;
  depositMax?: number;
  rentMin?: number;
  rentMax?: number;
};
type FetchResult = { ok: true; matches: Record<string, string[]> } | { ok: false; reason: "auth" | "error" };
type BatchFetcher = (items: readonly ListMatchRequestItem[], signal: AbortSignal) => Promise<FetchResult>;
type Entry = { ids: readonly string[]; at: number };
type Slot = { scope: string; key: string; entries: ReadonlyMap<string, Entry>; completedAt: number | null };
type Snapshot = { revision: number; customer: Slot | null; property: Slot | null };
type Running = { scope: string; key: string; controller: AbortController; promise: Promise<void> };

export const LIST_MATCH_COUNT_TTL_MS = 120_000;
export const LIST_MATCH_COUNT_MIN_REFRESH_MS = 10_000;
export const LIST_MATCH_COUNT_BATCH_SIZE = 40;
export const EMPTY_LIST_MATCH_SNAPSHOT: Snapshot = { revision: 0, customer: null, property: null };

/** 조회 대상의 버전까지 같을 때만 기존 캐시를 사용할 수 있다. 정렬/탭 이동은 키에 영향 없음. */
export function listMatchCountKey(
  items: readonly ListMatchRequestItem[],
  versions: ReadonlyMap<string, string>
): string {
  return JSON.stringify([...items].sort((a, b) => a.id.localeCompare(b.id)).map(
    (item) => [item, versions.get(item.id) ?? ""]
  ));
}

export function createListMatchCountCache(options?: { now?: () => number; ttlMs?: number; minRefreshMs?: number; batchSize?: number }) {
  const now = options?.now ?? Date.now;
  const ttl = options?.ttlMs ?? LIST_MATCH_COUNT_TTL_MS;
  const minRefresh = options?.minRefreshMs ?? LIST_MATCH_COUNT_MIN_REFRESH_MS;
  const batchSize = options?.batchSize ?? LIST_MATCH_COUNT_BATCH_SIZE;
  let snapshot = EMPTY_LIST_MATCH_SNAPSHOT;
  let activeScope: string | null = null;
  const listeners = new Set<() => void>();
  const running = new Map<ListMatchKind, Running>();

  const publish = (next: Snapshot) => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };
  const cancel = () => {
    for (const r of running.values()) r.controller.abort();
    running.clear();
  };
  const invalidate = () => {
    cancel();
    publish({ revision: snapshot.revision + 1, customer: null, property: null });
  };
  const setScope = (scope: string | null) => {
    if (scope === activeScope) return;
    activeScope = scope;
    invalidate();
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => snapshot,
    invalidate,
    setScope,
    pruneExpired() {
      let next = snapshot;
      for (const kind of ["customer", "property"] as const) {
        const slot = next[kind];
        if (!slot) continue;
        const entries = new Map([...slot.entries].filter(([, entry]) => now() - entry.at < ttl));
        if (entries.size !== slot.entries.size) next = { ...next, [kind]: { ...slot, entries, completedAt: null } };
      }
      if (next !== snapshot) publish(next);
    },
    /** 미확정·만료·다른 계정 및 변경 전의 값은 반환하지 않는다. */
    ids(s: Snapshot, kind: ListMatchKind, scope: string | null, key: string, id: string): readonly string[] | undefined {
      const slot = s[kind];
      if (s !== snapshot || !scope || scope !== activeScope || slot?.scope !== scope || slot.key !== key) return undefined;
      const entry = slot.entries.get(id);
      return entry && now() - entry.at < ttl ? entry.ids : undefined;
    },
    refresh(kind: ListMatchKind, scope: string, key: string, items: readonly ListMatchRequestItem[], fetchBatch: BatchFetcher): Promise<void> {
      if (scope !== activeScope || !items.length) return Promise.resolve();
      const previous = running.get(kind);
      if (previous?.scope === scope && previous.key === key) return previous.promise;
      if (previous) {
        previous.controller.abort();
        running.delete(kind);
      }
      const slot = snapshot[kind];
      const same = slot?.scope === scope && slot.key === key;
      if (same && slot.completedAt !== null && now() - slot.completedAt < minRefresh &&
          items.every((item) => {
            const entry = slot.entries.get(item.id);
            return entry && now() - entry.at < ttl;
          })) return Promise.resolve();

      const controller = new AbortController();
      const entries = new Map<string, Entry>();
      if (same) for (const [id, entry] of slot.entries) {
        if (now() - entry.at < ttl) entries.set(id, entry);
      }
      const current = () => !controller.signal.aborted && activeScope === scope;
      const update = (completedAt: number | null = null) => {
        if (current()) publish({ ...snapshot, [kind]: { scope, key, entries: new Map(entries), completedAt } });
      };
      const promise = (async () => {
        // 등록한 running 토큰 뒤에만 발행하여 동시 호출의 중복 실행을 막는다.
        await Promise.resolve();
        if (!current()) return;
        update();
        let allOk = true;
        for (let i = 0; i < items.length; i += batchSize) {
          if (!current()) return;
          const batch = items.slice(i, i + batchSize);
          let result: FetchResult;
          try { result = await fetchBatch(batch, controller.signal); }
          catch { result = { ok: false, reason: "error" }; }
          if (!current()) return;
          if (!result.ok && result.reason === "auth") {
            // 인증 실패는 동일 세션의 다른 목록까지 즉시 비우되 자동 재시도를 반복하지 않는다.
            cancel();
            publish({ ...snapshot, customer: null, property: null });
            return;
          }
          if (result.ok) {
            for (const item of batch) entries.set(item.id, { ids: result.matches[item.id] ?? [], at: now() });
          } else {
            allOk = false;
            for (const item of batch) entries.delete(item.id);
          }
          update();
        }
        update(allOk ? now() : null);
      })().finally(() => {
        if (running.get(kind)?.controller === controller) running.delete(kind);
      });
      running.set(kind, { scope, key, controller, promise });
      return promise;
    },
  };
}
