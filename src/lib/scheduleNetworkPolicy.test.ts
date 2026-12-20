import { test } from "node:test";
import assert from "node:assert/strict";
import { assertScheduleEditBase, assertScheduleWrite, blockScheduleShare, privateNetworkSchedule, scheduleRowShared } from "./scheduleNetworkPolicy";
import type { Schedule } from "./types";

test("일정 공유 열이 있으면 오래된 사본보다 우선하고 열이 없는 구버전만 사본을 참조한다", () => {
  assert.equal(scheduleRowShared(false,true),false);
  assert.equal(scheduleRowShared(true,false),true);
  assert.equal(scheduleRowShared(undefined,true),true);
  assert.equal(scheduleRowShared(undefined,false),false);
});

test("편집 시작 이후 팀원이 수정하거나 공유를 바꾼 일정을 덮어쓰지 않는다", () => {
  const base = { id:"s", ownerUserId:"me", updatedAt:"before", workspaceShared:false } as Schedule;
  assert.doesNotThrow(()=>assertScheduleEditBase(base,{...base}));
  for (const patch of [{id:"other"}, {ownerUserId:"peer"}, {updatedAt:"after"}, {workspaceShared:true}]) {
    assert.throws(()=>assertScheduleEditBase(base,{...base,...patch}),/변경/);
  }
  assert.throws(()=>assertScheduleEditBase(base,undefined),/변경/);
});

for (const scheduleKind of ["contract","balance"] as const) {
  test(scheduleKind + " 공개 사본·연락처는 팀 공유와 오래된 탭의 덮어쓰기를 막고 기존 공유 해제는 허용", () => {
    const copy = {scheduleKind, properties:[{visitExternalId:"nm_a"}]} as Schedule;
    const regular = {...copy,properties:[],jointBrokerage:true};
    const shared = {...copy,workspaceShared:true};
    assert.ok(blockScheduleShare(copy));
    assert.ok(blockScheduleShare({...regular,networkBrokerageSource:true}));
    assert.equal(blockScheduleShare(shared),false);
    assert.throws(()=>assertScheduleWrite(shared,copy),/팀에 공유/);
    assert.throws(()=>assertScheduleWrite({...regular,workspaceShared:true},copy),/팀에 공유/);
    assert.throws(()=>assertScheduleWrite(copy,{...regular,workspaceShared:true},true),/먼저 해제/);
    assert.throws(()=>assertScheduleWrite(regular,copy),/변경/);
    assert.doesNotThrow(()=>assertScheduleWrite(copy,shared));
    assert.doesNotThrow(()=>assertScheduleWrite(regular,copy,true));
    assert.doesNotThrow(()=>assertScheduleWrite({...regular,workspaceShared:true},regular));
    assert.equal(privateNetworkSchedule({...copy,scheduleKind:"visit"}),false);
  });
}
