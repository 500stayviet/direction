import { createAckSync } from "./alertAcknowledgements.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { clearCounterpartNames, getCounterpartNames, setCounterpartNames } from "./counterpartNames.ts";
import {
  attachChatAckSync,
  EMPTY_UNREAD,
  READ_BATCH_MAX,
  applyUnreadSnapshot,
  applyUnreadSnapshotAtEpoch,
  canMarkRead,
  clearUnread,
  createReadQueue,
  consumeUnreadEvents,
  diffUnreadByThread,
  isBubbleReadable,
  ensureUnreadOwner,
  setThreadUnread,
  settleGoneThread,
  getUnreadEpoch,
  invalidateUnreadFetches,
  getUnreadEvents,
  getUnreadSnapshot,
  parseUnreadResponse,
  unreadBadgeText,
  unreadForMatch,
  type UnreadSnapshot,
} from "./inquiryUnread.ts";

const snap = (by: Record<string, number>): UnreadSnapshot => ({
  total: Object.values(by).reduce((a, b) => a + b, 0),
  byThread: by,
});
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

describe("2-D4 정확한 미읽음 집합", () => {
  const room = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  const at = "2026-12-19T00:00:00.123456Z";
  const message = (i: number) => `33333333-3333-4333-8333-${String(i).padStart(12, "0")}`;
  const key = (i: number, t = room) => `chat:${t}@${at}|${message(i)}`;
  const row = (ids: number[], t = room) => ({
    threadId: t, unreadCount: ids.length, notificationKeys: ids.map(i => key(i, t)),
    lastUnread: { at, messageId: message(ids[ids.length - 1]) },
  });
  function exact(ids: number[], more: number[] = []) {
    return parseUnreadResponse({ exact: true, total: ids.length + more.length,
      threads: [...(ids.length ? [row(ids)] : []), ...(more.length ? [row(more, other)] : [])] })!;
  }

  it("누락·다른 방·중복·역순·대표 위치 불일치는 성공으로 취급하지 않는다", () => {
    for (const keys of [[key(2)], [key(1, other), key(2)], [key(2), key(2)], [key(3), key(2)], [key(1), key(3)]]) {
      assert.equal(parseUnreadResponse({ exact: true, total: 2, threads: [{ ...row([1, 2]), notificationKeys: keys }] }), null);
    }
  });

  it("최초 배지, 같은 시각 같은 건수의 위치 전진·후발 낮은 ID, 자동 종료와 열린 방", () => {
    const uid = "d4-position";
    ensureUnreadOwner(uid);
    applyUnreadSnapshot(uid, exact([1]));
    assert.deepEqual(getUnreadEvents(uid), []);
    applyUnreadSnapshot(uid, exact([3]));
    assert.deepEqual(getUnreadEvents(uid).map(e => e.id), [key(3)]);
    applyUnreadSnapshot(uid, exact([2, 3], [4]), { openThreadId: other });
    assert.deepEqual(getUnreadEvents(uid).map(e => e.id), [key(3), key(2)]);
    consumeUnreadEvents(uid, [key(3)]);
    applyUnreadSnapshot(uid, exact([2, 3], [4]), { openThreadId: other });
    assert.deepEqual(getUnreadEvents(uid).map(e => e.id), [key(2)]);
    assert.equal(getUnreadSnapshot(uid)?.total, 3);
    ensureUnreadOwner(null);
  });

  it("묶음 직접 확인 중 후속 수신, 실제 읽음과 중복 및 늦은 조회에도 다른 방·후속 메시지는 유지", async () => {
    const uid = "d4-union";
    ensureUnreadOwner(uid);
    const sync = createAckSync({ userId: uid, enabledKinds: ["chat"], getToken: async () => null,
      safetyIntervalMs: 0, isCurrent: () => true });
    const detach = attachChatAckSync(uid, sync, () => true);
    await sync.start();
    try {
      applyUnreadSnapshot(uid, exact([]));
      applyUnreadSnapshot(uid, exact([1, 2], [9]));
      const keys = getUnreadEvents(uid).filter(e => e.groupKey === key(2)).map(e => e.id);
      assert.deepEqual(keys, [key(1), key(2)]);
      applyUnreadSnapshot(uid, exact([1, 2, 3], [9]));
      assert.ok(sync.acknowledgeChat(keys));
      assert.deepEqual(getUnreadSnapshot(uid)?.byThread, { [room]: 1, [other]: 1 });
      for (const ids of [[2, 3], [3], [1, 2, 3]]) {
        applyUnreadSnapshot(uid, exact(ids, [9]));
        assert.equal(getUnreadSnapshot(uid)?.total, 2);
        assert.equal(getUnreadSnapshot(uid)?.positionByThread?.[room]?.messageId, message(3));
        assert.deepEqual(getUnreadEvents(uid).map(e => e.id).sort(), [key(3), key(9, other)]);
      }
      settleGoneThread(uid, room);
      sync.acknowledgeChat(keys);
      assert.equal(getUnreadSnapshot(uid)?.total, 1);
      ensureUnreadOwner("different");
      assert.equal(getUnreadSnapshot(uid), null);
    } finally { detach(); sync.stop(); ensureUnreadOwner(null); }
  });

  it("거절 직후에는 이전 조회를 되살리지 않고 다음 성공 집합으로 복구한다", async () => {
    const uid = "d4-rejected";
    ensureUnreadOwner(uid);
    applyUnreadSnapshot(uid, exact([]));
    applyUnreadSnapshot(uid, exact([1, 2]));
    const sync = createAckSync({
      userId: uid, enabledKinds: ["chat"], getToken: async () => "token", isCurrent: () => true, safetyIntervalMs: 0,
      fetchImpl: async (_, init) => Response.json(init?.method === "POST"
        ? { ok: true, results: [{ key: key(1), result: "rejected", seq: null }] }
        : { ok: true, latest: 0, reset: false, hasMore: false, acks: [] }),
    });
    const detach = attachChatAckSync(uid, sync, () => true);
    try {
      await sync.start();
      const epoch = getUnreadEpoch();
      sync.acknowledgeChat([key(1)]);
      await sync.resync();
      assert.equal(sync.snapshot().outbox, 0);
      assert.equal(applyUnreadSnapshotAtEpoch(uid, exact([1, 2]), epoch), "stale");
      assert.equal(getUnreadSnapshot(uid)?.total, 1);
      applyUnreadSnapshot(uid, exact([2, 3]));
      assert.equal(getUnreadSnapshot(uid)?.total, 2);
      assert.deepEqual(getUnreadEvents(uid).map(e => e.id), [key(2), key(3)]);
    } finally { detach(); sync.stop(); ensureUnreadOwner(null); }
  });

  it("첫 설치 기준 이후 미표시 대기는 재시작 시 복원하고 100건씩 분할한다", () => {
    const uid = "d4-baseline";
    const saved = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const values = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
      getItem: (k: string) => values.get(k), setItem: (k: string, v: string) => values.set(k, v),
    } });
    try {
      ensureUnreadOwner(uid);
      applyUnreadSnapshot(uid, exact([1]));
      applyUnreadSnapshot(uid, exact([1, 2]));
      ensureUnreadOwner(null);
      ensureUnreadOwner(uid);
      applyUnreadSnapshot(uid, exact(Array.from({ length: 102 }, (_, i) => i + 1)));
      const pending = getUnreadEvents(uid);
      assert.equal(pending.length, 101);
      assert.equal(pending[0].id, key(2));
      assert.equal(pending[99].groupKey, key(101));
      assert.equal(pending[100].groupKey, key(102));
      assert.equal(getUnreadSnapshot(uid)?.total, 102);
    } finally {
      if (saved) Object.defineProperty(globalThis, "localStorage", saved);
      else Reflect.deleteProperty(globalThis, "localStorage");
      ensureUnreadOwner(null);
    }
  });

  it("원격 확인은 카드·배지를 제거하되 확인을 재전송하지 않는다", async () => {
    const uid = "d4-remote";
    ensureUnreadOwner(uid);
    applyUnreadSnapshot(uid, exact([]));
    applyUnreadSnapshot(uid, exact([1, 2]));
    const sync = createAckSync({
      userId: uid, enabledKinds: ["chat"], getToken: async () => "token", isCurrent: () => true, safetyIntervalMs: 0,
      fetchImpl: async (_, init) => {
        assert.equal(init?.method, "GET");
        return Response.json({ ok: true, latest: 1, reset: false, hasMore: false,
          acks: [{ kind: "chat", key: key(2), seq: 1, ackedAt: at }] });
      },
    });
    const detach = attachChatAckSync(uid, sync, () => true);
    try {
      await sync.start();
      assert.equal(sync.isReady(), true);
      assert.equal(sync.snapshot().outbox, 0);
      assert.equal(getUnreadSnapshot(uid)?.total, 1);
      assert.deepEqual(getUnreadEvents(uid).map(e => e.id), [key(1)]);
    } finally { detach(); sync.stop(); ensureUnreadOwner(null); }
  });
});

