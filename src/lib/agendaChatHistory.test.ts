import {test} from "node:test";
import assert from "node:assert/strict";
import {createAgendaChatHistory} from "./agendaChatHistory";
import {emptyAgenda} from "./scheduleAgenda";
import {emptyAgendaConversation} from "./agendaConversation";
test("되돌리기는 잘못 인식된 응답 전 초안/미정리 항목/단계를 복원하고 초기화 후에는 기존 데이터 없음",()=>{
 const h=createAgendaChatHistory();const d=emptyAgenda("visit");
 const s={draft:d,conversation:emptyAgendaConversation(),stage:"kind" as const,messages:[{role:"assistant" as const,text:"보기"}],mergeConfirmed:false,conflicts:null};
 h.push(s);h.push({...s,stage:"details",draft:{...d,date:"2026-12-15",time:"14:00"},conversation:{...s.conversation,pending:[{field:"customer",text:"미확정"}]}});
 const prev=h.pop();assert.equal(prev?.stage,"details");assert.equal(prev?.draft.time,"14:00");assert.equal(prev?.conversation.pending[0].text,"미확정");
 assert.equal(h.pop()?.stage,"kind");assert.equal(h.pop(),undefined);h.push(s);h.clear();assert.equal(h.pop(),undefined);
});
