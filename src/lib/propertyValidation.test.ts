import assert from "node:assert/strict";
import { describe, it, test } from "node:test";
import { createEmptyProperty } from "./constants.ts";
import {
  findPropertiesValidationIssue,
  getMissingRequiredFields,
  isSavedNoDepositRental,
} from "./propertyValidation.ts";

describe("propertyValidation 건물 종류", () => {
  it("건물 매물은 건물 종류가 빠지면 필수", () => {
    const missing = getMissingRequiredFields({
      ...createEmptyProperty(),
      roomType: "건물",
      dealType: "매매",
      deposit: 10000,
      elevator: true,
    });
    assert.ok(missing.includes("buildingKind"));
  });

  it("건물 종류를 고르면 해당 필드는 통과", () => {
    const missing = getMissingRequiredFields({
      ...createEmptyProperty(),
      roomType: "건물",
      buildingKind: "근생건물",
      dealType: "매매",
      deposit: 10000,
      loanAvailable: "유",
      elevator: true,
    });
    assert.equal(missing.includes("buildingKind"), false);
    assert.equal(missing.includes("loan"), false);
  });

  it("건물 매물은 대출 유무가 필수", () => {
    const missing = getMissingRequiredFields({
      ...createEmptyProperty(),
      roomType: "건물",
      buildingKind: "근생건물",
      dealType: "매매",
      deposit: 10000,
      elevator: true,
    });
    assert.ok(missing.includes("loan"));
  });

  it("원룸은 건물 종류를 묻지 않는다", () => {
    const missing = getMissingRequiredFields({
      ...createEmptyProperty(),
      roomType: "원룸",
      roomCount: 1,
      bathroomCount: 1,
    });
    assert.equal(missing.includes("buildingKind"), false);
  });
});

describe("propertyValidation 주차·엘베 생략", () => {
  it("아파트 매매는 주차·엘베 미입력도 통과", () => {
    const missing = getMissingRequiredFields({
      ...createEmptyProperty(),
      roomType: "아파트",
      roomCount: 3,
      bathroomCount: 1,
      dealType: "매매",
      deposit: 50000,
      loanAvailable: "유",
    });
    assert.ok(!missing.includes("parking"));
    assert.ok(!missing.includes("elevator"));
  });

  it("원룸 매매는 주차 생략·엘베는 필수", () => {
    const missing = getMissingRequiredFields({
      ...createEmptyProperty(),
      roomType: "원룸",
      roomCount: 1,
      bathroomCount: 1,
      dealType: "매매",
      deposit: 10000,
      loanAvailable: "유",
    });
    assert.ok(!missing.includes("parking"));
    assert.ok(missing.includes("elevator"));
  });
});

describe("매물별 무보증 확정 상태(일정 등 복수 매물)", () => {
  const rent = (id: string, extra: Record<string, unknown> = {}) => ({
    ...createEmptyProperty(),
    id,
    address: "서울특별시 강동구 천호동 1-1",
    tenantPhone: "010-1234-5678",
    roomType: "원룸" as const,
    dealType: "월세" as const,
    deposit: 0,
    monthlyRent: 50,
    moveInVacant: true,
    loanAvailable: "유" as const,
    parkingType: "무" as const,
    elevator: false,
    ...extra,
  });
  const issueFields = (props: ReturnType<typeof rent>[], ids?: Record<string, boolean>) =>
    findPropertiesValidationIssue(props, ids ? { noDepositConfirmedById: ids } : undefined)?.fields ?? [];

  it("공란 0은 미입력이고 같은 매물의 명시적 0만 통과한다", () => {
    const p = rent("a");
    assert.equal(issueFields([p]).includes("deposit"), true);
    assert.equal(issueFields([p], {}).includes("deposit"), true);
    assert.equal(issueFields([p], { a: false }).includes("deposit"), true);
    assert.equal(issueFields([p], { a: true }).includes("deposit"), false);
  });

  it("복수 매물: 확정한 매물만 통과하고 다른 매물은 영향받지 않는다", () => {
    const a = rent("a");
    const b = rent("b");
    const issue = findPropertiesValidationIssue([a, b], { noDepositConfirmedById: { a: true } });
    assert.equal(issue?.index, 1);
    assert.equal(issue?.fields.includes("deposit"), true);
    assert.equal(
      findPropertiesValidationIssue([a, b], { noDepositConfirmedById: { a: true, b: true } }),
      null
    );
    // 확정 표시가 다른 ID에만 있으면 적용되지 않는다(순서 변경·삭제에도 ID 기준)
    assert.equal(issueFields([b, a], { a: true }).length > 0, true);
    assert.equal(findPropertiesValidationIssue([a], { noDepositConfirmedById: { a: true, zzz: true } }), null);
  });

  it("무보증이어도 월세액·매매·전세 규칙은 유지된다", () => {
    const noRent = rent("a", { monthlyRent: 0 });
    assert.equal(issueFields([noRent], { a: true }).includes("monthlyRent"), true);
    for (const dealType of ["매매", "전세"] as const) {
      assert.equal(issueFields([rent("a", { dealType })], { a: true }).includes("deposit"), true, dealType);
    }
    assert.equal(issueFields([rent("a", { deposit: 1000 })], {}).includes("deposit"), false);
  });

  it("등록 매물 연결은 검증을 건너뛰고, 저장된 무보증 월세는 확정 상태로 시작할 수 있다", () => {
    const linked = rent("l", { listedFromId: "listed-1" });
    assert.equal(findPropertiesValidationIssue([linked], { noDepositConfirmedById: {} }), null);
    assert.equal(isSavedNoDepositRental(rent("s")), true);
    assert.equal(isSavedNoDepositRental(rent("s", { monthlyRent: 0 })), false);
    assert.equal(isSavedNoDepositRental(rent("s", { deposit: 500 })), false);
    assert.equal(isSavedNoDepositRental(rent("s", { dealType: "전세" })), false);
  });
});

test("매물 수정 검사(requireSize)는 투룸에서 화장실 수를 먼저, 그다음 평형을 요구한다", () => {
  const two = { ...createEmptyProperty(), roomType: "투룸" as const, roomCount: 2 };
  assert.ok(getMissingRequiredFields(two, { requireSize: true }).includes("bathroomCount"));
  const picked = { ...two, bathroomCount: 1 };
  assert.ok(getMissingRequiredFields(picked, { requireSize: true }).includes("usableArea"));
  assert.ok(!getMissingRequiredFields(picked).includes("usableArea"));
});

test("매물 수정 검사(requireSize)는 관리비·월세액을 새로 요구하지 않는다", () => {
  const old = { ...createEmptyProperty(), roomType: "원룸" as const, dealType: "월세" as const, deposit: 1000 };
  const missing = getMissingRequiredFields(old, { requireSize: true });
  assert.ok(missing.includes("usableArea"));
  assert.ok(!missing.includes("monthlyRent"));
  assert.ok(!missing.includes("maintenance"));
});
