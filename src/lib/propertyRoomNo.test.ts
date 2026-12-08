import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  composeRestAddress,
  composeUnitAddress,
  defaultUnitAddress,
  normalizeDongId,
  normalizeHoInput,
  parseUnitFromFree,
  validateUnitAddress,
  composePropertyRoomNo,
  formatPropertyPlaceLine,
  formatRoomNoHo,
  restAddressRoomNoHasDongOnly,
  restAddressRoomNoHasHo,
  splitPropertyRoomNo,
  splitRestAddress,
} from "./propertyRoomNo";

describe("propertyRoomNo", () => {
  it("동호수와 호수만 나누고 다시 붙인다", () => {
    assert.deepEqual(splitPropertyRoomNo("101동 102호"), {
      dong: "101",
      ho: "102",
    });
    assert.deepEqual(splitPropertyRoomNo("302호"), { dong: "", ho: "302" });
    assert.equal(composePropertyRoomNo("101", "102"), "101동 102호");
    assert.equal(composePropertyRoomNo("", "302"), "302호");
    assert.equal(formatRoomNoHo("1203"), "1203호");
    assert.equal(formatRoomNoHo("1203호"), "1203호");
    assert.equal(formatRoomNoHo("101동 102호"), "101동 102호");
    assert.equal(formatRoomNoHo("101동"), "101동");
    assert.equal(formatRoomNoHo("101-101"), "101동 101호");
    assert.equal(formatRoomNoHo("101/101"), "101동 101호");
    assert.equal(formatRoomNoHo("101 101호"), "101동 101호");
    assert.equal(formatRoomNoHo("101동 101"), "101동 101호");
    assert.equal(formatRoomNoHo("101동101호"), "101동 101호");
    assert.equal(formatRoomNoHo("101호"), "101호");
    assert.equal(restAddressRoomNoHasHo("101동 102호"), true);
    assert.equal(restAddressRoomNoHasHo("302호"), true);
    assert.equal(restAddressRoomNoHasHo("101동"), false);
    assert.equal(restAddressRoomNoHasDongOnly("101동"), true);
    assert.equal(restAddressRoomNoHasDongOnly("101동 102호"), false);
    assert.equal(formatRoomNoHo("힐스테이트 101-101"), "힐스테이트 101동 101호");
    assert.equal(formatRoomNoHo("힐스테이트 101"), "힐스테이트 101호");
    assert.equal(formatRoomNoHo("힐스테이트"), "힐스테이트");
    assert.deepEqual(splitRestAddress("힐스테이트 101동 102호"), {
      buildingName: "힐스테이트",
      roomNo: "101동 102호",
    });
    assert.deepEqual(splitRestAddress("힐스테이트이러고 105동101호"), {
      buildingName: "힐스테이트이러고",
      roomNo: "105동 101호",
    });
    assert.deepEqual(splitRestAddress("힐스테이트 105동101호"), {
      buildingName: "힐스테이트",
      roomNo: "105동 101호",
    });
    assert.deepEqual(splitRestAddress("힐스테이트 리버파크 101동 102호"), {
      buildingName: "힐스테이트 리버파크",
      roomNo: "101동 102호",
    });
    assert.deepEqual(splitRestAddress("힐스테이트"), {
      buildingName: "힐스테이트",
      roomNo: "",
    });
    assert.deepEqual(splitRestAddress("302호"), {
      buildingName: "",
      roomNo: "302호",
    });
    assert.equal(
      formatPropertyPlaceLine({
        buildingName: "힐스테이트",
        roomNo: "힐스테이트 101동 102호",
      }),
      "힐스테이트 101동 102호"
    );
    assert.equal(
      formatPropertyPlaceLine({
        buildingName: "힐스테이트",
        roomNo: "101동 102호",
      }),
      "힐스테이트 101동 102호"
    );
  });
});

