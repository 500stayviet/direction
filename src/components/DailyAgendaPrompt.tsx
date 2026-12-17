"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSchedulesList,useCustomersList } from "@/hooks/useEntityList";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { addAgendaDays, agendaDateBlock, agendaDateTone, agendaDayGroups, agendaSubject, agendaUpcomingItems, scheduleDate, scheduleKindOf, shouldShowDailyAgenda, SCHEDULE_CHIP, SCHEDULE_LABEL, SCHEDULE_SHORT_LABEL } from "@/lib/scheduleAgenda";
import { alertsHiddenOnPath } from "@/lib/inAppAlerts";
import { baseKoreanHolidays } from "@/lib/koreanHolidays";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

export function DailyAgendaPrompt(){
 const uid=useAuthUserId(), pathname=usePathname(), router=useRouter();
 const {items,loading,failed}=useSchedulesList(), {items:customers}=useCustomersList();
 const [now,setNow]=useState(()=>new Date());
 const [closed,setClosed]=useState("");
 const [dismissed,setDismissed]=useState("");
 const day=scheduleDate(now), key=uid?"daily-agenda:"+uid+":"+day:"";
 useEffect(()=>{const tick=()=>setNow(new Date());const id=window.setInterval(tick,30000);document.addEventListener("visibilitychange",tick);return()=>{window.clearInterval(id);document.removeEventListener("visibilitychange",tick);};},[]);
 const [storedKey,setStoredKey]=useState("");
 useEffect(()=>{let value="";try{value=key&&localStorage.getItem(key)==="1"?key:"";}catch{}setDismissed(value);setStoredKey(key);},[key]);
 const open=Boolean(uid&&storedKey===key&&!loading&&!failed&&!alertsHiddenOnPath(pathname)&&shouldShowDailyAgenda(now,dismissed===key?day:null,closed===key?day:null,items));
 // 오늘부터 모레까지 미종료 일정을 좌측 날짜 칸 형태로 표시한다.
 const upcoming=agendaUpcomingItems(items,day,now);
 const days=agendaDayGroups(upcoming);
 const holidays={...baseKoreanHolidays(day.slice(0,4)),...baseKoreanHolidays(addAgendaDays(day,2).slice(0,4))};
 const close=()=>setClosed(key);
 const viewAll=()=>{close();if(pathname!=="/schedules")router.push("/schedules");};
 const hide=()=>{try{localStorage.setItem(key,"1");}catch{}setDismissed(key);close();};
 return <Modal open={open} onClose={close} position="center" dense title="다가오는 일정" showClose overlayClassName="z-40">
  <div className="max-h-[50vh] space-y-2 overflow-y-auto" data-upcoming-agenda>{days.map(group=>{
   const holiday=holidays[group.date],date=agendaDateBlock(group.date,day,holiday),tone=agendaDateTone(group.date,day,holiday);
   return <div key={group.date} data-upcoming-date={group.date} className="flex overflow-hidden rounded-[11px] border border-[#E4EBF2] bg-white">
    <div className="flex w-[46px] shrink-0 flex-col items-center justify-center px-0.5 py-[7px] text-center" style={{backgroundColor:tone.bg,color:tone.ink}}>
     <span className="text-[21px] font-extrabold leading-[22px] tabular-nums">{date.number}</span>
     <span className="text-[10px] font-bold leading-[11px]">{date.weekday}</span>
    </div>
    <div className="min-w-0 flex-1 px-2">{group.items.map((s,i)=>{
     const kind=scheduleKindOf(s),chip=SCHEDULE_CHIP[kind];
     const place=[s.location?.trim(),...s.properties.map(p=>p.address)].filter(Boolean)[0];
     return <Link key={s.id} href={`/schedules/${s.id}?from=schedules`} onClick={close} className={`flex items-start gap-1.5 py-2 text-[13px] leading-tight ${i?"border-t border-[#EDF1F6]":""}`}>
      <span className="w-[39px] shrink-0 pt-[1px] font-bold tabular-nums text-[#243B56]">{s.visitTime||"미정"}</span>
      <span className="min-w-0 flex-1"><span className="flex items-start gap-1.5"><span className="inline-flex h-[19px] min-w-[32px] shrink-0 items-center justify-center rounded-[5px] px-[5px] text-[11px] font-bold" style={{backgroundColor:chip.bg,color:chip.fg}} title={SCHEDULE_LABEL[kind]}>{SCHEDULE_SHORT_LABEL[kind]}</span><span className="min-w-0 flex-1 font-bold leading-[19px] [overflow-wrap:anywhere]">{agendaSubject(s,customers.find(c=>c.id===s.customerId)?.name)}</span></span>{place?<span className="mt-[2px] block text-[11.5px] leading-[16px] text-[#586E86] [overflow-wrap:anywhere]">{place}</span>:null}</span>
     </Link>;
    })}</div>
   </div>;
  })}</div>
  <div className="mt-3 space-y-2">
   <p className="text-xs leading-5 text-gray-500">오늘부터 3일간의 일정입니다.</p>
   <div className="grid grid-cols-2 gap-2">
    <Button variant="secondary" onClick={hide} className="whitespace-nowrap max-[360px]:px-2">오늘 하루 안 보기</Button>
    <Button onClick={viewAll} className="whitespace-nowrap max-[360px]:px-2">전체 일정 보기</Button>
   </div>
  </div>
 </Modal>;
}
