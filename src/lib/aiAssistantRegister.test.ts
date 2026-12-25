import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeAiText } from "./aiAssistantRouter";
import {
  answerCustField,
  custRegAskText,
  custRegBuild,
  custRegMissing,
  custRegNextKey,
  custRegSummary,
  newCustReg,
  parseMoneyRange,
  readCustSentence,
  wantsCustomerRegister,
  type CustRegState,
} from "./aiAssistantRegister";

const read = (t: string) => readCustSentence(newCustReg(), t);

/** 묻는 대로 답해서 끝까지 간다(최대 30번) */
function drive(start: CustRegState, answers: Record<string, string>): CustRegState {
  let s = start;
  for (let i = 0; i < 30; i++) {
    const key = custRegNextKey(s);
    if (!key) return s;
    if (key === "name") {
      s = { ...s, nameAsked: true };
      continue;
    }
    const a = answers[key];
    assert.ok(a, `답이 없는 칸: ${key}`);
    const r = answerCustField(s, key, a);
    assert.ok(r && !("error" in r), `못 읽음: ${key} ← ${a}`);
    s = { ...s, draft: r as CustRegState["draft"] };
  }
  throw new Error("끝나지 않음");
}

describe("10단계 신규 고객 등록: 말 읽기", () => {
  it("한 문장에서 여러 칸을 읽는다", () => {
    const r = read("김철수 고객 등록해줘 010-1234-5678 원룸 월세 보증금 1000에 월세 50 성내동 대출 필요 주차 무관 엘리베이터 필요 입주 1월 5일");
    const d = r.state.draft;
    assert.equal(d.name, "김철수");
    assert.equal(d.roomType, "원룸");
    assert.equal(d.dealType, "월세");
    assert.equal(d.deposit, 1000);
    assert.equal(d.monthlyRent, 50);
    assert.equal(d.loanNeeded, "유");
    assert.equal(d.parkingType, "무");
    assert.equal(d.elevatorNeeded, "유");
    assert.deepEqual(r.state.draft.preferredDongs.length, 1);
    assert.ok(d.moveInFrom);
  });
  it("빠진 필수 칸은 등록폼 순서대로 한 칸씩 묻는다(평형부터)", () => {
    const s = read("김철수 고객 010-1234-5678 원룸 월세 보증금 1000에 월세 50 성내동 대출 필요 주차 무관 엘리베이터 필요 입주 1월 5일").state;
    assert.equal(custRegNextKey(s), "usableArea");
  });
  it("범위 금액은 보증금 범위로 읽는다", () => {
    const d = read("박영희 손님 010-2222-3333 아파트 전세 2억~3억").state.draft;
    assert.equal(d.deposit, 20000);
    assert.equal(d.depositTo, 30000);
    assert.equal(d.depositSingle, false);
  });
  it("이름 자리에 유형·거래 말이 들어가지 않는다", () => {
    assert.equal(read("원룸 월세 고객 추가해줘").state.draft.name, "");
  });
  it("읽지 못한 값은 비워 두고 덮어쓰지 않는다", () => {
    const first = read("010-1234-5678 원룸").state;
    const again = readCustSentence(first, "010-9999-8888 아파트").state.draft;
    assert.equal(again.phone.replace(/\D/g, ""), "01012345678");
    assert.equal(again.roomType, "원룸");
  });
});

describe("10단계 신규 고객 등록: 끝까지 가서 만들기", () => {
  it("원룸 월세 고객", () => {
    let s = read("김철수 고객 010-1234-5678 원룸 월세 보증금 1000에 월세 50 성내동 대출 필요 주차 무관 엘리베이터 필요 입주 1월 5일").state;
    s = drive(s, { usableArea: "8평", insurance: "필요해요" });
    const c = custRegBuild(s);
    assert.ok(c);
    assert.equal(c.name, "김철수");
    assert.equal(c.roomType, "원룸");
    assert.equal(c.dealType, "월세");
    assert.equal(c.deposit, 1000);
    assert.equal(c.monthlyRent, 50);
    assert.equal(c.usableArea, 8);
    assert.equal(c.loanNeeded, "유");
    assert.match(custRegSummary(s), /김철수/);
  });
  it("토지 매매 고객은 대출·보증보험·엘리베이터·주차를 묻지 않는다", () => {
    let s = read("이영수 고객 010-1111-2222 토지 매매 5억").state;
    assert.deepEqual(custRegMissing(s), ["preferredLocation"]);
    s = drive(s, { preferredLocation: "성내동" });
    const c = custRegBuild(s);
    assert.ok(c);
    assert.equal(c.roomType, "토지");
    assert.equal(c.deposit, 50000);
    assert.equal(c.loanNeeded, "무");
  });
  it("필수가 남아 있으면 만들지 않는다", () => {
    assert.equal(custRegBuild(read("김철수 고객 원룸").state), null);
  });
  it("월세에서 보증금 없음을 말하면 무보증으로 받는다", () => {
    let s = read("김철수 고객 010-1234-5678 원룸 월세").state;
    const r = answerCustField(s, "deposit", "보증금 없음");
    assert.ok(r && !("error" in r));
    s = { ...s, draft: r as CustRegState["draft"] };
    assert.ok(!custRegMissing(s).includes("deposit"));
  });
  it("엉뚱한 대답은 읽지 않는다", () => {
    const s = read("김철수 고객 010-1234-5678").state;
    assert.equal(answerCustField(s, "roomType", "글쎄요"), null);
    assert.equal(answerCustField(s, "phone", "010"), null);
  });
  it("묻는 말에는 알맞은 예시가 있다", () => {
    const s = read("김철수 고객 010-1234-5678").state;
    assert.match(custRegAskText(s, "roomType"), /아파트/);
  });
});

