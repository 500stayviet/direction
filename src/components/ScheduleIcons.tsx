import { SCHEDULE_COLOR, scheduleKindOf } from "@/lib/scheduleAgenda";
import type { ScheduleKind, Schedule } from "@/lib/types";

type IconKind=ScheduleKind|"pen"|"mic"|"speaker"|"muted"|"stop"|"chevron"|"send"|"search"|"list"|"grip"|"pause"|"play"|"back"|"keyboard"|"close";
export function ScheduleIcon({kind,className}: {kind:IconKind;className?:string}){
 const paths:Record<IconKind,React.ReactNode>={
  visit:<><circle cx="9" cy="7" r="3"/><path d="M2.5 20v-2a6.5 6.5 0 0 1 13 0v2M16 4.2a2.9 2.9 0 0 1 0 5.6M18 13a5.5 5.5 0 0 1 3.5 5v2"/></>,
  contract:<><path d="M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M10 14l1-4 7.5-7.5a2.1 2.1 0 0 1 3 3L14 13l-4 1Z"/></>,
  balance:<><rect x="2" y="5" width="20" height="14" rx="3"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/></>,
  moveIn:<><path d="m3 10 9-7 9 7v11H3zM9 21v-8h6v8"/></>,
  outing:<><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  other:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01M16 17h.01"/></>,
  pen:<path d="m4 15 13-13 5 5L9 20l-6 1zM14 5l5 5"/>,
  mic:<><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6"/></>,
  speaker:<><path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/></>,
  muted:<><path d="M3 9h4l5-4v14l-5-4H3zM17 9l5 6M22 9l-5 6"/></>,
  pause:<><rect x="5" y="2" width="5" height="20" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="2" width="5" height="20" rx="1" fill="currentColor" stroke="none"/></>,
  play:<path d="M6 2 22 12 6 22Z" fill="currentColor" stroke="none"/>,
  back:<path d="m9 5-6 6 6 6m-6-6h11a6 6 0 0 1 6 6v2"/>,
  keyboard:<><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8"/></>,
  close:<path d="m6 6 12 12M18 6 6 18"/>,
  stop:<rect x="5" y="5" width="14" height="14" rx="2"/>,
  chevron:<path d="m9 5 7 7-7 7"/>,
  send:<path d="M12 19V5m-6 6 6-6 6 6"/>,
  list:<path d="M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01"/>,
  grip:<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>,
  search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
 };
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className??"h-5 w-5"} style={kind in SCHEDULE_COLOR?{color:SCHEDULE_COLOR[kind as ScheduleKind]}:undefined} aria-hidden>{paths[kind]}</svg>;
}
export function ScheduleDot({schedule}:{schedule:Schedule}){
 return <span aria-hidden className="inline-block h-[7px] w-[7px] shrink-0 rounded-full" style={{backgroundColor:SCHEDULE_COLOR[scheduleKindOf(schedule)]}}/>;
}
