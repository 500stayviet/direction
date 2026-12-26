"use client";
import {saveOutingRegisterOffer,isOwnPropertyAddress} from "@/lib/outingRegisterOffer";
import { useEffect,useRef,useState,useSyncExternalStore } from "react";
import { useAgendaReturn } from "@/hooks/useAgendaReturn";
import { useRouter } from "next/navigation";
import { clearScheduleDraft,peekScheduleDraft,rememberScheduleDraft,scheduleDetailHref } from "@/lib/scheduleDraftReturn";
import { VisitMemo } from "./VisitMemo";
import { AgendaCustomerName } from "./AgendaCustomerName";
import { agendaPlace, visitMemoFields, visitNotes } from "@/lib/visitPlace";
import { VisitListingBatch } from "@/components/VisitListingBatch";
import { useScheduleRegistrationNavigation } from "@/hooks/useScheduleRegistrationNavigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { ScheduleDot,ScheduleIcon } from "@/components/ScheduleIcons";
import { ScheduleDateTimePicker } from "@/components/ScheduleDateTimePicker";
import { Modal } from "@/components/ui/Modal";
import { DeviceConsentModal } from "@/components/DeviceConsentModal";
import { useAgendaVoice } from "@/hooks/useAgendaVoice";
import { useAgendaMicLevel } from "@/hooks/useAgendaMicLevel";
import { AGENDA_CANCEL_QUESTION,agendaCancelDecision } from "@/lib/agendaCancelConfirm";
import { createAgendaChatHistory,type AgendaChatStage,type AgendaChatMessage } from "@/lib/agendaChatHistory";
import { agendaVoiceCommand,agendaVoiceMenu } from "@/lib/agendaVoiceSession";
import { agendaQuestionExample,agendaPendingNotes,collectAgendaAnswer,collectFixedDateAnswer,conversationQuestion,emptyAgendaConversation,fixedDateConversationQuestion,isAgendaAffirmative } from "@/lib/agendaConversation";
import { useCustomersList,usePropertiesList } from "@/hooks/useEntityList";
import { useHiddenFiltered } from "@/hooks/useMatchPool";
import { getAccessToken,getAuthEpoch,peekCurrentUser,subscribeAuthChange } from "@/lib/auth";
import { SCHEDULE_NETWORK_PICKER_ENABLED } from "@/lib/scheduleNetworkGate";
import { networkAppointmentId, RESELECT_NETWORK } from "@/lib/scheduleNetworkSave";
import { privateNetworkSchedule, NETWORK_UNSHARE_FIRST } from "@/lib/scheduleNetworkPolicy";
import { networkScheduleKind } from "@/lib/scheduleNetworkProperties";
import { loadSchedulesList,upsertSchedule,loadPropertyDetail } from "@/lib/storage";
import { createId } from "@/lib/id";
import { listedToScheduleProperty,applyListedToProperty } from "@/components/PropertyLoadPicker";
import { applyVisitTimeToArriveTimes,arriveTimeLabel } from "@/lib/arriveTime";
import { buildRouteSummary, savedVisitRoute } from "@/lib/distance";
import { SCHEDULE_AI_INPUT_MAX,redactScheduleAiText,scheduleAiInput } from "@/lib/scheduleAiPolicy";
import { scheduleDate,agendaDealLine,agendaCustomerLines,agendaCustomerCondition,agendaHasDeal,agendaConflicts,agendaIssue,agendaMoveInIssue,agendaOutingIssue,agendaContactRoleToSave,AGENDA_CONTACT_ROLES,type AgendaContactRole,agendaLabel,agendaQuestion,agendaHasCustomer,agendaHasAddress,agendaHasJointBrokerage,agendaJointBrokerageLabel,agendaContactLabel,agendaContactToSave,agendaJointPhoneToSave,agendaCustomerTitle,agendaBrokeragePatch,cleanAgendaPhone,cleanJointBrokerageName,resolveAgendaKind,emptyAgenda,formatAgendaPickerDate,validDate,validTime,SCHEDULE_KINDS,SCHEDULE_LABEL, type AgendaDraft } from "@/lib/scheduleAgenda";
import { StickyActionBar } from "@/components/StickyActionBar";
import { AgendaCardTitle,AgendaPhoneButton,CustomerPhoneModal,stripDealLabel } from "./AgendaCardParts";
import { MAX_SCHEDULE_PROPERTIES } from "@/lib/constants";
import type { Schedule,ScheduleKind,Property,PropertyWithUnit } from "@/lib/types";
import { propertyAddressView } from "@/lib/propertyRoomNo";
import { confirmForeignTeamEdit,isForeignTeamItem } from "@/lib/teamActionGuard";
import { ownsVisitDraft,visitRegistrationIds,VISIT_REGISTRATION_ENABLED,type VisitRegistrationChoice } from "@/lib/visitPropertyRegistration";
import { VisitPropertyPicker } from "@/components/VisitPropertyPicker";
import { visitConvSummary,visitConvToProperties } from "@/lib/agendaVisitProperties";
import { ScheduleLoadSheet } from "@/components/ScheduleLoadSheet";
import { AgendaPropertySummary,AgendaPropertyAmount } from "@/components/VisitAddress";
import { assignVisitSlotTimes,visitCardFacts,moveVisitSlot,visitBadge,visitCanNavigate,visitContact,visitContacts } from "@/lib/visitScheduleProperties";
import { formatPhone } from "@/lib/format";
import { isPastVisit,readVisitProperty } from "@/lib/visitPropertySource";
import { TimePicker } from "@/components/TimePicker";
import { useMissingVisitSources } from "@/hooks/useMissingVisitSources";
import { GoneVisitModal } from "@/components/GoneVisitModal";

type Message=AgendaChatMessage;
const baseInitialMessage="어떤 일정을 등록할까요? 번호를 선택해 주세요.";
const yes=isAgendaAffirmative;

function AgendaMicMeter({enabled}:{enabled:boolean}){
 const levels=useAgendaMicLevel(enabled);
 return <div data-agenda-mic-meter aria-hidden="true" className="flex h-6 items-center justify-center gap-[3px]">
  {levels.map((level,i)=><span key={i} className={`w-[3px] rounded-full ${level>0?"bg-[#0D9488]":"bg-slate-300"}`} style={{height:`${2+Math.round(level*20)}px`}}/>)}
 </div>;
}

/** 상세에 다녀올 때 보관하는 작성 중 값 */
export type ScheduleComposerDraft={draft:AgendaDraft;visitProperties:Property[];initial:{draft:AgendaDraft;visitProperties:Property[]};advanced:boolean;registrationIds:string[];directVisited:boolean;networkPreview?:{property:Property;epoch:number;customerId:string};needsSelection:boolean;pendingVisit:{id:string;userId:string;ids:string[]}|null;scrollY:number;existing?:Schedule;restore:boolean};
export const scheduleDraftKey=(existingId?:string)=>existingId?"edit:"+existingId:"new:"+window.location.pathname+window.location.search;

