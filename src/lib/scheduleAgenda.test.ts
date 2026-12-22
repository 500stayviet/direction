import assert from "node:assert/strict";
import {test} from "node:test";
import {agendaJointBrokerageLabel,cleanJointBrokerageName,agendaWeekCardHeight,CLOSED_AGENDA_DATE_TIME,reduceAgendaDateTime,commitAgendaDateTime,formatAgendaPickerDateTime,formatAgendaPickerDate,formatAgendaPickerTime,applyAgendaAnswer,agendaHasJointBrokerage,agendaMissingField,agendaQuestion,resolveAgendaKind,parseJointBrokerage,agendaDateBlock,agendaMonthGroups,agendaMonthLabel,agendaDayGroups,agendaDayLabel,agendaWeekDates,agendaConflicts,agendaIssue,agendaLabel,agendaSections,emptyAgenda,groupAgenda,parseAgendaText,scheduleDate,shouldShowDailyAgenda,validDate,sanitizeAgendaPatch} from "./scheduleAgenda";
import {agendaListSummary,agendaCustomerCondition,agendaCustomerContact} from "./scheduleAgenda";
test("고객 연락처 판정: 연결 고객은 현재 번호만, 직접 입력은 이름·번호를 각각 읽는다",()=>{
 const linked={customerId:"c1",guestName:"",contactPhone:"010-0000-7666"};
 assert.deepEqual(agendaCustomerContact(linked,{name:"김고객",phone:"010-1111-7333"}),{name:"김고객",phone:"010-1111-7333",show:true});
 // 미조회·삭제·번호 없음은 이전 contactPhone으로 대체하지 않는다
 assert.equal(agendaCustomerContact(linked,undefined).phone,"");
 assert.equal(agendaCustomerContact(linked,{name:"김고객",phone:""}).phone,"");
 assert.equal(agendaCustomerContact({customerId:"c1",guestName:"예전이름"},null).name,"예전이름");
 const direct={customerId:"",guestName:"이름이 아주 길어서 한 줄에 들어가지 않는 고객",contactPhone:"010-1234-7666"};
 assert.deepEqual(agendaCustomerContact(direct),{name:direct.guestName,phone:"010-1234-7666",show:true});
 assert.deepEqual(agendaCustomerContact({guestName:"",contactPhone:"010-1234-5678"}),{name:"",phone:"010-1234-5678",show:true});
 assert.deepEqual(agendaCustomerContact({guestName:"홍길동"}),{name:"홍길동",phone:"",show:true});
 assert.equal(agendaCustomerContact({guestName:" ",contactPhone:" "}).show,false);
 assert.equal(agendaCustomerContact({}).show,false);
});
test("목록 요약: 지번과 건물명·동·호를 한 번씩, 임장은 주소와 세부 줄 분리",()=>{
 const base="서울특별시 강동구 천호동 301-7";
 const prop={id:"p",address:base,buildingName:"검수빌",roomNo:"301"} as unknown as Schedule["properties"][number];
 const visit={id:"s",scheduleKind:"visit",properties:[prop,prop]} as unknown as Schedule;
 assert.deepEqual([agendaListSummary(visit).address,agendaListSummary(visit).propertyCount],[base,"외 매물 1곳"]);
 const outing={id:"o",scheduleKind:"outing",location:base+" 검수빌 301호",properties:[prop]} as unknown as Schedule;
 const s=agendaListSummary(outing);
 // 통합 location 문구가 있으면 원문 한 줄 유지(기존 임장 요약 규칙)
 assert.deepEqual([s.address,s.detail],[base+" 검수빌 301호",""]);
 // location이 기본 주소뿐이면 주소/세부 2줄
 const split=agendaListSummary({...outing,location:base} as Schedule);
 assert.deepEqual([split.address,split.detail],[base,"검수빌 301호"]);
 const plain={id:"o2",scheduleKind:"outing",location:"강남역 앞",properties:[]} as unknown as Schedule;
 assert.deepEqual([agendaListSummary(plain).address,agendaListSummary(plain).detail],["강남역 앞",""]);
});
import {agendaDateTone,agendaFixedDate,agendaNewHref,agendaSubject,agendaUpcomingItems} from "./scheduleAgenda";
import {estimatedScheduleAiMicros,redactScheduleAiText,reserveScheduleAiMicros} from "./scheduleAiPolicy";
import {baseKoreanHolidays,parseKoreanHolidayItems} from "./koreanHolidays";
import type {Schedule} from "./types";
const now=new Date("2026-12-13T00:00:00Z");
const s=(id:string,date="2026-12-13",time="09:00",patch:Partial<Schedule>={}):Schedule=>({id,visitDate:date,visitTime:time,scheduleKind:"visit",properties:[],routeSummary:[],createdAt:now.toISOString(),updatedAt:now.toISOString(),...patch});
const prop=(patch:Record<string,unknown>)=>({id:"p",hasPartnerAgency:false,partnerAgency:{name:"",phone:"",dong:""},...patch}) as unknown as Schedule["properties"][number];
const wish={dealType:"월세" as const,deposit:2000,monthlyRent:85};
test("방문 목록 요약: 고객 희망 조건, 첫 주소와 외 N건만, 공동중개·다른 주소 없음",()=>{
 const r=agendaListSummary(s("a","2026-12-13","09:00",{properties:[
  prop({address:"서울 강남구 1",dealType:"매매",deposit:99999,hasPartnerAgency:true,partnerAgency:{name:"첫부동산",phone:"",dong:""}}),
  prop({address:"서울 강남구 2",buildingName:"둘째빌딩"})]}),wish);
 assert.deepEqual(r,{condition:"월세 · 보증금 2,000만 / 월세 85만",propertyCount:"외 매물 1곳",address:"서울 강남구 1",joint:"",detail:""});
 assert.ok(!JSON.stringify(r).includes("둘째")&&!JSON.stringify(r).includes("첫부동산"));
});
test("방문 목록 요약: 0·1·4·6개, 긴 주소, 주소 미정",()=>{
 const ps=(n:number)=>Array.from({length:n},(_,i)=>prop({address:`주소${i+1}`}));
 const sum=(n:number)=>agendaListSummary(s("n",undefined,undefined,{properties:ps(n)}));
 assert.deepEqual([sum(0).address,sum(0).propertyCount],["","방문 매물 미등록"]);
 assert.deepEqual([sum(1).address,sum(1).propertyCount],["주소1",""]);
 assert.deepEqual([sum(4).address,sum(4).propertyCount],["주소1","외 매물 3곳"]);
 assert.deepEqual([sum(6).address,sum(6).propertyCount],["주소1","외 매물 5곳"]);
 const long="서울특별시 강남구 테헤란로 123길 45-6 매우긴건물명타워 12층 1203호";
 assert.equal(agendaListSummary(s("l",undefined,undefined,{properties:[prop({address:long})]})).address,long);
 assert.equal(agendaListSummary(s("p",undefined,undefined,{properties:[prop({address:" ",visitPublicRegion:"강남구 역삼동"})]})).address,"강남구 역삼동");
 assert.equal(agendaListSummary(s("u",undefined,undefined,{properties:[prop({address:""}),prop({address:"둘째"})]})).address,"주소 미정");
 assert.equal(agendaListSummary(s("d",undefined,undefined,{properties:[prop({address:"서울 1 101호",roomNo:"101호"})]})).address,"서울 1 101호");
});
test("방문 목록 요약: 매물 미등록·고객 조건 없음·직접 입력 고객",()=>{
 assert.equal(agendaListSummary(s("a")).propertyCount,"방문 매물 미등록");
 assert.deepEqual(agendaListSummary(s("b",undefined,undefined,{scheduleKind:undefined,properties:[prop({address:"X"})]}),null),{condition:"",propertyCount:"",address:"X",joint:"",detail:""});
 assert.equal(agendaListSummary(s("c"),{dealType:"전세"}).condition,"전세");
 assert.equal(agendaListSummary(s("d"),{}).condition,"");
 assert.equal(agendaListSummary(s("e"),{dealType:"월세",deposit:2000,monthlyRent:85}).condition,"월세 · 보증금 2,000만 / 월세 85만");
});
test("고객 조건: 월세 단독은 중복 없이, 보증금 단독과 범위도 항목 구분",()=>{
 assert.equal(agendaCustomerCondition({dealType:"월세",monthlyRent:70}),"월세 · 보증금 0 / 월세 70만");
 assert.equal(agendaCustomerCondition({dealType:"월세",deposit:2000}),"월세 · 보증금 2,000만");
 const range=agendaCustomerCondition({dealType:"월세",deposit:1000,depositTo:2000,monthlyRent:60,monthlyRentTo:80});
 assert.ok(range.startsWith("월세 ")&&!range.startsWith("월세 월세"),range);
});
test("계약·잔금·입주 목록 요약: 연결 매물 조건 우선, 없으면 고객 희망 명시, 공동중개 유지",()=>{
 const base={scheduleKind:"contract" as const,location:"서울 1",jointBrokerage:true,jointBrokerageName:"상대"};
 const linked=agendaListSummary(s("a",undefined,undefined,{...base,properties:[prop({address:"서울 2",dealType:"전세",deposit:30000})]}),wish);
 assert.equal(linked.condition,"");assert.ok(linked.amount?.startsWith("전세 · ")&&linked.amount.includes("3억"),linked.amount);
 assert.equal(linked.address,"서울 1");assert.equal(linked.joint,"공동중개 · 상대");assert.equal(linked.propertyCount,"");
 assert.equal(agendaListSummary(s("b",undefined,undefined,{...base,scheduleKind:"balance"}),wish).condition,"월세 · 보증금 2,000만 / 월세 85만");
 assert.equal(agendaListSummary(s("c",undefined,undefined,{...base,scheduleKind:"moveIn"})).condition,"");
});
test("임장·기타 목록 요약은 조건 없이 주소만",()=>{
 assert.deepEqual(agendaListSummary(s("a",undefined,undefined,{scheduleKind:"outing",location:"역삼동"}),wish),{condition:"",propertyCount:"",address:"역삼동",joint:"",detail:""});
 assert.equal(agendaListSummary(s("b",undefined,undefined,{scheduleKind:"other",title:"서류"}),wish).condition,"");
});
test("계약·잔금·입주 목록 요약: 금액이 있어도 주소 한 줄을 항상 반환",()=>{
 for(const scheduleKind of ["contract","balance","moveIn"] as const){
  const r=agendaListSummary(s("a",undefined,undefined,{scheduleKind,properties:[prop({address:"성내동 123-4",buildingName:"해피빌",roomNo:"302호",dealType:"전세",deposit:20000})]}),wish);
  assert.ok(r.amount?.startsWith("전세 · ")&&r.amount.includes("2억"),r.amount);
  assert.equal(r.address,"성내동 123-4");assert.equal(r.detail,"해피빌 302호");
 }
 const withLocation=agendaListSummary(s("b",undefined,undefined,{scheduleKind:"contract",location:"성내동 1",properties:[prop({address:"성내동 1",dealType:"전세",deposit:20000})]}));
 assert.equal(withLocation.address,"성내동 1");assert.ok(!JSON.stringify(withLocation).includes("010"));
});
test("임장 목록 요약: 주소가 제목 줄, 건물명·호실은 아래 줄, 주소에 있는 값은 반복하지 않음",()=>{
 const outing=(patch:Partial<Schedule>)=>agendaListSummary(s("o",undefined,undefined,{scheduleKind:"outing",...patch}));
 const a=outing({properties:[prop({address:"천호동 45-12",buildingName:"그린하우스",roomNo:"201호"})]});
 assert.deepEqual([a.address,a.detail],["천호동 45-12","그린하우스 201호"]);
 const b=outing({location:"천호동 45-12",properties:[prop({address:"천호동 45-12",buildingName:"그린하우스",roomNo:"201호"})]});
 assert.deepEqual([b.address,b.detail],["천호동 45-12","그린하우스 201호"]);
 const c=outing({properties:[prop({address:"천호동 45-12 그린하우스 201호",buildingName:"그린하우스",roomNo:"201호"})]});
 assert.deepEqual([c.address,c.detail],["천호동 45-12 그린하우스 201호",""]);
 assert.deepEqual([outing({location:"역삼동"}).address,outing({location:"역삼동"}).detail],["역삼동",""]);
 assert.deepEqual([outing({}).address,outing({}).detail],["",""]);
});
test("날짜별 추가 진입 날짜는 오늘 포함 이후의 유효한 날짜만 허용",()=>{
 assert.equal(agendaFixedDate("2026-12-13","2026-12-13"),"2026-12-13");
 assert.equal(agendaFixedDate("2026-12-20","2026-12-13"),"2026-12-20");
 assert.equal(agendaFixedDate("2026-12-12","2026-12-13"),"");
 assert.equal(agendaFixedDate("2026-02-30","2026-12-13"),"");
 assert.equal(agendaFixedDate("abc","2026-12-13"),"");
 assert.equal(agendaFixedDate(null,"2026-12-13"),"");
 assert.equal(agendaNewHref("2026-12-20"),"/schedules/new?date=2026-12-20");
 assert.equal(agendaNewHref("bad"),"/schedules/new");
});
test("날짜 칸 색상: 오늘 주황, 내일 연파랑, 모레 회색, 이후 주말·공휴일",()=>{
 const today="2026-12-16";
 assert.equal(agendaDateTone("2026-12-16",today).ink,"#B3440A");
 assert.equal(agendaDateTone("2026-12-17",today).bg,"#EDF6FF");
 assert.equal(agendaDateTone("2026-12-18",today).bg,"#EDF0F4");
 assert.equal(agendaDateTone("2026-12-19",today).ink,"#2466AD");
 assert.equal(agendaDateTone("2026-12-20",today).ink,"#BC414C");
 assert.equal(agendaDateTone("2026-12-22",today).bg,"#EDF0F4");
 assert.equal(agendaDateTone("2026-12-22",today,"공휴일").ink,"#BC414C");
 assert.equal(agendaDateTone("",today).bg,"#EDF0F4");
});
test("다가오는 일정은 오늘부터 모레까지 종료되지 않은 일정만 표시",()=>{
 const rows=[s("a","2026-12-13"),s("b","2026-12-14"),s("c","2026-12-15"),s("d","2026-12-16"),s("e","2026-12-13","10:00",{visitCompleted:true}),s("f","2026-12-12")];
 assert.deepEqual(agendaUpcomingItems(rows,"2026-12-13",now).map(x=>x.id),["a","b","c"]);
 const unsorted=[s("m","2026-12-15","09:00"),s("n","2026-12-13","15:00"),s("o","2026-12-13","08:00"),s("far","2026-12-16"),s("done","2026-12-13","07:00",{visitCompleted:true}),s("past","2026-12-12")];
 assert.deepEqual(agendaUpcomingItems(unsorted,"2026-12-13",now).map(x=>x.id),["o","n","m"]);
 assert.equal(agendaSubject(s("x","2026-12-13","09:00",{scheduleKind:"other",title:"은행 업무"})),"은행 업무");
 assert.equal(agendaSubject(s("y"),"김민수"),"김민수");
 assert.equal(agendaSubject(s("z","2026-12-13","09:00",{guestName:"박고객"})),"박고객");
});
test("KST 7일 및 완료·지난 일정 분리",()=>{
 assert.equal(scheduleDate(new Date("2026-12-12T15:01:00Z")),"2026-12-13");
 const result=agendaSections([s("later","2026-12-20"),s("today"),s("last","2026-12-19"),s("past","2026-12-12"),s("done","2026-12-13","10:00",{visitCompleted:true})],"2026-12-13",now);
 assert.deepEqual(result.week.map(x=>x.id),["today","last"]);
 assert.deepEqual(result.later.map(x=>x.id),["later"]);
 assert.deepEqual(result.past.map(x=>x.id),["past"]);
 assert.deepEqual(result.completed.map(x=>x.id),["done"]);
});
test("동시간 합치기는 시작시간만 비교하고 기존 종료시간·완료 일정은 무시",()=>{
 const rows=[s("a"),s("b","2026-12-13","09:00"),s("c","2026-12-13","09:30",{endTime:"10:30"}),s("d","2026-12-13","09:00",{visitCompleted:true})];
 assert.deepEqual(groupAgenda(rows.slice(0,3)).map(g=>g.map(x=>x.id)),[["a","b"],["c"]]);
 assert.deepEqual(agendaConflicts(rows,{date:"2026-12-13",time:"09:00"}).map(x=>x.id),["a","b"]);
 assert.equal(agendaConflicts(rows,{date:"2026-12-13",time:"10:00"}).length,0);
 assert.deepEqual(agendaConflicts(rows,{date:"2026-12-13",time:"09:30"}).map(x=>x.id),["c"]);
 assert.equal(agendaConflicts(rows,{date:"2026-12-13",time:"09:00"},"a").length,1);
});
test("초안과 패치에 종료시간이 없다",()=>{
 assert.equal("endTime" in emptyAgenda("visit","2026-12-13"),false);
 assert.equal("endTime" in sanitizeAgendaPatch({time:"09:00",endTime:"10:00"}),false);
});
import {agendaHasContactPhone,agendaContactLabel,agendaContactToSave,agendaJointPhoneToSave,cleanAgendaPhone,agendaHasCustomer} from "./scheduleAgenda";
test("연락처는 선택: 빈 값이어도 모든 종류가 저장 가능하다",()=>{
 const base={date:"2026-12-20",time:"10:00"};
 assert.equal(agendaIssue({...emptyAgenda("visit"),...base,guestName:"김철수"}),null);
 assert.equal(agendaIssue({...emptyAgenda("contract"),...base,guestName:"김철수",jointBrokerage:true,jointBrokeragePhone:""}),null);
 assert.equal(agendaIssue({...emptyAgenda("outing"),...base,location:"서울 강동구 천호동 45-12"}),null);
 assert.equal(agendaIssue({...emptyAgenda("other"),...base,title:"등기부등본 발급"}),null);
 assert.equal(emptyAgenda("visit").contactPhone,"");
 assert.equal(emptyAgenda("contract").jointBrokeragePhone,"");
 assert.equal(emptyAgenda("visit").jointBrokeragePhone,undefined);
});
test("종류별 연락처 칸: 전 종류 노출, 임장·기타는 이름 칸 없이 '연락처'",()=>{
 for(const kind of ["visit","contract","balance","moveIn","outing","other"] as const)assert.equal(agendaHasContactPhone(kind),true);
 assert.deepEqual((["visit","contract","balance","moveIn"] as const).map(agendaContactLabel),Array(4).fill("고객 연락처"));
 assert.deepEqual((["outing","other"] as const).map(agendaContactLabel),["연락처","연락처"]);
 assert.equal(agendaHasCustomer("outing"),false);assert.equal(agendaHasCustomer("other"),false);
 assert.equal(agendaHasJointBrokerage("contract")&&agendaHasJointBrokerage("balance"),true);
 assert.equal(agendaHasJointBrokerage("visit")||agendaHasJointBrokerage("moveIn")||agendaHasJointBrokerage("outing")||agendaHasJointBrokerage("other"),false);
});
test("전화번호 정리: 숫자와 하이픈만, 빈 값·비문자열은 빈 문자열",()=>{
 assert.equal(cleanAgendaPhone(" 010 1234 5678 "),"01012345678");
 assert.equal(cleanAgendaPhone("010-1234-5678"),"010-1234-5678");
 assert.equal(cleanAgendaPhone("02)123.4567 abc"),"021234567");
 assert.equal(cleanAgendaPhone(""),"");assert.equal(cleanAgendaPhone(undefined),"");assert.equal(cleanAgendaPhone(1234),"");
 assert.equal(cleanAgendaPhone("1".repeat(50)).length,20);
});
test("저장 연락처: 직접 입력 고객·임장·기타만 저장하고 등록 고객(customerId)은 복사하지 않는다",()=>{
 assert.equal(agendaContactToSave({kind:"visit",customerId:"",contactPhone:"010-5555-1212"}),"010-5555-1212");
 assert.equal(agendaContactToSave({kind:"visit",customerId:"c1",contactPhone:"010-5555-1212"}),undefined);
 assert.equal(agendaContactToSave({kind:"moveIn",customerId:"c1",contactPhone:"010-5555-1212"}),undefined);
 assert.equal(agendaContactToSave({kind:"outing",customerId:"",contactPhone:"010-7777-0001"}),"010-7777-0001");
 assert.equal(agendaContactToSave({kind:"other",customerId:"",contactPhone:"  "}),undefined);
 assert.equal(agendaContactToSave({kind:"balance",customerId:"",contactPhone:undefined}),undefined);
});
test("저장 공동중개 연락처: 공동중개를 켠 계약·잔금만",()=>{
 assert.equal(agendaJointPhoneToSave({kind:"contract",jointBrokerage:true,jointBrokeragePhone:"02-123-4567"}),"02-123-4567");
 assert.equal(agendaJointPhoneToSave({kind:"balance",jointBrokerage:true,jointBrokeragePhone:""}),undefined);
 assert.equal(agendaJointPhoneToSave({kind:"contract",jointBrokerage:false,jointBrokeragePhone:"02-123-4567"}),undefined);
 assert.equal(agendaJointPhoneToSave({kind:"visit",jointBrokerage:true,jointBrokeragePhone:"02-123-4567"}),undefined);
});
test("오전 9시, 계정별 닫기 및 하루 안 보기",()=>{
 assert.equal(shouldShowDailyAgenda(new Date("2026-12-12T23:59:00Z"),null,null,[s("a")]),false);
 assert.equal(shouldShowDailyAgenda(now,null,null,[s("a")]),true);
 assert.equal(shouldShowDailyAgenda(now,"2026-12-13",null,[s("a")]),false);
 assert.equal(shouldShowDailyAgenda(now,null,"2026-12-13",[s("a")]),false);
 assert.equal(shouldShowDailyAgenda(now,null,null,[]),false);
});
test("오늘이 비어도 내일·모레 일정이 있으면 표시, 3일 밖·종료 일정만이면 숨김",()=>{
 assert.equal(shouldShowDailyAgenda(now,null,null,[s("a","2026-12-14")]),true);
 assert.equal(shouldShowDailyAgenda(now,null,null,[s("a","2026-12-15")]),true);
 assert.equal(shouldShowDailyAgenda(now,null,null,[s("a","2026-12-16")]),false);
 assert.equal(shouldShowDailyAgenda(now,null,null,[s("a","2026-12-14","10:00",{visitCompleted:true})]),false);
 assert.equal(shouldShowDailyAgenda(now,"2026-12-13",null,[s("a","2026-12-14")]),false);
 assert.equal(shouldShowDailyAgenda(now,null,"2026-12-13",[s("a","2026-12-14")]),false);
 const yearEnd=new Date("2026-12-30T00:00:00Z");
 assert.equal(shouldShowDailyAgenda(yearEnd,null,null,[s("a","2027-01-01")]),true);
 assert.equal(agendaDateBlock("2027-01-01","2026-12-30").weekday,"모레");
});
test("날짜·시간 파싱 및 기타일정 제목 원문",()=>{
 assert.deepEqual(parseAgendaText("내일 오후 2시 30분",now),{date:"2026-12-14",time:"14:30"});
 assert.deepEqual(parseAgendaText("모레 09:10",now),{date:"2026-12-15",time:"09:10"});
 assert.equal(parseAgendaText("오늘 2시",now).time,undefined);
 assert.equal(validDate("2026-02-30"),false);
 assert.equal(agendaIssue({...emptyAgenda("other"),date:"2026-12-13",time:"10:00"}),"일정명을 입력해 주세요.");
 assert.equal(agendaLabel(s("a",undefined,undefined,{scheduleKind:"other",title:"회의 원문"})),"회의 원문");
 assert.deepEqual(sanitizeAgendaPatch({date:"2026-02-30",time:"25:00",notes:"메모",customerId:"bad"}),{notes:"메모"});
});
test("비용 예약 및 전화번호 마스킹",()=>{
 assert.ok(reserveScheduleAiMicros("일정")>estimatedScheduleAiMicros(1,1));
 assert.equal(redactScheduleAiText("010-1234-5678"),"[연락처 제외]");
});

