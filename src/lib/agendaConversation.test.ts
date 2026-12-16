import {test} from "node:test";
import assert from "node:assert/strict";
import {emptyAgenda} from "./scheduleAgenda";
import {collectFixedDateAnswer,fixedDateConversationQuestion} from "./agendaConversation";
import {agendaBatchText,agendaPendingNotes,agendaQuestionExample,collectAgendaAnswer,conversationQuestion,emptyAgendaConversation,isAgendaAffirmative,mergeAgendaBatch,nextConversationField} from "./agendaConversation";

test("날짜별 대화 입력은 시간이 확정되기 전에 후속 입력을 받지 않고 날짜를 바꾸지 않는다",()=>{
 const fixed="2026-12-20";
 const visit=emptyAgenda("visit",fixed);
 assert.equal(fixedDateConversationQuestion(visit,emptyAgendaConversation(),fixed),"시간을 오전 또는 오후로 말씀해 주세요.");
 // 시간 없는 후속 답변(고객명)은 저장하지 않는다.
 const noTime=collectFixedDateAnswer(visit,emptyAgendaConversation(),"김민수 고객",fixed);
 assert.equal(noTime.draft.guestName,"");assert.equal(noTime.draft.time,"");assert.equal(noTime.draft.date,fixed);
 // 다른 날짜 발화는 시간만 반영하고 날짜는 고정일을 유지한다.
 const timed=collectFixedDateAnswer(visit,emptyAgendaConversation(),"내일 오후 두 시",fixed);
 assert.equal(timed.draft.date,fixed);assert.equal(timed.draft.time,"14:00");
 assert.equal(fixedDateConversationQuestion(timed.draft,timed.session,fixed),"방문할 고객명을 말씀해 주세요.");
 // 시간 확정 뒤 날짜 발화로도 날짜가 바뀌지 않는다.
 const later=collectFixedDateAnswer(timed.draft,timed.session,"12월 25일",fixed);
 assert.equal(later.draft.date,fixed);
 // 기타 일정도 시간 없이는 업무명을 받지 않는다.
 const other=emptyAgenda("other",fixed);
 assert.equal(collectFixedDateAnswer(other,emptyAgendaConversation(),"은행 업무",fixed).draft.title,"");
 assert.equal(collectFixedDateAnswer(other,emptyAgendaConversation(),"은행 업무 오후 3시",fixed).draft.time,"15:00");
 // 시간만 확정되고 제목이 비었으면 업무명만 묻고 예시는 은행 업무.
 const otherTimed=collectFixedDateAnswer(other,emptyAgendaConversation(),"오후 세 시",fixed);
 assert.equal(otherTimed.draft.time,"15:00");assert.equal(otherTimed.draft.title,"");
 // 종료시간은 질문·초안 어디에도 없다.
 assert.equal("endTime" in otherTimed.draft,false);
 assert.doesNotMatch(conversationQuestion({...visit,date:fixed,time:"15:00",guestName:"김민수"},emptyAgendaConversation()),/종료/);
 const otherQuestion=fixedDateConversationQuestion(otherTimed.draft,otherTimed.session,fixed);
 assert.equal(otherQuestion,"업무명을 말씀해 주세요.");assert.equal(agendaQuestionExample(otherQuestion),"은행 업무");
});

