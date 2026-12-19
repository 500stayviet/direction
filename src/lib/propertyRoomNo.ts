import type { PropertyUnitAddress, UnitFloorKind } from "./types";

/** 목록의 지번/도로명 건물번호와 뒤에 붙은 레거시 상세 주소를 분리한다. */
function propertyListAddressParts(address?: string | null): { base: string; rest: string } {
  const normalized = (address ?? "").trim().replace(/\s+/g, " ");
  // 지역명 + 법정동·도로명 + 지번/건물번호. 숫자로 시작하는 건물동은 지역명으로 읽지 않는다.
  const match = normalized.match(/^((?:(?:서울|[가-힣]+(?:시|도|군|구))\s+)*[가-힣][가-힣0-9·]*(?:동|가|리|읍|면|로|길|구|군))\s*((?:산\s*)?\d+(?:\s*-\s*\d+)?)(?![\d-]|\s*(?:동|호))(?=$|[\s·,]|번지)/);
  if (!match) return { base: "", rest: "" };
  const prefix = match[1].trim();
  const number = match[2].replace(/\s*-\s*/g, "-");
  const rest = normalized.slice(match[0].length).replace(/^번지(?=\s|$)/, "").replace(/^[\s·,]+/, "").trim();
  return { base: `${prefix} ${number}`, rest };
}

/** 네비 목적지는 지번(또는 도로명 건물번호)까지만 유지한다. */
export function propertyListBaseAddress(address?: string | null): string {
  return propertyListAddressParts(address).base;
}

/** 매물 동·호실 문자열을 건물동 / 호수로 나눈다 */
export function splitPropertyRoomNo(roomNo: string): { dong: string; ho: string } {
  const text = (roomNo ?? "").trim();
  if (!text) return { dong: "", ho: "" };
  const dongHo = text.match(/^(\d+)\s*동(?:\s*(\d+)\s*호)?$/);
  if (dongHo) return { dong: dongHo[1] ?? "", ho: dongHo[2] ?? "" };
  const dongRest = text.match(/^(\d+)\s*동\s+(.+)$/);
  if (dongRest) {
    return {
      dong: dongRest[1] ?? "",
      ho: (dongRest[2] ?? "").replace(/\s*호$/, "").trim(),
    };
  }
  const hoOnly = text.match(/^(\d+)\s*호$/);
  if (hoOnly) return { dong: "", ho: hoOnly[1] ?? "" };
  return { dong: "", ho: text.replace(/\s*호$/, "").trim() };
}

/** 나머지주소 roomNo에 호(또는 층+호)가 포함됐는지 */
export function restAddressRoomNoHasHo(roomNo?: string): boolean {
  const text = (roomNo ?? "").trim();
  if (!text) return false;
  const compact = text.replace(/\s+/g, "");
  if (/\d+호/.test(compact)) return true;
  if (/\d+\s*층\s*\d+/.test(text)) return true;
  const { ho } = splitPropertyRoomNo(text);
  return Boolean(ho);
}

/** 동만 있고 호는 아직 없는 상태 */
export function restAddressRoomNoHasDongOnly(roomNo?: string): boolean {
  const text = (roomNo ?? "").trim();
  if (!text) return false;
  if (!/\d+\s*동/.test(text.replace(/\s+/g, ""))) return false;
  return !restAddressRoomNoHasHo(text);
}

export function composePropertyRoomNo(dong: string, ho: string): string {
  const d = dong.replace(/\D/g, "");
  const hRaw = ho.trim().replace(/\s*호$/, "");
  const hDigits = hRaw.replace(/\D/g, "");
  const h = hDigits && hDigits === hRaw.replace(/\s/g, "") ? hDigits : hRaw;
  if (d && h) return `${d}동 ${h}${/\d$/.test(h) ? "호" : ""}`;
  if (d) return `${d}동`;
  if (h) return /\d$/.test(h) ? `${h}호` : h;
  return "";
}

function composeDongHo(dong: string, ho: string): string {
  if (dong && ho) return `${dong}동 ${ho}호`;
  if (dong) return `${dong}동`;
  if (ho) return `${ho}호`;
  return "";
}

const TRAILING_ROOM_RE =
  /(?:\d+\s*동(?:\s*\d+\s*호)?|\d+\s*층\s+\d+\s*호|\d+\s*호)$/;

/** 나머지 주소 한 줄. 건물명이 roomNo 앞에 이미 있으면 중복하지 않는다. */
export function composeRestAddress(
  buildingName?: string,
  roomNo?: string
): string {
  const name = (buildingName ?? "").trim();
  const room = (roomNo ?? "").trim();
  if (!name) return room;
  if (!room) return name;
  if (room.startsWith(name)) return room;
  return `${name} ${room}`;
}

/**
 * 나머지 주소 → 건물명 / 동·호.
 * 동·호가 없으면 전체를 건물명으로 둔다.
 */
