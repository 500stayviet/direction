/**
 * 비서가 다루는 매물 입력 칸의 "항목 목록". 조회·채우기·"어떻게 입력해?" 답이 모두 이 목록 하나를 본다.
 * - 칸 유무·값 유무 판단은 앱의 기존 규칙을 그대로 쓴다(새로 만들지 않는다): needsMaintenanceFee, propertyListConditions, formatParkingFeeText.
 * - 값은 규칙이 읽는다(AI 사용 안 함). 채우기(fillable)가 true 인 칸만 parse/apply/show 를 가진다.
 * - 항목을 늘릴 때는 여기에 한 줄을 더하고, 말에서 알아보는 규칙(match)을 정한다. 순서가 곧 말 알아보기 우선순위다.
 */
import {
  bathroomCountOptionsForType,
  canIncludeParkingInMaintenance,
  isBuildingType,
  isLandType,
  normalizeBuildingKind,
  needsMaintenanceFee,
  needsRoomBathCounts,
  normalizeUnitCounts,
  pruneUnitCountsForKind,
  unitKeysForBuildingKind,
  propertySkipsElevatorSelection,
  roomCountOptionsForType,
} from "@/lib/constants";
import { LAND_CATEGORIES, landUseZonesForCategory, needsLandUseZone, pruneLandUseForCategory } from "@/lib/landCategories";
import { formatDisplayDate, isoFollowingMonthDay, isoFromMonthDay, isoFromYearMonthDay, toISODate } from "@/lib/date";
import { formatBuildingParking, formatMoney, formatMoveInRange, formatParkingFeeText, formatPhone, isTalkPhoneComplete, toKrPhoneDigits } from "@/lib/format";
import { spokenPhoneDigits } from "@/lib/aiAssistantAi";
import { propertyListConditions } from "@/lib/listCardPresentation";
import type { ListedProperty, Property } from "@/lib/types";

export type FieldId =
  | "price"
  | "deposit"
  | "monthlyRent"
  | "maintenance"
  | "address"
  | "partnerPhone"
  | "elevator"
  | "parking"
  | "parkingFee"
  | "loan"
  | "insurance"
  | "moveIn"
  | "usableArea"
  | "roomCount"
  | "bathroomCount"
  | "partnerName"
  | "partnerDong"
  | "tenantPhone"
  | "landlordPhone"
  | "memo"
  | "landCategory"
  | "landUse"
  | "landArea"
  | "buildingKind"
  | "floors"
  | "buildingArea"
  | "parkingSpaces"
  | "unitCounts";

/** 한 칸의 상태: has 값 있음, empty 칸은 있고 값이 없음, noSlot 이 매물 종류에는 칸이 없음, notPartner 공동중개가 아님 */
export type FieldState = "has" | "empty" | "noSlot" | "notPartner";

/** 관리비가 이 값(만원)을 넘으면 오타일 수 있어 한 번 되묻는다. 이보다 훨씬 큰 값은 읽지 않는다 */
export const FEE_ASK_ABOVE = 100;
export const FEE_MAX = 1000;

export type FieldDef = {
  id: FieldId;
  /** 말할 때 쓰는 이름 */
  label: string;
  /** 정규화한 문장(공백·기호 없음)에서 이 칸을 말했는지. 목록 앞쪽이 먼저 맞는다 */
  match: RegExp;
  /** 입력 예시(값을 묻거나 입력 방법을 물을 때 보여 준다) */
  example: string;
  /** "어떻게 입력해?"에 대한 답 */
  howTo: string;
  /** 비어 있을 때 말로 채울 수 있는지 */
  fillable: boolean;
  /** 칸 상태. 없으면 값 읽기 쪽이 따로 판단한다 */
  state?: (p: Property) => FieldState;
  /** 말한 값 읽기(채우기). 못 읽으면 null */
  parse?: (raw: string) => number | string | null;
  /** 비어 있는 칸에 값을 넣은 사본 */
  apply?: <T extends Property>(p: T, value: number | string) => T;
  /** 확인 문장에 적는 값 */
  show?: (value: number | string) => string;
  /** 값을 말해 달라는 문장 */
  ask?: string;
  /** 이미 값이 있는 칸을 바꿀 때의 값 넣기(없으면 apply 를 쓴다). 메모는 덮어쓰지 않고 덧붙인다 */
  change?: <T extends Property>(p: T, value: number | string) => T;
  /** 읽은 값을 이 매물에는 넣을 수 없을 때 이유(없으면 null). 이유가 있으면 저장하지 않고 다시 묻는다 */
  rejects?: (p: Property, value: number | string) => string | null;
  /** 눌러서 답하는 버튼(누르면 그 글자를 말한 것과 같다) */
  choices?: string[];
};

const hasNum = (v: unknown) => v !== undefined && v !== null && !Number.isNaN(v as number);
const digitsOf = (s: string | undefined) => (s ?? "").replace(/\D/g, "");

/** 매물 목록 카드가 쓰는 조건 줄(대출·보증보험·주차·엘베)에서 한 칸의 상태를 읽는다. 줄이 없으면 그 종류에는 칸이 없다 */
function conditionState(label: "엘베" | "주차" | "대출" | "보증보험"): (p: Property) => FieldState {
  return (p) => {
    const row = propertyListConditions(p as ListedProperty).flat().find((c) => c.label === label);
    if (!row) return "noSlot";
    if (row.value !== "미입력") return "has";
    // 등록 화면이 이 유형에서 엘리베이터를 묻지 않으면(아파트·오피스텔) 채우자고 하지 않는다
    if (label === "엘베" && propertySkipsElevatorSelection(p.roomType)) return "noSlot";
    return "empty";
  };
}

/** "있어요/없어요/가능/불가/돼요/안 돼요"를 유·무로 읽는다. 부정이 먼저다("불가능"은 무). 못 읽으면 null */
export function parseYesNoInput(raw: string): "유" | "무" | null {
  const t = raw.replace(/[\s.!?~,]+/g, "");
  if (!t) return null;
  if (/(없|불가|안돼|안되|못|아니|무$|^무$|^no)/i.test(t)) return "무";
  if (/(있|가능|돼|됩니다|됨|유$|^유$|네|응|예$|맞|^ok|^yes)/i.test(t)) return "유";
  return null;
}

const KOR_DIGIT: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
/** "오백", "삼십오", "육"을 숫자로 */
function korNumber(t: string): number | null {
  const m = t.match(/^(?:(일|이|삼|사|오|육|칠|팔|구)?백)?(?:(일|이|삼|사|오|육|칠|팔|구)?십)?(일|이|삼|사|오|육|칠|팔|구)?$/);
  if (!m || !m[0]) return null;
  const hundreds = /백/.test(m[0]) ? (m[1] ? KOR_DIGIT[m[1]]! : 1) : 0;
  const tens = /십/.test(m[0]) ? (m[2] ? KOR_DIGIT[m[2]]! : 1) : 0;
  return hundreds * 100 + tens * 10 + (m[3] ? KOR_DIGIT[m[3]]! : 0);
}

