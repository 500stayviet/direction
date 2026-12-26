import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  advanceContactState,
  clearPropertyForDealCross,
  contactOtherRole,
  contactRoleLabel,
  crossesDealGroup,
  initialContactState,
  isPhoneComplete,
  isSaleContact,
  revealNextStep,
  showSecondContact,
  stepFlowState,
  syncRevealedSteps,
  buildReviewRows,
  canRegister,
  confirmReselect,
  firstBlockedRow,
  firstMissingInStep,
  isStepFieldInvalid,
  validationStepAfterChange,
  nextReselectKeys,
  optionsToggleState,
  reviewValuesOf,
  stepCounter,
  stepOfField,
  type ReviewRowDef,
} from "./registrationFlow.ts";
import {
  CUSTOMER_DEPENDENCIES,
  PROPERTY_DEPENDENCIES,
  customerReviewRows,
  customerMissingFields,
  customerSteps,
  customerConditions,
  propertyConditions,
  visibleCustomerConditions,
  visiblePropertyConditions,
  propertyReviewRows,
  propertyMissingFields,
  propertySteps,
  propertyUnitError,
  buildingInfoSummary,
  rowsForSteps,
  stepFieldsOf,
} from "./registrationReview.ts";
import type { RoomType } from "./types.ts";
import { customerValidationInputFromDraft } from "./customerFromDraft.ts";
import { getMissingCustomerFields } from "./customerValidation.ts";
import { getMissingRequiredFields } from "./propertyValidation.ts";
import {
  applyCustomerDealType,
  applyCustomerDepositNone,
  applyCustomerDepositInput,
  createCustomerFormDraft,
} from "./customerFormDraft.ts";
import { createEmptyProperty } from "./constants.ts";
import { formatPreferredLocationLabel } from "./preferredLocation";
import { SEOUL_DONG_BY_GU } from "./seoulRegions";
import { syncUnitAddress, unitAddressKey } from "./duplicateEntity.ts";
import {
  composeUnitAddress,
  defaultUnitAddress,
  normalizeHoInput,
} from "./propertyRoomNo.ts";
import type { PropertyUnitAddress } from "./types.ts";

const defs: ReviewRowDef[] = [
  { key: "a", label: "A", stepId: "s1", value: "x", fieldKeys: ["fa"] },
  { key: "b", label: "B", stepId: "s2", value: "", fieldKeys: ["fb"] },
  { key: "c", label: "C", stepId: "s2", value: "", fieldKeys: [] },
  { key: "d", label: "D", stepId: "s3", value: "y", fieldKeys: [] },
];

describe("한 페이지 단계 입력: 열린 질문", () => {
  const ids = ["deal", "type", "money", "address"];

  it("다음 질문을 한 번만 추가하고 순서를 유지한다", () => {
    const one = revealNextStep(["deal"], ids, "deal");
    assert.deepEqual(one, ["deal", "type"]);
    assert.deepEqual(revealNextStep(one, ids, "deal"), ["deal", "type"]);
    assert.deepEqual(revealNextStep(["deal", "money"], ids, "deal"), ["deal", "type", "money"]);
  });

  it("마지막 질문이거나 모르는 id면 그대로다", () => {
    assert.deepEqual(revealNextStep(["deal"], ids, "address"), ["deal"]);
    assert.deepEqual(revealNextStep(["deal"], ids, "nope"), ["deal"]);
  });

  it("적용되지 않게 된 질문은 제거하고 앞쪽에 새로 적용된 질문은 함께 연다", () => {
    assert.deepEqual(
      syncRevealedSteps(["type", "money", "address"], ["type", "money", "address"], ["type", "address"]),
      ["type", "address"]
    );
    assert.deepEqual(
      syncRevealedSteps(["type", "money"], ["type", "money"], ["deal", "type", "money"]),
      ["deal", "type", "money"]
    );
  });

  it("아직 열리지 않은 뒤쪽의 새 질문은 열지 않는다", () => {
    assert.deepEqual(
      syncRevealedSteps(["deal"], ["deal", "type"], ["deal", "type", "moveIn"]),
      ["deal"]
    );
  });

  it("질문 카드 상태는 필수 → 확인 → 다시 선택 → 완료 순으로 우선한다", () => {
    const rows = buildReviewRows(defs, ["fb"], ["d"], []);
    assert.equal(stepFlowState(rows, "s1"), "done");
    assert.equal(stepFlowState(rows, "s2"), "required");
    assert.equal(stepFlowState(rows, "s3"), "reselect");
    const checked = buildReviewRows(defs, [], [], ["a"]);
    assert.equal(stepFlowState(checked, "s1"), "check");
  });
});

describe("매물 연락처 역할", () => {
  it("매매·토지·건물은 매도인, 임대 거래는 임대인으로 표시한다", () => {
    assert.equal(isSaleContact("매매", "아파트"), true);
    assert.equal(isSaleContact(undefined, "토지"), true);
    assert.equal(isSaleContact(undefined, "건물"), true);
    assert.equal(isSaleContact("월세", "원룸"), false);
    assert.equal(contactRoleLabel("landlord", true), "매도인");
    assert.equal(contactRoleLabel("landlord", false), "임대인");
    assert.equal(contactRoleLabel("tenant", true), "임차인");
    assert.equal(contactOtherRole("tenant"), "landlord");
  });

  it("전화번호 완성은 대화 입력과 같은 검사 — 010은 11자리여야 한다", () => {
    assert.equal(isPhoneComplete("010-1234"), false);
    assert.equal(isPhoneComplete("010-1234-567"), false);
    assert.equal(isPhoneComplete("010-1234-5678"), true);
    assert.equal(isPhoneComplete("+82 10-1234-5678"), true);
    assert.equal(isPhoneComplete("02-123-4567"), true);
    assert.equal(isPhoneComplete(undefined), false);
  });

  it("010 미완성 번호는 신규 매물 연락처로 인정하지 않는다", () => {
    const p = createEmptyProperty();
    assert.ok(propertyMissingFields({ ...p, tenantPhone: "010-1234-567" }).includes("contacts"));
    assert.ok(propertyMissingFields({ ...p, landlordPhone: "010" }).includes("contacts"));
    assert.ok(
      propertyMissingFields({ ...p, tenantPhone: "010-12", landlordPhone: "010-1234-5678" }).every(
        (k) => k !== "contacts"
      )
    );
  });

  it("공동중개 번호는 기존처럼 연락처로 인정한다", () => {
    const p = createEmptyProperty();
    const out = propertyMissingFields({
      ...p,
      hasPartnerAgency: true,
      partnerAgency: { name: "A", dong: "성내동", phone: "02-123-4567" },
    });
    assert.ok(out.every((k) => k !== "contacts"));
  });

  it("입력된 번호에서 역할과 두 번째 칸 상태를 복원한다", () => {
    assert.deepEqual(initialContactState("", ""), { first: null, secondOpen: false });
    // 첫 번호가 완성돼 있으면 확인 화면 재수정에서도 다른 역할 칸을 바로 열 수 있다
    assert.deepEqual(initialContactState("01012345678", ""), { first: "tenant", secondOpen: true });
    assert.deepEqual(initialContactState("", "01012345678"), { first: "landlord", secondOpen: true });
    assert.deepEqual(initialContactState("010-12", ""), { first: "tenant", secondOpen: false });
    assert.deepEqual(initialContactState("01012345678", "01099998888"), { first: "tenant", secondOpen: true });
  });

  it("첫 번호가 완성된 뒤 다음을 누르면 두 번째 칸만 열고, 다시 누르면 이동한다", () => {
    const phones = { tenant: "010-1234-5678", landlord: "" };
    const first = advanceContactState({ first: "tenant", secondOpen: false }, phones);
    assert.equal(first.consumed, true);
    assert.equal(first.state.secondOpen, true);
    const second = advanceContactState(first.state, phones);
    assert.equal(second.consumed, false);
  });

  it("첫 번호가 비었거나 미완성이면 칸을 열지 않고 이동할 수 있다", () => {
    for (const tenant of ["", "010-12"]) {
      const out = advanceContactState(
        { first: "tenant", secondOpen: false },
        { tenant, landlord: "" }
      );
      assert.equal(out.consumed, false);
    }
    assert.equal(
      advanceContactState({ first: null, secondOpen: false }, { tenant: "", landlord: "" }).consumed,
      false
    );
  });

  it("두 번째 칸은 열렸거나 값이 있을 때만 보인다", () => {
    const empty = { tenant: "01012345678", landlord: "" };
    assert.equal(showSecondContact({ first: "tenant", secondOpen: false }, empty), false);
    assert.equal(showSecondContact({ first: "tenant", secondOpen: true }, empty), true);
    assert.equal(
      showSecondContact({ first: "tenant", secondOpen: false }, { tenant: "010", landlord: "0109999" }),
      true
    );
    assert.equal(showSecondContact({ first: null, secondOpen: true }, empty), false);
  });

  it("첫 연락처 공란은 등록 전 검증에서만 막힌다(연락처 질문은 이동을 막지 않는다)", () => {
    const p = createEmptyProperty();
    assert.ok(propertyMissingFields(p).includes("contacts"));
    assert.ok(propertyMissingFields({ ...p, landlordPhone: "010-1234-5678" }).every((k) => k !== "contacts"));
    assert.ok(propertyMissingFields({ ...p, tenantPhone: "010-1234-5678" }).every((k) => k !== "contacts"));
  });
});

describe("거래 변경 그룹", () => {
  it("매매와 전세·월세 사이만 금액·역할을 비운다", () => {
    assert.equal(crossesDealGroup("월세", "매매"), true);
    assert.equal(crossesDealGroup("전세", "매매"), true);
    assert.equal(crossesDealGroup("매매", "월세"), true);
    assert.equal(crossesDealGroup("전세", "월세"), false);
    assert.equal(crossesDealGroup("매매", "매매"), false);
    assert.equal(crossesDealGroup(undefined, "매매"), false);
    assert.equal(crossesDealGroup("월세", ""), false);
    assert.equal(crossesDealGroup("월세", undefined), false);
  });

  it("월세 → 매매 재선택 시 매물의 기존 금액과 임대인 번호는 남지 않고 임차인 번호는 유지된다", () => {
    const rent = { dealType: "매매", deposit: 1000, monthlyRent: 50, landlordPhone: "010-1111-2222", tenantPhone: "010-3333-4444" };
    const out = clearPropertyForDealCross("월세", rent);
    assert.equal(out.deposit, 0);
    assert.equal(out.monthlyRent, 0);
    assert.equal(out.landlordPhone, "");
    assert.equal(out.tenantPhone, "010-3333-4444");
    // 같은 그룹이거나 거래를 비운 경우는 그대로 둔다
    assert.equal(clearPropertyForDealCross("월세", { ...rent, dealType: "전세" }).deposit, 1000);
    assert.equal(clearPropertyForDealCross("매매", rent).deposit, 1000);
  });

  it("거래 선택지를 펼쳐도 확정값을 지우지 않는 신규 등록 전용 옵션이 연결돼 있다", async () => {
    const { readFileSync } = await import("node:fs");
    const toggle = readFileSync("src/components/DealTypeToggle.tsx", "utf8");
    // 옵션이 켜지면 onChange("")를 부르지 않고 return 한다
    assert.match(toggle, /if \(keepOnReselect\) \{[\s\S]*?return;[\s\S]*?\}\s*if \(active && canToggleOff\) onChange\(""\)/);
    const editor = readFileSync("src/components/PropertyEditor.tsx", "utf8");
    assert.match(editor, /keepOnReselect=\{Boolean\(slide\) \|\| navyEdit\}/);
    assert.match(editor, /onChoice\?\.\("deal"\)/);
    const customer = readFileSync("src/components/CustomerRegistrationFlow.tsx", "utf8");
    assert.match(customer, /keepDealOnReselect/);
  });
});

