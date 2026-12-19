import test from "node:test";
import assert from "node:assert/strict";
import { newVisitSlot, moveVisitSlot } from "./visitScheduleProperties";
import {
  isDirectVisitProperty, ownsVisitDraft, visitRegistrationIds, VISIT_REGISTRATION_ENABLED
} from "./visitPropertyRegistration";

test("방문 등록 대상은 로그인한 작성자 본인의 방문 일정만", () => {
  assert.equal(VISIT_REGISTRATION_ENABLED, false);
  assert.equal(ownsVisitDraft(null), false);
  assert.equal(ownsVisitDraft("me"), true);
  assert.equal(ownsVisitDraft("me", {}), false);
  assert.equal(ownsVisitDraft("me", {createdBy:"me"}), true);
  assert.equal(ownsVisitDraft("me", {ownerUserId:"team",createdBy:"me"}), false);
  assert.equal(ownsVisitDraft("me", {ownerUserId:"me",scheduleKind:"contract"}), false);
});

test("일정 전용 직접 입력 두 종류만 허용하고 불러온 매물은 제외", () => {
  const slot = newVisitSlot();
  for (const hasPartnerAgency of [false, true]) {
    assert.ok(isDirectVisitProperty({...slot, hasPartnerAgency}));
  }
  for (const patch of [{listedFromId:"mine"}, {listedFromId:"team"}, {visitExternalId:"public"},
    {visitScheduleOnly:undefined}, {id:""}]) {
    const blocked = {...slot,...patch};
    assert.equal(isDirectVisitProperty(blocked),false);
    assert.deepEqual(visitRegistrationIds([blocked.id],[blocked],{id:blocked.id,checked:true}),[]);
  }
});

test("기본 해제, 편집과 순서 변경은 ID 유지, 삭제·취소한 선택이 다른 매물로 옮겨지지 않음", () => {
  const a = newVisitSlot(), b = newVisitSlot();
  const items = [a,b], before = JSON.stringify(items);
  const initial = visitRegistrationIds([],items);
  assert.deepEqual(initial,[]);
  const selected = visitRegistrationIds(initial,items,{id:b.id,checked:true});
  assert.deepEqual(initial,[]);
  assert.deepEqual(selected,[b.id]);
  const reordered = moveVisitSlot(items,1,0);
  assert.deepEqual(visitRegistrationIds(selected,reordered),[b.id]);
  assert.deepEqual(visitRegistrationIds(selected,[{...b,address:"새 주소"},a]),[b.id]);
  assert.deepEqual(visitRegistrationIds(selected,items,{id:b.id,checked:false}),[]);
  assert.deepEqual(visitRegistrationIds(selected,[a,newVisitSlot()]),[]);
  assert.deepEqual(visitRegistrationIds(selected,items,{id:"removed",checked:true}),[b.id]);
  assert.equal(JSON.stringify(items),before);
});
