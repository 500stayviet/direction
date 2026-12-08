import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildReviewRows,
  canRegister,
  confirmReselect,
  firstBlockedRow,
  firstMissingInStep,
  nextReselectKeys,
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
  propertyReviewRows,
  propertyMissingFields,
  propertySteps,
  buildingInfoSummary,
  rowsForSteps,
  stepFieldsOf,
} from "./registrationReview.ts";
import type { RoomType } from "./types.ts";
import { createCustomerFormDraft } from "./customerFormDraft.ts";
import { createEmptyProperty } from "./constants.ts";

const defs: ReviewRowDef[] = [
  { key: "a", label: "A", stepId: "s1", value: "x", fieldKeys: ["fa"] },
  { key: "b", label: "B", stepId: "s2", value: "", fieldKeys: ["fb"] },
  { key: "c", label: "C", stepId: "s2", value: "", fieldKeys: [] },
  { key: "d", label: "D", stepId: "s3", value: "y", fieldKeys: [] },
];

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
  it("원룸 전세는 대출·보증보험·주차·엘리베이터를 모두 거친다", () => {
    assert.deepEqual(ids(customerSteps(draftOf("원룸", "전세"))), [
      "name", "phone", "type", "deal", "money", "location", "moveIn",
      "loan", "insurance", "parking", "elevator", "memo",
    ]);
  });

  it("토지는 거래종류·입주일·대출·주차·엘리베이터를 생략한다", () => {
    assert.deepEqual(ids(customerSteps(draftOf("토지", "매매"))), [
      "name", "phone", "type", "money", "location", "memo",
    ]);
  });

  it("건물 매수 고객은 입주 희망일을 유지하고 대출·주차는 생략한다", () => {
    const list = ids(customerSteps(draftOf("건물", "매매")));
    assert.ok(list.includes("moveIn"));
    assert.ok(list.includes("elevator"));
    assert.ok(!list.includes("deal") && !list.includes("loan") && !list.includes("parking"));
  });

  it("상가는 대출·보증보험을 생략하고 주차는 유지한다", () => {
    const list = ids(customerSteps(draftOf("상가", "전세")));
    assert.ok(!list.includes("loan") && !list.includes("insurance"));
    assert.ok(list.includes("parking"));
  });

  it("매매·월세는 보증보험을 생략한다", () => {
    assert.ok(!ids(customerSteps(draftOf("원룸", "월세"))).includes("insurance"));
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
    assert.equal(stepCounter(ids(steps), "money")?.total, 6);
  });
});

describe("매물 단계 생략", () => {
  const pOf = (roomType: RoomType, dealType: "매매" | "전세" | "월세" | undefined) => ({
    ...createEmptyProperty(),
    roomType,
    dealType,
  });

  it("토지는 거래종류·입주일·대출·주차·엘리베이터를 생략한다", () => {
    assert.deepEqual(ids(propertySteps(pOf("토지", "매매"))), [
      "contact", "type", "money", "address", "memo",
    ]);
  });

  it("건물은 입주일을 생략하되 필수 대출·엘리베이터를 유지한다", () => {
    const list = ids(propertySteps(pOf("건물", "매매")));
    assert.ok(!list.includes("moveIn") && !list.includes("deal"));
    assert.ok(list.includes("loan") && list.includes("elevator"));
  });

  it("아파트는 엘리베이터를, 상가는 대출을 생략한다", () => {
    assert.ok(!ids(propertySteps(pOf("아파트", "전세"))).includes("elevator"));
    assert.ok(!ids(propertySteps(pOf("상가", "월세"))).includes("loan"));
  });

  it("전세 원룸은 보증보험을 거친다", () => {
    assert.ok(ids(propertySteps(pOf("원룸", "전세"))).includes("insurance"));
    assert.ok(!ids(propertySteps(pOf("원룸", "월세"))).includes("insurance"));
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
    assert.equal(rows.find((r) => r.key === "name")?.status, "required");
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
    assert.ok(marks.includes("dealType") && marks.includes("money") && marks.includes("loan"));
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

describe("매물 옵션·건물 정보 슬라이드", () => {
  const pOf = (roomType: RoomType, dealType: "매매" | "전세" | "월세") => ({
    ...createEmptyProperty(),
    roomType,
    dealType,
  });

  it("주거 매물은 옵션만, 건물은 건물 정보만, 토지는 둘 다 생략한다", () => {
    const home = ids(propertySteps(pOf("원룸", "월세")));
    assert.ok(home.includes("options") && !home.includes("buildingInfo"));
    const building = ids(propertySteps(pOf("건물", "매매")));
    assert.ok(building.includes("buildingInfo") && !building.includes("options"));
    const land = ids(propertySteps(pOf("토지", "매매")));
    assert.ok(!land.includes("options") && !land.includes("buildingInfo"));
  });

  it("상가·사무실은 옵션을 생략한다", () => {
    assert.ok(!ids(propertySteps(pOf("상가", "월세"))).includes("options"));
  });

  it("옵션·건물 정보는 메모 앞의 별도 단계이고 확인 행도 따로 보인다", () => {
    const b = pOf("건물", "매매");
    const list = ids(propertySteps(b));
    assert.equal(list[list.length - 1], "memo");
    assert.ok(list.indexOf("buildingInfo") < list.indexOf("memo"));
    const rows = rowsForSteps(propertyReviewRows(b), propertySteps(b));
    assert.equal(rows.find((r) => r.key === "buildingInfo")?.stepId, "buildingInfo");
    assert.equal(rows.some((r) => r.key === "options"), false);
    const home = pOf("원룸", "월세");
    const homeRows = rowsForSteps(propertyReviewRows(home), propertySteps(home));
    assert.equal(homeRows.find((r) => r.key === "options")?.stepId, "options");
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

  it("옵션 값이 있으면 확인 행에 표시한다", () => {
    const p = { ...pOf("원룸", "월세"), options: ["에어컨", "세탁기"] };
    assert.equal(propertyReviewRows(p).find((r) => r.key === "options")?.value, "에어컨, 세탁기");
  });
});