describe("buildReviewRows", () => {
  it("필수 미입력·선택 미입력·입력·다시 선택을 구분한다", () => {
    const rows = buildReviewRows(defs, ["fb"], ["d"]);
    assert.deepEqual(
      rows.map((r) => r.status),
      ["filled", "required", "optional", "reselect"]
    );
  });

  it("필수 미입력이 다시 선택 표시보다 우선하고 값이 없으면 reselect가 아니다", () => {
    const rows = buildReviewRows(defs, ["fb"], ["b", "c"]);
    assert.equal(rows[1].status, "required");
    assert.equal(rows[2].status, "optional");
  });

  it("필수·다시 선택 행이 있으면 등록할 수 없다", () => {
    assert.equal(canRegister(buildReviewRows(defs, [], [])), true);
    const blocked = buildReviewRows(defs, [], ["d"]);
    assert.equal(canRegister(blocked), false);
    assert.equal(firstBlockedRow(blocked)?.key, "d");
    assert.equal(firstBlockedRow(buildReviewRows(defs, ["fb"], ["d"]))?.key, "b");
  });
});

describe("단계 계산", () => {
  it("입력 단계 번호를 계산하고 입력 방법·확인은 제외한다", () => {
    assert.deepEqual(stepCounter(["a", "b", "c"], "b"), { current: 2, total: 3 });
    assert.equal(stepCounter(["a", "b"], "review"), null);
  });

  it("검증 키로 슬라이드를 찾는다", () => {
    const fields = stepFieldsOf(propertySteps({ ...createEmptyProperty(), roomType: "원룸" }));
    assert.equal(stepOfField("dealType", fields), "deal");
    assert.equal(stepOfField("deposit", fields), "money");
    assert.equal(stepOfField("moveIn", fields), "moveIn");
    assert.equal(stepOfField("none", fields), null);
    assert.equal(firstMissingInStep(["address", "deposit"], fields, "money"), "deposit");
    assert.equal(firstMissingInStep(["deposit"], fields, "address"), null);
  });
});

const ids = (steps: { id: string }[]) => steps.map((s) => s.id);
const draftOf = (roomType: RoomType, dealType: "매매" | "전세" | "월세" | "" = "") => ({
  ...createCustomerFormDraft(),
  roomType,
  dealType,
});

describe("고객 단계 생략", () => {
  it("원룸 전세는 거래종류 → 유형 → 금액 순서와 조건 한 장을 거친다", () => {
    assert.deepEqual(ids(customerSteps(draftOf("원룸", "전세"))), [
      "deal", "type", "money", "location", "moveIn", "conditions", "contact", "memo",
    ]);
    assert.deepEqual(customerSteps(draftOf("원룸", "전세")).find((x) => x.id === "deal")?.fields, ["dealType"]);
    assert.deepEqual(
      customerConditions("원룸", "전세").map((c) => c.id),
      ["loan", "insurance", "parking", "elevator", "options"]
    );
  });

  it("토지는 입주일·조건 장을 생략하고 금액부터 표시한다", () => {
    const steps = customerSteps(draftOf("토지", "매매"));
    assert.deepEqual(ids(steps), ["type", "money", "location", "contact", "memo"]);
    assert.ok(!steps.some((s) => s.id === "deal"));
    assert.ok(!steps.find((s) => s.id === "money")?.fields.includes("dealType"));
  });

  it("건물 매수 고객은 입주 희망일을 유지하고 대출·주차는 생략한다", () => {
    const list = ids(customerSteps(draftOf("건물", "매매")));
    assert.ok(list.includes("moveIn"));
    assert.ok(list.includes("conditions"));
    assert.deepEqual(customerConditions("건물", "매매").map((c) => c.id), ["elevator"]);
  });

  it("상가는 대출·보증보험을 생략하고 주차는 유지한다", () => {
    assert.deepEqual(customerConditions("상가", "전세").map((c) => c.id), ["parking", "elevator"]);
  });

  it("매매·무보증 월세는 보증보험을 생략하고, 보증금 있는 월세는 묻는다", () => {
    assert.ok(!customerConditions("원룸", "월세", 0).some((c) => c.id === "insurance"));
    assert.ok(customerConditions("원룸", "월세", 1000).some((c) => c.id === "insurance"));
    assert.ok(!customerConditions("원룸", "매매", 1000).some((c) => c.id === "insurance"));
  });

  it("어떤 유형에서도 필수 항목이 슬라이드 없이 숨지 않는다", () => {
    const types: RoomType[] = ["원룸", "투룸", "상가", "사무실", "토지", "건물"];
    for (const t of types) {
      for (const deal of ["매매", "전세", "월세"] as const) {
        const d = draftOf(t, deal);
        const covered = new Set(Object.values(stepFieldsOf(customerSteps(d))).flat());
        for (const key of customerMissingFields(d)) {
          assert.ok(covered.has(key), `${t}/${deal}: ${key}`);
        }
      }
    }
  });

  it("생략된 단계의 확인 행은 보이지 않고 번호는 실제 단계 수를 쓴다", () => {
    const d = draftOf("토지", "매매");
    const steps = customerSteps(d);
    const rows = rowsForSteps(customerReviewRows(d), steps);
    assert.ok(!rows.some((r) => r.key === "moveIn" || r.key === "parking"));
    assert.equal(stepCounter(ids(steps), "money")?.total, 5);
  });

  it("토지·건물 확인 행의 유형 값에 고정 매매가 표시되고 거래 행은 없다", () => {
    for (const t of ["토지", "건물"] as const) {
      const rows = customerReviewRows(draftOf(t, "매매"));
      assert.ok(rows.find((r) => r.key === "roomType")?.value.includes("매매"), t);
      assert.equal(rows.find((r) => r.key === "roomType")?.stepId, "type");
      assert.ok(!rows.some((r) => r.key === "dealType"));
    }
  });

  it("유형을 모르면 거래종류부터, 건물은 거래종류만 생략한다", () => {
    assert.deepEqual(ids(customerSteps(draftOf("", ""))).slice(0, 4), ["deal", "type", "money", "location"]);
    assert.deepEqual(ids(customerSteps(draftOf("건물", "매매"))), [
      "type", "money", "location", "moveIn", "conditions", "contact", "memo",
    ]);
  });
});

describe("고객 확인 행: 희망 옵션 무관", () => {
  const optionsOf = (patch: object) =>
    customerReviewRows({ ...draftOf("원룸", "월세"), ...patch }).find((r) => r.key === "options")?.value;

  it("무관으로 답하면 미입력이 아니라 무관으로 표시한다", () => {
    assert.equal(optionsOf({ preferredOptions: [], optionsNone: true }), "무관");
  });

  it("답하지 않으면 빈 값, 옵션을 고르면 옵션 목록을 보여 준다", () => {
    assert.equal(optionsOf({ preferredOptions: [] }), "");
    assert.equal(optionsOf({ preferredOptions: ["에어컨"], optionsNone: false }), "에어컨");
  });
});

describe("고객 확인 행: 희망 지역 표시", () => {
  const locationOf = (preferredGus: string[], preferredDongs: string[]) =>
    customerReviewRows({ ...draftOf("원룸", "월세"), preferredGus, preferredDongs }).find((r) => r.key === "location")?.value;

  it("상세와 같은 라벨(구 · 동)이며 복수 구의 그룹과 순서를 유지한다", () => {
    const dongs = ["강동구|천호동", "송파구|잠실동", "강동구|성내동"];
    const value = locationOf(["송파구", "강동구"], dongs);
    assert.equal(value, formatPreferredLocationLabel({ preferredGus: ["송파구", "강동구"], preferredDongs: dongs }, { collapseFullGu: true }));
    assert.ok(value!.startsWith("송파구"));
    assert.ok(value!.includes("강동구") && value!.includes("천호동, 성내동"));
  });

  it("구 전체를 고르면 '전체'로 접고 빈 값은 빈 문자열이다", () => {
    const all = (SEOUL_DONG_BY_GU["강동구"] ?? []).map((d) => `강동구|${d}`);
    assert.ok(locationOf(["강동구"], all)!.includes("전체"));
    assert.equal(locationOf([], []), "");
  });

  it("표시 문자열을 만들어도 초안의 저장 배열은 바뀌지 않는다", () => {
    const d = { ...draftOf("원룸", "월세"), preferredGus: ["강동구"], preferredDongs: ["강동구|천호동"] };
    customerReviewRows(d);
    assert.deepEqual(d.preferredGus, ["강동구"]);
    assert.deepEqual(d.preferredDongs, ["강동구|천호동"]);
  });
});

describe("매물 단계 생략", () => {
  const pOf = (roomType: RoomType, dealType: "매매" | "전세" | "월세" | undefined) => ({
    ...createEmptyProperty(),
    roomType,
    dealType,
  });

  it("거래종류를 먼저 묻고 유형을 고른 뒤 금액을 받으며 연락처는 추가내용 직전이다", () => {
    const p = createEmptyProperty();
    const steps = propertySteps(p);
    assert.deepEqual(ids(steps).slice(0, 4), ["deal", "type", "money", "address"]);
    assert.deepEqual(ids(steps).slice(-2), ["contact", "memo"]);
    const fields = stepFieldsOf(steps);
    assert.deepEqual(fields.deal, ["dealType"]);
    assert.equal(firstMissingInStep(propertyMissingFields(p), fields, "deal"), "dealType");
    const rent = { ...p, dealType: "월세" as const };
    assert.equal(firstMissingInStep(propertyMissingFields(rent), fields, "deal"), null);
    assert.deepEqual(stepFieldsOf(propertySteps(rent)).money, ["deposit", "monthlyRent", "maintenance"]);
  });

  it("신규 매물 제목은 거래·유형·금액·주소·입주 가능일 질문을 공통으로 쓴다", () => {
    const p = pOf("원룸", "월세");
    const titles = Object.fromEntries(propertySteps(p).map((s) => [s.id, s.title]));
    assert.equal(titles.deal, "어떤 거래인가요?");
    assert.equal(titles.type, "어떤 매물인가요?");
    assert.equal(titles.money, "거래 금액은요?");
    assert.equal(titles.address, "매물 주소를 입력해 주세요");
    assert.equal(titles.moveIn, "입주 가능일은요?");
    assert.deepEqual(ids(propertySteps(p)), [
      "deal", "type", "money", "address", "moveIn", "conditions", "contact", "memo",
    ]);
    assert.equal(
      propertyReviewRows(p).find((r) => r.key === "moveIn")?.label,
      "입주 가능일"
    );
    // 공실·협의 처리와 필수 여부는 그대로다
    assert.deepEqual(stepFieldsOf(propertySteps(p)).moveIn, ["moveIn"]);
  });

  it("원룸의 입력된 방·화장실 수는 확인에 표시하고 과거 공란은 허용한다", () => {
    const base = pOf("원룸", "전세");
    const room = { ...base, roomCount: 1, bathroomCount: 2 };
    assert.equal(propertyReviewRows(room).find((row) => row.key === "roomType")?.value, "원룸 · 방 1 · 화장실 2");
    assert.equal(propertyReviewRows(base).find((row) => row.key === "roomType")?.value, "원룸");
    assert.ok(!propertyMissingFields(base).includes("bathroomCount"));
  });

  it("토지는 입주일·조건 장을 생략한다", () => {
    assert.deepEqual(ids(propertySteps(pOf("토지", "매매"))), [
      "type", "money", "address", "contact", "memo",
    ]);
  });

  it("건물은 입주일을 생략하되 필수 대출·엘리베이터를 유지한다", () => {
    const list = ids(propertySteps(pOf("건물", "매매")));
    assert.ok(!list.includes("moveIn"));
    assert.ok(list.includes("conditions") && list.includes("money"));
    assert.ok(!list.includes("deal"));
    assert.deepEqual(propertyConditions(pOf("건물", "매매")).map((c) => c.id), ["loan", "elevator"]);
  });

  it("아파트는 엘리베이터를, 상가는 대출을 생략한다", () => {
    assert.ok(!propertyConditions(pOf("아파트", "전세")).some((c) => c.id === "elevator"));
    assert.ok(!propertyConditions(pOf("상가", "월세")).some((c) => c.id === "loan"));
  });

  it("전세 원룸은 보증보험을 거친다", () => {
    assert.ok(propertyConditions(pOf("원룸", "전세")).some((c) => c.id === "insurance"));
    assert.ok(!propertyConditions(pOf("원룸", "월세")).some((c) => c.id === "insurance"));
  });

  it("어떤 유형에서도 필수 항목이 슬라이드 없이 숨지 않는다", () => {
    const types: RoomType[] = ["아파트", "원룸", "투룸", "상가", "사무실", "토지", "건물"];
    for (const t of types) {
      for (const deal of ["매매", "전세", "월세"] as const) {
        const p = pOf(t, deal);
        const covered = new Set(Object.values(stepFieldsOf(propertySteps(p))).flat());
        for (const key of propertyMissingFields(p)) {
          assert.ok(covered.has(key), `${t}/${deal}: ${key}`);
        }
      }
    }
  });
});

