import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Customer, ListedProperty, Schedule } from "./types";
import {
  answerHowTo,
  answerOutingAddress,
  answerListedField,
  answerPropertyFind,
  otherEmptyLine,
  answerScheduleProperty,
  answerValueFix,
  isValueFix,
  parseManwon,
  parseValueQuestion,
  valueOfProperty,
} from "./aiAssistantValues";
import { routeAiText } from "./aiAssistantRouter";

const NOW = new Date("2026-12-22T00:00:00Z"); // 서울 2026-12-22 09:00
const TODAY = "2026-12-22";
const ME = "me";
const customers = [] as unknown as Customer[];

const prop = (p: Record<string, unknown>) => ({ address: "서울 강동구 성내동 100", dealType: "전세", deposit: 20000, monthlyRent: 0, ...p }) as never;
const sch = (p: Record<string, unknown>) => ({ id: "s", scheduleKind: "visit", visitDate: "2026-12-23", visitTime: "10:00", ownerUserId: ME, properties: [], ...p }) as unknown as Schedule;
const base = { customers, today: TODAY, now: NOW, myId: ME };

describe("값 묻기 읽기", () => {
  it("몇 번째 매물 값 묻기는 규칙이 읽고, 기존 검색·일정 말은 가로채지 않는다", () => {
    const q = parseValueQuestion("내일 방문 일정 두 번째 매물 전세가 얼마야", NOW);
    assert.equal(q?.type, "scheduleProperty");
    assert.equal(q?.type === "scheduleProperty" && q.ordinal, 2);
    assert.equal(q?.type === "scheduleProperty" && q.field, "deposit");
    assert.equal(routeAiText("내일 방문 일정 두 번째 매물 전세가 얼마야", [], NOW).kind, "valueAsk");
    assert.equal(parseValueQuestion("김철수 전화번호 알려줘", NOW), null);
    assert.equal(parseValueQuestion("성내동 원룸 찾아줘", NOW), null);
    assert.equal(parseValueQuestion("내일 일정 알려줘", NOW), null);
    assert.equal(parseValueQuestion("내일 방문 일정 만들어줘", NOW), null);
    assert.equal(routeAiText("두 번째 매물 지우지 마 전세가", [], NOW).kind, "aiTask");
  });
  it("관리비 금액 말을 만원 단위로 읽는다", () => {
    assert.equal(parseManwon("관리비 6만원"), 6);
    assert.equal(parseManwon("관리비 육만원"), 6);
    assert.equal(parseManwon("관리비 60000원"), 6);
    const q = parseValueQuestion("내가 가진 매물에 관리비 6만원 짜리 매물 뭐야", NOW);
    assert.equal(q?.type === "propertyFind" && q.filters.maintenance?.value, 6);
  });
  it("정정 말을 알아본다", () => {
    assert.ok(isValueFix("그거 아냐"));
    assert.ok(isValueFix("아니"));
    assert.ok(!isValueFix("아니 내일 일정 알려줘 오전 열시"));
  });
});

describe("공동중개 전화번호", () => {
  it("공동중개이고 번호가 있을 때만 알려 주고 전화 버튼을 준다", () => {
    const v = valueOfProperty(prop({ hasPartnerAgency: true, partnerAgency: { name: "행복", phone: "01012345678" } }), "partnerPhone");
    assert.equal(v.state, "value");
    assert.equal(v.phone, "01012345678");
  });
  it("공동중개가 아니면 내 매물이라고만 말하고 다른 번호로 대신하지 않는다", () => {
    const v = valueOfProperty(prop({ hasPartnerAgency: false, landlordPhone: "01099998888" }), "partnerPhone");
    assert.equal(v.state, "notPartner");
    assert.ok(!v.text.includes("9999"));
    assert.equal(v.phone, undefined);
  });
  it("공동중개인데 번호가 비면 비었다고 말한다", () => {
    assert.equal(valueOfProperty(prop({ hasPartnerAgency: true, partnerAgency: { name: "행복", phone: "" } }), "partnerPhone").state, "empty");
  });
  it("관리비는 0과 값 없음을 구분한다", () => {
    assert.ok(valueOfProperty(prop({ maintenanceFee: 0 }), "maintenance").text.includes("0원"));
    assert.equal(valueOfProperty(prop({}), "maintenance").state, "empty");
  });
});

