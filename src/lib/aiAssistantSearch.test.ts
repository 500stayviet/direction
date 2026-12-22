import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Customer, ListedProperty } from "./types";
import {
  SEARCH_HIDDEN_NOTE,
  matchesCustomerWord,
  searchCustomers,
  searchProperties,
  searchReadText,
  searchSummary,
  searchSummaryAll,
  spokenPhone,
} from "./aiAssistantSearch";

const ME = "me";

function cust(p: Partial<Customer> & { id: string }): Customer {
  return { name: "김철수", phone: "010-1234-5678", dealType: "월세", deposit: 5000, monthlyRent: 85, ownerUserId: ME, ...p } as Customer;
}
function prop(p: Partial<ListedProperty> & { id: string }): ListedProperty {
  return {
    address: "서울 강동구 성내동 101-3",
    roomType: "원룸",
    dealType: "월세",
    deposit: 1000,
    monthlyRent: 50,
    ownerUserId: ME,
    ...p,
  } as ListedProperty;
}

describe("aiAssistantSearch 고객", () => {
  it("목록 화면과 같은 규칙으로 이름·번호·금액을 찾는다", () => {
    const c = cust({ id: "a" });
    assert.equal(matchesCustomerWord(c, "철수"), true);
    assert.equal(matchesCustomerWord(c, "010-1234"), true);
    assert.equal(matchesCustomerWord(c, "5678"), true);
    assert.equal(matchesCustomerWord(c, "영희"), false);
  });

  it("말한 단어가 모두 들어 있는 고객만 고르고 카드에 전화번호가 붙는다", () => {
    const r = searchCustomers({
      items: [cust({ id: "a" }), cust({ id: "b", name: "김영희", phone: "010-9999-0000" })],
      words: ["김", "철수"],
      myId: ME,
    });
    assert.deepEqual(r.entries.map((e) => e.id), ["a"]);
    assert.equal(r.entries[0]!.href, "/customers/a");
    assert.equal(r.entries[0]!.deal, "월세 · 보증금 5,000만 / 월세 85만");
    assert.equal(r.entries[0]!.phone, "010-1234-5678");
  });

  it("공유 중이거나 남의 고객은 내용·건수 없이 안내만 붙는다", () => {
    const r = searchCustomers({
      items: [
        cust({ id: "a" }),
        cust({ id: "s", workspaceShared: true }),
        cust({ id: "n", networkShared: true }),
        cust({ id: "o", ownerUserId: "other" }),
      ],
      words: ["철수"],
      myId: ME,
    });
    assert.deepEqual(r.entries.map((e) => e.id), ["a"]);
    assert.equal(r.hasHidden, true);
    assert.ok(searchSummary(r).endsWith(SEARCH_HIDDEN_NOTE));
    assert.ok(!/[2-9]명/.test(searchSummary(r)));
  });

  it("계약완료 고객은 빼고, 로그인 정보가 없으면 아무것도 보이지 않는다", () => {
    const items = [cust({ id: "a", contractCompleted: true }), cust({ id: "b" })];
    assert.deepEqual(searchCustomers({ items, words: ["철수"], myId: ME }).entries.map((e) => e.id), ["b"]);
    assert.equal(searchCustomers({ items, words: ["철수"], myId: null }).entries.length, 0);
  });

  it("5명까지만 보여 주고 나머지는 목록 화면으로 안내한다", () => {
    const items = Array.from({ length: 7 }, (_, i) => cust({ id: `c${i}` }));
    const r = searchCustomers({ items, words: ["철수"], myId: ME });
    assert.equal(r.entries.length, 5);
    assert.equal(r.total, 7);
    assert.ok(searchSummary(r).includes("7명 중 5명만"));
  });
});

describe("aiAssistantSearch 매물", () => {
  it("주소·유형 같은 글자로 찾고 카드에 주소와 거래 종류·금액이 나온다", () => {
    const r = searchProperties({
      items: [prop({ id: "p1" }), prop({ id: "p2", address: "서울 송파구 잠실동 12-4" })],
      words: ["성내동", "원룸"],
      myId: ME,
    });
    assert.deepEqual(r.entries.map((e) => e.id), ["p1"]);
    assert.equal(r.entries[0]!.href, "/properties/p1");
    assert.ok(r.entries[0]!.title.includes("성내동"));
    assert.equal(r.entries[0]!.deal, "월세 · 보증금 1,000만 / 월세 50만");
  });

  it("공유·남의 매물과 계약완료 매물은 보이지 않는다", () => {
    const r = searchProperties({
      items: [
        prop({ id: "a" }),
        prop({ id: "s", workspaceShared: true }),
        prop({ id: "o", ownerUserId: "other" }),
        prop({ id: "d", contractCompleted: true }),
      ],
      words: ["성내동"],
      myId: ME,
    });
    assert.deepEqual(r.entries.map((e) => e.id), ["a"]);
    assert.equal(r.hasHidden, true);
  });
});

describe("aiAssistantSearch 소리", () => {
  it("전화번호는 한 자리씩 읽는다", () => {
    assert.equal(spokenPhone("010-1234-5678"), "공일공, 일이삼사, 오육칠팔");
    assert.equal(spokenPhone("01099990000"), "공일공, 구구구구, 공공공공");
    assert.equal(spokenPhone(""), "");
  });

  it("읽어 달라고 할 때만 이름·금액·전화번호·주소를 읽고, 기본 요약에는 없다", () => {
    const c = searchCustomers({ items: [cust({ id: "a" })], words: ["철수"], myId: ME });
    assert.ok(!/010|전화번호|철수/.test(searchSummary(c)));
    const text = searchReadText([c]);
    assert.ok(text.includes("김철수, 월세, 보증금 5,000만, 월세 85만, 전화번호 공일공, 일이삼사, 오육칠팔"));
    const p = searchProperties({ items: [prop({ id: "p1" })], words: ["성내동"], myId: ME });
    assert.ok(searchReadText([p]).includes("성내동"));
  });
});

describe("aiAssistantSearch 요약", () => {
  it("없으면 없다고 말하고, 함께 찾을 때 공유 안내는 한 번만 붙인다", () => {
    const none = searchCustomers({ items: [], words: ["철수"], myId: ME });
    assert.equal(searchSummary(none), "찾는 고객이 없어요.");
    const hiddenC = searchCustomers({ items: [cust({ id: "s", workspaceShared: true })], words: ["철수"], myId: ME });
    const hiddenP = searchProperties({ items: [prop({ id: "s", workspaceShared: true })], words: ["성내동"], myId: ME });
    const text = searchSummaryAll([hiddenC, hiddenP]);
    assert.equal(text.split(SEARCH_HIDDEN_NOTE).length - 1, 1);
  });
});