export function splitRestAddress(text: string): {
  buildingName: string;
  roomNo: string;
} {
  const formatted = formatRoomNoHo(text);
  if (!formatted) return { buildingName: "", roomNo: "" };
  const m = formatted.match(TRAILING_ROOM_RE);
  if (!m || m.index == null) {
    return { buildingName: formatted, roomNo: "" };
  }
  return {
    buildingName: formatted.slice(0, m.index).trim(),
    roomNo: formatted.slice(m.index).trim(),
  };
}

/**
 * 건물명 동 호실 칸 정규화.
 * 앞 건물명은 두고, 101-101 / 101/101 / 101 101호 → 101동 101호.
 * 숫자만이면 호. 이미 동·호가 있으면 중복으로 붙이지 않는다.
 */
export function formatRoomNoHo(roomNo: string): string {
  const text = (roomNo ?? "").trim().replace(/\s+/g, " ");
  if (!text) return "";

  const rest = text
    .replace(/(\d)\s*동(?:\s*동)+/g, "$1동")
    .replace(/(\d)\s*호(?:\s*호)+/g, "$1호");

  const rules: Array<{
    re: RegExp;
    parts: (m: RegExpMatchArray) => { dong: string; ho: string };
  }> = [
    {
      re: /(\d+)\s*동\s*[-/／]?\s*(\d+)\s*호?\s*$/,
      parts: (m) => ({ dong: m[1] ?? "", ho: m[2] ?? "" }),
    },
    {
      re: /(\d+)\s*[-/／−–—]\s*(\d+)\s*호?\s*$/,
      parts: (m) => ({ dong: m[1] ?? "", ho: m[2] ?? "" }),
    },
    {
      re: /(\d+)\s+(\d+)\s*호?\s*$/,
      parts: (m) => ({ dong: m[1] ?? "", ho: m[2] ?? "" }),
    },
    {
      re: /(\d+)\s*동\s*$/,
      parts: (m) => ({ dong: m[1] ?? "", ho: "" }),
    },
    {
      re: /(\d+)\s*호\s*$/,
      parts: (m) => ({ dong: "", ho: m[1] ?? "" }),
    },
    {
      re: /(\d+)\s*$/,
      parts: (m) => ({ dong: "", ho: m[1] ?? "" }),
    },
  ];

  for (const rule of rules) {
    const m = rest.match(rule.re);
    if (!m || m.index == null) continue;
    const prefix = rest.slice(0, m.index).trim();
    const room = composeDongHo(rule.parts(m).dong, rule.parts(m).ho);
    return [prefix, room].filter(Boolean).join(" ");
  }
  return rest;
}

export function formatPropertyPlaceLine(p: {
  buildingName?: string;
  roomNo?: string;
}): string {
  return composeRestAddress(p.buildingName, p.roomNo);
}

/** 내/팀 매물의 별도 건물명·동호수 표시. 구조 주소 우선, 레거시는 저장된 값만 사용한다. */
export function propertyListPlaceLine(p: {
  address?: string | null;
  buildingName?: string;
  roomNo?: string;
  unitAddress?: PropertyUnitAddress;
}): string {
  if (p.unitAddress) {
    const unit = { ...defaultUnitAddress(), ...p.unitAddress, buildingName: p.unitAddress.buildingName ?? "" };
    const parts = composeUnitAddress(unit);
    return [parts.buildingName, parts.roomNo].filter(Boolean).join(" · ");
  }
  const name = (p.buildingName ?? "").trim();
  const rawRoom = (p.roomNo ?? "").trim();
  // 레거시 roomNo에 건물명이 함께 있으면 중복 표기하지 않는다.
  const room = name && rawRoom.startsWith(name) ? rawRoom.slice(name.length).trim() : rawRoom;
  const line = [name, formatRoomNoHo(room)].filter(Boolean).join(" · ");
  return line || propertyListAddressParts(p.address).rest;
}

export interface PropertyAddressView {
  /** 지번·건물번호까지의 기본 주소(지도 인자). 확정할 수 없으면 원문 그대로 */
  base: string;
  /** 건물명·동·호 한 번씩. 없으면 "" */
  detail: string;
  /** base + detail 표시용 한 줄 */
  display: string;
}

const noSpace = (s: string) => s.replace(/\s+/g, "");

/**
 * 표시용 기본 주소·세부(건물명·동·호)를 한 규칙으로 계산한다. 저장 값은 바꾸지 않는다.
 * 중복은 주소 문자열 includes가 아니라 같은 건물명·동·호 토큰 비교로 판단한다(301 = 301호, 301-7·1301호·301동은 별개).
 * 통합 주소에서 지번을 확정할 수 없으면 원문을 base로 두고, 끝의 동·호 단어가 세부와 같을 때만 세부에서 뺀다.
 */
