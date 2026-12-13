"use client";
import { useEffect,useRef,useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { DeviceConsentModal } from "@/components/DeviceConsentModal";
import { hasValidDeviceConsent,grantDeviceConsent } from "@/lib/deviceConsent";
import { useCustomersList,usePropertiesList } from "@/hooks/useEntityList";
import { useHiddenFiltered } from "@/hooks/useMatchPool";
import { getAccessToken,peekCurrentUser } from "@/lib/auth";
import { loadSchedulesList,upsertSchedule } from "@/lib/storage";
import { createId } from "@/lib/id";
import { listedToScheduleProperty } from "@/components/PropertyLoadPicker";
import { applyVisitTimeToArriveTimes } from "@/lib/arriveTime";
import { buildRouteSummary } from "@/lib/distance";
import { agendaConflicts,agendaIssue,agendaLabel,emptyAgenda,parseAgendaText,sanitizeAgendaPatch,SCHEDULE_KINDS,SCHEDULE_LABEL, type AgendaDraft } from "@/lib/scheduleAgenda";
import type { Schedule,ScheduleKind,Property } from "@/lib/types";
import { confirmForeignTeamEdit,isForeignTeamItem } from "@/lib/teamActionGuard";
import { MAX_SCHEDULE_PROPERTIES } from "@/lib/constants";

type SpeechRec={lang:string;interimResults:boolean;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onend:(()=>void)|null;onerror:(()=>void)|null;start:()=>void;abort:()=>void};
type Message={role:"assistant"|"user";text:string};
const field="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-[14px] min-h-[44px]";
const labelClass="text-[12px] font-semibold text-gray-600";
const initialMessage="어떤 일정을 등록할까요? 번호를 선택해 주세요.";
const yes=(s:string)=>/^(?:네|예|응|맞아|맞아요|저장|저장해\s*줘|저장해줘|확정|등록|합치기|합쳐\s*줘|합쳐줘|1번)[.!\s]*$/.test(s.trim());

export function ScheduleAgendaComposer({existing,onSaved,restore=false}: {existing?:Schedule;restore?:boolean;onSaved?:(s:Schedule)=>void}) {
 const router=useRouter();
 const {items:customers}=useCustomersList(),{items:rawProperties}=usePropertiesList();
 const properties=useHiddenFiltered(rawProperties,"properties",peekCurrentUser()?.id);
 const [mode,setMode]=useState<"method"|"kind"|"direct"|"chat">(existing?"direct":"method");
 const [draft,setDraft]=useState<AgendaDraft>(()=>existing?{...emptyAgenda(existing.scheduleKind??"visit",existing.visitDate??""),title:existing.title??"",time:existing.visitTime??"",endTime:existing.endTime??"",customerId:existing.customerId??"",guestName:existing.guestName??"",location:existing.location??"",notes:existing.notes??"",propertyIds:existing.properties.map(p=>p.id)}:emptyAgenda("visit"));
 const [messages,setMessages]=useState<Message[]>([{role:"assistant",text:initialMessage}]);
 const [stage,setStage]=useState<"kind"|"details"|"confirm"|"conflict">("kind");
 const [input,setInput]=useState(""); const [error,setError]=useState("");const [busy,setBusy]=useState(false);const busyRef=useRef(false);
 const [mergeConfirmed,setMergeConfirmed]=useState(false);
 const [conflicts,setConflicts]=useState<Schedule[]|null>(null);
 const [voice,setVoice]=useState(true);const [reading,setReading]=useState(false); const [listening,setListening]=useState(false);const [consent,setConsent]=useState(false);
 const [voiceError,setVoiceError]=useState("");
 const recRef=useRef<SpeechRec|null>(null); const requestRef=useRef<AbortController|null>(null);const speechVersion=useRef(0);const bottom=useRef<HTMLDivElement>(null); const aiCalls=useRef(0);
 const [typing,setTyping]=useState("");
 const [directPicker,setDirectPicker]=useState(false);
 const [propertyQuery,setPropertyQuery]=useState("");
 const stopSpeech=()=>{speechVersion.current++;if(typeof window!=="undefined")window.speechSynthesis?.cancel();setReading(false);};
 const speak=(text:string)=>{
  if(!voice||typeof window==="undefined"||!window.speechSynthesis||typeof SpeechSynthesisUtterance==="undefined")return;
  const version=++speechVersion.current;window.speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text);u.lang="ko-KR";u.rate=1;
  u.onstart=()=>{if(version===speechVersion.current)setReading(true);};
  u.onend=u.onerror=()=>{if(version===speechVersion.current)setReading(false);};
  try{window.speechSynthesis.speak(u);}catch{setReading(false);}
 };
 const say=(text:string)=>{setMessages(m=>[...m,{role:"assistant",text}]);speak(text);};
 useEffect(()=>()=>{speechVersion.current++;window.speechSynthesis?.cancel();recRef.current?.abort();requestRef.current?.abort();},[]);
 useEffect(()=>{
   if(mode!=="chat")return;
   const last=messages.at(-1);if(last?.role!=="assistant"){setTyping("");return;}
   if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){setTyping(last.text);return;}
   let n=0;setTyping("");const timer=window.setInterval(()=>{n+=4;setTyping(last.text.slice(0,n));if(n>=last.text.length)window.clearInterval(timer);},22);
   return()=>window.clearInterval(timer);
 },[messages,mode]);
 useEffect(()=>{bottom.current?.scrollIntoView({block:"nearest"});},[messages,typing,busy]);
 const patch=(v:Partial<AgendaDraft>)=>setDraft(d=>({...d,...v}));
 const beginChat=()=>{setDraft(emptyAgenda("visit"));setMessages([{role:"assistant",text:initialMessage}]);setStage("kind");setMergeConfirmed(false);setConflicts(null);setInput("");aiCalls.current=0;setMode("chat");speak(initialMessage);};
 const beginKind=(kind:ScheduleKind, chat=false)=>{setDraft(emptyAgenda(kind));setStage("details");if(chat)say(`${SCHEDULE_LABEL[kind]}을 말씀해 주세요.`);else setMode("direct");};
 const stopAndDirect=()=>{stopSpeech();requestRef.current?.abort();recRef.current?.abort();setMode("direct");setConflicts(null);};
 const subject=(d:AgendaDraft)=>d.kind==="other"?d.title:[SCHEDULE_LABEL[d.kind],d.guestName,customers.find(c=>c.id===d.customerId)?.name,d.location].filter(Boolean).join(" · ");
 const summarize=(d:AgendaDraft)=>`${d.date.slice(5).replace("-","월 ")}일 ${d.time}${d.endTime?"~"+d.endTime:""}, ${subject(d)}${d.notes?"\n"+d.notes.slice(0,150):""}. 맞으면 저장이라고 말씀해 주세요.`;
 const performSave=async(d:AgendaDraft,confirmed=false,chat=false)=>{
   if(busyRef.current)return;
   const issue=agendaIssue(d);if(issue){if(chat)say(issue);else setError(issue);return;}
   if(existing&&isForeignTeamItem(existing.createdBy,peekCurrentUser()?.id)&&!confirmForeignTeamEdit("일정"))return;
   busyRef.current=true;setBusy(true);setError("");
   try{
     const result=await loadSchedulesList();if(!result.ok)throw Error("일정을 확인하지 못했습니다. 다시 시도해 주세요.");
     const clashes=agendaConflicts(result.items,d,existing?.id);
     if(clashes.length&&!confirmed){setConflicts(clashes);if(chat){setStage("conflict");say(`${d.date} ${d.time}에 겹치는 일정이 있어요.\n${clashes.map(s=>"• "+agendaLabel(s,customers.find(c=>c.id===s.customerId)?.name)+" "+(s.visitTime??"")).join("\n")}\n시간을 변경할까요, 합칠까요?`);}return;}
     const now=new Date().toISOString();
     const chosen:Property[]=d.propertyIds.flatMap(id=>{const old=existing?.properties.find(p=>p.id===id);if(old)return [old];const found=properties.find(p=>p.id===id);return found?[listedToScheduleProperty(found)]:[];});
     const picked=applyVisitTimeToArriveTimes(chosen,d.time);
     const s:Schedule={...existing,id:existing?.id??createId("sch"),scheduleKind:d.kind,title:d.kind==="other"?d.title:undefined,visitDate:d.date,visitTime:d.time,endTime:d.endTime||undefined,customerId:d.customerId||undefined,guestName:d.customerId?undefined:d.guestName.trim()||undefined,location:d.location.trim()||undefined,notes:d.notes||undefined,properties:picked,routeSummary:buildRouteSummary(picked),workspaceShared:existing?.workspaceShared??false,visitCompleted:restore?false:existing?.visitCompleted??false,createdAt:existing?.createdAt??now,updatedAt:now};
     const saved=await upsertSchedule(s);stopSpeech();if(onSaved)onSaved(saved.find(x=>x.id===s.id)??s);else router.replace("/navi");
   }catch(e){const text=e instanceof Error?e.message:"일정 저장 실패";setError(text);if(chat)say(text);}
   finally{busyRef.current=false;setBusy(false);}
 };
 const changeConflict=(chat=false)=>{setConflicts(null);setMergeConfirmed(false);patch({time:"",endTime:""});if(chat){setStage("details");say("변경할 시간을 말씀해 주세요.");}};
 const send=async(value:string)=>{
   const text=value.trim();if(!text||busyRef.current)return;
   stopSpeech();setInput("");setMessages(m=>[...m,{role:"user",text}]);
   if(stage==="kind"){const n=Number(text.match(/^([1-6])(?:번)?(?:\s|$)/)?.[1]);const kind=SCHEDULE_KINDS[n-1]??SCHEDULE_KINDS.find(k=>text===SCHEDULE_LABEL[k]);if(kind){beginKind(kind,true);return;}say("1번부터 6번 중 선택해 주세요.");return;}
   if(stage==="conflict"){if(/^(?:2번|시간 변경|변경)[.!]?$/.test(text)){changeConflict(true);return;}if(yes(text)){setMergeConfirmed(true);setStage("confirm");say("기존 일정과 합쳐서 저장할까요?");return;}say("1번 합치기 또는 2번 시간 변경을 선택해 주세요.");return;}
   if(stage==="confirm"&&yes(text)){await performSave(draft,mergeConfirmed,true);return;}
   if(/^(취소|그만|저장 안 해)$/.test(text)){stopAndDirect();return;}
   setMergeConfirmed(false);
   const rules=parseAgendaText(text);let next={...draft,...rules};
   // 기타 제목 원문 및 일정 메모는 보존하고, 날짜/시간 수정만 한 답은 기존 내용을 유지한다.
   const isDateTimeOnly=!text.replace(/오늘|내일|모레|오전|오후|[\d\-월일년\s:시분.!]/g,"").trim();
   if(draft.kind==="other"&&!draft.title&&!isDateTimeOnly)next.title=text;
   if(draft.kind!=="other"&&!isDateTimeOnly) {
     next.notes=draft.notes?draft.notes+"\n"+text:text;
     if(aiCalls.current<2){
       busyRef.current=true;setBusy(true);aiCalls.current++;
       const controller=new AbortController();requestRef.current=controller;
       try{
         const token=await getAccessToken();
         if(token){
           const res=await fetch("/api/schedule-ai",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({text:text.slice(0,500),kind:draft.kind}),signal:controller.signal});
           if(controller.signal.aborted)return;
           if(res.status===429||!res.ok){setDraft(next);stopAndDirect();setError(res.status===429?"AI 사용 한도에 도달했습니다. 직접 입력으로 계속해 주세요.":"AI 연결이 어렵습니다. 직접 입력으로 계속해 주세요.");return;}
           const j=await res.json();const ai=sanitizeAgendaPatch(j.patch);
           // 명확한 규칙 해석 우선, AI는 비어 있는 항목만 채운다.
           next={...next,date:next.date||ai.date||"",time:next.time||ai.time||"",endTime:next.endTime||ai.endTime||"",guestName:next.guestName||ai.guestName||"",location:next.location||ai.location||"",notes:ai.notes||next.notes};
         }
       }catch{if(!controller.signal.aborted){setDraft(next);stopAndDirect();setError("AI 연결이 어렵습니다. 직접 입력으로 계속해 주세요.");}return;}
       finally{requestRef.current=null;busyRef.current=false;setBusy(false);}
     }
   }
   setDraft(next);const issue=agendaIssue(next);
   if(issue){setStage("details");say(issue);return;}
   setStage("confirm");say(summarize(next));
 };
 const startMic=()=>{
   if(!hasValidDeviceConsent("microphone")){setConsent(true);return;}
   stopSpeech();setVoiceError("");
   const w=window as unknown as {SpeechRecognition?:new()=>SpeechRec;webkitSpeechRecognition?:new()=>SpeechRec};
   const Constructor=w.SpeechRecognition??w.webkitSpeechRecognition;
   if(!Constructor){setVoiceError("이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요.");return;}
   if(recRef.current){recRef.current.abort();return;}
   try{const rec=new Constructor();recRef.current=rec;rec.lang="ko-KR";rec.interimResults=false;rec.onresult=e=>{const out=e.results[0]?.[0]?.transcript; if(out)void send(out);};rec.onend=()=>{recRef.current=null;setListening(false);};rec.onerror=()=>{recRef.current=null;setListening(false);setVoiceError("음성 인식이 중단되었습니다. 다시 시도해 주세요.");};setListening(true);rec.start();}catch{recRef.current=null;setListening(false);setVoiceError("마이크를 열지 못했습니다.");}
 };
 const back=()=>{stopSpeech();recRef.current?.abort();requestRef.current?.abort();if(existing){router.back();return;}if(mode==="method")router.push("/navi");else setMode("method");};
 return <main className="space-y-2">
   <PageHeader title={existing?"일정 수정":"일정 만들기"} onBack={back} right={mode==="chat"?<button className="min-h-11 px-2 text-[12px] font-bold text-[#3182F6]" onClick={()=>{stopSpeech();setVoice(v=>!v);}}>{voice?"음성 끄기":"음성 켜기"}</button>:undefined}/>
   {mode==="method"?<div className="space-y-2"><button className={field+" font-bold text-left"} onClick={()=>setMode("kind")}>✎ 직접 입력</button><button className={field+" font-bold text-left"} onClick={beginChat}>🎙 대화로 입력</button></div>:null}
   {mode==="kind"?<div className="space-y-1">{SCHEDULE_KINDS.map((k,i)=><button key={k} className={field+" text-left"} onClick={()=>beginKind(k)}>{i+1}. {SCHEDULE_LABEL[k]}</button>)}</div>:null}
   {mode==="direct"?<form className="space-y-2" onSubmit={e=>{e.preventDefault();void performSave(draft);}}>
     <h2 className="text-[15px] font-bold">{SCHEDULE_LABEL[draft.kind]}</h2>
     {draft.kind==="other"?<label className="block"><span className={labelClass}>일정명</span><input className={field} value={draft.title} onChange={e=>patch({title:e.target.value})}/></label>:null}
     <label className="block"><span className={labelClass}>날짜</span><input className={field} type="date" value={draft.date} onChange={e=>patch({date:e.target.value})}/></label>
     <div className="grid grid-cols-2 gap-2"><label className="min-w-0"><span className={labelClass}>시작시간</span><input className={field} type="time" value={draft.time} onChange={e=>patch({time:e.target.value})}/></label><label className="min-w-0"><span className={labelClass}>종료시간 (선택)</span><input className={field} type="time" value={draft.endTime} onChange={e=>patch({endTime:e.target.value})}/></label></div>
     {draft.kind!=="other"?<><label className="block"><span className={labelClass}>고객 (선택)</span><select className={field} value={draft.customerId} onChange={e=>patch({customerId:e.target.value,guestName:""})}><option value="">나중에 선택</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name||"이름 미입력"}</option>)}</select></label>{!draft.customerId?<input className={field} value={draft.guestName} onChange={e=>patch({guestName:e.target.value})} placeholder="고객명 직접 입력 (선택)"/>:null}</>:null}
     <label className="block"><span className={labelClass}>장소 (선택)</span><input className={field} value={draft.location} onChange={e=>patch({location:e.target.value})}/></label>
     {["visit","outing","contract","balance","moveIn"].includes(draft.kind)?<><button type="button" className={field+" text-left text-[#3182F6] font-semibold"} onClick={()=>setDirectPicker(true)}>매물 선택 ({draft.propertyIds.length}건) · 나중에 추가 가능</button>
       <Modal open={directPicker} onClose={()=>setDirectPicker(false)} dense title="매물 선택"><input className={field} placeholder="주소 검색" value={propertyQuery} onChange={e=>setPropertyQuery(e.target.value)}/><div className="max-h-[45vh] overflow-auto space-y-1 mt-1">{[...(existing?.properties??[]),...properties].filter(p=>!propertyQuery||p.address?.includes(propertyQuery)).map(p=><label key={p.id} className="flex gap-2 items-center border border-gray-200 rounded-lg p-2 text-[13px]"><input type="checkbox" checked={draft.propertyIds.includes(p.id)} onChange={e=>patch({propertyIds:e.target.checked?[...draft.propertyIds,p.id].slice(0,MAX_SCHEDULE_PROPERTIES):draft.propertyIds.filter(x=>x!==p.id)})}/>{p.address} {p.roomNo}</label>)}</div><Button fullWidth className="mt-2" onClick={()=>setDirectPicker(false)}>확인</Button></Modal></>:null}
     <label className="block"><span className={labelClass}>메모</span><textarea className={field} rows={3} value={draft.notes} onChange={e=>patch({notes:e.target.value})}/></label>
     {error?<p role="alert" className="text-[12px] text-orange-600">{error}</p>:null}
     <Button disabled={busy} fullWidth type="submit">{busy?"확인 중…":"일정 저장"}</Button>
     <Modal open={Boolean(conflicts)} position="center" className="!max-w-[340px]" dense onClose={()=>setConflicts(null)}><h2 className="text-[14px] font-bold text-orange-600">중복 일정이 있습니다.</h2><div className="text-[12px] leading-tight mt-0.5"><p>{draft.date} {draft.time}</p>{conflicts?.map(s=><p key={s.id}>• {agendaLabel(s,customers.find(c=>c.id===s.customerId)?.name)} {s.visitTime}{s.endTime?"~"+s.endTime:""}</p>)}</div><p className="text-[13px] mt-1">같은 시간에 일정을 합칠까요?</p><div className="grid grid-cols-2 gap-1 mt-2"><Button variant="secondary" onClick={()=>changeConflict()}>시간 변경</Button><Button disabled={busy} onClick={()=>void performSave(draft,true)}>합치기</Button></div></Modal>
   </form>:null}
   {mode==="chat"?<div className="min-h-[65dvh] flex flex-col"><div className="flex-1 space-y-2">{messages.map((m,i)=><div key={i} className={m.role==="user"?"flex justify-end":"flex justify-start"}><p className={`max-w-[88%] whitespace-pre-wrap rounded-xl px-3 py-2 text-[13px] leading-snug ${m.role==="user"?"bg-sky-100":"border border-gray-200 bg-white"}`}>{i===messages.length-1&&m.role==="assistant"?typing:m.text}</p></div>)}
     {stage==="kind"?<div className="space-y-1">{SCHEDULE_KINDS.map((k,i)=><button key={k} className="block rounded-lg bg-white border px-3 py-1.5 text-[13px]" onClick={()=>void send(`${i+1}번`)}>{i+1}. {SCHEDULE_LABEL[k]}</button>)}</div>:null}
     {stage==="conflict"?<div className="flex gap-1"><button className="border rounded-lg px-3 py-2 text-[13px]" onClick={()=>void send("2번")}>2. 시간 변경</button><button className="bg-blue-500 text-white rounded-lg px-3 py-2 text-[13px]" onClick={()=>void send("1번")}>1. 합치기</button></div>:null}
     {stage==="confirm"?<div className="flex gap-1"><button className="border rounded-lg px-3 py-2 text-[13px]" onClick={stopAndDirect}>수정</button><button className="bg-blue-500 text-white rounded-lg px-3 py-2 text-[13px]" onClick={()=>void send("저장")}>저장</button></div>:null}
     {busy?<p className="text-[12px] text-gray-400">확인 중…</p>:null}<div ref={bottom}/></div>
     {voiceError?<p className="text-[12px] text-orange-600">{voiceError}</p>:null}
     <form className="sticky bottom-16 flex gap-1 bg-white border rounded-2xl p-1 my-2" onSubmit={e=>{e.preventDefault();void send(input);}}><input className="flex-1 min-w-0 px-2 text-[13px] outline-none" placeholder="메시지 입력" value={input} onChange={e=>setInput(e.target.value)} disabled={busy}/><button type="button" aria-label={listening?"음성 입력 중지":"마이크 입력"} disabled={busy} onClick={startMic} className="h-11 min-w-11 rounded-full bg-red-50 text-red-600">{listening?"■":"🎙"}</button><button disabled={busy||!input.trim()} className="h-11 min-w-11 rounded-full bg-[#3182F6] text-white">↑</button></form>
     <button className="text-[12px] text-gray-500" onClick={stopAndDirect}>직접 입력으로 변경</button>
     {reading?<div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/10 backdrop-blur-[1px] pointer-events-none"><button aria-label="음성 읽기 정지" onClick={stopSpeech} className="pointer-events-auto h-[88px] w-[88px] rounded-full bg-slate-700/65 text-white flex flex-col items-center justify-center gap-1"><span className="text-3xl">■</span><span className="text-xs">정지</span></button></div>:null}
     <DeviceConsentModal kind={consent?"microphone":null} onAllow={()=>{grantDeviceConsent("microphone");setConsent(false);startMic();}} onDeny={()=>setConsent(false)}/>
   </div>:null}
 </main>;
}
