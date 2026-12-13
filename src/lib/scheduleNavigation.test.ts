import assert from "node:assert/strict";
import {test} from "node:test";
import {nextScheduleHistory,readScheduleHistory,scheduleHistoryState,shouldDismissScheduleSheet} from "./scheduleNavigation";
import {registerScheduleBackDismiss,dismissScheduleModalForBack} from "./registrationHistory";
test("일정 단계 history는 Next 메타정보를 보존하며 현재 세션만 인식한다",()=>{
 const initial={__NA:true,tree:{route:"schedule"}};
 const kind=nextScheduleHistory("session",0,"kind");
 const direct=nextScheduleHistory("session",kind.depth,"direct");
 const chat=nextScheduleHistory("session",0,"chat");
 assert.deepEqual(kind,{token:"session",depth:1,mode:"kind"});
 assert.equal(direct.depth,2);
 assert.equal(chat.depth,1);
 const state=scheduleHistoryState(initial,direct);
 assert.deepEqual(state.tree,initial.tree);
 assert.equal(state.__NA,true);
 assert.deepEqual(readScheduleHistory(state,"session"),direct);
 assert.equal(readScheduleHistory(state,"other"),null);
 assert.equal(readScheduleHistory(initial,"session"),null);
 assert.deepEqual(readScheduleHistory(scheduleHistoryState(initial,kind),"session"),kind);
});
test("내부 모달은 최상단부터 닫고 정리 후에는 다음 단계로 넘어간다",()=>{
 const closed:string[]=[];
 const un1=registerScheduleBackDismiss(()=>closed.push("calendar"));
 const un2=registerScheduleBackDismiss(()=>closed.push("time"));
 assert.equal(dismissScheduleModalForBack(),true);
 assert.deepEqual(closed,["time"]);
 un2();
 assert.equal(dismissScheduleModalForBack(),true);
 assert.deepEqual(closed,["time","calendar"]);
 un1();
 assert.equal(dismissScheduleModalForBack(),false);
});
test("드래그 닫기는 아래 방향 64px 이상, 횡방향·짧은 밀기는 제외",()=>{
 assert.equal(shouldDismissScheduleSheet(100,10),true);
 assert.equal(shouldDismissScheduleSheet(64,0),true);
 assert.equal(shouldDismissScheduleSheet(63,0),false);
 assert.equal(shouldDismissScheduleSheet(-80,0),false);
 assert.equal(shouldDismissScheduleSheet(90,120),false);
});
