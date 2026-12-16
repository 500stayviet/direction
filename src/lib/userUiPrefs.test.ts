import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  markMatchNewSeen,
  readMatchExcludesFor,
  readMatchSeenFor,
  reconcileMatchSeen,
  setMatchExcluded,
  ensureMatchFiltersUser,
  getMatchFilter,
  pullAndMergeUiPrefs,
  saveMatchFilter,
  setUiPrefsDepsForTest,
  mergeAlerts,
  mergeHides,
  parseRemoteUiPrefs,
  sameUiPrefs,
  type UiPrefs,
} from "./userUiPrefs.ts";
import {
  applyExternalSnapshot,
  ensureExternalAlertsUser,
  getExternalAlertsSnapshot,
} from "./externalMatchAlerts.ts";
import { ensureTeamAlertsUser, markShareDetailViewed, getTeamAlertsSnapshot, syncMatchPairs, syncShareIds, type AlertState } from "./teamAlerts.ts";
import {
  applyHideStateFromRemote,
  ensureTeamShareHidesUser,
} from "./teamShareHides.ts";

function emptyAlerts(): AlertState {
  return {
    shareSeeded: { customers: false, properties: false, navi: false },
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
}

describe("userUiPrefs merge", () => {
  it("한쪽에서 확인(share)하면 다른 쪽 unseen도 제거", () => {
    const local = emptyAlerts();
    local.knownShare.customers = ["c1"];
    local.unseenShare.customers = ["c1"];

    const remote = emptyAlerts();
    remote.knownShare.customers = ["c1"];
    remote.unseenShare.customers = [];

    const merged = mergeAlerts(local, remote);
    assert.deepEqual(merged.unseenShare.customers, []);
  });

  it("실제 상세 확인을 먼저 기록하면 나중에 수신된 원격 신규 공유도 읽음 유지", () => {
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser("detail-sync-test");
    syncShareIds("properties", []);
    markShareDetailViewed("properties", { id:"p1", createdBy:"owner", workspaceShared:true }, "detail-sync-test");
    const remote = emptyAlerts();
    remote.knownShare.properties = ["p1", "p2"];
    remote.unseenShare.properties = ["p1", "p2"];
    assert.deepEqual(mergeAlerts(getTeamAlertsSnapshot(), remote).unseenShare.properties, ["p2"]);
    ensureTeamAlertsUser(null);
  });

  it("한쪽만 unseen이면 union 유지", () => {
    const local = emptyAlerts();
    local.knownShare.properties = ["p1"];
    local.unseenShare.properties = ["p1"];

    const remote = emptyAlerts();
    remote.knownShare.properties = ["p1"];
    remote.unseenShare.properties = ["p1"];

    const merged = mergeAlerts(local, remote);
    assert.deepEqual(merged.unseenShare.properties, ["p1"]);
  });

  it("숨김 리스트는 합집합", () => {
    const merged = mergeHides(
      { customers: ["a"], properties: [], schedules: [] },
      { customers: [], properties: ["p1"], schedules: [] }
    );
    assert.deepEqual(merged.customers, ["a"]);
    assert.deepEqual(merged.properties, ["p1"]);
  });

  it("sameUiPrefs compares full snapshot", () => {
    const a: UiPrefs = {
      hides: { customers: [], properties: [], schedules: [] },
      alerts: emptyAlerts(),
    };
    const b: UiPrefs = {
      hides: { customers: [], properties: [], schedules: [] },
      alerts: emptyAlerts(),
    };
    assert.equal(sameUiPrefs(a, b), true);
  });
});

describe("userUiPrefs 저장 누락 방지(2-보완)", () => {
  type Deferred = { promise: Promise<void>; resolve: () => void };
  const deferred = (): Deferred => {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => (resolve = r));
    return { promise, resolve };
  };
  const tick = (ms = 25) => new Promise((r) => setTimeout(r, ms));

  let uid = "u1";
  let remote: unknown = null;
  let readGate: Deferred | null = null;
  let writeGate: Deferred | null = null;
  let updates: { id: string; prefs: UiPrefs }[] = [];
  let failWrites = false;
  let failReads = false;
  let reads = 0;

  function setup(user = "u1", remoteValue: unknown = null) {
    uid = user;
    remote = remoteValue;
    readGate = null;
    writeGate = null;
    updates = [];
    failWrites = false;
    failReads = false;
    reads = 0;
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => {
              if (readGate) await readGate.promise;
              reads += 1;
              if (failReads) return { data: null, error: { message: "network down" } };
              return { data: { ui_prefs: remote }, error: null };
            },
          }),
        }),
        update: (payload: { ui_prefs: UiPrefs }) => ({
          eq: async (_col: string, id: string) => {
            updates.push({ id, prefs: payload.ui_prefs });
            const gate = writeGate;
            writeGate = null; // 첫 쓰기만 지연
            if (gate) await gate.promise;
            return failWrites ? { error: { message: "network down" } } : { error: null };
          },
        }),
      }),
    };
    setUiPrefsDepsForTest({
      client: () => client as never,
      userId: () => uid,
      debounceMs: 0,
    });
    for (const fn of [ensureTeamAlertsUser, ensureTeamShareHidesUser, ensureMatchFiltersUser]) {
      fn(null);
      fn(user);
    }
  }

  it("서버 읽기 중 저장한 변경이 읽기 직후 후속 저장으로 반영된다", async () => {
    setup("u1", { hides: { customers: [], properties: [], schedules: [] } });
    readGate = deferred();
    const pull = pullAndMergeUiPrefs();
    saveMatchFilter("customer", "read1", { deposit: { min: 5 } });
    await tick();
    assert.equal(updates.length, 0, "읽는 중에는 쓰지 않는다");
    readGate.resolve();
    await pull;
    await tick();
    assert.ok(updates.length >= 1);
    assert.deepEqual(
      updates[updates.length - 1].prefs.matchFilters?.["customer:read1"]?.filter,
      { deposit: { min: 5 } }
    );
    assert.equal(updates[updates.length - 1].id, "u1");
  });

  it("서버 쓰기 중 저장·초기화한 최신 변경이 후속 저장으로 반영된다", async () => {
    setup("u1");
    const gate = deferred();
    writeGate = gate;
    saveMatchFilter("customer", "write1", { deposit: { min: 1 } });
    await tick();
    assert.equal(updates.length, 1);
    saveMatchFilter("customer", "write1", null); // 쓰기 도중 초기화
    saveMatchFilter("property", "write2", { monthlyRent: { max: 9 } });
    await tick();
    assert.equal(updates.length, 1, "진행 중 쓰기가 끝나기 전에는 겹쳐 보내지 않는다");
    gate.resolve();
    await tick();
    assert.equal(updates.length, 2);
    const last = updates[1].prefs.matchFilters!;
    assert.equal(last["customer:write1"].filter, null, "초기화 기록이 반영된다");
    assert.deepEqual(last["property:write2"].filter, { monthlyRent: { max: 9 } });
    assert.equal(getMatchFilter("customer", "write1"), null);
  });

  it("읽기 직후 병합본 전송이 버려지지 않고 원격 값도 반영된다", async () => {
    setup("u1", {
      matchFilters: { "property:r1": { filter: { deposit: { min: 7 } }, updatedAt: 10 } },
    });
    saveMatchFilter("customer", "c1", { deposit: { max: 3 } });
    updates = []; // 위 저장의 즉시 전송은 제외하고 pull 이후 전송만 본다
    await tick();
    updates = [];
    await pullAndMergeUiPrefs();
    await tick();
    assert.ok(updates.length >= 1, "병합본이 서버로 전송된다");
    const sent = updates[updates.length - 1].prefs.matchFilters!;
    assert.ok(sent["property:r1"] && sent["customer:c1"]);
    assert.deepEqual(getMatchFilter("property", "r1"), { deposit: { min: 7 } });
  });

  it("읽는 중 계정이 바뀌면 이전 계정 값을 새 계정에 섞거나 보내지 않는다", async () => {
    setup("u1", {
      matchFilters: { "customer:u1only": { filter: { deposit: { min: 1 } }, updatedAt: 5 } },
    });
    readGate = deferred();
    const pull = pullAndMergeUiPrefs();
    uid = "u2"; // 로그아웃→다른 계정
    ensureMatchFiltersUser("u2");
    readGate.resolve();
    await pull;
    await tick();
    assert.equal(getMatchFilter("customer", "u1only"), null);
    assert.equal(updates.length, 0);
    saveMatchFilter("customer", "u2own", { deposit: { max: 2 } });
    await tick();
    assert.equal(updates.length, 1);
    assert.equal(updates[0].id, "u2");
    assert.equal(updates[0].prefs.matchFilters?.["customer:u1only"], undefined);
  });

  it("기존 숨김·알림 값을 보존하며 서버 값과 합쳐 보낸다", async () => {
    setup("u1", { hides: { customers: ["h2"], properties: [], schedules: [] } });
    applyHideStateFromRemote({ customers: ["h1"], properties: [], schedules: [] });
    saveMatchFilter("customer", "keep1", { deposit: { min: 1 } });
    await tick();
    await pullAndMergeUiPrefs();
    await tick();
    const last = updates[updates.length - 1].prefs;
    assert.deepEqual(last.hides.customers, ["h1", "h2"]);
    assert.ok(last.alerts);
    assert.ok(last.matchFilters?.["customer:keep1"]);
  });

  it("첫 쓰기 실패 후 편집 없이 재시도: 원격과 병합하고 최신 조정·초기화·기존 설정을 보존", async () => {
    setup("u1", {
      hides: { customers: ["h2"], properties: [], schedules: [] },
      matchFilters: { "property:remote1": { filter: { deposit: { min: 7 } }, updatedAt: 1 } },
    });
    applyHideStateFromRemote({ customers: ["h1"], properties: [], schedules: [] });
    failWrites = true;
    saveMatchFilter("customer", "retry1", { deposit: { min: 1 } });
    await tick(10);
    assert.equal(updates.length, 1, "첫 시도만 있고 즉시 반복하지 않는다");
    saveMatchFilter("customer", "retry1", null); // 장애 중 초기화(재시도 전에 다시 발생한 편집)
    await tick(10);
    failWrites = false; // 네트워크 회복 — 추가 편집 없음
    const before = updates.length;
    await tick(300);
    assert.ok(updates.length > before, "회복 후 자동 재시도로 전송");
    const last = updates[updates.length - 1].prefs;
    assert.equal(last.matchFilters?.["customer:retry1"]?.filter, null, "최신 초기화가 반영");
    assert.deepEqual(last.matchFilters?.["property:remote1"]?.filter, { deposit: { min: 7 } }, "원격 값과 병합");
    assert.deepEqual(last.hides.customers, ["h1", "h2"], "기존 숨김 보존");
    assert.equal(updates[updates.length - 1].id, "u1");
  });

  it("지속 오류에서는 백오프로 간격을 두고 반복한다", async () => {
    setup("u1");
    failWrites = true;
    saveMatchFilter("customer", "down1", { deposit: { min: 1 } });
    await tick(20);
    assert.equal(updates.length, 1);
    await tick(200); // 재시도 간격 40ms→80ms→160ms: 무한·즉시 반복이 아니다
    assert.ok(updates.length >= 2 && updates.length <= 4, `updates=${updates.length}`);
    failWrites = false;
    await tick(500);
    const n = updates.length;
    await tick(300);
    assert.equal(updates.length, n, "성공 후에는 더 보내지 않는다");
    assert.ok(updates[n - 1].prefs.matchFilters?.["customer:down1"]);
  });

  it("첫 설정 조회 실패 뒤에 외부 스냅샷이 와도 백오프 재조회로 기준을 잡고, 정상 준비 뒤 재조회를 멈춘다", async () => {
    setup("u1");
    failReads = true;
    ensureExternalAlertsUser(null);
    await pullAndMergeUiPrefs(); // 실패: 예약할 보류 스냅샷이 아직 없다
    assert.equal(reads, 1);
    // 그 뒤에 스냅샷이 도착 — 기준을 잡지 않고 보류, 재조회를 예약
    assert.equal(applyExternalSnapshot("u1", [{ baseKind: "customer", baseId: "c1", publicId: "nm_p_a" }], () => false, 1), false);
    assert.equal(getExternalAlertsSnapshot("u1").baselineDone, false);
    // 중복 도착해도 예약은 하나(재조회가 폭증하지 않는다)
    applyExternalSnapshot("u1", [{ baseKind: "customer", baseId: "c1", publicId: "nm_p_a" }], () => false, 2);
    await tick(20);
    assert.equal(reads, 1, "백오프 전에는 다시 읽지 않는다");
    failReads = false;
    await tick(150);
    assert.equal(reads, 2, "백오프 뒤 한 번 재조회");
    assert.equal(getExternalAlertsSnapshot("u1").baselineDone, true);
    await tick(400);
    assert.equal(reads, 2, "정상 준비 뒤에는 더 읽지 않는다");
    ensureExternalAlertsUser(null);
  });

  it("재시도 전에 계정이 바뀌면 다른 계정으로 보내지 않는다", async () => {
    setup("u1");
    failWrites = true;
    saveMatchFilter("customer", "only-u1", { deposit: { min: 1 } });
    await tick(10);
    assert.equal(updates.length, 1);
    failWrites = false;
    uid = "u2";
    for (const fn of [ensureTeamAlertsUser, ensureTeamShareHidesUser, ensureMatchFiltersUser]) fn("u2");
    await tick(300);
    assert.equal(updates.length, 1, "u2로 u1의 변경이 전송되지 않는다");
    assert.equal(getMatchFilter("customer", "only-u1"), null);
  });

  it("제외·신규 기록도 같은 계정별 저장·병합 경로로 저장되고 실행 취소가 최신으로 반영된다", async () => {
    setup("u1", {
      matchExcludes: { "cx::px": { excluded: true, updatedAt: 1 } },
      matchSeen: { "customer:cx": { sig: "auto", known: ["p1"], unseen: [], updatedAt: 1 } },
    });
    readMatchSeenFor("u1");
    readMatchExcludesFor("u1");
    reconcileMatchSeen("customer:d1", "auto", ["a"]);
    reconcileMatchSeen("customer:d1", "auto", ["a", "b"]); // b 신규
    setMatchExcluded("c9", "p9", true);
    await tick(10);
    let last = updates[updates.length - 1].prefs;
    assert.deepEqual(last.matchSeen?.["customer:d1"].unseen, ["b"]);
    assert.equal(last.matchExcludes?.["c9::p9"].excluded, true);
    markMatchNewSeen("customer:d1", "b");
    setMatchExcluded("c9", "p9", false); // 실행 취소
    await tick(10);
    last = updates[updates.length - 1].prefs;
    assert.deepEqual(last.matchSeen?.["customer:d1"].unseen, []);
    assert.equal(last.matchExcludes?.["c9::p9"].excluded, false);
    await pullAndMergeUiPrefs();
    await tick(10);
    last = updates[updates.length - 1].prefs;
    assert.equal(last.matchExcludes?.["cx::px"].excluded, true, "원격 제외 병합");
    assert.equal(last.matchExcludes?.["c9::p9"].excluded, false, "취소 기록 유지");
    assert.ok(last.matchSeen?.["customer:cx"], "원격 신규 기록 병합");
  });
});

