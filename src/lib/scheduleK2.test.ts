import test from "node:test";
import assert from "node:assert/strict";
import {agendaBrokeragePatch,agendaCustomerLines,agendaCustomerTitle,agendaLabel,agendaMissingField,agendaSubject,emptyAgenda} from "./scheduleAgenda";
import {newVisitSlot,visitBadge,visitCardSummary,visitContacts,visitDealChangePatch,visitDirectPrepare} from "./visitScheduleProperties";
import type {Schedule} from "./types";

test("K2 예전 단일 번호는 임차인, 추가한 임대인은 따로 보존하고 공동중개는 한 곳만 표시",()=>{
 const old={...newVisitSlot(),hasPartnerAgency:false,visitContactPhone:"01011112222"};
 assert.equal(visitBadge(old),"내매물");
 assert.deepEqual(visitContacts(old),[{label:"임차인",phone:"01011112222"}]);
 const saved=visitDirectPrepare({...old,visitLandlordPhone:"01033334444"});
 const restored=JSON.parse(JSON.stringify(saved));
 assert.deepEqual(visitContacts(restored),[{label:"임차인",phone:"01011112222"},{label:"임대인",phone:"01033334444"}]);
 const joint=visitDirectPrepare({...saved,hasPartnerAgency:true,partnerAgency:{name:"한결부동산",phone:"02-123-4567",dong:""}});
 assert.equal(joint.visitContactPhone,old.visitContactPhone);
 assert.deepEqual(visitContacts(joint),[{label:"한결부동산",phone:"02-123-4567"}]);
 assert.equal(visitBadge({...joint,hasPartnerAgency:false,visitExternalId:"external"}),"공동중개");
 assert.deepEqual(visitContacts({...old,visitContactPhone:"",visitLandlordPhone:"01022223333"}),[{label:"임대인",phone:"01022223333"}]);
 assert.deepEqual(visitContacts({...joint,partnerAgency:{name:"가",phone:"",dong:""}}),[]);
});

test("K2 계약·잔금에서만 공동중개 불러오기와 내매물 전환",()=>{
 const p={...newVisitSlot(),partnerAgency:{name:" 한결 ",phone:"02 123-4567",dong:""}};
 for(const kind of ["contract","balance"] as const){
  const expected={jointBrokerage:true,jointBrokerageName:"한결",jointBrokeragePhone:"02123-4567"};
  assert.deepEqual(agendaBrokeragePatch(kind,p),expected);
  assert.deepEqual(agendaBrokeragePatch(kind,{...p,visitExternalId:"x",hasPartnerAgency:false}),expected);
  assert.equal(agendaBrokeragePatch(kind,{...p,hasPartnerAgency:false}).jointBrokerage,false);
 }
 assert.deepEqual(agendaBrokeragePatch("outing",p),{});
});

test("K2 거래 전환과 투룸 고정, 카드 금액과 단위",()=>{
 const p=visitDirectPrepare({...newVisitSlot(),roomType:"투룸",roomCount:4,dealType:"월세",deposit:1000,monthlyRent:80,visitPriceKnown:true});
 assert.equal(p.roomCount,2);
 assert.equal(visitCardSummary({...newVisitSlot(),visitPriceKnown:undefined}),"");
 assert.equal(visitCardSummary(p),"투룸 · 방 2 · 월세 1,000만 / 80만");
 assert.equal(visitCardSummary({...p,deposit:0}),"투룸 · 방 2 · 월세 0만 / 80만");
 assert.equal(visitCardSummary({...p,visitPriceKnown:false}),"투룸 · 방 2 · 월세 80만");
 assert.equal(visitCardSummary({...p,dealType:"매매",deposit:63500}),"투룸 · 방 2 · 매매 6억 3,500만");
 assert.equal(visitCardSummary({...p,...visitDealChangePatch(p,"매매")}),"투룸 · 방 2 · 매매");
 assert.equal(visitCardSummary({...p,...visitDealChangePatch(p,"전세")}),"투룸 · 방 2 · 전세 1,000만");
});

test("K2 이름·번호 우선순위는 일정 제목, 목록, 직접 입력에 공통 적용",()=>{
 assert.equal(agendaCustomerTitle(" "," "),"이름 없음");
 const s={scheduleKind:"visit",contactPhone:"01012345678"} as Schedule;
 assert.equal(agendaSubject(s),"010-1234-5678");
 assert.equal(agendaLabel(s),"고객 방문일정 · 010-1234-5678");
 assert.equal(agendaSubject({...s,customerId:"c"},{name:"",phone:""}),"이름 없음");
 assert.equal(agendaMissingField({...emptyAgenda("visit","2027-12-19"),time:"14:00",contactPhone:s.contactPhone}),null);
 assert.deepEqual(agendaCustomerLines({dealType:"전세",roomType:"투룸",deposit:23000}),{wish:"전세 · 투룸",terms:"보증금 2억 3,000만"});
 assert.deepEqual(agendaCustomerLines({dealType:"월세",roomType:"원룸",roomCount:1,bathroomCount:1,deposit:0,visitPriceKnown:false,monthlyRent:55}),{wish:"월세 · 원룸",terms:"월세 55만"});
 assert.deepEqual(agendaCustomerLines({deposit:0}),{wish:"",terms:""});
 assert.deepEqual(agendaCustomerLines({}),{wish:"",terms:""});
 assert.deepEqual(agendaCustomerLines({roomType:"상가",roomCount:3,bathroomCount:1,dealType:"매매",deposit:30000}),{wish:"매매 · 상가",terms:"매매가 3억"});
 assert.deepEqual(agendaCustomerLines({roomType:"아파트",roomCount:3,bathroomCount:2,dealType:"월세",deposit:5000,depositTo:7000,monthlyRent:100}),{wish:"월세 · 아파트 · 방 3 · 화장실 2",terms:"보증금 5,000~7,000만 / 월세 100만"});
});
