import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ListMoveIn } from "../components/ListMoveIn";
import { ListConditionBadges } from "../components/ListConditionBadges";
import { dealBlockColor, detailAmountText, detailBudgetGroups, detailBudgetText, networkDetailFacts, propertyDetailFacts } from "./customerDetailFormat";
import { canRecheckSharedPhone, propertyListPhoneContacts } from "./propertyListContacts";
import { customerListConditions, propertyListConditions, customerListBasicFacts, propertyListBasicFacts, listCardBudgetText, publicCustomerConditions, publicPropertyConditions, conditionDetailText, conditionDetailParts } from "./listCardPresentation";
import { readFileSync } from "node:fs";
import type { Customer, ListedProperty } from "./types";
import type { PublicNetworkCustomer, PublicNetworkProperty } from "./publicNetworkMatch";

test("dealBlockColor maps deal types", () => {
  assert.equal(dealBlockColor("월세"), "#2F6F9F");
  assert.equal(dealBlockColor("전세"), "#2D7A6E");
  assert.equal(dealBlockColor("매매"), "#6458A8");
});

test("detailAmountText: 월세/매매/미입력", () => {
  assert.equal(detailAmountText("월세", 10000, 25), "1억 / 25만");
  assert.equal(detailAmountText("매매", 85000, null), "8억 5000만");
  assert.equal(detailAmountText("월세", null, 25), "");
});

test("networkDetailFacts keeps maintenanceFee 0 and omits missing values", () => {
  const p = {
    areaBand: null, roomCount: 2, bathroomCount: null, moveInLabel: null,
    maintenanceFee: 0, parking: null, elevator: false,
  } as unknown as PublicNetworkProperty;
  assert.deepEqual(networkDetailFacts(p), ["방 2", "관리비 0", "엘리베이터 무"]);
});

test("detailBudgetText: 라벨 없이 값만, 단위·범위·미입력 보존", () => {
  const base = { dealType: "월세", depositSingle: true, monthlyRentSingle: true };
  assert.equal(detailBudgetText({ ...base, deposit: 10000, monthlyRent: 25 }), "1억 / 25만");
  assert.equal(detailBudgetText({ dealType: "매매", deposit: 50000 }), "5억");
  assert.equal(detailBudgetText({ dealType: "월세" }), "-");
});

test("detailBudgetGroups: 월세는 보증금·월세, 전세/매매는 한 그룹, 월세 미입력은 월세 생략", () => {
  const base = { dealType: "월세", depositSingle: true, monthlyRentSingle: true };
  assert.deepEqual(detailBudgetGroups({ ...base, deposit: 10000, monthlyRent: 25 }), [
    { label: "보증금", value: "1억" },
    { label: "월세", value: "25만" },
  ]);
  assert.deepEqual(detailBudgetGroups({ ...base, deposit: 10000, monthlyRent: 0 })[1], { label: "월세", value: "0만" });
  assert.deepEqual(detailBudgetGroups({ ...base, deposit: 10000 }), [{ label: "보증금", value: "1억" }]);
  assert.deepEqual(detailBudgetGroups({ dealType: "매매", deposit: 50000 }), [{ label: "매매가", value: "5억" }]);
  assert.deepEqual(detailBudgetGroups({ dealType: "전세", deposit: 30000 }), [{ label: "보증금", value: "3억" }]);
  assert.deepEqual(detailBudgetGroups({ dealType: "월세" }), [{ label: "", value: "-" }]);
  // 보증금 없는 legacy budget 원문은 월세 라벨이 있어도 그룹이 사라지지 않는다
  assert.deepEqual(detailBudgetGroups({ dealType: "월세", budget: "월세 50만" }), [{ label: "월세", value: "50만" }]);
});

test("매물 리스트만 상가 호수를 숨기고 상세 사실은 유지", () => {
  const p = { roomType: "상가", unitAddress: { floorKind: "basement", ho: "102" }, usableArea: 12 } as ListedProperty;
  assert.ok(propertyDetailFacts(p).includes("지하 102호"));
  assert.ok(!propertyDetailFacts(p, { includeUnit: false }).some((f) => f.includes("102호")));
  assert.ok(propertyDetailFacts(p, { includeUnit: false }).includes("12평"));
});


