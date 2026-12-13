"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSchedulesList,useCustomersList } from "@/hooks/useEntityList";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { agendaLabel, agendaSections, scheduleDate, shouldShowDailyAgenda } from "@/lib/scheduleAgenda";
import { alertsHiddenOnPath } from "@/lib/inAppAlerts";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

export function DailyAgendaPrompt(){
 const uid=useAuthUserId(), pathname=usePathname();
 const {items,loading,failed}=useSchedulesList(), {items:customers}=useCustomersList();
 const [now,setNow]=useState(()=>new Date());
 const [closed,setClosed]=useState("");
 const [dismissed,setDismissed]=useState("");
 const day=scheduleDate(now), key=uid?"daily-agenda:"+uid+":"+day:"";
 useEffect(()=>{const tick=()=>setNow(new Date());const id=window.setInterval(tick,30000);document.addEventListener("visibilitychange",tick);return()=>{window.clearInterval(id);document.removeEventListener("visibilitychange",tick);};},[]);
 const [storedKey,setStoredKey]=useState("");
 useEffect(()=>{let value="";try{value=key&&localStorage.getItem(key)==="1"?key:"";}catch{}setDismissed(value);setStoredKey(key);},[key]);
 const open=Boolean(uid&&storedKey===key&&!loading&&!failed&&!alertsHiddenOnPath(pathname)&&shouldShowDailyAgenda(now,dismissed===key?day:null,closed===key?day:null,items));
 const todays=agendaSections(items,day,now).week.filter(s=>s.visitDate===day);
 const close=()=>setClosed(key);
 const hide=()=>{try{localStorage.setItem(key,"1");}catch{}setDismissed(key);close();};
 return <Modal open={open} onClose={close} position="center" dense title="오늘의 일정" showClose overlayClassName="z-40">
  <div className="max-h-[45vh] overflow-y-auto divide-y divide-slate-100">{todays.map(s=><Link key={s.id} href={`/schedules/${s.id}?from=navi`} onClick={close} className="flex gap-2 py-1.5 text-[13px] leading-tight"><span className="shrink-0 font-bold text-[#0E7490]">{s.visitTime||"미정"}</span><span>{agendaLabel(s,customers.find(c=>c.id===s.customerId)?.name)}{s.location?" · "+s.location:""}</span></Link>)}</div>
  <div className="mt-3 grid grid-cols-2 gap-2"><Button variant="secondary" onClick={hide}>오늘 하루 안 보기</Button><Button onClick={close}>닫기</Button></div>
 </Modal>;
}