describe("구조화 주소", () => {
  it("동 식별자는 숫자·영문 모두 허용하고 접미사를 정규화한다", () => {
    assert.equal(normalizeDongId("101동"), "101");
    assert.equal(normalizeDongId(" a 동 "), "A");
    assert.equal(normalizeDongId("101"), "101");
  });

  it("호 접미사를 정규화하고 숫자·영문을 허용한다", () => {
    assert.deepEqual(normalizeHoInput("101호", "above"), {
      ho: "101",
      floorKind: "above",
      conflict: false,
    });
    assert.equal(normalizeHoInput("a", "above").ho, "A");
    assert.equal(normalizeHoInput("", "above").ho, "");
  });

  it("B101호·지하101 은 지하 101 로 정규화하고 지하 표기를 중복 부착하지 않는다", () => {
    for (const raw of ["B101호", "b101", "지하101", "지하 101호"]) {
      const r = normalizeHoInput(raw, "above");
      assert.equal(r.ho, "101", raw);
      assert.equal(r.floorKind, "basement", raw);
      assert.equal(r.conflict, false, raw);
    }
    const unit = {
      ...defaultUnitAddress(),
      floorKind: "basement" as const,
      ho: "101",
    };
    assert.equal(composeUnitAddress(unit).roomNo, "지하 101호");
  });

  it("직접 고른 지상과 입력의 지하 표기가 충돌하면 알린다", () => {
    assert.equal(normalizeHoInput("B101", "above", true).conflict, true);
    assert.equal(normalizeHoInput("B101", "above", false).conflict, false);
    assert.equal(normalizeHoInput("B101", "basement", true).conflict, false);
  });

  it("표시용 건물명·호실 문자열과 기존 합성 호환", () => {
    const unit = {
      buildingNameNone: false,
      buildingName: "힐스테이트",
      dongMode: "dong" as const,
      dong: "101",
      floorKind: "above" as const,
      ho: "1202",
    };
    const c = composeUnitAddress(unit);
    assert.deepEqual(c, { buildingName: "힐스테이트", roomNo: "101동 1202호" });
    assert.equal(composeRestAddress(c.buildingName, c.roomNo), "힐스테이트 101동 1202호");
    assert.deepEqual(composeUnitAddress(defaultUnitAddress()), {
      buildingName: "",
      roomNo: "",
    });
    // 호가 없는 매물은 공란 허용
    assert.equal(composeUnitAddress({ ...unit, ho: "" }).roomNo, "101동");
  });

  it("건물명 없음 선택 시 입력해 둔 건물명은 표시에 쓰지 않는다", () => {
    const unit = {
      ...defaultUnitAddress(),
      buildingNameNone: true,
      buildingName: "남은값",
    };
    assert.equal(composeUnitAddress(unit).buildingName, "");
  });

  it("붙여넣은 자유 입력에서 동·호를 추출하고, 동이 없으면 확인이 필요하다", () => {
    const withDong = parseUnitFromFree("힐스테이트", "101동 1202호");
    assert.equal(withDong.dongMode, "dong");
    assert.equal(withDong.dong, "101");
    assert.equal(withDong.ho, "1202");
    assert.equal(withDong.buildingNameNone, false);

    const noDong = parseUnitFromFree("", "101호");
    assert.equal(noDong.dongMode, "unset");
    assert.equal(noDong.ho, "101");
    assert.equal(noDong.buildingNameNone, true);

    const basement = parseUnitFromFree("OO빌라", "B101호");
    assert.equal(basement.floorKind, "basement");
    assert.equal(basement.ho, "101");

    assert.equal(parseUnitFromFree("", "").dongMode, "single");
  });

  it("동 입력을 연 채 비었거나 동이 미확인이면 단일 건물로 저장하지 않는다", () => {
    const base = defaultUnitAddress();
    assert.equal(validateUnitAddress(undefined), null);
    assert.equal(validateUnitAddress(base), null);
    assert.ok(validateUnitAddress({ ...base, dongMode: "dong", dong: "" }));
    assert.ok(validateUnitAddress({ ...base, dongMode: "unset" }));
    assert.equal(
      validateUnitAddress({ ...base, dongMode: "dong", dong: "101" }),
      null
    );
  });

  it("지상/지하 충돌 상태는 저장 검증에서 막는다", () => {
    const unit = { ...defaultUnitAddress(), ho: "101", floorConflict: true };
    assert.ok(validateUnitAddress(unit));
    assert.equal(validateUnitAddress({ ...unit, floorConflict: false }), null);
    assert.ok(validateUnitAddress(undefined, { required: true }));
    assert.equal(validateUnitAddress(undefined), null);
  });
});
