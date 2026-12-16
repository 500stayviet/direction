"use client";
import {useState} from "react";
import Link from "next/link";
import {useNaviLaunch} from "@/hooks/useNaviLaunch";
import {NaviAppModal} from "@/components/NaviAppModal";
import {visitAddressLabel,visitCanNavigate,visitContact,visitPriceLabel} from "@/lib/visitScheduleProperties";
import {useRouter} from "next/navigation";
import {ScheduleAgendaComposer} from "@/components/ScheduleAgendaComposer";
import {PhoneLink} from "@/components/PhoneLink";
import {PageHeader} from "@/components/ui/PageHeader";
import {Button} from "@/components/ui/Button";
import {Modal} from "@/components/ui/Modal";
import {TeamShareChip} from "@/components/SiteShareUi";
import {useCustomersList} from "@/hooks/useEntityList";
import {agendaLabel,agendaJointBrokerageLabel,agendaCustomerCondition} from "@/lib/scheduleAgenda";
import {isForeignTeamItem,confirmForeignTeamEdit} from "@/lib/teamActionGuard";
import {peekCurrentUser} from "@/lib/auth";
import {deleteSchedule,setScheduleWorkspaceShared,upsertSchedule} from "@/lib/storage";
import type {Schedule} from "@/lib/types";

export function ScheduleAgendaDetail({schedule,restore=false}:{schedule:Schedule;restore?:boolean}){
 const router=useRouter(),{items:customers}=useCustomersList();
 const {launch,pendingAddress,modalOpen,closeModal}=useNaviLaunch();
 const [item,setItem]=useState(schedule),[editing,setEditing]=useState(restore),[deleting,setDeleting]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const customer=customers.find(c=>c.id===item.customerId);
 const foreign=isForeignTeamItem(item.createdBy,peekCurrentUser()?.id);
 const run=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError("");try{await action();}catch(e){setError(e instanceof Error?e.message:"처리하지 못했습니다.");}finally{setBusy(false);}};
 if(editing)return <ScheduleAgendaComposer existing={item} restore={restore||!!item.visitCompleted} onCancel={()=>setEditing(false)} onSaved={s=>{setItem(s);setEditing(false);}}/>;
 return <main className="space-y-2">
  <PageHeader title="일정 상세" titlePlacement="below" backHref="/schedules" right={<button onClick={()=>setEditing(true)} className="text-[#3182F6] font-bold text-sm">수정</button>}/>
  <div className="rounded-xl border bg-white p-3 space-y-2 text-[13px]">
   <div className="flex items-center justify-between gap-2"><h2 className="font-bold text-[16px]">{agendaLabel(item,customers.find(c=>c.id===item.customerId)?.name)}</h2>{item.workspaceId?<TeamShareChip shared={!!item.workspaceShared} locked={foreign} done={!!item.visitCompleted} disabled={busy} tone="quiet" onToggle={()=>void run(async()=>{const updated=await setScheduleWorkspaceShared(item.id,!item.workspaceShared);if(updated)setItem(updated);})}/>:null}</div>
   <p className="font-semibold">{item.visitDate} {item.visitTime}</p>
   {item.visitCompleted?<p className="text-slate-500">완료된 일정</p>:null}
   {customer?.phone?<PhoneLink phone={customer.phone}/>:null}
   {item.scheduleKind==="visit"||!item.scheduleKind?<>{agendaCustomerCondition(customer)?<p>희망 조건: {agendaCustomerCondition(customer)}</p>:null}<p>방문 매물 {item.properties.length?`${item.properties.length}곳`:"미등록"}</p></>:null}
   {agendaJointBrokerageLabel(item)?<p className="text-[#0E7490] break-words">{agendaJointBrokerageLabel(item)}</p>:null}
   {item.location?<p>장소: {item.location}</p>:null}
   {item.notes?<p className="whitespace-pre-wrap break-words">{item.notes}</p>:null}
   {item.properties.map(p=><div key={p.id} className="border-t pt-1 flex gap-1 items-center"><div className="flex-1 min-w-0"><p><span className="font-bold text-[#3182F6]">{p.arriveTime||""}</span> · {visitAddressLabel(p)}</p>{visitPriceLabel(p)?<p className="text-[11px] text-slate-500">{visitPriceLabel(p)}</p>:null}{p.hasPartnerAgency?<p className="text-[11px] text-slate-500">공동중개 {p.partnerAgency.name}</p>:null}{p.visitExternalId&&!p.address?<p className="text-[11px] text-orange-600">정확한 주소 입력 필요</p>:null}{p.notes?<p className="text-[11px] text-slate-500 break-words">{p.notes}</p>:null}</div>{visitContact(p)?<PhoneLink phone={visitContact(p)}/>:null}<button type="button" disabled={!visitCanNavigate(p)} className="min-h-9 rounded-md px-2 text-[#3182F6] disabled:text-slate-300" onClick={()=>launch(p.address)}>네비</button></div>)}
   {item.properties.length?<Link className="block rounded-lg bg-sky-50 p-2 text-center text-[#0E7490] font-bold" href={`/navi/${item.id}`}>현장 네비 시작</Link>:null}
  </div>
  <NaviAppModal open={modalOpen} address={pendingAddress??""} onClose={closeModal}/>
  {error?<p role="alert" className="text-orange-600 text-[13px]">{error}</p>:null}
  <div className="grid grid-cols-2 gap-2"><Button variant="secondary" disabled={busy} onClick={()=>{if(!foreign&&item.workspaceShared){setError("공유를 모두 끈 후 삭제할 수 있습니다.");return;}setDeleting(true);}}>{foreign?"숨기기":"삭제"}</Button><Button disabled={busy} onClick={()=>{if(item.visitCompleted){setEditing(true);return;}if(foreign&&!confirmForeignTeamEdit("일정"))return;void run(async()=>{const next={...item,visitCompleted:true,updatedAt:new Date().toISOString()};await upsertSchedule(next);setItem(next);});}}>{item.visitCompleted?"복구/수정":"일정 완료"}</Button></div>
  <Modal open={deleting} dense title={foreign?"내 목록에서 숨길까요?":"일정을 영구 삭제할까요?"} onClose={()=>{if(!busy)setDeleting(false);}}><div className="grid grid-cols-2 gap-2"><Button variant="secondary" onClick={()=>setDeleting(false)}>취소</Button><Button disabled={busy} onClick={()=>void run(async()=>{await deleteSchedule(item.id);router.replace("/schedules");})}>{foreign?"숨기기":"영구 삭제"}</Button></div></Modal>
 </main>;
}
