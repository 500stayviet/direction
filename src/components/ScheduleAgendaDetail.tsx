"use client";
import {useState} from "react";
import type {ReactNode} from "react";
import Link from "next/link";
import {useNaviLaunch} from "@/hooks/useNaviLaunch";
import {NaviAppModal} from "@/components/NaviAppModal";
import {visitAddressLabel,visitCanNavigate,visitCardFacts,visitContact,visitPriceLabel,visitPropertyInfo} from "@/lib/visitScheduleProperties";
import {useRouter} from "next/navigation";
import {ScheduleAgendaComposer} from "@/components/ScheduleAgendaComposer";
import {PhoneHandsetIcon,PhoneLink} from "@/components/PhoneLink";
import {PageHeader} from "@/components/ui/PageHeader";
import {Button} from "@/components/ui/Button";
import {Modal} from "@/components/ui/Modal";
import {TeamShareChip} from "@/components/SiteShareUi";
import {useCustomersList} from "@/hooks/useEntityList";
import {agendaCustomerCondition,agendaSubject,cleanJointBrokerageName,formatAgendaPickerDateTime,SCHEDULE_CHIP,SCHEDULE_LABEL,SCHEDULE_SHORT_LABEL,scheduleKindOf} from "@/lib/scheduleAgenda";
import {conditionDetailText,customerListConditions} from "@/lib/listCardPresentation";
import {formatPhone,getCustomerMoveInListLabel} from "@/lib/format";
import {isForeignTeamItem,confirmForeignTeamEdit} from "@/lib/teamActionGuard";
import {peekCurrentUser} from "@/lib/auth";
import {deleteSchedule,setScheduleWorkspaceShared,upsertSchedule} from "@/lib/storage";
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

