"use client";
import {useEffect,useRef,useState} from "react";
import {createAgendaVoiceSession,EMPTY_AGENDA_VOICE,type AgendaRecognition} from "@/lib/agendaVoiceSession";
import {grantDeviceConsent,hasValidDeviceConsent} from "@/lib/deviceConsent";

function recognitionConstructor(){
 if(typeof window==="undefined")return undefined;
 const w=window as unknown as {SpeechRecognition?:new()=>AgendaRecognition;webkitSpeechRecognition?:new()=>AgendaRecognition};
 return w.SpeechRecognition??w.webkitSpeechRecognition;
}
export function useAgendaVoice(onTranscript:(text:string)=>void,busy:boolean){
 const [state,setState]=useState(EMPTY_AGENDA_VOICE);
 const callback=useRef(onTranscript);callback.current=onTranscript;
 const [session]=useState(()=>createAgendaVoiceSession({
  supportsRecognition:()=>Boolean(recognitionConstructor()),
  recognition:()=>{const Rec=recognitionConstructor();if(!Rec)throw Error("unsupported");return new Rec();},
  speak:(text,done)=>{
   if(typeof window==="undefined"||!window.speechSynthesis||typeof SpeechSynthesisUtterance==="undefined"){done();return()=>{};}
   const u=new SpeechSynthesisUtterance(text);u.lang="ko-KR";u.rate=1;
   u.onend=u.onerror=done;window.speechSynthesis.speak(u);
   return()=>{u.onend=null;u.onerror=null;window.speechSynthesis.cancel();};
  },
  permitted:()=>hasValidDeviceConsent("microphone"),
  onState:setState,onTranscript:text=>callback.current(text),
  schedule:(fn,ms)=>{const timer=setTimeout(fn,ms);return()=>clearTimeout(timer);}
 }));
 useEffect(()=>{session.setBusy(busy);},[busy,session]);
 useEffect(()=>{
  const sync=()=>session.setVisible(document.visibilityState==="visible");
  sync();document.addEventListener("visibilitychange",sync);
  return()=>{document.removeEventListener("visibilitychange",sync);session.leave();};
 },[session]);
 return {...state,...session,allow:()=>{grantDeviceConsent("microphone");session.allow();}};
}
