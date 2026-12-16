import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildMatchAlertSideMaps,
  computeMatchPairKeys,
  pickOwnMatchAlertSide,
  pickSiteMatchAlertSide,
  splitCustomersForMatching,
  splitPropertiesForMatching,
} from "./matchPools.ts";
import type { Customer, ListedProperty } from "./types.ts";

function customer(
  id: string,
  createdBy: string,
  createdAt: string,
  extra: Partial<Customer> = {}
): Customer {
  return {
    id,
    name: `고객${id}`,
    phone: "01012345678",
    dealType: "전세",
    depositFrom: 10000,
    depositTo: 10000,
    depositSingle: true,
    roomType: "원룸",
    preferredGus: ["강동구"],
    preferredDongs: ["강동구|성내동"],
    loanNeeded: "무",
    insuranceNeeded: "무",
    parkingType: "무",
    elevatorNeeded: "무",
    createdBy,
    createdByName: "테스트",
    createdAt,
    updatedAt: createdAt,
    workspaceShared: extra.workspaceShared,
    ...extra,
  };
}

function property(
  id: string,
  createdBy: string,
  createdAt: string,
  extra: Partial<ListedProperty> = {}
): ListedProperty {
  return {
    id,
    address: "서울 강동구 성내동 123-4",
    dealType: "전세",
    deposit: 10000,
    roomType: "원룸",
    loanAvailable: "유",
    insuranceType: "유",
    parkingType: "유",
    elevator: true,
    createdBy,
    createdByName: "테스트",
    createdAt,
    updatedAt: createdAt,
    workspaceShared: extra.workspaceShared,
    ...extra,
  };
}