test("리스트 원터치 전화: 임차인·임대인 순서, 단일·매매·협력·완료 처리", () => {
  const p = { dealType: "월세", tenantPhone: " 01012345678 ", landlordPhone: "01098765432", hasPartnerAgency: false } as ListedProperty;
  assert.deepEqual(propertyListPhoneContacts(p), [
    { label: "임차인", phone: "01012345678" },
    { label: "임대인", phone: "01098765432" },
  ]);
  assert.deepEqual(propertyListPhoneContacts({ ...p, tenantPhone: "" }), [{ label: "임대인", phone: "01098765432" }]);
  assert.deepEqual(propertyListPhoneContacts({ ...p, landlordPhone: "" }), [{ label: "임차인", phone: "01012345678" }]);
  assert.deepEqual(propertyListPhoneContacts({ ...p, dealType: "매매" }), [{ label: "매도인", phone: "01098765432" }]);
  assert.deepEqual(propertyListPhoneContacts({ ...p, hasPartnerAgency: true, partnerAgency: { name: "테스트부동산", dong: "", phone: "021234567" } }), [{ label: "테스트부동산", phone: "021234567" }]);
  assert.deepEqual(propertyListPhoneContacts({ ...p, hasPartnerAgency: true, partnerAgency: { name: "", dong: "", phone: "" } }), []);
  assert.deepEqual(propertyListPhoneContacts({ ...p, contractCompleted: true }), []);
  assert.deepEqual(propertyListPhoneContacts({ ...p, landlordPhone: "", tenantPhone: "-" }), []);
});


test("목록 정보 복원: 평형·방·화장실·관리비·주차·엘리베이터를 유지하되 호수는 제외", () => {
  const p = { roomType: "오피스텔", usableArea: 12, roomCount: 1, bathroomCount: 1, maintenanceFee: 10, parkingType: "유", elevator: true } as ListedProperty;
  const facts = propertyDetailFacts(p, { includeUnit: false });
  assert.ok(facts.includes("12평"));
  assert.ok(facts.includes("방 1 · 화장실 1"));
  assert.ok(facts.includes("관리비 10만"));
  assert.ok(facts.includes("주차 유"));
  assert.ok(facts.includes("엘리베이터 유"));
});

test("번호 누락 재확인은 현재 받은 팀공유 진행건만 허용", () => {
  const p = { createdBy: "other", ownerUserId: "other", workspaceShared: true, contractCompleted: false } as ListedProperty;
  assert.equal(canRecheckSharedPhone(p, "me"), true);
  assert.equal(canRecheckSharedPhone(p, "other"), false);
  assert.equal(canRecheckSharedPhone({ ...p, workspaceShared: false }, "me"), false);
  assert.equal(canRecheckSharedPhone({ ...p, contractCompleted: true }, "me"), false);
  assert.equal(canRecheckSharedPhone(p, null), false);
});


test("목록 공통 시안: 실제 조건·색, 매매 제외 항목, 옵션 무 숨김, 금액 범위", () => {
  const p = { roomType: "오피스텔", dealType: "월세", deposit: 2000, monthlyRent: 85, usableArea: 12, roomCount: 1, bathroomCount: 1, maintenanceFee: 5, loanAvailable: "유", insuranceType: "무", parkingType: "무", elevator: true, options: [] as string[] } as ListedProperty;
  assert.deepEqual(propertyListBasicFacts(p), ["12평", "방 1", "화 1", "관리비 5만"]);
  assert.deepEqual(propertyListConditions(p), [
    [{label:"대출",value:"가능",tone:"yes"},{label:"보증보험",value:"불가",tone:"no"}],
    [{label:"주차",value:"불가",tone:"no"},{label:"엘베",value:"유",tone:"yes"}],
  ]);
  assert.deepEqual(propertyListConditions({...p,dealType:"매매"}).map(r=>r.map(v=>v.label)), [["대출","엘베"],[]]);
  assert.equal(propertyListConditions({...p,options:["에어컨"]})[1].at(-1)?.value,"유");
  assert.ok(!propertyListConditions(p)[1].some((v) => v.label === "옵션"));
  assert.ok(!propertyListConditions({...p, options: undefined as unknown as string[]})[1].some((v) => v.label === "옵션"));
  assert.equal(propertyListConditions({...p,loanAvailable:undefined})[0][0].value,"미입력");
  assert.equal(listCardBudgetText({...p,dealType:"월세"}),"2,000만 / 85만");
  assert.equal(listCardBudgetText({dealType:"월세",deposit:2000,monthlyRent:70,monthlyRentTo:90}),"2,000만 / 70~90만");
  const c = { ...p, loanNeeded:"유", insuranceNeeded:"유", elevatorNeeded:"무", parkingType:"무" } as unknown as Customer;
  assert.deepEqual(customerListBasicFacts(c), ["희망 12평","방 1","화 1"]);
  assert.deepEqual(customerListConditions(c)[1], [{label:"주차",value:"무관",tone:"any"},{label:"엘베",value:"무관",tone:"any"}]);
  assert.deepEqual(customerListConditions({...c,dealType:"매매"}).map(r=>r.map(v=>v.label)),[["대출","엘베"],[]]);
});

