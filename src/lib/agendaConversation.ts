import {agendaOtherTextParts,agendaHasUnclearTime,agendaHasAddress,agendaHasCustomer,agendaHasJointBrokerage,applyAgendaAnswer,cleanJointBrokerageName,looksLikeAgendaAddress,parseAgendaText,parseContactRole,parseJointBrokerage,sanitizeAgendaPatch,validDate,validTime,type AgendaDraft,type AgendaMissingField} from "./scheduleAgenda";
import {SCHEDULE_AI_INPUT_MAX} from "./scheduleAiPolicy";
import {extractPhone,withoutPhones} from "./aiAssistantAi";
import {parseSpokenDeal} from "./agendaDealSpeech";
import {MAX_SCHEDULE_PROPERTIES} from "./constants";
import {visitNotes} from "./visitPlace";
import {createId} from "./id";
import type {DealType,RoomType} from "./types";

export type ConversationField=AgendaMissingField|"dealType"|"amount"|"joint"|"jointName"|"notes"|"extra"|"propAsk"|"propDeal"|"propType"|"propAmount"|"propAddress"|"propMemo"|"propMore"|"phone"|"phoneRole";
export type AgendaPendingAnswer={field:ConversationField;text:string};
/** 방문 일정에서 대화로 받는 매물 한 건(직접 입력 폼의 거래 → 유형 → 금액 → 주소 → 메모 순서와 같다) */
export type VisitConvProp={id:string;dealType?:DealType;dealAuto?:boolean;dealAnswered?:boolean;deposit?:number;monthlyRent?:number;roomType?:RoomType;typeAnswered?:boolean;amountAnswered?:boolean;address:string;notes:string;memoAnswered?:boolean};
export type AgendaConversation={pending:AgendaPendingAnswer[];jointAnswered:boolean;jointNameAnswered:boolean;notesAnswered:boolean;dealAnswered:boolean;visitStep:"ask"|"active"|"done";visitCur:VisitConvProp|null;visitProps:VisitConvProp[];/** 임장: 전화번호·번호 주인을 이미 물었는지 */phoneAnswered?:boolean;roleAnswered?:boolean};
export function emptyAgendaConversation():AgendaConversation{return {pending:[],jointAnswered:false,jointNameAnswered:false,notesAnswered:false,dealAnswered:false,visitStep:"ask",visitCur:null,visitProps:[]};}
const skip=/^(?:없음|없어|없어요|없습니다|건너뛰기|건너뛰어|건너뛰어요|미정|모름|생략|아니요?|아니오|아니에요|아냐)[.!\s]*$/;
/** 음성 인식의 쉼표 및 자연스러운 저장 확인을 외부 AI 호출 없이 처리한다. */
export function isAgendaAffirmative(text:string):boolean {
 return /^(?:(?:네|예|응|맞아|맞아요)[,\s]+)?(?:네|예|응|맞아|맞아요|저장|저장해\s*(?:줘|주세요)|저장해|확정|등록|등록해\s*(?:줘|주세요)|합치기|합쳐\s*(?:줘|주세요)|추가하기|추가해\s*(?:줘|주세요)|1번)[.!\s]*$/.test(text.trim());
}
const filler=/^(?:네|예|응|맞아|맞아요|저장|다음|잘 모르겠어|모르겠어)[.!\s]*$/;
export function requiredConversationFields(d:AgendaDraft):AgendaMissingField[]{
 const fields:AgendaMissingField[]=[];
 if(d.kind==="other"&&!d.title.trim())fields.push("title");
 if(!validDate(d.date))fields.push("date");
 if(!validTime(d.time))fields.push("time");
 const customer=!!(d.customerId||d.guestName.trim()),address=!!(d.location.trim()||d.propertyIds.length);
 if(d.kind==="visit"&&!customer)fields.push("customer");
 if(d.kind==="outing"&&!address)fields.push("address");
 if(agendaHasAddress(d.kind)&&d.kind!=="outing"&&!customer&&!address)fields.push("subject");
 return fields;
}
/** 고객 목록에 없는 직접 입력 방문 일정은 거래 종류·금액도 묻는다(입력칸과 같다) */
export const agendaAsksDeal=(d:AgendaDraft)=>d.kind==="visit"&&!d.customerId;
const newVisitProp=(d:AgendaDraft):VisitConvProp=>({id:createId("prop"),dealType:d.dealType,dealAuto:!!d.dealType,address:"",notes:""});
const ROOM_WORDS:[RegExp,RoomType][]=[[/원룸/,"원룸"],[/투룸|두\s*룸|2룸/,"투룸"],[/쓰리룸|스리룸|세\s*룸|3룸/,"3룸+"],[/오피스텔/,"오피스텔"],[/아파트/,"아파트"],[/상가/,"상가"],[/사무실/,"사무실"],[/토지|땅/,"토지"],[/건물/,"건물"]];
export const parseSpokenRoomType=(t:string):RoomType|undefined=>ROOM_WORDS.find(([r])=>r.test(t))?.[1];
const propAmountComplete=(p:VisitConvProp)=>!p.dealType||(p.dealType==="월세"?p.deposit!==undefined&&p.monthlyRent!==undefined:p.deposit!==undefined);
/** 방문 일정의 매물 질문 단계. 이미 받은 값(예: 긴 문장에서 읽은 주소)은 건너뛴다. */
export function visitPropField(s:AgendaConversation):ConversationField|null{
 if(s.visitStep==="done")return null;
 const c=s.visitCur;
 if(s.visitStep==="ask"&&!c?.address)return "propAsk";
 if(!c)return null;
 if(!c.dealType&&!c.dealAnswered)return "propDeal";
 if(!c.typeAnswered)return "propType";
 if(c.dealType&&!c.amountAnswered&&!propAmountComplete(c))return "propAmount";
 if(!c.address.trim())return "propAddress";
 if(!c.memoAnswered)return "propMemo";
 return "propMore";
}
const dealComplete=(d:AgendaDraft)=>d.dealType==="월세"?d.deposit!==undefined&&d.monthlyRent!==undefined:d.deposit!==undefined;
export function nextConversationField(d:AgendaDraft,s:AgendaConversation):ConversationField|null{
 if(d.kind==="other"&&d.title.trim()&&!s.notesAnswered)return "notes";
 const field=requiredConversationFields(d)[0];
 if(field)return field;
 if(agendaAsksDeal(d)&&!s.dealAnswered){if(!d.dealType)return "dealType";if(!dealComplete(d))return "amount";}
 if(agendaHasJointBrokerage(d.kind)&&!s.jointAnswered)return "joint";
 if(agendaHasJointBrokerage(d.kind)&&d.jointBrokerage&&!s.jointNameAnswered&&!cleanJointBrokerageName(d.jointBrokerageName))return "jointName";
 if(d.kind==="visit"){const f=visitPropField(s);if(f)return f;}
 if(d.kind==="outing"){
  if(!d.contactPhone&&!s.phoneAnswered)return "phone";
  if((d.contactPhone??"").replace(/\D/g,"").length>=7&&!d.contactRole&&!s.roleAnswered)return "phoneRole";
 }
 if(!s.notesAnswered&&!(d.kind==="visit"&&s.visitProps.length))return "notes";
 return null;
}
export function conversationQuestion(d:AgendaDraft,s:AgendaConversation):string{
 const f=nextConversationField(d,s);
 switch(f){
  case "date":return !d.time&&!s.pending.some(p=>p.field==="time")?"날짜와 시간을 말씀해 주세요.":"날짜를 말씀해 주세요.";
  case "time":return "시간을 오전 또는 오후로 말씀해 주세요.";
  case "customer":return "방문할 고객명 또는 명칭을 말씀해 주세요.";
  case "dealType":return "거래 종류를 말씀해 주세요. 매매, 전세, 월세 중에서 말씀해 주세요. 미정이면 건너뛰어도 됩니다.";
  case "amount":return d.dealType==="월세"?(d.deposit!==undefined?"월세는 얼마인가요? 미정이면 건너뛰어도 됩니다.":d.monthlyRent!==undefined?"보증금은 얼마인가요? 미정이면 건너뛰어도 됩니다.":"보증금과 월세를 말씀해 주세요. 미정이면 건너뛰어도 됩니다."):d.dealType==="전세"?"전세 보증금을 말씀해 주세요. 미정이면 건너뛰어도 됩니다.":"매매가를 말씀해 주세요. 미정이면 건너뛰어도 됩니다.";
  case "subject":return "고객명 또는 매물 주소를 말씀해 주세요.";
  case "address":return "임장할 주소를 말씀해 주세요.";
  case "title":return d.kind==="other"?"업무명, 업무내용, 날짜와 시간을 한 번에 말씀하시거나 순서대로 입력해 주세요.":"업무명을 말씀해 주세요.";
  case "propAsk":return "방문할 매물이 있나요? 있으면 '있어요'나 주소를 말씀해 주세요. 없으면 '없어요'라고 말씀해 주세요.";
  case "propDeal":return "매물의 거래 종류를 말씀해 주세요. 매매, 전세, 월세 중에서 말씀해 주세요. 미정이면 건너뛰어도 됩니다.";
  case "propType":{const c=s.visitCur;return (c?.dealAuto&&c.dealType?`고객이 원하는 ${c.dealType}로 넣었어요. 바꾸려면 거래 종류를 말씀해 주세요. `:"")+"매물 유형을 말씀해 주세요. 원룸, 투룸, 아파트 등에서 말씀해 주세요. 미정이면 건너뛰어도 됩니다.";}
  case "propAmount":{const c=s.visitCur;return c?.dealType==="월세"?(c.deposit!==undefined?"매물 월세는 얼마인가요? 미정이면 건너뛰어도 됩니다.":c.monthlyRent!==undefined?"매물 보증금은 얼마인가요? 미정이면 건너뛰어도 됩니다.":"매물 보증금과 월세를 말씀해 주세요. 미정이면 건너뛰어도 됩니다."):c?.dealType==="전세"?"매물 전세 보증금을 말씀해 주세요. 미정이면 건너뛰어도 됩니다.":"매물 매매가를 말씀해 주세요. 미정이면 건너뛰어도 됩니다.";}
  case "propAddress":return "매물 주소를 말씀해 주세요. 건너뛰면 이 매물은 넣지 않아요.";
  case "propMemo":return "매물 메모가 있으면 말씀해 주세요. 없으면 건너뛰어도 됩니다.";
  case "propMore":return "추가할 매물이 더 있나요? 있으면 '있어요', 없으면 '없어요'라고 말씀해 주세요.";
  case "phone":return "전화번호가 있으면 말씀해 주세요. 없으면 건너뛰어도 됩니다.";
  case "phoneRole":return "이 번호는 누구의 번호인가요? 임차인, 임대인, 매도인 중에서 말씀해 주세요. 모르시면 건너뛰어도 되고, 임차인 번호로 등록할게요.";
  case "joint":return "공동중개인가요? 예 또는 아니오로 말씀해 주세요.";
  case "jointName":return "부동산 상호를 말씀해 주세요. 없으면 건너뛰어도 됩니다.";
  case "notes":return d.kind==="other"?"업무내용을 말씀해 주세요. 없으면 건너뛰어도 됩니다.":"일정 내용을 말씀해 주세요. 없으면 건너뛰어도 됩니다.";
  default:return "";
 }
}
export function agendaQuestionExample(question:string):string {
 if(question.includes("등록하시겠습니까"))return "";
 if(question.includes("누구의 번호"))return "임차인, 임대인, 매도인";
 if(question.includes("전화번호"))return "010 1234 5678, 건너뛰기";
 if(question.includes("방문할 매물")||question.includes("추가할 매물"))return "있어요, 없어요";
 if(question.includes("매물 유형"))return "원룸, 아파트, 건너뛰기";
 if(question.includes("매물 주소"))return "성내동 123";
 if(question.includes("매물 메모"))return "집주인 네 시 이후 가능, 건너뛰기";
 if(question.includes("한 번에 말씀하시거나"))return "은행 방문, 대출 서류 제출, 내일 오후 두 시";
 if(question.includes("업무내용"))return "대출 서류 제출, 건너뛰기";
 if(question.includes("날짜와 시간"))return "이번 주 토요일 오후 두 시";
 if(question.includes("날짜"))return "돌아오는 토요일, 다음 달 3일";
 if(question.includes("시간"))return "오전 열 시, 오후 세 시 반";
 if(question.includes("거래 종류"))return "월세, 전세, 매매";
 if(question.includes("보증금과 월세"))return "보증금 오천만 월세 팔십오만";
 if(question.includes("월세는 얼마"))return "팔십오만";
 if(question.includes("보증금은 얼마")||question.includes("전세 보증금"))return "일억, 오천만";
 if(question.includes("매매가"))return "오억 오천";
 if(question.includes("고객명 또는 명칭"))return "김민수 고객, 성내 현대아파트 사장님";
 if(question.includes("고객명 또는"))return "김민수 고객, 성내동 현대아파트";
 if(question.includes("고객명"))return "김민수 고객";
 if(question.includes("주소"))return "성내동 123";
 if(question.includes("업무명"))return "은행 업무";
 if(question.includes("상호"))return "성내공인중개사";
 if(question.includes("일정 내용"))return "서류 준비, 건너뛰기";
 return "";
}
/** 기타 일정은 날짜/시간 위치와 무관하게 명확한 제목·내용을 채우고, 나머지만 질문한다. */
function collectOtherAgenda(d:AgendaDraft,s:AgendaConversation,text:string):{draft:AgendaDraft;session:AgendaConversation}{
 const rules=parseAgendaText(text);
 const next={...d,...rules};
 let notesAnswered=s.notesAnswered;
 const field=nextConversationField(d,s);
 if(skip.test(text))return {draft:d,session:field==="notes"?{...s,notesAnswered:true}:s};
 if(filler.test(text))return {draft:d,session:s};
 const parts=agendaOtherTextParts(text);
 // 날짜나 시각만 입력했으면 다른 필드를 건드리지 않는다.
 if(!parts.length)return {draft:next,session:s};
 const titleLabel=/^(?:업무명|제목)(?:은|는|을|를)?\s*[:：]?\s*/;
 const notesLabel=/^(?:업무\s*내용|일정\s*내용|내용|메모)(?:은|는|을|를)?\s*[:：]?\s*/;
 const expanded=parts.flatMap(p=>p.split(/\s+(?=(?:업무명|제목|업무\s*내용|내용|메모)(?:은|는|을|를|[:：])?\s)/).filter(Boolean));
 const addNotes=(part:string,replace=false)=>{
  if(skip.test(part)){notesAnswered=true;return;}
  next.notes=replace?part:[next.notes,part].filter(Boolean).join("\n");notesAnswered=true;
 };
 for(const part of expanded){
  if(titleLabel.test(part)){const value=part.replace(titleLabel,"").trim();if(value)next.title=value;continue;}
  if(notesLabel.test(part)){const value=part.replace(notesLabel,"").trim();if(value)addNotes(value,field===null);continue;}
  if(!next.title.trim()){
   // 쉼표가 없는 음성에서 명시적인 연결 표현 또는 흔한 업무명+상세 서술만 분리한다.
   const pair=part.match(/^(.+?(?:방문|회의|미팅|상담|업무|점검|출장|약속|예약|교육|신고))(?:해서|하고|하여|후에?|에서)\s*(.+)$/)
    ??part.match(/^(.+?(?:방문|회의|미팅|상담|업무|점검|출장|약속|예약|교육|신고))\s+((?:대출|서류|계약|자료|준비|제출|확인|상담|결제|신청|관련)\s*.+)$/);
   if(pair){next.title=pair[1].trim();addNotes(pair[2].trim());}
   else if(!skip.test(part))next.title=part;
  }else if(!(agendaHasUnclearTime(text)&&!rules.date&&!rules.time&&field==="time"))addNotes(part);
 }
 return {draft:next,session:{...s,notesAnswered}};
}
const skipAllProps=/^(?:매물\s*)?(?:없음|없어|없어요|없습니다|아니요?|아니오|아니에요|아냐|건너뛰기|건너뛰어|건너뛰어요|생략)[.!\s]*$/;
const yesProp=/^(?:네|예|응|있어|있어요|있습니다|맞아|맞아요|추가|추가할게|추가해\s*(?:줘|주세요))[.!\s]*$/;
/** 방문 매물 질문에 대한 답. 폼의 거래 → 유형 → 금액 → 주소 → 메모 순서이고 "더 있나요?"로 다음 매물을 이어 받는다. */
function collectVisitProp(d:AgendaDraft,s:AgendaConversation,text:string,field:ConversationField):{draft:AgendaDraft;session:AgendaConversation}{
 const same={draft:d,session:s};
 const out=(cur:VisitConvProp|null,more:Partial<AgendaConversation>={})=>({draft:d,session:{...s,visitCur:cur,...more}});
 const c=s.visitCur;
 const isSkip=skip.test(text)||skipAllProps.test(text);
 if(field==="propAsk"){
  if(yesProp.test(text))return out(newVisitProp(d),{visitStep:"active"});
  if(isSkip)return out(null,{visitStep:"done"});
  if(looksLikeAgendaAddress(text))return out({...newVisitProp(d),address:text},{visitStep:"active"});
  return same;
 }
 if(!c)return same;
 if(field==="propDeal"){
  if(isSkip)return out({...c,dealAnswered:true});
  const r=parseSpokenDeal(text,undefined,{});
  if(!r.dealType)return same;
  return out({...c,dealType:r.dealType,dealAuto:false,deposit:r.deposit,monthlyRent:r.dealType==="월세"?r.monthlyRent:undefined});
 }
 if(field==="propType"){
  if(isSkip)return out({...c,typeAnswered:true});
  let next=c;
  if(/매매|전세|월세/.test(text)){
   const r=parseSpokenDeal(text,c.dealType,{deposit:c.deposit,monthlyRent:c.monthlyRent});
   if(r.dealType){const keep=r.dealType===c.dealType;next={...next,dealType:r.dealType,dealAuto:false,deposit:r.deposit??(keep?c.deposit:undefined),monthlyRent:r.dealType==="월세"?r.monthlyRent??(keep?c.monthlyRent:undefined):undefined};}
  }
  const type=parseSpokenRoomType(text);
  if(type)next={...next,roomType:type,typeAnswered:true};
  return next===c?same:out(next);
 }
 if(field==="propAmount"){
  if(isSkip)return out({...c,amountAnswered:true});
  const r=parseSpokenDeal(text,c.dealType,{deposit:c.deposit,monthlyRent:c.monthlyRent});
  if(!r.dealType)return same;
  const keep=r.dealType===c.dealType;
  return out({...c,dealType:r.dealType,dealAuto:keep?c.dealAuto:false,deposit:r.deposit??(keep?c.deposit:undefined),monthlyRent:r.dealType==="월세"?r.monthlyRent??(keep?c.monthlyRent:undefined):undefined});
 }
 if(field==="propAddress"){
  if(isSkip)return out(null,{visitStep:"done"});
  return out({...c,address:text.replace(/^(?:매물\s*)?주소(?:는|가|를)?\s+/,"").trim()});
 }
 if(field==="propMemo"){
  if(isSkip)return out({...c,memoAnswered:true});
  return out({...c,notes:text,memoAnswered:true});
 }
 // propMore: 지금 매물을 확정하고, 더 있으면 다음 매물을 새로 받는다.
 const yes=yesProp.test(text),no=isSkip;
 if(!yes&&!no)return same;
 const list=[...s.visitProps,c];
 if(yes&&list.length<MAX_SCHEDULE_PROPERTIES)return {draft:d,session:{...s,visitProps:list,visitCur:newVisitProp(d),visitStep:"active"}};
 return {draft:d,session:{...s,visitProps:list,visitCur:null,visitStep:"done"}};
}
/** 긴 문장에서 읽힌 방문 장소는 메모가 아니라 첫 매물의 주소로 받는다. */
export function collectAgendaAnswer(d:AgendaDraft,s:AgendaConversation,raw:string):{draft:AgendaDraft;session:AgendaConversation}{
 const asked=nextConversationField(d,s);
 const r=collectAgendaAnswerBase(d,s,raw);
 const loc=r.draft.location.trim();
 // 고객명 칸에 쓴 명칭(예: 현대아파트 사장님)은 고객 이름이므로 매물 주소로 옮기지 않는다.
 if(r.draft.kind==="visit"&&asked!=="customer"&&asked!=="subject"&&loc&&r.session.visitStep!=="done"&&!r.session.visitCur?.address){
  const cur={...(r.session.visitCur??newVisitProp(r.draft)),address:loc};
  return {draft:{...r.draft,location:""},session:{...r.session,visitCur:cur,visitStep:"active"}};
 }
 // 고객명 칸의 주소 같은 명칭은 예전처럼 일정 메모로 둔다(화면에서도 같은 규칙).
 if(r.draft.kind==="visit"&&loc)return {draft:{...r.draft,notes:visitNotes(r.draft),location:""},session:r.session};
 return r;
}
function collectAgendaAnswerBase(d:AgendaDraft,s:AgendaConversation,raw:string):{draft:AgendaDraft;session:AgendaConversation}{
 const text=raw.trim();
 const field=nextConversationField(d,s);
 if(!text)return {draft:d,session:s};
 if(d.kind==="outing"){
  const phone=extractPhone(text);
  // 말 속 번호는 어느 질문에서든 받아 두고, 남은 말만 다음 칸으로 읽는다
  if(phone&&!d.contactPhone){
   const role=parseContactRole(text);
   const rest=withoutPhones(text).replace(/(?:임차인|세입자|임대인|집주인|건물주|임대\s*인|매도인|매도자)(?:의|분)?\s*(?:전화\s*번호|번호|연락처)?(?:입니다|예요|이에요)?/g," ").replace(/(?:전화\s*번호|연락처)(?:는|가)?(?:\s|$)/g," ").replace(/\s+/g," ").trim();
   const d2={...d,contactPhone:phone,contactRole:role??d.contactRole};
   const s2={...s,phoneAnswered:true,roleAnswered:s.roleAnswered||Boolean(role)};
   if(!rest||filler.test(rest))return {draft:d2,session:s2};
   return collectAgendaAnswerBase(d2,s2,rest);
  }
  if(field==="phone"){
   if(skip.test(text)||/모르|건너|패스|없/.test(text))return {draft:d,session:{...s,phoneAnswered:true}};
   return {draft:d,session:s};
  }
  if(field==="phoneRole"){
   const role=parseContactRole(text);
   if(role)return {draft:{...d,contactRole:role},session:{...s,roleAnswered:true}};
   if(skip.test(text)||/모르|건너|패스|괜찮|상관/.test(text))return {draft:{...d,contactRole:"임차인"},session:{...s,roleAnswered:true}};
   return {draft:d,session:s};
  }
 }
 if(d.kind==="other")return collectOtherAgenda(d,s,text);
 if(d.kind==="visit"&&field&&field.startsWith("prop"))return collectVisitProp(d,s,text,field);
 if(agendaAsksDeal(d)){
  if(field==="dealType"||field==="amount"){
   if(skip.test(text))return {draft:d,session:{...s,dealAnswered:true}};
   const r=parseSpokenDeal(text,d.dealType,{deposit:d.deposit,monthlyRent:d.monthlyRent});
   if(!r.dealType)return {draft:d,session:s};
   const same=r.dealType===d.dealType;
   return {draft:{...d,dealType:r.dealType,deposit:r.deposit??(same?d.deposit:undefined),monthlyRent:r.dealType==="월세"?r.monthlyRent??(same?d.monthlyRent:undefined):undefined},session:s};
  }
  // 긴 문장에서 거래 종류·금액이 함께 나오면 먼저 받아 두고, 나머지 말로 다음 칸을 채운다
  if(!d.dealType&&field&&field!=="notes"&&/매매|전세|월세/.test(text)){
   const r=parseSpokenDeal(text,undefined,{});
   if(r.dealType){
    const withDeal={...d,dealType:r.dealType,deposit:r.deposit,monthlyRent:r.monthlyRent};
    if(!r.rest)return {draft:withDeal,session:s};
    const inner=collectAgendaAnswer(withDeal,s,r.rest);
    return inner;
   }
  }
 }
 if(field==="jointName"){
  if(skip.test(text)||/^(?:(?:부동산\s*)?상호(?:는|가)?\s*)?(?:몰라|몰라요|모르겠어|잘\s*모르겠어|모르겠어요|없어|없어요|미정)[.!\s]*$/.test(text))return {draft:{...d,jointBrokerageName:undefined},session:{...s,jointNameAnswered:true}};
  if(filler.test(text))return {draft:d,session:s};
  // 상호는 사용자 원문을 저장하며 AI로 보내지 않는다. 접두어만 명확할 때 제거.
  const name=cleanJointBrokerageName(text.replace(/^(?:부동산\s*)?상호(?:는|가|를)?\s+/,"").replace(/(?:입니다|이에요|예요)[.!]?$/,""));
  if(!name)return {draft:d,session:s};
  return {draft:{...d,jointBrokerageName:name},session:{...s,jointNameAnswered:true}};
 }
 if(field==="joint"){
  const combined=text.match(/^(?:네|예|응|공동중개(?:야|로|해|합니다)?)[,\s]+(?:상호(?:는)?\s+)?(.+(?:공인중개사(?:사무소)?|부동산|중개사무소))(?:입니다|이에요|예요)?[.!]?$/);
  if(combined)return {draft:{...d,jointBrokerage:true,jointBrokerageName:cleanJointBrokerageName(combined[1])},session:{...s,jointAnswered:true,jointNameAnswered:true}};
  const parsed=parseJointBrokerage(text);
  const yes=/^(?:네|예|응|맞아|맞아요|공동|공동중개|할게|해요)[.!\s]*$/.test(text);
  const extra=parsed!==undefined&&(looksLikeAgendaAddress(text)||/고객|\d{1,2}월|\d{1,2}시|오늘|내일|모레/.test(text));
  if(!extra){
   if(parsed!==undefined||yes||skip.test(text)||/^(?:단독|일반|아니야|혼자)[.!\s]*$/.test(text)){const joint=parsed??yes;return {draft:{...d,jointBrokerage:joint,jointBrokerageName:joint?d.jointBrokerageName:undefined},session:{...s,jointAnswered:true,jointNameAnswered:joint?s.jointNameAnswered:false}};}
   return {draft:d,session:s};
  }
 }
 if(field==="notes"){
  const notes=skip.test(text)?d.notes:[d.notes,text].filter(Boolean).join("\n");
  return {draft:{...d,notes},session:{...s,notesAnswered:true}};
 }
 if(skip.test(text)||filler.test(text))return {draft:d,session:s};
 // 확인 후 명시적으로 수정하는 항목만 교체한다. 명확하지 않으면 원문을 정리하거나 다시 묻는다.
 const noteCorrection=field===null?text.match(/^(?:메모|내용)(?:를|는|은)?\s+(.+)$/):null;
 if(noteCorrection)return {draft:{...d,notes:noteCorrection[1]},session:s};
 const agencyCorrection=field===null&&agendaHasJointBrokerage(d.kind)&&d.jointBrokerage?text.match(/^(?:부동산\s*)?상호(?:를|는|은)?\s+(.+)$/):null;
 if(agencyCorrection)return {draft:{...d,jointBrokerageName:cleanJointBrokerageName(agencyCorrection[1])},session:{...s,jointNameAnswered:true}};
 const nameCorrection=field===null&&agendaHasCustomer(d.kind)?text.match(/^(?:고객명|고객 이름)(?:을|은|는)?\s*([가-힣]{2,8}?)(?:으로|로)?(?:\s*변경|\s*수정|\s*해줘)?[.!]?$/)??text.match(/^([가-힣]{2,8})\s*고객(?:님)?[.!]?$/):null;
 if(nameCorrection)return {draft:{...d,customerId:"",guestName:nameCorrection[1]},session:s};
 const addrCorrection=field===null&&agendaHasAddress(d.kind)?text.match(/^(?:매물\s*)?주소(?:를|는|은)?\s+(.+)$/):null;
 if(addrCorrection&&looksLikeAgendaAddress(addrCorrection[1]))return {draft:{...d,location:addrCorrection[1],propertyIds:[]},session:s};
 const local=applyAgendaAnswer(d,text),rules=parseAgendaText(text);
 const next={...local.next};
 let ambiguous=local.needsAi;
 const joint=agendaHasJointBrokerage(d.kind)?parseJointBrokerage(text):undefined;
 // 질문과 무관한 날짜 표현을 고객 이름으로 잘못 저장하지 않는다.
 if((field==="date"||field==="time")&&!rules.date&&!rules.time&&next.guestName!==d.guestName&&!/고객|님/.test(text)){
  next.guestName=d.guestName;ambiguous=true;
 }
 // 주소와 이름이 연결된 문장은 단순 주소로 확정하지 않는다.
 if(agendaHasCustomer(d.kind)&&looksLikeAgendaAddress(text)&&next.location!==d.location&&/\s[가-힣]{2,4}(?:\s*고객(?:님)?)?[.!]?$/.test(text)&&!/(?:동|리|로|길|구|시|군|역|빌라|아파트|오피스텔|주택|상가|사무실|건물|호)[.!]?$/.test(text)){
  next.location=d.location;ambiguous=true;
 }
 // 날짜/시간 질문은 불확실한 표현을 메모나 다른 필드로 넘기지 않는다.
 const nextSession={...s,jointAnswered:s.jointAnswered||joint!==undefined,jointNameAnswered:joint===false?false:s.jointNameAnswered,notesAnswered:s.notesAnswered};
 if(field==="date"||field==="time"){
  if(!rules.date&&!rules.time||agendaHasUnclearTime(text)){
   return {draft:{...d,...(rules.date?{date:rules.date}:{})},session:s};
  }
  if(ambiguous){if(rules.date||rules.time)return {draft:{...d,...rules,notes:[d.notes,text].filter(Boolean).join("\n")},session:s};}
 }
 // 복합 주소/고객은 명확한 주소와 마지막 고객명만 분리한다.
 if(ambiguous&&(field==="customer"||field==="subject"||field==="address")){
  const combined=text.match(/^(.+(?:아파트|빌라|오피스텔|동|\d호))\s+([가-힣]{2,8})(?:\s*고객(?:님)?)?$/);
  if(combined&&agendaHasCustomer(d.kind))return {draft:{...next,location:combined[1],guestName:combined[2],notes:d.notes},session:nextSession};
  if(field==="subject"||field==="address")return {draft:{...next,location:text,notes:d.notes},session:nextSession};
  if(field==="customer")return {draft:{...next,guestName:text,notes:d.notes},session:nextSession};
 }
 if(ambiguous){next.notes=[d.notes,text].filter(Boolean).join("\n");}

 return {draft:next,session:nextSession};
}
/** 날짜별 등록: 날짜는 고정이며 시간이 확정되기 전에는 다른 항목을 받지 않는다. */
export function collectFixedDateAnswer(d:AgendaDraft,s:AgendaConversation,raw:string,fixedDate:string):{draft:AgendaDraft;session:AgendaConversation}{
 const base={...d,date:fixedDate};
 if(!validTime(base.time)&&!parseAgendaText(raw).time)return {draft:base,session:s};
 const result=collectAgendaAnswer(base,s,raw);
 return {draft:{...result.draft,date:fixedDate},session:result.session};
}
export function fixedDateConversationQuestion(d:AgendaDraft,s:AgendaConversation,fixedDate:string):string{
 if(!validTime(d.time))return "시간을 오전 또는 오후로 말씀해 주세요.";
 if(d.kind==="other"&&!d.title.trim())return "업무명을 말씀해 주세요.";
 return conversationQuestion({...d,date:fixedDate},s);
}
const LABEL:Record<ConversationField,string>={propAsk:"방문 매물",phone:"전화번호",phoneRole:"번호 주인",propDeal:"매물 거래 종류",propType:"매물 유형",propAmount:"매물 금액",propAddress:"매물 주소",propMemo:"매물 메모",propMore:"매물 추가",dealType:"거래 종류",amount:"금액",title:"업무명",date:"날짜",time:"시간",customer:"고객명",subject:"고객명 또는 주소",address:"주소",joint:"공동중개",jointName:"부동산 상호",notes:"내용",extra:"추가 내용"};
/** 미확정 원문만 모아서 보낸다. 제한 초과 시 자르지 않고 직접입력한다. */
export function agendaBatchText(s:AgendaConversation):string|null{
 const text=s.pending.map(p=>LABEL[p.field]+": "+p.text).join("\n");
 return text.length<=SCHEDULE_AI_INPUT_MAX?text:null;
}
export function agendaPendingNotes(d:AgendaDraft,s:AgendaConversation):AgendaDraft{
 const source=s.pending.map(p=>p.text).join("\n");return {...d,notes:[d.notes,source].filter(Boolean).join("\n")};
}
/** 로컬 명시값 우선. AI가 아무 내용도 정리하지 못하면 원문을 메모에 보존. */
export function mergeAgendaBatch(d:AgendaDraft,s:AgendaConversation,raw:unknown):{draft:AgendaDraft;session:AgendaConversation}{
 const ai=sanitizeAgendaPatch(raw);
 const next:AgendaDraft={...d,date:d.date||ai.date||"",time:d.time||ai.time||"",guestName:d.customerId?"":d.guestName||(agendaHasCustomer(d.kind)?ai.guestName:"")||"",location:d.location||(d.kind!=="other"?ai.location:"")||"",jointBrokerage:agendaHasJointBrokerage(d.kind)?s.jointAnswered?d.jointBrokerage:ai.jointBrokerage??d.jointBrokerage:undefined,notes:[d.notes,ai.notes].filter(Boolean).join("\n")};
 if(!next.jointBrokerage)next.jointBrokerageName=undefined;
 const changed=next.date!==d.date||next.time!==d.time||next.guestName!==d.guestName||next.location!==d.location||next.jointBrokerage!==d.jointBrokerage||next.notes!==d.notes;
 const missing=requiredConversationFields(next);
 const unresolved=s.pending.filter(p=>missing.includes(p.field as AgendaMissingField));
 const draft=!changed?agendaPendingNotes(next,s):unresolved.length?agendaPendingNotes(next,{...s,pending:unresolved}):next;
 return {draft,session:{...s,pending:[],jointAnswered:s.jointAnswered||ai.jointBrokerage!==undefined}};
}
