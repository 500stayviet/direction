import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createAckSync, type AckRecord } from "@/lib/alertAcknowledgements";
import { createDeviceBannerHistory, createMemoryBackend } from "@/lib/deviceBannerHistory";
import {
  attachExternalAckSync,
  canAdmitExternalBanner,
  externalBannerCandidates,
  invalidateExternalSnapshot,
  isExternalAlertsReady,
  EXTERNAL_KNOWN_MAX,
  applyExternalSnapshot,
  emptyExternalState,
  ensureExternalAlertsUser,
  externalBadgeCounts,
  externalBannerHref,
  externalPairKey,
  externalUnseenFor,
  externalUnseenSince,
  getExternalAlertsSnapshot,
  markExternalBaseSeen,
  markExternalServerReady,
  markExternalPairSeenNow,
  mergeExternalAlertPrefs,
  mergeExternalPrefsValues,
  applyExternalPrefsFromRemote,
  getExternalPrefsSnapshot,
  parseExternalTarget,
  sanitizeExternalPrefs,
  externalAlertHref,
  externalUnseenTotal,
  markExternalPairSeen,
  reconcileExternalAlerts,
  selectExternalUnseenIds,
  selectExternalCardUnseenIds,
  subscribeExternalAlerts,
  getExternalDetailVersion,
  setExternalDetailObserved,
  clearExternalDetailObserved,
  getExternalDetailObserved,
  type ExternalAlertPair,
} from "@/lib/externalMatchAlerts";

const P = (baseKind: "customer" | "property", baseId: string, publicId: string): ExternalAlertPair => ({
  baseKind,
  baseId,
  publicId,
});
const none = () => false;

