import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ackInternalItems,
  allowedPairsFromPool,
  isInternalAckAllowed,
  loadAllowedInternalPairs,
  type AllowedInternalPairs,
  type AllowedPairsLoad,
} from "./serverInternalMatchAck";
import type { InternalAckItem } from "./internalMatchAck";

const U = "99999999-9999-4999-8999-999999999999";
const C1 = "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const P1 = "22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const P2 = "33333333-cccc-4ccc-8ccc-cccccccccccc";
const C2 = "44444444-dddd-4ddd-8ddd-dddddddddddd";

const item = (kind: "match" | "newMatch", c = C1, p = P1): InternalAckItem => ({ kind, customerId: c, propertyId: p });
const allowed = (own: string[], partner: string[] = []): AllowedInternalPairs => ({ own: new Set(own), partner: new Set(partner) });
const admin = {} as never;

function fakeRpc(handler: (args: Record<string, unknown>) => { data?: unknown; error?: { code?: string } | null }) {
  const calls: Array<Record<string, unknown>> = [];
  return {
    calls,
    rpc: {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        assert.equal(fn, "ack_alert_pair");
        calls.push(args);
        const r = handler(args);
        return { data: r.data ?? null, error: r.error ?? null };
      },
    },
  };
}

describe("허용 쌍 판정", () => {
  it("종류에 맞는 집합에 있어야 한다(내 매칭을 newMatch 로, 사이트내를 match 로 확인할 수 없다)", () => {
    const a = allowed([`${C1}::${P1}`], [`${C2}::${P2}`]);
    assert.equal(isInternalAckAllowed(item("match"), a), true);
    assert.equal(isInternalAckAllowed(item("newMatch"), a), false);
    assert.equal(isInternalAckAllowed(item("newMatch", C2, P2), a), true);
    assert.equal(isInternalAckAllowed(item("match", C2, P2), a), false);
    assert.equal(isInternalAckAllowed(item("match", C1, P2), a), false, "같은 고객의 다른 쌍은 허용되지 않는다");
  });

  it("빈 풀에서는 아무 쌍도 허용하지 않는다", () => {
    const empty = allowedPairsFromPool([], [], U, null);
    assert.equal(empty.own.size + empty.partner.size, 0);
    assert.equal(isInternalAckAllowed(item("match"), empty), false);
  });
});

describe("허용 쌍 조회(loadAllowedInternalPairs) — 불완전하면 읽음으로 확정하지 않는다", () => {
  const okLoaders = {
    customers: async () => [],
    properties: async () => [],
    prefs: async () => ({ alerts: null, hides: { customers: [], properties: [], schedules: [] } }),
  };

  it("정상 조회는 풀을 한 번씩만 읽는다", async () => {
    const seen = { c: 0, p: 0, u: 0 };
    const r = await loadAllowedInternalPairs(admin, U, {
      customers: async () => { seen.c += 1; return []; },
      properties: async () => { seen.p += 1; return []; },
      prefs: async () => { seen.u += 1; return okLoaders.prefs(); },
    });
    assert.equal(r.ok, true);
    assert.deepEqual(seen, { c: 1, p: 1, u: 1 });
  });

  it("매칭 풀 조회 실패·설정(숨김) 조회 실패는 실패로 돌려준다(빈 결과로 대신하지 않는다)", async () => {
    const poolFail = await loadAllowedInternalPairs(admin, U, { ...okLoaders, customers: async () => { throw new Error("db"); } });
    assert.deepEqual(poolFail, { ok: false });
    const prefsFail = await loadAllowedInternalPairs(admin, U, {
      ...okLoaders,
      prefs: async () => ({ alerts: null, hides: { customers: [], properties: [], schedules: [] }, failed: true }),
    });
    assert.deepEqual(prefsFail, { ok: false });
  });
});

describe("확인 기록(ackInternalItems)", () => {
  const load = (a: AllowedInternalPairs) => async (): Promise<AllowedPairsLoad> => ({ ok: true, pairs: a });

  it("허용된 항목만 DB 함수를 호출하고 나머지는 DB 를 건드리지 않고 거절한다", async () => {
    const rpc = fakeRpc(() => ({ data: [{ seq: 1, created: true }] }));
    const out = await ackInternalItems(admin, U, [item("match"), item("match", C1, P2), item("newMatch")], {
      load: load(allowed([`${C1}::${P1}`])),
      rpc: rpc.rpc,
    });
    assert.ok(out.ok);
    if (out.ok) {
      assert.deepEqual(out.results.map((r) => [r.key, r.result]), [
        [`match|pair:${C1}::${P1}`, "acked"],
        [`match|pair:${C1}::${P2}`, "rejected"],
        [`newMatch|pair:${C1}::${P1}`, "rejected"],
      ]);
    }
    assert.equal(rpc.calls.length, 1);
    assert.deepEqual(rpc.calls[0], { p_user: U, p_kind: "match", p_customer: C1, p_property: P1 });
  });

  it("받는 사람은 항상 인증된 사용자 인자다(본문에서 받지 않는다) — 이미 있는 확인은 duplicate", async () => {
    const rpc = fakeRpc(() => ({ data: [{ seq: "7", created: false }] }));
    const out = await ackInternalItems(admin, U, [item("match")], { load: load(allowed([`${C1}::${P1}`])), rpc: rpc.rpc });
    assert.ok(out.ok);
    if (out.ok) assert.deepEqual(out.results, [{ key: `match|pair:${C1}::${P1}`, result: "duplicate", seq: 7 }]);
    assert.equal(rpc.calls[0].p_user, U);
  });

  it("풀 조회가 실패하면 503 — DB 함수를 호출하지 않는다(읽음 확정 금지)", async () => {
    const rpc = fakeRpc(() => ({ data: [{ seq: 1, created: true }] }));
    const out = await ackInternalItems(admin, U, [item("match")], { load: async () => ({ ok: false }), rpc: rpc.rpc });
    assert.deepEqual(out, { ok: false, status: 503 });
    assert.equal(rpc.calls.length, 0);
  });

  it("DB 함수 오류: PA002 는 거절 항목, PA001 은 400, 그 밖(050 미적용 등)은 503, 순번 이상은 500", async () => {
    const a = allowed([`${C1}::${P1}`]);
    const run = (r: { data?: unknown; error?: { code?: string } | null }) =>
      ackInternalItems(admin, U, [item("match")], { load: load(a), rpc: fakeRpc(() => r).rpc });
    const denied = await run({ error: { code: "PA002" } });
    assert.ok(denied.ok);
    if (denied.ok) assert.deepEqual(denied.results[0], { key: `match|pair:${C1}::${P1}`, result: "rejected", seq: null });
    assert.deepEqual(await run({ error: { code: "PA001" } }), { ok: false, status: 400 });
    assert.deepEqual(await run({ error: { code: "42883" } }), { ok: false, status: 503 });
    assert.deepEqual(await run({ data: [{ seq: "x", created: true }] }), { ok: false, status: 500 });
  });

  it("배치 중간 실패는 전체 503 — 같은 요청은 멱등이라 다시 보내도 된다", async () => {
    let n = 0;
    const rpc = fakeRpc(() => (++n === 2 ? { error: { code: "XX000" } } : { data: [{ seq: n, created: true }] }));
    const a = allowed([`${C1}::${P1}`, `${C1}::${P2}`]);
    const out = await ackInternalItems(admin, U, [item("match"), item("match", C1, P2)], { load: load(a), rpc: rpc.rpc });
    assert.deepEqual(out, { ok: false, status: 503 });
  });
});
