/**
 * 비서가 다루는 고객 입력 칸(읽기·빈 칸 채우기). 매물 칸은 aiAssistantFields.ts, 일정 칸은 aiAssistantScheduleFields.ts.
 * - 칸 유무는 고객 등록 화면의 규칙(customerValidation·customerFromDraft)을 그대로 쓴다. 등록 화면이 묻지 않아 "무"로 정해 두는 칸은 칸 없음으로 본다.
 * - 고객의 대출·보증보험·주차·엘리베이터는 "필요(유) / 무관(무) / 아직 안 고름(없음)" 세 가지다. "무관"은 빈 값이 아니라 하나의 답이다.
 * - 값은 규칙이 읽는다(AI 사용 안 함). 저장은 매물·일정과 같은 [저장하기] 확인 뒤, 화면과 같은 저장 함수(upsertCustomer)로만 한다.
 */
import { isPrivateItem } from "@/lib/aiAssistantSearch";
import { parseAreaInput, parseCountInput, parseLandCategory, parseMoveInInput, type FieldState } from "@/lib/aiAssistantFields";
import type { FillBlocked, FillPlan } from "@/lib/aiAssistantFill";
import { bathroomCountOptionsForType, needsRoomBathCounts, roomCountOptionsForType } from "@/lib/constants";
import { customerAsksParking } from "@/lib/customerParking";
import { formatDisplayDate, toISODate } from "@/lib/date";
import { formatMoveInRange, getCustomerMoveInLabel, insuranceDepositOf, needsJeonseInsurance } from "@/lib/format";
import { encodePreferredDong, groupDongsByGu } from "@/lib/preferredLocation";
import { canonicalizeDongName, findAllDongsInText } from "@/lib/seoulRegions";
import type { Customer } from "@/lib/types";

export type CustFieldId =
  | "custLoan"
  | "custInsurance"
  | "custElevator"
  | "custParking"
  | "custMoveIn"
  | "custLocation"
  | "custMemo"
  | "custArea"
  | "custRoomCount"
  | "custBathCount"
  | "custLand"
  | "custBudget";

export type CustFieldDef = {
  id: CustFieldId;
  label: string;
  match: RegExp;
  example: string;
  howTo: string;
  fillable: boolean;
  state: (c: Customer) => FieldState;
  noSlotText?: (c: Customer) => string;
  /** 값 있는 칸을 읽는 말(끝에 "이에요" 등 포함) */
  read: (c: Customer) => string;
  parse?: (raw: string) => string | null;
  apply?: (c: Customer, value: string) => Customer;
  show?: (value: string) => string;
  ask?: string;
  choices?: string[];
  rejects?: (c: Customer, value: string) => string | null;
  /** 이미 값이 있는 칸을 바꿀 때의 값 넣기(없으면 apply). 메모는 덮어쓰지 않고 덧붙인다 */
  change?: (c: Customer, value: string) => Customer;
};

/** "필요/무관"을 유·무로. "무관·필요 없다"가 먼저다. 못 읽으면 null */
export function parseNeedInput(raw: string): "유" | "무" | null {
  const t = raw.replace(/[\s.!?~,]+/g, "");
  if (/무관|필요없|불필요|필요하지않|안필요|상관없|괜찮|안받|필요x/i.test(t)) return "무";
  if (/필요|있어야|있는|원해|해야|받을|받아|꼭/.test(t)) return "유";
  return null;
}
const needShow = (v: string) => (v === "유" ? "필요" : "무관");
const needRead = (v: string | undefined) => (v === "유" ? "필요해요" : "무관해요");
const isYn = (v: unknown) => v === "유" || v === "무";
const slotOf = (c: Customer) => c.roomType;
/** 등록 화면이 대출·보증보험을 묻지 않는 유형(상가·사무실·토지·건물) */
const skipsLoanInsurance = (c: Customer) => ["상가", "사무실", "토지", "건물"].includes(slotOf(c) ?? "");

const NEED_CHOICES = ["필요해요", "무관해요"];

