import {
  defaultRoomBathCounts,
  isRoomCountFixed,
  keptRoomBathCounts,
  isUnitRoomType,
  needsRoomBathCounts,
  normalizeBuildingKind,
  normalizeRoomType,
  PROPERTY_OPTIONS,
  skipsResidentialExtras,
} from "@/lib/constants";
import {
  applyDealTypeToMoney,
  isDealMoneyCleared,
} from "@/lib/dealTypeMoney";
import {
  formatPhoneInput,
  needsJeonseInsurance,
  insuranceDepositOf,
  onlyDigits,
  customerLoanValue,
} from "@/lib/format";
import {
  completedPreferredGus,
  defaultPreferredLocation,
} from "@/lib/preferredLocation";
import type { BuildingKind, Customer, DealType, RoomType } from "@/lib/types";

export function customerCanSelectOptions(roomType: string | undefined): boolean {
  return Boolean(roomType) && roomType !== "토지" && roomType !== "건물" && !skipsResidentialExtras(roomType);
}

export type YesNoBlank = "유" | "무" | "";

export type CustomerFormDraft = {
  name: string;
  phone: string;
  dealType: DealType | "";
  roomType: RoomType | "";
  buildingKind: BuildingKind | "";
  roomCount: number;
  bathroomCount: number;
  deposit: number;
  depositTo: number;
  depositSingle: boolean;
  /**
   * 월세에서 `보증금 없음`(최소 0원)을 명시했는지. 초안 전용이며 DB에는 저장하지 않는다.
   * 초기값 0·공란은 미입력이므로 false로 둔다.
   */
  depositNone: boolean;
  /** 범위 입력의 `까지` 경계를 명시적 0으로 입력했는지(공란과 구분). 초안 전용 */
  depositToNone: boolean;
  monthlyRent: number;
  monthlyRentTo: number;
  monthlyRentSingle: boolean;
  nonOccupancy: boolean;
  moveInFrom: string;
  moveInTo: string;
  moveInSingle: boolean;
  loanNeeded: YesNoBlank;
  parkingType: YesNoBlank;
  insuranceNeeded: YesNoBlank;
  elevatorNeeded: YesNoBlank;
  notes: string;
  preferredOptions: string[];
  /** 희망 옵션을 `무관`으로 답함(저장하지 않는 초안 상태). 빈 옵션과 미선택을 구분한다. */
  optionsNone?: boolean;
  landCategory: string;
  usableArea?: number;
  preferredGus: string[];
  preferredDongs: string[];
  workspaceShared: boolean;
};

/** 저장된 유/무만 이어받는다. 누락값은 무로 채우지 않고 미선택으로 둔다. */
function initialYesNo(value: "유" | "무" | undefined): YesNoBlank {
  return value === "유" || value === "무" ? value : "";
}

function initialMoneySingle(
  explicit: boolean | undefined,
  from: number | undefined,
  to: number | undefined
): boolean {
  if (explicit != null) return explicit;
  if (to != null && to > 0 && to !== from) return false;
  return true;
}

function initialMoveInSingle(initial?: Customer): boolean {
  if (initial?.moveInSingle != null) return initial.moveInSingle;
  if (initial?.moveInFrom && initial?.moveInTo) {
    return initial.moveInFrom === initial.moveInTo;
  }
  return false;
}

function initialPreferred(initial?: Customer): {
  preferredGus: string[];
  preferredDongs: string[];
} {
  if (initial?.preferredGus?.length) {
    return {
      preferredGus: initial.preferredGus,
      preferredDongs: initial.preferredDongs ?? [],
    };
  }
  if (initial?.preferredDongs?.length) {
    return {
      preferredGus: completedPreferredGus([], initial.preferredDongs),
      preferredDongs: initial.preferredDongs,
    };
  }
  if (initial) return { preferredGus: [], preferredDongs: [] };
  return defaultPreferredLocation();
}

export function isCustomerLandOrBuilding(roomType: RoomType | ""): boolean {
  return roomType === "토지" || roomType === "건물";
}

