import assert from "node:assert/strict";
import { test } from "node:test";
import { dealBlockColor, detailAmountText, detailBudgetText, networkDetailFacts } from "./customerDetailFormat";
import type { PublicNetworkProperty } from "./publicNetworkMatch";

test("dealBlockColor maps deal types", () => {
  assert.equal(dealBlockColor("월세"), "#2F6F9F");
  assert.equal(dealBlockColor("전세"), "#2D7A6E");
  assert.equal(dealBlockColor("매매"), "#6458A8");
});

test("detailAmountText: 월세/매매/미입력", () => {
  assert.equal(detailAmountText("월세", 10000, 25), "1억 / 25만");
  assert.equal(detailAmountText("매매", 85000, null), "8억 5000만");
  assert.equal(detailAmountText("월세", null, 25), "");
});

test("networkDetailFacts keeps maintenanceFee 0 and omits missing values", () => {
  const p = {
    areaBand: null, roomCount: 2, bathroomCount: null, moveInLabel: null,
    maintenanceFee: 0, parking: null, elevator: false,
  } as unknown as PublicNetworkProperty;
  assert.deepEqual(networkDetailFacts(p), ["방 2", "관리비 0", "엘리베이터 무"]);
});

test("detailBudgetText: 라벨 없이 값만, 단위·범위·미입력 보존", () => {
  const base = { dealType: "월세", depositSingle: true, monthlyRentSingle: true };
  assert.equal(detailBudgetText({ ...base, deposit: 10000, monthlyRent: 25 }), "1억 / 25만");
  assert.equal(detailBudgetText({ dealType: "매매", deposit: 50000 }), "5억");
  assert.equal(detailBudgetText({ dealType: "월세" }), "-");
});
