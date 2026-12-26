// 직접 입력한 방문 매물을 내 원본 매물과 잇는다(PLAN V5). 판단만 하고 저장은 호출부가 한다.
import { buildRouteSummary } from "./distance";
import { isLockedSchedule } from "./scheduleReuse";
import { isDirectVisitProperty, visitRegistrationCandidates, visitRegistrationPreview } from "./visitPropertyRegistration";
import { applyListedToProperty } from "./visitPropertySource";
import { visitCanNavigate } from "./visitScheduleProperties";
import type { ListedProperty, Property, Schedule } from "./types";

const digits = (v: string | undefined) => (v ?? "").replace(/\D/g, "");

/** 연결한 일정. 지난 일정·방문이 아닌 일정·직접 입력이 아닌 칸은 null */
export function linkVisitProperty(schedule: Schedule, visitId: string, listed: ListedProperty, now?: Date): Schedule | null {
  if ((schedule.scheduleKind ?? "visit") !== "visit" || isLockedSchedule(schedule, now)) return null;
  const slot = schedule.properties.find(p => p.id === visitId);
  if (!slot || !isDirectVisitProperty(slot)) return null;
  const next: Property = applyListedToProperty(slot.id, listed, slot.arriveTime);
  delete next.visitScheduleOnly;
  if (slot.visitManualTime !== undefined) next.visitManualTime = slot.visitManualTime;
  // 원본과 같은 번호는 남기지 않는다(원본에서 고치면 따라가야 한다). 다르게 적은 번호만 일정에 남긴다.
  for (const [own, origin] of [["visitContactPhone", "tenantPhone"], ["visitLandlordPhone", "landlordPhone"]] as const) {
    if (digits(slot[own]) && digits(slot[own]) !== digits(listed[origin])) next[own] = slot[own];
  }
  const properties = schedule.properties.map(p => p.id === visitId ? next : p);
  return {
    ...schedule,
    properties,
    routeSummary: buildRouteSummary(properties).filter(r => visitCanNavigate(properties[r.fromIndex]!) && visitCanNavigate(properties[r.toIndex]!)),
    updatedAt: (now ?? new Date()).toISOString(),
  };
}

/** 매물 화면에서 따로 등록한 매물 중 주소·호실이 같은 내 매물(계약 완료 제외). 연결은 사용자에게 묻는다 */
export function findVisitLinkCandidate(slot: Property, listings: readonly ListedProperty[], viewer: string | null | undefined): ListedProperty | undefined {
  if (!viewer) return undefined;
  const draft = visitRegistrationPreview(slot)?.draft;
  if (!draft?.address.trim()) return undefined;
  const mine = listings.filter(l => !l.contractCompleted && (l.ownerUserId || l.createdBy) === viewer);
  const same = visitRegistrationCandidates(draft, mine);
  return same.find(l => l.dealType === draft.dealType) ?? same[0];
}
