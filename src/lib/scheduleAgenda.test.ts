import assert from "node:assert/strict";
import {test} from "node:test";
import {agendaConflicts,agendaIssue,agendaLabel,agendaSections,emptyAgenda,groupAgenda,parseAgendaText,scheduleDate,shouldShowDailyAgenda,validDate,sanitizeAgendaPatch} from "./scheduleAgenda";
import {estimatedScheduleAiMicros,redactScheduleAiText,reserveScheduleAiMicros} from "./scheduleAiPolicy";
import type {Schedule} from "./types";
const now=new Date("2026-12-13T00:00:00Z");
const s=(id:string,date="2026-12-13",time="09:00",patch:Partial<Schedule>={}):Schedule=>({id,visitDate:date,visitTime:time,scheduleKind:"visit",properties:[],routeSummary:[],createdAt:now.toISOString(),updatedAt:now.toISOString(),...patch});
test("KST 7일 및 완료·지난 일정 분리",()=>{
 assert.equal(scheduleDate(new Date("2026-12-12T15:01:00Z")),"2026-12-13");
 const result=agendaSections([s("later","2026-12-20"),s("today"),s("last","2026-12-19"),s("past","2026-12-12"),s("done","2026-12-13","10:00",{visitCompleted:true})],"2026-12-13",now);
 assert.deepEqual(result.week.map(x=>x.id),["today","last"]);
 assert.deepEqual(result.later.map(x=>x.id),["later"]);
 assert.deepEqual(result.past.map(x=>x.id),["past"]);
 assert.deepEqual(result.completed.map(x=>x.id),["done"]);
});
test("동시간 합치기 및 시간대 겹침, 완료 제외",()=>{
 const rows=[s("a"),s("b","2026-12-13","09:00"),s("c","2026-12-13","09:30",{endTime:"10:30"}),s("d","2026-12-13","09:00",{visitCompleted:true})];
 assert.deepEqual(groupAgenda(rows.slice(0,3)).map(g=>g.map(x=>x.id)),[["a","b"],["c"]]);
 assert.deepEqual(agendaConflicts(rows,{date:"2026-12-13",time:"09:00",endTime:"10:00"}).map(x=>x.id),["a","b","c"]);
 assert.equal(agendaConflicts(rows,{date:"2026-12-13",time:"10:30",endTime:"11:00"}).length,0);
 assert.equal(agendaConflicts(rows,{date:"2026-12-13",time:"09:00",endTime:""},"a").length,1);
});
test("오전 9시, 계정별 닫기 및 하루 안 보기",()=>{
 assert.equal(shouldShowDailyAgenda(new Date("2026-12-12T23:59:00Z"),null,null,[s("a")]),false);
 assert.equal(shouldShowDailyAgenda(now,null,null,[s("a")]),true);
 assert.equal(shouldShowDailyAgenda(now,"2026-12-13",null,[s("a")]),false);
 assert.equal(shouldShowDailyAgenda(now,null,"2026-12-13",[s("a")]),false);
 assert.equal(shouldShowDailyAgenda(now,null,null,[]),false);
});
test("날짜·시간 파싱 및 기타일정 제목 원문",()=>{
 assert.deepEqual(parseAgendaText("내일 오후 2시 30분",now),{date:"2026-12-14",time:"14:30"});
 assert.deepEqual(parseAgendaText("모레 09:10",now),{date:"2026-12-15",time:"09:10"});
 assert.equal(parseAgendaText("오늘 2시",now).time,undefined);
 assert.equal(validDate("2026-02-30"),false);
 assert.equal(agendaIssue({...emptyAgenda("other"),date:"2026-12-13",time:"10:00"}),"일정명을 입력해 주세요.");
 assert.equal(agendaLabel(s("a",undefined,undefined,{scheduleKind:"other",title:"회의 원문"})),"회의 원문");
 assert.deepEqual(sanitizeAgendaPatch({date:"2026-02-30",time:"25:00",notes:"메모",customerId:"bad"}),{notes:"메모"});
});
test("비용 예약 및 전화번호 마스킹",()=>{
 assert.ok(reserveScheduleAiMicros("일정")>estimatedScheduleAiMicros(1,1));
 assert.equal(redactScheduleAiText("010-1234-5678"),"[연락처 제외]");
});