export function createCustomerFormDraft(
  initial?: Customer,
  opts?: { restore?: boolean }
): CustomerFormDraft {
  const roomType =
    normalizeRoomType(initial?.roomType) ?? initial?.roomType ?? "";
  // 저장된 방·화장실 수가 없으면 비워 둔다(정해진 투룸 방 수만 채운다)
  const fixedRoomCount = isRoomCountFixed(roomType)
    ? defaultRoomBathCounts(roomType).roomCount
    : 0;
  const loc = initialPreferred(initial);
  const deposit = initial?.deposit ?? 0;
  const monthlyRent = initial?.monthlyRent ?? 0;
  const saleNonOccupancy =
    (initial?.dealType ?? "") === "매매" && Boolean(initial?.nonOccupancy);
  const clearMoveIn = Boolean(opts?.restore) && !saleNonOccupancy;

  return {
    name: initial?.name ?? "",
    phone: formatPhoneInput(initial?.phone ?? ""),
    dealType: initial?.dealType ?? "",
    roomType,
    buildingKind: normalizeBuildingKind(initial?.buildingKind) ?? "",
    roomCount:
      initial?.roomCount && initial.roomCount > 0
        ? initial.roomCount
        : fixedRoomCount,
    // 저장된 화장실 수가 없으면 비워 둔다(기본값으로 채우면 입력하지 않은 값이 저장된다)
    bathroomCount:
      initial?.bathroomCount && initial.bathroomCount > 0
        ? initial.bathroomCount
        : 0,
    deposit,
    depositTo: initial?.depositTo ?? initial?.deposit ?? 0,
    depositSingle: initialMoneySingle(
      initial?.depositSingle,
      initial?.deposit,
      initial?.depositTo
    ),
    // 저장된 무보증 월세(보증금 0)는 다시 편집할 때 명시한 값으로 본다.
    depositNone: initial?.dealType === "월세" && initial.deposit === 0,
    depositToNone:
      initial?.dealType === "월세" &&
      (initial.depositTo ?? initial.deposit ?? 0) === 0 &&
      initial.deposit === 0,
    monthlyRent,
    monthlyRentTo: initial?.monthlyRentTo ?? initial?.monthlyRent ?? 0,
    monthlyRentSingle: initialMoneySingle(
      initial?.monthlyRentSingle,
      initial?.monthlyRent,
      initial?.monthlyRentTo
    ),
    nonOccupancy: initial?.nonOccupancy ?? false,
    moveInFrom: clearMoveIn
      ? ""
      : initial?.moveInFrom ?? initial?.moveInDate ?? "",
    moveInTo: clearMoveIn ? "" : initial?.moveInTo ?? "",
    moveInSingle: clearMoveIn ? false : initialMoveInSingle(initial),
    loanNeeded: initial ? (customerLoanValue(initial) ?? "") : "",
    // 기존 고객의 누락 조건은 `무`로 채우지 않고 미선택으로 두어 소유자가 보완하게 한다.
    parkingType: initialYesNo(initial?.parkingType),
    insuranceNeeded: initialYesNo(initial?.insuranceNeeded),
    elevatorNeeded: initialYesNo(initial?.elevatorNeeded),
    notes: initial?.notes ?? "",
    preferredOptions: PROPERTY_OPTIONS.filter((option) => initial?.preferredOptions?.includes(option)),
    landCategory: initial?.landCategory ?? "",
    usableArea: initial?.usableArea,
    preferredGus: loc.preferredGus,
    preferredDongs: loc.preferredDongs,
    workspaceShared: initial ? initial.workspaceShared === true : false,
  };
}

export function customerFormHasContent(draft: CustomerFormDraft): boolean {
  return Boolean(
    draft.name.trim() ||
      onlyDigits(draft.phone).length >= 7 ||
      draft.notes.trim() ||
      draft.deposit > 0 ||
      draft.depositNone ||
      draft.depositToNone ||
      draft.preferredDongs.length > 0
  );
}

