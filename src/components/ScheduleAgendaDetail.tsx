"use client";
import {useEffect,useState,useSyncExternalStore} from "react";
import {findScheduleInCache,subscribeEntityCache} from "@/lib/entityCache";
import {useAuthUserId} from "@/hooks/useAuthUserId";
import {AppLoading} from "@/components/AppLoading";
import {AgendaCustomerName} from "./AgendaCustomerName";
import type {ReactNode} from "react";
import Link from "next/link";
import {useNaviLaunch} from "@/hooks/useNaviLaunch";
import {NaviAppModal} from "@/components/NaviAppModal";
import {propertyAddressView} from "@/lib/propertyRoomNo";
import {visitAddressLabel,visitMapAddress,visitCanNavigate,visitArea,visitContacts,visitBadge,visitPropertyInfo,visitCardFacts} from "@/lib/visitScheduleProperties";
import {AgendaPropertySummary,AgendaPropertyAmount,VisitAddress} from "@/components/VisitAddress";
import {useRouter} from "next/navigation";
import { visitNotes } from "@/lib/visitPlace";
import { MemoText, VisitMemoSummary } from "./VisitMemo";
import { ScheduleAgendaComposer,scheduleDraftKey,type ScheduleComposerDraft } from "@/components/ScheduleAgendaComposer";
import { peekScheduleDraft } from "@/lib/scheduleDraftReturn";
import { getAuthEpoch } from "@/lib/auth";
import { useLiveVisitSchedule } from "@/hooks/useLiveVisitSchedule";
import { usePropertiesList } from "@/hooks/useEntityList";
import { findVisitLinkCandidate } from "@/lib/visitPropertyLink";
import { saveVisitLink } from "@/lib/visitPropertyLinkSave";
import { useMissingVisitSources } from "@/hooks/useMissingVisitSources";
import { GoneVisitModal } from "@/components/GoneVisitModal";
import { isPastVisit,readVisitProperty } from "@/lib/visitPropertySource";
import { isLockedSchedule } from "@/lib/scheduleReuse";
import { ScheduleReuseButtons } from "@/components/ScheduleReuseButtons";
import { isPastAgenda } from "@/lib/aiAssistantAgenda";
import { scheduleDate } from "@/lib/scheduleAgenda";
import { buildRouteSummary } from "@/lib/distance";
import {useExternalLaunchGuard} from "@/hooks/useExternalLaunchGuard";
import {arriveTimeLabel} from "@/lib/arriveTime";
import {Fold,AgendaCardTitle,AgendaPhoneButton,CustomerPhoneRow,CustomerPhoneModal,stripDealLabel} from "./AgendaCardParts";
import {PageHeader} from "@/components/ui/PageHeader";
import {Button} from "@/components/ui/Button";
import {Modal} from "@/components/ui/Modal";
import {blockScheduleShare} from "@/lib/scheduleNetworkPolicy";
import {TeamShareChip} from "@/components/SiteShareUi";
import {useCustomersList} from "@/hooks/useEntityList";
import {agendaCustomerCondition,agendaHasCustomer,agendaHasDeal,agendaDealParts,agendaDealLine,agendaCustomerContact,agendaSubject,cleanJointBrokerageName,formatAgendaPickerDate,formatAgendaPickerTime,SCHEDULE_CHIP,SCHEDULE_LABEL,scheduleKindOf} from "@/lib/scheduleAgenda";
import {conditionDetailText,customerListConditions} from "@/lib/listCardPresentation";
import {formatPhone,getCustomerMoveInListLabel} from "@/lib/format";
import {isForeignTeamItem,confirmForeignTeamEdit} from "@/lib/teamActionGuard";
import {peekCurrentUser} from "@/lib/auth";
import {VisitListingBatch} from "@/components/VisitListingBatch";
import {isDirectVisitProperty,ownsVisitDraft} from "@/lib/visitPropertyRegistration";
import {deleteSchedule,loadScheduleDetail,setScheduleWorkspaceShared,upsertSchedule} from "@/lib/storage";
import type {Schedule} from "@/lib/types";

