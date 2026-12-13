import {test} from "node:test";
import assert from "node:assert/strict";
import {emptyAgenda} from "./scheduleAgenda";
import {agendaBatchText,agendaPendingNotes,collectAgendaAnswer,conversationQuestion,emptyAgendaConversation,isAgendaAffirmative,mergeAgendaBatch,nextConversationField} from "./agendaConversation";

test("단순 입력은 날짜·시간·고객·공동중개 순으로 자체 처리하고 AI 0회",()=>{
 let d=emptyAgenda("balance"),s=emptyAgendaConversation();
 const answer=(text:string)=>{const r=collectAgendaAnswer(d,s,text);d=r.draft;s=r.session;};
 assert.match(conversationQuestion(d,s),/날짜와 시간/);
 answer("2026-12-18 14:00");assert.match(conversationQuestion(d,s),/고객명 또는/);
 answer("김민수 고객");assert.equal(d.guestName,"김민수");assert.equal(nextConversationField(d,s),"joint");
 answer("네");assert.equal(d.jointBrokerage,true);assert.equal(nextConversationField(d,s),"jointName");
 answer("천호공인중개사");assert.equal(d.jointBrokerageName,"천호공인중개사");assert.equal(nextConversationField(d,s),null);assert.equal(s.pending.length,0);
});
test("복합 날짜·고객주소는 질문 중 요청하지 않고 마지막에 1개 묶음",()=>{
 let d=emptyAgenda("balance"),s=emptyAgendaConversation();
 const answer=(text:string)=>{const r=collectAgendaAnswer(d,s,text);d=r.draft;s=r.session;};
 answer("다음주 화요일");assert.equal(nextConversationField(d,s),"time");assert.equal(s.pending.length,1);
 answer("오후 2시");assert.equal(d.time,"14:00");assert.equal(nextConversationField(d,s),"subject");
 answer("성내동 현대아파트 김민수");assert.equal(nextConversationField(d,s),"joint");
 assert.equal(s.pending.length,2);
 answer("아니오");assert.equal(nextConversationField(d,s),null);
 const batch=agendaBatchText(s);assert.match(batch??"",/다음주 화요일/);assert.match(batch??"",/성내동 현대아파트 김민수/);
 const merged=mergeAgendaBatch(d,s,{date:"2026-12-15",time:"15:00",guestName:"김민수",location:"성내동 현대아파트",jointBrokerage:true});
 assert.equal(merged.draft.date,"2026-12-15");assert.equal(merged.draft.time,"14:00");assert.equal(merged.draft.jointBrokerage,false);
 assert.equal(merged.draft.guestName,"김민수");assert.equal(merged.draft.location,"성내동 현대아파트");assert.equal(merged.session.pending.length,0);
});
test("모호한 시간 재질문, 기타 내용은 그대로 또는 건너뛰기",()=>{
 const r=collectAgendaAnswer({...emptyAgenda("visit"),date:"2026-12-18"},emptyAgendaConversation(),"2시");
 assert.equal(nextConversationField(r.draft,r.session),"time");assert.equal(r.session.pending.length,0);
 let d=emptyAgenda("other"),s=emptyAgendaConversation();
 for(const text of ["은행 업무","2026-12-18 14:00","대출 서류 제출"]){const r=collectAgendaAnswer(d,s,text);d=r.draft;s=r.session;}
 assert.equal(d.title,"은행 업무");assert.equal(d.notes,"대출 서류 제출");assert.equal(nextConversationField(d,s),null);assert.equal(s.pending.length,0);
 const skipped=collectAgendaAnswer({...d,notes:""},{...s,notesAnswered:false},"건너뛰어");assert.equal(skipped.draft.notes,"");assert.equal(skipped.session.notesAnswered,true);
});
test("500자를 넘으면 호출 대신 원문 보존, AI 빈 응답은 필수값 재질문",()=>{
 const s={...emptyAgendaConversation(),pending:[{field:"date" as const,text:"가".repeat(501)}]};
 assert.equal(agendaBatchText(s),null);assert.equal(agendaPendingNotes(emptyAgenda("visit"),s).notes.length,501);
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
  assert.equal(skip.draft.jointBrokerageName,undefined);assert.equal(nextConversationField(skip.draft,skip.session),null);
  assert.equal(skip.session.pending.length,0);
  assert.equal(collectAgendaAnswer(yes.draft,yes.session,"상호는 몰라요").session.jointNameAnswered,true);
  const together=collectAgendaAnswer(base,emptyAgendaConversation(),"네, 천호공인중개사");
  assert.equal(together.draft.jointBrokerageName,"천호공인중개사");
  assert.equal(nextConversationField(together.draft,together.session),null);assert.equal(together.session.pending.length,0);
  const updated=collectAgendaAnswer(together.draft,together.session,"상호 성내부동산");
  assert.equal(updated.draft.jointBrokerageName,"성내부동산");
  const local=mergeAgendaBatch(updated.draft,updated.session,{jointBrokerage:false,location:"성내동"});
  assert.equal(local.draft.jointBrokerageName,"성내부동산");
  const no=collectAgendaAnswer(base,emptyAgendaConversation(),"아니오");assert.equal(nextConversationField(no.draft,no.session),null);assert.equal(no.draft.jointBrokerageName,undefined);
 }
 const visit={...emptyAgenda("visit"),date:"2026-12-18",time:"14:00",guestName:"김민수"};
 assert.equal(nextConversationField(visit,emptyAgendaConversation()),null);
});
