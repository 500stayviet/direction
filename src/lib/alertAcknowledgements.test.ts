import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import {
  ACK_RETRY_DELAYS_MS,
  ACK_MAX_ITEMS,
  ACK_OUTBOX_MAX,
  ACK_OUTBOX_TTL_MS,
  ACK_STATE_MAX_KEYS,
  ALERT_ACK_ENABLED_KINDS,
  EMPTY_ACK_STATE,
  ackStateOverflow,
  applyAckPage,
  applyAckResult,
  createAckSync,
  emitAlertEnd,
  enqueueOutbox,
  interpretAckPostResponse,
  isAlertD0TestEnabled,
  isConsistentAckPage,
  isManualEndReason,
  outboxStorageKey,
  parseAckPage,
  parseAckRequest,
  parseStoredOutboxItem,
  parseStoredState,
  pruneOutbox,
  subscribeAlertEnd,
  syntheticEventKey,
  type AckKind,
  type AckPage,
  type OutboxItem,
} from "./alertAcknowledgements";

const U1 = "11111111-1111-4111-8111-111111111111";
const E1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const E2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const E3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("D0 기본값", () => {
  it("실서비스 종류는 모두 꺼져 있다", () => {
    assert.equal(ALERT_ACK_ENABLED_KINDS.length, 0);
  });

  it("서버 테스트 게이트: 명시 플래그 + localhost Supabase 일 때만 연다", () => {
    const local = "http://127.0.0.1:54321";
    assert.equal(isAlertD0TestEnabled({ NEXT_PUBLIC_SUPABASE_URL: local }), false);
    assert.equal(isAlertD0TestEnabled({ ALERT_D0_TEST_ENABLED: "true", NEXT_PUBLIC_SUPABASE_URL: local }), false);
    assert.equal(isAlertD0TestEnabled({ ALERT_D0_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: local }), true);
    assert.equal(isAlertD0TestEnabled({ ALERT_D0_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321" }), true);
    assert.equal(isAlertD0TestEnabled({ ALERT_D0_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" }), false);
    assert.equal(isAlertD0TestEnabled({ ALERT_D0_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: "https://localhost.evil.com" }), false);
    assert.equal(isAlertD0TestEnabled({ ALERT_D0_TEST_ENABLED: "1" }), false);
    assert.equal(isAlertD0TestEnabled({ ALERT_D0_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: "not a url" }), false);
  });
});

describe("요청 검증(parseAckRequest)", () => {
  const item = { kind: "synthetic", eventId: E1, generation: 0 };

  it("올바른 요청은 정규화(소문자 UUID)되고 같은 사건의 중복은 하나로 합쳐진다", () => {
    const r = parseAckRequest({ acks: [item, { ...item, eventId: E1.toUpperCase() }, { ...item, generation: 1 }] });
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.items.length, 2);
      assert.equal(r.items[0].eventId, E1);
    }
  });

  it("다른 사용자 지정 등 알 수 없는 키는 거절한다", () => {
    assert.deepEqual(parseAckRequest({ acks: [item], userId: U1 }), { ok: false, reason: "shape" });
    assert.deepEqual(parseAckRequest({ acks: [{ ...item, userId: U1 }] }), { ok: false, reason: "item" });
    assert.deepEqual(parseAckRequest({ acks: [{ ...item, body: "x" }] }), { ok: false, reason: "item" });
  });

  it("실서비스 종류는 어떤 값이든 거절한다", () => {
    for (const kind of ["match", "newMatch", "external", "share", "chat", "other", ""]) {
      assert.deepEqual(parseAckRequest({ acks: [{ ...item, kind }] }), { ok: false, reason: "kind" }, kind);
    }
  });

  it("UUID·세대·개수·모양 검사", () => {
    assert.equal(parseAckRequest({ acks: [{ ...item, eventId: "not-uuid" }] }).ok, false);
    assert.equal(parseAckRequest({ acks: [{ ...item, generation: -1 }] }).ok, false);
    assert.equal(parseAckRequest({ acks: [{ ...item, generation: 1.5 }] }).ok, false);
    assert.equal(parseAckRequest({ acks: [{ ...item, generation: "0" }] }).ok, false);
    assert.equal(parseAckRequest({ acks: [] }).ok, false);
    const many = Array.from({ length: ACK_MAX_ITEMS + 1 }, (_, i) => ({ ...item, generation: i }));
    assert.deepEqual(parseAckRequest({ acks: many }), { ok: false, reason: "count" });
    assert.equal(parseAckRequest({ acks: many.slice(0, ACK_MAX_ITEMS) }).ok, true);
    for (const bad of [null, "x", 3, [], { acks: "x" }, { acks: [null] }, { acks: [[]] }]) {
      assert.equal(parseAckRequest(bad).ok, false);
    }
  });

  it("세대가 다르면 다른 사건 키다", () => {
    assert.notEqual(syntheticEventKey(E1, 0), syntheticEventKey(E1, 1));
    assert.equal(syntheticEventKey(E1.toUpperCase(), 2), syntheticEventKey(E1, 2));
  });
});

describe("응답 해석", () => {
  it("전송 응답: 정상·형식 오류·재시도·폐기", () => {
    const ok = interpretAckPostResponse(200, { ok: true, results: [{ key: "k", result: "acked", seq: 3 }, { key: "j", result: "rejected", seq: null }] });
    assert.equal(ok.type, "ok");
    assert.equal(interpretAckPostResponse(200, { ok: true, results: [{ key: "k", result: "acked", seq: null }] }).type, "retry");
    assert.equal(interpretAckPostResponse(200, { ok: true, results: [{ key: "k", result: "weird", seq: 1 }] }).type, "retry");
    assert.equal(interpretAckPostResponse(200, { ok: false }).type, "retry");
    for (const s of [401, 404, 429, 500, 503]) assert.equal(interpretAckPostResponse(s, null).type, "retry", String(s));
    for (const s of [400, 413, 415]) assert.equal(interpretAckPostResponse(s, null).type, "drop", String(s));
  });

  it("조회 응답: 순번이 오름차순이 아니거나 형식이 다르면 적용하지 않는다", () => {
    const good = { ok: true, latest: 2, hasMore: false, reset: false, acks: [{ kind: "synthetic", key: "a", seq: 1, ackedAt: "t" }, { kind: "synthetic", key: "b", seq: 2, ackedAt: "t" }] };
    assert.ok(parseAckPage(good));
    assert.equal(parseAckPage({ ...good, acks: [good.acks[1], good.acks[0]] }), null);
    assert.equal(parseAckPage({ ...good, acks: [good.acks[0], good.acks[0]] }), null);
    assert.equal(parseAckPage({ ...good, acks: [{ ...good.acks[0], kind: "x" }] }), null);
    assert.equal(parseAckPage({ ...good, latest: -1 }), null);
    assert.equal(parseAckPage({ ...good, hasMore: "no" }), null);
    assert.equal(parseAckPage(null), null);
  });
});

describe("상태 적용", () => {
  const page = (acks: Array<[string, number]>, extra: Partial<AckPage> = {}): AckPage => ({
    acks: acks.map(([key, seq]) => ({ kind: "synthetic" as AckKind, key, seq, ackedAt: "t" })),
    latest: acks.length ? acks[acks.length - 1][1] : 0,
    hasMore: false,
    reset: false,
    ...extra,
  });

  it("커서는 마지막 순번까지 전진하고 같은 페이지를 다시 적용해도 같다(중복 무해)", () => {
    const a = applyAckPage(EMPTY_ACK_STATE, page([["x", 1], ["y", 2]]));
    assert.equal(a.cursor, 2);
    const b = applyAckPage(a, page([["x", 1], ["y", 2]]));
    assert.deepEqual(b, a);
  });

  it("역순 페이지가 와도 커서는 뒤로 가지 않는다", () => {
    const a = applyAckPage(EMPTY_ACK_STATE, page([["x", 5]]));
    const b = applyAckPage(a, page([["old", 3]]));
    assert.equal(b.cursor, 5);
    assert.equal(Object.keys(b.keys).length, 2);
  });

  it("reset 은 이전 상태를 버린다", () => {
    const a = applyAckPage(EMPTY_ACK_STATE, page([["x", 9]]));
    const b = applyAckPage(a, page([["y", 1]], { reset: true }));
    assert.deepEqual(Object.keys(b.keys), ["synthetic|y"]);
    assert.equal(b.cursor, 1);
  });

  it("단건 결과는 커서를 올리지 않는다(중간 순번을 건너뛰지 않기 위해)", () => {
    const a = applyAckResult(EMPTY_ACK_STATE, "synthetic", "k", 7);
    assert.equal(a.cursor, 0);
    assert.equal(a.keys["synthetic|k"], 7);
  });

  it("저장본 복원은 하나라도 손상되면 통째로 버려 서버에서 처음부터 다시 읽는다(일부 키만 잃은 채 cursor 유지 금지)", () => {
    assert.deepEqual(parseStoredState("{bad"), EMPTY_ACK_STATE);
    assert.deepEqual(parseStoredState(JSON.stringify({ cursor: -1, keys: {} })), EMPTY_ACK_STATE);
    assert.deepEqual(parseStoredState(JSON.stringify({ cursor: 2, keys: { a: 1, b: "x" } })), EMPTY_ACK_STATE);
    assert.deepEqual(parseStoredState(JSON.stringify({ cursor: 2, keys: { a: 1 } })), EMPTY_ACK_STATE, "키가 모자람");
    assert.deepEqual(parseStoredState(JSON.stringify({ cursor: 2, keys: { a: 1, b: 1 } })), EMPTY_ACK_STATE, "순번 중복");
    assert.deepEqual(parseStoredState(JSON.stringify({ cursor: 1, keys: { a: 2 } })), EMPTY_ACK_STATE, "cursor 보다 큰 순번");
    assert.deepEqual(parseStoredState(JSON.stringify({ cursor: 2, keys: { a: 1, b: 2 } })), { cursor: 2, keys: { a: 1, b: 2 } });
  });

  it("키가 상한을 넘어도 오래된 확인 키를 버리지 않는다(되살아남 방지) — 대신 overflow 로 표시한다", () => {
    const acks = Array.from({ length: ACK_STATE_MAX_KEYS + 1 }, (_, i) => ({ kind: "synthetic" as AckKind, key: `k${i + 1}`, seq: i + 1, ackedAt: "t" }));
    const s = applyAckPage(EMPTY_ACK_STATE, { acks, latest: acks.length, hasMore: false, reset: false });
    assert.equal(s.keys["synthetic|k1"], 1);
    assert.equal(ackStateOverflow(s), true);
    assert.equal(ackStateOverflow(EMPTY_ACK_STATE), false);
  });
});

describe("조회 페이지 연속성(isConsistentAckPage)", () => {
  const pg = (seqs: number[], latest: number, extra: Partial<AckPage> = {}): AckPage => ({
    acks: seqs.map((seq) => ({ kind: "synthetic" as AckKind, key: `k${seq}`, seq, ackedAt: "t" })),
    latest,
    hasMore: false,
    reset: false,
    ...extra,
  });

  it("after 바로 다음 순번부터 공백 없이 latest 까지 이어질 때만 인정한다", () => {
    assert.equal(isConsistentAckPage(pg([1, 2], 2), 0, 100), true);
    assert.equal(isConsistentAckPage(pg([], 3), 3, 100), true, "새 확인 없음");
    assert.equal(isConsistentAckPage(pg([2], 2), 0, 100), false, "latest=2 인데 seq2 만 — 1 이 빠짐");
    assert.equal(isConsistentAckPage(pg([1, 3], 3), 0, 100), false, "페이지 내 공백");
    assert.equal(isConsistentAckPage(pg([1], 3), 0, 100), false, "latest 에 못 미치는데 hasMore=false");
    assert.equal(isConsistentAckPage(pg([4], 3), 3, 100), false, "latest 를 넘는 순번");
    assert.equal(isConsistentAckPage(pg([1, 2, 3], 3), 0, 2), false, "limit 초과");
  });

  it("페이지 사이 공백·빈 hasMore 페이지·잘못된 reset 은 거절한다", () => {
    assert.equal(isConsistentAckPage(pg([1, 2], 5, { hasMore: true }), 0, 2), true);
    assert.equal(isConsistentAckPage(pg([4, 5], 5), 2, 2), false, "다음 페이지가 3 을 건너뜀");
    assert.equal(isConsistentAckPage(pg([], 5, { hasMore: true }), 2, 2), false);
    assert.equal(isConsistentAckPage(pg([1, 2], 2, { reset: true }), 0, 100), false, "after<=latest 인데 reset");
    assert.equal(isConsistentAckPage(pg([1, 2], 2), 50, 100), false, "after>latest 인데 reset 아님");
    assert.equal(isConsistentAckPage(pg([1, 2], 2, { reset: true }), 50, 100), true);
    assert.equal(isConsistentAckPage(pg([2], 2, { reset: true }), 50, 100), false, "reset 은 1 부터");
  });
});

describe("전송 대기(outbox)", () => {
  const mk = (n: number, queuedAt = 1000): OutboxItem => ({ key: syntheticEventKey(E1, n), kind: "synthetic", eventId: E1, generation: n, queuedAt });

  it("같은 사건은 하나만, 상한이면 새 항목을 거절하고 오래된 미전송은 버리지 않는다", () => {
    let list: OutboxItem[] = [];
    list = enqueueOutbox(list, mk(0), 1000) ?? [];
    list = enqueueOutbox(list, mk(0), 1000) ?? [];
    assert.equal(list.length, 1);
    for (let i = 1; i < ACK_OUTBOX_MAX; i += 1) list = enqueueOutbox(list, mk(i), 1000) ?? list;
    assert.equal(list.length, ACK_OUTBOX_MAX);
    assert.equal(enqueueOutbox(list, mk(ACK_OUTBOX_MAX + 1), 1000), null);
    assert.ok(list[0].kind === "synthetic");
    assert.equal(list[0].generation, 0, "가장 오래된 항목 유지");
    assert.equal(enqueueOutbox(list, mk(0), 1000)?.length, ACK_OUTBOX_MAX, "이미 있는 항목은 상한이어도 그대로");
  });

  it("만료된 항목은 정리한다", () => {
    const list = [mk(0, 0), mk(1, ACK_OUTBOX_TTL_MS)];
    assert.equal(pruneOutbox(list, ACK_OUTBOX_TTL_MS + 1).length, 1);
  });

  it("저장본 복원은 형식이 틀린 항목을 버린다(사건마다 별도 저장 키)", () => {
    const ok = parseStoredOutboxItem(JSON.stringify({ kind: "synthetic", eventId: E1, generation: 0, queuedAt: 5 }));
    assert.equal(ok?.key, syntheticEventKey(E1, 0));
    assert.equal(parseStoredOutboxItem(JSON.stringify({ kind: "match", eventId: E1, generation: 0, queuedAt: 5 })), null);
    assert.equal(parseStoredOutboxItem(JSON.stringify({ kind: "synthetic", eventId: "x", generation: 0, queuedAt: 5 })), null);
    assert.equal(parseStoredOutboxItem("{bad"), null);
    assert.notEqual(outboxStorageKey(U1, syntheticEventKey(E1, 0)), outboxStorageKey(U1, syntheticEventKey(E2, 0)));
  });
});

describe("카드 종료 사유", () => {
  it("tap·close·swipe 는 수동, timeout 만 자동", () => {
    assert.equal(isManualEndReason("tap"), true);
    assert.equal(isManualEndReason("close"), true);
    assert.equal(isManualEndReason("swipe"), true);
    assert.equal(isManualEndReason("timeout"), false);
  });

  it("구독자가 없으면 아무 일도 없고, 있으면 수동/자동이 함께 전달되며 구독자 오류가 종료를 막지 않는다", () => {
    assert.doesNotThrow(() => emitAlertEnd("a", "tap"));
    const seen: Array<[string, string, boolean]> = [];
    const off1 = subscribeAlertEnd(() => { throw new Error("boom"); });
    const off2 = subscribeAlertEnd((e) => seen.push([e.alertId, e.reason, e.manual]));
    emitAlertEnd("a", "timeout");
    emitAlertEnd("b", "swipe");
    off1();
    off2();
    emitAlertEnd("c", "tap");
    assert.deepEqual(seen, [["a", "timeout", false], ["b", "swipe", true]]);
  });
});

/* ───────── 컨트롤러: 가짜 서버(050 의미를 흉내 — 멱등·순번·reset·거절) ───────── */

type FakeServer = ReturnType<typeof makeServer>;

function makeServer() {
  const acks: Array<{ kind: string; key: string; seq: number }> = [];
  const rejectKeys = new Set<string>();
  const calls = { post: 0, get: 0 };
  let online = true;
  let failNext = 0;
  const respond = (status: number, body: unknown) => ({ status, json: async () => body }) as unknown as Response;
  const fetchImpl = (async (input: string, init?: RequestInit) => {
    if (!online) throw new TypeError("offline");
    if (failNext > 0) { failNext -= 1; return respond(503, { ok: false }); }
    const url = new URL(input, "http://x");
    if (init?.method === "POST") {
      calls.post += 1;
      const body = JSON.parse(String(init.body)) as { acks: Array<{ kind: string; eventId: string; generation: number }> };
      const results = body.acks.map((a) => {
        const key = syntheticEventKey(a.eventId, a.generation);
        if (rejectKeys.has(key)) return { key, result: "rejected", seq: null };
        const hit = acks.find((x) => x.key === key);
        if (hit) return { key, result: "duplicate", seq: hit.seq };
        const seq = acks.length + 1;
        acks.push({ kind: a.kind, key, seq });
        return { key, result: "acked", seq };
      });
      return respond(200, { ok: true, results });
    }
    calls.get += 1;
    let after = Number(url.searchParams.get("after"));
    const limit = Number(url.searchParams.get("limit"));
    const latest = acks.length;
    const reset = after > latest;
    if (reset) after = 0;
    const rows = acks.filter((a) => a.seq > after).slice(0, limit + 1);
    return respond(200, {
      ok: true,
      acks: rows.slice(0, limit).map((r) => ({ ...r, ackedAt: "t" })),
      latest,
      hasMore: rows.length > limit,
      reset,
    });
  }) as unknown as typeof fetch;
  return {
    acks, rejectKeys, calls, fetchImpl,
    setOnline: (v: boolean) => { online = v; },
    failNext: (n: number) => { failNext = n; },
    /** 다른 기기가 확인한 것으로 서버에 직접 기록 */
    ackFromOtherDevice: (eventId: string, generation: number) => {
      acks.push({ kind: "synthetic", key: syntheticEventKey(eventId, generation), seq: acks.length + 1 });
    },
  };
}

function memStorage() {
  const m = new Map<string, string>();
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

/** 같은 프로필(같은 localStorage)을 공유하는 다른 탭 — storage 만 공유한다 */
function outboxKeys(storage: ReturnType<typeof memStorage>): string[] {
  return [...storage.m.keys()].filter((k) => k.startsWith("realty_alert_ack_outbox_v2:"));
}

function makeSync(server: FakeServer, over: Partial<Parameters<typeof createAckSync>[0]> = {}) {
  let current = true;
  const storage = (over.storage as ReturnType<typeof memStorage> | undefined) ?? memStorage();
  let signal: (() => void) | null = null;
  let resume: (() => void) | null = null;
  const sync = createAckSync({
    userId: U1,
    enabledKinds: ["synthetic"],
    getToken: async () => "tok",
    isCurrent: () => current,
    fetchImpl: server.fetchImpl,
    safetyIntervalMs: 0,
    subscribe: (cb) => { signal = cb; return () => { signal = null; }; },
    onResume: (cb) => { resume = cb; return () => { resume = null; }; },
    ...over,
    storage,
  });
  return {
    sync, storage,
    setCurrent: (v: boolean) => { current = v; },
    fireSignal: () => signal?.(),
    fireResume: () => resume?.(),
    hasSignal: () => signal !== null,
  };
}

const syn = (eventId: string, generation = 0) => ({ kind: "synthetic" as const, eventId, generation });
const key = syntheticEventKey;

describe("동기화 컨트롤러", () => {
  it("비활성(종류 없음)이면 구독·요청·저장이 0이다", async () => {
    const server = makeServer();
    let subscribed = 0;
    let stored = 0;
    const storage = { length: 0, key: () => null, getItem: () => { stored += 1; return null; }, setItem: () => { stored += 1; }, removeItem: () => { stored += 1; } };
    const sync = createAckSync({
      userId: U1, enabledKinds: [], getToken: async () => "tok", isCurrent: () => true, fetchImpl: server.fetchImpl, storage,
      subscribe: () => { subscribed += 1; return () => undefined; }, onResume: () => { subscribed += 1; return () => undefined; },
    });
    await sync.start();
    assert.deepEqual(sync.acknowledge(syn(E1)), { accepted: false, key: key(E1, 0) });
    await sync.resync();
    assert.equal(server.calls.post + server.calls.get, 0);
    assert.equal(subscribed, 0);
    assert.equal(stored, 0);
    assert.equal(sync.canAdmit("synthetic", key(E1, 0)), false);
  });

  it("시작 직후 서버와 맞추기 전에는 입장 불가, 맞춘 뒤에는 미확인 사건만 입장 가능", async () => {
    const server = makeServer();
    server.ackFromOtherDevice(E1, 0);
    const h = makeSync(server);
    const started = h.sync.start();
    assert.equal(h.sync.canAdmit("synthetic", key(E2, 0)), false, "동기화 전");
    await started;
    assert.equal(h.sync.isReady(), true);
    assert.equal(h.sync.canAdmit("synthetic", key(E1, 0)), false, "다른 기기가 확인한 건");
    assert.equal(h.sync.canAdmit("synthetic", key(E2, 0)), true, "새 건");
  });

  it("직접 확인은 즉시 이 기기에서 정리되고 서버에는 한 번만 기록된다(멱등)", async () => {
    const server = makeServer();
    const h = makeSync(server);
    await h.sync.start();
    h.sync.acknowledge(syn(E1));
    h.sync.acknowledge(syn(E1));
    assert.equal(h.sync.isAcknowledged("synthetic", key(E1, 0)), true);
    await h.sync.resync();
    assert.equal(server.acks.length, 1);
    assert.equal(h.sync.isServerAcknowledged("synthetic", key(E1, 0)), true);
    assert.equal(h.sync.snapshot().outbox, 0);
    // 같은 확인을 서버에 다시 보내도 순번이 늘지 않는다
    h.sync.acknowledge({ ...syn(E1) });
    await h.sync.resync();
    assert.equal(server.acks.length, 1);
  });

  it("세대가 다르면 이전 세대의 확인이 번지지 않는다", async () => {
    const server = makeServer();
    const h = makeSync(server);
    await h.sync.start();
    h.sync.acknowledge(syn(E1, 0));
    await h.sync.resync();
    assert.equal(h.sync.canAdmit("synthetic", key(E1, 0)), false);
    assert.equal(h.sync.canAdmit("synthetic", key(E1, 1)), true);
  });

  it("오프라인 확인은 대기열에 남고, 해당 기기는 먼저 정리되며 서버 확정으로 표시되지 않는다 → 복귀 후 재전송", async () => {
    const server = makeServer();
    const h = makeSync(server);
    await h.sync.start();
    server.setOnline(false);
    h.sync.acknowledge(syn(E1));
    await h.sync.resync();
    assert.equal(h.sync.isAcknowledged("synthetic", key(E1, 0)), true);
    assert.equal(h.sync.isServerAcknowledged("synthetic", key(E1, 0)), false);
    assert.equal(h.sync.isReady(), false, "오프라인 중에는 입장 허용 안 함");
    assert.equal(h.sync.canAdmit("synthetic", key(E2, 0)), false);
    assert.equal(h.sync.snapshot().outbox, 1);
    assert.ok(h.storage.m.get(outboxStorageKey(U1, key(E1, 0))), "대기열 저장(사건별 키)");
    server.setOnline(true);
    h.fireResume();
    await h.sync.resync();
    assert.equal(server.acks.length, 1);
    assert.equal(h.sync.isServerAcknowledged("synthetic", key(E1, 0)), true);
    assert.equal(h.sync.isReady(), true);
    assert.deepEqual(outboxKeys(h.storage), []);
  });

  it("재시작해도 저장된 대기열을 다시 보낸다(저장 후 앱 종료)", async () => {
    const server = makeServer();
    const first = makeSync(server);
    await first.sync.start();
    server.setOnline(false);
    first.sync.acknowledge(syn(E1));
    first.sync.stop();
    server.setOnline(true);
    const second = makeSync(server);
    for (const [k, v] of first.storage.m) second.storage.m.set(k, v);
    await second.sync.start();
    assert.equal(server.acks.length, 1);
    assert.equal(second.sync.isServerAcknowledged("synthetic", key(E1, 0)), true);
  });

  it("서버가 거절하면(권한 소멸·세대 교체) 로컬 확인을 되돌리고 알린다", async () => {
    const server = makeServer();
    server.rejectKeys.add(key(E1, 0));
    const h = makeSync(server);
    const rejected: string[] = [];
    await h.sync.start();
    h.sync.onRejected((_k, k) => rejected.push(k));
    h.sync.acknowledge(syn(E1));
    assert.equal(h.sync.isAcknowledged("synthetic", key(E1, 0)), true);
    await h.sync.resync();
    assert.deepEqual(rejected, [key(E1, 0)]);
    assert.equal(h.sync.isAcknowledged("synthetic", key(E1, 0)), false);
    assert.equal(h.sync.snapshot().outbox, 0);
    assert.equal(server.acks.length, 0);
  });

  it("실시간 신호는 다시 조회만 일으키고, 페이지가 여러 장이어도 모두 따라잡는다", async () => {
    const server = makeServer();
    const h = makeSync(server, { pageLimit: 2 });
    await h.sync.start();
    const ids = [E1, E2, E3, "dddddddd-dddd-4ddd-8ddd-dddddddddddd", "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"];
    for (const id of ids) server.ackFromOtherDevice(id, 0);
    h.fireSignal();
    await h.sync.resync();
    assert.equal(h.sync.snapshot().cursor, 5);
    for (const id of ids) assert.equal(h.sync.isServerAcknowledged("synthetic", key(id, 0)), true);
  });

  it("조회 실패·부분 응답은 상태를 바꾸지 않고 입장을 막는다 → 복구되면 다시 연다", async () => {
    const server = makeServer();
    server.ackFromOtherDevice(E1, 0);
    const h = makeSync(server);
    server.failNext(1);
    await h.sync.start();
    assert.equal(h.sync.isReady(), false);
    assert.equal(h.sync.snapshot().cursor, 0);
    await h.sync.resync();
    assert.equal(h.sync.isReady(), true);
    assert.equal(h.sync.snapshot().cursor, 1);
  });

  it("서버 기준이 클라이언트 커서보다 작으면(초기화·복원) 전체를 다시 읽는다", async () => {
    const server = makeServer();
    server.ackFromOtherDevice(E1, 0);
    server.ackFromOtherDevice(E2, 0);
    const h = makeSync(server);
    const stale = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`synthetic|stale${i + 1}`, i + 1]));
    h.storage.m.set(`realty_alert_ack_state_v1:${U1}`, JSON.stringify({ cursor: 50, keys: stale }));
    await h.sync.start();
    const snap = h.sync.snapshot();
    assert.equal(snap.cursor, 2);
    assert.equal(h.sync.isServerAcknowledged("synthetic", "stale50"), false);
    assert.equal(h.sync.isServerAcknowledged("synthetic", key(E1, 0)), true);
  });

  it("계정이 바뀌면 진행 중 응답을 적용하지 않는다", async () => {
    const server = makeServer();
    server.ackFromOtherDevice(E1, 0);
    // 서버 응답이 도착하는 순간 계정이 바뀐 상황 — 응답은 적용되지 않아야 한다
    let switchAccount: () => void = () => undefined;
    const switching = (async (input: string, init?: RequestInit) => {
      const res = await server.fetchImpl(input, init);
      switchAccount();
      return res;
    }) as unknown as typeof fetch;
    const h = makeSync(server, { fetchImpl: switching });
    switchAccount = () => h.setCurrent(false);
    await h.sync.start();
    assert.equal(h.sync.snapshot().cursor, 0);
    assert.equal(h.sync.isServerAcknowledged("synthetic", key(E1, 0)), false);
    assert.equal(h.sync.isReady(), false);
    assert.equal(h.sync.canAdmit("synthetic", key(E2, 0)), false);
  });

  it("stop 이후에는 요청·적용이 없다", async () => {
    const server = makeServer();
    const h = makeSync(server);
    await h.sync.start();
    const before = server.calls.get + server.calls.post;
    h.sync.stop();
    assert.equal(h.hasSignal(), false, "구독 해제");
    assert.deepEqual(h.sync.acknowledge(syn(E1)).accepted, false);
    await h.sync.resync();
    assert.equal(server.calls.get + server.calls.post, before);
  });

  it("토큰이 없으면 요청하지 않고 대기열을 유지한다", async () => {
    const server = makeServer();
    const h = makeSync(server, { getToken: async () => null });
    await h.sync.start();
    h.sync.acknowledge(syn(E1));
    await h.sync.resync();
    assert.equal(server.calls.post + server.calls.get, 0);
    assert.equal(h.sync.snapshot().outbox, 1);
    assert.equal(h.sync.isReady(), false);
  });

  it("토큰 조회가 던져도 안전히 보류한다(요청 없음·대기열 유지·입장 불가)", async () => {
    const server = makeServer();
    const h = makeSync(server, { getToken: async () => { throw new Error("boom"); } });
    await h.sync.start();
    h.sync.acknowledge(syn(E1));
    await h.sync.resync();
    assert.equal(server.calls.post + server.calls.get, 0);
    assert.equal(h.sync.snapshot().outbox, 1);
    assert.equal(h.sync.isReady(), false);
  });

  it("같은 프로필의 두 탭이 각자 오프라인 확인을 해도 서로의 전송 대기를 지우지 않고 재시작 때 둘 다 복원된다", async () => {
    const server = makeServer();
    const shared = memStorage();
    const a = makeSync(server, { storage: shared });
    const b = makeSync(server, { storage: shared });
    await a.sync.start();
    await b.sync.start();
    server.setOnline(false);
    a.sync.acknowledge(syn(E1));
    b.sync.acknowledge(syn(E2));
    await a.sync.resync(); // 각 탭의 resync·저장이 상대 탭의 대기를 덮어쓰지 않는다
    await b.sync.resync();
    assert.equal(outboxKeys(shared).length, 2);
    a.sync.stop();
    b.sync.stop();

    const c = makeSync(server, { storage: shared });
    await c.sync.start(); // 아직 오프라인
    assert.equal(c.sync.snapshot().outbox, 2);
    assert.equal(c.sync.isAcknowledged("synthetic", key(E1, 0)), true);
    assert.equal(c.sync.isAcknowledged("synthetic", key(E2, 0)), true);
    server.setOnline(true);
    await c.sync.resync();
    assert.deepEqual(server.acks.map((x) => x.key).sort(), [key(E1, 0), key(E2, 0)].sort());
    assert.deepEqual(outboxKeys(shared), []);
  });

  it("한 탭이 대기를 전송하는 동안 다른 탭이 남긴 대기도 함께 전송하고, 전송 뒤 다른 탭의 대기만 남기지 않는다", async () => {
    const server = makeServer();
    const shared = memStorage();
    const a = makeSync(server, { storage: shared });
    const b = makeSync(server, { storage: shared });
    await a.sync.start();
    await b.sync.start();
    server.setOnline(false);
    b.sync.acknowledge(syn(E2));
    await b.sync.resync();
    server.setOnline(true);
    a.sync.acknowledge(syn(E1));
    await a.sync.resync();
    assert.equal(server.acks.length, 2);
    assert.deepEqual(outboxKeys(shared), []);
  });

  it("전송 대기 TTL 이 지나면 pending 에서도 사라진다 — 미확인으로 돌아가고 저장 키도 지운다", async () => {
    const server = makeServer();
    let t = 1_000;
    const h = makeSync(server, { now: () => t });
    await h.sync.start();
    server.setOnline(false);
    h.sync.acknowledge(syn(E1));
    assert.equal(h.sync.isAcknowledged("synthetic", key(E1, 0)), true);
    t += ACK_OUTBOX_TTL_MS + 1;
    await h.sync.resync();
    assert.equal(h.sync.isAcknowledged("synthetic", key(E1, 0)), false);
    assert.equal(h.sync.snapshot().outbox, 0);
    assert.deepEqual(outboxKeys(h.storage), []);
  });

  it("전송 대기가 가득 차면 새 확인을 거절하고 오래된 미전송은 그대로 둔다", async () => {
    const server = makeServer();
    const h = makeSync(server);
    await h.sync.start();
    server.setOnline(false);
    for (let i = 0; i < ACK_OUTBOX_MAX; i += 1) assert.equal(h.sync.acknowledge(syn(E1, i)).accepted, true);
    assert.deepEqual(h.sync.acknowledge(syn(E2, 0)), { accepted: false, key: key(E2, 0) });
    assert.equal(h.sync.isAcknowledged("synthetic", key(E2, 0)), false);
    await h.sync.resync();
    assert.equal(h.sync.isAcknowledged("synthetic", key(E1, 0)), true);
    assert.equal(h.sync.snapshot().outbox, ACK_OUTBOX_MAX);
    assert.equal(outboxKeys(h.storage).length, ACK_OUTBOX_MAX);
  });

  it("latest 보다 모자란 응답·빠진 순번은 cursor 를 올리지 않고 입장을 막으며, 정상 응답이면 다시 연다", async () => {
    for (const keep of [(seq: number) => seq === 2, (seq: number) => seq === 1]) {
      const server = makeServer();
      server.ackFromOtherDevice(E1, 0);
      server.ackFromOtherDevice(E2, 0);
      let tamper = true;
      const fetchImpl = (async (input: string, init?: RequestInit) => {
        const res = await server.fetchImpl(input, init);
        if (!tamper || init?.method === "POST") return res;
        const body = (await res.json()) as { acks: Array<{ seq: number }> };
        return { status: res.status, json: async () => ({ ...body, acks: body.acks.filter((a) => keep(a.seq)) }) } as unknown as Response;
      }) as unknown as typeof fetch;
      const h = makeSync(server, { fetchImpl });
      await h.sync.start();
      assert.equal(h.sync.snapshot().cursor, 0);
      assert.equal(h.sync.isReady(), false);
      assert.equal(h.sync.canAdmit("synthetic", key(E3, 0)), false);
      assert.equal(h.sync.isServerAcknowledged("synthetic", key(E2, 0)), false);
      tamper = false;
      await h.sync.resync();
      assert.equal(h.sync.snapshot().cursor, 2);
      assert.equal(h.sync.canAdmit("synthetic", key(E3, 0)), true);
    }
  });

  it("페이지 사이에 순번이 빠지면 거기까지만 적용하고 입장을 막는다", async () => {
    const server = makeServer();
    for (let i = 0; i < 4; i += 1) server.ackFromOtherDevice(E1, i);
    let pages = 0;
    const fetchImpl = (async (input: string, init?: RequestInit) => {
      const res = await server.fetchImpl(input, init);
      if (init?.method === "POST") return res;
      pages += 1;
      if (pages !== 2) return res;
      const body = (await res.json()) as { acks: Array<{ seq: number }> };
      return { status: res.status, json: async () => ({ ...body, acks: body.acks.slice(1) }) } as unknown as Response; // 3 을 건너뜀
    }) as unknown as typeof fetch;
    const h = makeSync(server, { fetchImpl, pageLimit: 2 });
    await h.sync.start();
    assert.equal(h.sync.snapshot().cursor, 2);
    assert.equal(h.sync.isReady(), false);
    await h.sync.resync();
    assert.equal(h.sync.snapshot().cursor, 4);
    assert.equal(h.sync.isReady(), true);
  });

  it("손상된 저장 상태는 서버에서 처음부터 다시 읽어 확인한 건이 미확인으로 되살아나지 않는다", async () => {
    const server = makeServer();
    server.ackFromOtherDevice(E1, 0);
    for (const bad of [JSON.stringify({ cursor: 1, keys: {} }), JSON.stringify({ cursor: 1, keys: { "synthetic|x": "1" } }), "{bad"]) {
      const h = makeSync(server);
      h.storage.m.set(`realty_alert_ack_state_v1:${U1}`, bad);
      await h.sync.start();
      assert.equal(h.sync.isServerAcknowledged("synthetic", key(E1, 0)), true, bad);
      assert.equal(h.sync.canAdmit("synthetic", key(E1, 0)), false, bad);
    }
  });

  it("확인 키가 2001건이어도 마지막 페이지까지 따라잡아 오래된 확인을 유지하고 새 알림은 허용한다(캐시만 상한 적용·재시작도 동일)", async () => {
    const server = makeServer();
    for (let i = 0; i <= ACK_STATE_MAX_KEYS; i += 1) server.ackFromOtherDevice(E1, i);
    const h = makeSync(server);
    await h.sync.start();
    assert.equal(h.sync.snapshot().cursor, ACK_STATE_MAX_KEYS + 1);
    assert.equal(Object.keys(h.sync.snapshot().keys).length, ACK_STATE_MAX_KEYS + 1, "메모리는 키를 하나도 버리지 않는다");
    assert.equal(h.sync.isServerAcknowledged("synthetic", key(E1, 0)), true, "가장 오래된 확인도 유지");
    assert.equal(h.sync.isReady(), true);
    assert.equal(h.sync.canAdmit("synthetic", key(E1, 0)), false, "확인한 건은 계속 막는다");
    assert.equal(h.sync.canAdmit("synthetic", key(E2, 0)), true, "다른 새 알림은 허용");
    assert.equal(h.storage.m.has(`realty_alert_ack_state_v1:${U1}`), false, "넘친 상태는 캐시에 저장하지 않는다");
    h.sync.stop();

    const again = makeSync(server, { storage: h.storage }); // 재시작 — 캐시 없이 서버에서 다시 따라잡는다
    await again.sync.start();
    assert.equal(again.sync.snapshot().cursor, ACK_STATE_MAX_KEYS + 1);
    assert.equal(again.sync.canAdmit("synthetic", key(E1, 0)), false);
    assert.equal(again.sync.canAdmit("synthetic", key(E2, 0)), true);
  });

  it("acknowledge 는 TTL 이 지난 전송 대기로 조기 true 가 되지 않고 만료분을 정리한 뒤 다시 대기열에 넣는다", async () => {
    const server = makeServer();
    let t = 1_000;
    const h = makeSync(server, { now: () => t });
    await h.sync.start();
    server.setOnline(false);
    h.sync.acknowledge(syn(E1));
    t += ACK_OUTBOX_TTL_MS + 1;
    assert.equal(h.sync.acknowledge(syn(E1)).accepted, true);
    assert.equal(h.sync.snapshot().outbox, 1);
    assert.equal(parseStoredOutboxItem(h.storage.m.get(outboxStorageKey(U1, key(E1, 0))) ?? null)?.queuedAt, t, "새 대기로 다시 기록");
  });

  it("canAdmit 은 켜진 종류만 허용한다(합성만 켜면 chat 등은 통과하지 못한다)", async () => {
    const server = makeServer();
    const h = makeSync(server);
    await h.sync.start();
    assert.equal(h.sync.canAdmit("synthetic", key(E1, 0)), true);
    for (const kind of ["chat", "match", "newMatch", "external", "share"] as const) assert.equal(h.sync.canAdmit(kind, "k"), false, kind);
    assert.deepEqual(h.sync.acknowledge({ kind: "chat" as never, eventId: E1, generation: 0 }).accepted, false);
  });

  it("저장소 접근이 예외여도 메모리로 계속 동작한다", async () => {
    const server = makeServer();
    const deny = () => { throw new Error("denied"); };
    const bad = { get length(): number { return deny(); }, key: deny, getItem: deny, setItem: deny, removeItem: deny };
    const h = makeSync(server, { storage: bad as never });
    await h.sync.start();
    assert.equal(h.sync.isReady(), true);
    assert.equal(h.sync.acknowledge(syn(E1)).accepted, true);
    await h.sync.resync();
    assert.equal(server.acks.length, 1);
    assert.equal(h.sync.isServerAcknowledged("synthetic", key(E1, 0)), true);
  });

  it("합성만 켠 컨트롤러는 내부 매칭 확인을 받지 않는다(D0 격리 유지)", async () => {
    const server = makeServer();
    const h = makeSync(server);
    await h.sync.start();
    const r = h.sync.acknowledge({ kind: "match", customerId: E1, propertyId: E2 });
    assert.equal(r.accepted, false);
    assert.equal(h.sync.snapshot().outbox, 0);
    assert.equal(server.calls.post, 0);
  });
});

/* ───────── 2-D1: 게이트 · 내부 매칭 ───────── */

import {
  ALERT_D1_BUILD_ENABLED,
  internalOutboxKey,
  isAlertD1BuildEnabled,
  isAlertD1ClientEnabled,
  isAlertD1ServerEnabled,
  isLoopbackHostname,
  outboxEventKey,
  pairEventKey,
} from "./alertAcknowledgements";

describe("D1 게이트", () => {
  const local = "http://127.0.0.1:54321";
  it("기본(운영 포함)은 꺼져 있다 — 빌드 플래그가 없으면 종류도 비어 있다", () => {
    assert.equal(ALERT_D1_BUILD_ENABLED, false);
    assert.equal(ALERT_ACK_ENABLED_KINDS.length, 0);
  });

  it("빌드 게이트: 플래그 \"1\" + 정확한 루프백 Supabase 호스트일 때만", () => {
    assert.equal(isAlertD1BuildEnabled({ NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: local }), true);
    assert.equal(isAlertD1BuildEnabled({ NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321" }), true);
    assert.equal(isAlertD1BuildEnabled({ NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: "http://[::1]:54321" }), true);
    assert.equal(isAlertD1BuildEnabled({ NEXT_PUBLIC_SUPABASE_URL: local }), false);
    assert.equal(isAlertD1BuildEnabled({ NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: "true", NEXT_PUBLIC_SUPABASE_URL: local }), false);
    assert.equal(isAlertD1BuildEnabled({ NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: "0", NEXT_PUBLIC_SUPABASE_URL: local }), false);
    for (const url of ["https://abc.supabase.co", "https://localhost.evil.com", "http://127.0.0.1.evil.com", "http://10.0.0.5:54321", "not a url", ""]) {
      assert.equal(isAlertD1BuildEnabled({ NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: url }), false, url);
    }
    assert.equal(isAlertD1BuildEnabled({ NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: "1" }), false);
  });

  it("클라이언트 게이트: 실제 접속 호스트도 로컬이어야 한다", () => {
    const env = { NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: local };
    assert.equal(isAlertD1ClientEnabled(env, "localhost"), true);
    assert.equal(isAlertD1ClientEnabled(env, "127.0.0.1"), true);
    assert.equal(isAlertD1ClientEnabled(env, "direction.example.com"), false);
    assert.equal(isAlertD1ClientEnabled(env, "localhost.evil.com"), false);
    assert.equal(isAlertD1ClientEnabled(env, ""), false);
    assert.equal(isAlertD1ClientEnabled(env, undefined), false);
    assert.equal(isAlertD1ClientEnabled({ NEXT_PUBLIC_SUPABASE_URL: local }, "localhost"), false);
  });

  it("서버 게이트: 같은 플래그·로컬 Supabase + 요청 hostname 이 모두 로컬일 때만(호스트를 모르면 거짓)", () => {
    const env = { NEXT_PUBLIC_ALERT_D1_TEST_ENABLED: "1", NEXT_PUBLIC_SUPABASE_URL: local };
    assert.equal(isAlertD1ServerEnabled(env, ["localhost", "localhost"]), true);
    assert.equal(isAlertD1ServerEnabled(env, ["localhost"]), true);
    assert.equal(isAlertD1ServerEnabled(env, ["localhost", "app.example.com"]), false, "Host 헤더가 외부면 거짓");
    assert.equal(isAlertD1ServerEnabled(env, []), false);
    assert.equal(isAlertD1ServerEnabled({ NEXT_PUBLIC_SUPABASE_URL: local }, ["localhost"]), false);
    assert.equal(isAlertD1ServerEnabled({ ...env, NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" }, ["localhost"]), false);
  });

  it("루프백 판정은 정확히 일치해야 한다", () => {
    for (const h of ["localhost", "LOCALHOST", "127.0.0.1", "::1", "[::1]"]) assert.equal(isLoopbackHostname(h), true, h);
    for (const h of ["", null, undefined, "localhost.", "foo.localhost", "127.0.0.2", "0.0.0.0", "evil-localhost"]) assert.equal(isLoopbackHostname(h as never), false, String(h));
  });
});

describe("내부 매칭 확인(D1) — 키·전송 대기", () => {
  const C1 = "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const P1 = "22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  it("사건 키는 종류·방향과 무관한 쌍 키(소문자)이고 전송 대기 키만 종류를 구분한다", () => {
    assert.equal(pairEventKey(C1.toUpperCase(), P1), `pair:${C1}::${P1}`);
    assert.notEqual(internalOutboxKey("match", C1, P1), internalOutboxKey("newMatch", C1, P1));
    const item = parseStoredOutboxItem(JSON.stringify({ kind: "match", customerId: C1, propertyId: P1, queuedAt: 5 }));
    assert.ok(item);
    assert.equal(outboxEventKey(item!), pairEventKey(C1, P1));
    assert.equal(item!.key, internalOutboxKey("match", C1, P1));
  });

  it("저장본 복원: 내부 매칭은 UUID 쌍이 맞을 때만, 형식이 틀리면 버린다", () => {
    assert.equal(parseStoredOutboxItem(JSON.stringify({ kind: "newMatch", customerId: C1, propertyId: P1, queuedAt: 5 }))?.kind, "newMatch");
    assert.equal(parseStoredOutboxItem(JSON.stringify({ kind: "match", customerId: "x", propertyId: P1, queuedAt: 5 })), null);
    assert.equal(parseStoredOutboxItem(JSON.stringify({ kind: "match", customerId: C1, queuedAt: 5 })), null);
    assert.equal(parseStoredOutboxItem(JSON.stringify({ kind: "chat", customerId: C1, propertyId: P1, queuedAt: 5 })), null);
  });

  /** 050 ack_alert_pair 의미를 흉내 낸 가짜 서버 — 허용 쌍만 기록하고 나머지는 거절 */
  function pairServer(allowed: Set<string>) {
    const acks: Array<{ kind: string; key: string; seq: number }> = [];
    const calls = { post: 0, get: 0 };
    const respond = (status: number, body: unknown) => ({ status, json: async () => body }) as unknown as Response;
    const fetchImpl = (async (input: string, init?: RequestInit) => {
      const url = new URL(input, "http://x");
      if (init?.method === "POST") {
        calls.post += 1;
        const body = JSON.parse(String(init.body)) as { acks: Array<{ kind: string; customerId: string; propertyId: string }> };
        const results = body.acks.map((a) => {
          const resultKey = `${a.kind}|${pairEventKey(a.customerId, a.propertyId)}`;
          if (!allowed.has(`${a.kind}|${a.customerId}::${a.propertyId}`)) return { key: resultKey, result: "rejected", seq: null };
          const hit = acks.find((x) => x.kind === a.kind && x.key === pairEventKey(a.customerId, a.propertyId));
          if (hit) return { key: resultKey, result: "duplicate", seq: hit.seq };
          const seq = acks.length + 1;
          acks.push({ kind: a.kind, key: pairEventKey(a.customerId, a.propertyId), seq });
          return { key: resultKey, result: "acked", seq };
        });
        return respond(200, { ok: true, results });
      }
      calls.get += 1;
      const after = Number(url.searchParams.get("after"));
      const latest = acks.length;
      const rows = acks.filter((a) => a.seq > (after > latest ? 0 : after));
      return respond(200, {
        ok: true,
        acks: rows.map((r) => ({ ...r, ackedAt: "t" })),
        latest,
        hasMore: false,
        reset: after > latest,
      });
    }) as unknown as typeof fetch;
    return { acks, calls, fetchImpl };
  }

  function internalSync(server: ReturnType<typeof pairServer>, storage = memStorage()) {
    return {
      storage,
      sync: createAckSync({
        userId: U1,
        enabledKinds: ["match", "newMatch"],
        getToken: async () => "tok",
        isCurrent: () => true,
        fetchImpl: server.fetchImpl,
        safetyIntervalMs: 0,
        storage,
      }),
    };
  }

  it("직접 확인은 즉시 이 기기에서 확인으로 보이고 서버에는 한 번만, 종류별로 따로 기록된다", async () => {
    const server = pairServer(new Set([`match|${C1}::${P1}`, `newMatch|${C1}::${P1}`]));
    const h = internalSync(server);
    await h.sync.start();
    const k = pairEventKey(C1, P1);
    assert.equal(h.sync.canAdmit("match", k), true);
    assert.deepEqual(h.sync.acknowledge({ kind: "match", customerId: C1, propertyId: P1 }), { accepted: true, key: k });
    assert.equal(h.sync.acknowledge({ kind: "match", customerId: C1.toUpperCase(), propertyId: P1 }).accepted, true);
    assert.equal(h.sync.isAcknowledged("match", k), true);
    assert.equal(h.sync.isAcknowledged("newMatch", k), false, "같은 쌍이라도 종류가 다르면 확인되지 않는다");
    assert.equal(h.sync.canAdmit("newMatch", k), true);
    await h.sync.resync();
    assert.equal(server.acks.length, 1);
    assert.equal(h.sync.isServerAcknowledged("match", k), true);
    assert.deepEqual(h.sync.ackedKeys("match", false), [k]);
    assert.deepEqual(h.sync.ackedKeys("newMatch"), []);
    assert.equal(h.sync.canAdmit("match", k), false);
  });

  it("다른 고객·매물 쌍은 확인되지 않는다(같은 고객의 다른 쌍 포함)", async () => {
    const P2 = "33333333-cccc-4ccc-8ccc-cccccccccccc";
    const server = pairServer(new Set([`match|${C1}::${P1}`, `match|${C1}::${P2}`]));
    const h = internalSync(server);
    await h.sync.start();
    h.sync.acknowledge({ kind: "match", customerId: C1, propertyId: P1 });
    await h.sync.resync();
    assert.equal(h.sync.canAdmit("match", pairEventKey(C1, P2)), true);
    assert.equal(h.sync.canAdmit("match", pairEventKey(C1, P1)), false);
  });

  it("서버가 거절하면(숨김·권한 소멸·성립하지 않는 쌍) 확인을 되돌리고 알린다 — 오프라인 전송 대기 포함", async () => {
    const server = pairServer(new Set());
    const h = internalSync(server);
    const rejected: string[] = [];
    await h.sync.start();
    h.sync.onRejected((kind, k) => rejected.push(`${kind}|${k}`));
    h.sync.acknowledge({ kind: "match", customerId: C1, propertyId: P1 });
    assert.equal(h.sync.isAcknowledged("match", pairEventKey(C1, P1)), true);
    await h.sync.resync();
    assert.deepEqual(rejected, [`match|${pairEventKey(C1, P1)}`]);
    assert.equal(h.sync.isAcknowledged("match", pairEventKey(C1, P1)), false);
    assert.equal(h.sync.snapshot().outbox, 0);
  });

  it("UUID 가 아닌 쌍·꺼진 종류는 받지 않는다", async () => {
    const server = pairServer(new Set());
    const h = internalSync(server);
    await h.sync.start();
    assert.equal(h.sync.acknowledge({ kind: "match", customerId: "c1", propertyId: "p1" }).accepted, false);
    assert.equal(h.sync.acknowledge({ kind: "synthetic", eventId: E1, generation: 0 }).accepted, false, "합성은 이 컨트롤러에서 꺼짐");
    assert.equal(h.sync.snapshot().outbox, 0);
  });

  it("전송 대기는 사건별 저장 키로 남고 재시작해도 다시 보내며, 응답 키(종류|쌍)로 정리된다", async () => {
    const server = pairServer(new Set([`match|${C1}::${P1}`]));
    const storage = memStorage();
    const offline = (async () => { throw new TypeError("offline"); }) as unknown as typeof fetch;
    const first = createAckSync({
      userId: U1, enabledKinds: ["match", "newMatch"], getToken: async () => "tok", isCurrent: () => true,
      fetchImpl: offline, safetyIntervalMs: 0, storage,
    });
    await first.start();
    first.acknowledge({ kind: "match", customerId: C1, propertyId: P1 });
    assert.ok(storage.m.get(outboxStorageKey(U1, internalOutboxKey("match", C1, P1))));
    assert.equal(first.isReady(), false);
    first.stop();
    const second = internalSync(server, storage);
    await second.sync.start();
    assert.equal(server.acks.length, 1);
    assert.deepEqual([...storage.m.keys()].filter((x) => x.startsWith("realty_alert_ack_outbox_v2:")), []);
    assert.equal(second.sync.isServerAcknowledged("match", pairEventKey(C1, P1)), true);
  });
});

describe("맞추기 실패 뒤 재시도", () => {
  const settle = async () => { for (let i = 0; i < 30; i += 1) await Promise.resolve(); await new Promise((r) => setImmediate(r)); };

  async function run(opts: { kinds?: readonly ("synthetic" | "share")[]; retryDelaysMs?: readonly number[] }, body: (h: {
    sync: ReturnType<typeof createAckSync>; calls: () => number; fail: (v: "all" | "shares" | null) => void; tick: (ms: number) => Promise<void>;
  }) => Promise<void>) {
    mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
    let failing: "all" | "shares" | null = "all";
    let calls = 0;
    const fetchImpl = (async (input: string) => {
      const shares = String(input).includes("shares=1");
      if (!shares) calls += 1;
      if (failing === "all" || (failing === "shares" && shares)) throw new TypeError("network");
      return { status: 200, json: async () => (shares ? { events: [], count: 0 } : { ok: true, acks: [], latest: 0, hasMore: false, reset: false }) };
    }) as unknown as typeof fetch;
    const sync = createAckSync({
      userId: U1, enabledKinds: opts.kinds ?? ["synthetic"], getToken: async () => "tok", isCurrent: () => true,
      fetchImpl, storage: memStorage(), retryDelaysMs: opts.retryDelaysMs,
    });
    try {
      await sync.start();
      await body({ sync, calls: () => calls, fail: (v) => { failing = v; }, tick: async (ms) => { mock.timers.tick(ms); await settle(); } });
    } finally {
      sync.stop();
      mock.timers.reset();
    }
  }

  it("한 번 실패하면 60초 주기를 기다리지 않고 5초 뒤 복구하고, 복구 뒤에는 더 요청하지 않는다", async () => {
    await run({}, async (h) => {
      assert.equal(h.sync.isReady(), false);
      h.fail(null);
      await h.tick(4_999);
      assert.equal(h.calls(), 1);
      await h.tick(1);
      assert.equal(h.calls(), 2);
      assert.equal(h.sync.isReady(), true);
      await h.tick(50_000);
      assert.equal(h.calls(), 2);
    });
  });

  it("계속 실패하면 간격을 늘리다가 멈추고 주기 조회에 맡긴다", async () => {
    assert.deepEqual([...ACK_RETRY_DELAYS_MS], [5_000, 10_000, 20_000, 40_000]);
    await run({ retryDelaysMs: [5_000, 10_000] }, async (h) => {
      await h.tick(5_000);
      assert.equal(h.calls(), 2);
      await h.tick(9_999);
      assert.equal(h.calls(), 2);
      await h.tick(1);
      assert.equal(h.calls(), 3);
      await h.tick(44_999);
      assert.equal(h.calls(), 3, "재시도를 모두 쓰면 주기 조회까지 요청하지 않는다");
      await h.tick(1);
      assert.equal(h.calls(), 4, "60초 주기 조회");
    });
  });

  it("복구한 뒤 다시 실패하면 5초부터 다시 센다", async () => {
    await run({}, async (h) => {
      await h.tick(5_000);
      h.fail(null);
      await h.tick(10_000);
      assert.equal(h.sync.isReady(), true);
      h.fail("all");
      await h.sync.resync();
      const before = h.calls();
      h.fail(null);
      await h.tick(5_000);
      assert.equal(h.calls(), before + 1);
      assert.equal(h.sync.isReady(), true);
    });
  });

  it("공유 목록만 실패해도 5초 뒤 다시 읽는다", async () => {
    await run({ kinds: ["share"] }, async (h) => {
      h.fail("shares");
      await h.sync.resync();
      assert.equal(h.sync.shareSnapshot(), null);
      h.fail(null);
      await h.tick(5_000);
      assert.notEqual(h.sync.shareSnapshot(), null);
    });
  });

  it("멈추면 예약한 재시도를 보내지 않는다", async () => {
    await run({}, async (h) => {
      h.sync.stop();
      h.fail(null);
      await h.tick(120_000);
      assert.equal(h.calls(), 1);
    });
  });
});
