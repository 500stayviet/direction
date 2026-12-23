import type { Customer, DealType, PropertyWithUnit, Schedule, ScheduleKind } from "./types";
import { agendaPlace } from "./visitPlace";
import { propertyAddressView } from "./propertyRoomNo";
import { displayListAmount, listCardBudgetText } from "./listCardPresentation";
import { getCustomerBudgetListParts, formatPhone } from "./format";
import { visitCardFacts,visitBadge,schedulePropertyPrice } from "./visitScheduleProperties";
import { isScheduleEnded } from "./date";
export const SCHEDULE_KINDS: readonly ScheduleKind[] = ["visit","contract","balance","moveIn","outing","other"];
export const SCHEDULE_LABEL: Record<ScheduleKind,string> = {visit:"고객 방문일정",contract:"계약서 작성",balance:"잔금일정",moveIn:"입주일정",outing:"임장일정",other:"기타일정"};
export const SCHEDULE_COLOR: Record<ScheduleKind,string> = {visit:"#3182F6",contract:"#8B5CF6",balance:"#EA580C",moveIn:"#0D9488",outing:"#2563EB",other:"#64748B"};
export const SCHEDULE_SHORT_LABEL: Record<ScheduleKind,string> = {visit:"방문",contract:"계약",balance:"잔금",moveIn:"입주",outing:"임장",other:"업무"};
export const SCHEDULE_CHIP: Record<ScheduleKind,{bg:string;fg:string}> = {visit:{bg:"#EAF3FF",fg:"#175CC5"},contract:{bg:"#F3EDFF",fg:"#7241C5"},balance:{bg:"#FFF0DE",fg:"#B34B08"},moveIn:{bg:"#DCF8EF",fg:"#06775F"},outing:{bg:"#DEF4FC",fg:"#126987"},other:{bg:"#EEF2F6",fg:"#556880"}};
export const scheduleKindOf =(s: Schedule): ScheduleKind => s.scheduleKind ?? "visit";
type CustomerIdentity=Pick<Customer,"name"|"phone">;
export function agendaCustomerTitle(name?:string|null,phone?:string|null):string {
 return name?.trim()||formatPhone(phone?.trim()||"")||"이름 없음";
}
export function agendaLabel(s:Schedule,customer?:CustomerIdentity|string):string {
 const kind=scheduleKindOf(s);
 if(!agendaHasCustomer(kind))return agendaSubject(s,customer);
 return [SCHEDULE_LABEL[kind],agendaSubject(s,customer)].join(" · ");
}
export const scheduleDate = (now = new Date()) => new Date(now.getTime()+9*3600000).toISOString().slice(0,10);
export const addAgendaDays = (date:string,days:number) => new Date(new Date(date+"T00:00:00Z").getTime()+days*86400000).toISOString().slice(0,10);
export const validDate = (v:string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v+"T00:00:00Z")) && new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
export const validTime = (v:string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
export type AgendaDraft = {kind:ScheduleKind; title:string; date:string; time:string; customerId:string; guestName:string; location:string; notes:string; propertyIds:string[];jointBrokerage?:boolean;jointBrokerageName?:string;jointBrokeragePhone?:string;contactPhone?:string;dealType?:DealType;deposit?:number;monthlyRent?:number;customerDealType?:DealType;customerDeposit?:number;customerMonthlyRent?:number;contactRole?:AgendaContactRole};
export type AgendaContactRole="임차인"|"임대인"|"매도인";
export const AGENDA_CONTACT_ROLES:readonly AgendaContactRole[]=["임차인","임대인","매도인"];
/** 말 속에서 번호의 주인을 읽는다. 임차인·세입자 / 임대인·집주인·건물주 / 매도인·매도자. */
export function parseContactRole(text:string):AgendaContactRole|undefined {
  if(/임차인|세입자/.test(text))return "임차인";
  if(/임대인|집주인|건물주|임대\s*인/.test(text))return "임대인";
  if(/매도인|매도자/.test(text))return "매도인";
  return undefined;
}
/** 저장할 연락처 구분. 임장 일정에 번호가 있을 때만. */
export function agendaContactRoleToSave(d:Pick<AgendaDraft,"kind"|"contactPhone"|"contactRole">):AgendaContactRole|undefined {
  return d.kind==="outing"&&(d.contactPhone??"").replace(/\D/g,"").length>=7?d.contactRole:undefined;
}
export const emptyAgenda = (kind:ScheduleKind, date=""):AgendaDraft => ({kind,title:"",date,time:"",customerId:"",guestName:"",location:"",notes:"",propertyIds:[],jointBrokerage:kind==="contract"||kind==="balance"?false:undefined,jointBrokeragePhone:kind==="contract"||kind==="balance"?"":undefined,contactPhone:""});
export const agendaHasCustomer = (kind:ScheduleKind) => ["visit","contract","balance","moveIn"].includes(kind);
/** 모든 종류에 선택 연락처 칸이 있다. 이름 칸이 없는 임장·기타는 '연락처', 나머지는 '고객 연락처'. */
export const agendaHasContactPhone = (_kind:ScheduleKind) => true;
export const agendaContactLabel = (kind:ScheduleKind) => agendaHasCustomer(kind)?"고객 연락처":"연락처";
/** 전화번호 정리: 숫자와 하이픈만 남기고 길이를 제한한다. 형식·필수 검사는 하지 않는다. */
export function cleanAgendaPhone(value:unknown):string {
 return typeof value==="string"?value.replace(/[^\d-]/g,"").slice(0,20):"";
}
/** 저장할 고객·현장 연락처. 등록 고객(customerId)은 고객 레코드를 표시만 하므로 저장하지 않는다. */
export function agendaContactToSave(d:Pick<AgendaDraft,"kind"|"customerId"|"contactPhone">):string|undefined {
 if(!agendaHasContactPhone(d.kind)||(agendaHasCustomer(d.kind)&&d.customerId))return undefined;
 return cleanAgendaPhone(d.contactPhone)||undefined;
}
/** 저장할 공동중개 연락처. 공동중개를 켠 계약·잔금 일정만. */
export function agendaJointPhoneToSave(d:Pick<AgendaDraft,"kind"|"jointBrokerage"|"jointBrokeragePhone">):string|undefined {
 return agendaHasJointBrokerage(d.kind)&&d.jointBrokerage?cleanAgendaPhone(d.jointBrokeragePhone)||undefined:undefined;
}
export const agendaHasAddress = (kind:ScheduleKind) => ["contract","balance","moveIn","outing"].includes(kind);
export const agendaHasJointBrokerage = (kind:ScheduleKind) => kind==="contract"||kind==="balance";
export function cleanJointBrokerageName(value:unknown):string {
 return typeof value==="string"?value.trim().slice(0,100):"";
}
export function agendaBrokeragePatch(kind:ScheduleKind,p:Schedule["properties"][number]):Partial<AgendaDraft>{
 if(!agendaHasJointBrokerage(kind))return {};
 if(visitBadge(p)==="내매물")return {jointBrokerage:false,jointBrokerageName:"",jointBrokeragePhone:""};
 return {jointBrokerage:true,jointBrokerageName:cleanJointBrokerageName(p.partnerAgency?.name),jointBrokeragePhone:cleanAgendaPhone(p.partnerAgency?.phone)};
}
export function agendaJointBrokerageLabel(item:{jointBrokerage?:boolean;jointBrokerageName?:string}):string{
 return item.jointBrokerage?["공동중개",cleanJointBrokerageName(item.jointBrokerageName)].filter(Boolean).join(" · "):"";
}
export type AgendaMissingField="date"|"time"|"customer"|"subject"|"address"|"title";
export function agendaMissingField(d:AgendaDraft, requireDetails=true):AgendaMissingField|null {
  if(d.kind==="other"&&!d.title.trim())return "title";
  if(!validDate(d.date))return "date";
  if(!validTime(d.time))return "time";
  if(!requireDetails)return null;
  const customer=Boolean(d.customerId||d.guestName.trim()||/\d/.test(d.contactPhone??""));
  const address=Boolean(d.location.trim()||d.propertyIds.length);
  if(d.kind==="visit"&&!customer)return "customer";
  if(d.kind==="outing"&&!address)return "address";
  if(agendaHasAddress(d.kind)&&d.kind!=="outing"&&!customer&&!address)return "subject";
  return null;
}
const ISSUE:Record<AgendaMissingField,string>={title:"일정명을 입력해 주세요.",date:"날짜를 입력해 주세요.",time:"시간을 입력해 주세요.",customer:"고객명을 입력해 주세요.",address:"매물 주소를 입력해 주세요.",subject:"고객명 또는 매물 주소를 입력해 주세요."};
/** 입주 일정을 새로 만들 때의 필수: 고객명 또는 연락처, 직접 입력 고객이면 고객이 원하는 거래 종류·금액(2026-12-23). 화면과 AI 비서에서 쓴다. */
export function agendaMoveInIssue(d:AgendaDraft):string|null {
  if(d.kind!=="moveIn")return null;
  if(!(d.customerId||d.guestName.trim()||/\d{7,}/.test(d.contactPhone??"")))return "고객명 또는 연락처를 입력해 주세요.";
  if(d.customerId)return null;
  const rentOk=d.customerDealType!=="월세"||d.customerMonthlyRent!==undefined;
  if(!d.customerDealType||d.customerDeposit===undefined||!rentOk)return "고객이 원하는 거래 종류와 금액을 입력해 주세요.";
  return null;
}
/** 임장 일정에 번호를 적었으면 누구의 번호인지 반드시 고른다(새로 만들 때, 화면). */
export function agendaOutingIssue(d:AgendaDraft):string|null {
  if(d.kind!=="outing")return null;
  return (d.contactPhone??"").replace(/\D/g,"").length>=7&&!d.contactRole?"전화번호가 누구의 번호인지 선택해 주세요.":null;
}
export function agendaIssue(d:AgendaDraft,requireDetails=true):string|null {
  const missing=agendaMissingField(d,requireDetails);
  return missing?ISSUE[missing]:null;
}
export function agendaQuestion(d:AgendaDraft):string {
 const missing=agendaMissingField(d);
 if(missing==="date"&&!d.time)return "날짜와 시간을 말씀해 주세요.";
 if(missing==="title")return "업무명을 말씀해 주세요.";
 if(missing==="customer")return "방문할 고객명 또는 명칭을 말씀해 주세요.";
 if(missing==="subject")return "고객명 또는 매물 주소를 말씀해 주세요.";
 if(missing==="address")return "임장할 주소를 말씀해 주세요.";
 return missing?ISSUE[missing]:"";
}
const KIND_PATTERNS:readonly [ScheduleKind,RegExp][]=[["visit",/고객\s*방문(?:\s*일정)?|방문\s*일정/],["contract",/계약서\s*작성|계약\s*일정/],["balance",/잔금(?:\s*일정)?/],["moveIn",/입주(?:\s*일정)?/],["outing",/임장(?:\s*일정)?/],["other",/기타\s*(?:일정|업무|스케줄)|업무\s*(?:일정|스케줄)/]];
const ORDINAL_WORDS=["첫","두","세","네","다섯","여섯"];
/** 발화 첫머리의 보기 번호: 서수(1·2) / 번(3·4) / 숫자 단독(5). */
const NUMBER_HEAD=/^(?:(?:([1-6])|(첫|두|세|네|다섯|여섯))\s*번\s*째|([1-6])\s*번|([일이삼사오육])\s*번|([1-6]))(?:\s*(?:거|것|꺼))?(?=$|[\s.,!?]|으로|로|선택|이요|요|입니다)/;
const SELECT_FILLER=/^(?:(?:으로|로)(?=$|[\s.,!?]|선택|할게|할래|해)|(?:선택(?:해\s*줘|해\s*주세요|할게요?|할래요?)?|할게요?|할래요?|해\s*줘|해\s*주세요|이요|요|입니다)(?=$|[\s.,!?]))[\s.,!?]*/;
const stripSelectFiller=(text:string)=>{
 let v=text.replace(/^[\s.,!?]+/,"");
 while(SELECT_FILLER.test(v))v=v.replace(SELECT_FILLER,"");
 return v.trim();
};
const leadingKind=(text:string)=>KIND_PATTERNS.find(([,pattern])=>text.search(pattern)===0);
/** 보기 번호·일정 이름 선택. 서로 다른 보기가 함께 선택된 애매한 발화와 낭독 문장 형태("첫 번째는 …")는 null. */
export function resolveAgendaKind(text:string):{kind:ScheduleKind;remainder:string}|null {
 const v=text.trim();
 if(/번\s*째\s*는/.test(v))return null;
 const head=v.match(NUMBER_HEAD);
 if(!head&&/^\d+\s*번(?=$|[\s.,!?]|으로|로|선택|이요|요|입니다)/.test(v))return null;
 const after=head?v.slice(head[0].length):"";
 // "이번 주 금요일"의 '이번'은 2번 선택이 아니다.
 if(head&&!(head[4]==="이"&&/^\s*(?:주|달|[월화수목금토일]요일)/.test(after))){
  const [,ordinalDigit,ordinalWord,digit,korean,bare]=head;
  const index=ordinalWord?ORDINAL_WORDS.indexOf(ordinalWord):korean?"일이삼사오육".indexOf(korean):Number(ordinalDigit??digit??bare)-1;
  const kind=SCHEDULE_KINDS[index];
  let remainder=stripSelectFiller(after);
  // '3 시', '6 월'처럼 번 없는 숫자 뒤의 시각·날짜 단위는 보기 선택이 아니다.
  if(bare&&/^(?:시|월|일(?!정)|분)/.test(remainder))return null;
  if(/^(?:말고|아니면|아니|또는)(?=$|[\s.,])/.test(remainder)||/^(?:첫|두|세|네|다섯|여섯|[1-6])\s*번\s*째/.test(remainder)||/(?:^|\s)(?:[1-6]|[일삼사오육])\s*번(?=$|[\s.,!]|으로|이요)(?!\s*출구)/.test(remainder))return null;
  const named=leadingKind(remainder);
  if(named){
   if(named[0]!==kind)return null;
   remainder=stripSelectFiller(remainder.replace(named[1],""));
  }
  return {kind,remainder};
 }
 const found=KIND_PATTERNS.flatMap(([kind,pattern])=>{const match=pattern.exec(v);return match?[{kind,start:match.index,end:match.index+match[0].length}]:[];}).sort((a,b)=>a.start-b.start)[0];
 if(!found)return null;
 const rest=v.slice(found.end);
 const next=rest.replace(/^[\s.,!]*(?:(?:으로|로|말고|아니면|아니|또는|이랑|랑|하고)(?=$|[\s.,])[\s.,]*)?/,"");
 const other=leadingKind(next);
 if((other&&other[0]!==found.kind)||/^(?:[1-6]|[일삼사오육])\s*번(?=$|[\s.,!])/.test(next))return null;
 const remainder=(v.slice(0,found.start)+" "+stripSelectFiller(rest)).trim().replace(/(?:으로|로)?\s*(?:해\s*줘|잡아\s*줘|등록해\s*줘|만들어\s*줘|잡아주세요|등록해 주세요)[.!]?$/,"").replace(/^[\s.,!]+|[\s.,!]+$/g,"");
 return {kind:found.kind,remainder};
}
/** 공동중개 의사가 명확할 때만 기록. 단순 선택·부정 답변은 AI 호출 불필요. */
export function parseJointBrokerage(text:string):boolean|undefined {
 if(/(?:공동\s*중개\s*(?:아니|없|안\s*함|안\s*해|아님|하지\s*않)|단독\s*중개)/.test(text))return false;
 if(/공동\s*중개\s*(?:여부)?\s*(?:예|네|맞아|할게|함|해|입니다|이야|있|선택)|공동\s*중개$/.test(text.trim()))return true;
 return undefined;
}
export function looksLikeAgendaAddress(text:string) {
 return /(?:[가-힣]{1,15}(?:동|읍|면|리|로|길|구|역)|아파트|빌라|오피스텔|\d+-\d+|\d+호)(?:\s|$|[\d,·])/.test(text.trim())||/아파트|빌라|오피스텔/.test(text);
}
export function agendaConflicts(items:readonly Schedule[],d:Pick<AgendaDraft,"date"|"time">, exclude?:string) {
  if(!validDate(d.date)||!validTime(d.time))return [];
  return items.filter(s=>s.id!==exclude&&!isScheduleEnded(s)&&s.visitDate===d.date&&validTime(s.visitTime??"")&&s.visitTime===d.time);
}
export function agendaSections(items:readonly Schedule[],today:string, now=new Date()) {
  const end=addAgendaDays(today,6);
  const sort=(a:Schedule,b:Schedule)=>(a.visitDate||"9999").localeCompare(b.visitDate||"9999")||(a.visitTime||"99").localeCompare(b.visitTime||"99")||a.id.localeCompare(b.id);
  const active=items.filter(s=>!isScheduleEnded(s,now)).sort(sort);
  return {week:active.filter(s=>!!s.visitDate&&s.visitDate>=today&&s.visitDate<=end),later:active.filter(s=>!s.visitDate||s.visitDate>end),past:active.filter(s=>!!s.visitDate&&s.visitDate<today),completed:items.filter(s=>isScheduleEnded(s,now)).sort((a,b)=>sort(b,a))};
}
const agendaCompare=(a:Schedule,b:Schedule)=>(a.visitDate||"9999").localeCompare(b.visitDate||"9999")||(a.visitTime||"99").localeCompare(b.visitTime||"99")||a.id.localeCompare(b.id);
const isPastDated=(s:Schedule,today:string)=>!!s.visitDate&&validDate(s.visitDate)&&s.visitDate<today;
/** 첫 화면의 예정 일정: 오늘 이후와 날짜 미정 중 종료되지 않은 일정. 지난 날짜는 이전 기록에서 따로 조회한다. */
export function agendaUpcomingList(items:readonly Schedule[],today:string,now=new Date()):Schedule[] {
  return items.filter(s=>!isPastDated(s,today)&&!isScheduleEnded(s,now)).sort(agendaCompare);
}
/**
 * 이전 일정 목록(오래된 날짜가 위). 서버에서 읽은 지난 날짜 기록과, 캐시에 있는 종료한 당일·미래·미정 일정을 합친다.
 * 영구 삭제·팀 공유 숨김은 이미 목록에서 빠져 있다.
 */
export function agendaRecords(past:readonly Schedule[],cached:readonly Schedule[],today:string,now=new Date()):Schedule[] {
  const seen=new Set<string>(),out:Schedule[]=[];
  for(const s of [...past,...cached.filter(c=>!isPastDated(c,today)&&isScheduleEnded(c,now))]){
    if(seen.has(s.id))continue;
    seen.add(s.id);out.push(s);
  }
  return out.sort(agendaCompare);
}
/** 서버 일정 조회(본인 행) 조건: 이 날짜(Asia/Seoul YYYY-MM-DD) 이후와 날짜 미정만. PostgREST or() 인자. */
export function scheduleUpcomingFilter(from:string):string {
  const col="payload->>visitDate";
  return `${col}.gte.${from},${col}.is.null,${col}.eq.`;
}
export const AGENDA_RECENT_HISTORY_DAYS=7;
export type AgendaHistoryPage={items:Schedule[];hasMore:boolean;nextBefore:string};
/** 세션 메모리에 재사용할 최근 7일치만 남긴다. 더 오래된 날짜가 있으면 다음 조회 경계를 7일 전으로 옮긴다. */
export function trimRecentHistory(page:AgendaHistoryPage,today:string):AgendaHistoryPage {
  const floor=addAgendaDays(today,-AGENDA_RECENT_HISTORY_DAYS);
  const items=page.items.filter(s=>!!s.visitDate&&s.visitDate>=floor);
  if(items.length===page.items.length)return page;
  return {items,hasMore:true,nextBefore:floor};
}
/** 같은 id는 먼저 온(최신) 기록을 유지하고, 오래된 페이지를 위에 붙인다. */
export function prependHistoryPage(current:readonly Schedule[],older:readonly Schedule[]):Schedule[] {
  const ids=new Set(current.map(s=>s.id));
  return [...older.filter(s=>!ids.has(s.id)),...current].sort(agendaCompare);
}
/** 날짜별 목록. 지정된 날짜는 일정이 없어도 유지하며, 이후 일정은 등록된 날짜만 표시한다. */
export function agendaDayGroups(items:readonly Schedule[], dates:readonly string[] = []) {
  const days = new Map<string, Schedule[]>(dates.map(date => [date, []]));
  for (const item of items) {
    const date = item.visitDate && validDate(item.visitDate) ? item.visitDate : "";
    const day = days.get(date) ?? [];
    day.push(item);
    days.set(date, day);
  }
  return [...days].map(([date,items])=>({date,items}));
}
export function agendaWeekDates(today:string) {
  return Array.from({length:7},(_,i)=>addAgendaDays(today,i));
}
export function agendaDayLabel(date:string,today:string) {
  if (!validDate(date)) return "날짜 미정";
  const [year,month,day]=date.split("-");
  const weekday=["일","월","화","수","목","금","토"][new Date(date+"T00:00:00Z").getUTCDay()];
  return `${year!==today.slice(0,4)?year+"년 ":""}${Number(month)}월 ${Number(day)}일 (${weekday})`;
}
/** 같은 연월은 한 제목 아래에 표시. 7일 이후 일정도 별도 구역 없이 이어 붙인다. */
export function agendaMonthGroups(days:ReturnType<typeof agendaDayGroups>) {
  const months=new Map<string,typeof days>();
  for(const day of days){
    const key=validDate(day.date)?day.date.slice(0,7):"";
    const entries=months.get(key)??[];
    entries.push(day);months.set(key,entries);
  }
  return [...months].map(([month,days])=>({month,days}));
}
export function agendaMonthLabel(month:string) {
  return month?month.slice(0,4)+"년 "+Number(month.slice(5,7))+"월":"날짜 미정";
}
export function agendaDateBlock(date:string,today:string,holiday?:string) {
  if(!validDate(date))return {number:"–",weekday:"날짜 미정",color:"#64748B"};
  const weekday=["일요일","월요일","화요일","수요일","목요일","금요일","토요일"][new Date(date+"T00:00:00Z").getUTCDay()];
  const label=date===today?"오늘":date===addAgendaDays(today,1)?"내일":date===addAgendaDays(today,2)?"모레":weekday;
  const color=holiday?"#DC2626":date===today?"#EA580C":weekday==="일요일"?"#DC2626":date===addAgendaDays(today,1)||weekday==="토요일"?"#3182F6":"#64748B";
  return {number:String(Number(date.slice(8,10))),weekday:label,color};
}
/** 좌측 날짜 칸 색상(시안 agenda-left-date). 공휴일·일요일 빨강, 오늘 주황, 내일·토요일 연파랑, 그 외 회색. */
export function agendaDateTone(date:string,today:string,holiday?:string):{bg:string;ink:string} {
  const red={bg:"#FFF0F1",ink:"#BC414C"},blue={bg:"#EDF6FF",ink:"#2466AD"},gray={bg:"#EDF0F4",ink:"#506078"};
  if(!validDate(date))return gray;
  if(holiday)return red;
  if(date===today)return {bg:"#FFEAD9",ink:"#B3440A"};
  if(date===addAgendaDays(today,1))return blue;
  if(date===addAgendaDays(today,2))return gray;
  const weekday=new Date(date+"T00:00:00Z").getUTCDay();
  return weekday===0?red:weekday===6?blue:gray;
}
/** 일정 목록에 표시할 대상(고객명 또는 업무명). */
export function agendaSubject(s:Schedule,customer?:CustomerIdentity|string):string {
 const kind=scheduleKindOf(s);
 if(kind==="other")return s.title?.trim()||"기타일정";
 if(kind==="outing")return s.contactPhone?.trim()?agendaCustomerTitle("",s.contactPhone):"";
 if(!agendaHasCustomer(kind))return SCHEDULE_LABEL[kind];
 if(typeof customer==="string"&&customer.trim())return agendaCustomerTitle(customer);
 const {name,phone}=agendaCustomerContact(s,typeof customer==="string"?undefined:customer);
 return agendaCustomerTitle(name,phone);
}
/**
 * 일정의 고객 표시·전화 판정(상세·현장 네비 공용). customerId가 있으면 현재 연결 고객의 번호만 쓰고
 * 미조회·삭제·번호 없음은 이전 contactPhone으로 대체하지 않는다. ID가 없으면 guestName·contactPhone을 각각 읽는다.
 */
export function agendaCustomerContact(s:Pick<Schedule,"customerId"|"guestName"|"contactPhone">,customer?:Pick<Customer,"name"|"phone">|null):{name:string;phone:string;show:boolean} {
  const guest=s.guestName?.trim()??"";
  const linked=Boolean(s.customerId);
  const name=(linked&&customer?customer.name?.trim():guest)||"";
  const phone=linked?customer?.phone?.trim()??"":s.contactPhone?.trim()??"";
  return {name,phone,show:Boolean(name||phone)};
}
type AgendaCustomerWish=Pick<Customer,"dealType"|"deposit"|"depositTo"|"depositSingle"|"monthlyRent"|"monthlyRentTo"|"monthlyRentSingle"|"budget">;
/** 고객과 일정 매물 사본에 동일한 목록 금액 단위와 범위 규칙을 적용한다. */
type CardValues = Partial<AgendaCustomerWish & Pick<Customer,"roomType"|"roomCount"|"bathroomCount">> & { visitPriceKnown?: boolean };
export function agendaCustomerLines(c:CardValues){
 const dealType=c.dealType?.trim()??"";
 const wish=[dealType,...visitCardFacts(c)].filter(Boolean).join(" · ");
 const unknown=c.visitPriceKnown===false || (!dealType && !c.visitPriceKnown && !c.deposit && !c.monthlyRent && !c.depositTo);
 const parts=getCustomerBudgetListParts({
  ...c,dealType,deposit:unknown?undefined:c.deposit,
 });
 const terms=parts.map(({label,value})=>[
  label==="월"?"월세":label,displayListAmount(value),
 ].filter(Boolean).join(" ")).join(" / ");
 return {wish,terms};
}

/** 고객의 희망 거래조건(거래유형 + 금액). 없는 금액은 만들지 않는다. */
export function agendaCustomerCondition(c?:Partial<AgendaCustomerWish>|null):string {
  if(!c)return "";
  const dealType=c.dealType?.trim()??"";
  if(!dealType)return "";
  // 계약·잔금·입주와 같은 표기: "월세 · 보증금 5,000만 / 월세 85만"
  const {terms}=agendaCustomerLines({...c,dealType:c.dealType});
  return agendaDealLine({dealType,terms});
}
/** 일정 목록 요약. 방문은 고객 희망 조건과 첫 매물 주소·외 N건, 계약·잔금·입주는 연결 매물 조건 우선(없으면 고객 희망). */
/** 계약서·잔금·입주에 거래 종류·금액 줄이 있다. */
export const agendaHasDeal=(kind:ScheduleKind)=>kind==="contract"||kind==="balance"||kind==="moveIn";
/** 거래 종류("월세")와 금액("보증금 5,000만 / 월세 85만")을 나눠 돌려준다. 일정에 직접 저장한 값이 없으면 연결 매물의 값을 쓴다. */
export function agendaDealParts(s:Pick<Schedule,"contractDealType"|"contractDeposit"|"contractMonthlyRent"|"properties">):{dealType:string;terms:string} {
  const linked=(s.properties??[]).find(p=>p.dealType);
  const own=s.contractDealType!==undefined;
  const dealType=own?s.contractDealType:linked?.dealType;
  if(!dealType)return {dealType:"",terms:""};
  const deposit=own?s.contractDeposit:linked?.deposit;
  const monthlyRent=own?s.contractMonthlyRent:linked?.monthlyRent;
  const known=own?deposit!==undefined:linked?.visitPriceKnown!==false&&Boolean(linked?.deposit||linked?.monthlyRent||linked?.visitPriceKnown);
  const {terms}=agendaCustomerLines({dealType,deposit:known?deposit:undefined,monthlyRent,visitPriceKnown:known});
  return {dealType,terms};
}
/** 거래 종류와 금액을 한 줄로 묶는다. 예: 월세 · 보증금 5,000만 / 월세 85만 */
export const agendaDealLine=(d:{dealType:string;terms:string})=>{const terms=d.dealType==="월세"&&d.terms&&!d.terms.includes("보증금")?`보증금 0 / ${d.terms}`:d.terms;return [d.dealType,terms].filter(Boolean).join(" · ");};
/** 건물명 다음 동은 " · ", 동 다음 호는 " - "로 이어 읽기 쉽게 한다. 예: 윤슬다락온 · 101동 - 118호 */
export const agendaUnitText=(detail:string)=>detail.replace(/(\S)\s+(\d+동)/,"$1 · $2").replace(/(동)\s+((?:지하 )?\d+호)/,"$1 - $2");
/** 주소는 지번까지(base), 건물명·동·호는 다음 줄(detail)로 나눈다. */
export function agendaAddressParts(p:Schedule["properties"][number]):{base:string;detail:string} {
  const view=propertyAddressView(p as PropertyWithUnit);
  const sep=agendaUnitText;
  return view.base?{base:view.base,detail:sep(view.detail)}:{base:"",detail:sep(view.detail||view.display)};
}
export type AgendaListSummary={condition:string;propertyCount:string;address:string;joint:string;detail:string;amount?:string};
export function agendaListSummary(s:Schedule,customer?:Partial<AgendaCustomerWish>|null):AgendaListSummary {
  const kind=scheduleKindOf(s),location=agendaPlace(s),props=s.properties??[];
  const wish=agendaCustomerCondition(customer);
  if(kind==="visit"){
    // 고객을 직접 입력한 방문 일정은 일정에 직접 적은 거래 종류·금액을 쓴다.
    const condition=wish||(!s.customerId&&s.contractDealType?agendaDealLine(agendaDealParts({...s,properties:[]})):"");
    if(!props.length)return {condition,propertyCount:"방문 매물 미등록",address:location,joint:"",detail:""};
    const first=props[0];
    const parts=agendaAddressParts(first);
    return {condition,propertyCount:props.length>1?`외 매물 ${props.length-1}곳`:"",address:parts.base||first.visitPublicRegion?.trim()||"주소 미정",joint:"",detail:parts.detail};
  }
  const joint=agendaJointBrokerageLabel(s);
  if(kind==="outing"){
    const first=props[0],base=location||first?.address?.trim()||"";
    const view=base?propertyAddressView({address:base,buildingName:first?.buildingName,roomNo:first?.roomNo,unitAddress:(first as PropertyWithUnit|undefined)?.unitAddress}):null;
    // 기존 통합 주소는 원문 한 줄을 유지하고, 원문에 없는 상세 토큰만 보조 줄로 둔다.
    const own=base?propertyAddressView({address:base}):null;
    if(view&&own?.detail){
      const have=new Set(own.detail.split(" "));
      const extra=view.detail.split(" ").filter(w=>w&&!have.has(w)).join(" ");
      return {condition:"",propertyCount:"",address:base.replace(/\s+/g," "),joint,detail:extra};
    }
    return {condition:"",propertyCount:"",address:view?view.base:base,joint,detail:view?.detail??""};
  }
  const firstProp=props.find(p=>p.address?.trim()||p.buildingName||p.roomNo);
  const place=location?propertyAddressView({address:location}):firstProp?agendaAddressParts(firstProp):null;
  const address=place?.base??"";
  const detail=place?place.detail:"";
  if(kind==="contract"||kind==="balance"||kind==="moveIn"){
    const deal=agendaDealParts(s);
    const linked=props.find(p=>p.dealType);
    const condition=deal.dealType?"":linked?schedulePropertyPrice(linked):wish||"";
    const region=kind!=="moveIn"?props.find(p=>p.visitExternalId)?.visitPublicRegion:"";
    return {condition,propertyCount:"",address:address||region||"",joint,detail,...(deal.dealType?{amount:agendaDealLine(deal)}:{})};
  }
  return {condition:"",propertyCount:"",address,joint,detail};
}
/** 날짜별 + 추가는 오늘 포함 이후 날짜에만 허용. 지난·잘못된 날짜는 빈 문자열. */
export const agendaFixedDate=(value:string|null|undefined,today:string)=>typeof value==="string"&&validDate(value)&&value>=today?value:"";
export const agendaNewHref=(date:string)=>validDate(date)?`/schedules/new?date=${date}`:"/schedules/new";
/** 오늘부터 모레까지(3일) 종료되지 않은 일정. */
const isUpcomingThreeDays=(s:Schedule,today:string,end:string,now:Date)=>!isScheduleEnded(s,now)&&!!s.visitDate&&s.visitDate>=today&&s.visitDate<=end;
export function agendaUpcomingItems(items:readonly Schedule[],today:string,now=new Date()):Schedule[] {
  const end=addAgendaDays(today,2);
  return items.filter(s=>isUpcomingThreeDays(s,today,end,now)).sort((a,b)=>(a.visitDate||"").localeCompare(b.visitDate||"")||(a.visitTime||"99").localeCompare(b.visitTime||"99")||a.id.localeCompare(b.id));
}
export function groupAgenda(items:readonly Schedule[]):Schedule[][] {
  const groups=new Map<string,Schedule[]>();
  for(const s of items) {const key=s.visitDate&&s.visitTime?`${s.visitDate}T${s.visitTime}`:s.id;const group=groups.get(key)??[];group.push(s);groups.set(key,group);}
  return [...groups.values()];
}
export function shouldShowDailyAgenda(now:Date, dismissedDay:string|null, closedDay:string|null, items:readonly Schedule[]) {
  const day=scheduleDate(now), hour=new Date(now.getTime()+9*3600000).getUTCHours();
  return hour>=9&&dismissedDay!==day&&closedDay!==day&&(()=>{const end=addAgendaDays(day,2);return items.some(s=>isUpcomingThreeDays(s,day,end,now));})();
}

const DATE_WORD=/(?:\d{4}-\d{2}-\d{2}|(?:(?:\d{4})년\s*)?\d{1,2}월\s*\d{1,2}일|다음\s*달\s*\d{1,2}일|(?:(?:다다음|다음|이번)\s*주|돌아\s*오는|다가\s*오는|오는)\s*[월화수목금토일]요일|[월화수목금토일]요일|오늘|내일|모레)/g;
const HOUR_WORD="(?:[0-9]{1,2}|열\\s*[한두]|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)";
const TIME_WORD=new RegExp("(?:오전|오후)\\s*"+HOUR_WORD+"(?:\\s*시|:)(?:\\s*(?:반|[0-9]{1,2}\\s*분?))?|\\b(?:[01]?\\d|2[0-3]):[0-5]\\d\\b|"+HOUR_WORD+"\\s*시(?:\\s*(?:반|\\d{1,2}분))?","g");
const hourNumber=(v:string)=>/^\d+$/.test(v)?Number(v):["","한","두","세","네","다섯","여섯","일곱","여덟","아홉","열","열한","열두"].indexOf(v.replace(/\s/g,""));
/** 한국시간 기준. 주는 월요일 시작, '오는' 요일은 오늘을 포함한 가장 가까운 요일. */
export function parseAgendaText(text:string, now=new Date()):Partial<AgendaDraft> {
 const today=scheduleDate(now),result:Partial<AgendaDraft>={};
 const iso=text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
 const korean=text.match(/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일/);
 const nextMonth=text.match(/다음\s*달\s*(\d{1,2})일/);
 const weekday=text.match(/(?:(다다음|다음|이번)\s*주|(돌아\s*오는|다가\s*오는|오는))?\s*([월화수목금토일])요일/);
 let date=iso?.[1]??(korean?`${korean[1]??today.slice(0,4)}-${korean[2].padStart(2,"0")}-${korean[3].padStart(2,"0")}`:"");
 // 연도 없이 말한 "1월 5일"이 이미 지난 날짜면 내년으로 본다
 if(korean&&!korean[1]&&!iso&&validDate(date)&&date<today)date=`${Number(today.slice(0,4))+1}${date.slice(4)}`;
 if(!date&&nextMonth){const month=new Date(today+"T00:00:00Z");month.setUTCDate(1);month.setUTCMonth(month.getUTCMonth()+1);date=month.toISOString().slice(0,7)+"-"+nextMonth[1].padStart(2,"0");}
 if(!date&&weekday){const current=(new Date(today+"T00:00:00Z").getUTCDay()+6)%7,target="월화수목금토일".indexOf(weekday[3]);const week=weekday[1];date=addAgendaDays(today,week?target-current+({이번:0,다음:7,다다음:14}[week]??0):(target-current+7)%7);}
 if(!date)date=text.includes("모레")?addAgendaDays(today,2):text.includes("내일")?addAgendaDays(today,1):text.includes("오늘")?today:"";
 if(validDate(date))result.date=date;
 const tm=text.match(new RegExp("(오전|오후)\\s*("+HOUR_WORD+")(?:\\s*시|:)(?:\\s*(반|[0-9]{1,2})\\s*분?)?"));
 const hhmm=text.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/);
 if(tm){const h=hourNumber(tm[2]);if(h>=1&&h<=12){const v=String(h%12+(tm[1]==="오후"?12:0)).padStart(2,"0")+":"+String(tm[3]==="반"?30:Number(tm[3]??0)).padStart(2,"0");if(validTime(v))result.time=v;}}
 else if(hhmm){const [h,m]=hhmm[0].split(":");result.time=h.padStart(2,"0")+":"+m;}
 return result;
}
/** 기타 일정의 날짜·시간 구절을 제외한 업무 원문. 쉼표와 줄바꿈은 항목 경계로 보존한다. */
export function agendaOtherTextParts(text:string):string[]{
 return text.split(/[,，;；\n]+/).map(part=>part.replace(DATE_WORD," ").replace(TIME_WORD," ").replace(/(?:^|\s)(?:에|부터|까지|로|입니다|이에요|예요)(?=\s|$)/g," ").replace(/\s+/g," ").trim().replace(/^[.·\s]+|[.·\s]+$/g,"")).filter(Boolean);
}
/** 쉼표 없이 말한 한 덩어리를 업무명과 상세로 나눈다. 명확한 연결 표현이나 흔한 업무명+상세 서술만 나누고, 아니면 null. */
export function splitOtherTitleNotes(part:string):{title:string;notes:string}|null{
 const pair=part.match(/^(.+?(?:방문|회의|미팅|상담|업무|점검|출장|약속|예약|교육|신고))(?:해서|하고|하여|후에?|에서)\s*(.+)$/)
  ??part.match(/^(.+?(?:방문|회의|미팅|상담|업무|점검|출장|약속|예약|교육|신고))\s+((?:대출|서류|계약|자료|준비|제출|확인|상담|결제|신청|관련)\s*.+)$/);
 return pair?{title:pair[1].trim(),notes:pair[2].trim()}:null;
}
export function agendaHasUnclearTime(text:string){return new RegExp(HOUR_WORD+"\\s*시").test(text)&&!parseAgendaText(text).time;}
export function sanitizeAgendaPatch(raw:unknown):Partial<AgendaDraft> {
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return {};
  const p=raw as Record<string,unknown>, out:Partial<AgendaDraft>={};
  if(typeof p.date==="string"&&validDate(p.date))out.date=p.date;
  if(typeof p.time==="string"&&validTime(p.time))out.time=p.time;
  for(const k of ["guestName","location","notes"] as const) if(typeof p[k]==="string")out[k]=p[k].trim().slice(0,k==="notes"?300:100);
  if(typeof p.jointBrokerage==="boolean")out.jointBrokerage=p.jointBrokerage;
  return out;
}

