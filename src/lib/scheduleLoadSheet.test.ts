import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  customerLoadRow,
  customerLoadTabs,
  customerMatchesQuery,
  defaultLoadTab,
  propertyLoadRow,
  propertyLoadTabs,
  propertyMatchesQuery,
} from "./scheduleLoadSheet.ts";
import { matchPairKey } from "./matchPools.ts";
import type { Customer, ListedProperty } from "./types.ts";

const T = "2026-12-01T00:00:00.000Z";

function cust(id: string, extra: Partial<Customer> = {}): Customer {
  return {
    id, name: id, phone: "010-1234-5678", dealType: "전세", deposit: 10000, roomType: "원룸",
    preferredGus: ["강동구"], preferredDongs: ["강동구|성내동"],
    loanNeeded: "무", insuranceNeeded: "무", parkingType: "무", elevatorNeeded: "무",
    createdBy: "me", createdByName: "t", createdAt: T, updatedAt: T, ...extra,
  } as Customer;
}
function prop(id: string, extra: Partial<ListedProperty> = {}): ListedProperty {
  return {
    id, address: "서울 강동구 성내동 123-4", dealType: "전세", deposit: 10000, roomType: "원룸",
    loanAvailable: "유", insuranceType: "유", parkingType: "유", elevator: true,
    createdBy: "me", createdByName: "t", createdAt: T, updatedAt: T, ...extra,
  } as ListedProperty;
}
const ids = (rows: { id: string }[]) => rows.map(r => r.id);

describe("scheduleLoadSheet", () => {
  it("상대가 골라졌으면 매칭 탭, 아니면 내 것 탭부터 연다", () => {
    assert.equal(defaultLoadTab(true), "match");
    assert.equal(defaultLoadTab(false), "mine");
  });

  it("매물 탭: 내 매물만 표시, 고객이 없으면 매칭 비어 있음", () => {
    const mine = prop("a");
    const team = prop("b", { createdBy: "other", ownerUserId: "other", workspaceShared: true });
    const t = propertyLoadTabs({ properties: [mine, team, mine], userId: "me" });
    assert.deepEqual(ids(t.mine), ["a"]);
    assert.deepEqual(Object.keys(t), ["match","mine"]);
    const c = cust("x");
    const input = {properties:[team,mine], customer:c, userId:"me"};
    assert.deepEqual(ids(propertyLoadTabs(input).match), ["a","b"]);
    assert.deepEqual(ids(propertyLoadTabs({...input,excluded:new Set([matchPairKey("x","b")])}).match), ["a"]);
    assert.deepEqual(t.match, []);
  });

  it("매물 매칭 탭은 기존 매칭 결과를 쓰고 제외 쌍을 뺀다", () => {
    const c = cust("c1");
    const p1 = prop("p1"), p2 = prop("p2", { address: "서울 강동구 성내동 9" }), far = prop("p3", { deposit: 90000 });
    const base = propertyLoadTabs({ properties: [p1, p2, far], customer: c, userId: "me" });
    assert.deepEqual(ids(base.match).sort(), ["p1", "p2"]);
    const excluded = propertyLoadTabs({ properties: [p1, p2, far], customer: c, userId: "me", excluded: new Set([matchPairKey("c1", "p1")]) });
    assert.deepEqual(ids(excluded.match), ["p2"]);
    assert.equal(excluded.mine.length, 3);
  });

  it("고객 탭: 최근은 updatedAt 최신순, 내 고객은 팀 고객 제외, 매칭은 제외 반영", () => {
    const a = cust("a", { updatedAt: "2026-12-01T00:00:00.000Z" });
    const b = cust("b", { updatedAt: "2026-12-10T00:00:00.000Z", createdBy: "other", ownerUserId: "other", workspaceShared: true });
    const c = cust("c", { updatedAt: "2026-12-05T00:00:00.000Z" });
    const p = prop("p1");
    const t = customerLoadTabs({ customers: [a, b, c], property: p, userId: "me" });
    assert.deepEqual(ids(t.recent), ["b", "c", "a"]);
    assert.deepEqual(ids(t.mine), ["a", "c"]);
    assert.equal(t.match.at(-1)?.id,"b");
    assert.deepEqual(ids(t.match).sort(), ["a", "b", "c"]);
    const ex = customerLoadTabs({ customers: [a, b, c], property: p, userId: "me", excluded: new Set([matchPairKey("a", "p1")]) });
    assert.deepEqual(ids(ex.match).sort(), ["b", "c"]);
    assert.deepEqual(customerLoadTabs({ customers: [a], userId: "me" }).match, []);
  });

  it("행: 팀 항목 배지, 주소 없음, 전화번호 없음 표시", () => {
    const team = propertyLoadRow(prop("b", { createdBy: "other", ownerUserId: "other", buildingName: "해피빌", roomNo: "302호" }), "me");
    assert.equal(team.team, true);
    assert.equal(team.badge, "전세");
    assert.equal(team.sub,"해피빌 302호 · 원룸");
    assert.equal(team.author,"t");
    assert.equal(team.note,undefined);
    assert.equal(propertyLoadRow(prop("a"),"me").author,undefined);
    assert.equal(customerLoadRow(cust("x",{createdBy:"other"}),"me").author,"t");
    assert.equal(propertyLoadRow(prop("a",{address:""}),"me").sub,"원룸");
    assert.equal(propertyLoadRow(prop("a", { address: " " }), "me").title, "주소 미입력");
    assert.equal(propertyLoadRow(prop("a"), "me").team, false);
    const noPhone = customerLoadRow(cust("박서준", { phone: "" }), "me");
    assert.match(noPhone.sub, /^전화번호 없음/);
    assert.equal(noPhone.badge, "박");
    assert.equal(customerLoadRow(cust("x", { createdBy: "other", ownerUserId: "other" }), "me").team, true);
  });

  it("검색: 매물은 주소·건물명, 고객은 이름·전화번호(하이픈 무시)", () => {
    const p = prop("a", { buildingName: "해피빌" });
    assert.equal(propertyMatchesQuery(p, "성내동"), true);
    assert.equal(propertyMatchesQuery(p, "해피"), true);
    assert.equal(propertyMatchesQuery(p, "천호동"), false);
    assert.equal(propertyMatchesQuery(p, "  "), true);
    const c = cust("c", { name: "홍길동", phone: "010-1234-5678" });
    assert.equal(customerMatchesQuery(c, "길동"), true);
    assert.equal(customerMatchesQuery(c, "1234-5678"), true);
    assert.equal(customerMatchesQuery(c, "01012345678"), true);
    assert.equal(customerMatchesQuery(c, "9999"), false);
    assert.equal(customerMatchesQuery(c, "-"), false);
  });
});