describe("본인 쌍 반대 상세 읽음(U2)", () => {
  const mockStorage = () => {
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    };
  };
  const K = "c1::p1";

  // 앞선 테스트의 deps·저장소 상태에 기대지 않고 단독 실행되도록 직접 준비·정리한다
  beforeEach(() => {
    mockStorage();
    setUiPrefsDepsForTest({ client: () => ({}) as never, userId: () => null, debounceMs: 0 });
    ensureTeamAlertsUser(null);
  });
  afterEach(() => {
    setUiPrefsDepsForTest(null);
    ensureTeamAlertsUser(null);
  });

  it("본인 쌍은 고객 상세에서 읽으면 매물 상세 기록도 읽음 처리하고 재방문 시 되살아나지 않는다", () => {
    mockStorage();
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser("u-u2");
    readMatchSeenFor("u-u2");
    syncMatchPairs([], [], { ownSides: new Map(), siteSides: new Map(), ownMutual: new Set() });
    syncMatchPairs([K], [], {
      ownSides: new Map([[K, "customer" as const]]),
      siteSides: new Map(),
      ownMutual: new Set([K]),
    });
    reconcileMatchSeen("customer:c1", "auto", []);
    reconcileMatchSeen("property:p1", "auto", []);
    reconcileMatchSeen("customer:c1", "auto", ["p1"]); // 신규
    reconcileMatchSeen("property:p1", "auto", ["c1"]); // 신규
    markMatchNewSeen("customer:c1", "p1");
    const seen = readMatchSeenFor("u-u2");
    assert.deepEqual(seen["customer:c1"].unseen, []);
    assert.deepEqual(seen["property:p1"].unseen, []);
    reconcileMatchSeen("property:p1", "auto", ["c1"]);
    assert.deepEqual(readMatchSeenFor("u-u2")["property:p1"].unseen, []);
  });

  it("반대 상세 기록에 아직 없는 ID는 known에 넣어 재방문해도 신규가 아니다", () => {
    mockStorage();
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser("u-u2b");
    readMatchSeenFor("u-u2b");
    syncMatchPairs([], [], { ownSides: new Map(), siteSides: new Map(), ownMutual: new Set() });
    syncMatchPairs([K], [], {
      ownSides: new Map([[K, "customer" as const]]),
      siteSides: new Map(),
      ownMutual: new Set([K]),
    });
    reconcileMatchSeen("customer:c1", "auto", ["x"]);
    reconcileMatchSeen("customer:c1", "auto", ["x", "p1"]);
    reconcileMatchSeen("property:p1", "auto", ["other"]); // c1 아직 없음
    markMatchNewSeen("customer:c1", "p1");
    reconcileMatchSeen("property:p1", "auto", ["other", "c1"]);
    assert.deepEqual(readMatchSeenFor("u-u2b")["property:p1"].unseen, []);
  });

  it("본인 쌍이 아니면 반대 상세 기록은 건드리지 않는다", () => {
    mockStorage();
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser("u-u2c");
    readMatchSeenFor("u-u2c");
    syncMatchPairs([], [], { ownSides: new Map(), siteSides: new Map(), ownMutual: new Set() });
    syncMatchPairs([K], [], { ownSides: new Map([[K, "customer" as const]]), siteSides: new Map(), ownMutual: new Set() });
    reconcileMatchSeen("customer:c1", "auto", []);
    reconcileMatchSeen("customer:c1", "auto", ["p1"]);
    reconcileMatchSeen("property:p1", "auto", []);
    reconcileMatchSeen("property:p1", "auto", ["c1"]);
    markMatchNewSeen("customer:c1", "p1");
    assert.deepEqual(readMatchSeenFor("u-u2c")["property:p1"].unseen, ["c1"]);
  });
});

describe("외부 협업 알림 설정(ui_prefs)", () => {
  it("원격 값을 검증해 읽고 기존 설정은 그대로 보존한다", () => {
    const parsed = parseRemoteUiPrefs({
      hides: { customers: ["h1"], properties: [], schedules: [] },
      matchExcludes: {},
      externalAlerts: { baselineDone: true, known: ["customer:c1:nm_p_a", 5], read: ["customer:c1:nm_p_a"] },
    });
    assert.ok(parsed);
    assert.deepEqual(parsed.externalAlerts, {
      baselineDone: true,
      known: ["customer:c1:nm_p_a"],
      read: ["customer:c1:nm_p_a"],
      unseen: [],
    });
    assert.deepEqual(parsed.hides.customers, ["h1"]);
  });

  it("값이 없는 원격은 빈 기준으로 취급해 기존 계정 설정을 지우지 않는다", () => {
    const parsed = parseRemoteUiPrefs({ hides: { customers: [], properties: [], schedules: [] } });
    assert.deepEqual(parsed?.externalAlerts, { baselineDone: false, known: [], read: [], unseen: [] });
  });
});
