import { it } from "node:test";
import assert from "node:assert/strict";
import { createAckSync, ACK_MAX_ITEMS, ACK_BODY_MAX_BYTES } from "./alertAcknowledgements.ts";
import { parseChatAckRequest, reserveChatBatch, hasShownChat } from "./chatAck.ts";
import { classifyAckRequest } from "./internalMatchAck.ts";
import { createDeviceBannerHistory, createMemoryBackend } from "./deviceBannerHistory.ts";

const thread = "11111111-1111-4111-8111-111111111111";
const at = "2026-12-19T00:00:00.123456Z";
const key = (i: number) => `chat:${thread}@${at}|33333333-3333-4333-8333-${String(i).padStart(12, "0")}`;

it("수신자 지정·본문·혼합·시각 생략은 거절하고 같은 요청의 중복은 제거한다", () => {
  const item = { kind: "chat", key: key(1) };
  assert.equal(classifyAckRequest({ acks: [item] }), "chat");
  assert.equal(classifyAckRequest({ acks: [item, { kind: "share" }] }), "invalid");
  assert.deepEqual(parseChatAckRequest({ acks: [item, item] }, 2), [item.key]);
  for (const bad of [{ user: thread, acks: [item] }, { acks: [{ ...item, body: "test" }] },
    { acks: [{ ...item, key: key(1).replace("123456Z", "123Z") }] }, { acks: [item, item, item] }]) {
    assert.equal(parseChatAckRequest(bad, 2), null);
  }
});

it("독립 기기별 1회, 같은 프로필의 부분 중복은 표시한 건만 소비하며 다른 계정은 보존한다", async () => {
  const backend = createMemoryBackend();
  const a = createDeviceBannerHistory({ backend, channel: null });
  const tab = createDeviceBannerHistory({ backend, channel: null });
  const b = createDeviceBannerHistory({ backend: createMemoryBackend(), channel: null });
  const seen: string[] = [];
  const reserve = (device: typeof a, ids: number[]) =>
    reserveChatBatch(device, "me", ids.map(key), {}, keys => seen.push(...keys));
  assert.equal(await reserve(a, [1]), "reserved");
  assert.equal(await reserve(tab, [1, 2]), "busy");
  assert.deepEqual(seen, []);
  assert.equal(await a.confirm("me", key(1)), "confirmed");
  assert.equal(await reserve(tab, [1, 2]), "busy");
  assert.deepEqual(seen, [key(1)]);
  assert.equal(await reserve(tab, [2]), "reserved");
  assert.equal(await reserve(b, [1, 2]), "reserved");
  assert.equal(await tab.reserve("other", key(1)), "reserved");
  const old = { [key(1).replace("@", "@local#")]: 100 };
  assert.ok(hasShownChat(old, key(1)));
  assert.ok(!hasShownChat(old, key(2)));
});

it("오프라인 121건을 계정별로 복원하고 응답 유실 후 20건씩 멱등 재전송한다", async () => {
  const m = new Map<string, string>();
  const storage = {
    get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v),
    removeItem: (k: string) => m.delete(k),
  };
  const db = new Map<string, number>();
  const sizes: number[] = [];
  let online = false, lost = true;
  const make = (userId: string) => createAckSync({
    userId, enabledKinds: ["chat"], storage, safetyIntervalMs: 0, isCurrent: () => true,
    getToken: async () => online ? "token" : null,
    fetchImpl: async (url, init) => {
      if (init?.method === "POST") {
        const body = String(init.body);
        assert.ok(body.length <= ACK_BODY_MAX_BYTES);
        const keys = parseChatAckRequest(JSON.parse(body), ACK_MAX_ITEMS)!;
        sizes.push(keys.length);
        const results = keys.map(k => {
          const existing = db.get(k);
          if (!existing) db.set(k, db.size + 1);
          return { key: k, seq: db.get(k), result: existing ? "duplicate" : "acked" };
        });
        if (lost) { lost = false; throw new Error("offline"); }
        return Response.json({ ok: true, results });
      }
      const after = Number(new URL(String(url), "http://localhost").searchParams.get("after"));
      const acks = [...db].slice(after, after + 100).map(([k, seq]) => ({ key: k, seq, kind: "chat", ackedAt: at }));
      return Response.json({ ok: true, acks, latest: db.size, hasMore: after + acks.length < db.size, reset: false });
    },
  });
  const a = make("me");
  await a.start();
  const keys = Array.from({ length: 121 }, (_, i) => key(i));
  assert.equal(a.acknowledgeChat(keys), true);
  await a.resync();
  a.stop();
  const other = make("other");
  await other.start();
  assert.equal(other.snapshot().outbox, 0);
  other.stop();
  online = true;
  const b = make("me");
  await b.start();
  assert.equal(b.snapshot().outbox, 121);
  assert.equal(b.canAdmit("chat", key(0)), false);
  await b.resync();
  assert.deepEqual(sizes, [20, 20, 20, 20, 20, 20, 20, 1]);
  assert.equal(b.snapshot().outbox, 0);
  assert.equal(b.snapshot().cursor, 121);
  assert.deepEqual(b.ackedKeys("chat", false), keys);
  b.stop();
});
