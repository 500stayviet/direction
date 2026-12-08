import type { Property } from "@/lib/types";
import type { CustomerFormDraft } from "@/lib/customerFormDraft";
import {
  effectiveCustomerDealType,
  customerValidationInputFromDraft,
} from "@/lib/customerFromDraft";
import { getMissingCustomerFields } from "@/lib/customerValidation";
import { getMissingRequiredFields } from "@/lib/propertyValidation";
import {
  isBuildingType,
  isLandType,
  propertySkipsElevatorSelection,
  propertySkipsParkingSelection,
  skipsResidentialExtras,
} from "@/lib/constants";
import {
  formatDepositRent,
  formatMoveInRange,
  formatPhoneInput,
  needsJeonseInsurance,
  onlyDigits,
} from "@/lib/format";
import { composeRestAddress } from "@/lib/propertyRoomNo";
import { isPlaceholderAddress } from "@/lib/seoulRegions";
import type { DependencyMap, ReviewRowDef } from "@/lib/registrationFlow";

/** 실제로 거치는 입력 슬라이드. 진행 번호·검증·확인 행 이동이 모두 이 목록을 쓴다. */
export interface RegistrationStepSpec {
  id: string;
  title: string;
  /** 이 슬라이드가 책임지는 필수 검증 키 */
  fields: readonly string[];
}

export function stepFieldsOf(
  steps: readonly RegistrationStepSpec[]
): Record<string, readonly string[]> {
  return Object.fromEntries(steps.map((s) => [s.id, s.fields]));
}

/** 적용되지 않는 슬라이드의 확인 행은 숨긴다. */
export function rowsForSteps(
  defs: readonly ReviewRowDef[],
  steps: readonly RegistrationStepSpec[]
): ReviewRowDef[] {
  const ids = new Set(steps.map((s) => s.id));
  return defs.filter((d) => ids.has(d.stepId));
}

/* ───────── 고객 ───────── */

const CUSTOMER_DEPENDENT_ROWS = ["dealType", "money", "moveIn", "loan", "insurance", "parking", "elevator"];

export const CUSTOMER_DEPENDENCIES: DependencyMap = {
  roomType: CUSTOMER_DEPENDENT_ROWS,
  dealType: ["money", "insurance"],
};

/**
 * 고객 입력 슬라이드. 건너뛰는 기준은 `customerValidation.ts`의 필수 조건과
 * `CustomerFormFields`의 노출 조건을 따른다.
 * - 토지·건물: 거래종류(매매 고정) 생략. 토지는 입주일·엘리베이터도 생략
 * - 상가·사무실·토지·건물: 대출·보증보험 생략. 토지·건물: 주차 생략
 * - 건물 매수 고객의 입주 희망일은 유지(비입주는 그 슬라이드에서 선택)
 */
export function customerSteps(draft: CustomerFormDraft): RegistrationStepSpec[] {
  const type = draft.roomType;
  const land = type === "토지";
  const landOrBuilding = land || type === "건물";
  const deal = effectiveCustomerDealType(draft);
  const hideLoan = type === "상가" || type === "사무실" || landOrBuilding;
  const steps: RegistrationStepSpec[] = [
    { id: "name", title: "고객명 또는 명칭을 알려주세요", fields: ["name"] },
    { id: "phone", title: "고객 전화번호를 알려주세요", fields: ["phone"] },
    { id: "type", title: "어떤 매물을 찾으세요?", fields: ["roomType", "buildingKind", "roomCount"] },
  ];
  if (!landOrBuilding) {
    steps.push({ id: "deal", title: "거래종류를 선택해 주세요", fields: ["dealType"] });
  }
  steps.push(
    {
      id: "money",
      title: deal === "매매" ? "희망 매매가는요?" : "희망 금액은요?",
      fields: ["deposit", "depositTo", "monthlyRent", "monthlyRentTo"],
    },
    { id: "location", title: "희망 지역을 선택해 주세요", fields: ["preferredLocation"] }
  );
  if (!land) {
    steps.push({ id: "moveIn", title: "입주 희망일은요?", fields: ["moveIn"] });
  }
  if (!hideLoan) {
    steps.push({ id: "loan", title: "대출이 필요한가요?", fields: ["loan"] });
    if (needsJeonseInsurance(deal, type)) {
      steps.push({ id: "insurance", title: "전세보증보험이 필요한가요?", fields: ["insurance"] });
    }
  }
  if (!landOrBuilding) {
    steps.push({ id: "parking", title: "주차가 필요한가요?", fields: ["parking"] });
  }
  if (!land) {
    steps.push({ id: "elevator", title: "엘리베이터가 필요한가요?", fields: [] });
  }
  steps.push({ id: "memo", title: "메모를 남기시겠어요?", fields: [] });
  return steps;
}

