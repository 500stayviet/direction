import { needsJeonseInsurance, onlyDigits } from "@/lib/format";
import { parseJibunDetail, parseSeoulAddress } from "@/lib/seoulRegions";
import {
  isBuildingType,
  isLandType,
  isUnitRoomType,
  needsMaintenanceFee,
  needsRoomBathCounts,
  propertySkipsElevatorSelection,
  propertySkipsParkingSelection,
  skipsResidentialExtras,
} from "@/lib/constants";
import type { Property } from "@/lib/types";

export type PropertyFieldKey =
  | "contacts"
  | "partnerName"
  | "partnerDong"
  | "partnerPhone"
  | "address"
  | "roomType"
  | "roomCount"
  | "bathroomCount"
  | "usableArea"
  | "buildingKind"
  | "dealType"
  | "deposit"
  | "monthlyRent"
  | "maintenance"
  | "moveIn"
  | "loan"
  | "insurance"
  | "parking"
  | "elevator"
  | "options";

export interface ValidationOptions {
  /** false면 주소·협력부동산 동 필수 제외. 기본 true */
  requireDong?: boolean;
  /** true면 평형(및 화장실 수)과 월세 매물의 월세액을 필수로 본다. 신규 단계형 등록 전용 */
  requireArea?: boolean;
  /** true면 평형·화장실 수만 추가로 필수(매물 수정 저장용) */
  requireSize?: boolean;
  /** true면 전세·월세 매물의 관리비(0=없음)를 필수로 본다. 새 등록 전용이라 기존 매물 수정은 막지 않는다 */
  requireMaintenance?: boolean;
  /**
   * 월세 매물에서 사용자가 `보증금 없음`(또는 0원)을 명시했는지. 초안 상태이며 DB에는 저장하지 않는다.
   * true여도 보증금이 정확히 0인 월세에만 적용하고, 그때는 양수 월세액을 필수로 본다.
   */
  noDepositConfirmed?: boolean;
  /**
   * 여러 매물을 함께 검사할 때 매물 ID별 무보증 확정 상태(일정 등). 해당 ID가 있으면 noDepositConfirmed보다 우선한다.
   * 없는 ID는 확정되지 않은 것으로 본다(초기값 0·공란은 미입력).
   */
  noDepositConfirmedById?: Record<string, boolean>;
  /**
   * 신규 단계형 등록 전용 — 주거용 옵션의 `있음/없음`을 반드시 답하게 한다.
   * 옵션은 목록(string[])만 저장하므로 선택한 옵션이 있으면 `있음`으로 보고,
   * 빈 목록은 `optionsNoneConfirmed`(저장하지 않는 초안 상태)로 명시한 `없음`일 때만 답한 것으로 본다.
   * 기존 매물 수정·일정 검사에서는 켜지 않으므로 저장된 빈 배열을 임의로 없음으로 확정하거나 막지 않는다.
   */
  requireOptionsAnswer?: boolean;
  optionsNoneConfirmed?: boolean;
}

export interface PropertyValidationIssue {
  index: number;
  fields: PropertyFieldKey[];
  focusField: PropertyFieldKey;
  message: string;
}

function hasUsableContact(property: Property): boolean {
  const tenant = onlyDigits(property.tenantPhone ?? "");
  const landlord = onlyDigits(property.landlordPhone ?? "");
  const partner = property.hasPartnerAgency
    ? onlyDigits(property.partnerAgency?.phone ?? "")
    : "";
  return Boolean(tenant || landlord || partner);
}

function requiredInputMessage(label: string): string {
  return `${label} 칸 입력은 필수입니다.`;
}

const FIELD_MESSAGES: Record<PropertyFieldKey, (p: Property) => string> = {
  contacts: () => requiredInputMessage("연락처"),
  partnerName: () => requiredInputMessage("상호명"),
  partnerDong: () => requiredInputMessage("소속 지역(동)"),
  partnerPhone: () => requiredInputMessage("연락처"),
  address: () => requiredInputMessage("매물 주소"),
  roomType: () => requiredInputMessage("매물 유형"),
  roomCount: () => requiredInputMessage("방 수"),
  bathroomCount: () => requiredInputMessage("화장실 수"),
  usableArea: () => requiredInputMessage("평형"),
  buildingKind: () => requiredInputMessage("건물 종류"),
  dealType: () => requiredInputMessage("거래종류"),
  monthlyRent: () => requiredInputMessage("월세"),
  maintenance: () => requiredInputMessage("관리비(없으면 0)"),
  deposit: (p) =>
    requiredInputMessage(
      p.dealType === "매매" ? "매매가" : "보증금"
    ),
  moveIn: () => requiredInputMessage("임대희망일"),
  loan: () => requiredInputMessage("대출"),
  insurance: () => requiredInputMessage("전세보증보험 가입 가능 여부"),
  parking: () => requiredInputMessage("주차"),
  elevator: () => requiredInputMessage("엘리베이터"),
  options: () => "옵션 있음 또는 없음을 선택해 주세요. 있음이면 옵션을 하나 이상 골라 주세요.",
};

