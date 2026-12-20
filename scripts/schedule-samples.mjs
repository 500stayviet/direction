// SQL만 출력한다. 실행 대상과 정리 절차는 docs/SCHEDULE_SAMPLE_CHECKLIST.md 참고.
import { parseArgs } from "node:util";

const { positionals: [op], values, positionals } = parseArgs({
  allowPositionals: true, options: { test1: { type: "boolean" }, local: { type: "string" } },
});
const local = values.local;
if (positionals.length !== 1 || !["check", "add", "clean"].includes(op) ||
    Number(Boolean(values.test1)) + Number(local !== undefined) !== 1 ||
    (local !== undefined && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(local))) {
  throw Error("check|add|clean 뒤에 --test1 또는 --local 격리계정UUID를 지정하세요.");
}
const tag = "[샘플]";
const id = code => "schedule_sample_v1_" + code;
const tel = i => "0100000" + String(i).padStart(4, "0");
const label = (code, text) => tag + " " + code + " " + text;
const note = (code, text) => label(code, "열면 이렇게 보여야 함 · " + text);
const long = "긴이름과조건이아주많은고객의카드가좁은화면에표시되는지확인".repeat(2);
const moveInFrom = "2027-03-01", moveInTo = "2027-04-01";
const customers = [
  ["C1","전체 조건","방 4·화장실 2·월세 범위",{}],
  ["C2","","이름 자리에 번호",{roomType:"오피스텔",roomCount:2,bathroomCount:1}],
  ["C3","불러온 고객","전세 단일 금액",{dealType:"전세",deposit:56000,depositSingle:true,roomType:"3룸+",roomCount:3}],
  ["C4",long,"긴 이름·금액 두 범위",{roomCount:6,bathroomCount:3,deposit:123456,depositTo:234567,monthlyRent:1234,monthlyRentTo:2345}],
  ["C5","건물 매수","건물·희망 면적",{roomType:"건물",buildingKind:"상가주택(다가구)",dealType:"매매",deposit:180000,depositTo:270000,nonOccupancy:true}],
  ["C6","토지 매수","토지·지목",{roomType:"토지",landCategory:"대",dealType:"매매",deposit:45000,depositTo:52000,nonOccupancy:true}],
].map(([code,name,hint,patch],i)=>{
  const c = {
    id:id(code), name:name?label(code,name):"", phone:tel(i+1), notes:note(code,hint),
    dealType:"월세",roomType:"아파트",roomCount:4,bathroomCount:2,
    deposit:2000,depositTo:5000,depositSingle:false,monthlyRent:90,monthlyRentTo:160,monthlyRentSingle:false,
    moveInFrom,moveInTo,moveInSingle:false,moveInDate:moveInFrom+" ~ "+moveInTo,nonOccupancy:false,
    loanNeeded:"유",loanType:"일반대출",insuranceNeeded:"유",elevatorNeeded:"유",
    preferredOptions:["냉장고","에어컨","세탁기","가스레인지","붙박이장"],parkingType:"유",carType:"SUV",petAllowed:"유",
    preferredGus:["종로구","은평구"],preferredDongs:["종로구|청운동","종로구|평창동","은평구|진관동","은평구|불광동"],
    contractCompleted:false,siteShared:false,workspaceShared:false,usableArea:34,...patch
  };
  if(c.dealType!=="월세") for(const k of ["monthlyRent","monthlyRentTo","monthlyRentSingle"]) delete c[k];
  if(c.depositSingle)delete c.depositTo;
  if(c.nonOccupancy)for(const k of ["moveInFrom","moveInTo","moveInDate","roomCount","bathroomCount","preferredOptions","insuranceNeeded","carType","elevatorNeeded"]) delete c[k];
  if(c.nonOccupancy) Object.assign(c,{moveInDate:c.roomType==="토지"?"":"비입주",loanNeeded:"무",loanType:"해당없음",moveInFrom:"",moveInTo:"",parkingType:"무",petAllowed:"무"});
  c.budget=[c.deposit,c.depositTo].filter(Boolean).join("~")+(c.monthlyRent?" / "+c.monthlyRent+"~"+c.monthlyRentTo:"");
  return c;
});
const broker = {name:label("P","공동중개 사무소"),phone:tel(80),dong:"평창동"};
const ranges = {원룸:1,투룸:2,"3룸+":3,상가:1,사무실:1};
function property(code,i,kind,time) {
  const key=code+"-"+(i+1), agency=kind==="agency"||kind==="external";
  const p={
    id:id(key),buildingName:label(key,"검증빌딩"),roomNo:"301호",address:"서울 종로구 평창동 "+(9301+i)+"-7",
    floorPassword:"0000",roomPassword:"0000",arriveTime:time,visitScheduleOnly:true,visitManualTime:i>0,
    visitPriceKnown:true,hasPartnerAgency:agency,partnerAgency:agency?{...broker}:{name:"",dong:"",phone:""},
    ...(agency?{}:{visitContactPhone:tel(21+i),visitLandlordPhone:tel(41+i)}),
    dealType:"월세",roomType:"아파트",roomCount:4,bathroomCount:2,deposit:3500,monthlyRent:135,
    maintenanceFee:24,maintenanceIncludes:["수도","인터넷","청소비"],parkingType:"유",parkingFeeType:"별도",parkingFee:8,
    loanAvailable:"유",insuranceType:"유",petAllowed:"유",elevator:true,options:["에어컨","냉장고","세탁기","붙박이장","가스레인지"],
    moveInFrom,moveInTo,moveInSingle:false,moveInVacant:false,moveInNegotiable:false,moveInDate:moveInFrom+" ~ "+moveInTo,
    usableArea:32.5,workspaceShared:false,partnerAgencyShared:false,notes:note(key,agency?"상호와 번호":"임차인·임대인")
  };
  if(kind==="external")return {id:p.id,visitExternalId:id(key+"_public"),visitPublicRegion:"종로구 평창동",
    address:"",roomNo:"",buildingName:"",arriveTime:time,hasPartnerAgency:true,partnerAgency:{name:label(key,"외부 협업"),phone:"",dong:"평창동"},
    visitScheduleOnly:true,visitPriceKnown:true,roomType:"오피스텔",dealType:"전세",deposit:21000,options:[],maintenanceIncludes:[],
    moveInDate:"",parkingFeeType:"별도",petAllowed:"무",notes:note(key,"주소 미정·길찾기 제한")};
  if(kind==="long"){
    p.address+=" "+("긴주소표시검증용가상도로명".repeat(5));
    p.buildingName=label(key,"긴건물명".repeat(7));
    p.notes+=" "+"상세정보줄바꿈확인".repeat(12);
  }
  if(kind==="building")Object.assign(p,{roomType:"건물",buildingKind:"상가주택(다가구)",landArea:145,landUse:"주거",landCategory:"대",
    floorsBasement:1,floorsAbove:5,buildingArea:76,parkingSpaces:7,parkingSpacesAbove:4,parkingSpacesBasement:3,
    unitCounts:ranges,bathroomCounts:{원룸:1,투룸:1,"3룸+":2},roomAreas:{원룸:8,투룸:16,"3룸+":24},
    commercialAreas:[36,18],rentInputMode:"상세",typeRents:Object.fromEntries(Object.keys(ranges).map(k=>[k,{deposit:2000,monthlyRent:100}]))});
  if(kind==="unit")Object.assign(p,{unitAddress:{buildingNameNone:false,buildingName:p.buildingName,dongMode:"dong",dong:"101",floorKind:"above",ho:"301"},dealType:"전세",deposit:56000,monthlyRent:undefined});
  if(kind==="sale")Object.assign(p,{dealType:"매매",deposit:77000,monthlyRent:undefined});
  return p;
}
const specs=[
  ["V1","visit","09:00","C1",["own"],"양쪽 연락처와 전체 조건"],
  ["V2","visit","10:00","C2",["agency"],"이름 대신 번호·공동중개"],
  ["V3","visit","11:00","C3",["external"],"공개 지역·주소 미정"],
  ["V4","visit","12:00","C1",["own","agency","unit","sale","building","own"],"6곳과 5구간"],
  ["V5","visit","16:00","C3",[],"상담만·장소 한 번"],
  ["V6","visit","17:00","C4",["long"],"긴 이름·주소·메모"],
  ["S1","contract","09:00","C3",["agency"],"계약서·상호와 번호"],
  ["S2","balance","10:00","C1",["agency"],"잔금·상호와 번호"],
  ["S3","moveIn","11:00",null,["unit"],"입주·직접 연락처"],
  ["S4","outing","12:00",null,["sale"],"임장·매매 조건"],
  ["S5","other","13:00",null,[],"업무·장소·연락처"]
];
const schedules=specs.map(([code,scheduleKind,visitTime,customer,kinds,hint],i)=>{
  const properties=kinds.map((kind,j)=>property(code,j,kind,String(Number(visitTime.slice(0,2))+Math.floor(j/2)).padStart(2,"0")+(j%2?":30":":00")));
  const s={id:id(code),scheduleKind,title:label(code,hint),visitDate:i<6?"2027-01-09":"2027-01-10",visitTime,
    visitCompleted:false,workspaceShared:false,properties,routeSummary:properties.slice(1).map((_,j)=>({fromIndex:j,toIndex:j+1,distanceKm:1.5+j,durationMin:8+j})),
    notes:note(code,hint)+(code==="V6"?"\n"+"긴메모줄바꿈확인".repeat(22):"")};
  if(customer)s.customerId=id(customer);
  else {s.contactPhone=tel(60+i);if(code==="S3")s.guestName=label(code,"직접 입력");}
  if(code==="V5")s.notes="장소: "+tag+" 상담실\n"+s.notes;
  if(code==="S1"||code==="S2")Object.assign(s,{jointBrokerage:true,jointBrokerageName:broker.name,jointBrokeragePhone:broker.phone});
  if(scheduleKind!=="visit")s.location=properties[0]?.address??label(code,"회의실");
  return s;
});