function yesNo(label: string, v: string | undefined): string {
  return v === "유" || v === "무" ? `${label} ${v}` : "";
}

export function customerReviewRows(draft: CustomerFormDraft): ReviewRowDef[] {
  const deal = effectiveCustomerDealType(draft);
  const typeParts = [
    draft.roomType,
    draft.roomType === "건물" ? draft.buildingKind : "",
    draft.roomType === "원룸" || draft.roomType === "투룸" || draft.roomType === "3룸+"
      ? draft.roomCount > 0
        ? `방 ${draft.roomCount}`
        : ""
      : "",
  ].filter(Boolean);
  const rent = deal === "월세" ? draft.monthlyRent || undefined : undefined;
  const money =
    draft.deposit > 0
      ? formatDepositRent(
          deal,
          draft.deposit,
          rent,
          draft.depositSingle ? undefined : draft.depositTo,
          deal === "월세" && !draft.monthlyRentSingle
            ? draft.monthlyRentTo
            : undefined
        )
      : "";
  const moveIn =
    deal === "매매" && draft.nonOccupancy
      ? "비입주"
      : draft.moveInFrom
        ? formatMoveInRange(
            draft.moveInFrom,
            draft.moveInSingle ? draft.moveInFrom : draft.moveInTo
          )
        : "";
  return [
    { key: "name", label: "고객명", stepId: "name", value: draft.name.trim(), fieldKeys: ["name"] },
    {
      key: "phone",
      label: "전화번호",
      stepId: "phone",
      value: onlyDigits(draft.phone) ? formatPhoneInput(draft.phone) : "",
      fieldKeys: ["phone"],
    },
    {
      key: "roomType",
      label: "매물 유형",
      stepId: "type",
      value: typeParts.join(" · "),
      fieldKeys: ["roomType", "buildingKind", "roomCount"],
    },
    { key: "dealType", label: "거래종류", stepId: "deal", value: deal, fieldKeys: ["dealType"] },
    {
      key: "money",
      label: "희망 금액",
      stepId: "money",
      value: money,
      fieldKeys: ["deposit", "depositTo", "monthlyRent", "monthlyRentTo"],
    },
    {
      key: "location",
      label: "희망 지역",
      stepId: "location",
      value: draft.preferredDongs.join(", "),
      fieldKeys: ["preferredLocation"],
    },
    { key: "moveIn", label: "입주 희망일", stepId: "moveIn", value: moveIn, fieldKeys: ["moveIn"] },
    { key: "loan", label: "대출", stepId: "loan", value: yesNo("", draft.loanNeeded).trim(), fieldKeys: ["loan"] },
    {
      key: "insurance",
      label: "전세보증보험",
      stepId: "insurance",
      value: yesNo("", draft.insuranceNeeded).trim(),
      fieldKeys: ["insurance"],
    },
    { key: "parking", label: "주차", stepId: "parking", value: yesNo("", draft.parkingType).trim(), fieldKeys: ["parking"] },
    {
      key: "elevator",
      label: "엘리베이터",
      stepId: "elevator",
      value: yesNo("", draft.elevatorNeeded).trim(),
      fieldKeys: [],
    },
    { key: "notes", label: "메모", stepId: "memo", value: draft.notes.trim(), fieldKeys: [] },
  ];
}

