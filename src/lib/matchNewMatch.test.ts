import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  excludedPairSet,
  filterSignature,
  markSeenEntry,
  markSeenMirrorEntry,
  mergeExcludePrefs,
  mergeSeenPrefs,
  pickAlertEntryItem,
  reconcileSeen,
  sanitizeExcludePrefs,
  sanitizeSeenPrefs,
  splitNewMatches,
} from "./matchNewMatch.ts";
import { groupedMatchesForCustomer, groupedMatchesForProperty } from "./matchDisplay.ts";
import { computeMatchPairKeys } from "./matchPools.ts";
import type { Customer, ListedProperty } from "./types.ts";

const T = "2026-01-01T00:00:00.000Z";
const cust = (id: string, extra: Partial<Customer> = {}) =>
  ({ id, name: id, phone: "010", dealType: "전세", deposit: 10000, roomType: "원룸", preferredGus: ["강동구"], preferredDongs: ["강동구|성내동"], loanNeeded: "무", insuranceNeeded: "무", parkingType: "무", elevatorNeeded: "무", createdBy: "u1", createdByName: "t", createdAt: T, updatedAt: T, ...extra }) as Customer;
const prop = (id: string, extra: Partial<ListedProperty> = {}) =>
  ({ id, address: "서울 강동구 성내동 123-4", dealType: "전세", deposit: 10000, roomType: "원룸", loanAvailable: "유", insuranceType: "유", parkingType: "유", elevator: true, createdBy: "u1", createdByName: "t", createdAt: T, updatedAt: T, ...extra }) as ListedProperty;

describe("반대 상세 읽음 반영(U2)", () => {
  const base = { sig: "auto", known: ["a", "b"], unseen: ["a"], updatedAt: 1 };
  it("기록이 없으면 첫 방문 기준선에 맡기고 그대로 둔다", () => {
    assert.deepEqual(markSeenMirrorEntry(undefined, "a", 5), { entry: undefined, changed: false });
  });
  it("미확인 ID는 해제하고 이미 읽은 ID는 변하지 않는다", () => {
    assert.deepEqual(markSeenMirrorEntry(base, "a", 5).entry?.unseen, []);
    assert.equal(markSeenMirrorEntry(base, "b", 5).changed, false);
  });
  it("기록에 아직 없는 ID는 known에만 넣어 재방문해도 신규로 올라오지 않는다", () => {
    const r = markSeenMirrorEntry(base, "z", 5);
    assert.deepEqual(r.entry?.known, ["a", "b", "z"]);
    assert.deepEqual(r.entry?.unseen, ["a"]);
    const again = reconcileSeen(r.entry, "auto", ["a", "b", "z"], 6);
    assert.deepEqual(again.entry.unseen, ["a"]);
  });
});

