"use client";
import {useMemo,useRef,useState,useEffect} from "react";
import {Modal} from "@/components/ui/Modal";
import {Button} from "@/components/ui/Button";
import {TimePicker} from "@/components/TimePicker";
import {DatePicker} from "@/components/DatePicker";
import {AppLoading} from "@/components/AppLoading";
import {PhoneLink,PhoneHandsetIcon} from "@/components/PhoneLink";
import {listedToScheduleProperty} from "@/components/PropertyLoadPicker";
import {useMatchAmountFilter} from "@/hooks/useMatchAmountFilter";
import {useMatchExcludes} from "@/hooks/useMatchPrefs";
import {useVisitNetworkProperties} from "@/hooks/useScheduleNetworkProperties";
import {LOAD_TAB_LABEL,PROPERTY_LOAD_TABS,propertyLoadTabs,propertyMatchesQuery} from "@/lib/scheduleLoadSheet";
import {MAX_SCHEDULE_PROPERTIES,PROPERTY_OPTIONS,bathroomCountOptionsForType,roomCountOptionsForType} from "@/lib/constants";
import {formatMoney,formatMoveInRange} from "@/lib/format";
import {VisitPropertyRegistration} from "@/components/VisitPropertyRegistration";
import { PublicLoadRow, RecommendedHeading, noMatchText } from "./ScheduleLoadRow";
import { PropertyListCard } from "@/components/PropertyListCard";
import {isDirectVisitProperty,type VisitRegistrationChoice} from "@/lib/visitPropertyRegistration";
import {getAuthEpoch} from "@/lib/auth";
import {addVisitSlot,assignVisitSlotTimes,externalVisitSlot,newVisitSlot,visitAddressLabel,visitBadge,visitDirectFields,visitDealChangePatch,visitDirectPrepare,visitPriceLabel,visitSlotKey} from "@/lib/visitScheduleProperties";
import type {PublicNetworkProperty} from "@/lib/publicNetworkMatch";
import type {Customer,ListedProperty,Property,DealType,RoomType} from "@/lib/types";

const field="w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-2 text-[13px] min-h-10";
const label="text-[12px] font-semibold text-slate-600";
const MAIN_TYPES:RoomType[]=["원룸","투룸","3룸+","오피스텔","아파트"];
const OTHER_TYPES:RoomType[]=["상가","사무실","토지","건물"];

function Seg<T extends string>({name,options,value,onChange,disabled=[]}:{name:string;options:{value:T;label:string}[];value:T|"";onChange:(v:T)=>void;disabled?:T[]}){
 return <div role="group" aria-label={name} className="grid gap-1.5" style={{gridTemplateColumns:`repeat(${options.length},minmax(0,1fr))`}}>
  {options.map(o=><button key={o.value} type="button" aria-pressed={value===o.value} disabled={disabled.includes(o.value)} onClick={()=>onChange(o.value)} className={`min-h-[34px] border min-w-0 break-keep rounded-lg px-1 text-[13px] font-semibold disabled:opacity-40 ${value===o.value?"border-[#3182F6] bg-sky-50 text-[#1D62C9]":"border-transparent bg-slate-100 text-slate-500"}`}>{o.label}</button>)}
 </div>;
}
function Row({name,suffix,children}:{name:string;suffix?:string;children:React.ReactNode}){
 const wide=["보증금","매매가","월세","임차인 연락처","임대인 연락처","상호","연락처"].includes(name);
 return <label className="flex min-h-9 min-w-0 items-center gap-2 rounded-xl bg-slate-100 px-2.5 text-[13px]"><span className={`shrink-0 text-[12px] text-slate-500 ${wide?"w-20":""}`}>{name}</span>{children}{suffix?<span className="shrink-0 text-[12px] text-slate-500">{suffix}</span>:null}</label>;
}
const bare="min-w-0 flex-1 bg-transparent text-[13px] min-h-9 font-semibold outline-none placeholder:font-normal placeholder:text-slate-400";