test("빈 일정도 KST 오늘부터 7일 날짜·요일을 표시하고 일정을 날짜별로 모은다",()=>{
 const dates=agendaWeekDates("2026-12-29");
 assert.deepEqual(dates,["2026-12-29","2026-12-30","2026-12-31","2027-01-01","2027-01-02","2027-01-03","2027-01-04"]);
 const groups=agendaDayGroups([s("a","2026-12-29","09:00"),s("b","2026-12-29","10:00"),s("c","2027-01-01")],dates);
 assert.deepEqual(groups.map(g=>g.items.map(x=>x.id)),[["a","b"],[],[],["c"],[],[],[]]);
 assert.equal(agendaDayLabel("2026-12-29","2026-12-29"),"12월 29일 (화)");
 assert.equal(agendaDayLabel("2027-01-01","2026-12-29"),"2027년 1월 1일 (금)");
 assert.equal(agendaDayLabel("","2026-12-29"),"날짜 미정");
 assert.equal(agendaDayGroups([],dates).length,7);
});

test("연월 묶기, 7일 이후에도 동일 월 단일 헤더와 날짜 블록",()=>{
 const dates=agendaWeekDates("2026-12-29");
 const days=agendaDayGroups([s("a","2027-01-05"),s("b","2026-12-30")],dates);
 const months=agendaMonthGroups(days);
 assert.deepEqual(months.map(m=>m.month),["2026-12","2027-01"]);
 assert.equal(months[1].days.at(-1)?.date,"2027-01-05");
 assert.equal(agendaMonthLabel(months[1].month),"2027년 1월");
 assert.deepEqual(agendaDateBlock("2026-12-25","2026-12-24","성탄절"),{number:"25",weekday:"내일",color:"#DC2626"});
 assert.equal(agendaDateBlock("2026-12-13","2026-12-13").color,"#EA580C");
 assert.equal(agendaDateBlock("2026-12-26","2026-12-24").color,"#3182F6");
});
test("공식 기본 공휴일 및 API 임시공휴일 응답을 검증",()=>{
 const year=baseKoreanHolidays("2027");
 assert.equal(year["2027-12-25"],"성탄절");
 assert.equal(year["2027-05-03"],"대체공휴일");
 assert.equal(year["2027-07-17"],"제헌절");
 assert.equal(baseKoreanHolidays("2026")["2026-12-28"],undefined);
 assert.deepEqual(parseKoreanHolidayItems([
  {locdate:20261228,dateName:"임시공휴일",isHoliday:"Y"},
  {locdate:20261225,dateName:"기독탄신일",isHoliday:"Y"},
  {locdate:20261229,dateName:"임시공휴일",isHoliday:"N"},
  {locdate:20261232,dateName:"invalid",isHoliday:"Y"},
  {locdate:20271228,dateName:"wrong year",isHoliday:"Y"},
 ],"2026"),{"2026-12-28":"임시공휴일","2026-12-25":"성탄절"});
});