describe("미읽음 응답 검증", () => {
  it("정상·빈 응답을 받아들인다", () => {
    assert.deepEqual(parseUnreadResponse({ ok: true, total: 0, threads: [] }), { total: 0, byThread: {} });
    assert.deepEqual(parseUnreadResponse({ total: 5, threads: [{ threadId: "a", unreadCount: 3 }, { threadId: "b", unreadCount: 2 }] }), {
      total: 5,
      byThread: { a: 3, b: 2 },
    });
  });

  it("null·공란·중복·음수·비정수·범위 밖·합계 불일치는 성공으로 다루지 않는다", () => {
    const bad: unknown[] = [
      null,
      {},
      { total: 1 },
      { total: "1", threads: [{ threadId: "a", unreadCount: 1 }] },
      { total: -1, threads: [] },
      { total: 1.5, threads: [] },
      { total: Number.MAX_SAFE_INTEGER + 1, threads: [] },
      { total: 1, threads: [{ threadId: "", unreadCount: 1 }] },
      { total: 1, threads: [{ threadId: null, unreadCount: 1 }] },
      { total: 1, threads: [{ threadId: "a", unreadCount: 0 }] },
      { total: 1, threads: [{ threadId: "a", unreadCount: "1" }] },
      { total: 2, threads: [{ threadId: "a", unreadCount: 1 }, { threadId: "a", unreadCount: 1 }] },
      { total: 9, threads: [{ threadId: "a", unreadCount: 1 }] },
    ];
    for (const b of bad) assert.equal(parseUnreadResponse(b), null, JSON.stringify(b));
  });

  it("배지는 99 초과 시 99+", () => {
    assert.equal(unreadBadgeText(1), "1");
    assert.equal(unreadBadgeText(99), "99");
    assert.equal(unreadBadgeText(100), "99+");
    assert.equal(unreadBadgeText(1234), "99+");
  });
});

