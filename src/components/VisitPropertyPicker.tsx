"use client";
import {useMemo,useRef,useState,useEffect} from "react";
import {Modal} from "@/components/ui/Modal";
import {Button} from "@/components/ui/Button";
import {ScheduleIcon} from "@/components/ScheduleIcons";
import {TimePicker} from "@/components/TimePicker";
import {AppLoading} from "@/components/AppLoading";
import {PhoneLink,PhoneHandsetIcon} from "@/components/PhoneLink";
import {listedToScheduleProperty} from "@/components/PropertyLoadPicker";
import {useMatchAmountFilter} from "@/hooks/useMatchAmountFilter";
import {useMatchExcludes} from "@/hooks/useMatchPrefs";
import {useNetworkMatches} from "@/hooks/useNetworkMatches";
import {LOAD_TAB_LABEL,PROPERTY_LOAD_TABS,propertyLoadRow,propertyLoadTabs,propertyMatchesQuery} from "@/lib/scheduleLoadSheet";
import {networkPairKey} from "@/lib/networkMatchClient";
import {MAX_SCHEDULE_PROPERTIES} from "@/lib/constants";
import {getAuthEpoch} from "@/lib/auth";
import {addVisitSlot,assignVisitSlotTimes,externalVisitSlot,moveVisitSlot,newVisitSlot,visitAddressLabel,visitPriceLabel,visitSlotKey} from "@/lib/visitScheduleProperties";
import type {PublicNetworkProperty} from "@/lib/publicNetworkMatch";
import type {Customer,ListedProperty,Property,DealType} from "@/lib/types";

const field="w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-2 text-[13px] min-h-10";
const label="text-[12px] font-semibold text-slate-600";
type View="list"|"form";


