export type ScheduleMode="method"|"kind"|"direct"|"chat";
export type ScheduleHistoryEntry={token:string;depth:number;mode:ScheduleMode};

export const SCHEDULE_HISTORY_KEY="__directionScheduleEntry";
export function readScheduleHistory(state:unknown,token:string):ScheduleHistoryEntry|null {
 if(!state||typeof state!=="object")return null;
 const entry=(state as Record<string,unknown>)[SCHEDULE_HISTORY_KEY];
 if(!entry||typeof entry!=="object")return null;
 const e=entry as Partial<ScheduleHistoryEntry>;
 if(e.token!==token||!Number.isSafeInteger(e.depth)||Number(e.depth)<1||!["method","kind","direct","chat"].includes(e.mode??""))return null;
 return e as ScheduleHistoryEntry;
}
export function nextScheduleHistory(token:string,depth:number,mode:ScheduleMode):ScheduleHistoryEntry {
 return {token,depth:depth+1,mode};
}
export function scheduleHistoryState(state:unknown,entry:ScheduleHistoryEntry) {
 return {...(state&&typeof state==="object"?state:{}),[SCHEDULE_HISTORY_KEY]:entry};
}
export function shouldDismissScheduleSheet(deltaY:number,deltaX:number):boolean {
 return deltaY>=64&&deltaY>Math.abs(deltaX);
}
