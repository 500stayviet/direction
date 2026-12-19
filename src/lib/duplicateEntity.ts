import { onlyDigits } from "@/lib/format";
import { isBuildingType, isLandType } from "@/lib/constants";
import {
  composeRestAddress,
  composeUnitAddress,
  parseUnitFromFree,
} from "@/lib/propertyRoomNo";
import type {
  Customer,
  ListedProperty,
  PropertyUnitAddress,
  PropertyWithUnit,
} from "@/lib/types";

/** 전화번호가 내 고객 목록에 이미 있는지 (자기 자신 제외) */
export function findCustomerBySamePhone(
  phone: string,
  customers: Customer[],
  excludeId?: string
): Customer | undefined {
  const digits = onlyDigits(phone);
  if (digits.length < 9) return undefined;
  return customers.find(
    (c) =>
      c.id !== excludeId &&
      onlyDigits(c.phone) === digits &&
      onlyDigits(c.phone).length >= 9
  );
}

function normAddress(address: string): string {
  return address.trim().replace(/\s+/g, " ").toLowerCase();
}

function normRoomNo(roomNo: string): string {
  return roomNo.trim().replace(/\s+/g, " ").toLowerCase();
}

/** 주소+호실이 내 매물 목록에 이미 있는지 (자기 자신 제외) */
export function findPropertyBySameAddressRoom(
  address: string,
  roomNo: string,
  properties: ListedProperty[],
  excludeId?: string
): ListedProperty | undefined {
  const addr = normAddress(address);
  if (!addr) return undefined;
  const room = normRoomNo(roomNo);
  return properties.find(
    (p) =>
      p.id !== excludeId &&
      normAddress(p.address) === addr &&
      normRoomNo(composeRestAddress(p.buildingName, p.roomNo)) === room
  );
}

/**
 * 구조화 주소 기반 동일 호실 키.
 * 기본 주소 + 동 구분/식별자 + 지상·지하 + 호 식별자. 건물명·거래 조건·등록 계정은 쓰지 않는다.
 * 구조 데이터가 없거나, 동 정보가 불명확하거나, 호가 비어 있으면 null (비교 제외).
 */
export function unitAddressKey(
  address: string,
  unit?: PropertyUnitAddress
): string | null {
  if (!unit || unit.floorConflict) return null;
  const addr = normAddress(address ?? "");
  const ho = (unit.ho ?? "").replace(/\s+/g, "").toUpperCase();
  if (!addr || !ho) return null;
  let dongPart: string;
  if (unit.dongMode === "single") {
    dongPart = "-";
  } else if (unit.dongMode === "dong") {
    const dong = (unit.dong ?? "").replace(/\s+/g, "").toUpperCase();
    if (!dong) return null;
    dongPart = `D:${dong}`;
  } else {
    return null;
  }
  return [addr, dongPart, unit.floorKind === "basement" ? "B" : "A", ho].join("|");
}

/** 신규 매물끼리의 동일 호실 중복 후보 (자기 자신 제외, 구조 데이터 없는 행은 제외) */
export function findPropertyBySameUnit(
  address: string,
  unit: PropertyUnitAddress | undefined,
  properties: ListedProperty[],
  excludeId?: string
): ListedProperty | undefined {
  const key = unitAddressKey(address, unit);
  if (!key) return undefined;
  return properties.find(
    (p) =>
      p.id !== excludeId &&
      unitAddressKey(p.address, structuredUnitOf(p)) === key
  );
}

/**
 * 등록 중복 확인 — 구조 데이터가 있으면 새 키로, 없으면 기존 문자열 비교를 쓴다.
 * 새 키 비교 대상은 구조 데이터를 가진 매물뿐이다.
 */
export function findDuplicateProperty(
  draft: {
    address: string;
    buildingName?: string;
    roomNo?: string;
    unitAddress?: PropertyUnitAddress;
  },
  properties: ListedProperty[],
  excludeId?: string
): ListedProperty | undefined {
  if (draft.unitAddress) {
    return findPropertyBySameUnit(
      draft.address,
      draft.unitAddress,
      properties,
      excludeId
    );
  }
  return findPropertyBySameAddressRoom(
    draft.address,
    composeRestAddress(draft.buildingName, draft.roomNo),
    properties,
    excludeId
  );
}

/** 새 매물 등록과 방문 미리보기 모두 저장 대상인 구조 주소만 비교한다. */
export function findRegistrationDuplicate(property: PropertyWithUnit, listed: ListedProperty[]) {
  return findDuplicateProperty(
    { ...property, unitAddress: structuredUnitOf(property) },
    listed,
    property.id
  );
}

export type SameUnitGroup = {
  /** 구조 키 — 없으면 null (개별 항목) */
  key: string | null;
  items: ListedProperty[];
};