describe("알림 판정", () => {
  it("첫 스냅샷은 배지만, 동일·감소는 사건 없음, 증가는 방별 사건", () => {
    assert.deepEqual(diffUnreadByThread(null, snap({ a: 3 }), null), []);
    assert.deepEqual(diffUnreadByThread(snap({ a: 3 }), snap({ a: 3 }), null), []);
    assert.deepEqual(diffUnreadByThread(snap({ a: 3 }), snap({ a: 1 }), null), []);
    assert.deepEqual(diffUnreadByThread(snap({ a: 3 }), snap({}), null), []);
    assert.deepEqual(diffUnreadByThread(snap({ a: 1 }), snap({ a: 3 }), null), [{ threadId: "a", added: 2 }]);
    assert.deepEqual(diffUnreadByThread(snap({}), snap({ b: 1 }), null), [{ threadId: "b", added: 1 }]);
  });

  it("여러 방이 늘면 방마다 따로, 열린 방의 증가는 사건으로 만들지 않는다", () => {
    assert.deepEqual(diffUnreadByThread(snap({}), snap({ a: 1, b: 2 }), null), [
      { threadId: "a", added: 1 },
      { threadId: "b", added: 2 },
    ]);
    assert.deepEqual(diffUnreadByThread(snap({}), snap({ a: 2 }), "a"), []);
    assert.deepEqual(diffUnreadByThread(snap({}), snap({ a: 2, b: 1 }), "a"), [{ threadId: "b", added: 1 }]);
  });
});

describe("계정별 단일 저장소", () => {
  it("첫 적용은 사건 없이 배지만, 이후 증가는 방별 사건·반복 적용은 중복 없음·소비한 것만 사라진다", () => {
    ensureUnreadOwner(null);
    ensureUnreadOwner("u1");
    assert.equal(getUnreadSnapshot("u1"), null, "응답 전에는 모른다(가짜 0 없음)");
    assert.equal(applyUnreadSnapshot("u1", snap({ a: 1 })), true);
    assert.equal(getUnreadEvents("u1").length, 0);
    applyUnreadSnapshot("u1", snap({ a: 1, b: 2, c: 1 }));
    const ev = getUnreadEvents("u1");
    assert.deepEqual(ev.map((e) => [e.threadId, e.added]), [["b", 2], ["c", 1]]);
    applyUnreadSnapshot("u1", snap({ a: 1, b: 2, c: 1 })); // 같은 스냅샷 반복
    assert.equal(getUnreadEvents("u1"), ev, "참조 유지");
    applyUnreadSnapshot("u1", snap({ a: 1, b: 3, c: 1 })); // 같은 방 추가 증가는 새 사건
    assert.equal(getUnreadEvents("u1").length, 3);
    const unreadBeforeDismiss = getUnreadSnapshot("u1");
    consumeUnreadEvents("u1", [ev[0].id]);
    assert.equal(getUnreadSnapshot("u1"), unreadBeforeDismiss, "배너만 닫으면 미읽음 배지와 집계는 그대로");
    assert.deepEqual(getUnreadEvents("u1").map((e) => e.threadId), ["c", "b"]);
    applyUnreadSnapshot("u1", snap({ a: 1 })); // 감소 — 대기 사건은 유지(이미 일어난 일)
    assert.equal(getUnreadEvents("u1").length, 2);
    ensureUnreadOwner(null);
  });

  it("열린 방으로 들어오면 그 방의 대기 사건은 버린다", () => {
    ensureUnreadOwner("u1");
    applyUnreadSnapshot("u1", snap({}));
    applyUnreadSnapshot("u1", snap({ a: 1, b: 1 }));
    applyUnreadSnapshot("u1", snap({ a: 1, b: 1 }), { openThreadId: "a" });
    assert.deepEqual(getUnreadEvents("u1").map((e) => e.threadId), ["b"]);
    ensureUnreadOwner(null);
  });

  it("계정 전환 시 이전 상태·사건을 버리고 이전 계정의 늦은 응답은 무시한다", () => {
    ensureUnreadOwner("u1");
    applyUnreadSnapshot("u1", snap({ a: 1 }));
    applyUnreadSnapshot("u1", snap({ a: 5 }));
    assert.equal(getUnreadEvents("u1").length, 1);
    ensureUnreadOwner("u2");
    assert.equal(getUnreadSnapshot("u1"), null);
    assert.equal(getUnreadSnapshot("u2"), null);
    assert.equal(getUnreadEvents("u1").length, 0);
    assert.equal(getUnreadEvents("u2").length, 0);
    assert.equal(applyUnreadSnapshot("u1", snap({ z: 9 })), false);
    assert.equal(getUnreadSnapshot("u2"), null);
    // 새 계정의 첫 스냅샷은 사건 없이 기준만
    applyUnreadSnapshot("u2", snap({ x: 4 }));
    assert.equal(getUnreadEvents("u2").length, 0);
    assert.equal(getUnreadSnapshot("u2")?.total, 4);
    clearUnread("u2");
    assert.equal(getUnreadSnapshot("u2"), null);
    ensureUnreadOwner(null);
  });

  it("같은 내용은 같은 객체를 유지하고 빈 상수는 가짜 0 이 아닌 기본값일 뿐이다", () => {
    ensureUnreadOwner("u1");
    const a = snap({ a: 1 });
    applyUnreadSnapshot("u1", a);
    applyUnreadSnapshot("u1", snap({ a: 1 }));
    assert.equal(getUnreadSnapshot("u1"), a);
    assert.equal(EMPTY_UNREAD.total, 0);
    ensureUnreadOwner(null);
  });
});

