import test from "node:test";
import assert from "node:assert/strict";
import { agendaPlace, visitNotes } from "./visitPlace";
import { agendaListSummary } from "./scheduleAgenda";
import type { Schedule } from "./types";

test("방문 장소를 메모 앞에 한 번만 붙이고 기존 메모 공백과 개행을 보존한다",()=>{
  const memo="  첫 줄\r\n둘째 줄 ";
  assert.equal(visitNotes(" 회의실 ",memo),"장소: 회의실\n"+memo);
  assert.equal(visitNotes("회의실"),"장소: 회의실");
  assert.equal(visitNotes("  ",memo),memo);
  for(const value of ["장소: 회의실","내용\n장소: 회의실\n끝","  장소:회의실  \r\n기존"]){
    assert.equal(visitNotes("회의실",value),value);
  }
  assert.equal(visitNotes("회의실","장소: 회의실 2"),"장소: 회의실\n장소: 회의실 2");
});

test("일정표에는 방문 장소만 표시하고 메모 내용과 다른 종류의 장소는 구분한다",()=>{
  const visit={scheduleKind:"visit",location:"회의실",notes:"추가 요청",properties:[]} as unknown as Schedule;
  const edited={...visit,location:undefined,notes:visitNotes(visit.location,visit.notes)};
  assert.equal(agendaPlace(visit),"회의실");
  assert.equal(agendaPlace(edited),"회의실");
  assert.equal(agendaPlace({notes:"상담\n장소: 회의실\n메모"}),"회의실");
  assert.equal(agendaPlace({notes:"상담 요청"}),"");
  assert.equal(agendaListSummary(edited).address,"회의실");
  assert.deepEqual(agendaListSummary(edited),agendaListSummary(visit));
  for(const kind of ["other","contract","balance","moveIn","outing"] as const){
    assert.equal(agendaPlace({...edited,scheduleKind:kind}),"");
    assert.equal(agendaPlace({...edited,scheduleKind:kind,location:"사무실"}),"사무실");
  }
});
