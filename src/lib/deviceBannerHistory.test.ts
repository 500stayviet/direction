import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_RESERVATION_TTL_MS,
  confirmTransition,
  createDeviceBannerHistory,
  createMemoryBackend,
  deviceRecordKey,
  releaseTransition,
  reserveTransition,
  type DeviceHistoryBackend,
  type DeviceHistoryEvent,
  type DeviceRecord,
} from "./deviceBannerHistory";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const EV = "syn:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa:0";
const EV2 = "syn:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb:0";

const rec = (over: Partial<DeviceRecord>): DeviceRecord => ({
  key: deviceRecordKey(U1, EV), uid: U1, eventKey: EV, state: "reserved", owner: "A", expiresAt: 1000, shownAt: null, ...over,
});

describe("순수 전이", () => {
  it("예약: 없음→예약, 같은 소유자 재예약은 연장, 다른 소유자의 유효 예약은 busy, 만료 뒤에는 인수, shown 은 shown", () => {
    assert.equal(reserveTransition(undefined, U1, EV, "A", 0, 100).result, "reserved");
    const mine = reserveTransition(rec({ owner: "A", expiresAt: 50 }), U1, EV, "A", 10, 100);
    assert.equal(mine.result, "reserved");
    assert.equal(mine.next && mine.next.expiresAt, 110);
    assert.equal(reserveTransition(rec({ owner: "A", expiresAt: 50 }), U1, EV, "B", 10, 100).result, "busy");
    assert.equal(reserveTransition(rec({ owner: "A", expiresAt: 50 }), U1, EV, "B", 50, 100).result, "reserved");
    assert.equal(reserveTransition(rec({ state: "shown", expiresAt: 0, shownAt: 1 }), U1, EV, "B", 10, 100).result, "shown");
  });

  it("확정: 본인의 유효한 예약일 때만 confirmed — shown→duplicate, 남의 예약·예약 없음·만료→lost(표시 이력 없음)", () => {
    assert.equal(confirmTransition(rec({ owner: "A" }), U1, EV, "A", 5).result, "confirmed");
    assert.equal(confirmTransition(rec({ state: "shown", shownAt: 1 }), U1, EV, "A", 5).result, "duplicate");
    assert.deepEqual(confirmTransition(rec({ owner: "B" }), U1, EV, "A", 5), { next: undefined, result: "lost" });
    assert.deepEqual(confirmTransition(undefined, U1, EV, "A", 5), { next: undefined, result: "lost" });
    assert.deepEqual(confirmTransition(rec({ owner: "A", expiresAt: 5 }), U1, EV, "A", 5), { next: undefined, result: "lost" }, "만료 시각 도달");
    assert.equal(confirmTransition(rec({ owner: "A", expiresAt: 6 }), U1, EV, "A", 5).result, "confirmed");
    const c = confirmTransition(rec({ owner: "A" }), U1, EV, "A", 5);
    assert.equal(c.next && c.next.state, "shown");
    assert.equal(c.next && c.next.shownAt, 5);
  });

  it("해제: 내 예약만 지우고 shown·남의 예약은 건드리지 않는다", () => {
    assert.deepEqual(releaseTransition(rec({ owner: "A" }), "A"), { next: null, result: true });
    assert.equal(releaseTransition(rec({ owner: "B" }), "A").result, false);
    assert.equal(releaseTransition(rec({ state: "shown", owner: "A" }), "A").result, false);
    assert.equal(releaseTransition(undefined, "A").result, false);
  });
});

/** 같은 저장소·같은 통지 채널을 공유하는 "탭" 여러 개 */
function profile() {
  const backend = createMemoryBackend();
  const members = new Set<{ deliver: (m: unknown) => void }>();
  let now = 1_000;
  const tab = (owner: string, over: { backend?: DeviceHistoryBackend } = {}) => {
    const listeners: Array<(e: { data: unknown }) => void> = [];
    const member = { deliver: (m: unknown) => listeners.forEach((l) => l({ data: m })) };
    members.add(member);
    const channel = {
      postMessage: (m: unknown) => { for (const o of members) if (o !== member) o.deliver(m); },
      addEventListener: (_t: "message", l: (e: { data: unknown }) => void) => { listeners.push(l); },
      close: () => { members.delete(member); },
    };
    const history = createDeviceBannerHistory({ backend: over.backend ?? backend, now: () => now, owner, channel });
    const events: DeviceHistoryEvent[] = [];
    history.subscribe((e) => events.push(e));
    return { history, events };
  };
  return { backend, tab, advance: (ms: number) => { now += ms; }, setNow: (t: number) => { now = t; } };
}

