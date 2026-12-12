import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMatchPoolStore } from "@/lib/matchPoolCacheStore";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe("matchPoolCacheStore", () => {
  it("같은 계정의 캐시는 TTL 안에서 재사용하고 다른 계정 키는 쓰지 않는다", async () => {
    let t = 0;
    const store = createMatchPoolStore<string>({ ttlMs: 1000, now: () => t });
    let calls = 0;
    const load = (v: string) => async () => (calls += 1, v);
    assert.equal(await store.fetch("a:1", load("A")), "A");
    assert.equal(await store.fetch("a:1", load("A2")), "A"); // 캐시
    assert.equal(calls, 1);
    assert.equal(await store.fetch("b:1", load("B")), "B"); // 다른 계정은 새로 읽는다
    assert.equal(store.cached("a:1"), null); // 다른 키가 캐시를 대체
    t = 2000;
    assert.equal(store.cached("b:1"), null); // TTL 만료
  });

  it("같은 계정의 동시 조회는 하나로 합치고 force 도 진행 중 요청에 합류한다", async () => {
    const store = createMatchPoolStore<string>({ ttlMs: 1000 });
    const d = deferred<string | null>();
    let calls = 0;
    const loader = () => (calls += 1, d.promise);
    const p1 = store.fetch("a:1", loader);
    const p2 = store.fetch("a:1", loader, true);
    const p3 = store.fetch("a:1", loader, true);
    d.resolve("X");
    assert.deepEqual(await Promise.all([p1, p2, p3]), ["X", "X", "X"]);
    assert.equal(calls, 1);
    // force 는 TTL 캐시를 건너뛴다
    await store.fetch("a:1", async () => (calls += 1, "Y"), true);
    assert.equal(calls, 2);
    assert.equal(store.cached("a:1"), "Y");
  });

  it("다른 계정의 조회는 서로 합치지 않는다", async () => {
    const store = createMatchPoolStore<string>({ ttlMs: 1000 });
    const da = deferred<string | null>();
    const db = deferred<string | null>();
    const pa = store.fetch("a:1", () => da.promise);
    const pb = store.fetch("b:1", () => db.promise);
    db.resolve("B");
    da.resolve("A");
    assert.equal(await pa, "A");
    assert.equal(await pb, "B");
  });

  it("무효화 전에 시작한 응답은 캐시도 호출자 전달도 하지 않고 최신으로 다시 읽는다", async () => {
    const store = createMatchPoolStore<string>({ ttlMs: 1000 });
    const old = deferred<string | null>();
    let calls = 0;
    const loader = () => {
      calls += 1;
      return calls === 1 ? old.promise : Promise.resolve("NEW");
    };
    const p = store.fetch("a:1", loader);
    store.invalidate();
    old.resolve("OLD");
    assert.equal(await p, "NEW"); // OLD 는 전달되지 않는다
    assert.equal(calls, 2);
    assert.equal(store.cached("a:1"), "NEW");
  });

  it("다시 읽는 동안에도 무효화되면 실패(null)로 돌려주고 캐시하지 않는다", async () => {
    const store = createMatchPoolStore<string>({ ttlMs: 1000 });
    let calls = 0;
    const p = store.fetch("a:1", async () => {
      calls += 1;
      store.invalidate(); // 매번 무효화
      return `V${calls}`;
    });
    assert.equal(await p, null);
    assert.equal(store.cached("a:1"), null);
  });

  it("무효화 뒤 새 조회는 이전 요청에 합류하지 않는다", async () => {
    const store = createMatchPoolStore<string>({ ttlMs: 1000 });
    const old = deferred<string | null>();
    let calls = 0;
    // 첫 호출만 지연 응답, 이후 호출(재조회)은 최신 값을 돌려준다
    const p1 = store.fetch("a:1", () => (++calls === 1 ? old.promise : Promise.resolve("FRESH")));
    store.invalidate();
    const p2 = store.fetch("a:1", async () => "FRESH");
    assert.equal(await p2, "FRESH");
    old.resolve("OLD");
    assert.equal(await p1, "FRESH"); // 이전 요청의 OLD 는 전달되지 않는다
  });

  it("실패(null)는 캐시하지 않고 다음 조회가 다시 시도한다", async () => {
    const store = createMatchPoolStore<string>({ ttlMs: 1000 });
    assert.equal(await store.fetch("a:1", async () => null), null);
    assert.equal(store.cached("a:1"), null);
    assert.equal(await store.fetch("a:1", async () => "OK"), "OK");
  });

  it("강제 새 조회 실패 후 이전 성공 캐시는 재진입에 사용하지 않는다", async () => {
    const store = createMatchPoolStore<string>({ ttlMs: 1000 });
    await store.fetch("u1:1", async () => "OLD");
    assert.equal(await store.fetch("u1:1", async () => null, true), null);
    assert.equal(store.cached("u1:1"), null);
    assert.equal(await store.fetch("u1:1", async () => "NEW"), "NEW");
  });

  it("join 은 같은 이름·키의 진행 중 작업만 합친다", async () => {
    const store = createMatchPoolStore<string>({ ttlMs: 1000 });
    const d = deferred<number>();
    let calls = 0;
    const fn = () => (calls += 1, d.promise);
    const a = store.join("customers", "a:1", fn, -1);
    const b = store.join("customers", "a:1", fn, -1);
    const c = store.join("customers", "b:1", fn, -1);
    d.resolve(7);
    assert.deepEqual(await Promise.all([a, b, c]), [7, 7, 7]);
    assert.equal(calls, 2);
  });

  it("join 결과도 무효화되면 폐기하고 다시 실행하며 fallback 은 중단 신호를 받는다", async () => {
    const store = createMatchPoolStore<string>({ ttlMs: 1000 });
    const old = deferred<string>();
    const seen: boolean[] = [];
    let calls = 0;
    const p = store.join(
      "customers",
      "a:1",
      async (isCurrent) => {
        calls += 1;
        if (calls === 1) {
          const v = await old.promise;
          seen.push(isCurrent()); // 무효화된 세대 — fallback 을 시작하지 않아야 한다
          return v;
        }
        return "NEW";
      },
      "STALE"
    );
    store.invalidate();
    old.resolve("OLD");
    assert.equal(await p, "NEW");
    assert.deepEqual(seen, [false]);
    // 계속 무효화되면 stale 값
    const q = await store.join("properties", "a:1", async () => (store.invalidate(), "X"), "STALE");
    assert.equal(q, "STALE");
  });
});
