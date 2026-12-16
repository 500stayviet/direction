import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  dispatchAllAlertsForUser,
  dispatchAllAlertsForUsers,
  dispatchMatchAlertsForEntity,
} from "./serverAlertDispatch.ts";
import { MatchPoolLoadError } from "./serverWorkspaceEntities.ts";

type Result = { data: unknown; error: unknown };
type Eqs = Record<string, unknown>;
type Calls = { table: string; op: string; eqs: Eqs }[];
type Source = Result | ((eqs: Eqs) => Result);

/** 테이블별 결과를 돌려주는 가짜 admin 클라이언트 — eq 조건을 함수 결과에 전달하고 쓰기 호출은 calls에 기록한다 */
function fakeAdmin(results: Record<string, Source>, calls: Calls) {
  const ok = (data: unknown): Result => ({ data, error: null });
  return {
    from(table: string) {
      let op = "select";
      const eqs: Eqs = {};
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "is", "order", "limit"]) chain[m] = () => chain;
      chain.eq = (k: string, v: unknown) => {
        eqs[k] = v;
        return chain;
      };
      chain.delete = () => {
        op = "delete";
        return chain;
      };
      chain.upsert = () => {
        calls.push({ table, op: "upsert", eqs });
        return Promise.resolve(ok(null));
      };
      const resolve = (): Result => {
        const r = results[table];
        return typeof r === "function" ? r(eqs) : (r ?? ok([]));
      };
      chain.maybeSingle = () => Promise.resolve(resolve());
      chain.then = (f: (r: Result) => unknown, r?: (e: unknown) => unknown) => {
        if (op === "delete") calls.push({ table, op, eqs: { ...eqs } });
        return Promise.resolve(op === "delete" ? ok(null) : resolve()).then(f, r);
      };
      return chain;
    },
  } as never;
}

const ME = "me";
const SUB = { endpoint: "e", p256dh: "p", auth: "a" };
const writes = (calls: Calls) =>
  calls.filter((c) => c.op === "delete" || c.op === "upsert");

describe("serverAlertDispatch — 매칭 풀 조회 실패(strict)", () => {
  it("cron: 워크스페이스 조회 오류면 MatchPoolLoadError — 이력 정리·발송 없음", async () => {
    const calls: Calls = [];
    const admin = fakeAdmin(
      {
        workspace_members: { data: null, error: { message: "x" } },
        push_subscriptions: { data: [SUB], error: null },
        alert_push_log: { data: [{ id: "1", pair_key: "a::b", kind: "own" }], error: null },
        profiles: { data: { ui_prefs: {} }, error: null },
      },
      calls
    );
    await assert.rejects(
      dispatchAllAlertsForUser(admin, ME, "https://x"),
      (e: unknown) => e instanceof MatchPoolLoadError
    );
    assert.equal(writes(calls).length, 0);
  });

  it("cron: 내 행 조회 오류여도 같은 결과 — 발송 이력을 지우지 않는다", async () => {
    const calls: Calls = [];
    const admin = fakeAdmin(
      {
        workspace_members: { data: null, error: null },
        customers: { data: null, error: { message: "x" } },
        listed_properties: { data: [], error: null },
        push_subscriptions: { data: [SUB], error: null },
        alert_push_log: { data: [{ id: "1", pair_key: "a::b", kind: "own" }], error: null },
        profiles: { data: { ui_prefs: {} }, error: null },
      },
      calls
    );
    await assert.rejects(
      dispatchAllAlertsForUser(admin, ME, "https://x"),
      (e: unknown) => e instanceof MatchPoolLoadError
    );
    assert.equal(writes(calls).length, 0);
  });

  it("즉시 발송(엔티티 단위): 풀 조회 실패는 MatchPoolLoadError로 전달된다", async () => {
    const calls: Calls = [];
    const admin = fakeAdmin(
      {
        workspace_members: { data: null, error: { message: "x" } },
        push_subscriptions: { data: [SUB], error: null },
      },
      calls
    );
    await assert.rejects(
      dispatchMatchAlertsForEntity(admin, ME, "c1", "https://x"),
      (e: unknown) => e instanceof MatchPoolLoadError
    );
    assert.equal(writes(calls).length, 0);
  });
});

describe("serverAlertDispatch — 숨김 설정과 로그 정리", () => {
  it("숨김 설정을 읽지 못하면 발송·로그 정리를 모두 보류한다", async () => {
    const calls: Calls = [];
    const admin = fakeAdmin(
      {
        workspace_members: { data: null, error: null },
        customers: { data: [], error: null },
        listed_properties: { data: [], error: null },
        push_subscriptions: { data: [SUB], error: null },
        alert_push_log: { data: [{ id: "1", pair_key: "a::b", kind: "own" }], error: null },
        profiles: { data: null, error: { message: "x" } },
      },
      calls
    );
    const stats = await dispatchAllAlertsForUser(admin, ME, "https://x");
    assert.deepEqual(stats, { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0 });
    assert.equal(writes(calls).length, 0);
  });

  it("정상 조회에서 유효하지 않은 이력은 정리하고, pruneStale=false면 건드리지 않는다", async () => {
    const make = (calls: Calls) =>
      fakeAdmin(
        {
          workspace_members: { data: null, error: null },
          customers: { data: [], error: null },
          listed_properties: { data: [], error: null },
          push_subscriptions: { data: [SUB], error: null },
          alert_push_log: { data: [{ id: "1", pair_key: "a::b", kind: "own" }], error: null },
          profiles: { data: { ui_prefs: {} }, error: null },
        },
        calls
      );

    const pruned: Calls = [];
    await dispatchAllAlertsForUser(make(pruned), ME, "https://x");
    assert.equal(pruned.filter((c) => c.table === "alert_push_log" && c.op === "delete").length, 1);

    const kept: Calls = [];
    await dispatchAllAlertsForUser(make(kept), ME, "https://x", { pruneStale: false });
    assert.equal(writes(kept).length, 0);
  });
});

