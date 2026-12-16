import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  autoAmountRange,
  compareMatchOrder,
  isAmountInRange,
  mergeMatchFilterPrefs,
  parseAmountBound,
  sanitizeMatchFilterPrefs,
  wideningNotices,
} from "./matchAmountFilter.ts";
import {
  customerFilterBasis,
  findMatchingCustomers,
  findMatchingProperties,
  propertyFilterBasis,
  propertyMatchesCustomer,
  scorePropertyForCustomer,
} from "./matchCustomerProperty.ts";
import { parseRemoteUiPrefs } from "./userUiPrefs.ts";
import {
  MAX_DISPLAY_PROPERTY_MATCHES,
  groupedMatchesForCustomer,
  groupedMatchesForProperty,
} from "./matchDisplay.ts";
import { computeMatchPairKeys } from "./matchPools.ts";
import type { Customer, ListedProperty } from "./types.ts";

const T = "2026-01-01T00:00:00.000Z";

function cust(id: string, extra: Partial<Customer> = {}): Customer {
  return {
    id,
    name: id,
    phone: "01012345678",
    dealType: "전세",
    deposit: 10000,
    roomType: "원룸",
    preferredGus: ["강동구"],
    preferredDongs: ["강동구|성내동"],
    loanNeeded: "무",
    insuranceNeeded: "무",
    parkingType: "무",
    elevatorNeeded: "무",
    createdBy: "u1",
    createdByName: "t",
    createdAt: T,
    updatedAt: T,
    ...extra,
  } as Customer;
}

function prop(id: string, extra: Partial<ListedProperty> = {}): ListedProperty {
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
    createdBy: "u1",
    createdByName: "t",
    createdAt: T,
    updatedAt: T,
    ...extra,
  } as ListedProperty;
}

describe("autoAmountRange", () => {
  it("PLAN 예시: 3천→2천~4천, 1억→8천~1.2억, 월세 50→40~70", () => {
    assert.deepEqual(autoAmountRange(3000, 3000, "price"), { min: 2000, max: 4000 });
    assert.deepEqual(autoAmountRange(10000, 10000, "price"), { min: 8000, max: 12000 });
    assert.deepEqual(autoAmountRange(50, 50, "rent"), { min: 40, max: 70 });
  });

  it("희망 범위는 하한에 최소, 상한에 최대를 쓴다", () => {
    assert.deepEqual(autoAmountRange(10000, 20000, "price"), { min: 8000, max: 24000 });
    assert.deepEqual(autoAmountRange(30, 50, "rent"), { min: 24, max: 70 });
  });

  it("양쪽 경계를 각각 1,000만 원 단위로 반올림(0.5는 올림)", () => {
    // 1250*0.8=1000, 3750*1.2=4500→5000 ; 3500*0.8=2800→3000
    assert.equal(autoAmountRange(3500, 3500, "price").min, 3000);
    assert.equal(autoAmountRange(3750, 3750, "price").max, 5000);
    assert.equal(autoAmountRange(3125, 3125, "price").min, 3000); // 2500→3000
  });

  it("소액 예외: 양쪽이 같아지거나 희망을 포함 못 하면 반올림 전 경계", () => {
    assert.deepEqual(autoAmountRange(400, 400, "price"), { min: 320, max: 480 }); // 0~0
    assert.deepEqual(autoAmountRange(1000, 1000, "price"), { min: 800, max: 1200 }); // 1000~1000
    assert.deepEqual(autoAmountRange(1400, 1400, "price"), { min: 1000, max: 2000 }); // 포함 → 반올림 유지
  });

  it("경계값은 포함", () => {
    const r = autoAmountRange(10000, 10000, "price");
    assert.ok(isAmountInRange(8000, r));
    assert.ok(isAmountInRange(12000, r));
    assert.equal(isAmountInRange(7999, r), false);
    assert.equal(isAmountInRange(12001, r), false);
  });
});

