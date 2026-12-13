import { createEmptyProperty, MAX_SCHEDULE_PROPERTIES } from "./constants";
import { formatMoney } from "./format";
import type { Property } from "./types";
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
