import { createEmptyProperty, MAX_SCHEDULE_PROPERTIES, needsMaintenanceFee, normalizeRoomType, skipsResidentialExtras } from "./constants";
import { customerParkingMatters } from "./customerParking";
import { customerLoanValue, customerNeedValue, formatMoney, getPropertyMoveInLabel, insuranceDepositOf, needsJeonseInsurance, needsLoanFlag, propertyAvailValue, propertyInsuranceValue } from "./format";
import { conditionDetailText, listCardBudgetText, propertyListConditions } from "./listCardPresentation";
import { wantsYesFits } from "./matchCustomerProperty";
import { crossesDealGroup } from "./registrationFlow";
import { toNaviAddress } from "./navi";
import { propertyAddressView } from "./propertyRoomNo";
import type { Customer, DealType, ListedProperty, Property, PropertyUnitAddress, PropertyWithUnit } from "./types";
import type { ScheduleNetworkProperty } from "./scheduleNetworkProperties";

export function visitPriceLabel(p:{dealType?:string|null;deposit?:number|null;monthlyRent?:number|null;visitPriceKnown?:boolean}):string {
 return [p.dealType,p.visitPriceKnown===false||p.deposit==null?"":formatMoney(p.deposit),p.dealType==="월세"&&p.monthlyRent!=null?"/ "+formatMoney(p.monthlyRent):""].filter(Boolean).join(" ");
}
export function visitSlotKey(p: Property): string {
  return p.visitExternalId ? "external:"+p.visitExternalId : p.listedFromId ? "listed:"+p.listedFromId : "slot:"+p.id;
}
export function addVisitSlot(items: Property[], p: Property): Property[] {
  if (items.length >= MAX_SCHEDULE_PROPERTIES || items.some(x=>visitSlotKey(x)===visitSlotKey(p))) return items;
  return [...items,p];
}
export function visitOwnerLabel(p: Pick<Property,"createdBy"|"createdByName"> & {ownerUserId?:string}, userId: string|null|undefined): string {
  const owner=p.ownerUserId||p.createdBy;
  return owner && userId && owner===userId ? "나" : p.createdByName?.trim() || "등록자 미확인";
}
export function newVisitSlot(): Property {
  return {...createEmptyProperty(),hasPartnerAgency:true,visitScheduleOnly:true,visitPriceKnown:false,visitManualTime:false};
}
/** 공개 DTO만 사용하고 지역명은 목적지 주소로 절대 복사하지 않는다. */
export function externalVisitSlot(item: ScheduleNetworkProperty): Property {
  const deal = item.dealType==="월세"||item.dealType==="전세"||item.dealType==="매매"?item.dealType:undefined;
  return {...newVisitSlot(),visitExternalId:item.publicId,visitPublicRegion:item.region??"",hasPartnerAgency:true,
    partnerAgency:{name:item.agency.name,phone:item.agency.phone??"",dong:""},
    dealType:deal,deposit:item.deposit??0,monthlyRent:item.monthlyRent??undefined,visitPriceKnown:item.deposit!==null};
}
type VisitDealState=Pick<Property,"dealType"|"deposit"|"monthlyRent"|"visitPriceKnown">;
const VISIT_PRICE_RESET={deposit:0,visitPriceKnown:false,monthlyRent:undefined} as const;
/**
 * 방문 직접 입력의 거래 종류 선택 시 한 번에 적용할 patch. 같은 종류 재선택은 해제(금액 전부 초기화),
 * 매매↔월세·전세(crossesDealGroup)는 금액·입력 여부 초기화, 월세↔전세는 보증금·입력 여부 유지 후 월세액만 비운다.
 * 주소·시간 등 거래와 무관한 값은 건드리지 않는다. 0은 내부 기본값이고 입력 여부는 visitPriceKnown으로만 구분한다.
 */
export function visitDealChangePatch(prev:VisitDealState,picked:DealType):Partial<Property> {
 if(prev.dealType===picked)return {dealType:undefined,...VISIT_PRICE_RESET};
 if(crossesDealGroup(prev.dealType,picked))return {dealType:picked,...VISIT_PRICE_RESET};
 return {dealType:picked,monthlyRent:undefined};
}
export function visitAddressLabel(p: Property): string {
  const view=propertyAddressView(p as PropertyWithUnit);
  return view.base?view.display:[p.visitPublicRegion||"주소 미입력",view.detail].filter(Boolean).join(" ");
}
/** 지도 앱에 넘길 기본 주소(지번까지). 건물명·동·호는 포함하지 않는다. */
export function visitMapAddress(p: Pick<Property,"address"|"buildingName"|"roomNo"> & {unitAddress?:PropertyUnitAddress}): string {
  return toNaviAddress(propertyAddressView(p).base);
}
export function visitCanNavigate(p:Property):boolean {return Boolean(p.address?.trim());}
export function visitBadge(p:Property) {
 return p.visitExternalId||p.hasPartnerAgency?"공동중개":"내매물";
}

