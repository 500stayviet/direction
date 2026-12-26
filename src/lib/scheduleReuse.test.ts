import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isLockedSchedule, reuseScheduleHref, reuseSeed } from "./scheduleReuse.ts";
import type { Property, Schedule } from "./types.ts";

const now = new Date("2026-12-26T03:00:00Z"); // 한국 12:00
const base = (patch: Partial<Schedule> = {}) =>
  ({
    id: "s1", scheduleKind: "visit", visitDate: "2026-12-26", visitTime: "14:00", customerId: "c1",
    notes: "메모", properties: [{ id: "p1", listedFromId: "l1", arriveTime: "14:00", visitManualTime: true } as Property],
    routeSummary: [], createdAt: "", updatedAt: "", ...patch,
  }) as Schedule;

describe("지난 방문일정 잠금", () => {
  it("방문 시간이 지났거나 완료했으면 잠근다", () => {
    assert.equal(isLockedSchedule(base(), now), false);
    assert.equal(isLockedSchedule(base({ visitTime: "11:00" }), now), true);
    assert.equal(isLockedSchedule(base({ visitDate: "2026-12-25" }), now), true);
    assert.equal(isLockedSchedule(base({ visitCompleted: true }), now), true);
    assert.equal(isLockedSchedule(base({ scheduleKind: undefined, visitDate: "2026-12-25" }), now), true);
  });
  it("방문이 아닌 일정은 잠그지 않는다", () => {
    assert.equal(isLockedSchedule(base({ scheduleKind: "contract", visitDate: "2026-12-25" }), now), false);
  });
});

describe("지난 일정 다시 쓰기", () => {
  it("고객으로: 고객만 가져오고 매물·날짜·시간·메모는 비운다", () => {
    const seed = reuseSeed(base(), "customer");
    assert.equal(seed.customerId, "c1");
    assert.deepEqual(seed.properties, []);
    assert.equal(seed.visitDate, "");
    assert.equal(seed.visitTime, undefined);
    assert.equal(seed.notes, undefined);
    assert.equal(seed.id, "");
  });
  it("매물로: 매물만 가져오고 방문 시간은 다시 정한다. 원래 일정은 그대로다", () => {
    const source = base();
    const seed = reuseSeed(source, "properties");
    assert.equal(seed.customerId, undefined);
    assert.equal(seed.properties[0]!.listedFromId, "l1");
    assert.equal(seed.properties[0]!.arriveTime, "");
    assert.equal(source.properties[0]!.arriveTime, "14:00");
  });
  it("주소", () => {
    assert.equal(reuseScheduleHref("s1", "properties"), "/schedules/new?from=s1&reuse=properties");
  });
});
