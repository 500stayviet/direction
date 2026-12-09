import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canSyncMatchAlerts, canSyncShareAlerts, poolForUser } from "@/lib/alertSyncGate";

describe("alertSyncGate", () => {
  it("매칭 알림은 풀이 로드되면 일정·리스트 캐시가 비어 있어도 동기화한다", () => {
    assert.equal(canSyncMatchAlerts("u1", { customers: [], properties: [] }), true);
    assert.equal(canSyncMatchAlerts("u1", { customers: null, properties: [] }), false); // 미로드·실패
    assert.equal(canSyncMatchAlerts(null, { customers: [], properties: [] }), false);
  });

  it("공유 ID 동기화는 세 캐시가 모두 로드된 뒤에만", () => {
    assert.equal(canSyncShareAlerts("u1", { customers: [], properties: [], schedules: null }), false);
    assert.equal(canSyncShareAlerts("u1", { customers: [], properties: [], schedules: [] }), true);
    assert.equal(canSyncShareAlerts(undefined, { customers: [], properties: [], schedules: [] }), false);
  });

  it("다른 계정이 불러온 풀은 현재 계정에 쓰지 않는다", () => {
    assert.deepEqual(poolForUser("a", "a", [1]), [1]);
    assert.equal(poolForUser("a", "b", [1]), null);
    assert.equal(poolForUser(null, "b", [1]), null);
    assert.equal(poolForUser("a", null, [1]), null);
  });
});
