import { createEmptyProperty, isBuildingType, isLandType } from "./constants";
import { findDuplicateProperty, structuredUnitOf, syncUnitAddress } from "./duplicateEntity";
import { formatRoomNoHo, propertyAddressView, splitRestAddress } from "./propertyRoomNo";
import { propertyMissingFields, propertyUnitError, UNIT_ADDRESS_FIELD } from "./registrationReview";
import { visitDirectPrepare } from "./visitScheduleProperties";
import type { ListedProperty, Property, PropertyWithUnit, Schedule } from "./types";

type VisitOwner = Pick<Schedule, "ownerUserId" | "createdBy" | "scheduleKind">;
export type VisitRegistrationChoice = { id: string; checked: boolean };

export const VISIT_REGISTRATION_ENABLED = true;

export function ownsVisitDraft(userId: string | null, schedule?: VisitOwner): boolean {
  if (!userId) return false;
  if (!schedule) return true;
  return (schedule.scheduleKind ?? "visit") === "visit" &&
    (schedule.ownerUserId || schedule.createdBy) === userId;
}

export function isDirectVisitProperty(p: Property): boolean {
  return Boolean(p.id && p.visitScheduleOnly === true && !p.listedFromId && !p.visitExternalId);
}

/** 시트에서 변경을 확정했을 때만 호출한다. 순번이나 매물 사본에 체크 상태를 저장하지 않는다. */
export function visitRegistrationIds(
  previous: readonly string[],
  items: readonly Property[],
  choice?: VisitRegistrationChoice
): string[] {
  return items.filter(isDirectVisitProperty)
    .filter(p => choice?.id === p.id ? choice.checked : previous.includes(p.id))
    .map(p => p.id);
}

/** 주소를 합쳐 저장한 구버전도 비교용 사본에서만 분리한다. */
function normalizeAddress<T extends PropertyWithUnit>(row: T): T {
  if (isLandType(row.roomType) || isBuildingType(row.roomType)) {
    return { ...row, unitAddress: undefined };
  }
  if (row.unitAddress) return row;
  const { base, detail } = propertyAddressView(row);
  // 분리된 동·호의 지하 표기와 영문 동을 유지한다. 통합 주소만 표시용 문자열에서 다시 분리한다.
  if (base === row.address.trim() && row.roomNo?.trim()) {
    return syncUnitAddress({ ...row, roomNo: formatRoomNoHo(row.roomNo) });
  }
  const room = detail.match(/(?:^|\s)((?:[A-Za-z0-9]+동\s+)?(?:지하\s+)?\d+호)$/);
  const parts = room
    ? { buildingName: detail.slice(0, room.index).trim(), roomNo: room[1] }
    : splitRestAddress(detail);
  return syncUnitAddress({ ...row, address: base, ...parts });
}

/** 일정에서 허용된 값만 옮긴다. 실제 일정·기존 매물과 ID도 공유하지 않는다. */
export function visitRegistrationPreview(source: PropertyWithUnit, empty = createEmptyProperty()) {
  if (!isDirectVisitProperty(source)) return null;
  const p = visitDirectPrepare(source);
  const joint = p.hasPartnerAgency;
  const known = p.visitPriceKnown !== false && Number.isFinite(p.deposit);
  const noDeposit = p.visitPriceKnown === true && p.dealType === "월세" && p.deposit === 0;
  const draft = normalizeAddress<PropertyWithUnit & Pick<ListedProperty, "networkShared">>({
    ...empty,
    address: p.address, buildingName: p.buildingName, roomNo: p.roomNo,
    unitAddress: source.unitAddress && { ...source.unitAddress },
    roomType: p.roomType, roomCount: p.roomCount, bathroomCount: p.bathroomCount,
    buildingKind: isBuildingType(p.roomType) ? p.buildingKind : undefined,
    usableArea: p.usableArea, dealType: p.dealType,
    deposit: known ? p.deposit : 0,
    monthlyRent: p.dealType === "월세" ? p.monthlyRent : undefined,
    maintenanceFee: p.maintenanceFee, parkingType: p.parkingType,
    loanAvailable: p.loanAvailable, insuranceType: p.insuranceType, elevator: p.elevator,
    options: [...(p.options ?? [])], notes: p.notes,
    moveInVacant: p.moveInVacant, moveInNegotiable: p.moveInNegotiable,
    moveInFrom: p.moveInFrom, moveInTo: p.moveInTo,
    moveInSingle: p.moveInSingle, moveInDate: p.moveInDate,
    hasPartnerAgency: joint,
    tenantPhone: joint ? "" : (p.visitContactPhone ?? p.tenantPhone ?? "").trim(),
    landlordPhone: joint ? "" : (p.visitLandlordPhone ?? p.landlordPhone ?? "").trim(),
    partnerAgency: joint ? {
      name: p.partnerAgency?.name?.trim() ?? "",
      phone: p.partnerAgency?.phone?.trim() ?? "",
      dong: p.partnerAgency?.dong?.trim() ?? "",
    } : empty.partnerAgency,
    workspaceShared: false, networkShared: false, partnerAgencyShared: false,
  });
  const missing = propertyMissingFields(draft, { noDeposit, requireUnit: true });
  if (joint && !draft.partnerAgency.name && !missing.includes("partnerName")) missing.unshift("partnerName");
  return {
    draft, noDeposit, missing: missing.filter(key => key !== UNIT_ADDRESS_FIELD),
    unitError: propertyUnitError(draft),
  };
}

