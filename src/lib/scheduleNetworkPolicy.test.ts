import { test } from "node:test";
import assert from "node:assert/strict";
import { assertScheduleWrite, blockScheduleShare, privateNetworkSchedule } from "./scheduleNetworkPolicy";
import type { Schedule } from "./types";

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