/**
 * 팀만 공유중 목록용 같은 호실 묶음 (UI 는 7-4).
 * 입력은 현재 조회할 수 있는 진행 중 매물 중 workspaceShared===true 이고 networkShared!==true 인
 * 행만 받는다. 키가 없는 행은 개별 항목으로 유지하고 입력 순서를 보존한다.
 */
export function groupTeamOnlyBySameUnit(
  properties: ListedProperty[]
): SameUnitGroup[] {
  const groups: SameUnitGroup[] = [];
  const byKey = new Map<string, SameUnitGroup>();
  for (const p of properties) {
    if (p.contractCompleted === true) continue;
    if (p.workspaceShared !== true || p.networkShared === true) continue;
    const key = unitAddressKey(p.address, structuredUnitOf(p));
    if (!key) {
      groups.push({ key: null, items: [p] });
      continue;
    }
    const found = byKey.get(key);
    if (found) {
      found.items.push(p);
    } else {
      const group: SameUnitGroup = { key, items: [p] };
      byKey.set(key, group);
      groups.push(group);
    }
  }
  return groups;
}

export type PropertyListEntry =
  | { kind: "single"; property: ListedProperty }
  | { kind: "group"; key: string; items: ListedProperty[] };

/**
 * 전체·팀 필터 목록 항목 — 팀만 공유 원본(협업 OFF)의 같은 호실만 묶고 협업 ON 원본은 개별로 둔다.
 * 입력 순서(최신순)를 유지하며 묶음은 첫 구성원 위치에 한 번만 나온다. 같은 원본은 한 번만 나온다.
 * 묶음은 구성원 하나라도 검색(matches)에 맞으면 보이고, 개별 항목은 자기 자신이 맞아야 한다.
 */
export function buildPropertyListEntries(
  active: ListedProperty[],
  matches: (p: ListedProperty) => boolean,
  opts: { group: boolean } = { group: true }
): PropertyListEntry[] {
  const groupOf = new Map<string, { key: string; items: ListedProperty[] }>();
  if (opts.group) {
    for (const g of groupTeamOnlyBySameUnit(active)) {
      if (g.items.length >= 2 && g.key) {
        const group = { key: g.key, items: g.items };
        for (const item of g.items) groupOf.set(item.id, group);
      }
    }
  }
  const emitted = new Set<string>();
  const seen = new Set<string>();
  const out: PropertyListEntry[] = [];
  for (const p of active) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const group = groupOf.get(p.id);
    if (group) {
      if (emitted.has(group.key)) continue;
      emitted.add(group.key);
      if (group.items.some(matches)) out.push({ kind: "group", key: group.key, items: group.items });
    } else if (matches(p)) {
      out.push({ kind: "single", property: p });
    }
  }
  return out;
}

/** 목록 항목(단일 카드·묶음 구성원)에 해당 원본 ID 가 실제로 표시되는지 */
export function listEntriesContain(entries: readonly PropertyListEntry[], id: string): boolean {
  return entries.some((e) =>
    e.kind === "group" ? e.items.some((p) => p.id === id) : e.property.id === id
  );
}

/** 토지·건물 전체는 기존 주소 흐름을 쓰므로 구조 주소를 저장·비교하지 않는다 */
export function structuredUnitOf(p: {
  roomType?: string | null;
  unitAddress?: PropertyUnitAddress;
}): PropertyUnitAddress | undefined {
  if (isLandType(p.roomType) || isBuildingType(p.roomType)) return undefined;
  return p.unitAddress;
}

/**
 * 자동 입력(메시지·음성·사진)이나 붙여넣기로 buildingName·roomNo 가 바뀐 초안을 구조 값과 맞춘다.
 * 이미 구조 값이 표시 문자열과 같으면 그대로 두고(사용자가 확정한 값 보존),
 * 다르면 자유 입력을 구조로 변환한다. 동이 없으면 `unset` — 사용자가 확인해야 한다.
 * 토지·건물 전체는 구조 값을 두지 않는다.
 */
export function syncUnitAddress<
  T extends {
    roomType?: string | null;
    buildingName?: string;
    roomNo?: string;
    unitAddress?: PropertyUnitAddress;
  },
>(p: T): T {
  if (isLandType(p.roomType) || isBuildingType(p.roomType)) {
    return p.unitAddress ? { ...p, unitAddress: undefined } : p;
  }
  const cur = p.unitAddress;
  if (cur) {
    const c = composeUnitAddress(cur);
    if (
      c.buildingName === (p.buildingName ?? "").trim() &&
      c.roomNo === (p.roomNo ?? "").trim()
    ) {
      return p;
    }
  }
  // 구조 변환 결과와 표시용 buildingName·roomNo 를 함께 갱신한다 (예: B101호 → 지하 101호)
  const unitAddress = parseUnitFromFree(p.buildingName, p.roomNo);
  return { ...p, ...composeUnitAddress(unitAddress), unitAddress };
}
