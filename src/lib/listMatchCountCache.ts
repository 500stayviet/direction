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

export function createListMatchCountCache(options?: {
  now?: () => number;
  ttlMs?: number;
  minRefreshMs?: number;
  batchSize?: number;
  onAuthFailure?: () => void;
}) {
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
    /** 진행 중 응답과 저장 값을 버리되 세대를 올리지 않는다 — 즉시 재요청을 만들지 않는다. */
    discard() {
      cancel();
      publish({ ...snapshot, customer: null, property: null });
    },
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
    /** ids()가 돌려준 값의 서버 확인 시각 */
    confirmedAt(s: Snapshot, kind: ListMatchKind, id: string): number | undefined {
      return s[kind]?.entries.get(id)?.at;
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
            options?.onAuthFailure?.();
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

export const LIST_MATCH_DISPLAY_TTL_MS = 300_000;
export const LIST_MATCH_DISPLAY_CAPACITY = 500;

export type ListMatchDisplayRow = {
  id: string;
  /** 숫자의 의미를 바꾸는 조건 — 다르면 이전 숫자를 쓰지 않는다 */
  signature: string;
  /** 지금 계산한 값. 미확정·실패는 undefined */
  count: number | undefined;
  /** 내부·외부가 모두 최신으로 확인된 값인지 — true 일 때만 보관한다 */
  confirmed: boolean;
  confirmedAt?: number;
};

/** 항목 하나의 표시 조건. 목록의 정렬·항목 집합은 포함하지 않는다. */
export function listMatchDisplaySignature(input: {
  version: string;
  owned: boolean;
  completed: boolean;
  teamShared: boolean;
  networkShared: boolean;
  amount: Omit<ListMatchRequestItem, "id">;
  excluded: readonly string[];
  hidden: string;
}): string {
  const { depositMin, depositMax, rentMin, rentMax } = input.amount;
  return JSON.stringify([
    input.version,
    input.owned,
    input.completed,
    input.teamShared,
    input.networkShared,
    [depositMin ?? null, depositMax ?? null, rentMin ?? null, rentMax ?? null],
    [...input.excluded].sort(),
    input.hidden,
  ]);
}

/** 확정된 최종 표시 숫자만 계정 세대별로 메모리에 짧게 보관한다(후보·개인정보·디스크 기록 없음). */
export function createListMatchDisplayCache(options?: { now?: () => number; ttlMs?: number; capacity?: number }) {
  const now = options?.now ?? Date.now;
  const ttl = options?.ttlMs ?? LIST_MATCH_DISPLAY_TTL_MS;
  const capacity = options?.capacity ?? LIST_MATCH_DISPLAY_CAPACITY;
  const entries = new Map<string, { signature: string; count: number; at: number }>();
  const listeners = new Set<() => void>();
  let activeScope: string | null = null;
  /** 폐기할 때마다 올라간다 — 폐기 전에 계산한 값은 저장하지 않는다 */
  let revision = 0;

  const bump = () => {
    revision += 1;
    listeners.forEach((listener) => listener());
  };
  const clear = () => {
    entries.clear();
    bump();
  };
  const get = (kind: ListMatchKind, scope: string | null, id: string, signature: string) => {
    if (!scope || scope !== activeScope) return undefined;
    const entry = entries.get(`${kind}:${id}`);
    return entry && entry.signature === signature && now() - entry.at < ttl ? entry.count : undefined;
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getRevision: () => revision,
    clear,
    get,
    setScope(scope: string | null) {
      if (scope === activeScope) return;
      const had = activeScope !== null;
      activeScope = scope;
      if (had) clear();
    },
    commit(at: number, kind: ListMatchKind, scope: string | null, rows: readonly ListMatchDisplayRow[]) {
      if (at !== revision || !scope || scope !== activeScope) return;
      for (const row of rows) {
        const key = `${kind}:${row.id}`;
        if (!row.confirmed || row.count === undefined) {
          // 조건이 바뀐 항목의 이전 숫자는 조건을 되돌려도 되살리지 않는다.
          const previous = entries.get(key);
          if (previous && previous.signature !== row.signature) entries.delete(key);
          continue;
        }
        entries.delete(key);
        entries.set(key, { signature: row.signature, count: row.count, at: Math.min(row.confirmedAt ?? now(), now()) });
      }
      while (entries.size > capacity) entries.delete(entries.keys().next().value as string);
    },
    /**
     * 최신으로 확인된 값(새로 확인한 0 포함)을 우선하고, 미확정이면 같은 조건의 확정값만 보여 준다.
     * 확정값도 없으면 미확인 계산값을 쓰지 않고 비워 둔다.
     */
    resolve(kind: ListMatchKind, scope: string | null, rows: readonly ListMatchDisplayRow[]) {
      return new Map<string, number | undefined>(
        rows.map((row) => [
          row.id,
          row.confirmed && row.count !== undefined ? row.count : get(kind, scope, row.id, row.signature),
        ])
      );
    },
    prune() {
      let removed = false;
      for (const [key, entry] of entries) {
        if (now() - entry.at >= ttl) removed = entries.delete(key);
      }
      if (removed) bump();
    },
  };
}
