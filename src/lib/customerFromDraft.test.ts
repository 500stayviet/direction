import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCustomerFromDraft,
  customerValidationInputFromDraft,
  effectiveCustomerDealType,
} from "./customerFromDraft.ts";
import { applyCustomerRoomType, createCustomerFormDraft, type CustomerFormDraft } from "./customerFormDraft.ts";
import { getMissingCustomerFields } from "./customerValidation.ts";

const NOW = "2026-01-01T00:00:00.000Z";

describe("customerFromDraft", () => {
  it("토지·건물은 거래종류를 매매로 고정한다", () => {
    const base = createCustomerFormDraft();
    assert.equal(effectiveCustomerDealType({ ...base, roomType: "토지", dealType: "월세" }), "매매");
    assert.equal(effectiveCustomerDealType({ ...base, roomType: "원룸", dealType: "월세" }), "월세");
  });

  it("유형·거래종류가 없으면 저장용 고객을 만들지 않는다", () => {
    assert.equal(buildCustomerFromDraft(createCustomerFormDraft(), { now: NOW }), null);
  });

  it("빈 초안은 필수 항목이 모두 누락으로 검사된다", () => {
    const missing = getMissingCustomerFields(
      customerValidationInputFromDraft(createCustomerFormDraft())
    );
    assert.ok(!missing.includes("name"));
    assert.ok(missing.includes("phone"));
  });

  it("매매 고객을 정리해 저장 형태로 변환한다", () => {
    const draft = {
      ...createCustomerFormDraft(),
      name: " 홍길동 ",
      phone: "01012345678",
      roomType: "상가" as const,
      dealType: "매매" as const,
      deposit: 50000,
      depositTo: 50000,
      depositSingle: true,
      notes: " 메모 ",
    };
    const c = buildCustomerFromDraft(draft, { now: NOW });
    assert.ok(c);
    assert.equal(c.name, "홍길동");
    assert.equal(c.dealType, "매매");
    assert.equal(c.notes, "메모");
    assert.equal(c.loanNeeded, "무");
    assert.equal(c.createdAt, NOW);
  });
});

describe("11-a 매매 고객 주차 저장", () => {
  const sale = (roomType: "아파트" | "사무실" | "상가") => ({
    ...createCustomerFormDraft(),
    phone: "01012345678",
    roomType,
    dealType: "매매" as const,
    deposit: 50000,
    depositTo: 50000,
    depositSingle: true,
    loanNeeded: "무" as const,
  });
  it("신규 매매는 주차를 묻지 않고 내부 기본값 ‘무’로 저장한다", () => {
    for (const room of ["아파트", "사무실", "상가"] as const) {
      const d = sale(room);
      assert.ok(!getMissingCustomerFields(customerValidationInputFromDraft(d)).includes("parking"));
      const c = buildCustomerFromDraft(d, { now: NOW });
      assert.equal(c?.parkingType, "무");
    }
  });
  it("기존 매매 고객의 유효한 유/무는 수정·복원 저장에서 보존한다", () => {
    for (const prev of ["유", "무"] as const) {
      const initial = buildCustomerFromDraft(sale("아파트"), { now: NOW })!;
      initial.parkingType = prev;
      const edited = createCustomerFormDraft(initial);
      assert.equal(buildCustomerFromDraft(edited, { initial, now: NOW })?.parkingType, prev);
      const restored = createCustomerFormDraft(initial, { restore: true });
      assert.equal(
        buildCustomerFromDraft(restored, { initial, restoreMode: true, now: NOW })?.parkingType,
        prev
      );
    }
  });
  it("월세·전세는 선택한 주차값을 그대로 저장한다", () => {
    const d = {
      ...createCustomerFormDraft(),
      phone: "01012345678",
      roomType: "원룸" as const,
      dealType: "전세" as const,
      deposit: 20000,
      depositTo: 20000,
      depositSingle: true,
      parkingType: "유" as const,
    };
    assert.equal(buildCustomerFromDraft(d, { now: NOW })?.parkingType, "유");
  });
});

