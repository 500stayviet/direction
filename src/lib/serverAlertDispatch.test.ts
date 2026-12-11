import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  dispatchAllAlertsForUser,
  dispatchMatchAlertsForEntity,
} from "./serverAlertDispatch.ts";
import { MatchPoolLoadError } from "./serverWorkspaceEntities.ts";

type Result = { data: unknown; error: unknown };
type Calls = { table: string; op: string }[];

/** 테이블별 결과를 돌려주는 가짜 admin 클라이언트 — 쓰기 호출은 calls에 기록한다 */
function fakeAdmin(
  results: Record<string, Result | Result[]>,
  calls: Calls
) {
  const ok = (data: unknown): Result => ({ data, error: null });
  const next = (table: string): Result => {
    const r = results[table];
    if (Array.isArray(r)) return r.length > 1 ? (r.shift() as Result) : r[0];
    return r ?? ok([]);
  };
  return {
    from(table: string) {
      let op = "select";
      const chain: Record<string, unknown> = {};
      const self = () => chain;
      for (const m of ["select", "eq", "is", "order", "limit"]) chain[m] = self;
      chain.delete = () => {
        op = "delete";
        calls.push({ table, op });
        return chain;
      };
      chain.upsert = () => {
        calls.push({ table, op: "upsert" });
        return Promise.resolve(ok(null));
      };
      const resolve = () => next(table);
      chain.maybeSingle = () => Promise.resolve(resolve());
      chain.then = (f: (r: Result) => unknown, r?: (e: unknown) => unknown) =>
        Promise.resolve(op === "delete" ? ok(null) : resolve()).then(f, r);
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