describe("2-D2 협업 매칭 — 기기 기준과 계정 확인", () => {
  const uid = "d2-user";
  const base = "cus_m123_aB90";
  const a = P("customer", base, "nm_p_" + "A".repeat(32));
  const b = P("customer", base, "nm_p_" + "a".repeat(32));
  const key = (p: ExternalAlertPair) => externalPairKey(p.baseKind, p.baseId, p.publicId);
  const event = (p: ExternalAlertPair) => "ext:" + key(p);
  const remote = (...pairs: ExternalAlertPair[]) => ({
    baselineDone: true, known: pairs.map(key), read: [],
    unseen: pairs.map((p) => ({ ...p, key: key(p), since: 1 })),
  });
  const banners = () => externalBannerCandidates(uid, getExternalAlertsSnapshot(uid)).unseen.map((u) => u.publicId);
  const cards = () => selectExternalCardUnseenIds(uid, "customer", base, [a.publicId, b.publicId]);
  function harness() {
    const rows: AckRecord[] = [];
    const posts: string[] = [];
    const flags = { offline: false, rejected: false, lost: false };
    function confirm(p: ExternalAlertPair) {
      rows.push({ kind: "external", key: event(p), seq: rows.length + 1, ackedAt: "test" });
    }
    const sync = createAckSync({
      userId: uid, enabledKinds: ["external"], isCurrent: () => true, getToken: async () => "token",
      safetyIntervalMs: 0,
      fetchImpl: async (url, init) => {
        if (flags.offline) throw new Error("offline");
        if (init?.method === "POST") {
          const { acks } = JSON.parse(String(init.body)) as { acks: { key: string }[] };
          const results = acks.map(({ key }) => {
            posts.push(key);
            if (flags.rejected) return { key, result: "rejected", seq: null };
            const hit = rows.find((r) => r.key === key);
            if (hit) return { key, result: "duplicate", seq: hit.seq };
            const seq = rows.length + 1;
            rows.push({ kind: "external", key, seq, ackedAt: "test" });
            return { key, result: "acked", seq };
          });
          if (flags.lost) { flags.lost = false; throw new Error("lost"); }
          return Response.json({ ok: true, results });
        }
        const after = Number(new URL(String(url), "http://localhost").searchParams.get("after"));
        return Response.json({ ok: true, acks: rows.slice(after), latest: rows.length, reset: false, hasMore: false });
      },
    });
    ensureExternalAlertsUser(null);
    const detach = attachExternalAckSync(uid, sync, () => true);
    return { sync, rows, posts, flags, confirm, close() { detach(); sync.stop(); ensureExternalAlertsUser(null); } };
  }

  it("최초 설정 지연 중 추가된 ID만 배너로, 기존 미읽음은 배지로 복원한다", async () => {
    const h = harness();
    try {
      applyExternalSnapshot(uid, [a], none);
      applyExternalSnapshot(uid, [a, b], none);
      applyExternalPrefsFromRemote(remote(a));
      markExternalServerReady(uid);
      assert.deepEqual(banners(), []);
      assert.equal(isExternalAlertsReady(uid), false);
      await h.sync.start();
      assert.deepEqual(banners(), [b.publicId]);
      assert.equal(externalUnseenTotal(getExternalAlertsSnapshot(uid)), 1);
      assert.equal(getExternalAlertsSnapshot(uid).unseen.length, 2);
      assert.equal(canAdmitExternalBanner(uid, event(a)), false);
      assert.equal(canAdmitExternalBanner(uid, event(b)), true);
      assert.equal("deviceBaseline" in getExternalPrefsSnapshot(), false);
      assert.deepEqual(h.posts, []);
    } finally { h.close(); }
  });

  it("설정 대기 중 재시작해도 기기의 첫 기준과 표시 전 대기가 보존된다", async () => {
    const saved = new Map<string, string>();
    const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
      getItem: (k: string) => saved.get(k) ?? null,
      setItem: (k: string, v: string) => saved.set(k, v),
    } } });
    let h = harness();
    try {
      applyExternalSnapshot(uid, [a], none);
      assert.equal(getExternalPrefsSnapshot().baselineDone, false);
      h.close();
      h = harness();
      await h.sync.start();
      applyExternalPrefsFromRemote(remote(a));
      markExternalServerReady(uid);
      applyExternalSnapshot(uid, [a, b], none);
      assert.deepEqual(banners(), [b.publicId]);
      h.close();
      h = harness();
      await h.sync.start();
      markExternalServerReady(uid);
      applyExternalSnapshot(uid, [a, b], none);
      assert.deepEqual(banners(), [b.publicId]);
      assert.deepEqual(cards(), [a.publicId, b.publicId]);
    } finally {
      h.close();
      if (previous) Object.defineProperty(globalThis, "window", previous);
      else Reflect.deleteProperty(globalThis, "window");
    }
  });

  it("서버 확인이 첫 스냅샷보다 먼저 와도 상세 관측과 늦은 설정에서 같은 ID만 제외한다", async () => {
    const h = harness();
    try {
      h.confirm(a);
      await h.sync.start();
      applyExternalPrefsFromRemote(remote(a, b));
      markExternalServerReady(uid);
      applyExternalSnapshot(uid, [a, b], none);
      assert.deepEqual(cards(), [b.publicId]);
      assert.deepEqual(banners(), []);
      assert.equal(externalUnseenTotal(getExternalAlertsSnapshot(uid)), 1);
      assert.deepEqual(h.posts, []);
    } finally { h.close(); }
  });

  it("먼저 도착한 원격 known·읽음, 뒤늦은 미읽음, 복귀와 계정 변경", async () => {
    const h = harness();
    try {
      await h.sync.start();
      markExternalServerReady(uid);
      applyExternalSnapshot(uid, [], none);
      applyExternalPrefsFromRemote(remote(a, b));
      h.confirm(a);
      await h.sync.resync();
      applyExternalSnapshot(uid, [a, b], none);
      applyExternalPrefsFromRemote(remote(a, b));
      assert.deepEqual(banners(), [b.publicId]);
      assert.deepEqual(cards(), [b.publicId]);
      invalidateExternalSnapshot(uid);
      assert.deepEqual(banners(), []);
      applyExternalSnapshot(uid, [a, b], none);
      assert.deepEqual(banners(), [b.publicId]);
      ensureExternalAlertsUser("other");
      markExternalServerReady("other");
      applyExternalSnapshot("other", [], none);
      applyExternalSnapshot("other", [a, b], none);
      h.confirm(b);
      await h.sync.resync();
      markExternalPairSeenNow(uid, "customer", base, b.publicId);
      assert.equal(getExternalAlertsSnapshot("other").unseen.length, 2);
      assert.deepEqual(h.posts, []);
    } finally { h.close(); }
  });

  it("오프라인 직접 확인은 설정으로 새지 않고 응답 유실 뒤에도 한 행만 확정한다", async () => {
    const h = harness();
    try {
      await h.sync.start();
      markExternalServerReady(uid);
      applyExternalSnapshot(uid, [], none);
      applyExternalSnapshot(uid, [a, b], none);
      h.flags.offline = true;
      markExternalPairSeenNow(uid, "customer", base, a.publicId);
      await h.sync.resync();
      assert.deepEqual(cards(), [b.publicId]);
      assert.deepEqual(getExternalPrefsSnapshot().read, []);
      assert.equal(h.sync.snapshot().outbox, 1);
      h.flags.offline = false;
      h.flags.lost = true;
      await h.sync.resync();
      await h.sync.resync();
      assert.equal(h.sync.snapshot().outbox, 0);
      assert.deepEqual(h.rows.map((r) => r.key), [event(a)]);
      assert.deepEqual(getExternalPrefsSnapshot().read, [key(a)]);
      assert.deepEqual(banners(), [b.publicId]);
      applyExternalPrefsFromRemote({ ...remote(a, b), read: [key(b)] });
      assert.deepEqual(cards(), []);
      assert.equal(externalUnseenTotal(getExternalAlertsSnapshot(uid)), 0);
    } finally { h.close(); }
  });

  it("권한 소멸 거절은 확인을 남기지 않고 같은 기준의 다른 쌍을 보존한다", async () => {
    const h = harness();
    try {
      await h.sync.start();
      markExternalServerReady(uid);
      applyExternalSnapshot(uid, [], none);
      applyExternalSnapshot(uid, [a, b], none);
      setExternalDetailObserved(uid, "customer", base, "auto", [a.publicId, b.publicId], 1);
      h.flags.rejected = true;
      markExternalPairSeenNow(uid, "customer", base, a.publicId);
      await h.sync.resync();
      assert.deepEqual(banners(), [b.publicId]);
      assert.deepEqual(getExternalDetailObserved(uid, "customer", base, "auto", 1), [b.publicId]);
      assert.deepEqual(getExternalPrefsSnapshot().read, []);
      assert.deepEqual(h.rows, []);
      assert.equal(h.sync.snapshot().outbox, 0);
    } finally { h.close(); }
  });

  it("같은 프로필 두 탭은 합계 1회, 독립 저장소·다른 공개 ID·다른 계정은 별도 예약", async () => {
    const backend = createMemoryBackend();
    const tab = (owner: string, db = backend) => createDeviceBannerHistory({ owner, backend: db, channel: null });
    const first = tab("A"), second = tab("A2"), other = tab("B", createMemoryBackend());
    assert.equal(await first.reserve(uid, event(a)), "reserved");
    assert.equal(await second.reserve(uid, event(a)), "busy");
    assert.equal(await first.confirm(uid, event(a)), "confirmed");
    assert.equal(await second.reserve(uid, event(a)), "shown");
    assert.equal(await other.reserve(uid, event(a)), "reserved");
    assert.equal(await second.reserve(uid, event(b)), "reserved");
    assert.equal(await second.reserve("other", event(a)), "reserved");
  });
});
const getPrefs = (s: ReturnType<typeof emptyExternalState>) => ({
  baselineDone: s.baselineDone,
  known: s.known,
  read: s.read,
  unseen: s.unseen,
});

