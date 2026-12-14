import assert from "node:assert/strict";
import { test } from "node:test";
import { isExcludedLaw, isOwnAmendment, selectLawChanges } from "./lawSelection";

test("공인중개사법은 모두 후보, 다른 법의 중개사 책임도 후보", () => {
  assert.equal(selectLawChanges("공인중개사법 시행령", "협회 설립 절차를 정하려는 것임.")[0].tier, "candidate");
  const liability = "공인중개사의 과실로 중개의뢰인에게 손해가 발생한 분쟁을 조정 대상에 추가함.";
  assert.equal(selectLawChanges("주택임대차보호법 시행령", liability)[0].category, "중개");
});

test("중개사 책임과 임차인 보호는 따로, 번호 없는 혼합 개정의 제외 내용은 인용하지 않는다", () => {
  const mixed = "가. 공인중개사의 과실로 중개의뢰인에게 발생한 손해 분쟁 조정 추가 나. 임차인의 임대차 보증금 우선변제 범위 확대";
  assert.deepEqual(
    selectLawChanges("주택임대차보호법 시행령", mixed).map((c) => [c.tier, c.category]),
    [["candidate", "중개"], ["review", "보증·보호"]]
  );
  const unnumbered = "상속세 계산 시 가업상속 공제 대상을 넓히는 한편, 혼인 증여재산 공제를 신설하려는 것임.";
  const [only, ...rest] = selectLawChanges("상속세 및 증여세법", unnumbered);
  assert.equal(rest.length, 0);
  assert.ok(!only.quote.includes("가업"));
});

test("계약 관련 항목만 확인 대기로 고르고 제외 주제·법령은 버린다", () => {
  const reason = [
    "가. 양도소득세 1세대 1주택 비과세 요건 강화(안 제1조) 내용",
    "나. 가업상속 공제 대상 주택 확대(안 제2조) 내용",
    "다. 법인세 신고 서식 정비(안 제3조) 내용",
  ].join(" ");
  assert.deepEqual(
    selectLawChanges("소득세법", reason).map((c) => [c.tier, c.category]),
    [["review", "파는 사람"]]
  );
  assert.equal(selectLawChanges("상속세 및 증여세법", "가. 혼인 증여재산 공제 신설 내용")[0].category, "매수 지원");
  assert.equal(selectLawChanges("지방세특례제한법", "가. 생애 최초 주택 취득세 감면 연장")[0].category, "매수 지원");
  assert.equal(selectLawChanges("주택도시기금법", "가. 전세보증금 반환 보증 요건 개선")[0].category, "보증·보호");
  assert.deepEqual(selectLawChanges("농지법", "가. 토지거래 허가 내용"), []);
  assert.ok(isExcludedLaw("전세사기피해자 지원 및 주거안정에 관한 특별법"));
  assert.equal(isOwnAmendment("타법개정"), false);
});