/** 동 미확정은 같은 호실일 수 있다는 안내에만 사용한다. 단일 건물로 확정하지 않는다. */
export function visitRegistrationCandidates(draft: PropertyWithUnit, listings: ListedProperty[]) {
  const unit = structuredUnitOf(draft);
  return listings.filter(item => {
    const other = normalizeAddress(item);
    // 새 매물의 임시 초안 ID는 수정 중인 기존 매물의 ID가 아니다.
    // 저장 요청의 재시도는 visitListingCheck에서 실제 등록 ID로 분리한다.
    if (findDuplicateProperty({ ...draft, unitAddress: unit }, [other])) return true;
    const otherUnit = structuredUnitOf(other);
    if (!unit || !otherUnit || unit.floorConflict || otherUnit.floorConflict ||
        (unit.dongMode !== "unset" && otherUnit.dongMode !== "unset")) return false;
    return Boolean(unit.ho && unit.ho.toUpperCase() === otherUnit.ho.toUpperCase() &&
      unit.floorKind === otherUnit.floorKind && draft.address &&
      draft.address.toLowerCase() === other.address.toLowerCase());
  });
}

/** 일정·행·소유자가 같은 요청은 탭이나 세션과 무관하게 같은 비공개 매물 키를 쓴다. */
export async function visitListingId(userId: string, scheduleId: string, visitId: string) {
  if (!userId || !scheduleId || !visitId) throw new Error("저장할 방문 일정을 확인해 주세요.");
  const bytes = new TextEncoder().encode(JSON.stringify([userId, scheduleId, visitId]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return "prop_visit_" + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

export function visitListingDraft(draft: PropertyWithUnit, id: string, now: string): ListedProperty {
  const joint = draft.hasPartnerAgency;
  return {
    ...draft, id, createdAt: now, updatedAt: now, address: draft.address.trim(),
    unitAddress: structuredUnitOf(draft),
    tenantPhone: joint ? "" : draft.tenantPhone,
    landlordPhone: joint ? "" : draft.landlordPhone,
    partnerAgency: joint ? draft.partnerAgency : { name: "", phone: "", dong: "" },
    workspaceShared: false, networkShared: false, partnerAgencyShared: false,
  };
}

export function visitListingCheck(rows: ListedProperty[] | null, userId: string, id: string, draft: PropertyWithUnit) {
  if (!rows) throw new Error("기존 매물을 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
  const saved = rows.find(row => row.id === id);
  if (saved && saved.ownerUserId !== userId) throw new Error("매물 소유자를 확인할 수 없어요.");
  const matches = saved ? [saved] : visitRegistrationCandidates(draft, rows);
  const canSeparate = !saved && !!draft.dealType && matches.length > 0 &&
    matches.every(row => !!row.dealType && row.dealType !== draft.dealType);
  return { saved, matches, canSeparate };
}