const NAVI_BTN="inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 px-3 text-[13px] font-bold text-[#243B56] disabled:text-slate-300";
const TEXT="min-w-0 break-keep break-words [overflow-wrap:anywhere]";
const LOCATION_LABEL:Record<string,string>={outing:"임장 장소",moveIn:"입주 주소",other:"주소"};

function Card({label,children}:{label?:string;children:ReactNode}){
 return <section className="rounded-xl border border-slate-200 bg-white p-3">{label?<p className="mb-1 text-[12px] font-semibold text-slate-500">{label}</p>:null}{children}</section>;
}
/** 접힘은 저장하지 않고 화면을 열 때마다 닫힌 상태로 시작한다. */
function Chip({text,match}:{text:string;match?:boolean}){
 return <span className={`inline-flex max-w-full items-center rounded-md border px-2 py-0.5 text-[12px] font-semibold ${TEXT} ${match?"border-emerald-200 bg-emerald-50 text-emerald-700":"border-slate-200 bg-white text-slate-600"}`}>{match?`${text} ✓`:text}</span>;
}
function InfoRow({label,children}:{label:string;children:ReactNode}){
 return <div className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-start gap-2"><dt className="text-slate-500">{label}</dt><dd className={`${TEXT} font-medium text-[#243B56]`}>{children}</dd></div>;
}

function VisitPhoneModal({property,onClose,scheduleId,scheduleOwner}:{scheduleId:string;scheduleOwner?:string;property:Schedule["properties"][number];onClose:()=>void}) {
 return <Modal open dense scheduleBackDismiss onClose={onClose}>
  <div data-visit-contacts>
   <h2 className={`${TEXT} text-[15px] font-bold`}><VisitAddress property={property} scheduleId={scheduleId} scheduleOwner={scheduleOwner}/></h2>
   <p className="mb-3 mt-1 text-[12px] text-slate-500">{visitBadge(property)==="공동중개"?"공동중개 상대 부동산":"전화할 사람을 선택하세요"}</p>
   {visitContacts(property).map(({label,phone})=><div key={label} className="mb-2 flex items-center gap-2 rounded-xl bg-slate-50 p-3">
    <div className={`${TEXT} flex-1`}><p className="text-[12px] font-semibold text-slate-500">{label}</p><p className="text-[18px] font-bold">{formatPhone(phone)}</p></div>
    <AgendaPhoneButton phone={phone} label={label}/>
   </div>)}
   <button type="button" className="min-h-11 w-full text-[14px] font-bold text-slate-500" onClick={onClose}>닫기</button>
  </div>
 </Modal>;
}

// Realtime, app resume and writes all publish to this same cache. Never fall back
// to the original render prop after a team record has been withdrawn.
export function ScheduleAgendaDetail({schedule,restore=false}:{schedule:Schedule;restore?:boolean}){
 const id=schedule.id;
 const viewer=useAuthUserId();
 const item=useSyncExternalStore(subscribeEntityCache,()=>findScheduleInCache(id),()=>undefined);
 const [attempt,setAttempt]=useState(0);
 const [failure,setFailure]=useState<{attempt:number;gone:boolean}>();
 const missing=!item;
 useEffect(()=>{
  if(!viewer)return;
  const controller=new AbortController();
  const check=async()=>{
   try{
    const current=await loadScheduleDetail(id,controller.signal);
    if(!current&&!controller.signal.aborted)setFailure({attempt,gone:true});
   }catch{
    if(!controller.signal.aborted)setFailure({attempt,gone:false});
   }
  };
  // A shortened list may omit a past appointment. Verify absence before declaring it gone.
  if(missing)void check();
  return ()=>controller.abort();
 },[id,viewer,missing,attempt]);
 if(!viewer)return <AppLoading/>;
 if(!item){
  if(failure?.attempt!==attempt)return <AppLoading/>;
  return <main className="space-y-3 p-4">
   <p role="alert">{failure.gone?"공유가 해제되었거나 삭제된 일정입니다.":"일정을 확인하지 못했어요."}</p>
   {failure.gone?<Link href="/schedules">일정 목록으로</Link>:<Button onClick={()=>setAttempt(n=>n+1)}>다시 시도</Button>}
  </main>;
 }
 return <ScheduleAgendaView item={item} restore={restore}/>;
}

