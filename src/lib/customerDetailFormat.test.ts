import assert from "node:assert/strict";
import { test } from "node:test";
import { dealBlockColor, detailAmountText, detailBudgetGroups, detailBudgetText, networkDetailFacts, propertyDetailFacts } from "./customerDetailFormat";
import { canRecheckSharedPhone, propertyListPhoneContacts } from "./propertyListContacts";
import { propertyListAmount, propertyListFacts, propertyListRegisteredDate } from "./propertyListPresentation";
import type { ListedProperty } from "./types";
import type { PublicNetworkProperty } from "./publicNetworkMatch";

test("dealBlockColor maps deal types", () => {
  assert.equal(dealBlockColor("월세"), "#2F6F9F");
  assert.equal(dealBlockColor("전세"), "#2D7A6E");
  assert.equal(dealBlockColor("매매"), "#6458A8");
});

test("detailAmountText: 월세/매매/미입력", () => {
  assert.equal(detailAmountText("월세", 10000, 25), "1억 / 25만");
  assert.equal(detailAmountText("매매", 85000, null), "8억 5000만");
  assert.equal(detailAmountText("월세", null, 25), "");
});

test("networkDetailFacts keeps maintenanceFee 0 and omits missing values", () => {
  const p = {
    areaBand: null, roomCount: 2, bathroomCount: null, moveInLabel: null,
    maintenanceFee: 0, parking: null, elevator: false,
  } as unknown as PublicNetworkProperty;
  assert.deepEqual(networkDetailFacts(p), ["방 2", "관리비 0", "엘리베이터 무"]);
});

test("detailBudgetText: 라벨 없이 값만, 단위·범위·미입력 보존", () => {
  const base = { dealType: "월세", depositSingle: true, monthlyRentSingle: true };
  assert.equal(detailBudgetText({ ...base, deposit: 10000, monthlyRent: 25 }), "1억 / 25만");
  assert.equal(detailBudgetText({ dealType: "매매", deposit: 50000 }), "5억");
  assert.equal(detailBudgetText({ dealType: "월세" }), "-");
});

test("detailBudgetGroups: 월세는 보증금·월세, 전세/매매는 한 그룹, 월세 미입력은 월세 생략", () => {
  const base = { dealType: "월세", depositSingle: true, monthlyRentSingle: true };
  assert.deepEqual(detailBudgetGroups({ ...base, deposit: 10000, monthlyRent: 25 }), [
    { label: "보증금", value: "1억" },
    { label: "월세", value: "25만" },
  ]);
  assert.deepEqual(detailBudgetGroups({ ...base, deposit: 10000, monthlyRent: 0 })[1], { label: "월세", value: "0만" });
  assert.deepEqual(detailBudgetGroups({ ...base, deposit: 10000 }), [{ label: "보증금", value: "1억" }]);
  assert.deepEqual(detailBudgetGroups({ dealType: "매매", deposit: 50000 }), [{ label: "매매가", value: "5억" }]);
  assert.deepEqual(detailBudgetGroups({ dealType: "전세", deposit: 30000 }), [{ label: "보증금", value: "3억" }]);
  assert.deepEqual(detailBudgetGroups({ dealType: "월세" }), [{ label: "", value: "-" }]);
  // 보증금 없는 legacy budget 원문은 월세 라벨이 있어도 그룹이 사라지지 않는다
  assert.deepEqual(detailBudgetGroups({ dealType: "월세", budget: "월세 50만" }), [{ label: "월세", value: "50만" }]);
});

test("매물 리스트만 상가 호수를 숨기고 상세 사실은 유지", () => {
  const p = { roomType: "상가", unitAddress: { floorKind: "basement", ho: "102" }, usableArea: 12 } as ListedProperty;
  assert.ok(propertyDetailFacts(p).includes("지하 102호"));
  assert.ok(!propertyDetailFacts(p, { includeUnit: false }).some((f) => f.includes("102호")));
  assert.ok(propertyDetailFacts(p, { includeUnit: false }).includes("12평"));
});


test("리스트 원터치 전화: 임차인·임대인 순서, 단일·매매·협력·완료 처리", () => {
  const p = { dealType: "월세", tenantPhone: " 01012345678 ", landlordPhone: "01098765432", hasPartnerAgency: false } as ListedProperty;
  assert.deepEqual(propertyListPhoneContacts(p), [
    { label: "임차인", phone: "01012345678" },
    { label: "임대인", phone: "01098765432" },
  ]);
  assert.deepEqual(propertyListPhoneContacts({ ...p, tenantPhone: "" }), [{ label: "임대인", phone: "01098765432" }]);
  assert.deepEqual(propertyListPhoneContacts({ ...p, landlordPhone: "" }), [{ label: "임차인", phone: "01012345678" }]);
  assert.deepEqual(propertyListPhoneContacts({ ...p, dealType: "매매" }), [{ label: "매도인", phone: "01098765432" }]);
  assert.deepEqual(propertyListPhoneContacts({ ...p, hasPartnerAgency: true, partnerAgency: { name: "테스트부동산", dong: "", phone: "021234567" } }), [{ label: "테스트부동산", phone: "021234567" }]);
  assert.deepEqual(propertyListPhoneContacts({ ...p, hasPartnerAgency: true, partnerAgency: { name: "", dong: "", phone: "" } }), []);
  assert.deepEqual(propertyListPhoneContacts({ ...p, contractCompleted: true }), []);
  assert.deepEqual(propertyListPhoneContacts({ ...p, landlordPhone: "", tenantPhone: "-" }), []);
});


test("확정 매물 목록 시안: 금액에 쉼표, 정상 월세 라벨 제거, 핵심 조건만", () => {
  const p = { roomType: "오피스텔", dealType: "월세", deposit: 2000, monthlyRent: 85, usableArea: 12, roomCount: 1, bathroomCount: 1, maintenanceFee: 10, parkingType: "유", elevator: true } as ListedProperty;
  assert.equal(propertyListAmount(p), "2,000만 / 85만");
  assert.equal(propertyListAmount({ ...p, dealType: "전세", deposit: 25000 }), "2억 5,000만");
  assert.equal(propertyListAmount({ ...p, deposit: 0, monthlyRent: 50 }), "0만 / 50만");
  assert.equal(propertyListAmount({ ...p, deposit: undefined }), "보증금 미입력 / 85만");
  assert.deepEqual(propertyListFacts(p), ["12평", "방 1", "화장실 1"]);
  assert.ok(propertyDetailFacts(p).some((f) => f.startsWith("관리비")));
  assert.equal(propertyListRegisteredDate("2026-12-12T12:00:00"), "12.12 등록");
});

test("번호 누락 재확인은 현재 받은 팀공유 진행건만 허용", () => {
  const p = { createdBy: "other", ownerUserId: "other", workspaceShared: true, contractCompleted: false } as ListedProperty;
  assert.equal(canRecheckSharedPhone(p, "me"), true);
  assert.equal(canRecheckSharedPhone(p, "other"), false);
  assert.equal(canRecheckSharedPhone({ ...p, workspaceShared: false }, "me"), false);
  assert.equal(canRecheckSharedPhone({ ...p, contractCompleted: true }, "me"), false);
  assert.equal(canRecheckSharedPhone(p, null), false);
});
