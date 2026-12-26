import type { Property, PropertyUnitAddress } from "@/lib/types";
import { customerAsksParking } from "@/lib/customerParking";
import { customerCanSelectOptions, type CustomerFormDraft } from "@/lib/customerFormDraft";
import {
  effectiveCustomerDealType,
  customerValidationInputFromDraft,
} from "@/lib/customerFromDraft";
import { getMissingCustomerFields } from "@/lib/customerValidation";
import { getMissingRequiredFields } from "@/lib/propertyValidation";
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
import {
  formatDepositRent,
  formatMoney,
  formatMoveInRange,
  formatPhoneInput,
  isTalkPhoneComplete,
  needsJeonseInsurance,
  insuranceDepositOf,
  onlyDigits,
} from "@/lib/format";
import { composeRestAddress, validateUnitAddress } from "@/lib/propertyRoomNo";
import { isPlaceholderAddress, parseJibunDetail, parseSeoulAddress } from "@/lib/seoulRegions";
import { formatPreferredLocationLabel } from "@/lib/preferredLocation";
import {
  visibleConditions,
  type ConditionId,
  type ConditionSpec,
  type DependencyMap,
  type ReviewRowDef,
} from "@/lib/registrationFlow";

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

export const CUSTOMER_DEPENDENCIES: DependencyMap = {
  roomType: ["money", "moveIn", "loan", "insurance", "parking", "elevator"],
  dealType: ["money", "insurance"],
};

/** 고객 조건 장에서 적용되는 질문과 순서. */
export function customerConditions(
  roomType: string | undefined,
  dealType: string | undefined,
  deposit?: number
): ConditionSpec[] {
  const land = roomType === "토지";
  const landOrBuilding = land || roomType === "건물";
  const hideLoan = roomType === "상가" || roomType === "사무실" || landOrBuilding;
  const specs: ConditionSpec[] = [];
  if (!hideLoan) {
    specs.push({ id: "loan", required: true });
    if (needsJeonseInsurance(dealType, roomType, deposit)) {
      specs.push({ id: "insurance", required: true });
    }
  }
  // 11: 매매 고객은 주차를 묻지 않는다(토지·건물 기존 생략 포함)
  if (customerAsksParking(roomType, dealType)) specs.push({ id: "parking", required: true });
  if (!land) specs.push({ id: "elevator", required: true });
  if (customerCanSelectOptions(roomType)) specs.push({ id: "options", required: false });
  return specs;
}

const isYesNo = (v: string | undefined) => v === "유" || v === "무";

const CONDITION_ROW_KEYS: readonly string[] = ["loan", "insurance", "parking", "elevator", "options"];

/** 적용되지 않는 조건 행(대출·보증보험·주차·엘리베이터·옵션)을 확인 화면에서 숨긴다. */
function withApplicableConditionRows(
  rows: ReviewRowDef[],
  specs: readonly ConditionSpec[]
): ReviewRowDef[] {
  const applicable = new Set<string>(specs.map((c) => c.id));
  return rows.filter(
    (r) => !CONDITION_ROW_KEYS.includes(r.key) || applicable.has(r.key)
  );
}

export function customerConditionFilled(
  draft: CustomerFormDraft
): Partial<Record<ConditionId, boolean>> {
  return {
    loan: isYesNo(draft.loanNeeded),
    insurance: isYesNo(draft.insuranceNeeded),
    parking: isYesNo(draft.parkingType),
    elevator: isYesNo(draft.elevatorNeeded),
    options: draft.preferredOptions.length > 0,
  };
}

/** 지금 화면에 보여줄 고객 조건 질문 */
export function visibleCustomerConditions(draft: CustomerFormDraft): ConditionId[] {
  return visibleConditions(
    customerConditions(
      draft.roomType,
      effectiveCustomerDealType(draft),
      insuranceDepositOf(draft.deposit, draft.depositTo)
    ),
    customerConditionFilled(draft)
  );
}

/**
 * 고객 입력 슬라이드. 건너뛰는 기준은 `customerValidation.ts`의 필수 조건과
 * `CustomerFormFields`의 노출 조건을 따른다.
 * - 고객명은 선택, 전화번호는 필수이며 `고객 연락처` 한 장에 함께 표시
 * - 토지·건물: 거래종류(매매 고정) 생략. 토지는 입주일·엘리베이터도 생략
 * - 거래종류 → 매물유형 → 희망 금액 순서. 토지·건물은 거래종류 장을 생략하고 매매가만 받는다
 * - 대출·보증보험·주차·엘리베이터는 `조건` 한 장에 순서대로 표시. 적용 항목이 없으면 생략
 * - 건물 매수 고객의 입주 희망일은 유지(비입주는 그 슬라이드에서 선택)
 */
