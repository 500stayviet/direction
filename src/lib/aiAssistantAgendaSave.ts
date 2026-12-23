/** AI 비서가 방문 일정을 저장한다. 일정 화면의 새 방문 일정 저장과 같은 값 구성이다(수정·공유·협업 매물은 다루지 않는다). */
import { buildRouteSummary } from "./distance";
import { createId } from "./id";
import { agendaContactToSave, agendaConflicts, agendaIssue, type AgendaDraft } from "./scheduleAgenda";
import { loadSchedulesList, upsertSchedule } from "./storage";
import { assignVisitSlotTimes, visitCanNavigate } from "./visitScheduleProperties";
import { visitMemoFields } from "./visitPlace";
import type { Property, Schedule } from "./types";

/** 같은 시간(시작 시각이 같은 진행 중 일정)에 이미 있는 일정들. 일정 목록을 확인하지 못하면 null. */
export async function agendaClashes(d: Pick<AgendaDraft, "date" | "time">): Promise<Schedule[] | null> {
  const result = await loadSchedulesList();
  return result.ok ? agendaConflicts(result.items, d) : null;
}

export async function saveAssistantVisit(d: AgendaDraft, properties: Property[]): Promise<Schedule> {
  const issue = agendaIssue(d, true);
  if (issue) throw new Error(issue);
  const now = new Date().toISOString();
  const picked = assignVisitSlotTimes(properties, d.time);
  const routeSummary = buildRouteSummary(picked).filter((r) => visitCanNavigate(picked[r.fromIndex]) && visitCanNavigate(picked[r.toIndex]));
  const own = !d.customerId;
  const schedule: Schedule = {
    id: createId("sch"),
    scheduleKind: "visit",
    contractDealType: own ? d.dealType : undefined,
    contractDeposit: own && d.dealType ? d.deposit : undefined,
    contractMonthlyRent: own && d.dealType === "월세" ? d.monthlyRent : undefined,
    contactPhone: agendaContactToSave(d),
    visitDate: d.date,
    visitTime: d.time,
    customerId: d.customerId || undefined,
    guestName: d.customerId ? undefined : d.guestName.trim() || undefined,
    ...visitMemoFields(undefined, d.notes),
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
