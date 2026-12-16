import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findMatchingCustomers, findMatchingProperties, propertyMatchesCustomer } from "./matchCustomerProperty.ts";
import { addressMatchesPreferredDongs } from "./preferredLocation.ts";
import { SEOUL_DONG_BY_GU } from "./seoulRegions.ts";
import type { Customer, ListedProperty } from "./types.ts";

const T = "2026-01-01T00:00:00.000Z";
const OK_C = { loanNeeded: "무", insuranceNeeded: "무", parkingType: "무", elevatorNeeded: "무" };
const OK_P = { loanAvailable: "유", insuranceType: "유", parkingType: "유", elevator: true };

const cust = (extra: Record<string, unknown> = {}) =>
  ({
    id: "c", name: "c", phone: "010", dealType: "전세", deposit: 10000, depositTo: 10000, depositSingle: true,
    roomType: "원룸", preferredGus: ["강동구"], preferredDongs: ["강동구|성내동"], ...OK_C,
    createdBy: "u", createdByName: "t", createdAt: T, updatedAt: T, ...extra,
  }) as unknown as Customer;
const prop = (extra: Record<string, unknown> = {}) =>
  ({
    id: "p", address: "서울 강동구 성내동 123-4", dealType: "전세", deposit: 10000, roomType: "원룸", ...OK_P,
    createdBy: "u", createdByName: "t", createdAt: T, updatedAt: T, ...extra,
  }) as unknown as ListedProperty;

describe("T6 희망 지역 필수 매칭", () => {
  it("같은 구·동이면 통과하고 단일·복수·구 전체 선택은 OR이다", () => {
    assert.equal(propertyMatchesCustomer(cust(), prop()), true);
    assert.equal(propertyMatchesCustomer(cust({ preferredDongs: ["강남구|역삼동", "강동구|성내동"] }), prop()), true);
    const whole = SEOUL_DONG_BY_GU["강동구"].map((d) => `강동구|${d}`);
    assert.equal(propertyMatchesCustomer(cust({ preferredDongs: whole }), prop()), true);
    // 구 단독(preferredGus만)으로 전체 선택을 추정하지 않는다
    assert.equal(propertyMatchesCustomer(cust({ preferredGus: ["강동구"], preferredDongs: [] }), prop()), false);
  });

  it("같은 구 다른 동·다른 구·동명 다른 구는 제외한다", () => {
    assert.equal(propertyMatchesCustomer(cust({ preferredDongs: ["강동구|둔촌동"] }), prop()), false);
    assert.equal(propertyMatchesCustomer(cust({ preferredDongs: ["강남구|역삼동"] }), prop()), false);
    assert.equal(propertyMatchesCustomer(cust({ preferredDongs: ["강남구|성내동"] }), prop()), false);
    // 신사동은 구가 겹치므로 주소에 구가 있어야 구별된다
    const sinsa = cust({ preferredDongs: ["강남구|신사동"] });
    assert.equal(propertyMatchesCustomer(sinsa, prop({ address: "서울 강남구 신사동 1" })), true);
    assert.equal(propertyMatchesCustomer(sinsa, prop({ address: "서울 은평구 신사동 1" })), false);
  });

  it("희망 지역·주소 누락, 잘못된 값, 서울 외 주소는 통과시키지 않는다", () => {
    assert.equal(propertyMatchesCustomer(cust({ preferredDongs: undefined }), prop()), false);
    assert.equal(propertyMatchesCustomer(cust({ preferredDongs: [] }), prop()), false);
    assert.equal(propertyMatchesCustomer(cust({ preferredDongs: ["성내동"] }), prop()), false);
    assert.equal(propertyMatchesCustomer(cust(), prop({ address: undefined })), false);
    assert.equal(propertyMatchesCustomer(cust(), prop({ address: "" })), false);
    assert.equal(propertyMatchesCustomer(cust(), prop({ address: "p" })), false);
    assert.equal(propertyMatchesCustomer(cust(), prop({ address: "서울 강동구" })), false);
    assert.equal(propertyMatchesCustomer(cust(), prop({ address: "경기 성남시 강동구 성내동 1" })), false);
  });

  it("행정동 표기와 서울특별시 접두를 동일하게 본다", () => {
    const c = cust({ preferredDongs: ["강동구|암사동"] });
    assert.equal(propertyMatchesCustomer(c, prop({ address: "서울특별시 강동구 암사1동 3" })), true);
  });

  it("수동 금액 조정에서도 지역은 필수다", () => {
    const manual = { detail: "customer" as const, filter: { deposit: { min: 9000, max: 12000 } } };
    assert.equal(propertyMatchesCustomer(cust(), prop(), manual), true);
    assert.equal(propertyMatchesCustomer(cust({ preferredDongs: ["강남구|역삼동"] }), prop(), manual), false);
    const manualP = { detail: "property" as const, filter: { deposit: { min: 9000, max: 12000 } } };
    assert.equal(propertyMatchesCustomer(cust(), prop(), manualP), true);
    assert.equal(propertyMatchesCustomer(cust({ preferredDongs: [] }), prop(), manualP), false);
  });

  it("양방향 조회 모두 지역 불일치를 제외한다", () => {
    const c = cust();
    assert.deepEqual(findMatchingProperties(c, [prop({ id: "in" }), prop({ id: "out", address: "서울 강남구 역삼동 1" })]).map((p) => p.id), ["in"]);
    assert.deepEqual(findMatchingCustomers(prop(), [cust({ id: "in" }), cust({ id: "out", preferredDongs: ["강남구|역삼동"] })]).map((x) => x.id), ["in"]);
  });

  it("주소 판정 유틸은 반복 호출에도 같은 결과를 낸다", () => {
    const list = ["강동구|성내동"];
    for (let i = 0; i < 3; i++) {
      assert.equal(addressMatchesPreferredDongs("서울 강동구 성내동 1", list), true);
      assert.equal(addressMatchesPreferredDongs("서울 강동구 둔촌동 1", list), false);
    }
  });
});