describe("일정의 N번째 매물", () => {
  const items = [sch({ id: "a", visitTime: "10:00", properties: [prop({ address: "서울 강동구 성내동 1" }), prop({ address: "서울 강동구 길동 2", deposit: 30000 })] })];
  it("대상을 함께 말하고 값을 읽는다", () => {
    const q = parseValueQuestion("내일 방문 일정 두 번째 매물 전세가", NOW)!;
    const r = answerScheduleProperty(q as never, { ...base, items });
    assert.ok(r.text.includes("내일 오전 10시 방문 일정 두 번째 매물"), r.text);
    assert.ok(r.text.includes("길동"), r.text);
    assert.equal(r.memo?.index, 2);
  });
  it("매물 수보다 큰 번호는 개수를 알려 준다", () => {
    const q = parseValueQuestion("내일 방문 일정 다섯 번째 매물 전세가", NOW)!;
    assert.ok(answerScheduleProperty(q as never, { ...base, items }).text.includes("2개"));
  });
  it("그 시간 일정이 없으면 없다고 말한다", () => {
    const q = parseValueQuestion("내일 오후 3시 방문 일정 첫 번째 매물 전세가", NOW)!;
    assert.ok(answerScheduleProperty(q as never, { ...base, items }).text.includes("없어요"));
  });
  it("공동중개가 아닌 매물의 번호를 물으면 같은 매물의 다른 값을 제안한다", () => {
    const q = parseValueQuestion("내일 방문 일정 첫 번째 매물 부동산 전화번호", NOW)!;
    const r = answerScheduleProperty(q as never, { ...base, items });
    assert.ok(r.text.includes("내 매물"), r.text);
    assert.ok(r.actions && r.actions.length > 0 && r.actions.every((a) => a.includes("첫 번째 매물")));
    assert.equal(r.calls, undefined);
  });
  it("같은 시각·같은 종류 일정이 둘이면 구분해서 각각 답한다", () => {
    const two = [
      sch({ id: "a", guestName: "김철수", properties: [prop({ address: "서울 성내동 1" })] }),
      sch({ id: "b", guestName: "박민수", properties: [prop({ address: "서울 길동 2", deposit: 30000 })] }),
    ];
    const q = parseValueQuestion("내일 오전 10시 방문 일정 첫 번째 매물 전세가", NOW)!;
    const r = answerScheduleProperty(q as never, { ...base, items: two });
    assert.ok(r.text.includes("2건"), r.text);
    assert.ok(r.text.includes("1번째(") && r.text.includes("2번째("), r.text);
  });
  it("남의 일정·공유 일정은 쓰지 않는다", () => {
    const hidden = [sch({ id: "a", ownerUserId: "other", properties: [prop({})] }), sch({ id: "b", workspaceShared: true, properties: [prop({})] })];
    const q = parseValueQuestion("내일 방문 일정 첫 번째 매물 전세가", NOW)!;
    assert.ok(answerScheduleProperty(q as never, { ...base, items: hidden }).text.includes("없어요"));
  });
  it("정정 말에는 앞뒤 매물을 제안한다", () => {
    const f = answerValueFix({ scheduleId: "a", prefix: "내일 오전 10시 방문 일정", count: 3, index: 2, field: "price", at: Date.now() });
    assert.ok(f.text.includes("첫 번째, 세 번째"), f.text);
    assert.equal(f.actions?.length, 2);
  });
});

describe("임장 주소", () => {
  it("임장 일정이 없으면 없다고 하고 멈춘다", () => {
    const r = answerOutingAddress({ type: "outingAddress" }, { ...base, items: [sch({ visitDate: TODAY })] });
    assert.equal(r.text, "오늘은 임장 일정이 없어요.");
  });
  it("임장 일정이 있으면 시각과 장소를 말한다", () => {
    const r = answerOutingAddress({ type: "outingAddress" }, { ...base, items: [sch({ visitDate: TODAY, scheduleKind: "outing", location: "서울 강동구 성내동 5", properties: [] })] });
    assert.ok(r.text.includes("1건") && r.text.includes("성내동"), r.text);
  });
});