describe("nextReselectKeys", () => {
  const deps = { roomType: ["dealType", "money"], dealType: ["money"] };

  it("앞 항목이 바뀌면 값이 남은 의존 항목만 표시한다", () => {
    const prev = { roomType: "원룸", dealType: "월세", money: "보증금 1천", address: "서울" };
    const next = { roomType: "토지", dealType: "월세", money: "", address: "서울" };
    assert.deepEqual(nextReselectKeys([], prev, next, deps), ["dealType"]);
  });

  it("관련 없는 값은 표시하지 않는다", () => {
    const prev = { roomType: "원룸", dealType: "월세", money: "a", memo: "m" };
    const next = { roomType: "원룸", dealType: "월세", money: "a", memo: "n" };
    assert.deepEqual(nextReselectKeys([], prev, next, deps), []);
  });

  it("사용자가 직접 다시 고른 항목은 표시가 해제된다", () => {
    const prev = { roomType: "원룸", dealType: "월세", money: "a" };
    const next = { roomType: "원룸", dealType: "전세", money: "a" };
    assert.deepEqual(nextReselectKeys(["dealType"], prev, next, deps), ["money"]);
  });

  it("같은 변경에서 처음 채워진 의존 항목은 표시하지 않고 변형된 값은 표시한다", () => {
    const prev = { roomType: "원룸", dealType: "", money: "a" };
    const next = { roomType: "상가", dealType: "매매", money: "b" };
    assert.deepEqual(nextReselectKeys([], prev, next, deps), ["money"]);
  });

  it("슬라이드를 확인하면 해당 행 표시를 해제한다", () => {
    const rows: ReviewRowDef[] = [
      { key: "dealType", label: "", stepId: "s1", value: "x", fieldKeys: [] },
      { key: "money", label: "", stepId: "s2", value: "y", fieldKeys: [] },
    ];
    assert.deepEqual(confirmReselect(["dealType", "money"], rows, "s2"), ["dealType"]);
  });
});

describe("고객 확인 행", () => {
  it("빈 초안은 필수 항목이 입력 필요이고 메모는 선택 미입력이다", () => {
    const draft = createCustomerFormDraft();
    const rows = buildReviewRows(customerReviewRows(draft), customerMissingFields(draft), []);
    assert.equal(rows.find((r) => r.key === "name")?.status, "optional");
    assert.equal(rows.find((r) => r.key === "phone")?.status, "required");
    assert.equal(rows.find((r) => r.key === "notes")?.status, "optional");
    assert.equal(canRegister(rows), false);
  });

  it("매매 → 월세 변경 시 금액은 다시 입력하되 메모는 유지한다", () => {
    const before = {
      ...createCustomerFormDraft(),
      name: "홍길동",
      roomType: "원룸" as const,
      dealType: "매매" as const,
      deposit: 30000,
      depositTo: 30000,
      notes: "메모",
    };
    const after = { ...before, dealType: "월세" as const, deposit: 0, depositTo: 0 };
    const marks = nextReselectKeys(
      [],
      reviewValuesOf(customerReviewRows(before)),
      reviewValuesOf(customerReviewRows(after)),
      CUSTOMER_DEPENDENCIES
    );
    const rows = buildReviewRows(customerReviewRows(after), customerMissingFields(after), marks);
    assert.equal(rows.find((r) => r.key === "money")?.status, "required");
    assert.equal(rows.find((r) => r.key === "notes")?.status, "filled");
    assert.equal(rows.find((r) => r.key === "notes")?.value, "메모");
  });

  it("토지는 입주 희망일 행을 만들지 않는다", () => {
    const draft = { ...createCustomerFormDraft(), roomType: "토지" as const };
    const rows = rowsForSteps(customerReviewRows(draft), customerSteps(draft));
    assert.equal(rows.some((r) => r.key === "moveIn"), false);
  });
});

describe("매물 확인 행", () => {
  it("빈 매물은 연락처·유형·주소가 입력 필요다", () => {
    const p = createEmptyProperty();
    const rows = buildReviewRows(propertyReviewRows(p), propertyMissingFields(p), []);
    assert.equal(rows.find((r) => r.key === "contact")?.status, "required");
    assert.equal(rows.find((r) => r.key === "roomType")?.status, "required");
    assert.equal(rows.find((r) => r.key === "address")?.status, "required");
    assert.equal(rows.find((r) => r.key === "notes")?.status, "optional");
  });

  it("공실은 입주 행에 표시한다", () => {
    const p = { ...createEmptyProperty(), roomType: "원룸" as const, moveInVacant: true };
    assert.equal(propertyReviewRows(p).find((r) => r.key === "moveIn")?.value, "공실");
  });
});

describe("재선택 표시 해제 범위", () => {
  const rows = (steps: [string, string][]): ReviewRowDef[] =>
    steps.map(([key, stepId]) => ({ key, label: key, stepId, value: "v", fieldKeys: [] }));

  it("관계없는 슬라이드를 완료해도 다른 항목의 표시는 유지된다", () => {
    const defs = rows([["roomType", "type"], ["dealType", "deal"], ["money", "money"], ["notes", "memo"]]);
    assert.deepEqual(confirmReselect(["dealType", "money"], defs, "memo"), ["dealType", "money"]);
    assert.deepEqual(confirmReselect(["dealType", "money"], defs, "type"), ["dealType", "money"]);
    assert.deepEqual(confirmReselect(["dealType", "money"], defs, "deal"), ["money"]);
    assert.deepEqual(confirmReselect(["dealType", "money"], defs, "money"), ["dealType"]);
  });

  it("고객 유형 변경 시 값이 남은 의존 슬라이드만 표시한다", () => {
    const before = {
      ...createCustomerFormDraft(),
      roomType: "원룸" as const,
      dealType: "월세" as const,
      deposit: 1000,
      depositTo: 1000,
      loanNeeded: "유" as const,
      notes: "메모",
    };
    const after = { ...before, roomType: "상가" as const };
    const marks = nextReselectKeys(
      [],
      reviewValuesOf(customerReviewRows(before)),
      reviewValuesOf(customerReviewRows(after)),
      CUSTOMER_DEPENDENCIES
    );
    // 거래종류는 유형보다 먼저 정해지므로 유형 변경으로 다시 선택하지 않고 금액만 확인한다.
    assert.ok(!marks.includes("dealType") && marks.includes("money"));
    // 상가는 대출 질문이 적용되지 않아 행이 숨겨지고 표시도 만들지 않는다.
    assert.ok(!marks.includes("loan"));
    assert.ok(!marks.includes("notes"));
    const visible = rowsForSteps(customerReviewRows(after), customerSteps(after));
    assert.ok(buildReviewRows(visible, [], marks).some((r) => r.status === "reselect"));
  });

  it("매물 거래종류 변경 시 금액만 다시 확인하고 주소·메모는 유지한다", () => {
    const before = {
      ...createEmptyProperty(),
      roomType: "원룸" as const,
      dealType: "전세" as const,
      deposit: 5000,
      notes: "메모",
    };
    const after = { ...before, dealType: "월세" as const };
    const marks = nextReselectKeys(
      [],
      reviewValuesOf(propertyReviewRows(before)),
      reviewValuesOf(propertyReviewRows(after)),
      PROPERTY_DEPENDENCIES
    );
    assert.ok(marks.includes("money"));
    assert.ok(!marks.includes("notes") && !marks.includes("address"));
  });
});

describe("매물 조건 한 장 순차 표시", () => {
  const pOf = (roomType: RoomType, dealType: "매매" | "전세" | "월세") => ({
    ...createEmptyProperty(),
    roomType,
    dealType,
  });

  it("주거 매물은 대출 → 보증보험 → 주차 → 엘리베이터 → 옵션 순서로 한 장에 둔다", () => {
    const p = pOf("원룸", "전세");
    assert.deepEqual(
      propertyConditions(p).map((c) => c.id),
      ["loan", "insurance", "parking", "elevator", "options"]
    );
    const steps = propertySteps(p);
    assert.equal(steps.filter((s) => s.id === "conditions").length, 1);
    assert.deepEqual(steps.find((s) => s.id === "conditions")?.fields, [
      "loan", "insurance", "parking", "elevator", "options",
    ]);
    for (const old of ["loan", "insurance", "amenities", "parking", "elevator"]) {
      assert.ok(!ids(steps).includes(old), old);
    }
  });

  it("빈 상태는 첫 질문만 보이고 선택할 때마다 아래에 다음 질문이 나타난다", () => {
    const base = { ...pOf("원룸", "전세"), loanAvailable: undefined as undefined | "유" | "무" };
    assert.deepEqual(visiblePropertyConditions(base), ["loan"]);
    const loan = { ...base, loanAvailable: "유" as const };
    assert.deepEqual(visiblePropertyConditions(loan), ["loan", "insurance"]);
    const ins = { ...loan, insuranceType: "무" as const };
    assert.deepEqual(visiblePropertyConditions(ins), ["loan", "insurance", "parking"]);
    const park = { ...ins, parkingType: "유" as const };
    assert.deepEqual(visiblePropertyConditions(park), ["loan", "insurance", "parking", "elevator"]);
  });

  it("엘리베이터까지 마치면 선택 항목인 옵션이 열린다", () => {
    const p = {
      ...pOf("원룸", "월세"),
      loanAvailable: "유" as const,
      parkingType: "무" as const,
      elevator: false,
    };
    assert.deepEqual(visiblePropertyConditions(p), ["loan", "parking", "elevator", "options"]);
  });

  it("앞 질문을 바꿔도 이미 입력한 뒤 값은 보존되고 계속 보인다", () => {
    const p = {
      ...pOf("원룸", "월세"),
      loanAvailable: "유" as const,
      parkingType: "유" as const,
      parkingFee: 10,
      elevator: true,
    };
    const changed = { ...p, loanAvailable: "무" as const };
    assert.equal(changed.parkingFee, 10);
    assert.equal(changed.elevator, true);
    assert.deepEqual(visiblePropertyConditions(changed), ["loan", "parking", "elevator", "options"]);
  });

  it("건물은 대출 선택 후 엘리베이터를 같은 장에 표시한다", () => {
    const b = pOf("건물", "매매");
    assert.deepEqual(visiblePropertyConditions(b), ["loan"]);
    assert.deepEqual(
      visiblePropertyConditions({ ...b, loanAvailable: "무" }),
      ["loan", "elevator"]
    );
  });

  it("토지는 조건 장이 없고 상가·사무실은 옵션이 없다", () => {
    assert.ok(!ids(propertySteps(pOf("토지", "매매"))).includes("conditions"));
    assert.ok(!propertyConditions(pOf("상가", "월세")).some((c) => c.id === "options"));
  });

  it("필수 조건을 비우면 다음 장으로 가지 못하고 채우면 이동할 수 있다", () => {
    const p = { ...pOf("원룸", "월세"), usableArea: 8 };
    const fields = stepFieldsOf(propertySteps(p));
    assert.equal(firstMissingInStep(propertyMissingFields(p), fields, "conditions"), "loan");
    const done = {
      ...p,
      loanAvailable: "유" as const,
      parkingType: "무" as const,
      elevator: true,
    };
    // 이전 필수 조건을 마쳐도 옵션 있음/없음 답이 없으면 마지막으로 옵션이 남는다
    assert.equal(firstMissingInStep(propertyMissingFields(done), fields, "conditions"), "options");
    assert.equal(
      firstMissingInStep(propertyMissingFields(done, { optionsNone: true }), fields, "conditions"),
      null
    );
    assert.equal(
      firstMissingInStep(propertyMissingFields({ ...done, options: ["에어컨"] }), fields, "conditions"),
      null
    );
  });

  it("관련 확인 행은 모두 조건 장으로 연결된다", () => {
    const p = { ...pOf("원룸", "월세"), options: ["에어컨", "세탁기"] };
    const rows = rowsForSteps(propertyReviewRows(p), propertySteps(p));
    for (const key of ["loan", "parking", "elevator", "options"]) {
      assert.equal(rows.find((r) => r.key === key)?.stepId, "conditions");
    }
    assert.equal(rows.find((r) => r.key === "options")?.value, "에어컨, 세탁기");
  });

  it("건물 정보는 입력한 값만 요약하고 모두 비면 미입력이다", () => {
    const b = pOf("건물", "매매");
    assert.equal(buildingInfoSummary(b), "");
    const rows = buildReviewRows(
      rowsForSteps(propertyReviewRows(b), propertySteps(b)),
      [],
      []
    );
    assert.equal(rows.find((r) => r.key === "buildingInfo")?.status, "optional");
    assert.equal(
      buildingInfoSummary({ ...b, floorsAbove: 4, parkingSpacesAbove: 5 }),
      "지상 4층 · 주차 지상 5대"
    );
  });
});

