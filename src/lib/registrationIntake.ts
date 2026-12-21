import { customerCanSelectOptions, type CustomerFormDraft } from "@/lib/customerFormDraft";
import { needsRoomBathCounts, PROPERTY_OPTIONS } from "@/lib/constants";
import {
  applyIntakeToCustomer, applyIntakeToProperty, hasExplicitIntakeMemo,
  type IntakeParseResult, type IntakeKind,
} from "@/lib/intakeParse";
import type { Property } from "@/lib/types";

/** 새 등록에서만 사용하는 검토 메타데이터. 데이터베이스나 인테이크 샘플에는 포함하지 않는다. */
export interface RegistrationIntakeResult {
  parsed: IntakeParseResult;
  reviewKeys: string[];
  recognized: boolean;
}

const RECOGNIZED = [
  "name", "phone", "tenantPhone", "landlordPhone", "roomType", "roomCount",
  "bathroomCount", "dealType", "deposit", "depositTo", "depositNone", "monthlyRent",
  "monthlyRentTo", "maintenanceFee", "gu", "dong", "jibun", "places", "buildingName",
  "roomNo", "moveInImmediate", "moveInNegotiable", "moveInFrom", "moveInTo",
  "loan", "insurance", "parking", "elevator", "buildingKind", "landCategory",
  "landArea", "usableArea", "options", "optionsNone",
] as const;

/** 미분류 원문이 추가내용으로만 떨어진 경우 빈 등록 화면을 열지 않는다. */
export function hasRecognizedRegistrationIntake(parsed: IntakeParseResult, raw: string): boolean {
  return RECOGNIZED.some(k => {
    const value = parsed[k];
    return Array.isArray(value) ? value.length > 0 : Boolean(value) || (k === "maintenanceFee" && value === 0);
  }) || (Boolean(parsed.notes.trim()) && hasExplicitIntakeMemo(raw));
}

/** AI가 실제로 보완/변경한 결과만 확인 대상으로 표시한다. */
export function aiReviewKeys(before: IntakeParseResult, after: IntakeParseResult, kind: IntakeKind): string[] {
  const map: [string, (keyof IntakeParseResult)[]][] = [
    ["name", ["name"]], [kind === "customer" ? "phone" : "contact", ["phone", "tenantPhone", "landlordPhone"]],
    ["dealType", ["dealType"]], ["roomType", ["roomType", "roomCount", "bathroomCount", "buildingKind"]],
    ["usableArea", ["usableArea"]], ["money", ["deposit", "depositTo", "depositNone", ...(kind === "customer" ? ["monthlyRent", "monthlyRentTo"] as const : [])]],
    ["maintenance", ["maintenanceFee"]], [kind === "customer" ? "location" : "address", ["gu", "dong", "jibun", "places", "buildingName", "roomNo"]],
    ["moveIn", ["moveInFrom", "moveInTo", "moveInImmediate", "moveInNegotiable"]],
    ["loan", ["loan"]], ["insurance", ["insurance"]], ["parking", ["parking"]], ["elevator", ["elevator"]],
    ["options", ["options", "optionsNone"]], ["notes", ["notes"]],
  ];
  if (kind === "property") map.push(["monthlyRent", ["monthlyRent", "monthlyRentTo"]]);
  return map.filter(([, fields]) => fields.some(f => JSON.stringify(before[f]) !== JSON.stringify(after[f]))).map(([key]) => key);
}

/** 직접 입력과 같은 검증: 명시하지 않은 방 수·화장실 수를 관행상 기본값으로 확정하지 않는다. */
export function applyCustomerRegistrationIntake(current: CustomerFormDraft, parsed: IntakeParseResult, opts?: { hasTeam?: boolean }): CustomerFormDraft {
  const next = applyIntakeToCustomer(current, parsed, opts);
  if (customerCanSelectOptions(next.roomType)) {
    if (parsed.optionsNone) {
      next.preferredOptions = [];
      next.optionsNone = true;
    } else if (parsed.options.length) {
      next.preferredOptions = PROPERTY_OPTIONS.filter((option) => parsed.options.includes(option));
      next.optionsNone = false;
    }
  }
  if (parsed.roomType && needsRoomBathCounts(parsed.roomType)) {
    next.roomCount = parsed.roomType === "투룸" ? 2 : parsed.roomCount ?? 0;
    next.bathroomCount = parsed.bathroomCount ?? 0;
  }
  return next;
}

export function applyPropertyRegistrationIntake(current: Property, parsed: IntakeParseResult): Property {
  const next = applyIntakeToProperty(current, parsed);
  if (parsed.roomType && needsRoomBathCounts(parsed.roomType)) {
    next.roomCount = parsed.roomType === "투룸" ? 2 : parsed.roomCount;
    next.bathroomCount = parsed.bathroomCount;
  }
  return next;
}
