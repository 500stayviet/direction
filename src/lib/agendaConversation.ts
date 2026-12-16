import {agendaOtherTextParts,agendaHasUnclearTime,agendaHasAddress,agendaHasCustomer,agendaHasJointBrokerage,applyAgendaAnswer,cleanJointBrokerageName,looksLikeAgendaAddress,parseAgendaText,parseJointBrokerage,sanitizeAgendaPatch,validDate,validTime,type AgendaDraft,type AgendaMissingField} from "./scheduleAgenda";
import {SCHEDULE_AI_INPUT_MAX} from "./scheduleAiPolicy";

export type ConversationField=AgendaMissingField|"joint"|"jointName"|"notes"|"extra";
export type AgendaPendingAnswer={field:ConversationField;text:string};
export type AgendaConversation={pending:AgendaPendingAnswer[];jointAnswered:boolean;jointNameAnswered:boolean;notesAnswered:boolean};
export function emptyAgendaConversation():AgendaConversation{return {pending:[],jointAnswered:false,jointNameAnswered:false,notesAnswered:false};}
const skip=/^(?:없음|없어|없어요|없습니다|건너뛰기|건너뛰어|건너뛰어요|미정|모름|생략|아니요?|아니오|아니에요|아냐)[.!\s]*$/;
/** 음성 인식의 쉼표 및 자연스러운 저장 확인을 외부 AI 호출 없이 처리한다. */
export function isAgendaAffirmative(text:string):boolean {
 return /^(?:(?:네|예|응|맞아|맞아요)[,\s]+)?(?:네|예|응|맞아|맞아요|저장|저장해\s*(?:줘|주세요)|저장해|확정|등록|등록해\s*(?:줘|주세요)|합치기|합쳐\s*(?:줘|주세요)|1번)[.!\s]*$/.test(text.trim());
}
const filler=/^(?:네|예|응|맞아|맞아요|저장|다음|잘 모르겠어|모르겠어)[.!\s]*$/;
export function requiredConversationFields(d:AgendaDraft):AgendaMissingField[]{
 const fields:AgendaMissingField[]=[];
 if(d.kind==="other"&&!d.title.trim())fields.push("title");
 if(!validDate(d.date))fields.push("date");
 if(!validTime(d.time))fields.push("time");
 if(d.endTime&&(!validTime(d.endTime)||d.endTime<=d.time))fields.push("endTime");
 const customer=!!(d.customerId||d.guestName.trim()),address=!!(d.location.trim()||d.propertyIds.length);
 if(d.kind==="visit"&&!customer)fields.push("customer");
 if(d.kind==="outing"&&!address)fields.push("address");
 if(agendaHasAddress(d.kind)&&d.kind!=="outing"&&!customer&&!address)fields.push("subject");
 return fields;
}
export function nextConversationField(d:AgendaDraft,s:AgendaConversation):ConversationField|null{
 if(d.kind==="other"&&d.title.trim()&&!s.notesAnswered)return "notes";
 const field=requiredConversationFields(d)[0];
 if(field)return field;
 if(agendaHasJointBrokerage(d.kind)&&!s.jointAnswered)return "joint";
 if(agendaHasJointBrokerage(d.kind)&&d.jointBrokerage&&!s.jointNameAnswered&&!cleanJointBrokerageName(d.jointBrokerageName))return "jointName";
 if(!s.notesAnswered)return "notes";
 return null;
}
export function conversationQuestion(d:AgendaDraft,s:AgendaConversation):string{
 const f=nextConversationField(d,s);
 switch(f){
  case "date":return !d.time&&!s.pending.some(p=>p.field==="time")?"날짜와 시간을 말씀해 주세요.":"날짜를 말씀해 주세요.";
  case "time":return "시간을 오전 또는 오후로 말씀해 주세요.";
  case "endTime":return "종료시간은 시작시간 이후로 말씀해 주세요.";
  case "customer":return "방문할 고객명을 말씀해 주세요.";
  case "subject":return "고객명 또는 물건지 주소를 말씀해 주세요.";
  case "address":return "임장할 주소를 말씀해 주세요.";
  case "title":return d.kind==="other"?"업무명, 업무내용, 날짜와 시간을 한 번에 말씀하시거나 순서대로 입력해 주세요.":"업무명을 말씀해 주세요.";
  case "joint":return "공동중개인가요? 예 또는 아니오로 말씀해 주세요.";
  case "jointName":return "부동산 상호를 말씀해 주세요. 없으면 건너뛰어도 됩니다.";
  case "notes":return d.kind==="other"?"업무내용을 말씀해 주세요. 없으면 건너뛰어도 됩니다.":"일정 내용을 말씀해 주세요. 없으면 건너뛰어도 됩니다.";
  default:return "";
 }
}
export function agendaQuestionExample(question:string):string {
 if(question.includes("등록하시겠습니까"))return "";
 if(question.includes("한 번에 말씀하시거나"))return "은행 방문, 대출 서류 제출, 내일 오후 두 시";
 if(question.includes("업무내용"))return "대출 서류 제출, 건너뛰기";
 if(question.includes("날짜와 시간"))return "이번 주 토요일 오후 두 시";
 if(question.includes("날짜"))return "돌아오는 토요일, 다음 달 3일";
 if(question.includes("시간"))return "오전 열 시, 오후 세 시 반";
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
export function collectAgendaAnswer(d:AgendaDraft,s:AgendaConversation,raw:string):{draft:AgendaDraft;session:AgendaConversation}{
 const text=raw.trim(),field=nextConversationField(d,s);
 if(!text)return {draft:d,session:s};
 if(d.kind==="other")return collectOtherAgenda(d,s,text);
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
 if(field==="endTime"){const time=parseAgendaText(text).time;if(skip.test(text)||time&&time>d.time)return {draft:{...d,endTime:time??""},session:s};return {draft:d,session:s};}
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
const LABEL:Record<ConversationField,string>={title:"업무명",date:"날짜",time:"시간",endTime:"종료시간",customer:"고객명",subject:"고객명 또는 주소",address:"주소",joint:"공동중개",jointName:"부동산 상호",notes:"내용",extra:"추가 내용"};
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
 const next:AgendaDraft={...d,date:d.date||ai.date||"",time:d.time||ai.time||"",endTime:d.endTime||ai.endTime||"",guestName:d.customerId?"":d.guestName||(agendaHasCustomer(d.kind)?ai.guestName:"")||"",location:d.location||(d.kind!=="other"?ai.location:"")||"",jointBrokerage:agendaHasJointBrokerage(d.kind)?s.jointAnswered?d.jointBrokerage:ai.jointBrokerage??d.jointBrokerage:undefined,notes:[d.notes,ai.notes].filter(Boolean).join("\n")};
 if(next.endTime&&next.time&&next.endTime<=next.time&&!d.endTime)next.endTime="";
 if(!next.jointBrokerage)next.jointBrokerageName=undefined;
 const changed=next.date!==d.date||next.time!==d.time||next.endTime!==d.endTime||next.guestName!==d.guestName||next.location!==d.location||next.jointBrokerage!==d.jointBrokerage||next.notes!==d.notes;
 const missing=requiredConversationFields(next);
 const unresolved=s.pending.filter(p=>missing.includes(p.field as AgendaMissingField));
 const draft=!changed?agendaPendingNotes(next,s):unresolved.length?agendaPendingNotes(next,{...s,pending:unresolved}):next;
 return {draft,session:{...s,pending:[],jointAnswered:s.jointAnswered||ai.jointBrokerage!==undefined}};
}
