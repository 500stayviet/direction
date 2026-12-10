import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeSharePushCandidates } from "./serverShareAlertScan.ts";
import { loadForeignSharedEntitiesForUser, resolveAlertDispatchTarget } from "./serverWorkspaceEntities.ts";
import { isForeignTeamItem } from "./teamActionGuard.ts";
import { readFileSync } from "node:fs";
import type { AlertState } from "./teamAlerts.ts";

function emptyAlerts(overrides: Partial<AlertState> = {}): AlertState {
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
    preserveDemoMatchAlerts: false,
    ...overrides,
  };
}

describe("serverShareAlertScan", () => {
  it("shareSeeded 탭에서 known에 없는 foreign만 후보", () => {
    const candidates = computeSharePushCandidates({
      foreign: [
        { id: "p-new", tab: "properties", label: "강동구 매물" },
        { id: "p-old", tab: "properties", label: "기존" },
      ],
      alerts: emptyAlerts({
        shareSeeded: { customers: false, properties: true, navi: false },
        knownShare: {
          customers: [],
          properties: ["p-old"],
          navi: [],
        },
      }),
      hides: { customers: [], properties: [], schedules: [] },
    });
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0]?.entityId, "p-new");
    assert.equal(candidates[0]?.pairKey, "share:properties:p-new");
  });

  it("shareSeeded false 탭은 푸시 후보 없음", () => {
    const candidates = computeSharePushCandidates({
      foreign: [{ id: "p1", tab: "properties", label: "x" }],
      alerts: emptyAlerts(),
      hides: { customers: [], properties: [], schedules: [] },
    });
    assert.equal(candidates.length, 0);
  });

  it("숨김·데모 제외", () => {
    const candidates = computeSharePushCandidates({
      foreign: [
        { id: "demo_x", tab: "properties", label: "demo" },
        { id: "p-hide", tab: "properties", label: "hide" },
        { id: "p-ok", tab: "properties", label: "ok" },
      ],
      alerts: emptyAlerts({
        shareSeeded: { customers: false, properties: true, navi: false },
      }),
      hides: { customers: [], properties: ["p-hide"], schedules: [] },
    });
    assert.deepEqual(
      candidates.map((c) => c.entityId),
      ["p-ok"]
    );
  });
});

// ───── 8-21-5: 본인 등록 팀공유 알림 정합성 (합성 두 계정, 실제 소스 경로 재현) ─────
type Row = {
  id: string;
  user_id: string;
  workspace_id: string;
  created_by: string | null;
  created_by_name: string;
  deleted_at: string | null;
  workspace_shared: boolean;
  payload: Record<string, unknown>;
};
const WS = "ws-1";
const row = (id: string, by: string, shared: boolean, payload: Record<string, unknown>, over: Partial<Row> = {}): Row => ({
  id,
  user_id: by,
  workspace_id: WS,
  created_by: by,
  created_by_name: by,
  deleted_at: null,
  workspace_shared: shared,
  payload,
  ...over,
});

/** workspace_members / customers / listed_properties / schedules 를 eq·is 필터까지 흉내 내는 합성 DB */
function fakeAdmin(data: { members: { user_id: string; workspace_id: string }[]; tables: Record<string, Row[]> }) {
  return {
    from(table: string) {
      const filters: [string, unknown][] = [];
      let nullCol: string | null = null;
      const q = {
        select() { return q; },
        eq(col: string, v: unknown) { filters.push([col, v]); return q; },
        is(col: string) { nullCol = col; return q; },
        async maybeSingle() {
          const rows = data.members.filter((m) => filters.every(([c, v]) => (m as Record<string, unknown>)[c] === v));
          return { data: rows[0] ?? null, error: null };
        },
        then(resolve: (v: unknown) => unknown) {
          const source = (table === "workspace_members" ? data.members : data.tables[table] ?? []) as unknown as Record<string, unknown>[];
          const rows = source.filter(
            (r) => filters.every(([c, v]) => r[c] === v) && (nullCol === null || r[nullCol] === null)
          );
          return resolve({ data: rows, error: null });
        },
      };
      return q;
    },
  } as never;
}

