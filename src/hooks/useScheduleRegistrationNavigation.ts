"use client";
import {useEffect,useRef,useState} from "react";
import {createId} from "@/lib/id";
import {dismissScheduleModalForBack} from "@/lib/registrationHistory";
import {nextScheduleHistory,readScheduleHistory,scheduleHistoryState,type ScheduleMode} from "@/lib/scheduleNavigation";

/** 동일 URL 내에서 등록 단계만 history로 관리. 기존 Next 메타데이터 보존. */
export function useScheduleRegistrationNavigation({editing,startDirect=false,onReturn,onStepBack,resume}:{
 editing:boolean;/** 값이 채워진 새 일정은 입력 방법 선택을 건너뛴다 */startDirect?:boolean;onReturn:()=>void;onStepBack:()=>void;
 /** 상세에 다녀온 경우: 떠날 때의 단계 기록을 이어 쓴다. 처음 마운트할 때만 읽는다. */
 resume?:{token:string;depth:number;mode:ScheduleMode};
}){
 const [mode,setMode]=useState<ScheduleMode>(resume?.mode??(editing||startDirect?"direct":"method"));
 const current=useRef<ScheduleMode>(mode);
 const depth=useRef(resume?.depth??0);
 const token=useRef(resume?.token??"");
 const route=useRef("");
 const leaving=useRef<(()=>void)|null>(null);
 const callbacks=useRef({onReturn,onStepBack});
 callbacks.current={onReturn,onStepBack};

 function setCurrent(next:ScheduleMode){
  current.current=next;setMode(next);
 }
 function write(next:ScheduleMode){
  if(!token.current)token.current=createId("schedule_flow");
  const entry=nextScheduleHistory(token.current,depth.current,next);
  window.history.pushState(scheduleHistoryState(window.history.state,entry),"");
  depth.current=entry.depth;
  setCurrent(next);
 }

 useEffect(()=>{
  if(!token.current)token.current=createId("schedule_flow");
  route.current=window.location.pathname+window.location.search;
  if(editing&&!readScheduleHistory(window.history.state,token.current))write("direct");
  const pop=(event:PopStateEvent)=>{
   if(window.location.pathname+window.location.search!==route.current)return;
   if(leaving.current){
    const done=leaving.current;leaving.current=null;depth.current=0;done();return;
   }
   const entry=readScheduleHistory(event.state,token.current);
   const nextDepth=entry?.depth??0;
   // 모달에서 기기 뒤로가기를 하면 하위 등록 단계로 넘어가지는 않는다.
   if(nextDepth<depth.current&&dismissScheduleModalForBack()){
    const unchanged={token:token.current,depth:depth.current,mode:current.current};
    window.history.pushState(scheduleHistoryState(window.history.state,unchanged),"");
    return;
   }
   if(!entry&&depth.current===0)return;
   callbacks.current.onStepBack();
   depth.current=nextDepth;
   if(editing&&!entry){callbacks.current.onReturn();return;}
   setCurrent(entry?.mode??(startDirect?"direct":"method"));
  };
  window.addEventListener("popstate",pop);
  return()=>window.removeEventListener("popstate",pop);
 // 등록기 한 번 마운트할 때의 편집 여부로만 history 세션 생성.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[editing]);

 function navigate(next:ScheduleMode){
  if(current.current===next||leaving.current)return;
  write(next);
 }
 function back(){
  if(leaving.current)return;
  if(dismissScheduleModalForBack())return;
  if(depth.current>0){window.history.back();return;}
  callbacks.current.onStepBack();
  callbacks.current.onReturn();
 }
 function finish(done:()=>void){
  if(leaving.current)return;
  if(depth.current===0){done();return;}
  leaving.current=done;
  window.history.go(-depth.current);
 }
 /** 다른 화면으로 떠나기 직전의 단계 기록 */
 function point(){return {token:token.current,depth:depth.current,mode:current.current};}
 return {mode,navigate,back,finish,point};
}