describe("10단계 신규 고객 등록: 덧붙이는 칸", () => {
  it("메모와 희망 옵션을 읽고 요약에 보인다", () => {
    const s = read("김철수 고객 010-1234-5678 원룸 월세 옵션 에어컨 냉장고 필요 메모 오전에만 연락");
    assert.deepEqual(s.state.draft.preferredOptions, ["에어컨", "냉장고"]);
    assert.equal(s.state.draft.notes, "오전에만 연락");
  });
  it("토지 고객은 옵션을 받지 않는다", () => {
    assert.deepEqual(read("이영수 고객 010-1111-2222 토지 매매 5억 옵션 에어컨 필요").state.draft.preferredOptions, []);
  });
});

describe("10단계 신규 고객 등록: 시작 말", () => {
  it("이름·번호·조건이 있어야 말로 시작한다", () => {
    assert.equal(wantsCustomerRegister("김철수 고객 등록해줘 010-1234-5678"), true);
    assert.equal(wantsCustomerRegister("원룸 월세 고객 추가해줘"), true);
    assert.equal(wantsCustomerRegister("고객 등록해줘"), false);
    assert.equal(wantsCustomerRegister("신규 고객 등록"), false);
    assert.equal(wantsCustomerRegister("고객 등록 화면 열어줘"), false);
  });
  it("라우터: 값이 실리면 registerCustomer, 빈 말은 화면 이동", () => {
    assert.equal(routeAiText("김철수 고객 등록해줘 010-1234-5678").kind, "registerCustomer");
    assert.equal(routeAiText("고객 등록해줘").kind, "navigate");
  });
  it("금액 범위 읽기", () => {
    assert.deepEqual(parseMoneyRange("2억~3억"), { from: 20000, to: 30000 });
    assert.deepEqual(parseMoneyRange("50"), { from: 50 });
    assert.equal(parseMoneyRange("글쎄"), null);
  });
});

describe("W1 측정에서 찾은 문제(2026-12-25): 고객", () => {
  it("띄어쓴 금액을 반만 읽지 않는다", () => {
    assert.equal(readCustSentence(newCustReg(), "성내동 원룸 전세 1억 2000만원 고객 등록해줘").state.draft.deposit, 12000);
    assert.equal(readCustSentence(newCustReg(), "성내동 원룸 월세 보증금 1억 2000만원 월세 150만원").state.draft.deposit, 12000);
  });
  it("고객명 또는 명칭은 조건 칸 다음, 전화번호 앞에서 묻는다", () => {
    let s = readCustSentence(newCustReg(), "성내동 원룸 월세 보증금 1000 월세 50 8평 고객 등록해줘").state;
    const order: string[] = [];
    for (let i = 0; i < 20; i++) {
      const key = custRegNextKey(s);
      if (!key) break;
      order.push(key);
      const ans: Record<string, string> = { moveIn: "12월 25일", loan: "무관해요", insurance: "무관해요", parking: "무관해요", elevator: "무관해요", name: "성내동 손님", phone: "010-1234-5678" };
      const r = answerCustField(s, key, ans[key] ?? "");
      assert.ok(r && !("error" in r), `못 받은 칸: ${key}`);
      s = { ...s, draft: r as typeof s.draft, nameAsked: s.nameAsked || key === "name" };
    }
    assert.deepEqual(order.slice(-2), ["name", "phone"]);
    assert.ok(!order.slice(0, -2).includes("name"));
    assert.match(custRegAskText(newCustReg(), "name"), /고객명 또는 명칭/);
  });
  it("첫 문장의 이름을 읽고, '고객 등록해줘'의 등록해줘는 이름으로 읽지 않는다", () => {
    const a = readCustSentence(newCustReg(), "김철수 010-1111-2222 성내동 원룸 월세 고객 등록해줘");
    assert.equal(a.state.draft.name, "김철수");
    assert.ok(a.filled.includes("고객명 또는 명칭"));
    assert.equal(readCustSentence(newCustReg(), "성내동 원룸 월세 고객 등록해줘").state.draft.name, "");
  });
});
