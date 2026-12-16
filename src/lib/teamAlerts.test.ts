import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  markMatchSeen,
  selectInternalUnseenIds,
  internalUnseenSince,
  isInternalMatchOrderReady,
  setInternalDetailObserved,
  isMatchUnseen,
  countUnseenOwnMatchForCustomer,
  countUnseenOwnMatchForProperty,
  subscribeTeamAlerts,
} from "./teamAlerts.ts";
import { totalUnseenFromState, unseenMatchSummaryFromState } from "./alertCounts.ts";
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

describe("teamAlerts 내부 새 매칭 공통 선택기", () => {
  beforeEach(() => {
    mockLocalStorage();
    ensureTeamAlertsUser("user-select");
  });

  const seed = () => {
    const ownSides = new Map<string, MatchEntityKind>([
      [matchPairKey("c1", "p1"), "customer"],
      [matchPairKey("c1", "p2"), "customer"],
      [matchPairKey("c2", "p1"), "property"],
    ]);
    const siteSides = new Map<string, MatchEntityKind>([[matchPairKey("c1", "p3"), "customer"]]);
    syncMatchPairs(
      [matchPairKey("c1", "p1"), matchPairKey("c1", "p2"), matchPairKey("c2", "p1")],
      [matchPairKey("c1", "p3")],
      { ownSides, siteSides }
    );
  };

  it("내 매칭과 공유 매칭 미확인을 방향별 상대 ID로 합친다", () => {
    seed();
    assert.deepEqual(selectInternalUnseenIds("customers", "c1", "s"), ["p1", "p2", "p3"]);
    assert.deepEqual(selectInternalUnseenIds("properties", "p1", "s"), ["c2"]);
    assert.deepEqual(selectInternalUnseenIds("customers", "c9", "s"), []);
  });

  it("상세 관측은 같은 조건에서만 더하고 같은 쌍은 한 번만 센다", () => {
    seed();
    setInternalDetailObserved("customers", "c1", "s", ["p1", "p9"]);
    assert.deepEqual(selectInternalUnseenIds("customers", "c1", "s"), ["p1", "p2", "p3", "p9"]);
    assert.deepEqual(selectInternalUnseenIds("customers", "c1", "other"), ["p1", "p2", "p3"]);
    setInternalDetailObserved("customers", "c1", "s", []);
    assert.deepEqual(selectInternalUnseenIds("customers", "c1", "s"), ["p1", "p2", "p3"]);
  });

  it("U6 준비 표식 — 캐시 시드가 참이어도 계정별 첫 실제 동기화 전에는 준비 아님, 이후 유지·계정 전환 시 초기화", () => {
    // 캐시에 시드 완료 상태가 남은 계정 — 새 세션에서 첫 syncMatchPairs 전
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser("user-u6-ready");
    syncMatchPairs([], [], { ownSides: new Map(), siteSides: new Map() });
    assert.equal(isInternalMatchOrderReady("user-u6-ready"), true);
    // Node 에는 window 가 없어 persist/loadFromStorage 가 건너뛰므로 재진입 전 상태를 저장해 둔다
    const cachedState = getTeamAlertsSnapshot();
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser("user-u6-ready");
    applyAlertStateFromRemote(cachedState); // 저장소에 matchSeeded=true 가 남아 있는 상황을 재현
    assert.equal(getTeamAlertsSnapshot().matchSeeded, true);
    assert.equal(isInternalMatchOrderReady("user-u6-ready"), false);
    let notified = 0;
    const off = subscribeTeamAlerts(() => { notified += 1; });
    syncMatchPairs([], [], { ownSides: new Map(), siteSides: new Map() });
    off();
    assert.ok(notified > 0); // 첫 투영 때 구독자에게 알린다
    assert.equal(isInternalMatchOrderReady("user-u6-ready"), true);
    assert.equal(isInternalMatchOrderReady("other"), false);
    assert.equal(isInternalMatchOrderReady(null), false);
    ensureTeamAlertsUser("user-u6-ready-b");
    assert.equal(isInternalMatchOrderReady("user-u6-ready"), false);
    assert.equal(isInternalMatchOrderReady("user-u6-ready-b"), false);
  });

  it("U6 발생 시각 — 남은 미확인 중 최근 시각, 읽으면 남은 기준, 시각 없음은 0", () => {
    // 앞선 테스트의 user-select 상태·시각을 물려받지 않도록 독립 계정으로 격리
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser("user-u6-since");
    const realNow = Date.now;
    try {
      const sides = (k: string, s: MatchEntityKind) => new Map<string, MatchEntityKind>([[matchPairKey("c1", k), s]]);
      Date.now = () => 1000;
      syncMatchPairs([matchPairKey("c1", "p1")], [], { ownSides: sides("p1", "customer"), siteSides: new Map() });
      Date.now = () => 5000;
      syncMatchPairs(
        [matchPairKey("c1", "p1"), matchPairKey("c1", "p2")],
        [],
        { ownSides: new Map([...sides("p1", "customer"), ...sides("p2", "customer")]), siteSides: new Map() }
      );
    } finally {
      Date.now = realNow;
    }
    const ids = selectInternalUnseenIds("customers", "c1", "s");
    assert.equal(internalUnseenSince("customers", "c1", ids), 5000);
    assert.equal(internalUnseenSince("customers", "c1", ["p1"]), 1000);
    markMatchSeen("c1", "p2", "customer", false);
    assert.equal(internalUnseenSince("customers", "c1", selectInternalUnseenIds("customers", "c1", "s")), 1000);
    assert.equal(internalUnseenSince("customers", "c1", ["p9"]), 0); // 관측만 된 쌍은 시각 없음
    assert.equal(internalUnseenSince("properties", "p1", ["c9"]), 0);
  });

  it("카드를 열면 해당 쌍만 줄고 다른 건·다른 방향 기록은 그대로다", () => {
    seed();
    setInternalDetailObserved("customers", "c1", "s", ["p9"]);
    markMatchSeen("c1", "p9", "customer", false);
    assert.deepEqual(selectInternalUnseenIds("customers", "c1", "s"), ["p1", "p2", "p3"]);
    markMatchSeen("c1", "p1", "customer", false);
    assert.deepEqual(selectInternalUnseenIds("customers", "c1", "s"), ["p2", "p3"]);
    assert.deepEqual(selectInternalUnseenIds("properties", "p1", "s"), ["c2"]);
  });

  it("상세가 먼저 확인한 쌍은 다음 전역 스캔에서 신규로 되살아나지 않는다", () => {
    markMatchSeen("c5", "p5", "customer", false); // 기록 전에 상세에서 먼저 확인
    const sides = new Map<string, MatchEntityKind>([[matchPairKey("c5", "p5"), "customer"]]);
    syncMatchPairs([], [], { ownSides: new Map(), siteSides: new Map() });
    syncMatchPairs([matchPairKey("c5", "p5")], [], { ownSides: sides, siteSides: new Map() });
    assert.deepEqual(selectInternalUnseenIds("customers", "c5", "s"), []);
  });

  it("전역 스캔 전에 고객 방향을 확인해도 매물 방향의 미확인은 보존한다", () => {
    setInternalDetailObserved("properties", "p5", "s", ["c5"]);
    markMatchSeen("c5", "p5", "customer");
    assert.deepEqual(selectInternalUnseenIds("properties", "p5", "s"), ["c5"]);
    const sides = new Map<string, MatchEntityKind>([[matchPairKey("c5", "p5"), "property"]]);
    syncMatchPairs([matchPairKey("c5", "p5")], [], { ownSides: sides, siteSides: new Map() });
    assert.deepEqual(selectInternalUnseenIds("properties", "p5", "s"), ["c5"]);
    assert.deepEqual(selectInternalUnseenIds("customers", "c5", "s"), []);
  });

  it("계정이 바뀌면 관측을 버린다", () => {
    seed();
    setInternalDetailObserved("customers", "c1", "s", ["p9"]);
    ensureTeamAlertsUser("user-other");
    assert.deepEqual(selectInternalUnseenIds("customers", "c1", "s"), []);
  });
});

