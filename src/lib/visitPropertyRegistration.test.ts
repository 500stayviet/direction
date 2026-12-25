import type { ListedProperty, PropertyWithUnit } from "./types";
import { parseUnitFromFree } from "./propertyRoomNo";
import { propertyMissingFields } from "./registrationReview";
import test from "node:test";
import assert from "node:assert/strict";
import { newVisitSlot, moveVisitSlot } from "./visitScheduleProperties";
import {
  visitRegistrationCandidates, visitRegistrationPreview,
  isDirectVisitProperty, ownsVisitDraft, visitRegistrationIds, VISIT_REGISTRATION_ENABLED,
  visitListingCheck, visitListingDraft, visitListingId
} from "./visitPropertyRegistration";

test("방문 등록 대상은 로그인한 작성자 본인의 방문 일정만", () => {
  assert.equal(VISIT_REGISTRATION_ENABLED, true);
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

const address = "서울 강동구 천호동 301-7";
function visit(changes: Partial<ListedProperty> = {}): PropertyWithUnit {
  return { ...newVisitSlot(), address, hasPartnerAgency: false, ...changes };
}
function listing(changes: Partial<ListedProperty> = {}): ListedProperty {
  return { ...visit(), visitScheduleOnly: false, createdAt: "", updatedAt: "", ...changes };
}

test("주소만 입력해도 일정은 유지하고 정식 등록에 부족한 값만 안내한다", () => {
  const original = visit();
  const preview = visitRegistrationPreview(original)!;
  assert.deepEqual(preview.missing, propertyMissingFields(preview.draft, { requireUnit: true }));
  for (const field of ["contacts", "roomType", "dealType", "deposit"]) assert.ok(preview.missing.includes(field));
  assert.equal(preview.missing.includes("address"), false);
  assert.equal(original.visitPriceKnown, false);
  assert.equal(visitRegistrationPreview({ ...original, listedFromId: "old" }), null);
});

test("방문 번호 역할을 유지하고 비밀번호·시간·공유·원본 ID를 옮기지 않는다", () => {
  const source = visit({
    visitContactPhone:"01011112222", tenantPhone:"01033334444", landlordPhone:"01055556666",
    partnerAgency:{name:"숨김",phone:"123",dong:"숨김"}, floorPassword:"secret", roomPassword:"secret",
    workspaceShared:true, networkShared:true, partnerAgencyShared:true, arriveTime:"12:40",
    notes:"  매물 메모  ", createdBy:"old", options:["냉장고"], roomType:"원룸"
  });
  const before = JSON.stringify(source);
  const { draft } = visitRegistrationPreview(source)!;
  assert.notEqual(draft.id, source.id);
  assert.equal(draft.tenantPhone, source.visitContactPhone);
  assert.equal(draft.landlordPhone, source.landlordPhone);
  assert.equal(draft.notes, "매물 메모");
  assert.equal(draft.partnerAgency.name, "");
  assert.deepEqual([draft.floorPassword, draft.roomPassword, draft.arriveTime], ["", "", ""]);
  assert.deepEqual([draft.workspaceShared,draft.networkShared,draft.partnerAgencyShared],[false,false,false]);
  assert.ok(!Object.keys(draft).some(key => key.startsWith("visit") || key === "createdBy"));
  draft.options.push("에어컨");
  assert.equal(JSON.stringify(source), before);
  const changed = visitRegistrationPreview({...source,visitContactPhone:"",visitLandlordPhone:"01077778888"})!;
  assert.equal(changed.draft.tenantPhone,"");
  assert.equal(changed.draft.landlordPhone,"01077778888");
});

test("공동중개는 상호·중개사 번호·동만 사용하고 본인 쪽 숨은 번호를 무시한다", () => {
  const source = visit({hasPartnerAgency:true,visitLandlordPhone:"01012345678",tenantPhone:"01023456789"});
  const { missing, draft } = visitRegistrationPreview(source)!;
  assert.deepEqual([draft.tenantPhone, draft.landlordPhone], ["", ""]);
  for (const key of ["partnerName","partnerPhone"]) assert.ok(missing.includes(key));
  // 소속 지역(동)은 선택 입력이다(사용자 확정 2026-12-25)
  assert.ok(!missing.includes("partnerDong"));
  const partnerAgency={name:"중개",phone:"0212345678",dong:"천호동"};
  const filled = visitRegistrationPreview({...source,partnerAgency})!;
  assert.deepEqual(filled.draft.partnerAgency,partnerAgency);
  assert.ok(!filled.missing.some(k=>k.startsWith("partner")||k==="contacts"));
});

test("미입력 0, 무보증 월세, 매매가와 월세액을 구분한다", () => {
  const source = visit({dealType:"월세",roomType:"원룸",monthlyRent:70});
  for (const visitPriceKnown of [undefined,false,true]) {
    const result = visitRegistrationPreview({...source,visitPriceKnown})!;
    assert.equal(result.noDeposit,visitPriceKnown===true);
    assert.equal(result.missing.includes("deposit"),!visitPriceKnown);
  }
  const noRent = visitRegistrationPreview({...source,visitPriceKnown:true,monthlyRent:0})!;
  assert.ok(noRent.missing.includes("monthlyRent"));
  const sale = visitRegistrationPreview({...source,dealType:"매매",visitPriceKnown:true})!;
  assert.ok(sale.missing.includes("deposit"));
  assert.equal(sale.draft.monthlyRent,undefined);
  assert.equal(visitRegistrationPreview({...source,deposit:700,visitPriceKnown:false})!.draft.deposit,0);
});

test("301-7 지번과 301호, 구조 주소·구 통합 주소 모두 비교하고 다른 동·호·지하는 제외한다", () => {
  const { draft, unitError } = visitRegistrationPreview(visit({roomNo:"101동 301호"}))!;
  assert.equal(unitError,null);
  assert.equal(draft.unitAddress?.ho,"301");
  const shorthand=visitRegistrationPreview(visit({roomNo:"101-301"}))!;
  assert.deepEqual(shorthand.draft.unitAddress,draft.unitAddress);
  const listed = [
    listing({roomNo:"101동 301호",unitAddress:parseUnitFromFree("","101동 301호"),ownerUserId:"me"}),
    listing({address:address+" 101동 301호",ownerUserId:"team",dealType:"전세"}),
    listing({roomNo:"102동 301호"}),listing({roomNo:"101동 302호"}),
    listing({roomNo:"101동 지하 301호"}),listing({address:address+" 101동 지하 301호"}),listing(),
  ];
  const before=JSON.stringify(listed);
  assert.deepEqual(visitRegistrationCandidates(draft,listed),listed.slice(0,2));
  assert.equal(JSON.stringify(listed),before);
  const unknown=visitRegistrationPreview(visit({roomNo:"301호"}))!;
  assert.match(unknown.unitError!,/동/);
  assert.equal(visitRegistrationCandidates(unknown.draft,[listing({roomNo:"301호"})]).length,1);
  assert.equal(visitRegistrationCandidates(visitRegistrationPreview(visit())!.draft,listed).length,0);
});

test("같은 소유자·일정·직접 입력 행만 동일한 비공개 등록 ID를 재사용한다", async () => {
  const id = await visitListingId("owner","schedule","slot");
  assert.equal(await visitListingId("owner","schedule","slot"),id);
  for (const other of [await visitListingId("other","schedule","slot"), await visitListingId("owner","other","slot"), await visitListingId("owner","schedule","other")]) assert.notEqual(other,id);
  assert.ok(!id.includes("schedule"));
  await assert.rejects(visitListingId("owner","","slot"));
});

test("저장된 매물은 편집 후에도 완료로 판단하고 다른 소유자나 목록 실패는 차단한다", () => {
  const draft = visitRegistrationPreview(visit({roomType:"토지",dealType:"매매"}))!.draft;
  const existing = listing({id:"id",ownerUserId:"me",address:"변경됨"});
  assert.equal(visitListingCheck([existing],"me","id",draft).saved, existing);
  assert.throws(() => visitListingCheck([existing],"someone","id",draft));
  assert.throws(() => visitListingCheck(null,"me","id",draft));
});

test("동일 주소 매매는 기존 후보를 보여 주고 전세만 있으면 별도 매매 등록을 허용한다", () => {
  const draft = { ...visitRegistrationPreview(visit({roomType:"토지",dealType:"매매"}))!.draft, id:"new-draft" };
  const sale = listing({id:"existing-sale", ownerUserId:"me", roomType:"토지", dealType:"매매"});
  const lease = listing({id:"existing-lease", ownerUserId:"team", roomType:"토지", dealType:"전세"});
  const other = listing({id:"different-address", address:"서울 강동구 천호동 301-8", roomType:"토지", dealType:"전세"});
  const check = (rows: ListedProperty[]) => visitListingCheck(rows, "me", "new-listing", draft);
  assert.deepEqual(check([sale,other]), { saved:undefined, matches:[sale], canSeparate:false });
  assert.deepEqual(check([other,lease]), { saved:undefined, matches:[lease], canSeparate:true });
  assert.deepEqual(check([lease,sale]), { saved:undefined, matches:[lease,sale], canSeparate:false });
  assert.deepEqual(check([other]), { saved:undefined, matches:[], canSeparate:false });
});

test("새 임시 ID가 기존 매물 ID와 우연히 같아도 후보를 제외하지 않는다", () => {
  for (const source of [visit({roomType:"토지"}), visit({roomType:"아파트",roomNo:"101동 301호"})]) {
    const { draft } = visitRegistrationPreview(source)!;
    const prior = listing({...draft, ownerUserId:"me", dealType:"매매"});
    assert.equal(prior.id,draft.id);
    assert.deepEqual(visitListingCheck([prior],"me","new-listing",{...draft,dealType:"매매"}),
      {saved:undefined,matches:[prior],canSeparate:false});
  }
});

test("등록 사본은 일정 정보와 분리하고 공유와 숨은 연락처를 비운다", () => {
  const original=visit({visitContactPhone:"01012345678",visitLandlordPhone:"01022223333",workspaceShared:true});
  const before=JSON.stringify(original);
  const draft=visitRegistrationPreview(original)!.draft;
  const saved=visitListingDraft({...draft,workspaceShared:true,partnerAgencyShared:true},"p","now");
  assert.equal(saved.tenantPhone,original.visitContactPhone);
  assert.equal(saved.landlordPhone,original.visitLandlordPhone);
  assert.deepEqual([saved.workspaceShared,saved.networkShared,saved.partnerAgencyShared],[false,false,false]);
  assert.equal(saved.visitScheduleOnly,undefined);
  assert.equal(saved.visitContactPhone,undefined);
  const joint=visitListingDraft({...draft,hasPartnerAgency:true,partnerAgency:{name:"공동",phone:"021234567",dong:"천호동"}},"j","now");
  assert.deepEqual([joint.tenantPhone,joint.landlordPhone,joint.partnerAgency.name],["","","공동"]);
  assert.equal(JSON.stringify(original),before);
});

test("토지·건물은 구조 동·호 없이 기존 주소 규칙으로 비교한다", () => {
  for(const roomType of ["토지","건물"] as const){
    const {draft,unitError}=visitRegistrationPreview(visit({roomType,unitAddress:parseUnitFromFree("","101동 101호")}))!;
    assert.equal(draft.unitAddress,undefined);
    assert.equal(unitError,null);
    assert.equal(visitRegistrationCandidates(draft,[listing({roomType})]).length,1);
  }
});
