import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCustomerFromDraft,
  customerValidationInputFromDraft,
  effectiveCustomerDealType,
} from "./customerFromDraft.ts";
import { createCustomerFormDraft } from "./customerFormDraft.ts";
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
