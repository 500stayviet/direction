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
