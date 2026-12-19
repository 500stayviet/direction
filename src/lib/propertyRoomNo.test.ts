import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  composeRestAddress,
  composeUnitAddress,
  defaultUnitAddress,
  unitAddressHasContent,
  normalizeDongId,
  normalizeHoInput,
  parseUnitFromFree,
  validateUnitAddress,
  composePropertyRoomNo,
  formatPropertyPlaceLine,
  propertyListBaseAddress,
  propertyListPlaceLine,
  formatRoomNoHo,
  restAddressRoomNoHasDongOnly,
  restAddressRoomNoHasHo,
  splitPropertyRoomNo,
  splitRestAddress,
  propertyAddressView,
} from "./propertyRoomNo";

describe("propertyAddressView 중복 제거", () => {
  it("roomNo에 건물명이 이미 있으면 건물명을 한 번만 표시한다", () => {
    const v = propertyAddressView({ address: "천호동 301-7", buildingName: "검수빌", roomNo: "검수빌 301호" });
    assert.equal(v.base, "천호동 301-7");
    assert.equal(v.detail, "검수빌 301호");
    assert.equal(v.display, "천호동 301-7 검수빌 301호");
  });
  it("통합 주소 + 분리 필드의 건물명·지하·호실을 한 번씩만 표시하고 지번은 유지한다", () => {
    const v = propertyAddressView({
      address: "서울 강동구 천호동 301-7 검수빌 지하 301호",
      buildingName: "검수빌",
      roomNo: "지하 301호",
    });
    assert.equal(v.base, "서울 강동구 천호동 301-7");
    assert.equal(v.detail, "검수빌 지하 301호");
    assert.equal(v.display, "서울 강동구 천호동 301-7 검수빌 지하 301호");
  });
  it("301과 301호는 같은 호실, 1301호·301동은 별개", () => {
    assert.equal(propertyAddressView({ address: "천호동 301-7", roomNo: "301" }).detail, "301호");
    assert.equal(
      propertyAddressView({ address: "천호동 301-7 검수빌 301호", buildingName: "검수빌", roomNo: "301" }).detail,
      "검수빌 301호"
    );
    // 분리된 호실이 있으면 통합 주소의 1301호보다 분리된 301호가 우선한다
    assert.equal(
      propertyAddressView({ address: "천호동 301-7 검수빌 1301호", roomNo: "301호" }).detail,
      "검수빌 301호"
    );
    // 1301호 단독은 301호로 합쳐지지 않고 그대로 보존된다
    assert.equal(propertyAddressView({ address: "천호동 301-7 검수빌 1301호" }).detail, "검수빌 1301호");
    assert.equal(propertyAddressView({ address: "천호동 301-7", roomNo: "1301호" }).detail, "1301호");
  });
  it("구조화 주소가 명시한 건물명·동·호는 구버전 값보다 우선하고 누락 항목만 채운다", () => {
    const unit = { ...defaultUnitAddress(), buildingName: "긴 이름 빌딩", dong: "A", ho: "301", floorKind: "basement" as const };
    const v = propertyAddressView({ address: "서울 강동구 암사동 101-54", buildingName: "기존", roomNo: "999", unitAddress: unit });
    assert.equal(v.detail, "긴 이름 빌딩 A동 지하 301호");
    assert.equal(v.base, "서울 강동구 암사동 101-54");
    // 건물명 없음 선택은 구버전 건물명으로 채우지 않는다
    const none = { ...defaultUnitAddress(), buildingNameNone: true, dong: "A", ho: "301" };
    assert.equal(propertyAddressView({ address: "암사동 101-54", buildingName: "기존", unitAddress: none }).detail, "A동 301호");
    // 누락된 호만 구버전 값으로 채운다
    const noHo = { ...defaultUnitAddress(), buildingName: "행복", dong: "A" };
    assert.equal(propertyAddressView({ address: "암사동 101-54", roomNo: "202호", unitAddress: noHo }).detail, "행복 A동 202호");
  });
  it("구버전 B101호는 지하 101호로 읽는다", () => {
    assert.equal(propertyAddressView({ address: "암사동 101-54", buildingName: "행복", roomNo: "B101" }).detail, "행복 지하 101호");
    assert.equal(propertyAddressView({ address: "암사동 101-54", buildingName: "행복", roomNo: "B101호" }).detail, "행복 지하 101호");
    assert.equal(propertyAddressView({ address: "암사동 101-54", buildingName: "행복", roomNo: "지하 101호" }).detail, "행복 지하 101호");
    assert.equal(propertyAddressView({ address: "암사동 101-54", buildingName: "행복", roomNo: "101호" }).detail, "행복 101호");
  });
  it("107동 715호와 긴 건물명도 한 번만 표시한다", () => {
    const v = propertyAddressView({ address: "천호동 301-7", buildingName: "천호역 롯데캐슬 프리미어", roomNo: "107동 715호" });
    assert.equal(v.detail, "천호역 롯데캐슬 프리미어 107동 715호");
    const w = propertyAddressView({ address: "천호동 301-7 107동 715호", roomNo: "715호" });
    assert.equal(w.detail, "107동 715호");
  });
  it("지도용 base에는 건물명·동·호가 들어가지 않는다", () => {
    const v = propertyAddressView({ address: "천호동 301-7 검수빌 지하 301호", buildingName: "검수빌", roomNo: "지하 301호" });
    assert.equal(v.base, "천호동 301-7");
    assert.ok(!/검수빌|지하|301호/.test(v.base));
  });
});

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
    // 신규 기본값은 동 입력 상태 — 동을 넣거나 `동 없음`을 직접 선택해야 한다
    assert.ok(validateUnitAddress(base));
    assert.equal(validateUnitAddress({ ...base, dongMode: "single" }), null);
    assert.ok(validateUnitAddress({ ...base, dongMode: "dong", dong: "" }));
    assert.ok(validateUnitAddress({ ...base, dongMode: "unset" }));
    assert.equal(
      validateUnitAddress({ ...base, dongMode: "dong", dong: "101" }),
      null
    );
  });

  it("지상/지하 충돌 상태는 저장 검증에서 막는다", () => {
    const unit = { ...defaultUnitAddress(), dongMode: "single" as const, ho: "101", floorConflict: true };
    assert.ok(validateUnitAddress(unit));
    assert.equal(validateUnitAddress({ ...unit, floorConflict: false }), null);
    assert.ok(validateUnitAddress(undefined, { required: true }));
    assert.equal(validateUnitAddress(undefined), null);
  });
});

