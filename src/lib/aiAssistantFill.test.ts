import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ListedProperty, Schedule } from "./types";
import { applyFillToProperty, fillConfirmText, fillLaterWord, fillMemoLine, fillState, parseFillValue, planFill, planFillMemo, type FillOffer } from "./aiAssistantFill";
import { answerScheduleProperty, parseValueQuestion, valueOfProperty } from "./aiAssistantValues";

const NOW = new Date("2026-12-22T00:00:00Z");
const ME = "me";
const prop = (p: Record<string, unknown>) => ({ id: "p1", address: "서울 강동구 성내동 100", dealType: "전세", roomType: "원룸", deposit: 20000, ...p }) as never;
const sch = (p: Record<string, unknown>) => ({ id: "s1", scheduleKind: "visit", visitDate: "2026-12-23", visitTime: "10:00", ownerUserId: ME, properties: [], ...p }) as unknown as Schedule;
const listed = (p: Record<string, unknown>) => ({ ...(prop({ id: "L1", ...p }) as object), ownerUserId: ME }) as unknown as ListedProperty;
const offer = (f: Partial<FillOffer> = {}): FillOffer => ({ field: "maintenance", scheduleId: "s1", propertyId: "p1", label: "내일 오전 10시 방문 일정 첫 번째 매물", ...f });

describe("빈 칸 판단", () => {
  it("값 있음·비어 있음·칸 없음을 구분한다(0은 값이다)", () => {
    assert.equal(fillState(prop({ maintenanceFee: 0 }), "maintenance"), "has");
    assert.equal(fillState(prop({}), "maintenance"), "empty");
    assert.equal(fillState(prop({ dealType: "매매" }), "maintenance"), "noSlot");
    assert.equal(fillState(prop({ roomType: "토지" }), "maintenance"), "noSlot");
    assert.equal(fillState(prop({ hasPartnerAgency: false }), "partnerPhone"), "notPartner");
    assert.equal(fillState(prop({ hasPartnerAgency: true, partnerAgency: { phone: "" } }), "partnerPhone"), "empty");
  });
  it("칸이 없는 매물에는 채우자고 하지 않고 항목이 없다고 말한다", () => {
    const items = [sch({ properties: [prop({ dealType: "매매" })] })];
    const q = parseValueQuestion("내일 방문 일정 첫 번째 매물 관리비", NOW)!;
    const r = answerScheduleProperty(q as never, { items, customers: [], today: "2026-12-22", now: NOW, myId: ME });
    assert.ok(r.text.includes("관리비 항목이 없어요"), r.text);
    assert.equal(r.fill, undefined);
    assert.equal(valueOfProperty(prop({ dealType: "매매" }), "maintenance").state, "noSlot");
  });
  it("비어 있는 칸이면 채우기를 제안한다", () => {
    const items = [sch({ properties: [prop({})] })];
    const q = parseValueQuestion("내일 방문 일정 첫 번째 매물 관리비", NOW)!;
    const r = answerScheduleProperty(q as never, { items, customers: [], today: "2026-12-22", now: NOW, myId: ME });
    assert.equal(r.fill?.field, "maintenance");
    assert.deepEqual(r.actions, ["채우기", "나중에"]);
  });
});

describe("말한 값 읽기", () => {
  it("관리비: 만원 단위, 없음은 0, 단위 없는 숫자·모호한 말은 거절", () => {
    assert.equal(parseFillValue("6만원", "maintenance"), 6);
    assert.equal(parseFillValue("육만원이요", "maintenance"), 6);
    assert.equal(parseFillValue("5만5천원", "maintenance"), 5.5);
    assert.equal(parseFillValue("60000원", "maintenance"), 6);
    assert.equal(parseFillValue("없어요", "maintenance"), 0);
    assert.equal(parseFillValue("6", "maintenance"), null);
    assert.equal(parseFillValue("삼천원", "maintenance"), null);
    assert.equal(parseFillValue("오백만원", "maintenance"), 500);
    assert.equal(parseFillValue("한 6만원쯤", "maintenance"), 6);
    assert.equal(parseFillValue("육만 원 정도", "maintenance"), 6);
    assert.equal(parseFillValue("삼십오만원", "maintenance"), 35);
    assert.equal(parseFillValue("1억", "maintenance"), null);
    assert.equal(parseFillValue("2000만원", "maintenance"), null);
  });
  it("전화번호: 완성된 번호만", () => {
    assert.equal(parseFillValue("010-1234-5678", "partnerPhone"), "01012345678");
    assert.equal(parseFillValue("010 1234", "partnerPhone"), null);
    assert.equal(parseFillValue("없어요", "partnerPhone"), null);
  });
  it("그만하는 말을 알아본다", () => {
    assert.ok(fillLaterWord("나중에"));
    assert.ok(fillLaterWord("취소"));
    assert.ok(!fillLaterWord("6만원"));
  });
});

