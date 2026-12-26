import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Customer, ListedProperty, Schedule } from "./types";
import { parseMoveInInput } from "./aiAssistantFields";
import { applyFillToProperty, changeConfirmText, fillConfirmText, fillLaterWord, fillOfferAnswer, fillMemoLine, fillState, parseFillValue, planFill as planFillAt, planFillMemo as planFillMemoAt, type FillOffer } from "./aiAssistantFill";
import { valueOfSchedule } from "./aiAssistantScheduleFields";
import { parseNeedInput, valueOfCustomer } from "./aiAssistantCustomerFields";
import { answerCustomerField, changeBeforeText, answerScheduleField, answerScheduleProperty, parseValueQuestion, valueOfProperty } from "./aiAssistantValues";

const NOW = new Date("2026-12-22T00:00:00Z");
const ME = "me";
// 고정 날짜의 일정을 쓰므로 기준 시각도 고정한다(지난 일정은 저장 계획에서 막힌다).
const planFill = (o: Parameters<typeof planFillAt>[0]) => planFillAt({ now: NOW, ...o });
const planFillMemo = (o: Parameters<typeof planFillMemoAt>[0]) => planFillMemoAt({ now: NOW, ...o });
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
  it("방문일정에 연결된 매물은 원본에만 저장하고 예정 일정 반영을 알린다", () => {
    const linked = [prop({ listedFromId: "L1" })];
    const schedules = [sch({ properties: linked }), sch({ id: "s2", properties: linked }), sch({ id: "s3", visitDate: "2026-12-01", properties: linked })];
    const plan = planFill({ offer: offer(), value: 6, schedules, listed: [listed({})], myId: ME });
    assert.ok(!("error" in plan));
    if ("error" in plan) return;
    assert.equal(plan.where, "원본 매물");
    assert.equal(plan.scheduleNext, undefined, "일정 사본에는 저장하지 않는다");
    assert.equal((plan.listedNext as unknown as { maintenanceFee: number }).maintenanceFee, 6);
    assert.equal(plan.upcoming, 2, "지난 일정은 세지 않는다");
    assert.ok(fillConfirmText(offer(), 6, plan.where, plan.upcoming).includes("예정 방문일정 2건에도 반영돼요"));
  });
  it("원본이 없으면 사본만 고치지 않고 일정 메모를 제안한다", () => {
    const r = planFill({ offer: offer(), value: 6, schedules: [sch({ properties: [prop({ listedFromId: "L1" })] })], listed: [], myId: ME });
    assert.ok("error" in r && r.memo === true);
  });
  it("방문이 아닌 일정의 사본은 일정과 원본에 함께 저장한다", () => {
    const plan = planFill({ offer: offer(), value: 6, schedules: [sch({ scheduleKind: "outing", properties: [prop({ listedFromId: "L1" })] })], listed: [listed({})], myId: ME });
    assert.ok(!("error" in plan) && plan.where === "이 일정과 원본 매물" && plan.scheduleNext && plan.listedNext);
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

describe("1단계: 유/무·선택 칸 채우기(엘리베이터·주차·대출·보증보험)", () => {
  const rent = (x: Record<string, unknown> = {}) => prop({ dealType: "전세", roomType: "투룸", deposit: 20000, ...x });
  it("말을 유·무로 읽는다(부정이 먼저, 모호하면 null)", () => {
    for (const y of ["있어요", "가능해요", "네", "돼요", "유", "가능합니다"]) assert.equal(parseFillValue(y, "elevator"), "유", y);
    for (const n of ["없어요", "불가해요", "불가능해요", "안 돼요", "안돼", "무", "아니요"]) assert.equal(parseFillValue(n, "parking"), "무", n);
    assert.equal(parseFillValue("글쎄요", "loan"), null);
    assert.equal(parseFillValue("6만원", "insurance"), null);
  });
  it("칸 상태: 비어 있음·값 있음(0/false도 값)·칸 없음(아파트 엘리베이터, 매매 주차, 상가 대출, 월세 무보증 보험)", () => {
    assert.equal(fillState(rent(), "elevator"), "empty");
    assert.equal(fillState(rent({ elevator: false }), "elevator"), "has");
    assert.equal(fillState(rent({ roomType: "아파트" }), "elevator"), "noSlot");
    assert.equal(fillState(rent({ roomType: "토지" }), "elevator"), "noSlot");
    assert.equal(fillState(rent({ dealType: "매매" }), "parking"), "noSlot");
    assert.equal(fillState(rent({ roomType: "상가" }), "loan"), "noSlot");
    assert.equal(fillState(rent({ dealType: "매매" }), "insurance"), "noSlot");
    assert.equal(fillState(rent(), "insurance"), "empty");
  });
  it("값 넣기는 등록 화면과 같은 규칙으로 한다", () => {
    const a = (f: "elevator" | "parking" | "loan" | "insurance", v: string, x: Record<string, unknown> = {}) => applyFillToProperty(rent(x), f, v) as unknown as Record<string, unknown>;
    assert.equal(a("elevator", "유").elevator, true);
    assert.equal(a("elevator", "무").elevator, false);
    assert.equal(a("loan", "유").loanAvailable, "유");
    assert.equal(a("insurance", "무").insuranceType, "무");
    const yes = a("parking", "유");
    assert.equal(yes.parkingType, "유");
    assert.equal(yes.parkingFeeType, "별도");
    const no = a("parking", "무", { parkingFee: 10 });
    assert.equal(no.parkingType, "무");
    assert.equal(no.parkingFee, undefined);
    assert.equal(applyFillToProperty(rent({ elevator: true }), "elevator", "무"), null, "이미 값이 있으면 덮어쓰지 않는다");
    assert.equal(applyFillToProperty(rent({ roomType: "아파트" }), "elevator", "유"), null, "칸이 없는 유형에는 넣지 않는다");
  });
  it("확인 문장은 값을 자연스럽게 말하고, 원본 사본이면 원본도 바뀐다고 알린다", () => {
    const o = offer({ field: "elevator" });
    assert.ok(fillConfirmText(o, "유", "이 일정").includes("엘리베이터을(를) 있음으로 이 일정에 저장할까요?"), fillConfirmText(o, "유", "이 일정"));
    assert.ok(fillConfirmText(offer({ field: "loan" }), "무", "이 일정").includes("불가로 이 일정"));
    assert.ok(fillConfirmText(offer({ field: "parking" }), "유", "이 일정과 원본 매물").includes("원본 매물의 값도 함께 바뀌어요"));
  });
  it("일정에 연결된 매물은 원본에 채운다(주차 불가는 원본 주차비도 비움)", () => {
    const sp = sch({ properties: [rent({ listedFromId: "L1" })] });
    const plan = planFill({ offer: offer({ field: "parking" }), value: "무", schedules: [sp], listed: [listed({ dealType: "전세", roomType: "투룸" })], myId: ME });
    assert.ok(!("error" in plan));
    if ("error" in plan) return;
    assert.equal(plan.where, "원본 매물");
    assert.equal((plan.listedNext as unknown as { parkingType: string }).parkingType, "무");
  });
});

describe("채우시겠어요? 에 대한 짧은 답", () => {
  it("'네'는 값(있어요)이 아니라 채우겠다는 뜻으로 읽는다", () => {
    assert.equal(fillOfferAnswer("네"), "start");
    assert.equal(fillOfferAnswer("응 채울게"), null);
    assert.equal(fillOfferAnswer("채울게요"), "start");
    assert.equal(fillOfferAnswer("아니요"), "decline");
    assert.equal(fillOfferAnswer("있어요"), null);
    assert.equal(fillOfferAnswer("6만원"), null);
  });
});

describe("2단계: 금액·주차비·면적·방/화장실 수 채우기", () => {
  const rent = (x: Record<string, unknown> = {}) => prop({ dealType: "월세", roomType: "투룸", deposit: 1000, monthlyRent: 50, maintenanceFee: 5, maintenanceIncludes: [], parkingType: "유", parkingFeeType: "별도", ...x });
  it("금액 말을 만원 단위로 읽는다(억·천·만, 한글 숫자, 단위 없으면 null)", () => {
    const m = (t: string) => parseFillValue(t, "deposit");
    assert.equal(m("5천만원"), 5000);
    assert.equal(m("1억 5천"), 15000);
    assert.equal(m("3억"), 30000);
    assert.equal(m("3억5천만원"), 35000);
    assert.equal(m("1억2천5백만원"), 12500);
    assert.equal(m("오천만원"), 5000);
    assert.equal(m("천만원"), 1000);
    assert.equal(m("이억 오천"), 25000);
    assert.equal(m("5000"), null, "단위 없는 숫자는 읽지 않는다");
    assert.equal(m("글쎄요"), null);
    assert.equal(m("0"), null);
    assert.equal(parseFillValue("50만원", "monthlyRent"), 50);
    assert.equal(parseFillValue("5만5천원", "monthlyRent"), 5.5);
    assert.equal(parseFillValue("1억", "monthlyRent"), null, "월세는 3000만원을 넘으면 읽지 않는다");
  });
  it("보증금·월세 칸 상태(월세 보증금 0은 무보증이라 값, 전세·매매의 0은 빈 값)", () => {
    assert.equal(fillState(rent({ deposit: 0 }), "deposit"), "has");
    assert.equal(fillState(rent({ dealType: "전세", deposit: 0 }), "deposit"), "empty");
    assert.equal(fillState(rent({ dealType: "전세", deposit: 20000 }), "deposit"), "has");
    assert.equal(fillState(rent({ monthlyRent: 0 }), "monthlyRent"), "empty");
    assert.equal(fillState(rent({ dealType: "전세" }), "monthlyRent"), "noSlot");
    assert.equal(fillState(rent({ roomType: "건물", dealType: "매매" }), "monthlyRent"), "noSlot");
    assert.equal(valueOfProperty(rent({ dealType: "매매", deposit: 0 }), "deposit").text, "매매가 값이 들어 있지 않아요.");
    assert.equal(valueOfProperty(rent({ monthlyRent: 0 }), "monthlyRent").text, "월세 값이 들어 있지 않아요.");
  });
  it("주차비: 금액·없음·관리비 포함을 읽고 등록 화면과 같은 값으로 넣는다", () => {
    const p = rent();
    assert.equal(fillState(p, "parkingFee"), "empty");
    assert.equal(parseFillValue("월 10만원", "parkingFee"), 10);
    assert.equal(parseFillValue("없어요", "parkingFee"), 0);
    assert.equal(parseFillValue("관리비 포함", "parkingFee"), "포함");
    const fee = applyFillToProperty(p, "parkingFee", 10) as unknown as Record<string, unknown>;
    assert.equal(fee.parkingFee, 10);
    assert.equal(fee.parkingFeeType, "별도");
    const inc = applyFillToProperty(p, "parkingFee", "포함") as unknown as Record<string, unknown>;
    assert.deepEqual(inc.maintenanceIncludes, ["주차"]);
    assert.equal(inc.parkingFeeType, "포함");
    assert.equal(fillState(rent({ parkingType: "무" }), "parkingFee"), "noSlot");
    assert.equal(fillState(rent({ dealType: "매매" }), "parkingFee"), "noSlot");
  });
  it("관리비가 없으면 '관리비 포함'은 저장하지 않고 값을 다시 묻는다", () => {
    const sp = sch({ properties: [rent({ maintenanceFee: undefined })] });
    const r = planFill({ offer: offer({ field: "parkingFee" }), value: "포함", schedules: [sp], listed: [], myId: ME });
    assert.ok("error" in r && r.retry === true, JSON.stringify(r));
    const ok = planFill({ offer: offer({ field: "parkingFee" }), value: 10, schedules: [sp], listed: [], myId: ME });
    assert.ok("scheduleNext" in ok);
  });
  it("면적: 평·㎡를 평으로 읽고, 토지·건물에는 칸이 없다", () => {
    assert.equal(parseFillValue("12평", "usableArea"), 12);
    assert.equal(parseFillValue("12.5평이에요", "usableArea"), 12.5);
    assert.equal(parseFillValue("40㎡", "usableArea"), 12.1);
    assert.equal(parseFillValue("12", "usableArea"), null);
    assert.equal(fillState(rent(), "usableArea"), "empty");
    assert.equal(fillState(rent({ usableArea: 9 }), "usableArea"), "has");
    assert.equal(fillState(rent({ roomType: "토지" }), "usableArea"), "noSlot");
    assert.equal(fillState(rent({ roomType: "건물" }), "usableArea"), "noSlot");
  });
  it("방·화장실 수: 개수를 읽고, 유형에 맞는 개수만 저장한다", () => {
    for (const [t, n] of [["3개", 3], ["세 개", 3], ["두개요", 2], ["2", 2], ["하나", 1]] as const) assert.equal(parseFillValue(t, "roomCount"), n, t);
    assert.equal(parseFillValue("많아요", "roomCount"), null);
    const p = rent({ roomCount: undefined, bathroomCount: undefined });
    assert.equal(fillState(p, "roomCount"), "empty");
    assert.equal(fillState(rent({ roomType: "원룸" }), "roomCount"), "noSlot");
    assert.equal(fillState(rent({ roomCount: 2, bathroomCount: 1 }), "bathroomCount"), "has");
    const sp = sch({ properties: [p] });
    const bad = planFill({ offer: offer({ field: "roomCount" }), value: 3, schedules: [sp], listed: [], myId: ME });
    assert.ok("error" in bad && bad.retry === true, "투룸은 방 2개만");
    const good = planFill({ offer: offer({ field: "roomCount" }), value: 2, schedules: [sp], listed: [], myId: ME });
    assert.ok("scheduleNext" in good);
    const tooMany = planFill({ offer: offer({ field: "bathroomCount" }), value: 9, schedules: [sp], listed: [], myId: ME });
    assert.ok("error" in tooMany);
  });
  it("비어 있으면 채우기를 제안하고, 채우는 말과 값 읽기가 서로 가로채지 않는다", () => {
    const items = [sch({ properties: [rent({ monthlyRent: 0 })] })];
    const q = parseValueQuestion("내일 방문 일정 첫 번째 매물 월세", NOW)!;
    const r = answerScheduleProperty(q as never, { items, customers: [], today: "2026-12-22", now: NOW, myId: ME });
    assert.ok(r.fill && r.fill.field === "monthlyRent", JSON.stringify(r));
    assert.ok(r.text.includes("월세 값이 들어 있지 않아요"), r.text);
  });
});

describe("3단계: 공동중개 상호·동, 임차인·임대인 번호, 메모 채우기", () => {
  const own = (x: Record<string, unknown> = {}) => prop({ hasPartnerAgency: false, tenantPhone: "", landlordPhone: "", notes: "", ...x });
  const partner = (x: Record<string, unknown> = {}) => prop({ hasPartnerAgency: true, partnerAgency: { name: "", dong: "", phone: "01012345678" }, ...x });
  it("공동중개 상호·동: 공동중개 매물만, 빈 것만 채우고 다른 값은 보존", () => {
    assert.equal(fillState(own(), "partnerName"), "notPartner");
    assert.equal(fillState(partner(), "partnerName"), "empty");
    assert.equal(fillState(partner({ partnerAgency: { name: "성내공인", dong: "", phone: "" } }), "partnerName"), "has");
    assert.equal(parseFillValue("성내 공인중개사예요", "partnerName"), "성내 공인중개사");
    assert.equal(parseFillValue("12345", "partnerName"), null);
    assert.equal(parseFillValue("성내동", "partnerDong"), "성내동");
    assert.equal(parseFillValue("성내", "partnerDong"), null, "동 이름이 아니면 다시 묻는다");
    const a = applyFillToProperty(partner(), "partnerDong", "성내동") as unknown as { partnerAgency: Record<string, string> };
    assert.deepEqual(a.partnerAgency, { name: "", dong: "성내동", phone: "01012345678" });
  });
  it("임차인·임대인 번호: 공동중개가 아닌 매물만(공동중개는 칸 없음), 번호 형식 검사", () => {
    assert.equal(fillState(own(), "tenantPhone"), "empty");
    assert.equal(fillState(own({ landlordPhone: "01011112222" }), "landlordPhone"), "has");
    assert.equal(fillState(partner(), "tenantPhone"), "noSlot");
    assert.equal(parseFillValue("010-1234-5678", "tenantPhone"), "01012345678");
    assert.equal(parseFillValue("123", "landlordPhone"), null);
    assert.equal(valueOfProperty(partner(), "landlordPhone").text, "공동중개 매물은 임대인 번호 칸이 없어요.");
    assert.equal((applyFillToProperty(own(), "landlordPhone", "01012345678") as unknown as { landlordPhone: string }).landlordPhone, "01012345678");
  });
  it("메모: 비어 있을 때만 적고(덮어쓰지 않음), 비밀번호도 메모로 적으며, 읽을 때 그대로 보여 준다", () => {
    assert.equal(fillState(own(), "memo"), "empty");
    assert.equal(fillState(own({ notes: "남향" }), "memo"), "has");
    assert.equal(parseFillValue("공동현관 비밀번호 1234", "memo"), "공동현관 비밀번호 1234");
    assert.equal(applyFillToProperty(own({ notes: "남향" }), "memo", "새 메모"), null);
    assert.equal((applyFillToProperty(own(), "memo", "반려동물 가능") as unknown as { notes: string }).notes, "반려동물 가능");
    assert.equal(valueOfProperty(own({ notes: "남향, 현관 1234" }), "memo").text, "메모: 남향, 현관 1234");
    assert.ok(fillConfirmText(offer({ field: "memo" }), "공동현관 1234", "이 일정").includes('메모에 "공동현관 1234"을(를) 이 일정에 저장할까요?'));
    const sp = sch({ properties: [own()] });
    const tooLong = planFill({ offer: offer({ field: "memo" }), value: "가".repeat(301), schedules: [sp], listed: [], myId: ME });
    assert.ok("error" in tooLong && tooLong.retry === true);
  });
  it("말에서 칸을 알아본다(공동중개 번호와 상호·동을 헷갈리지 않는다)", () => {
    const q = (t: string) => { const r = parseValueQuestion(`내일 방문 일정 첫 번째 매물 ${t}`, NOW) as { field?: string } | null; return r?.field; };
    assert.equal(q("공동중개 전화번호"), "partnerPhone");
    assert.equal(q("공동중개 상호"), "partnerName");
    assert.equal(q("부동산 이름"), "partnerName");
    assert.equal(q("공동중개 동"), "partnerDong");
    assert.equal(q("임차인 번호"), "tenantPhone");
    assert.equal(q("집주인 전화번호"), "landlordPhone");
    assert.equal(q("메모"), "memo");
    assert.equal(q("공동현관 비밀번호"), "memo");
  });
});

describe("4단계: 토지(지목·용도지역·대지면적) 채우기", () => {
  const land = (x: Record<string, unknown> = {}) => prop({ roomType: "토지", dealType: "매매", deposit: 50000, ...x });
  it("지목은 앱의 지목 목록에 있는 이름만 읽는다(논→답, 대지→대)", () => {
    for (const [t, c] of [["임야", "임야"], ["지목은 대예요", "대"], ["논이에요", "답"], ["대지", "대"], ["잡종지요", "잡종지"]] as const) assert.equal(parseFillValue(t, "landCategory"), c, t);
    assert.equal(parseFillValue("아파트", "landCategory"), null);
    assert.equal(parseFillValue("글쎄요", "landCategory"), null);
  });
  it("칸 상태: 토지만, 용도지역은 지목이 용도지역을 고르는 지목일 때만", () => {
    assert.equal(fillState(land(), "landCategory"), "empty");
    assert.equal(fillState(land({ landCategory: "대" }), "landCategory"), "has");
    assert.equal(fillState(prop({}), "landCategory"), "noSlot");
    assert.equal(fillState(land(), "landUse"), "noSlot", "지목이 없으면 용도지역 칸도 아직 없다");
    assert.equal(valueOfProperty(land(), "landUse").text, "지목을 먼저 입력해야 용도지역을 입력할 수 있어요.");
    assert.equal(fillState(land({ landCategory: "대" }), "landUse"), "empty");
    assert.equal(fillState(land({ landCategory: "임야" }), "landUse"), "noSlot");
    assert.equal(fillState(land({ landCategory: "대", landUse: "근린상업" }), "landUse"), "has");
    assert.equal(fillState(land(), "landArea"), "empty");
    assert.equal(fillState(land({ landArea: 100 }), "landArea"), "has");
    assert.equal(fillState(prop({ roomType: "건물" }), "landArea"), "empty", "건물의 토지면적도 같은 칸(5단계)");
    assert.equal(fillState(prop({}), "landArea"), "noSlot");
  });
  it("용도지역은 지목에 맞는 것만 저장하고, 맞지 않으면 다시 묻는다", () => {
    assert.equal(parseFillValue("일반상업", "landUse"), "일반상업");
    assert.equal(parseFillValue("2종일반주거예요", "landUse"), "제2종일반주거");
    assert.equal(parseFillValue("일반주거", "landUse"), null);
    const sp = sch({ properties: [land({ landCategory: "대" })] });
    const ok = planFill({ offer: offer({ field: "landUse" }), value: "근린상업", schedules: [sp], listed: [], myId: ME });
    assert.ok("scheduleNext" in ok);
    const bad = planFill({ offer: offer({ field: "landUse" }), value: "일반상업", schedules: [sp], listed: [], myId: ME });
    assert.ok("error" in bad && bad.retry === true, JSON.stringify(bad));
  });
  it("지목을 채우면 맞지 않는 기존 용도지역은 비운다(등록 화면과 같음), 대지면적은 평으로", () => {
    const a = applyFillToProperty(land({ landUse: "일반상업" }), "landCategory", "임야") as unknown as Record<string, unknown>;
    assert.equal(a.landCategory, "임야");
    assert.ok(!a.landUse, String(a.landUse));
    assert.equal(parseFillValue("400㎡", "landArea"), 121);
    assert.equal(parseFillValue("120평", "landArea"), 120);
  });
  it("말에서 칸을 알아본다", () => {
    const q = (t: string) => (parseValueQuestion(`내일 방문 일정 첫 번째 매물 ${t}`, NOW) as { field?: string } | null)?.field;
    assert.equal(q("지목"), "landCategory");
    assert.equal(q("용도지역"), "landUse");
    assert.equal(q("대지면적"), "landArea");
    assert.equal(q("면적"), "usableArea");
  });
});

describe("5단계: 건물(종류·층수·면적·방·상가 수·주차 대수) 채우기", () => {
  const bld = (x: Record<string, unknown> = {}) => prop({ roomType: "건물", dealType: "매매", deposit: 300000, ...x });
  it("건물 종류·층수·주차 대수를 읽는다", () => {
    assert.equal(parseFillValue("다세대예요", "buildingKind"), "다세대주택");
    assert.equal(parseFillValue("상가주택", "buildingKind"), "상가주택(다가구)");
    assert.equal(parseFillValue("다중주택", "buildingKind"), "단독주택(다중주택)");
    assert.equal(parseFillValue("근생", "buildingKind"), "근생건물");
    assert.equal(parseFillValue("아파트", "buildingKind"), null);
    assert.equal(parseFillValue("지하 1층 지상 5층", "floors"), "1|5");
    assert.equal(parseFillValue("지하는 없고 지상 4층이에요", "floors"), "0|4");
    assert.equal(parseFillValue("5층", "floors"), "|5");
    assert.equal(parseFillValue("지하 1층", "floors"), null, "지상 층수가 없으면 다시 묻는다");
    assert.equal(parseFillValue("지상 5대 지하 10대", "parkingSpaces"), "5|10");
    assert.equal(parseFillValue("8대요", "parkingSpaces"), "8|");
    assert.equal(parseFillValue("없어요", "parkingSpaces"), "0|0");
    assert.equal(parseFillValue("많아요", "parkingSpaces"), null);
  });
  it("한 문장으로 방·상가 수를 읽는다(층별 말은 합계로 계산하고 읽은 내용을 보여 준다)", () => {
    const u = (t: string) => parseFillValue(t, "unitCounts") as string | null;
    assert.equal(u("원룸 8개 투룸 4개 상가 2개")?.split("|")[0], "원룸:8,투룸:4,상가:2");
    const f = u("1층은 상가 2개, 2~5층은 원룸 4개씩")!;
    assert.equal(f.split("|")[0], "원룸:16,상가:2");
    assert.equal(f.split("|")[1], "1층 상가 2개, 2~5층 원룸 4개씩");
    assert.equal(f.split("|")[2], "5");
    assert.equal(u("쓰리룸 3개")?.split("|")[0], "3룸+:3");
    assert.equal(u("1층 상가 2개 2층 원룸 3개")?.split("|")[0], "원룸:3,상가:2");
    assert.equal(u("좋은 건물이에요"), null);
    assert.equal(u("5~2층은 원룸 4개씩"), null);
  });
  it("칸 상태: 건물만(토지면적도 건물 칸), 값이 있으면 채우지 않는다", () => {
    assert.equal(fillState(bld(), "buildingKind"), "empty");
    assert.equal(fillState(bld({ buildingKind: "다세대주택" }), "buildingKind"), "has");
    assert.equal(fillState(prop({}), "floors"), "noSlot");
    assert.equal(fillState(bld({ floorsAbove: 4 }), "floors"), "has");
    assert.equal(fillState(bld(), "landArea"), "empty");
    assert.equal(fillState(bld(), "buildingArea"), "empty");
    assert.equal(fillState(bld(), "unitCounts"), "empty");
    assert.equal(fillState(bld({ unitCounts: { 원룸: 3, 투룸: 0, "3룸+": 0, 상가: 0, 사무실: 0 }, buildingKind: "다세대주택" }), "unitCounts"), "has");
    assert.equal(fillState(bld({ parkingType: "유" }), "parkingSpaces"), "empty");
    assert.equal(fillState(bld({ parkingSpacesAbove: 3 }), "parkingSpaces"), "has");
  });
  it("방·상가 수는 건물 종류에 맞는 칸만, 지상 층수를 넘는 층은 저장하지 않고 다시 묻는다", () => {
    const sp = sch({ properties: [bld({ buildingKind: "다세대주택", floorsAbove: 4 })] });
    const run = (value: string, p = sp) => planFill({ offer: offer({ field: "unitCounts" }), value, schedules: [p], listed: [], myId: ME });
    const shop = run(parseFillValue("상가 2개", "unitCounts") as string);
    assert.ok("error" in shop && shop.retry === true, JSON.stringify(shop));
    const tall = run(parseFillValue("2~5층은 원룸 4개씩", "unitCounts") as string);
    assert.ok("error" in tall && tall.retry === true && tall.error.includes("지상 4층"), JSON.stringify(tall));
    const ok = run(parseFillValue("2~4층은 원룸 4개씩", "unitCounts") as string);
    assert.ok("scheduleNext" in ok);
    const saved = (ok as unknown as { scheduleNext: { properties: Array<{ unitCounts: Record<string, number> }> } }).scheduleNext.properties[0]!.unitCounts;
    assert.equal(saved.원룸, 12);
  });
  it("값 넣기는 등록 화면과 같다(종류를 바꾸면 방·상가 수 정리, 지하 층수 보존, 주차 대수↔주차 유무)", () => {
    const k = applyFillToProperty(bld({ unitCounts: { 원룸: 2, 투룸: 0, "3룸+": 0, 상가: 1, 사무실: 0 } }), "buildingKind", "다세대주택") as unknown as { unitCounts: Record<string, number> };
    assert.equal(k.unitCounts.상가, 0);
    const fl = applyFillToProperty(bld({ floorsBasement: 2 }), "floors", "1|5") as unknown as Record<string, unknown>;
    assert.equal(fl.floorsAbove, 5);
    assert.equal(fl.floorsBasement, 2);
    const pk = applyFillToProperty(bld(), "parkingSpaces", "5|10") as unknown as Record<string, unknown>;
    assert.equal(pk.parkingSpaces, 15);
    assert.equal(pk.parkingType, "유");
    const none = applyFillToProperty(bld(), "parkingSpaces", "0|0") as unknown as Record<string, unknown>;
    assert.equal(none.parkingType, "무");
    assert.equal(none.parkingSpaces, undefined);
  });
  it("확인 문장·읽기 문장", () => {
    const v = parseFillValue("1층은 상가 2개, 2~5층은 원룸 4개씩", "unitCounts") as string;
    const t = fillConfirmText(offer({ field: "unitCounts" }), v, "이 일정");
    assert.ok(t.includes("원룸 16개 · 상가 2개 (1층 상가 2개, 2~5층 원룸 4개씩)") && t.includes("이대로 이 일정에 저장할까요?"), t);
    assert.equal(valueOfProperty(bld({ floorsAbove: 5, floorsBasement: 1 }), "floors").text, "지하 1층, 지상 5층이에요.");
    assert.equal(valueOfProperty(bld({ parkingSpacesAbove: 5, parkingSpacesBasement: 10, parkingSpaces: 15 }), "parkingSpaces").text, "주차 가능 대수는 지상 5대, 지하 10대예요.");
  });
  it("말에서 칸을 알아본다", () => {
    const q = (t: string) => (parseValueQuestion(`내일 방문 일정 첫 번째 매물 ${t}`, NOW) as { field?: string } | null)?.field;
    assert.equal(q("건물 종류"), "buildingKind");
    assert.equal(q("층수"), "floors");
    assert.equal(q("건축면적"), "buildingArea");
    assert.equal(q("호실 수"), "unitCounts");
    assert.equal(q("주차 대수"), "parkingSpaces");
    assert.equal(q("주차"), "parking");
    assert.equal(q("토지면적"), "landArea");
  });
});

describe("6단계: 입주일 채우기(분명한 말만 읽고 애매하면 다시 묻는다)", () => {
  const D = new Date(2026, 11, 22); // 2026-12-22(로컬)
  const m = (t: string) => parseMoveInInput(t, D);
  it("하루·기간·협의가능·공실을 읽는다(연도는 올해, 지났으면 내년)", () => {
    assert.equal(m("12월 25일"), "단일|2026-12-25");
    assert.equal(m("12/25이요"), "단일|2026-12-25");
    assert.equal(m("1월 5일"), "단일|2027-01-05", "지난 월·일은 내년");
    assert.equal(m("2027년 3월 2일"), "단일|2027-03-02");
    assert.equal(m("12월 25일부터 12월 31일까지"), "기간|2026-12-25|2026-12-31");
    assert.equal(m("12월 25일부터 31일까지"), "기간|2026-12-25|2026-12-31");
    assert.equal(m("12월 25일에서 1월 5일"), "기간|2026-12-25|2027-01-05");
    assert.equal(m("12/25~12/31"), "기간|2026-12-25|2026-12-31");
    assert.equal(m("12월 25일부터 25일까지"), "단일|2026-12-25");
    assert.equal(m("협의가능해요"), "협의");
    assert.equal(m("공실이에요"), "공실");
  });
  it("애매한 말은 읽지 않는다(시작일만, 날짜 없음, 2월 30일, 끝이 시작보다 앞, 셋 이상)", () => {
    for (const t of ["12월 25일부터", "다음 달 초", "25일", "곧 가능해요", "2월 30일", "12월 25일부터 20일까지", "12월 1일 12월 5일 12월 9일", "바로요"]) assert.equal(m(t), null, t);
  });
  it("칸 상태: 비어 있음·값 있음(협의가능·공실·날짜)·칸 없음(토지·건물)", () => {
    assert.equal(fillState(prop({}), "moveIn"), "empty");
    assert.equal(fillState(prop({ moveInNegotiable: true }), "moveIn"), "has");
    assert.equal(fillState(prop({ moveInVacant: true }), "moveIn"), "has");
    assert.equal(fillState(prop({ moveInFrom: "2026-12-30" }), "moveIn"), "has");
    assert.equal(fillState(prop({ moveInDate: "2026-12-30" }), "moveIn"), "has");
    assert.equal(fillState(prop({ roomType: "토지" }), "moveIn"), "noSlot");
    assert.equal(fillState(prop({ roomType: "건물" }), "moveIn"), "noSlot");
    assert.equal(valueOfProperty(prop({}), "moveIn").text, "입주일 값이 들어 있지 않아요.");
  });
  it("등록 화면과 같은 값 묶음으로 넣고, 확인 문장에는 연도까지 보여 준다", () => {
    const one = applyFillToProperty(prop({}), "moveIn", "단일|2099-12-25") as unknown as Record<string, unknown>;
    assert.equal(one.moveInSingle, true);
    assert.equal(one.moveInFrom, "2099-12-25");
    assert.equal(one.moveInTo, "2099-12-25");
    const range = applyFillToProperty(prop({}), "moveIn", "기간|2099-12-01|2099-12-15") as unknown as Record<string, unknown>;
    assert.equal(range.moveInSingle, false);
    assert.equal(range.moveInTo, "2099-12-15");
    const neg = applyFillToProperty(prop({}), "moveIn", "협의") as unknown as Record<string, unknown>;
    assert.equal(neg.moveInNegotiable, true);
    assert.equal(neg.moveInDate, "협의가능");
    assert.equal(neg.moveInFrom, "");
    const vac = applyFillToProperty(prop({}), "moveIn", "공실") as unknown as Record<string, unknown>;
    assert.equal(vac.moveInVacant, true);
    assert.equal(applyFillToProperty(prop({ moveInVacant: true }), "moveIn", "협의"), null, "이미 값이 있으면 덮어쓰지 않는다");
    const t = fillConfirmText(offer({ field: "moveIn" }), "기간|2099-12-01|2099-12-15", "이 일정");
    assert.ok(t.includes("2099년 12월 1일 ~ 2099년 12월 15일"), t);
  });
  it("오늘보다 이전 날짜는 저장하지 않고 다시 묻는다", () => {
    const sp = sch({ properties: [prop({})] });
    const bad = planFill({ offer: offer({ field: "moveIn" }), value: "단일|2020-01-02", schedules: [sp], listed: [], myId: ME });
    assert.ok("error" in bad && bad.retry === true, JSON.stringify(bad));
    const ok = planFill({ offer: offer({ field: "moveIn" }), value: "단일|2099-01-02", schedules: [sp], listed: [], myId: ME });
    assert.ok("scheduleNext" in ok);
  });
});

describe("7단계: 일정 자체의 칸(장소·연락처·역할·일정명·메모)", () => {
  const day = "2026-12-23";
  const S = (kind: string, x: Record<string, unknown> = {}) => sch({ id: "s9", scheduleKind: kind, visitDate: day, ...x });
  const data = (items: Schedule[]) => ({ items, customers: [], today: "2026-12-22", now: NOW, myId: ME });
  const ask = (t: string, items: Schedule[]) => answerScheduleField(parseValueQuestion(t, NOW) as never, data(items));
  it("칸 상태는 일정 종류별 규칙을 따른다", () => {
    assert.equal(valueOfSchedule(S("outing"), "schedLocation").state, "empty");
    assert.equal(valueOfSchedule(S("contract", { location: "성내동 1" }), "schedLocation").state, "has");
    assert.equal(valueOfSchedule(S("visit"), "schedLocation").state, "noSlot");
    assert.equal(valueOfSchedule(S("other"), "schedTitle").state, "empty");
    assert.equal(valueOfSchedule(S("visit"), "schedTitle").state, "noSlot");
    assert.equal(valueOfSchedule(S("visit", { customerId: "c1" }), "schedContact").state, "noSlot", "등록 고객이 있으면 고객의 번호를 쓴다");
    assert.equal(valueOfSchedule(S("visit", { guestName: "김" }), "schedContact").state, "empty");
    assert.equal(valueOfSchedule(S("outing", { contactPhone: "01012345678" }), "schedContactRole").state, "empty");
    assert.equal(valueOfSchedule(S("outing"), "schedContactRole").state, "noSlot");
    assert.equal(valueOfSchedule(S("contract"), "schedContactRole").state, "noSlot");
    assert.equal(valueOfSchedule(S("visit"), "schedMemo").state, "empty");
    assert.equal(valueOfSchedule(S("visit", { notes: "남향" }), "schedMemo").state, "has");
  });
  it("말에서 칸을 알아보고, 일정을 찾아 값이나 채우기 제안을 답한다", () => {
    const r1 = ask("내일 임장 일정 장소", [S("outing", { location: "강동구 성내동 1", visitTime: "10:00" })]);
    assert.ok(r1.text.includes("장소는 강동구 성내동 1이에요"), r1.text);
    const r2 = ask("내일 계약서 일정 메모", [S("contract", { visitTime: "10:00" })]);
    assert.ok(r2.fill && r2.fill.field === "schedMemo" && r2.fill.scheduleId === "s9", JSON.stringify(r2));
    assert.ok(r2.text.includes("메모 값이 들어 있지 않아요"), r2.text);
    const r3 = ask("내일 방문 일정 장소", [S("visit", { visitTime: "10:00" })]);
    assert.ok(r3.text.includes("방문 일정은 방문 매물의 주소") && !r3.fill, r3.text);
    const r4 = ask("내일 임장 일정 연락처", [S("outing", { visitTime: "10:00", contactPhone: "01012345678", contactRole: "임차인" })]);
    assert.ok(r4.text.includes("임차인 010-1234-5678") && r4.calls?.length === 1, JSON.stringify(r4));
    assert.ok(ask("내일 방문 일정 메모", []).text.includes("없어요"));
    assert.equal((parseValueQuestion("내일 임장 일정 연락처 어떻게 입력해", NOW) as { howTo?: boolean }).howTo, true);
  });
  it("쓰기·옮기기 같은 다른 말은 가로채지 않는다", () => {
    for (const t of ["내일 방문 일정 메모 남겨줘", "내일 방문 일정 만들어줘 메모 있어", "고객 김철수 전화번호 알려줘"]) assert.equal(parseValueQuestion(t, NOW), null, t);
  });
  it("값 읽기: 임장은 '임차인 010…'처럼 번호와 역할을 함께 읽고 역할이 없으면 다시 묻는다", () => {
    assert.equal(parseFillValue("임차인 010-1234-5678", "schedContact"), "01012345678|임차인");
    assert.equal(parseFillValue("010-1234-5678", "schedContact"), "01012345678|");
    assert.equal(parseFillValue("123", "schedContact"), null);
    assert.equal(parseFillValue("집주인이에요", "schedContactRole"), "임대인");
    const sp = S("outing");
    const noRole = planFill({ offer: { field: "schedContact", scheduleId: "s9", label: "x" }, value: "01012345678|", schedules: [sp], listed: [], myId: ME });
    assert.ok("error" in noRole && noRole.retry === true, JSON.stringify(noRole));
    const ok = planFill({ offer: { field: "schedContact", scheduleId: "s9", label: "x" }, value: "01012345678|임차인", schedules: [sp], listed: [], myId: ME });
    assert.ok("scheduleNext" in ok);
    const n = (ok as unknown as { scheduleNext: Schedule }).scheduleNext;
    assert.equal(n.contactPhone, "01012345678");
    assert.equal(n.contactRole, "임차인");
    const visit = planFill({ offer: { field: "schedContact", scheduleId: "s9", label: "x" }, value: "01012345678|", schedules: [S("visit", { guestName: "김" })], listed: [], myId: ME });
    assert.ok("scheduleNext" in visit, "방문은 역할 없이 저장");
  });
  it("저장 계획: 내 일정만, 비어 있을 때만, 방문 메모는 화면의 메모 규칙으로", () => {
    const mine = planFill({ offer: { field: "schedMemo", scheduleId: "s9", label: "x" }, value: "공동현관 1234", schedules: [S("visit")], listed: [], myId: ME });
    assert.ok("scheduleNext" in mine);
    const shared = planFill({ offer: { field: "schedMemo", scheduleId: "s9", label: "x" }, value: "a", schedules: [S("visit", { workspaceShared: true })], listed: [], myId: ME });
    assert.ok("error" in shared);
    const filled = planFill({ offer: { field: "schedMemo", scheduleId: "s9", label: "x" }, value: "a", schedules: [S("visit", { notes: "있음" })], listed: [], myId: ME });
    assert.ok("error" in filled && !filled.retry);
    const other = planFill({ offer: { field: "schedLocation", scheduleId: "s9", label: "x" }, value: "강남역", schedules: [S("balance")], listed: [], myId: ME });
    assert.equal((other as unknown as { scheduleNext: Schedule }).scheduleNext.location, "강남역");
    assert.ok(fillConfirmText({ field: "schedMemo", scheduleId: "s9", label: "내일 방문 일정" }, "공동현관 1234", "이 일정").includes("메모: 공동현관 1234. 이대로 이 일정에 저장할까요?"));
  });
});

describe("8단계: 고객 칸 읽기·채우기", () => {
  const cust = (x: Record<string, unknown> = {}) => ({ id: "c1", name: "김철수", phone: "010-1234-5678", dealType: "전세", roomType: "투룸", deposit: 20000, depositTo: 30000, budget: "전세 2억~3억", moveInFrom: "", moveInTo: "", moveInDate: "", parkingType: "무", petAllowed: "무", ownerUserId: ME, createdAt: "2026-01-01", updatedAt: "2026-01-01", ...x }) as unknown as Customer;
  const ask = (t: string, list: Customer[]) => answerCustomerField(parseValueQuestion(t, NOW) as never, { customers: list, myId: ME });
  const plan = (field: string, value: string, list: Customer[]) => planFill({ offer: { field: field as never, customerId: "c1", label: "김철수 고객" }, value, schedules: [], listed: [], customers: list, myId: ME });
  it("필요/무관은 빈 값이 아니라 하나의 답이다(유=필요, 무=무관, 고르지 않으면 비어 있음)", () => {
    assert.equal(parseNeedInput("필요해요"), "유");
    assert.equal(parseNeedInput("무관해요"), "무");
    assert.equal(parseNeedInput("필요 없어요"), "무");
    assert.equal(parseNeedInput("글쎄요"), null);
    assert.equal(valueOfCustomer(cust(), "custLoan").state, "empty");
    assert.equal(valueOfCustomer(cust({ loanNeeded: "무" }), "custLoan").text, "대출은 무관해요.");
    assert.equal(valueOfCustomer(cust({ loanNeeded: "유" }), "custLoan").text, "대출은 필요해요.");
  });
  it("칸 유무는 고객 등록 화면 규칙을 따른다", () => {
    assert.equal(valueOfCustomer(cust({ roomType: "토지" }), "custLoan").state, "noSlot");
    assert.equal(valueOfCustomer(cust({ roomType: "상가" }), "custInsurance").state, "noSlot");
    assert.equal(valueOfCustomer(cust({ dealType: "매매" }), "custInsurance").state, "noSlot");
    assert.equal(valueOfCustomer(cust(), "custInsurance").state, "empty");
    assert.equal(valueOfCustomer(cust({ dealType: "매매" }), "custParking").state, "noSlot");
    assert.equal(valueOfCustomer(cust({ parkingType: "무" }), "custParking").state, "has");
    assert.equal(valueOfCustomer(cust({ roomType: "토지" }), "custElevator").state, "noSlot");
    assert.equal(valueOfCustomer(cust(), "custElevator").state, "empty");
    assert.equal(valueOfCustomer(cust({ roomType: "토지" }), "custMoveIn").state, "noSlot");
    assert.equal(valueOfCustomer(cust({ roomType: "원룸" }), "custRoomCount").state, "noSlot");
    assert.equal(valueOfCustomer(cust({ roomType: "토지" }), "custLand").state, "empty");
    assert.equal(valueOfCustomer(cust(), "custBudget").text, "예산은 전세 2억~3억이에요.");
  });
  it("이름 + 고객 + 칸 이름으로 묻고, 비어 있으면 채우기를 제안하며, 다른 말은 가로채지 않는다", () => {
    const q = parseValueQuestion("김철수 고객 희망 입주일 뭐야", NOW) as { type: string; field: string; name: string };
    assert.deepEqual([q.type, q.field, q.name], ["customerField", "custMoveIn", "김철수"]);
    const r = ask("김철수 고객 엘리베이터", [cust()]);
    assert.ok(r.fill && r.fill.field === "custElevator" && r.fill.customerId === "c1" && r.text.includes("엘리베이터 값이 들어 있지 않아요"), JSON.stringify(r));
    assert.ok(ask("김철수 고객 대출", [cust({ loanNeeded: "유" })]).text.includes("대출은 필요"));
    const dup = ask("김철수 고객 메모", [cust(), cust({ id: "c2", phone: "010-9999-0000" })]);
    assert.ok(dup.actions?.[1] === "김철수 0000 고객 메모", JSON.stringify(dup));
    const byCond = ask("김철수 고객 메모", [cust({ budget: "전세 2억~3억" }), cust({ id: "c2", phone: "010-9999-0000", dealType: "월세", roomType: "원룸", budget: "보증금 1000만원 · 월 50만원", deposit: 1000, depositTo: 1000, monthlyRent: 50 })]);
    assert.ok(byCond.actions?.[0]?.startsWith("김철수 · 전세") && byCond.actions[1]?.includes("월세"), JSON.stringify(byCond));
    assert.ok(ask("전세 2억 투룸 손님 메모", [cust({ budget: "전세 2억~3억" })]).text.includes("김철수 고객"), "이름 없이 조건만으로 찾는다");
    assert.ok(ask("김철수(0000) 고객 메모", [cust(), cust({ id: "c2", phone: "010-9999-0000", notes: "남향 선호" })]).text.includes("메모: 남향 선호"));
    assert.ok(ask("박영희 고객 메모", [cust()]).text.includes("찾지 못했어요"));
    for (const t of ["김철수 전화번호 알려줘", "김철수 고객 전화번호", "김철수 고객 메모 남겨줘", "김철수 고객 계약완료", "김철수 고객 매물 찾아줘", "신규 고객 메모"]) assert.equal(parseValueQuestion(t, NOW)?.type === "customerField", false, t);
  });
  it("채우기: 비어 있을 때만, 내 고객만, 등록 화면과 같은 값으로", () => {
    const ok = plan("custLoan", "무", [cust()]) as unknown as { customerNext: Record<string, unknown> };
    assert.equal(ok.customerNext.loanNeeded, "무");
    assert.equal(ok.customerNext.loanType, "해당없음");
    assert.equal((plan("custLoan", "유", [cust()]) as unknown as { customerNext: Record<string, unknown> }).customerNext.loanType, "");
    assert.ok("error" in plan("custLoan", "무", [cust({ loanNeeded: "유" })]), "이미 값이 있으면 덮어쓰지 않는다");
    assert.ok("error" in plan("custLoan", "무", [cust({ workspaceShared: true })]), "공유 중인 고객은 화면에서");
    assert.ok("error" in plan("custLoan", "무", [cust({ ownerUserId: "other" })]));
    assert.ok("error" in plan("custLoan", "무", [cust({ contractCompleted: true })]));
    assert.ok(fillConfirmText({ field: "custLoan", customerId: "c1", label: "김철수 고객" }, "유", "이 고객").includes("김철수 고객의 대출: 필요. 이대로 이 고객에 저장할까요?"));
  });
  it("희망 입주일: 날짜·기간·매매의 비입주만(협의가능·공실은 고객에게 없음), 희망 동: 구까지 찾고 겹치는 동은 되묻는다", () => {
    assert.equal(parseFillValue("12월 25일", "custMoveIn")?.toString().startsWith("단일|"), true);
    assert.equal(parseFillValue("협의가능", "custMoveIn"), null);
    assert.equal(parseFillValue("공실", "custMoveIn"), null);
    assert.equal(parseFillValue("비입주예요", "custMoveIn"), "비입주");
    const bad = plan("custMoveIn", "비입주", [cust()]);
    assert.ok("error" in bad && bad.retry === true, "전세 고객은 비입주 불가");
    const sale = plan("custMoveIn", "비입주", [cust({ dealType: "매매" })]) as unknown as { customerNext: Record<string, unknown> };
    assert.equal(sale.customerNext.nonOccupancy, true);
    assert.equal(sale.customerNext.moveInDate, "비입주");
    const past = plan("custMoveIn", "단일|2020-01-02", [cust()]);
    assert.ok("error" in past && past.retry === true);
    const range = plan("custMoveIn", "기간|2099-12-01|2099-12-15", [cust()]) as unknown as { customerNext: Record<string, unknown> };
    assert.equal(range.customerNext.moveInSingle, false);
    assert.equal(range.customerNext.moveInTo, "2099-12-15");
    assert.equal(parseFillValue("성내동", "custLocation"), "강동구|성내동");
    assert.equal(parseFillValue("글쎄요", "custLocation"), null);
    const loc = plan("custLocation", "강동구|성내동", [cust()]) as unknown as { customerNext: { preferredDongs: string[]; preferredGus: string[] } };
    assert.deepEqual(loc.customerNext.preferredDongs, ["강동구|성내동"]);
    assert.deepEqual(loc.customerNext.preferredGus, ["강동구"]);
  });
});

describe("9단계: 이미 있는 값 바꾸기(이전 값 → 새 값, [바꾸기])", () => {
  const P = (x: Record<string, unknown> = {}) => prop({ id: "p1", dealType: "월세", roomType: "투룸", deposit: 1000, monthlyRent: 50, maintenanceFee: 6, maintenanceIncludes: ["수도"], hasPartnerAgency: false, ...x });
  const S9 = (props: unknown[], x: Record<string, unknown> = {}) => sch({ id: "s9", visitTime: "10:00", visitDate: "2026-12-23", properties: props, ...x });
  const base = (items: Schedule[]) => ({ items, customers: [], today: "2026-12-22", now: NOW, myId: ME });
  const askP = (t: string, items: Schedule[]) => answerScheduleProperty(parseValueQuestion(t, NOW) as never, base(items));
  const offerC = (field: string, over: Partial<FillOffer> = {}): FillOffer => ({ field: field as never, scheduleId: "s9", propertyId: "p1", label: "내일 오전 10시 방문 일정 첫 번째 매물", change: true, ...over });
  it("문장 끝의 바꿔줘 말을 떼고 대상 칸과 새 값을 나눠 읽는다(값 속 날짜가 일정 날짜로 읽히지 않는다)", () => {
    const q = parseValueQuestion("내일 방문 일정 첫 번째 매물 관리비 8만원으로 바꿔줘", NOW) as { type: string; field: string; ordinal: number; change: { value?: string } };
    assert.deepEqual([q.type, q.field, q.ordinal, q.change.value], ["scheduleProperty", "maintenance", 1, "8만원"]);
    const d = parseValueQuestion("내일 방문 일정 첫 번째 매물 입주일 12월 31일로 바꿔줘", NOW) as { date?: string; change: { value?: string } };
    assert.equal(d.date, "2026-12-23", "일정 날짜는 '내일'이고 12월 31일은 새 값");
    assert.equal(d.change.value, "12월 31일");
    assert.equal((parseValueQuestion("내일 방문 일정 첫 번째 매물 엘리베이터 바꿔줘", NOW) as { change: { value?: string } }).change.value, undefined);
    const c = parseValueQuestion("김철수 고객 희망 입주일 1월 5일로 바꿔줘", NOW) as { type: string; change: { value?: string } };
    assert.deepEqual([c.type, c.change.value], ["customerField", "1월 5일"]);
    const sf = parseValueQuestion("내일 임장 일정 장소 강남역 2번 출구로 바꿔줘", NOW) as { type: string; change: { value?: string } };
    assert.deepEqual([sf.type, sf.change.value], ["scheduleField", "강남역 2번 출구"]);
    for (const t of ["내일 방문 일정 시간 바꿔줘", "내일 일정 오후 3시로 바꿔줘"]) assert.equal(parseValueQuestion(t, NOW), null, t);
  });
  it("값이 있으면 새 값을 받고, 비어 있으면 채우기로, 비서가 못 바꾸는 칸이면 화면 안내", () => {
    const r = askP("내일 방문 일정 첫 번째 매물 관리비 8만원으로 바꿔줘", [S9([P()])]);
    assert.ok(r.fill?.change === true && r.inline === "8만원" && r.text.includes("관리비는 6만원이에요"), JSON.stringify(r));
    const ask = askP("내일 방문 일정 첫 번째 매물 관리비 바꿔줘", [S9([P()])]);
    assert.ok(ask.fill?.change === true && ask.inline === undefined && ask.text.includes("어떤 값으로 바꿀까요?"), ask.text);
    const empty = askP("내일 방문 일정 첫 번째 매물 관리비 8만원으로 바꿔줘", [S9([P({ maintenanceFee: undefined })])]);
    assert.ok(empty.fill && !empty.fill.change && empty.text.includes("채우시겠어요?"), JSON.stringify(empty));
    const addr = askP("내일 방문 일정 첫 번째 매물 주소 서울 1로 바꿔줘", [S9([P()])]);
    assert.ok(!addr.fill && addr.text.includes("화면에서 바꿔"), addr.text);
    const many = askP("내일 방문 일정 첫 번째 매물 관리비 8만원으로 바꿔줘", [S9([P()]), S9([P()], { id: "s10", visitTime: "14:00" })]);
    assert.ok(!many.fill && many.text.includes("시각을 넣어"), many.text);
  });
  it("바꾸기 저장 계획: 값이 있을 때만, 같은 값이면 바꾸지 않고, 연결 매물은 원본만 바꾼다", () => {
    const sp = S9([P({ listedFromId: "L1" })]);
    const L = listed({ maintenanceFee: 6, maintenanceIncludes: ["수도"], roomType: "투룸", dealType: "월세", deposit: 1000, monthlyRent: 50 });
    const ok = planFill({ offer: offerC("maintenance"), value: 8, schedules: [sp], listed: [L], myId: ME }) as unknown as { scheduleNext?: Schedule; listedNext: Record<string, unknown>; where: string };
    assert.equal(ok.where, "원본 매물");
    assert.equal(ok.scheduleNext, undefined);
    assert.equal(ok.listedNext.maintenanceFee, 8);
    assert.ok(changeBeforeText(offerC("maintenance"), ok as never).includes("6만원"), "이전 값은 원본에서 읽는다");
    const same = planFill({ offer: offerC("maintenance"), value: 6, schedules: [S9([P()])], listed: [], myId: ME });
    assert.ok("error" in same && same.error.includes("이미 같은 값"), JSON.stringify(same));
    const gone = planFill({ offer: offerC("maintenance"), value: 8, schedules: [S9([P({ maintenanceFee: undefined })])], listed: [], myId: ME });
    assert.ok("error" in gone && gone.error.includes("비어서"));
    const emptied = planFill({ offer: offerC("maintenance"), value: 8, schedules: [sp], listed: [listed({ maintenanceFee: undefined, roomType: "투룸", dealType: "월세" })], myId: ME });
    assert.ok("error" in emptied && emptied.error.includes("비어서"));
    const zero = planFill({ offer: offerC("maintenance"), value: 0, schedules: [S9([P()])], listed: [], myId: ME }) as unknown as { scheduleNext: Schedule };
    assert.deepEqual((zero.scheduleNext.properties[0] as unknown as { maintenanceIncludes: string[] }).maintenanceIncludes, [], "관리비 0이면 포함 항목도 비운다");
  });
  it("메모는 덮어쓰지 않고 덧붙인다, 층수는 지하까지 새로 넣는다, 확인 문장에 이전 값을 보여 준다", () => {
    const memo = planFill({ offer: offerC("memo"), value: "공동현관 1234", schedules: [S9([P({ notes: "남향" })])], listed: [], myId: ME }) as unknown as { scheduleNext: Schedule };
    assert.equal((memo.scheduleNext.properties[0] as unknown as { notes: string }).notes, "남향\n공동현관 1234");
    const B = P({ roomType: "건물", dealType: "매매", floorsAbove: 4, floorsBasement: 1 });
    const fl = planFill({ offer: offerC("floors"), value: "2|5", schedules: [S9([B])], listed: [], myId: ME }) as unknown as { scheduleNext: Schedule };
    const nb = fl.scheduleNext.properties[0] as unknown as Record<string, number>;
    assert.deepEqual([nb.floorsAbove, nb.floorsBasement], [5, 2]);
    const plan = planFill({ offer: offerC("maintenance"), value: 8, schedules: [S9([P()])], listed: [], myId: ME });
    const before = changeBeforeText(offerC("maintenance"), plan as never);
    assert.equal(before, "관리비는 6만원이에요. 포함 내역: 수도.");
    const t = changeConfirmText(offerC("maintenance"), 8, "이 일정", before);
    assert.ok(t.includes("이전: 관리비는 6만원이에요. 포함 내역: 수도 → 새 값: 8만원") && t.includes("이 일정에 저장할까요?"), t);
    assert.ok(changeConfirmText(offerC("memo"), "공동현관 1234", "이 일정", "").includes("덧붙여요(기존 메모는 지우지 않아요)"));
  });
  it("일정·고객 칸도 바꾼다(고객 희망 지역은 새 목록으로, 기존 값을 읽어 보여 줌)", () => {
    const so = planFill({ offer: { field: "schedLocation", scheduleId: "s9", label: "x", change: true }, value: "강남역", schedules: [S9([], { scheduleKind: "contract", location: "성내동" })], listed: [], myId: ME }) as unknown as { scheduleNext: Schedule; scheduleBase: Schedule };
    assert.equal(so.scheduleNext.location, "강남역");
    assert.equal(changeBeforeText({ field: "schedLocation", scheduleId: "s9", label: "x", change: true }, so as never), "장소는 성내동이에요.");
    const c = { id: "c1", name: "김철수", phone: "010-1234-5678", dealType: "전세", roomType: "투룸", deposit: 1, budget: "x", moveInFrom: "2099-01-01", moveInTo: "2099-01-01", moveInSingle: true, moveInDate: "1월 1일", loanNeeded: "무", loanType: "해당없음", ownerUserId: ME, createdAt: "", updatedAt: "" } as unknown as Customer;
    const cp = planFill({ offer: { field: "custLoan", customerId: "c1", label: "김철수 고객", change: true }, value: "유", schedules: [], listed: [], customers: [c], myId: ME }) as unknown as { customerNext: Record<string, unknown> };
    assert.equal(cp.customerNext.loanNeeded, "유");
    assert.equal(changeBeforeText({ field: "custLoan", customerId: "c1", label: "x", change: true }, cp as never), "대출은 무관해요.");
    const noChange = planFill({ offer: { field: "custLoan", customerId: "c1", label: "x", change: true }, value: "무", schedules: [], listed: [], customers: [c], myId: ME });
    assert.ok("error" in noChange && noChange.error.includes("이미 같은 값"), JSON.stringify(noChange));
  });
});

describe("일정 고객 연결(채우기·바꾸기)", () => {
  const day = "2026-12-25";
  const S = (kind: string, x: Record<string, unknown> = {}) => sch({ id: "s9", scheduleKind: kind, visitDate: day, ownerUserId: ME, ...x });
  const C = (id: string, name: string, phone: string, x: Record<string, unknown> = {}) => ({ id, name, phone, ownerUserId: ME, ...x }) as unknown as Customer;
  const offer = (change = false): FillOffer => ({ field: "schedCustomer", scheduleId: "s9", label: "내일 방문 일정", change });
  const plan = (s: Schedule, v: string, customers: Customer[], change = false) => planFill({ offer: offer(change), value: v, schedules: [s], listed: [], customers, myId: ME, now: NOW });

  it("칸 상태: 방문·계약서·잔금·입주만 있고, 연결·직접 입력 이름은 값이 있는 것", () => {
    assert.equal(valueOfSchedule(S("visit"), "schedCustomer").state, "empty");
    assert.equal(valueOfSchedule(S("visit", { guestName: "홍" }), "schedCustomer").state, "has");
    assert.equal(valueOfSchedule(S("contract", { customerId: "c1" }), "schedCustomer", [C("c1", "김철수", "010-1234-5678")]).text, "고객은 김철수이에요.");
    assert.equal(valueOfSchedule(S("outing"), "schedCustomer").state, "noSlot");
    assert.equal(valueOfSchedule(S("other"), "schedCustomer").state, "noSlot");
  });
  it("말 읽기: 이름과 번호 끝 네 자리, 조사·님 떼기", () => {
    const parse = (t: string) => parseFillValue(t, "schedCustomer");
    assert.equal(parse("김철수"), "김철수");
    assert.equal(parse("김철수 고객님"), "김철수 고객님");
    assert.equal(parse("김철수 1234"), "김철수 1234");
    assert.equal(parse("전세 2억 투룸"), "전세 2억 투룸");
    assert.equal(parse("4시"), null);
    assert.equal(parse("내일 오후"), null);
  });
  it("한 명이면 연결하고 직접 적은 연락처·이름은 지운다(저장 전 안내 포함)", () => {
    const r = plan(S("visit", { contactPhone: "01099998888" }), "김철수", [C("c1", "김철수", "010-1234-5678")]);
    assert.ok(!("error" in r));
    if ("error" in r) return;
    assert.equal(r.scheduleNext?.customerId, "c1");
    assert.equal(r.scheduleNext?.contactPhone, undefined);
    assert.equal(r.scheduleNext?.guestName, "");
    assert.match(r.where, /연락처는 고객 정보의 번호로 대체/);
  });
  it("같은 이름이 여럿이면 번호 끝 네 자리를 되묻고, 말하면 그 고객을 연결한다", () => {
    const cs = [C("c1", "김철수", "010-1111-1234"), C("c2", "김철수", "010-2222-5678")];
    const a = plan(S("visit"), "김철수", cs);
    assert.ok("error" in a && a.retry === true && /5678/.test(a.error) && a.choices?.includes("김철수 5678"));
    const b = plan(S("visit"), "김철수 5678", cs);
    assert.ok(!("error" in b) && b.scheduleNext?.customerId === "c2");
    const c = plan(S("visit"), "김철수 9999", cs);
    assert.ok("error" in c && c.retry === true);
  });
  it("같은 이름은 거래종류·금액·유형 조건으로 구분해 버튼으로 고르고, 이름 없이 조건만으로도 찾는다", () => {
    const cs = [
      C("c1", "김철수", "010-1111-1234", { dealType: "전세", roomType: "투룸", deposit: 20000, depositTo: 30000, budget: "보증금 2억~3억" }),
      C("c2", "김철수", "010-2222-5678", { dealType: "월세", roomType: "원룸", deposit: 1000, depositTo: 1000, monthlyRent: 50, budget: "보증금 1000만원 · 월 50만원" }),
      C("c3", "박영희", "010-3333-0000", { dealType: "전세", roomType: "투룸", deposit: 15000, depositTo: 15000, budget: "보증금 1억 5000만원" }),
    ];
    const a = plan(S("visit"), "김철수", cs);
    assert.ok("error" in a && a.retry === true && a.choices?.length === 2 && a.choices[0] === "김철수 · 전세 2억~3억 · 투룸", JSON.stringify(a));
    // 버튼 글자를 그대로 말하면 그 고객이 연결된다
    for (const [label, id] of [[a.choices![0]!, "c1"], [a.choices![1]!, "c2"]] as const) {
      const r = plan(S("visit"), label, cs);
      assert.ok(!("error" in r) && r.scheduleNext?.customerId === id, `${label} → ${JSON.stringify(r)}`);
    }
    assert.ok(!("error" in plan(S("visit"), "김철수 월세", cs)));
    const nameless = plan(S("visit"), "전세 2억 투룸", cs);
    assert.ok(!("error" in nameless) && nameless.scheduleNext?.customerId === "c1");
    // 조건에 맞는 고객이 둘이면 버튼으로 되묻는다
    const two = plan(S("visit"), "전세 투룸", cs);
    assert.ok("error" in two && two.choices?.length === 2);
    // 이름(명칭)에 조건 말이 들어 있는 고객
    const named = plan(S("visit"), "성내 투룸", [C("c9", "성내 투룸 손님", "010-9999-1111", { dealType: "매매", roomType: "아파트", deposit: 50000, depositTo: 50000 })]);
    assert.ok(!("error" in named) && named.scheduleNext?.customerId === "c9");
  });
  it("없는 고객·남의 고객·계약완료 고객은 연결하지 않는다", () => {
    const r1 = plan(S("visit"), "박영희", [C("c1", "김철수", "010-1234-5678")]);
    assert.ok("error" in r1 && r1.retry === true);
    const r2 = plan(S("visit"), "김철수", [C("c1", "김철수", "010-1234-5678", { ownerUserId: "other" })]);
    assert.ok("error" in r2);
    const r3 = plan(S("visit"), "김철수", [C("c1", "김철수", "010-1234-5678", { contractCompleted: true })]);
    assert.ok("error" in r3);
  });
  it("바꾸기: 다른 고객으로, 같은 고객이면 바꾸지 않고, 이전 값을 알려 준다", () => {
    const cs = [C("c1", "김철수", "010-1234-5678"), C("c2", "박영희", "010-5555-6666")];
    const r = plan(S("visit", { customerId: "c1" }), "박영희", cs, true);
    assert.ok(!("error" in r));
    if ("error" in r) return;
    assert.equal(r.scheduleNext?.customerId, "c2");
    assert.equal(r.before, "고객은 김철수이에요.");
    const same = plan(S("visit", { customerId: "c1" }), "김철수", cs, true);
    assert.ok("error" in same && /이미/.test(same.error));
  });
  it("남의 일정·고객 칸이 없는 일정에는 연결하지 않는다", () => {
    const cs = [C("c1", "김철수", "010-1234-5678")];
    assert.ok("error" in plan(S("visit", { ownerUserId: "other" }), "김철수", cs));
    assert.ok("error" in plan(S("outing"), "김철수", cs));
  });
  it("말 읽기: 바꾸기·연결·읽기 말은 일정 고객 칸으로 읽고, 일정 옮기기는 가로채지 않는다", () => {
    const q = (t: string) => parseValueQuestion(t, NOW) as { type?: string; field?: string; change?: { value?: string } } | null;
    assert.equal(q("내일 방문 일정 고객 박영희로 바꿔줘")?.field, "schedCustomer");
    assert.equal(q("내일 방문 일정 고객 박영희로 바꿔줘")?.change?.value, "박영희");
    assert.equal(q("내일 방문 일정에 박영희 고객 연결해줘")?.change?.value, "박영희");
    assert.equal(q("내일 방문 일정 고객 전세 2억 투룸으로 바꿔줘")?.change?.value, "전세 2억 투룸");
    assert.equal(q("내일 방문 일정에 전세 2억 투룸 손님 연결해줘")?.change?.value, "전세 2억 투룸");
    assert.equal(q("내일 방문 일정 고객 누구야")?.field, "schedCustomer");
    assert.equal(q("내일 계약서 일정 김철수 고객 날짜 모레로 바꿔줘"), null);
    assert.equal(q("김철수 고객 내일 방문 일정 4시로 바꿔줘"), null);
  });
});

describe("지난 방문일정", () => {
  it("칸 채우기와 메모 남기기를 모두 거절한다", () => {
    const past = [sch({ visitDate: "2026-12-21", properties: [prop({})] })];
    for (const plan of [planFill({ offer: offer(), value: 6, schedules: past, listed: [], myId: ME }), planFillMemo({ offer: offer(), value: 6, schedules: past, myId: ME })]) {
      assert.match((plan as { error: string }).error, /지난 일정/);
    }
  });
});