describe("탭 간 예약·확정", () => {
  it("두 탭이 동시에 예약하면 정확히 한 탭만 입장한다", async () => {
    const p = profile();
    const a = p.tab("A");
    const b = p.tab("B");
    const [ra, rb] = await Promise.all([a.history.reserve(U1, EV), b.history.reserve(U1, EV)]);
    assert.deepEqual([ra, rb].sort(), ["busy", "reserved"]);
  });

  it("예약→실제 입장 뒤 확정 → 다른 탭은 이미 표시됨, 확정 통지가 간다", async () => {
    const p = profile();
    const a = p.tab("A");
    const b = p.tab("B");
    assert.equal(await a.history.reserve(U1, EV), "reserved");
    assert.equal(await a.history.isShown(U1, EV), false, "예약만으로는 표시 이력이 아니다");
    assert.equal(await a.history.confirm(U1, EV), "confirmed");
    assert.equal(await b.history.reserve(U1, EV), "shown");
    assert.equal(await b.history.isShown(U1, EV), true);
    assert.deepEqual(b.events, [{ type: "shown", uid: U1, eventKey: EV }]);
  });

  it("같은 확정을 두 번 하면 두 번째는 duplicate 이고 신규 이력·통지가 늘지 않는다", async () => {
    const p = profile();
    const a = p.tab("A");
    const b = p.tab("B");
    await a.history.reserve(U1, EV);
    assert.equal(await a.history.confirm(U1, EV), "confirmed");
    assert.equal(await a.history.confirm(U1, EV), "duplicate");
    assert.equal(b.events.length, 1);
    assert.deepEqual(await a.history.listShown(U1), [EV]);
  });

  it("숨김·대기·중단으로 해제하면 표시 이력 없이 다른 탭이 입장할 수 있다", async () => {
    const p = profile();
    const a = p.tab("A");
    const b = p.tab("B");
    await a.history.reserve(U1, EV);
    assert.equal(await b.history.reserve(U1, EV), "busy");
    assert.equal(await a.history.release(U1, EV), true);
    assert.deepEqual(await a.history.listShown(U1), []);
    assert.equal(await b.history.reserve(U1, EV), "reserved");
    assert.deepEqual(b.events, [{ type: "released", uid: U1, eventKey: EV }], "해제 통지만 가고 표시 통지는 없다");
    assert.equal(a.events.length, 0);
  });

  it("예약이 만료되면 다른 탭이 인수하고, 늦게 확정한 원래 탭은 lost(카드를 거둔다)", async () => {
    const p = profile();
    const a = p.tab("A");
    const b = p.tab("B");
    await a.history.reserve(U1, EV);
    p.advance(DEFAULT_RESERVATION_TTL_MS + 1);
    assert.equal(await b.history.reserve(U1, EV), "reserved");
    assert.equal(await a.history.confirm(U1, EV), "lost");
    assert.equal(await b.history.confirm(U1, EV), "confirmed");
    assert.deepEqual(await b.history.listShown(U1), [EV]);
  });

  it("예약 없이·해제 뒤·만료 뒤 확정하면 lost 이고 표시 이력이 생기지 않는다", async () => {
    const p = profile();
    const a = p.tab("A");
    const b = p.tab("B"); // 송신 탭은 자기 통지를 받지 않으므로 수신 탭을 미리 만든다
    assert.equal(await a.history.confirm(U1, EV), "lost", "예약 없음");
    await a.history.reserve(U1, EV);
    await a.history.release(U1, EV);
    assert.equal(await a.history.confirm(U1, EV), "lost", "해제 뒤");
    await a.history.reserve(U1, EV);
    p.advance(DEFAULT_RESERVATION_TTL_MS + 1);
    assert.equal(await a.history.confirm(U1, EV), "lost", "본인 예약이라도 만료 뒤");
    assert.deepEqual(await a.history.listShown(U1), []);
    assert.deepEqual(b.events, [{ type: "released", uid: U1, eventKey: EV }], "수신 탭에는 해제 통지 1회만 가고 표시 통지는 없다");
  });

  it("계정이 다르면 같은 사건도 서로 영향이 없다", async () => {
    const p = profile();
    const a = p.tab("A");
    assert.equal(await a.history.reserve(U1, EV), "reserved");
    await a.history.confirm(U1, EV);
    assert.equal(await a.history.reserve(U2, EV), "reserved");
    assert.deepEqual(await a.history.listShown(U2), []);
    assert.deepEqual(await a.history.listShown(U1), [EV]);
  });

  it("다른 사건은 서로 영향이 없다", async () => {
    const p = profile();
    const a = p.tab("A");
    await a.history.reserve(U1, EV);
    await a.history.confirm(U1, EV);
    assert.equal(await a.history.reserve(U1, EV2), "reserved");
  });

  it("재접속(새 탭 객체·같은 저장소)에서도 표시 이력이 유지된다", async () => {
    const p = profile();
    const a = p.tab("A");
    await a.history.reserve(U1, EV);
    await a.history.confirm(U1, EV);
    a.history.close();
    const reopened = p.tab("C");
    assert.equal(await reopened.history.reserve(U1, EV), "shown");
  });
});

