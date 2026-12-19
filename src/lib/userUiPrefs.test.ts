import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  claimMatchBanner,
  retryMatchBanner,
  isMatchBannerShown,
  seedMatchBannerShown,
  applyRemoteUiPrefs,
  markMatchNewSeen,
  readMatchExcludesFor,
  readMatchSeenFor,
  reconcileMatchSeen,
  setMatchExcluded,
  ensureMatchFiltersUser,
  getMatchFilter,
  pullAndMergeUiPrefs,
  isUiPrefsReady,
  subscribeUiPrefsReady,
  readMatchBannerShown,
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
import { internalBannerKey, mergeBannerShown, pruneBannerShown, sanitizeBannerShown } from "./matchBannerHistory.ts";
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
  /** 조회 ID(계정)별 원격 ui_prefs — u2 조회에 u1 데이터를 돌려주지 않는다 */
  const remotes = new Map<string, unknown>();
  let readGate: Deferred | null = null;
  let writeGate: Deferred | null = null;
  let updates: { id: string; prefs: UiPrefs }[] = [];
  let failWrites = false;
  let failReads = false;
  let reads = 0;

  function setup(user = "u1", remoteValue: unknown = null) {
    uid = user;
    remotes.clear();
    remotes.set(user, remoteValue);
    readGate = null;
    writeGate = null;
    updates = [];
    failWrites = false;
    failReads = false;
    reads = 0;
    const client = {
      from: () => ({
        select: () => ({
          eq: (_col: string, id: string) => ({
            maybeSingle: async () => {
              if (readGate) await readGate.promise;
              reads += 1;
              if (failReads) return { data: null, error: { message: "network down" } };
              return { data: { ui_prefs: remotes.get(id) ?? null }, error: null };
            },
          }),
        }),
        // 실제 조건부 저장 반영: revision 조건이 맞을 때만 저장하고 갱신된 행 목록을 돌려준다
        update: (payload: { ui_prefs: UiPrefs }) => {
          const conds: { col: string; val: string | null }[] = [];
          const chain = {
            eq: (col: string, val: string) => (conds.push({ col, val }), chain),
            is: (col: string, val: null) => (conds.push({ col, val }), chain),
            select: async () => {
              const id = conds.find((c) => c.col === "id")!.val as string;
              updates.push({ id, prefs: payload.ui_prefs });
              const gate = writeGate;
              writeGate = null; // 첫 쓰기만 지연
              if (gate) await gate.promise;
              if (failWrites) return { data: null, error: { message: "network down" } };
              const cond = conds.find((c) => c.col === "ui_prefs->>metaRev");
              const cur = (remotes.get(id) as { metaRev?: string } | null | undefined)?.metaRev ?? null;
              if (cond && cond.val !== cur) return { data: [], error: null };
              remotes.set(id, payload.ui_prefs);
              return { data: [{ id }], error: null };
            },
          };
          return chain;
        },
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
    // 선행 조건부 저장은 이미 병합했으므로, 첫 pull 이후 다른 기기가 c1 없이 새 필터를 저장한 상황을 실제로 주입한다
    const cur = remotes.get("u1") as { matchFilters: Record<string, unknown> };
    remotes.set("u1", {
      ...cur,
      metaRev: "other-device",
      matchFilters: {
        "property:r1": cur.matchFilters["property:r1"],
        "property:r2": { filter: { deposit: { min: 9 } }, updatedAt: 20 },
      },
    });
    await pullAndMergeUiPrefs();
    await tick();
    assert.ok(updates.length >= 1, "병합본이 서버로 전송된다");
    const sent = updates[updates.length - 1].prefs.matchFilters!;
    assert.ok(sent["property:r1"] && sent["customer:c1"] && sent["property:r2"], "로컬·기존·새 원격 필터 모두 포함");
    assert.deepEqual(getMatchFilter("property", "r1"), { deposit: { min: 7 } });
    assert.deepEqual(getMatchFilter("property", "r2"), { deposit: { min: 9 } }, "새 원격 값이 로컬에 반영");
    const server = (remotes.get("u1") as { matchFilters: Record<string, unknown> }).matchFilters;
    assert.ok(server["property:r2"] && server["customer:c1"] && server["property:r1"], "서버 병합본 검증");
  });

  it("읽는 중 계정이 바뀌면 이전 계정 값을 새 계정에 섞거나 보내지 않는다", async () => {
    setup("u1", {
      matchFilters: { "customer:u1only": { filter: { deposit: { min: 1 } }, updatedAt: 5 } },
    });
    readGate = deferred();
    const pull = pullAndMergeUiPrefs();
    uid = "u2"; // 로그아웃→다른 계정
    remotes.set("u2", null); // u2 조회에는 u1 데이터가 아닌 u2 자신의 원격 응답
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

// ─────────────────────────────────────────────
// 상단 매칭 배너 계정별 선점(U5) — 전체 단위 테스트에 포함되도록 이 파일에 둔다
// ─────────────────────────────────────────────
{
type Server = Record<string, unknown> | null;

const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const KEY = internalBannerKey("c1::p1")!;

describe("상단 매칭 배너 계정별 선점(U5)", () => {
  let uid = "b1";
  let server: Server = null;
  let reads = 0;
  let writes: { id: string; payload: Record<string, unknown> }[] = [];
  let failReads = false;
  let failWrites = false;
  /** 다음 쓰기 직전에 다른 기기가 먼저 저장한 상황을 만든다(한 번만) */
  let beforeWrite: (() => void) | null = null;

  const rev = () => (server?.metaRev as string | undefined) ?? null;
  const shownOnServer = () => ((server?.matchBanner as { shown?: Record<string, number> } | undefined)?.shown ?? {});

  function setup(user: string, initial: Server = null) {
    uid = user;
    server = initial;
    reads = 0;
    writes = [];
    failReads = false;
    failWrites = false;
    beforeWrite = null;
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => {
              reads += 1;
              if (failReads) return { data: null, error: { message: "network down" } };
              return { data: { ui_prefs: server }, error: null };
            },
          }),
        }),
        update: (payload: { ui_prefs: Record<string, unknown> }) => {
          const conds: { col: string; val: string | null }[] = [];
          const chain = {
            eq: (col: string, val: string) => (conds.push({ col, val }), chain),
            is: (col: string, val: null) => (conds.push({ col, val }), chain),
            select: async () => {
              await Promise.resolve();
              const hook = beforeWrite;
              beforeWrite = null;
              hook?.();
              writes.push({ id: conds.find((c) => c.col === "id")!.val as string, payload: payload.ui_prefs });
              if (failWrites) return { data: null, error: { message: "network down" } };
              const cond = conds.find((c) => c.col === "ui_prefs->>metaRev");
              if (cond && cond.val !== rev()) return { data: [], error: null };
              server = payload.ui_prefs;
              return { data: [{ id: "x" }], error: null };
            },
          };
          return chain;
        },
      }),
    };
    setUiPrefsDepsForTest({ client: () => client as never, userId: () => uid, debounceMs: 0, retryBaseMs: 30, retryMaxMs: 120 });
    for (const fn of [ensureTeamAlertsUser, ensureTeamShareHidesUser, ensureMatchFiltersUser]) {
      fn(null);
      fn(user);
    }
  }

  afterEach(() => setUiPrefsDepsForTest(null));

  it("다른 기기에서 읽은 매칭은 배너 표시 기록이 없어도 선점하지 않는다", async () => {
    setup("already-read", {
      alerts: { ...emptyAlerts(), matchSeeded: true, knownMatch: ["c1::p1"] },
    });
    assert.equal(await claimMatchBanner("already-read", KEY), "lost");
    assert.equal(writes.length, 0);
  });

  it("최초 1회만 선점하고, 같은 기기 재호출·다른 기기는 이미 표시된 것으로 본다", async () => {
    setup("b-first", { hides: { customers: ["h1"], properties: [], schedules: [] } });
    assert.equal(await claimMatchBanner("b-first", KEY), "won");
    assert.equal(isMatchBannerShown("b-first", KEY), true);
    assert.ok(shownOnServer()[KEY] !== undefined, "서버에 표시 기록 저장");
    assert.deepEqual((server?.hides as { customers: string[] }).customers, ["h1"], "다른 설정은 보존");
    assert.ok(rev(), "revision 갱신");
    assert.equal(await claimMatchBanner("b-first", KEY), "lost", "같은 기기 재호출");
    // 다른 기기(로컬 기록 없음): 서버 기록을 읽어 lost
    setUiPrefsDepsForTest({ client: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ui_prefs: server }, error: null }) }) }) }) }) as never, userId: () => "b-first" });
    assert.equal(await claimMatchBanner("b-first", KEY), "lost");
  });

  it("같은 쌍의 동시 중복 호출은 한 번만 서버에 쓴다", async () => {
    setup("b-dup");
    const [a, b] = await Promise.all([claimMatchBanner("b-dup", KEY), claimMatchBanner("b-dup", KEY)]);
    assert.deepEqual([a, b], ["won", "won"]);
    assert.equal(writes.length, 1);
    assert.equal(reads, 1);
  });

  it("다른 기기가 먼저 같은 쌍을 선점하면 충돌 뒤 재조회해 lost, 표시하지 않는다", async () => {
    setup("b-race");
    beforeWrite = () => {
      server = { metaRev: "other-1", matchBanner: { shown: { [KEY]: 5 } } };
    };
    assert.equal(await claimMatchBanner("b-race", KEY), "lost");
    assert.equal(shownOnServer()[KEY], 5, "다른 기기의 최초 시각 유지");
    assert.equal(isMatchBannerShown("b-race", KEY), true);
  });

  it("다른 기기가 다른 설정만 먼저 저장해도 병합해 재시도하고 그 설정을 지우지 않는다", async () => {
    setup("b-merge", { hides: { customers: ["h1"], properties: [], schedules: [] } });
    beforeWrite = () => {
      server = { ...server, hides: { customers: ["h1", "h9"], properties: [], schedules: [] }, metaRev: "other-2" };
    };
    assert.equal(await claimMatchBanner("b-merge", KEY), "won");
    assert.deepEqual((server?.hides as { customers: string[] }).customers, ["h1", "h9"]);
    assert.ok(shownOnServer()[KEY] !== undefined);
    assert.equal(writes.length, 2, "충돌 1회 후 성공");
  });

  it("읽기·쓰기 오류는 error — 표시 기록을 남기지 않고 나중에 다시 선점할 수 있다", async () => {
    setup("b-err");
    failReads = true;
    assert.equal(await claimMatchBanner("b-err", KEY), "error");
    assert.equal(isMatchBannerShown("b-err", KEY), false);
    failReads = false;
    failWrites = true;
    assert.equal(await claimMatchBanner("b-err", KEY), "error");
    assert.equal(isMatchBannerShown("b-err", KEY), false);
    assert.equal(server, null, "서버 기록 없음");
    failWrites = false;
    assert.equal(await claimMatchBanner("b-err", KEY), "won");
  });

  it("계속 충돌하면 제한된 횟수만 시도하고 error", async () => {
    setup("b-limit");
    const origRev = () => `other-${writes.length}`;
    // 매 쓰기 직전마다 다른 기기가 먼저 저장하는 상황
    let guard = 0;
    const storm = () => {
      guard += 1;
      server = { metaRev: origRev() };
      beforeWrite = storm;
    };
    beforeWrite = storm;
    assert.equal(await claimMatchBanner("b-limit", KEY), "error");
    assert.ok(guard <= 4 && writes.length <= 4, `writes=${writes.length}`);
    assert.equal(isMatchBannerShown("b-limit", KEY), false);
  });

  it("2-C 재시도: 미확인 상태에서 같은 키가 이미 선점돼 있으면 복구 가능(recoverable)이고 서버에 쓰지 않는다", async () => {
    setup("b-retry-rec", { metaRev: "r1", matchBanner: { shown: { [KEY]: 5 } } });
    assert.equal(await retryMatchBanner("b-retry-rec", KEY), "recoverable");
    assert.equal(writes.length, 0, "서버 결과(선점 행)는 바꾸지 않는다");
    assert.equal(shownOnServer()[KEY], 5);
  });

  it("2-C 재시도: 읽음이면 복구 금지(lost) — 원격 선점 기록이 함께 있어도 읽음이 우선", async () => {
    setup("b-retry-read", {
      matchBanner: { shown: { [KEY]: 5 } },
      alerts: { ...emptyAlerts(), matchSeeded: true, knownMatch: ["c1::p1"] },
    });
    assert.equal(await retryMatchBanner("b-retry-read", KEY), "lost");
    assert.equal(writes.length, 0);
  });

  it("2-C 재시도: 조회 실패는 error(보류) — 표시·복구하지 않는다", async () => {
    setup("b-retry-fail", { matchBanner: { shown: { [KEY]: 5 } } });
    failReads = true;
    assert.equal(await retryMatchBanner("b-retry-fail", KEY), "error");
    assert.equal(writes.length, 0);
  });

  it("2-C 재시도: 서버에 키가 없으면(요청이 도달하지 못함) 기존 조건부 선점으로 won", async () => {
    setup("b-retry-won");
    assert.equal(await retryMatchBanner("b-retry-won", KEY), "won");
    assert.ok(shownOnServer()[KEY] !== undefined);
    assert.equal(writes.length, 1);
  });

  it("2-C 재시도: 원격 기록이 재시도보다 먼저 로컬에 병합돼도 최초 호출은 lost(기존 차단 유지), 재시도는 최신 설정을 다시 읽어 복구 가능", async () => {
    setup("b-retry-first", { metaRev: "r1", matchBanner: { shown: { [KEY]: 5 } } });
    assert.equal(await claimMatchBanner("b-retry-first", KEY), "lost", "최초 호출의 중복 차단");
    assert.equal(isMatchBannerShown("b-retry-first", KEY), true, "원격 기록이 로컬에 병합됨");
    const before = reads;
    assert.equal(await retryMatchBanner("b-retry-first", KEY), "recoverable");
    assert.equal(reads, before + 1, "로컬 bannerShown 만 보지 않고 서버를 다시 읽는다");
  });

  it("2-C 재시도: 선점 쓰기 직전 revision 경쟁으로 다른 기기가 먼저 선점한 미확인 건도 recoverable(누락 방지)", async () => {
    setup("b-retry-race", { metaRev: "r1" });
    beforeWrite = () => {
      server = { metaRev: "r2", matchBanner: { shown: { [KEY]: 7 } } };
    };
    assert.equal(await retryMatchBanner("b-retry-race", KEY), "recoverable");
    assert.equal(writes.length, 1, "조건 불일치로 거절된 시도 1회뿐");
    assert.equal(shownOnServer()[KEY], 7, "서버 결과(타 기기 선점)는 그대로");
  });

  it("2-C 재시도: revision 경쟁 뒤 읽음이 확인되면 매 읽기마다 읽음 우선으로 lost", async () => {
    setup("b-retry-race-read", { metaRev: "r1" });
    beforeWrite = () => {
      server = {
        metaRev: "r2",
        matchBanner: { shown: { [KEY]: 7 } },
        alerts: { ...emptyAlerts(), matchSeeded: true, knownMatch: ["c1::p1"] },
      };
    };
    assert.equal(await retryMatchBanner("b-retry-race-read", KEY), "lost");
    assert.equal(writes.length, 1, "조건 불일치로 거절된 시도 1회뿐");
  });

  it("2-C 재시도: 같은 쌍의 동시 재시도는 한 번만 읽는다", async () => {
    setup("b-retry-dup", { matchBanner: { shown: { [KEY]: 5 } } });
    const [a, b] = await Promise.all([retryMatchBanner("b-retry-dup", KEY), retryMatchBanner("b-retry-dup", KEY)]);
    assert.deepEqual([a, b], ["recoverable", "recoverable"]);
    assert.equal(reads, 1);
  });

  it("2-C 재시도: 다른 계정 호출은 error", async () => {
    setup("b-retry-u1");
    assert.equal(await retryMatchBanner("b-retry-other", KEY), "error");
    assert.equal(reads, 0);
  });

  it("계정이 바뀌면 다른 계정 기록을 만들지 않고 error", async () => {
    setup("b-u1");
    assert.equal(await claimMatchBanner("b-other", KEY), "error", "현재 계정과 다른 호출");
    const p = claimMatchBanner("b-u1", KEY);
    uid = "b-u2";
    assert.equal(await p, "error");
    assert.equal(writes.length, 0);
    assert.equal(isMatchBannerShown("b-u2", KEY), false);
  });

  it("일반 설정 저장은 서버의 표시 기록을 지우지 않고 revision 을 갱신한다", async () => {
    setup("b-gen", { metaRev: "r0", matchBanner: { shown: { [KEY]: 7 } } });
    saveMatchFilter("customer", "g1", { deposit: { min: 1 } });
    await tick();
    const last = writes[writes.length - 1].payload;
    assert.deepEqual((last.matchBanner as { shown: Record<string, number> }).shown[KEY], 7);
    assert.ok(last.metaRev && last.metaRev !== "r0");
    assert.ok((last.matchFilters as Record<string, unknown>)["customer:g1"]);
    assert.equal(isMatchBannerShown("b-gen", KEY), true);
  });

  it("일반 저장이 다른 기기의 선점과 충돌하면 읽어 병합해 재시도하고 둘 다 보존한다", async () => {
    setup("b-conf", { hides: { customers: ["h2"], properties: [], schedules: [] } });
    beforeWrite = () => {
      server = {
        ...server,
        hides: { customers: ["h2", "h3"], properties: [], schedules: [] },
        metaRev: "other-3",
        matchBanner: { shown: { [KEY]: 9 } },
      };
    };
    saveMatchFilter("customer", "c9", { deposit: { max: 4 } });
    await tick(120);
    assert.ok(writes.length >= 2, "충돌 뒤 재전송");
    assert.deepEqual((server?.hides as { customers: string[] }).customers, ["h2", "h3"]);
    assert.equal(shownOnServer()[KEY], 9, "다른 기기의 표시 기록 보존");
    assert.ok((server?.matchFilters as Record<string, unknown>)["customer:c9"], "일반 저장 반영");
    assert.equal(isMatchBannerShown("b-conf", KEY), true);
  });

  it("선점 직후 일반 저장은 서버를 다시 읽어 병합한 뒤 보낸다(다른 기기 설정 덮어쓰기 방지)", async () => {
    setup("b-after", { hides: { customers: ["a"], properties: [], schedules: [] } });
    assert.equal(await claimMatchBanner("b-after", KEY), "won");
    server = { ...server, hides: { customers: ["a", "z"], properties: [], schedules: [] }, metaRev: "other-4" };
    saveMatchFilter("customer", "after1", { deposit: { min: 2 } });
    await tick(120);
    assert.deepEqual((server?.hides as { customers: string[] }).customers, ["a", "z"]);
    assert.ok(shownOnServer()[KEY] !== undefined);
  });

  it("기존 로컬 표시 이력 변환분은 즉시 표시됨으로 보고 서버에 저장한다", async () => {
    setup("b-seed");
    seedMatchBannerShown("b-seed", { [KEY]: 3 });
    assert.equal(isMatchBannerShown("b-seed", KEY), true);
    assert.equal(await claimMatchBanner("b-seed", KEY), "lost");
    await tick(100);
    assert.equal(shownOnServer()[KEY], 3);
    // 이미 있는 값을 다시 시드해도 저장 루프가 생기지 않는다
    const n = writes.length;
    seedMatchBannerShown("b-seed", { [KEY]: 3 });
    await tick(80);
    assert.equal(writes.length, n);
  });

  it("pull 은 서버 표시 기록을 합쳐 반영하고 로컬에만 있는 기록은 저장 대상으로 남긴다", async () => {
    setup("b-pull", { metaRev: "r1", matchBanner: { shown: { [internalBannerKey("c2::p2")!]: 4 } } });
    seedMatchBannerShown("b-pull", { [KEY]: 6 });
    await tick(80);
    await pullAndMergeUiPrefs();
    await tick(40);
    assert.equal(isMatchBannerShown("b-pull", internalBannerKey("c2::p2")!), true);
    assert.equal(shownOnServer()[KEY], 6);
    assert.equal(shownOnServer()[internalBannerKey("c2::p2")!], 4);
  });

  it("501번째 표시: 확인 완료 기록만 오래된 것부터 정리하고 미확인·일시 누락 쌍은 보호한다", () => {
    const shown: Record<string, number> = {};
    for (let i = 1; i <= 501; i += 1) shown[internalBannerKey(`c${i}::p${i}`)!] = i;
    const first = internalBannerKey("c1::p1")!;
    const second = internalBannerKey("c2::p2")!;
    const plain = pruneBannerShown(shown);
    assert.equal(Object.keys(plain).length, 500);
    assert.equal(plain[first], undefined, "보호 대상이 없으면 가장 오래된 확인 완료 기록을 정리");
    const guarded = pruneBannerShown(shown, new Set([first]));
    assert.equal(guarded[first], 1, "미확인 첫 쌍은 유지");
    assert.equal(guarded[second], undefined, "다음으로 오래된 확인 완료 기록을 정리");
    assert.equal(Object.keys(guarded).length, 500);
    // 파싱·병합은 유효 ID 를 임의로 지우지 않는다
    assert.equal(Object.keys(sanitizeBannerShown(shown)).length, 501);
    assert.equal(Object.keys(mergeBannerShown(shown, {})).length, 501);
    // 보호 대상이 상한을 넘어도 지우지 않는다
    const all = new Set(Object.keys(shown));
    assert.equal(Object.keys(pruneBannerShown(shown, all)).length, 501);
  });

  it("501건 서버 기록에 새 쌍을 선점: 실제 읽은 쌍만 정리하고, 읽음 확인 없는 쌍은 상한을 넘어도 보존", async () => {
    const initial: Record<string, number> = {};
    const pairs: string[] = [];
    for (let i = 1; i <= 500; i += 1) {
      initial[internalBannerKey(`c${i}::p${i}`)!] = i;
      pairs.push(`c${i}::p${i}`);
    }
    setup("b-501", { metaRev: "r0", matchBanner: { shown: initial } });
    // 읽은 fixture: 500쌍 모두 known 이고 미확인이 아니다(최초 기준 확인)
    syncMatchPairs(pairs, [], { ownSides: new Map(), siteSides: new Map(), ownMutual: new Set() });
    const snap = getTeamAlertsSnapshot();
    assert.equal(snap.knownMatch.length, 500);
    assert.equal(snap.unseenMatchCustomer.length + snap.unseenMatchProperty.length, 0);
    assert.equal(await claimMatchBanner("b-501", KEY), "lost", "이미 기록된 쌍");
    const fresh = internalBannerKey("c999::p999")!;
    assert.equal(await claimMatchBanner("b-501", fresh), "won");
    const onServer = shownOnServer();
    assert.equal(Object.keys(onServer).length, 500);
    assert.ok(onServer[fresh] !== undefined);
    assert.equal(onServer[KEY], undefined, "가장 오래된 읽음 확인 기록만 정리");
  });

  it("읽음 확인이 없는(아직 모르는) 쌍은 501건이어도 선점 저장에서 지우지 않는다", async () => {
    const initial: Record<string, number> = {};
    for (let i = 1; i <= 500; i += 1) initial[internalBannerKey(`c${i}::p${i}`)!] = i;
    setup("b-501-unknown", { metaRev: "r0", matchBanner: { shown: initial } });
    const fresh = internalBannerKey("c999::p999")!;
    assert.equal(await claimMatchBanner("b-501-unknown", fresh), "won");
    const onServer = shownOnServer();
    assert.equal(Object.keys(onServer).length, 501, "known 정보가 없으므로 어느 것도 읽음으로 간주하지 않는다");
    assert.ok(onServer[KEY] !== undefined);
  });

  it("비어 있는 로컬에서 미확인 501쌍·표시 기록 501건 원격을 읽어도 자르지 않고 재저장 루프도 없다", async () => {
    const shown: Record<string, number> = {};
    const pairs: string[] = [];
    for (let i = 1; i <= 501; i += 1) {
      shown[internalBannerKey(`c${i}::p${i}`)!] = i;
      pairs.push(`c${i}::p${i}`);
    }
    const alerts = {
      ...getTeamAlertsSnapshot(),
      matchSeeded: true,
      knownMatch: [...pairs].sort(),
      unseenMatchCustomer: [...pairs].sort(),
    };
    setup("b-pull501", { metaRev: "r0", alerts, matchBanner: { shown } });
    await pullAndMergeUiPrefs();
    await tick(80);
    assert.equal(Object.keys(readMatchBannerShown("b-pull501")).length, 501, "수신·병합 단계에서 절단하지 않는다");
    assert.ok(isMatchBannerShown("b-pull501", KEY), "미확인 첫 쌍 유지");
    assert.equal(Object.keys(shownOnServer()).length, 501);
    const n = writes.length;
    await tick(120);
    assert.equal(writes.length, n, "재저장 루프 없음");
    // 새 쌍 선점 후에도 미확인 501쌍은 서버에서 사라지지 않는다
    const fresh = internalBannerKey("c999::p999")!;
    assert.equal(await claimMatchBanner("b-pull501", fresh), "won");
    const onServer = shownOnServer();
    assert.equal(Object.keys(onServer).length, 502);
    assert.ok(onServer[KEY] !== undefined);
  });

  it("다른 계정의 표시 기록·알림은 현재 계정의 보호 대상이 되지 않는다", async () => {
    const other: Record<string, number> = {};
    for (let i = 1; i <= 500; i += 1) other[internalBannerKey(`o${i}::q${i}`)!] = i;
    setup("b-own-a", { metaRev: "r0", matchBanner: { shown: other } });
    const pairs = Array.from({ length: 500 }, (_, i) => `o${i + 1}::q${i + 1}`);
    syncMatchPairs(pairs, [], { ownSides: new Map(), siteSides: new Map(), ownMutual: new Set() });
    // 계정 전환: 새 계정은 자기 서버 기록(비어 있음)만 본다
    setup("b-own-b", { metaRev: "r1" });
    const k = internalBannerKey("c1::p1")!;
    assert.equal(await claimMatchBanner("b-own-b", k), "won");
    assert.deepEqual(Object.keys(shownOnServer()), [k], "다른 계정 기록이 섞이지 않는다");
  });

  it("표시 기록 메타데이터만 바뀐 다른 기기 응답은 본인 push 에코로 버리지 않는다", async () => {
    setup("b-echo");
    saveMatchFilter("customer", "e1", { deposit: { min: 1 } });
    await tick(80);
    const last = writes[writes.length - 1].payload;
    const other = internalBannerKey("c77::p77")!;
    // 본인이 보낸 값과 설정은 같고 표시 기록·revision 만 다른 기기에서 바뀐 응답
    const applied = applyRemoteUiPrefs({ ...last, metaRev: "other-echo", matchBanner: { shown: { [other]: 8 } } });
    assert.equal(applied, false, "일반 설정은 변하지 않음");
    assert.equal(isMatchBannerShown("b-echo", other), true, "다른 기기의 표시 기록 반영");
  });

  describe("첫 서버 설정 병합 준비 상태(APP-FRESH 2)", () => {
    const gate = () => {
      let release!: () => void;
      const p = new Promise<void>((r) => (release = r));
      return { p, release };
    };

    function custom(opts: {
      user: () => string;
      epoch?: () => number;
      respond: (n: number) => Promise<{ data: unknown; error: { message: string } | null }>;
    }) {
      let n = 0;
      const client = {
        from: () => ({
          select: () => ({ eq: () => ({ maybeSingle: () => opts.respond((n += 1)) }) }),
          update: () => {
            const chain = { eq: () => chain, is: () => chain, select: async () => ({ data: [{ id: "x" }], error: null }) };
            return chain;
          },
        }),
      };
      setUiPrefsDepsForTest({ client: () => client as never, userId: opts.user, epoch: opts.epoch, debounceMs: 0, retryBaseMs: 20, retryMaxMs: 60 });
      return () => n;
    }

    afterEach(() => setUiPrefsDepsForTest(null));

    it("성공한 프로필 응답을 병합·반영한 뒤에만 준비를 공개하고 구독자에게 알린다", async () => {
      const g = gate();
      const k = internalBannerKey("c-r1::p-r1")!;
      custom({ user: () => "r1", respond: async () => (await g.p, { data: { ui_prefs: { matchBanner: { shown: { [k]: 5 } }, metaRev: "r" } }, error: null }) });
      let notified = 0;
      const unsub = subscribeUiPrefsReady(() => {
        notified += 1;
        assert.equal(isMatchBannerShown("r1", k), true, "공개 시점에 표시 기록이 이미 병합돼 있다");
      });
      const run = pullAndMergeUiPrefs();
      assert.equal(isUiPrefsReady("r1"), false, "응답 전에는 준비 아님");
      g.release();
      await run;
      unsub();
      assert.equal(isUiPrefsReady("r1"), true);
      assert.equal(notified, 1);
    });

    it("ui_prefs 가 null 인 정상 프로필은 빈 기록으로 준비 인정", async () => {
      custom({ user: () => "r2", respond: async () => ({ data: { ui_prefs: null }, error: null }) });
      await pullAndMergeUiPrefs();
      assert.equal(isUiPrefsReady("r2"), true);
    });

    it("조회 실패·행 없음은 준비가 아니고 같은 백오프로 재조회해 복구되면 준비된다", async () => {
      let mode: "err" | "none" | "ok" = "err";
      const count = custom({
        user: () => "r3",
        respond: async () =>
          mode === "err" ? { data: null, error: { message: "network down" } } : mode === "none" ? { data: null, error: null } : { data: { ui_prefs: null }, error: null },
      });
      await pullAndMergeUiPrefs();
      assert.equal(isUiPrefsReady("r3"), false);
      mode = "none";
      await tick(60);
      assert.equal(isUiPrefsReady("r3"), false, "행 없음은 준비 아님");
      assert.ok(count() >= 2, "백오프 재조회");
      mode = "ok";
      await tick(150);
      assert.equal(isUiPrefsReady("r3"), true);
    });

    it("이전 계정의 늦은 실패만으로 새 계정의 조회를 시작하지 않는다", async () => {
      let user = "r4-old";
      const g = gate();
      const count = custom({
        user: () => user,
        respond: async (n) => {
          if (n !== 1) return { data: { ui_prefs: null }, error: null };
          await g.p;
          return { data: null, error: { message: "offline" } };
        },
      });
      const first = pullAndMergeUiPrefs();
      user = "r4-new";
      g.release();
      await first;
      await tick(65);
      assert.equal(count(), 1);
      assert.equal(isUiPrefsReady(user), false);
      await pullAndMergeUiPrefs();
      assert.equal(isUiPrefsReady(user), true);
    });

    it("늦게 도착한 이전 계정 응답은 새 계정을 준비시키지 않고, 겹쳐 건너뛴 새 세션 조회는 이어서 실행된다", async () => {
      let user = "old";
      const g = gate();
      custom({
        user: () => user,
        respond: async (n) => {
          if (n === 1) await g.p;
          return { data: { ui_prefs: null }, error: null };
        },
      });
      const first = pullAndMergeUiPrefs();
      user = "new";
      await pullAndMergeUiPrefs(); // 진행 중이라 건너뜀
      assert.equal(isUiPrefsReady("new"), false);
      g.release();
      await first;
      assert.equal(isUiPrefsReady("old"), false, "이전 계정 응답은 준비로 인정하지 않는다");
      await tick(30);
      assert.equal(isUiPrefsReady("new"), true, "새 세션 조회가 이어서 완료");
    });

    it("같은 사용자라도 인증 세대가 바뀌면 이전 세대 응답은 준비로 인정하지 않는다", async () => {
      let epoch = 1;
      const g = gate();
      custom({
        user: () => "r6",
        epoch: () => epoch,
        respond: async (n) => {
          if (n === 1) await g.p;
          return { data: { ui_prefs: null }, error: null };
        },
      });
      const first = pullAndMergeUiPrefs();
      epoch = 2;
      await pullAndMergeUiPrefs();
      g.release();
      await first;
      await tick(30);
      assert.equal(isUiPrefsReady("r6"), true, "새 세대의 조회로 준비");
    });
  });
});
}