describe("실제 읽음 큐", () => {
  function make(results: ("ok" | "fail" | "auth" | "gone" | "bad")[] = []) {
    const sent: string[][] = [];
    let saved = 0;
    let lost = 0;
    let gone = 0;
    let gate: (() => void) | null = null;
    let hold = false;
    const q = createReadQueue({
      onGone: () => void (gone += 1),
      send: async (ids) => {
        sent.push(ids);
        if (hold) await new Promise<void>((r) => (gate = r));
        const r = results.shift() ?? "ok";
        return r === "ok" ? { ok: true } : { ok: false, status: r === "auth" ? 401 : r === "gone" ? 404 : r === "bad" ? 400 : 500 };
      },
      onSaved: () => void (saved += 1),
      onAuthLost: () => void (lost += 1),
    });
    return {
      q,
      sent,
      saved: () => saved,
      lost: () => lost,
      gone: () => gone,
      holdNext: () => (hold = true),
      release: () => {
        hold = false;
        gate?.();
      },
    };
  }

  it("본 ID 만 한 번 저장하고 성공 뒤 전역 갱신을 요청하며 반복 노출은 다시 보내지 않는다", async () => {
    const h = make();
    h.q.see(["m1", "m2"]);
    await h.q.flush();
    assert.deepEqual(h.sent, [["m1", "m2"]]);
    assert.equal(h.saved(), 1);
    h.q.see(["m1", "m2"]); // 다시 보여도 중복 저장 없음
    await h.q.flush();
    assert.equal(h.sent.length, 1);
    h.q.see(["m3"]);
    await h.q.flush();
    assert.deepEqual(h.sent[1], ["m3"]);
  });

  it("100개 단위로 나눠 순차 저장한다", async () => {
    const h = make();
    const ids = Array.from({ length: 250 }, (_, i) => `m${i}`);
    h.q.see(ids);
    await h.q.flush();
    assert.deepEqual(h.sent.map((b) => b.length), [READ_BATCH_MAX, READ_BATCH_MAX, 50]);
    assert.equal(new Set(h.sent.flat()).size, 250);
    assert.equal(h.saved(), 3);
  });

  it("요청 중 새로 보인 ID 는 끝난 뒤 이어서 합류한다(동시 요청 없음)", async () => {
    const h = make();
    h.holdNext();
    h.q.see(["a"]);
    const p = h.q.flush();
    await tick();
    h.q.see(["b"]);
    await h.q.flush(); // 진행 중 — 합류 예약
    assert.equal(h.sent.length, 1);
    h.release();
    await p;
    assert.deepEqual(h.sent, [["a"], ["b"]]);
  });

  it("실패한 ID 는 남겨 두었다가 다음 flush 에서 다시 보내고, 성공하면 더는 보내지 않는다", async () => {
    const h = make(["fail", "ok"]);
    h.q.see(["a"]);
    await h.q.flush();
    assert.equal(h.saved(), 0);
    assert.equal(h.q.pendingCount(), 1);
    await h.q.flush(); // 폴링 주기에 재시도
    assert.deepEqual(h.sent, [["a"], ["a"]]);
    assert.equal(h.q.pendingCount(), 0);
    await h.q.flush();
    assert.equal(h.sent.length, 2);
  });

  it("401 은 대기분을 비우고 큐를 종료해 이후 노출·flush 도 보내지 않는다", async () => {
    const h = make(["auth"]);
    h.q.see(["a", "b"]);
    await h.q.flush();
    assert.equal(h.lost(), 1);
    assert.equal(h.q.pendingCount(), 0);
    assert.equal(h.q.isClosed(), true);
    h.q.see(["c", "a"]); // 401 뒤 추가 노출
    await h.q.flush();
    assert.equal(h.q.pendingCount(), 0);
    assert.equal(h.sent.length, 1, "추가 요청 없음");
    assert.equal(h.lost(), 1, "콜백 중복 없음");
  });

  it("404 도 대기분을 비우고 종료하며 방 종료 콜백을 한 번만 부른다", async () => {
    const h = make(["gone"]);
    h.q.see(["a"]);
    await h.q.flush();
    assert.equal(h.gone(), 1);
    assert.equal(h.lost(), 0);
    h.q.see(["b"]);
    await h.q.flush();
    assert.equal(h.sent.length, 1);
    assert.equal(h.gone(), 1);
  });

  it("일시 실패는 큐를 종료하지 않아 새로 보인 ID 와 함께 재시도한다", async () => {
    const h = make(["fail", "ok"]);
    h.q.see(["a"]);
    await h.q.flush();
    assert.equal(h.q.isClosed(), false);
    h.q.see(["b"]);
    await h.q.flush();
    assert.deepEqual(h.sent[1].sort(), ["a", "b"]);
    assert.equal(h.q.pendingCount(), 0);
  });

  it("거절된(400) 묶음의 ID 는 버리고 그 뒤 정상 메시지 읽음은 계속 처리한다(만료 ID 가 영구히 막지 않음)", async () => {
    const h = make(["bad", "ok"]);
    h.q.see(["expired-1"]);
    await h.q.flush();
    assert.equal(h.q.pendingCount(), 0, "거절된 ID 는 남지 않는다");
    assert.equal(h.q.isClosed(), false);
    h.q.see(["good-1"]);
    await h.q.flush();
    assert.deepEqual(h.sent[1], ["good-1"]);
    assert.equal(h.saved(), 1);
  });

  it("요청 중 401 이 오면 그 사이 새로 보인 ID 도 보내지 않는다", async () => {
    const h = make(["auth"]);
    h.holdNext();
    h.q.see(["a"]);
    const p = h.q.flush();
    await tick();
    h.q.see(["b"]);
    await h.q.flush(); // 합류 예약
    h.release();
    await p;
    assert.equal(h.sent.length, 1);
    assert.equal(h.q.pendingCount(), 0);
  });

  it("정리(dispose) 뒤에는 보내지 않고 늦은 응답도 반영하지 않는다", async () => {
    const h = make();
    h.holdNext();
    h.q.see(["a"]);
    const p = h.q.flush();
    await tick();
    h.q.dispose();
    h.release();
    await p;
    assert.equal(h.saved(), 0, "방·계정이 바뀐 뒤의 응답은 무효");
    h.q.see(["z"]);
    await h.q.flush();
    assert.equal(h.sent.length, 1);
  });
});