export function applyCustomerDealType(
  draft: CustomerFormDraft,
  next: DealType | ""
): CustomerFormDraft {
  const prev =
    (isCustomerLandOrBuilding(draft.roomType) ? "매매" : draft.dealType) ||
    draft.dealType;
  const money = applyDealTypeToMoney(prev, next, {
    deposit: draft.deposit,
    depositTo: draft.depositTo,
    monthlyRent: draft.monthlyRent,
    monthlyRentTo: draft.monthlyRentTo,
  });
  // 11: 매매(주차 미적용) → 임대로 바뀌면 숨겨졌던 값·내부 기본값으로 필수를 통과하지 않게 미선택으로 돌린다
  const parkingType =
    prev === "매매" &&
    next !== "매매" &&
    !isCustomerLandOrBuilding(draft.roomType)
      ? ""
      : draft.parkingType;
  // 매매에서 고른 대출·엘리베이터 조건은 전세·월세로 바꾸면 새 거래의 답이 아니므로 미선택으로 돌린다.
  // 상가·사무실·토지·건물은 화면에 없는 내부 기본값이라 건드리지 않는다.
  const leavingSale =
    prev === "매매" &&
    (next === "전세" || next === "월세") &&
    !["상가", "사무실", "토지", "건물"].includes(draft.roomType);
  return {
    ...draft,
    dealType: next,
    parkingType,
    loanNeeded: leavingSale ? "" : draft.loanNeeded,
    elevatorNeeded: leavingSale ? "" : draft.elevatorNeeded,
    nonOccupancy: next !== "매매" ? false : draft.nonOccupancy,
    insuranceNeeded: needsJeonseInsurance(
      next,
      draft.roomType,
      // 월세로 바뀌며 금액이 비면 미확정으로 보고 기존 보험값을 유지한다
      next === "월세" && insuranceDepositOf(money.deposit, money.depositTo) <= 0
        ? undefined
        : insuranceDepositOf(money.deposit, money.depositTo)
    )
      ? draft.insuranceNeeded
      : "",
    deposit: money.deposit,
    depositTo: money.depositTo,
    // 거래 유형을 바꾸면 무보증 확정은 다시 선택하게 한다(월세 유지이고 보증금이 그대로 0일 때만 유지).
    depositNone:
      next === "월세" && prev === "월세" && draft.depositNone && money.deposit === 0,
    depositToNone:
      next === "월세" &&
      prev === "월세" &&
      draft.depositToNone &&
      money.depositTo === 0,
    monthlyRent: money.monthlyRent,
    monthlyRentTo: money.monthlyRentTo,
    ...(isDealMoneyCleared(money)
      ? { depositSingle: true, monthlyRentSingle: true }
      : {}),
  };
}

/**
 * `보증금 없음` 선택·해제. 선택하면 보증금을 명시적 0원으로 두고 보험 응답은 비운다(무보증은 보험 대상이 아님).
 * 해제하면 확정 상태만 지워 다시 미입력으로 돌아간다.
 */
export function applyCustomerDepositNone(
  draft: CustomerFormDraft,
  on: boolean
): CustomerFormDraft {
  if (!on) {
    return {
      ...draft,
      depositNone: false,
      depositToNone: draft.depositSingle ? false : draft.depositToNone,
    };
  }
  if (draft.dealType !== "월세") return draft;
  return {
    ...draft,
    depositNone: true,
    depositToNone: draft.depositSingle ? true : draft.depositToNone,
    deposit: 0,
    depositTo: draft.depositSingle ? 0 : draft.depositTo,
    insuranceNeeded: "",
  };
}