describe("매물 거래종류와 금액을 각각 확인", () => {
  it("거래종류는 유형 앞에 표시하고 금액·월세·관리비는 금액 장으로 연결한다", () => {
    const p = {
      ...createEmptyProperty(),
      roomType: "원룸" as const,
      dealType: "월세" as const,
      deposit: 1000,
      monthlyRent: 50,
      maintenanceFee: 10,
      maintenanceIncludes: ["수도"],
    };
    const rows = rowsForSteps(propertyReviewRows(p), propertySteps(p));
    assert.deepEqual(rows.slice(0, 2).map((r) => r.key), ["dealType", "roomType"]);
    assert.deepEqual(rows.slice(-2).map((r) => r.key), ["contact", "notes"]);
    assert.equal(rows.find((r) => r.key === "dealType")?.stepId, "deal");
    for (const key of ["money", "monthlyRent", "maintenance"]) {
      assert.equal(rows.find((r) => r.key === key)?.stepId, "money");
    }
    assert.equal(rows.find((r) => r.key === "maintenance")?.value, "10만원 · 포함 수도");
  });

  it("매매·토지·건물은 관리비 행이 없고 토지·건물은 매매가부터 검증한다", () => {
    for (const [t, d] of [["원룸", "매매"], ["토지", "매매"], ["건물", "매매"]] as const) {
      const p = { ...createEmptyProperty(), roomType: t as RoomType, dealType: d };
      assert.ok(!propertyReviewRows(p).some((r) => r.key === "maintenance"), t);
    }
    const land = propertySteps({ ...createEmptyProperty(), roomType: "토지", dealType: "매매" });
    assert.deepEqual(land.find((s) => s.id === "money")?.fields, ["deposit"]);
  });
});

describe("고객 연락처 한 장", () => {
  it("고객명은 선택, 전화번호는 필수이며 한 슬라이드에 연결된다", () => {
    const d = createCustomerFormDraft();
    const rows = buildReviewRows(
      rowsForSteps(customerReviewRows(d), customerSteps(d)),
      customerMissingFields(d),
      []
    );
    assert.equal(rows.find((r) => r.key === "name")?.status, "optional");
    assert.equal(rows.find((r) => r.key === "phone")?.status, "required");
    assert.equal(rows.find((r) => r.key === "name")?.stepId, "contact");
    assert.equal(rows.find((r) => r.key === "phone")?.stepId, "contact");
    assert.ok(!customerMissingFields(d).includes("name"));
  });

  it("짧거나 빈 전화번호는 현재 슬라이드를 막는다", () => {
    const d = { ...createCustomerFormDraft(), phone: "010" };
    const fields = stepFieldsOf(customerSteps(d));
    assert.equal(firstMissingInStep(customerMissingFields(d), fields, "contact"), "phone");
    const ok = { ...d, phone: "01012345678" };
    assert.equal(firstMissingInStep(customerMissingFields(ok), fields, "contact"), null);
  });
});

describe("고객 조건 한 장 순차 표시", () => {
  const d = (roomType: RoomType, dealType: "매매" | "전세" | "월세", extra = {}) => ({
    ...createCustomerFormDraft(),
    roomType,
    dealType,
    ...extra,
  });

  it("빈 상태는 대출만 보이고 선택하면 보증보험·주차·엘리베이터가 차례로 열린다", () => {
    assert.deepEqual(visibleCustomerConditions(d("원룸", "전세")), ["loan"]);
    assert.deepEqual(visibleCustomerConditions(d("원룸", "전세", { loanNeeded: "유" })), ["loan", "insurance"]);
    assert.deepEqual(
      visibleCustomerConditions(d("원룸", "전세", { loanNeeded: "유", insuranceNeeded: "무" })),
      ["loan", "insurance", "parking"]
    );
    assert.deepEqual(
      visibleCustomerConditions(
        d("원룸", "전세", { loanNeeded: "유", insuranceNeeded: "무", parkingType: "유" })
      ),
      ["loan", "insurance", "parking", "elevator"]
    );
  });

  it("주거 고객의 옵션은 선택이고 엘리베이터는 필수다", () => {
    const list = customerConditions("원룸", "월세");
    assert.equal(list.find((c) => c.id === "options")?.required, false);
    assert.equal(list.find((c) => c.id === "elevator")?.required, true);
    const steps = customerSteps(d("원룸", "월세"));
    assert.ok(steps.find((s) => s.id === "conditions")?.fields.includes("elevator"));
  });

  it("엘리베이터를 비우면 조건 장이 막히고 필요·무관을 고르면 진행할 수 있다", () => {
    const draft = d("원룸", "월세", { loanNeeded: "유", parkingType: "무", usableArea: 8 });
    const fields = stepFieldsOf(customerSteps(draft));
    assert.equal(firstMissingInStep(customerMissingFields(draft), fields, "conditions"), "elevator");
    for (const picked of ["유", "무"] as const) {
      const ok = { ...draft, elevatorNeeded: picked };
      assert.equal(firstMissingInStep(customerMissingFields(ok), fields, "conditions"), null);
    }
    const empty = d("원룸", "월세", { usableArea: 8 });
    assert.equal(firstMissingInStep(customerMissingFields(empty), fields, "conditions"), "loan");
  });

  it("건물·토지는 적용되는 항목만 보이고 적용 항목이 없으면 장을 생략한다", () => {
    assert.deepEqual(visibleCustomerConditions(d("건물", "매매")), ["elevator"]);
    assert.ok(ids(customerSteps(d("건물", "매매"))).includes("conditions"));
    assert.ok(!ids(customerSteps(d("토지", "매매"))).includes("conditions"));
  });

  it("거래종류·금액 확인 행은 각자 장으로 돌아오고 조건 행은 조건 장으로 연결된다", () => {
    const draft = d("원룸", "전세", { loanNeeded: "유" });
    const rows = rowsForSteps(customerReviewRows(draft), customerSteps(draft));
    assert.equal(rows.find((r) => r.key === "dealType")?.stepId, "deal");
    assert.equal(rows.find((r) => r.key === "money")?.stepId, "money");
    assert.ok(rows.findIndex((r) => r.key === "dealType") < rows.findIndex((r) => r.key === "roomType"));
    for (const key of ["loan", "insurance", "parking", "elevator"]) {
      assert.equal(rows.find((r) => r.key === key)?.stepId, "conditions");
    }
    assert.ok(ids(customerSteps(draft)).indexOf("conditions") > ids(customerSteps(draft)).indexOf("deal"));
  });
});

describe("신규 슬라이드 평형 필수 (requireArea)", () => {
  const cust = (roomType: RoomType, extra = {}) => ({
    ...createCustomerFormDraft(),
    roomType,
    ...extra,
  });

  it("고객: 원룸·상가·사무실은 평형이 없으면 막고 양수면 통과한다", () => {
    for (const t of ["원룸", "상가", "사무실"] as RoomType[]) {
      assert.ok(customerMissingFields(cust(t)).includes("usableArea"), t);
      assert.ok(!customerMissingFields(cust(t, { usableArea: 12 })).includes("usableArea"), t);
      assert.ok(customerMissingFields(cust(t, { usableArea: 0 })).includes("usableArea"), t);
    }
  });

  it("고객: 화장실 수를 고르기 전에는 화장실 수가 먼저 필요하다", () => {
    const base = cust("투룸", { bathroomCount: 0 });
    assert.ok(customerMissingFields(base).includes("bathroomCount"));
    assert.ok(!customerMissingFields(base).includes("usableArea"));
    const picked = cust("투룸", { bathroomCount: 1 });
    assert.ok(customerMissingFields(picked).includes("usableArea"));
    assert.ok(!customerMissingFields({ ...picked, usableArea: 20 }).includes("usableArea"));
  });

  it("고객: 토지·건물은 평형 검증을 요구하지 않는다", () => {
    for (const t of ["토지", "건물"] as RoomType[]) {
      const m = customerMissingFields(cust(t));
      assert.ok(!m.includes("usableArea") && !m.includes("bathroomCount"), t);
    }
  });

  it("매물: 주거·상가·사무실은 평형이 필수이고 토지·건물은 아니다", () => {
    const prop = (roomType: RoomType, extra = {}) => ({ ...createEmptyProperty(), roomType, ...extra });
    for (const t of ["원룸", "상가", "사무실"] as RoomType[]) {
      assert.ok(propertyMissingFields(prop(t)).includes("usableArea"), t);
      assert.ok(!propertyMissingFields(prop(t, { usableArea: 8 })).includes("usableArea"), t);
    }
    for (const t of ["토지", "건물"] as RoomType[]) {
      assert.ok(!propertyMissingFields(prop(t)).includes("usableArea"), t);
    }
    assert.ok(propertyMissingFields(prop("아파트", { bathroomCount: undefined })).includes("bathroomCount"));
  });

  it("평형 행은 유형 슬라이드로 연결되고 비대상 유형에는 없다", () => {
    const d = cust("원룸");
    const rows = rowsForSteps(customerReviewRows(d), customerSteps(d));
    assert.equal(rows.find((r) => r.key === "usableArea")?.stepId, "type");
    assert.ok(!customerReviewRows(cust("토지")).some((r) => r.key === "usableArea"));
  });

  it("기존 한 화면 폼 검증은 평형을 강제하지 않는다", () => {
    const legacy = getMissingCustomerFields(
      customerValidationInputFromDraft(cust("원룸"))
    );
    assert.ok(!legacy.includes("usableArea") && !legacy.includes("bathroomCount"));
    assert.ok(!getMissingRequiredFields({ ...createEmptyProperty(), roomType: "원룸" }).includes("usableArea"));
  });

  it("평형이 비어 있으면 최종 등록 행도 막힌다", () => {
    const d = cust("원룸");
    const rows = buildReviewRows(
      rowsForSteps(customerReviewRows(d), customerSteps(d)),
      customerMissingFields(d),
      []
    );
    assert.equal(rows.find((r) => r.key === "usableArea")?.status, "required");
    assert.equal(canRegister(rows), false);
  });
});

