import {test} from "node:test";
import assert from "node:assert/strict";
import {addVisitSlot,assignVisitSlotTimes,externalVisitSlot,moveVisitSlot,newVisitSlot,visitAddressLabel,visitCanNavigate,visitContact,visitOwnerLabel,visitPriceLabel} from "./visitScheduleProperties";
import {MAX_SCHEDULE_PROPERTIES} from "./constants";
import type {PublicNetworkProperty} from "./publicNetworkMatch";

test("나·팀원 등록자 표시와 중복 원본 선택 제한",()=>{
 assert.equal(visitOwnerLabel({createdBy:"me",createdByName:"본인"},"me"),"나");
 assert.equal(visitOwnerLabel({createdBy:"team",createdByName:"김실장"},"me"),"김실장");
 const a={...newVisitSlot(),listedFromId:"source"};
 assert.equal(addVisitSlot([a],{...newVisitSlot(),listedFromId:"source"}).length,1);
 const full=Array.from({length:MAX_SCHEDULE_PROPERTIES},()=>newVisitSlot());
 assert.equal(addVisitSlot(full,newVisitSlot()).length,MAX_SCHEDULE_PROPERTIES);
});
test("협업 DTO만 복사, 정확한 주소 전 네비 금지 및 중복 방지",()=>{
 const dto={publicId:"opaque",region:"서울 강동구 성내동",dealType:"월세",deposit:null,monthlyRent:80,agency:{name:"협력부동산",phone:"0212345678"},address:"hidden",roomNo:"hidden",landlordPhone:"hidden"} as unknown as PublicNetworkProperty;
 const p=externalVisitSlot(dto);
 assert.equal(p.address,"");assert.equal(p.roomNo,"");assert.equal(p.landlordPhone,"");
 assert.equal(p.visitPriceKnown,false);assert.equal(p.hasPartnerAgency,true);assert.equal(visitPriceLabel(p),"월세 / 80만");
 assert.equal(visitAddressLabel(p),dto.region);assert.equal(visitContact(p),"0212345678");
 assert.equal(visitCanNavigate(p),false);assert.equal(visitCanNavigate({...p,address:"성내동 123"}),true);
 assert.equal(addVisitSlot([p],externalVisitSlot(dto)).length,1);
});
test("방문 순서, 자동/명시 시간, 정오 및 자정 경계",()=>{
 const a=newVisitSlot(), b={...newVisitSlot(),visitManualTime:true,arriveTime:"12:15"},c=newVisitSlot();
 assert.deepEqual(assignVisitSlotTimes([a,b,c],"11:45").map(p=>p.arriveTime),["11:45","12:15","12:45"]);
 assert.deepEqual(assignVisitSlotTimes([a,c],"23:45").map(p=>p.arriveTime),["23:45","23:59"]);
 assert.deepEqual(assignVisitSlotTimes([a,c],"00:00").map(p=>p.arriveTime),["00:00","00:30"]);
 assert.deepEqual(moveVisitSlot([a,b,c],2,0).map(p=>p.id),[c.id,a.id,b.id]);
});
test("신규 방문 매물은 일정 전용이고 비공개 정보나 원본 ID가 없다",()=>{
 const p=newVisitSlot();assert.equal(p.visitScheduleOnly,true);assert.equal(p.visitPriceKnown,false);assert.equal(p.hasPartnerAgency,true);
 assert.equal(p.listedFromId,undefined);assert.equal(p.visitExternalId,undefined);
 assert.equal(visitContact({...p,hasPartnerAgency:false,visitContactPhone:"01012345678"}),"01012345678");
});