export const CUSTOMER_FIELD_DEFS: readonly CustFieldDef[] = [
  {
    id: "custLoan",
    label: "대출",
    match: /대출/,
    example: "필요해요 / 무관해요",
    howTo: "대출이 필요하면 '필요해요', 상관없으면 '무관해요'라고 말씀하세요. 상가·사무실·토지·건물 고객은 대출 칸이 없어요.",
    fillable: true,
    state: (c) => (skipsLoanInsurance(c) ? "noSlot" : isYn(c.loanNeeded) ? "has" : "empty"),
    noSlotText: (c) => `${c.roomType} 고객은 대출 항목이 없어요.`,
    read: (c) => `대출은 ${needRead(c.loanNeeded)}.`,
    parse: parseNeedInput,
    // 등록 화면과 같은 규칙: 필요 없으면 대출 종류는 "해당없음", 필요하면 종류는 비워 둔다(종류는 고객 화면에서)
    apply: (c, v) => ({ ...c, loanNeeded: v as "유" | "무", loanType: v === "무" ? "해당없음" : "" }),
    show: needShow,
    ask: "대출이 필요한가요? 예) 필요해요 / 무관해요",
    choices: NEED_CHOICES,
  },
  {
    id: "custInsurance",
    label: "보증보험",
    match: /보증보험/,
    example: "필요해요 / 무관해요",
    howTo: "전세보증보험이 필요하면 '필요해요', 상관없으면 '무관해요'라고 말씀하세요. 전세나 보증금이 있는 주거 고객에게만 있어요.",
    fillable: true,
    state: (c) => (skipsLoanInsurance(c) || !needsJeonseInsurance(c.dealType, c.roomType, insuranceDepositOf(c.deposit, c.depositTo)) ? "noSlot" : isYn(c.insuranceNeeded) ? "has" : "empty"),
    noSlotText: () => "이 고객은 보증보험 항목이 없어요(전세나 보증금이 있는 주거 고객에게만 있어요).",
    read: (c) => `보증보험은 ${needRead(c.insuranceNeeded)}.`,
    parse: parseNeedInput,
    apply: (c, v) => ({ ...c, insuranceNeeded: v as "유" | "무" }),
    show: needShow,
    ask: "전세보증보험이 필요한가요? 예) 필요해요 / 무관해요",
    choices: NEED_CHOICES,
  },
  {
    id: "custElevator",
    label: "엘리베이터",
    match: /엘리베이터|엘베/,
    example: "필요해요 / 무관해요",
    howTo: "엘리베이터가 꼭 있어야 하면 '필요해요', 상관없으면 '무관해요'라고 말씀하세요. 토지 고객은 이 항목이 없어요.",
    fillable: true,
    state: (c) => (!c.roomType || c.roomType === "토지" ? "noSlot" : isYn(c.elevatorNeeded) ? "has" : "empty"),
    noSlotText: () => "토지 고객은 엘리베이터 항목이 없어요.",
    read: (c) => `엘리베이터는 ${needRead(c.elevatorNeeded)}.`,
    parse: parseNeedInput,
    apply: (c, v) => ({ ...c, elevatorNeeded: v as "유" | "무" }),
    show: needShow,
    ask: "엘리베이터가 필요한가요? 예) 필요해요 / 무관해요",
    choices: NEED_CHOICES,
  },
  {
    id: "custParking",
    label: "주차",
    match: /주차/,
    example: "필요해요 / 무관해요",
    howTo: "주차가 필요하면 '필요해요', 상관없으면 '무관해요'라고 말씀하세요. 매매·토지·건물 고객은 주차 항목이 없어요.",
    fillable: true,
    // 등록 화면이 묻는 고객만. 묻지 않는 고객은 저장값이 내부 기본값("무")이라 비어 있다고 보지 않는다
    state: (c) => (!customerAsksParking(c.roomType, c.dealType) ? "noSlot" : isYn(c.parkingType) ? "has" : "empty"),
    noSlotText: () => "이 고객은 주차 항목이 없어요(매매·토지·건물 고객은 묻지 않아요).",
    read: (c) => `주차는 ${needRead(c.parkingType)}.`,
    parse: parseNeedInput,
    apply: (c, v) => ({ ...c, parkingType: v as "유" | "무" }),
    show: needShow,
    ask: "주차가 필요한가요? 예) 필요해요 / 무관해요",
    choices: NEED_CHOICES,
  },
  {
    id: "custMoveIn",
    label: "희망 입주일",
    match: /입주일|입주|희망일/,
    example: "12월 25일 / 12월 1일부터 15일까지 (매매는 '비입주'도 가능)",
    howTo: "희망 입주일을 '12월 25일'(하루), '12월 1일부터 15일까지'(기간)처럼 말씀하세요. 매매 고객은 '비입주'(투자 등)도 가능해요. 월·일만 말하면 올해(지났으면 내년)로 보고 연도까지 확인해 드려요. 토지 고객은 이 항목이 없어요.",
    fillable: true,
    state: (c) => (c.roomType === "토지" ? "noSlot" : c.dealType === "매매" && c.nonOccupancy ? "has" : (c.moveInFrom ?? "").trim() ? "has" : "empty"),
    noSlotText: () => "토지 고객은 희망 입주일 항목이 없어요.",
    read: (c) => `희망 입주일은 ${getCustomerMoveInLabel(c)}이에요.`,
    // 고객에게는 협의가능·공실이 없다. 날짜(하루·기간)와 매매의 '비입주'만 받는다
    parse: (raw) => {
      if (/^(?:비입주|투자|입주안)/.test(raw.replace(/\s+/g, ""))) return "비입주";
      const v = parseMoveInInput(raw);
      return v && (v.startsWith("단일|") || v.startsWith("기간|")) ? v : null;
    },
    apply: (c, v) => {
      if (v === "비입주") return { ...c, nonOccupancy: true, moveInFrom: "", moveInTo: "", moveInSingle: undefined, moveInDate: "비입주" };
      const [kind, a, b] = v.split("|");
      const to = kind === "단일" ? a! : b!;
      return { ...c, nonOccupancy: false, moveInFrom: a!, moveInTo: to, moveInSingle: kind === "단일", moveInDate: formatMoveInRange(a, to) };
    },
    show: (v) => {
      if (v === "비입주") return "비입주";
      const [kind, a, b] = v.split("|");
      return kind === "단일" ? formatDisplayDate(a!) : `${formatDisplayDate(a!)} ~ ${formatDisplayDate(b!)}`;
    },
    ask: "희망 입주일을 말씀해 주세요. 예) 12월 25일, 12월 1일부터 15일까지 (매매는 '비입주'도 가능)",
    rejects: (c, v) => {
      if (v === "비입주") return c.dealType === "매매" ? null : "'비입주'는 매매 고객만 고를 수 있어요.";
      return v.split("|")[1]! < toISODate(new Date()) ? "오늘보다 이전 날짜는 입주일로 넣을 수 없어요." : null;
    },
  },
  {
    id: "custLocation",
    label: "희망 지역",
    match: /희망지역|희망동|선호지역|선호동|지역|동네/,
    example: "성내동 / 강동구 성내동",
    howTo: "희망하는 동을 '성내동'처럼 말씀하세요. 여러 구에 있는 동(예: 신사동)은 '강남구 신사동'처럼 구도 말씀해 주세요. 이미 희망 지역이 있으면 덮어쓰지 않아요.",
    fillable: true,
    state: (c) => ((c.preferredDongs ?? []).length > 0 ? "has" : "empty"),
    read: (c) => {
      const grouped = groupDongsByGu(c.preferredDongs ?? []);
      return `희망 지역은 ${Object.entries(grouped).map(([gu, dongs]) => `${gu} ${dongs.join("·")}`).join(", ")}이에요.`;
    },
    // "성내동" → 구는 앱의 서울 동 목록으로 찾는다. 구를 모르는 동이나 목록에 없는 동은 읽지 않는다
    parse: (raw) => {
      const hits = findAllDongsInText(raw.replace(/\s+/g, " "));
      if (hits.length !== 1) return null;
      const h = hits[0]!;
      const c = canonicalizeDongName(h.dong, h.gu);
      return c.gu ? encodePreferredDong(c.gu, c.dong) : "구모름|" + c.dong;
    },
    apply: (c, v) => ({ ...c, preferredDongs: [v], preferredGus: [v.split("|")[0]!] }),
    show: (v) => v.replace("|", " "),
    ask: "희망 동을 말씀해 주세요. 예) 성내동 (신사동처럼 겹치는 동은 '강남구 신사동')",
    rejects: (_c, v) => (v.startsWith("구모름|") ? `${v.split("|")[1]}은 여러 구에 있어요. '강남구 ${v.split("|")[1]}'처럼 구도 말씀해 주세요.` : null),
  },
  {
    id: "custArea",
    label: "희망 면적",
    match: /면적|평수|몇평|평형/,
    example: "12평 (㎡로 말해도 평으로 바꿔요)",
    howTo: "희망 면적을 '12평'처럼 말씀하세요. '40㎡'처럼 말하면 평으로 바꿔 저장해요.",
    fillable: true,
    state: (c) => (!c.roomType || c.roomType === "건물" || c.roomType === "토지" ? "noSlot" : (c.usableArea ?? 0) > 0 ? "has" : "empty"),
    noSlotText: (c) => `${c.roomType ?? "이"} 고객은 희망 면적 항목이 없어요.`,
    read: (c) => `희망 면적은 ${c.usableArea}평이에요.`,
    parse: (raw) => {
      const n = parseAreaInput(raw);
      return n === null ? null : String(n);
    },
    apply: (c, v) => ({ ...c, usableArea: Number(v) }),
    show: (v) => `${v}평`,
    ask: "희망 면적이 몇 평인가요? 예) 12평 (㎡로 말해도 돼요)",
  },
  {
    id: "custRoomCount",
    label: "희망 방 수",
    match: /방수|방개수|방몇|룸수/,
    example: "2개",
    howTo: "'2개'처럼 개수를 말씀하세요. 투룸·3룸+·오피스텔·아파트 고객에게만 있어요.",
    fillable: true,
    state: (c) => (!needsRoomBathCounts(c.roomType) ? "noSlot" : (c.roomCount ?? 0) > 0 ? "has" : "empty"),
    noSlotText: (c) => `${c.roomType ?? "이"} 고객은 희망 방 수 항목이 없어요.`,
    read: (c) => `희망 방 수는 ${c.roomCount}개예요.`,
    parse: (raw) => {
      const n = parseCountInput(raw);
      return n === null ? null : String(n);
    },
    apply: (c, v) => ({ ...c, roomCount: Number(v) }),
    show: (v) => `${v}개`,
    ask: "희망 방이 몇 개인가요? 예) 2개",
    choices: ["1개", "2개", "3개"],
    rejects: (c, v) => (roomCountOptionsForType(c.roomType).includes(v) ? null : `${c.roomType} 고객은 방 수를 ${roomCountOptionsForType(c.roomType).join("·")}개 중에서 정해요.`),
  },
  {
    id: "custBathCount",
    label: "희망 화장실 수",
    match: /화장실|욕실/,
    example: "1개",
    howTo: "'1개'처럼 개수를 말씀하세요. 투룸·3룸+·오피스텔·아파트 고객에게만 있어요.",
    fillable: true,
    state: (c) => (!needsRoomBathCounts(c.roomType) ? "noSlot" : (c.bathroomCount ?? 0) > 0 ? "has" : "empty"),
    noSlotText: (c) => `${c.roomType ?? "이"} 고객은 희망 화장실 수 항목이 없어요.`,
    read: (c) => `희망 화장실 수는 ${c.bathroomCount}개예요.`,
    parse: (raw) => {
      const n = parseCountInput(raw);
      return n === null ? null : String(n);
    },
    apply: (c, v) => ({ ...c, bathroomCount: Number(v) }),
    show: (v) => `${v}개`,
    ask: "희망 화장실이 몇 개인가요? 예) 1개",
    choices: ["1개", "2개"],
    rejects: (c, v) => (bathroomCountOptionsForType(c.roomType).includes(v) ? null : `${c.roomType} 고객은 화장실 수를 ${bathroomCountOptionsForType(c.roomType).join("·")}개 중에서 정해요.`),
  },
  {
    id: "custLand",
    label: "희망 지목",
    match: /지목/,
    example: "대 / 임야 / 잡종지",
    howTo: "토지 고객의 희망 지목을 '대', '임야', '잡종지'처럼 말씀하세요.",
    fillable: true,
    state: (c) => (c.roomType !== "토지" ? "noSlot" : (c.landCategory ?? "").trim() ? "has" : "empty"),
    noSlotText: () => "토지 고객에게만 있는 항목이에요.",
    read: (c) => `희망 지목은 ${c.landCategory}이에요.`,
    parse: parseLandCategory,
    apply: (c, v) => ({ ...c, landCategory: v }),
    show: (v) => v,
    ask: "희망 지목을 말씀해 주세요. 예) 대, 임야, 잡종지",
    choices: ["대", "전", "답", "임야"],
  },
  {
    id: "custMemo",
    label: "메모",
    match: /메모|특이사항|추가내용/,
    example: "반려동물 키워요 / 오전에만 연락",
    howTo: "고객 메모에 적을 내용을 그대로 말씀하세요. 반려동물 같은 내용도 여기에 적어요(전용 칸이 없어요). 이미 메모가 있으면 덮어쓰지 않아요.",
    fillable: true,
    state: (c) => ((c.notes ?? "").trim() ? "has" : "empty"),
    read: (c) => {
      const n = (c.notes ?? "").trim();
      return `메모: ${n.length > 200 ? `${n.slice(0, 200)}…(이하 고객 화면에서 확인)` : n}`;
    },
    parse: (raw) => {
      const t = raw.trim();
      return t.length >= 1 && t.length <= 300 ? t : null;
    },
    apply: (c, v) => ({ ...c, notes: v.trim() }),
    change: (c, v) => ({ ...c, notes: [(c.notes ?? "").trim(), v.trim()].filter(Boolean).join("\n") }),
    show: (v) => v.trim(),
    ask: "메모에 적을 내용을 말씀해 주세요. 예) 반려동물 키워요",
  },
  {
    id: "custBudget",
    label: "예산",
    match: /예산|보증금|월세|금액|가격|얼마/,
    example: "(읽기만 가능)",
    howTo: "예산은 범위(보증금·월세의 최소~최대)라 고객 화면에서 입력해 주세요. 비서는 읽어 드리기만 해요.",
    fillable: false,
    state: (c) => ((c.budget ?? "").trim() ? "has" : "empty"),
    read: (c) => `예산은 ${c.budget}이에요.`,
  },
];