/** 금액 말을 만원 단위 숫자로. "한 6만원쯤", "육만 원 정도", "5만5천원", "60000원", "없어요(0)" 를 읽는다. 단위 없는 숫자·너무 큰 값은 null */
export function parseManwonInput(raw: string, opts: { zeroWords?: boolean; max?: number } = {}): number | null {
  const max = opts.max ?? FEE_MAX;
  const t = raw.replace(/[\s,]+/g, "").replace(/(?:정도|쯤|가량|대략|약|한|이요|이에요|예요|입니다|요)+/g, "");
  if (!t) return null;
  if (opts.zeroWords !== false && /^(?:관리비|주차비)?(?:없어|없음|없는데|없습니다|무료|0원?|영원|0만원?)$/.test(t)) return 0;
  const cap = (n: number) => (n <= max ? n : null);
  const manCheon = t.match(/(\d+)만(\d)천/);
  if (manCheon) return cap(Number(manCheon[1]) + Number(manCheon[2]) / 10);
  if (/천/.test(t)) return null;
  const man = t.match(/(\d+(?:\.\d+)?)만원?/);
  if (man) return cap(Number(man[1]));
  const won = t.match(/(\d{4,})원/);
  if (won) return cap(Number(won[1]) / 10000);
  const kor = t.match(/([일이삼사오육칠팔구십백]+)만원?/);
  if (kor) {
    const n = korNumber(kor[1]!);
    return n === null || n === 0 ? null : cap(n);
  }
  return null;
}


/** 관리비 포함 내역 말(등록 화면의 선택지와 같은 이름) */
const INCLUDE_WORDS: [string, RegExp][] = [
  ["인터넷", /인터넷|와이파이|wifi/gi],
  ["TV", /티비|텔레비전|유선|tv/gi],
  ["수도", /수도|물값/g],
  ["가스", /가스/g],
  ["전기", /전기/g],
  ["청소", /청소/g],
  ["주차", /주차/g],
];

/**
 * "6만원", "6만원 인터넷·수도 포함", "없어요"를 읽는다. 값은 금액만이면 숫자, 포함 내역이 있으면 "6|인터넷,수도".
 * 관리비가 0이면 포함 내역은 없다. 못 읽으면 null.
 */
export function parseMaintenanceInput(raw: string): number | string | null {
  // "주차 가능"처럼 주차 말이 그냥 섞인 경우와 구분하려고 주차는 "포함"과 함께 말했을 때만 포함 내역으로 본다
  const parkingIncluded = /주차(?:비)?\s*(?:도\s*)?포함|포함[^,]*주차/.test(raw);
  const items = INCLUDE_WORDS.filter(([name, re]) => (name !== "주차" || parkingIncluded) && new RegExp(re.source, re.flags).test(raw)).map(([name]) => name);
  let rest = raw;
  for (const [, re] of INCLUDE_WORDS) rest = rest.replace(new RegExp(re.source, re.flags), " ");
  rest = rest.replace(/포함(?:돼|되어|됩니다|이에요|해요|임|내역)?|내역|및|이랑|랑|하고|[·,/]/g, " ");
  const fee = parseManwonInput(rest);
  if (fee === null) return null;
  if (fee === 0 || items.length === 0) return fee;
  return `${fee}|${items.join(",")}`;
}
const maintenanceParts = (value: number | string): { fee: number; items: string[] } => {
  const [fee, items] = String(value).split("|");
  return { fee: Number(fee), items: (items ?? "").split(",").filter(Boolean) };
};
/** 관리비에 넣을 수 있는 포함 내역(주차는 주차가 되는 주거 매물만) */
const withIncludes = <T extends Property>(p: T, value: number | string): T => {
  const { fee, items } = maintenanceParts(value);
  const allowed = items.filter((i) => i !== "주차" || (p.parkingType === "유" && canIncludeParkingInMaintenance({ ...p, maintenanceFee: fee })));
  return { ...p, maintenanceFee: fee, ...(fee > 0 ? { maintenanceIncludes: allowed.length ? allowed : p.maintenanceIncludes } : { maintenanceIncludes: [] }) };
};

const KOR_COUNT: Record<string, number> = { 한: 1, 하나: 1, 일: 1, 두: 2, 둘: 2, 이: 2, 세: 3, 셋: 3, 삼: 3, 네: 4, 넷: 4, 사: 4, 다섯: 5, 오: 5, 여섯: 6, 육: 6, 일곱: 7, 칠: 7, 여덟: 8, 팔: 8 };
/** "3개", "세 개", "두개요", "2"를 개수로. 못 읽으면 null */
export function parseCountInput(raw: string): number | null {
  const t = raw.replace(/[\s.!?~,]+/g, "").replace(/(?:이에요|예요|입니다|이요|요)$/, "");
  const m = t.match(/^(\d{1,2}|한|하나|일|두|둘|이|세|셋|삼|네|넷|사|다섯|오|여섯|육|일곱|칠|여덟|팔)(?:개|칸)?$/);
  if (!m) return null;
  const n = /^\d/.test(m[1]!) ? Number(m[1]) : KOR_COUNT[m[1]!];
  return n && n > 0 ? n : null;
}

/** 평 또는 ㎡로 말한 면적을 평으로(소수 첫째 자리). "12평", "40㎡". 단위 없으면 null */
export function parseAreaInput(raw: string): number | null {
  const t = raw.replace(/[\s,]+/g, "");
  const py = t.match(/(\d+(?:\.\d+)?)평/);
  const m2 = t.match(/(\d+(?:\.\d+)?)(?:㎡|m2|m²|제곱미터|평방미터)/i);
  const n = py ? Number(py[1]) : m2 ? Math.round((Number(m2[1]) / 3.3058) * 10) / 10 : null;
  return n !== null && n > 0 && n <= 1000 ? n : null;
}

/** 금액 말을 만원 단위 숫자로("1억5천", "5천만원", "3억", "오백만원", "5만5천원", "60000원"). 단위 없는 숫자·0·상한 초과는 null */
export function parseMoneyInput(raw: string, opts: { max?: number } = {}): number | null {
  const max = opts.max ?? 1_000_000;
  let t = raw.replace(/[\s,]+/g, "").replace(/한(?=\d)/g, "").replace(/(?:정도|쯤|가량|대략|약|이에요|예요|입니다|이요|요)+/g, "");
  t = t.replace(/(?<!\d)([일이삼사오육칠팔구십백]+)(?=억|천|만)/g, (m) => String(korNumber(m) ?? m));
  t = t.replace(/(^|[^\d.])천/g, (_m, a: string) => `${a}1천`);
  const hadWon = /원$/.test(t);
  t = t.replace(/원$/, "");
  if (!t) return null;
  let total = 0;
  const eok = t.match(/^(\d+(?:\.\d+)?)억/);
  if (eok) {
    total += Number(eok[1]) * 10000;
    t = t.slice(eok[0].length);
  }
  let m: RegExpMatchArray | null;
  if (!t) {
    if (!eok) return null;
  } else if ((m = t.match(/^(\d+)천(?:(\d+)백)?만?$/))) total += Number(m[1]) * 1000 + Number(m[2] ?? 0) * 100;
  else if ((m = t.match(/^(\d+)백만?$/))) total += Number(m[1]) * 100;
  else if ((m = t.match(/^(\d+(?:\.\d+)?)만(?:(\d)천)?$/))) total += Number(m[1]) + (m[2] ? Number(m[2]) / 10 : 0);
  else if (hadWon && (m = t.match(/^(\d{4,})$/))) total += Number(m[1]) / 10000;
  else return null;
  return total > 0 && total <= max ? Math.round(total * 10) / 10 : null;
}