describe("8-21-5 본인 등록 팀공유 알림 대상", () => {
  const members = [
    { user_id: "A", workspace_id: WS },
    { user_id: "B", workspace_id: WS },
    { user_id: "Z", workspace_id: "ws-other" },
    // N 은 팀 없음
  ];
  const tables = {
    customers: [
      row("c-a-shared", "A", true, { name: "A의고객" }),
      row("c-a-off", "A", false, { name: "A비공유" }),
      row("demo_c1", "A", true, { name: "데모" }),
    ],
    listed_properties: [
      row("p-b-shared", "B", true, { address: "B매물" }),
      row("p-b-off", "B", false, { address: "B비공유" }),
      row("p-b-deleted", "B", true, { address: "삭제" }, { deleted_at: "2026-01-01" }),
    ],
    schedules: [
      row("s-a-shared", "A", true, { guestName: "A일정" }),
      // 저장 소유자(user_id)는 B 이지만 등록자(created_by)는 A — A 에게는 본인 등록 건
      row("s-a-by-b-row", "B", true, { guestName: "A가만든B행" }, { created_by: "A" }),
    ],
  };
  const admin = fakeAdmin({ members, tables });

  it("등록자 A 에게는 본인 등록 공유 건이 팀공유 대상 0, 다른 팀원 B 의 공유 건만 1", async () => {
    const foreign = await loadForeignSharedEntitiesForUser(admin, "A");
    assert.deepEqual(
      foreign.map((f) => f.id).sort(),
      ["p-b-shared"] // A 본인(user_id 또는 created_by) 건·공유 OFF·삭제·데모는 모두 제외
    );
  });

  it("다른 팀원 B 에게는 A 의 공유 ON 건만 대상이고 공유 OFF 건은 0", async () => {
    const foreign = await loadForeignSharedEntitiesForUser(admin, "B");
    const ids = foreign.map((f) => f.id).sort();
    assert.deepEqual(ids, ["c-a-shared", "s-a-shared"]); // c-a-off(OFF)·demo 제외, A 가 만든 B행 s-a-by-b-row 는 B 소유 행이라 제외
    assert.ok(!ids.includes("c-a-off"));
  });

  it("팀이 없는 계정·다른 팀 계정에는 대상 0", async () => {
    assert.deepEqual(await loadForeignSharedEntitiesForUser(admin, "N"), []);
    assert.deepEqual((await loadForeignSharedEntitiesForUser(admin, "Z")).map((f) => f.id), []);
  });

  it("푸시 후보도 같은 대상만 — 등록자 0, 팀원 1, 이미 아는 건은 중복 없음", async () => {
    const alerts = emptyAlerts({
      shareSeeded: { customers: true, properties: true, navi: true },
      knownShare: { customers: [], properties: ["p-b-shared"], navi: [] },
    });
    const forA = computeSharePushCandidates({
      foreign: await loadForeignSharedEntitiesForUser(admin, "A"),
      alerts,
      hides: null,
    });
    assert.equal(forA.length, 0); // 이미 known 이고 본인 건은 애초에 대상이 아님
    const forB = computeSharePushCandidates({
      foreign: await loadForeignSharedEntitiesForUser(admin, "B"),
      alerts: emptyAlerts({ shareSeeded: { customers: true, properties: true, navi: true } }),
      hides: null,
    });
    assert.deepEqual(forB.map((c) => c.entityId).sort(), ["c-a-shared", "s-a-shared"]);
  });

  it("클라이언트 동기화 기준(isForeignTeamItem): 본인·소유자 미상은 제외, 타인 등록만 포함", () => {
    assert.equal(isForeignTeamItem("A", "A"), false);
    assert.equal(isForeignTeamItem("B", "A"), true);
    assert.equal(isForeignTeamItem(undefined, "A"), false);
    assert.equal(isForeignTeamItem("A", undefined), false);
  });

  it("즉시 발송은 등록자(actor)에게 팀공유를 보내지 않고 공유 ON 일 때만 보낸다(소스 계약)", () => {
    const src = readFileSync("src/lib/serverAlertDispatch.ts", "utf8");
    assert.match(src, /input\.workspaceShared &&\s+input\.workspaceId &&\s+userId !== input\.actorUserId/);
    const client = readFileSync("src/components/TeamAlertsSync.tsx", "utf8");
    assert.equal((client.match(/isForeignTeamItem\(\w\.createdBy, userId\)/g) ?? []).length, 3); // 고객·매물·일정 모두
  });
});