const BY_ID = new Map<string, CustFieldDef>(CUSTOMER_FIELD_DEFS.map((d) => [d.id, d]));
export const isCustField = (id: string): id is CustFieldId => BY_ID.has(id);
export const custFieldDef = (id: CustFieldId): CustFieldDef => BY_ID.get(id)!;
export function customerFieldOfText(n: string): CustFieldId | null {
  for (const d of CUSTOMER_FIELD_DEFS) if (d.match.test(n)) return d.id;
  return null;
}

/** 고객 한 명의 칸 하나를 읽은 결과 */
export function valueOfCustomer(c: Customer, id: CustFieldId): { state: FieldState; text: string } {
  const def = custFieldDef(id);
  const state = def.state(c);
  if (state === "noSlot") return { state, text: def.noSlotText?.(c) ?? `이 고객은 ${def.label} 항목이 없어요.` };
  if (state === "empty") return { state, text: `${def.label} 값이 들어 있지 않아요.` };
  return { state, text: def.read(c) };
}

/** 고객의 비어 있는 칸을 채울 저장 계획. 내 고객(비공유·계약완료 아님)만, 비어 있을 때만. 저장 직전에도 같은 함수로 다시 확인한다 */
export function planCustomerFill(o: { change?: boolean; field: CustFieldId; customerId?: string; value: string; customers: readonly Customer[]; myId: string | null; now?: Date }): FillPlan | FillBlocked {
  const c = o.customers.find((x) => x.id === o.customerId);
  if (!c || !isPrivateItem(c, o.myId) || c.contractCompleted) return { error: "내 고객만 수정할 수 있어요. 고객을 찾지 못했거나 공유 중·계약완료·다른 사람의 고객이라 저장하지 않았어요. 고객 화면에서 확인해 주세요." };
  const def = custFieldDef(o.field);
  if (!def.fillable || !def.apply || def.state(c) !== (o.change ? "has" : "empty")) return { error: "그사이 그 칸이 채워졌거나 바뀌어서 저장하지 않았어요. 다시 확인해 주세요." };
  const why = def.rejects?.(c, o.value) ?? null;
  if (why) return { error: why, retry: true };
  const next = o.change && def.change ? def.change(c, o.value) : def.apply(c, o.value);
  if (o.change && JSON.stringify(next) === JSON.stringify(c)) return { error: "이미 같은 값이에요. 바꾸지 않았어요." };
  return { customerNext: { ...next, updatedAt: (o.now ?? new Date()).toISOString() }, customerBase: c, where: "이 고객" };
}
