import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildPropertyListEntries,
  listEntriesContain,
  findDuplicateProperty,
  findPropertyBySameAddressRoom,
  findPropertyBySameUnit,
  groupTeamOnlyBySameUnit,
  structuredUnitOf,
  unitAddressKey,
} from "./duplicateEntity";
import { selectPropertyList, planPropertyListReveal } from "./propertyListView";
import { bestUnseenRank, sortByUnseenRank, type UnseenRank } from "./matchListOrder";
import { countByListShareView, matchesListShareView } from "./networkShare";
import { countByDealFilter, filterByDeal } from "./listDealFilter";
import { defaultUnitAddress } from "./propertyRoomNo";
import type { ListedProperty, PropertyUnitAddress } from "./types";

const ADDR = "서울 강남구 역삼동 123-4";

function unit(over: Partial<PropertyUnitAddress> = {}): PropertyUnitAddress {
  // 단일 건물(동 없음) 기준 — 신규 기본값은 동 입력 상태이므로 명시한다
  return { ...defaultUnitAddress(), dongMode: "single", ho: "101", ...over };
}

function listed(
  id: string,
  over: Record<string, unknown> = {}
): ListedProperty {
  return {
    id,
    address: ADDR,
    buildingName: "",
    roomNo: "",
    roomType: "원룸",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  } as unknown as ListedProperty;
}

describe("U6 미확인 우선 정렬", () => {
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  const rank = (m: Record<string, UnseenRank>) => (x: { id: string }) => m[x.id];
  const items = ["a", "b", "c", "d", "e"].map((id) => ({ id })); // 등록 최신순

  it("최근 시각 → 시각 없는 미확인 → 일반, 동률은 등록순, 등록일 역전 허용", () => {
    const out = sortByUnseenRank(items, rank({ e: 300, c: 100, d: 300, b: null }));
    assert.deepEqual(ids(out), ["d", "e", "c", "b", "a"]);
  });

  it("모두 읽으면 일반 순서로 복귀하고 입력은 바뀌지 않는다", () => {
    assert.deepEqual(ids(sortByUnseenRank(items, rank({}))), ["a", "b", "c", "d", "e"]);
    assert.deepEqual(ids(items), ["a", "b", "c", "d", "e"]);
  });

  it("묶음은 가장 최근 미확인 구성원 기준이고 완료 건은 정렬에 섞이지 않는다", () => {
    assert.equal(bestUnseenRank([undefined, 50, 20]), 50);
    assert.equal(bestUnseenRank([undefined, null]), null);
    assert.equal(bestUnseenRank([undefined]), undefined);
    const entries = [
      { key: "k0", ids: ["x1"] },
      { key: "k1", ids: ["g1", "g2"] },
    ];
    const m: Record<string, UnseenRank> = { g2: 70, x1: 10 };
    const out = sortByUnseenRank(entries, (e) => bestUnseenRank(e.ids.map((i) => m[i])));
    assert.deepEqual(out.map((e) => e.key), ["k1", "k0"]);
  });

  it("기존 목록 항목(묶음 포함)을 그대로 두고 순서만 바꾼다", () => {
    const { entries } = selectPropertyList([listed("a"), listed("b")], "all", "all", "");
    const out = sortByUnseenRank(entries, (e) => (e.kind === "single" && e.property.id === "b" ? 1 : undefined));
    assert.deepEqual(out.map((e) => (e.kind === "single" ? e.property.id : e.key)), ["b", "a"]);
  });
});

describe("unitAddressKey", () => {
  it("건물명이 달라도 같은 단일 건물 호는 같은 키다", () => {
    const a = unitAddressKey(ADDR, unit({ buildingNameNone: false, buildingName: "가나빌라" }));
    const b = unitAddressKey(ADDR, unit({ buildingNameNone: true }));
    assert.ok(a);
    assert.equal(a, b);
  });

  it("공백·대소문자·접미사 차이는 같은 키다", () => {
    const a = unitAddressKey("서울  강남구 역삼동 123-4 ", unit({ dongMode: "dong", dong: "a" }));
    const b = unitAddressKey(ADDR, unit({ dongMode: "dong", dong: "A" }));
    assert.equal(a, b);
  });

  it("동·지상/지하·호가 다르면 다른 키다", () => {
    const base = unitAddressKey(ADDR, unit())!;
    assert.notEqual(unitAddressKey(ADDR, unit({ dongMode: "dong", dong: "101" })), base);
    assert.notEqual(
      unitAddressKey(ADDR, unit({ dongMode: "dong", dong: "A" })),
      unitAddressKey(ADDR, unit({ dongMode: "dong", dong: "B" }))
    );
    assert.notEqual(unitAddressKey(ADDR, unit({ floorKind: "basement" })), base);
    assert.notEqual(unitAddressKey(ADDR, unit({ ho: "102" })), base);
  });

  it("구조 데이터 없음·호 공란·동 불명확은 비교 제외(null)", () => {
    assert.equal(unitAddressKey(ADDR, undefined), null);
    assert.equal(unitAddressKey(ADDR, unit({ ho: "" })), null);
    assert.equal(unitAddressKey(ADDR, unit({ dongMode: "unset" })), null);
    assert.equal(unitAddressKey(ADDR, unit({ dongMode: "dong", dong: "" })), null);
    assert.equal(unitAddressKey("", unit()), null);
  });
});