describe("matchPools", () => {
  it("팀원 비공유 항목은 어느 풀에도 넣지 않는다", () => {
    const userId = "u1";
    const customers = [
      customer("c-own", userId, "2026-01-01T00:00:00.000Z"),
      customer("c-site", "u2", "2026-01-02T00:00:00.000Z", {
        workspaceShared: false,
      }),
      customer("c-team", "u2", "2026-01-03T00:00:00.000Z", {
        workspaceShared: true,
      }),
    ];
    const split = splitCustomersForMatching(customers, userId);
    assert.deepEqual(
      split.ownPool.map((c) => c.id),
      ["c-own", "c-team"]
    );
    assert.deepEqual(split.sitePool, []);
  });

  it("① own 매칭은 나중 등록 쪽에만 알람", () => {
    assert.equal(
      pickOwnMatchAlertSide({
        customer: customer("c1", "u1", "2026-01-02T00:00:00.000Z"),
        property: property("p1", "u1", "2026-01-01T00:00:00.000Z"),
      }),
      "customer"
    );
    assert.equal(
      pickOwnMatchAlertSide({
        customer: customer("c1", "u1", "2026-01-01T00:00:00.000Z"),
        property: property("p1", "u1", "2026-01-02T00:00:00.000Z"),
      }),
      "property"
    );
  });

  it("② site 매칭은 현재 사용자 소유 쪽에만 알람", () => {
    assert.equal(
      pickSiteMatchAlertSide({
        userId: "u1",
        customer: customer("c1", "u1", "2026-01-01T00:00:00.000Z"),
        property: property("p1", "u2", "2026-01-02T00:00:00.000Z"),
      }),
      "customer"
    );
    assert.equal(
      pickSiteMatchAlertSide({
        userId: "u1",
        customer: customer("c1", "u2", "2026-01-01T00:00:00.000Z"),
        property: property("p1", "u1", "2026-01-02T00:00:00.000Z"),
      }),
      "property"
    );
    assert.equal(
      pickSiteMatchAlertSide({
        userId: "u1",
        customer: customer("c1", "u2", "2026-01-01T00:00:00.000Z"),
        property: property("p1", "u3", "2026-01-02T00:00:00.000Z"),
      }),
      null
    );
  });

  it("own×own과 site cross 매칭 키를 분리", () => {
    const userId = "u1";
    const customers = [
      customer("c-own", userId, "2026-01-01T00:00:00.000Z"),
      customer("c-site", "u2", "2026-01-02T00:00:00.000Z"),
    ];
    const properties = [
      property("p-own", userId, "2026-01-01T00:00:00.000Z"),
      property("p-site", "u2", "2026-01-02T00:00:00.000Z"),
    ];
    const { ownKeys, siteKeys } = computeMatchPairKeys({
      customers,
      properties,
      userId,
    });
    assert.ok(ownKeys.includes("c-own::p-own"));
    // 타인 비공유 건은 후보로 쓰지 않는다
    assert.deepEqual(siteKeys, []);
    assert.equal(ownKeys.includes("c-site::p-site"), false);

    const sideMaps = buildMatchAlertSideMaps({
      userId,
      ownKeys,
      siteKeys,
      customersById: new Map(customers.map((c) => [c.id, c])),
      propertiesById: new Map(properties.map((p) => [p.id, p])),
    });
    assert.equal(sideMaps.ownSides.get("c-own::p-own"), "customer");
    assert.equal(sideMaps.siteSides.size, 0);
  });

  it("U2: 본인 소유 양쪽 쌍만 ownMutual로 분류하고 팀원 포함 쌍은 제외한다", () => {
    const userId = "u1";
    const customers = [
      customer("c-mine", userId, "2026-01-01T00:00:00.000Z"),
      customer("c-same", userId, "2026-01-03T00:00:00.000Z"),
    ];
    const properties = [
      property("p-mine", userId, "2026-01-02T00:00:00.000Z"),
      property("p-team", "u2", "2026-01-02T00:00:00.000Z", { workspaceShared: true }),
    ];
    const { ownKeys, siteKeys } = computeMatchPairKeys({ customers, properties, userId });
    const maps = buildMatchAlertSideMaps({
      userId,
      ownKeys,
      siteKeys,
      customersById: new Map(customers.map((c) => [c.id, c])),
      propertiesById: new Map(properties.map((p) => [p.id, p])),
    });
    assert.ok(maps.ownMutual.has("c-mine::p-mine"));
    assert.ok(maps.ownMutual.has("c-same::p-mine"));
    assert.equal(maps.ownMutual.has("c-mine::p-team"), false);
    assert.ok(ownKeys.includes("c-mine::p-team"));
    // 알림 발송용 단방향 원본은 유지
    assert.equal(maps.ownSides.get("c-mine::p-mine"), "property");
    assert.equal(maps.ownSides.get("c-same::p-mine"), "customer");
    // 동시각은 고객 쪽 원본 유지
    const sameAt = [customer("c-t", userId, "2026-01-01T00:00:00.000Z")];
    const sameProps = [property("p-t", userId, "2026-01-01T00:00:00.000Z")];
    const k = computeMatchPairKeys({ customers: sameAt, properties: sameProps, userId });
    const m2 = buildMatchAlertSideMaps({
      userId,
      ownKeys: k.ownKeys,
      siteKeys: k.siteKeys,
      customersById: new Map(sameAt.map((c) => [c.id, c])),
      propertiesById: new Map(sameProps.map((p) => [p.id, p])),
    });
    assert.ok(m2.ownMutual.has("c-t::p-t"));
    assert.equal(m2.ownSides.get("c-t::p-t"), "customer");
  });

  it("U2: 소유자 누락·타인 ownerUserId는 ownMutual에서 제외하고 ownerUserId 우선으로 판정한다", () => {
    const userId = "u1";
    const base = { customer: customer("c", userId, "2026-01-01T00:00:00.000Z"), property: property("p", userId, "2026-01-02T00:00:00.000Z") };
    const classify = (c: Customer, p: ListedProperty) => {
      const key = `${c.id}::${p.id}`;
      return buildMatchAlertSideMaps({
        userId,
        ownKeys: [key],
        siteKeys: [],
        customersById: new Map([[c.id, c]]),
        propertiesById: new Map([[p.id, p]]),
      }).ownMutual.has(key);
    };
    assert.equal(classify(base.customer, base.property), true);
    assert.equal(classify({ ...base.customer, createdBy: undefined }, base.property), false, "고객 소유자 누락");
    assert.equal(classify(base.customer, { ...base.property, createdBy: undefined }), false, "매물 소유자 누락");
    assert.equal(classify({ ...base.customer, ownerUserId: "u2" }, base.property), false, "타인 ownerUserId");
    assert.equal(classify(base.customer, { ...base.property, createdBy: "u2", ownerUserId: userId }), true, "ownerUserId 우선");
  });

  it("7-4 보완: 공유 철회·계약완료 항목은 알림 후보 쌍에서 빠진다", () => {
    const me = customer("c1", "u1", "2026-01-01T00:00:00.000Z");
    const shared = property("p1", "u2", "2026-01-02T00:00:00.000Z", { workspaceShared: true });
    const before = computeMatchPairKeys({ customers: [me], properties: [shared], userId: "u1" });
    assert.equal(before.ownKeys.length, 1);
    // 철회 후 서버 풀에서 빠진 상태
    const afterRevoke = computeMatchPairKeys({ customers: [me], properties: [], userId: "u1" });
    assert.deepEqual(afterRevoke, { ownKeys: [], siteKeys: [] });
    // 계약완료는 풀에 남아 있어도 쌍을 만들지 않는다
    const done = computeMatchPairKeys({
      customers: [me],
      properties: [{ ...shared, contractCompleted: true }],
      userId: "u1",
    });
    assert.deepEqual(done, { ownKeys: [], siteKeys: [] });
  });

  it("7-4 최종 보완: 철회된(비공유) 타인 객체가 남아 있어도 후보에서 제외", () => {
    const me = customer("c1", "u1", "2026-01-01T00:00:00.000Z");
    const revoked = property("p1", "u2", "2026-01-02T00:00:00.000Z", { workspaceShared: false });
    const keys = computeMatchPairKeys({ customers: [me], properties: [revoked], userId: "u1" });
    assert.deepEqual(keys, { ownKeys: [], siteKeys: [] });
    const meProp = property("p2", "u1", "2026-01-02T00:00:00.000Z");
    const revokedCust = customer("c2", "u2", "2026-01-01T00:00:00.000Z", { workspaceShared: false });
    assert.deepEqual(
      computeMatchPairKeys({ customers: [revokedCust], properties: [meProp], userId: "u1" }),
      { ownKeys: [], siteKeys: [] }
    );
  });
});
