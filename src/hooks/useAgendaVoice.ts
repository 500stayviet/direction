"use client";
import {useEffect,useRef,useState} from "react";
import {agendaSpeechChunks,createAgendaVoiceSession,EMPTY_AGENDA_VOICE,type AgendaRecognition} from "@/lib/agendaVoiceSession";
import {grantDeviceConsent,hasValidDeviceConsent} from "@/lib/deviceConsent";
function recognitionConstructor(){
 if(typeof window==="undefined")return undefined;
 const w=window as unknown as {SpeechRecognition?:new()=>AgendaRecognition;webkitSpeechRecognition?:new()=>AgendaRecognition};
 return w.SpeechRecognition??w.webkitSpeechRecognition;
}
export function useAgendaVoice(onTranscript:(text:string)=>void,busy:boolean,onVisibility?:(visible:boolean,wasActive:boolean)=>void){
 const [state,setState]=useState(EMPTY_AGENDA_VOICE);
 const callback=useRef(onTranscript);callback.current=onTranscript;
 const visibilityCallback=useRef(onVisibility);visibilityCallback.current=onVisibility;
 const [session]=useState(()=>createAgendaVoiceSession({
  supportsRecognition:()=>Boolean(recognitionConstructor()),
  recognition:()=>{const Rec=recognitionConstructor();if(!Rec)throw Error("unsupported");return new Rec();},
  speak:(text,done,onChunk)=>{
   if(typeof window==="undefined"||!window.speechSynthesis||typeof SpeechSynthesisUtterance==="undefined"){done();return()=>{};}
   const chunks=agendaSpeechChunks(text);let current:SpeechSynthesisUtterance|null=null,index=0,cancelled=false;
   const next=()=>{
    if(cancelled)return;
    if(index>=chunks.length){done();return;}
    const value=chunks[index++];onChunk(value);
    const u=new SpeechSynthesisUtterance(value);current=u;u.lang="ko-KR";u.rate=1;
    u.onend=()=>{if(current===u&&!cancelled)next();};
    u.onerror=()=>{if(current===u&&!cancelled){cancelled=true;done();}};
    window.speechSynthesis.speak(u);
   };
   next();
   return()=>{cancelled=true;if(current){current.onend=null;current.onerror=null;}window.speechSynthesis.cancel();};
  },
  permitted:()=>hasValidDeviceConsent("microphone"),
  onState:setState,onTranscript:text=>callback.current(text),
  schedule:(fn,ms)=>{const timer=setTimeout(fn,ms);return()=>clearTimeout(timer);}
 }));
 useEffect(()=>{session.setBusy(busy);},[busy,session]);
 useEffect(()=>{
  const sync=()=>{const visible=document.visibilityState==="visible";const wasActive=session.setVisible(visible);visibilityCallback.current?.(visible,wasActive);};
  sync();document.addEventListener("visibilitychange",sync);
  return()=>{document.removeEventListener("visibilitychange",sync);session.leave();};
 },[session]);
 return {...state,...session,allow:()=>{grantDeviceConsent("microphone");session.allow();}};
}
