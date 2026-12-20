import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createAckSync, parseStoredOutboxItem, type AckRecord } from "@/lib/alertAcknowledgements";
import { createDeviceBannerHistory, createMemoryBackend } from "@/lib/deviceBannerHistory";
import { emptyExternalState } from "@/lib/externalMatchAlerts";
import { buildInAppCandidates, mergeQueue } from "@/lib/inAppAlerts";
import { classifyAckRequest } from "@/lib/internalMatchAck";
import { ackShareItems } from "@/lib/serverShareAck";
import { hasShownShare, parseShareAckRequest, parseShareEventKey, parseShareSnapshot, shareEventKey } from "@/lib/shareAck";
import {
  applyAlertStateFromRemote, attachShareAckSync, confirmShareEvent, ensureTeamAlertsUser, getAlertBadgeCounts,
  getShareBannerEvents, getTeamAlertsSnapshot, isShareUnseen, markShareDetailViewed, markShareRowSeen,
  sharePrefsForSync, syncShareIds, type AlertTab,
} from "@/lib/teamAlerts";

const uid = "11111111-1111-4111-8111-111111111111";
const owner = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const key = (tab: AlertTab, g: number, o = owner, id = "item") => `share:${tab}:${o}:g${g}:${id}`;
const item = (key: string) => ({ kind: "share" as const, key });
const row = (g: number, o = owner) => ({
  id: "item", ownerUserId: o, workspaceShareGeneration: g, createdBy: o, workspaceShared: true,
});
function storage() {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    key(i: number) { return [...map.keys()][i] ?? null; },
    getItem(k: string) { return map.get(k) ?? null; },
    setItem(k: string, v: string) { map.set(k, v); },
    removeItem(k: string) { map.delete(k); },
    clear() { map.clear(); },
  };
}
function server() {
  const acks: AckRecord[] = [];
  const requests: string[] = [];
  const db = {
    acks, requests, events: [] as string[], unread: false, offline: false, partial: false, lost: false,
    confirm(k: string) {
      if (!acks.some((a) => a.key === k)) acks.push({ kind: "share", key: k, seq: acks.length + 1, ackedAt: "now" });
    },
    async fetchImpl(path: RequestInfo | URL, init?: RequestInit) {
      if (db.offline) throw Error("offline");
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        assert.equal(classifyAckRequest(body), "share");
        assert.ok(new TextEncoder().encode(String(init.body)).length <= 4096);
        const results = body.acks.map(({ key: k }: { key: string }) => {
          requests.push(k);
          if (!db.events.includes(k)) return { key: k, result: "rejected", seq: null };
          const existing = acks.find((a) => a.key === k);
          db.confirm(k);
          return { key: k, result: existing ? "duplicate" : "acked", seq: existing?.seq ?? acks.length };
        });
        if (db.lost) throw Error("lost");
        return Response.json({ ok: true, results });
      }
      const url = new URL(String(path), "http://localhost");
      if (url.searchParams.has("shares")) {
        const events = db.events.map((k) => ({ key: k, unread: db.unread, acked: acks.some((a) => a.key === k) }));
        return Response.json({ events, count: events.length + Number(db.partial) });
      }
      const after = Number(url.searchParams.get("after"));
      return Response.json({ ok: true, latest: acks.length, reset: false, hasMore: false, acks: acks.slice(after) });
    },
  };
  return db;
}
function device(db: ReturnType<typeof server>, store = storage()) {
  let active = true;
  const current = () => active;
  const sync = createAckSync({ userId: uid, enabledKinds: ["share"], getToken: async () => "token", isCurrent: current,
    storage: store, fetchImpl: db.fetchImpl, safetyIntervalMs: 0 });
  ensureTeamAlertsUser(uid);
  const session = attachShareAckSync(uid, sync, current, store);
  return { sync, store, close() { active = false; session.detach(); sync.stop(); ensureTeamAlertsUser(null); } };
}
function cards() {
  return buildInAppCandidates({ team: getTeamAlertsSnapshot(), external: emptyExternalState(), chatEvents: [],
    now: 1, shareEvents: getShareBannerEvents(uid) });
}
afterEach(() => ensureTeamAlertsUser(null));

