import { insuranceDepositOf, needsJeonseInsurance, onlyDigits } from "@/lib/format";
import { customerAsksParking } from "@/lib/customerParking";
import { isUnitRoomType, needsRoomBathCounts } from "@/lib/constants";
import type { BuildingKind, DealType, RoomType } from "@/lib/types";

export type CustomerFieldKey =
  | "name"
  | "phone"
  | "buildingKind"
  | "roomCount"
  | "bathroomCount"
  | "usableArea"
  | "roomType"
  | "dealType"
  | "deposit"
  | "depositTo"
  | "monthlyRent"
  | "monthlyRentTo"
  | "moveIn"
  | "loan"
  | "insurance"
  | "parking"
  | "elevator"
  | "teamShare"
  | "preferredLocation";

export type CustomerValidationInput = {
  name: string;
  phone: string;
  roomType?: RoomType | "";
  buildingKind: BuildingKind | "";
  roomCount: number;
  /** 신규 슬라이드 등록에서만 쓰는 화장실 수·평형 (requireArea일 때 검사) */
  bathroomCount?: number;
  usableArea?: number;
  /** true면 평형(및 화장실 수)을 필수로 본다. 신규 단계형 등록 전용 */
  requireArea?: boolean;
  dealType: DealType | "";
  deposit: number;
  depositTo: number;
  depositSingle: boolean;
  /** 월세에서 `보증금 없음`(최소 0원)을 명시했는지. 초안 상태로, 초기값 0·공란과 구분한다 */
  depositNone?: boolean;
  /** 범위의 `까지`를 명시적 0으로 입력했는지(공란과 구분) */
  depositToNone?: boolean;
  monthlyRent: number;
  monthlyRentTo: number;
  monthlyRentSingle: boolean;
  nonOccupancy: boolean;
  moveInFrom: string;
  moveInTo: string;
  moveInSingle: boolean;
  parkingType?: "유" | "무" | "";
  loanNeeded?: "유" | "무" | "";
  insuranceNeeded?: "유" | "무" | "";
  elevatorNeeded?: "유" | "무" | "";
  workspaceShared?: boolean;
  /** true면 팀공유를 필수 칸으로 봄. 등록 페이지는 버튼이라 기본은 필수 아님 */
  requireTeamShare?: boolean;
  preferredGus?: string[];
  preferredDongs?: string[];
};

function requiredInputMessage(label: string): string {
  return `${label} 칸 입력은 필수입니다.`;
}

const MESSAGES: Record<CustomerFieldKey, (dealType: DealType) => string> = {
  name: () => requiredInputMessage("고객명 또는 명칭"),
  phone: () => requiredInputMessage("고객 전화번호"),
  buildingKind: () => requiredInputMessage("건물 종류"),
  roomCount: () => requiredInputMessage("방 수"),
  bathroomCount: () => requiredInputMessage("화장실 수"),
  usableArea: () => requiredInputMessage("평형"),
  roomType: () => requiredInputMessage("매물 유형"),
  dealType: () => requiredInputMessage("거래종류"),
  deposit: (dealType) =>
    requiredInputMessage(dealType === "매매" ? "매매가" : "보증금"),
  depositTo: (dealType) =>
    requiredInputMessage(dealType === "매매" ? "매매가 까지" : "보증금 까지"),
  monthlyRent: () => requiredInputMessage("월세"),
  monthlyRentTo: () => requiredInputMessage("월세 까지"),
  moveIn: () => requiredInputMessage("입주희망일"),
  loan: () => requiredInputMessage("대출"),
  insurance: () => requiredInputMessage("전세보증보험"),
  parking: () => requiredInputMessage("주차"),
  elevator: () => requiredInputMessage("엘리베이터"),
  teamShare: () => requiredInputMessage("팀공유 유무"),
  preferredLocation: () => requiredInputMessage("선호지역"),
};

/** 화면 위→아래 순서. 모달·스크롤은 이 배열의 첫 빠진 칸 */
export const CUSTOMER_FIELD_ORDER: CustomerFieldKey[] = [
  "name",
  "phone",
  "roomType",
  "buildingKind",
  "roomCount",
  "bathroomCount",
  "usableArea",
  "dealType",
  "deposit",
  "depositTo",
  "monthlyRent",
  "monthlyRentTo",
  "preferredLocation",
  "moveIn",
  "loan",
  "insurance",
  "parking",
  "elevator",
  "teamShare",
];

