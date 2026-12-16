import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { insuranceDepositOf, needsJeonseInsurance } from "./format.ts";
import { propertyMatchesCustomer } from "./matchCustomerProperty.ts";
import { applyIntakeToCustomer, applyIntakeToProperty, parseIntakeText } from "./intakeParse.ts";
import { createCustomerFormDraft, applyCustomerDealType, applyCustomerRoomType } from "./customerFormDraft.ts";
import { customerValidationInputFromDraft } from "./customerFromDraft.ts";
import { getMissingCustomerFields } from "./customerValidation.ts";
import { getMissingRequiredFields } from "./propertyValidation.ts";
import { createEmptyProperty } from "./constants.ts";
import type { Customer, ListedProperty } from "./types.ts";

const T = "2026-01-01T00:00:00.000Z";
const cust = (extra: Partial<Customer> = {}) =>
  ({ id: "c", name: "c", phone: "010", dealType: "월세", deposit: 1000, depositTo: 1000, monthlyRent: 50, roomType: "원룸", preferredGus: ["강동구"], preferredDongs: ["강동구|성내동"], loanNeeded: "무", insuranceNeeded: "무", parkingType: "무", elevatorNeeded: "무", createdBy: "u", createdByName: "t", createdAt: T, updatedAt: T, ...extra }) as Customer;
const prop = (extra: Partial<ListedProperty> = {}) =>
  ({ id: "p", address: "서울 강동구 성내동 123-4", dealType: "월세", deposit: 1000, monthlyRent: 50, roomType: "원룸", loanAvailable: "유", parkingType: "유", elevator: true, createdBy: "u", createdByName: "t", createdAt: T, updatedAt: T, ...extra }) as ListedProperty;

describe("needsJeonseInsurance 범위", () => {
  it("전세와 보증금 있는 주거 월세·반전세에 적용된다", () => {
    assert.equal(needsJeonseInsurance("전세", "원룸"), true);
    assert.equal(needsJeonseInsurance("월세", "원룸", 1000), true);
    assert.equal(needsJeonseInsurance("월세", "투룸", 5000), true);
  });
  it("무보증 월세·매매·비주거는 제외한다", () => {
    assert.equal(needsJeonseInsurance("월세", "원룸", 0), false);
    assert.equal(needsJeonseInsurance("매매", "원룸", 1000), false);
    for (const r of ["상가", "사무실", "토지", "건물"]) {
      assert.equal(needsJeonseInsurance("전세", r, 1000), false);
      assert.equal(needsJeonseInsurance("월세", r, 1000), false);
    }
  });
  it("금액 미확정 월세는 불가로 단정하지 않는다", () => {
    assert.equal(needsJeonseInsurance("월세", "원룸"), true);
    assert.equal(needsJeonseInsurance("월세", "원룸", undefined), true);
  });
  it("고객 보증금 범위는 큰 값을 기준으로 한다", () => {
    assert.equal(insuranceDepositOf(0, 500), 500);
    assert.equal(needsJeonseInsurance("월세", "원룸", insuranceDepositOf(0, 500)), true);
    assert.equal(needsJeonseInsurance("월세", "원룸", insuranceDepositOf(0, 0)), false);
  });
});

describe("보증보험 필수 검증", () => {
  it("보증금 있는 월세 매물은 보험 가능/불가가 없으면 누락, 무보증 월세는 아니다", () => {
    const base = { ...createEmptyProperty(), roomType: "원룸" as const, dealType: "월세" as const, deposit: 1000, monthlyRent: 50 };
    assert.ok(getMissingRequiredFields(base).includes("insurance"));
    assert.ok(!getMissingRequiredFields({ ...base, insuranceType: "무" }).includes("insurance"));
    assert.ok(!getMissingRequiredFields({ ...base, deposit: 0 }).includes("insurance"));
    assert.ok(!getMissingRequiredFields({ ...base, dealType: "매매" }).includes("insurance"));
  });
  it("고객도 보증금 있는 월세에서만 보험 선택이 필수다", () => {
    const d = { ...createCustomerFormDraft(), roomType: "원룸" as const, dealType: "월세" as const, deposit: 1000, depositTo: 1000, monthlyRent: 50 };
    const miss = (x: typeof d) => getMissingCustomerFields(customerValidationInputFromDraft(x));
    assert.ok(miss(d).includes("insurance"));
    assert.ok(!miss({ ...d, insuranceNeeded: "무" }).includes("insurance"));
    assert.ok(!miss({ ...d, deposit: 0, depositTo: 0 }).includes("insurance"));
    assert.ok(miss({ ...d, dealType: "전세" }).includes("insurance"));
    assert.ok(!miss({ ...d, dealType: "매매" }).includes("insurance"));
  });
});

