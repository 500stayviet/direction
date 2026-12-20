import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { AckInput, AckKind, AckSync } from "./alertAcknowledgements";
import {
  attachInternalAckSync,
  confirmInternalMatchCard,
  deviceEventKeyOf,
  getInternalAckSync,
  getInternalAckVersion,
  isInternalAckReady,
  isInternalD1Active,
  isInternalPairAcknowledged,
} from "./matchDeviceSync";
import {
  applyAlertStateFromRemote,
  ensureTeamAlertsUser,
  getListCardAlertBadges,
  getSeenEvents,
  getTeamAlertsSnapshot,
  isInternalAckActive,
  isMatchUnseen,
  markMatchSeen,
  matchPairKey,
  syncMatchPairs,
} from "./teamAlerts";
import type { MatchEntityKind } from "./matchPools";

const U = "99999999-9999-4999-8999-999999999999";
const C1 = "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const P1 = "22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const P2 = "33333333-cccc-4ccc-8ccc-cccccccccccc";
const C2 = "44444444-dddd-4ddd-8ddd-dddddddddddd";
const pairKey = matchPairKey;
const bannerKey = (c: string, p: string) => `pair:${c}::${p}`;
const eventKey = (c: string, p: string) => `pair:${c}::${p}`;

/** 확인 동기화 대역 — 서버 확정 키를 직접 넣고 변경 통지를 낸다(실제 서버·네트워크 없음) */
function fakeSync() {
  const keys: Record<"match" | "newMatch", Set<string>> = { match: new Set(), newMatch: new Set() };
  const listeners = new Set<() => void>();
  const acknowledged: AckInput[] = [];
  const sync = {
    ackedKeys: (kind: AckKind) => [...(keys[kind as "match" | "newMatch"] ?? [])],
    onChange: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
    acknowledge: (input: AckInput) => { acknowledged.push(input); return { accepted: true, key: "" }; },
    isAcknowledged: (kind: AckKind, key: string) => (keys[kind as "match" | "newMatch"] ?? new Set()).has(key),
    isReady: () => true,
  } as unknown as AckSync;
  return {
    sync,
    acknowledged,
    listeners,
    add: (kind: "match" | "newMatch", key: string) => { keys[kind].add(key); for (const l of [...listeners]) l(); },
    clear: () => { keys.match.clear(); keys.newMatch.clear(); for (const l of [...listeners]) l(); },
  };
}

function seed() {
  const ownSides = new Map<string, MatchEntityKind>([
    [pairKey(C1, P1), "customer"],
    [pairKey(C1, P2), "customer"],
    [pairKey(C2, P1), "property"],
  ]);
  syncMatchPairs([pairKey(C1, P1), pairKey(C1, P2), pairKey(C2, P1)], [], { ownSides, siteSides: new Map() });
}

let detach: (() => void) | null = null;

