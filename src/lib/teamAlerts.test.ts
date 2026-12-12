import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  ensureTeamAlertsUser,
  formatOwnMatchBadgeLabel,
  formatSiteMatchBadgeLabel,
  getListCardAlertBadges,
  getTeamAlertsSnapshot,
  applyAlertStateFromRemote,
  matchPairKey,
  syncMatchPairs,
  syncShareIds,
  markShareDetailViewed,
  isShareUnseen,
  getSeenEvents,
} from "./teamAlerts.ts";
import type { MatchEntityKind } from "./matchPools.ts";
import { dropLegacyDemoHideState } from "./teamShareHides.ts";

function mockLocalStorage() {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key) {
      store.delete(key);
    },
    setItem(key, value) {
      store.set(key, value);
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage,
  });
}

describe("teamAlerts match badges", () => {
  beforeEach(() => {
    mockLocalStorage();
    ensureTeamAlertsUser("user-test");
  });

  it("매칭·사이트내 뱃지 라벨에 건수를 붙인다", () => {
    assert.equal(formatOwnMatchBadgeLabel(1), "매칭");
    assert.equal(formatOwnMatchBadgeLabel(3), "매칭 3");
    assert.equal(formatSiteMatchBadgeLabel(1), "사이트내");
    assert.equal(formatSiteMatchBadgeLabel(2), "사이트내 2");
  });

  it("첫 동기화에도 기존 매칭을 미열람으로 뱃지에 반영한다", () => {
    const ownSides = new Map<string, MatchEntityKind>([
      [matchPairKey("c1", "p1"), "customer"],
      [matchPairKey("c1", "p2"), "customer"],
    ]);
    const siteSides = new Map<string, MatchEntityKind>([
      [matchPairKey("c2", "p3"), "customer"],
    ]);
    syncMatchPairs(
      [matchPairKey("c1", "p1"), matchPairKey("c1", "p2")],
      [matchPairKey("c2", "p3")],
      { ownSides, siteSides }
    );

    const customerBadges = getListCardAlertBadges({
      tab: "customers",
      id: "c1",
    });
    assert.equal(
      customerBadges.find((b) => b.kind === "match")?.label,
      "매칭 2"
    );

    const siteBadges = getListCardAlertBadges({
      tab: "customers",
      id: "c2",
    });
    assert.equal(
      siteBadges.find((b) => b.kind === "newMatch")?.label,
      "사이트내"
    );

    const propertyBadges = getListCardAlertBadges({
      tab: "properties",
      id: "p1",
    });
    assert.equal(propertyBadges.find((b) => b.kind === "match"), undefined);
  });

  it("예전 상태에 남은 체험 샘플 알림은 불러올 때 제거하고 일반 항목은 보존한다", () => {
    ensureTeamAlertsUser("user-legacy-demo");
    const demoPair = matchPairKey("demo_cust_1", "demo_prop_1");
    const realPair = matchPairKey("c-real", "p-real");
    const base = getTeamAlertsSnapshot();
    applyAlertStateFromRemote({
      ...base,
      knownMatch: [demoPair, realPair],
      unseenMatchCustomer: [demoPair, realPair],
      knownShare: { ...base.knownShare, properties: ["demo_prop_1", "p-real", "demo_prop_real"] },
      unseenShare: { ...base.unseenShare, properties: ["demo_prop_1", "p-real"], navi: ["demo_sch_1"] },
      alertSince: {
        [`match:pair:${demoPair}`]: 1,
        "match:c:demo_cust_1": 4,
        "share:properties:demo_prop_1": 2,
        "share:properties:p-real": 3,
      },
      preserveDemoMatchAlerts: true,
    } as Parameters<typeof applyAlertStateFromRemote>[0]);

    const snap = getTeamAlertsSnapshot() as ReturnType<typeof getTeamAlertsSnapshot> & {
      preserveDemoMatchAlerts?: unknown;
    };
    assert.deepEqual(snap.knownMatch, [realPair]);
    assert.deepEqual(snap.unseenMatchCustomer, [realPair]);
    assert.deepEqual(snap.knownShare.properties, ["p-real", "demo_prop_real"]); // 비슷한 정상 ID 는 보존
    assert.deepEqual(snap.unseenShare.properties, ["p-real"]);
    assert.deepEqual(snap.unseenShare.navi, []);
    assert.equal(snap.preserveDemoMatchAlerts, undefined);
    assert.deepEqual(Object.keys(snap.alertSince).filter((k) => k.includes("demo_")), []);
    assert.equal(snap.alertSince["share:properties:p-real"], 3);

    // 멱등 — 같은 상태를 다시 적용해도 결과가 같고, 정상 ID 에 샘플 문자열이 들어 있어도 지우지 않는다
    const lookalike = matchPairKey("my-demo_cust_1-x", "p-real");
    applyAlertStateFromRemote({ ...snap, knownMatch: [...snap.knownMatch, lookalike] });
    applyAlertStateFromRemote(getTeamAlertsSnapshot());
    assert.deepEqual(getTeamAlertsSnapshot().knownMatch, [realPair, lookalike]);
  });

  it("숨김 목록의 샘플 ID 도 정확히 일치할 때만 지운다", () => {
    const next = dropLegacyDemoHideState({
      customers: ["demo_cust_1", "c-real", "demo_cust_real"],
      properties: ["demo_prop_1"],
      schedules: ["demo_sch_1", "demo_sch_prop_1a", "s-real"],
    });
    assert.deepEqual(next, {
      customers: ["c-real", "demo_cust_real"],
      properties: [],
      schedules: ["s-real"],
      customerGens: {},
      propertyGens: {},
    });
  });
});