describe("값 조건으로 매물 찾기", () => {
  const mk = (id: string, p: Record<string, unknown>) => ({ ...(prop(p) as object), id, ownerUserId: ME }) as unknown as ListedProperty;
  const list = [mk("1", { maintenanceFee: 6 }), mk("2", { maintenanceFee: 0 }), mk("3", {}), mk("4", { maintenanceFee: 6, address: "서울 길동 9" })];
  it("관리비 6만원은 값이 6인 매물만, 값 없음은 0으로 보지 않는다", () => {
    const q = parseValueQuestion("관리비 6만원인 매물 뭐야", NOW)!;
    const r = answerPropertyFind(q as never, { items: list, myId: ME });
    assert.ok(r.text.includes("2건"), r.text);
  });
  it("4건 이상이면 건수를 먼저 말하고 목록 화면을 안내한다", () => {
    const many = Array.from({ length: 6 }, (_, i) => mk(String(i), { maintenanceFee: 6 }));
    const q = parseValueQuestion("관리비 6만원인 매물 뭐야", NOW)!;
    const r = answerPropertyFind(q as never, { items: many, myId: ME });
    assert.ok(r.text.startsWith("관리비 6만원 매물은 6건이에요"), r.text);
    assert.ok(r.text.includes("목록"));
    assert.equal(r.search?.[0]?.entries.length, 5);
  });
  it("없으면 없다고 말한다", () => {
    const q = parseValueQuestion("관리비 9만원인 매물 뭐야", NOW)!;
    assert.ok(answerPropertyFind(q as never, { items: list, myId: ME }).text.includes("없어요"));
  });
});

describe("값 묻기 칸 늘리기(엘리베이터·주차·대출·보증보험·입주일)", () => {
  const p = (x: Record<string, unknown>) => ({ id: "p1", address: "서울 강동구 성내동 100", dealType: "전세", roomType: "원룸", deposit: 20000, ...x }) as never;
  it("값이 있으면 읽고, 입력이 없으면 입력되어 있지 않다고, 칸이 없는 종류면 항목이 없다고 말한다", () => {
    assert.equal(valueOfProperty(p({ elevator: true }), "elevator").text, "엘리베이터가 있어요.");
    assert.equal(valueOfProperty(p({ elevator: false }), "elevator").text, "엘리베이터가 없어요.");
    assert.equal(valueOfProperty(p({}), "elevator").state, "empty");
    assert.equal(valueOfProperty(p({ roomType: "토지" }), "elevator").state, "noSlot");
    assert.equal(valueOfProperty(p({ parkingType: "유" }), "parking").text, "주차는 가능해요.");
    assert.equal(valueOfProperty(p({ dealType: "매매" }), "parking").state, "noSlot");
    assert.equal(valueOfProperty(p({ moveInDate: "협의가능", moveInNegotiable: true }), "moveIn").text, "입주는 협의가능이에요.");
  });
  it("말에서 칸을 알아본다(주차와 주차비는 따로)", () => {
    const f = (t: string) => (parseValueQuestion(t, NOW) as { field?: string } | null)?.field;
    assert.equal(f("내일 방문 일정 두 번째 매물 엘리베이터 있어"), "elevator");
    assert.equal(f("내일 방문 일정 첫 번째 매물 주차 가능해?"), "parking");
    assert.equal(f("내일 방문 일정 첫 번째 매물 대출 돼?"), "loan");
    assert.equal(f("내일 방문 일정 첫 번째 매물 입주일 언제야"), "moveIn");
    assert.equal(f("내일 방문 일정 첫 번째 매물 주차비 얼마"), "parkingFee");
  });
  it("방금 다룬 매물을 가리키면 직전 일정·몇 번째를 이어서 쓴다", () => {
    const items = [sch({ id: "a", properties: [prop({ elevator: true }), prop({ address: "서울 길동 2", elevator: false })] })];
    const first = answerScheduleProperty(parseValueQuestion("내일 방문 일정 두 번째 매물 전세가", NOW) as never, { items, customers, today: TODAY, now: NOW, myId: ME });
    const q = parseValueQuestion("그 집 엘리베이터 있어?", NOW)!;
    const r = answerScheduleProperty(q as never, { items, customers, today: TODAY, now: NOW, myId: ME, last: first.memo });
    assert.ok(r.text.includes("두 번째 매물") && r.text.includes("엘리베이터가 없어요"), r.text);
  });
});