describe("externalMatchAlerts", () => {
  it("첫 성공 스냅샷은 기준으로만 기록하고 알림을 만들지 않는다", () => {
    const s = reconcileExternalAlerts(emptyExternalState(), [P("customer", "c1", "nm_p_a"), P("property", "p1", "nm_c_b")], {
      isExcluded: none,
      now: 1,
    });
    assert.equal(s.baselineDone, true);
    assert.equal(s.unseen.length, 0);
    assert.equal(s.known.length, 2);
  });

  it("이후에는 처음 보는 쌍만 미확인 알림이 된다", () => {
    const base = reconcileExternalAlerts(emptyExternalState(), [P("customer", "c1", "nm_p_a")], { isExcluded: none, now: 1 });
    const next = reconcileExternalAlerts(base, [P("customer", "c1", "nm_p_a"), P("customer", "c1", "nm_p_new")], {
      isExcluded: none,
      now: 2,
    });
    assert.deepEqual(next.unseen.map((u) => [u.baseId, u.publicId, u.since]), [["c1", "nm_p_new", 2]]);
    // 같은 스냅샷을 다시 반영해도 중복·재알림 없음
    const again = reconcileExternalAlerts(next, [P("customer", "c1", "nm_p_a"), P("customer", "c1", "nm_p_new")], {
      isExcluded: none,
      now: 3,
    });
    assert.equal(again.unseen.length, 1);
    assert.equal(again.unseen[0].since, 2);
  });

  it("확인 처리한 쌍은 다시 알림이 되지 않고, 사라졌다 돌아와도 재알림하지 않는다", () => {
    let s = reconcileExternalAlerts(emptyExternalState(), [], { isExcluded: none, now: 1 });
    s = reconcileExternalAlerts(s, [P("customer", "c1", "nm_p_x")], { isExcluded: none, now: 2 });
    assert.equal(s.unseen.length, 1);
    s = markExternalPairSeen(s, "customer", "c1", "nm_p_x");
    assert.equal(s.unseen.length, 0);
    s = reconcileExternalAlerts(s, [P("customer", "c1", "nm_p_x")], { isExcluded: none, now: 3 });
    assert.equal(s.unseen.length, 0);
    s = reconcileExternalAlerts(s, [], { isExcluded: none, now: 4 }); // 사라짐
    s = reconcileExternalAlerts(s, [P("customer", "c1", "nm_p_x")], { isExcluded: none, now: 5 }); // 재등장
    assert.equal(s.unseen.length, 0);
  });

  it("제외한 쌍은 알림이 되지 않고, 제외 해제(실행 취소)해도 재알림하지 않는다", () => {
    const ex = new Set([externalPairKey("customer", "c1", "nm_p_x")]);
    const isEx = (p: ExternalAlertPair) => ex.has(externalPairKey(p.baseKind, p.baseId, p.publicId));
    let s = reconcileExternalAlerts(emptyExternalState(), [], { isExcluded: isEx, now: 1 });
    s = reconcileExternalAlerts(s, [P("customer", "c1", "nm_p_x")], { isExcluded: isEx, now: 2 });
    assert.equal(s.unseen.length, 0);
    ex.clear(); // 실행 취소
    s = reconcileExternalAlerts(s, [P("customer", "c1", "nm_p_x")], { isExcluded: isEx, now: 3 });
    assert.equal(s.unseen.length, 0);
    // 이미 알림인 쌍을 나중에 제외하면 미확인에서 빠진다
    s = reconcileExternalAlerts(s, [P("customer", "c1", "nm_p_x"), P("customer", "c1", "nm_p_y")], { isExcluded: isEx, now: 4 });
    assert.equal(s.unseen.length, 1);
    ex.add(externalPairKey("customer", "c1", "nm_p_y"));
    s = reconcileExternalAlerts(s, [P("customer", "c1", "nm_p_y")], { isExcluded: isEx, now: 5 });
    assert.equal(s.unseen.length, 0);
  });

  it("스냅샷에서 사라진 미확인 쌍은 알림에서 뺀다", () => {
    let s = reconcileExternalAlerts(emptyExternalState(), [], { isExcluded: none, now: 1 });
    s = reconcileExternalAlerts(s, [P("property", "p1", "nm_c_a")], { isExcluded: none, now: 2 });
    s = reconcileExternalAlerts(s, [], { isExcluded: none, now: 3 });
    assert.equal(s.unseen.length, 0);
  });

  it("배지는 기준 기록 수로 세고 기준 단위 확인 처리를 지원한다", () => {
    let s = reconcileExternalAlerts(emptyExternalState(), [], { isExcluded: none, now: 1 });
    s = reconcileExternalAlerts(
      s,
      [P("customer", "c1", "nm_p_a"), P("customer", "c1", "nm_p_b"), P("property", "p1", "nm_c_a")],
      { isExcluded: none, now: 2 }
    );
    assert.deepEqual(externalBadgeCounts(s), { customers: 1, properties: 1 });
    assert.deepEqual(externalUnseenFor(s, "customer", "c1").sort(), ["nm_p_a", "nm_p_b"]);
    s = markExternalBaseSeen(s, "customer", "c1");
    assert.deepEqual(externalBadgeCounts(s), { customers: 0, properties: 1 });
  });

  it("배너 이동은 본인 기준 상세·알림 진입 표시·공개 대상 ID만 쓰고 상대 원본 ID를 쓰지 않는다", () => {
    let s = reconcileExternalAlerts(emptyExternalState(), [], { isExcluded: none, now: 1 });
    assert.equal(externalBannerHref(s), null);
    const pid = `nm_c_${"z".repeat(32)}`;
    s = reconcileExternalAlerts(s, [P("property", "p9", pid)], { isExcluded: none, now: 5 });
    s = reconcileExternalAlerts(s, [P("property", "p9", pid), P("customer", "c3", `nm_p_${"q".repeat(32)}`)], {
      isExcluded: none,
      now: 9,
    });
    assert.equal(externalBannerHref(s), `/properties/p9?extAlert=1&extTarget=${pid}`); // 가장 먼저 생긴 알림
    assert.equal(parseExternalTarget(pid, "property"), pid);
    assert.equal(parseExternalTarget(pid, "customer"), null); // 방향이 맞지 않는 대상
    assert.equal(parseExternalTarget("bad", "property"), null);
    assert.equal(parseExternalTarget(null, "property"), null);
    assert.match(externalAlertHref(P("customer", "c 1", "nm_p_x")), /^\/customers\/c%201\?extAlert=1&extTarget=nm_p_x$/);
  });

  it("known 상한을 넘어도 현재 쌍과 최근 기록은 남기고 오래된 기록만 덜어낸다", () => {
    const old = Array.from({ length: EXTERNAL_KNOWN_MAX }, (_, i) => externalPairKey("customer", "c", `old${i}`));
    const prev = { baselineDone: true, known: old, read: [], unseen: [] };
    const next = reconcileExternalAlerts(prev, [P("customer", "c", "fresh")], { isExcluded: none, now: 1 });
    assert.equal(next.known.length, EXTERNAL_KNOWN_MAX);
    assert.ok(next.known.includes(externalPairKey("customer", "c", "fresh")));
    assert.ok(!next.known.includes(externalPairKey("customer", "c", "old0"))); // 가장 오래된 것만 제거
    assert.ok(next.known.includes(externalPairKey("customer", "c", `old${EXTERNAL_KNOWN_MAX - 1}`)));
    assert.equal(next.unseen.length, 1);
  });

  it("내용이 바뀌지 않으면 같은 객체를 돌려준다(저장·알림 생략)", () => {
    const pairs = [P("customer", "c1", "nm_p_a")];
    let s = reconcileExternalAlerts(emptyExternalState(), pairs, { isExcluded: none, now: 1 });
    const again = reconcileExternalAlerts(s, pairs, { isExcluded: none, now: 2 });
    assert.equal(again, s);
    s = markExternalPairSeen(s, "customer", "c1", "nm_p_a");
    assert.equal(markExternalPairSeen(s, "customer", "c1", "nm_p_a"), s);
    assert.equal(markExternalBaseSeen(s, "customer", "c1"), s);
  });

  it("다른 기기에서 먼저 읽은 쌍은 병합 뒤 알림이 되지 않는다", () => {
    const base = reconcileExternalAlerts(emptyExternalState(), [], { isExcluded: none, now: 1 });
    // A 기기: 새 쌍 x 를 알림으로 보유
    const a = reconcileExternalAlerts(base, [P("customer", "c1", "nm_p_x")], { isExcluded: none, now: 2 });
    assert.equal(a.unseen.length, 1);
    // B 기기가 먼저 x 를 열어 읽음 처리했고 그 설정이 서버에 있다
    const b = markExternalPairSeen(reconcileExternalAlerts(base, [P("customer", "c1", "nm_p_x")], { isExcluded: none, now: 2 }), "customer", "c1", "nm_p_x");
    const merged = mergeExternalAlertPrefs(a, { baselineDone: b.baselineDone, known: b.known, read: b.read, unseen: b.unseen });
    assert.equal(merged.unseen.length, 0);
    assert.ok(merged.read.includes(externalPairKey("customer", "c1", "nm_p_x")));
    // 아직 알림이 되기 전에 B 가 먼저 열어 본 쌍도 A 에서 신규 알림이 되지 않는다
    const early = markExternalPairSeen(base, "customer", "c1", "nm_p_y");
    const aMerged = mergeExternalAlertPrefs(base, { baselineDone: true, known: early.known, read: early.read, unseen: early.unseen });
    const aNext = reconcileExternalAlerts(aMerged, [P("customer", "c1", "nm_p_y")], { isExcluded: none, now: 3 });
    assert.equal(aNext.unseen.length, 0);
  });

  it("계정 설정 병합은 합집합이고 잘못된 값은 걸러낸다", () => {
    const m = mergeExternalPrefsValues(
      { baselineDone: false, known: ["a"], read: [], unseen: [] },
      { baselineDone: true, known: ["b", "a"], read: ["b"], unseen: [] }
    );
    assert.deepEqual(m, { baselineDone: true, known: ["a", "b"], read: ["b"], unseen: [] });
    assert.deepEqual(sanitizeExternalPrefs({ baselineDone: 1, known: ["x", 3, "x"], read: "no" }), {
      baselineDone: false,
      known: ["x"],
      read: [],
      unseen: [],
    });
    assert.deepEqual(sanitizeExternalPrefs(null), { baselineDone: false, known: [], read: [], unseen: [] });
  });

  it("기록 단위 건수는 탭 배지와 같다", () => {
    let s = reconcileExternalAlerts(emptyExternalState(), [], { isExcluded: none, now: 1 });
    s = reconcileExternalAlerts(
      s,
      [P("customer", "c1", "nm_p_a"), P("customer", "c1", "nm_p_b"), P("property", "p1", "nm_c_a")],
      { isExcluded: none, now: 2 }
    );
    assert.equal(externalUnseenTotal(s), 2); // 고객 c1 + 매물 p1
  });

  it("서버 설정이 준비되기 전에는 최초 기준을 잡지 않고, 준비되면 그때 기준으로 처리한다", () => {
    ensureExternalAlertsUser("u1");
    assert.equal(applyExternalSnapshot("u1", [P("customer", "c1", "nm_p_a")], none, 1), false); // 보류
    assert.equal(getExternalAlertsSnapshot().baselineDone, false);
    markExternalServerReady("u1");
    assert.equal(getExternalAlertsSnapshot().baselineDone, true);
    assert.equal(getExternalAlertsSnapshot().unseen.length, 0);
    // 같은 스냅샷 재적용은 객체를 바꾸지 않는다
    const before = getExternalAlertsSnapshot();
    applyExternalSnapshot("u1", [P("customer", "c1", "nm_p_a")], none, 2);
    assert.equal(getExternalAlertsSnapshot(), before);
    markExternalPairSeenNow("u1", "customer", "c1", "nm_p_zzz");
    assert.ok(getExternalAlertsSnapshot().read.length === 1);
    ensureExternalAlertsUser(null);
  });

  it("계정이 바뀌면 이전 계정의 상태·보류 응답을 버리고 다른 계정 응답은 적용하지 않는다", () => {
    ensureExternalAlertsUser("u1");
    markExternalServerReady("u1");
    applyExternalSnapshot("u1", [P("customer", "c1", "nm_p_a")], none, 1); // 기준
    applyExternalSnapshot("u1", [P("customer", "c1", "nm_p_a"), P("customer", "c1", "nm_p_b")], none, 2);
    assert.equal(getExternalAlertsSnapshot().unseen.length, 1);
    ensureExternalAlertsUser("u2");
    assert.equal(getExternalAlertsSnapshot().unseen.length, 0);
    assert.equal(applyExternalSnapshot("u1", [P("customer", "c1", "nm_p_z")], none, 3), false); // 이전 계정 응답
    assert.equal(getExternalAlertsSnapshot().baselineDone, false);
    // 새 계정은 서버 준비 전이라 이전 계정의 준비 표시를 물려받지 않는다
    assert.equal(applyExternalSnapshot("u2", [P("customer", "c1", "nm_p_z")], none, 4), false);
    ensureExternalAlertsUser(null);
    assert.equal(getExternalAlertsSnapshot().unseen.length, 0);
  });

  it("두 기기: 한 기기의 미확인이 계정 설정으로 합쳐지고, 읽음이 미확인보다 우선한다", () => {
    const base = reconcileExternalAlerts(emptyExternalState(), [P("customer", "c1", "nm_p_a")], { isExcluded: none, now: 1 });
    // 기기 A 가 새 쌍 b, c 를 알림으로 만든다
    const a = reconcileExternalAlerts(
      base,
      [P("customer", "c1", "nm_p_a"), P("customer", "c1", "nm_p_b"), P("customer", "c1", "nm_p_c")],
      { isExcluded: none, now: 5 }
    );
    assert.equal(a.unseen.length, 2);
    // 기기 B(아직 모름)가 A 의 설정을 받으면 같은 미확인을 갖는다(발생 시각 유지)
    const bMerged = mergeExternalAlertPrefs(base, {
      baselineDone: a.baselineDone,
      known: a.known,
      read: a.read,
      unseen: a.unseen,
    });
    assert.deepEqual(bMerged.unseen.map((u) => [u.publicId, u.since]), [["nm_p_b", 5], ["nm_p_c", 5]]);
    // B 가 b 를 읽고, 그 상태를 A 가 병합하면 b 는 A 에서도 사라진다
    const bRead = markExternalPairSeen(bMerged, "customer", "c1", "nm_p_b");
    const aMerged = mergeExternalAlertPrefs(a, getPrefs(bRead));
    assert.deepEqual(aMerged.unseen.map((u) => u.publicId), ["nm_p_c"]);
    // 반대로 A 의 오래된 미확인이 뒤늦게 와도 읽은 b 는 되살아나지 않는다
    const bAgain = mergeExternalAlertPrefs(bRead, getPrefs(a));
    assert.deepEqual(bAgain.unseen.map((u) => u.publicId), ["nm_p_c"]);
  });

  it("최초 기준에만 있던 쌍은 병합·재조회로 신규 알림이 되지 않는다", () => {
    const base = reconcileExternalAlerts(emptyExternalState(), [P("customer", "c1", "nm_p_old")], { isExcluded: none, now: 1 });
    assert.equal(base.unseen.length, 0);
    const merged = mergeExternalAlertPrefs(emptyExternalState(), getPrefs(base));
    assert.equal(merged.baselineDone, true);
    const next = reconcileExternalAlerts(merged, [P("customer", "c1", "nm_p_old")], { isExcluded: none, now: 9 });
    assert.equal(next.unseen.length, 0);
  });

  it("병합으로 들어온 미확인은 성공한 현재 스냅샷으로 확인하기 전에는 보이지 않고, 사라졌거나 제외된 쌍은 걸러진다", () => {
    ensureExternalAlertsUser("u1");
    markExternalServerReady("u1");
    applyExternalSnapshot("u1", [P("customer", "c1", "nm_p_a")], none, 1); // 기준
    // 다른 기기의 미확인 3건이 병합으로 들어온다(아직 이 기기의 스냅샷으로 확인 전: 새 계정 상태 재현)
    ensureExternalAlertsUser(null);
    ensureExternalAlertsUser("u1");
    markExternalServerReady("u1");
    const remote = {
      baselineDone: true,
      known: ["customer:c1:nm_p_a"],
      read: [],
      unseen: [
        { baseKind: "customer" as const, baseId: "c1", publicId: "nm_p_b", key: "customer:c1:nm_p_b", since: 3 },
        { baseKind: "customer" as const, baseId: "c1", publicId: "nm_p_gone", key: "customer:c1:nm_p_gone", since: 3 },
        { baseKind: "customer" as const, baseId: "c1", publicId: "nm_p_ex", key: "customer:c1:nm_p_ex", since: 3 },
      ],
    };
    applyExternalPrefsFromRemote(remote);
    assert.equal(getExternalAlertsSnapshot("u1").unseen.length, 0); // 확인 전에는 숨김
    assert.equal(getExternalPrefsSnapshot().unseen.length, 3); // 설정에는 보존
    applyExternalSnapshot(
      "u1",
      [P("customer", "c1", "nm_p_a"), P("customer", "c1", "nm_p_b"), P("customer", "c1", "nm_p_ex")],
      (p) => p.publicId === "nm_p_ex",
      4
    );
    assert.deepEqual(getExternalAlertsSnapshot("u1").unseen.map((u) => u.publicId), ["nm_p_b"]);
    ensureExternalAlertsUser(null);
  });

  it("저장소 스냅샷·확인 처리는 현재 계정 것만 다룬다", () => {
    ensureExternalAlertsUser("u1");
    markExternalServerReady("u1");
    applyExternalSnapshot("u1", [], none, 1);
    applyExternalSnapshot("u1", [P("customer", "c1", "nm_p_a")], none, 2);
    assert.equal(getExternalAlertsSnapshot("u1").unseen.length, 1);
    assert.equal(getExternalAlertsSnapshot("u2").unseen.length, 0); // 다른 계정이 조회하면 빈 상태
    markExternalPairSeenNow("u2", "customer", "c1", "nm_p_a"); // 다른 계정 호출은 무시
    assert.equal(getExternalAlertsSnapshot("u1").unseen.length, 1);
    markExternalPairSeenNow("u1", "customer", "c1", "nm_p_a");
    assert.equal(getExternalAlertsSnapshot("u1").unseen.length, 0);
    ensureExternalAlertsUser(null);
  });

  it("미확인 기록은 값에서 키를 다시 만들고 잘못된 항목은 버린다", () => {
    const s = sanitizeExternalPrefs({
      unseen: [
        { baseKind: "customer", baseId: "c1", publicId: "nm_p_a", key: "forged", since: 4 },
        { baseKind: "other", baseId: "c1", publicId: "x", since: 1 },
        { baseKind: "property", baseId: "p1", publicId: "nm_c_a", since: "no" },
        null,
      ],
    });
    assert.deepEqual(s.unseen, [{ baseKind: "customer", baseId: "c1", publicId: "nm_p_a", key: "customer:c1:nm_p_a", since: 4 }]);
  });
});

