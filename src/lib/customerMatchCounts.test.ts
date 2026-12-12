import assert from "node:assert/strict";
import { createListMatchCountCache, listMatchCountKey } from "@/lib/listMatchCountCache";
import { describe, it } from "node:test";
import {
  combineMatchCount,
  externalCountRequestItem,
  externalCountRequestKey,
  externalValidMatchIds,
  internalValidMatchIds,
  isExternalCountTarget,
} from "@/lib/customerMatchCounts";
import { matchPairKey } from "@/lib/matchPools";
import { networkPairKey } from "@/lib/networkMatchClient";
import type { Customer, ListedProperty } from "@/lib/types";

const ME = "u1";

function customer(id: string, extra: Partial<Customer> = {}): Customer {
  return {
    id,
    name: `고객${id}`,
    phone: "01012345678",
    dealType: "전세",
    depositFrom: 10000,
    depositTo: 10000,
    depositSingle: true,
    roomType: "원룸",
    createdBy: ME,
    createdByName: "나",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...extra,
  };
}

function property(id: string, extra: Partial<ListedProperty> = {}): ListedProperty {
  return {
    id,
    address: `서울시 테스트로 ${id}`,
    dealType: "전세",
    deposit: 10000,
    roomType: "원룸",
    createdBy: ME,
    createdByName: "나",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...extra,
  };
}

describe("고객 목록 매칭 수 — 내부", () => {
  const c = customer("c1");
  const props = Array.from({ length: 12 }, (_, i) => property(`p${i}`));

  it("10개 표시 제한과 무관하게 유효 매칭 전체를 센다", () => {
    assert.equal(internalValidMatchIds(c, props, ME, null, new Set()).length, 12);
  });
  it("제외한 쌍은 빼고, 제외를 되돌리면(undo) 다시 센다", () => {
    const ex = new Set([matchPairKey("c1", "p0"), matchPairKey("c1", "p1")]);
    assert.equal(internalValidMatchIds(c, props, ME, null, ex).length, 10);
    assert.equal(internalValidMatchIds(c, props, ME, null, new Set()).length, 12);
  });
  it("같은 매물 ID 는 한 번만 센다", () => {
    const ids = internalValidMatchIds(c, [...props, property("p0")], ME, null, new Set());
    assert.equal(new Set(ids).size, ids.length);
  });
  it("저장 금액 범위가 상세와 같이 결과를 좁힌다", () => {
    const wide = [property("a", { deposit: 10000 }), property("b", { deposit: 50000 })];
    const all = internalValidMatchIds(c, wide, ME, null, new Set());
    const narrowed = internalValidMatchIds(c, wide, ME, { deposit: { min: 9000, max: 11000 } }, new Set());
    assert.ok(narrowed.length <= all.length);
    assert.ok(!narrowed.includes("b"));
  });
  it("삭제·완료된 매물(풀에서 빠진 항목)은 세지 않는다", () => {
    assert.equal(internalValidMatchIds(c, [], ME, null, new Set()).length, 0);
  });
});

describe("고객 목록 매칭 수 — 외부", () => {
  it("제외한 외부 공개 ID 는 빼고 중복은 한 번만 센다", () => {
    const ex = new Set([networkPairKey("customer", "c1", "nm_b")]);
    assert.deepEqual(externalValidMatchIds("c1", ["nm_a", "nm_b", "nm_a"], ex).sort(), ["nm_a"]);
  });
  it("외부 조회 대상은 본인 소유·진행 중 고객뿐", () => {
    assert.equal(isExternalCountTarget(customer("c1"), ME), true);
    assert.equal(isExternalCountTarget(customer("c1", { contractCompleted: true }), ME), false);
    assert.equal(isExternalCountTarget(customer("c1", { createdBy: "other" }), ME), false);
    assert.equal(isExternalCountTarget(customer("c1"), null), false);
  });
});

