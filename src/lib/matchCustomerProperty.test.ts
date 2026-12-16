import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { propertyMatchesCustomer } from "./matchCustomerProperty.ts";
import { customerListConditions, propertyListConditions } from "./listCardPresentation.ts";
import { customerNeedValue, propertyAvailValue, propertyInsuranceValue } from "./format.ts";
import type { Customer, ListedProperty } from "./types.ts";

const T = "2026-01-01T00:00:00.000Z";

/** 전세 원룸: 대출·보증보험·주차·엘리베이터가 모두 적용되는 기준 쌍. 조건 값은 각 테스트가 명시한다. */
const cust = (extra: Record<string, unknown> = {}) =>
  ({
    id: "c", name: "c", phone: "010", dealType: "전세", deposit: 10000, depositTo: 10000, depositSingle: true,
    roomType: "원룸", preferredGus: ["강동구"], preferredDongs: ["강동구|성내동"],
    createdBy: "u", createdByName: "t", createdAt: T, updatedAt: T, ...extra,
  }) as unknown as Customer;
const prop = (extra: Record<string, unknown> = {}) =>
  ({
    id: "p", address: "서울 강동구 성내동 123-4", dealType: "전세", deposit: 10000, roomType: "원룸",
    createdBy: "u", createdByName: "t", createdAt: T, updatedAt: T, ...extra,
  }) as unknown as ListedProperty;

const OK_CUSTOMER = { loanNeeded: "무", insuranceNeeded: "무", parkingType: "무", elevatorNeeded: "무" };
const OK_PROPERTY = { loanAvailable: "유", insuranceType: "유", parkingType: "유", elevator: true };

type Item = { name: string; customerKey: string; propertyKey: string; yes: unknown; no: unknown };
const ITEMS: Item[] = [
  { name: "대출", customerKey: "loanNeeded", propertyKey: "loanAvailable", yes: "유", no: "무" },
  { name: "보증보험", customerKey: "insuranceNeeded", propertyKey: "insuranceType", yes: "유", no: "무" },
  { name: "주차", customerKey: "parkingType", propertyKey: "parkingType", yes: "유", no: "무" },
  { name: "엘리베이터", customerKey: "elevatorNeeded", propertyKey: "elevator", yes: true, no: false },
];

describe("T5 값 정규화", () => {
  it("고객은 필요·무관·불필요와 유·무만 확정하고 그 외는 미확정이다", () => {
    assert.equal(customerNeedValue("필요"), "유");
    assert.equal(customerNeedValue("유"), "유");
    assert.equal(customerNeedValue("무관"), "무");
    assert.equal(customerNeedValue("불필요"), "무");
    assert.equal(customerNeedValue("무"), "무");
    for (const v of [undefined, null, "", "미입력", "-", "모름", true]) assert.equal(customerNeedValue(v), null);
  });
  it("매물은 가능·불가와 유·무·true·false만 확정한다", () => {
    assert.equal(propertyAvailValue(true), "유");
    assert.equal(propertyAvailValue("가능"), "유");
    assert.equal(propertyAvailValue(false), "무");
    assert.equal(propertyAvailValue("불가"), "무");
    for (const v of [undefined, null, "", "미입력", "무관", "모름"]) assert.equal(propertyAvailValue(v), null);
  });
  it("매물 보증보험은 가입 종류 문자열만 가능으로 보고 빈값·미입력은 미확정이다", () => {
    assert.equal(propertyInsuranceValue("유"), "유");
    assert.equal(propertyInsuranceValue("HUG"), "유");
    assert.equal(propertyInsuranceValue("무"), "무");
    assert.equal(propertyInsuranceValue("미가입"), "무");
    for (const v of [undefined, null, "", "  ", "미입력", "미확인", "불명"]) assert.equal(propertyInsuranceValue(v), null);
  });
  it("기존 누락과 미확인 조건은 목록에도 무관이나 가능으로 표시하지 않는다", () => {
    const c = cust({ ...OK_CUSTOMER, loanNeeded: "미입력", loanType: "해당없음", elevatorNeeded: "유" });
    const p = prop({ ...OK_PROPERTY, insuranceType: "미확인" });
    assert.equal(propertyMatchesCustomer(c, prop(OK_PROPERTY)), false);
    assert.deepEqual(customerListConditions(c).flat().map(v => v.value), ["미입력", "무관", "무관", "필요"]);
    assert.equal(propertyListConditions(p).flat().find(v => v.label === "보증보험")?.value, "미입력");
  });
});