describe("신규 매칭 기록", () => {
  it("처음 또는 조건이 바뀐 때는 현재 결과를 기준으로 삼아 신규가 없다", () => {
    const first = reconcileSeen(undefined, "auto", ["a", "b"], 1);
    assert.deepEqual(first.entry, { sig: "auto", known: ["a", "b"], unseen: [], updatedAt: 1 });
    const changed = reconcileSeen(first.entry, "x", ["a", "b", "c"], 2);
    assert.deepEqual(changed.entry.unseen, []);
    assert.deepEqual(changed.entry.known, ["a", "b", "c"]);
  });

  it("같은 조건에서 나중에 들어온 항목만 한 번 신규로 올라오고, 재수신은 중복 표시하지 않는다", () => {
    const base = reconcileSeen(undefined, "auto", ["a", "b"], 1).entry;
    const next = reconcileSeen(base, "auto", ["a", "b", "c"], 2);
    assert.deepEqual(next.entry.unseen, ["c"]);
    const again = reconcileSeen(next.entry, "auto", ["a", "b", "c"], 3);
    assert.equal(again.changed, false);
    assert.deepEqual(again.entry.unseen, ["c"]);
  });

  it("카드를 열어 확인하면 신규에서 빠지고 다시 신규가 되지 않는다", () => {
    const e = reconcileSeen(reconcileSeen(undefined, "auto", ["a"], 1).entry, "auto", ["a", "c"], 2).entry;
    const seen = markSeenEntry(e, "c", 3);
    assert.equal(seen.changed, true);
    assert.deepEqual(seen.entry!.unseen, []);
    assert.equal(reconcileSeen(seen.entry, "auto", ["a", "c"], 4).changed, false);
    assert.equal(markSeenEntry(seen.entry, "c", 5).changed, false);
  });

  it("조건 식별자: 기본은 auto, 같은 범위는 같은 값", () => {
    assert.equal(filterSignature(null), "auto");
    assert.equal(filterSignature({}), "auto");
    assert.equal(filterSignature({ deposit: { min: 1, max: 2 } }), filterSignature({ deposit: { max: 2, min: 1 } }));
    assert.notEqual(filterSignature({ deposit: { min: 1 } }), "auto");
  });

  it("신규 그룹: 두 목록에서 모아 중복 제거, 일반 목록에서는 빠지고, 적합도→최신 등록순", () => {
    const own = [prop("a", { deposit: 10000 }), prop("n1", { deposit: 10300 }), prop("n2", { deposit: 10000, createdAt: "2026-05-01T00:00:00.000Z" })];
    const partner = [prop("n1", { deposit: 10300 }), prop("p1", { deposit: 10100 })];
    const entry = { sig: "auto", known: ["a", "n1", "n2", "p1"], unseen: ["n1", "n2", "p1"], updatedAt: 1 };
    const c = cust("c", { deposit: 10000 });
    const fitness = (p: ListedProperty) => Math.abs((p.deposit ?? 0) - (c.deposit ?? 0));
    const r = splitNewMatches(own, partner, entry, "auto", fitness);
    assert.deepEqual(r.fresh.map((p) => p.id), ["n2", "p1", "n1"]);
    assert.deepEqual(r.own.map((p) => p.id), ["a"]);
    assert.deepEqual(r.partner.map((p) => p.id), []);
    assert.deepEqual([...r.partnerIds], ["p1"]);
    // 조건이 다르면 신규 그룹 없음
    assert.deepEqual(splitNewMatches(own, partner, entry, "other", fitness).fresh, []);
  });

  it("기기 병합: 한쪽에서 확인한 항목은 확인된 채 유지, 같은 조건이면 known 합집합", () => {
    const l = { "customer:1": { sig: "auto", known: ["a", "b"], unseen: [], updatedAt: 5 } };
    const r = { "customer:1": { sig: "auto", known: ["a", "b", "c"], unseen: ["b", "c"], updatedAt: 4 } };
    const m = mergeSeenPrefs(l, r)["customer:1"];
    assert.deepEqual(m.known, ["a", "b", "c"]);
    assert.deepEqual(m.unseen, ["c"]);
    const diff = mergeSeenPrefs(l, { "customer:1": { sig: "x", known: [], unseen: [], updatedAt: 9 } });
    assert.equal(diff["customer:1"].sig, "x");
  });

  it("원격 값 정리: 잘못된 키·형식은 버린다", () => {
    const s = sanitizeSeenPrefs({ bad: {}, "customer:1": { sig: "auto", known: ["a", 3], unseen: ["a", "zz"], updatedAt: 1 }, "property:2": { sig: 1 } });
    assert.deepEqual(Object.keys(s), ["customer:1"]);
    assert.deepEqual(s["customer:1"].unseen, ["a"]);
    assert.deepEqual(sanitizeExcludePrefs({ "c::p": { excluded: true, updatedAt: 1 }, x: { excluded: true, updatedAt: 1 }, "a::b": { excluded: "y" } }), { "c::p": { excluded: true, updatedAt: 1 } });
  });
});

describe("매칭 제외", () => {
  it("실행 취소 기록이 더 새로우면 제외가 풀리고 오래된 기기 값에 되살아나지 않는다", () => {
    const merged = mergeExcludePrefs(
      { "c::p": { excluded: false, updatedAt: 20 } },
      { "c::p": { excluded: true, updatedAt: 10 }, "c::q": { excluded: true, updatedAt: 1 } }
    );
    assert.deepEqual([...excludedPairSet(merged)], ["c::q"]);
  });

  it("제외한 쌍만 양쪽 상세의 기본·금액 조정 목록에서 빠지고 다른 쌍은 유지된다", () => {
    const c = cust("c1", { deposit: 10000 });
    const props = [prop("p1", { deposit: 10000 }), prop("p2", { deposit: 10100 }), prop("p3", { deposit: 13000 })];
    const excluded = new Set(["c1::p1"]);
    assert.deepEqual(groupedMatchesForCustomer(c, props, "u1", null, excluded).own.map((p) => p.id), ["p2"]);
    assert.deepEqual(
      groupedMatchesForCustomer(c, props, "u1", { deposit: { max: 14000 } }, excluded).own.map((p) => p.id),
      ["p2", "p3"]
    );
    // 매물 상세에서도 같은 쌍 제외, 다른 고객과의 매칭은 보존
    const c2 = cust("c2", { deposit: 10000 });
    const p1 = props[0];
    const own = groupedMatchesForProperty(p1, [c, c2], "u1", null, excluded).own.map((x) => x.id);
    assert.deepEqual(own, ["c2"]);
    // 제외를 넘기지 않으면(알림 경로) 쌍은 그대로 후보이며 원본 데이터는 변하지 않는다
    assert.ok(computeMatchPairKeys({ customers: [c], properties: props, userId: "u1" }).ownKeys.includes("c1::p1"));
    assert.equal(props.length, 3);
  });
});

