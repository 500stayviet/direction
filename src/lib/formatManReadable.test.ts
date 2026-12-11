import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatManReadable, getCustomerBudgetLinesCompact } from "./format.ts";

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
  it("월세는 보증금·월세 두 줄, 공백 없는 짧은 표기", () => {
    assert.deepEqual(
      getCustomerBudgetLinesCompact({ dealType: "월세", deposit: 11000, monthlyRent: 250 }),
      ["보증금 1억1000만원", "월세 250만원"]
    );
  });
  it("전세·매매는 한 줄, 범위는 ~ 로 잇는다", () => {
    assert.deepEqual(
      getCustomerBudgetLinesCompact({ dealType: "매매", deposit: 111111 }),
      ["매매가 11억1111만원"]
    );
    assert.deepEqual(
      getCustomerBudgetLinesCompact({ dealType: "전세", deposit: 10000, depositTo: 15000, depositSingle: false }),
      ["보증금 1억~1억5000만원"]
    );
  });
  it("금액이 없으면 빈 줄 목록, 예전 budget 문자열은 그대로", () => {
    assert.deepEqual(getCustomerBudgetLinesCompact({ dealType: "월세" }), []);
    assert.deepEqual(getCustomerBudgetLinesCompact({ dealType: "월세", budget: "협의" }), ["협의"]);
  });
});
