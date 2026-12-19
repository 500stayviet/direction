import type { Property, Schedule } from "./types";

type VisitOwner = Pick<Schedule, "ownerUserId" | "createdBy" | "scheduleKind">;
export type VisitRegistrationChoice = { id: string; checked: boolean };

// K-5c에서 저장 경로를 연결하기 전까지 실제 작성 화면에는 노출하지 않는다.
export const VISIT_REGISTRATION_ENABLED = false;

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
