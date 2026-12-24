import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeProperty, findListedByText, propertyConditionsOf } from "./aiAssistantPropertyPick";
import { floorFromHo, floorLabel, floorOfProperty, parseFloorWord } from "./propertyFloor";
import { answerListedField, parseValueQuestion } from "./aiAssistantValues";

const mk = (id: string, address: string, roomNo: string, dealType: string, deposit: number, monthlyRent: number | undefined, roomType: string, ho?: string, extra: object = {}) =>
  ({ id, address, roomNo, dealType, deposit, monthlyRent, roomType, ownerUserId: "me", workspaceShared: false, networkShared: false, unitAddress: ho ? { ho, floorKind: "above", dongMode: "single", dong: "", buildingName: "", buildingNameNone: true } : undefined, ...extra }) as never;

const items = [
  mk("1", "서울 강동구 성내동 123-4", "502호", "월세", 1000, 50, "원룸", "502"),
  mk("2", "서울 강동구 성내동 123-4", "301호", "월세", 1000, 50, "원룸", "301"),
  mk("3", "서울 강동구 성내동 88-1", "1204호", "전세", 20000, undefined, "투룸", "1204"),
  mk("4", "서울 강동구 천호동 10", "", "월세", 500, 40, "원룸"),
  mk("5", "서울 강동구 성내동 5", "101호", "월세", 1000, 50, "원룸", "101", { workspaceShared: true }),
  mk("6", "서울 강동구 성내동 7", "202호", "월세", 1000, 50, "원룸", "202", { contractCompleted: true }),
];
const ids = (t: string) => findListedByText(t, items, "me").map((p) => (p as { id: string }).id);

describe("층 계산(저장하지 않음)", () => {
  it("3자리는 앞 한 자리, 4자리는 앞 두 자리, 1~2자리는 모름, 지하는 지하 층", () => {
    assert.equal(floorLabel(floorFromHo("502")), "5층");
    assert.equal(floorLabel(floorFromHo("1204")), "12층");
    assert.equal(floorFromHo("7"), null);
    assert.equal(floorFromHo("12"), null);
    assert.equal(floorLabel(floorFromHo("B101")), "지하 1층");
    assert.equal(floorLabel(floorFromHo("지하 101호")), "지하 1층");
    assert.equal(floorOfProperty({ roomType: "건물", roomNo: "502호" }), null);
    assert.equal(floorLabel(floorOfProperty({ roomNo: "101동 502호" })), "5층");
  });
  it("말에서 층 조건을 읽는다", () => {
    assert.deepEqual(parseFloorWord("성내동 5층"), { basement: false, n: 5 });
    assert.deepEqual(parseFloorWord("지하 1층"), { basement: true, n: 1 });
    assert.equal(parseFloorWord("성내동 원룸"), null);
  });
});

describe("매물 찾기(동·전월매·금액·유형·층)", () => {
  it("조건을 모두 만족하는 내 매물만(공유·계약완료 제외)", () => {
    assert.deepEqual(ids("성내동 원룸 월세 50"), ["1", "2"]);
    assert.deepEqual(ids("성내동 원룸 월세 50 5층"), ["1"]);
    assert.deepEqual(ids("성내동 월세 50 3층"), ["2"]);
    assert.deepEqual(ids("성내동 전세 2억 투룸 12층"), ["3"]);
    assert.deepEqual(ids("천호동 월세 50"), []);
    assert.deepEqual(ids("안녕하세요"), []);
  });
  it("버튼 글자를 다시 말해도 같은 매물이 나오고 층이 붙는다", () => {
    for (const p of items.slice(0, 4)) assert.deepEqual(ids(describeProperty(p as never)), [(p as unknown as { id: string }).id]);
    assert.match(describeProperty(items[0] as never), /502호\(5층\)/);
    assert.deepEqual(propertyConditionsOf("성내동 원룸 월세 50 5층").floor, { basement: false, n: 5 });
  });
});

describe("대상을 말하지 않은 값 요청", () => {
  it("바꾸기는 대상 없이도, 묻기는 대상 정보가 있을 때만 받는다", () => {
    const a = parseValueQuestion("관리비 8만원으로 바꿔줘");
    assert.equal(a?.type, "pickTarget");
    const b = parseValueQuestion("성내동 원룸 월세 50 5층 관리비 8만원으로 바꿔줘");
    assert.equal(b?.type === "pickTarget" && b.hint, "성내동 원룸 월세 50 5층");
    assert.equal(parseValueQuestion("집주인 전화번호 알려줘"), null);
    assert.equal(parseValueQuestion("강남 아파트 시세 알려줘"), null);
  });
  it("정해진 매물의 칸을 읽거나 바꾼다. 남의 매물은 막는다", () => {
    const r = answerListedField({ type: "listedField", field: "maintenance", listedId: "1" }, { items: items as never, myId: "me" });
    assert.ok(r.fill && r.text.includes("성내동"));
    const c = answerListedField({ type: "listedField", field: "maintenance", listedId: "1", change: { value: "8만원" } }, { items: items as never, myId: "me" });
    assert.ok(c.fill?.listedId === "1");
    const e = answerListedField({ type: "listedField", field: "maintenance", listedId: "1", change: { value: "8만원" } }, { items: [{ ...items[0], maintenanceFee: undefined }] as never, myId: "me" });
    assert.ok(e.fill && !e.fill.change && e.inline === "8만원", JSON.stringify(e));
    const x = answerListedField({ type: "listedField", field: "maintenance", listedId: "5" }, { items: items as never, myId: "me" });
    assert.match(x.text, /내 매물만/);
  });
});