describe("상세 관측 + 전역 미확인 공통 선택기", () => {
  const st = (unseenIds: string[], read: string[] = []) => ({
    ...emptyExternalState(),
    baselineDone: true,
    read,
    unseen: unseenIds.map((id) => ({ ...P("customer", "c1", id), key: externalPairKey("customer", "c1", id), since: 1 })),
  });

  it("상세가 전역보다 먼저 도착해도 관측 ID를 센다", () => {
    assert.deepEqual(selectExternalUnseenIds(st([]), ["nm_p_a"], "customer", "c1"), ["nm_p_a"]);
  });

  it("양쪽에서 같은 공개 ID가 오면 한 번만 센다", () => {
    assert.deepEqual(selectExternalUnseenIds(st(["nm_p_a"]), ["nm_p_a", "nm_p_b"], "customer", "c1"), ["nm_p_a", "nm_p_b"]);
  });

  it("이미 확인한 쌍은 관측에서도 거른다", () => {
    const read = [externalPairKey("customer", "c1", "nm_p_a")];
    assert.deepEqual(selectExternalUnseenIds(st([], read), ["nm_p_a"], "customer", "c1"), []);
  });

  it("다른 기준 기록의 알림은 섞이지 않는다", () => {
    assert.deepEqual(selectExternalUnseenIds(st(["nm_p_a"]), [], "customer", "c2"), []);
  });

  it("관측은 계정 불일치 무시·확인·철회·계정 전환 시 사라진다", () => {
    const observed = (uid = "u1", sig = "s", epoch = 4) =>
      getExternalDetailObserved(uid, "customer", "c1", sig, epoch);
    ensureExternalAlertsUser("u1");
    setExternalDetailObserved("u1", "customer", "c1", "s", ["nm_p_a", "nm_p_b"], 4);
    assert.deepEqual(observed(), ["nm_p_a", "nm_p_b"]);
    assert.deepEqual(observed("u2"), []);
    assert.deepEqual(observed("u1", "other"), []);
    assert.deepEqual(observed("u1", "s", 5), []);
    setExternalDetailObserved("u2", "customer", "c1", "s", ["nm_p_z"], 4);
    assert.deepEqual(observed(), ["nm_p_a", "nm_p_b"]);
    // 다른 금액 조건의 관측은 서로 지우지 않는다(기본 범위 보기 전환이 숫자를 줄이지 않음)
    setExternalDetailObserved("u1", "customer", "c1", "other", [], 4);
    assert.deepEqual(observed(), ["nm_p_a", "nm_p_b"]);
    setExternalDetailObserved("u1", "customer", "c1", "other", ["nm_p_x"], 4);
    assert.deepEqual(observed(), ["nm_p_a", "nm_p_b"]);
    assert.deepEqual(observed("u1", "other"), ["nm_p_x"]);
    markExternalPairSeenNow("u1", "customer", "c1", "nm_p_a");
    assert.deepEqual(observed(), ["nm_p_b"]);
    clearExternalDetailObserved("u1", "customer", "c1");
    assert.deepEqual(observed(), []);
    setExternalDetailObserved("u1", "customer", "c1", "s", ["nm_p_b"], 4);
    ensureExternalAlertsUser("u2");
    assert.deepEqual(observed("u2"), []);
    ensureExternalAlertsUser(null);
  });
});