describe("teamAlerts 본인 소유 쌍 양방향 표시(U2)", () => {
  const K = matchPairKey("c1", "p1");
  const maps = (side: MatchEntityKind, mutual: string[]) => ({
    ownSides: new Map<string, MatchEntityKind>([[K, side]]),
    siteSides: new Map<string, MatchEntityKind>(),
    ownMutual: new Set(mutual),
  });
  const cOf = (id: string) => selectInternalUnseenIds("customers", id, "s");
  const pOf = (id: string) => selectInternalUnseenIds("properties", id, "s");

  beforeEach(() => {
    mockLocalStorage();
    ensureTeamAlertsUser("user-u2");
    syncMatchPairs([], [], maps("customer", []));
  });

  it("등록 순서와 무관하게 새 쌍이 양쪽 목록·상세에 같이 표시된다", () => {
    for (const side of ["customer", "property"] as const) {
      ensureTeamAlertsUser(null);
      ensureTeamAlertsUser(`user-u2-${side}`);
      syncMatchPairs([], [], maps(side, []));
      syncMatchPairs([K], [], maps(side, [K]));
      // 저장 원본은 등록 순서에 따른 한쪽만
      const snap = getTeamAlertsSnapshot();
      assert.deepEqual(snap.unseenMatchCustomer, side === "customer" ? [K] : [], side);
      assert.deepEqual(snap.unseenMatchProperty, side === "property" ? [K] : [], side);
      // 표시·조회는 양방향
      assert.deepEqual(cOf("c1"), ["p1"], side);
      assert.deepEqual(pOf("p1"), ["c1"], side);
      assert.ok(isMatchUnseen("c1", "p1", "customer"), side);
      assert.ok(isMatchUnseen("c1", "p1", "property"), side);
      assert.equal(countUnseenOwnMatchForCustomer("c1"), 1, side);
      assert.equal(countUnseenOwnMatchForProperty("p1"), 1, side);
      assert.equal(getListCardAlertBadges({ tab: "customers", id: "c1" }).length, 1);
      assert.equal(getListCardAlertBadges({ tab: "properties", id: "p1" }).length, 1);
      // 전체 합계는 한 쌍당 1건
      assert.equal(totalUnseenFromState(snap), 1, side);
    }
  });

  it("본인 쌍 2개도 전체 합계는 쌍 수와 같다", () => {
    const K2 = matchPairKey("c2", "p2");
    syncMatchPairs([K, K2], [], {
      ownSides: new Map<string, MatchEntityKind>([[K, "customer"], [K2, "property"]]),
      siteSides: new Map(),
      ownMutual: new Set([K, K2]),
    });
    assert.equal(totalUnseenFromState(getTeamAlertsSnapshot()), 2);
    assert.equal(unseenMatchSummaryFromState(getTeamAlertsSnapshot()).matchOwn, 2);
  });

  it("본인 쌍이 아니면(팀원 포함) 기존처럼 나중 등록 쪽에만 표시된다", () => {
    syncMatchPairs([K], [], maps("customer", []));
    assert.deepEqual(cOf("c1"), ["p1"]);
    assert.deepEqual(pOf("p1"), []);
  });

  it("한쪽에서 읽으면 그 쌍만 양쪽에서 해제되고 다른 쌍은 남는다", () => {
    const K2 = matchPairKey("c1", "p2");
    syncMatchPairs([K, K2], [], {
      ownSides: new Map<string, MatchEntityKind>([[K, "customer"], [K2, "property"]]),
      siteSides: new Map(),
      ownMutual: new Set([K, K2]),
    });
    markMatchSeen("c1", "p1", "property");
    assert.deepEqual(cOf("c1"), ["p2"]);
    assert.deepEqual(pOf("p1"), []);
    assert.deepEqual(pOf("p2"), ["c1"]);
    const since = getTeamAlertsSnapshot().alertSince;
    assert.equal(since["match:p:p1"], undefined);
    assert.ok(since["match:c:c1"], "남은 쌍의 고객 시각은 유지");
    assert.equal(getSeenEvents().filter((e) => e.tag === `match:${K}`).length, 1);
  });

  it("이미 읽은 쌍은 재동기화·반복 스캔으로 되살아나지 않는다", () => {
    syncMatchPairs([K], [], maps("customer", [K]));
    markMatchSeen("c1", "p1", "customer");
    syncMatchPairs([K], [], maps("customer", [K]));
    syncMatchPairs([K], [], maps("property", [K]));
    assert.deepEqual(cOf("c1"), []);
    assert.deepEqual(pOf("p1"), []);
  });

  it("기존 한쪽 미확인은 저장 배열을 바꾸지 않고 구독 알림 후 반대쪽에도 표시한다", () => {
    syncMatchPairs([K], [], maps("customer", [])); // 예전 단방향 상태
    assert.deepEqual(pOf("p1"), []);
    let notified = 0;
    const off = subscribeTeamAlerts(() => {
      notified += 1;
    });
    const before = getTeamAlertsSnapshot();
    syncMatchPairs([K], [], maps("customer", [K]));
    off();
    assert.ok(notified >= 1, "표시 키가 바뀌면 구독자에게 알린다");
    assert.deepEqual(getTeamAlertsSnapshot().unseenMatchCustomer, [K]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenMatchProperty, []);
    assert.equal(totalUnseenFromState(before), 1);
    assert.deepEqual(pOf("p1"), ["c1"]);
    assert.deepEqual(cOf("c1"), ["p1"]);
    markMatchSeen("c1", "p1", "customer");
    syncMatchPairs([K], [], maps("customer", [K]));
    assert.deepEqual(pOf("p1"), []);
    assert.deepEqual(cOf("c1"), []);
    assert.equal(totalUnseenFromState(getTeamAlertsSnapshot()), 0);
  });

  it("한쪽 저장 원본이 반대편 상세에서 읽히면 양쪽 저장 배열·알림 시각이 비워진다", () => {
    syncMatchPairs([K], [], maps("property", [K]));
    markMatchSeen("c1", "p1", "customer"); // 저장은 property 쪽, 읽기는 customer 쪽
    const snap = getTeamAlertsSnapshot();
    assert.deepEqual(snap.unseenMatchCustomer, []);
    assert.deepEqual(snap.unseenMatchProperty, []);
    assert.equal(snap.alertSince["match:c:c1"], undefined);
    assert.equal(snap.alertSince["match:p:p1"], undefined);
    assert.equal(isMatchUnseen("c1", "p1", "property"), false);
    assert.equal(countUnseenOwnMatchForProperty("p1"), 0);
  });

  it("사용자 전환 시 본인 쌍 정보가 초기화된다", () => {
    syncMatchPairs([K], [], maps("customer", [K]));
    ensureTeamAlertsUser("user-u2-other");
    syncMatchPairs([], [], maps("customer", []));
    syncMatchPairs([K], [], maps("customer", []));
    assert.deepEqual(pOf("p1"), [], "이전 계정의 본인 쌍 정보를 쓰지 않는다");
    syncMatchPairs([], [], maps("customer", [K]));
    assert.deepEqual(cOf("c1"), []);
    assert.deepEqual(pOf("p1"), []);
  });

  it("사이트내(newMatch) 쌍은 영향 받지 않는다", () => {
    syncMatchPairs([], [], { ownSides: new Map(), siteSides: new Map(), ownMutual: new Set([K]) });
    syncMatchPairs([], [K], {
      ownSides: new Map(),
      siteSides: new Map<string, MatchEntityKind>([[K, "customer"]]),
      ownMutual: new Set([K]),
    });
    assert.deepEqual(cOf("c1"), ["p1"]);
    assert.deepEqual(pOf("p1"), []);
  });
});