describe("동일 호실 중복 검사", () => {
  it("거래 종류·금액·등록 계정이 달라도 같은 호실이면 후보다", () => {
    const existing = listed("p1", {
      unitAddress: unit(),
      dealType: "월세",
      deposit: 1000,
      createdBy: "u2",
    });
    const found = findPropertyBySameUnit(ADDR, unit({ buildingNameNone: false, buildingName: "다른이름" }), [existing]);
    assert.equal(found?.id, "p1");
  });

  it("자기 자신은 제외하고, 구조 데이터 없는 기존 행은 새 비교에서 제외한다", () => {
    const self = listed("p1", { unitAddress: unit() });
    const legacy = listed("p2", { roomNo: "101호" });
    assert.equal(findPropertyBySameUnit(ADDR, unit(), [self], "p1"), undefined);
    assert.equal(findPropertyBySameUnit(ADDR, unit(), [legacy]), undefined);
  });

  it("호 공란·동 불명확한 신규 입력은 후보를 만들지 않는다", () => {
    const existing = listed("p1", { unitAddress: unit() });
    assert.equal(findPropertyBySameUnit(ADDR, unit({ ho: "" }), [existing]), undefined);
    assert.equal(findPropertyBySameUnit(ADDR, unit({ dongMode: "unset" }), [existing]), undefined);
  });

  it("구조 데이터가 없으면 기존 문자열 비교를 그대로 쓴다", () => {
    const existing = listed("p1", { buildingName: "가나빌라", roomNo: "101호" });
    const draft = { address: ADDR, buildingName: "가나빌라", roomNo: "101호" };
    assert.equal(findDuplicateProperty(draft, [existing])?.id, "p1");
    assert.equal(
      findPropertyBySameAddressRoom(ADDR, "가나빌라 101호", [existing])?.id,
      "p1"
    );
  });

  it("토지·건물 전체는 구조 주소를 쓰지 않는다", () => {
    assert.equal(structuredUnitOf({ roomType: "토지", unitAddress: unit() }), undefined);
    assert.equal(structuredUnitOf({ roomType: "건물", unitAddress: unit() }), undefined);
    assert.ok(structuredUnitOf({ roomType: "원룸", unitAddress: unit() }));
  });
});

describe("groupTeamOnlyBySameUnit", () => {
  const team = (id: string, over: Record<string, unknown> = {}) =>
    listed(id, { workspaceShared: true, unitAddress: unit(), ...over });

  it("거래 조건이 달라도 같은 호실은 묶고 입력 순서를 보존한다", () => {
    const groups = groupTeamOnlyBySameUnit([
      team("a", { dealType: "월세" }),
      team("b", { dealType: "전세", buildingName: "다른" }),
      team("c", { unitAddress: unit({ ho: "202" }) }),
    ]);
    assert.deepEqual(groups.map((g) => g.items.map((i) => i.id)), [["a", "b"], ["c"]]);
  });

  it("협업 공유 ON(팀 공유 동시 ON 포함)·비공유·계약완료는 묶음 대상에서 빠진다", () => {
    const groups = groupTeamOnlyBySameUnit([
      team("a"),
      team("net", { networkShared: true }),
      listed("priv", { unitAddress: unit(), workspaceShared: false }),
      team("done", { contractCompleted: true }),
    ]);
    assert.deepEqual(groups.map((g) => g.items.map((i) => i.id)), [["a"]]);
  });

  it("다른 동·지상/지하·호 공란·기존 데이터는 묶이지 않고 개별로 남는다", () => {
    const groups = groupTeamOnlyBySameUnit([
      team("a"),
      team("dong", { unitAddress: unit({ dongMode: "dong", dong: "A" }) }),
      team("base", { unitAddress: unit({ floorKind: "basement" }) }),
      team("blank", { unitAddress: unit({ ho: "" }) }),
      team("legacy", { unitAddress: undefined }),
    ]);
    assert.equal(groups.length, 5);
    assert.ok(groups.every((g) => g.items.length === 1));
    assert.equal(groups.find((g) => g.items[0]?.id === "blank")?.key, null);
  });

  it("토지·건물은 구조 데이터가 남아 있어도 같은 호실 묶음·중복 후보에서 제외한다", () => {
    const groups = groupTeamOnlyBySameUnit([
      team("a"),
      team("land", { roomType: "토지" }),
      team("bld", { roomType: "건물" }),
    ]);
    assert.deepEqual(groups.map((g) => g.items.map((i) => i.id)), [["a"], ["land"], ["bld"]]);
    assert.equal(groups.find((g) => g.items[0]?.id === "land")?.key, null);
    assert.equal(
      findPropertyBySameUnit(ADDR, unit(), [listed("land", { roomType: "토지", unitAddress: unit() })]),
      undefined
    );
  });
});