export function customerSteps(draft: CustomerFormDraft): RegistrationStepSpec[] {
  const type = draft.roomType;
  const land = type === "토지";
  const landOrBuilding = land || type === "건물";
  const deal = effectiveCustomerDealType(draft);
  const steps: RegistrationStepSpec[] = [];
  // 거래종류는 매물유형보다 먼저 묻는다. 토지·건물은 매매로 고정이라 생략한다.
  if (!landOrBuilding) {
    steps.push({ id: "deal", title: "어떤 거래를 찾으세요?", fields: ["dealType"] });
  }
  steps.push(
    {
      id: "type",
      title: "어떤 매물을 찾으세요?",
      fields: ["roomType", "buildingKind", "roomCount", "bathroomCount", "usableArea"],
    },
    {
      id: "money",
      title: landOrBuilding ? "희망 매매가는요?" : "희망 금액은요?",
      fields: ["deposit", "depositTo", "monthlyRent", "monthlyRentTo"],
    },
    { id: "location", title: "희망 지역을 선택해 주세요", fields: ["preferredLocation"] }
  );
  if (!land) {
    steps.push({ id: "moveIn", title: "입주 희망일은요?", fields: ["moveIn"] });
  }
  const conditions = customerConditions(
    type,
    deal,
    insuranceDepositOf(draft.deposit, draft.depositTo)
  );
  if (conditions.length > 0) {
    steps.push({
      id: "conditions",
      title: "조건을 알려주세요",
      fields: conditions.filter((c) => c.required).map((c) => c.id),
    });
  }
  // 연락처는 추가내용 직전. 미입력은 확인 화면에서 안내하므로 이동은 막지 않는다.
  steps.push(
    { id: "contact", title: "고객 연락처를 알려주세요", fields: ["phone"] },
    { id: "memo", title: "추가내용을 남기시겠어요?", fields: [] }
  );
  return steps;
}

function yesNo(label: string, v: string | undefined): string {
  return v === "유" || v === "무" ? `${label} ${v}` : "";
}

/** 고객 조건 확인 행 표시: 유 → 필요, 무 → 무관, 미선택은 빈값 */
function customerNeed(v: string | undefined): string {
  return v === "유" ? "필요" : v === "무" ? "무관" : "";
}

function areaLabel(area: number | undefined): string {
  return typeof area === "number" && area > 0 ? `${area}평` : "";
}