describe("보증보험 매칭", () => {
  it("보험 필요 고객은 월세에서도 불가·미확인 매물을 제외하고, 가능만 유지한다", () => {
    const c = cust({ insuranceNeeded: "유" });
    assert.equal(propertyMatchesCustomer(c, prop({ insuranceType: "무" })), false);
    assert.equal(propertyMatchesCustomer(c, prop({ insuranceType: "유" })), true);
    assert.equal(propertyMatchesCustomer(c, prop()), false);
  });
  it("보험 무관 고객은 가능·불가를 모두 허용하되 미확인 매물은 제외한다", () => {
    const c = cust({ insuranceNeeded: "무" });
    assert.equal(propertyMatchesCustomer(c, prop({ insuranceType: "무" })), true);
    assert.equal(propertyMatchesCustomer(c, prop({ insuranceType: "유" })), true);
    assert.equal(propertyMatchesCustomer(c, prop()), false);
    assert.equal(propertyMatchesCustomer(cust({ insuranceNeeded: undefined }), prop({ insuranceType: "유" })), false);
  });
  it("무보증 월세 고객은 보험 조건을 보지 않는다", () => {
    const c = cust({ deposit: 0, depositTo: 0, insuranceNeeded: "유" });
    assert.equal(propertyMatchesCustomer(c, prop({ deposit: 0, insuranceType: "무" })), true);
  });
});

describe("인테이크 보증보험", () => {
  it("보증금 있는 월세 매물은 보험 값을 받고, 무보증이면 지운다", () => {
    const cur = { ...createEmptyProperty(), roomType: "원룸" as const };
    const a = applyIntakeToProperty(cur, { dealType: "월세", deposit: 1000, monthlyRent: 50, insurance: "유", options: [], notes: "" } as never);
    assert.equal(a.insuranceType, "유");
    const b = applyIntakeToProperty(cur, { dealType: "월세", deposit: 0, monthlyRent: 50, insurance: "유", options: [], notes: "" } as never);
    assert.equal(b.insuranceType, undefined);
  });
  it("고객도 보증금 있는 월세에서 보험을 받는다", () => {
    const cur = { ...createCustomerFormDraft(), roomType: "원룸" as const };
    const a = applyIntakeToCustomer(cur, { dealType: "월세", deposit: 1000, monthlyRent: 50, insurance: "유", options: [], notes: "" } as never);
    assert.equal(a.insuranceNeeded, "유");
  });
});

describe("유형 전환 시 보험·기본값", () => {
  it("전세 → 보증금 있는 월세로 바꿔도 보험값을 유지한다", () => {
    const d = { ...createCustomerFormDraft(), roomType: "원룸" as const, dealType: "전세" as const, deposit: 1000, depositTo: 1000, insuranceNeeded: "유" as const };
    const next = applyCustomerDealType(d, "월세");
    assert.equal(next.insuranceNeeded, "유");
  });
  it("매매로 바꾸면 보험값을 제거한다", () => {
    const d = { ...createCustomerFormDraft(), roomType: "원룸" as const, dealType: "전세" as const, deposit: 1000, depositTo: 1000, insuranceNeeded: "유" as const };
    assert.equal(applyCustomerDealType(d, "매매").insuranceNeeded, "");
  });
  it("주거 → 상가 → 주거: 내부 기본값 대출 무가 답으로 남지 않는다", () => {
    const d = { ...createCustomerFormDraft(), roomType: "원룸" as const, loanNeeded: "유" as const };
    const shop = applyCustomerRoomType(d, "상가");
    assert.equal(shop.loanNeeded, "무");
    assert.equal(applyCustomerRoomType(shop, "원룸").loanNeeded, "");
  });
  it("토지 → 주거: 대출·주차 기본값이 미선택으로 돌아온다", () => {
    const land = applyCustomerRoomType(createCustomerFormDraft(), "토지");
    const back = applyCustomerRoomType(land, "원룸");
    assert.equal(back.loanNeeded, "");
    assert.equal(back.parkingType, "");
  });
});