describe("전체·팀 필터 목록 항목(8-17)", () => {
  const u = (id: string, over: Record<string, unknown> = {}) =>
    listed(id, { workspaceShared: true, networkShared: false, unitAddress: unit(), ...over });
  const all = () => true;

  it("팀만 공유 같은 호실은 첫 구성원 위치에 한 번만 묶이고 순서를 보존한다", () => {
    const list = [u("a"), listed("x", { unitAddress: unit({ ho: "999" }) }), u("b")];
    const out = buildPropertyListEntries(list, all);
    assert.deepEqual(out.map((e) => (e.kind === "group" ? `g:${e.items.map((i) => i.id).join("+")}` : e.property.id)), ["g:a+b", "x"]);
  });

  it("협업 ON 원본은 같은 호실이어도 임의로 합치지 않는다", () => {
    const list = [u("a"), u("b", { networkShared: true }), u("c")];
    const out = buildPropertyListEntries(list, all);
    const ids = out.map((e) => (e.kind === "group" ? `g:${e.items.map((i) => i.id).join("+")}` : e.property.id));
    assert.deepEqual(ids, ["g:a+c", "b"]);
  });

  it("같은 원본은 한 번만 나온다", () => {
    const out = buildPropertyListEntries([u("a"), u("a")], all);
    assert.equal(out.length, 1);
  });

  it("묶음은 구성원 하나라도 검색에 맞으면 보이고, 개별은 자신이 맞아야 한다", () => {
    const list = [u("a"), u("b"), listed("x", { unitAddress: unit({ ho: "999" }) })];
    const onlyB = (p: ListedProperty) => p.id === "b";
    const out = buildPropertyListEntries(list, onlyB);
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, "group");
    assert.equal(buildPropertyListEntries(list, (p) => p.id === "x").length, 1);
  });

  it("묶음 옵션을 끄면(공유·비공유 필터) 모두 개별 카드", () => {
    const out = buildPropertyListEntries([u("a"), u("b")], all, { group: false });
    assert.deepEqual(out.map((e) => e.kind), ["single", "single"]);
  });
});

describe("알림 대상 표시 여부(묶음 포함, 8-17 보완)", () => {
  const u = (id: string, over: Record<string, unknown> = {}) =>
    listed(id, { workspaceShared: true, networkShared: false, unitAddress: unit(), ...over });

  it("단일 카드·묶음 구성원 모두 원본 ID 로 찾는다", () => {
    const list = [u("a"), u("b"), listed("x", { unitAddress: unit({ ho: "999" }) })];
    const entries = buildPropertyListEntries(list, () => true);
    assert.equal(listEntriesContain(entries, "a"), true); // 묶음 첫 구성원
    assert.equal(listEntriesContain(entries, "b"), true); // 묶음 두 번째 구성원(별도 카드 아님)
    assert.equal(listEntriesContain(entries, "x"), true);
    assert.equal(listEntriesContain(entries, "zzz"), false);
  });

  it("검색이 묶음 구성원 모두를 가리면 대상은 보이지 않고, 한 명이라도 맞으면 보인다", () => {
    const list = [u("a"), u("b")];
    const none = buildPropertyListEntries(list, () => false);
    assert.equal(listEntriesContain(none, "a"), false);
    assert.equal(listEntriesContain(none, "b"), false);
    const onlyA = buildPropertyListEntries(list, (p) => p.id === "a");
    assert.equal(listEntriesContain(onlyA, "b"), true); // 묶음 카드가 보이므로 b 위치도 존재
  });

  it("협업 ON 원본은 묶음이 아닌 개별 카드로 찾는다", () => {
    const list = [u("a"), u("b", { networkShared: true }), u("c")];
    const entries = buildPropertyListEntries(list, () => true);
    assert.equal(listEntriesContain(entries, "b"), true);
    assert.equal(buildPropertyListEntries(list, (p) => p.id === "b").length, 1);
  });
});