describe("D3 공유 확인 검증", () => {
  it("세대 0과 정확한 소유자·ID만 허용하고 타 계정, 잘못된 키, 부분 목록을 거절한다", () => {
    const k = key("customers", 0, owner, "id:@123");
    assert.equal(shareEventKey(parseShareEventKey(k)!), k);
    assert.deepEqual(parseShareAckRequest({ acks: [item(k), item(k)] }, 2), [item(k)]);
    for (const bad of [k.replace("g0", "g00"), k.replace("g0", "g-1"), k.replace(owner, "me"), k + "\n",
      key("navi", Number.MAX_SAFE_INTEGER + 1), key("properties", 0, owner, ""), "share:navi:item"]) {
      assert.equal(parseShareEventKey(bad), null);
      assert.equal(parseStoredOutboxItem(JSON.stringify({ ...item(bad), queuedAt: 1 })), null);
    }
    assert.equal(parseShareAckRequest({ acks: [item(k)], userId: other }, 2), null);
    assert.equal(parseShareAckRequest({ acks: [{ ...item(k), extra: 1 }] }, 2), null);
    assert.equal(classifyAckRequest({ acks: [item(k), { kind: "external" }] }), "invalid");
    assert.equal(parseShareSnapshot({ events: [], count: 1 }), null);
    assert.equal(hasShownShare({ [k + "@99"]: 1 }, k), true);
    assert.equal(hasShownShare({ [k + "@99"]: 1 }, k.replace("g0", "g1")), false);
    assert.equal(hasShownShare({ "share:customers:item@99": 1 }, k), false);
  });

  it("050 RPC에 인증된 수신자와 정확한 세대를 전달하고 권한 거절과 조회 오류를 구분한다", async () => {
    const k = key("navi", 0);
    const rpc = async (name: string, args: unknown) => {
      assert.equal(name, "ack_alert_share");
      assert.deepEqual(args, { p_user: uid, p_owner: owner, p_tab: "navi", p_item: "item", p_generation: 0 });
      return { data: [{ seq: 1, created: false }] };
    };
    assert.deepEqual(await ackShareItems({ rpc } as never, uid, [item(k)]),
      { ok: true, results: [{ key: k, result: "duplicate", seq: 1 }] });
    const failed = (code: string) => ackShareItems({ rpc: async () => ({ error: { code } }) } as never, uid, [item(k)]);
    assert.deepEqual(await failed("PA002"), { ok: true, results: [{ key: k, result: "rejected", seq: null }] });
    assert.deepEqual(await failed("missing"), { ok: false, status: 503 });
  });

  it("첫 설치 과거 미읽음은 배지로만 복원하고 이후 미표시 대기는 재시작해도 유지한다", async () => {
    const db = server();
    db.events = [key("customers", 0)];
    db.unread = true;
    const a = device(db);
    await a.sync.start();
    assert.equal(getAlertBadgeCounts().customers, 1);
    assert.deepEqual(cards(), []);
    db.events.push(key("navi", 0));
    await a.sync.resync();
    a.close();
    const b = device(db, a.store);
    await b.sync.start();
    assert.deepEqual(cards().map((c) => c.bannerKey), [key("navi", 0)]);
    b.close();
  });

  it("기존 설치에서 아직 표시하지 않은 세대와 해제 후 재공유를 늦은 설정 병합으로 잃지 않는다", async () => {
    ensureTeamAlertsUser(uid);
    syncShareIds("customers", []);
    syncShareIds("customers", [{ id: "item", ownerId: owner, generation: 0 }]);
    syncShareIds("properties", [{ id: "item", ownerId: owner, generation: 0 }]);
    syncShareIds("properties", []);
    const db = server();
    db.events = [key("customers", 0), key("properties", 1)];
    const a = device(db);
    const state = getTeamAlertsSnapshot();
    applyAlertStateFromRemote({ ...state, unseenShare: { ...state.unseenShare, customers: [] } });
    await a.sync.start();
    assert.deepEqual(new Set(cards().map((c) => c.bannerKey)), new Set(db.events));
    a.close();
  });

  it("확인 조회가 늦어도 최초 전체 조회 직후 발생한 공유를 기준으로 흡수하지 않는다", async () => {
    const db = server();
    const original = db.fetchImpl;
    let release!: () => void, signal!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const started = new Promise<void>((resolve) => { signal = resolve; });
    db.fetchImpl = async (path, init) => {
      if (String(path).includes("?shares=")) {
        const response = await original(path, init);
        signal();
        return response;
      }
      await pending;
      return original(path, init);
    };
    const a = device(db);
    const first = a.sync.start();
    await started;
    db.events = [key("customers", 0)];
    const refresh = a.sync.resync();
    assert.equal(a.sync.canAdmit("share", db.events[0]), false);
    release();
    await Promise.all([first, refresh]);
    assert.deepEqual(cards().map((c) => c.bannerKey), db.events);
    assert.equal(a.sync.canAdmit("share", db.events[0]), true);
    assert.equal(a.sync.canAdmit("share", key("customers", 1)), false);
    a.close();
  });

  it("실제 상세 확인이 목록보다 먼저 도착하면 나중에 온 카드를 버린다", async () => {
    const db = server();
    const a = device(db);
    await a.sync.start();
    db.events = [key("customers", 0)];
    markShareDetailViewed("customers", row(0), uid);
    await a.sync.resync();
    assert.deepEqual(db.requests, db.events);
    assert.deepEqual(cards(), []);
    assert.equal(getAlertBadgeCounts().customers, 0);
    a.close();
  });

  it("같은 ID의 다른 소유자·계정은 확인하지 않고 상세 확인 선도착과 응답 유실에도 중복이 없다", async () => {
    const db = server();
    const a = device(db);
    await a.sync.start();
    db.events = [key("properties", 0), key("properties", 0, other)];
    await a.sync.resync();
    assert.equal(cards().length, 2);
    assert.equal(getAlertBadgeCounts().properties, 2);
    assert.equal(confirmShareEvent(other, db.events[0]), false);
    markShareRowSeen("properties", { ...row(0), workspaceShareGeneration: undefined }, uid);
    assert.equal(a.sync.snapshot().outbox, 0);
    db.lost = true;
    markShareDetailViewed("properties", row(0), uid);
    assert.equal(getAlertBadgeCounts().properties, 1);
    assert.equal(isShareUnseen("properties", "item", row(0)), false);
    assert.equal(isShareUnseen("properties", "item", row(0, other)), true);
    await a.sync.resync();
    db.lost = false;
    await a.sync.resync();
    assert.equal(db.acks.length, 1);
    assert.deepEqual(cards().map((c) => c.bannerKey), [db.events[1]]);
    a.close();
  });
});

