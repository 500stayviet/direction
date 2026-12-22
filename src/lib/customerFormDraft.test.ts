import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyCustomerDealType,
  applyCustomerRoomType,
  createCustomerFormDraft,
  customerFormHasContent,
  isCustomerLandOrBuilding,
} from "./customerFormDraft.ts";
import { applyIntakeToCustomer, parseIntakeText } from "./intakeParse.ts";
import { preprocessCustomerBlankForm } from "./blankIntakeForm.ts";
import { roomTypesForDeal } from "./constants.ts";

describe("customerFormDraft", () => {
  it("빈 draft는 신규 등록과 같다", () => {
    const draft = createCustomerFormDraft();
    assert.equal(draft.name, "");
    assert.equal(draft.phone, "");
    assert.equal(draft.dealType, "");
    assert.equal(draft.roomType, "");
    assert.equal(draft.loanNeeded, "");
    assert.equal(draft.parkingType, "");
    assert.equal(draft.depositSingle, true);
    assert.equal(draft.workspaceShared, false);
    assert.equal(customerFormHasContent(draft), false);
  });

  it("토지·건물은 매매·주차 무로 맞춘다", () => {
    const draft = applyCustomerRoomType(createCustomerFormDraft(), "토지");
    assert.equal(draft.roomType, "토지");
    assert.equal(draft.dealType, "매매");
    assert.equal(draft.parkingType, "무");
    assert.equal(draft.loanNeeded, "무");
    assert.equal(draft.moveInFrom, "");
    assert.equal(isCustomerLandOrBuilding(draft.roomType), true);
  });

  it("월세에서 매매로 바꾸면 월세를 비운다", () => {
    const withRent = applyCustomerDealType(
      { ...createCustomerFormDraft(), deposit: 1000, monthlyRent: 50 },
      "월세"
    );
    const asSale = applyCustomerDealType(withRent, "매매");
    assert.equal(asSale.dealType, "매매");
    assert.equal(asSale.deposit, 1000);
    assert.equal(asSale.monthlyRent, 0);
  });

  it("고객 양식 파싱을 한 번에 붙인다", () => {
    const filled = `고객등록 양식
고객명
: 김철수
고객 전화번호
: 010-9876-5432
거래종류
: 월세
매물 유형
: 원룸
거래가액
: 보증금 1000 / 월세 50
선호지역
: 강동구 성내동
대출
: 유
전세보증보험
: 무
주차
: 유
엘리베이터
: 유
추가 희망사항
: 저층`;
    const pre = preprocessCustomerBlankForm(filled);
    assert.ok(pre);
    const parsed = parseIntakeText(pre, "customer");
    const next = applyIntakeToCustomer(createCustomerFormDraft(), parsed, {
      hasTeam: true,
    });
    assert.equal(next.name, "김철수");
    assert.equal(next.phone, "010-9876-5432");
    assert.equal(next.roomType, "원룸");
    assert.equal(next.dealType, "월세");
    assert.equal(next.deposit, 1000);
    assert.equal(next.monthlyRent, 50);
    assert.equal(next.depositSingle, true);
    assert.equal(next.monthlyRentSingle, true);
    assert.equal(next.loanNeeded, "유");
    // 보증금 있는 월세는 보증보험 적용 대상이다
    assert.equal(next.insuranceNeeded, "무");
    assert.equal(next.parkingType, "유");
    assert.equal(next.elevatorNeeded, "유");
    assert.equal(next.notes, "저층");
    assert.ok(next.preferredDongs.length > 0);
    assert.equal(customerFormHasContent(next), true);
  });

  it("월세만 있으면 거래종류를 월세로 두고 금액을 지우지 않는다", () => {
    const next = applyIntakeToCustomer(createCustomerFormDraft(), {
      monthlyRent: 50,
      options: [],
      notes: "",
    });
    assert.equal(next.dealType, "월세");
    assert.equal(next.monthlyRent, 50);
    assert.equal(next.deposit, 0);
  });

  it("메모는 기존 뒤에 붙인다", () => {
    const draft = { ...createCustomerFormDraft(), notes: "기존" };
    const next = applyIntakeToCustomer(draft, {
      notes: "추가",
      options: [],
    });
    assert.equal(next.notes, "기존\n추가");
  });

  it("팀 없으면 팀공유 파싱을 넣지 않는다", () => {
    const withTeam = applyIntakeToCustomer(
      createCustomerFormDraft(),
      { workspaceShared: "유", options: [], notes: "" },
      { hasTeam: true }
    );
    const noTeam = applyIntakeToCustomer(
      createCustomerFormDraft(),
      { workspaceShared: "유", options: [], notes: "" },
      { hasTeam: false }
    );
    assert.equal(withTeam.workspaceShared, true);
    assert.equal(noTeam.workspaceShared, false);
  });

  it("복구 초안은 입주일을 비우고, 매매 비입주는 그대로 둔다", () => {
    const dated = createCustomerFormDraft(
      {
        id: "c1",
        name: "홍",
        phone: "010-1111-2222",
        dealType: "월세",
        deposit: 1000,
        budget: "",
        moveInFrom: "2026-08-18",
        moveInTo: "2026-08-18",
        moveInSingle: true,
        moveInDate: "2026년 8월 18일",
        parkingType: "무",
        petAllowed: "무",
        createdAt: "",
        updatedAt: "",
      },
      { restore: true }
    );
    assert.equal(dated.moveInFrom, "");
    assert.equal(dated.moveInTo, "");
    assert.equal(dated.moveInSingle, false);

    const sale = createCustomerFormDraft(
      {
        id: "c2",
        name: "김",
        phone: "010-1111-2222",
        dealType: "매매",
        nonOccupancy: true,
        deposit: 50000,
        budget: "",
        moveInFrom: "",
        moveInTo: "",
        moveInDate: "비입주",
        parkingType: "무",
        petAllowed: "무",
        createdAt: "",
        updatedAt: "",
      },
      { restore: true }
    );
    assert.equal(sale.nonOccupancy, true);
    assert.equal(sale.moveInFrom, "");
  });

  it("매매로 바꾸면 보증보험을 비우고, 월세 전환은 값을 유지한다", () => {
    const jeonse = applyCustomerDealType(
      { ...createCustomerFormDraft(), insuranceNeeded: "유" },
      "전세"
    );
    assert.equal(jeonse.insuranceNeeded, "유");
    const wolse = applyCustomerDealType(jeonse, "월세");
    assert.equal(wolse.insuranceNeeded, "유");
    assert.equal(applyCustomerDealType(wolse, "매매").insuranceNeeded, "");
  });

  it("메시지 적용은 전세일 때만 보증보험을 넣는다", () => {
    const jeonse = applyIntakeToCustomer(createCustomerFormDraft(), {
      dealType: "전세",
      insurance: "유",
      options: [],
      notes: "",
    });
    assert.equal(jeonse.insuranceNeeded, "유");
    const wolse = applyIntakeToCustomer(createCustomerFormDraft(), {
      dealType: "월세",
      insurance: "유",
      deposit: 0,
      monthlyRent: 50,
      options: [],
      notes: "",
    });
    // 보증금 없는 월세는 보험 비대상
    assert.equal(wolse.insuranceNeeded, "");
  });

  it("상가·사무실은 전세여도 대출·보증을 넣지 않는다", () => {
    const shop = applyIntakeToCustomer(createCustomerFormDraft(), {
      roomType: "상가",
      dealType: "전세",
      loan: "유",
      insurance: "유",
      parking: "유",
      options: [],
      notes: "",
    });
    assert.equal(shop.roomType, "상가");
    assert.equal(shop.dealType, "전세");
    assert.equal(shop.loanNeeded, "무");
    assert.equal(shop.insuranceNeeded, "");
    assert.equal(shop.parkingType, "유");

    const office = applyCustomerDealType(
      applyCustomerRoomType(createCustomerFormDraft(), "사무실"),
      "전세"
    );
    assert.equal(office.loanNeeded, "무");
    assert.equal(office.insuranceNeeded, "");
  });

  it("메시지 적용은 평형을 usableArea 칸에 넣는다", () => {
    const parsed = parseIntakeText("사무실 25평형 전세 5000", "customer");
    const next = applyIntakeToCustomer(createCustomerFormDraft(), parsed);
    assert.equal(next.roomType, "사무실");
    assert.equal(next.usableArea, 25);
    assert.doesNotMatch(next.notes, /25\s*평|평형/);
  });

  it("유형을 토지로 바꾸면 평형 칸을 비운다", () => {
    const withArea = {
      ...applyCustomerRoomType(createCustomerFormDraft(), "사무실"),
      usableArea: 25,
    };
    const land = applyCustomerRoomType(withArea, "토지");
    assert.equal(land.usableArea, undefined);
  });

  it("전세·월세 매물유형에는 토지·건물이 없다", () => {
    assert.equal(roomTypesForDeal("전세").includes("토지"), false);
    assert.equal(roomTypesForDeal("전세").includes("건물"), false);
    assert.equal(roomTypesForDeal("월세").includes("토지"), false);
    assert.equal(roomTypesForDeal("매매").includes("토지"), true);
    assert.equal(roomTypesForDeal("").includes("건물"), true);
  });
});