describe("T5 고객 조건 필수 선택", () => {
  const rent: CustomerFormDraft = {
    ...createCustomerFormDraft(),
    name: "홍길동",
    phone: "01012345678",
    roomType: "원룸" as const,
    dealType: "전세" as const,
    deposit: 20000,
    depositTo: 20000,
    depositSingle: true,
    moveInFrom: "2026-03-01",
    moveInTo: "2026-03-01",
    moveInSingle: true,
    preferredGus: ["강동구"],
    preferredDongs: ["강동구|성내동"],
  };
  const missingOf = (d: CustomerFormDraft) =>
    getMissingCustomerFields(customerValidationInputFromDraft(d));

  it("대출·보증보험·주차·엘리베이터를 비우면 각각 저장이 차단된다", () => {
    const missing = missingOf(rent);
    for (const key of ["loan", "insurance", "parking", "elevator"] as const) {
      assert.ok(missing.includes(key), key);
    }
  });

  it("엘리베이터를 필요 또는 무관(유/무)으로 고르면 차단이 풀린다", () => {
    for (const picked of ["유", "무"] as const) {
      assert.ok(!missingOf({ ...rent, elevatorNeeded: picked }).includes("elevator"), picked);
    }
  });

  it("네 항목을 모두 재선택하면 빈 값 없이 저장된다", () => {
    const filled = {
      ...rent,
      loanNeeded: "유" as const,
      insuranceNeeded: "무" as const,
      parkingType: "무" as const,
      elevatorNeeded: "유" as const,
    };
    assert.deepEqual(missingOf(filled), []);
    const c = buildCustomerFromDraft(filled, { now: NOW });
    assert.equal(c?.loanNeeded, "유");
    assert.equal(c?.insuranceNeeded, "무");
    assert.equal(c?.parkingType, "무");
    assert.equal(c?.elevatorNeeded, "유");
  });

  it("토지는 엘리베이터를 묻지 않고, 그 외 매매 유형은 엘리베이터가 필수다", () => {
    const land = { ...rent, roomType: "토지" as const, dealType: "매매" as const };
    assert.ok(!missingOf(land).includes("elevator"));
    const sale = { ...rent, roomType: "아파트" as const, dealType: "매매" as const };
    assert.ok(missingOf(sale).includes("elevator"));
    assert.ok(!missingOf(sale).includes("parking"));
    assert.ok(!missingOf(sale).includes("insurance"));
  });

  it("누락된 기존 고객을 수정 진입해도 무로 채우지 않아 다시 선택해야 저장된다", () => {
    const initial = buildCustomerFromDraft(
      { ...rent, loanNeeded: "유", insuranceNeeded: "무", parkingType: "무", elevatorNeeded: "무" },
      { now: NOW }
    )!;
    const legacy = {
      ...initial,
      loanNeeded: undefined,
      loanType: undefined,
      insuranceNeeded: undefined,
      parkingType: undefined,
      elevatorNeeded: undefined,
    } as unknown as typeof initial;
    const draft = createCustomerFormDraft(legacy);
    assert.equal(draft.loanNeeded, "");
    assert.equal(draft.insuranceNeeded, "");
    assert.equal(draft.parkingType, "");
    assert.equal(draft.elevatorNeeded, "");
    const missing = getMissingCustomerFields(customerValidationInputFromDraft(draft));
    for (const key of ["loan", "insurance", "parking", "elevator"] as const) {
      assert.ok(missing.includes(key), key);
    }
    const repicked = { ...draft, loanNeeded: "무" as const, insuranceNeeded: "무" as const, parkingType: "유" as const, elevatorNeeded: "무" as const };
    const missingAfter = getMissingCustomerFields(customerValidationInputFromDraft(repicked));
    for (const key of ["loan", "insurance", "parking", "elevator"] as const) {
      assert.ok(!missingAfter.includes(key), key);
    }
  });

  it("저장된 필요·무관 값은 수정 진입에서 그대로 유지된다", () => {
    const initial = buildCustomerFromDraft(
      { ...rent, loanNeeded: "유", insuranceNeeded: "무", parkingType: "유", elevatorNeeded: "무" },
      { now: NOW }
    )!;
    const draft = createCustomerFormDraft(initial);
    assert.equal(draft.loanNeeded, "유");
    assert.equal(draft.insuranceNeeded, "무");
    assert.equal(draft.parkingType, "유");
    assert.equal(draft.elevatorNeeded, "무");
  });
  it("주거용 희망 옵션은 저장한 뒤 수정 진입에서 복원된다", () => {
    const selected = ["에어컨", "세탁기"];
    const saved = buildCustomerFromDraft({ ...rent, roomType: "원룸", preferredOptions: selected }, { now: NOW })!;
    assert.deepEqual(saved.preferredOptions, selected);
    assert.deepEqual(createCustomerFormDraft(saved).preferredOptions, selected);
    assert.deepEqual(createCustomerFormDraft().preferredOptions, []);
  });
});

describe("수정 초안의 화장실 수", () => {
  it("저장된 값이 없으면 기본값으로 채우지 않는다", () => {
    const draft = createCustomerFormDraft({ roomType: "투룸", roomCount: 2 } as never);
    assert.equal(draft.bathroomCount, 0);
  });
});

describe("유형 변경 시 방·화장실 수", () => {
  const change = (patch: object, next: "투룸" | "3룸+") =>
    applyCustomerRoomType({ ...createCustomerFormDraft(), ...patch }, next);
  it("고른 적 없으면 채우지 않는다(투룸 방 수만 자동)", () => {
    assert.equal(change({}, "투룸").roomCount, 2);
    assert.equal(change({}, "투룸").bathroomCount, 0);
    assert.equal(change({}, "3룸+").roomCount, 0);
  });
  it("이미 고른 화장실 수는 남긴다", () => {
    assert.equal(change({ roomType: "투룸", bathroomCount: 2 }, "3룸+").bathroomCount, 2);
  });
});