test("일정 유형별 최소 항목과 공동중개 선택값",()=>{
 const date="2026-12-18",time="14:00";
 const draft=(kind:Schedule["scheduleKind"])=>({...emptyAgenda(kind!,date),time});
 assert.equal(agendaMissingField(draft("visit")),"customer");
 assert.equal(agendaIssue({...draft("visit"),guestName:"김민수"}),null);
 for(const kind of ["contract","balance","moveIn"] as const){
  assert.equal(agendaMissingField(draft(kind)),"subject");
  assert.equal(agendaIssue({...draft(kind),guestName:"김민수"}),null);
  assert.equal(agendaIssue({...draft(kind),location:"천호동 123-4"}),null);
  assert.equal(agendaIssue({...draft(kind),propertyIds:["p1"]}),null);
 }
 assert.equal(agendaIssue({...draft("outing"),location:"천호동 45-12"}),null);
 assert.equal(agendaMissingField(draft("outing")),"address");
 assert.equal(agendaIssue({...draft("other"),title:"은행 방문"}),null);
 assert.equal(agendaIssue(draft("visit"),false),null);
 assert.equal(agendaHasJointBrokerage("contract"),true);
 assert.equal(agendaHasJointBrokerage("balance"),true);
 assert.equal(agendaHasJointBrokerage("moveIn"),false);
 assert.equal(sanitizeAgendaPatch({jointBrokerage:false}).jointBrokerage,false);
 assert.equal(sanitizeAgendaPatch({jointBrokerage:"true"}).jointBrokerage,undefined);
});
test("번호·유형 이름 직접 선택 및 짧은 필드 순차 입력에 AI 필요 없음",()=>{
 assert.deepEqual(resolveAgendaKind("2번"),{kind:"contract",remainder:""});
 assert.deepEqual(resolveAgendaKind("고객 방문일정"),{kind:"visit",remainder:""});
 const choice=resolveAgendaKind("12월 18일 오후 2시에 성내동 아파트 잔금 일정 잡아줘.");
 assert.equal(choice?.kind,"balance");
 assert.ok(choice?.remainder.includes("성내동 아파트"));
 const date=applyAgendaAnswer(emptyAgenda("balance"),"2026-12-18 14:00");
 assert.equal(date.needsAi,false);
 assert.equal(date.next.date,"2026-12-18");
 assert.equal(date.next.time,"14:00");
 assert.equal(agendaQuestion(date.next),"고객명 또는 물건지 주소를 말씀해 주세요.");
 const name=applyAgendaAnswer(date.next,"김민수 고객");
 assert.equal(name.next.guestName,"김민수");
 assert.equal(name.needsAi,false);
 assert.equal(agendaIssue(name.next),null);
 const address=applyAgendaAnswer(date.next,"천호동 현대아파트 503호");
 assert.equal(address.next.location,"천호동 현대아파트 503호");
 assert.equal(address.needsAi,false);
 assert.equal(agendaIssue(address.next),null);
 const joint=applyAgendaAnswer(address.next,"공동중개 안 해");
 assert.equal(joint.next.jointBrokerage,false);
 assert.equal(joint.needsAi,false);
 assert.equal(parseJointBrokerage("공동중개 해"),true);
 assert.equal(parseJointBrokerage("공동중개 아님"),false);
 const oneShot=applyAgendaAnswer(emptyAgenda("balance"),choice!.remainder);
 assert.equal(oneShot.next.location,"성내동 아파트");
 assert.equal(oneShot.needsAi,false);
});
test("보기 선택: 1~6 표기별·이름·내용 전달 순서",()=>{
 const names=["고객 방문일정","계약서 작성","잔금일정","입주일정","임장일정","기타일정"];
 const kinds=["visit","contract","balance","moveIn","outing","other"];
 for(const [i,name] of names.entries()){
  const n=i+1,ordinal=["첫","두","세","네","다섯","여섯"][i];
  for(const text of [`${n}`,`${n}번`,`${n} 번.`,`${"일이삼사오육"[i]}번`,`${n}번 선택해 줘`,`${n}번이요`,`${n}번으로 할게`,`${ordinal} 번째`,name,`${name}이요`,`${name}으로 해줘`,`${n}번 ${name}`])
   assert.deepEqual(resolveAgendaKind(text),{kind:kinds[i],remainder:""},text);
  for(const text of [`${n}번 내일 오후 2시 상담`,`${name} 내일 오후 2시 상담`,`${n}번 ${name} 내일 오후 2시 상담`])
   assert.deepEqual(resolveAgendaKind(text),{kind:kinds[i],remainder:"내일 오후 2시 상담"},text);
 }
 assert.deepEqual(resolveAgendaKind("3번 이번 주 금요일"),{kind:"balance",remainder:"이번 주 금요일"});
 assert.deepEqual(resolveAgendaKind("3번?"),{kind:"balance",remainder:""});
 assert.equal(resolveAgendaKind("9번 잔금일정"),null);
});
test("보기 선택: 범위 밖·날짜/시각 단독·애매한 선택·낭독 문장은 선택하지 않음",()=>{
 for(const text of ["0","7번","12","3시","3 시","오후 2시","6월 3일","6 월 3일","내일","이번 주 금요일","3번지","1번 2번","1번, 3번","2번 말고 3번","첫 번째 두 번째","1번 잔금일정","고객 방문일정 계약서 작성","잔금일정 또는 입주일정","첫 번째는 고객 방문일정입니다."])
  assert.equal(resolveAgendaKind(text),null,text);
});
test("기타 제목 및 내용 원문 보존, 날짜만 바꿔도 제목 유지",()=>{
 const title=applyAgendaAnswer(emptyAgenda("other"),"은행 대출 상담");
 assert.equal(title.next.title,"은행 대출 상담");
 assert.equal(title.needsAi,false);
 const details=applyAgendaAnswer(title.next,"대출 상담 및 서류 제출");
 assert.equal(details.next.notes,"대출 상담 및 서류 제출");
 const when=applyAgendaAnswer(details.next,"2026-12-18 14:00");
 assert.equal(when.next.title,"은행 대출 상담");
 assert.equal(when.next.notes,"대출 상담 및 서류 제출");
 assert.equal(agendaIssue(when.next),null);
 assert.equal(when.needsAi,false);
});

