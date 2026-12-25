// 일정 작성 중 고객·매물 상세에 다녀올 때 입력값을 보관한다.
// 연락처가 섞여 있어 메모리에만 두며(새로고침하면 사라짐), 같은 계정이 같은 기록 칸으로 돌아온 때만 되살린다.
import { readScheduleHistory, type ScheduleMode } from "./scheduleNavigation";

export type ScheduleReturnPoint = { token: string; depth: number; mode: ScheduleMode };

type Held<T> = { key: string; userId: string; epoch: number; point: ScheduleReturnPoint; data: T };
let held: Held<unknown> | null = null;

export const SCHEDULE_DETAIL_FROM = "schedule";

export function scheduleDetailHref(kind: "customers" | "properties", id: string): string {
  return `/${kind}/${encodeURIComponent(id)}?from=${SCHEDULE_DETAIL_FROM}`;
}

export function rememberScheduleDraft<T>(value: Held<T>): void {
  held = value;
}

/** 읽기만 한다. 비우는 것은 되살린 화면이 clearScheduleDraft 로 한다. */
export function peekScheduleDraft<T>(key: string, userId: string | null | undefined, epoch: number, historyState: unknown): { point: ScheduleReturnPoint; data: T } | null {
  if (!held || !userId || held.key !== key || held.userId !== userId || held.epoch !== epoch) return null;
  // 새로 연 화면의 기록 칸에는 이 표시가 없다. 뒤로가기로 돌아온 경우만 일치한다.
  if (readScheduleHistory(historyState, held.point.token)?.depth !== held.point.depth) return null;
  return { point: held.point, data: held.data as T };
}

export function clearScheduleDraft(): void {
  held = null;
}