describe("매물 단일 필터 실제 목록 선택·알림 복귀", () => {
  const common = { workspaceShared: true, networkShared: false, unitAddress: unit() };
  const a = listed("a", { ...common, dealType: "월세", buildingName: "한빛 빌라", createdAt: "2026-02-02" });
  const b = listed("b", { ...common, dealType: "전세", buildingName: "해솔 빌라", createdAt: "2026-02-01" });
  const c = listed("c", { ...common, dealType: "월세", buildingName: "솔빛 빌라", createdAt: "2026-02-03" });
  const d = listed("d", { ...common, dealType: "월세", networkShared: true });
  const e = listed("e", { dealType: "매매", unitAddress: unit() });
  const f = listed("f", { ...common, dealType: "월세", contractCompleted: true });
  const items = [a, b, c, d, e, f, a];
  const ids = (entries: ReturnType<typeof selectPropertyList>["entries"]) => entries.flatMap((entry) =>
    entry.kind === "group" ? entry.items.map((p) => p.id) : [entry.property.id]
  ).sort();

  it("전체·팀은 동일 호실을 묶되 거래 필터 전에 원본을 합치지 않는다", () => {
    const all = selectPropertyList(items, "all", "all", "");
    assert.deepEqual(ids(all.entries), ["a", "b", "c", "d", "e"]);
    assert.deepEqual(ids(all.completed), ["f"]);
    assert.equal(all.entries.filter((x) => x.kind === "group").length, 1);
    const month = selectPropertyList(items, "team", "monthly", "");
    assert.deepEqual(ids(month.entries), ["a", "c", "d"]);
    assert.equal(month.completed.length, 0);
    assert.equal(month.entries.filter((x) => x.kind === "group").length, 1);
    assert.deepEqual(ids(selectPropertyList(items, "team", "jeonse", "").entries), ["b"]);
    assert.deepEqual(ids(selectPropertyList(items, "network", "all", "").entries), ["d"]);
    assert.deepEqual(ids(selectPropertyList(items, "private", "all", "").entries), ["e"]);
    assert.deepEqual(ids(selectPropertyList(items, "private", "all", "").completed), ["f"]);
  });
  it("검색은 거래 조건을 통과한 묶음 구성원만 표시한다", () => {
    assert.deepEqual(ids(selectPropertyList(items, "all", "monthly", "한빛").entries), ["a", "c"]);
    assert.deepEqual(ids(selectPropertyList(items, "all", "monthly", "해솔").entries), []);
    assert.deepEqual(ids(selectPropertyList(items, "all", "all", "해솔").entries), ["a", "b", "c"]);
  });
  it("건수는 카드 묶음이 아닌 원본·검색 전·상대 필터 기준이다", () => {
    assert.deepEqual(countByListShareView(filterByDeal(items, "monthly")), { all: 4, network: 1, team: 3, private: 1 });
    assert.deepEqual(countByDealFilter(items.filter((p) => matchesListShareView(p, "team"))), { all: 4, sale: 0, jeonse: 1, monthly: 3 });
  });
  it("알림 대상이 거래와 공유 양쪽에 가리면 전체로 전환하고 거래·검색을 해제", () => {
    assert.deepEqual(planPropertyListReveal(items, "b", "private", "monthly", "없는 주소"), {
      share: "all", clearDeal: true, clearSearch: true,
    });
    assert.deepEqual(planPropertyListReveal(items, "b", "team", "monthly", "한빛"), {
      share: "team", clearDeal: true, clearSearch: false,
    });
  });
  it("이미 보이는 묶음 대상은 필터를 보존하며 접근 불가 ID는 해제하지 않는다", () => {
    assert.deepEqual(planPropertyListReveal(items, "a", "team", "monthly", "솔빛"), {
      share: "team", clearDeal: false, clearSearch: false,
    });
    assert.deepEqual(planPropertyListReveal(items, "a", "team", "monthly", "해솔"), {
      share: "team", clearDeal: false, clearSearch: true,
    });
    assert.equal(planPropertyListReveal(items, "unknown", "network", "sale", "x"), null);
  });
});