export function propertyAddressView(p: {
  address?: string | null;
  buildingName?: string;
  roomNo?: string;
  unitAddress?: PropertyUnitAddress;
}): PropertyAddressView {
  const full = (p.address ?? "").trim().replace(/\s+/g, " ");
  const parts = propertyListAddressParts(full);
  const base = parts.base || full;
  const buildings: string[] = [];
  let dong = "";
  let ho = "";
  let basement = false;
  // 구조화 주소가 명시한 건물명/동/호/없음은 잠그고, 이후 구버전 값은 누락된 항목만 채운다.
  let lockBuilding = false;
  let lockDong = false;
  let lockHo = false;
  const addBuilding = (raw: string) => {
    const b = raw.trim();
    if (lockBuilding) return;
    if (b && !buildings.some((x) => noSpace(x) === noSpace(b))) buildings.push(b);
  };
  /** 건물명·동·(지하)호가 섞인 문자열을 읽어 토큰별로 한 번씩만 모은다. */
  const addDetail = (raw: string) => {
    // B101호 → 지하 101호 (건물명 뒤 영문 B로 읽어 "B 101호"가 되지 않게)
    let text = formatRoomNoHo((raw ?? "").replace(/(^|\s)B(?=\d)/i, "$1지하 "));
    // 이미 모은 건물명이 앞에 붙어 있으면 떼어 내 중복을 막는다.
    for (const b of [...buildings].sort((a, c) => c.length - a.length)) {
      if (text === b) return;
      if (text.startsWith(`${b} `)) {
        text = text.slice(b.length).trim();
        break;
      }
    }
    if (!text) return;
    const m = text.match(/^(.*?)\s*(?:([0-9A-Za-z]+)\s*동\s*)?(지하\s*)?(\d+)\s*호\s*$/i);
    if (m) {
      addBuilding(m[1] ?? "");
      if (m[2] && !dong && !lockDong) dong = m[2].toUpperCase();
      if (m[4] && !ho && !lockHo) {
        ho = m[4];
        basement = Boolean(m[3]);
      }
      return;
    }
    const d = text.match(/^(.*?)\s*([0-9A-Za-z]+)\s*동\s*$/);
    if (d) {
      addBuilding(d[1] ?? "");
      if (!dong && !lockDong) dong = (d[2] ?? "").toUpperCase();
      return;
    }
    addBuilding(text);
  };
  if (p.unitAddress && unitAddressHasContent(p.unitAddress)) {
    const u = composeUnitAddress({ ...defaultUnitAddress(), ...p.unitAddress, buildingName: p.unitAddress.buildingName ?? "" });
    addBuilding(u.buildingName);
    addDetail(u.roomNo);
    const un = p.unitAddress;
    lockBuilding = Boolean(un.buildingNameNone || (un.buildingName ?? "").trim());
    lockDong = un.dongMode === "single" || Boolean((un.dong ?? "").trim());
    lockHo = Boolean((un.ho ?? "").trim());
  }
  addBuilding(p.buildingName ?? "");
  addDetail(p.roomNo ?? "");
  if (parts.rest) addDetail(parts.rest);
  let room = [dong ? `${dong}동` : "", ho ? `${basement ? "지하 " : ""}${ho}호` : ""].filter(Boolean).join(" ");
  let names = buildings;
  if (!parts.base && full) {
    // 지번을 확정하지 못한 원문: 끝에 이미 적힌 단어와 같은 세부만 생략
    const words = new Set(full.split(" "));
    names = buildings.filter((b) => !words.has(b));
    const roomWords = [dong ? `${dong}동` : "", ho ? `${ho}호` : ""].filter(Boolean);
    if (roomWords.length && roomWords.every((w) => words.has(w))) room = "";
  }
  const detail = [...names, room].filter(Boolean).join(" ");
  return { base, detail, display: [base, detail].filter(Boolean).join(" ") };
}

// ---------------------------------------------------------------------------
// 구조화 주소 (건물명·동·지상/지하·호) — 신규 입력 전용
// ---------------------------------------------------------------------------

/**
 * 신규 직접 입력 기본값 — 건물명 없음 OFF, 동 없음 OFF(동 입력칸 표시), 호 지상.
 * 동을 입력하지 않으면 `동 없음`을 직접 선택해야 한다(validateUnitAddress). 건물명·호는 선택 입력.
 */
export function defaultUnitAddress(): PropertyUnitAddress {
  return {
    buildingNameNone: false,
    buildingName: "",
    dongMode: "dong",
    dong: "",
    floorKind: "above",
    ho: "",
  };
}

/**
 * 구조 주소에 사용자가 실제로 넣은 값이 있는지 — 빈 기본 구조를 기존 입력값으로 오인하지 않기 위한 판정.
 * 토글(없음 선택)만으로는 값으로 보지 않는다. 동 미확인(unset)·지하·충돌은 값이 있는 것으로 본다.
 */
