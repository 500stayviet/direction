"use client";
import {useEffect,useState} from "react";
import {EMPTY_AGENDA_METER,startAgendaMicMeter} from "@/lib/agendaMicLevel";
import {hasValidDeviceConsent} from "@/lib/deviceConsent";

/** 마이크 음성 인식과 별도의 로컬 분석: 실패하면 표시만 무음으로, 인식 동작에는 관여하지 않는다. */
export function useAgendaMicLevel(enabled:boolean){
 const [levels,setLevels]=useState<number[]>(EMPTY_AGENDA_METER);
 useEffect(()=>{
  if(!enabled||!hasValidDeviceConsent("microphone")||!navigator.mediaDevices?.getUserMedia||typeof AudioContext==="undefined")return;
  let cleanup:(()=>void)|null=null;
  const start=()=>{
   if(cleanup||document.visibilityState!=="visible")return;
   cleanup=startAgendaMicMeter({
    acquire:()=>navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false}),
    context:()=>new AudioContext(),frame:fn=>requestAnimationFrame(fn),cancelFrame:id=>cancelAnimationFrame(id),onLevels:setLevels,
   });
  };
  const stop=()=>{cleanup?.();cleanup=null;setLevels(EMPTY_AGENDA_METER);};
  const visibility=()=>{if(document.visibilityState!=="visible")stop();};
  start();document.addEventListener("visibilitychange",visibility);
  return()=>{document.removeEventListener("visibilitychange",visibility);stop();};
 },[enabled]);
 return enabled?levels:EMPTY_AGENDA_METER;
}
