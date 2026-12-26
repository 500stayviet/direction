// 지난 방문일정은 보기만 하고, 새 일정의 재료로 다시 쓴다. 정책: PLAN.md "지난 방문일정은 보기만".
import { scheduleKindOf } from "./scheduleAgenda";
import { isPastVisit } from "./visitPropertySource";
import type { Schedule } from "./types";

export const LOCKED_SCHEDULE_MESSAGE = "지난 일정은 바꾸거나 지울 수 없어요. 필요하면 새 일정으로 만들어 주세요.";

/** 수정·삭제를 막는 일정: 방문 시간이 지났거나 완료한 방문일정. 다른 종류는 아직 적용하지 않는다. */
export function isLockedSchedule(schedule: Schedule | undefined, now = new Date()): boolean {
  return !!schedule && scheduleKindOf(schedule) === "visit" && isPastVisit(schedule, now);
}

export type ReuseMode = "customer" | "properties";

export const reuseScheduleHref = (id: string, mode: ReuseMode) =>
  `/schedules/new?from=${encodeURIComponent(id)}&reuse=${mode}`;

/** 새 방문일정 입력 화면에 미리 채울 값. 날짜·시간·메모는 가져오지 않는다. 저장하는 일정이 아니다. */
export function reuseSeed(source: Partial<Schedule>, mode: ReuseMode): Schedule {
  const customer = mode === "customer";
  return {
    id: "",
    scheduleKind: "visit",
    visitDate: "",
    customerId: customer ? source.customerId : undefined,
    guestName: customer ? source.guestName : undefined,
    contactPhone: customer ? source.contactPhone : undefined,
    contractDealType: customer ? source.contractDealType : undefined,
    contractDeposit: customer ? source.contractDeposit : undefined,
    contractMonthlyRent: customer ? source.contractMonthlyRent : undefined,
    properties: customer ? [] : (source.properties ?? []).map((p) => ({ ...p, arriveTime: "", visitManualTime: false })),
    routeSummary: [],
    createdAt: "",
    updatedAt: "",
  };
}