describe("고객 목록 매칭 수 — 합산·미확정", () => {
  it("내부 풀이 준비되지 않았으면(로딩·실패) 숫자를 만들지 않는다", () => {
    assert.equal(
      combineMatchCount({ internalReady: false, internalIds: [], externalApplicable: false, externalIds: undefined }),
      undefined
    );
  });
  it("외부 대상인데 외부 응답이 없으면(로딩·실패) 숫자를 만들지 않는다", () => {
    assert.equal(
      combineMatchCount({ internalReady: true, internalIds: ["a"], externalApplicable: true, externalIds: undefined }),
      undefined
    );
  });
  it("정상 0 은 0 으로 센다", () => {
    assert.equal(
      combineMatchCount({ internalReady: true, internalIds: [], externalApplicable: true, externalIds: [] }),
      0
    );
  });
  it("외부 비대상은 내부만 센다, 대상은 내부 + 외부", () => {
    assert.equal(
      combineMatchCount({ internalReady: true, internalIds: ["a", "b"], externalApplicable: false, externalIds: undefined }),
      2
    );
    assert.equal(
      combineMatchCount({ internalReady: true, internalIds: ["a", "b"], externalApplicable: true, externalIds: ["x"] }),
      3
    );
  });
});

describe("고객 목록 매칭 수 — 일괄 요청", () => {
  it("활성 금액 범위만 보내고, 같은 조건이면 같은 키", () => {
    assert.deepEqual(externalCountRequestItem("c1", null), { id: "c1" });
    assert.deepEqual(
      externalCountRequestItem("c1", { deposit: { min: 0, max: 5000 }, monthlyRent: { min: 30 } }),
      { id: "c1", depositMin: 0, depositMax: 5000, rentMin: 30 }
    );
    const a = [externalCountRequestItem("c2", null), externalCountRequestItem("c1", null)];
    const b = [externalCountRequestItem("c1", null), externalCountRequestItem("c2", null)];
    assert.equal(externalCountRequestKey("u1", a), externalCountRequestKey("u1", b));
    assert.notEqual(externalCountRequestKey("u1", a), externalCountRequestKey("u2", a));
  });
});