/** 규칙으로 확정 가능한 입력은 외부 AI에 보내지 않는다. 복합 문장만 정리 요청. */
export function applyAgendaAnswer(d:AgendaDraft,text:string):{next:AgendaDraft;needsAi:boolean} {
 const rules=parseAgendaText(text);
 const next={...d,...rules};
 const missing=agendaMissingField(d);
 const joint=agendaHasJointBrokerage(d.kind)?parseJointBrokerage(text):undefined;
 if(joint!==undefined){next.jointBrokerage=joint;if(!joint)next.jointBrokerageName=undefined;}
 const rest=text
  .replace(DATE_WORD," ")
  .replace(TIME_WORD," ")
  .replace(/(?:^|\s)(?:에|로|입니다|요|부터|까지|아니|아니요)(?=\s|$)/g," ")
  .replace(/(?:^|\s)(?:잡아\s*줘|잡아주세요|등록해\s*줘|등록해 주세요|으로\s*해\s*줘|로\s*해\s*줘|해\s*줘|입니다|이에요|예요)[.!]?$/g," ")
  .replace(/\s+/g," ").replace(/^[\s,.;·]+|[\s,.;·]+$/g,"").trim();
 const jointOnly=joint!==undefined&&/^(?:공동\s*중개|단독\s*중개)[\s\S]{0,18}$/.test(text.trim())&&!rules.date&&!rules.time;
 if(jointOnly)return {next,needsAi:false};
 if(d.kind==="other"){
  // 업무명·내용은 날짜만 말한 경우에 덮어쓰지 않는다.
  if(rest&&!d.title)next.title=rules.date||rules.time?rest:text;
  else if(rest&&d.title&&!/^(?:없음|없어|건너뛰기)$/.test(text.trim())){const note=rules.date||rules.time?rest:text;next.notes=d.notes?d.notes+"\n"+note:note;}
  return {next,needsAi:false};
 }
 if(!rest||/^(?:없음|없어|미정|모름|건너뛰기)$/.test(rest))return {next,needsAi:false};
 const simpleName=rest.replace(/(?:입니다|이에요|예요)$/,"").trim().match(/^([가-힣]{2,8}?)(?:\s*고객(?:님)?)?$/);
 const address=looksLikeAgendaAddress(rest);
 if(!next.customerId&&!next.guestName&&agendaHasCustomer(d.kind)&&simpleName&&!address&&!/^(?:날짜|시간|미정|오전|오후|저장|다음|없음|없어|아니요|네|예)$/.test(rest)){
  next.guestName=simpleName[1];return {next,needsAi:false};
 }
 if(agendaHasAddress(d.kind)&&!next.location&&address&&!/고객|공동중개|잔금|계약서|입주일정|임장일정/.test(rest)&&rest.length<=100){
  next.location=rest;return {next,needsAi:false};
 }
 if(missing==="customer"&&!rules.date&&!rules.time&&rest.length<=30&&!address&&!/^(?:없음|없어|미정|모름|건너뛰기)$/.test(rest)){
  next.guestName=rest;return {next,needsAi:false};
 }
 if(missing==="address"&&!rules.date&&!rules.time&&rest.length<=100){next.location=rest;return {next,needsAi:false};}
 // AI 품절/오류 시에도 원문을 직접 입력으로 이전할 수 있도록 보존한다.
 next.notes=d.notes?d.notes+"\n"+text:text;
 return {next,needsAi:true};
}