export function VisitPropertyPicker({customer,defaultDealType,properties,selected,startTime,userId,mode,editId,registrationIds,onClose,onConfirm,loading=false,failed=false,onRetry}:{
 customer?:Customer;/** 직접 입력 새 매물의 거래 종류 기본값(고객이 원하는 거래 종류) */defaultDealType?:DealType;properties:ListedProperty[];selected:Property[];startTime:string;userId:string|null;
 /** load: 불러오기 시트(매칭·내 매물·팀 공유) / direct: 직접 입력·수정 시트 */
 mode:"load"|"direct";
 /** direct에서 기존 방문 매물을 고칠 때 그 id */
 editId?:string;
 registrationIds?:readonly string[];
 onClose:()=>void;onConfirm:(p:Property[],choice?:VisitRegistrationChoice)=>void;loading?:boolean;failed?:boolean;onRetry?:()=>void;
}){
 const [tab,setTab]=useState<"match"|"mine">(customer?"match":"mine");
 const [working,setWorking]=useState<Property[]>(selected);
 const [query,setQuery]=useState("");
 const previewAuto=(d:Property)=>{
  const cleared={...d,visitManualTime:false,arriveTime:""};
  const base=selected.some(x=>x.id===d.id)?selected.map(x=>x.id===d.id?cleared:x):[...selected,cleared];
  return assignVisitSlotTimes(base,startTime).find(x=>x.id===d.id)?.arriveTime??"";
 };
 const [draft,setDraft]=useState<Property|null>(()=>{
  if(mode!=="direct")return null;
  const old=editId?selected.find(p=>p.id===editId):undefined;
  if(old)return assignVisitSlotTimes(selected,startTime).find(p=>p.id===old.id)??old;
  const fresh=newVisitSlot();
  const deal=customer?.dealType??defaultDealType;
  const withDeal=deal==="월세"||deal==="전세"||deal==="매매"?{...fresh,dealType:deal}:fresh;
  return {...withDeal,arriveTime:previewAuto(withDeal)};
 });
 const [register,setRegister]=useState(()=>Boolean(editId&&registrationIds?.includes(editId)));
 const eligible=Boolean(registrationIds&&userId&&draft&&isDirectVisitProperty(draft));
 const [timeOpen,setTimeOpen]=useState(false);
 // 상세 정보는 열 때마다 접힌 상태로 시작한다(펼침 상태를 저장하지 않음).
 const [detailOpen,setDetailOpen]=useState(false);
 const [moreTypes,setMoreTypes]=useState(()=>Boolean(draft?.roomType&&OTHER_TYPES.includes(draft.roomType)));
 const [error,setError]=useState("");
 const [checking,setChecking]=useState<string|null>(null);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const epoch=getAuthEpoch();
 const {filter}=useMatchAmountFilter("customer",customer?.id??"");
 const {excluded}=useMatchExcludes();
 const {externalAllowed,external,networkRows}=useVisitNetworkProperties(mode==="load",customer,userId,filter,excluded);
 const candidates=useMemo(()=>properties.filter(p=>!p.contractCompleted&&Boolean(userId)&&((p.ownerUserId||p.createdBy)===userId||p.workspaceShared)),[properties,userId]);
 const tabLists=useMemo(()=>propertyLoadTabs({properties:candidates,customer,userId,excluded,filter}),[customer,candidates,userId,filter,excluded]);
 const displayed=tabLists[tab].filter(p=>propertyMatchesQuery(p,query));
 /** 매칭 탭 숫자 = 내부 + 같은 탭의 외부 결과. 외부가 로딩/오류면 0으로 확정하지 않고 "+"를 붙인다. */
 const tabCount=(key:"match"|"mine")=>{
  const internal=tabLists[key].length;
  if(key!=="match"||!externalAllowed)return String(internal);
  return external.status==="ready"?String(internal+networkRows.length):internal+"+";
 };
 const toggleListed=(p:ListedProperty)=>{
  const key="listed:"+p.id;
  setWorking(items=>items.some(x=>visitSlotKey(x)===key)?items.filter(x=>visitSlotKey(x)!==key):addVisitSlot(items,{...listedToScheduleProperty(p),visitManualTime:false}));
 };
 // 주소 검색: 누를 때만 기존 /api/geocode를 한 번 호출. 결과는 선택 전까지 주소를 바꾸지 않는다.
 const [geo,setGeo]=useState<{state:"idle"|"loading"|"found"|"none"|"error";name:string}>({state:"idle",name:""});
 const geoSeq=useRef(0);
 const geoAbort=useRef<AbortController|null>(null);
 const resetGeo=()=>{geoSeq.current++;geoAbort.current?.abort();geoAbort.current=null;setGeo(g=>g.state==="idle"?g:{state:"idle",name:""});};
 useEffect(()=>()=>{geoSeq.current++;geoAbort.current?.abort();},[]);
 const searchAddress=async(q:string)=>{
  const text=q.trim();
  if(!text||geo.state==="loading")return;
  const seq=++geoSeq.current;
  const ctl=new AbortController();geoAbort.current=ctl;
  setGeo({state:"loading",name:""});
  try{
   const res=await fetch("/api/geocode?q="+encodeURIComponent(text),{signal:ctl.signal});
   if(!mounted.current||seq!==geoSeq.current)return;
   if(res.status===404){setGeo({state:"none",name:""});return;}
   if(!res.ok)throw new Error("geocode");
   const data=(await res.json()) as {name?:unknown};
   if(!mounted.current||seq!==geoSeq.current)return;
   const name=typeof data.name==="string"?data.name.trim():"";
   setGeo(name?{state:"found",name}:{state:"none",name:""});
  }catch{
   if(mounted.current&&seq===geoSeq.current)setGeo({state:"error",name:""});
  }finally{if(seq===geoSeq.current)geoAbort.current=null;}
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
  const exists=selected.some(p=>p.id===draft.id);
  if(!exists&&selected.length>=MAX_SCHEDULE_PROPERTIES){setError(`방문 매물은 최대 ${MAX_SCHEDULE_PROPERTIES}곳까지 넣을 수 있어요.`);return;}
  // 전환 전에 잠시 입력한 다른 쪽의 연락처는 저장하지 않는다. 기존 원본 번호는 그대로 둔다.
  const prior=selected.find(p=>p.id===draft.id);
  const prepared=draft.visitScheduleOnly?visitDirectPrepare({
   ...draft,
   ...(visitBadge(draft)==="공동중개"?{hasPartnerAgency:true,visitContactPhone:prior?.visitContactPhone,visitLandlordPhone:prior?.visitLandlordPhone}
    :{partnerAgency:prior?.partnerAgency??{name:"",phone:"",dong:""}}),
  }):draft;
  onConfirm(exists?selected.map(p=>p.id===prepared.id?prepared:p):addVisitSlot(selected,prepared),
   eligible?{id:prepared.id,checked:register}:undefined);
 };
 const patch=(p:Partial<Property>)=>setDraft(d=>d?{...d,...p}:d);
 const closeSheet=()=>{resetGeo();onClose();};
 const limit=working.length>=MAX_SCHEDULE_PROPERTIES;
 const num=(v:string)=>v===""?undefined:Math.max(0,Number(v)||0);

 const renderForm=(d:Property)=>{
  const f=visitDirectFields(d);
  const slotOnly=Boolean(d.visitScheduleOnly);
  const moveMode=d.moveInVacant?"now":d.moveInNegotiable?"neg":d.moveInSingle?"date":"";
  const clearMove={moveInVacant:false,moveInNegotiable:false,moveInSingle:false,moveInFrom:"",moveInTo:"",moveInDate:""};
  const setType=(t:RoomType)=>{
   const next=d.roomType===t?undefined:t;
   patch({roomType:next,roomCount:next==="투룸"?2:next&&d.roomCount&&roomCountOptionsForType(next).includes(String(d.roomCount))?d.roomCount:undefined});
  };
  const condition=(name:string,show:boolean,value:string|boolean|undefined,yes:string,no:string,yesValue:string|boolean,noValue:string|boolean,set:(v:string|boolean|undefined)=>void)=>show?<div key={name} className="flex min-w-0 items-center gap-2"><span className="w-14 shrink-0 text-[12px] text-slate-500">{name}</span><div className="grid min-w-0 flex-1 grid-cols-2 gap-1">{([[yes,yesValue],[no,noValue]] as const).map(([text,v])=><button key={text} type="button" aria-label={`${name} ${text}`} aria-pressed={value===v} onClick={()=>set(value===v?undefined:v)} className={`min-h-10 rounded-lg border text-[13px] font-semibold ${value===v?"border-[#3182F6] bg-sky-50 text-[#1D62C9]":"border-transparent bg-slate-100 text-slate-500"}`}>{text}</button>)}</div></div>:null;
  const conditionRows=[
   condition("대출",f.loan,d.loanAvailable,"가능","불가","유","무",v=>patch({loanAvailable:v as Property["loanAvailable"]})),
   condition("보증보험",f.insurance,d.insuranceType,"가능","불가","유","무",v=>patch({insuranceType:v as string|undefined})),
   condition("주차",f.parking,d.parkingType,"가능","불가","유","무",v=>patch({parkingType:v as Property["parkingType"]})),
   condition("엘베",f.elevator,d.elevator,"있음","없음",true,false,v=>patch({elevator:v as boolean|undefined})),
  ].filter(Boolean);
  return <div className="space-y-2.5">
   <section className="space-y-1">
    <p className={label}>방문 시간</p>
    <Seg name="방문 시간 방식" value={d.visitManualTime?"manual":"auto"} options={[{value:"auto",label:"자동 배정"},{value:"manual",label:"직접 선택"}]} onChange={v=>v==="auto"?patch({visitManualTime:false,arriveTime:previewAuto(d)}):setTimeOpen(true)}/>
    <p className="text-[12px] font-semibold text-[#1D62C9]">{d.visitManualTime?d.arriveTime:"자동 "+(d.arriveTime||"")}</p>
   </section>
   {slotOnly?<>
    <section className="space-y-1">
     <div className="flex items-baseline justify-between gap-2"><p className={label}>거래</p><p className="text-[11px] text-slate-400">선택</p></div>
     <Seg name="거래 종류" value={d.dealType??""} options={(["월세","전세","매매"] as DealType[]).map(v=>({value:v,label:v}))} onChange={v=>patch(visitDealChangePatch(d,v))}/>
    </section>
    <section className="space-y-1">
     <div className="flex items-baseline justify-between gap-2"><p className={label}>유형</p><p className="text-[11px] text-slate-400">선택</p></div>
      <div className="flex flex-wrap gap-1">
       {MAIN_TYPES.map(t=><button key={t} type="button" aria-pressed={d.roomType===t} onClick={()=>setType(t)} className={`min-h-[30px] rounded-full border px-2.5 text-[13px] ${d.roomType===t?"border-[#3182F6] bg-sky-50 font-semibold text-[#1D62C9]":"border-slate-200 bg-white text-slate-600"}`}>{t}</button>)}
       <button type="button" aria-expanded={moreTypes} onClick={()=>setMoreTypes(v=>!v)} className="min-h-[30px] rounded-full border border-dashed border-slate-300 px-2.5 text-[13px] text-slate-500">그 외 {moreTypes?"▴":"▾"}</button>
       {moreTypes?OTHER_TYPES.map(t=><button key={t} type="button" aria-pressed={d.roomType===t} onClick={()=>setType(t)} className={`min-h-[30px] rounded-full border px-2.5 text-[13px] ${d.roomType===t?"border-[#3182F6] bg-sky-50 font-semibold text-[#1D62C9]":"border-slate-200 bg-white text-slate-600"}`}>{t}</button>):null}
      </div>
    </section>
    {d.dealType?<section className="space-y-1">
     <div className="flex items-baseline justify-between gap-2"><p className={label}>금액</p><p className="text-[11px] text-slate-400">선택</p></div>
      <Row name={d.dealType==="매매"?"매매가":"보증금"} suffix={d.visitPriceKnown&&d.deposit>=10000?formatMoney(d.deposit):"만원"}><input aria-label={`${d.dealType==="매매"?"매매가":"보증금"} (만원)`} type="number" inputMode="numeric" min={0} placeholder="0" className={bare} value={d.visitPriceKnown?d.deposit:""} onChange={e=>patch({deposit:Math.max(0,Number(e.target.value)||0),visitPriceKnown:e.target.value!==""})}/></Row>
      {d.dealType==="월세"?<Row name="월세" suffix="만원"><input aria-label="월세 (만원)" type="number" inputMode="numeric" min={0} placeholder="0" className={bare} value={d.monthlyRent??""} onChange={e=>patch({monthlyRent:num(e.target.value)})}/></Row>:null}
    </section>:null}
   </>:null}
   <section className="space-y-1">
    <div className="flex items-baseline justify-between gap-2"><p className={label}>주소</p><p className="text-[11px] text-slate-400">{d.visitExternalId?"선택":"필수"} · 네비 길찾기용</p></div>
    {slotOnly?<>
     {d.visitExternalId?<p className="text-[11px] text-slate-500">{d.visitPublicRegion||"공개 지역 없음"} · 정확한 주소 입력 후 네비 가능</p>:null}
     <div className="flex min-w-0 items-center gap-1">
      <label className="flex min-h-9 min-w-0 flex-1 items-center rounded-xl bg-slate-100 px-2.5"><input aria-label={d.visitExternalId?"매물 주소 (선택)":"매물 주소 (필수)"} className={bare} value={d.address} onChange={e=>{resetGeo();patch({address:e.target.value});}} placeholder="지번·도로명 주소"/></label>
      <button type="button" aria-label="주소 검색" disabled={!d.address.trim()||geo.state==="loading"} onClick={()=>void searchAddress(d.address)} className="min-h-9 shrink-0 rounded-xl bg-slate-100 px-2.5 text-[13px] font-semibold text-[#1D62C9] disabled:opacity-40">{geo.state==="loading"?"검색 중":"주소 검색"}</button>
     </div>
     {geo.state==="found"?<button type="button" aria-label={"검색된 주소 선택: "+geo.name} onClick={()=>{patch({address:geo.name});resetGeo();}} className="min-h-9 w-full break-words rounded-xl border border-[#3182F6] bg-sky-50 px-2.5 py-2 text-left text-[13px] font-semibold text-[#1D62C9]">{geo.name}<span className="ml-1 text-[11px] font-normal text-slate-500">눌러서 주소로 선택</span></button>:null}
     {geo.state==="none"?<p role="status" className="text-[12px] text-slate-500">검색 결과가 없어요. 입력한 주소는 그대로 유지돼요</p>:null}
     {geo.state==="error"?<p role="status" className="text-[12px] text-orange-600">주소를 검색하지 못했어요. 입력한 주소는 그대로 유지돼요</p>:null}
     <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-1">
      <Row name="건물명"><input aria-label="건물명" className={bare} value={d.buildingName??""} onChange={e=>patch({buildingName:e.target.value})}/></Row>
      <Row name="호실"><input aria-label="호실" className={bare} value={d.roomNo} onChange={e=>patch({roomNo:e.target.value})}/></Row>
     </div>
    </>:<p className="text-[13px] text-slate-600">{visitAddressLabel(d)}</p>}
   </section>
   {slotOnly?<section className="space-y-1">
     <div className="flex items-baseline justify-between gap-2"><p className={label}>연락처</p><p className="text-[11px] text-slate-400">선택 · 상세 정보 밖</p></div>
     <Seg name="공동중개 여부" value={visitBadge(d)==="공동중개"?"joint":"own"} disabled={d.visitExternalId?["own"]:[]} options={[{value:"own",label:"신규매물"},{value:"joint",label:"공동중개"}]} onChange={v=>patch({hasPartnerAgency:v==="joint"})}/>
     {visitBadge(d)==="공동중개"?<>
      <Row name="상호"><input aria-label="부동산 상호 (선택)" className={bare} maxLength={100} placeholder="부동산 상호" value={d.partnerAgency.name} onChange={e=>patch({partnerAgency:{...d.partnerAgency,name:e.target.value}})}/></Row>
      <Row name="연락처"><input aria-label="연락처 (선택)" type="tel" inputMode="tel" autoComplete="off" maxLength={20} className={bare} placeholder="02-123-4567" value={d.partnerAgency.phone} onChange={e=>patch({partnerAgency:{...d.partnerAgency,phone:e.target.value.replace(/[^\d-]/g,"")}})}/></Row>
      <p className="text-[11px] text-slate-500">공동중개는 상대 부동산 번호 하나만 받아요</p>
     </>:<>
      <Row name="임차인 연락처"><input aria-label="임차인 연락처" type="tel" inputMode="tel" autoComplete="off" maxLength={20} className={bare} placeholder="010-0000-0000" value={d.visitContactPhone??d.tenantPhone??""} onChange={e=>patch({visitContactPhone:e.target.value.replace(/[^\d-]/g,"")})}/></Row>
      <Row name="임대인 연락처"><input aria-label="임대인 연락처" type="tel" inputMode="tel" autoComplete="off" maxLength={20} className={bare} placeholder="010-0000-0000" value={d.visitLandlordPhone??d.landlordPhone??""} onChange={e=>patch({visitLandlordPhone:e.target.value.replace(/[^\d-]/g,"")})}/></Row>
      <p className="text-[11px] text-slate-500">둘 다 넣어도 되고 하나만 넣어도 돼요</p>
     </>}
   </section>:null}
   {slotOnly?<section className="space-y-1">
    <div className="flex items-baseline justify-between gap-2"><p className={label}>메모</p><p className="text-[11px] text-slate-400">선택</p></div>
    <textarea aria-label="메모 (선택)" rows={2} className={field} value={d.notes??""} onChange={e=>patch({notes:e.target.value})}/>
   </section>:null}
   {slotOnly?<section>
    <button type="button" aria-expanded={detailOpen} onClick={()=>setDetailOpen(v=>!v)} className={`flex min-h-11 w-full items-center gap-1 rounded-xl px-2 text-left text-[11px] ${detailOpen?"bg-sky-50 text-[#1D62C9]":"text-slate-500"}`}><span className="font-semibold">상세 정보 입력</span>{detailOpen?null:<span className="min-w-0 flex-1 break-keep text-slate-400">평형·관리비·입주·조건·옵션</span>}<span className="ml-auto shrink-0">{detailOpen?"접기 ▴":"펼치기 ▾"}</span></button>
    {detailOpen?<div className="mt-2 space-y-3">
     {f.area||f.rooms||f.baths?<div className="grid grid-cols-2 gap-1">
      {f.area?<Row name="평형" suffix="평"><input aria-label="평형 (평)" type="number" inputMode="decimal" min={0} step="0.1" className={bare} value={d.usableArea??""} onChange={e=>patch({usableArea:num(e.target.value)})}/></Row>:null}
      {f.rooms?<Row name="방 수">{d.roomType==="투룸"?<span className="flex-1 text-[14px] font-semibold">2 <span className="text-[11px] font-normal text-slate-400">고정</span></span>:<select aria-label="방 수" className={bare} value={d.roomCount??""} onChange={e=>patch({roomCount:num(e.target.value)})}><option value="">선택</option>{roomCountOptionsForType(d.roomType).map(n=><option key={n} value={n}>{n}</option>)}</select>}</Row>:null}
      {f.baths?<Row name="화"><select aria-label="화장실 수" className={bare} value={d.bathroomCount??""} onChange={e=>patch({bathroomCount:num(e.target.value)})}><option value="">선택</option>{bathroomCountOptionsForType(d.roomType).map(n=><option key={n} value={n}>{n}</option>)}</select></Row>:null}
     </div>:null}
     {f.maintenance?<div className="space-y-1"><p className={label}>관리비</p><Row name="관리비" suffix="만원"><input aria-label="관리비 (만원)" type="number" inputMode="decimal" min={0} className={bare} value={d.maintenanceFee??""} onChange={e=>patch({maintenanceFee:num(e.target.value)})}/></Row></div>:null}
     <div className="space-y-1">
      <p className={label}>입주</p>
      <Seg name="입주" value={moveMode} options={[{value:"now",label:"즉시"},{value:"date",label:"날짜"},{value:"neg",label:"협의"}]} onChange={v=>{
       if(v===moveMode)patch(clearMove);
       else if(v==="now")patch({...clearMove,moveInVacant:true,moveInDate:"공실"});
       else if(v==="neg")patch({...clearMove,moveInNegotiable:true,moveInDate:"협의가능"});
       else patch({...clearMove,moveInSingle:true});
      }}/>
      {moveMode==="date"?<DatePicker label="" value={d.moveInFrom??""} placeholder="입주 날짜 선택" onChange={next=>patch({moveInSingle:true,moveInFrom:next,moveInTo:next,moveInDate:next?formatMoveInRange(next,next):""})}/>:null}
     </div>
     {conditionRows.length?<div className="space-y-1"><p className={label}>조건</p>{conditionRows}</div>:null}
     {f.options?<div className="space-y-1"><p className={label}>옵션</p><div className="flex flex-wrap gap-1">{PROPERTY_OPTIONS.map(o=>{const on=d.options.includes(o);return <button key={o} type="button" aria-pressed={on} onClick={()=>patch({options:on?d.options.filter(x=>x!==o):[...d.options,o]})} className={`min-h-9 rounded-full border px-3 text-[13px] ${on?"border-[#3182F6] bg-sky-50 font-semibold text-[#1D62C9]":"border-slate-200 bg-white text-slate-600"}`}>{o}</button>;})}</div></div>:null}
    </div>:null}
   </section>:null}
   {eligible?<label className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-slate-100 px-3 text-[13px] font-semibold">
    내 매물 목록에도 저장
    <input type="checkbox" role="switch" checked={register} onChange={e=>setRegister(e.target.checked)}
     className="relative h-6 w-[42px] shrink-0 appearance-none rounded-full bg-slate-300 after:absolute after:left-[3px] after:top-[3px] after:h-[18px] after:w-[18px] after:rounded-full after:bg-white checked:bg-[#3182F6] checked:after:translate-x-[18px]"/>
   </label>:null}
   {eligible&&register&&userId?<VisitPropertyRegistration key={JSON.stringify([userId,d.id])} visit={d} userId={userId}/>:null}
   {error?<p role="alert" className="text-[12px] text-orange-600">{error}</p>:null}
  </div>;
 };

 const editing=Boolean(draft&&selected.some(p=>p.id===draft.id));
 const footer=mode==="direct"&&draft
  ?<Button type="button" fullWidth onClick={saveDraft}>{editing?"변경 완료":"방문 매물 추가"}</Button>
  :<Button type="button" disabled={!!checking} fullWidth className="mt-1 !min-h-10" onClick={()=>onConfirm(working)}>선택 완료</Button>;
 return <>
  <Modal open={!timeOpen} onClose={closeSheet} dense dismissOnDrag scheduleBackDismiss title={mode==="direct"?(editing?"방문 매물 수정":"방문 매물 직접 입력"):"방문 매물 불러오기"} showClose footer={footer}>
   {mode==="direct"&&draft?renderForm(draft):<>
    {customer?<div className="rounded-lg bg-sky-50 px-2 py-1 text-[13px] font-bold [overflow-wrap:anywhere]">{customer.name} <span className="text-[11px] font-normal text-slate-500">{[customer.roomType,customer.dealType].filter(Boolean).join(" · ")}</span></div>:null}
    <div role="tablist" aria-label="매물 구분" className="mt-1 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">{PROPERTY_LOAD_TABS.map(t=><button key={t} type="button" role="tab" aria-selected={tab===t} onClick={()=>setTab(t)} className={`min-h-10 rounded-lg text-[13px] font-semibold ${tab===t?"bg-white text-slate-900 shadow-sm":"text-slate-500"}`}>{LOAD_TAB_LABEL[t].property} <span className={tab===t?"text-[#3182F6]":""}>{tabCount(t)}</span></button>)}</div>
    <input type="search" aria-label="주소·건물명 검색" className={field+" mt-1"} placeholder="주소·건물명 검색" value={query} onChange={e=>setQuery(e.target.value)}/>
    <p className="mt-1 text-[12px] text-slate-500" role="status">방문 매물 {working.length}/{MAX_SCHEDULE_PROPERTIES}곳 선택
     {limit && <span className="block">최대 {MAX_SCHEDULE_PROPERTIES}곳까지 담을 수 있습니다</span>}
    </p>
    {tab==="match" && customer && <RecommendedHeading count={displayed.length}/>}
    <div className="mt-1 space-y-1">
     {loading&&!displayed.length?<AppLoading compact/>:failed&&!displayed.length?<div role="alert" className="text-[12px] text-slate-500">매물을 불러오지 못했습니다. <button type="button" className="text-[#0E7490] min-h-9 font-semibold" onClick={onRetry}>다시 시도</button></div>:displayed.length?displayed.map(p=>{
      const checked=working.some(x=>visitSlotKey(x)==="listed:"+p.id);
      const blocked=!checked&&limit;
      return <div key={p.id} className="flex items-start gap-1 border-b border-slate-100 py-1">
       <label className="flex min-h-11 w-11 shrink-0 items-center justify-center"><input type="checkbox" aria-label={`${p.address||"매물"} 선택`} className="h-5 w-5" checked={checked} disabled={blocked} onChange={()=>toggleListed(p)}/></label>
       <div className="min-w-0 flex-1" onClick={e=>{if(blocked||(e.target as HTMLElement).closest("a,button,input"))return;toggleListed(p);}}><PropertyListCard property={p} variant="list" showListAlerts={false} viewerId={userId??undefined}/></div>
      </div>;
     }):<p className="text-[12px] text-slate-500">{query.trim()?"검색된 매물이 없습니다.":tab==="match"?(customer?noMatchText(true,true):"매칭할 고객이 없어요. 신규 매물은 \"직접 입력\"으로 넣어 주세요."):"등록한 매물이 없습니다."}</p>}
     {tab==="match"&&externalAllowed?<>
      <p className="mt-1 text-[12px] font-bold text-violet-600">협업매물 · 다른 중개사·팀원 요약{external.status==="ready"?" · "+networkRows.length+"건":""}</p>
      {external.status==="loading"?<AppLoading compact/>:external.status==="ready"?networkRows.length?networkRows.map(p=>{
       const checked=working.some(x=>visitSlotKey(x)==="external:"+p.publicId);
       return <div key={p.publicId} className="flex items-center gap-2 border-b border-slate-100 px-1 py-1"><label className="flex min-w-0 flex-1 items-center gap-2 text-[13px] min-h-10"><input type="checkbox" checked={checked} disabled={!!checking||(!checked&&limit)} onChange={()=>void toggleExternal(p)}/><PublicLoadRow region={p.region} type={p.roomType} price={visitPriceLabel(p)} agency={p.agency.name} teamPrivate={p.teamPrivate}/></label>{p.agency.phone?<PhoneLink phone={p.agency.phone} className="p-2"><PhoneHandsetIcon/><span className="sr-only">중개사 전화</span></PhoneLink>:null}</div>;
      }):<p className="text-[12px] text-slate-500">조건에 맞는 협업매물이 없습니다.</p>:<p role="status" className="text-[12px] text-slate-500">협업매물을 확인할 수 없습니다.</p>}
     </>:null}
    </div>
    {error?<p role="alert" className="text-[12px] text-orange-600">{error}</p>:null}
   </>}
  </Modal>
  {mode==="direct"&&draft?<TimePicker hideTrigger controlledOpen={timeOpen} onOpenChange={setTimeOpen} value={draft.arriveTime||startTime||"09:00"} label="방문시간" minHour={0} allowNoon minuteStep={1} onChange={value=>{patch({arriveTime:value,visitManualTime:true});setTimeOpen(false);}}/>:null}
 </>;
}
