import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  countByDealFilter,
  dealFilterParam,
  filterByDeal,
  matchesDealFilter,
  parseDealFilter,
} from "./listDealFilter.ts";

const items = [
  { id: "a", dealType: "매매" },
  { id: "b", dealType: "전세" },
  { id: "c", dealType: "월세" },
  { id: "c", dealType: "월세" },
  { id: "d" },
];

describe("listDealFilter", () => {
  it("URL 값 파싱: 잘못된 값·없음은 전체", () => {
    assert.equal(parseDealFilter("sale"), "sale");
    assert.equal(parseDealFilter("jeonse"), "jeonse");
    assert.equal(parseDealFilter("monthly"), "monthly");
    assert.equal(parseDealFilter("x"), "all");
    assert.equal(parseDealFilter(null), "all");
    assert.equal(dealFilterParam("all"), null);
    assert.equal(dealFilterParam("sale"), "sale");
  });

  it("정확 일치만 통과, 미입력은 전체에서만 보인다", () => {
    assert.equal(matchesDealFilter({ dealType: "매매" }, "sale"), true);
    assert.equal(matchesDealFilter({ dealType: "월세" }, "sale"), false);
    assert.equal(matchesDealFilter({}, "monthly"), false);
    assert.equal(matchesDealFilter({}, "all"), true);
    assert.deepEqual(filterByDeal(items, "jeonse").map((i) => i.id), ["b"]);
  });

  it("건수는 중복 id 를 한 번만 센다", () => {
    assert.deepEqual(countByDealFilter(items), { all: 4, sale: 1, jeonse: 1, monthly: 1 });
  });
});