// ---------------------------------------------------------------------------
// ALERT-MULTI 2단계 — 공유 세대 단조성·첫 기준·재공유 감지
// ---------------------------------------------------------------------------
import { getShareClaimMeta, getShareGenRecord } from "./teamAlerts.ts";

describe("공유 세대 기반 새 배너 식별(ALERT-MULTI 2단계)", () => {
  const OWNER = "11111111-1111-4111-8111-111111111111";
  const item = (id: string, generation: number | null, ownerId: string | null = OWNER) => ({ id, ownerId, generation });
  let seq = 0;

  beforeEach(() => {
    mockLocalStorage();
    seq += 1;
    ensureTeamAlertsUser(`user-gen-${seq}`);
  });

  it("최초 목록 로드는 과거 공유를 한꺼번에 알림으로 만들지 않고 기준과 세대만 기록한다", () => {
    syncShareIds("customers", [item("c1", 1), item("c2", 3)]);
    const snap = getTeamAlertsSnapshot();
    assert.deepEqual(snap.knownShare.customers, ["c1", "c2"]);
    assert.deepEqual(snap.unseenShare.customers, []);
    assert.equal(getShareGenRecord().customers.c2.g, 3);
    assert.deepEqual(getShareClaimMeta().get("customers:c2"), { ownerId: OWNER, generation: 3 });
  });

  it("같은 세대의 반복 동기화·정상 편집은 새 알림이 아니다", () => {
    syncShareIds("properties", [item("p1", 1)]);
    for (let i = 0; i < 3; i += 1) syncShareIds("properties", [item("p1", 1)]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.properties, []);
  });

  it("새로 나타난 항목은 미확인이 되고 소유자·세대 메타가 붙는다", () => {
    syncShareIds("navi", [item("s1", 1)]);
    syncShareIds("navi", [item("s1", 1), item("s2", 2)]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.navi, ["s2"]);
    assert.deepEqual(getShareClaimMeta().get("navi:s2"), { ownerId: OWNER, generation: 2 });
    assert.ok(getTeamAlertsSnapshot().alertSince["share:navi:s2"]);
  });

  it("사라졌다 보지 못한 사이 재공유(세대 증가)돼도 새 발생 건이 된다 — 확인한 알림은 다시 미확인, 발생 시각 갱신", async () => {
    syncShareIds("customers", [item("c1", 1)]);
    syncShareIds("customers", [item("c1", 1), item("c9", 1)]);
    markShareDetailViewed("customers", { id: "c9", createdBy: "other", workspaceShared: true }, `user-gen-${seq}`);
    const beforeSince = getTeamAlertsSnapshot().alertSince["share:customers:c9"];
    await new Promise((r) => setTimeout(r, 3));
    syncShareIds("customers", [item("c1", 1), item("c9", 2)]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.customers, ["c9"]);
    assert.ok(getTeamAlertsSnapshot().alertSince["share:customers:c9"] > (beforeSince ?? 0));
    assert.equal(getShareGenRecord().customers.c9.g, 2);
  });

  it("세대는 내려가거나 필드가 없는(null) 값으로는 새 알림이 되지 않는다(단조 증가)", () => {
    syncShareIds("customers", [item("c1", 5)]);
    syncShareIds("customers", [item("c1", 4)]);
    syncShareIds("customers", [item("c1", 0)]);
    syncShareIds("customers", [item("c1", null)]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.customers, []);
    assert.equal(getShareGenRecord().customers.c1.g, 5);
  });

  it("기존 문자열 ID 호출과 호환되고, 세대 필드가 없으면 메타 세대는 미확정(null) — 0 과 구분되어 배너 후보가 되지 않는다", () => {
    syncShareIds("customers", ["c1"]);
    syncShareIds("customers", ["c1", "c2"]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.customers, ["c2"], "미확인 배지 동작은 그대로");
    assert.deepEqual(getShareClaimMeta().get("customers:c2"), { ownerId: null, generation: null });
    syncShareIds("customers", ["c1", { id: "c2", ownerId: OWNER }]);
    assert.deepEqual(getShareClaimMeta().get("customers:c2"), { ownerId: OWNER, generation: null }, "세대 필드 없음은 미확정");
  });

  it("서버 행의 기존 공유 세대 0 은 유효한 값이고 0→1 재공유가 새 발생 건이 된다", () => {
    syncShareIds("properties", [item("p1", 0)]);
    assert.deepEqual(getShareClaimMeta().get("properties:p1"), { ownerId: OWNER, generation: 0 });
    assert.equal(getShareGenRecord().properties.p1.g, 0);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.properties, []);
    syncShareIds("properties", [item("p1", 0)]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.properties, [], "같은 세대 0 의 반복은 새 알림이 아니다");
    syncShareIds("properties", [item("p1", 1)]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.properties, ["p1"], "0→1 재공유");
    assert.equal(getShareGenRecord().properties.p1.g, 1);
  });

  it("공유가 해제돼 사라지면 세대 기록과 메타도 지워진다(재공유 시 새 건)", () => {
    syncShareIds("properties", [item("p1", 1)]);
    syncShareIds("properties", []);
    assert.equal(getShareGenRecord().properties.p1, undefined);
    assert.equal(getShareClaimMeta().has("properties:p1"), false);
    syncShareIds("properties", [item("p1", 2)]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.properties, ["p1"]);
  });

  it("완전하지 않은 목록(complete=false)은 기존 미확인·known·알림 시각·세대·메타를 지우지 않고 신규 항목은 계속 감지한다", () => {
    syncShareIds("customers", [item("c1", 1)]);
    syncShareIds("customers", [item("c1", 1), item("c2", 1)]);
    const since = getTeamAlertsSnapshot().alertSince["share:customers:c2"];
    assert.ok(since);
    syncShareIds("customers", [], { complete: false });
    let snap = getTeamAlertsSnapshot();
    assert.deepEqual(snap.knownShare.customers, ["c1", "c2"]);
    assert.deepEqual(snap.unseenShare.customers, ["c2"]);
    assert.equal(snap.alertSince["share:customers:c2"], since);
    assert.equal(getShareGenRecord().customers.c1.g, 1);
    assert.equal(getShareClaimMeta().has("customers:c1"), true);
    syncShareIds("customers", [item("c3", 1)], { complete: false });
    snap = getTeamAlertsSnapshot();
    assert.deepEqual(snap.unseenShare.customers, ["c2", "c3"], "부분 목록에서도 신규 항목은 감지");
    assert.deepEqual(snap.knownShare.customers, ["c1", "c2", "c3"]);
    syncShareIds("customers", [item("c3", 1)]);
    assert.deepEqual(getTeamAlertsSnapshot().knownShare.customers, ["c3"], "완전한 목록에서만 부재 정리");
  });

  it("기준(seed) 전에 받은 불완전 목록은 기준을 잡지 않아 빠진 항목이 나중에 신규로 오인되지 않는다", () => {
    syncShareIds("properties", [item("p2", 1)], { complete: false });
    assert.equal(getTeamAlertsSnapshot().shareSeeded.properties, false);
    syncShareIds("properties", [item("p1", 1), item("p2", 1)]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.properties, []);
  });

  it("메타만 바뀌면 상태 참조를 바꿔 구독자가 후보를 다시 계산하게 하고, 저장된 알림 상태는 그대로다", () => {
    syncShareIds("navi", [item("s1", 1)]);
    syncShareIds("navi", [item("s1", 1)]);
    const before = getTeamAlertsSnapshot();
    let notified = 0;
    const off = subscribeTeamAlerts(() => { notified += 1; });
    syncShareIds("navi", [item("s1", 1, "22222222-2222-4222-8222-222222222222")]);
    off();
    assert.ok(notified >= 1);
    assert.notEqual(getTeamAlertsSnapshot(), before);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.navi, before.unseenShare.navi);
  });

  it("계정이 바뀌면 이전 계정의 선점 메타·세대 기록을 쓰지 않는다", () => {
    syncShareIds("customers", [item("c1", 2)]);
    ensureTeamAlertsUser(`user-gen-other-${seq}`);
    assert.equal(getShareClaimMeta().size, 0);
    assert.deepEqual(getShareGenRecord().customers, {});
  });

  it("세대 기록은 계정별 로컬에 저장되어 새로고침 뒤에도 증가를 감지하고, 일반 알림 상태(ui_prefs 동기화 대상)에는 섞이지 않는다", () => {
    // mockLocalStorage 는 window 없이 localStorage 만 둔다 — 세대 기록 저장은 localStorage 존재만으로 동작해야 한다
    assert.equal(typeof window, "undefined");
    const uid = `user-gen-${seq}`;
    syncShareIds("customers", [item("c1", 1)]);
    const raw = localStorage.getItem(`realty_share_gen_v1:${uid}`);
    assert.ok(raw && JSON.parse(raw).customers.c1.g === 1);
    assert.equal("shareGen" in getTeamAlertsSnapshot(), false);
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser(uid); // 앱 재시작과 같은 복원 — 세대 기록은 계정별 localStorage 에서 돌아온다
    assert.equal(getShareGenRecord().customers.c1.g, 1);
    syncShareIds("customers", [item("c1", 1)]); // 알림 상태는 window 가 없어 복원되지 않으므로 기준만 다시 잡는다
    syncShareIds("customers", [item("c1", 2)]);
    assert.deepEqual(getTeamAlertsSnapshot().unseenShare.customers, ["c1"], "복원된 기록 위에서 세대 증가 감지");
    // 세대 0 도 저장·복원된다
    syncShareIds("properties", [item("p0", 0)]);
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser(uid);
    assert.equal(getShareGenRecord().properties.p0.g, 0);
  });

  it("구 기록에 타임스탬프만 있어도(로컬 시각 이력) 세대 기록·메타로 서버 선점을 대신하지 않는다 — 이관 API 가 없다", () => {
    const src = readFileSync("src/lib/teamAlerts.ts", "utf8");
    assert.doesNotMatch(src, /migrat/i);
    syncShareIds("navi", [item("s1", 1)]);
    const before = JSON.stringify(getTeamAlertsSnapshot().alertSince);
    syncShareIds("navi", [item("s1", 1)]);
    assert.equal(JSON.stringify(getTeamAlertsSnapshot().alertSince), before, "로컬 timestamp 이력은 그대로 보존");
  });
});
