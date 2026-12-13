"use client";
import {useEffect,useRef,useState} from "react";
import {Modal} from "@/components/ui/Modal";
import {Button} from "@/components/ui/Button";
import {agendaConflicts,agendaLabel} from "@/lib/scheduleAgenda";
import {loadSchedulesList} from "@/lib/storage";
import type {Schedule,Customer} from "@/lib/types";

/** 레거시 동선 등록·수정도 같은 중복 확인 규칙을 사용한다. */
export function useLegacyScheduleConflict(customers:readonly Customer[],onChangeTime:()=>void){
 const [warning,setWarning]=useState<{schedule:Schedule;items:Schedule[]}|null>(null);
 const resolve=useRef<((value:boolean)=>void)|null>(null);
 const pending=useRef(false);
 const mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;resolve.current?.(false);resolve.current=null;};},[]);
 const confirm=async(schedule:Schedule,exclude?:string)=>{
  if(pending.current)return false;
  pending.current=true;
  try{
   const result=await loadSchedulesList();
   if(!mounted.current)return false;
   if(!result.ok)throw Error("중복 일정을 확인하지 못했습니다. 다시 시도해 주세요.");
   const items=agendaConflicts(result.items,{date:schedule.visitDate??"",time:schedule.visitTime??"",endTime:schedule.endTime??""},exclude);
   if(!items.length)return true;
   return await new Promise<boolean>(done=>{resolve.current=done;setWarning({schedule,items});});
  }finally{pending.current=false;}
 };
 const decide=(allow:boolean)=>{resolve.current?.(allow);resolve.current=null;setWarning(null);if(!allow)onChangeTime();};
 const modal=<Modal open={!!warning} onClose={()=>decide(false)} dense position="center" className="!max-w-[340px]"><h2 className="text-[14px] font-bold text-orange-600">중복 일정이 있습니다.</h2><div className="text-[12px] leading-tight mt-0.5"><p>{warning?.schedule.visitDate} {warning?.schedule.visitTime}</p>{warning?.items.map(s=><p key={s.id}>• {agendaLabel(s,customers.find(c=>c.id===s.customerId)?.name)} {s.visitTime}{s.endTime?"~"+s.endTime:""}</p>)}</div><p className="text-[13px] mt-1">기존 일정과 합칠까요?</p><div className="grid grid-cols-2 gap-1 mt-2"><Button variant="secondary" onClick={()=>decide(false)}>시간 변경</Button><Button onClick={()=>decide(true)}>합치기</Button></div></Modal>;
 return {confirm,modal};
}