/** 현재 조회할 수 있는 원본만 근거로 삼고 사본의 작성자를 소유자로 추정하지 않는다. */
export function scheduleSourceLabel(owner:string|undefined, viewer:string|null|undefined, direct=false) {
 if(owner&&viewer)return owner===viewer?"내 매물":"팀원 매물";
 return direct?"직접 입력":"저장 사본";
}

export type ScheduleBadgeLabel="내 매물"|"팀원 매물"|"공동매물"|"미등록"|"저장 사본";
/** 화면에는 배지를 하나만 보인다. 내 매물·팀원 매물은 공동중개여도 그대로 두고, 공동중개 정보는 매물 정보에서 보인다. */
export function scheduleBadgeLabel(source:ReturnType<typeof scheduleSourceLabel>,joint:boolean):ScheduleBadgeLabel {
 if(source==="직접 입력")return "미등록";
 if(source==="저장 사본")return joint?"공동매물":"저장 사본";
 return source;
}

export function visitContacts(p:Property) {
 const rows=visitBadge(p)==="공동중개"
  ? [{label:p.partnerAgency?.name?.trim()||"공동중개",phone:p.partnerAgency?.phone?.trim()||""}]
  : [
     {label:"임차인",phone:(p.visitContactPhone??p.tenantPhone??"").trim()},
     {label:p.dealType==="매매"?"매도인":"임대인",phone:(p.visitLandlordPhone??p.landlordPhone??"").trim()},
    ];
 return rows.filter(row=>/\d/.test(row.phone));
}
export function visitContact(p:Property):string {return visitContacts(p)[0]?.phone??"";}

export function schedulePropertyPrice(p:Property):string {
 if(p.visitExternalId)return visitPriceLabel(p);
 const dealType=p.dealType??"";
 if(!dealType&&!p.visitPriceKnown&&!p.deposit&&!p.monthlyRent)return "";
 const amount=listCardBudgetText({dealType,deposit:p.visitPriceKnown===false?undefined:p.deposit,monthlyRent:p.monthlyRent});
 return amount.startsWith(dealType)?amount:[dealType,amount].filter(Boolean).join(" ");
}
/** 일정에 저장된 방·화장실 수만 표시한다. */
export function visitCardFacts(p:Partial<Pick<Property,"roomType"|"roomCount"|"bathroomCount">>):string[] {
 const type=normalizeRoomType(p.roomType)??p.roomType?.trim();
 if(type&&["원룸","상가","사무실","토지","건물"].includes(type))return [type];
 const rooms=p.roomCount;
 return [type||"",rooms&&rooms>0?`방 ${rooms}`:"",p.bathroomCount&&p.bathroomCount>0?`화장실 ${p.bathroomCount}`:""].filter(Boolean);
}
export function visitArea(p:Property):string {
 const area=p.roomType==="토지"?p.landArea:p.usableArea??p.buildingArea??p.landArea;
 return area&&area>0?`${area}평`:"";
}
export function visitCardSummary(p:Property):string {
 return [visitCardFacts(p).join(" · "),schedulePropertyPrice(p)].filter(Boolean).join(" · ");
}
export type VisitInfoChip={text:string;match:boolean};
export type VisitPropertyInfo={maintenance:string;moveIn:string;conditions:VisitInfoChip[];options:VisitInfoChip[];notes:string};
type VisitCustomerWish=Pick<Customer,"roomType"|"dealType"|"deposit"|"depositTo"|"loanNeeded"|"loanType"|"insuranceNeeded"|"parkingType"|"elevatorNeeded"|"preferredOptions">;
/**
 * 고객이 '필요'라고 한 조건을 매물이 갖췄을 때만 true. 적용 여부·값 정규화·판정은 propertyMatchesCustomer와 같다
 * (고객 무관·미입력이나 매물 불가·미입력은 ✓ 없음).
 */