export function customerMissingFields(draft: CustomerFormDraft): string[] {
  return getMissingCustomerFields(customerValidationInputFromDraft(draft));
}

/* ───────── 매물 ───────── */

export const PROPERTY_DEPENDENCIES: DependencyMap = {
  roomType: [
    "dealType",
    "money",
    "moveIn",
    "loan",
    "insurance",
    "parking",
    "elevator",
    "options",
    "buildingInfo",
  ],
  dealType: ["money", "insurance"],
};

/** 건물 정보는 입력한 값만 요약한다. 모두 비어 있으면 빈 문자열(미입력). */
export function buildingInfoSummary(property: Property): string {
  const parts: string[] = [];
  if (property.floorsAbove != null) parts.push(`지상 ${property.floorsAbove}층`);
  if (property.floorsBasement != null) parts.push(`지하 ${property.floorsBasement}층`);
  if (property.landArea) parts.push(`토지 ${property.landArea}평`);
  if (property.buildingArea) parts.push(`건축 ${property.buildingArea}평`);
  for (const [key, n] of Object.entries(property.unitCounts ?? {})) {
    if (typeof n === "number" && n > 0) parts.push(`${key} ${n}`);
  }
  const parking = [
    property.parkingSpacesAbove ? `지상 ${property.parkingSpacesAbove}대` : "",
    property.parkingSpacesBasement ? `지하 ${property.parkingSpacesBasement}대` : "",
  ].filter(Boolean);
  if (parking.length > 0) parts.push(`주차 ${parking.join(" ")}`);
  else if (property.parkingSpaces) parts.push(`주차 ${property.parkingSpaces}대`);
  return parts.join(" · ");
}

/**
 * 매물 입력 슬라이드. 건너뛰는 기준은 `propertyValidation.ts`의 필수 조건과
 * `PropertyEditor`의 노출 조건을 따른다.
 * - 토지·건물: 거래종류(매매 고정) 생략. 토지는 입주일·대출·주차·엘리베이터도 생략
 * - 건물: 입주일 생략, 필수 대출·엘리베이터는 유지
 * - 상가·사무실: 대출·보증보험 생략. 아파트·오피스텔: 엘리베이터 생략
 */
export function propertySteps(property: Property): RegistrationStepSpec[] {
  const land = isLandType(property.roomType);
  const building = isBuildingType(property.roomType);
  const hideExtras = skipsResidentialExtras(property.roomType);
  const steps: RegistrationStepSpec[] = [
    {
      id: "contact",
      title: "연락처를 알려주세요",
      fields: ["partnerName", "partnerDong", "partnerPhone", "contacts"],
    },
    { id: "type", title: "어떤 매물인가요?", fields: ["roomType", "buildingKind", "roomCount"] },
  ];
  if (!land && !building) {
    steps.push({ id: "deal", title: "거래종류를 선택해 주세요", fields: ["dealType"] });
  }
  steps.push(
    {
      id: "money",
      title: property.dealType === "매매" || land || building ? "매매가는요?" : "금액은요?",
      fields: ["deposit"],
    },
    { id: "address", title: "매물 주소를 입력해 주세요", fields: ["address"] }
  );
  if (!land && !building) {
    steps.push({ id: "moveIn", title: "임대 희망일은요?", fields: ["moveIn"] });
  }
  if (!land && (building || !hideExtras)) {
    steps.push({ id: "loan", title: "대출이 가능한가요?", fields: ["loan"] });
  }
  if (!land && !building && !hideExtras && needsJeonseInsurance(property.dealType, property.roomType)) {
    steps.push({ id: "insurance", title: "전세보증보험 가입이 가능한가요?", fields: ["insurance"] });
  }
  if (!land && !building && !propertySkipsParkingSelection(property.roomType, property.dealType)) {
    steps.push({ id: "parking", title: "주차가 가능한가요?", fields: ["parking"] });
  }
  if (!land && !propertySkipsElevatorSelection(property.roomType)) {
    steps.push({ id: "elevator", title: "엘리베이터가 있나요?", fields: ["elevator"] });
  }
  if (!land && !building && !hideExtras) {
    steps.push({ id: "options", title: "옵션을 선택해 주세요", fields: [] });
  }
  if (building) {
    steps.push({ id: "buildingInfo", title: "건물 정보를 입력해 주세요", fields: [] });
  }
  steps.push({ id: "memo", title: "메모를 남기시겠어요?", fields: [] });
  return steps;
}