// 운영 UUID와 이메일 도메인을 SQL 파일이나 저장소에 싣지 않는다.
const account = local
  ? "u.id='"+local+"' and split_part(lower(u.email),'@',1) ~ '^e2e[0-9a-f]{6}$'"
  : "encode(sha256(convert_to(u.id::text,'UTF8')),'hex')='54106d17ca79744c309f605ad067c3391766d23e73ff4e45ce0c86fe62ecd6d4' and split_part(lower(u.email),'@',1)='test1'";
const actor = "select u.id from auth.users u where u.deleted_at is null and "+account;
const rows = [...customers,...schedules].map(p=>({kind:p.scheduleKind?"schedules":"customers",p}));
const literal = JSON.stringify(rows).replaceAll("'","''");
const ids = items => items.map(x=>"'"+x.id+"'").join(",");
const groups = ["customers","schedules"];
const stamp="to_char(statement_timestamp() at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')";
function assertRows(table){
  return `
    perform 1 from public.${table} where id=k and user_id=who for update;
    if exists(select 1 from public.${table} t where t.id=k and
      (t.user_id is distinct from who or t.created_by is distinct from who or t.deleted_at is not null
       or t.created_by_name is distinct from '[샘플]' or t.workspace_share_generation > 0 or t.workspace_id is not null or t.workspace_shared is not false
       ${table==="customers"?"or t.network_shared is not false":""}
       or (t.payload - 'createdAt' - 'updatedAt') is distinct from body
       or t.updated_at is distinct from t.created_at or t.payload->>'updatedAt' is distinct from t.payload->>'createdAt'))
    then raise exception 'sample changed or ID collision'; end if;`;
}
const check=groups.map((table,i)=>`${i?"else":"if rec->>'kind'='customers' then"}${assertRows(table)}`).join("\n");
const write = op==="add"?groups.map((table,i)=>`
  ${i?"else":"if rec->>'kind'='customers' then"}
    if not exists(select 1 from public.${table} where id=k) then
      insert into public.${table}(id,user_id,payload,created_at,updated_at,created_by,created_by_name,workspace_id,workspace_shared${i?"":",network_shared"})
      values(k,who,body||jsonb_build_object('createdAt',ts,'updatedAt',ts),statement_timestamp(),statement_timestamp(),who,'[샘플]',null,false${i?"":",false"});
    end if;`).join("")+" end if;" : "";