describe("내부 매칭 기기 간 확인 연결(D1)", () => {
  beforeEach(() => {
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser(U);
    seed();
  });
  afterEach(() => {
    detach?.();
    detach = null;
  });

  it("D1 이 꺼진 기본 상태: 활성 아님·핸들러 없음·확인 요청 없음 — 기존 확인 동작 그대로", () => {
    assert.equal(isInternalD1Active(U), false, "Node(브라우저 아님)에서는 항상 꺼짐");
    assert.equal(isInternalAckActive(), false);
    assert.equal(getInternalAckSync(U), null);
    assert.equal(isInternalAckReady(U), false);
    assert.equal(isInternalPairAcknowledged(U, "match", bannerKey(C1, P1)), false);
    markMatchSeen(C1, P1, "customer", false);
    assert.equal(isMatchUnseen(C1, P1, "customer", false), false, "기존 확인은 그대로 동작");
  });

  it("직접 확인(배너 X·스와이프·탭)은 이 쌍만 정리하고 서버 확인을 한 번만 요청한다 — 같은 고객의 다른 쌍은 유지", () => {
    const f = fakeSync();
    detach = attachInternalAckSync(U, f.sync);
    assert.equal(isInternalAckActive(), true);
    assert.equal(confirmInternalMatchCard({ kind: "match", bannerKey: bannerKey(C1, P1) }), true);
    assert.equal(isMatchUnseen(C1, P1, "customer", false), false);
    assert.equal(isMatchUnseen(C1, P2, "customer", false), true, "같은 고객의 다른 쌍은 그대로");
    assert.equal(isMatchUnseen(C2, P1, "property", false), true, "같은 매물의 다른 쌍은 그대로");
    assert.deepEqual(f.acknowledged, [{ kind: "match", customerId: C1, propertyId: P1 }]);
    // 같은 쌍을 다시 확인해도(이미 정리됨) 중복 요청이 없다
    confirmInternalMatchCard({ kind: "match", bannerKey: bannerKey(C1, P1) });
    assert.equal(f.acknowledged.length, 1);
    assert.equal(getSeenEvents().some((e) => e.tag === `match:${pairKey(C1, P1)}`), true, "OS 알림 정리 사건");
  });

  it("목록·상세 열람(markMatchSeen)도 같은 확인 요청을 만든다 — 방향이 맞지 않으면 확인이 아니다", () => {
    const f = fakeSync();
    detach = attachInternalAckSync(U, f.sync);
    markMatchSeen(C1, P1, "property", false); // 알림은 고객 쪽 — 매물 쪽 열람은 확인이 아니다
    assert.equal(f.acknowledged.length, 0);
    assert.equal(isMatchUnseen(C1, P1, "customer", false), true);
    markMatchSeen(C1, P1, "customer", false);
    assert.deepEqual(f.acknowledged, [{ kind: "match", customerId: C1, propertyId: P1 }]);
  });

  it("다른 기기의 확인(원격)은 미읽음·배지를 정리하되 재전송하지 않는다 — 다른 쌍은 그대로", () => {
    const f = fakeSync();
    detach = attachInternalAckSync(U, f.sync);
    const before = getInternalAckVersion();
    f.add("match", eventKey(C1, P2));
    assert.equal(isMatchUnseen(C1, P2, "customer", false), false);
    assert.equal(isMatchUnseen(C1, P1, "customer", false), true);
    assert.equal(f.acknowledged.length, 0, "원격 적용은 확인 요청을 만들지 않는다(echo 금지)");
    assert.equal(getListCardAlertBadges({ tab: "customers", id: C1 }).find((b) => b.kind === "match")?.label, "매칭");
    assert.ok(getInternalAckVersion() > before, "구독자에게 변경 통지");
    // 같은 확인을 다시 받아도 상태가 변하지 않는다
    const snap = getTeamAlertsSnapshot();
    f.add("match", eventKey(C1, P2));
    assert.equal(getTeamAlertsSnapshot(), snap);
  });

  it("오래된 설정이 확인한 쌍을 미읽음으로 되살려도 확인 기록이 우선한다", () => {
    const f = fakeSync();
    detach = attachInternalAckSync(U, f.sync);
    f.add("match", eventKey(C1, P1));
    assert.equal(isMatchUnseen(C1, P1, "customer", false), false);
    const stale = { ...getTeamAlertsSnapshot(), unseenMatchCustomer: [pairKey(C1, P1), pairKey(C1, P2)] };
    applyAlertStateFromRemote(stale);
    assert.equal(isMatchUnseen(C1, P1, "customer", false), false, "확인된 쌍은 되살아나지 않는다");
    assert.equal(isMatchUnseen(C1, P2, "customer", false), true);
  });

  it("첫 설치(미읽음 기준선)에서도 이미 확인된 쌍은 미읽음으로 만들지 않는다", () => {
    ensureTeamAlertsUser(null);
    ensureTeamAlertsUser(U);
    const f = fakeSync();
    f.add("match", eventKey(C1, P1));
    detach = attachInternalAckSync(U, f.sync);
    seed();
    assert.equal(isMatchUnseen(C1, P1, "customer", false), false);
    assert.equal(isMatchUnseen(C1, P2, "customer", false), true);
  });

  it("종류가 다르면 번지지 않는다 — newMatch 확인이 같은 쌍의 match 미읽음을 지우지 않는다", () => {
    const f = fakeSync();
    detach = attachInternalAckSync(U, f.sync);
    f.add("newMatch", eventKey(C1, P1));
    assert.equal(isMatchUnseen(C1, P1, "customer", false), true);
  });

  it("다른 계정으로 바뀌면 이전 계정의 확인 집합을 쓰지 않는다", () => {
    const f = fakeSync();
    detach = attachInternalAckSync(U, f.sync);
    f.add("match", eventKey(C1, P1));
    ensureTeamAlertsUser("other-user");
    const ownSides = new Map<string, MatchEntityKind>([[pairKey(C1, P1), "customer"]]);
    syncMatchPairs([pairKey(C1, P1)], [], { ownSides, siteSides: new Map() });
    assert.equal(isMatchUnseen(C1, P1, "customer", false), true, "다른 계정에는 확인이 없다");
  });

  it("해제하면 핸들러·확인 집합이 사라져 기존 동작으로 돌아간다", () => {
    const f = fakeSync();
    const off = attachInternalAckSync(U, f.sync);
    off();
    assert.equal(isInternalAckActive(), false);
    assert.equal(f.listeners.size, 0);
    markMatchSeen(C1, P1, "customer", false);
    assert.equal(f.acknowledged.length, 0);
  });

  it("내부 매칭이 아닌 카드(협업·공유)는 확인하지 않는다", () => {
    const f = fakeSync();
    detach = attachInternalAckSync(U, f.sync);
    assert.equal(confirmInternalMatchCard({ kind: "external", bannerKey: "ext:customer:a:b" }), false);
    assert.equal(confirmInternalMatchCard({ kind: "match", bannerKey: "ext:customer:a:b" }), false);
    assert.equal(confirmInternalMatchCard({ kind: "share" }), false);
    assert.equal(f.acknowledged.length, 0);
  });

  it("기기 이력 키는 종류 접두 없이 pair:고객::매물 한 건이다(종류·방향 무관, uid 는 이력 모듈이 분리)", () => {
    assert.equal(deviceEventKeyOf(bannerKey(C1, P1)), `pair:${C1}::${P1}`);
    assert.notEqual(deviceEventKeyOf(bannerKey(C1, P1)), deviceEventKeyOf(bannerKey(C1, P2)), "같은 고객의 다른 쌍은 다른 키");
    assert.equal(deviceEventKeyOf("ext:customer:a:b"), null);
    assert.equal(deviceEventKeyOf(null), null);
  });

  it("같은 프로필 두 탭이 한쪽은 match 한쪽은 newMatch 로 같은 쌍을 받아도 기기 이력은 1건이다", async () => {
    const { createDeviceBannerHistory, createMemoryBackend } = await import("./deviceBannerHistory");
    const backend = createMemoryBackend();
    const mk = (owner: string) => createDeviceBannerHistory({ backend, channel: null, owner });
    const tab1 = mk("tab1");
    const tab2 = mk("tab2");
    const k1 = deviceEventKeyOf(bannerKey(C1, P1))!; // 탭1: match
    const k2 = deviceEventKeyOf(bannerKey(C1, P1))!; // 탭2: newMatch — 같은 키
    assert.equal(k1, k2);
    assert.equal(await tab1.reserve(U, k1), "reserved");
    assert.equal(await tab2.reserve(U, k2), "busy", "다른 종류여도 같은 쌍은 동시에 예약할 수 없다");
    assert.equal(await tab1.confirm(U, k1), "confirmed");
    assert.equal(await tab2.reserve(U, k2), "shown", "확정 뒤 다른 종류 후보는 거둔다");
    assert.deepEqual(await tab2.listShown(U), [`pair:${C1}::${P1}`], "같은 쌍의 기기 이력은 1건");
    // 다른 계정은 별도 건
    assert.equal(await tab2.reserve("other-user", k2), "reserved");
  });
});