export function ScheduleAgendaDetail({schedule,restore=false}:{schedule:Schedule;restore?:boolean}){
 const router=useRouter(),{items:customers}=useCustomersList();
 const {launch,pendingAddress,modalOpen,closeModal}=useNaviLaunch();
 const [item,setItem]=useState(schedule),[editing,setEditing]=useState(restore),[deleting,setDeleting]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [open,setOpen]=useState<ReadonlySet<string>>(new Set());
 const toggle=(key:string)=>setOpen(prev=>{const next=new Set(prev);if(next.has(key))next.delete(key);else next.add(key);return next;});
 const customer=customers.find(c=>c.id===item.customerId);
 const foreign=isForeignTeamItem(item.createdBy,peekCurrentUser()?.id);
 const run=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError("");try{await action();}catch(e){setError(e instanceof Error?e.message:"처리하지 못했습니다.");}finally{setBusy(false);}};
 if(editing)return <ScheduleAgendaComposer existing={item} restore={restore||!!item.visitCompleted} onCancel={()=>{setOpen(new Set());setEditing(false);}} onSaved={s=>{setItem(s);setOpen(new Set());setEditing(false);}}/>;
 const kind=scheduleKindOf(item),isVisit=kind==="visit",chip=SCHEDULE_CHIP[kind],props=item.properties??[];
 // 등록 고객은 고객 레코드의 번호를 그때그때 보여 주고, 직접 입력한 고객·임장·기타만 일정에 저장된 번호를 쓴다.
 const contactPhone=item.customerId?customer?.phone?.trim()??"":item.contactPhone?.trim()??"";
 const name=customer?.name||item.guestName?.trim()||"";
 const wish=agendaCustomerCondition(customer);
 const visitDate=item.visitDate??"",visitTime=item.visitTime??"";
 const when=(visitDate?formatAgendaPickerDateTime(visitDate,visitTime):"")||[visitDate,visitTime].filter(Boolean).join(" ");
 const partners=props.filter(p=>p.hasPartnerAgency);
 const partnerNames=[...new Set(partners.map(p=>p.partnerAgency.name?.trim()).filter(Boolean))];
 const jointName=cleanJointBrokerageName(item.jointBrokerageName),jointPhone=item.jointBrokeragePhone?.trim()??"";
 const locationLabel=LOCATION_LABEL[kind]??"장소";
 const location=item.location?.trim()??"";
 const locationCovered=!location||props.some(p=>visitAddressLabel(p).includes(location));
 const conditionRows=customer?customerListConditions(customer).flat():[],wishOptions=customer?.preferredOptions??[],wishMove=customer?getCustomerMoveInListLabel(customer):"";
 const hasWishInfo=Boolean(conditionRows.length||wishOptions.length||(wishMove&&wishMove!=="-"));
 const naviOf=(p:typeof props[number])=><button type="button" disabled={!visitCanNavigate(p)} className={NAVI_BTN} onClick={()=>launch(p.address)}>네비<span className="sr-only"> {visitAddressLabel(p)}</span></button>;
 return <main className="space-y-2">
  <PageHeader title="일정 상세" titlePlacement="below" backHref="/schedules" right={<button onClick={()=>setEditing(true)} className="text-[#3182F6] font-bold text-sm">수정</button>}/>
  <section className="rounded-xl border border-slate-200 bg-white p-3" data-schedule-summary>
   <div className="flex items-start gap-2">
    <div className="min-w-0 flex-1 space-y-1">
     <div className="flex items-start gap-1.5"><span className="mt-[2px] inline-flex h-5 min-w-8 shrink-0 items-center justify-center rounded-[5px] px-1.5 text-[11px] font-bold" style={{backgroundColor:chip.bg,color:chip.fg}} title={SCHEDULE_LABEL[kind]}>{SCHEDULE_SHORT_LABEL[kind]}</span><h2 className={`${TEXT} text-[16px] font-bold leading-[24px]`}>{agendaSubject(item,customer?.name)}</h2></div>
     <p className="text-[14px] font-semibold text-[#243B56]">{when}{isVisit?` · ${props.length?`${props.length}곳`:"매물 미등록"}`:""}{item.visitCompleted?" · 완료된 일정":""}</p>
     {isVisit&&(contactPhone||wish)?<p className={`${TEXT} text-[13px] text-slate-500`}>{[contactPhone?formatPhone(contactPhone):"",wish?`희망 ${wish}`:""].filter(Boolean).join(" · ")}</p>:null}
     {isVisit&&partners.length?<p className={`${TEXT} text-[13px] text-[#077361]`}>공동중개{partnerNames.length?` ${partnerNames.join(", ")}`:""} {partners.length}곳</p>:null}
    </div>
    <div className="flex shrink-0 flex-col items-end gap-1">{item.workspaceId?<TeamShareChip shared={!!item.workspaceShared} locked={foreign} done={!!item.visitCompleted} disabled={busy} tone="quiet" onToggle={()=>void run(async()=>{const updated=await setScheduleWorkspaceShared(item.id,!item.workspaceShared);if(updated)setItem(updated);})}/>:null}{isVisit?<CallButton phone={contactPhone} who={name||"고객"}/>:null}</div>
   </div>
   {isVisit&&customer&&hasWishInfo?<Fold label="고객 조건" open={open.has("wish")} onToggle={()=>toggle("wish")}><dl className="space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[13px]">
    {wishMove&&wishMove!=="-"?<InfoRow label="입주">{wishMove}</InfoRow>:null}
    {conditionRows.length?<InfoRow label="조건"><span className="flex flex-wrap gap-1">{conditionRows.map(c=><Chip key={c.label} text={conditionDetailText(c)}/>)}</span></InfoRow>:null}
    {wishOptions.length?<InfoRow label="옵션"><span className="flex flex-wrap gap-1">{wishOptions.map(o=><Chip key={o} text={o}/>)}</span></InfoRow>:null}
   </dl></Fold>:null}
   {item.notes?<p className={`${TEXT} mt-1 whitespace-pre-wrap text-[13px] text-slate-600`}>{item.notes}</p>:null}
  </section>
  {!isVisit&&(name||contactPhone)&&kind!=="other"?<Card label={kind==="outing"?"연락처":"고객"}><div className="flex items-center gap-2"><div className="min-w-0 flex-1">{name?<p className={`${TEXT} text-[15px] font-bold`}>{name}</p>:null}{contactPhone||wish?<p className={`${TEXT} text-[13px] text-slate-500`}>{[contactPhone?formatPhone(contactPhone):"",wish?`희망 ${wish}`:""].filter(Boolean).join(" · ")}</p>:null}</div><CallButton phone={contactPhone} who={name||"고객"}/></div></Card>:null}
  {!isVisit&&kind==="other"&&contactPhone?<Card label="연락처"><div className="flex items-center gap-2"><p className="min-w-0 flex-1 text-[15px] font-bold">{formatPhone(contactPhone)}</p><CallButton phone={contactPhone} who="연락처"/></div></Card>:null}
  {!isVisit&&location&&!locationCovered?<Card label={locationLabel}><p className={`${TEXT} text-[15px] font-bold`}>{location}</p></Card>:null}
  {!isVisit?props.map(p=>{
   const facts=visitCardFacts(p),price=visitPriceLabel(p);
   return <Card key={p.id} label={locationLabel==="장소"?"매물":locationLabel}><div className="flex items-center gap-2"><div className="min-w-0 flex-1"><p className={`${TEXT} text-[15px] font-bold leading-[22px]`}>{visitAddressLabel(p)}</p>{price||facts.length?<p className={`${TEXT} text-[13px] text-slate-500`}>{[price,...facts].filter(Boolean).join(" · ")}</p>:null}{p.visitExternalId&&!p.address?<p className="text-[12px] text-orange-600">정확한 주소 입력 필요</p>:null}{p.notes?<p className={`${TEXT} text-[12px] text-slate-500`}>{p.notes}</p>:null}</div>{naviOf(p)}</div></Card>;
  }):null}
  {!isVisit&&item.jointBrokerage?<Card label="공동중개"><div className="flex items-center gap-2"><div className="min-w-0 flex-1"><p className={`${TEXT} text-[15px] font-bold`}>{jointName||"상호 미입력"}</p>{jointPhone?<p className="text-[13px] text-slate-500">{formatPhone(jointPhone)}</p>:null}</div><CallButton phone={jointPhone} who={jointName||"공동중개"}/></div></Card>:null}
  {isVisit&&location&&!locationCovered?<Card label="장소"><p className={`${TEXT} text-[15px] font-bold`}>{location}</p></Card>:null}
  {isVisit&&props.length?<Card label="방문 순서"><ol className="divide-y divide-slate-200">{props.map((p,index)=>{
   const phone=visitContact(p),facts=visitCardFacts(p),price=visitPriceLabel(p),info=visitPropertyInfo(p,customer),key=`info:${p.id}`;
   const hasInfo=Boolean(info.maintenance||info.moveIn||info.conditions.length||info.options.length||info.notes);
   const head=[p.arriveTime?<span key="t" className="text-[15px] font-bold text-[#3182F6]">{p.arriveTime}</span>:null,<span key="n" className="text-[12px] text-slate-500">{index+1}번째</span>].filter(Boolean);
   return <li key={p.id} className="py-2 first:pt-0 last:pb-0" data-visit-property={p.id}>
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">{head.map((node,i)=><span key={i} className="inline-flex items-center gap-1.5">{i?<span aria-hidden className="text-slate-400">·</span>:null}{node}</span>)}{p.hasPartnerAgency?<span className={`${TEXT} rounded-md bg-emerald-50 px-1.5 py-0.5 text-[12px] font-semibold text-[#077361]`}>공동중개{p.partnerAgency.name?` · ${p.partnerAgency.name}`:""}</span>:null}</div>
    <div className="mt-0.5 flex items-center gap-2"><div className="min-w-0 flex-1"><p className={`${TEXT} text-[15px] font-bold leading-[22px]`}>{visitAddressLabel(p)}</p>{price?<p className={`${TEXT} text-[13px] text-slate-600`}>{price}</p>:null}{facts.length?<p className={`${TEXT} text-[13px] text-slate-500`}>{facts.join(" · ")}</p>:null}{p.visitExternalId&&!p.address?<p className="text-[12px] text-orange-600">정확한 주소 입력 필요</p>:null}</div><CallButton phone={phone} who={`${index+1}번째 매물`}/>{naviOf(p)}</div>
    {hasInfo?<Fold label="매물 정보" open={open.has(key)} onToggle={()=>toggle(key)}><dl className="space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[13px]">
     {info.maintenance?<InfoRow label="관리비">{info.maintenance}</InfoRow>:null}
     {info.moveIn?<InfoRow label="입주">{info.moveIn}</InfoRow>:null}
     {info.conditions.length?<InfoRow label="조건"><span className="flex flex-wrap gap-1">{info.conditions.map(c=><Chip key={c.text} {...c}/>)}</span></InfoRow>:null}
     {info.options.length?<InfoRow label="옵션"><span className="flex flex-wrap gap-1">{info.options.map(o=><Chip key={o.text} {...o}/>)}</span></InfoRow>:null}
     {info.notes?<InfoRow label="메모"><span className="whitespace-pre-wrap">{info.notes}</span></InfoRow>:null}
    </dl></Fold>:null}
   </li>;
  })}</ol></Card>:null}
  {props.length?<Link className="flex min-h-11 items-center justify-center rounded-lg bg-sky-50 p-2 text-center font-bold text-[#0E7490]" href={`/navi/${item.id}`}>현장 네비 시작</Link>:null}
  <NaviAppModal open={modalOpen} address={pendingAddress??""} onClose={closeModal}/>
  {error?<p role="alert" className="text-orange-600 text-[13px]">{error}</p>:null}
  <div className="grid grid-cols-2 gap-2"><Button variant="secondary" disabled={busy} onClick={()=>{if(!foreign&&item.workspaceShared){setError("공유를 모두 끈 후 삭제할 수 있습니다.");return;}setDeleting(true);}}>{foreign?"숨기기":"삭제"}</Button><Button disabled={busy} onClick={()=>{if(item.visitCompleted){setEditing(true);return;}if(foreign&&!confirmForeignTeamEdit("일정"))return;void run(async()=>{const next={...item,visitCompleted:true,updatedAt:new Date().toISOString()};await upsertSchedule(next);setItem(next);});}}>{item.visitCompleted?"복구/수정":"일정 완료"}</Button></div>
  <Modal open={deleting} dense title={foreign?"내 목록에서 숨길까요?":"일정을 영구 삭제할까요?"} onClose={()=>{if(!busy)setDeleting(false);}}><div className="grid grid-cols-2 gap-2"><Button variant="secondary" onClick={()=>setDeleting(false)}>취소</Button><Button disabled={busy} onClick={()=>void run(async()=>{await deleteSchedule(item.id);router.replace("/schedules");})}>{foreign?"숨기기":"영구 삭제"}</Button></div></Modal>
 </main>;
}
