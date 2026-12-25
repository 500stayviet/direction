import assert from "node:assert/strict";
import {test} from "node:test";
import {networkAppointmentId, samePublicSnapshot, verifyNetworkAppointment} from "./scheduleNetworkSave";
import {selectedNetworkProperty} from "./scheduleNetworkProperties";
import {visitCanNavigate} from "./visitScheduleProperties";
import {agendaBrokeragePatch} from "./scheduleAgenda";
import type {Schedule} from "./types";

const p=selectedNetworkProperty({publicId:"nm_a",region:"강동구 성내동",roomType:"원룸",dealType:"전세",
  deposit:10000,monthlyRent:null,agency:{name:"공개상호",phone:"02-123-4567"}});

test("두 탭의 같은 예약은 한 ID를 사용하고 사용자·고객·공개매물·종류·일시가 다르면 구분한다",async()=>{
  const id=(values:string[])=>networkAppointmentId(values[0],values[1],values[2],values[3],values[4],values[5]);
  const parts=["u","contract","c","nm_a","2027-01-04","13:00"];
  const [a,b]=await Promise.all([id(parts),id([...parts])]);
  assert.equal(a,b);
  for(let i=0;i<parts.length;i++){
    assert.notEqual(a,await id(parts.map((v,n)=>n===i?v+"2":v)));
  }
});

test("가격·상호·번호·공개 정보가 바뀌면 재선택, 수동 주소는 재확인 대상에서 제외",()=>{
  assert.ok(samePublicSnapshot(p,{...p,address:"정확한 주소"}));
  for(const change of [{deposit:9000},{monthlyRent:30},{visitPriceKnown:false},{dealType:"매매" as const},
    {visitPublicRegion:"다른 동"},{visitExternalId:"nm_other"},{roomType:"아파트" as const},
    {partnerAgency:{...p.partnerAgency,name:"변경"}},{partnerAgency:{...p.partnerAgency,phone:""}}]){
    assert.equal(samePublicSnapshot(p,{...p,...change}),false);
  }
  assert.equal(visitCanNavigate(p),false);
  assert.equal(visitCanNavigate({...p,address:"서울 강동구 성내동 123-4"}),true);
  assert.equal(agendaBrokeragePatch("contract",p).jointBrokerageName,"공개상호");
});

// 꺼진 상태는 재선택 안내로, 켜진 상태는 로그인 세대 확인(일정이 변경됐어요)에서 조회 전에 막힌다.
const BLOCKED=/다시 선택|일정이 변경됐어요/;
test("로그인 확인이 안 되면 신규 사본은 저장할 수 없고 기존 사본은 원본 공개 상태를 조회하지 않는다",async()=>{
  for(const scheduleKind of ["contract","balance"] as const){
    const s={scheduleKind,customerId:"c",properties:[p]} as Schedule;
    await assert.rejects(verifyNetworkAppointment(s,undefined,"u",0),BLOCKED);
    await verifyNetworkAppointment({...s,notes:"일정 메모"},s,"u");
    await assert.rejects(verifyNetworkAppointment({...s,properties:[{...p,id:"new"}]},s,"u",0),BLOCKED);
  }
});