test("월세 원룸 고객은 방·화장실 대신 실제 원룸 유형을 표시", () => {
  const c = { roomType: "원룸", dealType: "월세", usableArea: 12 } as Customer;
  assert.deepEqual(customerListBasicFacts(c), ["희망 12평", "원룸"]);
  assert.deepEqual(customerListBasicFacts({...c, usableArea: undefined}), ["원룸"]);
  assert.deepEqual(customerListBasicFacts({...c, roomCount: 1, bathroomCount: 1}), ["희망 12평", "원룸"]);
  assert.deepEqual(customerListBasicFacts({...c, roomType: "투룸", bathroomCount: 1}), ["희망 12평", "방 2", "화 1"]);
  assert.deepEqual(customerListBasicFacts({...c, dealType: "전세", roomCount: 1, bathroomCount: 1}), ["희망 12평", "방 1", "화 1"]);
});

test("매매 뱃지 당김: 고객/매물만 한 줄, 옵션 유무에 따라 2개 또는 3개", () => {
  const p = { roomType: "원룸", dealType: "매매", deposit: 20000, loanAvailable: "유", parkingType: "유", insuranceType: "유", elevator: false, options: ["에어컨"] } as ListedProperty;
  const labels = (rows: ReturnType<typeof propertyListConditions>) => rows.map(r=>r.map(x=>x.label));
  assert.deepEqual(labels(propertyListConditions(p)), [["대출","엘베","옵션"],[]]);
  assert.deepEqual(propertyListConditions(p)[0].map(x=>x.tone), ["yes","no","yes"]);
  assert.deepEqual(labels(propertyListConditions({...p,options:[]})), [["대출","엘베"],[]]);
  assert.deepEqual(labels(propertyListConditions({...p,roomType:"토지"})), [[],[]]);
  assert.deepEqual(labels(propertyListConditions({...p,roomType:"상가",loanAvailable:undefined})), [["엘베"],[]]);
  assert.deepEqual(labels(propertyListConditions({...p,roomType:"건물"})), [["대출","엘베"],[]]);
  for (const dealType of ["월세","전세"] as const) {
    assert.deepEqual(labels(propertyListConditions({...p,dealType})), [["대출","보증보험"],["주차","엘베","옵션"]]);
    assert.deepEqual(labels(propertyListConditions({...p,dealType,options:[]})), [["대출","보증보험"],["주차","엘베"]]);
  }
  const c = { roomType:"원룸",dealType:"매매",deposit:20000,loanNeeded:"유",elevatorNeeded:"무",parkingType:"유",insuranceNeeded:"유" } as Customer;
  assert.deepEqual(labels(customerListConditions(c)), [["대출","엘베"],[]]);
  assert.deepEqual(customerListConditions(c)[0].map(x=>x.tone), ["yes","any"]);
  for (const dealType of ["월세","전세"] as const) {
    assert.deepEqual(labels(customerListConditions({...c,dealType})), [["대출","보증보험"],["주차","엘베"]]);
  }
});

