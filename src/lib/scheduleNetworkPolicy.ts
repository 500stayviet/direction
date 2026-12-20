import type { Schedule } from "./types";
import { networkScheduleKind } from "./scheduleNetworkProperties";

export const NETWORK_SHARE_BLOCKED = "협업 매물이 포함된 계약서·잔금 일정은 팀에 공유할 수 없어요.";
export const NETWORK_UNSHARE_FIRST = "팀 공유를 먼저 해제한 뒤 협업 매물을 선택해 주세요.";
export const SCHEDULE_CHANGED = "일정이 변경됐어요. 목록에서 다시 확인해 주세요.";

// The contact marker also protects a partial snapshot that lost its property array.
export function privateNetworkSchedule(schedule: Schedule | undefined): boolean {
  return !!schedule && networkScheduleKind(schedule.scheduleKind) &&
    (schedule.networkBrokerageSource === true || !!schedule.properties?.some(p => !!p.visitExternalId));
}

export function blockScheduleShare(schedule: Schedule): boolean {
  return !schedule.workspaceShared && privateNetworkSchedule(schedule);
}

/** 공유 해제 직후에는 JSON 사본에 남은 true가 서버의 false를 뒤집지 못한다. */
export function scheduleRowShared(column: boolean | undefined, payload: boolean) {
  return column ?? payload;
}

export function assertScheduleEditBase(base: Schedule, current?: Schedule) {
  if (!current || current.id !== base.id || current.ownerUserId !== base.ownerUserId ||
      current.updatedAt !== base.updatedAt || !!current.workspaceShared !== !!base.workspaceShared) {
    throw Error(SCHEDULE_CHANGED);
  }
}

export function assertScheduleWrite(next: Schedule, prior?: Schedule, editingSnapshot = false) {
  const had = privateNetworkSchedule(prior);
  const has = privateNetworkSchedule(next);
  if (!had && !has) return;
  if (next.workspaceShared) throw Error(NETWORK_SHARE_BLOCKED);
  if (prior?.workspaceShared) {
    // Old shared rows may be unshared, never replaced with a newly selected copy.
    if (!had || editingSnapshot) throw Error(NETWORK_UNSHARE_FIRST);
  }
  if (prior && !editingSnapshot && (had !== has ||
      prior.properties?.find(p => p.visitExternalId)?.visitExternalId !==
      next.properties?.find(p => p.visitExternalId)?.visitExternalId)) throw Error(SCHEDULE_CHANGED);
}