describe("고객·매물 상세 팀공유 확인", () => {
  beforeEach(() => {
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser("member-detail");
    syncShareIds("customers", []);
    syncShareIds("properties", []);
  });
  const shared = (id: string) => ({ id, createdBy: "team-owner", workspaceShared: true });
  it("확인한 항목만 신규 상태를 해제하고 다른 공유는 유지한다", () => {
    syncShareIds("customers", ["c1", "c2"]);
    syncShareIds("properties", ["p1"]);
    markShareDetailViewed("customers", shared("c1"), "member-detail");
    assert.equal(isShareUnseen("customers", "c1"), false);
    assert.equal(isShareUnseen("customers", "c2"), true);
    assert.equal(isShareUnseen("properties", "p1"), true);
    assert.deepEqual(getSeenEvents().map(e => e.tag), ["share:customers:c1"]);
    markShareDetailViewed("customers", shared("c1"), "member-detail");
    assert.equal(getSeenEvents().length, 1);
    syncShareIds("customers", ["c1", "c2"]);
    assert.equal(isShareUnseen("customers", "c1"), false);
  });
  it("상세가 먼저 열려도 뒤늦은 목록 동기화에 신규 알림이 돌아오지 않는다", () => {
    markShareDetailViewed("properties", shared("p1"), "member-detail");
    syncShareIds("properties", ["p1", "p2"]);
    assert.equal(isShareUnseen("properties", "p1"), false);
    assert.equal(isShareUnseen("properties", "p2"), true);
    assert.ok(getTeamAlertsSnapshot().knownShare.properties.includes("p1"));
    assert.deepEqual(getSeenEvents(), []);
  });
  it("계정 불일치·내 등록·팀공유 아닌 항목은 확인 처리하지 않는다", () => {
    syncShareIds("properties", ["p1"]);
    markShareDetailViewed("properties", shared("p1"), "other-viewer");
    markShareDetailViewed("properties", {...shared("p1"), createdBy:"member-detail"}, "member-detail");
    markShareDetailViewed("properties", {...shared("p1"), workspaceShared:false}, "member-detail");
    assert.equal(isShareUnseen("properties", "p1"), true);
    assert.deepEqual(getSeenEvents(), []);
  });
});
