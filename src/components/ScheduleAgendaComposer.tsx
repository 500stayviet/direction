"use client";
import { useEffect,useRef,useState } from "react";
import { useRouter } from "next/navigation";
import { useScheduleRegistrationNavigation } from "@/hooks/useScheduleRegistrationNavigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { ScheduleDot,ScheduleIcon } from "@/components/ScheduleIcons";
import { ScheduleDateTimePicker } from "@/components/ScheduleDateTimePicker";
import { Modal } from "@/components/ui/Modal";
import { DeviceConsentModal } from "@/components/DeviceConsentModal";
import { hasValidDeviceConsent,grantDeviceConsent } from "@/lib/deviceConsent";
import { useCustomersList,usePropertiesList } from "@/hooks/useEntityList";
import { useHiddenFiltered } from "@/hooks/useMatchPool";
import { getAccessToken,peekCurrentUser } from "@/lib/auth";
import { loadSchedulesList,upsertSchedule,loadPropertyDetail } from "@/lib/storage";
import { createId } from "@/lib/id";
import { listedToScheduleProperty,applyListedToProperty } from "@/components/PropertyLoadPicker";
import { applyVisitTimeToArriveTimes } from "@/lib/arriveTime";
import { buildRouteSummary } from "@/lib/distance";
import { agendaConflicts,agendaIssue,agendaLabel,agendaQuestion,agendaHasCustomer,agendaHasAddress,agendaHasJointBrokerage,applyAgendaAnswer,parseJointBrokerage,resolveAgendaKind,emptyAgenda,sanitizeAgendaPatch,SCHEDULE_KINDS,SCHEDULE_LABEL, type AgendaDraft } from "@/lib/scheduleAgenda";
import type { Schedule,ScheduleKind,Property } from "@/lib/types";
import { confirmForeignTeamEdit,isForeignTeamItem } from "@/lib/teamActionGuard";
import { VisitPropertyPicker } from "@/components/VisitPropertyPicker";
import { assignVisitSlotTimes,visitAddressLabel,visitCanNavigate } from "@/lib/visitScheduleProperties";

type SpeechRec={lang:string;interimResults:boolean;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onend:(()=>void)|null;onerror:(()=>void)|null;start:()=>void;abort:()=>void};
type Message={role:"assistant"|"user";text:string;clashes?:Schedule[]};
const field="w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-[13px] min-h-[40px]";
const labelClass="text-[12px] font-semibold text-gray-600";
const initialMessage="어떤 일정을 등록할까요? 번호를 선택해 주세요.";
const yes=(s:string)=>/^(?:네|예|응|맞아|맞아요|저장|저장해\s*줘|저장해줘|확정|등록|합치기|합쳐\s*줘|합쳐줘|1번)[.!\s]*$/.test(s.trim());

