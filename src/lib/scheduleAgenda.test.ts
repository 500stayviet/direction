import assert from "node:assert/strict";
import {test} from "node:test";
import {agendaDateBlock,agendaMonthGroups,agendaMonthLabel,agendaDayGroups,agendaDayLabel,agendaWeekDates,agendaConflicts,agendaIssue,agendaLabel,agendaSections,emptyAgenda,groupAgenda,parseAgendaText,scheduleDate,shouldShowDailyAgenda,validDate,sanitizeAgendaPatch} from "./scheduleAgenda";
import {estimatedScheduleAiMicros,redactScheduleAiText,reserveScheduleAiMicros} from "./scheduleAiPolicy";
import {baseKoreanHolidays,parseKoreanHolidayItems} from "./koreanHolidays";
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

test("빈 일정도 KST 오늘부터 7일 날짜·요일을 표시하고 일정을 날짜별로 모은다",()=>{
 const dates=agendaWeekDates("2026-12-29");
 assert.deepEqual(dates,["2026-12-29","2026-12-30","2026-12-31","2027-01-01","2027-01-02","2027-01-03","2027-01-04"]);
 const groups=agendaDayGroups([s("a","2026-12-29","09:00"),s("b","2026-12-29","10:00"),s("c","2027-01-01")],dates);
 assert.deepEqual(groups.map(g=>g.items.map(x=>x.id)),[["a","b"],[],[],["c"],[],[],[]]);
 assert.equal(agendaDayLabel("2026-12-29","2026-12-29"),"12월 29일 (화)");
 assert.equal(agendaDayLabel("2027-01-01","2026-12-29"),"2027년 1월 1일 (금)");
 assert.equal(agendaDayLabel("","2026-12-29"),"날짜 미정");
 assert.equal(agendaDayGroups([],dates).length,7);
});

test("연월 묶기, 7일 이후에도 동일 월 단일 헤더와 날짜 블록",()=>{
 const dates=agendaWeekDates("2026-12-29");
 const days=agendaDayGroups([s("a","2027-01-05"),s("b","2026-12-30")],dates);
 const months=agendaMonthGroups(days);
 assert.deepEqual(months.map(m=>m.month),["2026-12","2027-01"]);
 assert.equal(months[1].days.at(-1)?.date,"2027-01-05");
 assert.equal(agendaMonthLabel(months[1].month),"2027년 1월");
 assert.deepEqual(agendaDateBlock("2026-12-25","2026-12-24","성탄절"),{number:"25",weekday:"내일",color:"#DC2626"});
 assert.equal(agendaDateBlock("2026-12-13","2026-12-13").color,"#EA580C");
 assert.equal(agendaDateBlock("2026-12-26","2026-12-24").color,"#3182F6");
});
test("공식 기본 공휴일 및 API 임시공휴일 응답을 검증",()=>{
 const year=baseKoreanHolidays("2027");
 assert.equal(year["2027-12-25"],"성탄절");
 assert.equal(year["2027-05-03"],"대체공휴일");
 assert.equal(year["2027-07-17"],"제헌절");
 assert.equal(baseKoreanHolidays("2026")["2026-12-28"],undefined);
 assert.deepEqual(parseKoreanHolidayItems([
  {locdate:20261228,dateName:"임시공휴일",isHoliday:"Y"},
  {locdate:20261225,dateName:"기독탄신일",isHoliday:"Y"},
  {locdate:20261229,dateName:"임시공휴일",isHoliday:"N"},
  {locdate:20261232,dateName:"invalid",isHoliday:"Y"},
  {locdate:20271228,dateName:"wrong year",isHoliday:"Y"},
 ],"2026"),{"2026-12-28":"임시공휴일","2026-12-25":"성탄절"});
});