describe("월세 매물 필수 월세액 (requireArea)", () => {
  const rent = (extra = {}) => ({
    ...createEmptyProperty(),
    roomType: "원룸" as const,
    dealType: "월세" as const,
    deposit: 1000,
    usableArea: 8,
    ...extra,
  });

  it("월세액이 비어 있거나 0이면 거래 슬라이드를 막고 양수면 통과한다", () => {
    const fields = stepFieldsOf(propertySteps(rent()));
    for (const monthlyRent of [undefined, 0]) {
      const m = propertyMissingFields(rent({ monthlyRent }));
      assert.ok(m.includes("monthlyRent"));
      assert.equal(firstMissingInStep(m, fields, "money"), "monthlyRent");
    }
    const ok = propertyMissingFields(rent({ monthlyRent: 50, maintenanceFee: 0 }));
    assert.ok(!ok.includes("monthlyRent"));
    assert.equal(firstMissingInStep(ok, fields, "money"), null);
  });

  it("확인 화면은 보증금을 유지하고 월세만 입력 필요로 표시한다", () => {
    const p = rent();
    const rows = buildReviewRows(
      rowsForSteps(propertyReviewRows(p), propertySteps(p)),
      propertyMissingFields(p),
      []
    );
    const money = rows.find((r) => r.key === "money");
    const monthly = rows.find((r) => r.key === "monthlyRent");
    assert.equal(money?.status, "filled");
    assert.ok(money?.value.includes("보증금"));
    assert.equal(monthly?.status, "required");
    assert.equal(monthly?.stepId, "money");
    assert.equal(canRegister(rows), false);
  });

  it("월세액을 입력하면 등록 행이 통과한다", () => {
    const p = rent({ monthlyRent: 50 });
    const rows = buildReviewRows(
      rowsForSteps(propertyReviewRows(p), propertySteps(p)),
      propertyMissingFields(p),
      []
    );
    assert.equal(rows.find((r) => r.key === "monthlyRent")?.status, "filled");
  });

  it("매매·전세와 토지·건물은 월세 검사를 받지 않는다", () => {
    for (const dealType of ["매매", "전세"] as const) {
      assert.ok(!propertyMissingFields(rent({ dealType })).includes("monthlyRent"));
      assert.ok(!propertyReviewRows(rent({ dealType })).some((r) => r.key === "monthlyRent"));
    }
    const land = { ...createEmptyProperty(), roomType: "토지" as const, dealType: "월세" as const, deposit: 1 };
    assert.ok(!propertyMissingFields(land).includes("monthlyRent"));
  });

  it("기존 한 화면 폼·기록 편집 검증은 월세액을 강제하지 않는다", () => {
    assert.ok(!getMissingRequiredFields(rent({ monthlyRent: 0 })).includes("monthlyRent"));
  });
});

describe("옵션 있음/없음 토글", () => {
  it("처음에는 선택 없이 칩도 숨긴다", () => {
    assert.deepEqual(optionsToggleState([], ""), { value: "", showChips: false });
    assert.deepEqual(optionsToggleState(undefined, ""), { value: "", showChips: false });
  });

  it("있음을 누르면 아래에 옵션 칩이 나타난다", () => {
    assert.deepEqual(optionsToggleState([], "있음"), { value: "있음", showChips: true });
  });

  it("없음이면 칩을 숨기고 옵션 목록이 비어 있다", () => {
    assert.deepEqual(optionsToggleState([], "없음"), { value: "없음", showChips: false });
  });

  it("선택된 옵션이 있으면 응답과 관계없이 있음으로 보이고 값이 보존된다", () => {
    const options = ["에어컨", "세탁기"];
    assert.deepEqual(optionsToggleState(options, ""), { value: "있음", showChips: true });
    assert.deepEqual(optionsToggleState(options, "없음"), { value: "있음", showChips: true });
    assert.deepEqual(options, ["에어컨", "세탁기"]);
  });

  it("신규 등록은 옵션 있음/없음을 답해야 조건 장을 마칠 수 있다(미확인과 명시적 없음 구분)", () => {
    const p = {
      ...createEmptyProperty(),
      roomType: "원룸" as const,
      dealType: "월세" as const,
      usableArea: 8,
      loanAvailable: "유" as const,
      parkingType: "무" as const,
      elevator: true,
      options: [] as string[],
    };
    const fields = stepFieldsOf(propertySteps(p));
    // 빈 목록 = 아직 확인하지 않음 → 조건 장이 막히고 확인 행도 입력 필요
    assert.equal(firstMissingInStep(propertyMissingFields(p), fields, "conditions"), "options");
    const rowOf = (q: typeof p, opts = {}) =>
      buildReviewRows(
        rowsForSteps(propertyReviewRows(q, opts), propertySteps(q)),
        propertyMissingFields(q, opts),
        []
      ).find((r) => r.key === "options");
    assert.equal(rowOf(p)?.status, "required");
    // 명시적 없음 → 통과하고 "없음"으로 표시
    assert.equal(firstMissingInStep(propertyMissingFields(p, { optionsNone: true }), fields, "conditions"), null);
    assert.equal(rowOf(p, { optionsNone: true })?.status, "filled");
    assert.equal(rowOf(p, { optionsNone: true })?.value, "없음");
    // 옵션을 고르면 자동으로 있음
    const withOpts = { ...p, options: ["에어컨"] };
    assert.equal(firstMissingInStep(propertyMissingFields(withOpts), fields, "conditions"), null);
  });

  it("옵션 질문: 주거용 모든 유형×거래 3종에서 묻고, 비주거는 생략한다", () => {
    const resid: RoomType[] = ["원룸", "투룸", "3룸+", "오피스텔", "아파트"];
    for (const t of resid) {
      for (const deal of ["매매", "전세", "월세"] as const) {
        const p = { ...createEmptyProperty(), roomType: t, dealType: deal, options: [] as string[] };
        assert.ok(propertyConditions(p).some((c) => c.id === "options" && c.required), `${t}/${deal}`);
        assert.ok(propertyMissingFields(p).includes("options"), `${t}/${deal}`);
        assert.ok(!propertyMissingFields(p, { optionsNone: true }).includes("options"), `${t}/${deal}`);
      }
    }
    for (const t of ["상가", "사무실", "토지", "건물"] as RoomType[]) {
      const p = { ...createEmptyProperty(), roomType: t, dealType: "매매" as const, options: [] as string[] };
      assert.ok(!propertyConditions(p).some((c) => c.id === "options"), t);
      assert.ok(!propertyMissingFields(p).includes("options"), t);
    }
  });

  it("옵션 없음은 빈 목록일 때만 유효하고, 옵션을 고르면 없음 응답이 있어도 목록이 우선한다", () => {
    const p = { ...createEmptyProperty(), roomType: "원룸" as const, dealType: "월세" as const };
    assert.ok(!propertyMissingFields({ ...p, options: ["침대"] }, { optionsNone: true }).includes("options"));
    assert.equal(propertyReviewRows({ ...p, options: ["침대"] }, { optionsNone: true }).find((r) => r.key === "options")?.value, "침대");
  });

  it("기존 매물 수정 검증은 저장된 빈 배열을 없음으로 확정하거나 막지 않는다", () => {
    const p = { ...createEmptyProperty(), roomType: "원룸" as const, dealType: "월세" as const, options: [] as string[] };
    assert.ok(!getMissingRequiredFields(p).includes("options"));
    assert.ok(!getMissingRequiredFields(p, { requireArea: true }).includes("options"));
    assert.ok(getMissingRequiredFields(p, { requireOptionsAnswer: true }).includes("options"));
    assert.ok(!getMissingRequiredFields(p, { requireOptionsAnswer: true, optionsNoneConfirmed: true }).includes("options"));
  });
});

describe("확인 화면의 적용 항목만 표시", () => {
  const keys = (rows: { key: string }[]) => rows.map((r) => r.key);
  const draft = (roomType: RoomType, dealType: "매매" | "전세" | "월세", extra = {}) => ({
    ...createCustomerFormDraft(),
    roomType,
    dealType,
    ...extra,
  });
  const visible = (d: ReturnType<typeof draft>) => rowsForSteps(customerReviewRows(d), customerSteps(d));

  it("월세·매매 주거 고객에는 보증보험 행이 없다", () => {
    assert.ok(!keys(visible(draft("원룸", "월세"))).includes("insurance"));
    assert.ok(!keys(visible(draft("원룸", "매매"))).includes("insurance"));
  });

  it("전세 주거 고객은 대출 선택 전후 모두 보증보험 행을 보여준다", () => {
    const empty = buildReviewRows(visible(draft("원룸", "전세")), customerMissingFields(draft("원룸", "전세")), []);
    assert.equal(empty.find((r) => r.key === "insurance")?.status, "required");
    assert.equal(empty.find((r) => r.key === "loan")?.status, "required");
    const picked = draft("원룸", "전세", { loanNeeded: "유", insuranceNeeded: "유" as const });
    const rows = buildReviewRows(visible(picked), customerMissingFields(picked), []);
    assert.equal(rows.find((r) => r.key === "insurance")?.status, "filled");
  });

  it("전세 주거 고객이 보험을 고르지 않으면 조건 장 다음이 막힌다", () => {
    const d = draft("원룸", "전세", { loanNeeded: "유", parkingType: "무", usableArea: 8 });
    const fields = stepFieldsOf(customerSteps(d));
    assert.equal(firstMissingInStep(customerMissingFields(d), fields, "conditions"), "insurance");
    const ok = { ...d, insuranceNeeded: "무" as const, elevatorNeeded: "무" as const };
    assert.equal(firstMissingInStep(customerMissingFields(ok), fields, "conditions"), null);
  });

  it("고객 상가·사무실은 대출·보증보험 행이 없고 토지는 조건 행이 모두 없다", () => {
    for (const t of ["상가", "사무실"] as RoomType[]) {
      const k = keys(visible(draft(t, "전세")));
      assert.ok(!k.includes("loan") && !k.includes("insurance"), t);
      assert.ok(k.includes("parking"), t);
    }
    const land = keys(visible(draft("토지", "매매")));
    for (const k of ["loan", "insurance", "parking", "elevator", "dealType"]) {
      assert.ok(!land.includes(k), k);
    }
    assert.ok(land.includes("money"));
  });

  it("적용되는 미입력 항목은 입력 필요 또는 미입력으로 남는다", () => {
    const d = draft("원룸", "월세");
    const rows = buildReviewRows(visible(d), customerMissingFields(d), []);
    assert.equal(rows.find((r) => r.key === "parking")?.status, "required");
    assert.equal(rows.find((r) => r.key === "elevator")?.status, "required");
    assert.equal(rows.find((r) => r.key === "notes")?.status, "optional");
  });

  it("매물 상가·사무실은 대출·보증보험·옵션 행을 숨기고 토지는 조건 행을 모두 숨긴다", () => {
    const prop = (roomType: RoomType, dealType: "매매" | "전세" | "월세") => ({
      ...createEmptyProperty(),
      roomType,
      dealType,
    });
    const shop = prop("상가", "전세");
    const shopKeys = keys(rowsForSteps(propertyReviewRows(shop), propertySteps(shop)));
    for (const k of ["loan", "insurance", "options"]) assert.ok(!shopKeys.includes(k), k);
    assert.ok(shopKeys.includes("parking"));
    const land = prop("토지", "매매");
    const landKeys = keys(rowsForSteps(propertyReviewRows(land), propertySteps(land)));
    for (const k of ["loan", "insurance", "parking", "elevator", "options", "buildingInfo", "dealType", "moveIn"]) {
      assert.ok(!landKeys.includes(k), k);
    }
  });

  it("매물 건물은 건물 정보·대출·엘리베이터만 보이고 일반 주거는 건물 정보가 없다", () => {
    const b = { ...createEmptyProperty(), roomType: "건물" as const, dealType: "매매" as const };
    const bk = keys(rowsForSteps(propertyReviewRows(b), propertySteps(b)));
    assert.ok(bk.includes("buildingInfo") && bk.includes("loan") && bk.includes("elevator"));
    assert.ok(!bk.includes("parking") && !bk.includes("insurance") && !bk.includes("options"));
    const home = { ...createEmptyProperty(), roomType: "원룸" as const, dealType: "월세" as const };
    assert.ok(!keys(rowsForSteps(propertyReviewRows(home), propertySteps(home))).includes("buildingInfo"));
  });
});

