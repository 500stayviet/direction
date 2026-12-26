import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { customerOptionsAnswer, customerTalkName } from "./customerTalkAnswers.ts";
import { customerTalkDraft } from "./customerTalkCards.ts";
import { buildIntakeFromSteps, parseIntakeStep, parseIntakeStepChain } from "./intakeSteps.ts";

describe("신규 고객 대화 — 희망 옵션 두 질문", () => {
  it("`옵션 필요`류는 고르기 질문을 연다", () => {
    for (const t of ["옵션 필요", "필요.", "네 필요해요", "희망 옵션 필요합니다", "옵션이 있어야 돼요"]) {
      assert.deepEqual(customerOptionsAnswer(t), { type: "need" }, t);
    }
  });
  it("무관·부정·알 수 없는 말은 기존 규칙에 맡긴다", () => {
    for (const t of ["옵션 무관", "무관", "불필요", "필요 없어요", "옵션 없음", "상관없어요", "음"]) {
      assert.equal(customerOptionsAnswer(t), null, t);
    }
    assert.equal(parseIntakeStep("옵션 무관", "options", "customer").partial.optionsNone, true);
  });
  it("옵션 이름은 이미 고른 것에 더하고, 빼 달라면 뺀다", () => {
    assert.deepEqual(customerOptionsAnswer("에어컨 세탁기"), { type: "items", options: ["에어컨", "세탁기"] });
    assert.deepEqual(customerOptionsAnswer("냉장고도", ["세탁기"]), { type: "items", options: ["냉장고", "세탁기"] });
    assert.deepEqual(customerOptionsAnswer("에어컨 빼 줘", ["에어컨", "세탁기"]), { type: "items", options: ["세탁기"] });
    assert.deepEqual(customerOptionsAnswer("에어컨 말고 냉장고", ["에어컨"]), { type: "items", options: ["냉장고"] });
    assert.deepEqual(customerOptionsAnswer("세탁기 필요 없어요", ["세탁기"]), { type: "items", options: [] });
  });
});

describe("신규 고객 대화 — 고객명 또는 명칭", () => {
  it("숫자·띄어쓰기가 있는 명칭을 통째로 받는다", () => {
    for (const [said, name] of [
      ["포레온 30평대 전세 고객", "포레온 30평대 전세 고객"],
      ["명칭은 포레온 30평대 전세 고객", "포레온 30평대 전세 고객"],
      ["홍길동", "홍길동"],
      ["홍길동입니다.", "홍길동"],
      ["고객명 홍길동 010-1234", "홍길동"],
      ["홍길동 전화번호는 010 1234 5678", "홍길동"],
      ["래미안퍼스티지", "래미안퍼스티지"],
    ]) assert.equal(customerTalkName(said), name, said);
  });
  it("번호만·한 글자·무관은 이름으로 받지 않는다", () => {
    for (const t of ["010 1234 5678", "전화번호는 010 1234 5678", "홍", "무관.", "없음", "30"]) {
      assert.equal(customerTalkName(t), undefined, t);
    }
  });

  const steps = {
    dealType: { dealType: "매매" as const },
    roomType: { roomType: "아파트" as const },
    roomBath: { roomCount: 3, bathroomCount: 2 },
    usableArea: { usableArea: 25 },
  };
  const opts = { skipNameForPhone: true, splitConditions: true, fullAlias: true };

  it("명칭 속 평형·거래종류가 앞서 말한 값을 바꾸지 않고 초안까지 그대로 간다", () => {
    const chain = parseIntakeStepChain("포레온 30평대 전세 고객", 0, "customer", steps, new Date(), opts);
    assert.deepEqual(chain.commits.map((c) => c.key), ["name"]);
    const all = { ...steps, name: chain.commits[0].partial };
    const intake = buildIntakeFromSteps(all, "customer", { splitConditions: true });
    assert.equal(intake.name, "포레온 30평대 전세 고객");
    assert.equal(intake.dealType, "매매");
    assert.equal(intake.usableArea, 25);
    const draft = customerTalkDraft(all);
    assert.equal(draft.name, "포레온 30평대 전세 고객");
    assert.equal(draft.dealType, "매매");
  });
  it("명칭과 번호를 한 번에 말하면 두 칸으로 나누고, 이름 없이 번호만 말할 수도 있다", () => {
    const both = parseIntakeStepChain("포레온 30평대 전세 고객 010 1234 5678", 0, "customer", steps, new Date(), opts);
    assert.deepEqual(both.commits.map((c) => c.display), ["포레온 30평대 전세 고객", "010-1234-5678"]);
    const only = parseIntakeStepChain("010 1234 5678", 0, "customer", steps, new Date(), opts);
    assert.deepEqual(only.commits.map((c) => c.key), ["phone"]);
  });
});
