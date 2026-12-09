import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  ENTITY_ENTRY_TTL_MS,
  createCoalescedRunner,
  getEntityGen,
  isEntityGenCurrent,
  isEntityListComplete,
  clearEntityCache,
  ensureEntityCacheUser,
  invalidateEntityFresh,
  isEntityFresh,
  markEntityFetched,
  removeCustomerFromCache,
  setCustomersCache,
  upsertCustomerInCache,
} from "./entityCache.ts";
import type { Customer } from "./types.ts";

const store = new Map<string, string>();
Object.assign(globalThis, {
  window: {},
  sessionStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});

const c = (id: string) => ({ id }) as unknown as Customer;

describe("entityCache 진입 TTL", () => {
  beforeEach(() => {
    clearEntityCache();
  });

  it("캐시·사용자 컨텍스트가 없으면 fresh 아님", () => {
    assert.equal(isEntityFresh("customers", "u1"), false);
  });

  it("조회 성공 기록 뒤 TTL 안에서만 fresh, 만료 시 false", () => {
    ensureEntityCacheUser("u1");
    setCustomersCache([c("a")]);
    markEntityFetched("customers", 1000);
    assert.equal(isEntityFresh("customers", "u1", 1001), true);
    assert.equal(isEntityFresh("customers", "u2", 1001), false);
    assert.equal(isEntityFresh("customers", "u1", 1000 + ENTITY_ENTRY_TTL_MS), false);
    assert.equal(isEntityFresh("properties", "u1", 1001), false);
    invalidateEntityFresh();
    assert.equal(isEntityFresh("customers", "u1", 1001), false);
  });

  it("로컬 수정은 조회 시각을 갱신하지 않는다", () => {
    ensureEntityCacheUser("u1");
    setCustomersCache([c("a")]);
    upsertCustomerInCache(c("b"));
    removeCustomerFromCache("a");
    assert.equal(isEntityFresh("customers", "u1"), false);
    markEntityFetched("customers", Date.now());
    clearEntityCache();
    ensureEntityCacheUser("u1");
    setCustomersCache([c("a")]);
    assert.equal(isEntityFresh("customers", "u1"), false);
  });

  it("invalidate/clear 후에는 fresh 아님, TTL 상수는 15초", () => {
    invalidateEntityFresh();
    clearEntityCache();
    assert.equal(ENTITY_ENTRY_TTL_MS, 15_000);
    assert.equal(isEntityFresh("customers", "u1"), false);
  });
});

describe("조회 세대", () => {
  beforeEach(() => {
    clearEntityCache();
  });

  it("저장·삭제는 해당 버킷 세대를 올려 늦은 응답을 무효화한다", () => {
    ensureEntityCacheUser("u1");
    const g = getEntityGen("customers");
    const gp = getEntityGen("properties");
    upsertCustomerInCache(c("a"));
    assert.equal(isEntityGenCurrent("customers", g), false);
    assert.equal(isEntityGenCurrent("properties", gp), true);
    const g2 = getEntityGen("customers");
    removeCustomerFromCache("a");
    assert.equal(isEntityGenCurrent("customers", g2), false);
  });

  it("계정 정리는 모든 버킷 세대를 올린다", () => {
    const gs = ["customers", "properties", "schedules"].map((b) =>
      getEntityGen(b as "customers")
    );
    clearEntityCache();
    ["customers", "properties", "schedules"].forEach((b, i) =>
      assert.equal(isEntityGenCurrent(b as "customers", gs[i]), false)
    );
  });

  it("조회 성공 기록 자체는 세대를 올리지 않는다", () => {
    ensureEntityCacheUser("u1");
    const g = getEntityGen("customers");
    setCustomersCache([]);
    markEntityFetched("customers");
    assert.equal(isEntityGenCurrent("customers", g), true);
  });
});

describe("createCoalescedRunner", () => {
  it("동시 호출은 한 번만 실행하고 같은 Promise에 합류", async () => {
    let calls = 0;
    let release: () => void = () => undefined;
    const run = createCoalescedRunner(
      () =>
        new Promise<void>((r) => {
          calls += 1;
          release = r;
        }),
      1500,
      () => 0
    );
    const a = run();
    const b = run();
    const d = run();
    assert.equal(a, b);
    assert.equal(calls, 1);
    release();
    await Promise.all([a, b, d]);
    assert.equal(calls, 1);
  });

  it("직후 윈도 안에서는 생략하고 윈도가 지나면 다시 실행", async () => {
    let calls = 0;
    let t = 0;
    const run = createCoalescedRunner(async () => void (calls += 1), 1500, () => t);
    await run();
    t = 100;
    await run();
    assert.equal(calls, 1);
    t = 2000;
    await run();
    assert.equal(calls, 2);
  });

  it("실패해도 다음 실행을 막지 않는다", async () => {
    let calls = 0;
    let t = 0;
    const run = createCoalescedRunner(
      async () => {
        calls += 1;
        throw new Error("x");
      },
      10,
      () => t
    );
    await run();
    t = 100;
    await run();
    assert.equal(calls, 2);
  });
});