function ScheduleAgendaView({item,restore}:{item:Schedule;restore:boolean}){
 const router=useRouter(),{items:customers}=useCustomersList();
 const {launch:launchNavi,pendingAddress,modalOpen,closeModal}=useNaviLaunch();
 const armGuard=useExternalLaunchGuard();
 const launch=(address:string)=>{armGuard();launchNavi(address);};
 // Keep the original version only for an active edit, so a remote change cannot replace user input.
 const [editing,setEditing]=useState<{item:Schedule;restore:boolean}|null>(
   ()=>{
    const back=typeof window==="undefined"?null:peekScheduleDraft<ScheduleComposerDraft>(scheduleDraftKey(item.id),peekCurrentUser()?.id,getAuthEpoch(),window.history.state);
    // 상세에 다녀온 수정은 떠날 때 보던 판본으로 이어 간다.
    if(back?.data.existing)return {item:back.data.existing,restore:back.data.restore};
    return restore&&!isLockedSchedule(item)?{item,restore:true}:null;
   }
 );
 const [deleting,setDeleting]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [calling,setCalling]=useState<string|null>(null);
 const [callingCustomer,setCallingCustomer]=useState(false);
 const [registerIds,setRegisterIds]=useState<string[]>();
 const [linkSlot,setLinkSlot]=useState<string|null>(null);
 const {items:listings}=usePropertiesList();
 const userId=peekCurrentUser()?.id;
 // 화면에는 연결 매물의 원본 최신값을 보인다. 저장·삭제·등록은 item 을 그대로 쓴다.
 const live=useLiveVisitSchedule();
 const past=isPastVisit(item);
 // 지난 방문일정은 보기만. 시간이 남았는데 누른 완료만 되돌린다.
 const locked=isLockedSchedule(item);
 const undoable=locked&&!!item.visitCompleted&&!isPastAgenda({date:item.visitDate??"",time:item.visitTime??""});
 const completable=locked&&!item.visitCompleted&&item.visitDate===scheduleDate();
 const goneSources=useMissingVisitSources((item.scheduleKind??"visit")==="visit"?item.properties??[]:[],!past);
 const [goneSlot,setGoneSlot]=useState<string|null>(null);
 const canRegister=userId&&ownsVisitDraft(userId,item)&&item.properties?.some(isDirectVisitProperty);
 const [open,setOpen]=useState<ReadonlySet<string>>(new Set());
 const toggle=(key:string)=>setOpen(prev=>{const next=new Set(prev);if(next.has(key))next.delete(key);else next.add(key);return next;});
 const customer=customers.find(c=>c.id===item.customerId);
 const foreign=isForeignTeamItem(item.createdBy,peekCurrentUser()?.id);
 const run=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError("");try{await action();}catch(e){setError(e instanceof Error?e.message:"처리하지 못했습니다.");}finally{setBusy(false);}};
 // 연결하면 직접 입력 칸이 없어지므로, 등록 화면은 canRegister 가 아니라 소유 여부로 유지한다
 if(userId&&ownsVisitDraft(userId,item)&&registerIds)return <VisitListingBatch schedule={item} userId={userId} ids={registerIds} onClose={()=>setRegisterIds(undefined)}/>;
 if(editing)return <ScheduleAgendaComposer existing={editing.item} restore={editing.restore} onCancel={()=>{setOpen(new Set());setEditing(null);}} onSaved={()=>{setOpen(new Set());setEditing(null);}}/>;
 const kind=scheduleKindOf(item),isVisit=kind==="visit",chip=SCHEDULE_CHIP[kind],view=live(item),props=view.properties??[];
 // 등록 고객은 고객 레코드의 번호를 그때그때 보여 주고, 직접 입력한 고객·임장·기타만 일정에 저장된 번호를 쓴다.
 const {phone:contactPhone,name}=agendaCustomerContact(item,customer);
 const callingProperty=props.find(p=>p.id===calling);
 const goneProperty=goneSources.has(goneSlot??"")&&!past?item.properties.find(p=>p.id===goneSlot):undefined;
 const goneRead=goneProperty?readVisitProperty({slot:goneProperty,original:{status:"missing"},schedule:item,viewer:userId}):undefined;
 // 매물 화면에서 따로 등록한 같은 주소·호실의 내 매물은 물어보고 잇는다
 const linkable=(p:typeof props[number])=>!locked&&userId&&ownsVisitDraft(userId,item)?findVisitLinkCandidate(p,listings,userId):undefined;
 const linkProperty=item.properties?.find(p=>p.id===linkSlot),linkTarget=linkProperty?linkable(linkProperty):undefined;
 // 내 일정에서만 제거할 수 있다. 원본은 건드리지 않는다.
 const removeGone=(slotId:string)=>void run(async()=>{
  const rest=item.properties.filter(p=>p.id!==slotId);
  await upsertSchedule({...item,properties:rest,routeSummary:buildRouteSummary(rest).filter(r=>visitCanNavigate(rest[r.fromIndex])&&visitCanNavigate(rest[r.toIndex])),updatedAt:new Date().toISOString()},undefined,item);
  setGoneSlot(null);
 });
 const dateText=formatAgendaPickerDate(item.visitDate??"")||item.visitDate;
 const timeText=formatAgendaPickerTime(item.visitTime??"")||item.visitTime;
 const customerKind=agendaHasCustomer(kind);
 const jointName=cleanJointBrokerageName(item.jointBrokerageName),jointPhone=item.jointBrokeragePhone?.trim()??"";
 const locationLabel=LOCATION_LABEL[kind]??"장소";
 const location=item.location?.trim()??"";
 const deal=agendaHasDeal(kind)?agendaDealParts(view):{dealType:"",terms:""};
 // 고객을 직접 입력한 방문 일정에 적은 거래 종류·금액
 const ownVisitDealLine=kind==="visit"&&!item.customerId&&item.contractDealType?agendaDealLine(agendaDealParts({...item,properties:[]})):"";
 // 고객을 직접 입력한 입주 일정에 적은 고객이 원하는 거래 종류·금액
 const ownMoveInDealLine=kind==="moveIn"&&!item.customerId&&item.customerDealType?agendaDealLine(agendaDealParts({contractDealType:item.customerDealType,contractDeposit:item.customerDeposit,contractMonthlyRent:item.customerMonthlyRent,properties:[]})):"";
 const locationCovered=!location||props.some(p=>visitAddressLabel(p).includes(location));
 const conditionRows=customer?customerListConditions(customer).flat():[],wishOptions=customer?.preferredOptions??[],wishMove=customer?getCustomerMoveInListLabel(customer):"";
 const hasWishInfo=Boolean(conditionRows.length||wishOptions.length||(wishMove&&wishMove!=="-"));
 const memoCard=isVisit?visitNotes(item).trim()?<Card><VisitMemoSummary schedule={item}/></Card>:null
  :item.notes?<Card label={kind==="other"?"일정 내용":"일정 메모"}><MemoText memo={item.notes}/></Card>:null;
 const naviOf=(p:typeof props[number])=>visitCanNavigate(p)?<button type="button" className={NAVI_BTN} onClick={()=>launch(visitMapAddress(p))}>네비<span className="sr-only"> {visitAddressLabel(p)}</span></button>:null;
 return <main className="space-y-2">
  <PageHeader title="일정 상세" titlePlacement="below" backHref="/schedules" right={locked?undefined:<button onClick={()=>setEditing({item,restore:!isVisit&&!!item.visitCompleted})} className="text-[#3182F6] font-bold text-sm">수정</button>}/>
  <section className="space-y-2" data-schedule-summary>
   <div className="relative mt-4 space-y-2 rounded-xl border border-slate-200 bg-white p-3 pt-6" data-schedule-header>
    <span data-schedule-kind-badge className="absolute -top-3 left-3 whitespace-nowrap rounded-full border border-white px-2.5 py-1 text-[12px] font-bold shadow-sm" style={{backgroundColor:chip.bg,color:chip.fg}}>{SCHEDULE_LABEL[kind]}</span>
    <time className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[19px] font-extrabold leading-tight tracking-tight text-[#175AAA]">
     <span className="whitespace-nowrap">{dateText||"날짜 미정"}</span>
     <span className="whitespace-nowrap tabular-nums">{timeText||"시간 미정"}</span>
    </time>
    {item.visitCompleted||(item.workspaceId&&!blockScheduleShare(item))?<div className="flex flex-wrap items-center gap-1.5">
     {item.visitCompleted?<p className="text-[13px] font-semibold text-slate-500">완료된 일정</p>:null}
     {item.workspaceId&&!blockScheduleShare(item)?<TeamShareChip shared={!!item.workspaceShared} locked={foreign} done={!!item.visitCompleted} disabled={busy} tone="quiet" onToggle={()=>void run(async()=>{await setScheduleWorkspaceShared(item.id,!item.workspaceShared);})}/>:null}
    </div>:null}
   </div>
   {customerKind?<div className="rounded-xl border border-slate-200 bg-white p-3" data-agenda-customer-card>
    <AgendaCardTitle deal={(customer?customer.dealType?.trim():ownVisitDealLine?item.contractDealType:ownMoveInDealLine?item.customerDealType:undefined)||undefined}/>
    <div className="flex items-center justify-between gap-2">
     <div className="min-w-0">
      {name||!contactPhone?<h2 className={`${TEXT} text-[17px] font-bold leading-6 ${!name?"text-slate-400":""}`}>
       <AgendaCustomerName name={agendaSubject(item,customer)} linked={!!customer}/>
      </h2>:null}
      {customer&&visitCardFacts(customer).length+(customer.usableArea&&customer.usableArea>0?1:0)?<p data-agenda-facts className="mt-1 text-[15px] font-semibold text-[#243B56]">{[customer.usableArea&&customer.usableArea>0?`${customer.usableArea}평`:"",...visitCardFacts(customer)].filter(Boolean).join(" · ")}</p>:null}
     </div>
     {contactPhone?(name?<span data-agenda-linked-phone={customer?true:undefined} className="shrink-0"><AgendaPhoneButton label="고객 전화" onClick={()=>setCallingCustomer(true)}/></span>:<CustomerPhoneRow phone={contactPhone} linked={!!customer}>
      <AgendaCustomerName name={formatPhone(contactPhone)} linked={!!customer}/>
     </CustomerPhoneRow>):null}
    </div>
    {(customer?agendaCustomerCondition(customer):ownVisitDealLine||ownMoveInDealLine)?<p data-agenda-amount className="mt-2 text-right text-[16px] font-extrabold leading-snug text-[#175AAA]">{stripDealLabel(customer?agendaCustomerCondition(customer):ownVisitDealLine||ownMoveInDealLine)}</p>:null}
   {isVisit&&customer&&hasWishInfo?<Fold label="고객 조건" className="-mt-2!" open={open.has("wish")} onToggle={()=>toggle("wish")}><dl className="space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[13px]">
    {wishMove&&wishMove!=="-"?<InfoRow label="입주">{wishMove}</InfoRow>:null}
    {conditionRows.length?<InfoRow label="조건"><span className="flex flex-wrap gap-1">{conditionRows.map(c=><Chip key={c.label} text={conditionDetailText(c)}/>)}</span></InfoRow>:null}
    {wishOptions.length?<InfoRow label="옵션"><span className="flex flex-wrap gap-1">{wishOptions.map(o=><Chip key={o} text={o}/>)}</span></InfoRow>:null}
   </dl></Fold>:null}
   </div>:null}
  </section>
  {customerKind?memoCard:null}
  {kind==="other"?<Card label="제목"><h2 className={`${TEXT} text-[16px] font-bold leading-6`}>{agendaSubject(item,customer)}</h2></Card>:null}
  {kind==="other"?memoCard:null}
  {!customerKind&&kind!=="other"&&contactPhone?<Card label={kind==="outing"&&item.contactRole?`${item.contactRole} 연락처`:"연락처"}><div className="flex items-center gap-2"><p className="min-w-0 flex-1 text-[15px] font-bold">{formatPhone(contactPhone)}</p><AgendaPhoneButton phone={contactPhone} label="연락처"/></div></Card>:null}
  {!isVisit&&item.jointBrokerage?<Card label="공동중개"><div className="flex items-center gap-2"><div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5"><p className={`${TEXT} text-[15px] font-bold`}>{jointName||"상호 미입력"}</p>{jointPhone?<p className="text-[14px] font-semibold tabular-nums text-slate-600">{formatPhone(jointPhone)}</p>:null}</div><AgendaPhoneButton phone={jointPhone} label={jointName||"공동중개"}/></div></Card>:null}
  {!isVisit&&((location&&!locationCovered)||(!props.length&&deal.dealType))?(()=>{
   const place=location?propertyAddressView({address:location}):null;
   return <Card label={locationLabel}><div className="flex items-center gap-2"><div className="min-w-0 flex-1">
    {place?<p data-agenda-base className={`${TEXT} text-[16px] font-bold leading-tight text-[#243B56]`}>{place.base||place.display}</p>:null}
    {place?.base&&place.detail?<p data-agenda-building className="text-[15px] font-semibold leading-tight text-[#243B56]">{place.detail}</p>:null}
   </div>{location?<button type="button" className={NAVI_BTN} onClick={()=>launch(visitMapAddress({address:location,buildingName:"",roomNo:""}))}>네비<span className="sr-only"> {location}</span></button>:null}</div>
    {deal.dealType?<p data-agenda-amount className="-mt-0.5 text-right text-[16px] font-extrabold leading-snug text-[#175AAA]">{agendaDealLine(deal)}</p>:null}</Card>;
  })():null}
  {kind==="other"&&contactPhone?<Card label="연락처"><div className="flex items-center gap-2"><p className="min-w-0 flex-1 text-[15px] font-bold">{formatPhone(contactPhone)}</p><AgendaPhoneButton phone={contactPhone} label="연락처"/></div></Card>:null}
  {!isVisit?props.map((p,index)=>{
   return <Card key={p.id}>
    <AgendaCardTitle number={index+1} deal={(index===0&&deal.dealType)||p.dealType?.trim()||undefined}/>
    <div className="flex items-center gap-2">
     <div className="min-w-0 flex-1">
      <AgendaPropertySummary property={p} hideConditions={index===0&&Boolean(deal.dealType)} amountBelow/>
      {p.visitExternalId&&!p.address?<p className="text-[12px] text-orange-600">정확한 주소 입력 필요</p>:null}
      {p.notes?<p className={`${TEXT} text-[12px] text-slate-500`}>{p.notes}</p>:null}
     </div>
     {naviOf(p)}
    </div>
    {index===0&&deal.dealType?<AgendaPropertyAmount property={p} amount={agendaDealLine(deal)}/>:null}
   </Card>;
  }):null}
  {isVisit&&props.length?<ol aria-label="방문 순서" className="space-y-2">{props.map((p,index)=>{
   const info=visitPropertyInfo(p,customer),key=`info:${p.id}`,area=visitArea(p);
   const partnerName=visitBadge(p)==="공동중개"?p.partnerAgency?.name?.trim()??"":"";
   const hasInfo=Boolean(partnerName||area||info.maintenance||info.moveIn||info.conditions.length||info.options.length||info.notes);
   const gone=goneSources.has(p.id)&&!past;
   return <li key={p.id} data-visit-gone={gone||undefined} onClick={gone?e=>{if(!(e.target as HTMLElement).closest("button,a"))setGoneSlot(p.id);}:undefined} className={`rounded-[14px] border border-slate-200 p-3 ${gone?"cursor-pointer bg-slate-100 grayscale":"bg-white"}`} data-visit-property={p.id}>
    <AgendaCardTitle number={index+1} deal={p.dealType?.trim()||undefined}>{p.arriveTime?<span className="text-[14px] font-bold">{arriveTimeLabel(p.arriveTime)}</span>:null}</AgendaCardTitle>
    <div className="mt-0.5 flex items-center gap-1.5">
     <div className="min-w-0 flex-1">
      <p><AgendaPropertySummary property={p} scheduleId={item.id} scheduleOwner={item.ownerUserId||item.createdBy} visit amountBelow/></p>
      {p.visitExternalId&&!p.address?<p className="text-[12px] text-orange-600">정확한 주소 입력 필요</p>:null}
     </div>
     {naviOf(p)}
     {visitContacts(p).length?<AgendaPhoneButton label={`${index+1}번째 매물 전화`} onClick={()=>setCalling(p.id)}/>:null}
    </div>
    <AgendaPropertyAmount property={p} scheduleId={item.id} scheduleOwner={item.ownerUserId||item.createdBy} visit/>
    {linkable(p)?<button type="button" className="block min-h-11 w-full text-left text-[13px] font-bold text-[#1D62C9]" onClick={()=>setLinkSlot(p.id)}>같은 주소의 내 매물이 있어요 · 연결하기</button>:null}
    {gone?<button type="button" className="block min-h-11 w-full text-left text-[13px] font-bold text-slate-600" onClick={()=>setGoneSlot(p.id)}>공유 종료·삭제 · 눌러서 확인</button>:null}
    {hasInfo?<Fold label="매물 정보" open={open.has(key)} onToggle={()=>toggle(key)}><dl className="space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[13px]">
     {partnerName?<InfoRow label="공동중개">{partnerName}</InfoRow>:null}
     {area?<InfoRow label="평형">{area}</InfoRow>:null}
     {info.maintenance?<InfoRow label="관리비">{info.maintenance}</InfoRow>:null}
     {info.moveIn?<InfoRow label="입주">{info.moveIn}</InfoRow>:null}
     {info.conditions.length?<InfoRow label="조건"><span className="flex flex-wrap gap-1">{info.conditions.map(c=><Chip key={c.text} {...c}/>)}</span></InfoRow>:null}
     {info.options.length?<InfoRow label="옵션"><span className="flex flex-wrap gap-1">{info.options.map(o=><Chip key={o.text} {...o}/>)}</span></InfoRow>:null}
     {info.notes?<InfoRow label="매물 메모"><span className="whitespace-pre-wrap">{info.notes}</span></InfoRow>:null}
    </dl></Fold>:null}
   </li>;
  })}</ol>:null}
  {!customerKind&&kind!=="other"?memoCard:null}
  {isVisit&&!props.length?<Card label="매물"><p data-visit-empty className="text-[14px] text-slate-500">매물 미등록</p></Card>:null}
  {canRegister?<Button fullWidth variant="secondary" onClick={()=>setRegisterIds(props.filter(isDirectVisitProperty).map(p=>p.id))}>내 매물로 등록하기</Button>:null}
  {callingCustomer&&contactPhone?<CustomerPhoneModal name={agendaSubject(item,customer)} phone={contactPhone} onClose={()=>setCallingCustomer(false)}/>:null}
  {callingProperty?<VisitPhoneModal scheduleId={item.id} scheduleOwner={item.ownerUserId||item.createdBy} property={callingProperty} onClose={()=>setCalling(null)}/>:null}
  {goneRead?<GoneVisitModal deletedByMe={goneRead.deletedByMe} busy={busy} onClose={()=>setGoneSlot(null)} onRemove={userId&&ownsVisitDraft(userId,item)?()=>removeGone(goneRead.property.id):undefined}/>:null}
  <Modal open={!!linkTarget} dense title="내 매물과 연결할까요?" onClose={()=>{if(!busy)setLinkSlot(null);}}>
   {linkTarget?<><p className={`${TEXT} mb-1 text-[14px] font-bold`}>{visitAddressLabel(linkTarget)} · {linkTarget.dealType}</p>
    <p className="mb-3 text-[13px] text-slate-600">연결하면 이 일정의 매물 정보가 내 매물의 값으로 바뀌고, 매물을 고치면 함께 반영돼요.</p>
    <div className="grid grid-cols-2 gap-2"><Button variant="secondary" disabled={busy} onClick={()=>setLinkSlot(null)}>그대로 두기</Button><Button disabled={busy} onClick={()=>void run(async()=>{await saveVisitLink(item.id,linkSlot!,linkTarget);setLinkSlot(null);})}>연결하기</Button></div></>:null}
  </Modal>
  <NaviAppModal open={modalOpen} address={pendingAddress??""} onClose={closeModal}/>
  {error?<p role="alert" className="text-orange-600 text-[13px]">{error}</p>:null}
  {locked?<>
   {!foreign?<ScheduleReuseButtons schedule={item}/>:null}
   {undoable||completable?<Button fullWidth variant="secondary" disabled={busy} onClick={()=>{if(foreign&&!confirmForeignTeamEdit("일정"))return;void run(async()=>{await upsertSchedule({...item,visitCompleted:undoable?false:true,updatedAt:new Date().toISOString()},undefined,item);});}}>{undoable?"완료 취소":"일정 완료"}</Button>:null}
   {foreign?<Button fullWidth variant="secondary" disabled={busy} onClick={()=>setDeleting(true)}>숨기기</Button>:null}
  </>:
  <div className="grid grid-cols-2 gap-2"><Button variant="secondary" disabled={busy} onClick={()=>{if(!foreign&&item.workspaceShared){setError("공유를 모두 끈 후 삭제할 수 있습니다.");return;}setDeleting(true);}}>{foreign?"숨기기":"삭제"}</Button><Button disabled={busy} onClick={()=>{if(item.visitCompleted){setEditing({item,restore:true});return;}if(foreign&&!confirmForeignTeamEdit("일정"))return;void run(async()=>{const next={...item,visitCompleted:true,updatedAt:new Date().toISOString()};await upsertSchedule(next,undefined,item);});}}>{item.visitCompleted?"복구/수정":"일정 완료"}</Button></div>}
  <Modal open={deleting} dense title={foreign?"내 목록에서 숨길까요?":"일정을 영구 삭제할까요?"} onClose={()=>{if(!busy)setDeleting(false);}}><div className="grid grid-cols-2 gap-2"><Button variant="secondary" onClick={()=>setDeleting(false)}>취소</Button><Button disabled={busy} onClick={()=>void run(async()=>{await deleteSchedule(item.id);router.replace("/schedules");})}>{foreign?"숨기기":"영구 삭제"}</Button></div></Modal>
 </main>;
}