test("일시 선택은 날짜 선택 즉시 시간 단계로 가고, 취소 시 확정할 값이 없다",()=>{
 const start=reduceAgendaDateTime(CLOSED_AGENDA_DATE_TIME,{type:"open",date:"2026-12-31"});
 assert.deepEqual(start,{step:"date",pendingDate:"2026-12-31"});
 assert.equal(commitAgendaDateTime(start,"14:35"),null);
 const selected=reduceAgendaDateTime(start,{type:"pickDate",date:"2027-01-01"});
 assert.deepEqual(selected,{step:"time",pendingDate:"2027-01-01"});
 assert.deepEqual(commitAgendaDateTime(selected,"14:35"),{date:"2027-01-01",time:"14:35"});
 const back=reduceAgendaDateTime(selected,{type:"back"});
 assert.deepEqual(back,{step:"date",pendingDate:"2027-01-01"});
 assert.equal(commitAgendaDateTime(back,"12:00"),null);
 assert.equal(commitAgendaDateTime(reduceAgendaDateTime(selected,{type:"cancel"}),"14:35"),null);
 assert.deepEqual(reduceAgendaDateTime(start,{type:"pickDate",date:"2026-02-30"}),start);
 assert.equal(commitAgendaDateTime(selected,"24:00"),null);
});
test("연도 생략 표시와 정확한 자정·정오·분 보존",()=>{
 assert.equal(formatAgendaPickerDate("2027-01-01"),"1월 1일 (금)");
 assert.equal(formatAgendaPickerDateTime("2027-01-01","00:01"),"1월 1일 (금) 오전 12:01");
 assert.equal(formatAgendaPickerDateTime("2027-01-01","12:00"),"1월 1일 (금) 오후 12:00");
 assert.equal(formatAgendaPickerDateTime("2026-12-24","14:37"),"12월 24일 (목) 오후 2:37");
 assert.equal(formatAgendaPickerTime("25:00"),"");
});

