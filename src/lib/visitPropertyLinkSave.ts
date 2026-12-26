import { loadScheduleDetail, upsertSchedule } from "./storage";
import { linkVisitProperty } from "./visitPropertyLink";
import type { ListedProperty } from "./types";

/** 최신 일정을 다시 읽어 연결을 저장한다. 연결할 것이 없으면(지난 일정·이미 연결) 그대로 둔다 */
export async function saveVisitLink(scheduleId: string, visitId: string, listed: ListedProperty): Promise<void> {
  const attempt = async () => {
    const current = await loadScheduleDetail(scheduleId, new AbortController().signal);
    const next = current && linkVisitProperty(current, visitId, listed);
    if (next) await upsertSchedule(next, undefined, current);
  };
  // 다른 탭이 먼저 바꿨으면 한 번 더 읽고 맞춘다
  await attempt().catch(attempt);
}