describe("말풍선 가시 기준", () => {
  it("짧은 말풍선은 절반 이상 보여야 한다", () => {
    assert.equal(isBubbleReadable({ visibleHeight: 30, targetHeight: 40, rootHeight: 600 }), true);
    assert.equal(isBubbleReadable({ visibleHeight: 20, targetHeight: 40, rootHeight: 600 }), true);
    assert.equal(isBubbleReadable({ visibleHeight: 10, targetHeight: 40, rootHeight: 600 }), false);
  });

  it("화면보다 큰 긴 말풍선(1000자)은 영역 높이의 절반이 보이면 읽을 수 있다", () => {
    // 영역 400px, 말풍선 1500px: 비율로는 최대 0.27 이라 0.5 기준이면 영원히 안 읽힌다
    assert.equal(isBubbleReadable({ visibleHeight: 400, targetHeight: 1500, rootHeight: 400 }), true);
    assert.equal(isBubbleReadable({ visibleHeight: 200, targetHeight: 1500, rootHeight: 400 }), true);
    assert.equal(isBubbleReadable({ visibleHeight: 120, targetHeight: 1500, rootHeight: 400 }), false);
  });

  it("값이 이상하거나 보이지 않으면 읽지 않은 것으로 본다", () => {
    for (const m of [
      { visibleHeight: 0, targetHeight: 40, rootHeight: 400 },
      { visibleHeight: 10, targetHeight: 0, rootHeight: 400 },
      { visibleHeight: 10, targetHeight: 40, rootHeight: 0 },
      { visibleHeight: NaN, targetHeight: 40, rootHeight: 400 },
      { visibleHeight: -1, targetHeight: 40, rootHeight: 400 },
    ]) {
      assert.equal(isBubbleReadable(m), false, JSON.stringify(m));
    }
  });
});

describe("읽음 가능한 화면 상태", () => {
  it("보이고 포커스가 있을 때만 읽음 처리한다", () => {
    assert.equal(canMarkRead({ visibilityState: "visible", hasFocus: () => true }), true);
    assert.equal(canMarkRead({ visibilityState: "hidden", hasFocus: () => true }), false);
    assert.equal(canMarkRead({ visibilityState: "visible", hasFocus: () => false }), false);
    assert.equal(canMarkRead(null), false);
  });
});