export function unitAddressHasContent(unit: PropertyUnitAddress | undefined): boolean {
  if (!unit) return false;
  return Boolean(
    (unit.ho ?? "").trim() ||
      (unit.buildingName ?? "").trim() ||
      (unit.dong ?? "").trim() ||
      unit.floorKind === "basement" ||
      unit.floorConflict ||
      unit.dongMode === "unset"
  );
}

/** `101동`·`A동`·` a 동 ` → `101`·`A` */
export function normalizeDongId(raw: string): string {
  return (raw ?? "")
    .replace(/\s+/g, "")
    .replace(/동+$/, "")
    .toUpperCase();
}

/**
 * 호 입력 정규화. `101호`→`101`, `B101호`·`지하101`→ 지하 101.
 * 선택(`selected`)과 입력의 지하 표기가 충돌하면 conflict (사용자가 직접 지하/지상을
 * 고른 경우에만 — 기본값 지상은 충돌로 보지 않고 입력의 지하 표기를 따른다).
 */
export function normalizeHoInput(
  raw: string,
  selected: UnitFloorKind,
  explicitSelection = false
): { ho: string; floorKind: UnitFloorKind; conflict: boolean } {
  let text = (raw ?? "").replace(/\s+/g, "").replace(/호+$/, "");
  const hint = text.match(/^(?:지하|B)(\d.*)$/i);
  if (hint) text = hint[1] ?? "";
  const ho = text.toUpperCase();
  if (hint) {
    return {
      ho,
      floorKind: "basement",
      conflict: explicitSelection && selected === "above",
    };
  }
  return { ho, floorKind: selected, conflict: false };
}

/** 표시용 buildingName·roomNo — 기존 카드·상세·공유 텍스트 호환 */
export function composeUnitAddress(unit: PropertyUnitAddress): {
  buildingName: string;
  roomNo: string;
} {
  const buildingName = unit.buildingNameNone ? "" : unit.buildingName.trim();
  const dongPart =
    unit.dongMode === "dong" && unit.dong ? `${unit.dong}동` : "";
  const hoPart = unit.ho
    ? unit.floorKind === "basement"
      ? `지하 ${unit.ho}호`
      : `${unit.ho}호`
    : "";
  return { buildingName, roomNo: [dongPart, hoPart].filter(Boolean).join(" ") };
}

/**
 * 자유 입력(붙여넣기·인테이크)으로 채워진 buildingName·roomNo → 구조 값.
 * 동을 알 수 없으면 `unset` 으로 두어 사용자가 단일 건물 확인 또는 동 입력을 하게 한다.
 */
export function parseUnitFromFree(
  buildingName?: string,
  roomNo?: string
): PropertyUnitAddress {
  const name = (buildingName ?? "").trim();
  const room = (roomNo ?? "").trim().replace(/\s+/g, " ");
  // 자유 입력(붙여넣기·인테이크)에 호실 정보가 없으면 기존처럼 단일 건물로 시작한다(신규 직접 입력 기본값과 별개)
  const base: PropertyUnitAddress = {
    ...defaultUnitAddress(),
    buildingNameNone: !name,
    buildingName: name,
    dongMode: "single",
  };
  if (!room) return base;
  const dongMatch = room.match(/^([0-9A-Za-z]+)\s*동\s*(.*)$/);
  const dong = dongMatch ? normalizeDongId(dongMatch[1] ?? "") : "";
  const hoRaw = dongMatch ? (dongMatch[2] ?? "") : room;
  const ho = normalizeHoInput(hoRaw, "above");
  return {
    ...base,
    dongMode: dong ? "dong" : "unset",
    dong,
    floorKind: ho.floorKind,
    ho: ho.ho,
  };
}

/**
 * 구조 값 → 저장 전 오류 문구 (없으면 null).
 * 동 입력을 연 채 비어 있으면 단일 건물로 저장하지 않고, 지상/지하 충돌은 해결 전까지 막는다.
 * required 면 구조 값 자체가 없는 경우도 오류다 (신규 등록 대상).
 */
export function validateUnitAddress(
  unit?: PropertyUnitAddress,
  opts: { required?: boolean } = {}
): string | null {
  if (!unit) return opts.required ? "주소의 동·호를 확인해 주세요." : null;
  if (unit.dongMode === "dong" && !unit.dong.trim()) {
    return "동을 입력하거나 단일 건물(동 없음)을 선택해 주세요.";
  }
  if (unit.dongMode === "unset") {
    return "동을 입력하거나 단일 건물(동 없음)을 선택해 주세요.";
  }
  if (unit.floorConflict) {
    return "호에 지하 표기가 있어요. 지상/지하 선택과 호 입력을 맞춰 주세요.";
  }
  return null;
}