describe("10-a 신규 등록: 거래종류를 먼저 고른 뒤 토지·건물로 변경", () => {
  const rent = {
    ...createCustomerFormDraft(),
    roomType: "원룸" as const,
    dealType: "월세" as const,
    deposit: 1000,
    depositTo: 2000,
    depositSingle: false,
    monthlyRent: 50,
    monthlyRentTo: 80,
    monthlyRentSingle: false,
  };
  for (const land of ["토지", "건물"] as const) {
    it(`월세에서 ${land}로 바꾸면 매매로 확정하고 임대 금액을 비운다`, () => {
      const next = applyCustomerRoomType(rent, land, { clearRentOnLandOrBuilding: true });
      assert.equal(next.dealType, "매매");
      assert.equal(next.deposit, 0);
      assert.equal(next.depositTo, 0);
      assert.equal(next.monthlyRent, 0);
      assert.equal(next.monthlyRentTo, 0);
      assert.equal(next.depositSingle, true);
      assert.equal(next.depositNone, false);
    });
  }
  it("기존 매매 금액은 보존하고 옵션이 없으면 기존 동작을 유지한다", () => {
    const sale = { ...rent, dealType: "매매" as const, monthlyRent: 0, monthlyRentTo: 0 };
    assert.equal(applyCustomerRoomType(sale, "토지", { clearRentOnLandOrBuilding: true }).deposit, 1000);
    // 옵션이 없으면(수정 폼 등) 보증금은 매매가로 유지된다
    assert.equal(applyCustomerRoomType(rent, "토지").deposit, 1000);
  });
});