/** 화면 위→아래 순서. 모달·스크롤은 이 배열의 첫 빠진 칸 */
export const PROPERTY_FIELD_ORDER: PropertyFieldKey[] = [
  "partnerName",
  "partnerDong",
  "partnerPhone",
  "contacts",
  "roomType",
  "buildingKind",
  "roomCount",
  "bathroomCount",
  "usableArea",
  "dealType",
  "deposit",
  "monthlyRent",
  "maintenance",
  "moveIn",
  "address",
  "loan",
  "insurance",
  "parking",
  "elevator",
  "options",
];

/** 해당 매물의 미입력 필수 필드 목록 (표시 순서) */
export function getMissingRequiredFields(
  property: Property,
  options?: ValidationOptions
): PropertyFieldKey[] {
  const requireDong = options?.requireDong !== false;
  const missing: PropertyFieldKey[] = [];

  if (property.hasPartnerAgency) {
    // 공동중개는 상호가 필수이고 소속 지역(동)은 필수가 아니다(사용자 확정 2026-12-25)
    if (!property.partnerAgency?.name?.trim()) {
      missing.push("partnerName");
    }
    if (!onlyDigits(property.partnerAgency?.phone ?? "")) {
      missing.push("partnerPhone");
    }
  }

  if (!hasUsableContact(property)) {
    missing.push("contacts");
  }

  const { gu, dong, detail } = parseSeoulAddress(property.address);
  const jibunMain = parseJibunDetail(detail).main;
  if (requireDong) {
    if (!gu || !dong || !jibunMain) missing.push("address");
  } else if (!gu || !jibunMain) {
    missing.push("address");
  }

  if (!property.roomType) missing.push("roomType");
  if (isBuildingType(property.roomType) && !property.buildingKind) {
    missing.push("buildingKind");
  }
  if (needsRoomBathCounts(property.roomType)) {
    const rooms =
      property.roomType === "투룸" ? 2 : property.roomCount;
    const min = property.roomType === "3룸+" ? 3 : 1;
    if (!rooms || rooms < min) missing.push("roomCount");
  }
  if ((options?.requireArea || options?.requireSize) && property.roomType) {
    if (
      needsRoomBathCounts(property.roomType) &&
      !(property.bathroomCount && property.bathroomCount > 0)
    ) {
      missing.push("bathroomCount");
    } else if (
      isUnitRoomType(property.roomType) &&
      !(typeof property.usableArea === "number" && property.usableArea > 0)
    ) {
      missing.push("usableArea");
    }
  }
  if (!property.dealType) missing.push("dealType");

  const noDeposit = isConfirmedNoDepositRental(property, options);
  if (!noDeposit && (!property.deposit || property.deposit <= 0)) {
    missing.push("deposit");
  }
  if (
    (options?.requireArea || noDeposit) &&
    property.dealType === "월세" &&
    !isBuildingType(property.roomType) &&
    !isLandType(property.roomType) &&
    !(typeof property.monthlyRent === "number" && property.monthlyRent > 0)
  ) {
    missing.push("monthlyRent");
  }

  if (
    options?.requireMaintenance === true &&
    needsMaintenanceFee(property.dealType, property.roomType) &&
    !(typeof property.maintenanceFee === "number" && Number.isFinite(property.maintenanceFee) && property.maintenanceFee >= 0)
  ) {
    missing.push("maintenance");
  }

  const isLand = isLandType(property.roomType);
  const isBuilding = isBuildingType(property.roomType);
  if (!isLand && !isBuilding) {
    if (!property.moveInVacant && !property.moveInNegotiable) {
      const from =
        property.moveInFrom?.trim() ||
        (property.moveInDate && /^\d{4}-\d{2}-\d{2}$/.test(property.moveInDate)
          ? property.moveInDate
          : "");
      const to = property.moveInTo?.trim() || "";
      const single =
        property.moveInSingle ?? Boolean(from && to && from === to);
      if (!from || (!single && !to)) {
        missing.push("moveIn");
      } else if (!single && to < from) {
        missing.push("moveIn");
      }
    }
  }
  if (!isLand) {
    if (isBuilding || !skipsResidentialExtras(property.roomType)) {
      if (property.loanAvailable !== "유" && property.loanAvailable !== "무") {
        missing.push("loan");
      }
    }
    if (!isBuilding && !skipsResidentialExtras(property.roomType)) {
      if (
        needsJeonseInsurance(property.dealType, property.roomType, property.deposit) &&
        property.insuranceType !== "유" &&
        property.insuranceType !== "무"
      ) {
        missing.push("insurance");
      }
    }
    if (
      !isBuilding &&
      !propertySkipsParkingSelection(property.roomType, property.dealType) &&
      property.parkingType !== "유" &&
      property.parkingType !== "무"
    ) {
      missing.push("parking");
    }
  }
  if (
    !isLand &&
    !propertySkipsElevatorSelection(property.roomType) &&
    property.elevator !== true &&
    property.elevator !== false
  ) {
    missing.push("elevator");
  }
  if (
    options?.requireOptionsAnswer === true &&
    !isLand &&
    !isBuilding &&
    !skipsResidentialExtras(property.roomType) &&
    (property.options ?? []).length === 0 &&
    options.optionsNoneConfirmed !== true
  ) {
    missing.push("options");
  }

  return PROPERTY_FIELD_ORDER.filter((key) => missing.includes(key));
}