for (const tab of ["customers", "properties", "navi"] as const) {
  describe(`D3 ${tab}`, () => {
    const zero = key(tab, 0), next = key(tab, 1);
    it("같은 기기 탭 경쟁, 독립 기기, 세대 0, 자동 종료, 재공유와 지연된 확인", async () => {
      const db = server();
      const a = device(db);
      await a.sync.start();
      const backend = createMemoryBackend();
      const history = (b = createMemoryBackend()) => createDeviceBannerHistory({ backend: b, channel: null });
      const h1 = history(backend), tab2 = history(backend), h2 = history();
      for (const k of [zero, next]) {
        db.events = [k];
        await a.sync.resync();
        const [card] = cards();
        assert.equal(card.bannerKey, k);
        assert.equal(card.serverClaim, undefined);
        assert.equal(card.href, `/${tab === "navi" ? "schedules" : tab}?scrollShare=item`);
        assert.equal(await h1.reserve(uid, k), "reserved");
        assert.equal(await tab2.reserve(uid, k), "busy");
        assert.equal(await h2.reserve(uid, k), "reserved");
        for (const h of [h1, h2]) assert.equal(await h.confirm(uid, k), "confirmed");
        assert.equal(await tab2.reserve(uid, k), "shown");
        assert.equal(await tab2.isShown(other, k), false);
        assert.equal(getAlertBadgeCounts()[tab], 1);
        assert.equal(db.requests.length, 0);
        if (k === zero) {
          db.events = [];
          await a.sync.resync();
          assert.equal(getAlertBadgeCounts()[tab], 0);
        }
      }
      const stale = getTeamAlertsSnapshot();
      db.confirm(zero);
      await a.sync.resync();
      applyAlertStateFromRemote({ ...stale, unseenShare: { ...stale.unseenShare, [tab]: [] } });
      assert.equal(cards()[0].bannerKey, next);
      const q = cards();
      db.confirm(next);
      await a.sync.resync();
      applyAlertStateFromRemote(stale);
      assert.equal(getAlertBadgeCounts()[tab], 0);
      assert.deepEqual(mergeQueue(q, cards(), new Set(), new Set([q[0].id])), []);
      assert.equal(db.requests.length, 0);
      a.close();
    });

    it("오프라인 확인 후 세대가 오르면 이전 전송은 거절되고 새 세대의 목록 탭만 반영된다", async () => {
      const db = server();
      const a = device(db);
      await a.sync.start();
      db.events = [zero];
      await a.sync.resync();
      db.offline = true;
      markShareRowSeen(tab, row(0), uid);
      assert.equal(getAlertBadgeCounts()[tab], 0);
      assert.deepEqual(sharePrefsForSync(getTeamAlertsSnapshot()).unseenShare[tab], ["item"]);
      await a.sync.resync();
      assert.equal(a.sync.snapshot().outbox, 1);
      a.close();
      db.events = [next];
      db.offline = false;
      const b = device(db, a.store);
      await b.sync.start();
      assert.deepEqual(db.requests, [zero]);
      assert.equal(db.acks.length, 0);
      assert.equal(cards()[0].bannerKey, next);
      markShareRowSeen(tab, row(0), uid);
      assert.equal(getAlertBadgeCounts()[tab], 1);
      markShareRowSeen(tab, row(1), uid);
      await b.sync.resync();
      assert.deepEqual(db.acks.map((v) => v.key), [next]);
      assert.deepEqual(cards(), []);
      b.close();
    });

    it("부분 응답은 기준을 지우지 않고 탈퇴·복귀 전 원격 확인은 입장과 이력을 만들지 않는다", async () => {
      const db = server();
      const a = device(db);
      await a.sync.start();
      db.events = [zero];
      await a.sync.resync();
      db.partial = true;
      db.events = [];
      await a.sync.resync();
      assert.equal(getAlertBadgeCounts()[tab], 1);
      assert.deepEqual(cards(), []);
      assert.equal(a.sync.canAdmit("share", zero), false);
      db.partial = false;
      await a.sync.resync();
      assert.equal(getAlertBadgeCounts()[tab], 0);
      db.confirm(next);
      db.events = [next];
      await a.sync.resync();
      assert.deepEqual(cards(), []);
      assert.equal(getAlertBadgeCounts()[tab], 0);
      assert.deepEqual(db.requests, []);
      a.close();
    });
  });
}