describe("원룸·방 1개 오피스텔 동급 매칭", () => {
  it("양방향 상세·알림 후보에 포함되고 유형 차이로 감점하지 않는다", () => {
    const studioC = cust("c");
    const studioP = prop("p");
    const officeC = cust("c", { roomType: "오피스텔", roomCount: 1 });
    const officeP = prop("p", { roomType: "오피스텔", roomCount: 1 });
    for (const [c, p] of [[studioC, officeP], [officeC, studioP]] as const) {
      assert.equal(propertyMatchesCustomer(c, p), true);
      assert.equal(findMatchingProperties(c, [p]).length, 1);
      assert.equal(findMatchingCustomers(p, [c]).length, 1);
      assert.equal(groupedMatchesForCustomer(c, [p], "u1").own.length, 1);
      assert.equal(groupedMatchesForProperty(p, [c], "u1").own.length, 1);
      assert.ok(computeMatchPairKeys({ customers: [c], properties: [p], userId: "u1" }).ownKeys.includes(`${c.id}::${p.id}`));
      assert.equal(scorePropertyForCustomer(c, p), scorePropertyForCustomer(studioC, studioP));
    }
  });
  it("방 2개 이상·미입력 오피스텔은 원룸으로 추정하지 않는다", () => {
    for (const roomCount of [undefined, 0, 2, 3]) {
      assert.equal(propertyMatchesCustomer(cust("c"), prop("p", { roomType: "오피스텔", roomCount })), false);
      assert.equal(propertyMatchesCustomer(cust("c", { roomType: "오피스텔", roomCount }), prop("p")), false);
    }
    assert.equal(propertyMatchesCustomer(cust("c", { roomType: "투룸" }), prop("p", { roomType: "오피스텔", roomCount: 2 })), false);
  });
  it("금액·거래종류·필수 조건은 여전히 적용한다", () => {
    const office = { roomType: "오피스텔" as const, roomCount: 1 };
    assert.equal(propertyMatchesCustomer(cust("c"), prop("p", { ...office, deposit: 50000 })), false);
    assert.equal(propertyMatchesCustomer(cust("c"), prop("p", { ...office, dealType: "매매" })), false);
    assert.equal(propertyMatchesCustomer(cust("c", { elevatorNeeded: "유" }), prop("p", { ...office, elevator: false })), false);
  });
});

describe("고객·매물 판정 일치", () => {
  const cases: Array<[string, Customer, ListedProperty]> = [
    ["금액 경계 안", cust("c", { deposit: 10000 }), prop("p", { deposit: 12000 })],
    ["금액 경계 밖", cust("c", { deposit: 10000 }), prop("p", { deposit: 12001 })],
    [
      "월세 보증금만 밖",
      cust("c", { dealType: "월세", deposit: 1000, monthlyRent: 50 }),
      prop("p", { dealType: "월세", deposit: 2000, monthlyRent: 50 }),
    ],
    [
      "월세 월세액 경계 안(+40%)",
      cust("c", { dealType: "월세", deposit: 1000, monthlyRent: 50 }),
      prop("p", { dealType: "월세", deposit: 1000, monthlyRent: 70 }),
    ],
    [
      "엘리베이터 필요 / 매물 없음",
      cust("c", { elevatorNeeded: "유" }),
      prop("p", { elevator: false }),
    ],
    [
      "엘리베이터 필요 / 매물 있음",
      cust("c", { elevatorNeeded: "유" }),
      prop("p", { elevator: true }),
    ],
    [
      "입주일 겹치지 않음",
      cust("c", { moveInFrom: "2099-03-01", moveInTo: "2099-03-10" }),
      prop("p", { moveInFrom: "2099-06-01", moveInTo: "2099-06-10" }),
    ],
    [
      "입주일 겹침",
      cust("c", { moveInFrom: "2099-03-01", moveInTo: "2099-03-10" }),
      prop("p", { moveInFrom: "2099-03-05", moveInTo: "2099-03-20" }),
    ],
  ];

  for (const [name, c, p] of cases) {
    it(`${name}: 고객 상세·매물 상세·알림이 같은 결과`, () => {
      const expected = propertyMatchesCustomer(c, p);
      const fromCustomer = findMatchingProperties(c, [p]).length === 1;
      const fromProperty = findMatchingCustomers(p, [c]).length === 1;
      const detailC = groupedMatchesForCustomer(c, [p], "u1").own.length === 1;
      const detailP = groupedMatchesForProperty(p, [c], "u1").own.length === 1;
      const alert = computeMatchPairKeys({ customers: [c], properties: [p], userId: "u1" })
        .ownKeys.includes(`${c.id}::${p.id}`);
      assert.deepEqual(
        [fromCustomer, fromProperty, detailC, detailP, alert],
        [expected, expected, expected, expected, expected]
      );
    });
  }

  it("판정 결과가 기대와 일치(엘리베이터·입주일·월세)", () => {
    const m = (i: number) => propertyMatchesCustomer(cases[i][1], cases[i][2]);
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5, 6, 7].map(m),
      [true, false, false, true, false, true, false, true]
    );
  });
});