export function customerReviewRows(draft: CustomerFormDraft): ReviewRowDef[] {
  const deal = effectiveCustomerDealType(draft);
  const typeParts = [
    draft.roomType,
    draft.roomType === "건물" ? draft.buildingKind : "",
    needsRoomBathCounts(draft.roomType) && draft.roomCount > 0
      ? `방 ${draft.roomCount}`
      : "",
    needsRoomBathCounts(draft.roomType) && draft.bathroomCount > 0
      ? `화장실 ${draft.bathroomCount}`
      : "",
    // 토지·건물은 거래종류가 매매로 고정이라 거래 행 대신 유형 행에 표시한다.
    draft.roomType === "토지" || draft.roomType === "건물" ? "매매" : "",
  ].filter(Boolean);
  const rent = deal === "월세" ? draft.monthlyRent || undefined : undefined;
  const noDeposit = deal === "월세" && draft.depositNone && draft.deposit === 0;
  const money = noDeposit
    ? [
        !draft.depositSingle && draft.depositTo > 0
          ? `보증금 없음~${formatMoney(draft.depositTo)}`
          : "보증금 없음",
        rent
          ? `월세 ${formatMoney(rent)}${
              !draft.monthlyRentSingle && draft.monthlyRentTo > rent
                ? `~${formatMoney(draft.monthlyRentTo)}`
                : ""
            }`
          : "",
      ]
        .filter(Boolean)
        .join(" / ")
    : draft.deposit > 0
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
  const rows: ReviewRowDef[] = [
    { key: "dealType", label: "거래종류", stepId: "deal", value: deal, fieldKeys: ["dealType"] },
    {
      key: "roomType",
      label: "매물 유형",
      stepId: "type",
      value: typeParts.join(" · "),
      fieldKeys: ["roomType", "buildingKind", "roomCount", "bathroomCount"],
    },
  ];
  if (isUnitRoomType(draft.roomType)) {
    rows.push({
      key: "usableArea",
      label: "평형",
      stepId: "type",
      value: areaLabel(draft.usableArea),
      fieldKeys: ["usableArea"],
    });
  }
  rows.push(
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
      // 고객 상세(CustomerBrief)와 같은 표시: '강동구 · 천호동', 구 전체는 '전체'. 저장 배열은 바꾸지 않는다.
      value: formatPreferredLocationLabel(
        { preferredGus: draft.preferredGus, preferredDongs: draft.preferredDongs },
        { collapseFullGu: true }
      ),
      fieldKeys: ["preferredLocation"],
    },
    { key: "moveIn", label: "입주 희망일", stepId: "moveIn", value: moveIn, fieldKeys: ["moveIn"] },
    { key: "loan", label: "대출", stepId: "conditions", value: customerNeed(draft.loanNeeded), fieldKeys: ["loan"] },
    {
      key: "insurance",
      label: "전세보증보험",
      stepId: "conditions",
      value: customerNeed(draft.insuranceNeeded),
      fieldKeys: ["insurance"],
    },
    { key: "parking", label: "주차", stepId: "conditions", value: customerNeed(draft.parkingType), fieldKeys: ["parking"] },
    {
      key: "elevator",
      label: "엘리베이터",
      stepId: "conditions",
      value: customerNeed(draft.elevatorNeeded),
      fieldKeys: ["elevator"],
    },
    { key: "options", label: "희망 옵션", stepId: "conditions", value: draft.preferredOptions.length ? draft.preferredOptions.join(", ") : draft.optionsNone ? "무관" : "", fieldKeys: [] },
    { key: "name", label: "고객명", stepId: "contact", value: draft.name.trim(), fieldKeys: [] },
    {
      key: "phone",
      label: "전화번호",
      stepId: "contact",
      value: onlyDigits(draft.phone) ? formatPhoneInput(draft.phone) : "",
      fieldKeys: ["phone"],
    },
    { key: "notes", label: "추가내용", stepId: "memo", value: draft.notes.trim(), fieldKeys: [] }
  );
  const landOrBuilding = draft.roomType === "토지" || draft.roomType === "건물";
  return withApplicableConditionRows(
    // 거래 종류가 매매로 고정된 유형은 선택 항목이 아니므로 행을 숨긴다.
    landOrBuilding ? rows.filter((r) => r.key !== "dealType") : rows,
    customerConditions(
      draft.roomType,
      deal,
      insuranceDepositOf(draft.deposit, draft.depositTo)
    )
  );
}

/** 신규 슬라이드 등록용 필수 검사. 평형(requireArea)을 포함한다. */
export function customerMissingFields(draft: CustomerFormDraft): string[] {
  return getMissingCustomerFields(
    customerValidationInputFromDraft(draft, { requireArea: true })
  );
}

/* ───────── 매물 ───────── */