describe("목록 외부 매칭 세션 캐시", () => {
  const items = [{ id: "a" }, { id: "b" }];
  const key = listMatchCountKey(items, new Map([["a", "v1"], ["b", "v1"]]));
  const scope = "u1:1";
  const read = (cache: ReturnType<typeof createListMatchCountCache>, id: string, kind: "customer" | "property" = "customer", k = key, s = scope) =>
    cache.ids(cache.getSnapshot(), kind, s, k, id);
  const settle = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => { resolve = r; });
    return { promise, resolve };
  }
  type Result = { ok: true; matches: Record<string, string[]> } | { ok: false; reason: "auth" | "error" };

  it("재진입 즉시 확인값 재사용, 동시 요청 합류, 10초 이내 중복 조회 없음", async () => {
    let now = 1000, calls = 0;
    const cache = createListMatchCountCache({ now: () => now });
    cache.setScope(scope);
    const pending = deferred<Result>();
    const fetch = async () => { calls++; return pending.promise; };
    const first = cache.refresh("customer", scope, key, items, fetch);
    assert.equal(cache.refresh("customer", scope, key, items, fetch), first);
    await settle();
    assert.equal(read(cache, "a"), undefined);
    pending.resolve({ ok: true, matches: { a: ["x"], b: [] } });
    await first;
    assert.deepEqual(read(cache, "a"), ["x"]);
    assert.deepEqual(read(cache, "b"), []);
    await cache.refresh("customer", scope, key, items, fetch);
    assert.equal(calls, 1);
    now += 11_000;
    const next = deferred<Result>();
    const background = cache.refresh("customer", scope, key, items, async () => next.promise);
    await settle();
    assert.deepEqual(read(cache, "a"), ["x"]);
    next.resolve({ ok: true, matches: { a: ["y"], b: [] } });
    await background;
    assert.deepEqual(read(cache, "a"), ["y"]);
  });

  it("배치별 즉시 표시, 오류는 이전 값 제거·가짜 0 금지", async () => {
    let now = 0;
    const cache = createListMatchCountCache({ now: () => now, batchSize: 1 });
    cache.setScope(scope);
    const second = deferred<Result>();
    const refresh = cache.refresh("property", scope, key, items, async (batch) =>
      batch[0].id === "a" ? { ok: true, matches: { a: ["x"] } } : second.promise);
    await settle();
    assert.deepEqual(read(cache, "a", "property"), ["x"]);
    assert.equal(read(cache, "b", "property"), undefined);
    second.resolve({ ok: true, matches: { b: ["y"] } });
    await refresh;
    now += 11_000;
    await cache.refresh("property", scope, key, items, async (batch) =>
      batch[0].id === "a" ? { ok: false, reason: "error" } : { ok: true, matches: { b: [] } });
    assert.equal(read(cache, "a", "property"), undefined);
    assert.deepEqual(read(cache, "b", "property"), []);
    assert.equal(read(cache, "b"), undefined); // 고객·매물 격리
  });

  it("수정·삭제 이벤트와 계정 전환 후 늦게 완료된 요청은 복구되지 않는다", async () => {
    const cache = createListMatchCountCache();
    cache.setScope(scope);
    await cache.refresh("customer", scope, key, items, async () => ({ ok: true, matches: { a: ["x"] } }));
    const old = cache.getSnapshot();
    cache.invalidate();
    assert.equal(cache.ids(old, "customer", scope, key, "a"), undefined);
    const pending = deferred<Result>();
    const request = cache.refresh("customer", scope, key, items, async () => pending.promise);
    await settle();
    cache.invalidate();
    pending.resolve({ ok: true, matches: { a: ["deleted"] } });
    await request;
    assert.equal(read(cache, "a"), undefined);
    const accountPending = deferred<Result>();
    const accountRequest = cache.refresh("customer", scope, key, items, async () => accountPending.promise);
    await settle();
    cache.setScope("u2:2");
    accountPending.resolve({ ok: true, matches: { a: ["previous-account"] } });
    await accountRequest;
    assert.equal(read(cache, "a"), undefined);
    assert.equal(read(cache, "a", "customer", key, "u2:2"), undefined);
    await cache.refresh("customer", "u2:2", key, items, async () => ({ ok: true, matches: { a: ["current"] } }));
    assert.deepEqual(read(cache, "a", "customer", key, "u2:2"), ["current"]);
    cache.setScope(null);
    assert.equal(read(cache, "a", "customer", key, "u2:2"), undefined);
  });

  it("정렬은 동일 키, 항목 버전·금액 조건은 별도 키이며 오래된 응답이 덮지 않는다", async () => {
    const versions = new Map([["a", "v1"], ["b", "v1"]]);
    assert.equal(listMatchCountKey([...items].reverse(), versions), key);
    const changed = listMatchCountKey([{ id: "a", depositMin: 1000 }, items[1]], versions);
    assert.notEqual(changed, key);
    assert.notEqual(listMatchCountKey(items, new Map([["a", "v2"], ["b", "v1"]])), key);
    const cache = createListMatchCountCache();
    cache.setScope(scope);
    const pending = deferred<Result>();
    const old = cache.refresh("customer", scope, key, items, async () => pending.promise);
    await settle();
    await cache.refresh("customer", scope, changed, [{ id: "a", depositMin: 1000 }, items[1]], async () => ({ ok: true, matches: { a: ["new"] } }));
    pending.resolve({ ok: true, matches: { a: ["old"] } });
    await old;
    assert.equal(read(cache, "a"), undefined);
    assert.deepEqual(read(cache, "a", "customer", changed), ["new"]);
  });

  it("만료와 인증 실패는 확인값을 폐기한다", async () => {
    let now = 0;
    const cache = createListMatchCountCache({ now: () => now });
    cache.setScope(scope);
    const fetch = async () => ({ ok: true as const, matches: { a: ["x"] } });
    await cache.refresh("customer", scope, key, items, fetch);
    await cache.refresh("property", scope, key, items, fetch);
    now = 120_000;
    assert.equal(read(cache, "a"), undefined);
    cache.pruneExpired();
    assert.equal(cache.getSnapshot().customer?.entries.size, 0);
    await cache.refresh("customer", scope, key, items, fetch);
    await cache.refresh("property", scope, key, items, fetch);
    now += 11_000;
    await cache.refresh("customer", scope, key, items, async () => ({ ok: false, reason: "auth" }));
    assert.equal(read(cache, "a"), undefined);
    assert.equal(read(cache, "a", "property"), undefined);
  });
});
