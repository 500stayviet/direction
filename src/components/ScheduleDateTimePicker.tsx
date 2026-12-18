"use client";
import { useReducer } from "react";
import { DatePicker } from "@/components/DatePicker";
import { TimePicker } from "@/components/TimePicker";
import { todayISO } from "@/lib/date";
import { CLOSED_AGENDA_DATE_TIME,commitAgendaDateTime,formatAgendaPickerDate,formatAgendaPickerDateTime,formatAgendaPickerTime,reduceAgendaDateTime,validDate,validTime } from "@/lib/scheduleAgenda";

/** 기존 단일 달력과 시간 휠을 일정용 한 입력칸/순차 모달로 연결한다. */
export function ScheduleDateTimePicker({label,date,time,onChange,invalid=false,legacyTimePolicy=false,fixedDate="",card=false}:{
 label:string;date:string;time:string;onChange:(value:{date:string;time:string})=>void;invalid?:boolean;
 /** true면 입력 화면 맨 위 "언제" 카드(날짜·시간 두 칸)로 보여 준다. 같은 선택 흐름·같은 단일 버튼을 쓴다. */
 card?:boolean;
 /** 기존 방문 동선 폼의 업무시간 정책을 보존한다. 일반 일정은 분 단위 전 시간. */
 legacyTimePolicy?:boolean;
 /** 날짜별 추가에서 전달된 초기일. 시간 휠을 먼저 열고 ‹ 로 달력에서 다른 날짜를 고를 수 있다. */
 fixedDate?:string;
}){
 const [selection,dispatch]=useReducer(reduceAgendaDateTime,CLOSED_AGENDA_DATE_TIME);
 const today=todayISO();
 const fixed=validDate(fixedDate)?fixedDate:"";
 const shownDate=validDate(date)?date:fixed;
 const minDate=validDate(date)&&date<today?date:today;
 const display=formatAgendaPickerDateTime(shownDate,time);
 const complete=validDate(shownDate)&&validTime(time);
 const needTime=Boolean(fixed)&&!validTime(time);
 const close=()=>dispatch({type:"cancel"});
 const open=()=>{
  dispatch({type:"open",date:shownDate});
  if(fixed)dispatch({type:"pickDate",date:shownDate});
 };
 return <div className={card?"space-y-2 rounded-2xl border border-slate-100 bg-white p-3":"space-y-0.5"}>
  <p className={card?"text-[12px] font-semibold text-slate-500":"text-[12px] font-semibold text-gray-600"}>{card?"언제":label}</p>
  {card?<button type="button" aria-label="일시 선택" data-time-required={needTime?"true":undefined} onClick={open} className="grid w-full min-w-0 grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-2 text-left">
   <span className={`min-w-0 rounded-xl bg-slate-100 px-3 py-2 ${invalid?"ring-1 ring-red-400":""}`}><span className="block text-[11px] text-slate-500">날짜</span><span className={`block break-keep text-[15px] font-bold leading-snug ${validDate(shownDate)?"text-slate-900":"text-slate-400"}`}>{validDate(shownDate)?formatAgendaPickerDate(shownDate):"날짜 선택"}</span></span>
   <span className={`min-w-0 rounded-xl bg-slate-100 px-3 py-2 ${invalid?"ring-1 ring-red-400":needTime?"ring-1 ring-[#3182F6]":""}`}><span className="block text-[11px] text-slate-500">시간</span><span className={`block break-keep text-[15px] font-bold leading-snug ${validTime(time)?"text-slate-900":"text-[#1D62C9]"}`}>{validTime(time)?formatAgendaPickerTime(time):"시간 선택"}</span></span>
  </button>:<button type="button" aria-label="일시 선택" data-time-required={needTime?"true":undefined} onClick={open} className={`flex min-h-10 w-full items-center gap-2 rounded-lg border bg-white px-2.5 text-left text-[13px] ${invalid?"border-red-400":needTime?"border-[#3182F6]":"border-gray-200"}`}>
   <svg className="h-[18px] w-[18px] shrink-0 text-[#3182F6]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></svg>
   {fixed?<>
    <span className="flex-1 font-semibold text-gray-900">{formatAgendaPickerDate(shownDate,true)}</span>
    <span className={`shrink-0 font-bold ${validTime(time)?"text-[#1D62C9] tabular-nums":"text-[#1D62C9]"}`}>{validTime(time)?time:"시간 선택"}</span>
   </>:<>
    <span className={`flex-1 ${complete?"font-semibold text-gray-900":"text-gray-400"}`}>{display||"날짜와 시간 선택"}{display&&!complete?(validDate(shownDate)?" · 시간 선택":" · 날짜 선택"):""}</span>
    <svg className="h-4 w-4 shrink-0 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="m9 5 7 7-7 7"/></svg>
   </>}
  </button>}
  {needTime?<p role="status" className="text-[12px] text-[#1D62C9]">시간을 먼저 선택해 주세요.</p>:null}
  <DatePicker label="날짜 선택" value={selection.pendingDate} minDate={minDate} hideTrigger compactMonth selectImmediately controlledOpen={selection.step==="date"} onOpenChange={open=>{if(!open)close();}} onChange={next=>dispatch({type:"pickDate",date:next})}/>
  <TimePicker label="시간 선택" value={validTime(time)?time:legacyTimePolicy?"08:00":"09:00"} hideTrigger controlledOpen={selection.step==="time"} onOpenChange={open=>{if(!open)close();}} modalDateLabel={formatAgendaPickerDate(selection.pendingDate,true)} onBack={()=>dispatch({type:"back"})} minHour={legacyTimePolicy?8:0} allowNoon={!legacyTimePolicy} minuteStep={legacyTimePolicy?10:1} onChange={next=>{
   const selected=commitAgendaDateTime(selection,next);
   if(selected){onChange(selected);close();}
  }}/>
 </div>;
}