/** 전화번호 말을 숫자로(형식 검사는 앱의 isTalkPhoneComplete). 못 읽으면 null */
export function parsePhoneInput(said: string): string | null {
  const raw = spokenPhoneDigits(said);
  if (!/\d/.test(raw)) return null;
  const digits = toKrPhoneDigits(raw.replace(/[\s,]+/g, ""));
  return isTalkPhoneComplete(digits) ? digits : null;
}

/** 짧은 글(상호 등). 말끝 군더더기를 떼고 1~max자만 받는다. 숫자만 있는 말은 받지 않는다 */
function parseShortText(raw: string, max: number): string | null {
  const t = raw.trim().replace(/\s*(?:이에요|예요|입니다|이요|이야|요)[.!]?$/, "").replace(/[.!]+$/, "").trim();
  return t.length >= 1 && t.length <= max && !/^[\d\s\-]+$/.test(t) ? t : null;
}

const phoneText = (p: Property, key: "tenantPhone" | "landlordPhone") => digitsOf(p[key]);
const OWN_CONTACT_STATE = (key: "tenantPhone" | "landlordPhone") => (p: Property): FieldState =>
  p.hasPartnerAgency ? "noSlot" : phoneText(p, key).length > 0 ? "has" : "empty";

const CATEGORY_ALIAS: Record<string, string> = { 대지: "대", 논: "답", 밭: "전", 과수: "과수원", 목장: "목장용지", 공장: "공장용지", 학교: "학교용지", 창고: "창고용지", 주유소: "주유소용지", 종교: "종교용지" };
/** "임야예요", "지목은 대", "논" 같은 말에서 지목 하나(앱의 지목 목록 그대로). 못 읽으면 null */
export function parseLandCategory(raw: string): string | null {
  const t = raw.replace(/[\s.!?~,]+/g, "").replace(/^지목(?:은|는|이)?/, "").replace(/(?:이에요|예요|입니다|이요|이야|요)$/, "");
  if ((LAND_CATEGORIES as readonly string[]).includes(t)) return t;
  return CATEGORY_ALIAS[t] ?? null;
}

const ALL_ZONES = [...new Set(LAND_CATEGORIES.flatMap((c) => landUseZonesForCategory(c)))];
/** "일반상업", "2종일반주거"에서 용도지역 하나(가장 긴 이름 먼저). 못 읽으면 null */
function parseLandZone(raw: string): string | null {
  const t = raw.replace(/[\s.!?~,]+/g, "");
  const hit = [...ALL_ZONES].sort((a, b) => b.length - a.length).find((z) => t.includes(z.replace(/^제/, "")));
  return hit ?? null;
}
const isLand = (p: Property) => isLandType(p.roomType);

const isBuilding = (p: Property) => isBuildingType(p.roomType);

/** 건물 종류 말: "다세대", "상가주택", "다중주택", "근생". 못 읽으면 null */
export function parseBuildingKind(raw: string): string | null {
  const t = raw.replace(/[\s.!?~,]+/g, "");
  if (/상가주택|다가구/.test(t)) return "상가주택(다가구)";
  if (/다세대/.test(t)) return "다세대주택";
  if (/다중|단독/.test(t)) return "단독주택(다중주택)";
  if (/근생|근린생활/.test(t)) return "근생건물";
  return null;
}

/** "지하 1층 지상 5층", "5층", "지하는 없고 지상 4층"을 "지하|지상"으로. 지상 층수가 없으면 null */
function parseFloors(raw: string): string | null {
  const t = raw.replace(/[\s.!?~,]+/g, "");
  const above = t.match(/지상(\d{1,2})층?/) ?? t.match(/^(\d{1,2})층(?:이에요|예요|입니다|이요|요)?$/);
  if (!above) return null;
  const a = Number(above[1]);
  const bm = t.match(/지하(\d{1,2})층?/);
  const b = bm ? Number(bm[1]) : /지하(?:는|가|층)?(?:없|0)/.test(t) ? 0 : null;
  if (a < 1 || a > 99 || (b !== null && b > 20)) return null;
  return `${b ?? ""}|${a}`;
}

/** 주차 대수 말: "지상 5대 지하 10대", "5대", "없어요". "지상|지하"로(없으면 "0|0") */
function parseParkingSpaces(raw: string): string | null {
  const t = raw.replace(/[\s.!?~,]+/g, "");
  if (/^(?:없|없어요|없음|불가|0대?)/.test(t)) return "0|0";
  const a = t.match(/지상(\d{1,3})대?/);
  const b = t.match(/지하(\d{1,3})대?/);
  const only = !a && !b ? t.match(/^(\d{1,3})대?(?:이에요|예요|입니다|이요|요)?$/) : null;
  const above = a ? Number(a[1]) : only ? Number(only[1]) : 0;
  const base = b ? Number(b[1]) : 0;
  return above + base > 0 ? `${above || ""}|${base || ""}` : null;
}

const UNIT_KEYS_ALL = ["원룸", "투룸", "3룸+", "상가", "사무실"] as const;
const UNIT_RE = /(원룸|투룸|쓰리룸\+?|3룸\+?|삼룸|상가|사무실)(\d{1,3})(?:개|호|곳|세대)?(씩)?/g;
const unitKeyOf = (w: string) => (/쓰리룸|3룸|삼룸/.test(w) ? "3룸+" : w);

/**
 * 건물 안 방·상가 수를 한 문장에서 읽는다. "원룸 8개 투룸 4개 상가 2개", "1층은 상가 2개, 2~5층은 원룸 4개씩"(씩이면 층 수만큼 곱한다).
 * 값은 "원룸:16,상가:2|1층 상가 2개, 2~5층 원룸 4개씩|5"(합계|읽은 내용|가장 높은 층)로 돌려준다. 못 읽으면 null
 */