describe("U6 외부 미확인 발생 시각", () => {
  it("남은 미확인 중 최근 since, 읽으면 남은 기준, 후보·관측만 있으면 0", () => {
    ensureExternalAlertsUser(null);
    ensureExternalAlertsUser("u6");
    markExternalServerReady("u6");
    applyExternalSnapshot("u6", [P("customer", "c1", "nm_p_a")], none, 100);
    applyExternalSnapshot("u6", [P("customer", "c1", "nm_p_a"), P("customer", "c1", "nm_p_b")], none, 200);
    applyExternalSnapshot(
      "u6",
      [P("customer", "c1", "nm_p_a"), P("customer", "c1", "nm_p_b"), P("customer", "c1", "nm_p_c")],
      none,
      300
    );
    const view = () => getExternalAlertsSnapshot("u6");
    const ids = () => selectExternalCardUnseenIds("u6", "customer", "c1", []);
    assert.equal(externalUnseenSince(view(), "customer", "c1", ids()), 300);
    markExternalPairSeenNow("u6", "customer", "c1", "nm_p_c");
    assert.equal(externalUnseenSince(view(), "customer", "c1", ids()), 200);
    assert.equal(externalUnseenSince(view(), "customer", "c1", ["nm_p_x"]), 0); // 관측만 — 시각 없음
    assert.equal(externalUnseenSince(view(), "property", "c1", ["nm_p_b"]), 0); // 다른 방향
    ensureExternalAlertsUser(null);
  });
});