describe("정렬", () => {
  it("희망 1억: 1억 500이 9천보다 먼저", () => {
    const c = cust("c", { deposit: 10000 });
    const list = findMatchingProperties(c, [
      prop("low", { deposit: 9000 }),
      prop("high", { deposit: 10500 }),
    ]);
    assert.deepEqual(list.map((p) => p.id), ["high", "low"]);
  });

  it("범위 안(차이 0)은 동점 → 최초 등록일 최신순 → ID", () => {
    const c = cust("c", { deposit: 10000, depositTo: 12000, depositSingle: false });
    const list = findMatchingProperties(c, [
      prop("old", { deposit: 11000, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2030-01-01T00:00:00.000Z" }),
      prop("new", { deposit: 10000, createdAt: "2026-03-01T00:00:00.000Z" }),
      prop("b", { deposit: 12000, createdAt: "2026-02-01T00:00:00.000Z" }),
      prop("a", { deposit: 12000, createdAt: "2026-02-01T00:00:00.000Z" }),
    ]);
    assert.deepEqual(list.map((p) => p.id), ["new", "a", "b", "old"]);
  });

  it("compareMatchOrder: Infinity 끼리도 안전", () => {
    assert.equal(
      compareMatchOrder(
        { fitness: Infinity, createdAt: T, id: "a" },
        { fitness: Infinity, createdAt: T, id: "b" }
      ),
      -1
    );
  });

  it("고객 상세에서도 매물 상세와 같은 기준으로 고객 정렬", () => {
    const p = prop("p", { deposit: 10000 });
    const list = findMatchingCustomers(p, [
      cust("far", { deposit: 9000 }),
      cust("near", { deposit: 10000 }),
    ]);
    assert.deepEqual(list.map((c) => c.id), ["near", "far"]);
  });
});

describe("표시 개수 제한과 알림 후보", () => {
  it("표시 한도를 넘어 숨겨진 쌍도 알림 후보에 남는다", () => {
    const c = cust("c", { deposit: 10000 });
    const total = MAX_DISPLAY_PROPERTY_MATCHES + 3;
    const properties = Array.from({ length: total }, (_, i) =>
      prop(`p${String(i).padStart(2, "0")}`, {
        deposit: 10000 + i * 100,
        createdAt: `2026-01-${String(i + 1).padStart(2, "0")}T00:00:00.000Z`,
      })
    );
    const shown = groupedMatchesForCustomer(c, properties, "u1").own;
    assert.equal(shown.length, MAX_DISPLAY_PROPERTY_MATCHES);

    const { ownKeys } = computeMatchPairKeys({ customers: [c], properties, userId: "u1" });
    assert.equal(ownKeys.length, total);
    const hidden = properties.filter((p) => !shown.some((s) => s.id === p.id));
    assert.equal(hidden.length, 3);
    for (const p of hidden) {
      assert.ok(ownKeys.includes(`c::${p.id}`));
      // 매물 상세에서는 같은 쌍이 그대로 보인다
      assert.equal(groupedMatchesForProperty(p, [c], "u1").own.length, 1);
    }
  });
});

describe("1-보완: 입주 가능 기간 만료·희망 기간 비교", () => {
  const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${dd}`;
  };
  const ok = (c: Partial<Customer>, p: Partial<ListedProperty>) =>
    propertyMatchesCustomer(cust("c", c), prop("p", p));
  const both = (c: Partial<Customer>, p: Partial<ListedProperty>) => {
    const cc = cust("c", c);
    const pp = prop("p", p);
    const a = propertyMatchesCustomer(cc, pp);
    assert.equal(findMatchingProperties(cc, [pp]).length === 1, a);
    assert.equal(findMatchingCustomers(pp, [cc]).length === 1, a);
    assert.equal(
      computeMatchPairKeys({ customers: [cc], properties: [pp], userId: "u1" }).ownKeys.length === 1,
      a
    );
    return a;
  };

  it("시작일만 지난 종료일 없는 매물은 유지되고 미래 희망 입주일에도 매칭", () => {
    const p = { moveInFrom: day(-10) };
    assert.equal(both({}, p), true);
    assert.equal(both({ moveInFrom: day(60) }, p), true);
    assert.equal(both({ moveInFrom: day(60), moveInTo: day(90) }, p), true);
  });

  it("시작일이 지났고 종료일이 남은 매물은 유지, 희망일이 종료일 이후면 제외", () => {
    const p = { moveInFrom: day(-10), moveInTo: day(20) };
    assert.equal(both({ moveInFrom: day(5) }, p), true);
    assert.equal(both({ moveInFrom: day(30) }, p), false);
  });

  it("종료일 당일까지 유효하고 다음 날부터 만료", () => {
    assert.equal(both({}, { moveInFrom: day(-10), moveInTo: day(0) }), true);
    assert.equal(both({}, { moveInFrom: day(-10), moveInTo: day(-1) }), false);
  });

  it("명시적 단일 입주일은 기존대로 그 날만 의미", () => {
    assert.equal(both({}, { moveInFrom: day(-1), moveInSingle: true }), false);
    assert.equal(both({}, { moveInFrom: day(0), moveInSingle: true }), true);
    assert.equal(both({ moveInFrom: day(60) }, { moveInFrom: day(-10), moveInSingle: true }), false);
  });

  it("공실·협의 가능은 만료 검사에서 기존대로 유지", () => {
    assert.equal(ok({}, { moveInFrom: day(-10), moveInTo: day(-5), moveInVacant: true }), true);
    assert.equal(ok({}, { moveInFrom: day(-10), moveInTo: day(-5), moveInNegotiable: true }), true);
  });
});

describe("2번: 수동 금액 조정", () => {
  it("입력 검증: 공란과 0 구분, 잘못된 값 거부", () => {
    assert.deepEqual(parseAmountBound("", ""), { ok: true, bound: {} });
    assert.deepEqual(parseAmountBound("0", ""), { ok: true, bound: { min: 0 } });
    assert.deepEqual(parseAmountBound("1,000", "2000"), { ok: true, bound: { min: 1000, max: 2000 } });
    for (const [a, b] of [["-1", ""], ["1.5", ""], ["abc", ""], ["99999999999999999999", ""], ["5000", "4000"]]) {
      assert.equal(parseAmountBound(a, b).ok, false, `${a}/${b}`);
    }
  });

  it("고객 상세: 매물 실제 금액이 입력 범위 안(경계 포함), 미입력 금액은 제외", () => {
    const c = cust("c", { deposit: 10000 });
    const filter = { deposit: { min: 5000, max: 13000 } };
    const ids = (ps: ListedProperty[]) =>
      findMatchingProperties(c, ps, { detail: "customer", filter }).map((p) => p.id);
    assert.deepEqual(
      ids([
        prop("a", { deposit: 13000 }),
        prop("b", { deposit: 13001 }),
        prop("c5", { deposit: 5000 }),
        prop("none", { deposit: undefined as unknown as number }),
      ]).sort(),
      ["a", "c5"]
    );
    // 자동 범위(8000~12000) 밖이지만 수동 범위 안인 매물이 나온다
    assert.equal(findMatchingProperties(c, [prop("x", { deposit: 13000 })]).length, 0);
  });

  it("월세는 보증금·월세 두 조정 조건을 모두 충족해야 하고 미조정 항목은 자동 규칙", () => {
    const c = cust("c", { dealType: "월세", deposit: 1000, monthlyRent: 50 });
    const p = (id: string, deposit: number, rent: number) =>
      prop(id, { dealType: "월세", deposit, monthlyRent: rent });
    const m = { detail: "customer" as const, filter: { deposit: { max: 3000 }, monthlyRent: { max: 100 } } };
    assert.deepEqual(
      findMatchingProperties(c, [p("ok", 3000, 100), p("rentOut", 1000, 101), p("depOut", 3001, 50)], m).map((x) => x.id),
      ["ok"]
    );
    // 월세만 조정하면 보증금은 자동 범위(800~1200) 유지
    const onlyRent = { detail: "customer" as const, filter: { monthlyRent: { max: 100 } } };
    assert.deepEqual(
      findMatchingProperties(c, [p("a", 1000, 100), p("b", 3000, 50)], onlyRent).map((x) => x.id),
      ["a"]
    );
  });

  it("매물 상세: 입력 범위와 고객 희망 범위가 겹치는지, 고객 희망 미입력은 제외", () => {
    const p = prop("p", { deposit: 10000 });
    const filter = { deposit: { min: 13000, max: 14000 } };
    const m = { detail: "property" as const, filter };
    const got = findMatchingCustomers(
      p,
      [
        cust("hit", { deposit: 14000 }),
        cust("range", { deposit: 12000, depositTo: 13000, depositSingle: false }),
        cust("miss", { deposit: 10000 }),
        cust("blank", { deposit: undefined as unknown as number }),
      ],
      m
    ).map((c) => c.id);
    assert.deepEqual(got.sort(), ["hit", "range"]);
  });

  it("수동 조회는 알림 판정에 영향이 없다", () => {
    const c = cust("c", { deposit: 10000 });
    const p = prop("p", { deposit: 13000 });
    const manual = { detail: "customer" as const, filter: { deposit: { max: 14000 } } };
    assert.equal(propertyMatchesCustomer(c, p, manual), true);
    assert.equal(propertyMatchesCustomer(c, p), false);
    assert.equal(
      computeMatchPairKeys({ customers: [c], properties: [p], userId: "u1" }).ownKeys.length,
      0
    );
  });

  it("기본값: 고객 상세는 자동 범위, 매물 상세는 등록 금액을 채운다", () => {
    const cb = customerFilterBasis(cust("c", { dealType: "월세", deposit: 10000, monthlyRent: 50 }));
    assert.deepEqual(cb.deposit.prefill, { min: 8000, max: 12000 });
    assert.deepEqual(cb.monthlyRent?.prefill, { min: 40, max: 70 });
    const pb = propertyFilterBasis(prop("p", { dealType: "월세", deposit: 10000, monthlyRent: 50 }));
    assert.deepEqual(pb.deposit.prefill, { min: 10000, max: 10000 });
    assert.deepEqual(pb.deposit.baseline, { min: 8000, max: 12000 });
    assert.deepEqual(propertyFilterBasis(prop("q", { deposit: undefined as unknown as number })).deposit.prefill, null);
  });

  it("기본 범위를 넓히면 기준·차액 안내(희망 1억 → 최대 1억 3천)", () => {
    const base = customerFilterBasis(cust("c", { deposit: 10000 })).deposit.baseline;
    assert.deepEqual(wideningNotices({ max: 13000 }, base), [
      { side: "max", baseline: 12000, input: 13000, diff: 1000 },
    ]);
    assert.deepEqual(wideningNotices({ min: 8000, max: 12000 }, base), []);
    assert.deepEqual(wideningNotices({ max: 99999 }, null), []);
  });

  it("건별 저장 병합: 나중 변경 우선, 초기화 기록도 유지, 원격 파싱 보존", () => {
    const local = { "customer:a": { filter: null, updatedAt: 200 }, "property:b": { filter: { deposit: { min: 1 } }, updatedAt: 50 } };
    const remote = { "customer:a": { filter: { deposit: { max: 9 } }, updatedAt: 100 }, "property:b": { filter: { deposit: { min: 7 } }, updatedAt: 90 }, "customer:z": { filter: { monthlyRent: { min: 0 } }, updatedAt: 1 } };
    const merged = mergeMatchFilterPrefs(local, remote);
    assert.equal(merged["customer:a"].filter, null);
    assert.deepEqual(merged["property:b"].filter, { deposit: { min: 7 } });
    assert.deepEqual(merged["customer:z"].filter, { monthlyRent: { min: 0 } });

    const parsed = parseRemoteUiPrefs({ hides: {}, matchFilters: { ...remote, bad: { updatedAt: 1 }, "customer:q": { filter: { deposit: { min: 9, max: 1 } }, updatedAt: 3 } } });
    assert.deepEqual(parsed?.matchFilters?.["customer:z"], remote["customer:z"]);
    assert.equal(parsed?.matchFilters?.bad, undefined);
    assert.equal(parsed?.matchFilters?.["customer:q"].filter, null);
    assert.deepEqual(sanitizeMatchFilterPrefs(null), {});
  });
});

describe("무보증 월세 희망·매물 경계", () => {
  const noDepositCustomer = (extra: Partial<Customer> = {}) =>
    cust("nd", { dealType: "월세", deposit: 0, depositTo: 0, depositSingle: true, monthlyRent: 50, monthlyRentTo: 50, ...extra });
  const rentProp = (id: string, deposit: number | undefined, rent = 50) =>
    prop(id, { dealType: "월세", deposit: deposit as number, monthlyRent: rent });

  it("명시한 무보증 고객은 무보증 매물과만 매칭된다(자동 범위 0)", () => {
    const c = noDepositCustomer();
    assert.equal(propertyMatchesCustomer(c, rentProp("zero", 0)), true);
    assert.equal(propertyMatchesCustomer(c, rentProp("some", 1000)), false);
    assert.deepEqual(
      findMatchingProperties(c, [rentProp("a", 0), rentProp("b", 500), rentProp("c", 3000)]).map((p) => p.id),
      ["a"]
    );
  });

  it("0~양수 희망 범위는 실제 경계다", () => {
    const c = noDepositCustomer({ depositTo: 2000, depositSingle: false });
    assert.equal(propertyMatchesCustomer(c, rentProp("zero", 0)), true);
    assert.equal(propertyMatchesCustomer(c, rentProp("mid", 1000)), true);
    assert.equal(propertyMatchesCustomer(c, rentProp("high", 5000)), false);
  });

  it("미입력(숫자 없음)은 기존처럼 조건이 아니고, 양수 희망은 무보증 매물을 제외한다", () => {
    const blank = cust("blank", { dealType: "월세", deposit: undefined, monthlyRent: 50 });
    assert.equal(propertyMatchesCustomer(blank, rentProp("any", 3000)), true);
    const positive = cust("pos", { dealType: "월세", deposit: 1000, depositTo: 1000, monthlyRent: 50, monthlyRentTo: 50 });
    assert.equal(propertyMatchesCustomer(positive, rentProp("zero", 0)), false);
    assert.equal(propertyMatchesCustomer(positive, rentProp("fit", 1000)), true);
  });

  it("매물 상세에서도 같은 판정(양방향)이며 월세액 조건은 유지된다", () => {
    const zeroProp = rentProp("zero", 0, 50);
    const customers = [
      noDepositCustomer({ id: "nd1" } as Partial<Customer>),
      cust("pos", { dealType: "월세", deposit: 1000, depositTo: 1000, monthlyRent: 50, monthlyRentTo: 50 }),
      noDepositCustomer({ id: "nd2", monthlyRent: 300, monthlyRentTo: 300 } as Partial<Customer>),
    ];
    assert.deepEqual(findMatchingCustomers(zeroProp, customers).map((c) => c.id), ["nd1"]);
  });

  it("금액 조정 모달 기준: 무보증 고객·매물은 0을 채우고 전세 0·미입력은 비운다", () => {
    const c = noDepositCustomer();
    assert.deepEqual(customerFilterBasis(c).deposit.prefill, { min: 0, max: 0 });
    assert.deepEqual(customerFilterBasis(c).deposit.baseline, { min: 0, max: 0 });
    assert.deepEqual(propertyFilterBasis(rentProp("z", 0)).deposit.prefill, { min: 0, max: 0 });
    assert.equal(propertyFilterBasis(prop("jeonse0", { dealType: "전세", deposit: 0 })).deposit.prefill, null);
    assert.equal(customerFilterBasis(cust("e", { dealType: "월세", deposit: undefined })).deposit.prefill, null);
  });

  it("양수 보증금 매칭 기존 범위는 그대로다", () => {
    const c = cust("pos2", { dealType: "월세", deposit: 10000, depositTo: 10000, monthlyRent: 50, monthlyRentTo: 50 });
    assert.equal(propertyMatchesCustomer(c, rentProp("in", 12000)), true);
    assert.equal(propertyMatchesCustomer(c, rentProp("out", 13000)), false);
  });
});