describe("신규 주소 기본값(8-16)", () => {
  it("건물명 없음 OFF·동 없음 OFF(동 입력)·호 지상, 호는 빈 값", () => {
    const d = defaultUnitAddress();
    assert.equal(d.buildingNameNone, false);
    assert.equal(d.dongMode, "dong");
    assert.equal(d.floorKind, "above");
    assert.equal(d.ho, "");
    assert.equal(d.dong, "");
    assert.deepEqual(composeUnitAddress(d), { buildingName: "", roomNo: "" });
  });

  it("건물명·호는 선택 입력 — 동 없음만 고르면 저장 가능", () => {
    const d = { ...defaultUnitAddress(), dongMode: "single" as const };
    assert.equal(validateUnitAddress(d), null);
    assert.equal(validateUnitAddress({ ...defaultUnitAddress(), dong: "101" }), null);
  });

  it("빈 기본 구조는 입력값으로 오인하지 않고, 실제 값·미확인·지하·충돌은 값으로 본다", () => {
    assert.equal(unitAddressHasContent(undefined), false);
    assert.equal(unitAddressHasContent(defaultUnitAddress()), false);
    assert.equal(unitAddressHasContent({ ...defaultUnitAddress(), buildingNameNone: true, dongMode: "single" }), false); // 토글만
    assert.equal(unitAddressHasContent({ ...defaultUnitAddress(), ho: "101" }), true);
    assert.equal(unitAddressHasContent({ ...defaultUnitAddress(), buildingName: "힐스" }), true);
    assert.equal(unitAddressHasContent({ ...defaultUnitAddress(), dong: "A" }), true);
    assert.equal(unitAddressHasContent({ ...defaultUnitAddress(), dongMode: "unset" }), true);
    assert.equal(unitAddressHasContent({ ...defaultUnitAddress(), floorKind: "basement" }), true);
    assert.equal(unitAddressHasContent({ ...defaultUnitAddress(), floorConflict: true }), true);
  });

  it("기존·인테이크 자유 입력 파싱은 이전 동작 유지(호실 없으면 단일 건물, 동 모르면 unset)", () => {
    const none = parseUnitFromFree("", "");
    assert.equal(none.dongMode, "single");
    assert.equal(none.buildingNameNone, true);
    assert.equal(parseUnitFromFree("힐스", "").buildingNameNone, false);
    assert.equal(parseUnitFromFree("힐스", "1202호").dongMode, "unset");
    const withDong = parseUnitFromFree("힐스", "101동 1202호");
    assert.equal(withDong.dongMode, "dong");
    assert.equal(withDong.dong, "101");
    assert.equal(withDong.ho, "1202");
  });

  it("동·호는 문자열로 유지되고 문자 동·호·지하 표기를 정규화한다", () => {
    assert.equal(normalizeDongId("a동"), "A");
    assert.equal(normalizeHoInput("B101호", "above").ho, "101");
    assert.equal(normalizeHoInput("B101호", "above").floorKind, "basement");
    assert.equal(normalizeHoInput("a-2", "above").ho, "A-2");
    assert.equal(typeof normalizeHoInput("0101", "above").ho, "string");
    assert.equal(normalizeHoInput("0101", "above").ho, "0101"); // 선행 0 유지
  });
});


