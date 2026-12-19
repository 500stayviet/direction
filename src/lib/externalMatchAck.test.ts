import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ACK_BODY_MAX_BYTES, ACK_MAX_ITEMS, createAckSync, parseStoredOutboxItem,
} from "@/lib/alertAcknowledgements";
import { parseExternalAckRequest, parseExternalEventKey, type ExternalAckItem } from "@/lib/externalMatchAck";
import { classifyAckRequest } from "@/lib/internalMatchAck";
import { ackExternalItems } from "@/lib/serverExternalMatchAck";

const id = "nm_c_" + "Ab_-".repeat(8);
const baseId = "prop_m123_9z8";
const item: ExternalAckItem = { kind: "external", key: `ext:property:${baseId}:${id}` };
const parse = (acks: unknown[]) => parseExternalAckRequest({ acks }, ACK_MAX_ITEMS);
type Admin = Parameters<typeof ackExternalItems>[0];

describe("2-D2 협업 확인 요청·권한", () => {
  it("첫 조회 중 복귀하면 복귀 전 응답과 최신 확인 사이에 입장을 허용하지 않는다", async () => {
    let resume = () => {};
    let count = 0;
    const admission: boolean[] = [];
    const sync = createAckSync({
      userId: "me", enabledKinds: ["external"], isCurrent: () => true, getToken: async () => "token",
      safetyIntervalMs: 0,
      onResume(cb) { resume = cb; return () => {}; },
      fetchImpl: async () => {
        if (++count === 1) {
          resume();
          return Response.json({ ok: true, acks: [], latest: 0, hasMore: false, reset: false });
        }
        return Response.json({ ok: true, acks: [{ ...item, seq: 1, ackedAt: "test" }], latest: 1, hasMore: false, reset: false });
      },
    });
    sync.onChange(() => admission.push(sync.canAdmit("external", item.key)));
    await sync.start();
    assert.equal(count, 2);
    assert.equal(sync.isReady(), true);
    assert.equal(sync.isServerAcknowledged("external", item.key), true);
    assert.equal(admission.includes(true), false);
    sync.stop();
  });

  it("방향·공개 ID·기준 ID 검증, 본문 확장 및 혼합 요청 차단", () => {
    assert.equal(classifyAckRequest({ acks: [item] }), "external");
    assert.equal(classifyAckRequest({ acks: [item, { kind: "match" }] }), "invalid");
    assert.equal(classifyAckRequest({ acks: [{ kind: "internal" }] }), "invalid");
    assert.deepEqual(parse([item, item]), [item]);
    assert.deepEqual(parseExternalEventKey(item.key), { baseKind: "property", baseId, publicId: id });
    assert.equal(parseExternalAckRequest({ acks: [item], userId: "other" }, ACK_MAX_ITEMS), null);
    assert.equal(parse([{ ...item, phone: "disallowed" }]), null);
    assert.equal(parse(Array(ACK_MAX_ITEMS + 1).fill(item)), null);
    for (const key of [item.key + "x", item.key.replace("property", "customer"), item.key.replace(baseId, "x:y"),
      item.key.replace(baseId, ""), item.key.replace(id, "private"), "pair:a::b", null]) {
      assert.equal(parse([{ ...item, key }]), null);
      assert.equal(parseStoredOutboxItem(JSON.stringify({ ...item, key, queuedAt: 1 })), null);
    }
    const stored = { ...item, queuedAt: 1 };
    assert.deepEqual(parseStoredOutboxItem(JSON.stringify(stored)), stored);
  });

  it("인증 사용자 허용 집합만 기록하며 공개 해제·다른 기준·다른 사용자는 거절한다", async () => {
    const calls: unknown[] = [];
    const admin = { rpc: async (fn: string, args: unknown) => {
      calls.push([fn, args]);
      return { data: [{ created: calls.length === 1, seq: "1" }] };
    } } as unknown as Admin;
    const load = async (_: Admin, uid: string) => uid === "me"
      ? [{ baseKind: "property" as const, baseId, publicId: id, counterpartShopName: "표시 전용" }] : [];
    const other = { ...item, key: item.key.replace(baseId, "other") };
    const result = await ackExternalItems(admin, "me", [item, other], load);
    assert.deepEqual(result, { ok: true, results: [
      { key: item.key, result: "acked", seq: 1 }, { key: other.key, result: "rejected", seq: null },
    ] });
    assert.deepEqual(calls, [["ack_alert_external", { p_user: "me", p_key: item.key }]]);
    const retry = await ackExternalItems(admin, "me", [item], load);
    assert.ok(retry.ok && retry.results[0].result === "duplicate");
    for (const uid of ["other", "me"]) {
      const revoked = await ackExternalItems(admin, uid, [item], uid === "me" ? async () => [] : load);
      assert.ok(revoked.ok && revoked.results[0].result === "rejected");
    }
    assert.equal(calls.length, 2);
    assert.deepEqual(await ackExternalItems(admin, "me", [item], async () => { throw new Error(); }), { ok: false, status: 503 });
    const absent = { rpc: async () => ({ error: { code: "missing" } }) } as unknown as Admin;
    assert.deepEqual(await ackExternalItems(absent, "me", [item], load), { ok: false, status: 503 });
  });

  it("오프라인에 섞인 내부·협업 대기는 별도 배치로 전송하며 4 KiB를 넘지 않는다", async () => {
    const bodies: string[] = [];
    let offline = true;
    const sync = createAckSync({
      userId: "me", enabledKinds: ["external", "match"], isCurrent: () => true, getToken: async () => "token",
      safetyIntervalMs: 0,
      fetchImpl: async (_, init) => {
        if (offline) throw new Error();
        if (init?.method !== "POST") return Response.json({ ok: true, acks: [], latest: 0, hasMore: false, reset: false });
        const body = String(init.body);
        bodies.push(body);
        const results = JSON.parse(body).acks.map((a: ExternalAckItem | { kind: "match" }) => ({
          key: a.kind === "external" ? a.key : `match|pair:${uuid}::${uuid}`, result: "rejected", seq: null,
        }));
        return Response.json({ ok: true, results });
      },
    });
    const uuid = "00000000-0000-4000-8000-000000000001";
    await sync.start();
    sync.acknowledge({ kind: "match", customerId: uuid, propertyId: uuid });
    for (let i = 0; i < 20; i++) {
      sync.acknowledge({ ...item, key: item.key.replace(baseId, String(i).padStart(128, "x")) });
    }
    await sync.resync();
    assert.equal(sync.snapshot().outbox, 21);
    offline = false;
    await sync.resync();
    assert.equal(sync.snapshot().outbox, 0);
    assert.deepEqual(bodies.map((body) => classifyAckRequest(JSON.parse(body))), ["internal", "external", "external"]);
    assert.ok(bodies.every((body) => Buffer.byteLength(body) <= ACK_BODY_MAX_BYTES));
    sync.stop();
  });
});