export const PROPERTY_DEPENDENCIES: DependencyMap = {
  roomType: [
    "money",
    "monthlyRent",
    "maintenance",
    "moveIn",
    "loan",
    "insurance",
    "parking",
    "elevator",
    "options",
    "buildingInfo",
  ],
  dealType: ["money", "monthlyRent", "maintenance", "insurance"],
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

/** 매물 `조건` 장에서 적용되는 질문 (대출 → 전세보증보험 → 주차 → 엘리베이터 → 옵션) */
export function propertyConditions(property: Property): ConditionSpec[] {
  const land = isLandType(property.roomType);
  const building = isBuildingType(property.roomType);
  const hideExtras = skipsResidentialExtras(property.roomType);
  const amenities = propertyAmenities(property);
  const specs: ConditionSpec[] = [];
  if (!land && (building || !hideExtras)) specs.push({ id: "loan", required: true });
  if (
    !land &&
    !building &&
    !hideExtras &&
    needsJeonseInsurance(property.dealType, property.roomType, property.deposit)
  ) {
    specs.push({ id: "insurance", required: true });
  }
  if (amenities.parking) specs.push({ id: "parking", required: true });
  if (amenities.elevator) specs.push({ id: "elevator", required: true });
  // 신규 등록에서는 옵션 있음/없음을 답해야 조건 장을 마칠 수 있다(빈 목록만으로는 미확인)
  if (amenities.options) specs.push({ id: "options", required: true });
  return specs;
}

export function propertyConditionFilled(
  property: Property,
  opts: Pick<PropertyDraftOptions, "optionsNone"> = {}
): Partial<Record<ConditionId, boolean>> {
  return {
    options: (property.options ?? []).length > 0 || opts.optionsNone === true,
    loan: isYesNo(property.loanAvailable),
    insurance: isYesNo(property.insuranceType),
    parking: isYesNo(property.parkingType),
    elevator: property.elevator === true || property.elevator === false,
  };
}

/** 지금 화면에 보여줄 매물 조건 질문 */
export function visiblePropertyConditions(
  property: Property,
  opts: Pick<PropertyDraftOptions, "optionsNone"> = {}
): ConditionId[] {
  return visibleConditions(
    propertyConditions(property),
    propertyConditionFilled(property, opts)
  );
}

/** `주차·엘리베이터·옵션` 항목 적용 여부 */
export function propertyAmenities(property: Property): {
  parking: boolean;
  elevator: boolean;
  options: boolean;
} {
  const land = isLandType(property.roomType);
  const building = isBuildingType(property.roomType);
  return {
    parking:
      !land &&
      !building &&
      !propertySkipsParkingSelection(property.roomType, property.dealType),
    elevator: !land && !propertySkipsElevatorSelection(property.roomType),
    options: !land && !building && !skipsResidentialExtras(property.roomType),
  };
}

/**
 * 매물 입력 슬라이드. 건너뛰는 기준은 `propertyValidation.ts`의 필수 조건과
 * `PropertyEditor`의 노출 조건을 따른다.
 * - 거래 종류·금액·관리비는 한 장. 토지·건물은 거래종류 없이 매매가부터 표시
 * - 토지는 입주일·대출·주차·엘리베이터를 생략, 건물은 입주일 생략(대출·엘리베이터 유지)
 * - 주차·엘리베이터·옵션은 한 장이며 적용되는 항목이 없으면 생략
 */
export function propertySteps(property: Property): RegistrationStepSpec[] {
  const land = isLandType(property.roomType);
  const building = isBuildingType(property.roomType);
  const steps: RegistrationStepSpec[] = [];
  if (!land && !building) {
    steps.push({ id: "deal", title: "어떤 거래인가요?", fields: ["dealType"] });
  }
  steps.push(
    {
      id: "type",
      title: "어떤 매물인가요?",
      fields: ["roomType", "buildingKind", "roomCount", "bathroomCount", "usableArea"],
    },
    {
      id: "money",
      title: land || building ? "매매가는요?" : "거래 금액은요?",
      // 전세·월세는 관리비(0=없음)도 이 단계에서 받는다(새 등록 필수)
      fields: property.dealType === "월세" && !land && !building
        ? ["deposit", "monthlyRent", "maintenance"]
        : property.dealType === "전세" && !land && !building
          ? ["deposit", "maintenance"]
          : ["deposit"],
    },
    { id: "address", title: "매물 주소를 입력해 주세요", fields: ["address"] }
  );
  if (!land && !building) {
    steps.push({ id: "moveIn", title: "입주 가능일은요?", fields: ["moveIn"] });
  }
  const conditions = propertyConditions(property);
  if (conditions.length > 0) {
    steps.push({
      id: "conditions",
      title: "조건을 알려주세요",
      fields: conditions.filter((c) => c.required).map((c) => c.id),
    });
  }
  if (building) {
    steps.push({ id: "buildingInfo", title: "건물 정보를 입력해 주세요", fields: [] });
  }
  steps.push(
    {
      id: "contact",
      title: "연락처를 알려주세요",
      fields: ["partnerName", "partnerDong", "partnerPhone", "contacts"],
    },
    { id: "memo", title: "추가내용을 남기시겠어요?", fields: [] }
  );
  return steps;
}

/**
 * 신규 등록 초안 전용 옵션. `noDeposit`은 월세에서 `보증금 없음`을 명시했는지(저장하지 않는 초안 상태).
 */
export interface PropertyDraftOptions {
  noDeposit?: boolean;
  /**
   * 주거용 옵션에 `없음`을 명시했는지(저장하지 않는 초안 상태). 빈 목록만으로는 `없음`이 아니라 미확인이다.
   * 옵션을 하나라도 고르면 자동으로 `있음`이므로 이 값은 빈 목록일 때만 의미가 있다.
   */
  optionsNone?: boolean;
  /** 구조화 주소(unitAddress)를 필수로 검사 — 신규 매물 등록(토지·건물 제외) */
  requireUnit?: boolean;
}

/** 확인 행·검증에 쓰는 구조 주소 필드 키 */
export const UNIT_ADDRESS_FIELD = "unitAddress";

/** 신규 구조 주소 대상(토지·건물 제외)의 누락·미확인·충돌 오류 문구. 대상이 아니거나 정상이면 null */
export function propertyUnitError(
  property: Property & { unitAddress?: PropertyUnitAddress }
): string | null {
  if (isLandType(property.roomType) || isBuildingType(property.roomType)) {
    return null;
  }
  return validateUnitAddress(property.unitAddress, { required: true });
}

/** 구·동은 채워졌고 지번만 없을 때 확인 화면에 보여 줄 문구 */
function addressWithoutJibun(address: string | undefined): string | undefined {
  const { gu, dong, detail } = parseSeoulAddress(address ?? "");
  return gu && dong && !parseJibunDetail(detail).main ? `${gu} ${dong} · 지번 필요` : undefined;
}

export function propertyReviewRows(
  property: Property,
  opts: PropertyDraftOptions = {}
): ReviewRowDef[] {
  const building = isBuildingType(property.roomType);
  const agency = property.hasPartnerAgency
    ? {
        name: (property.partnerAgency?.name ?? "").trim(),
        dong: (property.partnerAgency?.dong ?? "").trim(),
        phone: (property.partnerAgency?.phone ?? "").trim(),
      }
    : undefined;
  const ownerRole = property.dealType === "매매" || building || isLandType(property.roomType) ? "매도인" : "임대인";
  const contacts = agency
    ? undefined
    : [
        { role: "임차인", phone: property.tenantPhone },
        { role: ownerRole, phone: property.landlordPhone },
      ]
        .filter((c) => onlyDigits(c.phone ?? "").length > 0)
        .map((c) => ({ role: c.role, phone: formatPhoneInput(c.phone ?? "") }));
  const contact = agency
    ? [agency.name, agency.dong, agency.phone].filter(Boolean).join(" · ")
    : (contacts ?? []).map((c) => c.phone).join(" · ");
  const typeValue = [
    property.roomType,
    building ? property.buildingKind : "",
    (property.roomType === "원룸" || needsRoomBathCounts(property.roomType)) && property.roomCount && property.roomCount > 0
      ? `방 ${property.roomCount}`
      : "",
    (property.roomType === "원룸" || needsRoomBathCounts(property.roomType)) && property.bathroomCount && property.bathroomCount > 0
      ? `화장실 ${property.bathroomCount}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  // 월세는 보증금을 `금액` 행에 유지하고 월세액은 별도 행으로 검증한다.
  const isRent = property.dealType === "월세";
  const noDeposit = isRent && opts.noDeposit === true && property.deposit === 0;
  const money = noDeposit
    ? "보증금 없음"
    : property.deposit > 0
      ? formatDepositRent(isRent ? "전세" : property.dealType ?? "", property.deposit)
      : "";
  const rentValue =
    property.monthlyRent && property.monthlyRent > 0
      ? formatMoney(property.monthlyRent)
      : "";
  const maintenance =
    property.maintenanceFee === 0
      ? "없음"
      : property.maintenanceFee && property.maintenanceFee > 0
      ? [
          `${property.maintenanceFee}만원`,
          (property.maintenanceIncludes ?? []).length > 0
            ? `포함 ${(property.maintenanceIncludes ?? []).join(", ")}`
            : "",
        ]
          .filter(Boolean)
          .join(" · ")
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
  const rows: ReviewRowDef[] = [
    { key: "dealType", label: "거래종류", stepId: "deal", value: property.dealType ?? "", fieldKeys: ["dealType"] },
    {
      key: "roomType",
      label: "매물 유형",
      stepId: "type",
      value: typeValue,
      fieldKeys: ["roomType", "buildingKind", "roomCount", "bathroomCount"],
    },
  ];
  if (isUnitRoomType(property.roomType)) {
    rows.push({
      key: "usableArea",
      label: "평형",
      stepId: "type",
      value: areaLabel(property.usableArea),
      fieldKeys: ["usableArea"],
    });
  }
  rows.push({ key: "money", label: "금액", stepId: "money", value: money, fieldKeys: ["deposit"] });
  if (isRent && !isBuildingType(property.roomType) && !isLandType(property.roomType)) {
    rows.push({ key: "monthlyRent", label: "월세", stepId: "money", value: rentValue, fieldKeys: ["monthlyRent"] });
  }
  if (needsMaintenanceFee(property.dealType, property.roomType)) {
    rows.push({ key: "maintenance", label: "관리비", stepId: "money", value: maintenance, fieldKeys: ["maintenance"] });
  }
  rows.push(
    { key: "address", label: "주소", stepId: "address", value: address, partial: addressWithoutJibun(property.address), fieldKeys: ["address", UNIT_ADDRESS_FIELD] },
    { key: "moveIn", label: "입주 가능일", stepId: "moveIn", value: moveIn, fieldKeys: ["moveIn"] },
    { key: "loan", label: "대출", stepId: "conditions", value: yesNo("", property.loanAvailable).trim(), fieldKeys: ["loan"] },
    {
      key: "insurance",
      label: "전세보증보험",
      stepId: "conditions",
      value: yesNo("", property.insuranceType).trim(),
      fieldKeys: ["insurance"],
    },
    { key: "parking", label: "주차", stepId: "conditions", value: yesNo("", property.parkingType).trim(), fieldKeys: ["parking"] },
    { key: "elevator", label: "엘리베이터", stepId: "conditions", value: elevator, fieldKeys: ["elevator"] },
    {
      key: "options",
      label: "옵션",
      stepId: "conditions",
      value:
        (property.options ?? []).length > 0
          ? (property.options ?? []).join(", ")
          : opts.optionsNone === true
            ? "없음"
            : "",
      fieldKeys: ["options"],
    },
    { key: "buildingInfo", label: "건물 정보", stepId: "buildingInfo", value: buildingInfoSummary(property), fieldKeys: [] },
    {
      key: "contact",
      label: "연락처",
      stepId: "contact",
      value: contact,
      contacts,
      agency,
      fieldKeys: ["partnerName", "partnerDong", "partnerPhone", "contacts"],
    },
    { key: "notes", label: "추가내용", stepId: "memo", value: (property.notes ?? "").trim(), fieldKeys: [] }
  );
  const fixedDeal = isLandType(property.roomType) || building;
  return withApplicableConditionRows(
    fixedDeal ? rows.filter((r) => r.key !== "dealType") : rows,
    propertyConditions(property)
  );
}

/** 신규 슬라이드 등록용 필수 검사. 평형(requireArea)을 포함한다. */
export function propertyMissingFields(
  property: Property,
  opts: PropertyDraftOptions = {}
): string[] {
  const missing: string[] = getMissingRequiredFields(property, {
    requireArea: true,
    noDepositConfirmed: opts.noDeposit === true,
    requireOptionsAnswer: true,
    requireMaintenance: true,
    optionsNoneConfirmed: opts.optionsNone === true,
  });
  // 신규 등록: 임차인·임대인 중 최소 한 개는 형식이 완성된 번호여야 한다(010 미완성은 불가).
  // 공동중개 번호는 기존 검사(번호 입력 여부)를 그대로 따른다.
  const partnerPhone = property.hasPartnerAgency
    ? onlyDigits(property.partnerAgency?.phone ?? "")
    : "";
  const contactsOk =
    isTalkPhoneComplete(property.tenantPhone ?? "") ||
    isTalkPhoneComplete(property.landlordPhone ?? "") ||
    Boolean(partnerPhone);
  const at = missing.indexOf("contacts");
  if (contactsOk && at >= 0) missing.splice(at, 1);
  else if (!contactsOk && at < 0) {
    const partnerKeys = missing.filter((k) => k.startsWith("partner")).length;
    missing.splice(partnerKeys, 0, "contacts");
  }
  if (opts.requireUnit && propertyUnitError(property)) {
    missing.push(UNIT_ADDRESS_FIELD);
  }
  return missing;
}