describe("목록 주소는 지번까지", () => {
  it("본번·부번, 산 지번, 도로명과 붙은 레거시 건물/호실을 구분한다", () => {
    for (const [input, expected] of [
      ["서울 강동구 성내동 123-45", "서울 강동구 성내동 123-45"],
      ["서울특별시 강동구 성내동 산 12-3", "서울특별시 강동구 성내동 산 12-3"],
      ["강동구 성내동 123-45 행복빌라 101동 1203호", "강동구 성내동 123-45"],
      ["서울 강동구 천호대로 1234 빌라 402호", "서울 강동구 천호대로 1234"],
      ["강동구 길동 12 - 3 번지", "강동구 길동 12-3"],
      ["서울 성동구 성수동1가 12-3", "서울 성동구 성수동1가 12-3"],
      ["서울 강동구 42", "서울 강동구 42"],
    ]) assert.equal(propertyListBaseAddress(input), expected, input);
  });
  it("지번 없는 건물·동호수는 주소라고 노출하지 않는다", () => {
    for (const input of ["", "서울 강동구 성내동 101동 202호", "서울 강동구 성내동 행복빌라 101동 202호", "행복빌라 101동 202호"]) {
      assert.equal(propertyListBaseAddress(input), "", input);
    }
  });
});

describe("매물 목록 표시 상세 주소", () => {
  it("지번은 네비 그대로 유지하고 명칭·동호수는 별도 표시", () => {
    const p = { address: "서울 강동구 암사동 101-54", buildingName: "한빛아파트", roomNo: "103동 1204호" };
    assert.equal(propertyListBaseAddress(p.address), "서울 강동구 암사동 101-54");
    assert.equal(propertyListPlaceLine(p), "한빛아파트 · 103동 1204호");
    assert.equal(propertyListPlaceLine({ ...p, buildingName: "", roomNo: "301" }), "301호");
    assert.equal(propertyListPlaceLine({ ...p, roomNo: "한빛아파트 103동 1204호" }), "한빛아파트 · 103동 1204호");
  });
  it("구조 주소 우선, 미등록 필드는 생성하지 않고 레거시 상세 주소 보존", () => {
    const unit = { ...defaultUnitAddress(), buildingName: "긴 이름 빌딩", dongMode: "dong" as const, dong: "A", ho: "301", floorKind: "basement" as const };
    assert.equal(propertyListPlaceLine({ address: "서울 강동구 암사동 101-54", buildingName: "기존", roomNo: "999", unitAddress: unit }), "긴 이름 빌딩 · A동 지하 301호");
    assert.equal(propertyListPlaceLine({ address: "서울 강동구 암사동 101-54 한빛빌딩 301호" }), "한빛빌딩 301호");
    assert.equal(propertyListPlaceLine({ address: "서울 강동구 암사동 101-54" }), "");
  });
});