describe("0단계: 값이 없을 때의 말·주차비·입력 방법", () => {
  const p = (x: Record<string, unknown>) => ({ id: "p1", address: "서울 강동구 성내동 100", dealType: "월세", roomType: "원룸", deposit: 1000, monthlyRent: 50, ...x }) as never;
  it("값이 없으면 '값이 들어 있지 않아요', 칸이 없으면 '항목이 없어요'라고 말한다", () => {
    assert.equal(valueOfProperty(p({}), "maintenance").text, "관리비 값이 들어 있지 않아요.");
    assert.equal(valueOfProperty(p({}), "elevator").text, "엘리베이터 값이 들어 있지 않아요.");
    assert.equal(valueOfProperty(p({ dealType: "매매" }), "maintenance").text, "이 매물 종류는 관리비 항목이 없어요.");
  });
  it("주차비: 포함·금액·미입력·주차 불가를 구분해 읽는다", () => {
    assert.equal(valueOfProperty(p({ parkingType: "유", maintenanceFee: 6, maintenanceIncludes: ["주차"] }), "parkingFee").state, "value");
    const fee = valueOfProperty(p({ parkingType: "유", parkingFeeType: "별도", parkingFee: 10, maintenanceFee: 6 }), "parkingFee");
    assert.equal(fee.state, "value");
    assert.ok(fee.text.includes("월"), fee.text);
    assert.equal(valueOfProperty(p({ parkingType: "유", parkingFeeType: "별도", maintenanceFee: 6 }), "parkingFee").state, "empty");
    const none = valueOfProperty(p({ parkingType: "무" }), "parkingFee");
    assert.equal(none.state, "noSlot");
    assert.equal(none.text, "주차가 불가해서 주차비가 없어요.");
  });
  it("채울 수 없는 칸이 비어 있으면 입력 방법을 안내하고, 채울 수 있는 칸은 예시와 함께 채우겠냐고 묻는다", () => {
    const items = [sch({ properties: [prop({ dealType: "월세" })] })];
    const ask = (t: string) => answerScheduleProperty(parseValueQuestion(t, NOW) as never, { items, customers, today: TODAY, now: NOW, myId: ME });
    const fillable = ask("내일 방문 일정 첫 번째 매물 관리비");
    assert.ok(fillable.text.includes("값이 들어 있지 않아요") && fillable.text.includes("채우시겠어요?") && fillable.text.includes("입력 예) 6만원"), fillable.text);
    assert.equal(fillable.fill?.field, "maintenance");
  });
  it("입력 방법을 물으면 방법과 예시를 답한다(저장된 값은 보지 않는다)", () => {
    const q = parseValueQuestion("관리비 어떻게 입력해?", NOW);
    assert.deepEqual(q, { type: "howTo", field: "maintenance" });
    assert.ok(answerHowTo("maintenance").text.includes("예) 6만원"));
    assert.equal((parseValueQuestion("주차비 입력 방법 알려줘", NOW) as { field?: string }).field, "parkingFee");
    assert.equal(routeAiText("관리비 어떻게 입력해", [], NOW).kind, "valueAsk");
    assert.equal(parseValueQuestion("엘리베이터 있는 매물 어떻게 찾아", NOW), null);
  });
});

describe("W4 다음에 할 말 안내", () => {
  const listed = [{ id: "l1", ownerUserId: ME, ...(prop({ maintenanceFee: 6, maintenanceIncludes: [], notes: "" }) as object) }] as never;
  it("값을 알려 준 끝에 바꾸는 말 예시를 붙인다", () => {
    const r = answerListedField({ type: "listedField", field: "maintenance", listedId: "l1" } as never, { items: listed, myId: ME });
    assert.match(r.text, /관리비는 6만원이에요/);
    assert.match(r.text, /\n바꾸려면 ".* 관리비 바꿔줘"라고 말씀해 주세요\.$/);
    // 그 말이 실제로 바꾸기 요청으로 읽힌다
    assert.equal(parseValueQuestion("관리비 바꿔줘", NOW)?.type, "pickTarget");
  });
  it("채운 뒤 같은 대상에서 비어 있는 다른 칸을 한 줄로 알린다", () => {
    const l = (listed as unknown as { [k: string]: unknown }[])[0] as never;
    const line = otherEmptyLine({ listed: l }, "관리비", "성내동 매물");
    assert.match(line, /^\n.*도 비어 있어요\. 이어서 채우려면 "성내동 매물 .* 바꿔줘"라고 말씀해 주세요\.$/);
    assert.ok(!line.includes("관리비·") && !/^\n관리비도/.test(line));
  });
  it("비어 있는 칸이 없으면 아무 말도 붙이지 않는다", () => {
    assert.equal(otherEmptyLine({}, "관리비", "x"), "");
  });
});
