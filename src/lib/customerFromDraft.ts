import type { Customer, DealType, ParkingType } from "@/lib/types";
import { defaultRoomBathCounts, needsRoomBathCounts } from "@/lib/constants";
import { createId } from "@/lib/id";
import {
  formatDepositRent,
  formatMoveInRange,
  formatPhoneInput,
} from "@/lib/format";
import type { CustomerValidationInput } from "@/lib/customerValidation";
import {
  isCustomerLandOrBuilding,
  customerCanSelectOptions,
  type CustomerFormDraft,
} from "@/lib/customerFormDraft";
import { completedPreferredGus } from "@/lib/preferredLocation";
import { customerAsksParking } from "@/lib/customerParking";

/** 토지·건물은 거래종류가 매매로 고정된다. */
export function effectiveCustomerDealType(
  draft: Pick<CustomerFormDraft, "roomType" | "dealType">
): DealType | "" {
  return isCustomerLandOrBuilding(draft.roomType) ? "매매" : draft.dealType;
}

/** 폼 초안을 필수값 검사 입력으로 변환한다. */
export function customerValidationInputFromDraft(
  snap: CustomerFormDraft,
  opts: { requireArea?: boolean } = {}
): CustomerValidationInput {
  return {
    bathroomCount: snap.bathroomCount,
    usableArea: snap.usableArea,
    requireArea: opts.requireArea === true,
    name: snap.name,
    phone: snap.phone,
    roomType: snap.roomType,
    buildingKind: snap.buildingKind,
    roomCount: snap.roomCount,
    dealType: effectiveCustomerDealType(snap),
    deposit: snap.deposit,
    depositTo: snap.depositTo,
    depositSingle: snap.depositSingle,
    depositNone: snap.depositNone,
    depositToNone: snap.depositToNone,
    monthlyRent: snap.monthlyRent,
    monthlyRentTo: snap.monthlyRentTo,
    monthlyRentSingle: snap.monthlyRentSingle,
    nonOccupancy: snap.nonOccupancy,
    moveInFrom: snap.moveInFrom,
    moveInTo: snap.moveInTo,
    moveInSingle: snap.moveInSingle,
    parkingType: snap.parkingType,
    loanNeeded: snap.loanNeeded,
    insuranceNeeded: snap.insuranceNeeded,
    elevatorNeeded: snap.elevatorNeeded,
    workspaceShared: snap.workspaceShared,
    requireTeamShare: false,
    preferredGus: snap.preferredGus,
    preferredDongs: snap.preferredDongs,
  };
}

/**
 * 11: 저장할 주차값. 토지·건물은 기존 내부 기본값 `무`.
 * 매매는 묻지 않으므로 기존 고객의 유효한 유/무를 보존하고, 신규·미응답은 내부 기본값 `무`.
 */
function savedCustomerParking(
  snap: CustomerFormDraft,
  savedDealType: DealType | "",
  initial?: Customer
): ParkingType {
  if (snap.roomType === "토지" || snap.roomType === "건물") return "무";
  if (!customerAsksParking(snap.roomType, savedDealType)) {
    const prev = initial?.parkingType;
    return prev === "유" || prev === "무" ? prev : "무";
  }
  return snap.parkingType as ParkingType;
}