function conditionMet(label:string,p:Property,c:Partial<VisitCustomerWish>):boolean {
 const need=(want:"유"|"무"|null,has:"유"|"무"|null)=>want==="유"&&wantsYesFits(want,has);
 if(label==="대출")return needsLoanFlag(c.roomType)&&need(customerLoanValue(c),propertyAvailValue(p.loanAvailable));
 if(label==="보증보험")return needsJeonseInsurance(c.dealType,c.roomType,insuranceDepositOf(c.deposit,c.depositTo))&&need(customerNeedValue(c.insuranceNeeded),propertyInsuranceValue(p.insuranceType));
 if(label==="주차")return customerParkingMatters(c)&&need(customerNeedValue(c.parkingType),propertyAvailValue(p.parkingType));
 if(label==="엘베")return c.roomType!=="토지"&&need(customerNeedValue(c.elevatorNeeded),propertyAvailValue(p.elevator));
 return false;
}
/** 방문 매물의 '매물 정보 ▾' 내용: 관리비·입주·조건·옵션·메모만. 연락처·주소·비밀번호는 넣지 않는다. */
export function visitPropertyInfo(p:Property,customer?:Partial<VisitCustomerWish>|null):VisitPropertyInfo {
 const rows=propertyListConditions(p as ListedProperty).flat();
 const move=getPropertyMoveInLabel(p);
 const fee=needsMaintenanceFee(p.dealType,p.roomType)&&p.maintenanceFee!=null?formatMoney(p.maintenanceFee):"";
 const includes=!skipsResidentialExtras(p.roomType)&&Array.isArray(p.maintenanceIncludes)?p.maintenanceIncludes.filter(Boolean):[];
 return {
  maintenance:fee?fee+(includes.length?` (${includes.join("·")} 포함)`:""):"",
  moveIn:move&&move!=="-"?move:"",
  conditions:rows.filter(c=>c.label!=="옵션").map(c=>({text:conditionDetailText(c),match:!!customer&&conditionMet(c.label,p,customer)})),
  options:rows.some(c=>c.label==="옵션")?(p.options??[]).map(o=>({text:o,match:!!customer&&(customer.preferredOptions??[]).includes(o)})):[],
  notes:p.notes?.trim()??"",
 };
}
export type VisitDirectFields={area:boolean;rooms:boolean;baths:boolean;maintenance:boolean;loan:boolean;insurance:boolean;parking:boolean;elevator:boolean;options:boolean};
const RESIDENTIAL_TYPES=["원룸","투룸","3룸+","오피스텔","아파트"];
/**
 * 방문 매물 직접 입력 시트의 상세 칸 노출. 조건은 기존 `propertyListConditions`·`needsMaintenanceFee` 규칙과 같고
 * (대출 `needsLoanFlag`, 보증보험 `needsJeonseInsurance`, 매매는 주차 항목 없음, 토지는 엘베 없음, 상가·사무실·토지·건물은 옵션 없음) 새 규칙을 만들지 않는다.
 */
export function visitDirectFields(p:Pick<Property,"roomType"|"dealType"|"deposit"|"visitPriceKnown">):VisitDirectFields {
 const rt=p.roomType,land=rt==="토지",building=rt==="건물";
 const residential=!rt||RESIDENTIAL_TYPES.includes(rt);
 return {
  area:!land&&!building,
  rooms:rt==="투룸"||rt==="3룸+"||rt==="오피스텔"||rt==="아파트",
  baths:residential&&Boolean(rt),
  maintenance:needsMaintenanceFee(p.dealType,rt),
  loan:needsLoanFlag(rt),
  insurance:needsJeonseInsurance(p.dealType,rt,p.visitPriceKnown===false?undefined:p.deposit),
  parking:!land&&!building&&p.dealType!=="매매",
  elevator:!land,
  options:!land&&!building&&!skipsResidentialExtras(rt),
 };
}
/** 저장 직전 정리: 노출되지 않는 칸의 값은 비우고 투룸 방 수는 2로 고정한다. 주소·메모는 앞뒤 공백만 정리. */
export function visitDirectPrepare(p:Property):Property {
 const f=visitDirectFields(p);
 const next:Property={...p,address:p.address.trim(),roomNo:p.roomNo.trim(),buildingName:(p.buildingName??"").trim(),notes:p.notes?.trim()||undefined};
 if(!f.area)next.usableArea=undefined;
 if(!f.rooms)next.roomCount=undefined;else if(p.roomType==="투룸")next.roomCount=2;
 if(!f.baths)next.bathroomCount=undefined;
 if(!f.maintenance)next.maintenanceFee=undefined;
 if(!f.loan)next.loanAvailable=undefined;
 if(!f.insurance)next.insuranceType=undefined;
 if(!f.parking)next.parkingType=undefined;
 if(!f.elevator)next.elevator=undefined;
 if(!f.options)next.options=[];
 return next;
}
export function moveVisitSlot(items:Property[],from:number,to:number):Property[] {
  if(from<0||to<0||from>=items.length||to>=items.length||from===to)return items;
  const next=[...items];const [slot]=next.splice(from,1);next.splice(to,0,slot);return next;
}
function minuteOf(t:string|undefined):number|null {if(!t||!/^\d\d:\d\d$/.test(t))return null;const [h,m]=t.split(":").map(Number);return h<24&&m<60?h*60+m:null;}
/** 순서와 명시 시간 유지, 자동 시간은 앞 시간 +30분(자정 넘지 않음). */
export function assignVisitSlotTimes(items:Property[],start:string):Property[] {
  let next=minuteOf(start);
  return items.map(p=>{
    const manual=p.visitManualTime?minuteOf(p.arriveTime):null;
    const time=manual??next;
    next=time===null?null:Math.min(1439,time+30);
    const formatted=time===null?"":String(Math.floor(time/60)).padStart(2,"0")+":"+String(time%60).padStart(2,"0");
    return {...p,arriveTime:formatted};
  });
}
