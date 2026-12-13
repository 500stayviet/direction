"use client";
import { useReducer } from "react";
import { DatePicker } from "@/components/DatePicker";
import { TimePicker } from "@/components/TimePicker";
import { todayISO } from "@/lib/date";
import { CLOSED_AGENDA_DATE_TIME,commitAgendaDateTime,formatAgendaPickerDate,formatAgendaPickerDateTime,reduceAgendaDateTime,validDate,validTime } from "@/lib/scheduleAgenda";

/** 기존 단일 달력과 시간 휠을 일정용 한 입력칸/순차 모달로 연결한다. */
export function ScheduleDateTimePicker({label,date,time,onChange,invalid=false,legacyTimePolicy=false}:{
 label:string;date:string;time:string;onChange:(value:{date:string;time:string})=>void;invalid?:boolean;
 /** 기존 방문 동선 폼의 업무시간 정책을 보존한다. 일반 일정은 분 단위 전 시간. */
 legacyTimePolicy?:boolean;
}){
 const [selection,dispatch]=useReducer(reduceAgendaDateTime,CLOSED_AGENDA_DATE_TIME);
 const today=todayISO();
 const minDate=validDate(date)&&date<today?date:today;
 const display=formatAgendaPickerDateTime(date,time);
 const complete=validDate(date)&&validTime(time);
 const close=()=>dispatch({type:"cancel"});
 return <div className="space-y-0.5">
  <p className="text-[12px] font-semibold text-gray-600">{label}</p>
  <button type="button" aria-label="일시 선택" onClick={()=>dispatch({type:"open",date})} className={`flex min-h-10 w-full items-center gap-2 rounded-lg border bg-white px-2.5 text-left text-[13px] ${invalid?"border-red-400":"border-gray-200"}`}>
   <svg className="h-[18px] w-[18px] shrink-0 text-[#3182F6]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></svg>
   <span className={`flex-1 ${complete?"font-semibold text-gray-900":"text-gray-400"}`}>{display||"날짜와 시간 선택"}{display&&!complete?(validDate(date)?" · 시간 선택":" · 날짜 선택"):""}</span>
   <svg className="h-4 w-4 shrink-0 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="m9 5 7 7-7 7"/></svg>
  </button>
  <DatePicker label="날짜 선택" value={selection.pendingDate} minDate={minDate} hideTrigger compactMonth selectImmediately controlledOpen={selection.step==="date"} onOpenChange={open=>{if(!open)close();}} onChange={next=>dispatch({type:"pickDate",date:next})}/>
  <TimePicker label="시간 선택" value={validTime(time)?time:legacyTimePolicy?"08:00":"09:00"} hideTrigger controlledOpen={selection.step==="time"} onOpenChange={open=>{if(!open)close();}} modalDateLabel={formatAgendaPickerDate(selection.pendingDate)} onBack={()=>dispatch({type:"back"})} minHour={legacyTimePolicy?8:0} allowNoon={!legacyTimePolicy} minuteStep={legacyTimePolicy?10:1} onChange={next=>{
   const selected=commitAgendaDateTime(selection,next);
   if(selected){onChange(selected);close();}
  }}/>
 </div>;
}