describe("주거 매매·전세·월세의 옵션 표시 유지", () => {
  for (const dealType of ["매매", "전세", "월세"] as const) {
    it(`${dealType}: 옵션 행이 확인 화면에 남고 선택값이 표시된다`, () => {
      const base = {
        ...createEmptyProperty(),
        roomType: "원룸" as const,
        dealType,
        usableArea: 8,
        deposit: 1000,
        monthlyRent: dealType === "월세" ? 50 : 0,
      };
      const build = (options: string[]) => {
        const p = { ...base, options };
        return buildReviewRows(
          rowsForSteps(propertyReviewRows(p), propertySteps(p)),
          propertyMissingFields(p),
          []
        ).find((r) => r.key === "options");
      };
      assert.equal(build([])?.status, "required"); // 신규 등록: 아직 확인하지 않음
      const filled = build(["에어컨", "세탁기"]);
      assert.equal(filled?.status, "filled");
      assert.match(filled?.value ?? "", /에어컨/);
      assert.match(filled?.value ?? "", /세탁기/);
    });
  }

  it("보증금 있는 월세에서 보험 행이 적용되고, 무보증 월세·매매에서는 숨는다", () => {
    const rowKeys = (dealType: "월세" | "매매", deposit: number) => {
      const p = {
        ...createEmptyProperty(),
        roomType: "원룸" as const,
        dealType,
        usableArea: 8,
        deposit,
        monthlyRent: dealType === "월세" ? 50 : 0,
      };
      return rowsForSteps(propertyReviewRows(p), propertySteps(p)).map((r) => r.key);
    };
    assert.ok(rowKeys("월세", 1000).includes("insurance"));
    assert.ok(!rowKeys("월세", 0).includes("insurance"));
    assert.ok(!rowKeys("매매", 1000).includes("insurance"));
    assert.ok(rowKeys("월세", 1000).includes("options"));
  });
});

describe("검증 오류 표시는 검증한 단계에만 적용", () => {
  const fields = { contact: ["name", "phone"], type: ["roomType"], deal: ["deposit"] };
  const missing = ["phone", "roomType", "deposit"];

  it("표시 중인 단계의 누락 필드만 오류로 본다", () => {
    assert.equal(isStepFieldInvalid("contact", fields, missing, "phone"), true);
    assert.equal(isStepFieldInvalid("contact", fields, missing, "roomType"), false);
    assert.equal(isStepFieldInvalid("contact", fields, missing, "name"), false);
  });

  it("검증하지 않은 상태(null)에서는 새 장이 기본 상태다", () => {
    assert.equal(isStepFieldInvalid(null, fields, missing, "roomType"), false);
  });

  it("인테이크 직후 전체 표시(*)는 모든 누락 필드에 적용한다", () => {
    assert.equal(isStepFieldInvalid("*", fields, missing, "deposit"), true);
    assert.equal(isStepFieldInvalid("*", fields, missing, "name"), false);
  });

  it("다른 장으로 옮기면 정리하고, 같은 장 유지(최종 누락 이동 포함)는 보존한다", () => {
    assert.equal(validationStepAfterChange("contact", "type"), null);
    assert.equal(validationStepAfterChange("contact", null), null);
    assert.equal(validationStepAfterChange("deal", "deal"), "deal");
    assert.equal(validationStepAfterChange(null, "type"), null);
  });

  it("신규 매물 슬라이드 검증은 requireArea(평형·화장실·월세)를 포함한다", () => {
    const p = { ...createEmptyProperty(), roomType: "원룸" as const, dealType: "월세" as const, deposit: 1000 };
    const withArea = getMissingRequiredFields(p, { requireArea: true });
    const legacy = getMissingRequiredFields(p);
    assert.ok(withArea.includes("monthlyRent"));
    assert.ok(!legacy.includes("monthlyRent"));
  });
});

describe("무보증 월세 검증·확인 화면", () => {
  const rentProperty = (extra: Partial<ReturnType<typeof createEmptyProperty>> = {}) => ({
    ...createEmptyProperty(),
    roomType: "원룸" as const,
    dealType: "월세" as const,
    deposit: 0,
    monthlyRent: 50,
    ...extra,
  });

  it("매물: 초기값 0·공란은 미입력이고 명시 확정이 있어야 통과한다", () => {
    assert.equal(getMissingRequiredFields(rentProperty(), { requireArea: true }).includes("deposit"), true);
    assert.equal(
      getMissingRequiredFields(rentProperty(), { requireArea: true, noDepositConfirmed: true }).includes("deposit"),
      false
    );
    assert.equal(propertyMissingFields(rentProperty(), { noDeposit: true }).includes("deposit"), false);
    assert.equal(propertyMissingFields(rentProperty()).includes("deposit"), true);
  });

  it("무보증이어도 월세액은 양수여야 하고 매매·전세는 양수 보증금을 요구한다", () => {
    const noRent = rentProperty({ monthlyRent: 0 });
    assert.equal(getMissingRequiredFields(noRent, { noDepositConfirmed: true }).includes("monthlyRent"), true);
    for (const dealType of ["매매", "전세"] as const) {
      const p = rentProperty({ dealType });
      assert.equal(getMissingRequiredFields(p, { requireArea: true, noDepositConfirmed: true }).includes("deposit"), true, dealType);
    }
    // 양수 보증금 월세는 기존 그대로
    assert.equal(getMissingRequiredFields(rentProperty({ deposit: 1000 }), { requireArea: true }).includes("deposit"), false);
  });

  it("전체 확인: 보증금 없음 표시, 확정 전에는 입력 필요", () => {
    const rows = (noDeposit: boolean) => {
      const p = rentProperty();
      return buildReviewRows(
        propertyReviewRows(p, { noDeposit }),
        propertyMissingFields(p, { noDeposit }),
        []
      );
    };
    const confirmed = rows(true).find((r) => r.key === "money");
    assert.equal(confirmed?.value, "보증금 없음");
    assert.equal(confirmed?.status, "filled");
    const unconfirmed = rows(false).find((r) => r.key === "money");
    assert.equal(unconfirmed?.status, "required");
  });

  it("고객 초안: 초기값은 미입력, 보증금 없음 선택·해제·거래 전환·재편집을 구분한다", () => {
    const base = { ...createCustomerFormDraft(), dealType: "월세" as const, roomType: "원룸" as const };
    assert.equal(base.depositNone, false);
    assert.equal(getMissingCustomerFields(customerValidationInputFromDraft(base)).includes("deposit"), true);
    const on = applyCustomerDepositNone(base, true);
    assert.equal(on.depositNone, true);
    assert.equal(getMissingCustomerFields(customerValidationInputFromDraft(on)).includes("deposit"), false);
    assert.equal(getMissingCustomerFields(customerValidationInputFromDraft(on)).includes("depositTo"), false);
    // 0~양수 범위: 상한이 양수면 통과, 상한이 최소보다 작으면 거부
    const range = { ...on, depositSingle: false, depositTo: 2000 };
    assert.equal(getMissingCustomerFields(customerValidationInputFromDraft(range)).includes("depositTo"), false);
    // 해제하면 미입력으로 돌아간다
    const off = applyCustomerDepositNone(on, false);
    assert.equal(getMissingCustomerFields(customerValidationInputFromDraft(off)).includes("deposit"), true);
    // 거래 유형 변경 시 확정 정리
    assert.equal(applyCustomerDealType(on, "전세").depositNone, false);
    assert.equal(applyCustomerDealType(on, "매매").depositNone, false);
    // 월세가 아니면 선택되지 않는다
    assert.equal(applyCustomerDepositNone({ ...base, dealType: "전세" }, true).depositNone, false);
    // 저장된 무보증 월세 고객은 다시 편집·저장할 수 있다
    const saved = createCustomerFormDraft({
      id: "c", name: "n", phone: "01012345678", dealType: "월세", roomType: "원룸",
      deposit: 0, depositTo: 0, depositSingle: true, monthlyRent: 50, monthlyRentTo: 50,
    } as never);
    assert.equal(saved.depositNone, true);
    assert.equal(getMissingCustomerFields(customerValidationInputFromDraft(saved)).includes("deposit"), false);
    // 전세 0은 계속 미입력
    const jeonse0 = { ...base, dealType: "전세" as const, depositNone: true };
    assert.equal(getMissingCustomerFields(customerValidationInputFromDraft(jeonse0)).includes("deposit"), true);
  });

  it("고객 보증금 입력: 공란→0→삭제, 범위 경계, 거래 전환을 구분한다", () => {
    const base = { ...createCustomerFormDraft(), dealType: "월세" as const, roomType: "원룸" as const };
    const missing = (d: typeof base) => getMissingCustomerFields(customerValidationInputFromDraft(d));
    // 공란은 미입력
    assert.equal(missing(base).includes("deposit"), true);
    // 숫자 0 직접 입력 → 명시적 0(통과)
    const zero = applyCustomerDepositInput(base, "from", 0, true);
    assert.equal(zero.depositNone, true);
    assert.equal(missing(zero).includes("deposit"), false);
    // 삭제(공란) → 다시 미입력
    const cleared = applyCustomerDepositInput(zero, "from", 0, false);
    assert.equal(cleared.depositNone, false);
    assert.equal(missing(cleared).includes("deposit"), true);
    // 양수 입력은 확정을 해제
    assert.equal(applyCustomerDepositInput(zero, "from", 1000, false).depositNone, false);
    // 범위: 부터 0 + 까지 공란 → 까지 미입력, 까지 명시적 0 → 통과, 까지 양수 → 통과
    const range = { ...applyCustomerDepositInput({ ...base, depositSingle: false }, "from", 0, true) };
    assert.equal(missing(range).includes("depositTo"), true);
    const toZero = applyCustomerDepositInput(range, "to", 0, true);
    assert.equal(toZero.depositToNone, true);
    assert.equal(missing(toZero).includes("depositTo"), false);
    assert.equal(missing(applyCustomerDepositInput(toZero, "to", 0, false)).includes("depositTo"), true);
    assert.equal(missing(applyCustomerDepositInput(range, "to", 3000, false)).includes("depositTo"), false);
    // 거래 전환·전세 0은 확정이 아니다
    assert.equal(applyCustomerDealType(zero, "전세").depositNone, false);
    assert.equal(applyCustomerDealType(toZero, "전세").depositToNone, false);
    assert.equal(applyCustomerDepositInput({ ...base, dealType: "전세" }, "from", 0, true).depositNone, false);
  });

  it("고객 확인 화면: 무보증 월세 금액 행", () => {
    const draft = { ...applyCustomerDepositNone({ ...createCustomerFormDraft(), dealType: "월세" as const, roomType: "원룸" as const, monthlyRent: 50, monthlyRentTo: 50 }, true) };
    const money = customerReviewRows(draft).find((r) => r.key === "money");
    assert.match(money?.value ?? "", /보증금 없음/);
  });
});