export function ScheduleAgendaComposer({existing,onSaved,onCancel,restore=false}: {existing?:Schedule;restore?:boolean;onSaved?:(s:Schedule)=>void;onCancel?:()=>void}) {
 const router=useRouter();
 const {items:rawCustomers}=useCustomersList(),{items:rawProperties,loading:propertiesLoading,failed:propertiesFailed,retry:retryProperties}=usePropertiesList();
 const customers=useHiddenFiltered(rawCustomers,"customers",peekCurrentUser()?.id);
 const properties=useHiddenFiltered(rawProperties,"properties",peekCurrentUser()?.id);
 const [draft,setDraft]=useState<AgendaDraft>(()=>existing?{...emptyAgenda(existing.scheduleKind??"visit",existing.visitDate??""),title:existing.title??"",time:existing.visitTime??"",endTime:existing.endTime??"",customerId:existing.customerId??"",guestName:existing.guestName??"",location:existing.location??"",notes:existing.notes??"",propertyIds:existing.properties.map(p=>p.id),jointBrokerage:existing.jointBrokerage??false}:emptyAgenda("visit"));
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
 const [visitProperties,setVisitProperties]=useState<Property[]>(()=>existing?.scheduleKind==="visit"?existing.properties.map(p=>({...p,visitManualTime:p.visitManualTime??Boolean(p.arriveTime)})):[]);
 const [directVisited,setDirectVisited]=useState(false);
 const [propertyQuery,setPropertyQuery]=useState("");
 const [customerPicker,setCustomerPicker]=useState(false);
 const [customerQuery,setCustomerQuery]=useState("");
 const [advanced,setAdvanced]=useState(false);
 const cancelRecording=()=>{const rec=recRef.current;recRef.current=null;if(rec)rec.abort();setListening(false);};
 const stopSpeech=()=>{speechVersion.current++;if(typeof window!=="undefined")window.speechSynthesis?.cancel();setReading(false);};
 const {mode,navigate:setMode,back,finish}=useScheduleRegistrationNavigation({
  editing:Boolean(existing),
  onReturn:()=>{if(existing&&onCancel)onCancel();else if(existing)router.back();else router.replace("/navi");},
  onStepBack:()=>{stopSpeech();cancelRecording();requestRef.current?.abort();setError("");setConflicts(null);setConsent(false);setDirectPicker(false);setCustomerPicker(false);},
 });
 const speak=(text:string)=>{
  if(!voice||typeof window==="undefined"||!window.speechSynthesis||typeof SpeechSynthesisUtterance==="undefined")return;
  const version=++speechVersion.current;window.speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text);u.lang="ko-KR";u.rate=1;
  u.onstart=()=>{if(version===speechVersion.current){setReading(true);}};
  u.onend=u.onerror=()=>{if(version===speechVersion.current){setReading(false);}};
  try{window.speechSynthesis.speak(u);}catch{setReading(false);}
 };
 const say=(text:string,clashes?:Schedule[])=>{setMessages(m=>[...m,{role:"assistant",text,clashes}]);speak(clashes?.length?text+" "+clashes.map(s=>[s.visitTime,agendaLabel(s,customers.find(c=>c.id===s.customerId)?.name),s.location].filter(Boolean).join(" ")).join(". "):text);};
 useEffect(()=>()=>{speechVersion.current++;window.speechSynthesis?.cancel();const rec=recRef.current;recRef.current=null;rec?.abort();requestRef.current?.abort();},[]);
 useEffect(()=>{
   if(mode!=="chat")return;
   const last=messages.at(-1);if(last?.role!=="assistant"){setTyping("");return;}
   if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){setTyping(last.text);return;}
   let n=0;setTyping("");const timer=window.setInterval(()=>{n+=4;setTyping(last.text.slice(0,n));if(n>=last.text.length)window.clearInterval(timer);},22);
   return()=>window.clearInterval(timer);
 },[messages,mode]);
 useEffect(()=>{bottom.current?.scrollIntoView({block:"nearest"});},[messages,typing,busy]);
 const patch=(v:Partial<AgendaDraft>)=>setDraft(d=>({...d,...v}));
 const beginChat=()=>{setVisitProperties([]);setDraft(emptyAgenda("visit"));setMessages([{role:"assistant",text:initialMessage}]);setStage("kind");setMergeConfirmed(false);setConflicts(null);setInput("");aiCalls.current=0;setMode("chat");speak(initialMessage);};
 const beginKind=(kind:ScheduleKind, chat=false)=>{if(chat||!directVisited||draft.kind!==kind){setDraft(emptyAgenda(kind));setVisitProperties([]);}setStage("details");setMergeConfirmed(false);setConflicts(null);if(chat)say(agendaQuestion(emptyAgenda(kind)));else {setDirectVisited(true);setError("");setAdvanced(false);setMode("direct");}};
 const stopAndDirect=(revealNotes=false)=>{stopSpeech();requestRef.current?.abort();cancelRecording();setAdvanced(revealNotes);setDirectVisited(true);setMode("direct");setConflicts(null);};
 const subject=(d:AgendaDraft)=>d.kind==="other"?d.title:[SCHEDULE_LABEL[d.kind],d.guestName,customers.find(c=>c.id===d.customerId)?.name,d.location].filter(Boolean).join(" · ");
 const summarize=(d:AgendaDraft)=>`${d.date.slice(5).replace("-","월 ")}일 ${d.time}${d.endTime?"~"+d.endTime:""}, ${subject(d)}${d.notes?"\n"+d.notes.slice(0,150):""}${d.jointBrokerage?"\n공동중개":""}. 맞으면 저장이라고 말씀해 주세요.`;
 const performSave=async(d:AgendaDraft,confirmed=false,chat=false)=>{
   if(busyRef.current)return;
   const issue=agendaIssue(d,!existing||restore);if(issue){if(chat)say(issue);else setError(issue);return;}
   if(existing&&isForeignTeamItem(existing.createdBy,peekCurrentUser()?.id)&&!confirmForeignTeamEdit("일정"))return;
   busyRef.current=true;setBusy(true);setError("");
   try{
     const result=await loadSchedulesList();if(!result.ok)throw Error("일정을 확인하지 못했습니다. 다시 시도해 주세요.");
     const clashes=agendaConflicts(result.items,d,existing?.id);
     if(clashes.length&&!confirmed){setConflicts(clashes);if(chat){setStage("conflict");say(`${d.date} ${d.time}에 겹치는 일정이 있어요.\n시간을 변경할까요, 합칠까요?`,clashes);}return;}
     const now=new Date().toISOString();
     const chosen:Property[]=d.kind==="visit"?await Promise.all(visitProperties.map(async p=>{
       if(!p.listedFromId||existing?.properties.some(old=>old.id===p.id))return p;
       const userId=peekCurrentUser()?.id;
       if(!userId)throw Error("로그인이 필요합니다.");
       const fresh=await loadPropertyDetail(p.listedFromId,userId);
       if(!fresh||fresh.contractCompleted)throw Error("선택한 매물을 확인할 수 없습니다. 다시 선택해 주세요.");
       return {...applyListedToProperty(p.id,fresh,p.arriveTime),visitManualTime:p.visitManualTime};
     })):d.propertyIds.flatMap(id=>{const old=existing?.properties.find(p=>p.id===id);if(old)return [old];const found=properties.find(p=>p.id===id);return found?[listedToScheduleProperty(found)]:[];});
     if(chosen.length!==d.propertyIds.length)throw Error("선택한 매물을 확인할 수 없습니다. 다시 선택해 주세요.");
     const sameProperties=!!existing&&chosen.length===existing.properties.length&&chosen.every((p,i)=>p.id===existing.properties[i].id);
     const picked=d.kind==="visit"?assignVisitSlotTimes(chosen,d.time):sameProperties&&existing?.visitTime===d.time?chosen:applyVisitTimeToArriveTimes(chosen,d.time);
     const routeSummary=d.kind==="visit"?buildRouteSummary(picked).filter(r=>visitCanNavigate(picked[r.fromIndex])&&visitCanNavigate(picked[r.toIndex])):sameProperties&&existing?.visitTime===d.time?existing.routeSummary:buildRouteSummary(picked);
     const s:Schedule={...existing,id:existing?.id??createId("sch"),scheduleKind:d.kind,title:d.kind==="other"?d.title:existing?.title,jointBrokerage:agendaHasJointBrokerage(d.kind)?Boolean(d.jointBrokerage):existing?.jointBrokerage,visitDate:d.date,visitTime:d.time,endTime:d.endTime||undefined,customerId:d.customerId||undefined,guestName:d.customerId?undefined:d.guestName.trim()||undefined,location:d.location.trim()||undefined,notes:d.notes||undefined,properties:picked,routeSummary,workspaceShared:existing?.workspaceShared??false,visitCompleted:restore?false:existing?.visitCompleted??false,createdAt:existing?.createdAt??now,updatedAt:now};
     const saved=await upsertSchedule(s);stopSpeech();finish(()=>{if(onSaved)onSaved(saved.find(x=>x.id===s.id)??s);else router.replace("/navi");});
   }catch(e){const text=e instanceof Error?e.message:"일정 저장 실패";setError(text);if(chat)say(text);}
   finally{busyRef.current=false;setBusy(false);}
 };
 const changeConflict=(chat=false)=>{setConflicts(null);setMergeConfirmed(false);patch({time:"",endTime:""});if(chat){setStage("details");say("변경할 시간을 말씀해 주세요.");}};
 const send=async(value:string)=>{
   const text=value.trim();if(!text||busyRef.current)return;
   stopSpeech();cancelRecording();setInput("");setMessages(m=>[...m,{role:"user",text}]);
   if(/^(취소|그만|저장 안 해)$/.test(text)){stopAndDirect();return;}
   let base=draft,answer=text;
   if(stage==="kind"){
     const choice=resolveAgendaKind(text);
     if(!choice){say("1번부터 6번 중 선택해 주세요.");return;}
     base=emptyAgenda(choice.kind);setDraft(base);setStage("details");setMergeConfirmed(false);
     if(!choice.remainder){say(agendaQuestion(base));return;}
     answer=choice.remainder;
   }
   if(stage==="conflict"){
     if(/^(?:2번|시간 변경|변경)[.!]?$/.test(text)){changeConflict(true);return;}
     if(yes(text)||/^(?:응|네|예)?\s*(?:합쳐|합치기)/.test(text)){setMergeConfirmed(true);setStage("confirm");say("기존 일정과 합쳐서 저장할까요?");return;}
     say("1번 합치기 또는 2번 시간 변경을 선택해 주세요.");return;
   }
   if(stage==="confirm"&&yes(text)){await performSave(draft,mergeConfirmed,true);return;}
   setMergeConfirmed(false);
   const local=applyAgendaAnswer(base,answer);
   let next=local.next;
   setDraft(next);
   if(local.needsAi&&aiCalls.current<2){
     busyRef.current=true;setBusy(true);aiCalls.current++;
     const controller=new AbortController();requestRef.current=controller;
     try{
       const token=await getAccessToken();
       if(!token){setDraft(next);stopAndDirect(true);setError("AI 연결이 어렵습니다. 직접 입력으로 계속해 주세요.");return;}
       const res=await fetch("/api/schedule-ai",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({text:answer.slice(0,500),kind:base.kind}),signal:controller.signal});
       if(controller.signal.aborted)return;
       if(!res.ok){setDraft(next);stopAndDirect(true);setError(res.status===429?"AI 사용 한도에 도달했습니다. 직접 입력으로 계속해 주세요.":"AI 연결이 어렵습니다. 직접 입력으로 계속해 주세요.");return;}
       const ai=sanitizeAgendaPatch((await res.json()).patch);
       next={...next,date:next.date||ai.date||"",time:next.time||ai.time||"",endTime:next.endTime||ai.endTime||"",guestName:next.guestName||ai.guestName||"",location:next.location||ai.location||"",jointBrokerage:agendaHasJointBrokerage(next.kind)?parseJointBrokerage(answer)??ai.jointBrokerage??next.jointBrokerage:undefined,notes:ai.notes?[base.notes,ai.notes].filter(Boolean).join("\n"):next.notes};
     }catch{if(!controller.signal.aborted){setDraft(next);stopAndDirect(true);setError("AI 연결이 어렵습니다. 직접 입력으로 계속해 주세요.");}return;}
     finally{requestRef.current=null;busyRef.current=false;setBusy(false);}
   }else if(local.needsAi){
     setDraft(next);stopAndDirect(true);setError("내용을 직접 입력에서 확인해 주세요.");return;
   }
   setDraft(next);
   const issue=agendaIssue(next);
   if(issue){setStage("details");say(agendaQuestion(next));return;}
   setStage("confirm");say(summarize(next));
 };
 const startMic=()=>{
   if(!hasValidDeviceConsent("microphone")){setConsent(true);return;}
   stopSpeech();setVoiceError("");
   const w=window as unknown as {SpeechRecognition?:new()=>SpeechRec;webkitSpeechRecognition?:new()=>SpeechRec};
   const Constructor=w.SpeechRecognition??w.webkitSpeechRecognition;
   if(!Constructor){setVoiceError("이 기기는 음성 입력을 지원하지 않습니다. 키보드로 입력해 주세요.");return;}
   if(recRef.current){cancelRecording();return;}
   try{const rec=new Constructor();recRef.current=rec;rec.lang="ko-KR";rec.interimResults=false;rec.onresult=e=>{if(recRef.current!==rec)return;const out=e.results[0]?.[0]?.transcript;if(out)void send(out);};rec.onend=()=>{if(recRef.current!==rec)return;recRef.current=null;setListening(false);};rec.onerror=()=>{if(recRef.current!==rec)return;recRef.current=null;setListening(false);setVoiceError("음성 인식이 중단되었습니다. 다시 시도해 주세요.");};setListening(true);rec.start();}catch{recRef.current=null;setListening(false);setVoiceError("마이크를 열지 못했습니다.");}
 };
 const showCustomer=agendaHasCustomer(draft.kind);
 const showAddress=agendaHasAddress(draft.kind);
 const selectedCustomer=customers.find(c=>c.id===draft.customerId);
 const customerValue=selectedCustomer?.name??draft.guestName;
 const propertyOptions=[...(existing?.properties??[]),...properties.filter(p=>!(existing?.properties??[]).some(old=>old.id===p.id||old.listedFromId===p.id))];
 const propertyAddress=(p:Property)=>[p.address,p.buildingName&&!(p.address??"").includes(p.buildingName)?p.buildingName:"",p.roomNo&&!(p.address??"").includes(p.roomNo)?p.roomNo:""].filter(Boolean).join(" ");
 const selectedProperties=propertyOptions.filter(p=>draft.propertyIds.includes(p.id));
 const addressValue=draft.location||selectedProperties.map(propertyAddress).join(" · ");
 const findClass="shrink-0 border-l border-slate-200 px-2 text-[12px] font-bold text-[#0E7490] min-h-9";
 const renderConflicts=(rows:Schedule[])=>rows.map(s=><div key={s.id} className="flex items-center gap-1 text-[12px] leading-[15px]"><ScheduleDot schedule={s}/><span className="min-w-0 break-words">{s.visitTime} {agendaLabel(s,customers.find(c=>c.id===s.customerId)?.name)}{s.location?" · "+s.location:""}</span></div>);
 const choices=(chat=false)=><div className="rounded-xl border border-slate-100 bg-white px-1">{SCHEDULE_KINDS.map((k,i)=><button key={k} type="button" className="flex w-full min-h-[43px] items-center gap-2 rounded-lg px-2 text-left text-[14px] font-semibold active:bg-sky-50" onClick={()=>chat?void send(`${i+1}번`):beginKind(k)}><span className="w-5 shrink-0 text-[12px] font-normal text-slate-500">{i+1}.</span><ScheduleIcon kind={k}/><span className="flex-1">{SCHEDULE_LABEL[k]}</span>{!chat?<ScheduleIcon kind="chevron" className="h-4 w-4 text-slate-400"/>:null}</button>)}</div>;
 return <main className="space-y-2">
   <PageHeader title={mode==="direct"?SCHEDULE_LABEL[draft.kind]:mode==="chat"?"일정등록":"일정 만들기"} onBack={back} right={mode==="chat"?<button aria-label={voice?"음성 끄기":"음성 켜기"} title={voice?"음성 끄기":"음성 켜기"} className="flex min-h-11 min-w-11 items-center justify-center text-[#3182F6]" onClick={()=>{stopSpeech();setVoice(v=>!v);}}><ScheduleIcon kind={voice?"speaker":"muted"} className="h-6 w-6"/></button>:undefined}/>
   {mode==="method"?<div className="rounded-xl border border-slate-100 bg-white px-1">{([{kind:"pen",label:"직접 입력",action:()=>setMode("kind")},{kind:"mic",label:"대화로 입력",action:beginChat}] as const).map((x,i)=><button key={x.kind} type="button" className={`flex w-full min-h-12 items-center gap-2 px-3 text-left text-[14px] font-semibold ${i?"border-t border-slate-100":""}`} onClick={x.action}><ScheduleIcon kind={x.kind} className="h-5 w-5 text-[#3182F6]"/><span className="flex-1">{x.label}</span><ScheduleIcon kind="chevron" className="h-4 w-4 text-slate-400"/></button>)}</div>:null}
   {mode==="kind"?choices():null}
   {mode==="direct"?<form className="space-y-1.5" onSubmit={e=>{e.preventDefault();void performSave(draft);}}>
     <ScheduleDateTimePicker label={draft.kind==="visit"?"방문일시":draft.kind==="moveIn"?"입주일시":"일정일시"} date={draft.date} time={draft.time} onChange={patch}/>
     {showCustomer?<div><label className={labelClass} htmlFor="agenda-customer">고객명</label><div className="flex items-center rounded-lg border border-gray-200 bg-white px-2.5"><input id="agenda-customer" className="min-h-10 min-w-0 flex-1 bg-white text-[13px] outline-none" placeholder="고객명 직접 입력" value={customerValue} onChange={e=>patch({customerId:"",guestName:e.target.value})}/><button type="button" className={findClass} onClick={()=>{setCustomerQuery("");setCustomerPicker(true);}}>고객리스트</button></div></div>:null}
     {showAddress?<div><label className={labelClass} htmlFor="agenda-location">{draft.kind==="outing"?"임장 주소":draft.kind==="moveIn"?"입주 주소":"매물 주소"}</label><div className="flex items-center rounded-lg border border-gray-200 bg-white px-2.5"><input id="agenda-location" className="min-h-10 min-w-0 flex-1 bg-white text-[13px] outline-none" placeholder="주소 직접 입력" value={addressValue} onChange={e=>patch({location:e.target.value,propertyIds:[]})}/><button type="button" className={findClass} onClick={()=>{setPropertyQuery("");setDirectPicker(true);}}>매물리스트</button></div></div>:null}
     {draft.kind==="visit"?<button type="button" className="w-full min-h-10 rounded-lg border border-dashed border-blue-300 bg-sky-50 text-[#3182F6] text-[13px] font-semibold" onClick={()=>{setPropertyQuery("");setDirectPicker(true);}}>+ 방문 매물 스케줄 만들기{visitProperties.length?` (${visitProperties.length}건)`:""}</button>:null}
     {draft.kind==="visit"&&visitProperties.length?<div className="rounded-lg bg-white px-2 py-1 text-[12px] leading-tight text-slate-600">{assignVisitSlotTimes(visitProperties,draft.time).map(p=><p key={p.id}><span className="font-bold text-[#3182F6]">{p.arriveTime||"시간 미정"}</span> · {visitAddressLabel(p)}{p.visitExternalId&&!p.address?" (주소 미정)":""}</p>)}</div>:null}
     {agendaHasJointBrokerage(draft.kind)?<label className="flex min-h-9 items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={!!draft.jointBrokerage} onChange={e=>patch({jointBrokerage:e.target.checked})}/>공동중개 (선택)</label>:null}
     {draft.kind==="other"?<><label className="block"><span className={labelClass}>업무명</span><input aria-label="일정명" className={field} value={draft.title} placeholder="업무명 입력" onChange={e=>patch({title:e.target.value})}/></label><label className="block"><span className={labelClass}>내용</span><textarea className={field} rows={2} placeholder="내용 입력 (선택)" value={draft.notes} onChange={e=>patch({notes:e.target.value})}/></label></>:null}
     <button type="button" className="text-[11px] text-slate-500 min-h-7" onClick={()=>setAdvanced(x=>!x)}>{advanced?"추가 옵션 접기":"추가 옵션"}</button>
     {advanced?<div className="space-y-1.5"><label className="block"><span className={labelClass}>종료시간 (선택)</span><input className={field} type="time" value={draft.endTime} onChange={e=>patch({endTime:e.target.value})}/></label>{!showAddress&&draft.kind!=="other"?<label className="block"><span className={labelClass}>장소 (선택)</span><input className={field} value={draft.location} onChange={e=>patch({location:e.target.value})}/></label>:null}{draft.kind!=="other"?<label className="block"><span className={labelClass}>메모 (선택)</span><textarea className={field} rows={2} value={draft.notes} onChange={e=>patch({notes:e.target.value})}/></label>:null}{draft.kind==="other"&&existing?.location?<label className="block"><span className={labelClass}>기존 장소</span><input className={field} value={draft.location} onChange={e=>patch({location:e.target.value})}/></label>:null}</div>:null}
     {error?<p role="alert" className="text-[12px] text-orange-600">{error}</p>:null}
     <Button disabled={busy} fullWidth type="submit" className="!rounded-lg !min-h-10 !py-2 !text-[14px]">{busy?"확인 중…":"일정 저장"}</Button>
     <Modal open={customerPicker} onClose={()=>setCustomerPicker(false)} dense dismissOnDrag scheduleBackDismiss title="고객리스트">
       <input className={field} placeholder="고객명 검색" value={customerQuery} onChange={e=>setCustomerQuery(e.target.value)}/>
       <div className="max-h-[45vh] overflow-auto mt-1 divide-y divide-slate-100">{customers.filter(c=>(c.name??"").includes(customerQuery.trim())).map(c=><button type="button" key={c.id} className="block w-full text-left min-h-10 px-2 text-[13px]" onClick={()=>{patch({customerId:c.id,guestName:""});setCustomerPicker(false);}}>{c.name||"이름 미입력"}</button>)}</div>
       {!customers.some(c=>(c.name??"").includes(customerQuery.trim()))?<p className="text-[12px] text-slate-500 py-2">검색된 고객이 없습니다.</p>:null}
     </Modal>
     {directPicker&&draft.kind==="visit"?<VisitPropertyPicker customer={selectedCustomer} properties={properties} selected={visitProperties} startTime={draft.time} userId={peekCurrentUser()?.id??null} loading={propertiesLoading} failed={propertiesFailed} onRetry={retryProperties} onClose={()=>setDirectPicker(false)} onConfirm={items=>{setVisitProperties(items);patch({propertyIds:items.map(p=>p.id)});setDirectPicker(false);}}/>:null}
     <Modal open={directPicker&&draft.kind!=="visit"} onClose={()=>setDirectPicker(false)} dense dismissOnDrag scheduleBackDismiss title="매물리스트">
       <input className={field} placeholder="주소 검색" value={propertyQuery} onChange={e=>setPropertyQuery(e.target.value)}/>
       <div className="max-h-[45vh] overflow-auto mt-1 divide-y divide-slate-100">{propertyOptions.filter(p=>propertyAddress(p).includes(propertyQuery.trim())).map(p=><button type="button" key={p.id} className="block w-full text-left min-h-10 px-2 text-[13px]" onClick={()=>{patch({location:propertyAddress(p),propertyIds:[p.id]});setDirectPicker(false);}}>{propertyAddress(p)}</button>)}</div>
       {!propertyOptions.some(p=>propertyAddress(p).includes(propertyQuery.trim()))?<p className="text-[12px] text-slate-500 py-2">검색된 매물이 없습니다.</p>:null}
     </Modal>
     <Modal open={Boolean(conflicts)} scheduleBackDismiss position="center" className="!max-w-[340px]" dense onClose={()=>setConflicts(null)}><h2 className="text-[14px] font-bold text-orange-600">중복 일정이 있습니다.</h2><div className="text-[12px] leading-[15px] mt-0.5"><p className="font-semibold text-[#3182F6]">{draft.date} {draft.time}</p>{conflicts?renderConflicts(conflicts):null}</div><p className="text-[13px] mt-1">기존 일정과 합쳐 저장할까요?</p><div className="grid grid-cols-2 gap-1 mt-2"><Button variant="secondary" onClick={()=>changeConflict()}>시간 변경</Button><Button disabled={busy} onClick={()=>void performSave(draft,true)}>합치기</Button></div></Modal>
   </form>:null}
   {mode==="chat"?<div className="min-h-[65dvh] flex flex-col"><div className="flex-1 space-y-2">
     {messages.map((m,i)=><div key={i} className={m.role==="user"?"flex justify-end":"flex justify-start"}>{m.role==="assistant"?<svg className="h-5 w-5 text-[#3182F6] shrink-0 mr-1 mt-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M20 11a8 8 0 0 1-8 8 8 8 0 0 1-3.5-.8L4 20l1.8-4.5A8 8 0 1 1 20 11Z"/></svg>:null}
       <div className={`max-w-[88%] whitespace-pre-wrap rounded-xl px-3 py-2 text-[13px] leading-snug ${m.role==="user"?"bg-sky-100":"border border-gray-200 bg-white"}`}><p>{i===messages.length-1&&m.role==="assistant"?typing:m.text}</p>{m.clashes?.length?<div className="rounded-md bg-slate-50 px-1.5 py-1 mt-1">{renderConflicts(m.clashes)}</div>:null}{i===messages.length-1&&m.role==="assistant"&&reading?<div className="flex items-center justify-between gap-1 mt-1"><span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><ScheduleIcon kind="speaker" className="h-3.5 w-3.5 text-[#3182F6]"/>읽어주는 중</span><button type="button" aria-label="음성 읽기 정지" className="flex min-h-10 items-center gap-1 rounded-lg bg-slate-100 px-2 text-[11px] font-semibold text-slate-600" onClick={stopSpeech}><ScheduleIcon kind="stop" className="h-3 w-3"/>읽기 중지</button></div>:null}</div>
     </div>)}
     {stage==="kind"?choices(true):null}
     {stage==="conflict"?<div className="rounded-lg bg-white border border-slate-100 p-2 space-y-1"><div className="flex gap-1"><button className="border rounded-lg px-3 py-2 text-[13px]" onClick={()=>void send("2번")}>2. 시간 변경</button><button className="bg-blue-500 text-white rounded-lg px-3 py-2 text-[13px]" onClick={()=>void send("1번")}>1. 합치기</button></div></div>:null}
     {stage==="confirm"?<div className="flex gap-1"><button className="border rounded-lg px-3 py-2 text-[13px]" onClick={()=>stopAndDirect()}>수정</button><button className="bg-blue-500 text-white rounded-lg px-3 py-2 text-[13px]" onClick={()=>void send("저장")}>저장</button></div>:null}
     {busy?<p className="text-[12px] text-gray-400">확인 중…</p>:null}<div ref={bottom}/></div>
     {voiceError?<p className="text-[12px] text-orange-600">{voiceError}</p>:null}
     <form className="sticky bottom-16 flex gap-1 bg-white border rounded-2xl p-1 my-2" onSubmit={e=>{e.preventDefault();void send(input);}}><input className="flex-1 min-w-0 px-2 text-[13px] outline-none" placeholder="메시지 입력" value={input} onChange={e=>setInput(e.target.value)} disabled={busy}/><button type="button" aria-label={listening?"음성 입력 중지":"마이크 입력"} disabled={busy} onClick={startMic} className="flex items-center justify-center h-11 min-w-11 rounded-full bg-red-50 text-red-600"><ScheduleIcon kind={listening?"stop":"mic"}/></button><button aria-label="메시지 전송" disabled={busy||!input.trim()} className="flex items-center justify-center h-11 min-w-11 rounded-full bg-[#3182F6] text-white disabled:opacity-50"><ScheduleIcon kind="send"/></button></form>
     <button className="text-[12px] text-gray-500" onClick={()=>stopAndDirect()}>직접 입력으로 변경</button>
     <DeviceConsentModal scheduleBackDismiss kind={consent?"microphone":null} onAllow={()=>{grantDeviceConsent("microphone");setConsent(false);startMic();}} onDeny={()=>setConsent(false)}/>
   </div>:null}
 </main>;
}