describe("U3 카드 전용 조회 — 최초 동기화 때 known 에만 남은 쌍 복원", () => {
  const card = (uid: string, kind: "customer" | "property", baseId: string, observed: string[] = []) =>
    selectExternalCardUnseenIds(uid, kind, baseId, observed);
  const start = (uid: string) => {
    ensureExternalAlertsUser(null);
    ensureExternalAlertsUser(uid);
    markExternalServerReady(uid);
  };
  let notified = 0;
  const unsub = () => subscribeExternalAlerts(() => { notified += 1; });

  it("검증 전에는 비고, 최초 조회에서 푸시(unseen) 없이 카드 후보가 노출된다", () => {
    start("u1");
    assert.deepEqual(card("u1", "customer", "c1"), []);
    assert.equal(applyExternalSnapshot("u1", [P("customer", "c1", "nm_p_a")], none), true);
    assert.equal(getExternalAlertsSnapshot("u1").unseen.length, 0); // 알림 억제 유지
    assert.deepEqual(card("u1", "customer", "c1"), ["nm_p_a"]);
    ensureExternalAlertsUser(null);
  });

  it("기존 known 쌍(행복)과 새 쌍(한결)이 함께 노출되고 양방향 종류가 분리된다", () => {
    start("u1");
    applyExternalSnapshot("u1", [P("customer", "c1", "nm_p_hb"), P("property", "p1", "nm_c_x")], none);
    applyExternalSnapshot(
      "u1",
      [P("customer", "c1", "nm_p_hb"), P("customer", "c1", "nm_p_hg"), P("property", "p1", "nm_c_x")],
      none
    );
    assert.deepEqual(card("u1", "customer", "c1").sort(), ["nm_p_hb", "nm_p_hg"]);
    assert.deepEqual(card("u1", "property", "p1"), ["nm_c_x"]);
    assert.deepEqual(card("u1", "property", "c1"), []);
    ensureExternalAlertsUser(null);
  });

  it("한 건 열람은 그 건만 빠지고, 원격 읽음 병합 뒤에도 현재 read 가 반영되며 재조회로 되살아나지 않는다", () => {
    start("u1");
    const pairs = [P("customer", "c1", "nm_p_a"), P("customer", "c1", "nm_p_b")];
    applyExternalSnapshot("u1", pairs, none);
    markExternalPairSeenNow("u1", "customer", "c1", "nm_p_a");
    assert.deepEqual(card("u1", "customer", "c1"), ["nm_p_b"]);
    applyExternalPrefsFromRemote({
      baselineDone: true,
      known: [],
      read: [externalPairKey("customer", "c1", "nm_p_b")],
      unseen: [],
    });
    assert.deepEqual(card("u1", "customer", "c1"), []);
    applyExternalSnapshot("u1", pairs, none);
    assert.deepEqual(card("u1", "customer", "c1"), []);
    ensureExternalAlertsUser(null);
  });

  it("쌍 제거·재등장은 구독 알림과 detailVersion 을 올린다", () => {
    start("u1");
    const a = P("customer", "c1", "nm_p_a");
    const b = P("customer", "c1", "nm_p_b");
    applyExternalSnapshot("u1", [a, b], none);
    const stop = unsub();
    const v0 = getExternalDetailVersion();
    const n0 = notified;
    applyExternalSnapshot("u1", [a], none);
    assert.deepEqual(card("u1", "customer", "c1"), ["nm_p_a"]);
    assert.ok(getExternalDetailVersion() > v0);
    assert.ok(notified > n0);
    const v1 = getExternalDetailVersion();
    applyExternalSnapshot("u1", [a], none); // 변화 없음
    assert.equal(getExternalDetailVersion(), v1);
    applyExternalSnapshot("u1", [a, b], none);
    assert.deepEqual(card("u1", "customer", "c1"), ["nm_p_a", "nm_p_b"]);
    stop();
    ensureExternalAlertsUser(null);
  });

  it("제외·중복 제거, 상세 관측과 한 번만 합치기, 계정 전환 시 초기화", () => {
    start("u1");
    const a = P("customer", "c1", "nm_p_a");
    const ex = P("customer", "c1", "nm_p_ex");
    applyExternalSnapshot("u1", [a, a, ex], (p) => p.publicId === "nm_p_ex");
    assert.deepEqual(card("u1", "customer", "c1", ["nm_p_a", "nm_p_obs"]), ["nm_p_a", "nm_p_obs"]);
    assert.deepEqual(card("u2", "customer", "c1"), []); // 다른 계정 요청 차단
    start("u2");
    assert.deepEqual(card("u2", "customer", "c1"), []);
    assert.deepEqual(card("u1", "customer", "c1"), []);
    ensureExternalAlertsUser(null);
  });
});
