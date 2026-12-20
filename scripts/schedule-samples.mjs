// SQL을 출력할 뿐 DB에 연결하지 않는다. 사용법은 docs/SCHEDULE_SAMPLE_CHECKLIST.md 참고.
import { parseArgs } from "node:util";
import { require as load } from "tsx/cjs/api";

const {agendaMissingField,agendaIssue,agendaContactToSave,emptyAgenda,scheduleDate,addAgendaDays,validDate,validTime} =
  load("../src/lib/scheduleAgenda.ts",import.meta.url);
const {assignVisitSlotTimes,visitDirectPrepare,visitContacts,visitSlotKey} =
  load("../src/lib/visitScheduleProperties.ts",import.meta.url);
const {buildRouteSummary}=load("../src/lib/distance.ts",import.meta.url);
const fingerprints=[
  "54106d17ca79744c309f605ad067c3391766d23e73ff4e45ce0c86fe62ecd6d4",
  "ed33c869a1cd7023f53b3e6fe04293fd22b15c5e522328aa27c8b0c9669ec16a",
  "ba3373d4095d109320574fc5afdf0087cddbc679299bbfc8f2aea2c5a29e4520"
];
const {positionals,values}=parseArgs({allowPositionals:true,options:{
  test1:{type:"boolean"},test2:{type:"boolean"},test3:{type:"boolean"},all:{type:"boolean"},
  local:{type:"string"},start:{type:"string"}
}});
const [op]=positionals;
const targets=["test1","test2","test3","all","local"].filter(k=>values[k]!==undefined);
const start=values.start??addAgendaDays(scheduleDate(),1);
if(positionals.length!==1||!["check","add","clean"].includes(op)||targets.length!==1||
   !validDate(start)||values.local!==undefined&&!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(values.local)){
  throw Error("check|add|clean 뒤에 --test1, --test2, --test3, --all 또는 --local 격리계정UUID 중 하나를 지정하세요. 날짜는 --start YYYY-MM-DD");
}
const tag="[샘플]";
const label=(key,text)=>tag+" "+key+" "+text;
const tel=n=>"010-0000-"+String(n).padStart(4,"0");
const fake=/^010-0000-\d{4}$/;
const specs=[
  ["V1","visit",["listed"],true,"등록 고객·불러온 매물"],
  ["V2","visit",["own","agency"],false,"직접 고객·공동중개"],
  ["V3","visit",["own","agency","external"],true,"협업 매물·주소"],
  ["V4","visit",["agency","own","own","external"],false,"네 곳·자동 시간"],
  ["V5","visit",["external","own","own","agency","own"],true,"다섯 곳·전화"],
  ["V6","visit",["own","agency","external","own","agency","own"],false,"여섯 곳·다섯 구간"],
  ["O1","outing",["listed"],false,"임장·현장 연락처"],
  ["S1","other",[],false,"기타·서류 점검"],
];
function property(code,kind,index,number){
  const key=code+"-"+(index+1), joint=kind==="agency"||kind==="external";
  const dealType=["월세","전세","매매"][index%3];
  const floor=String(index+3)+"01";
  // 불러오기 1곳은 아래 SQL에서 같은 소유자의 실제 매물 ID·주소·거래 조건을 사용한다.
  const p={
    id:"qa_schedule_v2_SLOT_"+key,buildingName:label(key,"검증빌딩"),roomNo:floor+"호",
    address:"서울 종로구 평창동 "+(9200+number)+"-7",
    unitAddress:{buildingNameNone:false,buildingName:label(key,"검증빌딩"),dongMode:"dong",dong:"101",floorKind:"above",ho:floor},
    visitManualTime:false,visitPriceKnown:true,workspaceShared:false,partnerAgencyShared:false,
    ...(kind==="listed"?{listedFromId:"LISTED"}:{visitScheduleOnly:true}),
    ...(kind==="external"?{visitExternalId:"sample_external_SLOT_"+key,visitPublicRegion:"종로구 평창동"}:{}),
    hasPartnerAgency:joint,
    partnerAgency:joint?{name:label(key,kind==="external"?"협업 사무소":"공동중개 사무소"),phone:tel(300+number),dong:"평창동"}:{name:"",phone:"",dong:""},
    ...(!joint?{visitContactPhone:tel(100+number),visitLandlordPhone:tel(200+number)}:{}),
    roomType:kind==="listed"?"오피스텔":"아파트",dealType,deposit:[3500,21000,75000][index%3],
    ...(dealType==="월세"?{monthlyRent:135}:{}),roomCount:3,bathroomCount:2,usableArea:65,
    maintenanceFee:18,maintenanceIncludes:["수도","인터넷"],parkingType:"유",parkingFeeType:"별도",parkingFee:8,
    loanAvailable:"유",insuranceType:"유",petAllowed:"무",elevator:true,options:["에어컨","냉장고","세탁기"],
    moveInFrom:addAgendaDays(start,20),moveInTo:addAgendaDays(start,45),moveInSingle:false,moveInVacant:false,moveInNegotiable:false,
    moveInDate:addAgendaDays(start,20)+" ~ "+addAgendaDays(start,45),
    notes:label(key,joint?"중개사 연락처 확인":"임차인·임대인 전화 확인")
  };
  return visitDirectPrepare(p);
}

