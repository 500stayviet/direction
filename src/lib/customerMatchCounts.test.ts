import assert from "node:assert/strict";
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