describe("11-a 거래 전환과 주차", () => {
  it("매매 → 월세·전세로 바꾸면 주차를 다시 선택하게 미선택으로 돌린다", () => {
    for (const next of ["월세", "전세"] as const) {
      const sale = { ...applyCustomerRoomType(createCustomerFormDraft(), "아파트"), dealType: "매매" as const, parkingType: "무" as const };
      assert.equal(applyCustomerDealType(sale, next).parkingType, "");
    }
  });
  it("임대 → 매매 → 임대 왕복도 재선택이 필요하다", () => {
    const rent = { ...applyCustomerRoomType(createCustomerFormDraft(), "원룸"), dealType: "월세" as const, parkingType: "유" as const };
    const toSale = applyCustomerDealType(rent, "매매");
    assert.equal(applyCustomerDealType(toSale, "전세").parkingType, "");
  });
  it("매매 → 월세·전세로 바꾸면 대출·엘리베이터 조건도 미선택으로 돌린다", () => {
    for (const next of ["월세", "전세"] as const) {
      const sale = { ...applyCustomerRoomType(createCustomerFormDraft(), "아파트"), dealType: "매매" as const, loanNeeded: "유" as const, elevatorNeeded: "유" as const };
      const changed = applyCustomerDealType(sale, next);
      assert.equal(changed.loanNeeded, "");
      assert.equal(changed.elevatorNeeded, "");
    }
  });
  it("임대끼리 바꾸면 대출·엘리베이터 조건을 보존한다", () => {
    const rent = { ...applyCustomerRoomType(createCustomerFormDraft(), "원룸"), dealType: "월세" as const, loanNeeded: "유" as const, elevatorNeeded: "무" as const };
    const next = applyCustomerDealType(rent, "전세");
    assert.equal(next.loanNeeded, "유");
    assert.equal(next.elevatorNeeded, "무");
  });
  it("임대끼리 바꾸거나 임대를 유지하면 주차값을 보존한다", () => {
    const rent = { ...applyCustomerRoomType(createCustomerFormDraft(), "원룸"), dealType: "월세" as const, parkingType: "유" as const };
    assert.equal(applyCustomerDealType(rent, "전세").parkingType, "유");
    assert.equal(applyCustomerDealType(rent, "월세").parkingType, "유");
  });
});
