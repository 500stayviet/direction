import {test} from "node:test";
import assert from "node:assert/strict";
import {agendaCancelDecision} from "./agendaCancelConfirm";
test("취소 확인에서 명확한 긍정일 때만 취소",()=>{
 for(const text of ["네","예","응","네 취소해 주세요","응, 취소","취소해 줘","취소하기"])assert.equal(agendaCancelDecision(text),"yes",text);
 for(const text of ["아니오","아니요","계속 작성","아니, 계속 작성해줘","취소 안 해","뒤로"])assert.equal(agendaCancelDecision(text),"no",text);
 for(const text of ["취소","저장","1번","내일 오후 2시","그냥",""])assert.equal(agendaCancelDecision(text),null,text);
});