export function ScheduleAgendaComposer({existing,preset,onSaved,onCancel,restore=false,fromHome=false,fixedDate:fixedDateProp=""}: {existing?:Schedule;/** 새 일정에 미리 채울 값(지난 일정·고객 상세에서 시작). 저장 대상이 아니다 */preset?:Schedule;restore?:boolean;onSaved?:(s:Schedule)=>void;onCancel?:()=>void;fromHome?:boolean;/** 날짜별 추가: 오늘 이후 유효한 날짜만 전달. 신규 등록에서만 적용. */fixedDate?:string}) {
 const router=useRouter();
 const [resumed]=useState(()=>typeof window==="undefined"?null:peekScheduleDraft<ScheduleComposerDraft>(scheduleDraftKey(existing?.id),peekCurrentUser()?.id,getAuthEpoch(),window.history.state));
 const kept=resumed?.data;
 const agendaReturn=useAgendaReturn();
 function returnToSavedDate(item:Schedule){
   const userId=peekCurrentUser()?.id;
   if(agendaReturn&&userId&&item.visitDate){
     agendaReturn.current={userId,key:"upcoming:"+item.visitDate,top:0,pageY:0,historyOpen:false,query:""};
   }
   router.replace("/schedules");
 }
 const fixedDate=!existing&&validDate(fixedDateProp)?fixedDateProp:"";
 const initialMessage=fixedDate?`${formatAgendaPickerDate(fixedDate)} 일정을 등록할게요. ${baseInitialMessage}`:baseInitialMessage;
 const {items:rawCustomers}=useCustomersList(),{items:rawProperties,loading:propertiesLoading,failed:propertiesFailed,retry:retryProperties}=usePropertiesList();
 const customers=useHiddenFiltered(rawCustomers,"customers",peekCurrentUser()?.id);
 const properties=useHiddenFiltered(rawProperties,"properties",peekCurrentUser()?.id);
 // 처음 채우는 값의 출처. 저장은 existing 만 본다.
 const source=existing??preset;
 const [draft,setDraft]=useState<AgendaDraft>(()=>kept?kept.draft:source?{...emptyAgenda(source.scheduleKind??"visit",source.visitDate??""),title:source.title??"",time:source.visitTime??"",customerId:source.customerId??"",guestName:source.guestName??"",location:source.scheduleKind==="visit"?"":source.location??(privateNetworkSchedule(source)?source.properties[0]?.address??"":""),notes:source.scheduleKind==="visit"?visitNotes(source):source.notes??"",propertyIds:source.properties.map(p=>p.id),jointBrokerage:source.jointBrokerage??false,jointBrokerageName:source.jointBrokerage?cleanJointBrokerageName(source.jointBrokerageName):undefined,jointBrokeragePhone:source.jointBrokerage?cleanAgendaPhone(source.jointBrokeragePhone):"",contactPhone:cleanAgendaPhone(source.contactPhone),contactRole:source.contactRole,...((source.scheduleKind??"visit")==="moveIn"?{customerDealType:source.customerDealType,customerDeposit:source.customerDeposit,customerMonthlyRent:source.customerMonthlyRent}:{}),...(agendaHasDeal(source.scheduleKind??"visit")?(()=>{const linked=source.properties.find(p=>p.dealType),own=source.contractDealType!==undefined;return {dealType:own?source.contractDealType:linked?.dealType,deposit:own?source.contractDeposit:linked?.deposit,monthlyRent:own?source.contractMonthlyRent:linked?.monthlyRent};})():(source.scheduleKind??"visit")==="visit"&&!source.customerId&&source.contractDealType!==undefined?{dealType:source.contractDealType,deposit:source.contractDeposit,monthlyRent:source.contractMonthlyRent}:{}),...(source.jointBrokerage==null&&source.properties[0]?.visitExternalId?agendaBrokeragePatch(source.scheduleKind??"visit",source.properties[0]):{})}:emptyAgenda("visit",fixedDate));
 const [messages,setMessages]=useState<Message[]>([{role:"assistant",text:initialMessage}]);
 const [stage,setStage]=useState<AgendaChatStage>("kind");
 const [textMode,setTextMode]=useState(false);const textModeRef=useRef(false);
 const [keyboardInset,setKeyboardInset]=useState(0);
 const [input,setInput]=useState(""); const [error,setError]=useState("");const [busy,setBusy]=useState(false);const busyRef=useRef(false);
 const [mergeConfirmed,setMergeConfirmed]=useState(false);
 const [conflicts,setConflicts]=useState<Schedule[]|null>(null);
 const [cancelConfirm,setCancelConfirm]=useState(false);
 const cancelGate=useRef<{messages:Message[];resume:(()=>void)|null}|null>(null);
 const voiceSession=useAgendaVoice(text=>void send(text),busy&&!cancelConfirm,(visible,wasActive)=>handleVoiceVisibility(visible,wasActive));
 const {paused,enabled:micEnabled,consent,error:voiceError}=voiceSession;
 const requestRef=useRef<AbortController|null>(null);const bottom=useRef<HTMLDivElement>(null); const aiCalls=useRef(0);
 const conversation=useRef(emptyAgendaConversation());
 const history=useRef(createAgendaChatHistory());
 const generation=useRef(0);
 const writingGeneration=useRef<number|null>(null);
 const cancelling=useRef(false);
 const hiddenReset=useRef(false);
 const [typing,setTyping]=useState("");
 const [directPicker,setDirectPicker]=useState(false);
 // 공개 ID는 내부 목록 ID로 사용하지 않는다. 신규 선택만 저장 시 재검증한다.
 const [networkPreview,setNetworkPreview]=useState<{property:Property;epoch:number;customerId:string}|undefined>(kept?.networkPreview);
 const [needsSelection,setNeedsSelection]=useState(kept?.needsSelection??false);
 const authEpoch=useSyncExternalStore(subscribeAuthChange,getAuthEpoch,()=>0);
 const [registrationIds,setRegistrationIds]=useState<string[]>(kept?.registrationIds??[]);
 const [batch,setBatch]=useState<{schedule:Schedule;ids:string[];userId:string}>();
 const pendingVisit=useRef<{id:string;userId:string;ids:string[]}|null>(kept?.pendingVisit??null);
 const registrationAllowed=VISIT_REGISTRATION_ENABLED&&ownsVisitDraft(peekCurrentUser()?.id??null,existing);
 const [visitProperties,setVisitProperties]=useState<Property[]>(()=>kept?kept.visitProperties:source?.scheduleKind==="visit"?source.properties.map(p=>({...p,visitManualTime:p.visitManualTime??Boolean(p.arriveTime)})):[]);
 const [directVisited,setDirectVisited]=useState(kept?.directVisited??false);
 const [customerPicker,setCustomerPicker]=useState(false);
 const initialVisit=useRef(kept?.initial??{draft,visitProperties});
 const [advanced,setAdvanced]=useState(()=>kept?kept.advanced:Boolean(existing?.notes||(existing?.scheduleKind==="visit"&&existing.location)));
 /** 방문 매물 직접 입력·수정 시트. editId가 있으면 그 방문 매물을 고친다. */
 const [visitForm,setVisitForm]=useState<{editId?:string}|null>(null);
 const dragIndex=useRef<number|null>(null);
 /** 방문 시간을 고치는 매물 칸 */
 const [timeSlot,setTimeSlot]=useState<string|null>(null);
 // 연결된 내·팀 매물은 원본 최신값을 보여 주고 저장한다. 지난 일정은 저장해 둔 값을 그대로 둔다.
 const pastVisit=!restore&&isPastVisit(existing);
 const goneSources=useMissingVisitSources(visitProperties,!pastVisit);
 const visitReads=visitProperties.map(p=>{
  const item=p.listedFromId?properties.find(x=>x.id===p.listedFromId):undefined;
  const original=goneSources.has(p.id)?{status:"missing" as const}:item?{status:"found" as const,item}:undefined;
  return readVisitProperty({slot:p,original,schedule:restore?undefined:existing,viewer:peekCurrentUser()?.id});
 });
 const liveVisits=visitReads.map(r=>r.property);
 /** 안내창을 연 공유 종료·삭제 매물 칸 */
 const [goneSlot,setGoneSlot]=useState<string|null>(null);
 const goneRead=visitReads.find(r=>r.askRemove&&r.property.id===goneSlot);
 const {mode,navigate:setMode,back,finish,point}=useScheduleRegistrationNavigation({
  editing:Boolean(existing),
  startDirect:Boolean(preset),
  resume:resumed?.point,
  onReturn:()=>{if(existing&&onCancel)onCancel();else if(existing||(preset&&window.history.length>1))router.back();else if(!fromHome)router.replace("/schedules");else if(window.history.length>1)router.back();else router.replace("/");},
  onStepBack:()=>{voiceSession.leave();if(mode==="chat"){resetChatState(true);}else{abortAi();}setError("");setConflicts(null);setDirectPicker(false);setVisitForm(null);setCustomerPicker(false);},
 });
 // 되살린 뒤에는 보관값을 비우고 떠나기 전 위치로 내린다.
 useEffect(()=>{
  if(!resumed)return;
  const frame=window.requestAnimationFrame(()=>{clearScheduleDraft();window.scrollTo({top:resumed.data.scrollY,behavior:"instant"});});
  return()=>window.cancelAnimationFrame(frame);
 },[resumed]);
 const openDetail=(kind:"customers"|"properties",id:string)=>{
  const userId=peekCurrentUser()?.id;
  if(!userId||busyRef.current)return;
  rememberScheduleDraft<ScheduleComposerDraft>({key:scheduleDraftKey(existing?.id),userId,epoch:getAuthEpoch(),point:point(),data:{draft,visitProperties,initial:initialVisit.current,advanced,registrationIds,directVisited,networkPreview,needsSelection,pendingVisit:pendingVisit.current,scrollY:window.scrollY,existing,restore}});
  router.push(scheduleDetailHref(kind,id));
 };
 // 브라우저 앞으로가기로 대화 단계가 복원되는 경우에도 세션을 다시 연결한다.
 const previousMode=useRef(mode);
 useEffect(()=>{
   if(previousMode.current===mode)return;
   previousMode.current=mode;
   if(mode==="chat"&&!voiceSession.active){
     cancelling.current=false;resetChatState(true);voiceSession.enter(agendaVoiceMenu(initialMessage));
   }else if(mode!=="chat"&&voiceSession.active)voiceSession.leave();
 // mode transitions alone reset the conversation; ordinary renders must not restart it.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[mode]);
 useEffect(()=>{
  if((mode!=="chat"&&mode!=="direct")||!window.visualViewport)return;
  const viewport=window.visualViewport;
  const update=()=>setKeyboardInset(viewport.scale===1?Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop):0);
  update();viewport.addEventListener("resize",update);viewport.addEventListener("scroll",update);
  return()=>{viewport.removeEventListener("resize",update);viewport.removeEventListener("scroll",update);};
 },[mode]);
 const readPrompt=(text:string,clashes?:Schedule[],spoken?:string)=>spoken??(clashes?.length?text+" "+clashes.map(s=>[s.visitTime,agendaLabel(s,customers.find(c=>c.id===s.customerId)),agendaPlace(s)].filter(Boolean).join(" ")).join(". "):text+(agendaQuestionExample(text)?" 예를 들면, "+agendaQuestionExample(text)+".":""));
 const say=(text:string,clashes?:Schedule[],spoken?:string)=>{if(cancelGate.current){cancelGate.current.resume=()=>say(text,clashes,spoken);return;}setMessages(m=>[...m,{role:"assistant",text,clashes}]);if(!textModeRef.current)voiceSession.speak(readPrompt(text,clashes,spoken));};
 useEffect(()=>()=>requestRef.current?.abort(),[]);
 useEffect(()=>{
   if(mode!=="chat")return;
   const last=messages.at(-1);if(last?.role!=="assistant"){setTyping("");return;}
   if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){setTyping(last.text);return;}
   let n=0;setTyping("");const timer=window.setInterval(()=>{n+=4;setTyping(last.text.slice(0,n));if(n>=last.text.length)window.clearInterval(timer);},22);
   return()=>window.clearInterval(timer);
 },[messages,mode]);
 useEffect(()=>{bottom.current?.scrollIntoView({block:"nearest"});},[messages,typing,busy,textMode,keyboardInset]);
 const patch=(v:Partial<AgendaDraft>)=>{
  if(networkPreview && "customerId" in v && v.customerId!==draft.customerId){
   setNetworkPreview(undefined);setNeedsSelection(true);setError(RESELECT_NETWORK);
   v={...v,location:"",propertyIds:[],jointBrokerage:false,jointBrokerageName:"",jointBrokeragePhone:""};
  }else if("propertyIds" in v||"kind" in v){
   setNetworkPreview(undefined);setNeedsSelection(false);
   if(!v.propertyIds?.length&&networkScheduleKind(draft.kind)&&(networkPreview||privateNetworkSchedule(existing))){
    v={...v,jointBrokerage:false,jointBrokerageName:"",jointBrokeragePhone:""};
   }
  }
  setDraft(d=>({...d,...v}));
 };
 function abortAi(){
  const controller=requestRef.current;if(!controller)return;
  requestRef.current=null;controller.abort();busyRef.current=false;setBusy(false);
 }
 function resetChatState(resetBudget:boolean){
  generation.current++;abortAi();history.current.clear();conversation.current=emptyAgendaConversation();cancelGate.current=null;setCancelConfirm(false);
  busyRef.current=false;setBusy(false);setVisitProperties([]);setRegistrationIds([]);setNetworkPreview(undefined);setNeedsSelection(false);setDraft(emptyAgenda("visit",fixedDate));setMessages([{role:"assistant",text:initialMessage}]);setStage("kind");setMergeConfirmed(false);setConflicts(null);setInput("");setTyping("");setError("");setAdvanced(false);setVisitForm(null);setDirectPicker(false);setDirectVisited(false);textModeRef.current=false;setTextMode(false);
  if(resetBudget)aiCalls.current=0;
 }
 function handleVoiceVisibility(visible:boolean,wasActive:boolean){
  if(!visible&&wasActive&&mode==="chat"){
   hiddenReset.current=true;resetChatState(true);
  }else if(visible&&hiddenReset.current){
   hiddenReset.current=false;if(mode==="chat")voiceSession.enter(agendaVoiceMenu(initialMessage));
  }
 }
 const beginChat=()=>{cancelling.current=false;hiddenReset.current=false;resetChatState(true);setMode("chat");voiceSession.enter(agendaVoiceMenu(initialMessage));};
 function confirmCancelChat(){
  if(cancelling.current||writingGeneration.current===generation.current)return;
  cancelling.current=true;hiddenReset.current=false;voiceSession.leave();resetChatState(true);
  finish(()=>{if(existing&&onCancel)onCancel();else router.replace("/schedules");});
 }
 function requestCancel(){
  if(cancelling.current||writingGeneration.current===generation.current)return;
  if(!cancelGate.current){cancelGate.current={messages,resume:null};setCancelConfirm(true);setInput("");setMessages(m=>[...m,{role:"assistant",text:AGENDA_CANCEL_QUESTION}]);}
  if(!textModeRef.current)voiceSession.speak(AGENDA_CANCEL_QUESTION);
 }
 function declineCancel(){
  const gate=cancelGate.current;if(!gate)return;
  cancelGate.current=null;setCancelConfirm(false);setInput("");setMessages(gate.messages);
  voiceSession.pause();
  if(gate.resume){gate.resume();return;}
  if(busyRef.current){say("계속 작성할게요. 확인 중입니다.");return;}
  const prompt=[...gate.messages].reverse().find(m=>m.role==="assistant");
  const text=prompt?.text??initialMessage;
  if(!textModeRef.current)voiceSession.speak(stage==="kind"?agendaVoiceMenu(text):prompt?.clashes?.length?text+" "+prompt.clashes.map(s=>[s.visitTime,agendaLabel(s,customers.find(c=>c.id===s.customerId)),agendaPlace(s)].filter(Boolean).join(" ")).join(". "):readPrompt(text));
 }
 function resolveCancel(text:string){
  const decision=agendaCancelDecision(text);
  if(decision==="yes"){confirmCancelChat();return;}
  if(decision==="no"){declineCancel();return;}
  setInput("");if(!textModeRef.current)voiceSession.speak(AGENDA_CANCEL_QUESTION);
 }
 function replayPrompt(){
  const prompt=[...messages].reverse().find(m=>m.role==="assistant");
  const text=prompt?.text??initialMessage;
  return stage==="kind"&&!cancelConfirm?agendaVoiceMenu(text):readPrompt(text,prompt?.clashes);
 }
 function switchToText(){
  textModeRef.current=true;setTextMode(true);voiceSession.pause();if(micEnabled)voiceSession.toggleMic();
 }
 function switchToVoice(){
  textModeRef.current=false;setTextMode(false);voiceSession.enter(replayPrompt());
 }
 function waitForCancelDecision(d:AgendaDraft,confirmed:boolean,chat:boolean){
  if(!cancelGate.current)return false;
  cancelGate.current.resume=()=>void performSave(d,confirmed,chat);return true;
 }
 function undoVoice(command:"back"|"restart"){
  if(busyRef.current&&!requestRef.current)return; // 이미 저장 중인 요청은 취소할 수 없다.
  abortAi();setInput("");setError("");voiceSession.pause();
  const snapshot=command==="back"?history.current.pop():undefined;
  if(!snapshot){resetChatState(false);voiceSession.speak(agendaVoiceMenu(initialMessage));return;}
  setDraft(snapshot.draft);conversation.current=snapshot.conversation;setStage(snapshot.stage);setMessages(snapshot.messages);setMergeConfirmed(snapshot.mergeConfirmed);setConflicts(snapshot.conflicts);
  const prompt=[...snapshot.messages].reverse().find(m=>m.role==="assistant");
  const text=prompt?.text??initialMessage;
  if(!textModeRef.current)voiceSession.speak(snapshot.stage==="kind"?agendaVoiceMenu(text):prompt?.clashes?.length?text+" "+prompt.clashes.map(s=>[s.visitTime,agendaLabel(s,customers.find(c=>c.id===s.customerId)),agendaPlace(s)].filter(Boolean).join(" ")).join(". "):readPrompt(text));
 }
 const beginKind=(kind:ScheduleKind, chat=false)=>{if(chat||!directVisited||draft.kind!==kind){setNetworkPreview(undefined);setNeedsSelection(false);setDraft(emptyAgenda(kind,fixedDate));setVisitProperties([]);setRegistrationIds([]);}setStage("details");setMergeConfirmed(false);setConflicts(null);if(chat)say(fixedDate?fixedDateConversationQuestion(emptyAgenda(kind,fixedDate),emptyAgendaConversation(),fixedDate):agendaQuestion(emptyAgenda(kind)));else {setDirectVisited(true);setError("");setAdvanced(false);setMode("direct");}};
 const stopAndDirect=(revealNotes=false)=>{voiceSession.leave();abortAi();history.current.clear();hiddenReset.current=false;const pending=conversation.current;conversation.current=emptyAgendaConversation();if(pending.pending.length)setDraft(d=>agendaPendingNotes(d,pending));setAdvanced(revealNotes||pending.pending.length>0);setDirectVisited(true);setMode("direct");setConflicts(null);};
 const summarize=(d:AgendaDraft)=>{
  const past=d.date<scheduleDate()||(d.date===scheduleDate()&&d.time<new Date(Date.now()+9*3600000).toISOString().slice(11,16));
  return ["사용자님께서 입력한 "+SCHEDULE_LABEL[d.kind]+"입니다.",d.date+" "+d.time,d.title&&"제목: "+d.title,agendaHasCustomer(d.kind)&&"고객: "+agendaCustomerTitle(customers.find(c=>c.id===d.customerId)?.name||d.guestName,d.customerId?customers.find(c=>c.id===d.customerId)?.phone:d.contactPhone),d.location&&"장소: "+d.location,d.kind==="outing"&&d.contactPhone&&(d.contactRole??"")+" 연락처: "+d.contactPhone,d.dealType&&d.kind==="visit"&&"거래: "+agendaDealLine({dealType:d.dealType,terms:agendaCustomerLines({dealType:d.dealType,deposit:d.deposit,monthlyRent:d.monthlyRent,visitPriceKnown:d.deposit!==undefined}).terms}),d.notes&&"메모: "+d.notes,agendaHasJointBrokerage(d.kind)?d.jointBrokerage?agendaJointBrokerageLabel(d):"공동중개 아님":"",past?"이미 지난 일정입니다. 날짜와 시간을 다시 확인해 주세요.":"","등록하시겠습니까?"].filter(Boolean).join("\n");
 };
 const performSave=async(d:AgendaDraft,confirmed=false,chat=false)=>{
   if(busyRef.current)return;
   if(needsSelection || (networkPreview && (networkPreview.epoch!==getAuthEpoch() ||
      networkPreview.customerId!==d.customerId || !networkScheduleKind(d.kind)))){
     setError(RESELECT_NETWORK);return;
   }
   if(chat&&fixedDate&&d.date!==fixedDate)d={...d,date:fixedDate};
   const issue=agendaIssue(d,!existing||restore)||(!chat&&(!existing||restore)?agendaMoveInIssue(d)||agendaOutingIssue(d):null);if(issue){if(chat)say(issue);else setError(issue);return;}
   if(existing&&isForeignTeamItem(existing.createdBy,peekCurrentUser()?.id)&&!confirmForeignTeamEdit("일정"))return;
   const saveGeneration=generation.current;busyRef.current=true;setBusy(true);setError("");
   try{
     const result=await loadSchedulesList();if(generation.current!==saveGeneration||waitForCancelDecision(d,confirmed,chat))return;if(!result.ok)throw Error("일정을 확인하지 못했습니다. 다시 시도해 주세요.");
     const userId=peekCurrentUser()?.id;
     const selection=networkPreview?.property;
     if(selection && (!userId || existing?.workspaceShared))throw Error(RESELECT_NETWORK);
     const appointmentId=selection?.visitExternalId && userId && !existing
       ?await networkAppointmentId(userId,d.kind,d.customerId,selection.visitExternalId,d.date,d.time):undefined;
     const ids=d.kind==="visit"&&registrationAllowed?visitRegistrationIds(registrationIds,visitProperties):[];
     if(ids.length&&!userId)throw Error("로그인이 필요합니다.");
     // 이전 신규 저장의 응답이 끊겼으면 같은 일정의 성공부터 확인한다.
     const pending=pendingVisit.current;
     if(pending&&!existing){
       if(pending.userId!==userId)throw Error("일정을 작성한 계정으로 다시 확인해 주세요.");
       const prior=result.items.find(row=>row.id===pending.id);
       if(prior){
         if(!ownsVisitDraft(userId,prior))throw Error("일정 소유자를 확인해 주세요.");
         voiceSession.leave();history.current.clear();
         finish(()=>setBatch({schedule:prior,ids:pending.ids,userId:pending.userId}));return;
       }
     }
     const clashes=agendaConflicts(result.items,d,existing?.id);
     if(clashes.length&&!confirmed){setConflicts(clashes);if(chat){setStage("conflict");say(`${d.date} ${d.time}에 겹치는 일정이 있어요.\n1번 별도의 일정으로 추가, 2번 시간 변경 중 선택해 주세요.`,clashes);}return;}
     const now=new Date().toISOString();
     const chosen:Property[]=d.kind==="visit"?await Promise.all(liveVisits.map(async p=>{
       if(!p.listedFromId||existing?.properties.some(old=>old.id===p.id))return p;
       const userId=peekCurrentUser()?.id;
       if(!userId)throw Error("로그인이 필요합니다.");
       const fresh=await loadPropertyDetail(p.listedFromId,userId);
       if(!fresh||fresh.contractCompleted)throw Error("선택한 매물을 확인할 수 없습니다. 다시 선택해 주세요.");
       return {...applyListedToProperty(p.id,fresh,p.arriveTime),visitManualTime:p.visitManualTime};
     })):d.propertyIds.flatMap(id=>{const old=existing?.properties.find(p=>p.id===id);if(old)return [old];if(selection?.id===id)return [selection];const found=properties.find(p=>p.id===id);return found?[listedToScheduleProperty(found)]:[];});
     if(chosen.length!==d.propertyIds.length)throw Error("선택한 매물을 확인할 수 없습니다. 다시 선택해 주세요.");
     if(selection&&chosen[0]!==selection)throw Error(RESELECT_NETWORK);
     const external=networkScheduleKind(d.kind)&&chosen.some(p=>p.visitExternalId);
     const contactOnly=existing?.networkBrokerageSource&&!existing.properties.some(p=>p.visitExternalId)&&
       !!d.jointBrokerage&&!d.propertyIds.length;
     if(external&&chosen.length===1&&chosen[0].address!==d.location.trim()&&(selection||d.location!==existing?.location)){
       chosen[0]={...chosen[0],address:d.location.trim()};
     }
     const sameProperties=!!existing&&chosen.length===existing.properties.length&&chosen.every((p,i)=>p.id===existing.properties[i].id);
     const preserveSlots=existing&&d.kind==="visit"&&initialVisit.current.visitProperties===visitProperties&&existing.visitTime===d.time;
     const picked=d.kind==="visit"?(preserveSlots?existing.properties:assignVisitSlotTimes(chosen,d.time)):sameProperties&&existing?.visitTime===d.time?chosen:applyVisitTimeToArriveTimes(chosen,d.time);
     const routeSummary=d.kind==="visit"
       ?savedVisitRoute(existing,picked)??buildRouteSummary(picked).filter(r=>visitCanNavigate(picked[r.fromIndex])&&visitCanNavigate(picked[r.toIndex]))
       :sameProperties&&existing?.visitTime===d.time?existing.routeSummary:buildRouteSummary(picked);
     // 장소·메모만 편집할 때 자동 시간과 연락처 기본값으로 옛 매물 사본을 다시 쓰지 않는다.
     const original=initialVisit.current;
     const memoOnly=existing&&d.kind==="visit"&&!restore&&original.visitProperties===visitProperties&&
       d.time===original.draft.time&&d.date===original.draft.date&&d.customerId===original.draft.customerId&&
       d.guestName===original.draft.guestName&&d.contactPhone===original.draft.contactPhone&&
       d.dealType===original.draft.dealType&&d.deposit===original.draft.deposit&&d.monthlyRent===original.draft.monthlyRent;
     const memoFields=d.kind==="visit"?visitMemoFields(existing,d.notes):{location:d.location.trim()||undefined,notes:d.notes||undefined};
     const s:Schedule=memoOnly&&existing
       ?{...existing,...memoFields,updatedAt:now}
       :{...existing,networkBrokerageSource:external||contactOnly||undefined,id:existing?.id??appointmentId??pending?.id??createId("sch"),scheduleKind:d.kind,title:d.kind==="other"?d.title:existing?.title,jointBrokerage:agendaHasJointBrokerage(d.kind)?Boolean(d.jointBrokerage):existing?.jointBrokerage,jointBrokerageName:agendaHasJointBrokerage(d.kind)&&d.jointBrokerage?cleanJointBrokerageName(d.jointBrokerageName)||undefined:undefined,jointBrokeragePhone:agendaJointPhoneToSave(d),contractDealType:ownDeal(d)?d.dealType:undefined,contractDeposit:ownDeal(d)&&d.dealType?d.deposit:undefined,contractMonthlyRent:ownDeal(d)&&d.dealType==="월세"?d.monthlyRent:undefined,customerDealType:d.kind==="moveIn"&&!d.customerId?d.customerDealType:undefined,customerDeposit:d.kind==="moveIn"&&!d.customerId&&d.customerDealType?d.customerDeposit:undefined,customerMonthlyRent:d.kind==="moveIn"&&!d.customerId&&d.customerDealType==="월세"?d.customerMonthlyRent:undefined,contactPhone:agendaContactToSave(d),contactRole:agendaContactRoleToSave(d),visitDate:d.date,visitTime:d.time,customerId:d.customerId||undefined,guestName:d.customerId?undefined:d.guestName.trim()||undefined,...memoFields,properties:picked,routeSummary,workspaceShared:existing?.workspaceShared??false,visitCompleted:restore?false:existing?.visitCompleted??false,createdAt:existing?.createdAt??now,updatedAt:now};
     if(generation.current!==saveGeneration||waitForCancelDecision(d,confirmed,chat))return;
     writingGeneration.current=saveGeneration;
     if(ids.length&&userId&&!existing)pendingVisit.current={id:s.id,userId,ids};
     const protectCopy=external||privateNetworkSchedule(existing);
     if(protectCopy&&!userId)throw Error("로그인이 필요합니다.");
     const saved=await upsertSchedule(s, protectCopy&&userId
       ?{userId,editing:!!existing,expectedUpdatedAt:existing?.updatedAt,networkEpoch:networkPreview?.epoch}
       :(ids.length||pending)&&userId?{userId,editing:!!existing}:undefined,existing);
     if(generation.current!==saveGeneration)return;
     const item=saved.find(x=>x.id===s.id)??s;
     voiceSession.leave();history.current.clear();
     finish(()=>{
       if(ids.length&&userId)setBatch({schedule:item,ids,userId});
       else if(onSaved)onSaved(item);
       else{
         if(d.kind==="outing"&&!existing&&!restore&&d.propertyIds.length===0&&!isOwnPropertyAddress(d.location,properties))
           saveOutingRegisterOffer({address:d.location.trim(),phone:agendaContactToSave(d)??"",role:agendaContactRoleToSave(d)});
         returnToSavedDate(item);
       }
     });
   }catch(e){if(generation.current!==saveGeneration)return;const text=e instanceof Error?e.message:"일정 저장 실패";setError(text);if(chat)say(text);}
   finally{if(writingGeneration.current===saveGeneration)writingGeneration.current=null;if(generation.current===saveGeneration){busyRef.current=false;setBusy(false);}}
 };
 const changeConflict=(chat=false)=>{setConflicts(null);setMergeConfirmed(false);patch({time:""});if(chat){setStage("details");say("변경할 시간을 말씀해 주세요.");}};
 const ask=(d:AgendaDraft)=>fixedDate?fixedDateConversationQuestion(d,conversation.current,fixedDate):conversationQuestion(d,conversation.current);
 const send=async(value:string)=>{
   const text=value.trim();if(!text||mode!=="chat"||cancelling.current)return;
   const command=agendaVoiceCommand(text);if(command==="pauseSpeech"){voiceSession.pauseReading();return;}if(command==="resumeSpeech"){voiceSession.resumeReading();return;}
   if(cancelGate.current){resolveCancel(text);return;}
   if(command==="cancel"){requestCancel();return;}if(command==="direct"){switchToText();return;}if(command){undoVoice(command);return;}
   if(busyRef.current)return;
   history.current.push({draft,conversation:conversation.current,stage,messages,mergeConfirmed,conflicts});
   voiceSession.pause();setInput("");setMessages(m=>[...m,{role:"user",text}]);
   let base=draft,answer=text;
   if(stage==="kind"){
     const choice=resolveAgendaKind(text);
     if(!choice){say("1번부터 6번 중 선택해 주세요.",undefined,agendaVoiceMenu("다시 안내할게요."));return;}
     base=emptyAgenda(choice.kind,fixedDate);conversation.current=emptyAgendaConversation();setDraft(base);setStage("details");setMergeConfirmed(false);
     if(!choice.remainder){say(ask(base));return;}
     answer=choice.remainder;
   }
   if(stage==="conflict"){
     if(/^(?:2\s*번?|이\s*번|시간 변경|변경)(?:\s*선택)?[.!]?$/.test(text)){changeConflict(true);return;}
     if(yes(text)||/^(?:1\s*번?|일\s*번)(?:\s*선택)?[.!]?$/.test(text)||/^(?:응|네|예)?\s*(?:합쳐|합치기|추가)/.test(text)){setMergeConfirmed(true);setStage("confirm");say("별도의 일정으로 추가할까요?");return;}
     say("1번 별도의 일정으로 추가 또는 2번 시간 변경을 선택해 주세요.");return;
   }
   if(stage==="confirm"&&yes(text)){await performSave(draft,mergeConfirmed,true);return;}
   if(stage==="confirm"&&/^(아니|아니요|아니오|아니에요|아니야|수정|틀렸어)[.!]?$/.test(text)){setStage("details");setMergeConfirmed(false);say("어떤 내용을 수정할까요?");return;}
   setMergeConfirmed(false);
   const collected=fixedDate?collectFixedDateAnswer(base,conversation.current,answer,fixedDate):collectAgendaAnswer(base,conversation.current,answer);
   let next=collected.draft;
   if(next.kind==="visit"&&next.location)next={...next,notes:visitNotes(next),location:""};
   conversation.current=collected.session;
   // 대화로 받은 방문 매물은 방문 매물 칸(1번 매물 카드부터)으로 넣는다.
   if(next.kind==="visit"&&collected.session.visitStep==="done"&&collected.session.visitProps.length){
     const slots=visitConvToProperties(collected.session.visitProps);
     setVisitProperties(slots);next={...next,propertyIds:slots.map(p=>p.id)};
   }
   setDraft(next);
   const question=ask(next);
   if(question){setStage("details");say(question);return;}
   // 기타 일정의 제목/내용만 선택적으로 한 번 정리. 실패하더라도 원문으로 확인/등록.
   const rawText=[next.title,next.notes].filter(Boolean).join("\n");
   const aiInput=scheduleAiInput(next.kind,next.title,next.notes);
   if(aiInput&&next.notes.trim()&&aiCalls.current===0&&redactScheduleAiText(rawText)===rawText){
     busyRef.current=true;setBusy(true);aiCalls.current++;
     const controller=new AbortController();requestRef.current=controller;
     try{
       const token=await getAccessToken();
       if(controller.signal.aborted)return;
       if(!token)throw Error("AI 연결 불가");
       const res=await fetch("/api/schedule-ai",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({...aiInput,kind:"other"}),signal:controller.signal});
       if(controller.signal.aborted)return;
       if(!res.ok)throw Error("AI 정리 불가");
       const body=await res.json();if(controller.signal.aborted)return;
       const {title,notes}=body.patch??{};
       if(body.ok&&typeof title==="string"&&title.trim()&&typeof notes==="string"&&title.length+notes.length<=SCHEDULE_AI_INPUT_MAX)next={...next,title,notes};
       else throw Error("AI 응답 오류");
     }catch{if(controller.signal.aborted)return;setError("AI 정리 없이 원문으로 등록할 수 있습니다.");}
     finally{if(requestRef.current===controller){requestRef.current=null;busyRef.current=false;setBusy(false);}}
   }
   setDraft(next);
   const issue=agendaIssue(next),remainingQuestion=ask(next);
   if(issue||remainingQuestion){setStage("details");say(remainingQuestion||agendaQuestion(next));return;}
   setStage("confirm");say(summarize(next)+visitConvSummary(conversation.current.visitProps));
 };
 /** 날짜별 추가는 시간이 확정되기 전까지 후속 입력·저장을 잠근다. */
 const timeLocked=Boolean(fixedDate)&&!validTime(draft.time);
 const showCustomer=agendaHasCustomer(draft.kind);
 const showAddress=agendaHasAddress(draft.kind);
 const selectedCustomer=customers.find(c=>c.id===draft.customerId);
 const customerValue=selectedCustomer?.name??draft.guestName;
 const propertyOptions=[...(existing?.properties??[]),...properties.filter(p=>!(existing?.properties??[]).some(old=>old.id===p.id||old.listedFromId===p.id))];
 const propertyAddress=(p:Property)=>propertyAddressView(p as PropertyWithUnit).display;
 const selectedProperties=propertyOptions.filter(p=>draft.propertyIds.includes(p.id));
 const addressValue=draft.location||selectedProperties.map(propertyAddress).join(" · ");
 /** 수정 모드: 제목 "일정 수정", 저장 버튼 "수정 완료". 지난 일정 되살리기(restore)는 새 등록과 같다. */
 const editingExisting=Boolean(existing)&&!restore;
 const card="space-y-2 rounded-2xl border border-slate-100 bg-white p-3";
 const cardTitle="text-[12px] font-semibold text-slate-500";
 const cardInput="min-h-11 min-w-0 flex-1 rounded-xl bg-slate-100 px-3 text-[14px] font-semibold outline-none placeholder:font-normal placeholder:text-slate-400";
 const loadBtn="inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-[#3182F6]/40 bg-white px-3 text-[13px] font-bold text-[#1D62C9] disabled:opacity-40";
 const contactLabel=agendaContactLabel(draft.kind);
 // 등록 고객은 고객 레코드의 전화번호를 그때그때 표시만 한다(일정에 복사 저장하지 않음). 카드에 표시한다.
 const linkedCustomerPhone=showCustomer&&draft.customerId?(selectedCustomer?.phone??"").trim():"";
 const contactField=showCustomer&&draft.customerId
  ?null
  :<label className="flex min-h-11 items-center gap-2 rounded-xl bg-slate-100 px-3"><span className="w-[4.5rem] shrink-0 text-[12px] text-slate-500">{contactLabel}</span><input type="tel" inputMode="tel" autoComplete="off" maxLength={20} aria-label={`${contactLabel} (선택)`} className="min-w-0 flex-1 bg-transparent text-right text-[14px] font-semibold outline-none placeholder:font-normal placeholder:text-slate-400" placeholder="010-0000-0000" value={draft.contactPhone??""} onChange={e=>patch({contactPhone:cleanAgendaPhone(e.target.value)})}/></label>;
 const customerTitle=agendaCustomerTitle(selectedCustomer?.name,linkedCustomerPhone);
 const [customerCall,setCustomerCall]=useState(false);
 const customerFacts=selectedCustomer?[selectedCustomer.usableArea&&selectedCustomer.usableArea>0?`${selectedCustomer.usableArea}평`:"",...visitCardFacts(selectedCustomer)].filter(Boolean).join(" · "):"";
 const openVisitSheet=(next:()=>void)=>{if(!existing&&!validTime(draft.time)){setError("시간을 먼저 선택해 주세요.");return;}setError("");next();};
 const orderedVisits=assignVisitSlotTimes(liveVisits,draft.time);
 const timeTarget=orderedVisits.find(p=>p.id===timeSlot);
 const setSlotTime=(manual:boolean,time:string)=>{setVisitProperties(items=>items.map(p=>p.id===timeSlot?{...p,visitManualTime:manual,arriveTime:time}:p));setTimeSlot(null);};
 const reorder=(from:number,to:number)=>{const next=moveVisitSlot(visitProperties,from,to);if(next!==visitProperties){setVisitProperties(next);patch({propertyIds:next.map(p=>p.id)});}};
 const confirmVisits=(items:Property[],choice?:VisitRegistrationChoice)=>{
  setRegistrationIds(prev=>registrationAllowed?visitRegistrationIds(prev,items,choice):[]);
  setVisitProperties(items);patch({propertyIds:items.map(p=>p.id)});setDirectPicker(false);setVisitForm(null);};
 const addressLabelText=draft.kind==="outing"?"임장 주소":"매물 주소";
 const ownDeal=(d:{kind:ScheduleKind;customerId:string})=>agendaHasDeal(d.kind)||(d.kind==="visit"&&!d.customerId);
 const dealFor=(who:"own"|"customer")=>who==="customer"
  ?{type:draft.customerDealType,deposit:draft.customerDeposit,rent:draft.customerMonthlyRent,kt:"customerDealType",kd:"customerDeposit",kr:"customerMonthlyRent"} as const
  :{type:draft.dealType,deposit:draft.deposit,rent:draft.monthlyRent,kt:"dealType",kd:"deposit",kr:"monthlyRent"} as const;
 const dealButtons=(big:boolean,who:"own"|"customer"="own")=>{const f=dealFor(who);return <div role="group" aria-label={who==="customer"?"고객이 원하는 거래 종류":"거래 종류"} className={`mt-1 grid grid-cols-3 ${big?"gap-2":"gap-1.5"}`}>
       {(["매매","전세","월세"] as const).map(v=><button key={v} type="button" aria-pressed={f.type===v} className={`${big?"min-h-11 text-[15px]":"min-h-[36px] text-[13px]"} rounded-lg border font-semibold ${f.type===v?"border-[#3182F6] bg-sky-50 text-[#1D62C9]":"border-slate-200 bg-white text-slate-600"}`} onClick={()=>patch(f.type===v?{[f.kt]:undefined,[f.kd]:undefined,[f.kr]:undefined}:{[f.kt]:v,...(v==="월세"?{}:{[f.kr]:undefined}),...(f.type==="매매"||v==="매매"?{[f.kd]:undefined,[f.kr]:undefined}:{})})}>{v}</button>)}
      </div>;};
 const dealAmountRows=(big:boolean,who:"own"|"customer"="own")=>{const f=dealFor(who);return <div className={big?"[&_label]:min-h-11 [&_input]:min-h-11":""}><label className="mt-1 flex min-h-9 items-center gap-2 rounded-xl bg-slate-100 px-3"><span className="w-14 shrink-0 text-[12px] text-slate-500">{f.type==="매매"?"매매가":"보증금"}</span><input aria-label={`${who==="customer"?"고객 희망 ":""}${f.type==="매매"?"매매가":"보증금"} (만원)`} type="number" inputMode="numeric" min={0} placeholder="0" className="min-h-9 min-w-0 flex-1 bg-transparent text-[13px] font-semibold outline-none placeholder:font-normal placeholder:text-slate-400" value={f.deposit??""} onChange={e=>patch({[f.kd]:e.target.value===""?undefined:Math.max(0,Number(e.target.value)||0)})}/><span className="shrink-0 text-[12px] text-slate-500">만원</span></label>
      {f.type==="월세"?<label className="mt-1.5 flex min-h-9 items-center gap-2 rounded-xl bg-slate-100 px-3"><span className="w-14 shrink-0 text-[12px] text-slate-500">월세</span><input aria-label={`${who==="customer"?"고객 희망 ":""}월세 (만원)`} type="number" inputMode="numeric" min={0} placeholder="0" className="min-h-9 min-w-0 flex-1 bg-transparent text-[13px] font-semibold outline-none placeholder:font-normal placeholder:text-slate-400" value={f.rent??""} onChange={e=>patch({[f.kr]:e.target.value===""?undefined:Math.max(0,Number(e.target.value)||0)})}/><span className="shrink-0 text-[12px] text-slate-500">만원</span></label>:null}</div>;};
 const picked=networkPreview?.epoch===authEpoch?networkPreview.property:selectedProperties[0];
 const selectNetworkProperty=(property:Property)=>{
  if(existing?.workspaceShared||!draft.customerId||!networkScheduleKind(draft.kind))return;
  const previous=picked?.visitExternalId===property.visitExternalId?picked:undefined;
  const auto=agendaBrokeragePatch(draft.kind,property);
  if(previous){
   const old=agendaBrokeragePatch(draft.kind,previous);
   if(!draft.jointBrokerage)Object.assign(auto,{jointBrokerage:false,jointBrokerageName:"",jointBrokeragePhone:""});
   else{
    if(draft.jointBrokerageName!==old.jointBrokerageName)auto.jointBrokerageName=draft.jointBrokerageName;
    if(draft.jointBrokeragePhone!==old.jointBrokeragePhone)auto.jointBrokeragePhone=draft.jointBrokeragePhone;
   }
  }
  setDraft(d=>({...d,...auto,location:previous?d.location:"",propertyIds:[property.id]}));
  setNetworkPreview({property,epoch:authEpoch,customerId:draft.customerId});
  setNeedsSelection(false);setError("");setDirectPicker(false);
 };
 const selectProperty=(p:Property)=>{
  const joint=agendaBrokeragePatch(draft.kind,p);
  // 직접 작성한 중개 정보는 내매물을 고른 것만으로 지우지 않는다.
  const replaceBroker=joint.jointBrokerage||(picked&&visitBadge(picked)==="공동중개");
  patch({location:propertyAddress(p),propertyIds:[p.id],
   ...(replaceBroker?joint:{}),
   ...(draft.kind==="outing"&&!draft.contactPhone?{contactPhone:cleanAgendaPhone(visitContact(p)),contactRole:(AGENDA_CONTACT_ROLES as readonly string[]).includes(visitContacts(p)[0]?.label??"")?visitContacts(p)[0]!.label as AgendaContactRole:undefined}:{}),
   ...(agendaHasDeal(draft.kind)&&p.dealType?{dealType:p.dealType,deposit:p.visitPriceKnown===false?undefined:p.deposit,monthlyRent:p.monthlyRent}:{}),
  });
  setDirectPicker(false);
 };
 const visitCustomerCard=draft.kind==="visit";
 const customerCard=showCustomer?<section className={card+(visitCustomerCard?" border-l-4 !border-l-[#3182F6]":"")}>
  <AgendaCardTitle deal={(selectedCustomer?selectedCustomer.dealType?.trim():draft.kind==="visit"?draft.dealType:undefined)||undefined}>{!selectedCustomer?<p className="text-[11px]">직접 입력</p>:visitCustomerCard?<button type="button" aria-label="고객 연결 해제" className="-my-1 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-[18px] text-slate-500" onClick={()=>patch({customerId:"",guestName:""})}>✕</button>:<button type="button" className="min-h-8 text-[12px] font-semibold underline" onClick={()=>patch({customerId:"",guestName:""})}>직접 입력으로 바꾸기</button>}</AgendaCardTitle>
  {selectedCustomer?<div data-agenda-customer-card onClick={e=>{if(!(e.target as HTMLElement).closest("button,a"))openDetail("customers",selectedCustomer.id);}} className="min-w-0 cursor-pointer space-y-0.5 break-keep text-[12px] leading-snug text-slate-600 [overflow-wrap:anywhere]">
   <div className="flex items-center justify-between gap-2">
    <button type="button" aria-label="고객 상세 보기" onClick={()=>openDetail("customers",selectedCustomer.id)} className={`min-h-11 min-w-0 text-left text-[17px] font-bold ${selectedCustomer.name?.trim()||linkedCustomerPhone?"text-slate-900":"text-slate-400"}`}>
     <AgendaCustomerName name={customerTitle} linked/>
    </button>
    {visitCustomerCard?null:<button type="button" aria-label="고객 변경" className="min-h-11 shrink-0 px-1 text-[13px] font-bold text-[#1D62C9]" onClick={()=>setCustomerPicker(true)}>변경</button>}
   </div>
   <div className="flex items-center justify-between gap-2">
    {customerFacts?<p data-agenda-facts className="min-w-0 text-[15px] font-semibold text-[#243B56]">{customerFacts}</p>:<span/>}
    {linkedCustomerPhone?<AgendaPhoneButton label="고객 전화" onClick={()=>setCustomerCall(true)}/>:null}
   </div>
   {selectedCustomer&&agendaCustomerCondition(selectedCustomer)?<p data-agenda-amount className="-mt-1 text-right text-[16px] font-extrabold leading-snug text-[#175AAA]">{stripDealLabel(agendaCustomerCondition(selectedCustomer))}</p>:null}
  </div>:<>
   <div className="flex items-center gap-2"><input id="agenda-customer" aria-label="고객명" className={cardInput} placeholder="고객명 직접 입력" value={customerValue} onChange={e=>patch({customerId:"",guestName:e.target.value})}/><button type="button" aria-label="고객 불러오기" className={loadBtn} onClick={()=>setCustomerPicker(true)}>불러오기</button></div>
   {contactField}
   {draft.kind==="visit"?<div data-agenda-visit-deal className="mt-3 border-t border-dashed border-slate-200 pt-3">
    <p className={cardTitle}>거래 종류 <span className="text-[12px] font-normal text-slate-400">(선택)</span></p>
    {dealButtons(true)}
    {draft.dealType?<div className="mt-2">{dealAmountRows(true)}</div>:null}
   </div>:null}
   {draft.kind==="moveIn"?<div data-agenda-movein-customer-deal className="mt-3 border-t border-dashed border-slate-200 pt-3">
    <p className={cardTitle}>고객이 원하는 거래 종류 <span className="text-[12px] font-bold text-red-600">필수</span></p>
    {dealButtons(true,"customer")}
    {draft.customerDealType?<div className="mt-2">{dealAmountRows(true,"customer")}</div>:null}
   </div>:null}
  </>}
 </section>:null;
 const renderConflicts=(rows:Schedule[])=>rows.map(s=><div key={s.id} className="flex items-center gap-1 text-[12px] leading-[15px]"><ScheduleDot schedule={s}/><span className="min-w-0 break-words">{s.visitTime} {agendaLabel(s,customers.find(c=>c.id===s.customerId))}{agendaPlace(s)?" · "+agendaPlace(s):""}</span></div>);
 const choices=(chat=false)=><div className="rounded-xl border border-slate-100 bg-white px-1">{SCHEDULE_KINDS.map((k,i)=><button key={k} type="button" className="flex w-full min-h-[43px] items-center gap-2 rounded-lg px-2 text-left text-[14px] font-semibold active:bg-sky-50" onClick={()=>chat?void send(`${i+1}번`):beginKind(k)}><span className="w-5 shrink-0 text-[12px] font-normal text-slate-500">{i+1}.</span><ScheduleIcon kind={k}/><span className="flex-1">{SCHEDULE_LABEL[k]}</span>{!chat?<ScheduleIcon kind="chevron" className="h-4 w-4 text-slate-400"/>:null}</button>)}</div>;
 if(batch)return <VisitListingBatch {...batch} onClose={()=>{if(onSaved)onSaved(batch.schedule);else returnToSavedDate(batch.schedule);}}/>;
 const customerKindMemo=showCustomer;
 const memoBlock=draft.kind==="other"?<section className={card}><label className="block"><span className={cardTitle}>일정 내용</span><textarea aria-label="일정 내용" className="mt-1 min-h-[96px] w-full rounded-xl bg-slate-100 px-3 py-2.5 text-[14px] outline-none placeholder:text-slate-400" rows={3} placeholder="일정 내용을 입력하세요" value={draft.notes} onChange={e=>patch({notes:e.target.value})}/></label></section>:<>
     {draft.kind==="visit"?<VisitMemo value={draft.notes} onChange={notes=>patch({notes})} initiallyOpen={advanced}/>: (advanced||Boolean(draft.notes))?<section className={card}>
   <label className="block"><span className={cardTitle}>일정 메모</span><textarea aria-label="일정 메모 (선택)" className="mt-1 min-h-[72px] w-full rounded-xl bg-slate-100 px-3 py-2.5 text-[14px] outline-none placeholder:text-slate-400" rows={2} value={draft.notes} onChange={e=>patch({notes:e.target.value})}/></label>
  </section>:<button type="button" className="flex min-h-11 items-center gap-2 px-1 text-[14px] font-semibold text-slate-600" onClick={()=>setAdvanced(true)}><span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100">+</span>일정 메모 추가</button>}
 </>;
 return <main data-schedule-entry={mode==="direct" || undefined} className="space-y-2">
   <PageHeader title={mode==="direct"?(editingExisting?"일정 수정":SCHEDULE_LABEL[draft.kind]):mode==="chat"?"일정등록":"일정 만들기"} subtitle={mode==="direct"&&editingExisting?SCHEDULE_LABEL[draft.kind]:undefined} onBack={cancelConfirm?declineCancel:back}/>
   {mode==="method"?<div className="flex min-h-[calc(100dvh-180px)] items-center justify-center"><div className="grid w-full max-w-[340px] grid-cols-2 gap-3 px-2">{([{kind:"pen",label:"직접 입력",action:()=>setMode("kind")},{kind:"mic",label:"대화로 입력",action:beginChat}] as const).map(x=><button key={x.kind} type="button" className="flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl border border-sky-100 bg-white text-[17px] font-semibold shadow-sm" onClick={x.action}><ScheduleIcon kind={x.kind} className="h-10 w-10 text-[#3182F6]"/>{x.label}</button>)}</div></div>:null}
   {mode==="kind"?choices():null}
   {mode==="direct"?<form className="space-y-2 pb-24" onSubmit={e=>{e.preventDefault();if(timeLocked)return;void performSave(draft);}}>
     <ScheduleDateTimePicker card label={draft.kind==="visit"?"방문일시":draft.kind==="moveIn"?"입주일시":"일정일시"} date={draft.date} time={draft.time} fixedDate={fixedDate} onChange={patch}/>
     <fieldset disabled={timeLocked||(busy&&!!networkPreview)} data-time-locked={timeLocked?"true":undefined} className="m-0 min-w-0 space-y-2 border-0 p-0">
     {customerCard}
     {customerKindMemo?memoBlock:null}
     {agendaHasJointBrokerage(draft.kind)?<section className={card}>
      <label className="flex min-h-9 items-center justify-between gap-2"><span className="text-[13px] font-bold">공동중개 <span className="text-[12px] font-normal text-slate-400">(선택)</span></span><input type="checkbox" role="switch" aria-label="공동중개 (선택)" className="relative h-6 w-[42px] shrink-0 appearance-none rounded-full bg-slate-300 after:absolute after:left-[3px] after:top-[3px] after:h-[18px] after:w-[18px] after:rounded-full after:bg-white checked:bg-[#3182F6] checked:after:translate-x-[18px]" checked={!!draft.jointBrokerage} onChange={e=>patch({jointBrokerage:e.target.checked,...(!e.target.checked?{jointBrokerageName:undefined,jointBrokeragePhone:""}:{})})}/></label>
      {draft.jointBrokerage?<>
       <label className="flex min-h-9 items-center gap-2 rounded-xl bg-slate-100 px-3"><span className="w-11 shrink-0 text-[12px] text-slate-500">상호</span><input aria-label="부동산 상호 (선택)" className="min-h-9 min-w-0 flex-1 bg-transparent text-[13px] font-semibold outline-none placeholder:font-normal placeholder:text-slate-400" maxLength={100} placeholder="상호 입력" value={draft.jointBrokerageName??""} onChange={e=>patch({jointBrokerageName:e.target.value})}/></label>
       <label className="flex min-h-9 items-center gap-2 rounded-xl bg-slate-100 px-3"><span className="w-11 shrink-0 text-[12px] text-slate-500">연락처</span><input type="tel" inputMode="tel" autoComplete="off" maxLength={20} aria-label="공동중개 연락처 (선택)" className="min-h-9 min-w-0 flex-1 bg-transparent text-[13px] font-semibold outline-none placeholder:font-normal placeholder:text-slate-400" placeholder="02-123-4567" value={draft.jointBrokeragePhone??""} onChange={e=>patch({jointBrokeragePhone:cleanAgendaPhone(e.target.value)})}/></label>
       {picked&&visitBadge(picked)==="공동중개"?<p className="text-[11px] text-slate-500">공동중개 매물을 불러오면 자동 입력(수정 가능)</p>:null}
      </>:null}
     </section>:null}
     {agendaHasDeal(draft.kind)&&draft.kind!=="moveIn"?<section className={card} data-agenda-deal-type>
      <p className={cardTitle}>거래 종류 <span className="text-[12px] font-normal text-slate-400">(선택)</span></p>
      {dealButtons(false)}
     </section>:null}
     {agendaHasDeal(draft.kind)&&draft.kind!=="moveIn"&&draft.dealType?<section className={card} data-agenda-deal-amount>
      <p className={cardTitle}>금액 <span className="text-[12px] font-normal text-slate-400">(선택)</span></p>
      {dealAmountRows(false)}
     </section>:null}
     {showAddress?<section className={card}>
      {picked?<AgendaCardTitle number={1} deal={picked.dealType?.trim()||undefined}><button type="button" aria-label="매물 직접 입력으로 바꾸기" className="min-h-8 text-[12px] font-semibold underline" onClick={()=>patch({location:"",propertyIds:[]})}>직접 입력으로 바꾸기</button></AgendaCardTitle>
      :<label className={cardTitle} htmlFor="agenda-location">{addressLabelText}</label>}
      {picked?<div data-agenda-property-card className="flex min-w-0 items-center gap-2"><div className="min-w-0 flex-1"><AgendaPropertySummary large amountBelow hideConditions property={picked} selectedId={properties.some(source=>source===picked)?picked.id:undefined}/>{agendaHasDeal(draft.kind)&&!picked.visitExternalId?null:<AgendaPropertyAmount visit property={picked}/>}</div><button type="button" aria-label="다른 매물 불러오기" className="min-h-11 shrink-0 text-[12px] font-bold text-[#1D62C9]" onClick={()=>setDirectPicker(true)}>다른 매물</button></div>
      :<div className="flex items-center gap-2"><input id="agenda-location" className={cardInput} placeholder="주소 직접 입력" value={addressValue} onChange={e=>patch({location:e.target.value,propertyIds:[]})}/><button type="button" aria-label="매물 불러오기" className={loadBtn} onClick={()=>setDirectPicker(true)}>불러오기</button></div>}
      {picked?.visitExternalId&&networkScheduleKind(draft.kind)&&SCHEDULE_NETWORK_PICKER_ENABLED?
       <input id="agenda-location" className={cardInput} aria-label="정확한 주소 (선택)" placeholder="정확한 주소 (선택)" value={draft.location} onChange={e=>patch({location:e.target.value})}/>:null}
      {SCHEDULE_NETWORK_PICKER_ENABLED&&existing?.workspaceShared&&networkScheduleKind(draft.kind)&&selectedCustomer?
       <p className="text-[12px] text-slate-500">{NETWORK_UNSHARE_FIRST}</p>:null}
      {draft.kind==="moveIn"?<div data-agenda-movein-property-deal className="mt-3 border-t border-dashed border-slate-200 pt-3">
       <p className={cardTitle}>매물 거래 종류 <span className="text-[12px] font-normal text-slate-400">(선택)</span></p>
       {dealButtons(false)}
       {draft.dealType?<div className="mt-2">{dealAmountRows(false)}</div>:null}
      </div>:null}
     </section>:null}
     {draft.kind==="outing"?<section className={card} data-agenda-outing-contact><p className={cardTitle}>전화번호 <span className="text-[12px] font-normal text-slate-400">(선택)</span></p>
      <div role="group" aria-label="누구의 번호인가요?" className="mt-1 grid grid-cols-3 gap-1.5">{AGENDA_CONTACT_ROLES.map(v=><button key={v} type="button" aria-pressed={draft.contactRole===v} className={`min-h-11 rounded-lg border text-[14px] font-semibold ${draft.contactRole===v?"border-[#3182F6] bg-sky-50 text-[#1D62C9]":"border-slate-200 bg-white text-slate-600"}`} onClick={()=>patch({contactRole:draft.contactRole===v?undefined:v})}>{v}</button>)}</div>
      {draft.contactRole||draft.contactPhone?<div className="mt-2">{contactField}</div>:null}
     </section>:null}
     {draft.kind==="visit"?<section className={card}>
      {!orderedVisits.length?<div className="flex items-baseline justify-between gap-2"><p className={cardTitle}>방문 매물</p><p className="text-[12px] text-slate-400">최대 {MAX_SCHEDULE_PROPERTIES}곳</p></div>:null}
      {orderedVisits.map((p,i)=>{
       const listedId=p.listedFromId;
       const gone=goneSources.has(p.id)&&!pastVisit;
       const open=gone?()=>setGoneSlot(p.id):listedId?()=>openDetail("properties",listedId):()=>openVisitSheet(()=>setVisitForm({editId:p.id}));
       const body=<span className="min-w-0 flex-1 break-keep [overflow-wrap:anywhere]">
        <AgendaPropertySummary large amountBelow hideConditions property={p} scheduleId={existing?.id} scheduleOwner={existing?.ownerUserId||existing?.createdBy}/>
        <AgendaPropertyAmount visit property={p} scheduleId={existing?.id} scheduleOwner={existing?.ownerUserId||existing?.createdBy}/>
        <span className="mt-0.5 block text-[12px] leading-snug text-slate-500">
         {visitContacts(p).map(({label,phone},index)=><span key={label}>{index?" · ":null}<span className="inline-block max-w-full">{label} {formatPhone(phone)}</span></span>)}
         {visitBadge(p)==="공동중개"&&!visitContact(p)?p.partnerAgency?.name:null}
        </span>
        {p.visitExternalId&&!p.address?<span className="block text-[12px] text-orange-600">주소 미정</span>:null}
        {gone?<span className="mt-1 block text-[12px] font-bold text-slate-600">공유 종료·삭제 · 눌러서 확인</span>:null}
       </span>;
       return <div key={p.id} data-visit-slot={i} data-visit-gone={gone||undefined} className={`relative mt-4 min-w-0 rounded-xl border border-l-4 border-slate-200 !border-l-emerald-500 px-2 pb-2 pt-4 first:mt-3 ${gone?"bg-slate-100 grayscale":"bg-white"}`}>
        <button type="button" aria-label={`${i+1}번 방문 시간 ${p.arriveTime?arriveTimeLabel(p.arriveTime):"미정"} 바꾸기`} className="absolute -top-[22px] left-2 flex min-h-11 items-center" onClick={()=>setTimeSlot(p.id)}>
         <span data-visit-time className="flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-3 py-1 text-[13px] font-bold"><span aria-hidden>🕑</span>{p.arriveTime?arriveTimeLabel(p.arriveTime):"미정"}</span>
        </button>
        <div className="flex items-center justify-between gap-2">
         <h3 className="flex min-w-0 flex-wrap items-center gap-1.5 text-[15px] font-bold">{i+1}번 매물{p.dealType?.trim()?<span className="rounded-md bg-sky-50 px-2 py-0.5 text-[12px] text-[#175AAA]">{p.dealType.trim()}</span>:null}</h3>
         <button type="button" aria-label="방문 매물 삭제" className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center text-[18px] text-slate-500" onClick={()=>confirmVisits(visitProperties.filter(x=>x.id!==p.id))}>✕</button>
        </div>
        <div className="flex min-w-0 items-center gap-1">
         <button type="button" aria-label={`${i+1}번 방문 순서 끌어서 변경`} className="flex h-11 w-8 shrink-0 touch-none items-center justify-center text-slate-400" onKeyDown={e=>{if(e.key==="ArrowUp"){e.preventDefault();reorder(i,i-1);}else if(e.key==="ArrowDown"){e.preventDefault();reorder(i,i+1);}}} onPointerDown={e=>{dragIndex.current=i;e.currentTarget.setPointerCapture(e.pointerId);}} onPointerUp={e=>{const from=dragIndex.current;dragIndex.current=null;const target=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-visit-slot]");if(from!==null&&target)reorder(from,Number(target.dataset.visitSlot));}} onPointerCancel={()=>{dragIndex.current=null;}}><ScheduleIcon kind="grip" className="h-5 w-5"/></button>
         {pastVisit?<div data-visit-locked className="flex min-h-11 min-w-0 flex-1 items-start text-left">{body}</div>
          :<button type="button" aria-label={gone?`${i+1}번 공유 종료·삭제 매물`:listedId?`${i+1}번 매물 상세 보기`:`${i+1}번 방문 매물 수정`} className="flex min-h-11 min-w-0 flex-1 items-start text-left" onClick={open}>{body}</button>}
        </div>
       </div>;
      })}
      <div className="grid grid-cols-2 gap-2"><button type="button" disabled={visitProperties.length>=MAX_SCHEDULE_PROPERTIES} className="min-h-11 rounded-xl bg-slate-100 text-[13px] font-bold text-slate-700 disabled:opacity-40" onClick={()=>openVisitSheet(()=>setVisitForm({}))}>＋ 직접 입력</button><button type="button" aria-label="방문 매물 불러오기" disabled={visitProperties.length>=MAX_SCHEDULE_PROPERTIES} className={loadBtn} onClick={()=>openVisitSheet(()=>setDirectPicker(true))}>불러오기</button></div>
     </section>:null}
     {draft.kind==="other"?<><section className={card}><p className={cardTitle}>제목</p><input aria-label="일정명" className={cardInput+" w-full"} value={draft.title} placeholder="제목 입력" onChange={e=>patch({title:e.target.value})}/></section>{memoBlock}<section className={card}><label className={cardTitle} htmlFor="agenda-other-location">주소 <span className="text-[12px] font-normal text-slate-400">(선택)</span></label><input id="agenda-other-location" className={cardInput+" w-full"} placeholder="주소 입력" value={draft.location} onChange={e=>patch({location:e.target.value})}/></section><section className={card}><p className={cardTitle}>연락처 · 선택</p>{contactField}</section></>:null}
     {!customerKindMemo&&draft.kind!=="other"?memoBlock:null}
     </fieldset>
     {error?<p role="alert" className="text-[12px] text-orange-600">{error}</p>:null}
     <StickyActionBar followKeyboard><Button disabled={busy||timeLocked} fullWidth type="submit" className="!rounded-xl !min-h-11 !py-2 !text-[15px]">{busy?"확인 중…":editingExisting?"수정 완료":"일정 저장"}</Button></StickyActionBar>
     {customerPicker?<ScheduleLoadSheet kind="customer" customers={customers} property={properties.find(p=>draft.kind==="visit"
       ? visitProperties.some(slot=>slot.listedFromId===p.id)
       : draft.propertyIds.includes(p.id)||picked?.listedFromId===p.id)} userId={peekCurrentUser()?.id??null} onClose={()=>setCustomerPicker(false)} onSelect={c=>{patch({customerId:c.id,guestName:""});setCustomerPicker(false);}}/>:null}
     {timeTarget?<TimePicker hideTrigger controlledOpen onOpenChange={next=>{if(!next)setTimeSlot(null);}} value={timeTarget.arriveTime||draft.time||"09:00"} label="방문시간" minHour={0} allowNoon minuteStep={1} onChange={value=>setSlotTime(true,value)} extraAction={timeTarget.visitManualTime?{label:"자동 배정으로",onClick:()=>setSlotTime(false,"")}:undefined}/>:null}
     {goneRead?<GoneVisitModal deletedByMe={goneRead.deletedByMe} onClose={()=>setGoneSlot(null)} onRemove={()=>{setGoneSlot(null);confirmVisits(visitProperties.filter(x=>x.id!==goneRead.property.id));}}/>:null}
     {directPicker&&draft.kind==="visit"?<VisitPropertyPicker mode="load" customer={selectedCustomer} properties={properties} selected={visitProperties} startTime={draft.time} userId={peekCurrentUser()?.id??null} loading={propertiesLoading} failed={propertiesFailed} onRetry={retryProperties} onClose={()=>setDirectPicker(false)} onConfirm={confirmVisits}/>:null}
     {visitForm&&draft.kind==="visit"?<VisitPropertyPicker mode="direct" defaultDealType={draft.dealType} editId={visitForm.editId} registrationIds={registrationAllowed?registrationIds:undefined} customer={selectedCustomer} properties={properties} selected={visitProperties} startTime={draft.time} userId={peekCurrentUser()?.id??null} onClose={()=>setVisitForm(null)} onConfirm={confirmVisits}/>:null}
     {directPicker&&draft.kind!=="visit"?<ScheduleLoadSheet kind="property"
      network={SCHEDULE_NETWORK_PICKER_ENABLED&&!existing?.workspaceShared&&networkScheduleKind(draft.kind)?{
       kind:draft.kind,
       select:selectNetworkProperty
      }:undefined}
      properties={properties} customer={selectedCustomer} userId={peekCurrentUser()?.id??null} loading={propertiesLoading} failed={propertiesFailed} onRetry={retryProperties} onClose={()=>setDirectPicker(false)} onSelect={selectProperty}/>:null}
     <Modal open={Boolean(conflicts)} scheduleBackDismiss position="center" className="!max-w-[340px]" dense onClose={()=>setConflicts(null)}><h2 className="text-[14px] font-bold text-orange-600">중복 일정이 있습니다.</h2><div className="text-[12px] leading-[15px] mt-0.5"><p className="font-semibold text-[#3182F6]">{draft.date} {draft.time}</p>{conflicts?renderConflicts(conflicts):null}</div><p className="text-[13px] mt-1">별도의 일정으로 추가할까요?</p><div className="grid grid-cols-2 gap-1 mt-2"><Button variant="secondary" onClick={()=>changeConflict()}>시간 변경</Button><Button disabled={busy} onClick={()=>void performSave(draft,true)}>추가하기</Button></div></Modal>
   </form>:null}
   {mode==="chat"?<div className={`min-h-[65dvh] flex flex-col ${textMode||(!micEnabled&&!consent)?"pb-[220px]":"pb-[188px]"}`}><div className="flex-1 space-y-2">
     {messages.map((m,i)=><div key={i} className={m.role==="user"?"flex justify-end":"flex justify-start"}>{m.role==="assistant"?<svg className="h-5 w-5 text-[#3182F6] shrink-0 mr-1 mt-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M20 11a8 8 0 0 1-8 8 8 8 0 0 1-3.5-.8L4 20l1.8-4.5A8 8 0 1 1 20 11Z"/></svg>:null}
       <div className={`max-w-[88%] whitespace-pre-wrap rounded-xl px-3 py-2 text-[13px] leading-snug ${m.role==="user"?"bg-sky-100":"border border-gray-200 bg-white"}`}><p>{i===messages.length-1&&m.role==="assistant"?typing:m.text}</p>{m.clashes?.length?<div className="rounded-md bg-slate-50 px-1.5 py-1 mt-1">{renderConflicts(m.clashes)}</div>:null}{m.role==="assistant"&&agendaQuestionExample(m.text)?<p className="mt-1 text-[12px] text-slate-500">예: {agendaQuestionExample(m.text)}</p>:null}</div>
     </div>)}
     {cancelConfirm?<div className="flex gap-1"><button type="button" className="border rounded-lg px-3 py-2 text-[13px]" onClick={declineCancel}>계속 작성</button><button type="button" className="bg-rose-600 text-white rounded-lg px-3 py-2 text-[13px]" onClick={confirmCancelChat}>취소하기</button></div>:stage==="kind"?choices(true):null}
     {!cancelConfirm&&stage==="conflict"?<div className="rounded-lg bg-white border border-slate-100 p-2 space-y-1"><div className="flex gap-1"><button className="border rounded-lg px-3 py-2 text-[13px]" onClick={()=>void send("2번")}>2. 시간 변경</button><button className="bg-blue-500 text-white rounded-lg px-3 py-2 text-[13px]" onClick={()=>void send("1번")}>1. 추가하기</button></div></div>:null}
     {!cancelConfirm&&stage==="confirm"?<div className="flex gap-1"><button className="border rounded-lg px-3 py-2 text-[13px]" onClick={()=>stopAndDirect()}>수정</button><button className="bg-blue-500 text-white rounded-lg px-3 py-2 text-[13px]" onClick={()=>void send("저장")}>저장</button></div>:null}
     {busy?<p className="text-[12px] text-gray-400">확인 중…</p>:null}<div ref={bottom} style={{scrollMarginBottom:`${320+keyboardInset}px`}}/></div>
     {voiceError?<p role="status" className="text-[12px] text-orange-600">{voiceError}</p>:null}
     {error?<p role="status" className="text-[12px] text-orange-600">{error}</p>:null}
     <div data-agenda-controls className="fixed inset-x-0 z-30 mx-auto w-full max-w-[430px] bg-[#F9FAFB] px-4 pb-2 pt-2" style={{bottom:`max(calc(65px + env(safe-area-inset-bottom)), ${keyboardInset}px)`}}>
     {(textMode||(!micEnabled&&!consent))?<form className="flex gap-1 bg-white border rounded-2xl p-1 mb-2" onSubmit={e=>{e.preventDefault();void send(input);}}><input className="flex-1 min-w-0 px-2 text-[13px] outline-none" placeholder="메시지 입력" value={input} onChange={e=>setInput(e.target.value)} disabled={busy&&!cancelConfirm}/><button type="button" aria-label="마이크 입력" onClick={switchToVoice} className="flex items-center justify-center h-11 min-w-11 rounded-full bg-sky-100 text-[#0E7490]"><ScheduleIcon kind="mic"/></button><button aria-label="메시지 전송" disabled={(busy&&!cancelConfirm)||!input.trim()} className="flex items-center justify-center h-11 min-w-11 rounded-full bg-[#3182F6] text-white disabled:opacity-50"><ScheduleIcon kind="send"/></button></form>:null}
     <div className="grid grid-cols-[1fr_1.2fr_1fr] items-end gap-2">
      <button type="button" disabled={cancelConfirm||busy&&!requestRef.current} onClick={()=>undoVoice("back")} className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white text-[14px] font-semibold text-slate-700 disabled:opacity-40 ${keyboardInset>0?"h-11":"h-[72px]"}`}><ScheduleIcon kind="back" className="h-5 w-5"/>이전질문</button>
      <div className={keyboardInset>0?"h-11":!textMode?"h-[120px]":"h-24"}>
       {!textMode&&keyboardInset===0?<AgendaMicMeter enabled={voiceSession.active&&micEnabled&&voiceSession.meterAllowed&&!consent}/>:null}
       {!textMode&&voiceSession.active&&!consent?<button type="button" disabled={busy&&!cancelConfirm} onClick={paused?voiceSession.resumeReading:voiceSession.pauseReading} className={`flex w-full flex-col items-center justify-center gap-1 rounded-xl font-semibold text-white disabled:opacity-50 ${paused?"bg-[#15803D]":"bg-[#DC2626]"} ${keyboardInset>0?"h-11 text-[13px]":"h-24 text-[16px]"}`}><ScheduleIcon kind={paused?"play":"pause"} className={keyboardInset>0?"h-4 w-4":"h-8 w-8"}/>{paused?"재생":"일시정지"}</button>:null}
      </div>
      <button type="button" disabled={textMode||cancelConfirm} onClick={switchToText} className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white text-[14px] font-semibold text-[#3182F6] disabled:opacity-40 ${keyboardInset>0?"h-11":"h-[72px]"}`}><ScheduleIcon kind="keyboard" className="h-5 w-5"/>직접입력</button>
     </div>
     <button type="button" disabled={cancelConfirm||busy&&writingGeneration.current===generation.current} onClick={requestCancel} className="mt-2 flex h-11 w-full items-center justify-center gap-1 rounded-lg border border-red-200 bg-white text-[14px] font-semibold text-red-600 disabled:opacity-40"><ScheduleIcon kind="close" className="h-4 w-4"/>작업취소</button>
     </div>
     <DeviceConsentModal scheduleBackDismiss kind={consent?"microphone":null} onAllow={voiceSession.allow} onDeny={voiceSession.deny}/>
   </div>:null}
  {customerCall&&linkedCustomerPhone?<CustomerPhoneModal name={customerTitle} phone={linkedCustomerPhone} onClose={()=>setCustomerCall(false)}/>:null}
 </main>;
}