export function propertyReviewRows(property: Property): ReviewRowDef[] {
  const building = isBuildingType(property.roomType);
  const contact = property.hasPartnerAgency
    ? [property.partnerAgency?.name, property.partnerAgency?.dong, property.partnerAgency?.phone]
        .map((v) => (v ?? "").trim())
        .filter(Boolean)
        .join(" · ")
    : [property.tenantPhone, property.landlordPhone]
        .filter((v) => onlyDigits(v ?? "").length > 0)
        .map((v) => formatPhoneInput(v ?? ""))
        .join(" · ");
  const typeValue = [
    property.roomType,
    building ? property.buildingKind : "",
    property.roomCount && property.roomCount > 0 ? `방 ${property.roomCount}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const money =
    property.deposit > 0
      ? formatDepositRent(
          property.dealType ?? "",
          property.deposit,
          property.dealType === "월세" ? property.monthlyRent || undefined : undefined
        )
      : "";
  const address = isPlaceholderAddress(property.address ?? "")
    ? ""
    : [property.address.trim(), composeRestAddress(property.buildingName, property.roomNo)]
        .filter(Boolean)
        .join(" ");
  const moveIn = property.moveInVacant
    ? "공실"
    : property.moveInNegotiable
      ? "협의 가능"
      : property.moveInFrom
        ? formatMoveInRange(
            property.moveInFrom,
            property.moveInSingle ? property.moveInFrom : property.moveInTo
          )
        : "";
  const elevator =
    property.elevator === true ? "유" : property.elevator === false ? "무" : "";
  return [
    {
      key: "contact",
      label: "연락처",
      stepId: "contact",
      value: contact,
      fieldKeys: ["partnerName", "partnerDong", "partnerPhone", "contacts"],
    },
    {
      key: "roomType",
      label: "매물 유형",
      stepId: "type",
      value: typeValue,
      fieldKeys: ["roomType", "buildingKind", "roomCount"],
    },
    { key: "dealType", label: "거래종류", stepId: "deal", value: property.dealType ?? "", fieldKeys: ["dealType"] },
    { key: "money", label: "금액", stepId: "money", value: money, fieldKeys: ["deposit"] },
    { key: "address", label: "주소", stepId: "address", value: address, fieldKeys: ["address"] },
    { key: "moveIn", label: "임대 희망일", stepId: "moveIn", value: moveIn, fieldKeys: ["moveIn"] },
    { key: "loan", label: "대출", stepId: "loan", value: yesNo("", property.loanAvailable).trim(), fieldKeys: ["loan"] },
    {
      key: "insurance",
      label: "전세보증보험",
      stepId: "insurance",
      value: yesNo("", property.insuranceType).trim(),
      fieldKeys: ["insurance"],
    },
    { key: "parking", label: "주차", stepId: "parking", value: yesNo("", property.parkingType).trim(), fieldKeys: ["parking"] },
    { key: "elevator", label: "엘리베이터", stepId: "elevator", value: elevator, fieldKeys: ["elevator"] },
    { key: "options", label: "옵션", stepId: "options", value: (property.options ?? []).join(", "), fieldKeys: [] },
    { key: "buildingInfo", label: "건물 정보", stepId: "buildingInfo", value: buildingInfoSummary(property), fieldKeys: [] },
    { key: "notes", label: "메모", stepId: "memo", value: (property.notes ?? "").trim(), fieldKeys: [] },
  ];
}

export function propertyMissingFields(property: Property): string[] {
  return getMissingRequiredFields(property);
}