const clean = op==="clean"?`
 if exists(select 1 from public.schedules where payload->>'customerId' in (${ids(customers)})
     and id not in (${ids(schedules)})) then raise exception 'another schedule references a sample';end if;
 delete from public.schedules where user_id=who and id in (${ids(schedules)});
 delete from public.customers where user_id=who and id in (${ids(customers)});`:"";
const summary=`with owner as (${actor}), selected as (
 select 'customer' as kind from public.customers t join owner o on o.id=t.user_id where t.id in (${ids(customers)})
 union all select payload->>'scheduleKind' from public.schedules t join owner o on t.user_id=o.id where t.id in (${ids(schedules)})
) select (select count(*) from owner) targets, count(*) total,
 (select jsonb_object_agg(kind,n) from (select kind,count(*) n from selected group by 1) g) counts from selected`;
const guard = op==="check"?"":`
do $samples$
declare
 who uuid;
 rec jsonb;
 body jsonb;
 k text;
 ts text := ${stamp};
begin
 select target.id into strict who from (${actor}) target;
 perform pg_advisory_xact_lock(hashtextextended('schedule-samples-v1:'||who::text,0));
 ${op==="add"?`if exists(select 1 from public.listed_properties where user_id=who and deleted_at is null and
   (payload->>'address' like '%종로구%' or payload->>'address' like '%은평구%'))
 then raise exception 'check matching area';end if;`:""}
 for rec in select value from jsonb_array_elements('${literal}'::jsonb) loop
  body=(rec->'p')||jsonb_build_object('createdBy',who,'createdByName','[샘플]');
  k=body->>'id';
  ${check}
  end if;
  ${write}
 end loop;
 ${clean}
 if (select total from (${summary}) result)<>${op==="add"?rows.length:0} then raise exception 'unexpected sample count';end if;
end
$samples$;`;
console.log(`begin isolation level serializable${op==="check"?" read only":""};
set local lock_timeout='3s';
set local statement_timeout='15s';
${guard}
${summary};
commit;`);
