import assert from "node:assert/strict";
import { test } from "node:test";
import { newsRelevance } from "./homeUpdates";
import { isExcludedLaw, isOwnAmendment, selectLawChanges } from "./lawSelection";

test("공인중개사법은 모두, 다른 법의 중개사 책임도 고른다", () => {
  assert.equal(selectLawChanges("공인중개사법 시행령", "협회 설립 절차를 정하려는 것임.")[0].category, "중개");
  const liability = "공인중개사의 과실로 중개의뢰인에게 손해가 발생한 분쟁을 조정 대상에 추가함.";
  assert.equal(selectLawChanges("주택임대차보호법 시행령", liability)[0].category, "중개");
});

test("개발·교통 호재와 재개발은 법령이 아니라 뉴스로 올라온다", () => {
  for (const title of ["GTX-B 노선 착수", "3기 신도시 입주 일정", "모아타운 관리계획 승인", "재개발 정비사업 추진 계획 발표"]) {
    assert.ok(newsRelevance(title) > 0, title);
  }
  assert.equal(newsRelevance("고속도로 개통식 개최"), 0);
});

test("중개사 책임과 임차인 보호는 따로, 번호 없는 혼합 개정의 제외 내용은 인용하지 않는다", () => {
  const mixed = "가. 공인중개사의 과실로 중개의뢰인에게 발생한 손해 분쟁 조정 추가 나. 임차인의 임대차 보증금 우선변제 범위 확대";
  assert.deepEqual(
    selectLawChanges("주택임대차보호법 시행령", mixed).map((c) => c.category),
    ["중개", "보증·보호"]
  );
  const unnumbered = "상속세 계산 시 가업상속 공제 대상을 넓히는 한편, 혼인 증여재산 공제를 신설하려는 것임.";
  const [only, ...rest] = selectLawChanges("상속세 및 증여세법", unnumbered);
  assert.equal(rest.length, 0);
  assert.ok(!only.quote.includes("가업"));
});

test("재산세·재개발·행정 절차는 고르지 않고 거래 관련은 고른다", () => {
  const categories = (law: string, reason: string) => selectLawChanges(law, reason).map((c) => c.category);
  assert.deepEqual(categories("지방세법 시행령", "가. 1세대 1주택 재산세 공정시장가액비율 조정"), []);
  assert.deepEqual(categories("지방세법 시행령", "마. 재산세 세율 특례 대상 1세대 1주택에서 제외되는 주택의 범위 확대(제110조의2 신설) 1) 부담부증여를 포함한 유상승계취득 주택"), []);
  assert.deepEqual(categories("지방세법", "가. 상속으로 취득한 주택의 재산세 특례"), []);
  assert.deepEqual(categories("소득세법 시행령", "가. 다주택자의 주택임대소득세 과세 기준 조정"), []);
  assert.deepEqual(categories("지방세특례제한법", "가. 주택 취득에 따른 등록면허세 감면"), []);
  assert.deepEqual(categories("지방세법", "가. 주택 취득에 따른 지방교육세 감면"), []);
  assert.deepEqual(categories("지방세법", "가. 주택 취득에 따른 등록면허세의 시가인정액 기준 변경"), []);
  assert.deepEqual(categories("지방세법", "가. 주택 취득세 및 지방교육세 감면"), ["사는 사람"]);
  assert.deepEqual(categories("조세특례제한법", "가. 1세대 1주택 근로자의 월세 세액공제 확대"), []);
  assert.deepEqual(categories("소득세법", "가. 주택 수에 따른 주택담보대출 이자 소득공제 한도 변경"), []);
  assert.deepEqual(categories("소득세법 시행령", "가. 다주택자 양도소득세 중과 배제 대상 미분양주택의 취득기한 연장"), []);
  assert.deepEqual(categories("조세특례제한법", "가. 인구감소지역 주택 및 미분양 주택의 양도소득세 과세특례"), ["파는 사람"]);
  assert.deepEqual(categories("종합부동산세법 시행령", "지방 건설경기 활성화를 위해 주택분 종합부동산세액을 계산할 때 주택 수에 포함되지 않는 비수도권에 소재한 준공 후 미분양 주택의 취득기간을 1년 연장하려는 것임."), []);
  assert.deepEqual(categories("상속세 및 증여세법 시행령", "라. 재산 취득 후 재산가치 증가에 따른 이익의 증여 범위 조정 주식 등을 코넥스시장에 상장하는 경우"), []);
  assert.deepEqual(categories("지방세특례제한법", "나. 사회복지서비스 강화를 위한 세제지원 1) 어린이집 부동산 취득세 면제"), []);
  assert.deepEqual(categories("상속세 및 증여세법 시행령", "나. 동거주택 상속공제 요건 합리화"), ["사는 사람"]);
  assert.deepEqual(categories("소득세법 시행령", "1세대 1주택 비과세가 적용되는 주택부수토지의 범위를 합리화하려는 것임. 아울러 미분양주택 특례를 정비함."), ["파는 사람"]);
  assert.deepEqual(categories("소득세법 시행령", "1세대 1주택 비과세의 주택부수토지 범위를 결정하도록 하고, 다주택자 중과가 배제되는 미분양 주택의 취득기간을 연장하려는 것임."), ["파는 사람"]);
  assert.deepEqual(categories("지방세법", "가. 증여 취득세 과세표준 변경"), ["사는 사람"]);
  assert.deepEqual(categories("소득세법 시행규칙", "가. 부동산 임대 간주임대료 이자율 조정"), []);
  assert.deepEqual(categories("국토의 계획 및 이용에 관한 법률", "가. 재개발 구역의 토지 수용 절차 정비"), []);
  assert.deepEqual(categories("부동산 거래신고 등에 관한 법률", "가. 신고내용 조사 업무의 위탁 근거 마련"), []);
  assert.deepEqual(categories("부동산 거래신고 등에 관한 법률", "가. 주택 임대차 계약 신고 기한 변경"), ["계약서·신고"]);
  assert.deepEqual(categories("부동산 거래신고 등에 관한 법률", "가. 토지거래허가구역 지정 요건 변경"), ["사는 사람"]);
});

test("계약 관련 항목만 고르고 제외 주제·법령은 버린다", () => {
  const reason = [
    "가. 양도소득세 1세대 1주택 비과세 요건 강화(안 제1조) 내용",
    "나. 가업상속 공제 대상 주택 확대(안 제2조) 내용",
    "다. 법인세 신고 서식 정비(안 제3조) 내용",
  ].join(" ");
  assert.deepEqual(
    selectLawChanges("소득세법", reason).map((c) => c.category),
    ["파는 사람"]
  );
  assert.equal(selectLawChanges("상속세 및 증여세법", "가. 혼인 증여재산 공제 신설 내용")[0].category, "매수 지원");
  assert.equal(selectLawChanges("지방세특례제한법", "가. 생애 최초 주택 취득세 감면 연장")[0].category, "매수 지원");
  assert.equal(selectLawChanges("주택도시기금법", "가. 전세보증금 반환 보증 요건 개선")[0].category, "보증·보호");
  assert.deepEqual(selectLawChanges("농지법", "가. 토지거래 허가 내용"), []);
  assert.ok(isExcludedLaw("전세사기피해자 지원 및 주거안정에 관한 특별법"));
  assert.equal(isOwnAmendment("타법개정"), false);
});
