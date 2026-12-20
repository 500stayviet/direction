import test from "node:test";
import assert from "node:assert/strict";
import { agendaPlace, visitMemoFields, visitNotes } from "./visitPlace";
import { agendaListSummary } from "./scheduleAgenda";
import type { Schedule } from "./types";

test("옛 방문 장소를 접두어 없이 한 번만 붙이고 기존 메모 공백과 개행을 보존한다",()=>{
  const memo="  첫 줄\r\n둘째 줄 ";
  assert.equal(visitNotes({location:" 회의실 ",notes:memo}),"회의실\n"+memo);
  assert.equal(visitNotes({location:"회의실"}),"회의실");
  assert.equal(visitNotes({location:"  ",notes:memo}),memo);
  for(const notes of ["회의실","내용\n장소: 회의실\n끝","  장소:회의실  \r\n기존"]){
    assert.equal(visitNotes({location:"회의실",notes}),notes);
  }
  assert.equal(visitNotes({location:"회의실",notes:"장소: 회의실\n내용"}),"회의실\n내용");
  assert.equal(visitNotes({location:"회의실",notes:"장소: 회의실 2"}),"회의실\n회의실 2");
});

test("첫 줄 맨 앞의 정확한 접두어만 한 번 제거하고 재저장해도 같은 값이다",()=>{
  for(const notes of [" 장소: 회의실","회의 장소: 회의실","장소:회의실","내용\n장소: 회의실","\n장소: 회의실"]){
    assert.equal(visitNotes({notes}),notes);
    assert.equal(visitMemoFields(undefined,notes).notes,notes);
  }
  const old={notes:"장소: 장소: 회의실\r\n장소: 다음 줄"};
  const text="장소: 회의실\r\n장소: 다음 줄";
  assert.equal(visitNotes(old),text);
  const saved=visitMemoFields(old,text);
  assert.equal(saved.notes,text);
  assert.equal(visitNotes(saved),text);
  assert.deepEqual(visitMemoFields(saved,text),saved);
  assert.equal(visitMemoFields(undefined,"장소: 회의실\n장소: 보존").notes,"회의실\n장소: 보존");
  assert.equal(visitNotes({notes:"장소:  회의실 "})," 회의실 ");
});

test("일정표에는 확인된 방문 장소만 표시하고 일반 메모와 다른 종류는 구분한다",()=>{
  const visit={scheduleKind:"visit",location:"회의실",notes:"추가 요청",properties:[]} as unknown as Schedule;
  const edited={...visit,...visitMemoFields(visit,visitNotes(visit))};
  assert.equal(agendaPlace(visit),"회의실");
  assert.equal(agendaPlace(edited),"회의실");
  assert.equal(agendaPlace({notes:"상담\n장소: 회의실\n메모"}),"회의실");
  assert.equal(agendaPlace({notes:"상담 요청"}),"");
  assert.equal(agendaPlace(visitMemoFields(edited,"일반 메모로 변경")),"");
  assert.equal(agendaPlace(visitMemoFields(edited,"")),"");
  assert.equal(agendaPlace(visitMemoFields(edited,"회의실\n메모 수정")),"회의실");
  assert.equal(agendaListSummary(edited).address,"회의실");
  assert.deepEqual(agendaListSummary(edited),agendaListSummary(visit));
  for(const kind of ["other","contract","balance","moveIn","outing"] as const){
    assert.equal(agendaPlace({...edited,scheduleKind:kind}),"");
    assert.equal(agendaPlace({...edited,scheduleKind:kind,location:"사무실"}),"사무실");
  }
});