describe("정리와 저장 불가 대체", () => {
  it("prune 은 오래된 표시와 만료된 예약만 지우고 최근 것은 남긴다", async () => {
    const p = profile();
    const a = p.tab("A");
    await a.history.reserve(U1, EV);
    await a.history.confirm(U1, EV); // shownAt 1000
    p.advance(100_000);
    await a.history.reserve(U1, EV2); // 만료 전
    assert.equal(await a.history.prune(U1, 50_000), 1);
    assert.deepEqual(await a.history.listShown(U1), []);
    assert.equal(await a.history.reserve(U1, EV2), "reserved", "만료 전 예약은 남아 있다(같은 소유자 재예약)");
    p.advance(DEFAULT_RESERVATION_TTL_MS + 1);
    assert.equal(await a.history.prune(U1, 50_000), 1, "만료된 예약 정리");
  });

  it("prune 은 목록 조회 뒤 다른 탭이 갱신한 예약을 지우지 않는다(삭제 트랜잭션에서 재확인)", async () => {
    const base = createMemoryBackend();
    let hook: (() => Promise<unknown>) | null = null;
    const wrapped: DeviceHistoryBackend = {
      ...base,
      listByUser: async (uid) => {
        const list = await base.listByUser(uid); // 이 시점의 스냅샷은 "만료된 예약"
        const h = hook;
        hook = null;
        if (h) await h();
        return list;
      },
    };
    const p = profile();
    const a = p.tab("A", { backend: wrapped });
    const b = p.tab("B", { backend: wrapped });
    await a.history.reserve(U1, EV);
    p.advance(DEFAULT_RESERVATION_TTL_MS + 1);
    hook = () => b.history.reserve(U1, EV); // 스냅샷 뒤에 B 가 만료된 예약을 인수해 새 예약을 만든다
    assert.equal(await a.history.prune(U1, 50_000), 0, "갱신된 예약은 지우지 않는다");
    assert.equal(await b.history.confirm(U1, EV), "confirmed", "B 의 새 예약이 살아 있어 확정된다");
    assert.deepEqual(await b.history.listShown(U1), [EV]);
  });

  it("저장소가 계속 오류를 내면 이 탭 메모리로 대체하고 중복 방지는 유지하되 지속 보장 없음을 알린다", async () => {
    const broken: DeviceHistoryBackend = {
      persistent: true,
      mutate: () => Promise.reject(new Error("quota")),
      listByUser: () => Promise.reject(new Error("quota")),
      deleteWhere: () => Promise.reject(new Error("quota")),
    };
    const p = profile();
    const a = p.tab("A", { backend: broken });
    assert.equal(await a.history.reserve(U1, EV), "reserved");
    assert.equal(await a.history.confirm(U1, EV), "confirmed");
    assert.equal(await a.history.reserve(U1, EV), "shown", "같은 탭 안의 중복은 막는다");
    assert.deepEqual(await a.history.status(), { persistent: false, degraded: true });
  });

  it("IndexedDB 가 없는 환경에서도 동작하고 지속 불가를 보고한다", async () => {
    const h = createDeviceBannerHistory({ channel: null, owner: "A" });
    assert.equal(await h.reserve(U1, EV), "reserved");
    assert.equal(await h.confirm(U1, EV), "confirmed");
    assert.equal(await h.isShown(U1, EV), true);
    assert.equal((await h.status()).persistent, false);
  });
});
