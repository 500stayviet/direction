import type { PublicNetworkProperty } from "./publicNetworkMatch";
import type { Customer, RoomType } from "./types";
import { ROOM_TYPES } from "./constants";
import { externalVisitSlot } from "./visitScheduleProperties";

export type NetworkScheduleKind = "contract" | "balance";
export type ScheduleNetworkProperty = Pick<PublicNetworkProperty,
  "publicId" | "region" | "roomType" | "dealType" | "deposit" | "monthlyRent" | "agency">;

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
export function scheduleNetworkProperty(item: ScheduleNetworkProperty): ScheduleNetworkProperty {
  const { publicId, region, roomType, dealType, deposit, monthlyRent, agency } = item;
  return { publicId, region, roomType, dealType, deposit, monthlyRent,
    agency: { name: agency.name, phone: agency.phone } };
}