test("7일 카드는 화면의 남는 높이에 맞추되 최소 크기와 월 경계를 보존",()=>{
 const single=agendaWeekCardHeight(800,105,65,1);
 const crossing=agendaWeekCardHeight(800,105,65,2);
 assert.ok(single>=80);
 assert.ok(105+65+17+28+4+single*7<=800);
 assert.ok(crossing<single);
 assert.equal(agendaWeekCardHeight(320,140,70,1),56);
 assert.equal(agendaWeekCardHeight(NaN,0,0,1),56);
});

test("공동중개 상호는 선택값이고 기존 일정 및 해제 상태 표시 안전",()=>{
 assert.equal(agendaJointBrokerageLabel({jointBrokerage:true}),"공동중개");
 assert.equal(agendaJointBrokerageLabel({jointBrokerage:true,jointBrokerageName:" 천호공인중개사 "}),"공동중개 · 천호공인중개사");
 assert.equal(agendaJointBrokerageLabel({jointBrokerage:false,jointBrokerageName:"천호공인중개사"}),"");
 assert.equal(cleanJointBrokerageName("가".repeat(110)).length,100);
});

test("한국시간 연말, 상대 주/월 및 한글 시각",()=>{
 const now=new Date("2026-12-30T16:00:00Z");
 assert.deepEqual(parseAgendaText("이번 주 토요일 오후 두 시",now),{date:"2027-01-02",time:"14:00"});
 assert.deepEqual(parseAgendaText("다다음 주 월요일 오전 열 시",now),{date:"2027-01-11",time:"10:00"});
 assert.deepEqual(parseAgendaText("돌아오는 토요일 오후 세 시 반",now),{date:"2027-01-02",time:"15:30"});
 assert.equal(parseAgendaText("다가오는 월요일",now).date,"2027-01-04");
 assert.equal(parseAgendaText("다음 달 3일",now).date,"2027-01-03");
 assert.equal(parseAgendaText("다음 달 32일",now).date,undefined);
 assert.equal(parseAgendaText("오는 토요일 두 시",now).time,undefined);
});