describe("숨기기 직후 방별 미읽음 즉시 반영(8-12 UI)", () => {
  const mk = (byThread: Record<string, number>) => ({
    total: Object.values(byThread).reduce((a, b) => a + b, 0),
    byThread,
  });

  it("해당 방만 조정하고 합계를 맞추며 스냅샷이 없거나 다른 계정이면 무시한다", () => {
    ensureUnreadOwner(null);
    ensureUnreadOwner("h1");
    setThreadUnread("h1", "a", 0); // 스냅샷 전 — 가짜 값을 만들지 않는다
    assert.equal(getUnreadSnapshot("h1"), null);
    applyUnreadSnapshot("h1", mk({ a: 2, b: 1 }));
    setThreadUnread("other", "a", 0);
    assert.deepEqual(getUnreadSnapshot("h1"), mk({ a: 2, b: 1 }));
    setThreadUnread("h1", "a", 0);
    assert.deepEqual(getUnreadSnapshot("h1"), mk({ b: 1 }));
    setThreadUnread("h1", "b", 3); // 경계 뒤 새 수신이 있으면 그 수만 남는다
    assert.deepEqual(getUnreadSnapshot("h1"), mk({ b: 3 }));
    setThreadUnread("h1", "b", -1); // 이상한 값은 무시
    assert.deepEqual(getUnreadSnapshot("h1"), mk({ b: 3 }));
  });
});

describe("숨김·404 방 정리와 집계 응답 무효화(8-12 UI 보완)", () => {
  const mk = (byThread: Record<string, number>) => ({
    total: Object.values(byThread).reduce((a, b) => a + b, 0),
    byThread,
  });

  it("그 방의 배지·대기 알림 사건만 지우고 다른 방은 유지하며 세대를 올린다", () => {
    ensureUnreadOwner(null);
    ensureUnreadOwner("g1");
    applyUnreadSnapshot("g1", mk({ a: 1, b: 1 }));
    applyUnreadSnapshot("g1", mk({ a: 2, b: 2 })); // a·b 모두 증가 사건
    assert.equal(getUnreadEvents("g1").length, 2);
    const e0 = getUnreadEpoch();
    settleGoneThread("g1", "a");
    assert.ok(getUnreadEpoch() > e0);
    assert.deepEqual(getUnreadSnapshot("g1"), mk({ b: 2 }));
    assert.deepEqual(getUnreadEvents("g1").map((e) => e.threadId), ["b"]);
  });

  it("무효화된 오래된 응답을 적용하지 않는 쪽(동기화)이 쓰는 세대는 단조 증가하고 상태는 바꾸지 않는다", () => {
    ensureUnreadOwner("g2");
    applyUnreadSnapshot("g2", mk({ a: 1 }));
    const before = getUnreadSnapshot("g2");
    const e = getUnreadEpoch();
    invalidateUnreadFetches();
    assert.equal(getUnreadEpoch(), e + 1);
    assert.equal(getUnreadSnapshot("g2"), before);
  });

  it("다른 계정이거나 집계 전이어도 세대만 올리고 상태를 만들지 않는다", () => {
    ensureUnreadOwner("g3");
    settleGoneThread("g3", "z");
    assert.equal(getUnreadSnapshot("g3"), null);
    settleGoneThread("someone-else", "z");
    assert.equal(getUnreadSnapshot("g3"), null);
  });
});

