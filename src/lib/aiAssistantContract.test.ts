import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contractLabels, findContractTargets, parseContractRequest } from "./aiAssistantContract";
import type { Customer, ListedProperty } from "./types";

const ME = "me";
const cust = (p: Partial<Customer> & { id: string; name: string }) => ({ phone: "", createdBy: ME, ...p }) as unknown as Customer;
const prop = (p: Partial<ListedProperty> & { id: string; address: string }) => ({ createdBy: ME, ...p }) as unknown as ListedProperty;

describe("고객·매물 계약완료 말 읽기", () => {
  it("대상 종류와 찾을 말을 나눈다(이름 속 글자는 지우지 않는다)", () => {
    assert.deepEqual(parseContractRequest("김철수 고객 계약완료 처리해줘"), { target: "customer", words: ["김철수"] });
    assert.deepEqual(parseContractRequest("이민수 계약완료"), { target: "both", words: ["이민수"] });
    assert.deepEqual(parseContractRequest("성내동 매물 계약완료로 바꿔줘"), { target: "property", words: ["성내동"] });
    assert.deepEqual(parseContractRequest("가은 고객 계약완료해줘"), { target: "customer", words: ["가은"] });
    assert.deepEqual(parseContractRequest("101동 301호 매물 계약완료"), { target: "property", words: ["101동", "301호"] });
    assert.deepEqual(parseContractRequest("계약완료 처리해줘").words, []);
  });
});

describe("고객·매물 계약완료 대상 찾기", () => {
  const customers = [
    cust({ id: "c1", name: "김철수" }),
    cust({ id: "c2", name: "김철수" }),
    cust({ id: "c3", name: "이민수" }),
    cust({ id: "c4", name: "박영희", contractCompleted: true }),
    cust({ id: "c5", name: "최팀원", createdBy: "other" }),
  ];
  const properties = [prop({ id: "p1", address: "서울 강동구 성내동 123-4" }), prop({ id: "p2", address: "서울 강동구 천호동 5", contractCompleted: true })];
  const find = (text: string, restore = false) => {
    const req = parseContractRequest(text);
    return findContractTargets({ customers, properties, target: req.target, words: req.words, myId: ME, restore });
  };

  it("같은 이름이 여럿이면 모두 돌려주고 번호 글을 만든다", () => {
    const r = find("김철수 계약완료");
    assert.deepEqual(r.entries.map((e) => e.id), ["c1", "c2"]);
    assert.deepEqual(contractLabels(r.entries), ["1번 김철수 고객", "2번 김철수 고객"]);
  });

  it("조사가 붙어도 이름으로 찾고, 고객·매물을 가려서 찾는다", () => {
    assert.deepEqual(find("이민수를 계약완료로 만들어줘").entries.map((e) => e.id), ["c3"]);
    assert.deepEqual(find("성내동 매물 계약완료").entries.map((e) => e.id), ["p1"]);
    assert.deepEqual(find("성내동 고객 계약완료").entries.map((e) => e.id), []);
  });

  it("이미 계약완료이거나 팀원 것이면 바꿀 수 없다고 알린다", () => {
    const done = find("박영희 계약완료");
    assert.deepEqual([done.entries.length, done.alreadyDone], [0, true]);
    const team = find("최팀원 계약완료");
    assert.deepEqual([team.entries.length, team.blocked], [0, true]);
    assert.equal(find("없는사람 계약완료").blocked, false);
  });

  it("복구는 계약완료한 본인 항목만 찾고, 복구 화면 주소를 준다", () => {
    const r = find("박영희 복구해줘", true);
    assert.deepEqual(r.entries.map((e) => [e.id, e.restoreHref]), [["c4", "/customers/c4?restore=1"]]);
    assert.deepEqual(find("천호동 매물 복구", true).entries.map((e) => e.restoreHref), ["/properties/p2?restore=1"]);
    assert.deepEqual(find("김철수 복구", true).entries, []);
  });
});