/** 일정 전용 2단계 선택: 임시 날짜와 확정 일시를 분리한다. */
export type AgendaDateTimeSelection={step:"closed"|"date"|"time";pendingDate:string};
export type AgendaDateTimeAction={type:"open";date:string}|{type:"pickDate";date:string}|{type:"back"}|{type:"cancel"};
export const CLOSED_AGENDA_DATE_TIME:AgendaDateTimeSelection={step:"closed",pendingDate:""};
export function reduceAgendaDateTime(state:AgendaDateTimeSelection,action:AgendaDateTimeAction):AgendaDateTimeSelection {
 switch(action.type){
  case "open":return {step:"date",pendingDate:validDate(action.date)?action.date:""};
  case "pickDate":return state.step==="date"&&validDate(action.date)?{step:"time",pendingDate:action.date}:state;
  case "back":return state.step==="time"?{...state,step:"date"}:state;
  case "cancel":return CLOSED_AGENDA_DATE_TIME;
 }
}
export function commitAgendaDateTime(state:AgendaDateTimeSelection,time:string):{date:string;time:string}|null {
 return state.step==="time"&&validDate(state.pendingDate)&&validTime(time)?{date:state.pendingDate,time}:null;
}
export function formatAgendaPickerDate(date:string,withYear=false):string {
 if(!validDate(date))return "";
 const day=new Date(date+"T00:00:00Z");
 const weekday=["일","월","화","수","목","금","토"][day.getUTCDay()];
 return `${withYear?day.getUTCFullYear()+"년 ":""}${day.getUTCMonth()+1}월 ${day.getUTCDate()}일 (${weekday})`;
}
export function formatAgendaPickerTime(time:string):string {
 if(!validTime(time))return "";
 const [hour,minute]=time.split(":").map(Number);
 return `${hour<12?"오전":"오후"} ${hour%12||12}:${String(minute).padStart(2,"0")}`;
}
export function formatAgendaPickerDateTime(date:string,time:string):string {
 return [formatAgendaPickerDate(date),formatAgendaPickerTime(time)].filter(Boolean).join(" ");
}

/** 오늘부터 7일 카드가 실제 뷰포트의 남은 높이를 균등하게 사용. 긴 일정은 min-height를 초과해 자연스럽게 늘어난다. */
export function agendaWeekCardHeight(viewport:number,top:number,bottomBar:number,monthCount:number):number {
 if(![viewport,top,bottomBar,monthCount].every(Number.isFinite))return 56;
 // 월 제목 17px, 일별 간격 4px × 7, 하단 최소 여백 4px.
 return Math.max(56,Math.floor((viewport-top-bottomBar-Math.max(1,monthCount)*17-7*4-4)/7));
}
