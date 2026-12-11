import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatManReadable,
  formatMoveInRange,
  formatMoveInRangeNoYear,
  getCustomerBudgetLinesCompact,
  getCustomerBudgetListParts,
  getCustomerMoveInListLabel,
} from "./format.ts";

describe("formatManReadable", () => {
  it("억·만원으로 읽기 쉽게 만든다", () => {
    assert.equal(formatManReadable(10000), "1억");
    assert.equal(formatManReadable(14500), "1억 4500만원");
    assert.equal(formatManReadable(15000), "1억 5000만원");
    assert.equal(formatManReadable(15500), "1억 5500만원");
    assert.equal(formatManReadable(5000), "5000만원");
    assert.equal(formatManReadable(200), "200만원");
    assert.equal(formatManReadable(0), "");
  });
});

describe("getCustomerBudgetLinesCompact (고객 목록 카드)", () => {
  it("월세는 [보증금, 월] 조각, 공백 없는 짧은 표기", () => {
    assert.deepEqual(
      getCustomerBudgetLinesCompact({ dealType: "월세", deposit: 11000, monthlyRent: 250 }),
      ["보증금 1억1000만", "월 250만"]
    );
  });
  it("전세·매매는 한 줄, 범위는 ~ 로 잇는다", () => {
    assert.deepEqual(
      getCustomerBudgetLinesCompact({ dealType: "매매", deposit: 111111 }),
      ["매매가 11억1111만"]
    );
    assert.deepEqual(
      getCustomerBudgetLinesCompact({ dealType: "전세", deposit: 10000, depositTo: 15000, depositSingle: false }),
      ["보증금 1억~1억5000만"]
    );
  });
  it("금액이 없으면 빈 줄 목록, 예전 budget 문자열은 그대로", () => {
    assert.deepEqual(getCustomerBudgetLinesCompact({ dealType: "월세" }), []);
    assert.deepEqual(getCustomerBudgetLinesCompact({ dealType: "월세", budget: "협의" }), ["협의"]);
  });
});

describe("목록 카드 전용 표시", () => {
  it("금액 조각은 '원'이 없고 라벨과 값을 나눈다", () => {
    assert.deepEqual(
      getCustomerBudgetListParts({
        dealType: "월세",
        deposit: 5000,
        depositTo: 10000,
        depositSingle: false,
        monthlyRent: 50,
        monthlyRentTo: 70,
        monthlyRentSingle: false,
      }),
      [
        { label: "보증금", value: "5000만~1억" },
        { label: "월", value: "50만~70만" },
      ]
    );
    assert.deepEqual(
      getCustomerBudgetListParts({ dealType: "전세", deposit: 10000, depositTo: 15000, depositSingle: false }),
      [{ label: "보증금", value: "1억~1억5000만" }]
    );
    assert.deepEqual(getCustomerBudgetListParts({ dealType: "월세", budget: "보증금 1000만원 / 월 60만원" }), [
      { label: "", value: "보증금 1000만 / 월 60만" },
    ]);
  });

  it("목록 입주 기간은 연도를 쓰지 않고 상세 기본 포맷은 그대로다", () => {
    assert.equal(formatMoveInRangeNoYear("2026-12-20", "2027-01-10"), "12월 20일 ~ 1월 10일");
    assert.equal(formatMoveInRangeNoYear("2026-12-24", "2026-12-24"), "12월 24일");
    assert.equal(formatMoveInRangeNoYear("2026-12-20"), "12월 20일 ~");
    assert.equal(formatMoveInRangeNoYear(undefined, "2026-12-31"), "~ 12월 31일");
    assert.equal(
      formatMoveInRange("2026-12-20", "2027-01-10"),
      "2026년 12월 20일 ~ 2027년 1월 10일"
    );
    assert.equal(getCustomerMoveInListLabel({ dealType: "매매", nonOccupancy: true }), "비입주");
  });

  it("역순·한쪽만·단일 플래그·레거시 날짜를 계획대로 표시한다", () => {
    assert.deepEqual(
      getCustomerBudgetListParts({ dealType: "전세", deposit: 300, depositTo: 100, depositSingle: false }),
      [{ label: "보증금", value: "100만~300만" }]
    );
    assert.deepEqual(
      getCustomerBudgetListParts({ dealType: "전세", deposit: 100, depositTo: 300, depositSingle: true }),
      [{ label: "보증금", value: "100만" }]
    );
    // 보증금만 저장돼도 월세 0만을 만들지 않는다
    assert.deepEqual(getCustomerBudgetListParts({ dealType: "월세", deposit: 100 }), [
      { label: "보증금", value: "100만" },
    ]);
    // 월세만 있으면 보증금 줄 없이 월세만
    assert.deepEqual(getCustomerBudgetListParts({ dealType: "월세", monthlyRent: 20 }), [
      { label: "월", value: "20만" },
    ]);
    assert.equal(formatMoveInRangeNoYear(undefined, undefined, "2026-12-12"), "12월 12일");
    assert.equal(formatMoveInRangeNoYear(undefined, undefined, "2026년 12월 20일 ~ 2027년 1월 3일"), "12월 20일 ~ 1월 3일");
    assert.equal(formatMoveInRangeNoYear(undefined, undefined, "협의가능"), "협의가능");
  });

  it("끝값만 저장돼도 금액을 보이고 일반 문구의 숫자는 지우지 않는다", () => {
    assert.deepEqual(getCustomerBudgetListParts({ dealType: "월세", depositTo: 300 }), [
      { label: "보증금", value: "300만" },
    ]);
    assert.equal(formatMoveInRangeNoYear(undefined, undefined, "2026년 협의"), "2026년 협의");
  });
});