describe("구조 주소 — 자동 입력→확인→저장", () => {
  const base = () => ({
    ...createEmptyProperty(),
    roomType: "원룸" as const,
    address: "서울 강남구 역삼동 123-4",
  });

  it("주소 슬라이드를 거치지 않은 자동 입력도 구조 주소로 변환한다", () => {
    const applied = { ...base(), buildingName: "힐스테이트", roomNo: "101동 1202호" };
    const synced = syncUnitAddress(applied as typeof applied & { unitAddress?: PropertyUnitAddress });
    assert.equal(synced.unitAddress?.dongMode, "dong");
    assert.equal(synced.unitAddress?.dong, "101");
    assert.equal(synced.unitAddress?.ho, "1202");
    assert.equal(propertyUnitError(synced), null);
    // 확인 화면 값은 기존 합성 문자열과 일치한다
    const c = composeUnitAddress(synced.unitAddress!);
    assert.equal(c.roomNo, "101동 1202호");
  });

  it("사용자가 확정한 구조 값은 같은 표시 문자열이면 다시 만들지 않는다", () => {
    const unit: PropertyUnitAddress = { ...defaultUnitAddress(), dongMode: "single", ho: "101" };
    const c = composeUnitAddress(unit);
    const p = { ...base(), ...c, unitAddress: unit };
    assert.equal(syncUnitAddress(p), p);
  });

  it("구조 대상의 unitAddress 누락은 최종 등록을 막고 주소 행이 입력 필요다", () => {
    const p = base();
    assert.ok(propertyUnitError(p));
    const missing = propertyMissingFields(p, { requireUnit: true });
    assert.ok(missing.includes("unitAddress"));
    const rows = buildReviewRows(propertyReviewRows(p), missing, []);
    assert.equal(rows.find((r) => r.key === "address")?.status, "required");
    assert.ok(firstBlockedRow(rows));
    // 기존 한 화면 폼 등 옵션 없는 호출은 영향을 받지 않는다
    assert.ok(!propertyMissingFields(p).includes("unitAddress"));
  });

  it("가져온 주소의 동 미확인은 확인 전까지 막고, 단일 건물로 확인하면 풀린다", () => {
    const imported = syncUnitAddress({ ...base(), buildingName: "", roomNo: "101호" } as ReturnType<typeof base> & { unitAddress?: PropertyUnitAddress });
    assert.equal(imported.unitAddress?.dongMode, "unset");
    assert.ok(propertyMissingFields(imported, { requireUnit: true }).includes("unitAddress"));
    const confirmed = {
      ...imported,
      unitAddress: { ...imported.unitAddress!, dongMode: "single" as const },
    };
    assert.equal(propertyUnitError(confirmed), null);
    assert.ok(!propertyMissingFields(confirmed, { requireUnit: true }).includes("unitAddress"));
  });

  it("지상/지하 충돌은 해결 전까지 막고 호실 키를 만들지 않는다", () => {
    const parsed = normalizeHoInput("B101", "above", true);
    assert.equal(parsed.conflict, true);
    const conflicted: PropertyUnitAddress = {
      ...defaultUnitAddress(),
      dongMode: "single",
      ho: parsed.ho,
      floorKind: "above",
      floorConflict: true,
    };
    const p = { ...base(), unitAddress: conflicted };
    assert.ok(propertyUnitError(p));
    assert.equal(unitAddressKey(p.address, conflicted), null);
    // 지하로 정리하면 풀리고 올바른 키가 생긴다
    const fixed = { ...conflicted, floorKind: "basement" as const, floorConflict: false };
    assert.equal(propertyUnitError({ ...p, unitAddress: fixed }), null);
    assert.ok(unitAddressKey(p.address, fixed)?.endsWith("|B|101"));
  });

  it("토지·건물과 기존 자유 입력은 구조 주소를 요구하지 않는다", () => {
    for (const roomType of ["토지", "건물"] as const) {
      const p = { ...base(), roomType };
      assert.equal(propertyUnitError(p), null);
      assert.ok(!propertyMissingFields(p, { requireUnit: true }).includes("unitAddress"));
      const withUnit = syncUnitAddress({ ...p, unitAddress: defaultUnitAddress() });
      assert.equal(withUnit.unitAddress, undefined);
    }
  });

  it("syncUnitAddress 는 구조 변환과 표시 문자열(buildingName·roomNo)을 함께 갱신해 반환한다", () => {
    const input = { ...base(), buildingName: "OO빌라", roomNo: "B101호" };
    const out = syncUnitAddress(input as typeof input & { unitAddress?: PropertyUnitAddress });
    assert.equal(out.unitAddress?.floorKind, "basement");
    assert.equal(out.unitAddress?.ho, "101");
    // 표시 문자열도 구조에서 다시 만든 값으로 갱신된다 (B101호 → 지하 101호)
    assert.equal(out.roomNo, "지하 101호");
    assert.equal(out.buildingName, "OO빌라");
    const c = composeUnitAddress(out.unitAddress!);
    assert.equal(out.roomNo, c.roomNo);
    assert.equal(out.buildingName, c.buildingName);
    // 다시 동기화해도 같은 객체(확정 구조 보존)
    assert.equal(syncUnitAddress(out), out);
  });

  it("이미 확정한 구조가 있으면 표시 문자열이 같을 때 반환 객체의 구조 값을 바꾸지 않는다", () => {
    const unit: PropertyUnitAddress = {
      ...defaultUnitAddress(),
      dongMode: "dong",
      dong: "A",
      ho: "7",
    };
    const p = { ...base(), ...composeUnitAddress(unit), unitAddress: unit };
    const out = syncUnitAddress(p);
    assert.equal(out, p);
    assert.equal(out.unitAddress, unit);
  });
});

describe("옵션 응답 상태 정리(8-21-1 보완, 소스 계약)", () => {
  it("비주거 유형으로 바뀌면 응답을 비우고, 칩을 고르면 응답은 있음이 된다", async () => {
    const { readFileSync } = await import("node:fs");
    const flow = readFileSync("src/components/PropertyRegistrationFlow.tsx", "utf8");
    assert.match(flow, /propertyAmenities\(property\)\.options/);
    assert.match(flow, /if \(!optionsApplicable\) setOptionsAnswer\(""\)/);
    const editor = readFileSync("src/components/PropertyEditor.tsx", "utf8");
    assert.match(editor, /key === "options" && next\.length > 0\) setOptionsAnswer\("있음"\)/);
  });
});

