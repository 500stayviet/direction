import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isHiddenByState,
  mergeGens,
  sanitizeGens,
  type HideState,
} from "./teamShareHideGens.ts";
import { mergeHides } from "./userUiPrefs.ts";
import { computeSharePushCandidates } from "./serverShareAlertScan.ts";
import type { AlertState } from "./teamAlerts.ts";

const hid = (customers: string[], customerGens?: Record<string, number>): HideState => ({
  customers,
  properties: [],
  schedules: [],
  customerGens,
});

describe("고객 숨김 세대", () => {
  it("레거시 ID 배열(세대 정보 없음)은 세대 0 — 세대 0 행은 계속 숨김", () => {
    assert.equal(isHiddenByState(hid(["c1"]), "customers", "c1", 0), true);
  });

  it("행 세대가 숨긴 시점보다 크면(재공유) 다시 보인다", () => {
    const h = hid(["c1"], { c1: 1 });
    assert.equal(isHiddenByState(h, "customers", "c1", 1), true);
    assert.equal(isHiddenByState(h, "customers", "c1", 2), false);
  });

  it("레거시 숨김은 세대 1 행(OFF→ON 재공유)을 숨기지 않는다", () => {
    assert.equal(isHiddenByState(hid(["c1"]), "customers", "c1", 1), false);
  });

  it("목록에 없는 id·매물·일정은 세대와 무관", () => {
    assert.equal(isHiddenByState(hid([]), "customers", "x", 0), false);
    const h: HideState = { customers: [], properties: ["p"], schedules: ["s"] };
    assert.equal(isHiddenByState(h, "properties", "p", 0), true);
    assert.equal(isHiddenByState(h, "properties", "p", 99), false);
    assert.equal(isHiddenByState(h, "schedules", "s", 99), true);
  });

  it("세대 병합은 최댓값 — 오래된 원격/로컬이 새 세대를 덮지 못한다", () => {
    assert.deepEqual(mergeGens({ a: 2 }, { a: 1, b: 3 }), { a: 2, b: 3 });
    const merged = mergeHides(hid(["c1"], { c1: 1 }), hid(["c1"], { c1: 3 }));
    assert.deepEqual(merged.customers, ["c1"]);
    assert.equal(merged.customerGens?.c1, 3);
    assert.equal(isHiddenByState(merged, "customers", "c1", 2), true);
    assert.equal(isHiddenByState(merged, "customers", "c1", 4), false);
  });

  it("sanitizeGens 는 잘못된 값을 버린다", () => {
    assert.deepEqual(sanitizeGens({ a: 1.7, b: -1, c: "x", d: 0, e: NaN }), { a: 1 });
    assert.deepEqual(sanitizeGens(null), {});
  });

  it("서버 알림 스캔: 재공유(세대 증가)된 고객은 숨김이어도 후보가 된다", () => {
    const alerts: AlertState = {
      shareSeeded: { customers: true, properties: false, navi: false },
      matchSeeded: false,
      newMatchSeeded: false,
      knownShare: { customers: [], properties: [], navi: [] },
      unseenShare: { customers: [], properties: [], navi: [] },
      knownMatch: [],
      knownNewMatch: [],
      unseenMatchCustomer: [],
      unseenMatchProperty: [],
      unseenNewMatchCustomer: [],
      unseenNewMatchProperty: [],
      alertSince: {},
    };
    const hides = hid(["c1"], { c1: 1 });
    const same = computeSharePushCandidates({
      foreign: [{ id: "c1", tab: "customers", label: "A", generation: 1 }],
      alerts,
      hides,
    });
    assert.equal(same.length, 0);
    const reshared = computeSharePushCandidates({
      foreign: [{ id: "c1", tab: "customers", label: "A", generation: 2 }],
      alerts,
      hides,
    });
    assert.equal(reshared.length, 1);
  });
});