describe("T5 네 조건 × 고객(필요·무관·누락) × 매물(가능·불가·누락)", () => {
  for (const item of ITEMS) {
    describe(item.name, () => {
      const c = (value: unknown) => cust({ ...OK_CUSTOMER, [item.customerKey]: value });
      const p = (value: unknown) => prop({ ...OK_PROPERTY, [item.propertyKey]: value });

      it("기준 쌍은 통과한다", () => {
        assert.equal(propertyMatchesCustomer(cust(OK_CUSTOMER), prop(OK_PROPERTY)), true);
      });
      it("고객 필요는 매물 가능만 허용한다", () => {
        assert.equal(propertyMatchesCustomer(c("유"), p(item.yes)), true);
        assert.equal(propertyMatchesCustomer(c("유"), p(item.no)), false);
        assert.equal(propertyMatchesCustomer(c("유"), p(undefined)), false);
      });
      it("고객 무관은 매물 가능·불가를 모두 허용하되 누락은 제외한다", () => {
        assert.equal(propertyMatchesCustomer(c("무"), p(item.yes)), true);
        assert.equal(propertyMatchesCustomer(c("무"), p(item.no)), true);
        assert.equal(propertyMatchesCustomer(c("무"), p(undefined)), false);
      });
      it("고객 누락·알 수 없는 값은 매물 값과 무관하게 제외한다", () => {
        for (const v of [undefined, "", "미입력", "모름"]) {
          assert.equal(propertyMatchesCustomer(c(v), p(item.yes)), false, `${String(v)} × 가능`);
          assert.equal(propertyMatchesCustomer(c(v), p(item.no)), false, `${String(v)} × 불가`);
        }
      });
      it("매물의 알 수 없는 값은 제외한다", () => {
        for (const v of ["", "미입력", "모름"]) {
          assert.equal(propertyMatchesCustomer(c("무"), p(v)), false);
          assert.equal(propertyMatchesCustomer(c("유"), p(v)), false);
        }
      });
    });
  }
});

describe("T5 구형 값 호환", () => {
  it("고객 불필요·필요 문자열은 무관·필요로 받는다", () => {
    const c = (v: string) => cust({ ...OK_CUSTOMER, elevatorNeeded: v });
    assert.equal(propertyMatchesCustomer(c("불필요"), prop({ ...OK_PROPERTY, elevator: false })), true);
    assert.equal(propertyMatchesCustomer(c("필요"), prop({ ...OK_PROPERTY, elevator: false })), false);
    assert.equal(propertyMatchesCustomer(c("필요"), prop(OK_PROPERTY)), true);
  });
  it("대출은 loanNeeded가 없으면 loanType의 의미가 확정될 때만 호환한다", () => {
    const base = { ...OK_CUSTOMER, loanNeeded: undefined };
    const noLoan = prop({ ...OK_PROPERTY, loanAvailable: "무" });
    assert.equal(propertyMatchesCustomer(cust({ ...base, loanType: "해당없음" }), noLoan), true);
    assert.equal(propertyMatchesCustomer(cust({ ...base, loanType: "디딤돌" }), noLoan), false);
    assert.equal(propertyMatchesCustomer(cust({ ...base, loanType: "디딤돌" }), prop(OK_PROPERTY)), true);
    assert.equal(propertyMatchesCustomer(cust({ ...base, loanType: "" }), prop(OK_PROPERTY)), false);
    assert.equal(propertyMatchesCustomer(cust({ ...base }), prop(OK_PROPERTY)), false);
  });
  it("보증보험 가입 종류 문자열은 가능으로, 미가입은 불가로 판정한다", () => {
    const need = cust({ ...OK_CUSTOMER, insuranceNeeded: "유" });
    assert.equal(propertyMatchesCustomer(need, prop({ ...OK_PROPERTY, insuranceType: "HUG" })), true);
    assert.equal(propertyMatchesCustomer(need, prop({ ...OK_PROPERTY, insuranceType: "미가입" })), false);
    assert.equal(propertyMatchesCustomer(need, prop({ ...OK_PROPERTY, insuranceType: "미입력" })), false);
  });
});

describe("T5 비대상 조건은 값이 없어도 막지 않는다", () => {
  it("매매 고객은 보증보험·주차를 보지 않는다", () => {
    const c = cust({ dealType: "매매", loanNeeded: "무", elevatorNeeded: "무" });
    const p = prop({ dealType: "매매", loanAvailable: "유", elevator: true });
    assert.equal(propertyMatchesCustomer(c, p), true);
    assert.equal(propertyMatchesCustomer({ ...c, parkingType: "유" } as Customer, p), true);
  });
  it("무보증 월세 고객은 보증보험을 보지 않는다", () => {
    const c = cust({ dealType: "월세", deposit: 0, depositTo: 0, monthlyRent: 50, ...OK_CUSTOMER, insuranceNeeded: undefined });
    const p = prop({ dealType: "월세", deposit: 0, monthlyRent: 50, ...OK_PROPERTY, insuranceType: undefined });
    assert.equal(propertyMatchesCustomer(c, p), true);
  });
  it("상가 고객은 대출·보증보험을 보지 않는다", () => {
    const c = cust({ roomType: "상가", parkingType: "무", elevatorNeeded: "무" });
    const p = prop({ roomType: "상가", parkingType: "유", elevator: true });
    assert.equal(propertyMatchesCustomer(c, p), true);
  });
  it("토지 고객은 엘리베이터를 보지 않는다", () => {
    const c = cust({ dealType: "매매", roomType: "토지" });
    const p = prop({ dealType: "매매", roomType: "토지" });
    assert.equal(propertyMatchesCustomer(c, p), true);
  });
  it("상가 고객도 엘리베이터는 명시해야 한다", () => {
    const c = cust({ roomType: "상가", parkingType: "무" });
    const p = prop({ roomType: "상가", parkingType: "유", elevator: true });
    assert.equal(propertyMatchesCustomer(c, p), false);
  });
});