describe("보증보험 인테이크 순서·기존 미확인값", () => {
  const empty = { options: [], notes: "" };
  it("매물: 보험이 금액보다 먼저 와도 잃지 않고, 보증금이 확정되면 유지한다", () => {
    const base = { ...createEmptyProperty(), roomType: "원룸" as const, dealType: "월세" as const };
    const a = applyIntakeToProperty(base, { ...empty, insurance: "유" } as never);
    assert.equal(a.insuranceType, "유");
    const b = applyIntakeToProperty(a, { ...empty, deposit: 1000, monthlyRent: 50 } as never);
    assert.equal(b.insuranceType, "유");
  });
  it("매물: 무보증 월세가 확정되면 보류된 보험값을 제거한다", () => {
    const base = { ...createEmptyProperty(), roomType: "원룸" as const, dealType: "월세" as const, insuranceType: "유" as const };
    const b = applyIntakeToProperty(base, { ...empty, deposit: 0, monthlyRent: 50 } as never);
    assert.equal(b.insuranceType, undefined);
    // 월세액만 있으면 무보증으로 확정하지 않는다
    const c = applyIntakeToProperty(base, { ...empty, monthlyRent: 50 } as never);
    assert.equal(c.insuranceType, "유");
  });
  it("고객: 보험→금액 순서에서도 유지하고, 무보증·매매 확정 시 제거한다", () => {
    const base = { ...createCustomerFormDraft(), roomType: "원룸" as const, dealType: "월세" as const };
    const a = applyIntakeToCustomer(base, { ...empty, insurance: "무" } as never);
    assert.equal(a.insuranceNeeded, "무");
    const b = applyIntakeToCustomer(a, { ...empty, deposit: 1000, monthlyRent: 50 } as never);
    assert.equal(b.insuranceNeeded, "무");
    const c = applyIntakeToCustomer(a, { ...empty, deposit: 0, monthlyRent: 50 } as never);
    assert.equal(c.insuranceNeeded, "");
    const c2 = applyIntakeToCustomer(a, { ...empty, monthlyRent: 50 } as never);
    assert.equal(c2.insuranceNeeded, "무");
    const d = applyIntakeToCustomer(a, { ...empty, dealType: "매매", deposit: 10000 } as never);
    assert.equal(d.insuranceNeeded, "");
  });
  it("기존 고객 편집은 월세·전세 모두 보험 미입력을 무로 확정하지 않는다", () => {
    const legacy = cust({ insuranceNeeded: undefined });
    const draft = createCustomerFormDraft(legacy);
    assert.equal(draft.insuranceNeeded, "");
    assert.equal(createCustomerFormDraft(cust({ insuranceNeeded: "유" })).insuranceNeeded, "유");
    assert.equal(createCustomerFormDraft(cust({ dealType: "전세", insuranceNeeded: undefined })).insuranceNeeded, "");
  });
});

describe("보증보험 인테이크 거래종류·금액 미확정 보존", () => {
  const empty = { options: [], notes: "" };
  it("매물: 보험→거래종류→금액 순서에서 보존한다", () => {
    const base = { ...createEmptyProperty(), roomType: "원룸" as const };
    const a = applyIntakeToProperty(base, { ...empty, insurance: "유" } as never);
    assert.equal(a.insuranceType, "유"); // 거래 종류 미선택이어도 보존
    const b = applyIntakeToProperty({ ...base, dealType: "월세" }, { ...empty, insurance: "유" } as never);
    const c = applyIntakeToProperty(b, { ...empty, deposit: 1000, monthlyRent: 50 } as never);
    assert.equal(c.insuranceType, "유");
  });
  it("고객: 거래종류 미선택에서도 보험을 지우지 않는다", () => {
    const base = { ...createCustomerFormDraft(), roomType: "원룸" as const, insuranceNeeded: "유" as const };
    const a = applyIntakeToCustomer(base, { ...empty, monthlyRent: 50 } as never);
    assert.equal(a.insuranceNeeded, "유");
    const b = applyIntakeToCustomer(a, { ...empty, dealType: "월세", deposit: 1000 } as never);
    assert.equal(b.insuranceNeeded, "유");
  });
  it("보험→월세액→양수 보증금 순서를 보존한다 (고객·매물)", () => {
    const c0 = { ...createCustomerFormDraft(), roomType: "원룸" as const, dealType: "월세" as const };
    const c1 = applyIntakeToCustomer(c0, { ...empty, insurance: "유" } as never);
    const c2 = applyIntakeToCustomer(c1, { ...empty, monthlyRent: 50 } as never);
    const c3 = applyIntakeToCustomer(c2, { ...empty, deposit: 1000 } as never);
    assert.equal(c3.insuranceNeeded, "유");
    const p0 = { ...createEmptyProperty(), roomType: "원룸" as const, dealType: "월세" as const };
    const p1 = applyIntakeToProperty(p0, { ...empty, insurance: "유" } as never);
    const p2 = applyIntakeToProperty(p1, { ...empty, monthlyRent: 50 } as never);
    const p3 = applyIntakeToProperty(p2, { ...empty, deposit: 1000 } as never);
    assert.equal(p3.insuranceType, "유");
  });
  it("명시적 비대상(매매·비주거)이 확정되면 제거한다", () => {
    const p = { ...createEmptyProperty(), roomType: "원룸" as const, dealType: "월세" as const, insuranceType: "유" as const };
    assert.equal(applyIntakeToProperty(p, { ...empty, dealType: "매매", deposit: 10000 } as never).insuranceType, undefined);
    assert.equal(applyIntakeToProperty(p, { ...empty, roomType: "상가" } as never).insuranceType, undefined);
  });
});

