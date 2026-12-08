import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  findDuplicateProperty,
  findPropertyBySameAddressRoom,
  findPropertyBySameUnit,
  groupTeamOnlyBySameUnit,
  structuredUnitOf,
  unitAddressKey,
} from "./duplicateEntity";
import { defaultUnitAddress } from "./propertyRoomNo";
import type { ListedProperty, PropertyUnitAddress } from "./types";

const ADDR = "서울 강남구 역삼동 123-4";

function unit(over: Partial<PropertyUnitAddress> = {}): PropertyUnitAddress {
  return { ...defaultUnitAddress(), ho: "101", ...over };
}

function listed(
  id: string,
  over: Record<string, unknown> = {}
): ListedProperty {
  return {
    id,
    address: ADDR,
    buildingName: "",
    roomNo: "",
    roomType: "원룸",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  } as unknown as ListedProperty;
}

describe("unitAddressKey", () => {
  it("건물명이 달라도 같은 단일 건물 호는 같은 키다", () => {
    const a = unitAddressKey(ADDR, unit({ buildingNameNone: false, buildingName: "가나빌라" }));
    const b = unitAddressKey(ADDR, unit({ buildingNameNone: true }));
    assert.ok(a);
    assert.equal(a, b);
  });

  it("공백·대소문자·접미사 차이는 같은 키다", () => {
    const a = unitAddressKey("서울  강남구 역삼동 123-4 ", unit({ dongMode: "dong", dong: "a" }));
    const b = unitAddressKey(ADDR, unit({ dongMode: "dong", dong: "A" }));
    assert.equal(a, b);
  });

  it("동·지상/지하·호가 다르면 다른 키다", () => {
    const base = unitAddressKey(ADDR, unit())!;
    assert.notEqual(unitAddressKey(ADDR, unit({ dongMode: "dong", dong: "101" })), base);
    assert.notEqual(
      unitAddressKey(ADDR, unit({ dongMode: "dong", dong: "A" })),
      unitAddressKey(ADDR, unit({ dongMode: "dong", dong: "B" }))
    );
    assert.notEqual(unitAddressKey(ADDR, unit({ floorKind: "basement" })), base);
    assert.notEqual(unitAddressKey(ADDR, unit({ ho: "102" })), base);
  });

  it("구조 데이터 없음·호 공란·동 불명확은 비교 제외(null)", () => {
    assert.equal(unitAddressKey(ADDR, undefined), null);
    assert.equal(unitAddressKey(ADDR, unit({ ho: "" })), null);
    assert.equal(unitAddressKey(ADDR, unit({ dongMode: "unset" })), null);
    assert.equal(unitAddressKey(ADDR, unit({ dongMode: "dong", dong: "" })), null);
    assert.equal(unitAddressKey("", unit()), null);
  });
});

describe("동일 호실 중복 검사", () => {
  it("거래 종류·금액·등록 계정이 달라도 같은 호실이면 후보다", () => {
    const existing = listed("p1", {
      unitAddress: unit(),
      dealType: "월세",
      deposit: 1000,
      createdBy: "u2",
    });
    const found = findPropertyBySameUnit(ADDR, unit({ buildingNameNone: false, buildingName: "다른이름" }), [existing]);
    assert.equal(found?.id, "p1");
  });

  it("자기 자신은 제외하고, 구조 데이터 없는 기존 행은 새 비교에서 제외한다", () => {
    const self = listed("p1", { unitAddress: unit() });
    const legacy = listed("p2", { roomNo: "101호" });
    assert.equal(findPropertyBySameUnit(ADDR, unit(), [self], "p1"), undefined);
    assert.equal(findPropertyBySameUnit(ADDR, unit(), [legacy]), undefined);
  });

  it("호 공란·동 불명확한 신규 입력은 후보를 만들지 않는다", () => {
    const existing = listed("p1", { unitAddress: unit() });
    assert.equal(findPropertyBySameUnit(ADDR, unit({ ho: "" }), [existing]), undefined);
    assert.equal(findPropertyBySameUnit(ADDR, unit({ dongMode: "unset" }), [existing]), undefined);
  });

  it("구조 데이터가 없으면 기존 문자열 비교를 그대로 쓴다", () => {
    const existing = listed("p1", { buildingName: "가나빌라", roomNo: "101호" });
    const draft = { address: ADDR, buildingName: "가나빌라", roomNo: "101호" };
    assert.equal(findDuplicateProperty(draft, [existing])?.id, "p1");
    assert.equal(
      findPropertyBySameAddressRoom(ADDR, "가나빌라 101호", [existing])?.id,
      "p1"
    );
  });

  it("토지·건물 전체는 구조 주소를 쓰지 않는다", () => {
    assert.equal(structuredUnitOf({ roomType: "토지", unitAddress: unit() }), undefined);
    assert.equal(structuredUnitOf({ roomType: "건물", unitAddress: unit() }), undefined);
    assert.ok(structuredUnitOf({ roomType: "원룸", unitAddress: unit() }));
  });
});

describe("groupTeamOnlyBySameUnit", () => {
  const team = (id: string, over: Record<string, unknown> = {}) =>
    listed(id, { workspaceShared: true, unitAddress: unit(), ...over });

  it("거래 조건이 달라도 같은 호실은 묶고 입력 순서를 보존한다", () => {
    const groups = groupTeamOnlyBySameUnit([
      team("a", { dealType: "월세" }),
      team("b", { dealType: "전세", buildingName: "다른" }),
      team("c", { unitAddress: unit({ ho: "202" }) }),
    ]);
    assert.deepEqual(groups.map((g) => g.items.map((i) => i.id)), [["a", "b"], ["c"]]);
  });

  it("협업 공유 ON(팀 공유 동시 ON 포함)·비공유·계약완료는 묶음 대상에서 빠진다", () => {
    const groups = groupTeamOnlyBySameUnit([
      team("a"),
      team("net", { networkShared: true }),
      listed("priv", { unitAddress: unit(), workspaceShared: false }),
      team("done", { contractCompleted: true }),
    ]);
    assert.deepEqual(groups.map((g) => g.items.map((i) => i.id)), [["a"]]);
  });

  it("다른 동·지상/지하·호 공란·기존 데이터는 묶이지 않고 개별로 남는다", () => {
    const groups = groupTeamOnlyBySameUnit([
      team("a"),
      team("dong", { unitAddress: unit({ dongMode: "dong", dong: "A" }) }),
      team("base", { unitAddress: unit({ floorKind: "basement" }) }),
      team("blank", { unitAddress: unit({ ho: "" }) }),
      team("legacy", { unitAddress: undefined }),
    ]);
    assert.equal(groups.length, 5);
    assert.ok(groups.every((g) => g.items.length === 1));
    assert.equal(groups.find((g) => g.items[0]?.id === "blank")?.key, null);
  });

  it("토지·건물은 구조 데이터가 남아 있어도 같은 호실 묶음·중복 후보에서 제외한다", () => {
    const groups = groupTeamOnlyBySameUnit([
      team("a"),
      team("land", { roomType: "토지" }),
      team("bld", { roomType: "건물" }),
    ]);
    assert.deepEqual(groups.map((g) => g.items.map((i) => i.id)), [["a"], ["land"], ["bld"]]);
    assert.equal(groups.find((g) => g.items[0]?.id === "land")?.key, null);
    assert.equal(
      findPropertyBySameUnit(ADDR, unit(), [listed("land", { roomType: "토지", unitAddress: unit() })]),
      undefined
    );
  });
});
