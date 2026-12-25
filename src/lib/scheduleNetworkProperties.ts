import type { PublicNetworkProperty } from "./publicNetworkMatch";
import type { Customer, RoomType } from "./types";
import { ROOM_TYPES } from "./constants";
import { externalVisitSlot } from "./visitScheduleProperties";

export type NetworkScheduleKind = "contract" | "balance";
export type ScheduleNetworkProperty = Pick<PublicNetworkProperty,
  "publicId" | "region" | "roomType" | "dealType" | "deposit" | "monthlyRent" | "agency" | "teamPrivate">;

export function networkScheduleKind(kind: unknown): kind is NetworkScheduleKind {
  return kind === "contract" || kind === "balance";
}

export function isScheduleNetworkCustomer(customer: Customer | undefined, userId?: string | null) {
  return Boolean(userId && customer?.id && !customer.contractCompleted &&
    (customer.ownerUserId || customer.createdBy) === userId);
}

export function selectedNetworkProperty(item: ScheduleNetworkProperty) {
  const roomType = ROOM_TYPES.find((type: RoomType) => type === item.roomType);
  return { ...externalVisitSlot(item), roomType };
}

// Rebuild the response, including the nested agency, without copying source fields.
// The 팀원 비공유 marker is carried through (only when true) so the picker can label it like other collaboration screens.
export function scheduleNetworkProperty(item: ScheduleNetworkProperty): ScheduleNetworkProperty {
  const { publicId, region, roomType, dealType, deposit, monthlyRent, agency, teamPrivate } = item;
  return { publicId, region, roomType, dealType, deposit, monthlyRent,
    agency: { name: agency.name, phone: agency.phone },
    ...(teamPrivate === true ? { teamPrivate: true as const } : {}) };
}