import {agendaUpcomingList,agendaRecords,prependHistoryPage,trimRecentHistory,scheduleDate,scheduleUpcomingFilter} from "./scheduleAgenda";
const hs=(id:string,visitDate?:string,extra:Partial<Schedule>={})=>({id,visitDate,visitTime:"10:00",scheduleKind:"other",properties:[],...extra}) as unknown as Schedule;
const NOW=new Date("2026-12-18T03:00:00Z");
test("이전 일정 — 서버 날짜 기준은 Asia/Seoul YYYY-MM-DD",()=>{
 assert.equal(scheduleDate(new Date("2026-12-17T15:30:00Z")),"2026-12-18");
 assert.equal(scheduleDate(new Date("2026-12-17T14:59:00Z")),"2026-12-17");
 assert.equal(scheduleUpcomingFilter("2026-12-18"),"payload->>visitDate.gte.2026-12-18,payload->>visitDate.is.null,payload->>visitDate.eq.");
});
test("첫 화면 예정 목록은 오늘 이후·미정의 미종료 일정만",()=>{
 const items=[hs("past","2026-12-17"),hs("today","2026-12-18"),hs("future","2026-12-25"),hs("none"),hs("done","2026-12-19",{visitCompleted:true})];
 assert.deepEqual(agendaUpcomingList(items,"2026-12-18",NOW).map(s=>s.id),["today","future","none"]);
});
test("이전 기록 — 지난 기록과 종료한 당일·미래·미정을 합치고 중복·삭제 대상 없이 오래된 순",()=>{
 const past=[hs("p2","2026-12-16",{visitCompleted:true}),hs("p1","2026-12-10")];
 const cached=[hs("doneToday","2026-12-18",{visitCompleted:true}),hs("doneNone",undefined,{visitCompleted:true}),hs("active","2026-12-20"),hs("p2","2026-12-16",{visitCompleted:true}),hs("oldCached","2026-12-01",{visitCompleted:true})];
 assert.deepEqual(agendaRecords(past,cached,"2026-12-18",NOW).map(s=>s.id),["p1","p2","doneToday","doneNone"]);
});
test("지난 일정이 없으면 빈 목록",()=>{
 assert.deepEqual(agendaRecords([],[],"2026-12-18",NOW),[]);
});
test("날짜 페이지 — 오래된 페이지를 위에 붙이고 같은 id는 중복 없이 유지",()=>{
 const current=[hs("c","2026-12-15"),hs("d","2026-12-16")];
 const merged=prependHistoryPage(current,[hs("a","2026-12-08"),hs("c","2026-12-15"),hs("b","2026-12-09")]);
 assert.deepEqual(merged.map(s=>s.id),["a","b","c","d"]);
 assert.deepEqual(prependHistoryPage(merged,[]).map(s=>s.id),["a","b","c","d"]);
});
test("세션 메모리 재사용은 최근 7일치만 남기고 다음 조회 경계를 옮긴다",()=>{
 const page={items:[hs("a","2026-12-05"),hs("b","2026-12-12"),hs("c","2026-12-17")],hasMore:false,nextBefore:"2026-12-05"};
 const trimmed=trimRecentHistory(page,"2026-12-18");
 assert.deepEqual(trimmed.items.map(s=>s.id),["b","c"]);
 assert.equal(trimmed.hasMore,true);
 assert.equal(trimmed.nextBefore,"2026-12-11");
 const recent={items:[hs("b","2026-12-12")],hasMore:true,nextBefore:"2026-12-12"};
 assert.equal(trimRecentHistory(recent,"2026-12-18"),recent);
});