function parseUnitCounts(raw: string): string | null {
  const t = raw.replace(/[\s.!?]+/g, "").replace(/지하\d+층|지상\d+층/g, "");
  const parts = t.split(/[,，/·]|(?<![\d~\-])(?<!부터)(?=\d+(?:~|-|부터)?\d*층(?:에서\d+층)?(?:은|는|에는|에|마다)?(?:원룸|투룸|쓰리룸|3룸|삼룸|상가|사무실))/).filter(Boolean);
  const totals: Record<string, number> = {};
  const detail: string[] = [];
  let maxFloor = 0;
  let sawFloor = false;
  for (const seg of parts) {
    const fm = seg.match(/^(\d+)(?:(?:~|-|부터)(\d+))?층(?:에서(\d+)층)?(?:은|는|에는|에|마다)?/);
    const lo = fm ? Number(fm[1]) : 0;
    const hi = fm ? Number(fm[2] ?? fm[3] ?? fm[1]) : 0;
    if (fm && (hi < lo || hi > 99)) return null;
    const rest = fm ? seg.slice(fm[0].length) : seg;
    const each = /씩|마다$/.test(seg);
    for (const m of rest.matchAll(UNIT_RE)) {
      const key = unitKeyOf(m[1]!);
      const n = Number(m[2]);
      const times = fm && (m[3] || each) ? hi - lo + 1 : 1;
      totals[key] = (totals[key] ?? 0) + n * times;
      if (fm) {
        sawFloor = true;
        maxFloor = Math.max(maxFloor, hi);
        detail.push(`${lo === hi ? `${lo}층` : `${lo}~${hi}층`} ${key} ${n}개${m[3] || each ? "씩" : ""}`);
      }
    }
  }
  const list = UNIT_KEYS_ALL.filter((k) => (totals[k] ?? 0) > 0);
  if (!list.length || list.some((k) => totals[k]! > 999)) return null;
  return `${list.map((k) => `${k}:${totals[k]}`).join(",")}|${sawFloor ? detail.join(", ") : ""}|${maxFloor || ""}`;
}
const unitCountsOf = (v: string): Record<string, number> =>
  Object.fromEntries((v.split("|")[0] ?? "").split(",").filter(Boolean).map((x) => [x.split(":")[0]!, Number(x.split(":")[1])]));

/**
 * 입주일 말을 읽는다. 날짜를 잘못 읽으면 곤란해서 분명한 말만 받고, 애매하면 null(다시 묻는다).
 * 값: "협의" | "공실" | "단일|2026-12-25" | "기간|2026-12-01|2026-12-15".
 * 월·일만 말하면 올해(지났으면 내년)로 보고, 확인 문장에 연도까지 보여 준다.
 */
export function parseMoveInInput(raw: string, now: Date = new Date()): string | null {
  const t = raw.replace(/\s+/g, "").replace(/[!?]+/g, "").replace(/(?:이에요|예요|입니다|이요|요)$/, "");
  if (/^협의/.test(t)) return "협의";
  if (/^공실/.test(t)) return "공실";
  const toks = [...t.matchAll(/(?:(\d{4})년)?(?:(\d{1,2})월)?(\d{1,2})일|(\d{1,2})[\/.](\d{1,2})(?!\d)/g)];
  if (!toks.length || toks.length > 2) return null;
  const at = (m: RegExpMatchArray) => ({ y: m[1] ? Number(m[1]) : undefined, mo: m[2] ? Number(m[2]) : m[4] ? Number(m[4]) : undefined, d: Number(m[3] ?? m[5]) });
  const a = at(toks[0]!);
  if (a.mo === undefined) return null;
  const from = a.y ? isoFromYearMonthDay(a.y, a.mo, a.d) : isoFromMonthDay(a.mo, a.d, now);
  if (!from) return null;
  if (toks.length === 1) return /부터|에서|이후|~|-/.test(t) ? null : `단일|${from}`;
  const b = at(toks[1]!);
  let to: string | null;
  if (b.y) to = isoFromYearMonthDay(b.y, b.mo ?? a.mo, b.d);
  else if (b.mo === undefined) {
    if (b.d < a.d) return null;
    to = isoFromYearMonthDay(Number(from.slice(0, 4)), a.mo, b.d);
  } else to = isoFollowingMonthDay(from, b.mo, b.d);
  if (!to || to < from) return null;
  return to === from ? `단일|${from}` : `기간|${from}|${to}`;
}
const moveInShow = (v: string): string => {
  const [kind, a, b] = v.split("|");
  if (kind === "협의") return "협의가능";
  if (kind === "공실") return "공실";
  return kind === "단일" ? formatDisplayDate(a!) : `${formatDisplayDate(a!)} ~ ${formatDisplayDate(b!)}`;
};