const row = (over: Record<string, unknown>) => ({
  deleted_at: null,
  workspace_id: "w1",
  workspace_shared: true,
  workspace_share_generation: 1,
  created_by_name: "t",
  ...over,
});

/** u1 의 고객 c1 과, 팀원(u2)이 공유한 매물 p1 이 매칭되는 풀 */
function matchingPoolTables(extra: Record<string, Source> = {}): Record<string, Source> {
  const customerRow = row({
    id: "c1",
    user_id: "u1",
    created_by: "u1",
    workspace_shared: false,
    payload: {
      id: "c1", name: "고객", phone: "01012345678", dealType: "전세",
      depositFrom: 10000, depositTo: 10000, depositSingle: true, roomType: "원룸",
      preferredGus: ["강동구"], preferredDongs: ["강동구|성내동"],
      // T5: 적용 조건(대출·보증보험·주차·엘리베이터)은 고객이 무관을 명시해야 매칭된다
      loanNeeded: "무", insuranceNeeded: "무", parkingType: "무", elevatorNeeded: "무",
      createdBy: "u1", createdAt: "2026-01-01T00:00:00.000Z",
    },
  });
  const propertyRow = row({
    id: "p1",
    user_id: "u2",
    created_by: "u2",
    payload: {
      id: "p1", address: "서울 강동구 성내동 1", dealType: "전세", deposit: 10000, roomType: "원룸",
      // T5: 매물도 적용 조건의 가능·불가가 확인되어야 한다
      loanAvailable: "유", insuranceType: "유", parkingType: "유", elevator: "유",
      createdBy: "u2", createdAt: "2026-01-02T00:00:00.000Z",
    },
  });
  return {
    workspace_members: { data: { workspace_id: "w1" }, error: null },
    customers: (eqs) => ({ data: eqs.user_id === "u1" ? [customerRow] : [], error: null }),
    listed_properties: (eqs) => ({ data: eqs.workspace_id === "w1" ? [propertyRow] : [], error: null }),
    push_subscriptions: { data: [SUB], error: null },
    ...extra,
  };
}

describe("serverAlertDispatch — 숨김 키 보존과 수신자 독립성", () => {
  it("내가 숨긴 팀 매물의 발송 기록은 보존하고, 무효 기록만 정리한다", async () => {
    const calls: Calls = [];
    const admin = fakeAdmin(
      matchingPoolTables({
        alert_push_log: {
          data: [
            { id: "log-hidden", pair_key: "c1::p1", kind: "match" },
            { id: "log-stale", pair_key: "gone::gone", kind: "match" },
          ],
          error: null,
        },
        profiles: {
          data: { ui_prefs: { hides: { properties: ["p1"], propertyGens: { p1: 1 } } } },
          error: null,
        },
      }),
      calls
    );
    const stats = await dispatchAllAlertsForUser(admin, "u1", "https://x");
    assert.deepEqual(stats, { sent: 0, skipped: 0, shareSent: 0, shareSkipped: 0 });
    const deleted = calls.filter((c) => c.table === "alert_push_log" && c.op === "delete");
    assert.deepEqual(deleted.map((c) => c.eqs.id), ["log-stale"]);
  });

  it("숨기지 않았다면 같은 기록은 이미 발송된 것으로 건너뛴다(대조군)", async () => {
    const calls: Calls = [];
    const admin = fakeAdmin(
      matchingPoolTables({
        alert_push_log: {
          data: [{ id: "log-1", pair_key: "c1::p1", kind: "match" }],
          error: null,
        },
        profiles: { data: { ui_prefs: {} }, error: null },
      }),
      calls
    );
    const stats = await dispatchAllAlertsForUser(admin, "u1", "https://x");
    assert.equal(stats.skipped, 1);
    assert.equal(stats.sent, 0);
    assert.equal(calls.filter((c) => c.op === "delete").length, 0);
  });

  it("첫 수신자의 풀 조회가 실패해도 다음 수신자는 계속 처리한다", async () => {
    const calls: Calls = [];
    const tables = matchingPoolTables({
      alert_push_log: (eqs) => ({
        data: eqs.user_id === "u1" ? [{ id: "log-1", pair_key: "c1::p1", kind: "match" }] : [],
        error: null,
      }),
      profiles: { data: { ui_prefs: {} }, error: null },
    });
    // bad 사용자는 워크스페이스 조회가 실패한다
    tables.workspace_members = (eqs) =>
      eqs.user_id === "bad"
        ? { data: null, error: { message: "x" } }
        : { data: { workspace_id: "w1" }, error: null };
    const admin = fakeAdmin(tables, calls);
    const total = await dispatchAllAlertsForUsers(admin, ["bad", "u1"], "https://x");
    assert.equal(total.skippedUsers, 1);
    assert.equal(total.skipped, 1); // u1 은 처리됨(이미 발송된 쌍)
    assert.equal(calls.filter((c) => c.op === "delete").length, 0);
  });
});
