import type { Property, Schedule } from "./types";
import { getAuthEpoch, peekCurrentUser } from "./auth";
import { fetchScheduleNetworkProperties, networkPairKey } from "./networkMatchClient";
import { matchFilterKey } from "./matchAmountFilter";
import { readMatchExcludesFor, readMatchFiltersFor } from "./userUiPrefs";
import { SCHEDULE_NETWORK_PICKER_ENABLED } from "./scheduleNetworkGate";
import { networkScheduleKind, selectedNetworkProperty } from "./scheduleNetworkProperties";
import { privateNetworkSchedule, SCHEDULE_CHANGED } from "./scheduleNetworkPolicy";

export const RESELECT_NETWORK = "협업 매물의 공개 상태나 고객 조건이 바뀌었어요. 매물을 다시 선택해 주세요.";

// Converge on one insert for the same appointment even in independent tabs.
export async function networkAppointmentId(userId: string, kind: string, customerId: string,
  publicId: string, date: string, time: string) {
  const data = new TextEncoder().encode(JSON.stringify([userId,kind,customerId,publicId,date,time]));
  const digest = await crypto.subtle.digest("SHA-256", data);
  return "sch_net_" + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
}

export function samePublicSnapshot(a: Property, b: Property) {
  return a.visitExternalId === b.visitExternalId && a.visitPublicRegion === b.visitPublicRegion &&
    a.roomType === b.roomType && a.dealType === b.dealType && a.visitPriceKnown === b.visitPriceKnown &&
    a.deposit === b.deposit && a.monthlyRent === b.monthlyRent &&
    a.partnerAgency?.name === b.partnerAgency?.name && a.partnerAgency?.phone === b.partnerAgency?.phone;
}

// Only appointments carrying a newly selected property need a live public source.
// Local address and manually edited brokerage fields are never taken from this response.
export async function verifyNetworkAppointment(next: Schedule, prior: Schedule | undefined,
  userId: string, epoch?: number) {
  if (!privateNetworkSchedule(next)) return;
  const added = next.properties.filter(p => p.visitExternalId && !prior?.properties.some(old =>
    old.id === p.id && old.visitExternalId === p.visitExternalId));
  if (!added.length) {
    if (!prior || epoch !== undefined) throw Error(RESELECT_NETWORK);
    return;
  }
  const {customerId, scheduleKind} = next;
  const item = added[0];
  const publicId = item.visitExternalId;
  if (!SCHEDULE_NETWORK_PICKER_ENABLED || !networkScheduleKind(scheduleKind) || !customerId ||
      !publicId || next.properties.length !== 1 || epoch === undefined) throw Error(RESELECT_NETWORK);
  const scope = () => {
    if (getAuthEpoch() !== epoch || peekCurrentUser()?.id !== userId) throw Error(SCHEDULE_CHANGED);
    if (readMatchExcludesFor(userId)[networkPairKey("customer",customerId,publicId)]?.excluded)
      throw Error(RESELECT_NETWORK);
    return readMatchFiltersFor(userId)[matchFilterKey("customer",customerId)]?.filter ?? null;
  };
  const filter = scope();
  const result = await fetchScheduleNetworkProperties(scheduleKind,customerId,filter,new AbortController().signal,publicId);
  if (JSON.stringify(scope()) !== JSON.stringify(filter)) throw Error(RESELECT_NETWORK);
  if (!result.ok) {
    if (result.reason === "error") throw Error("협업 매물을 확인하지 못했어요. 연결을 확인하고 다시 저장해 주세요.");
    throw Error(RESELECT_NETWORK);
  }
  if (!samePublicSnapshot(item,selectedNetworkProperty(result.matches[0]))) {
    throw Error("협업 매물의 금액이나 중개 정보가 바뀌었어요. 새 정보를 확인하고 다시 선택해 주세요.");
  }
}