export function applyCustomerRoomType(
  draft: CustomerFormDraft,
  next: RoomType,
  opts?: {
    /** 신규 등록: 월세·전세를 먼저 고른 뒤 토지·건물로 바꾸면 임대 금액을 비우고 매매가를 새로 받는다 */
    clearRentOnLandOrBuilding?: boolean;
  }
): CustomerFormDraft {
  const priorDeal = isCustomerLandOrBuilding(draft.roomType) ? "매매" : draft.dealType;
  let nextDraft: CustomerFormDraft = { ...draft, roomType: next };
  if (
    opts?.clearRentOnLandOrBuilding &&
    (next === "토지" || next === "건물") &&
    (priorDeal === "월세" || priorDeal === "전세")
  ) {
    nextDraft = {
      ...nextDraft,
      deposit: 0,
      depositTo: 0,
      monthlyRent: 0,
      monthlyRentTo: 0,
      depositSingle: true,
      monthlyRentSingle: true,
      depositNone: false,
      depositToNone: false,
      dealType: "매매",
    };
  }
  if (
    next === "상가" ||
    next === "사무실" ||
    next === "토지" ||
    next === "건물"
  ) {
    nextDraft.loanNeeded = "무";
    nextDraft.insuranceNeeded = "";
  }
  // 비대상 유형에서 내부 기본값으로 들어간 대출·주차 `무`는 사용자의 답이 아니므로,
  // 다시 적용되는 유형으로 돌아오면 미선택으로 되돌려 재선택하게 한다.
  const hidesLoan = (t: string) =>
    t === "상가" || t === "사무실" || t === "토지" || t === "건물";
  if (hidesLoan(draft.roomType) && !hidesLoan(next)) {
    nextDraft.loanNeeded = "";
  }
  if (
    (draft.roomType === "토지" || draft.roomType === "건물") &&
    next !== "토지" &&
    next !== "건물"
  ) {
    nextDraft.parkingType = "";
  }
  // 토지는 엘리베이터 비대상이므로 남은 기본 `무`를 다른 유형으로 가져가지 않고 재선택하게 한다.
  if (draft.roomType === "토지" && next !== "토지") {
    nextDraft.elevatorNeeded = "";
  }
  if (next === "토지" || next === "건물") {
    nextDraft = applyCustomerDealType(nextDraft, "매매");
    nextDraft.parkingType = "무";
  } else if (draft.roomType === "토지" || draft.roomType === "건물") {
    nextDraft = applyCustomerDealType(nextDraft, "");
  }
  if (next === "토지") {
    nextDraft.moveInFrom = "";
    nextDraft.moveInTo = "";
    nextDraft.moveInSingle = false;
    nextDraft.nonOccupancy = false;
  } else if (draft.roomType === "토지") {
    nextDraft.landCategory = "";
  }
  if (next !== "건물") {
    nextDraft.buildingKind = "";
  }
  if (needsRoomBathCounts(next)) {
    const counts = keptRoomBathCounts(next, draft);
    nextDraft.roomCount = counts.roomCount;
    nextDraft.bathroomCount = counts.bathroomCount;
  } else {
    nextDraft.roomCount = 0;
    nextDraft.bathroomCount = 0;
  }
  if (!customerCanSelectOptions(next)) {
    nextDraft.preferredOptions = [];
    nextDraft.optionsNone = false;
  }
  if (!isUnitRoomType(next)) {
    nextDraft.usableArea = undefined;
  }
  return nextDraft;
}

/**
 * 보증금 숫자 입력 한 번을 초안에 반영한다. 월세에서만 공란과 명시적 0을 구분한다.
 * - `from`(단일 입력 포함): 명시적 0이면 무보증 확정, 공란 삭제·양수·다른 거래는 해제. 단일이면 상한도 함께.
 * - `to`: 범위 `까지` 경계만 갱신한다.
 */
export function applyCustomerDepositInput(
  draft: CustomerFormDraft,
  boundary: "from" | "to",
  value: number,
  explicitZero: boolean
): CustomerFormDraft {
  const zero = draft.dealType === "월세" && explicitZero && value === 0;
  if (boundary === "to") {
    return { ...draft, depositTo: value, depositToNone: zero };
  }
  return {
    ...draft,
    deposit: value,
    depositNone: zero,
    ...(draft.depositSingle ? { depositTo: value, depositToNone: zero } : {}),
    // 무보증은 보험 대상이 아니므로 응답을 비운다
    ...(zero ? { insuranceNeeded: "" as const } : {}),
  };
}
