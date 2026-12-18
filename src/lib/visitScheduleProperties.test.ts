import {test} from "node:test";
import assert from "node:assert/strict";
import {propertyListConditions} from "./listCardPresentation";
import type {DealType,ListedProperty,RoomType} from "./types";
import {visitDirectFields,visitDirectPrepare} from "./visitScheduleProperties";
import {addVisitSlot,assignVisitSlotTimes,externalVisitSlot,moveVisitSlot,newVisitSlot,visitAddressLabel,visitCanNavigate,visitContact,visitOwnerLabel,visitPriceLabel,visitCardFacts,visitPropertyInfo} from "./visitScheduleProperties";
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
const slot=(patch:Record<string,unknown>)=>({...newVisitSlot(),hasPartnerAgency:false,...patch}) as unknown as ReturnType<typeof newVisitSlot>;
test("방문 카드 사실 줄: 유형·평형·방·화, 관리비는 빼고 투룸 방 2 규칙 유지",()=>{
 assert.deepEqual(visitCardFacts(slot({roomType:"원룸",dealType:"전세",usableArea:8,maintenanceFee:7})),["원룸","8평"]);
 assert.deepEqual(visitCardFacts(slot({roomType:"투룸",dealType:"월세",usableArea:13,bathroomCount:1,maintenanceFee:8})),["투룸","13평","방 2","화 1"]);
 assert.deepEqual(visitCardFacts(slot({roomType:"아파트",dealType:"전세",usableArea:25,roomCount:3,bathroomCount:1})),["아파트","25평","방 3","화 1"]);
 assert.deepEqual(visitCardFacts(slot({})),[]);
});
const wishOf=(patch:Record<string,unknown>={})=>({roomType:"원룸",dealType:"전세",deposit:20000,loanNeeded:"유",insuranceNeeded:"유",parkingType:"유",elevatorNeeded:"무",preferredOptions:["에어컨","세탁기"],...patch}) as never;
const home=(patch:Record<string,unknown>={})=>slot({roomType:"원룸",dealType:"전세",deposit:20000,loanAvailable:"유",insuranceType:"유",parkingType:"무",elevator:true,options:["에어컨","세탁기","냉장고"],maintenanceFee:7,maintenanceIncludes:["수도","인터넷"],moveInFrom:"2027-01-10",notes:"남향",...patch});
test("매물 정보: 관리비·입주·조건·옵션·메모만, ✓는 고객이 필요로 한 조건을 매물이 갖췄을 때만",()=>{
 const info=visitPropertyInfo(home(),wishOf());
 assert.equal(info.maintenance,"7만 (수도·인터넷 포함)");
 assert.ok(info.moveIn.length>0&&info.moveIn!=="-");
 assert.deepEqual(info.conditions,[{text:"대출 가능",match:true},{text:"보증보험 가능",match:true},{text:"주차 불가",match:false},{text:"엘베 있음",match:false}]);
 assert.deepEqual(info.options,[{text:"에어컨",match:true},{text:"세탁기",match:true},{text:"냉장고",match:false}]);
 assert.equal(info.notes,"남향");
});
test("매물 정보 ✓: 고객 무관·미입력·매물 불가·미입력, 적용 대상 아님은 표시하지 않음",()=>{
 const marks=(prop:Record<string,unknown>,wish:Record<string,unknown>)=>visitPropertyInfo(home(prop),wishOf(wish)).conditions.map(c=>c.match);
 assert.deepEqual(marks({},{loanNeeded:"무",insuranceNeeded:"무",parkingType:"무",elevatorNeeded:"무"}),[false,false,false,false]);
 assert.deepEqual(marks({},{loanNeeded:undefined,insuranceNeeded:undefined,parkingType:undefined,elevatorNeeded:undefined}),[false,false,false,false]);
 assert.deepEqual(marks({loanAvailable:"무",insuranceType:"무",parkingType:"무",elevator:false},{elevatorNeeded:"유"}),[false,false,false,false]);
 assert.deepEqual(marks({loanAvailable:undefined,insuranceType:undefined,parkingType:undefined,elevator:undefined},{elevatorNeeded:"유"}),[false,false,false,false]);
 assert.deepEqual(marks({parkingType:"유"},{elevatorNeeded:"유"}),[true,true,true,true]);
 assert.deepEqual(marks({loanAvailable:"가능",insuranceType:"가입",parkingType:"가능"},{}),[true,true,true,false]);
 assert.deepEqual(visitPropertyInfo(home(),null).conditions.map(c=>c.match),[false,false,false,false]);
 assert.deepEqual(visitPropertyInfo(home()).options.map(o=>o.match),[false,false,false]);
 // 매매 고객은 주차를 묻지 않으므로 매물 주차값이 있어도 ✓가 없다
 assert.deepEqual(visitPropertyInfo(home({dealType:"매매",parkingType:"유"}),wishOf({dealType:"매매"})).conditions.map(c=>c.text),["대출 가능","엘베 있음"]);
});
test("매물 정보: 매매는 보증보험·주차·관리비 항목이 없고 연락처·주소·비밀번호는 담지 않음",()=>{
 const sale=visitPropertyInfo(home({dealType:"매매",maintenanceFee:9,floorPassword:"4321",roomPassword:"8765",landlordPhone:"01099998888",tenantPhone:"01077776666",visitContactPhone:"01055554444",address:"비공개주소 1",roomNo:"909호"}),wishOf({dealType:"매매"}));
 assert.deepEqual(sale.conditions.map(c=>c.text),["대출 가능","엘베 있음"]);
 assert.equal(sale.maintenance,"");
 const dump=JSON.stringify(sale);
 for(const secret of ["4321","8765","0109999","0107777","0105555","비공개주소","909호"])assert.ok(!dump.includes(secret),secret);
 const empty=visitPropertyInfo(slot({roomType:"원룸",dealType:"월세"}),null);
 assert.deepEqual([empty.maintenance,empty.moveIn,empty.notes],["","",""]);
});
test("직접 입력 상세 칸 노출은 기존 목록 조건 규칙(propertyListConditions)과 같다",()=>{
 const types:RoomType[]=["원룸","투룸","3룸+","오피스텔","아파트","상가","사무실","토지","건물"];
 const deals:DealType[]=["월세","전세","매매"];
 for(const roomType of types)for(const dealType of deals)for(const deposit of [0,1000]){
  const p={...newVisitSlot(),roomType,dealType,deposit,visitPriceKnown:true,options:["에어컨"]};
  const shown=propertyListConditions(p as ListedProperty).flat().map(c=>c.label).sort();
  const f=visitDirectFields(p);
  const expected=[f.loan&&"대출",f.insurance&&"보증보험",f.parking&&"주차",f.elevator&&"엘베",f.options&&"옵션"].filter(Boolean).sort();
  assert.deepEqual(expected,shown,`${roomType}/${dealType}/${deposit}`);
 }
 const sale=visitDirectFields({roomType:"아파트",dealType:"매매",deposit:50000,visitPriceKnown:true});
 assert.equal(sale.insurance,false);assert.equal(sale.parking,false);assert.equal(sale.maintenance,false);
 assert.equal(visitDirectFields({roomType:"투룸",dealType:"전세",deposit:1,visitPriceKnown:true}).rooms,true);
 assert.equal(visitDirectFields({roomType:"원룸",dealType:"전세",deposit:1,visitPriceKnown:true}).rooms,false);
});
test("직접 입력 저장 정리: 숨긴 칸 값 제거, 투룸 방 2 고정, 호실·건물명 분리 유지",()=>{
 const base={...newVisitSlot(),address:" 천호동 45-12 ",buildingName:" 그린하우스 ",roomNo:" 201호 ",notes:"  ",hasPartnerAgency:false,visitContactPhone:"010-1111-2222"};
 const sale=visitDirectPrepare({...base,roomType:"아파트",dealType:"매매",deposit:50000,visitPriceKnown:true,parkingType:"유",insuranceType:"유",maintenanceFee:7,options:["에어컨"],roomCount:3});
 assert.deepEqual([sale.address,sale.buildingName,sale.roomNo,sale.notes],["천호동 45-12","그린하우스","201호",undefined]);
 assert.deepEqual([sale.parkingType,sale.insuranceType,sale.maintenanceFee],[undefined,undefined,undefined]);
 assert.deepEqual(sale.options,["에어컨"]);
 assert.equal(sale.visitContactPhone,"010-1111-2222");
 assert.equal(visitDirectPrepare({...base,roomType:"투룸",roomCount:undefined}).roomCount,2);
 const land=visitDirectPrepare({...base,roomType:"토지",dealType:"매매",options:["에어컨"],elevator:true,usableArea:5,loanAvailable:"유"});
 assert.deepEqual([land.options,land.elevator,land.usableArea,land.loanAvailable],[[],undefined,undefined,undefined]);
 assert.equal(visitDirectPrepare({...base,hasPartnerAgency:true}).visitContactPhone,"");
});
test("매물 정보: 상가·토지는 옵션·대출 등 해당 없는 칸을 숨김",()=>{
 assert.deepEqual(visitPropertyInfo(home({roomType:"토지",dealType:"매매",options:["에어컨"]}),wishOf({roomType:"토지"})).options,[]);
 assert.deepEqual(visitPropertyInfo(home({roomType:"상가",options:["에어컨"],loanAvailable:undefined}),wishOf({roomType:"상가"})).options,[]);
});
