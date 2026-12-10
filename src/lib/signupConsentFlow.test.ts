import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  EMPTY_SIGNUP_CONSENT,
  __resetSignupConsentFlowForTest,
  allSignupConsent,
  canProceedSignupConsent,
  issueSignupHandoff,
  consumeSignupHandoff,
  hasPendingSignupHandoff,
  stashSignupConsentForTerms,
  takeSignupConsentRoundTrip,
  trackSignupFlowPath,
} from "./signupConsentFlow";

const ok = { terms: true, privacy: true, contactIntent: false };

beforeEach(() => __resetSignupConsentFlowForTest());

test("기본 OFF, 필수 두 항목만 충족해도 진행 가능, 선택 거부로 제한 없음", () => {
  assert.equal(canProceedSignupConsent(EMPTY_SIGNUP_CONSENT), false);
  assert.equal(canProceedSignupConsent({ ...EMPTY_SIGNUP_CONSENT, terms: true }), false);
  assert.equal(canProceedSignupConsent({ ...EMPTY_SIGNUP_CONSENT, privacy: true }), false);
  assert.equal(canProceedSignupConsent(ok), true);
  assert.equal(allSignupConsent(ok), false);
  assert.equal(allSignupConsent({ ...ok, contactIntent: true }), true);
});

test("필수 미충족이면 인계가 발급되지 않는다", () => {
  assert.equal(issueSignupHandoff({ ...EMPTY_SIGNUP_CONSENT, terms: true }), false);
  assert.equal(hasPendingSignupHandoff(), false);
});

test("인계는 입력 경로에서 유지되고(재실행 안전) 떠나면 무효", () => {
  trackSignupFlowPath("/signup");
  assert.equal(issueSignupHandoff(ok), true);
  trackSignupFlowPath("/signup/input");
  trackSignupFlowPath("/signup/input"); // Strict Mode 동일 경로 재실행
  assert.deepEqual(consumeSignupHandoff("m1"), ok);
  assert.deepEqual(consumeSignupHandoff("m1"), ok);
  trackSignupFlowPath("/signup"); // 입력에서 뒤로
  assert.equal(consumeSignupHandoff("m1"), null);
  assert.equal(hasPendingSignupHandoff(), false);
  assert.equal(takeSignupConsentRoundTrip(), null);
});

test("1단계 공개 동의(contactIntent)만 인계되고 공개 동의 필드가 따로 없다(번호 유효성은 제출 시 판단)", () => {
  assert.equal(issueSignupHandoff({ ...ok, contactIntent: true }), true);
  const h = consumeSignupHandoff("m1");
  assert.ok(h && !("publicContactConsent" in h));
});

test("약관 왕복에서만 동의가 복원되고 1회 소비된다", () => {
  trackSignupFlowPath("/signup");
  stashSignupConsentForTerms({ ...ok, contactIntent: true });
  trackSignupFlowPath("/terms");
  trackSignupFlowPath("/signup");
  assert.deepEqual(takeSignupConsentRoundTrip(), { ...ok, contactIntent: true });
  assert.equal(takeSignupConsentRoundTrip(), null);
});

test("약관에서 다른 경로로 나가면 복원되지 않는다", () => {
  trackSignupFlowPath("/signup");
  stashSignupConsentForTerms(ok);
  trackSignupFlowPath("/terms");
  trackSignupFlowPath("/login");
  trackSignupFlowPath("/signup");
  assert.equal(takeSignupConsentRoundTrip(), null);
});

test("약관 직접 진입 후 가입으로 와도 복원되지 않는다", () => {
  trackSignupFlowPath("/");
  stashSignupConsentForTerms(ok); // 이전에 남았다고 가정
  trackSignupFlowPath("/terms");
  trackSignupFlowPath("/signup");
  assert.equal(takeSignupConsentRoundTrip(), null);
});

test("다른 경로 이동은 인계와 임시 보관을 모두 폐기", () => {
  trackSignupFlowPath("/signup");
  issueSignupHandoff(ok);
  trackSignupFlowPath("/signup/input");
  trackSignupFlowPath("/customers");
  assert.equal(consumeSignupHandoff("m1"), null);
  assert.equal(hasPendingSignupHandoff(), false);
});

test("무효 인계(필수 미충족) 발급은 기존 유효 인계를 바꾸지 않는다", () => {
  trackSignupFlowPath("/signup");
  assert.equal(issueSignupHandoff(ok), true);
  assert.equal(issueSignupHandoff({ ...EMPTY_SIGNUP_CONSENT, terms: true }), false);
  assert.equal(hasPendingSignupHandoff(), true);
});

test("인계는 1회만 소비된다: 같은 마운트는 멱등, 다른 마운트·재소비는 null", () => {
  trackSignupFlowPath("/signup");
  issueSignupHandoff(ok);
  trackSignupFlowPath("/signup/input");
  for (let i = 0; i < 3; i++) assert.deepEqual(consumeSignupHandoff("m1"), ok);
  assert.equal(consumeSignupHandoff("m2"), null);
  assert.equal(hasPendingSignupHandoff(), false);
});

test("문서 초기화(reset)는 인계와 임시 보관을 모두 폐기", () => {
  trackSignupFlowPath("/signup");
  issueSignupHandoff(ok);
  stashSignupConsentForTerms(ok);
  __resetSignupConsentFlowForTest();
  assert.equal(consumeSignupHandoff("m1"), null);
  assert.equal(takeSignupConsentRoundTrip(), null);
});