import {scheduleAiInput} from "./scheduleAiPolicy";
test("기타 일정의 제목/내용 합계 200자 및 종류 제한",()=>{
 assert.ok(scheduleAiInput("other","가".repeat(100),"나".repeat(100)));
 assert.equal(scheduleAiInput("other","가".repeat(100),"나".repeat(101)),null);
 for(const kind of ["visit","contract","balance","moveIn","outing"])assert.equal(scheduleAiInput(kind,"제목","내용"),null);
});

test("계약·잔금: 일정에 직접 저장한 거래 종류·금액이 연결 매물보다 우선하고 주소만 쓴 일정에도 보인다",()=>{
 const own=agendaListSummary(s("a",undefined,undefined,{scheduleKind:"contract",location:"서울 마포구 합정동 123-4 달빛하우스 301호",contractDealType:"월세",contractDeposit:5000,contractMonthlyRent:85}));
 assert.equal(own.amount,"월세 · 보증금 5,000만 / 월세 85만");
 assert.equal(own.address,"서울 마포구 합정동 123-4");assert.equal(own.detail,"달빛하우스 301호");
 const sale=agendaListSummary(s("b",undefined,undefined,{scheduleKind:"balance",location:"서울 1",contractDealType:"매매",contractDeposit:45000}));
 assert.ok(sale.amount?.startsWith("매매 · ")&&sale.amount.includes("4억"),sale.amount);
 const none=agendaListSummary(s("c",undefined,undefined,{scheduleKind:"contract",location:"서울 1"}));
 assert.equal(none.amount,undefined);
});
test("임장 제목은 전화번호, 번호가 없으면 종류 이름",()=>{
 assert.equal(agendaSubject(s("a",undefined,undefined,{scheduleKind:"outing",contactPhone:"01000003321"})),"010-0000-3321");
 assert.equal(agendaSubject(s("b",undefined,undefined,{scheduleKind:"outing"})),"");
});
test("고객을 직접 입력한 방문 일정은 일정에 적은 거래 종류·금액을, 불러온 고객은 고객 희망 조건을 목록에 보인다",()=>{
 const own={id:"v1",scheduleKind:"visit",customerId:"",guestName:"길소율",contractDealType:"월세",contractDeposit:5000,contractMonthlyRent:85,properties:[]} as unknown as Schedule;
 assert.equal(agendaListSummary(own).condition,"월세 · 보증금 5,000만 / 월세 85만");
 const sale={...own,contractDealType:"매매",contractDeposit:35000,contractMonthlyRent:undefined} as unknown as Schedule;
 assert.match(agendaListSummary(sale).condition,/^매매 · /);
 // 거래 종류를 적지 않았으면 비워 둔다
 assert.equal(agendaListSummary({...own,contractDealType:undefined} as unknown as Schedule).condition,"");
 // 불러온 고객이면 일정에 남은 값이 아니라 고객의 희망 조건을 쓴다
 const linked={...own,customerId:"c1"} as unknown as Schedule;
 assert.equal(agendaListSummary(linked,{dealType:"전세",deposit:20000} as never).condition,"전세 · 보증금 2억");
 assert.equal(agendaListSummary(linked).condition,"");
});
