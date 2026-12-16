import assert from "node:assert/strict";
import {
  createListMatchCountCache,
  createListMatchDisplayCache,
  listMatchCountKey,
  listMatchDisplaySignature,
  type ListMatchDisplayRow,
} from "@/lib/listMatchCountCache";
import {
  emitMatchCountsDiscard,
  getMatchPoolAuthLossGen,
  getMatchPoolRevision,
  subscribeMatchCountsDiscard,
} from "@/lib/matchPoolFreshness";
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
    // T6: 희망 지역(구|동)과 매물 소재지가 일치해야 매칭된다
    preferredGus: ["강동구"],
    preferredDongs: ["강동구|성내동"],
    // T5: 적용 조건은 고객·매물 양쪽이 명시해야 매칭된다
    loanNeeded: "무",
    insuranceNeeded: "무",
    parkingType: "무",
    elevatorNeeded: "무",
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
    address: `서울 강동구 성내동 ${id}`,
    dealType: "전세",
    deposit: 10000,
    roomType: "원룸",
    loanAvailable: "유",
    insuranceType: "유",
    parkingType: "유",
    elevator: true,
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

describe("목록 매칭 숫자 안정화", () => {
  const scope = "u1:1";
  const base = {
    version: "v1", owned: true, completed: false, teamShared: false, networkShared: false,
    amount: {}, excluded: [] as string[], hidden: "",
  };
  const sig = listMatchDisplaySignature(base);
  const row = (id: string, count: number | undefined, extra: Partial<ListMatchDisplayRow> = {}): ListMatchDisplayRow =>
    ({ id, signature: sig, count, confirmed: count !== undefined, ...extra });
  const setup = (options?: Parameters<typeof createListMatchDisplayCache>[0]) => {
    const cache = createListMatchDisplayCache(options);
    cache.setScope(scope);
    return cache;
  };
  const save = (cache: ReturnType<typeof setup>, rows: ListMatchDisplayRow[], kind: "customer" | "property" = "customer") =>
    cache.commit(cache.getRevision(), kind, scope, rows);

  for (const kind of ["customer", "property"] as const) {
    it(`${kind}: 재진입·일시 실패에는 확정값, 새 확인값(0 포함)은 그 카드만 갱신`, () => {
      const cache = setup();
      save(cache, [row("a", 3), row("b", 5)], kind);
      const reentry = cache.resolve(kind, scope, [row("b", undefined), row("a", undefined), row("new", undefined)]);
      assert.deepEqual([reentry.get("a"), reentry.get("b"), reentry.get("new")], [3, 5, undefined]);
      save(cache, [row("a", 0), row("b", undefined)], kind);
      const next = cache.resolve(kind, scope, [row("a", undefined), row("b", undefined)]);
      assert.deepEqual([next.get("a"), next.get("b")], [0, 5]);
    });
  }

  it("미확인 계산값보다 확정값을 우선하고, 확정값이 없으면 비우며, 저장하지 않는다", () => {
    const cache = setup();
    save(cache, [row("a", 3)]);
    const provisional = row("a", 9, { confirmed: false });
    const other = row("b", 7, { confirmed: false });
    const shown = cache.resolve("customer", scope, [provisional, other]);
    assert.deepEqual([shown.get("a"), shown.get("b")], [3, undefined]);
    save(cache, [provisional, other]);
    assert.equal(cache.get("customer", scope, "a", sig), 3);
    assert.equal(cache.get("customer", scope, "b", sig), undefined);
    // 새로 확인한 값(0 포함)은 이전 확정값보다 우선한다
    assert.equal(cache.resolve("customer", scope, [row("a", 0)]).get("a"), 0);
  });

  it("공유 해제·확인된 401 신호는 세대·재조회 없이 숫자 폐기만 알린다", () => {
    const got: string[] = [];
    const off = subscribeMatchCountsDiscard((reason) => got.push(reason));
    const poolRevision = getMatchPoolRevision();
    const lossGen = getMatchPoolAuthLossGen();
    emitMatchCountsDiscard("access");
    assert.equal(getMatchPoolAuthLossGen(), lossGen);
    emitMatchCountsDiscard("auth");
    off();
    emitMatchCountsDiscard("auth");
    assert.deepEqual(got, ["access", "auth"]);
    assert.equal(getMatchPoolRevision(), poolRevision);
    assert.equal(getMatchPoolAuthLossGen(), lossGen + 2);
  });

  it("외부 조회의 인증 실패는 폐기 신호를 보내고, 폐기 뒤 늦은 응답은 되살아나지 않는다", async () => {
    let discarded = 0;
    const external = createListMatchCountCache({ onAuthFailure: () => { discarded += 1; } });
    external.setScope(scope);
    const items = [{ id: "a" }];
    const key = listMatchCountKey(items, new Map());
    let release: (() => void) | undefined;
    const pending = external.refresh("customer", scope, key, items, () =>
      new Promise((resolve) => { release = () => resolve({ ok: true, matches: { a: ["x"] } }); }));
    await Promise.resolve();
    await Promise.resolve();
    const revision = external.getSnapshot().revision;
    external.discard();
    assert.equal(external.getSnapshot().revision, revision); // 재요청을 만드는 세대 증가 없음
    release?.();
    await pending;
    assert.equal(external.ids(external.getSnapshot(), "customer", scope, key, "a"), undefined);
    await external.refresh("customer", scope, key, items, async () => ({ ok: false, reason: "auth" }));
    assert.equal(discarded, 1);
  });

  it("금액 네 경계·제외·권한·버전·숨김이 바뀌면 이전 숫자를 쓰지 않는다", () => {
    const changes = [
      { amount: { depositMin: 0 } }, { amount: { depositMax: 0 } },
      { amount: { rentMin: 0 } }, { amount: { rentMax: 0 } },
      { excluded: ["a::p1"] }, { owned: false }, { completed: true },
      { teamShared: true }, { networkShared: true }, { version: "v2" }, { hidden: "p1" },
    ];
    for (const change of changes) {
      const signature = listMatchDisplaySignature({ ...base, ...change });
      const cache = setup();
      save(cache, [row("a", 3)]);
      assert.equal(cache.get("customer", scope, "a", signature), undefined, JSON.stringify(change));
      save(cache, [row("a", undefined, { signature })]);
      assert.equal(cache.get("customer", scope, "a", sig), undefined);
    }
    const versions = new Map([["a", "v1"]]);
    const keys = [{}, { depositMin: 1 }, { depositMax: 1 }, { rentMin: 1 }, { rentMax: 1 }]
      .map((amount) => listMatchCountKey([{ id: "a", ...amount }], versions));
    assert.equal(new Set(keys).size, keys.length);
  });

  it("갱신 성공 시각 기준 5분 만료, 용량 초과는 오래된 항목부터 버린다", () => {
    let now = 1_000_000;
    const cache = setup({ now: () => now, capacity: 2 });
    save(cache, [row("a", 1, { confirmedAt: now - 100_000 }), row("b", 2)]);
    now += 200_000;
    assert.equal(cache.get("customer", scope, "a", sig), undefined);
    assert.equal(cache.get("customer", scope, "b", sig), 2);
    const before = cache.getRevision();
    cache.prune();
    assert.notEqual(cache.getRevision(), before);
    save(cache, [row("c", 3), row("d", 4), row("e", 5)]);
    assert.equal(cache.get("customer", scope, "c", sig), undefined);
    assert.equal(cache.get("customer", scope, "e", sig), 5);
  });

  it("폐기·계정 전환 뒤에는 이전 값과 늦은 저장이 되살아나지 않는다", () => {
    const cache = setup();
    save(cache, [row("a", 1)]);
    const stale = cache.getRevision();
    cache.clear();
    cache.commit(stale, "customer", scope, [row("a", 1)]);
    assert.equal(cache.get("customer", scope, "a", sig), undefined);
    save(cache, [row("a", 2)]);
    cache.setScope("u1:2");
    assert.equal(cache.get("customer", scope, "a", sig), undefined);
    assert.equal(cache.get("customer", "u1:2", "a", sig), undefined);
    save(cache, [row("a", 2)]);
    assert.equal(cache.get("customer", "u1:2", "a", sig), undefined);
  });

  it("배치 일부 실패는 해당 카드만 이전 숫자를 유지하고, 인증 실패는 모두 버린다", async () => {
    let now = 0;
    const cache = setup({ now: () => now });
    const external = createListMatchCountCache({ now: () => now, batchSize: 1, onAuthFailure: cache.clear });
    external.setScope(scope);
    const items = [{ id: "a" }, { id: "b" }];
    const key = listMatchCountKey(items, new Map());
    const rows = () => items.map(({ id }) => {
      const ids = external.ids(external.getSnapshot(), "customer", scope, key, id);
      return row(id, ids?.length, { confirmedAt: external.confirmedAt(external.getSnapshot(), "customer", id) });
    });
    await external.refresh("customer", scope, key, items, async (batch) =>
      ({ ok: true, matches: { [batch[0].id]: ["x"] } }));
    save(cache, rows());
    now = 11_000;
    await external.refresh("customer", scope, key, items, async (batch) =>
      batch[0].id === "a" ? { ok: false, reason: "error" } : { ok: true, matches: { b: [] } });
    save(cache, rows());
    const shown = cache.resolve("customer", scope, rows());
    assert.deepEqual([shown.get("a"), shown.get("b")], [1, 0]);
    now = 22_000;
    await external.refresh("customer", scope, key, items, async () => ({ ok: false, reason: "auth" }));
    const after = cache.resolve("customer", scope, rows());
    assert.deepEqual([after.get("a"), after.get("b")], [undefined, undefined]);
  });
});
