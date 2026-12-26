import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findVisitLinkCandidate, linkVisitProperty } from "./visitPropertyLink";
import type { ListedProperty, Schedule } from "./types";

const NOW = new Date("2026-12-26T00:00:00Z");
const slot = { id: "v1", address: "서울 강동구 천호동 301-7", buildingName: "", roomNo: "201호", roomType: "원룸", dealType: "전세", deposit: 20000,
  visitScheduleOnly: true, arriveTime: "10:00", visitContactPhone: "01022223333", visitLandlordPhone: "01099990000" };
const listed = { ...slot, id: "L1", ownerUserId: "me", deposit: 25000, tenantPhone: "010-2222-3333", landlordPhone: "010-5555-6666",
  visitScheduleOnly: undefined, arriveTime: "", visitContactPhone: undefined, visitLandlordPhone: undefined } as unknown as ListedProperty;
const sch = (x: Record<string, unknown> = {}) => ({ id: "s1", scheduleKind: "visit", visitDate: "2026-12-28", visitTime: "10:00", properties: [slot], routeSummary: [], ...x }) as unknown as Schedule;

describe("직접 입력 방문 매물 연결", () => {
  it("원본 값으로 잇고 일정에만 있는 값은 남긴다", () => {
    const p = linkVisitProperty(sch(), "v1", listed, NOW)!.properties[0]!;
    assert.equal(p.id, "v1");
    assert.equal(p.listedFromId, "L1");
    assert.equal(p.visitScheduleOnly, undefined);
    assert.equal(p.deposit, 25000);
    assert.equal(p.arriveTime, "10:00");
    assert.equal(p.visitContactPhone, undefined, "원본과 같은 번호는 원본을 따른다");
    assert.equal(p.visitLandlordPhone, "01099990000", "다르게 적은 번호는 일정에 남긴다");
  });
  it("지난 일정·완료 일정·이미 연결한 칸은 바꾸지 않는다", () => {
    assert.equal(linkVisitProperty(sch({ visitDate: "2026-12-01" }), "v1", listed, NOW), null);
    assert.equal(linkVisitProperty(sch({ visitCompleted: true }), "v1", listed, NOW), null);
    assert.equal(linkVisitProperty(sch({ properties: [{ ...slot, listedFromId: "L0" }] }), "v1", listed, NOW), null);
  });
  it("주소·호실이 같은 내 매물만 연결 후보로 찾는다", () => {
    const s = slot as never;
    assert.equal(findVisitLinkCandidate(s, [listed], "me")?.id, "L1");
    assert.equal(findVisitLinkCandidate(s, [{ ...listed, roomNo: "202호" }], "me"), undefined);
    assert.equal(findVisitLinkCandidate(s, [{ ...listed, ownerUserId: "other" }], "me"), undefined);
    assert.equal(findVisitLinkCandidate(s, [{ ...listed, contractCompleted: true }], "me"), undefined);
  });
});