describe("3-보완: 신규 기준과 알림 진입 분리", () => {
  const c = cust("c1", { deposit: 10000 });
  // 적합도가 다른 12개 — 화면에는 10개만 보인다
  const props12 = Array.from({ length: 12 }, (_, i) =>
    prop(`p${String(i).padStart(2, "0")}`, { deposit: 10000 + i * 100 })
  );

  it("10개 제한 전 전체 적격 결과를 신규 판정에 쓴다 — 기존 11번째가 제외로 보이게 돼도 신규가 아니다", () => {
    const none = new Set<string>();
    const before = groupedMatchesForCustomer(c, props12, "u1", null, none);
    assert.equal(before.own.length, 10);
    assert.equal(before.eligibleIds.length, 12);
    const base = reconcileSeen(undefined, "auto", before.eligibleIds, 1).entry;

    // 상위 하나를 제외하면 11번째(p10)가 화면에 올라온다
    const excluded = new Set(["c1::p00"]);
    const after = groupedMatchesForCustomer(c, props12, "u1", null, excluded);
    assert.ok(after.own.some((p) => p.id === "p10"));
    const next = reconcileSeen(base, "auto", after.eligibleIds, 2, after.excludedIds);
    assert.equal(next.changed, false);
    const split = splitNewMatches(after.own, after.partner, next.entry, "auto", () => 0);
    assert.deepEqual(split.fresh, []);
  });

  it("실제로 새로 들어온 후보만 신규이고, 제외했다가 실행 취소해도 신규가 되지 않는다", () => {
    const none = new Set<string>();
    const g0 = groupedMatchesForCustomer(c, props12, "u1", null, none);
    const base = reconcileSeen(undefined, "auto", g0.eligibleIds, 1).entry;

    const newcomer = prop("pNEW", { deposit: 10000 }); // 적합도 최상 → 화면 상단
    const all = [...props12, newcomer];
    const g1 = groupedMatchesForCustomer(c, all, "u1", null, none);
    const r1 = reconcileSeen(base, "auto", g1.eligibleIds, 2, g1.excludedIds);
    assert.deepEqual(r1.entry.unseen, ["pNEW"]);
    assert.deepEqual(splitNewMatches(g1.own, g1.partner, r1.entry, "auto", () => 0).fresh.map((p) => p.id), ["pNEW"]);

    // 신규를 열기 전에 제외 → 제외된 동안·실행 취소 후에도 신규 아님
    const ex = new Set(["c1::pNEW"]);
    const g2 = groupedMatchesForCustomer(c, all, "u1", null, ex);
    const r2 = reconcileSeen(r1.entry, "auto", g2.eligibleIds, 3, g2.excludedIds);
    assert.deepEqual(r2.entry.unseen, []);
    const g3 = groupedMatchesForCustomer(c, all, "u1", null, none); // 실행 취소
    const r3 = reconcileSeen(r2.entry, "auto", g3.eligibleIds, 4, g3.excludedIds);
    assert.deepEqual(splitNewMatches(g3.own, g3.partner, r3.entry, "auto", () => 0).fresh, []);

    // 이미 알던 기존 후보를 제외했다가 되돌려도 마찬가지
    const g4 = groupedMatchesForCustomer(c, all, "u1", null, new Set(["c1::p03"]));
    const r4 = reconcileSeen(r3.entry, "auto", g4.eligibleIds, 5, g4.excludedIds);
    const g5 = groupedMatchesForCustomer(c, all, "u1", null, none);
    const r5 = reconcileSeen(r4.entry, "auto", g5.eligibleIds, 6, g5.excludedIds);
    assert.deepEqual(splitNewMatches(g5.own, g5.partner, r5.entry, "auto", () => 0).fresh, []);
  });

  it("매물 상세도 같은 기준(전체 적격 ID, 제외 ID)을 돌려준다", () => {
    const p = prop("p1", { deposit: 10000 });
    const customers = Array.from({ length: 3 }, (_, i) => cust(`c${i}`, { deposit: 10000 }));
    const g = groupedMatchesForProperty(p, customers, "u1", null, new Set(["c1::p1"]));
    assert.deepEqual([...g.eligibleIds].sort(), ["c0", "c1", "c2"]);
    assert.deepEqual(g.excludedIds, ["c1"]);
    assert.deepEqual(g.own.map((x) => x.id).sort(), ["c0", "c2"]);
  });

  it("수동 범위 밖 알림 대상도 확인할 수 있고, 저장 필터와 제외한 쌍은 건드리지 않는다", () => {
    const target = prop("pAlert", { deposit: 10000 });
    const far = prop("pFar", { deposit: 13000 });
    const filter = { deposit: { min: 12500, max: 14000 } }; // 저장된 수동 범위: 자동 대상은 범위 밖
    const none = new Set<string>();
    const manual = groupedMatchesForCustomer(c, [target, far], "u1", filter, none);
    const auto = groupedMatchesForCustomer(c, [target, far], "u1", null, none);
    const shown = new Set([...manual.own, ...manual.partner].map((p) => p.id));
    assert.equal(shown.has("pAlert"), false);
    const entry = pickAlertEntryItem(auto, shown, "pAlert");
    assert.equal(entry?.item.id, "pAlert");
    assert.equal(entry?.partner, false);
    // 이미 화면에 있는 대상·없는 대상은 추가로 만들지 않는다
    assert.equal(pickAlertEntryItem(auto, shown, "pFar"), null);
    assert.equal(pickAlertEntryItem(auto, shown, "nope"), null);
    assert.equal(pickAlertEntryItem(auto, shown, null), null);
    // 제외한 쌍은 자동 결과에서도 빠져 되살아나지 않는다
    const autoEx = groupedMatchesForCustomer(c, [target, far], "u1", null, new Set(["c1::pAlert"]));
    assert.equal(pickAlertEntryItem(autoEx, shown, "pAlert"), null);
    // 저장 필터 객체는 그대로
    assert.deepEqual(filter, { deposit: { min: 12500, max: 14000 } });
  });
});

