/** AI 비서가 새 일정을 저장한다. 일정 화면의 새 일정 저장과 같은 값 구성이다(수정·공유·협업 매물은 다루지 않는다). */
import { applyVisitTimeToArriveTimes } from "./arriveTime";
import { buildRouteSummary } from "./distance";
import { createId } from "./id";
import {
  agendaConflicts,
  agendaContactToSave,
  agendaHasDeal,
  agendaHasJointBrokerage,
  agendaIssue,
  agendaContactRoleToSave,
  agendaMoveInIssue,
  agendaJointPhoneToSave,
  cleanJointBrokerageName,
  type AgendaDraft,
} from "./scheduleAgenda";
import { loadSchedulesList, upsertSchedule } from "./storage";
import { assignVisitSlotTimes, visitCanNavigate } from "./visitScheduleProperties";
import { visitMemoFields } from "./visitPlace";
import type { Property, Schedule } from "./types";

/** 같은 시간(시작 시각이 같은 진행 중 일정)에 이미 있는 일정들. 일정 목록을 확인하지 못하면 null. */
export async function agendaClashes(d: Pick<AgendaDraft, "date" | "time">): Promise<Schedule[] | null> {
  const result = await loadSchedulesList();
  return result.ok ? agendaConflicts(result.items, d) : null;
}

/** 방문은 매물 슬롯(방문 직접 입력 포함), 나머지는 일정의 물건지(location) 또는 등록 매물 한 건을 저장한다. */
export async function saveAssistantAgenda(d: AgendaDraft, properties: Property[]): Promise<Schedule> {
  const issue = agendaIssue(d, true) || agendaMoveInIssue(d);
  if (issue) throw new Error(issue);
  const now = new Date().toISOString();
  const visit = d.kind === "visit";
  const picked = visit ? assignVisitSlotTimes(properties, d.time) : applyVisitTimeToArriveTimes(properties, d.time);
  const routeSummary = visit
    ? buildRouteSummary(picked).filter((r) => visitCanNavigate(picked[r.fromIndex]) && visitCanNavigate(picked[r.toIndex]))
    : buildRouteSummary(picked);
  const ownDeal = agendaHasDeal(d.kind) || (visit && !d.customerId);
  const joint = agendaHasJointBrokerage(d.kind);
  const memoFields = visit ? visitMemoFields(undefined, d.notes) : { location: d.location.trim() || undefined, notes: d.notes || undefined };
  const schedule = {
    id: createId("sch"),
    scheduleKind: d.kind,
    title: d.kind === "other" ? d.title : undefined,
    jointBrokerage: joint ? Boolean(d.jointBrokerage) : undefined,
    jointBrokerageName: joint && d.jointBrokerage ? cleanJointBrokerageName(d.jointBrokerageName) || undefined : undefined,
    jointBrokeragePhone: agendaJointPhoneToSave(d),
    contractDealType: ownDeal ? d.dealType : undefined,
    contractDeposit: ownDeal && d.dealType ? d.deposit : undefined,
    contractMonthlyRent: ownDeal && d.dealType === "월세" ? d.monthlyRent : undefined,
    customerDealType: d.kind === "moveIn" && !d.customerId ? d.customerDealType : undefined,
    customerDeposit: d.kind === "moveIn" && !d.customerId && d.customerDealType ? d.customerDeposit : undefined,
    customerMonthlyRent: d.kind === "moveIn" && !d.customerId && d.customerDealType === "월세" ? d.customerMonthlyRent : undefined,
    contactPhone: agendaContactToSave(d),
    contactRole: agendaContactRoleToSave(d),
    visitDate: d.date,
    visitTime: d.time,
    customerId: d.customerId || undefined,
    guestName: d.customerId ? undefined : d.guestName.trim() || undefined,
    ...memoFields,
    properties: picked,
    routeSummary,
    workspaceShared: false,
    visitCompleted: false,
    createdAt: now,
    updatedAt: now,
  } as Schedule;
  const saved = await upsertSchedule(schedule);
  return saved.find((x) => x.id === schedule.id) ?? schedule;
}
