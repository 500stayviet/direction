import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ensureRegistrationStepHistory,
  promoteIntakeModalHistory,
  pushIntakeModalHistory, isAnyModalOpen } from "./registrationHistory";

function historyFixture() {
  const base = { __NA: true, tree: ["registration"] };
  const stack: unknown[] = [base];
  let index = 0;
  return {
    base,
    get state() { return stack[index]; },
    get index() { return index; },
    pushState(state: unknown) { stack.splice(++index, stack.length, state); },
    replaceState(state: unknown) { stack[index] = state; },
    back() { index--; },
  };
}

test("메시지 반복 반영은 모달 기록을 확인 화면으로 넘기고 한 번의 뒤로가기로 선택으로 복귀", () => {
  const history = historyFixture();
  for (let i = 0; i < 3; i++) {
    pushIntakeModalHistory(history);
    assert.equal(history.index, 1);
    assert.equal(promoteIntakeModalHistory(history), true);
    ensureRegistrationStepHistory(history);
    assert.deepEqual(history.state, { ...history.base, regStepper: true });
    assert.equal(history.index, 1);
    history.back();
    assert.deepEqual(history.state, history.base);
  }
});

test("사진→메시지→사진 반영 및 취소 후 재입력에서 기록 중복·모달 표식 잔존 없음", () => {
  const history = historyFixture();
  for (const source of ["photo", "message", "photo"]) {
    if (source === "message") pushIntakeModalHistory(history);
    assert.equal(promoteIntakeModalHistory(history), source === "message");
    ensureRegistrationStepHistory(history);
    ensureRegistrationStepHistory(history);
    assert.equal(history.index, 1);
    assert.deepEqual(history.state, { ...history.base, regStepper: true });
    history.back();
  }
  assert.deepEqual(history.state, history.base);
});

test("미반영 메시지 모달 닫기 뒤 재입력도 새 기록을 사용한다", () => {
  const history = historyFixture();
  pushIntakeModalHistory(history);
  history.back();
  pushIntakeModalHistory(history);
  assert.equal(promoteIntakeModalHistory(history), true);
  ensureRegistrationStepHistory(history);
  assert.equal(history.index, 1);
  history.back();
  assert.deepEqual(history.state, history.base);
});

test("메시지와 사진 OCR 문자 재입력은 폐기된 고객의 전화·메모를 가져오지 않는다", async () => {
  const { createCustomerFormDraft } = await import("./customerFormDraft");
  const { resolveIntakeWithAi } = await import("./intakeAiClient");
  const { normalizeOcrIntakeText } = await import("./intakeOcrNormalize");
  const { applyCustomerRegistrationIntake } = await import("./registrationIntake");
  const first = await resolveIntakeWithAi({
    kind: "customer", source: "message", raw: "010-5555-0001 원룸 월세 1000/50 강동구 성내동 메모: 첫 고객",
    explicitCountsOnly: true,
  });
  assert.equal(first.recognized, true);
  const firstDraft = applyCustomerRegistrationIntake(createCustomerFormDraft(), first.parsed);
  assert.equal(firstDraft.phone.replace(/\D/g, ""), "01055550001");
  for (const source of ["message", "photo"] as const) {
    const raw = "010-7777-0002 원룸 월세 2000/60 강동구 길동";
    const second = await resolveIntakeWithAi({
      kind: "customer", source, raw: source === "photo" ? normalizeOcrIntakeText(raw) : raw,
      explicitCountsOnly: true, ocrConfidence: 95,
    });
    assert.equal(second.recognized, true);
    const secondDraft = applyCustomerRegistrationIntake(createCustomerFormDraft(), second.parsed);
    assert.equal(secondDraft.phone.replace(/\D/g, ""), "01077770002");
    assert.equal(secondDraft.deposit, 2000);
    assert.ok(!secondDraft.notes.includes("첫 고객"));
  }
});

test("닫힌 채 inert 로 남은 대화창은 열린 팝업으로 세지 않는다", () => {
  const asked: string[] = [];
  const had = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { querySelector: (q: string) => { asked.push(q); return null; } } });
  try {
    assert.equal(isAnyModalOpen(), false);
    assert.deepEqual(asked, ['[role="dialog"]:not([inert])']);
  } finally {
    if (had) Object.defineProperty(globalThis, "document", had);
    else delete (globalThis as { document?: unknown }).document;
  }
});
