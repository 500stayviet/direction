import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  filterHiddenFromPool,
  isHiddenByState,
  type HideState,
} from "./teamShareHideGens.ts";
import { applyHidesToMatchPool } from "./serverAlertScan.ts";
import type { Customer, ListedProperty } from "./types.ts";

const ME = "me";
const hides = (over: Partial<HideState> = {}): HideState => ({
  customers: [],
  properties: [],
  schedules: [],
  customerGens: {},
  propertyGens: {},
  ...over,
});
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  createdBy: "mate",
  workspaceShared: true,
  workspaceShareGeneration: 1,
  ...over,
});

describe("filterHiddenFromPool", () => {
  it("숨긴 팀 공유 항목만 빼고 순서·원본을 보존한다", () => {
    const items = [row("a"), row("b"), row("c")];
    const out = filterHiddenFromPool(items, "customers", ME, hides({ customers: ["b"], customerGens: { b: 1 } }));
    assert.deepEqual(out.map((x) => x.id), ["a", "c"]);
    assert.equal(items.length, 3);
  });

  it("내 소유·팀 공유가 아닌 항목은 숨김 목록에 있어도 남긴다", () => {
    const items = [row("mine", { createdBy: ME }), row("solo", { workspaceShared: false })];
    const out = filterHiddenFromPool(items, "properties", ME, hides({ properties: ["mine", "solo"] }));
    assert.equal(out.length, 2);
  });

  it("소유자 판정은 user_id(ownerUserId) 기준 — 작성자가 달라도 내 소유면 남기고, 작성자가 나여도 남의 소유면 뺀다", () => {
    const h = hides({ customers: ["a", "b"], customerGens: { a: 1, b: 1 } });
    const items = [
      row("a", { createdBy: "mate", ownerUserId: ME }),
      row("b", { createdBy: ME, ownerUserId: "mate" }),
    ];
    assert.deepEqual(filterHiddenFromPool(items, "customers", ME, h).map((x) => x.id), ["a"]);
  });

  it("공유 세대가 숨긴 시점보다 크면(재공유) 다시 보인다 — 고객·매물 모두", () => {
    const c = [row("c1", { workspaceShareGeneration: 2 })];
    assert.equal(
      filterHiddenFromPool(c, "customers", ME, hides({ customers: ["c1"], customerGens: { c1: 1 } })).length,
      1
    );
    const p = [row("p1", { workspaceShareGeneration: 2 })];
    assert.equal(
      filterHiddenFromPool(p, "properties", ME, hides({ properties: ["p1"], propertyGens: { p1: 1 } })).length,
      1
    );
    // 같거나 낮으면 계속 숨김
    assert.equal(
      filterHiddenFromPool(p, "properties", ME, hides({ properties: ["p1"], propertyGens: { p1: 2 } })).length,
      0
    );
  });

  it("레거시(세대 없음)는 0 으로 보아 계속 숨기고, 숨긴 게 없으면 같은 배열을 돌려준다", () => {
    const legacy = [row("x", { workspaceShareGeneration: undefined })];
    assert.equal(filterHiddenFromPool(legacy, "properties", ME, hides({ properties: ["x"] })).length, 0);
    const items = [row("a")];
    assert.equal(filterHiddenFromPool(items, "customers", ME, hides()), items);
    assert.equal(filterHiddenFromPool(items, "customers", ME, hides({ customers: ["zzz"] })), items);
    assert.equal(filterHiddenFromPool(items, "customers", null, hides({ customers: ["a"] })), items);
  });

  it("일정 숨김은 세대와 무관하게 유지된다", () => {
    assert.equal(isHiddenByState(hides({ schedules: ["s"] }), "schedules", "s", 99), true);
  });
});

describe("applyHidesToMatchPool (서버 푸시 수신자별 숨김)", () => {
  it("수신자의 숨김만 적용하고 고객·매물을 같은 필터로 거른다", () => {
    const customers = [row("c1"), row("c2")] as unknown as Customer[];
    const properties = [row("p1"), row("p2")] as unknown as ListedProperty[];
    const out = applyHidesToMatchPool(
      customers,
      properties,
      ME,
      hides({ customers: ["c1"], properties: ["p2"], customerGens: { c1: 1 }, propertyGens: { p2: 1 } })
    );
    assert.deepEqual(out.customers.map((c) => c.id), ["c2"]);
    assert.deepEqual(out.properties.map((p) => p.id), ["p1"]);
    // 다른 수신자(숨김 없음)에게는 영향이 없다
    const other = applyHidesToMatchPool(customers, properties, "other", hides());
    assert.equal(other.customers.length, 2);
  });
});