export const FIELD_DEFS: readonly FieldDef[] = [
  {
    id: "partnerPhone",
    label: "공동중개 전화번호",
    match: /(부동산|공동중개|중개사?무소|중개)(?:.*)(전화|번호|연락)|공동중개번호|부동산번호|부동산전화/,
    example: "010-1234-5678",
    howTo: "공동중개로 등록된 매물에만 입력해요. 번호를 숫자로 말씀하시면 돼요.",
    fillable: true,
    state: (p) => (!p.hasPartnerAgency ? "notPartner" : digitsOf(p.partnerAgency?.phone).length >= 7 ? "has" : "empty"),
    parse: (raw) => {
      if (!/\d/.test(raw)) return null;
      const digits = toKrPhoneDigits(raw.replace(/[\s,]+/g, ""));
      return isTalkPhoneComplete(digits) ? digits : null;
    },
    apply: (p, value) => ({ ...p, partnerAgency: { name: p.partnerAgency?.name ?? "", dong: p.partnerAgency?.dong ?? "", phone: String(value) } }),
    show: (v) => formatPhone(String(v)),
    ask: "공동중개 전화번호를 말씀해 주세요. 예) 010-1234-5678",
  },
  {
    id: "partnerName",
    label: "공동중개 상호",
    match: /(부동산|공동중개|중개사?무소|중개)(?:.*)(상호|이름|업체|사무소명)/,
    example: "성내 공인중개사",
    howTo: "공동중개로 등록된 매물에만 입력해요. 부동산 이름을 말씀하세요.",
    fillable: true,
    state: (p) => (!p.hasPartnerAgency ? "notPartner" : (p.partnerAgency?.name ?? "").trim() ? "has" : "empty"),
    parse: (raw) => parseShortText(raw, 30),
    apply: (p, v) => ({ ...p, partnerAgency: { name: String(v), dong: p.partnerAgency?.dong ?? "", phone: p.partnerAgency?.phone ?? "" } }),
    show: (v) => String(v),
    ask: "공동중개 부동산 이름(상호)을 말씀해 주세요. 예) 성내 공인중개사",
  },
  {
    id: "partnerDong",
    label: "공동중개 소속 지역(동)",
    match: /(부동산|공동중개|중개사?무소|중개)(?:.*)(어느동|몇동|동네|지역|동이|동은|동알려|동$)/,
    example: "성내동",
    howTo: "공동중개로 등록된 매물에만 입력해요. 부동산이 속한 지역을 '천호동'처럼 동 이름으로 말씀하세요.",
    fillable: true,
    state: (p) => (!p.hasPartnerAgency ? "notPartner" : (p.partnerAgency?.dong ?? "").trim() ? "has" : "empty"),
    parse: (raw) => {
      const t = parseShortText(raw, 12);
      return t && /^[가-힣0-9]{1,11}(?:동|가|읍|면|리)$/.test(t.replace(/\s+/g, "")) ? t.replace(/\s+/g, "") : null;
    },
    apply: (p, v) => ({ ...p, partnerAgency: { name: p.partnerAgency?.name ?? "", dong: String(v), phone: p.partnerAgency?.phone ?? "" } }),
    show: (v) => String(v),
    ask: "공동중개 부동산의 소속 지역(동)을 말씀해 주세요. 예) 천호동",
  },
  {
    id: "tenantPhone",
    label: "임차인 번호",
    match: /(임차인|세입자|세입)(?:.*)(전화|번호|연락)/,
    example: "010-1234-5678",
    howTo: "공동중개가 아닌 내 매물에만 입력해요. 번호를 숫자로 말씀하세요.",
    fillable: true,
    state: OWN_CONTACT_STATE("tenantPhone"),
    parse: parsePhoneInput,
    apply: (p, v) => ({ ...p, tenantPhone: String(v) }),
    show: (v) => formatPhone(String(v)),
    ask: "임차인(세입자) 전화번호를 말씀해 주세요. 예) 010-1234-5678",
  },
  {
    id: "landlordPhone",
    label: "임대인 번호",
    match: /(임대인|집주인|건물주|주인)(?:.*)(전화|번호|연락)/,
    example: "010-1234-5678",
    howTo: "공동중개가 아닌 내 매물에만 입력해요. 번호를 숫자로 말씀하세요.",
    fillable: true,
    state: OWN_CONTACT_STATE("landlordPhone"),
    parse: parsePhoneInput,
    apply: (p, v) => ({ ...p, landlordPhone: String(v) }),
    show: (v) => formatPhone(String(v)),
    ask: "임대인(집주인) 전화번호를 말씀해 주세요. 예) 010-1234-5678",
  },
  {
    id: "maintenance",
    label: "관리비",
    match: /관리비/,
    example: "6만원, 인터넷·수도 포함 / 6만원 (관리비가 없으면 '없어요')",
    howTo: "금액과 포함 내역을 '6만원, 인터넷·수도 포함'처럼 말씀하세요(포함 내역은 인터넷·TV·수도·가스·전기·청소). 포함 내역이 없으면 금액만 말하고, 관리비가 없으면 '없어요'라고 하면 0원으로 저장해요. 매매·토지·건물처럼 관리비 항목이 없는 매물은 입력하지 않아요.",
    fillable: true,
    state: (p) => (hasNum(p.maintenanceFee) ? "has" : needsMaintenanceFee(p.dealType, p.roomType) ? "empty" : "noSlot"),
    parse: parseMaintenanceInput,
    apply: (p, value) => withIncludes(p, value),
    // 등록 화면과 같은 규칙: 관리비를 0으로 바꾸면 관리비 포함 항목을 비운다. 포함 내역을 말하지 않으면 기존 내역은 그대로 둔다
    change: (p, value) => withIncludes(p, value),
    show: (v) => {
      const { fee, items } = maintenanceParts(v);
      return fee === 0 ? "0원(관리비 없음)" : `${formatMoney(fee)}원${items.length ? ` (포함: ${items.join("·")})` : ""}`;
    },
    ask: "관리비가 있나요? 있다면 얼마이고 포함 내역은 어떤 것들인가요? 예) 6만원, 인터넷·수도 포함 (포함 내역이 없으면 금액만, 관리비가 없으면 '없어요')",
    choices: ["없어요"],
  },
  {
    id: "elevator",
    label: "엘리베이터",
    match: /엘리베이터|엘베/,
    example: "있어요 / 없어요",
    howTo: "'있어요' 또는 '없어요'라고 말씀하세요. 아파트·오피스텔처럼 등록 화면에서 묻지 않는 유형은 입력하지 않아요.",
    fillable: true,
    state: conditionState("엘베"),
    parse: parseYesNoInput,
    apply: (p, value) => ({ ...p, elevator: value === "유" }),
    show: (v) => (v === "유" ? "있음" : "없음"),
    ask: "엘리베이터가 있나요, 없나요? 예) 있어요 / 없어요",
    choices: ["있어요", "없어요"],
  },
  {
    id: "parkingFee",
    label: "주차비",
    match: /주차비|주차료|주차요금/,
    example: "월 10만원 / 관리비 포함 / 없어요",
    howTo: "주차가 가능한 매물에서 '관리비 포함'이거나 월 주차비를 입력해요. 관리비가 입력돼 있어야 '관리비 포함'을 고를 수 있어요. 별도 주차비가 없으면 '없어요'라고 하세요. 주차가 불가하면 주차비 칸이 없어요.",
    fillable: true,
    // 앱의 주차비 표시 규칙(formatParkingFeeText)을 그대로 쓴다: null=칸 없음, "주차비 미입력"=비어 있음
    state: (p) => {
      const t = formatParkingFeeText(p);
      return t === null ? "noSlot" : t === "주차비 미입력" ? "empty" : "has";
    },
    parse: (raw) => (/포함/.test(raw) ? "포함" : parseManwonInput(raw, { max: 100 })),
    // 등록 화면과 같은 규칙: 포함이면 관리비 포함 항목에 "주차"를 넣고 별도 금액을 비우며, 금액이면 별도로 둔다
    apply: (p, value) =>
      value === "포함"
        ? { ...p, parkingFeeType: "포함", parkingFee: undefined, maintenanceIncludes: p.maintenanceIncludes.includes("주차") ? p.maintenanceIncludes : [...p.maintenanceIncludes, "주차"] }
        : { ...p, parkingFeeType: "별도", parkingFee: Number(value), maintenanceIncludes: p.maintenanceIncludes.filter((i) => i !== "주차") },
    show: (v) => (v === "포함" ? "관리비 포함" : Number(v) === 0 ? "별도 주차비 없음" : `월 ${formatMoney(Number(v))}원`),
    ask: "주차비를 말씀해 주세요. 예) 월 10만원, 관리비 포함, 별도 주차비가 없으면 '없어요'",
    choices: ["관리비 포함", "없어요"],
    rejects: (p, v) => (v === "포함" && !canIncludeParkingInMaintenance(p) ? "이 매물은 관리비가 입력돼 있지 않아 '관리비 포함'으로 할 수 없어요." : null),
  },
  {
    id: "parking",
    label: "주차",
    match: /주차(?!대수|가능대수|몇대|장몇대)/,
    example: "가능 / 불가",
    howTo: "'가능해요' 또는 '불가해요'라고 말씀하세요. 가능하면 주차비는 따로 입력해요. 매매 아파트·토지처럼 등록 화면에서 묻지 않는 유형은 입력하지 않아요.",
    fillable: true,
    state: conditionState("주차"),
    parse: parseYesNoInput,
    // 등록 화면과 같은 규칙: 불가면 주차비를 비우고, 가능이면 주차비 구분(포함/별도)을 기존 값에 맞춘다
    apply: (p, value) =>
      value === "유"
        ? { ...p, parkingType: "유", parkingFeeType: p.parkingFee != null && p.parkingFee > 0 ? "별도" : p.parkingFeeType === "포함" ? "포함" : "별도" }
        : { ...p, parkingType: "무", parkingFee: undefined },
    show: (v) => (v === "유" ? "가능" : "불가"),
    ask: "주차가 가능한가요, 불가한가요? 예) 가능해요 / 불가해요",
    choices: ["가능해요", "불가해요"],
  },
  {
    id: "insurance",
    label: "보증보험",
    match: /보증보험/,
    example: "가능 / 불가",
    howTo: "전세보증보험 가입이 되면 '가능해요', 안 되면 '불가해요'라고 말씀하세요. 전세나 보증금이 있는 주거 매물에만 입력해요.",
    fillable: true,
    state: conditionState("보증보험"),
    parse: parseYesNoInput,
    apply: (p, value) => ({ ...p, insuranceType: value as string }),
    show: (v) => (v === "유" ? "가능" : "불가"),
    ask: "전세보증보험 가입이 가능한가요, 불가한가요? 예) 가능해요 / 불가해요",
    choices: ["가능해요", "불가해요"],
  },
  {
    id: "loan",
    label: "대출",
    match: /대출/,
    example: "가능 / 불가",
    howTo: "대출이 되면 '가능해요', 안 되면 '불가해요'라고 말씀하세요. 상가·사무실·토지처럼 등록 화면에서 묻지 않는 유형은 입력하지 않아요.",
    fillable: true,
    state: conditionState("대출"),
    parse: parseYesNoInput,
    apply: (p, value) => ({ ...p, loanAvailable: value as "유" | "무" }),
    show: (v) => (v === "유" ? "가능" : "불가"),
    ask: "대출이 가능한가요, 불가한가요? 예) 가능해요 / 불가해요",
    choices: ["가능해요", "불가해요"],
  },
  {
    id: "deposit",
    label: "보증금/매매가",
    match: /보증금|전세가|전세금|매매가|매매금|전세얼마|매매얼마|전세(?=\d)|매매(?=\d)/,
    example: "5천만원 / 1억 5천 / 3억",
    howTo: "전세·월세는 보증금, 매매는 매매가예요. '5천만원', '1억 5천'처럼 말씀하세요. 월세에서 보증금이 0원이면 이미 값이 있는 것으로 봐요.",
    fillable: true,
    state: (p) => (!p.dealType ? "empty" : hasNum(p.deposit) && (p.deposit > 0 || p.dealType === "월세") ? "has" : "empty"),
    parse: (raw) => parseMoneyInput(raw),
    apply: (p, value) => ({ ...p, deposit: Number(value) }),
    show: (v) => `${formatMoney(Number(v))}원`,
    ask: "금액을 말씀해 주세요. 예) 5천만원, 1억 5천",
  },
  {
    id: "monthlyRent",
    label: "월세",
    match: /월세(?:가|금|는|얼마|몇|값|알려)|월세$|월세(?=\d)/,
    example: "50만원",
    howTo: "월세 매물에만 입력해요. '50만원'처럼 말씀하세요. 전세·매매·토지·건물은 월세 칸이 없어요.",
    fillable: true,
    state: (p) => (p.dealType !== "월세" || isBuildingType(p.roomType) || isLandType(p.roomType) ? "noSlot" : (p.monthlyRent ?? 0) > 0 ? "has" : "empty"),
    parse: (raw) => parseMoneyInput(raw, { max: 3000 }),
    apply: (p, value) => ({ ...p, monthlyRent: Number(value) }),
    show: (v) => `${formatMoney(Number(v))}원`,
    ask: "월세를 말씀해 주세요. 예) 50만원",
  },
  {
    id: "landCategory",
    label: "지목",
    match: /지목/,
    example: "대 / 전 / 임야 / 잡종지",
    howTo: "토지 매물의 지목을 '대', '임야', '잡종지'처럼 말씀하세요. 지목은 앱의 목록(대·전·답·임야 등)에 있는 이름만 입력할 수 있어요.",
    fillable: true,
    state: (p) => (!isLand(p) ? "noSlot" : (p.landCategory ?? "").trim() ? "has" : "empty"),
    parse: parseLandCategory,
    apply: (p, v) => ({ ...p, landCategory: String(v), landUse: pruneLandUseForCategory(String(v), p.landUse) }),
    show: (v) => String(v),
    ask: "토지의 지목을 말씀해 주세요. 예) 대, 임야, 잡종지",
    choices: ["대", "전", "답", "임야"],
  },
  {
    id: "landUse",
    label: "용도지역",
    match: /용도지역|용도/,
    example: "일반상업 / 계획관리 / 2종일반주거",
    howTo: "지목에 맞는 용도지역을 말씀하세요. 지목을 먼저 입력해야 하고, 대·잡종지·공장용지처럼 용도지역을 고르는 지목에만 있어요.",
    fillable: true,
    state: (p) => (!isLand(p) || !needsLandUseZone(p.landCategory) ? "noSlot" : (p.landUse ?? "").trim() ? "has" : "empty"),
    parse: parseLandZone,
    apply: (p, v) => ({ ...p, landUse: String(v) }),
    show: (v) => String(v),
    ask: "용도지역을 말씀해 주세요. 예) 일반상업, 계획관리, 2종일반주거",
    rejects: (p, v) => (landUseZonesForCategory(p.landCategory).includes(String(v)) ? null : `${p.landCategory} 지목에서는 ${String(v)}을(를) 고를 수 없어요. 지목에 맞는 용도지역을 말씀해 주세요.`),
  },
  {
    id: "landArea",
    label: "대지면적",
    match: /대지면적|토지면적|땅면적|대지몇평|토지몇평|땅몇평/,
    example: "120평 (㎡로 말해도 평으로 바꿔요)",
    howTo: "토지·건물의 대지(토지)면적을 '120평'처럼 말씀하세요. '400㎡'처럼 말하면 평으로 바꿔 저장해요.",
    fillable: true,
    state: (p) => (!isLand(p) && !isBuilding(p) ? "noSlot" : (p.landArea ?? 0) > 0 ? "has" : "empty"),
    parse: parseAreaInput,
    apply: (p, v) => ({ ...p, landArea: Number(v) }),
    show: (v) => `${v}평`,
    ask: "대지면적이 몇 평인가요? 예) 120평 (㎡로 말해도 돼요)",
  },
  {
    id: "buildingKind",
    label: "건물 종류",
    match: /건물종류|건물유형|건물형태|건물타입/,
    example: "다세대주택 / 상가주택 / 다중주택 / 근생건물",
    howTo: "건물 매물의 종류를 '다세대', '상가주택', '다중주택', '근생건물' 중에서 말씀하세요. 종류에 따라 방·상가 수 칸이 달라져요.",
    fillable: true,
    state: (p) => (!isBuilding(p) ? "noSlot" : normalizeBuildingKind(p.buildingKind) ? "has" : "empty"),
    parse: parseBuildingKind,
    apply: (p, v) => ({ ...p, buildingKind: String(v) as Property["buildingKind"], unitCounts: pruneUnitCountsForKind(p.unitCounts, String(v)) }),
    show: (v) => String(v),
    ask: "건물 종류를 말씀해 주세요. 예) 다세대, 상가주택, 다중주택, 근생건물",
    choices: ["다세대", "상가주택", "다중주택", "근생건물"],
  },
  {
    id: "floors",
    label: "총층",
    match: /총층|층수|몇층|몇개층|지상층|지하층/,
    example: "지하 1층 지상 5층",
    howTo: "건물 매물의 총층을 '지하 1층 지상 5층'처럼 말씀하세요. 지하가 없으면 '지하는 없고 지상 4층'이라고 하세요.",
    fillable: true,
    state: (p) => (!isBuilding(p) ? "noSlot" : (p.floorsAbove ?? 0) > 0 ? "has" : "empty"),
    parse: parseFloors,
    // 이미 입력된 지하 층수는 덮어쓰지 않는다
    apply: (p, v) => {
      const [b, a] = String(v).split("|");
      return { ...p, floorsAbove: Number(a), floorsBasement: p.floorsBasement ?? (b ? Number(b) : p.floorsBasement) };
    },
    change: (p, v) => {
      const [b, a] = String(v).split("|");
      return { ...p, floorsAbove: Number(a), floorsBasement: b ? Number(b) : b === "0" ? 0 : p.floorsBasement };
    },
    show: (v) => {
      const [b, a] = String(v).split("|");
      return `${b !== "" && b !== undefined ? `지하 ${b}층, ` : ""}지상 ${a}층`;
    },
    ask: "총층을 말씀해 주세요. 예) 지하 1층 지상 5층",
  },
  {
    id: "buildingArea",
    label: "건축면적",
    match: /건축면적|건물면적|건평/,
    example: "40평 (㎡로 말해도 평으로 바꿔요)",
    howTo: "건물의 건축면적을 '40평'처럼 말씀하세요. '132㎡'처럼 말하면 평으로 바꿔 저장해요.",
    fillable: true,
    state: (p) => (!isBuilding(p) ? "noSlot" : (p.buildingArea ?? 0) > 0 ? "has" : "empty"),
    parse: parseAreaInput,
    apply: (p, v) => ({ ...p, buildingArea: Number(v) }),
    show: (v) => `${v}평`,
    ask: "건축면적이 몇 평인가요? 예) 40평 (㎡로 말해도 돼요)",
  },
  {
    id: "unitCounts",
    label: "상가수 및 주택수",
    match: /호실수|호수|방상가수|상가수|주택수|원룸수|투룸수|몇호실|세대수|몇세대|건물(?:.*)(?:방수|방몇)/,
    example: "원룸 8개 투룸 4개 상가 2개 / 1층은 상가 2개, 2~5층은 원룸 4개씩",
    howTo: "건물 안 원룸·투룸·3룸+·상가·사무실 개수를 말씀하세요. '1층은 상가 2개, 2~5층은 원룸 4개씩'처럼 층별로 말하면 합계를 계산해서 확인해 드려요. 앱에는 합계만 저장돼요(층별 개수 칸은 없어요).",
    fillable: true,
    state: (p) => {
      if (!isBuilding(p)) return "noSlot";
      const c = normalizeUnitCounts(p.unitCounts);
      return unitKeysForBuildingKind(p.buildingKind).some((k) => c[k] > 0) ? "has" : "empty";
    },
    parse: parseUnitCounts,
    apply: (p, v) => {
      const got = unitCountsOf(String(v));
      return { ...p, unitCounts: pruneUnitCountsForKind({ ...normalizeUnitCounts(p.unitCounts), ...got }, p.buildingKind) };
    },
    show: (v) => {
      const [, detail] = String(v).split("|");
      const totals = Object.entries(unitCountsOf(String(v))).map(([k, n]) => `${k} ${n}개`).join(" · ");
      return detail ? `${totals} (${detail})` : totals;
    },
    ask: "건물 안 상가수 및 주택수(원룸·투룸 등)를 말씀해 주세요. 예) 원룸 8개 투룸 4개 상가 2개, 또는 1층은 상가 2개, 2~5층은 원룸 4개씩",
    rejects: (p, v) => {
      const allowed = unitKeysForBuildingKind(p.buildingKind) as string[];
      const bad = Object.keys(unitCountsOf(String(v))).find((k) => !allowed.includes(k));
      if (bad) return `${p.buildingKind ?? "이 건물 종류"}에는 ${bad} 칸이 없어요. ${allowed.join("·")}만 입력할 수 있어요.`;
      const top = Number(String(v).split("|")[2] || 0);
      if (top > 0 && (p.floorsAbove ?? 0) > 0 && top > (p.floorsAbove ?? 0)) return `이 건물은 지상 ${p.floorsAbove}층까지인데 ${top}층이 들어 있어요.`;
      return null;
    },
  },
  {
    id: "parkingSpaces",
    label: "주차 대수",
    match: /주차대수|주차가능대수|주차몇대|주차장몇대/,
    example: "지상 5대 지하 10대 / 5대 / 없어요",
    howTo: "건물 매물의 주차 가능 대수를 '지상 5대 지하 10대'처럼 말씀하세요. 주차가 안 되면 '없어요'라고 하세요.",
    fillable: true,
    state: (p) => (!isBuilding(p) ? "noSlot" : (p.parkingSpaces ?? 0) > 0 || (p.parkingSpacesAbove ?? 0) > 0 || (p.parkingSpacesBasement ?? 0) > 0 || p.parkingType === "무" ? "has" : "empty"),
    parse: parseParkingSpaces,
    // 등록 화면과 같은 규칙: 대수가 있으면 주차 유, 없으면 주차 무
    apply: (p, v) => {
      const [a, b] = String(v).split("|");
      const above = a ? Number(a) : undefined;
      const base = b ? Number(b) : undefined;
      const total = (above ?? 0) + (base ?? 0);
      return { ...p, parkingSpacesAbove: above, parkingSpacesBasement: base, parkingSpaces: total > 0 ? total : undefined, parkingType: total > 0 ? "유" : "무" };
    },
    show: (v) => {
      const [a, b] = String(v).split("|");
      return formatBuildingParking(a ? Number(a) : undefined, b ? Number(b) : undefined, undefined) || "없음";
    },
    ask: "주차 가능 대수를 말씀해 주세요. 예) 지상 5대 지하 10대, 주차가 안 되면 '없어요'",
    choices: ["없어요"],
  },
  {
    id: "roomCount",
    label: "방 수",
    match: /방수|방개수|방몇|방이몇|룸수|룸몇/,
    example: "2개",
    howTo: "'2개'처럼 개수를 말씀하세요. 투룸은 2개로 정해져 있고, 3룸+는 3~8개, 오피스텔·아파트는 1~6개예요. 원룸·상가처럼 방 수를 묻지 않는 유형은 입력하지 않아요.",
    fillable: true,
    state: (p) => (!needsRoomBathCounts(p.roomType) ? "noSlot" : (p.roomCount ?? 0) > 0 ? "has" : "empty"),
    parse: parseCountInput,
    apply: (p, value) => ({ ...p, roomCount: Number(value) }),
    show: (v) => `${v}개`,
    ask: "방이 몇 개인가요? 예) 2개",
    choices: ["1개", "2개", "3개", "4개"],
    rejects: (p, v) => (roomCountOptionsForType(p.roomType).includes(String(v)) ? null : `${p.roomType} 매물은 방 수를 ${roomCountOptionsForType(p.roomType).join("·")}개 중에서 정해요.`),
  },
  {
    id: "bathroomCount",
    label: "화장실 수",
    match: /화장실|욕실/,
    example: "1개",
    howTo: "'1개'처럼 개수를 말씀하세요. 투룸·3룸+·오피스텔·아파트에만 입력해요.",
    fillable: true,
    state: (p) => (!needsRoomBathCounts(p.roomType) ? "noSlot" : (p.bathroomCount ?? 0) > 0 ? "has" : "empty"),
    parse: parseCountInput,
    apply: (p, value) => ({ ...p, bathroomCount: Number(value) }),
    show: (v) => `${v}개`,
    ask: "화장실이 몇 개인가요? 예) 1개",
    choices: ["1개", "2개", "3개"],
    rejects: (p, v) => (bathroomCountOptionsForType(p.roomType).includes(String(v)) ? null : `${p.roomType} 매물은 화장실 수를 ${bathroomCountOptionsForType(p.roomType).join("·")}개 중에서 정해요.`),
  },
  {
    id: "usableArea",
    label: "면적",
    match: /면적|평수|몇평|평형/,
    example: "12평 (㎡로 말해도 평으로 바꿔요)",
    howTo: "'12평'처럼 평으로 말씀하세요. '40㎡'처럼 말하면 평으로 바꿔 저장해요. 토지는 '대지면적'으로 말씀해 주세요. 건물은 아직 입력하지 않아요.",
    fillable: true,
    state: (p) => (isLandType(p.roomType) || isBuildingType(p.roomType) || !p.roomType ? "noSlot" : (p.usableArea ?? 0) > 0 ? "has" : "empty"),
    parse: parseAreaInput,
    apply: (p, value) => ({ ...p, usableArea: Number(value) }),
    show: (v) => `${v}평`,
    ask: "면적이 몇 평인가요? 예) 12평 (㎡로 말해도 돼요)",
  },
  {
    id: "moveIn",
    label: "입주일",
    match: /입주일|입주가능|입주시기|입주언제|임대희망일/,
    example: "12월 25일 / 12월 1일부터 15일까지 / 협의가능 / 공실",
    howTo: "입주 가능일을 '12월 25일'(하루), '12월 1일부터 15일까지'(기간)처럼 말씀하세요. 정해지지 않았으면 '협의가능', 비어 있으면 '공실'이라고 하세요. 월·일만 말하면 올해(지났으면 내년)로 보고 연도까지 확인해 드려요. 토지·건물은 입주일 칸이 없어요.",
    fillable: true,
    state: (p) =>
      isLandType(p.roomType) || isBuildingType(p.roomType)
        ? "noSlot"
        : p.moveInVacant || p.moveInNegotiable || (p.moveInFrom ?? "").trim() || /^\d{4}-\d{2}-\d{2}$/.test(p.moveInDate ?? "")
          ? "has"
          : "empty",
    parse: (raw) => parseMoveInInput(raw),
    // 등록 화면과 같은 값 묶음(협의가능·공실·단일·기간)으로 넣는다
    apply: (p, v) => {
      const [kind, a, b] = String(v).split("|");
      if (kind === "협의") return { ...p, moveInNegotiable: true, moveInVacant: false, moveInFrom: "", moveInTo: "", moveInSingle: false, moveInDate: "협의가능" };
      if (kind === "공실") return { ...p, moveInVacant: true, moveInNegotiable: false, moveInFrom: "", moveInTo: "", moveInSingle: false, moveInDate: "공실" };
      const to = kind === "단일" ? a! : b!;
      return { ...p, moveInVacant: false, moveInNegotiable: false, moveInSingle: kind === "단일", moveInFrom: a!, moveInTo: to, moveInDate: formatMoveInRange(a, to) };
    },
    show: (v) => moveInShow(String(v)),
    ask: "입주 가능일을 말씀해 주세요. 예) 12월 25일, 12월 1일부터 15일까지, 협의가능, 공실",
    choices: ["협의가능", "공실"],
    rejects: (_p, v) => {
      const [kind, a] = String(v).split("|");
      return (kind === "단일" || kind === "기간") && a! < toISODate(new Date()) ? "오늘보다 이전 날짜는 입주일로 넣을 수 없어요." : null;
    },
  },
  {
    id: "memo",
    label: "메모",
    match: /메모|특이사항|추가내용|비밀번호|비번/,
    example: "공동현관 비밀번호 1234, 반려동물 가능",
    howTo: "매물 메모에 적을 내용을 그대로 말씀하세요. 공동현관·호실 비밀번호, 반려동물 같은 내용도 여기에 적어요(전용 칸이 없어요). 이미 메모가 있으면 덮어쓰지 않아요.",
    fillable: true,
    state: (p) => ((p.notes ?? "").trim() ? "has" : "empty"),
    parse: (raw) => {
      const t = raw.trim();
      return t.length >= 1 && t.length <= 300 ? t : null;
    },
    apply: (p, v) => ({ ...p, notes: String(v).trim() }),
    change: (p, v) => ({ ...p, notes: [(p.notes ?? "").trim(), String(v).trim()].filter(Boolean).join("\n") }),
    show: (v) => String(v).trim(),
    ask: "메모에 적을 내용을 말씀해 주세요. 예) 공동현관 비밀번호 1234",
    rejects: (_p, v) => (String(v).trim().length > 300 ? "메모는 300자까지 적을 수 있어요." : null),
  },
  { id: "address", label: "주소", match: /주소|어디|위치/, example: "서울 강동구 성내동 123-4", howTo: "주소는 매물 화면에서 입력해요.", fillable: false },
  {
    id: "price",
    label: "금액",
    match: /전세가|매매가|보증금|월세가|월세금|가격|금액|얼마|시세/,
    example: "보증금 5천만원 / 월세 50만원",
    howTo: "보증금(매매가)과 월세는 매물 화면에서 입력해요.",
    fillable: false,
  },
];