test("단순 입력은 날짜·시간·고객·공동중개 순으로 자체 처리하고 AI 0회",()=>{
 let d=emptyAgenda("balance"),s=emptyAgendaConversation();
 const answer=(text:string)=>{const r=collectAgendaAnswer(d,s,text);d=r.draft;s=r.session;};
 assert.match(conversationQuestion(d,s),/날짜와 시간/);
 answer("2026-12-18 14:00");assert.match(conversationQuestion(d,s),/고객명 또는/);
 answer("김민수 고객");assert.equal(d.guestName,"김민수");assert.equal(nextConversationField(d,s),"joint");
 answer("네");assert.equal(d.jointBrokerage,true);assert.equal(nextConversationField(d,s),"jointName");
 answer("천호공인중개사");answer("건너뛰어");assert.equal(d.jointBrokerageName,"천호공인중개사");assert.equal(nextConversationField(d,s),null);assert.equal(s.pending.length,0);
});
test("복합 날짜·주소·고객은 자체 처리하고 AI 대기 없이 메모까지 확인",()=>{
 let d=emptyAgenda("balance"),s=emptyAgendaConversation();
 const answer=(text:string)=>{const r=collectAgendaAnswer(d,s,text);d=r.draft;s=r.session;};
 answer("다음주 화요일");assert.equal(nextConversationField(d,s),"time");assert.equal(s.pending.length,0);
 answer("오후 두 시");assert.equal(d.time,"14:00");assert.equal(nextConversationField(d,s),"subject");
 answer("성내동 현대아파트 김민수");assert.equal(nextConversationField(d,s),"joint");
 assert.equal(d.guestName,"김민수");assert.equal(d.location,"성내동 현대아파트");
 answer("아니오");answer("서류 준비");assert.equal(nextConversationField(d,s),null);
 assert.equal(d.notes,"서류 준비");assert.equal(s.pending.length,0);
});
test("모호한 시간 재질문, 기타 내용은 그대로 또는 건너뛰기",()=>{
 const r=collectAgendaAnswer({...emptyAgenda("visit"),date:"2026-12-18"},emptyAgendaConversation(),"2시");
 assert.equal(nextConversationField(r.draft,r.session),"time");assert.equal(r.session.pending.length,0);
 let d=emptyAgenda("other"),s=emptyAgendaConversation();
 for(const text of ["은행 업무","2026-12-18 14:00","대출 서류 제출"]){const r=collectAgendaAnswer(d,s,text);d=r.draft;s=r.session;}
 assert.equal(d.title,"은행 업무");assert.equal(d.notes,"대출 서류 제출");assert.equal(nextConversationField(d,s),null);assert.equal(s.pending.length,0);
 const skipped=collectAgendaAnswer({...d,notes:""},{...s,notesAnswered:false},"건너뛰어");assert.equal(skipped.draft.notes,"");assert.equal(skipped.session.notesAnswered,true);
});
test("200자를 넘으면 호출 대신 원문 보존, AI 빈 응답은 필수값 재질문",()=>{
 const s={...emptyAgendaConversation(),pending:[{field:"date" as const,text:"가".repeat(201)}]};
 assert.equal(agendaBatchText(s),null);assert.equal(agendaPendingNotes(emptyAgenda("visit"),s).notes.length,201);
 const short={...s,pending:[{field:"date" as const,text:"다음주 화요일"}]};
 const r=mergeAgendaBatch(emptyAgenda("visit"),short,{});
 assert.equal(r.draft.notes,"다음주 화요일");assert.equal(nextConversationField(r.draft,r.session),"date");
});

test("자연스러운 음성 저장 확인은 자체 처리",()=>{
 for(const text of ["응, 저장해 줘.","네 저장해 주세요","맞아요","저장"])assert.equal(isAgendaAffirmative(text),true);
 for(const text of ["저장 안 해","아니오","수정"])assert.equal(isAgendaAffirmative(text),false);
});

