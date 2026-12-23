import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseManwon, parseSpokenDeal } from "./agendaDealSpeech";

describe("말로 한 금액 읽기(만원 단위)", () => {
  it("숫자와 한글 금액을 읽는다", () => {
    const cases: [string, number][] = [
      ["5천만", 5000],
      ["1억 2천", 12000],
      ["팔십오만", 85],
      ["1,000만", 1000],
      ["85", 85],
      ["오천만원", 5000],
      ["1.5억", 15000],
      ["일억", 10000],
      ["10000", 10000],
    ];
    for (const [text, value] of cases) assert.equal(parseManwon(text), value, text);
  });

  it("금액이 아닌 말은 읽지 않는다", () => {
    assert.equal(parseManwon("김철수"), undefined);
    assert.equal(parseManwon(""), undefined);
  });
});

describe("말로 한 거래 종류·금액 읽기", () => {
  it("월세: 보증금과 월세를 이름표로 구분한다", () => {
    const r = parseSpokenDeal("월세 보증금 5천만 월세 85만");
    assert.deepEqual([r.dealType, r.deposit, r.monthlyRent], ["월세", 5000, 85]);
  });

  it("월세: 이름표가 없으면 앞이 보증금, 뒤가 월세", () => {
    const r = parseSpokenDeal("월세 5천에 85");
    assert.deepEqual([r.dealType, r.deposit, r.monthlyRent], ["월세", 5000, 85]);
    const slash = parseSpokenDeal("월세 1000/50");
    assert.deepEqual([slash.deposit, slash.monthlyRent], [1000, 50]);
  });

  it("전세·매매는 금액 하나", () => {
    const j = parseSpokenDeal("전세 1억");
    assert.deepEqual([j.dealType, j.deposit, j.monthlyRent], ["전세", 10000, undefined]);
    const m = parseSpokenDeal("매매 12억");
    assert.deepEqual([m.dealType, m.deposit], ["매매", 120000]);
  });

  it("거래 종류만 말하면 금액은 비어 있다", () => {
    const r = parseSpokenDeal("월세");
    assert.deepEqual([r.dealType, r.deposit, r.monthlyRent], ["월세", undefined, undefined]);
  });

  it("이미 받은 보증금이 있으면 월세 하나만 말해도 월세로 읽는다", () => {
    const r = parseSpokenDeal("85만", "월세", { deposit: 5000 });
    assert.deepEqual([r.deposit, r.monthlyRent], [undefined, 85]);
  });

  it("거래 종류를 모르면 읽지 않고 원문을 남긴다", () => {
    const r = parseSpokenDeal("김철수 고객");
    assert.equal(r.dealType, undefined);
    assert.equal(r.rest, "김철수 고객");
  });

  it("나머지 글에는 거래·금액 말을 뺀다", () => {
    assert.equal(parseSpokenDeal("김철수 전세 2억 5천").rest, "김철수");
  });
});