/** 검증을 통과한 초안으로 저장용 고객을 만든다. 유형·거래종류가 없으면 null. */
export function buildCustomerFromDraft(
  snap: CustomerFormDraft,
  opts: { initial?: Customer; restoreMode?: boolean; now?: string } = {}
): Customer | null {
  const { initial, restoreMode = false } = opts;
  const savedDealType = effectiveCustomerDealType(snap);
  if (!snap.roomType || !savedDealType) return null;
  const isLand = snap.roomType === "토지";
  const isNonOccupancy =
    !isLand && savedDealType === "매매" && snap.nonOccupancy;
  const toDate = isLand
    ? ""
    : snap.moveInSingle
      ? snap.moveInFrom
      : snap.moveInTo;
  const now = opts.now ?? new Date().toISOString();
  const rent =
    savedDealType === "월세" ? snap.monthlyRent || undefined : undefined;
  const savedDepositTo = snap.depositSingle ? snap.deposit : snap.depositTo;
  const savedRentTo =
    savedDealType === "월세"
      ? snap.monthlyRentSingle
        ? snap.monthlyRent
        : snap.monthlyRentTo
      : undefined;
  const doneGus = completedPreferredGus(snap.preferredGus, snap.preferredDongs);
  const landOrBuilding = isCustomerLandOrBuilding(snap.roomType);
  return {
    id: initial?.id ?? createId("cus"),
    name: snap.name.trim(),
    phone: formatPhoneInput(snap.phone),
    dealType: savedDealType,
    roomType: snap.roomType,
    buildingKind:
      snap.roomType === "건물" ? snap.buildingKind || undefined : undefined,
    roomCount: needsRoomBathCounts(snap.roomType)
      ? snap.roomType === "투룸"
        ? 2
        : snap.roomCount > 0
          ? snap.roomCount
          : defaultRoomBathCounts(snap.roomType).roomCount
      : undefined,
    bathroomCount: needsRoomBathCounts(snap.roomType)
      ? snap.bathroomCount > 0
        ? snap.bathroomCount
        : defaultRoomBathCounts(snap.roomType).bathroomCount
      : undefined,
    deposit: snap.deposit,
    depositTo: savedDepositTo,
    depositSingle: snap.depositSingle,
    monthlyRent: rent,
    monthlyRentTo: savedDealType === "월세" ? savedRentTo : undefined,
    monthlyRentSingle:
      savedDealType === "월세" ? snap.monthlyRentSingle : undefined,
    budget: formatDepositRent(
      savedDealType,
      snap.deposit,
      rent,
      snap.depositSingle ? undefined : savedDepositTo,
      savedDealType === "월세" && !snap.monthlyRentSingle
        ? savedRentTo
        : undefined
    ),
    moveInFrom: isLand || isNonOccupancy ? "" : snap.moveInFrom,
    moveInTo: isLand || isNonOccupancy ? "" : toDate,
    moveInSingle: isLand || isNonOccupancy ? undefined : snap.moveInSingle,
    moveInDate: isLand
      ? ""
      : isNonOccupancy
        ? "비입주"
        : formatMoveInRange(snap.moveInFrom, toDate),
    nonOccupancy: isNonOccupancy,
    loanNeeded:
      snap.roomType === "상가" ||
      snap.roomType === "사무실" ||
      landOrBuilding
        ? "무"
        : (snap.loanNeeded as ParkingType),
    loanType:
      snap.roomType === "상가" ||
      snap.roomType === "사무실" ||
      landOrBuilding ||
      snap.loanNeeded === "무"
        ? "해당없음"
        : "",
    insuranceNeeded:
      snap.roomType === "상가" ||
      snap.roomType === "사무실" ||
      landOrBuilding
        ? "무"
        : (snap.insuranceNeeded as ParkingType),
    elevatorNeeded:
      snap.roomType === "토지"
        ? "무"
        : snap.elevatorNeeded === "유" || snap.elevatorNeeded === "무"
          ? snap.elevatorNeeded
          : undefined,
    parkingType: savedCustomerParking(snap, savedDealType, initial),
    carType: undefined,
    petAllowed: "무",
    notes: snap.notes.trim(),
    preferredOptions: customerCanSelectOptions(snap.roomType) ? snap.preferredOptions : undefined,
    usableArea: snap.usableArea,
    landCategory:
      snap.roomType === "토지"
        ? snap.landCategory.trim() || undefined
        : undefined,
    preferredGus: doneGus.length > 0 ? doneGus : undefined,
    preferredDongs:
      snap.preferredDongs.length > 0 ? snap.preferredDongs : undefined,
    workspaceShared: snap.workspaceShared === true,
    siteShared: initial?.siteShared === true,
    contractCompleted: restoreMode ? false : initial?.contractCompleted,
    createdAt: initial?.createdAt ?? now,
    updatedAt: now,
  };
}