test("공동중개 상호는 계약서·잔금에만 선택 질문이며 건너뛰기와 복합 답변은 로컬 처리",()=>{
 for(const kind of ["contract","balance"] as const){
  const base={...emptyAgenda(kind),date:"2026-12-18",time:"14:00",guestName:"김민수"};
  const yes=collectAgendaAnswer(base,emptyAgendaConversation(),"네");
  assert.equal(nextConversationField(yes.draft,yes.session),"jointName");
  const skip=collectAgendaAnswer(yes.draft,yes.session,"건너뛰어");
  assert.equal(skip.draft.jointBrokerageName,undefined);assert.equal(nextConversationField(skip.draft,skip.session),"notes");
  assert.equal(skip.session.pending.length,0);
  assert.equal(collectAgendaAnswer(yes.draft,yes.session,"상호는 몰라요").session.jointNameAnswered,true);
  const together=collectAgendaAnswer(base,emptyAgendaConversation(),"네, 천호공인중개사");
  assert.equal(together.draft.jointBrokerageName,"천호공인중개사");
  assert.equal(nextConversationField(together.draft,together.session),"notes");assert.equal(together.session.pending.length,0);
  const updated=collectAgendaAnswer(together.draft,{...together.session,notesAnswered:true},"상호 성내부동산");
  assert.equal(updated.draft.jointBrokerageName,"성내부동산");
  const local=mergeAgendaBatch(updated.draft,updated.session,{jointBrokerage:false,location:"성내동"});
  assert.equal(local.draft.jointBrokerageName,"성내부동산");
  const no=collectAgendaAnswer(base,emptyAgendaConversation(),"아니오");assert.equal(nextConversationField(no.draft,no.session),"notes");assert.equal(no.draft.jointBrokerageName,undefined);
 }
 const visit={...emptyAgenda("visit"),date:"2026-12-18",time:"14:00",guestName:"김민수"};
 assert.equal(nextConversationField(visit,emptyAgendaConversation()),"notes");
});

test("기타일정 한 번 입력: 제목·내용·일시를 모두 채우고 재질문 없음",()=>{
 const d=emptyAgenda("other"),s=emptyAgendaConversation();
 assert.match(conversationQuestion(d,s),/한 번에 말씀하시거나 순서대로/);
 assert.equal(agendaQuestionExample(conversationQuestion(d,s)),"은행 방문, 대출 서류 제출, 내일 오후 두 시");
 for(const text of ["은행 방문, 대출 서류 제출, 내일 오후 두 시","내일 오후 두 시에 은행 방문해서 대출 서류 제출","은행 방문 대출 서류 제출 내일 오후 두 시","업무명: 은행 방문 업무내용: 대출 서류 제출 내일 오후 두 시"]){
  const r=collectAgendaAnswer(d,s,text);
  assert.equal(r.draft.title,"은행 방문",text);assert.equal(r.draft.notes,"대출 서류 제출",text);
  assert.equal(r.draft.time,"14:00");assert.ok(r.draft.date);assert.equal(nextConversationField(r.draft,r.session),null);
 }
});
test("기타일정 순차·역순·모호한 시간은 미확정 항목만 질문",()=>{
 let d=emptyAgenda("other"),s=emptyAgendaConversation();
 const answer=(text:string)=>{const r=collectAgendaAnswer(d,s,text);d=r.draft;s=r.session;};
 answer("내일 두 시에 은행 방문");assert.equal(d.title,"은행 방문");assert.ok(d.date);assert.equal(d.time,"");assert.equal(nextConversationField(d,s),"notes");
 answer("대출 서류 제출");assert.equal(nextConversationField(d,s),"time");answer("오후 두 시");assert.equal(nextConversationField(d,s),null);assert.equal(d.notes,"대출 서류 제출");
 answer("내용을 대출 서류 수령");assert.equal(d.notes,"대출 서류 수령");assert.equal(d.title,"은행 방문");
 const initial=collectAgendaAnswer(emptyAgenda("other"),emptyAgendaConversation(),"다음 달 32일");assert.equal(initial.draft.title,"");assert.equal(initial.draft.date,"");
});
test("기타일정 업무내용 생략 및 날짜 먼저 답변한 경우 유지",()=>{
 let d=emptyAgenda("other"),s=emptyAgendaConversation();
 for(const text of ["은행 방문","건너뛰기","모레","오전 열 시"]){const r=collectAgendaAnswer(d,s,text);d=r.draft;s=r.session;}
 assert.equal(d.title,"은행 방문");assert.equal(d.notes,"");assert.equal(d.time,"10:00");assert.equal(nextConversationField(d,s),null);
});