export function getFieldErrorMessage(
  field: PropertyFieldKey,
  property: Property
): string {
  return FIELD_MESSAGES[field](property);
}

/** 명시적 무보증 월세(보증금 정확히 0 + 확정 표시)인지. 초기값 0·공란은 해당하지 않는다. */
export function isConfirmedNoDepositRental(
  property: Pick<Property, "dealType" | "roomType" | "deposit">,
  options?: Pick<ValidationOptions, "noDepositConfirmed">
): boolean {
  return (
    options?.noDepositConfirmed === true &&
    property.dealType === "월세" &&
    property.deposit === 0 &&
    !isBuildingType(property.roomType) &&
    !isLandType(property.roomType)
  );
}

/**
 * 저장된 무보증 월세(보증금 0 + 양수 월세액)인지. 기존 기록·복구 폼을 다시 편집할 때 확정 상태의 초기값으로 쓴다.
 * 새 초안의 초기 0·공란(월세액 없음)은 해당하지 않는다.
 */
export function isSavedNoDepositRental(
  property: Pick<Property, "dealType" | "deposit" | "monthlyRent">
): boolean {
  return (
    property.dealType === "월세" &&
    property.deposit === 0 &&
    (property.monthlyRent ?? 0) > 0
  );
}

/** 매물 필수값 검사. 통과 시 null, 실패 시 안내 문구 */
export function getPropertyValidationError(
  property: Property,
  label = "매물",
  options?: ValidationOptions
): string | null {
  const missing = getMissingRequiredFields(property, options);
  if (missing.length === 0) return null;
  return `${label}: ${getFieldErrorMessage(missing[0], property)}`;
}

export function getPropertiesValidationError(
  properties: Property[],
  options?: ValidationOptions
): string | null {
  return findPropertiesValidationIssue(properties, options)?.message ?? null;
}

/** 1번 매물부터 첫 미입력 필드를 찾아 반환 */
export function findPropertiesValidationIssue(
  properties: Property[],
  options?: ValidationOptions
): PropertyValidationIssue | null {
  for (let i = 0; i < properties.length; i += 1) {
    const property = properties[i];
    if (property.listedFromId?.trim()) continue;
    const fields = getMissingRequiredFields(
      property,
      options?.noDepositConfirmedById
        ? {
            ...options,
            noDepositConfirmed:
              options.noDepositConfirmedById[property.id] === true,
          }
        : options
    );
    if (fields.length === 0) continue;
    const focusField = fields[0];
    return {
      index: i,
      fields,
      focusField,
      message: `${i + 1}번 매물: ${getFieldErrorMessage(focusField, property)}`,
    };
  }
  return null;
}
