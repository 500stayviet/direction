import { createEmptyProperty, MAX_SCHEDULE_PROPERTIES, needsMaintenanceFee, skipsResidentialExtras } from "./constants";
import { customerParkingMatters } from "./customerParking";
import { customerLoanValue, customerNeedValue, formatMoney, getPropertyMoveInLabel, insuranceDepositOf, needsJeonseInsurance, needsLoanFlag, propertyAvailValue, propertyInsuranceValue } from "./format";
import { conditionDetailText, propertyListBasicFacts, propertyListConditions } from "./listCardPresentation";
import { wantsYesFits } from "./matchCustomerProperty";
import type { Customer, ListedProperty, Property } from "./types";
import type { PublicNetworkProperty } from "./publicNetworkMatch";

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
export function externalVisitSlot(item: PublicNetworkProperty): Property {
  const deal = item.dealType==="월세"||item.dealType==="전세"||item.dealType==="매매"?item.dealType:undefined;
  return {...newVisitSlot(),visitExternalId:item.publicId,visitPublicRegion:item.region??"",hasPartnerAgency:true,
    partnerAgency:{name:item.agency.name,phone:item.agency.phone??"",dong:""},
    dealType:deal,deposit:item.deposit??0,monthlyRent:item.monthlyRent??undefined,visitPriceKnown:item.deposit!==null};
}
export function visitAddressLabel(p: Property): string {
  return [p.address||p.visitPublicRegion||"주소 미입력",p.buildingName&&!(p.address??"").includes(p.buildingName)?p.buildingName:"",p.roomNo&&!(p.address??"").includes(p.roomNo)?p.roomNo:""].filter(Boolean).join(" ");
}
export function visitCanNavigate(p:Property):boolean {return Boolean(p.address?.trim());}
export function visitContact(p:Property):string {return p.hasPartnerAgency?p.partnerAgency.phone:p.visitContactPhone||p.tenantPhone||p.landlordPhone||"";}
/** 방문 상세 매물 카드의 유형·평형·방·화 줄. 기존 카드 사실 줄에서 관리비만 빼고(펼친 정보에 둔다) 유형을 앞에 붙인다. */
export function visitCardFacts(p:Property):string[] {
 return [p.roomType?.trim()??"",...propertyListBasicFacts(p as ListedProperty).filter(f=>!f.startsWith("관리비"))].filter(Boolean);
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