describe("상대 업체명 표시 메타데이터의 수명(8-23-3)", () => {
  const seed = (uid: string) => {
    ensureUnreadOwner(uid);
    applyUnreadSnapshot(uid, snap({ t1: 2, t2: 1 }));
    setCounterpartNames(uid, "chat", new Map([["t1", "가게1"], ["t2", "가게2"]]));
    setCounterpartNames(uid, "external", new Map([["k", "협업가게"]]));
  };
  const chat = (uid: string) => [...getCounterpartNames(uid).chat.keys()].sort();

  it("방 미읽음이 0 이 되면 그 방 이름만 즉시 사라진다", () => {
    seed("u1");
    setThreadUnread("u1", "t1", 0);
    assert.deepEqual(chat("u1"), ["t2"]);
  });

  it("방이 사라지면(숨김·404) 그 방 이름만 즉시 사라지고 다른 방·협업 이름은 유지된다", () => {
    seed("u1");
    settleGoneThread("u1", "t2");
    assert.deepEqual(chat("u1"), ["t1"]);
    assert.equal(getCounterpartNames("u1").external.get("k"), "협업가게");
  });

  it("인증 만료(clearUnread)는 채팅 이름만 비우고 협업 이름은 유지한다", () => {
    seed("u1");
    clearUnread("u1");
    assert.deepEqual(chat("u1"), []);
    assert.equal(getCounterpartNames("u1").external.get("k"), "협업가게");
  });

  it("인증 만료 전에 시작한 응답은 무효화되어 지운 집계·이름을 되살리지 못한다", () => {
    seed("u1");
    const epochAtRequest = getUnreadEpoch(); // 조회 시작 시점의 세대
    clearUnread("u1");
    assert.notEqual(getUnreadEpoch(), epochAtRequest); // 동기화 훅은 세대가 다르면 응답을 버리고 다시 조회한다
    assert.equal(getUnreadSnapshot("u1"), null);
    assert.deepEqual(chat("u1"), []);
    // 다른 계정의 clear 는 세대를 올리지 않는다
    const e2 = getUnreadEpoch();
    clearUnread("other");
    assert.equal(getUnreadEpoch(), e2);
  });

  it("인증 만료·방 정리 전에 시작한 응답과 계정 전환 뒤의 응답은 실제로 적용되지 않는다", () => {
    seed("u1");
    // 인증 만료
    const e1 = getUnreadEpoch();
    clearUnread("u1");
    assert.equal(applyUnreadSnapshotAtEpoch("u1", snap({ t1: 5 }), e1), "stale");
    assert.equal(getUnreadSnapshot("u1"), null);
    assert.equal(getUnreadEvents("u1").length, 0);
    assert.deepEqual(chat("u1"), []);
    // 방 정리(숨김)
    seed("u1");
    const e2 = getUnreadEpoch();
    settleGoneThread("u1", "t1");
    assert.equal(applyUnreadSnapshotAtEpoch("u1", snap({ t1: 9 }), e2), "stale");
    assert.equal(getUnreadSnapshot("u1")?.byThread.t1, undefined);
    // 계정 전환 — 이전 계정의 응답은 무시
    const e3 = getUnreadEpoch();
    ensureUnreadOwner("u2");
    assert.equal(applyUnreadSnapshotAtEpoch("u1", snap({ t1: 3 }), e3), "ignored");
    assert.equal(getUnreadSnapshot("u2"), null);
    assert.deepEqual(chat("u2"), []);
    // 세대가 같고 계정이 맞으면 적용된다
    assert.equal(applyUnreadSnapshotAtEpoch("u2", snap({ t9: 1 }), getUnreadEpoch()), "applied");
    // 동기화 컴포넌트는 이 경로로만 응답을 적용한다
    const src = readFileSync("src/components/InquiryUnreadSync.tsx", "utf8");
    assert.match(src, /applyUnreadSnapshotAtEpoch\(userId, res\.unread, epoch/);
  });

  it("계정이 바뀌면 이전 계정의 채팅 이름이 남지 않고, 지연 응답으로 다시 들어오지 않는다", () => {
    seed("u1");
    ensureUnreadOwner("u2");
    assert.deepEqual(chat("u1"), []);
    // 이전 계정(u1)의 늦은 응답은 현재 계정(u2)에 반영되지 않는다
    setCounterpartNames("u1", "chat", new Map([["t1", "늦은응답"]]));
    assert.deepEqual(chat("u2"), []);
    clearCounterpartNames();
  });

  it("다른 계정의 방 정리 호출은 현재 계정 이름에 영향이 없다", () => {
    seed("u1");
    settleGoneThread("other", "t1");
    setThreadUnread("other", "t1", 0);
    assert.deepEqual(chat("u1"), ["t1", "t2"]);
  });
});

describe("협업 매칭별 미읽음", () => {
  it("반대 거래 방향, 기준 ID, 대상 공개 ID를 구분하고 읽음 즉시 반영", () => {
    const target = "nm_p_" + "x".repeat(32);
    const match = { baseKind: "customer", baseId: "mine", targetPublicId: target };
    const parsed = parseUnreadResponse({ total: 8, threads: [
      { threadId: "a", unreadCount: 3, match },
      { threadId: "b", unreadCount: 5, match: { ...match, baseId: "other" } },
    ] });
    assert.ok(parsed);
    assert.equal(unreadForMatch(parsed, "customer", "mine", target), 3);
    assert.equal(unreadForMatch(parsed, "customer", "other", target), 5);
    assert.equal(unreadForMatch(parsed, "property", "mine", target), 0);
    ensureUnreadOwner("match-test"); applyUnreadSnapshot("match-test", parsed);
    setThreadUnread("match-test", "a", 1);
    assert.equal(unreadForMatch(getUnreadSnapshot("match-test"), "customer", "mine", target), 1);
    setThreadUnread("match-test", "a", 0);
    assert.equal(unreadForMatch(getUnreadSnapshot("match-test"), "customer", "mine", target), 0);
    ensureUnreadOwner(null);
  });
  it("잘못된 공개 ID 필드는 무시하고 기존 채팅 미읽음 합계는 유지", () => {
    const value = parseUnreadResponse({ total: 2, threads: [{ threadId: "a", unreadCount: 2, match: { baseKind: "customer", baseId: "mine", targetPublicId: "raw-id" } }] });
    assert.equal(value?.total, 2);
    assert.equal(unreadForMatch(value, "customer", "mine", "raw-id"), 0);
  });
});

describe("미읽음 마지막 위치 — 같은 미읽음 수의 새 메시지·늦은 위치·구 응답 호환(ALERT-MULTI 2단계)", () => {
  const P1 = { at: "2026-12-17T01:02:03.123456Z", messageId: "33333333-3333-4333-8333-333333333333" };
  const P2 = { at: "2026-12-17T01:02:03.123457Z", messageId: "44444444-4444-4444-8444-444444444444" }; // 마이크로초 한 칸 뒤
  const P1b = { at: P1.at, messageId: "55555555-5555-4555-8555-555555555555" }; // 같은 시각, ID 가 더 큼
  const withPos = (by: Record<string, number>, pos: Record<string, { at: string; messageId: string }>): UnreadSnapshot => ({ ...snap(by), positionByThread: pos });

  it("구 서버 응답(위치 없음)은 기존대로 받는다 — 위치 필드는 선택이다", () => {
    const parsed = parseUnreadResponse({ total: 2, threads: [{ threadId: "a", unreadCount: 2 }] });
    assert.deepEqual(parsed, { total: 2, byThread: { a: 2 } });
    assert.equal(parsed?.positionByThread, undefined);
  });

  it("위치가 있으면 파싱하고, 형식이 다르면 위치만 버리며 집계는 유지한다", () => {
    const ok = parseUnreadResponse({ total: 1, threads: [{ threadId: "a", unreadCount: 1, lastUnread: { at: P1.at, messageId: P1.messageId.toUpperCase() } }] });
    assert.deepEqual(ok?.positionByThread, { a: P1 });
    for (const lastUnread of [{ at: "2026-12-17T01:02:03.123Z", messageId: P1.messageId }, { at: P1.at, messageId: "x" }, { at: 5, messageId: P1.messageId }, null, "x"]) {
      const bad = parseUnreadResponse({ total: 1, threads: [{ threadId: "a", unreadCount: 1, lastUnread }] });
      assert.equal(bad?.total, 1);
      assert.equal(bad?.positionByThread, undefined);
    }
  });

  it("미읽음 수가 그대로여도(읽음 1건 + 새 수신 1건) 위치가 전진하면 새 수신 사건이다 — 마이크로초·같은 시각 ID 순서 포함", () => {
    assert.deepEqual(diffUnreadByThread(withPos({ a: 1 }, { a: P1 }), withPos({ a: 1 }, { a: P2 }), null), [{ threadId: "a", added: 1, position: P2 }]);
    assert.equal(diffUnreadByThread(withPos({ a: 1 }, { a: P1 }), withPos({ a: 1 }, { a: P1b }), null).length, 1, "같은 시각이면 ID 순서");
    assert.deepEqual(diffUnreadByThread(withPos({ a: 1 }, { a: P1 }), withPos({ a: 1 }, { a: P1 }), null), [], "같은 위치는 사건 없음");
  });

  it("늦게 도착한 이전 위치의 응답은 새 사건을 만들지 않고, 열린 방·첫 응답·한쪽에만 위치가 있으면 위치로 판단하지 않는다", () => {
    assert.deepEqual(diffUnreadByThread(withPos({ a: 1 }, { a: P2 }), withPos({ a: 1 }, { a: P1 }), null), [], "되돌아간 위치");
    assert.deepEqual(diffUnreadByThread(withPos({ a: 1 }, { a: P1 }), withPos({ a: 1 }, { a: P2 }), "a"), [], "열린 방");
    assert.deepEqual(diffUnreadByThread(null, withPos({ a: 1 }, { a: P2 }), null), [], "첫 성공 조회는 기준만");
    assert.deepEqual(diffUnreadByThread(snap({ a: 1 }), withPos({ a: 1 }, { a: P2 }), null), [], "이전 응답에 위치 없음");
    assert.deepEqual(diffUnreadByThread(withPos({ a: 1 }, { a: P1 }), snap({ a: 1 }), null), [], "새 응답에 위치 없음");
    // 개수가 늘었으면 위치와 무관하게 새 수신
    assert.deepEqual(diffUnreadByThread(snap({ a: 1 }), withPos({ a: 3 }, { a: P2 }), null), [{ threadId: "a", added: 2, position: P2 }]);
  });

  it("저장소: 사건에 위치가 실리고, 위치가 일시 누락된 응답은 직전 확인값을 기준으로 유지하며 그 응답으로 사건을 만들지 않는다", () => {
    ensureUnreadOwner(null);
    ensureUnreadOwner("pos-user");
    applyUnreadSnapshot("pos-user", withPos({ a: 1 }, { a: P1 }));
    applyUnreadSnapshot("pos-user", withPos({ a: 1 }, { a: P2 }));
    assert.deepEqual(getUnreadEvents("pos-user").map((e) => [e.threadId, e.position]), [["a", P2]]);
    applyUnreadSnapshot("pos-user", snap({ a: 1 })); // 위치 필드가 일시 누락된 응답
    assert.equal(getUnreadEvents("pos-user").length, 1, "누락된 위치로 새 사건을 만들지 않는다");
    assert.deepEqual(getUnreadSnapshot("pos-user")?.positionByThread, { a: P2 }, "직전 확인값 유지");
    applyUnreadSnapshot("pos-user", withPos({ a: 1 }, { a: P1 })); // 늦은(이전 위치) 응답
    assert.equal(getUnreadEvents("pos-user").length, 1, "이전 위치의 늦은 응답은 사건을 만들지 않는다");
    applyUnreadSnapshot("pos-user", withPos({ a: 1 }, { a: P1b }));
    assert.equal(getUnreadEvents("pos-user").length, 2);
    ensureUnreadOwner(null);
  });

  it("배너 사건을 소비해도 미읽음 집계·배지는 그대로다(닫기와 읽음 분리)", () => {
    ensureUnreadOwner("pos-user2");
    applyUnreadSnapshot("pos-user2", withPos({ a: 1 }, { a: P1 }));
    applyUnreadSnapshot("pos-user2", withPos({ a: 1 }, { a: P2 }));
    const before = getUnreadSnapshot("pos-user2");
    consumeUnreadEvents("pos-user2", getUnreadEvents("pos-user2").map((e) => e.id));
    assert.equal(getUnreadEvents("pos-user2").length, 0);
    assert.equal(getUnreadSnapshot("pos-user2"), before);
    ensureUnreadOwner(null);
  });
});