function validate(s){
  const draft={...emptyAgenda(s.scheduleKind),...s,date:s.visitDate,time:s.visitTime,guestName:s.guestName??"",
    customerId:s.customerId??"",propertyIds:s.properties.map(p=>p.id)};
  const bad=agendaMissingField(draft)||agendaIssue(draft)||s.location!==undefined||!s.title.startsWith(tag)||
    s.workspaceShared!==false||s.visitCompleted||s.notes.startsWith("장소:")||
    (s.customerId?s.contactPhone!==undefined:!fake.test(agendaContactToSave(draft)))||
    s.properties.length>6||new Set(s.properties.map(visitSlotKey)).size!==s.properties.length||
    s.routeSummary.length!==Math.max(s.properties.length-1,0)||
    s.properties.some(p=>!p.address.trim()||!validTime(p.arriveTime)||!p.visitPriceKnown||!p.dealType||!p.roomType||!p.deposit||
      visitContacts(p).length!==(p.hasPartnerAgency?1:2)||visitContacts(p).some(c=>!fake.test(c.phone)));
  if(bad)throw Error("일정 등록 규칙 위반 "+s.id);
}
const plans=specs.map(([code,scheduleKind,kinds,linked,hint],i)=>{
  const visitTime=i<6?"09:00":"15:00";
  const properties=assignVisitSlotTimes(kinds.map((kind,j)=>property(code,kind,j,i*10+j)),visitTime);
  const s={id:"qa_schedule_v2_SLOT_"+code,scheduleKind,title:label(code,hint),visitDate:addAgendaDays(start,i%6),visitTime,
    properties,routeSummary:buildRouteSummary(properties),visitCompleted:false,workspaceShared:false,
    notes:scheduleKind==="visit"?label(code,"중개사무소 상담실")+"\n"+hint:label(code,hint),
    ...(linked?{customerId:"CUSTOMER"}:{contactPhone:tel(500+i),...(scheduleKind==="visit"?{guestName:label(code,"방문 고객")}:{})})};
  validate(s);
  return s;
});
if(new Set(plans.map(s=>s.visitDate+s.visitTime)).size!==plans.length)throw Error("중복 일시");

// 계정 원문을 저장하지 않는다. 운영 대상은 ID 지문과 이메일 로컬 파트 모두 일치해야 한다.
const slot=targets[0];
const ids=slot==="all"?[1,2,3]:[values.local?1:Number(slot.slice(-1))];
const owners=values.local
  ? "select 1 as slot,u.id from auth.users u where u.id='"+values.local+"' and u.deleted_at is null and split_part(lower(u.email),'@',1) ~ '^e2e[0-9a-f]{6}$'"
  : "select v.slot,u.id from auth.users u join (values "+ids.map(n=>"("+n+",'"+fingerprints[n-1]+"')").join(",")+
    ") v(slot,sig) on encode(sha256(convert_to(u.id::text,'UTF8')),'hex')=v.sig and split_part(lower(u.email),'@',1)='test'||v.slot where u.deleted_at is null";
