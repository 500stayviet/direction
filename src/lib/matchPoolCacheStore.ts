/**
 * 매칭 풀 캐시·진행 중 조회 저장소(순수) — 계정·세대 키로 격리한다.
 * - 키는 `${userId}:${authEpoch}` 형태. 다른 키의 캐시는 읽지도 쓰지도 않는다.
 * - 같은 키의 동시 조회(상세 폴링 + 앱 전역 폴링 + 이벤트)는 진행 중 요청 하나로 합친다.
 *   강제(force)는 TTL 캐시만 건너뛰며, 이미 진행 중인 같은 키의 요청에는 합류한다.
 *   로컬 변경은 `invalidate()`로 세대를 올려 진행 중 요청과 캐시를 모두 버리게 하므로 최신성은 유지된다.
 * - `invalidate()` 이전에 시작한 응답은 캐시를 되살리지 못하고 호출자에게도 최신 성공으로 전달되지 않는다.
 */
export function createMatchPoolStore<T>(opts: { ttlMs: number; now?: () => number }) {
  const now = opts.now ?? (() => Date.now());
  let epoch = 0;
  let cache: { key: string; data: T; at: number } | null = null;
  const inflight = new Map<string, Promise<unknown>>();

  return {
    epoch: () => epoch,

    /** 같은 키의 신선한 캐시 */
    cached(key: string): T | null {
      return cache && cache.key === key && now() - cache.at < opts.ttlMs ? cache.data : null;
    },

    /**
     * 풀 조회 — loader 가 null 을 돌려주면 실패로 보고 캐시하지 않는다.
     * 조회 중 무효화(세대 변경)가 있었다면 그 결과는 캐시도 호출자 전달도 하지 않고
     * 현재 세대로 한 번 다시 읽는다. 다시 읽는 동안에도 무효화되면 실패(null)로 돌려준다.
     */
    fetch(key: string, loader: () => Promise<T | null>, force = false): Promise<T | null> {
      if (!force) {
        const hit = this.cached(key);
        if (hit) return Promise.resolve(hit);
      }
      const id = `pool|${key}`;
      const running = inflight.get(id);
      if (running) return running as Promise<T | null>;
      const request: Promise<T | null> = (async () => {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const startEpoch = epoch;
          const data = await loader();
          if (startEpoch === epoch) {
            if (data !== null) cache = { key, data, at: now() };
            else if (cache?.key === key) cache = null; // 확인 실패 이후 새 화면에 과거 성공값을 시딩하지 않는다
            return data;
          }
          // 무효화 이전 결과 — 최신 성공으로 전달하지 않고 다시 읽는다
        }
        return null;
      })().finally(() => {
        if (inflight.get(id) === request) inflight.delete(id);
      });
      inflight.set(id, request);
      return request;
    },

    /**
     * 이름·키별 진행 중 작업 합치기(getMatchPoolCustomers 등).
     * fn 에는 "아직 같은 세대인가" 확인 함수를 넘긴다(일반 조회 fallback 중단용).
     * 무효화된 결과는 폐기하고 한 번 다시 실행하며, 그래도 무효화되면 stale 값을 돌려준다.
     */
    join<R>(name: string, key: string, fn: (isCurrent: () => boolean) => Promise<R>, stale: R): Promise<R> {
      const id = `${name}|${key}`;
      const running = inflight.get(id);
      if (running) return running as Promise<R>;
      const request: Promise<R> = (async () => {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const startEpoch = epoch;
          const result = await fn(() => startEpoch === epoch);
          if (startEpoch === epoch) return result;
        }
        return stale;
      })().finally(() => {
        if (inflight.get(id) === request) inflight.delete(id);
      });
      inflight.set(id, request);
      return request;
    },

    /** 캐시와 진행 중 조회를 모두 버린다 — 이전 세대의 응답은 이후 캐시에 쓰이지 않는다. */
    invalidate(): void {
      epoch += 1;
      cache = null;
      inflight.clear();
    },
  };
}