describe("createCoalescedRunner 키·후속 조회", () => {
  it("실패(false) 직후에는 생략하지 않고 바로 재시도", async () => {
    let calls = 0;
    const run = createCoalescedRunner(async () => (calls += 1, false), 1500, () => 0);
    await run();
    await run();
    assert.equal(calls, 2);
  });

  it("성공 직후라도 키(세대)가 바뀌면 생략하지 않는다", async () => {
    let calls = 0;
    let key = "u1:0";
    const run = createCoalescedRunner(async () => void (calls += 1), 1500, () => 0, () => key);
    await run();
    await run();
    assert.equal(calls, 1);
    key = "u1:1";
    await run();
    assert.equal(calls, 2);
  });

  it("진행 중 키가 바뀌면 합류하지 않고 끝난 뒤 최신 키로 후속 1회 실행", async () => {
    let calls = 0;
    const keysSeen: string[] = [];
    let key = "u1:0";
    const releases: Array<() => void> = [];
    const run = createCoalescedRunner(
      () =>
        new Promise<void>((r) => {
          calls += 1;
          keysSeen.push(key);
          releases.push(r);
        }),
      1500,
      () => 0,
      () => key
    );
    const first = run();
    key = "u1:1"; // 갱신 중 변경
    const second = run();
    const third = run(); // 후속은 하나로 합쳐짐
    assert.equal(second, third);
    assert.notEqual(first, second);
    assert.equal(calls, 1);
    releases[0]();
    await first;
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(calls, 2);
    assert.deepEqual(keysSeen, ["u1:0", "u1:1"]);
    releases[1]();
    await second;
  });

  it("계정이 다르면 합류하지 않는다", async () => {
    let calls = 0;
    let key = "a:0";
    const rel: Array<() => void> = [];
    const run = createCoalescedRunner(
      () => new Promise<void>((r) => { calls += 1; rel.push(r); }),
      1500, () => 0, () => key
    );
    const a = run();
    key = "b:0";
    const b = run();
    assert.notEqual(a, b);
    rel[0]();
    await a;
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(calls, 2);
    rel[1]();
    await b;
  });
});

describe("부분 캐시", () => {
  beforeEach(() => {
    clearEntityCache();
  });

  it("빈 버킷의 로컬 upsert 는 완전한 목록도, fresh 도 아니다", () => {
    ensureEntityCacheUser("u1");
    upsertCustomerInCache(c("a"));
    assert.equal(isEntityListComplete("customers"), false);
    markEntityFetched("customers"); // 서버 전체 조회 성공
    assert.equal(isEntityListComplete("customers"), true);
    assert.equal(isEntityFresh("customers", "u1"), true);
  });

  it("전체 조회 성공 뒤 로컬 수정은 완전한 목록 상태를 유지", () => {
    ensureEntityCacheUser("u1");
    markEntityFetched("customers");
    setCustomersCache([c("a")]);
    upsertCustomerInCache(c("b"));
    assert.equal(isEntityListComplete("customers"), true);
  });

  it("부분 목록은 sessionStorage 에 저장하지 않는다", () => {
    store.clear();
    ensureEntityCacheUser("u1");
    upsertCustomerInCache(c("a"));
    const raw = store.get("realty_entity_cache_v1:u1");
    assert.ok(!raw || JSON.parse(raw).customers == null);
  });
});

describe("최초 목록과 부분 갱신 경합", () => {
  beforeEach(() => {
    clearEntityCache();
  });

  it("최초 조회 중 Realtime/로컬 upsert 가 와도 재시도 판정(미완전)이 유지되고, 성공하면 정상 빈 목록도 완전으로 인정", () => {
    ensureEntityCacheUser("u1");
    upsertCustomerInCache(c("a")); // 부분 캐시
    assert.equal(isEntityListComplete("customers"), false); // 재시도 대상
    markEntityFetched("customers"); // 재시도 성공(서버 전체 조회)
    setCustomersCache([]); // 정상 빈 결과
    assert.equal(isEntityListComplete("customers"), true);
    assert.equal(isEntityFresh("customers", "u1"), true);
  });

  it("계정 정리 뒤에는 이전 완전 상태가 남지 않는다", () => {
    ensureEntityCacheUser("u1");
    markEntityFetched("customers");
    setCustomersCache([c("a")]);
    clearEntityCache();
    assert.equal(isEntityListComplete("customers"), false);
  });
});