const BY_ID = new Map<FieldId, FieldDef>(FIELD_DEFS.map((d) => [d.id, d]));
export const fieldDef = (id: FieldId): FieldDef => BY_ID.get(id)!;

/** 정규화한 문장에서 말한 칸. 목록 앞쪽이 먼저 맞는다 */
export function fieldOfText(n: string): FieldId | null {
  for (const d of FIELD_DEFS) if (d.match.test(n)) return d.id;
  return null;
}

/** 채우기를 지원하는 칸 */
export const FILLABLE_IDS: readonly FieldId[] = FIELD_DEFS.filter((d) => d.fillable).map((d) => d.id);

/** "으로/로" 고르기(받침이 없거나 ㄹ이면 로) */
export function roOf(text: string): string {
  const c = text.charCodeAt(text.length - 1) - 0xac00;
  if (c < 0 || c > 11171) return "로";
  const b = c % 28;
  return b === 0 || b === 8 ? "로" : "으로";
}

/** 입력 방법을 묻는 말("관리비 어떻게 입력해", "주차비 입력 방법")인지 */
export function isHowToText(n: string): boolean {
  return /(어떻게|방법|뭐라고|뭐라|어떤식으로)/.test(n) && /(입력|채워|채우|적어|적는|넣어|넣는|써야|말해야|등록)/.test(n);
}
