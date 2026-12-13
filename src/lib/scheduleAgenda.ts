import type { Schedule, ScheduleKind } from "./types";
import { isScheduleEnded } from "./date";
export const SCHEDULE_KINDS: readonly ScheduleKind[] = ["visit","contract","balance","moveIn","outing","other"];
export const SCHEDULE_LABEL: Record<ScheduleKind,string> = {visit:"고객 방문일정",contract:"계약서 작성",balance:"잔금일정",moveIn:"입주일정",outing:"임장일정",other:"기타일정"};
export const SCHEDULE_COLOR: Record<ScheduleKind,string> = {visit:"#3182F6",contract:"#8B5CF6",balance:"#EA580C",moveIn:"#0D9488",outing:"#2563EB",other:"#64748B"};
export const scheduleKindOf = (s: Schedule): ScheduleKind => s.scheduleKind ?? "visit";
export function agendaLabel(s: Schedule, customerName?: string): string {
  const kind = scheduleKindOf(s);
  if (kind === "other") return s.title?.trim() || "기타일정";
  const name = customerName || s.guestName?.trim();
  return [SCHEDULE_LABEL[kind], name].filter(Boolean).join(" · ");
}
export const scheduleDate = (now = new Date()) => new Date(now.getTime()+9*3600000).toISOString().slice(0,10);
export const addAgendaDays = (date:string,days:number) => new Date(new Date(date+"T00:00:00Z").getTime()+days*86400000).toISOString().slice(0,10);
export const validDate = (v:string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v+"T00:00:00Z")) && new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
export const validTime = (v:string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
export type AgendaDraft = {kind:ScheduleKind; title:string; date:string; time:string; endTime:string; customerId:string; guestName:string; location:string; notes:string; propertyIds:string[]};
export const emptyAgenda = (kind:ScheduleKind, date=""):AgendaDraft => ({kind,title:"",date,time:"",endTime:"",customerId:"",guestName:"",location:"",notes:"",propertyIds:[]});
export function agendaIssue(d:AgendaDraft):string|null {
  if(d.kind==="other"&&!d.title.trim())return "일정명을 입력해 주세요.";
  if(!validDate(d.date))return "날짜를 입력해 주세요.";
  if(!validTime(d.time))return "시간을 입력해 주세요.";
  if(d.endTime&&(!validTime(d.endTime)||d.endTime<=d.time))return "종료시간은 시작시간 이후로 선택해 주세요.";
  return null;
}
export function agendaConflicts(items:readonly Schedule[],d:Pick<AgendaDraft,"date"|"time"|"endTime">, exclude?:string) {
  if(!validDate(d.date)||!validTime(d.time))return [];
  return items.filter(s=>s.id!==exclude&&!isScheduleEnded(s)&&s.visitDate===d.date&&validTime(s.visitTime??"")&&(
    s.visitTime===d.time || (Boolean(s.endTime&&s.endTime>d.time)&&Boolean(d.endTime&&d.endTime>(s.visitTime??""))) ||
    (Boolean(s.endTime&&s.visitTime!<d.time&&d.time<s.endTime)) ||
    (Boolean(d.endTime&&d.time<s.visitTime!&&s.visitTime!<d.endTime))
  ));
}
export function agendaSections(items:readonly Schedule[],today:string, now=new Date()) {
  const end=addAgendaDays(today,6);
  const sort=(a:Schedule,b:Schedule)=>(a.visitDate||"9999").localeCompare(b.visitDate||"9999")||(a.visitTime||"99").localeCompare(b.visitTime||"99")||a.id.localeCompare(b.id);
  const active=items.filter(s=>!isScheduleEnded(s,now)).sort(sort);
  return {week:active.filter(s=>!!s.visitDate&&s.visitDate>=today&&s.visitDate<=end),later:active.filter(s=>!s.visitDate||s.visitDate>end),past:active.filter(s=>!!s.visitDate&&s.visitDate<today),completed:items.filter(s=>isScheduleEnded(s,now)).sort((a,b)=>sort(b,a))};
}
export function groupAgenda(items:readonly Schedule[]):Schedule[][] {
  const groups=new Map<string,Schedule[]>();
  for(const s of items) {const key=s.visitDate&&s.visitTime?`${s.visitDate}T${s.visitTime}`:s.id;const group=groups.get(key)??[];group.push(s);groups.set(key,group);}
  return [...groups.values()];
}
export function shouldShowDailyAgenda(now:Date, dismissedDay:string|null, closedDay:string|null, items:readonly Schedule[]) {
  const day=scheduleDate(now), hour=new Date(now.getTime()+9*3600000).getUTCHours();
  return hour>=9&&dismissedDay!==day&&closedDay!==day&&items.some(s=>s.visitDate===day&&!isScheduleEnded(s,now));
}

/** 명확한 날짜/시간만 규칙 해석. 애매한 2시 등은 추정하지 않는다. */
export function parseAgendaText(text:string, now=new Date()):Partial<AgendaDraft> {
  const today=scheduleDate(now), result:Partial<AgendaDraft>={};
  const iso=text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const korean=text.match(/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일/);
  const date=iso?.[1]??(korean?`${korean[1]??today.slice(0,4)}-${korean[2].padStart(2,"0")}-${korean[3].padStart(2,"0")}`:text.includes("모레")?addAgendaDays(today,2):text.includes("내일")?addAgendaDays(today,1):text.includes("오늘")?today:"");
  if(validDate(date))result.date=date;
  const tm=text.match(/(오전|오후)\s*(\d{1,2})(?:시|:)(?:\s*(\d{1,2})분?)?/);
  const hhmm=text.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/);
  if(tm&&Number(tm[2])>=1&&Number(tm[2])<=12) {const h=Number(tm[2])%12+(tm[1]==="오후"?12:0);const v=`${String(h).padStart(2,"0")}:${(tm[3]??"0").padStart(2,"0")}`;if(validTime(v))result.time=v;}
  else if(hhmm){const [h,m]=hhmm[0].split(":");result.time=h.padStart(2,"0")+":"+m;}
  return result;
}
export function sanitizeAgendaPatch(raw:unknown):Partial<AgendaDraft> {
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return {};
  const p=raw as Record<string,unknown>, out:Partial<AgendaDraft>={};
  if(typeof p.date==="string"&&validDate(p.date))out.date=p.date;
  if(typeof p.time==="string"&&validTime(p.time))out.time=p.time;
  if(typeof p.endTime==="string"&&validTime(p.endTime))out.endTime=p.endTime;
  for(const k of ["guestName","location","notes"] as const) if(typeof p[k]==="string")out[k]=p[k].trim().slice(0,k==="notes"?300:100);
  return out;
}