test("목록 조건은 한 행에 12px로 표시하고 매물 옵션은 선택한 경우 한 번만 요약한다", () => {
  const p = { roomType: "원룸", dealType: "월세", deposit: 1000, loanAvailable: "유", insuranceType: "무", parkingType: "무", elevator: true, options: ["에어컨", "냉장고"] } as ListedProperty;
  const c = { ...p, loanNeeded: "유", insuranceNeeded: "유", elevatorNeeded: "무" } as unknown as Customer;
  const customer = renderToStaticMarkup(createElement(ListConditionBadges, { rows: customerListConditions(c) }));
  const property = renderToStaticMarkup(createElement(ListConditionBadges, { rows: propertyListConditions(p) }));
  for (const markup of [customer, property]) {
    assert.match(markup, /대출.*보증보험.*주차.*엘베/);
    assert.match(markup, /text-\[12px\].*leading-\[18px\]/);
    assert.equal(markup.match(/class="flex flex-wrap/g)?.length, 1);
    assert.doesNotMatch(markup, /에어컨|냉장고|flex-col/);
  }
  assert.equal(property.match(/옵션/g)?.length, 1);
  assert.doesNotMatch(customer, /옵션/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(ListConditionBadges, { rows: propertyListConditions({...p, options: []}) })), /옵션/);
});

test("입주일 뒤에 D-day를 표시하며 7일 이내 강조와 계약 완료 숨김을 적용한다", () => {
  const render = (days: number | null, done = false) =>
    renderToStaticMarkup(createElement(ListMoveIn, { label: "입주 1월 26일", days, done }));
  assert.match(render(41), /입주 1월 26일.*FFEDD5.*D-41/);
  assert.match(render(8), /FFEDD5.*D-8/);
  assert.match(render(7), /FEF0F0.*D-7/);
  assert.match(render(0), /FEF0F0.*D-Day/);
  assert.doesNotMatch(render(41, true) + render(null), /countdown/);
});

test("U4 배지 색·문구: 카드는 항목명만, 상태는 접근성 텍스트, 무관은 연파랑·불가는 연빨강·미입력은 회색", () => {
  const p = { roomType: "원룸", dealType: "월세", deposit: 1000, loanAvailable: "유", insuranceType: "무", parkingType: "무", elevator: false } as ListedProperty;
  const c = { ...p, loanNeeded: "유", insuranceNeeded: "무", parkingType: "무", elevatorNeeded: undefined } as unknown as Customer;
  const property = renderToStaticMarkup(createElement(ListConditionBadges, { rows: propertyListConditions(p) }));
  const customer = renderToStaticMarkup(createElement(ListConditionBadges, { rows: customerListConditions(c) }));
  assert.match(property, /bg-\[#E8F8F1\] text-\[#087443\][^>]*>대출<span class="sr-only"> 가능<\/span>/);
  assert.match(property, /bg-\[#FEF0F0\] text-\[#B91C1C\][^>]*>보증보험<span class="sr-only"> 불가/);
  assert.match(customer, /bg-\[#F0F7FF\] text-\[#2563EB\][^>]*>보증보험<span class="sr-only"> 무관/);
  assert.match(customer, /bg-gray-100 text-gray-600[^>]*>엘베<span class="sr-only"> 미입력/);
  // 완료 건은 모두 회색
  assert.doesNotMatch(renderToStaticMarkup(createElement(ListConditionBadges, { rows: propertyListConditions(p), done: true })), /E8F8F1|FEF0F0/);
  assert.deepEqual(conditionDetailText({ label: "엘베", value: "무", tone: "no" }), "엘베 없음");
  assert.equal(conditionDetailText({ label: "주차", value: "불가", tone: "no" }), "주차 불가");
  assert.equal(conditionDetailText({ label: "보증보험", value: "무관", tone: "any" }), "보증보험 무관");
  // 상세: 긍정은 항목명만 보이고 상태는 sr-only, 무관·불가·엘베 없음은 그대로 보인다
  assert.deepEqual(conditionDetailParts({ label: "대출", value: "가능", tone: "yes" }), { visible: "대출", hidden: "가능" });
  assert.deepEqual(conditionDetailParts({ label: "엘베", value: "유", tone: "yes" }), { visible: "엘베", hidden: "있음" });
  assert.deepEqual(conditionDetailParts({ label: "대출", value: "필요", tone: "yes" }), { visible: "대출", hidden: "필요" });
  assert.deepEqual(conditionDetailParts({ label: "엘베", value: "무", tone: "no" }), { visible: "엘베 없음", hidden: "" });
  assert.deepEqual(conditionDetailParts({ label: "보증보험", value: "무관", tone: "any" }), { visible: "보증보험 무관", hidden: "" });
  // 구형 호환값(가능·불가·true)도 목록 조건으로 정규화된다
  const old = { roomType: "원룸", dealType: "월세", deposit: 1000, parkingType: "가능", elevator: "불가" } as unknown as ListedProperty;
  assert.deepEqual(propertyListConditions(old)[1].map((x) => `${x.label}:${x.tone}`), ["주차:yes", "엘베:no"]);
});

const publicProp = (over: Partial<PublicNetworkProperty> = {}): PublicNetworkProperty => ({
  publicId: "x", roomType: "원룸", buildingKind: null, dealType: "월세", deposit: 1000, monthlyRent: 50, maintenanceFee: null, areaBand: null,
  roomCount: null, bathroomCount: null, moveInLabel: null, region: null, options: [], maintenanceIncludes: [], parking: "유", elevator: true,
  petAllowed: null, loan: "유", insurance: "무", agency: { name: "a", phone: null }, registeredDate: null, ...over,
});
const publicCust = (over: Partial<PublicNetworkCustomer> = {}): PublicNetworkCustomer => ({
  publicId: "x", roomType: "원룸", buildingKind: null, dealType: "월세", deposit: { from: 1000, to: 1000 }, monthlyRent: { from: 50, to: 50 }, areaBand: null,
  roomCount: null, bathroomCount: null, moveInLabel: null, preferredRegions: [], wantsParking: "무", wantsElevator: "유", hasPet: null,
  wantsLoan: "유", wantsInsurance: "무", agency: { name: "a", phone: null }, registeredDate: null, ...over,
});
const lbl = (rows: ReturnType<typeof publicPropertyConditions>) => rows.map((r) => r.map((x) => `${x.label}:${x.tone}`));

test("U4 공개 매물·고객 조건: 목록과 같은 적용 기준·색, 비대상 보존, 미입력 구별", () => {
  assert.deepEqual(lbl(publicPropertyConditions(publicProp({ options: ["에어컨"] }))), [["대출:yes", "보증보험:no"], ["주차:yes", "엘베:yes", "옵션:yes"]]);
  assert.deepEqual(lbl(publicCustomerConditions(publicCust())), [["대출:yes", "보증보험:any"], ["주차:any", "엘베:yes"]]);
  // 매매: 보증보험·주차 제외하고 한 줄, 토지: 전부 제외, 건물: 주차·옵션 제외, 상가: 대출은 가능일 때만
  assert.deepEqual(lbl(publicPropertyConditions(publicProp({ dealType: "매매" }))), [["대출:yes", "엘베:yes"], []]);
  assert.deepEqual(lbl(publicPropertyConditions(publicProp({ roomType: "토지", dealType: "매매" }))), [[], []]);
  // 상가 대출은 명시적 불가도 보이고, 미입력은 숨긴다(매칭 기준 불변)
  assert.deepEqual(lbl(publicPropertyConditions(publicProp({ roomType: "상가", loan: "무" }))), [["대출:no"], ["주차:yes", "엘베:yes"]]);
  assert.deepEqual(lbl(publicPropertyConditions(publicProp({ roomType: "상가", loan: null }))), [[], ["주차:yes", "엘베:yes"]]);
  assert.deepEqual(lbl(publicPropertyConditions(publicProp({ roomType: "건물", dealType: "매매", options: ["에어컨"] }))), [["대출:yes", "엘베:yes"], []]);
  assert.deepEqual(lbl(publicCustomerConditions(publicCust({ dealType: "매매" }))), [["대출:yes", "엘베:yes"], []]);
  assert.deepEqual(lbl(publicCustomerConditions(publicCust({ roomType: "토지", dealType: "매매" }))), [[], []]);
  // 미입력(null)은 회색, 필드가 없는 예전 캐시의 대출·보증보험은 숨김
  assert.deepEqual(lbl(publicPropertyConditions(publicProp({ loan: null, insurance: null, parking: null, elevator: null }))), [["대출:neutral", "보증보험:neutral"], ["주차:neutral", "엘베:neutral"]]);
  assert.deepEqual(lbl(publicCustomerConditions(publicCust({ wantsLoan: null, wantsParking: null }))).flat().filter((v) => v.endsWith("neutral")), ["대출:neutral", "주차:neutral"]);
  const legacy = { ...publicProp() } as Partial<PublicNetworkProperty>;
  delete legacy.loan; delete legacy.insurance;
  assert.deepEqual(lbl(publicPropertyConditions(legacy as PublicNetworkProperty)), [[], ["주차:yes", "엘베:yes"]]);
});

test("U4 매칭 제외는 글자 없는 빼기 아이콘이고 접근성 이름·툴팁·이벤트 차단을 유지한다", () => {
  const card = readFileSync("src/components/CustomerDetailMatchCard.tsx", "utf8");
  const compact = readFileSync("src/components/NetworkMatchCompactCard.tsx", "utf8");
  const panel = readFileSync("src/components/MatchListPanel.tsx", "utf8");
  assert.match(card, /aria-label="매칭에서 제외"\s+title="매칭에서 제외"/);
  assert.match(card, /e\.preventDefault\(\);\s+e\.stopPropagation\(\);\s+onClick\(\);/);
  assert.match(card, /h-8 w-8/);
  assert.doesNotMatch(compact, />\s*매칭에서 제외\s*</);
  assert.match(compact, /<ExcludeIconButton onClick=\{onExclude\}/);
  assert.doesNotMatch(panel, /whitespace-nowrap text-\[11px\] font-semibold text-gray-500/);
  assert.doesNotMatch(panel, /function ExcludeButton|<ExcludeButton/);
  assert.match(panel, /<ExcludeIconButton onClick=\{\(\) => setPendingExclude\(/);
  // 확인 모달의 확정 버튼 문구와 취소는 그대로
  assert.match(panel, /<Button fullWidth onClick=\{onConfirm\}>\s+매칭에서 제외/);
});