describe("등록 미선택 흰색 표면(8-21-2)", () => {
  it("미선택 색은 CSS 변수로 열려 있고 기본값은 기존 회색이라 등록 밖 화면은 그대로다", async () => {
    const { idleSurfaceClass, idleChoiceClass, idleControlClass, registrationSurfaceClass } = await import("./uiInvalid.ts");
    assert.match(idleSurfaceClass, /var\(--idle-surface,var\(--color-gray-50\)\)/);
    assert.match(idleChoiceClass, /var\(--idle-surface,var\(--color-gray-100\)\)/);
    assert.match(idleChoiceClass, /var\(--idle-border,transparent\)/); // 등록 밖은 테두리 투명
    assert.match(idleControlClass, /var\(--idle-surface,var\(--color-gray-100\)\)/);
    // 등록 스코프에서만 흰색 + 연한 회색 테두리
    assert.match(registrationSurfaceClass, /--idle-surface:#fff/);
    assert.match(registrationSurfaceClass, /--idle-border:var\(--color-gray-200\)/);
  });

  it("스코프는 등록 화면 루트(편집기·스테퍼·고객 폼)에만 적용한다", async () => {
    const { readFileSync } = await import("node:fs");
    for (const f of ["PropertyEditor", "RegistrationStepper"]) {
      assert.match(readFileSync(`src/components/${f}.tsx`, "utf8"), /registrationSurfaceClass/, f);
    }
    // 고객 등록·수정은 RegLook 이 같은 변수(미입력·disabled)를 새 디자인 색으로 정한다
    const look = readFileSync("src/components/reg-look.css", "utf8");
    for (const name of ["surface", "border", "disabled", "disabled-filled", "disabled-border", "disabled-text", "disabled-opacity"]) {
      assert.match(look, new RegExp(`--idle-${name}: `), name);
    }
    assert.match(readFileSync("src/components/CustomerRegistrationFlow.tsx", "utf8"), /<RegLook page/);
    assert.match(readFileSync("src/app/customers/[id]/page.tsx", "utf8"), /<RegLook>\s*<CustomerForm/);
    // 공통 컴포넌트 자체는 스코프를 켜지 않는다(회원가입·계정 등 다른 화면 영향 방지)
    for (const f of ["ui/Input", "OptionToggle", "ui/Card", "ui/Modal"]) {
      assert.doesNotMatch(readFileSync(`src/components/${f}.tsx`, "utf8"), /registrationSurfaceClass/, f);
    }
  });

  it("입력·선택 완료(파랑)·오류(빨강)·포커스·disabled 는 흰색 표면보다 우선한다", async () => {
    const { readFileSync } = await import("node:fs");
    const input = readFileSync("src/components/ui/Input.tsx", "utf8");
    // 흰색은 오류·값 있음이 아닐 때만 붙는다
    assert.match(input, /\? invalidInputClass\s*:\s*hasValue && useFilledStyle\s*\?\s*filledClass\s*:\s*idleSurfaceClass/);
    assert.match(input, /focus:bg-white/);
    // 실제 disabled 배경은 미입력(idleSurfaceClass)에만 — 오류·값 있음 색을 전역으로 덮지 않는다
    const { idleSurfaceClass } = await import("./uiInvalid.ts");
    assert.match(idleSurfaceClass, /disabled:bg-\[color:var\(--idle-disabled,var\(--color-gray-50\)\)\]/);
    const toggle = readFileSync("src/components/OptionToggle.tsx", "utf8");
    assert.match(toggle, /bg-\[#3182F6\]/); // 선택 파랑
    assert.match(toggle, /invalidControlClass/); // 필수 누락 빨강
    assert.match(toggle, /cursor-not-allowed opacity-\[var\(--idle-disabled-opacity,0\.5\)\]/); // disabled 표시 유지(등록 밖은 기존 0.5)
  });
});

describe("등록 미선택 흰색·비활성 보완(8-21-2 보완)", () => {
  const read = async (p: string) => (await import("node:fs")).readFileSync(p, "utf8");

  it("거래종류·방/화장실·유형·건물·지목·선호 위치·주소 선택기의 미선택 회색을 스코프 토큰으로 바꿨다", async () => {
    for (const f of [
      "DealTypeToggle", "RoomBathCountFields", "InlineChoice", "ModalChoice",
      "LandCategoryPicker", "PreferredLocationPicker", "SeoulAddressField",
    ]) {
      const src = await read(`src/components/${f}.tsx`);
      assert.doesNotMatch(src, /"bg-gray-100 text-gray-\d+"/, `${f}: 미선택 gray-100 잔존`);
      assert.match(src, /idleChoiceClass/, f);
      assert.match(src, /bg-\[#3182F6\]/, `${f}: 활성 파랑 유지`);
    }
  });

  it("선택 버튼 크기 유지 — 활성은 투명 테두리, 미선택은 스코프 밖에서 투명 테두리", async () => {
    const { idleChoiceClass } = await import("./uiInvalid.ts");
    assert.match(idleChoiceClass, /^border border-\[color:var\(--idle-border,transparent\)\]/);
    const toggle = await read("src/components/DealTypeToggle.tsx");
    assert.match(toggle, /border border-transparent bg-\[#3182F6\]/);
  });

  it("실제 disabled 는 등록 스코프에서 값이 있어도 회색·진한 글자·흐림 없음이 우선한다", async () => {
    const { registrationSurfaceClass } = await import("./uiInvalid.ts");
    for (const t of ["--idle-disabled-filled", "--idle-disabled-border", "--idle-disabled-text", "--idle-disabled-opacity:1"]) {
      assert.ok(registrationSurfaceClass.includes(t), t);
    }
    const css = await read("src/app/globals.css");
    // 채움 !important 규칙 뒤에 같은 우선순위로 두어 변수가 있을 때만 이긴다
    const filledAt = css.indexOf("input.input-field-filled:not(:focus),");
    const disabledAt = css.indexOf("input.input-field-filled:disabled");
    assert.ok(filledAt >= 0 && disabledAt > filledAt);
    assert.match(css, /input\.input-field-filled:disabled[\s\S]*?var\(--idle-disabled-filled, #3182f6\) !important/);
    assert.match(css, /input\.input-identity-filled:disabled[\s\S]*?var\(--idle-disabled-filled, #03b26c\) !important/);
    const toggle = await read("src/components/OptionToggle.tsx");
    assert.match(toggle, /opacity-\[var\(--idle-disabled-opacity,0\.5\)\]/);
    assert.match(toggle, /disabled:bg-\[color:var\(--idle-disabled-filled,#3182F6\)\]/);
  });

  it("등록 외 화면 기본값은 기존 색 그대로 — 변수 기본값이 기존 파랑·초록·회색이다", async () => {
    const css = await read("src/app/globals.css");
    assert.match(css, /--idle-disabled-border, #3182f6/);
    assert.match(css, /--idle-disabled-text, #fff/);
    const { registrationSurfaceClass } = await import("./uiInvalid.ts");
    const input = await read("src/components/ui/Input.tsx");
    assert.doesNotMatch(input, /registrationSurfaceClass/);
    assert.ok(registrationSurfaceClass.length > 0);
  });
});

describe("등록 미선택 흰색 최종 마무리(8-21-2 최종)", () => {
  const read = async (p: string) => (await import("node:fs")).readFileSync(p, "utf8");

  it("disabled+filled 는 같은 important 계층의 :disabled 유틸로 우선하고 기본 fallback 은 기존 파랑·초록이다", async () => {
    const { filledInputClass, filledIdentityInputClass } = await import("./uiInvalid.ts");
    assert.match(filledInputClass, /!bg-\[color:var\(--pick,#3182F6\)\]/); // 고객 등록·수정 밖은 기존 파랑 유지
    assert.match(filledInputClass, /disabled:!bg-\[color:var\(--idle-disabled-filled,#3182F6\)\]/);
    assert.match(filledInputClass, /disabled:!text-\[color:var\(--idle-disabled-text,#fff\)\]/);
    assert.match(filledInputClass, /disabled:!border-\[color:var\(--idle-disabled-border,#3182F6\)\]/);
    assert.match(filledIdentityInputClass, /!bg-\[color:var\(--pick,#03B26C\)\]/);
    assert.match(filledIdentityInputClass, /disabled:!bg-\[color:var\(--idle-disabled-filled,#03B26C\)\]/);
  });

  it("disabled+invalid OptionToggle 는 등록 스코프에서 회색, 기본 fallback 은 기존 빨강이다", async () => {
    const toggle = await read("src/components/OptionToggle.tsx");
    assert.match(toggle, /invalidControlClass\} disabled:border-\[color:var\(--idle-disabled-border,var\(--color-red-400\)\)\]/);
    assert.match(toggle, /disabled:bg-\[color:var\(--idle-disabled,var\(--color-red-50\)\)\]/);
  });

  it("PropertyEditor 는 명시 prop 일 때만 등록 스코프를 켜고 일정 호출은 기본값(기존 스타일)이다", async () => {
    const editor = await read("src/components/PropertyEditor.tsx");
    assert.match(editor, /registrationSurface\?: boolean/);
    assert.match(editor, /registrationSurface = false/);
    assert.match(editor, /registrationSurface \? registrationSurfaceClass : ""/);
    for (const f of [
      "src/components/PropertyRegistrationFlow.tsx",
      "src/app/properties/new/page.tsx",
      "src/app/properties/[id]/page.tsx",
    ]) {
      assert.match(await read(f), /registrationSurface/, f);
    }
    for (const f of ["src/app/schedules/new/page.tsx", "src/app/schedules/[id]/page.tsx"]) {
      assert.doesNotMatch(await read(f), /registrationSurface/, f);
    }
  });
});

describe("임대희망일 단일/기간 구분(8-21-3)", () => {
  const read = async (p: string) => (await import("node:fs")).readFileSync(p, "utf8");

  it("기간 피커는 단일 확정을 허용한 호출부에서만 시작일 한 개를 확정한다", async () => {
    const src = await read("src/components/DateRangePicker.tsx");
    assert.match(src, /canConfirmDateRange\(nextFrom, nextTo, optionalTo\)/);
    assert.match(src, /singleWhenNoEnd = false/);
    assert.match(src, /confirmTo = singleWhenNoEnd && !draftTo \? draftFrom : draftTo/);
    assert.match(src, /canConfirmDateRange\(draftFrom, confirmTo, optionalTo\)/);
    assert.doesNotMatch(src, /nextTo \|\| nextFrom/);
    assert.match(src, /기간 · 시작일 선택/);
    assert.match(src, /기간 · 종료일 선택/);
    assert.match(src, /종료일을 선택하면 완료할 수 있어요/);
    assert.match(src, /optionalTo && step === "to"/); // 기존 optionalTo 의미 유지
  });

  it("매물·고객 호출부는 단일/기간 문구를 구분하고 저장 모델은 그대로다", async () => {
    const editor = await read("src/components/PropertyEditor.tsx");
    const fields = await read("src/components/CustomerFormFields.tsx");
    assert.match(editor, /placeholder="단일 날짜 선택"/);
    assert.match(editor, /placeholder="기간 선택 \(시작일 ~ 종료일\)"/);
    assert.match(fields, /placeholder="기간 선택 \(시작일 ~ 종료일\)"/);
    assert.match(fields, /singleWhenNoEnd=\{part === "moveIn"\}/);
    assert.doesNotMatch(editor, /singleWhenNoEnd/);
    assert.match(editor, /moveInNegotiable: true,\s+moveInVacant: false/);
  });
});

describe("11-a 매매 고객 주차 제외", () => {
  const SALE_TYPES = ["원룸", "투룸", "3룸+", "오피스텔", "아파트", "상가", "사무실"] as const;
  for (const room of SALE_TYPES) {
    it(`${room} 매매: 조건 질문·확인 행·필수에서 주차가 빠진다`, () => {
      const d = draftOf(room, "매매");
      assert.ok(!customerConditions(room, "매매").some((c) => c.id === "parking"));
      assert.ok(!visibleCustomerConditions(d).includes("parking"));
      assert.ok(!customerMissingFields(d).includes("parking"));
      assert.ok(!customerReviewRows(d).some((r) => r.key === "parking"));
    });
  }
  it("주거 매매는 대출 → 엘리베이터 → 옵션, 상가·사무실 매매는 엘리베이터만", () => {
    assert.deepEqual(customerConditions("아파트", "매매").map((c) => c.id), ["loan", "elevator", "options"]);
    assert.deepEqual(customerConditions("상가", "매매").map((c) => c.id), ["elevator"]);
    assert.deepEqual(customerConditions("사무실", "매매").map((c) => c.id), ["elevator"]);
  });
  it("토지는 조건 카드를 거치지 않고 건물은 엘리베이터만(기존 유지)", () => {
    assert.ok(!ids(customerSteps(draftOf("토지", "매매"))).includes("conditions"));
    assert.deepEqual(customerConditions("건물", "매매").map((c) => c.id), ["elevator"]);
  });
  for (const deal of ["월세", "전세"] as const) {
    it(`${deal}는 주차가 필수로 남는다`, () => {
      const d = draftOf("원룸", deal);
      assert.ok(customerConditions("원룸", deal).some((c) => c.id === "parking" && c.required));
      assert.ok(customerMissingFields(d).includes("parking"));
      assert.ok(customerReviewRows(d).some((r) => r.key === "parking"));
    });
  }
  it("거래 미정은 기존처럼 주차를 묻는다", () => {
    assert.ok(customerConditions("원룸", "").some((c) => c.id === "parking"));
  });
  it("매매는 주차 빈 값으로도 진행을 막지 않는다(조건 단계 누락 없음)", () => {
    const d = { ...draftOf("아파트", "매매"), loanNeeded: "무" as const, elevatorNeeded: "무" as const };
    const stepFields = stepFieldsOf(customerSteps(d));
    assert.equal(firstMissingInStep(customerMissingFields(d), stepFields, "conditions") ?? null, null);
  });
});


describe("PLAN 16 공통 등록 확인", () => {
  it("인식 확인 표시와 필수 누락 우선, 수정 완료 후 해당 단계만 해제", () => {
    const rows = buildReviewRows(defs, ["fb"], ["d"], ["a", "b"]);
    assert.deepEqual(rows.map(r => r.status), ["check", "required", "optional", "reselect"]);
    assert.equal(firstBlockedRow(rows)?.key, "b");
    assert.equal(firstBlockedRow(buildReviewRows(defs, [], [], ["a"]))?.key, "a");
    assert.deepEqual(confirmReselect(["a", "d"], defs, "s1"), ["d"]);
  });

  it("메시지/사진 거래종류 및 조건 충돌만 표시하고 명시한 추가내용은 별도 처리", async () => {
    const { detectIntakeReviewConflicts } = await import("./intakeParse.ts");
    const mixed = detectIntakeReviewConflicts("아파트 매매 3억 전세 2억 대출 필요 대출 불필요", "customer");
    assert.ok(mixed.includes("dealType")); assert.ok(mixed.includes("money")); assert.ok(mixed.includes("loan"));
    assert.deepEqual(detectIntakeReviewConflicts("아파트 월세 보증금 1000 월세 50 추가내용: 전세도 고려", "customer"), []);
    assert.ok(detectIntakeReviewConflicts("매매가 3억 매매가 4억", "property").includes("money"));
    assert.ok(detectIntakeReviewConflicts("옵션 없음 옵션 에어컨", "property").includes("options"));
    assert.ok(detectIntakeReviewConflicts("고객 010-1234-5678 010-2345-6789", "customer").includes("phone"));
  });

  it("명시하지 않은 방·화장실 및 옵션은 기본값으로 확정하지 않는다", async () => {
    const { parseIntakeText } = await import("./intakeParse.ts");
    const { applyCustomerRegistrationIntake, applyPropertyRegistrationIntake } = await import("./registrationIntake.ts");
    const customer = applyCustomerRegistrationIntake(createCustomerFormDraft(), parseIntakeText("아파트 매매 3억", "customer", new Date(), "text", { explicitCountsOnly: true }));
    assert.equal(customer.roomCount, 0); assert.equal(customer.bathroomCount, 0);
    assert.ok(customerMissingFields(customer).includes("roomCount"));
    const property = applyPropertyRegistrationIntake(createEmptyProperty(), parseIntakeText("투룸 매매 3억", "property", new Date(), "text", { explicitCountsOnly: true }));
    assert.equal(property.roomCount, 2); assert.equal(property.bathroomCount, undefined);
    assert.ok(propertyMissingFields(property, { optionsNone: false }).includes("options"));
    assert.equal(propertyReviewRows(property, { optionsNone: false }).find(r => r.key === "options")?.value, "");
  });

  it("미인식 원문은 실패 처리하고 명시된 추가내용은 인정한다", async () => {
    const { hasRecognizedRegistrationIntake } = await import("./registrationIntake.ts");
    assert.equal(hasRecognizedRegistrationIntake({ options: [], notes: "??" }, "??"), false);
    assert.equal(hasRecognizedRegistrationIntake({ options: [], notes: "남향" }, "추가내용: 남향"), true);
    assert.equal(hasRecognizedRegistrationIntake({ options: [], notes: "", optionsNone: true }, "옵션 없음"), true);
  });

  it("AI로 보완한 항목과 저신뢰 사진만 확인 대상으로 표시", async () => {
    const { aiReviewKeys } = await import("./registrationIntake.ts");
    const { resolveIntakeWithAi } = await import("./intakeAiClient.ts");
    const before = { options: [], notes: "", dealType: "월세" as const };
    assert.deepEqual(aiReviewKeys(before, { ...before, monthlyRent: 50 }, "property"), ["monthlyRent"]);
    const raw = "원룸 월세 보증금 1000 월세 50";
    const message = await resolveIntakeWithAi({ raw, source: "message", kind: "customer" });
    const photo = await resolveIntakeWithAi({ raw, source: "photo", kind: "customer", ocrConfidence: 45 });
    assert.equal(message.recognized, true); assert.equal(photo.recognized, true);
    assert.deepEqual(message.parsed, photo.parsed);
    assert.ok(photo.reviewKeys.includes("money")); assert.ok(photo.reviewKeys.includes("roomType"));
    assert.ok(!message.reviewKeys.includes("money"));
  });
});