const expected=ids.length*plans.length;
const literal=JSON.stringify(plans).replaceAll("'","''");
const source=`with owners as (${owners}), bindings as (
  select o.*, c.id customer, p.id listing,p.payload prop from owners o
  join lateral (select c.id from public.customers c where c.user_id=o.id and c.deleted_at is null
    and c.workspace_shared=false and c.payload->>'contractCompleted' is distinct from 'true'
    and c.payload->>'name'<>'' and regexp_replace(c.payload->>'phone','[^0-9]','','g') ~ '^0100000[0-9]{4}$'
    order by (c.payload->>'name' like '[샘플]%') desc,c.id limit 1) c on true
  join lateral (select p.id,p.payload from public.listed_properties p where p.user_id=o.id
    and p.deleted_at is null and p.workspace_shared=false and p.payload->>'contractCompleted' is distinct from 'true'
    and p.payload->>'hasPartnerAgency'='false' and length(trim(p.payload->>'address'))>0
    and p.payload->>'roomType'='오피스텔' and p.payload->>'dealType'='월세'
    and (p.payload->>'deposit')::numeric>0 and (p.payload->>'monthlyRent')::numeric>0
    order by p.id limit 1) p on true
), templates as (
  select b.*,replace(replace(v::text,'SLOT',b.slot::text),'"CUSTOMER"',to_jsonb(b.customer)::text)::jsonb j
  from bindings b cross join jsonb_array_elements('${literal}'::jsonb) v
), samples as (
  select slot,id owner,j->>'id' k,
    case when j#>>'{properties,0,listedFromId}'='LISTED' then
      jsonb_set(j,'{properties,0}',((j#>'{properties,0}')-'unitAddress') ||
        jsonb_strip_nulls(jsonb_build_object('listedFromId',listing,'address',prop->>'address',
          'buildingName',coalesce(prop->>'buildingName',''),'roomNo',coalesce(prop->>'roomNo',''),
          'unitAddress',prop->'unitAddress','roomCount',prop->'roomCount','bathroomCount',prop->'bathroomCount',
          'deposit',prop->'deposit','monthlyRent',prop->'monthlyRent','usableArea',prop->'usableArea')))
    else j end body from templates
)`;
const inspect=`${source}
select slot,count(*) as planned,count(s.id) as present,
  count(*) filter(where s.id is not null and (s.user_id is distinct from m.owner or
    s.workspace_shared is not false or s.workspace_id is not null or s.workspace_share_generation<>0
    or s.created_by is distinct from m.owner or s.deleted_at is not null or
    (s.payload-'createdAt'-'updatedAt') is distinct from m.body)) as violations
from samples m left join public.schedules s on s.id=m.k group by slot order by slot`;
const action=op==="add"?`
   if not found_row then
     insert into public.schedules(id,user_id,payload,created_by,created_by_name,workspace_shared,created_at,updated_at)
       values(r.k,r.owner,r.body||jsonb_build_object('createdAt',stamp,'updatedAt',stamp),r.owner,'[샘플]',false,at_time,at_time);
   end if;`:`
   if found_row then
     if exists(select 1 from public.in_app_share_banner_claims where kind='navi' and item_id=r.k)
       or exists(select 1 from public.navi_meeting_parse_samples where schedule_id=r.k)
       or exists(select 1 from public.alert_acknowledgements where strpos(event_key,r.k)>0)
       or exists(select 1 from public.alert_push_log where strpos(pair_key,r.k)>0)
       then raise exception 'sample has references'; end if;
     delete from public.schedules where user_id=r.owner and id=r.k;
   end if;`;
const write=`do $samples$
declare r record; oldrow public.schedules%rowtype; n int:=0; found_row boolean;
  at_time timestamptz:=statement_timestamp(); stamp text:=to_char(at_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
 for r in ${source} select * from samples order by slot,k loop
   n:=n+1;
   select * into oldrow from public.schedules where id=r.k for update;
   found_row:=found;
   if found_row and (oldrow.user_id is distinct from r.owner or oldrow.created_by is distinct from r.owner
     or oldrow.created_by_name is distinct from '[샘플]' or oldrow.deleted_at is not null or oldrow.workspace_shared is not false
     or oldrow.workspace_id is not null or oldrow.workspace_share_generation<>0
     or oldrow.updated_at is distinct from oldrow.created_at or oldrow.payload->>'updatedAt' is distinct from oldrow.payload->>'createdAt'
     or (oldrow.payload-'createdAt'-'updatedAt') is distinct from r.body)
     then raise exception 'sample changed or ID collision'; end if;
   ${action}
 end loop;
 if n<>${expected} then raise exception 'account or source mismatch'; end if;
end $samples$`;
console.log((op==="check"?inspect:write)+";");