export function VisitPropertyPicker({customer,properties,selected,startTime,userId,onClose,onConfirm,loading=false,failed=false,onRetry}:{
 customer?:Customer;properties:ListedProperty[];selected:Property[];startTime:string;userId:string|null;onClose:()=>void;onConfirm:(p:Property[])=>void;loading?:boolean;failed?:boolean;onRetry?:()=>void;
}){
 const [view,setView]=useState<View>("list");
 const [tab,setTab]=useState<"match"|"mine"|"team">(customer?"match":"mine");
 const [working,setWorking]=useState<Property[]>(selected);
 const [query,setQuery]=useState("");
 const [draft,setDraft]=useState<Property|null>(null);
 const [timeOpen,setTimeOpen]=useState(false);
 const [error,setError]=useState("");
 const [checking,setChecking]=useState<string|null>(null);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const epoch=getAuthEpoch();
 const {filter}=useMatchAmountFilter("customer",customer?.id??"");
 const {excluded}=useMatchExcludes();
 const externalAllowed=Boolean(customer&&userId&&!customer.contractCompleted&&(customer.ownerUserId||customer.createdBy)===userId);
 const external=useNetworkMatches<PublicNetworkProperty>("customer",customer?.id??"",filter,externalAllowed,userId);
 const candidates=useMemo(()=>properties.filter(p=>!p.contractCompleted&&Boolean(userId)&&((p.ownerUserId||p.createdBy)===userId||p.workspaceShared)),[properties,userId]);
 const tabLists=useMemo(()=>propertyLoadTabs({properties:candidates,customer,userId,excluded,filter}),[customer,candidates,userId,filter,excluded]);
 const displayed=tabLists[tab].filter(p=>propertyMatchesQuery(p,query));
 const networkRows=(external.matches??[]).filter(p=>!excluded.has(networkPairKey("customer",customer?.id??"",p.publicId)));
 /** 매칭 탭 숫자 = 내부 + 같은 탭의 외부 결과. 외부가 로딩/오류면 0으로 확정하지 않고 "+"를 붙인다. */
 const tabCount=(key:"match"|"mine"|"team")=>{
  const internal=tabLists[key].length;
  if(key!=="match"||!externalAllowed)return String(internal);
  return external.status==="ready"?String(internal+networkRows.length):internal+"+";
 };
 const timed=assignVisitSlotTimes(working,startTime);
 const back=()=>{setError("");if(view==="form"){setDraft(null);setView("list");}else onClose();};
 const openForm=(p:Property)=>{const scheduled=working.some(x=>x.id===p.id)?timed.find(x=>x.id===p.id):assignVisitSlotTimes([...working,p],startTime).at(-1);setDraft(scheduled??p);setView("form");setError("");};
 const toggleListed=(p:ListedProperty)=>{
  const key="listed:"+p.id;
  setWorking(items=>items.some(x=>visitSlotKey(x)===key)?items.filter(x=>visitSlotKey(x)!==key):addVisitSlot(items,listedToScheduleProperty(p)));
 };
 const toggleExternal=async(p:PublicNetworkProperty)=>{
  const key="external:"+p.publicId;
  if(working.some(x=>visitSlotKey(x)===key)){setWorking(items=>items.filter(x=>visitSlotKey(x)!==key));return;}
  if(checking||working.length>=MAX_SCHEDULE_PROPERTIES||external.status!=="ready")return;
  setChecking(p.publicId);setError("");
  try{
   const check=await external.verify(p.publicId);
   if(!mounted.current||getAuthEpoch()!==epoch)return;
   if(check!=="ok"){setError("협업매물을 확인하지 못했습니다. 다시 선택해 주세요.");return;}
   setWorking(items=>addVisitSlot(items,externalVisitSlot(p)));
  }catch{if(mounted.current)setError("협업매물을 확인하지 못했습니다.");}
  finally{if(mounted.current)setChecking(null);}
 };
 const saveDraft=()=>{
  if(!draft)return;
  if(draft.visitScheduleOnly&&!draft.visitExternalId&&!draft.address.trim()){setError("매물 주소를 입력해 주세요.");return;}
  const prepared={...draft,address:draft.address.trim(),visitContactPhone:draft.hasPartnerAgency?"":draft.visitContactPhone};
  setWorking(items=>items.some(p=>p.id===prepared.id)?items.map(p=>p.id===prepared.id?prepared:p):addVisitSlot(items,prepared));
  back();
 };
 const patch=(p:Partial<Property>)=>setDraft(d=>d?{...d,...p}:d);
 const limit=working.length>=MAX_SCHEDULE_PROPERTIES;
 const rowAction=(kind:"list"|"pen",name:string,action:()=>void,disabled=false)=><button type="button" disabled={disabled} onClick={action} className="flex min-h-10 w-full items-center gap-2 px-2 text-left text-[13px] font-semibold disabled:opacity-40"><ScheduleIcon kind={kind} className={`h-5 w-5 ${kind==="list"?"text-[#3182F6]":"text-[#0E7490]"}`}/><span className="flex-1">{name}</span><ScheduleIcon kind="chevron" className="h-4 w-4 text-slate-400"/></button>;
 const dragIndex=useRef<number|null>(null);
 return <>
  <Modal open={!timeOpen} onClose={back} dense dismissOnDrag scheduleBackDismiss title={view==="form"?(draft&&working.some(p=>p.id===draft.id)?"방문 매물 수정":"신규 방문 매물"):"방문 매물 스케줄"} showClose footer={view==="form"&&draft?<Button type="button" fullWidth onClick={saveDraft}>{working.some(x=>x.id===draft.id)?"변경 완료":"방문 매물 추가"}</Button>:<Button type="button" disabled={!!checking} fullWidth className="mt-1 !min-h-10" onClick={()=>onConfirm(working)}>선택 완료</Button>}>
   {view==="form"&&draft?<div className="space-y-1.5">
    <label className={label}>방문시간 (선택)</label>
    <button type="button" className={field+" text-left"} onClick={()=>setTimeOpen(true)}>{draft.arriveTime?draft.arriveTime+(draft.visitManualTime?"":" (자동)"):"자동 시간 배정"}</button>
    {draft.visitManualTime?<button type="button" className="text-[11px] text-slate-500" onClick={()=>patch({visitManualTime:false,arriveTime:""})}>자동으로 변경</button>:null}
    {draft.visitScheduleOnly?<>
     <label className={label} htmlFor="visit-address">매물 주소{draft.visitExternalId?" (선택)":" (필수)"}</label>
     {draft.visitExternalId?<p className="text-[11px] text-slate-500">{draft.visitPublicRegion||"공개 지역 없음"} · 정확한 주소 입력 후 네비 가능</p>:null}
     <input id="visit-address" className={field} value={draft.address} onChange={e=>patch({address:e.target.value})} placeholder="주소 직접 입력"/>
     <p className={label}>거래유형 (선택)</p>
     <div className="grid grid-cols-3 gap-1">{(["월세","전세","매매"] as DealType[]).map(deal=><button key={deal} type="button" aria-pressed={draft.dealType===deal} className={`min-h-9 rounded-lg border text-[13px] ${draft.dealType===deal?"bg-sky-50 border-sky-300 text-[#0E7490]":"border-slate-200"}`} onClick={()=>patch({dealType:draft.dealType===deal?undefined:deal,...(draft.dealType===deal?{deposit:0,visitPriceKnown:false,monthlyRent:undefined}:deal!=="월세"?{monthlyRent:undefined}:{})})}>{deal}</button>)}</div>
     {draft.dealType?<div className="grid grid-cols-2 gap-1"><label className={label}>{draft.dealType==="매매"?"매매가":"보증금"} (만원)<input type="number" min={0} className={field} value={draft.visitPriceKnown?draft.deposit:""} onChange={e=>patch({deposit:Math.max(0,Number(e.target.value)||0),visitPriceKnown:e.target.value!==""})}/></label>{draft.dealType==="월세"?<label className={label}>월세 (만원)<input type="number" min={0} className={field} value={draft.monthlyRent??""} onChange={e=>patch({monthlyRent:e.target.value===""?undefined:Math.max(0,Number(e.target.value)||0)})}/></label>:null}</div>:null}
     <p className={label}>공동중개 여부</p>
     <div className="grid grid-cols-2 gap-1">{[true,false].map(v=><button key={String(v)} type="button" disabled={!!draft.visitExternalId&&!v} aria-pressed={draft.hasPartnerAgency===v} className={`min-h-9 rounded-lg border text-[13px] ${draft.hasPartnerAgency===v?"bg-sky-50 border-sky-300 text-[#0E7490]":"border-slate-200"}`} onClick={()=>patch({hasPartnerAgency:v})}>{v?"공동중개":"일반"}</button>)}</div>
     {draft.hasPartnerAgency?<label className={label}>부동산 상호 (선택)<input className={field} value={draft.partnerAgency.name} onChange={e=>patch({partnerAgency:{...draft.partnerAgency,name:e.target.value}})}/></label>:null}
     <label className={label}>연락처 (선택)<input type="tel" className={field} value={draft.hasPartnerAgency?draft.partnerAgency.phone:draft.visitContactPhone??""} onChange={e=>draft.hasPartnerAgency?patch({partnerAgency:{...draft.partnerAgency,phone:e.target.value}}):patch({visitContactPhone:e.target.value})}/></label>
     <label className={label}>메모 (선택)<textarea rows={2} className={field} value={draft.notes??""} onChange={e=>patch({notes:e.target.value})}/></label>
    </>:<p className="text-[13px] text-slate-600">{visitAddressLabel(draft)}</p>}
    {error?<p role="alert" className="text-[12px] text-orange-600">{error}</p>:null}
   </div>:<>
    {customer?<div className="rounded-lg bg-sky-50 px-2 py-1 text-[13px] font-bold">{customer.name} <span className="text-[11px] font-normal text-slate-500">{[customer.roomType,customer.dealType].filter(Boolean).join(" · ")}</span></div>:null}
    <div role="tablist" aria-label="매물 구분" className="mt-1 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">{PROPERTY_LOAD_TABS.map(t=>{const key=t as "match"|"mine"|"team";return <button key={t} type="button" role="tab" aria-selected={tab===key} onClick={()=>setTab(key)} className={`min-h-10 rounded-lg text-[13px] font-semibold ${tab===key?"bg-white text-slate-900 shadow-sm":"text-slate-500"}`}>{LOAD_TAB_LABEL[t].property} <span className={tab===key?"text-[#3182F6]":""}>{tabCount(key)}</span></button>;})}</div>
    <input type="search" aria-label="주소·건물명 검색" className={field+" mt-1"} placeholder="주소·건물명 검색" value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="mt-1 max-h-[42vh] overflow-auto space-y-1">
     {loading&&!displayed.length?<AppLoading compact/>:failed&&!displayed.length?<div role="alert" className="text-[12px] text-slate-500">매물을 불러오지 못했습니다. <button type="button" className="text-[#0E7490] min-h-9 font-semibold" onClick={onRetry}>다시 시도</button></div>:displayed.length?displayed.map(p=>{
      const checked=working.some(x=>visitSlotKey(x)==="listed:"+p.id);
      const row=propertyLoadRow(p,userId);
      return <label key={p.id} className="flex min-h-[64px] items-center gap-2 border-b border-slate-100 px-1 py-1 text-[13px]"><input type="checkbox" checked={checked} disabled={!checked&&limit} onChange={()=>toggleListed(p)}/><span className="min-w-0 flex-1"><span className="flex min-w-0 items-center gap-1 font-bold leading-tight"><span className="min-w-0 break-words">{row.title}</span>{row.team?<span className="shrink-0 rounded bg-emerald-50 px-1 text-[10px] font-bold text-emerald-700">팀</span>:null}</span>{row.sub?<span className="mt-0.5 block break-keep break-words text-[12px] leading-tight text-slate-500">{row.sub}</span>:null}{row.price?<span className="mt-0.5 block break-words text-[13px] font-bold leading-tight">{row.price}</span>:null}{row.note?<span className="mt-0.5 block break-words text-[12px] font-semibold leading-tight text-[#3182F6]">{row.note}</span>:null}</span></label>;
     }):<p className="text-[12px] text-slate-500">해당 매물이 없습니다.</p>}
     {tab==="match"&&externalAllowed?<>
      <p className="mt-1 text-[12px] font-bold text-violet-600">협업매물 · {networkRows.length}건</p>
      {external.status==="loading"?<AppLoading compact/>:external.status==="ready"?networkRows.length?networkRows.map(p=>{
       const checked=working.some(x=>visitSlotKey(x)==="external:"+p.publicId);
       return <div key={p.publicId} className="flex items-center gap-2 border-b border-slate-100 px-1 py-1"><label className="flex min-w-0 flex-1 items-center gap-2 text-[13px] min-h-10"><input type="checkbox" checked={checked} disabled={!!checking||(!checked&&limit)} onChange={()=>void toggleExternal(p)}/><span className="min-w-0 flex-1"><span className="block font-medium">{[p.region,p.roomType].filter(Boolean).join(" ")||"협업매물"}</span><span className="block text-[11px] leading-tight text-slate-500">{visitPriceLabel(p)} <span className="text-violet-600">· {p.agency.name}</span></span></span></label>{p.agency.phone?<PhoneLink phone={p.agency.phone} className="p-2"><PhoneHandsetIcon/><span className="sr-only">중개사 전화</span></PhoneLink>:null}</div>;
      }):<p className="text-[12px] text-slate-500">조건에 맞는 협업매물이 없습니다.</p>:<p role="status" className="text-[12px] text-slate-500">협업매물을 확인할 수 없습니다.</p>}
     </>:tab==="match"&&customer?<p className="text-[11px] text-slate-500">협업매물은 진행 중인 내 고객에서 조회할 수 있습니다.</p>:null}
    </div>
    {timed.length?<div className="mt-1 border-t border-slate-200 pt-1 max-h-[24vh] overflow-auto"><p className="text-[12px] font-bold text-slate-600">방문 순서 · {timed.length}/{MAX_SCHEDULE_PROPERTIES}</p>{timed.map((p,i)=><div key={p.id} data-visit-slot={i} className="flex items-center gap-1 border-b border-slate-100 py-0.5 text-[12px]">
     <button type="button" aria-label={`${i+1}번 방문 순서 드래그`} className="touch-none p-2 text-slate-400" onPointerDown={e=>{dragIndex.current=i;e.currentTarget.setPointerCapture(e.pointerId);}} onPointerUp={e=>{const from=dragIndex.current;dragIndex.current=null;const target=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-visit-slot]");if(from!==null&&target)setWorking(items=>moveVisitSlot(items,from,Number(target.dataset.visitSlot)));}} onPointerCancel={()=>{dragIndex.current=null;}}><ScheduleIcon kind="grip" className="h-4 w-4"/></button>
     <button type="button" className="min-w-0 flex-1 text-left" onClick={()=>openForm(p)}><span className="font-bold text-[#3182F6]">{p.arriveTime||"시간 미정"} </span>{visitAddressLabel(p)}{p.visitExternalId&&!p.address?<span className="text-orange-600"> · 주소 미정</span>:null}</button>
     <button type="button" aria-label="위로 이동" disabled={i===0} className="p-1 text-slate-500 disabled:opacity-30" onClick={()=>setWorking(items=>moveVisitSlot(items,i,i-1))}>↑</button><button type="button" aria-label="아래로 이동" disabled={i===timed.length-1} className="p-1 text-slate-500 disabled:opacity-30" onClick={()=>setWorking(items=>moveVisitSlot(items,i,i+1))}>↓</button><button type="button" aria-label="방문 매물 제거" className="p-2 text-slate-500" onClick={()=>setWorking(items=>items.filter(x=>x.id!==p.id))}>×</button>
    </div>)}</div>:null}
    {error?<p role="alert" className="text-[12px] text-orange-600">{error}</p>:null}
    <div className="mt-1 rounded-lg border border-slate-100 bg-white divide-y divide-slate-100">{rowAction("pen","신규 매물 입력",()=>openForm(newVisitSlot()),limit)}</div>
   </>}
  </Modal>
  {draft?<TimePicker hideTrigger controlledOpen={timeOpen} onOpenChange={setTimeOpen} value={draft.arriveTime||startTime||"09:00"} label="방문시간" minHour={0} allowNoon minuteStep={1} onChange={value=>{patch({arriveTime:value,visitManualTime:true});setTimeOpen(false);}}/>:null}
 </>;
}
