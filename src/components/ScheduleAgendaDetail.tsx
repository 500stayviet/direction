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
import {visitAddressLabel,visitMapAddress,visitCanNavigate,visitCardFacts,visitContacts,visitBadge,visitCardSummary,visitPriceLabel,visitPropertyInfo} from "@/lib/visitScheduleProperties";
import {VisitAddress} from "@/components/VisitAddress";
import {useRouter} from "next/navigation";
import { VisitMemoSummary } from "./VisitMemo";
import {ScheduleAgendaComposer} from "@/components/ScheduleAgendaComposer";
import {PhoneHandsetIcon,PhoneLink} from "@/components/PhoneLink";
import {PageHeader} from "@/components/ui/PageHeader";
import {Button} from "@/components/ui/Button";
import {Modal} from "@/components/ui/Modal";
import {blockScheduleShare} from "@/lib/scheduleNetworkPolicy";
import {TeamShareChip} from "@/components/SiteShareUi";
import {useCustomersList} from "@/hooks/useEntityList";
import {agendaCustomerTitle,agendaCustomerLines,agendaCustomerContact,agendaSubject,cleanJointBrokerageName,formatAgendaPickerDateTime,SCHEDULE_CHIP,SCHEDULE_LABEL,SCHEDULE_SHORT_LABEL,scheduleKindOf} from "@/lib/scheduleAgenda";
import {conditionDetailText,customerListConditions} from "@/lib/listCardPresentation";
import {formatPhone,getCustomerMoveInListLabel} from "@/lib/format";
import {isForeignTeamItem,confirmForeignTeamEdit} from "@/lib/teamActionGuard";
import {peekCurrentUser} from "@/lib/auth";
import {VisitListingBatch} from "@/components/VisitListingBatch";
import {isDirectVisitProperty,ownsVisitDraft} from "@/lib/visitPropertyRegistration";
import {deleteSchedule,loadScheduleDetail,setScheduleWorkspaceShared,upsertSchedule} from "@/lib/storage";
import type {Schedule} from "@/lib/types";

const PHONE_BTN="!inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#8CC7D4] bg-white !p-0 text-[#0E7490] active:bg-cyan-50";
const NAVI_BTN="inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 px-3 text-[13px] font-bold text-[#243B56] disabled:text-slate-300";
const TEXT="min-w-0 break-keep break-words [overflow-wrap:anywhere]";
const LOCATION_LABEL:Record<string,string>={outing:"임장 장소",moveIn:"입주 주소"};

/** 44px 전화 버튼. 번호가 없으면 아무것도 그리지 않는다. */
function CallButton({phone,who}:{phone?:string;who:string}){
 const value=phone?.trim()??"";
 if(!value)return null;
 return <PhoneLink phone={value} showIcon={false} className={PHONE_BTN}><PhoneHandsetIcon className="h-5 w-5"/><span className="sr-only">{who} 전화 {formatPhone(value)}</span></PhoneLink>;
}
function Card({label,children}:{label?:string;children:ReactNode}){
 return <section className="rounded-xl border border-slate-200 bg-white p-3">{label?<p className="mb-1 text-[12px] font-semibold text-slate-500">{label}</p>:null}{children}</section>;
}
/** 접힘은 저장하지 않고 화면을 열 때마다 닫힌 상태로 시작한다. */
function Fold({label,open,onToggle,children}:{label:string;open:boolean;onToggle:()=>void;children:ReactNode}){
 return <><button type="button" aria-expanded={open} onClick={onToggle} className="mt-0.5 inline-flex min-h-11 items-center gap-1 text-[13px] font-bold text-[#3182F6]">{label}<span aria-hidden>{open?"▴":"▾"}</span></button>{open?children:null}</>;
};
function Chip({text,match}:{text:string;match?:boolean}){
 return <span className={`inline-flex max-w-full items-center rounded-md border px-2 py-0.5 text-[12px] font-semibold ${TEXT} ${match?"border-emerald-200 bg-emerald-50 text-emerald-700":"border-slate-200 bg-white text-slate-600"}`}>{match?`${text} ✓`:text}</span>;
}
function InfoRow({label,children}:{label:string;children:ReactNode}){
 return <div className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-start gap-2"><dt className="text-slate-500">{label}</dt><dd className={`${TEXT} font-medium text-[#243B56]`}>{children}</dd></div>;
}