describe("저장 계획", () => {
  it("빈 값만 채우고 덮어쓰지 않는다", () => {
    assert.equal(applyFillToProperty(prop({ maintenanceFee: 3 }), "maintenance", 6), null);
    assert.equal((applyFillToProperty(prop({}), "maintenance", 6) as unknown as { maintenanceFee: number }).maintenanceFee, 6);
    assert.equal(applyFillToProperty(prop({ hasPartnerAgency: false }), "partnerPhone", "01012345678"), null);
  });
  it("일정 전용 매물은 일정만 채운다", () => {
    const plan = planFill({ offer: offer(), value: 6, schedules: [sch({ properties: [prop({})] })], listed: [], myId: ME });
    assert.ok(!("error" in plan));
    if ("error" in plan) return;
    assert.equal(plan.where, "이 일정");
    assert.equal(plan.listedNext, undefined);
  });
  it("원본 매물에서 가져온 매물은 원본도 함께 채우고 확인 문장에 알린다", () => {
    const plan = planFill({ offer: offer(), value: 6, schedules: [sch({ properties: [prop({ listedFromId: "L1" })] })], listed: [listed({})], myId: ME });
    assert.ok(!("error" in plan));
    if ("error" in plan) return;
    assert.equal(plan.where, "이 일정과 원본 매물");
    assert.equal((plan.listedNext as unknown as { maintenanceFee: number }).maintenanceFee, 6);
    assert.ok(fillConfirmText(offer(), 6, plan.where).includes("원본 매물의 값도 함께 바뀌어요"));
  });
  it("원본을 바꿀 수 없으면(이미 값·공유·남의 것) 서로 다른 값이 생기지 않게 저장하지 않는다", () => {
    const s = [sch({ properties: [prop({ listedFromId: "L1" })] })];
    assert.ok("error" in planFill({ offer: offer(), value: 6, schedules: s, listed: [listed({ maintenanceFee: 9 })], myId: ME }));
    assert.ok("error" in planFill({ offer: offer(), value: 6, schedules: s, listed: [listed({ workspaceShared: true })], myId: ME }));
    assert.ok("error" in planFill({ offer: offer(), value: 6, schedules: s, listed: [{ ...listed({}), ownerUserId: "other" } as ListedProperty], myId: ME }));
  });
  it("원본이 내 것이 아니면 값은 저장하지 않고 일정 메모를 제안한다(원본이 이미 채워진 경우는 제안하지 않는다)", () => {
    const s = [sch({ properties: [prop({ listedFromId: "L1" })] })];
    const blocked = planFill({ offer: offer(), value: 6, schedules: s, listed: [{ ...listed({}), ownerUserId: "other" } as ListedProperty], myId: ME });
    assert.ok("error" in blocked && blocked.memo === true && blocked.error.includes("일정 메모에 남겨 드릴까요"));
    const filled = planFill({ offer: offer(), value: 6, schedules: s, listed: [listed({ maintenanceFee: 9 })], myId: ME });
    assert.ok("error" in filled && !filled.memo);
  });
  it("일정 메모는 기존 메모 끝에 한 줄만 덧붙이고, 같은 줄은 두 번 넣지 않으며, 남의 일정에는 남기지 않는다", () => {
    const s = [sch({ notes: "기존 메모", properties: [prop({})] })];
    const m = planFillMemo({ offer: offer(), value: 6, schedules: s, myId: ME });
    assert.ok(!("error" in m));
    if ("error" in m) return;
    assert.equal(m.scheduleNext.notes, `기존 메모\n${fillMemoLine(offer(), 6)}`);
    assert.ok(m.scheduleNext.properties[0] === s[0]!.properties[0], "값 칸은 건드리지 않는다");
    const again = planFillMemo({ offer: offer(), value: 6, schedules: [m.scheduleNext], myId: ME });
    assert.ok("error" in again);
    assert.ok("error" in planFillMemo({ offer: offer(), value: 6, schedules: [sch({ ownerUserId: "other", properties: [prop({})] })], myId: ME }));
    assert.ok("error" in planFillMemo({ offer: offer(), value: 6, schedules: [sch({ workspaceShared: true, properties: [prop({})] })], myId: ME }));
  });
  it("원본도 바꾸는 계획에는 일정 저장 실패 때 되돌릴 원본이 들어 있다", () => {
    const plan = planFill({ offer: offer(), value: 6, schedules: [sch({ properties: [prop({ listedFromId: "L1" })] })], listed: [listed({})], myId: ME });
    assert.ok(!("error" in plan) && plan.listedBase?.id === "L1" && plan.listedBase.maintenanceFee === undefined);
  });
  it("그사이 채워졌거나 남의·공유 일정이면 저장하지 않는다", () => {
    assert.ok("error" in planFill({ offer: offer(), value: 6, schedules: [sch({ properties: [prop({ maintenanceFee: 4 })] })], listed: [], myId: ME }));
    assert.ok("error" in planFill({ offer: offer(), value: 6, schedules: [sch({ ownerUserId: "other", properties: [prop({})] })], listed: [], myId: ME }));
    assert.ok("error" in planFill({ offer: offer(), value: 6, schedules: [sch({ workspaceShared: true, properties: [prop({})] })], listed: [], myId: ME }));
  });
  it("매물 목록에서 고른 매물은 원본에만 저장한다", () => {
    const plan = planFill({ offer: { field: "maintenance", listedId: "L1", label: "성내동 매물" }, value: 0, schedules: [], listed: [listed({})], myId: ME });
    assert.ok(!("error" in plan));
    if ("error" in plan) return;
    assert.equal(plan.where, "원본 매물");
    assert.equal(plan.scheduleNext, undefined);
    assert.equal((plan.listedNext as unknown as { maintenanceFee: number }).maintenanceFee, 0);
  });
});