describe("무보증 월세 인테이크·초안 반영", () => {
  it("명시한 무보증은 고객 초안에 확정되고 보험 응답을 비운다", () => {
    const draft = createCustomerFormDraft();
    const parsed = parseIntakeText("월세 보증금 없음 월세 50 보증보험 유", "customer");
    assert.equal(parsed.depositNone, true);
    const next = applyIntakeToCustomer(draft, parsed, { hasTeam: false });
    assert.equal(next.depositNone, true);
    assert.equal(next.deposit, 0);
    assert.equal(next.dealType, "월세");
    assert.equal(next.insuranceNeeded, "");
    const missing = getMissingCustomerFields(customerValidationInputFromDraft(next));
    assert.equal(missing.includes("deposit"), false);
  });

  it("월세액만 말하면 고객·매물 모두 보증금 미확정으로 남는다", () => {
    const parsed = parseIntakeText("월세 50", "customer");
    assert.equal(parsed.depositNone, undefined);
    const next = applyIntakeToCustomer(createCustomerFormDraft(), parsed, { hasTeam: false });
    assert.equal(next.depositNone, false);
    assert.equal(
      getMissingCustomerFields(customerValidationInputFromDraft(next)).includes("deposit"),
      true
    );
    const p = applyIntakeToProperty(createEmptyProperty(), parseIntakeText("월세 50", "property"));
    assert.equal(
      getMissingRequiredFields(p, { noDepositConfirmed: false }).includes("deposit"),
      true
    );
  });

  it("매물: 명시한 무보증은 보증금 0과 보험 제외를 반영하고, 확정 표시가 있어야 통과한다", () => {
    const parsed = parseIntakeText("월세 무보증 월세 45 보증보험 유", "property");
    assert.equal(parsed.depositNone, true);
    const p = applyIntakeToProperty(createEmptyProperty(), parsed);
    assert.equal(p.deposit, 0);
    assert.equal(p.dealType, "월세");
    assert.equal(p.insuranceType, undefined);
    assert.equal(getMissingRequiredFields(p).includes("deposit"), true);
    assert.equal(getMissingRequiredFields(p, { noDepositConfirmed: true }).includes("deposit"), false);
  });

  it("무보증 확정 뒤 양수 보증금을 입력하면 고객 확정이 풀리고 보험 판정은 양수 기준을 따른다", () => {
    const none = applyIntakeToCustomer(
      createCustomerFormDraft(),
      parseIntakeText("월세 보증금 없음 월세 50", "customer"),
      { hasTeam: false }
    );
    const positive = applyIntakeToCustomer(none, parseIntakeText("보증금 1000", "customer"), { hasTeam: false });
    assert.equal(positive.depositNone, false);
    assert.equal(positive.deposit, 1000);
    assert.equal(needsJeonseInsurance("월세", "원룸", insuranceDepositOf(positive.deposit, positive.depositTo)), true);
    assert.equal(needsJeonseInsurance("월세", "원룸", insuranceDepositOf(none.deposit, none.depositTo)), false);
  });
});