describe("8-21-5 후속: /api/alerts/dispatch 서버 권한 검증", () => {
  const members = [
    { user_id: "A", workspace_id: WS },
    { user_id: "B", workspace_id: WS },
    { user_id: "Z", workspace_id: "ws-other" },
  ];
  const tables = {
    customers: [
      row("c-a-shared", "A", true, { name: " A의고객 " }),
      row("c-a-off", "A", false, { name: "A비공유" }),
      row("c-z", "Z", true, { name: "Z고객" }, { workspace_id: "ws-other" }),
      row("c-a-deleted", "A", true, { name: "삭제" }, { deleted_at: "2026-01-01" }),
      // 팀 없는 N 의 본인 행
      row("c-n", "N", false, { name: "N고객" }, { workspace_id: null as unknown as string }),
    ],
    listed_properties: [row("p-a", "A", true, { address: "서울 A동", roomType: "원룸" })],
    schedules: [row("s-a", "A", true, { guestName: "", title: "방문" })],
  };
  const admin = fakeAdmin({ members, tables });

  it("본인 공유 행은 저장된 워크스페이스·공유 상태·이름으로 확정한다", async () => {
    assert.deepEqual(await resolveAlertDispatchTarget(admin, "A", "customer", "c-a-shared"), {
      entityId: "c-a-shared",
      tab: "customers",
      label: "A의고객",
      workspaceId: WS,
      workspaceShared: true,
      ownerUserIds: ["A"],
    });
    const p = await resolveAlertDispatchTarget(admin, "A", "property", "p-a");
    assert.equal(p?.label, "서울 A동");
    assert.equal(p?.tab, "properties");
    const sch = await resolveAlertDispatchTarget(admin, "A", "schedule", "s-a");
    assert.equal(sch?.label, "방문");
    assert.equal(sch?.tab, "navi");
  });

  it("공유 OFF 행은 요청자가 무엇을 보내든 공유 발송 대상이 아니다", async () => {
    const t = await resolveAlertDispatchTarget(admin, "A", "customer", "c-a-off");
    assert.equal(t?.workspaceShared, false);
  });

  it("다른 팀의 행·존재하지 않는 id·삭제된 행·다른 종류 id 는 발송 대상이 아니다", async () => {
    assert.equal(await resolveAlertDispatchTarget(admin, "A", "customer", "c-z"), null); // 다른 워크스페이스
    assert.equal(await resolveAlertDispatchTarget(admin, "A", "customer", "nope"), null);
    assert.equal(await resolveAlertDispatchTarget(admin, "A", "customer", "c-a-deleted"), null);
    assert.equal(await resolveAlertDispatchTarget(admin, "A", "property", "c-a-shared"), null);
    assert.equal(await resolveAlertDispatchTarget(admin, "", "customer", "c-a-shared"), null);
  });

  it("같은 팀 구성원은 접근하지만 팀 밖 계정은 접근할 수 없다", async () => {
    assert.equal((await resolveAlertDispatchTarget(admin, "B", "customer", "c-a-shared"))?.workspaceId, WS);
    assert.equal(await resolveAlertDispatchTarget(admin, "Z", "customer", "c-a-shared"), null);
    assert.equal(await resolveAlertDispatchTarget(admin, "N", "customer", "c-a-shared"), null);
  });

  it("팀 없는 계정의 본인 행은 본인에게만(워크스페이스 없음·공유 false)", async () => {
    assert.deepEqual(await resolveAlertDispatchTarget(admin, "N", "customer", "c-n"), {
      entityId: "c-n",
      tab: "customers",
      label: "N고객",
      workspaceId: null,
      workspaceShared: false,
      ownerUserIds: ["N"],
    });
  });

  it("공유 OFF 인 타인 행은 같은 팀 구성원도 접근할 수 없다(공유 ON 접근 정책과 동일)", async () => {
    assert.equal(await resolveAlertDispatchTarget(admin, "B", "customer", "c-a-off"), null);
    assert.equal((await resolveAlertDispatchTarget(admin, "A", "customer", "c-a-off"))?.entityId, "c-a-off"); // 본인 행은 가능
  });

  it("created_by 는 접근 권한 근거가 아니다 — 공유 OFF 타인 행의 created_by 가 요청자여도 거부", async () => {
    const forged = fakeAdmin({
      members,
      tables: {
        customers: [row("c-forged", "B", false, { name: "위조" }, { created_by: "A" })], // B 소유·공유 OFF, created_by 만 A
        listed_properties: [],
        schedules: [],
      },
    });
    assert.equal(await resolveAlertDispatchTarget(forged, "A", "customer", "c-forged"), null);
    assert.equal((await resolveAlertDispatchTarget(forged, "B", "customer", "c-forged"))?.entityId, "c-forged"); // 소유자는 가능
  });

  it("수신자 제외 기준: 소유자·등록자 모두 제외 정보에 담긴다", async () => {
    const adminX = fakeAdmin({
      members,
      tables: {
        customers: [row("c-x", "B", true, { name: "x" }, { created_by: "A" })], // 소유 행은 B, 등록자는 A
        listed_properties: [],
        schedules: [],
      },
    });
    const t = await resolveAlertDispatchTarget(adminX, "A", "customer", "c-x");
    assert.deepEqual([...(t?.ownerUserIds ?? [])].sort(), ["A", "B"]);
    const src = readFileSync("src/lib/serverAlertDispatch.ts", "utf8");
    assert.match(src, /!\(input\.ownerUserIds \?\? \[\]\)\.includes\(userId\)/);
  });

  it("같은 id 가 여러 행이면 본인 행을 우선하고, 본인 행이 없는 모호한 경우는 거부한다", async () => {
    const dup = fakeAdmin({
      members: [...members, { user_id: "C", workspace_id: WS }],
      tables: {
        customers: [
          row("dup", "A", true, { name: "A것" }),
          row("dup", "B", true, { name: "B것" }),
        ],
        listed_properties: [],
        schedules: [],
      },
    });
    assert.equal((await resolveAlertDispatchTarget(dup, "A", "customer", "dup"))?.label, "A것"); // 본인 행 우선
    assert.equal(await resolveAlertDispatchTarget(dup, "C", "customer", "dup"), null); // 접근 가능 행이 둘 → 모호
  });

  it("비정상 본문 형식은 500 이 아니라 400 으로 거절한다(소스 계약)", () => {
    const route = readFileSync("src/app/api/alerts/dispatch/route.ts", "utf8");
    assert.match(route, /Array\.isArray\(raw\)/);
    assert.match(route, /typeof body\.entityId === "string"/);
    assert.match(route, /entityId\.length > 128/);
    assert.match(route, /status: 400/);
  });

  it("라우트·클라이언트는 본문의 워크스페이스·공유 상태·이름을 신뢰하지 않는다(소스 계약)", () => {
    const route = readFileSync("src/app/api/alerts/dispatch/route.ts", "utf8");
    assert.match(route, /resolveAlertDispatchTarget\(/);
    assert.ok(!/body\.workspaceId|body\.workspaceShared|body\.label/.test(route));
    assert.match(route, /workspaceId: target\.workspaceId/);
    assert.match(route, /workspaceShared: target\.workspaceShared/);
    assert.match(route, /withApiErrorLog\(/);
    const client = readFileSync("src/lib/immediateAlertDispatch.ts", "utf8");
    assert.match(client, /JSON\.stringify\(\{ entityKind: input\.entityKind, entityId: input\.entityId \}\)/);
  });
});