export function getMissingCustomerFields(
  input: CustomerValidationInput
): CustomerFieldKey[] {
  const missing: CustomerFieldKey[] = [];
  if (onlyDigits(input.phone).length < 7) missing.push("phone");
  if (!input.roomType) missing.push("roomType");
  if (input.roomType === "건물" && !input.buildingKind) {
    missing.push("buildingKind");
  }
  if (needsRoomBathCounts(input.roomType)) {
    const rooms = input.roomType === "투룸" ? 2 : input.roomCount;
    const min = input.roomType === "3룸+" ? 3 : 1;
    if (!rooms || rooms < min) missing.push("roomCount");
  }
  if (input.requireArea && input.roomType) {
    if (needsRoomBathCounts(input.roomType) && !(input.bathroomCount && input.bathroomCount > 0)) {
      missing.push("bathroomCount");
    } else if (
      isUnitRoomType(input.roomType) &&
      !(typeof input.usableArea === "number" && input.usableArea > 0)
    ) {
      missing.push("usableArea");
    }
  }
  const noDeposit =
    input.depositNone === true &&
    input.dealType === "월세" &&
    input.deposit === 0 &&
    (input.roomType !== "토지" && input.roomType !== "건물");
  if (!noDeposit && (!input.deposit || input.deposit <= 0)) missing.push("deposit");
  if (!input.depositSingle) {
    if (noDeposit) {
      // 0~양수 범위 또는 명시적 0~0(무보증만). 상한 공란은 미입력이다.
      if (!(input.depositTo > 0) && !(input.depositTo === 0 && input.depositToNone === true)) {
        missing.push("depositTo");
      }
    } else if (!input.depositTo || input.depositTo <= 0) missing.push("depositTo");
    else if (input.depositTo < input.deposit) missing.push("depositTo");
  }
  if (input.dealType === "월세") {
    if (!input.monthlyRent || input.monthlyRent <= 0) {
      missing.push("monthlyRent");
    }
    if (!input.monthlyRentSingle) {
      if (!input.monthlyRentTo || input.monthlyRentTo <= 0) {
        missing.push("monthlyRentTo");
      } else if (input.monthlyRentTo < input.monthlyRent) {
        missing.push("monthlyRentTo");
      }
    }
  }
  const isLand = input.roomType === "토지";
  const isBuilding = input.roomType === "건물";
  const isNonOccupancy = input.dealType === "매매" && input.nonOccupancy;
  if (!isLand && !isNonOccupancy) {
    if (!input.moveInFrom || (!input.moveInSingle && !input.moveInTo)) {
      missing.push("moveIn");
    } else if (!input.moveInSingle && input.moveInTo < input.moveInFrom) {
      missing.push("moveIn");
    }
  }
  if (!isLand && !isBuilding && !input.dealType) {
    missing.push("dealType");
  }
  const skipLoanInsurance =
    input.roomType === "상가" ||
    input.roomType === "사무실" ||
    isLand ||
    isBuilding;
  if (!skipLoanInsurance) {
    if (input.loanNeeded !== "유" && input.loanNeeded !== "무") {
      missing.push("loan");
    }
    if (
      needsJeonseInsurance(
        input.dealType,
        input.roomType,
        insuranceDepositOf(input.deposit, input.depositTo)
      ) &&
      input.insuranceNeeded !== "유" &&
      input.insuranceNeeded !== "무"
    ) {
      missing.push("insurance");
    }
  }
  // 11: 매매 고객은 주차를 묻지 않는다(토지·건물 기존 생략 포함)
  if (customerAsksParking(input.roomType, input.dealType)) {
    if (input.parkingType !== "유" && input.parkingType !== "무") {
      missing.push("parking");
    }
  }
  // 토지는 엘리베이터를 묻지 않는다. 그 외 유형은 필요·무관을 명시해야 한다.
  if (input.roomType && !isLand) {
    if (input.elevatorNeeded !== "유" && input.elevatorNeeded !== "무") {
      missing.push("elevator");
    }
  }
  if (
    input.requireTeamShare === true &&
    input.workspaceShared !== true &&
    input.workspaceShared !== false
  ) {
    missing.push("teamShare");
  }
  const dongs = input.preferredDongs ?? [];
  if (dongs.length === 0) {
    missing.push("preferredLocation");
  }
  return CUSTOMER_FIELD_ORDER.filter((key) => missing.includes(key));
}

export function getCustomerFieldMessage(
  field: CustomerFieldKey,
  dealType: DealType | ""
): string {
  return MESSAGES[field](dealType || "전세");
}
