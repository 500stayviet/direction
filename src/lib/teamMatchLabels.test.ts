import test from "node:test";
import assert from "node:assert/strict";
import type { Customer, ListedProperty } from "./types";
import { groupedMatchesForCustomer, isTeamPropertyForMyCustomer, splitVisiblePropertyLabels } from "./matchDisplay";

const T = "2026-01-01T00:00:00.000Z";

function cust(id: string, extra: Partial<Customer> = {}): Customer {
  return {
    id,
    name: id,
    phone: "01012345678",
    dealType: "전세",
    deposit: 10000,
    roomType: "원룸",
    preferredGus: ["강동구"],
    preferredDongs: ["강동구|성내동"],
    loanNeeded: "무",
    insuranceNeeded: "무",
    parkingType: "무",
    elevatorNeeded: "무",
    createdBy: "u1",
    createdByName: "t",
    createdAt: T,
    updatedAt: T,
    ...extra,
  } as Customer;
}

function prop(id: string, extra: Partial<ListedProperty> = {}): ListedProperty {
  return {
    id,
    address: "서울 강동구 성내동 123-4",
    dealType: "전세",
    deposit: 10000,
    roomType: "원룸",
    loanAvailable: "유",
    insuranceType: "유",
    parkingType: "유",
    elevator: true,
    createdBy: "u1",
    createdByName: "t",
    createdAt: T,
    updatedAt: T,
    ...extra,
  } as ListedProperty;
}

test("소유자 우선, 구 등록자 보완, 본인·비공유·다른 고객·미확정은 팀원 문구 제외", () => {
  const customer = cust("c");
  const shared = prop("p", { createdBy: "other", workspaceShared: true });
  assert.equal(isTeamPropertyForMyCustomer(customer, shared, "u1"), true);
  assert.equal(isTeamPropertyForMyCustomer(customer, { ...shared, ownerUserId: "u1" }, "u1"), false);
  assert.equal(isTeamPropertyForMyCustomer(customer, { ...shared, workspaceShared: false }, "u1"), false);
  assert.equal(isTeamPropertyForMyCustomer(customer, { workspaceShared: true }, "u1"), false);
  assert.equal(isTeamPropertyForMyCustomer({ ownerUserId: "other" }, shared, "u1"), false);
  assert.equal(isTeamPropertyForMyCustomer(customer, shared, null), false);
});

test("표시 상한과 제외 후에만 내부 매물을 분리하고, 숨김 뒤 재공유해도 같은 쌍은 한 번이다", () => {
  const customer = cust("c");
  const properties = Array.from({ length: 14 }, (_, i) => prop("p" + i, {
    createdBy: i % 2 ? "other" : "u1", workspaceShared: true,
  }));
  const visible = groupedMatchesForCustomer(customer, properties, "u1", null, new Set(["c::p0"])).own;
  assert.equal(visible.length, 10);
  assert(!visible.some(p => p.id === "p0"));
  const { mine, team } = splitVisiblePropertyLabels(customer, visible, "u1");
  assert.deepEqual(mine, visible.filter(p => p.createdBy === "u1"));
  assert.deepEqual(team, visible.filter(p => p.createdBy === "other"));
  assert.equal(new Set([...mine, ...team].map(p => p.id)).size, 10);
  assert.equal(splitVisiblePropertyLabels(customer, mine, "u1").team.length, 0);
  assert.equal(splitVisiblePropertyLabels(customer, team, "u1").mine.length, 0);
  const sharedAgain = [...mine, { ...team[0], workspaceShareGeneration: 2 }];
  assert.equal(splitVisiblePropertyLabels(customer, sharedAgain, "u1").team.length, 1);
});