describe("11-c 매매 고객 주차 무시", () => {
  it("다른 조건이 같은 매매 고객은 주차 유/무 × 매물 유/무/미지정에서 후보·점수가 같다", async () => {
    const { propertyMatchesCustomer, scorePropertyForCustomer } = await import("./matchCustomerProperty.ts");
    const saleC = (parkingType: "유" | "무") =>
      cust("cs", { dealType: "매매", deposit: 30000, roomType: "아파트", parkingType });
    const props = [undefined, "유", "무"].map((p, i) =>
      prop(`p${i}`, { dealType: "매매", deposit: 30000, roomType: "아파트", ...(p ? { parkingType: p as "유" | "무" } : {}) })
    );
    for (const p of props) {
      const a = propertyMatchesCustomer(saleC("유"), p);
      const b = propertyMatchesCustomer(saleC("무"), p);
      assert.equal(a, b, `후보 판정 다름: ${p.parkingType}`);
      assert.equal(a, true);
      assert.equal(scorePropertyForCustomer(saleC("유"), p), scorePropertyForCustomer(saleC("무"), p));
    }
  });
  it("임대 고객의 주차 유 요구와 무 매물은 여전히 불일치", async () => {
    const { propertyMatchesCustomer } = await import("./matchCustomerProperty.ts");
    assert.equal(
      propertyMatchesCustomer(cust("cr", { parkingType: "유" }), prop("pr", { parkingType: "무" })),
      false
    );
  });
  it("매매 고객도 엘리베이터 등 다른 탈락 조건은 유지한다", async () => {
    const { propertyMatchesCustomer } = await import("./matchCustomerProperty.ts");
    const c = cust("ce", { dealType: "매매", deposit: 30000, roomType: "아파트", parkingType: "유", elevatorNeeded: "유" });
    assert.equal(
      propertyMatchesCustomer(c, prop("pe", { dealType: "매매", deposit: 30000, roomType: "아파트", parkingType: "무", elevator: false })),
      false
    );
  });
  it("양방향 표시 그룹·매칭 키에서도 매매 고객 주차를 쓰지 않는다", () => {
    const c = cust("c1", { dealType: "매매", deposit: 30000, roomType: "아파트", parkingType: "유" });
    const p = prop("p1", { dealType: "매매", deposit: 30000, roomType: "아파트", parkingType: "무" });
    const keys = computeMatchPairKeys({ customers: [c], properties: [p], userId: "u1" });
    assert.ok(keys.ownKeys.includes("c1::p1"));
  });
});
