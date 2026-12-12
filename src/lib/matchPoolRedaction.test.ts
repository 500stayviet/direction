import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyMatchPoolRedaction,
  assertSitePoolPayloadClean,
  isSitePoolEntity,
  redactCustomerForSiteMatch,
  redactPropertyForSiteMatch,
} from "@/lib/matchPoolRedaction";
import { propertyListPhoneContacts } from "@/lib/propertyListContacts";
import { buildPropertyListEntries } from "@/lib/duplicateEntity";
import type { Customer, ListedProperty } from "@/lib/types";

describe("matchPoolRedaction", () => {
  it("identifies site pool entities", () => {
    assert.equal(
      isSitePoolEntity(
        { createdBy: "u2", workspaceShared: false },
        "u1"
      ),
      true
    );
    assert.equal(
      isSitePoolEntity(
        { createdBy: "u2", workspaceShared: true },
        "u1"
      ),
      false
    );
    assert.equal(
      isSitePoolEntity({ createdBy: "u1", workspaceShared: false }, "u1"),
      false
    );
  });

  it("strips customer PII for site match", () => {
    const redacted = redactCustomerForSiteMatch({
      id: "c1",
      name: "비공개",
      phone: "010-1111-2222",
      notes: "메모",
      createdByName: "개인",
      createdByShopName: "테스트부동산",
      createdByPhone: "010-9999-8888",
      dealType: "월세",
      deposit: 1000,
      budget: "",
      moveInFrom: "",
      moveInTo: "",
      moveInDate: "",
      parkingType: "무",
      petAllowed: "무",
      createdAt: "",
      updatedAt: "",
    } as Customer);
    assert.equal(redacted.name, "");
    assert.equal(redacted.phone, "");
    assert.equal(redacted.notes, "");
    assert.equal(redacted.createdByName, undefined);
    assert.equal(redacted.createdByShopName, "테스트부동산");
    assert.deepEqual(assertSitePoolPayloadClean(redacted, "customer"), []);
  });

  it("strips property PII for site match", () => {
    const redacted = redactPropertyForSiteMatch({
      id: "p1",
      address: "강동구 천호동",
      roomNo: "101",
      tenantPhone: "010-3333-4444",
      landlordPhone: "010-5555-6666",
      hasPartnerAgency: true,
      partnerAgency: { name: "협력", phone: "010-7777-8888", dong: "암사" },
      notes: "비밀메모",
      floorPassword: "1234",
      roomPassword: "5678",
      createdByName: "개인",
      createdByShopName: "매물부동산",
      dealType: "월세",
      deposit: 1000,
      petAllowed: "무",
      parkingType: "무",
      loanAvailable: "무",
      insuranceType: "무",
      elevator: false,
      moveInFrom: "",
      moveInTo: "",
      createdAt: "",
      updatedAt: "",
    } as ListedProperty);
    assert.equal(redacted.tenantPhone, undefined);
    assert.equal(redacted.hasPartnerAgency, false);
    assert.equal(redacted.partnerAgency.name, "");
    assert.deepEqual(assertSitePoolPayloadClean(redacted, "property"), []);
  });

  it("redacts only foreign non-shared items in pool", () => {
    const own = {
      id: "c-own",
      createdBy: "u1",
      workspaceShared: false,
      name: "내고객",
      phone: "010-0000-1111",
    } as Customer;
    const site = {
      id: "c-site",
      createdBy: "u2",
      workspaceShared: false,
      name: "타고객",
      phone: "010-0000-2222",
      createdByShopName: "상대부동산",
    } as Customer;
    const { customers } = applyMatchPoolRedaction({
      customers: [own, site],
      properties: [],
      viewerUserId: "u1",
    });
    assert.equal(customers[0]?.name, "내고객");
    assert.equal(customers[1]?.name, "");
  });

  it("권한 없는 사이트 매칭 요약에 신규 구조 주소 필드를 노출하지 않는다", () => {
    const site = {
      id: "p-site",
      createdBy: "u2",
      workspaceShared: false,
      address: "서울 강남구 역삼동 123-4",
      buildingName: "가나빌라",
      roomNo: "101호",
      tenantPhone: "010-1111-2222",
      unitAddress: {
        buildingNameNone: false,
        buildingName: "가나빌라",
        dongMode: "single",
        dong: "",
        floorKind: "above",
        ho: "101",
      },
    } as unknown as ListedProperty;
    const team = { ...site, id: "p-team", workspaceShared: true } as ListedProperty;
    const { properties } = applyMatchPoolRedaction({
      customers: [],
      properties: [site, team],
      viewerUserId: "u1",
    });
    const redacted = properties[0]!;
    assert.equal(redacted.unitAddress, undefined);
    assert.equal(JSON.stringify(redacted).includes("unitAddress"), false);
    assert.equal(redacted.tenantPhone, undefined);
    // 기존 허용 필드는 유지
    assert.equal(redacted.address, "서울 강남구 역삼동 123-4");
    assert.equal(redacted.buildingName, "가나빌라");
    assert.deepEqual(assertSitePoolPayloadClean(redacted, "property"), []);
    // 팀 공유 항목은 그대로
    assert.ok(properties[1]?.unitAddress);
    assert.deepEqual(assertSitePoolPayloadClean(site, "property").includes("unitAddress"), true);
  });
});


it("팀 공유 받은 원본 연락처와 묶음 전화 대상은 유지하고 비공유 풀은 표시하지 않는다", () => {
  const shared = {
    id: "shared", createdBy: "u2", workspaceShared: true, networkShared: false,
    address: "서울 강동구 성내동 123-45", dealType: "월세", roomType: "원룸",
    unitAddress: { dongMode: "single", floorKind: "above", ho: "101" },
    tenantPhone: "01012345678", landlordPhone: "01098765432", hasPartnerAgency: false,
  } as ListedProperty;
  const other = { ...shared, id: "other", createdBy: "u3", tenantPhone: "", landlordPhone: "01011112222" };
  const privateProperty = { ...shared, id: "private", workspaceShared: false };
  const { properties } = applyMatchPoolRedaction({ customers: [], properties: [shared, other, privateProperty], viewerUserId: "u1" });
  assert.deepEqual(propertyListPhoneContacts(properties[0]), [
    { label: "임차인", phone: "01012345678" }, { label: "임대인", phone: "01098765432" },
  ]);
  assert.equal(propertyListPhoneContacts(properties[2]).length, 0);
  const group = buildPropertyListEntries(properties.slice(0, 2), () => true)[0];
  assert.equal(group.kind, "group");
  if (group.kind === "group") assert.deepEqual(group.items.map((p) => propertyListPhoneContacts(p).length), [2,1]);
});