function VisitPhoneModal({property,onClose}:{property:Schedule["properties"][number];onClose:()=>void}) {
 return <Modal open dense scheduleBackDismiss onClose={onClose}>
  <div data-visit-contacts>
   <h2 className={`${TEXT} text-[15px] font-bold`}><VisitAddress property={property}/></h2>
   <p className="mb-3 mt-1 text-[12px] text-slate-500">{visitBadge(property)==="공동중개"?"공동중개 상대 부동산":"전화할 사람을 선택하세요"}</p>
   {visitContacts(property).map(({label,phone})=><div key={label} className="mb-2 flex items-center gap-2 rounded-xl bg-slate-50 p-3">
    <div className={`${TEXT} flex-1`}><p className="text-[12px] font-semibold text-slate-500">{label}</p><p className="text-[18px] font-bold">{formatPhone(phone)}</p></div>
    <PhoneLink phone={phone} className="h-[46px] w-[46px] shrink-0 justify-center rounded-full bg-[#0E7490] !text-white"><PhoneHandsetIcon className="h-5 w-5"/><span className="sr-only">{label} 전화</span></PhoneLink>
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
 const {launch,pendingAddress,modalOpen,closeModal}=useNaviLaunch();
 // Keep the original version only for an active edit, so a remote change cannot replace user input.
 const [editing,setEditing]=useState<{item:Schedule;restore:boolean}|null>(
   restore?{item,restore:true}:null
 );
 const [deleting,setDeleting]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [calling,setCalling]=useState<string|null>(null);
 const [registerIds,setRegisterIds]=useState<string[]>();
 const userId=peekCurrentUser()?.id;
 const canRegister=userId&&ownsVisitDraft(userId,item)&&item.properties?.some(isDirectVisitProperty);
 const [open,setOpen]=useState<ReadonlySet<string>>(new Set());
 const toggle=(key:string)=>setOpen(prev=>{const next=new Set(prev);if(next.has(key))next.delete(key);else next.add(key);return next;});
 const customer=customers.find(c=>c.id===item.customerId);
 const foreign=isForeignTeamItem(item.createdBy,peekCurrentUser()?.id);
 const run=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError("");try{await action();}catch(e){setError(e instanceof Error?e.message:"처리하지 못했습니다.");}finally{setBusy(false);}};
 if(canRegister&&registerIds)return <VisitListingBatch schedule={item} userId={userId} ids={registerIds} onClose={()=>setRegisterIds(undefined)}/>;
 if(editing)return <ScheduleAgendaComposer existing={editing.item} restore={editing.restore} onCancel={()=>{setOpen(new Set());setEditing(null);}} onSaved={()=>{setOpen(new Set());setEditing(null);}}/>;
 const kind=scheduleKindOf(item),isVisit=kind==="visit",chip=SCHEDULE_CHIP[kind],props=item.properties??[];
 // 등록 고객은 고객 레코드의 번호를 그때그때 보여 주고, 직접 입력한 고객·임장·기타만 일정에 저장된 번호를 쓴다.
 const {phone:contactPhone,name}=agendaCustomerContact(item,customer);
 const callingProperty=props.find(p=>p.id===calling);
 const {wish,terms}=agendaCustomerLines(customer??{});
 const customerLines=<>
  {name&&contactPhone?<p className="text-[13px] font-bold">{formatPhone(contactPhone)}</p>:null}
  {wish?<p className={`${TEXT} text-[12px] text-slate-600`}>{wish}</p>:null}
  {terms?<p className={`${TEXT} text-[12px] text-slate-600`}>{terms}</p>:null}
 </>;
 const visitDate=item.visitDate??"",visitTime=item.visitTime??"";
 const when=(visitDate?formatAgendaPickerDateTime(visitDate,visitTime):"")||[visitDate,visitTime].filter(Boolean).join(" ");
 const partners=props.filter(p=>visitBadge(p)==="공동중개");
 const partnerNames=[...new Set(partners.map(p=>p.partnerAgency?.name?.trim()).filter(Boolean))];
 const jointName=cleanJointBrokerageName(item.jointBrokerageName),jointPhone=item.jointBrokeragePhone?.trim()??"";
 const locationLabel=LOCATION_LABEL[kind]??"장소";
 const location=item.location?.trim()??"";
 const locationCovered=!location||props.some(p=>visitAddressLabel(p).includes(location));
 const conditionRows=customer?customerListConditions(customer).flat():[],wishOptions=customer?.preferredOptions??[],wishMove=customer?getCustomerMoveInListLabel(customer):"";
 const hasWishInfo=Boolean(conditionRows.length||wishOptions.length||(wishMove&&wishMove!=="-"));
 const naviOf=(p:typeof props[number])=><button type="button" disabled={!visitCanNavigate(p)} className={NAVI_BTN} onClick={()=>launch(visitMapAddress(p))}>네비<span className="sr-only"> {visitAddressLabel(p)}</span></button>;
 return <main className="space-y-2">
  <PageHeader title="일정 상세" titlePlacement="below" backHref="/schedules" right={<button onClick={()=>setEditing({item,restore:!isVisit&&!!item.visitCompleted})} className="text-[#3182F6] font-bold text-sm">수정</button>}/>
  <section className="rounded-xl border border-slate-200 bg-white p-3" data-schedule-summary>
   <div className="flex items-start gap-2">
    <div className="min-w-0 flex-1 space-y-1">
     <div className="flex items-start gap-1.5"><span className="mt-[2px] inline-flex h-5 min-w-8 shrink-0 items-center justify-center rounded-[5px] px-1.5 text-[11px] font-bold" style={{backgroundColor:chip.bg,color:chip.fg}} title={SCHEDULE_LABEL[kind]}>{SCHEDULE_SHORT_LABEL[kind]}</span><h2 className={`${TEXT} text-[16px] font-bold leading-[24px] ${!name&&!contactPhone&&kind!=="other"&&kind!=="outing"?"text-slate-400":""}`}><AgendaCustomerName name={agendaSubject(item,customer)} linked={isVisit&&!!customer}/></h2></div>
     {isVisit?customerLines:null}
     <p className="text-[14px] font-semibold text-[#243B56]">{when}{isVisit?` · ${props.length?`${props.length}곳`:"매물 미등록"}`:""}{item.visitCompleted?" · 완료된 일정":""}</p>
     {isVisit&&partners.length?<p className={`${TEXT} text-[13px] text-[#077361]`}>공동중개{partnerNames.length?` ${partnerNames.join(", ")}`:""} {partners.length}곳</p>:null}
    </div>
    <div className="flex shrink-0 flex-col items-end gap-1">{item.workspaceId&&!blockScheduleShare(item)?<TeamShareChip shared={!!item.workspaceShared} locked={foreign} done={!!item.visitCompleted} disabled={busy} tone="quiet" onToggle={()=>void run(async()=>{await setScheduleWorkspaceShared(item.id,!item.workspaceShared);})}/>:null}{isVisit?<CallButton phone={contactPhone} who={name||"고객"}/>:null}</div>
   </div>
   {isVisit&&customer&&hasWishInfo?<Fold label="고객 조건" open={open.has("wish")} onToggle={()=>toggle("wish")}><dl className="space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[13px]">
    {wishMove&&wishMove!=="-"?<InfoRow label="입주">{wishMove}</InfoRow>:null}
    {conditionRows.length?<InfoRow label="조건"><span className="flex flex-wrap gap-1">{conditionRows.map(c=><Chip key={c.label} text={conditionDetailText(c)}/>)}</span></InfoRow>:null}
    {wishOptions.length?<InfoRow label="옵션"><span className="flex flex-wrap gap-1">{wishOptions.map(o=><Chip key={o} text={o}/>)}</span></InfoRow>:null}
   </dl></Fold>:null}
   {isVisit?<VisitMemoSummary schedule={item}/>:item.notes?<p className={`${TEXT} mt-1 whitespace-pre-wrap text-[13px] text-slate-600`}>{item.notes}</p>:null}
  </section>
  {!isVisit&&kind!=="other"&&(item.customerId||name||contactPhone)?<Card label={kind==="outing"?"연락처":"고객"}><div className="flex items-center gap-2"><div className="min-w-0 flex-1">
   <p className={`${TEXT} text-[15px] font-bold ${name||contactPhone?"":"text-slate-400"}`}><AgendaCustomerName name={agendaCustomerTitle(name,contactPhone)} linked={!!customer}/></p>
   {customerLines}
  </div><CallButton phone={contactPhone} who={name||"고객"}/></div></Card>:null}
  {!isVisit&&kind==="other"&&contactPhone?<Card label="연락처"><div className="flex items-center gap-2"><p className="min-w-0 flex-1 text-[15px] font-bold">{formatPhone(contactPhone)}</p><CallButton phone={contactPhone} who="연락처"/></div></Card>:null}
  {!isVisit&&location&&!locationCovered?<Card label={locationLabel}><p className={`${TEXT} text-[15px] font-bold`}>{location}</p></Card>:null}
  {!isVisit?props.map(p=>{
   const facts=visitCardFacts(p),price=visitPriceLabel(p);
   return <Card key={p.id} label={locationLabel==="장소"?"매물":locationLabel}><div className="flex items-center gap-2"><div className="min-w-0 flex-1"><p className={`${TEXT} text-[15px] font-bold leading-[22px]`}>{kind==="contract"||kind==="balance"?<VisitAddress property={p}/>:visitAddressLabel(p)}</p>{price||facts.length?<p className={`${TEXT} text-[13px] text-slate-500`}>{[price,...facts].filter(Boolean).join(" · ")}</p>:null}{p.visitExternalId&&!p.address?<p className="text-[12px] text-orange-600">정확한 주소 입력 필요</p>:null}{p.notes?<p className={`${TEXT} text-[12px] text-slate-500`}>{p.notes}</p>:null}</div>{naviOf(p)}</div></Card>;
  }):null}
  {!isVisit&&item.jointBrokerage?<Card label="공동중개"><div className="flex items-center gap-2"><div className="min-w-0 flex-1"><p className={`${TEXT} text-[15px] font-bold`}>{jointName||"상호 미입력"}</p>{jointPhone?<p className="text-[13px] text-slate-500">{formatPhone(jointPhone)}</p>:null}</div><CallButton phone={jointPhone} who={jointName||"공동중개"}/></div></Card>:null}
  {isVisit&&props.length?<ol aria-label="방문 순서" className="space-y-2">{props.map((p,index)=>{
   const info=visitPropertyInfo(p,customer),key=`info:${p.id}`,facts=visitCardFacts(p).filter(f=>f!==p.roomType);
   const hasInfo=Boolean(facts.length||info.maintenance||info.moveIn||info.conditions.length||info.options.length||info.notes);
   const summary=visitCardSummary(p,true);
   return <li key={p.id} className="rounded-[14px] border border-slate-200 bg-white px-3 py-2.5" data-visit-property={p.id}>
    <p className="text-[12px] font-semibold text-slate-500">매물 {index+1}{p.arriveTime?" · "+p.arriveTime:""}</p>
    <div className="mt-0.5 flex items-center gap-1.5">
     <div className="min-w-0 flex-1">
      <p className={`${TEXT} text-[14px] font-bold leading-snug`}><VisitAddress property={p}/></p>
      {summary?<p className={`${TEXT} mt-0.5 text-[12px] text-slate-600`}>{summary}</p>:null}
      {p.visitExternalId&&!p.address?<p className="text-[12px] text-orange-600">정확한 주소 입력 필요</p>:null}
     </div>
     {naviOf(p)}
     {visitContacts(p).length?<button type="button" aria-label={`${index+1}번째 매물 전화`} className={PHONE_BTN} onClick={()=>setCalling(p.id)}><PhoneHandsetIcon className="h-5 w-5"/></button>:null}
    </div>
    {hasInfo?<Fold label="매물 정보" open={open.has(key)} onToggle={()=>toggle(key)}><dl className="space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[13px]">
     {facts.length?<InfoRow label="규모">{facts.join(" · ")}</InfoRow>:null}
     {info.maintenance?<InfoRow label="관리비">{info.maintenance}</InfoRow>:null}
     {info.moveIn?<InfoRow label="입주">{info.moveIn}</InfoRow>:null}
     {info.conditions.length?<InfoRow label="조건"><span className="flex flex-wrap gap-1">{info.conditions.map(c=><Chip key={c.text} {...c}/>)}</span></InfoRow>:null}
     {info.options.length?<InfoRow label="옵션"><span className="flex flex-wrap gap-1">{info.options.map(o=><Chip key={o.text} {...o}/>)}</span></InfoRow>:null}
     {info.notes?<InfoRow label="메모"><span className="whitespace-pre-wrap">{info.notes}</span></InfoRow>:null}
    </dl></Fold>:null}
   </li>;
  })}</ol>:null}
  {props.length?<Link className="flex min-h-11 items-center justify-center rounded-lg bg-sky-50 p-2 text-center font-bold text-[#0E7490]" href={`/navi/${item.id}`}>현장 네비 시작</Link>:null}
  {canRegister?<Button fullWidth variant="secondary" onClick={()=>setRegisterIds(props.filter(isDirectVisitProperty).map(p=>p.id))}>내 매물 등록 확인</Button>:null}
  {callingProperty?<VisitPhoneModal property={callingProperty} onClose={()=>setCalling(null)}/>:null}
  <NaviAppModal open={modalOpen} address={pendingAddress??""} onClose={closeModal}/>
  {error?<p role="alert" className="text-orange-600 text-[13px]">{error}</p>:null}
  <div className="grid grid-cols-2 gap-2"><Button variant="secondary" disabled={busy} onClick={()=>{if(!foreign&&item.workspaceShared){setError("공유를 모두 끈 후 삭제할 수 있습니다.");return;}setDeleting(true);}}>{foreign?"숨기기":"삭제"}</Button><Button disabled={busy} onClick={()=>{if(item.visitCompleted){setEditing({item,restore:true});return;}if(foreign&&!confirmForeignTeamEdit("일정"))return;void run(async()=>{const next={...item,visitCompleted:true,updatedAt:new Date().toISOString()};await upsertSchedule(next,undefined,item);});}}>{item.visitCompleted?"복구/수정":"일정 완료"}</Button></div>
  <Modal open={deleting} dense title={foreign?"내 목록에서 숨길까요?":"일정을 영구 삭제할까요?"} onClose={()=>{if(!busy)setDeleting(false);}}><div className="grid grid-cols-2 gap-2"><Button variant="secondary" onClick={()=>setDeleting(false)}>취소</Button><Button disabled={busy} onClick={()=>void run(async()=>{await deleteSchedule(item.id);router.replace("/schedules");})}>{foreign?"숨기기":"영구 삭제"}</Button></div></Modal>
 </main>;
}
