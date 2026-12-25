/**
 * AI 비서 신규 고객 등록(10단계).
 * 말 한 문장을 읽어 칸을 채우고, 빠진 필수 칸을 등록폼 순서대로 한 칸씩 묻는다.
 * 어떤 칸이 필요한지·값이 맞는지는 앱의 등록 규칙(getMissingCustomerFields, buildCustomerFromDraft)이 정한다.
 * AI는 값을 읽거나 저장하지 않는다. 저장은 화면과 같은 upsertCustomer 흐름(중복 번호 확인 포함)만 쓴다.
 */
import { koreanAreaDigits } from "@/lib/aiAssistantNormalize";
import { spokenPhoneDigits } from "@/lib/aiAssistantAi";
import { placeHint } from "@/lib/aiAssistantPlaceFix";
import { custFieldDef, type CustFieldId } from "@/lib/aiAssistantCustomerFields";
import { parseBuildingKind, parseMoneyInput, parsePhoneInput } from "@/lib/aiAssistantFields";
import { PROPERTY_OPTIONS, ROOM_TYPES, needsRoomBathCounts } from "@/lib/constants";
import { buildCustomerFromDraft, customerValidationInputFromDraft, effectiveCustomerDealType } from "@/lib/customerFromDraft";
import {
  applyCustomerDealType,
  applyCustomerDepositInput,
  applyCustomerRoomType,
  createCustomerFormDraft,
  customerCanSelectOptions,
  type CustomerFormDraft,
} from "@/lib/customerFormDraft";
import { getMissingCustomerFields, type CustomerFieldKey } from "@/lib/customerValidation";
import { formatDepositRent, formatMoney, formatPhoneInput } from "@/lib/format";
import { formatDisplayDate } from "@/lib/date";
import { groupDongsByGu } from "@/lib/preferredLocation";
import type { BuildingKind, Customer, DealType, RoomType } from "@/lib/types";

export type CustRegState = {
  draft: CustomerFormDraft;
  /** 지금 묻고 있는 칸(없으면 처음 말·확인 단계) */
  asking: CustomerFieldKey | "name" | null;
  /** 이름을 한 번 물었는지 */
  nameAsked: boolean;
  /** 확인 단계(요약을 보여 주고 [저장하기]를 기다림) */
  stage: "ask" | "confirm";
  startedAt: number;
};

export const CUST_REG_TTL_MS = 10 * 60 * 1000;
export const CUST_REG_SAVE = "저장하기";
export const CUST_REG_CANCEL = "등록 취소";

export const newCustReg = (now = Date.now()): CustRegState => ({
  draft: createCustomerFormDraft(),
  asking: null,
  nameAsked: false,
  stage: "ask",
  startedAt: now,
});

const ROOM_ALIAS: [RegExp, RoomType][] = [
  [/아파트/, "아파트"],
  [/원룸/, "원룸"],
  [/투룸/, "투룸"],
  [/쓰리룸|3룸/, "3룸+"],
  [/오피스텔/, "오피스텔"],
  [/상가/, "상가"],
  [/사무실|오피스/, "사무실"],
  [/토지|땅/, "토지"],
  [/건물|빌딩/, "건물"],
];

export function parseRoomTypeInput(raw: string): RoomType | null {
  const all = raw.replace(/\s+/g, "");
  // 건물 종류 이름("상가주택")의 상가·주택을 매물 유형으로 읽지 않는다. 종류만 말해도 건물이다
  const t = all.replace(/상가주택|다가구(?:주택)?|다세대(?:주택)?|다중주택|단독주택/g, "");
  for (const [re, type] of ROOM_ALIAS) if (re.test(t)) return type;
  if (t !== all) return "건물";
  return ROOM_TYPES.find((r) => t.includes(r)) ?? null;
}

export function parseDealTypeInput(raw: string): DealType | null {
  const t = raw.replace(/\s+/g, "");
  if (/월세|반전세/.test(t)) return "월세";
  if (/전세/.test(t)) return "전세";
  if (/매매|매수|사려|살려|구매/.test(t)) return "매매";
  // "보증금 500에 월 45"처럼 월세라는 말 없이 보증금과 월 금액을 말하면 월세다
  if (/보증금\d.*(?:에|\/)월\d/.test(t)) return "월세";
  return null;
}

/** "2억", "1억5천~2억", "2억에서 3억" 한 칸의 금액(들). 단일이면 to가 없다 */
// 금액 한 덩어리("1억 2000만원", "1억 2천", "5천 5백만", "50만원", "1000"). 띄어쓰기가 있어도 억 뒤의 나머지를 버리지 않는다
// "3억4천5백"·"5천5백"의 백 단위도 버리지 않는다. 억 뒤의 단위 없는 숫자는 전화번호("3억 010-…")·번지·호실·평수가 아닐 때만 금액이다
const EOK_REST = String.raw`(?:\s*\d[\d,.]*\s*천(?:\s*\d\s*백)?(?:\s*만\s*원?)?|\s*\d\s*백(?:\s*만\s*원?)?|\s*\d[\d,.]*\s*만\s*원?|\s*[1-9]\d{2,3}(?!\d|-\d+(?!\d|\s*억)|\s*(?:호|평|번지|층|동|㎡|년|세대)))?`;
const MONEY_ONE = String.raw`\d[\d,.]*\s*억${EOK_REST}|\d[\d,.]*\s*천(?:\s*\d\s*백(?:\s*만\s*원?)?|\s*\d[\d,.]*\s*만\s*원?)?|\d\s*백(?:\s*만\s*원?)?(?![가-힣]*\s*(?:호|평))|\d[\d,.]*\s*(?:만\s*)?원?`;

/** 문장에서 `key` 바로 뒤의 금액(범위 포함)을 그대로 떼어 낸다. 없으면 undefined */
export function moneyAfter(raw: string, key: RegExp): string | undefined {
  const m = raw.match(new RegExp(`(?:${key.source})\\s*((?:${MONEY_ONE})(?:\\s*(?:~|-|에서|부터)\\s*(?:${MONEY_ONE}))?)`));
  return m?.[1]?.trim();
}

// ── 한글 금액·"1000에 50"·"전세 투룸 2억" 읽기(매물·고객 등록 공통) ────────────────────
const KOR_DIGIT: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
/** "이천오백"→2500, "오십"→50 (천·백·십 단위, 9999까지) */
function korSmall(str: string): number {
  let total = 0;
  let cur = 0;
  for (const ch of str) {
    if (KOR_DIGIT[ch]) cur = KOR_DIGIT[ch]!;
    else if (ch === "천" || ch === "백" || ch === "십") {
      total += (cur || 1) * (ch === "천" ? 1000 : ch === "백" ? 100 : 10);
      cur = 0;
    }
  }
  return total + cur;
}
/** 한글 금액 한 덩어리를 만원 단위 숫자로("이억오천"→25000, "오십만"→50, "천오백"→1500). 읽지 못하면 null */
function korAmount(run: string): number | null {
  const t = run.replace(/\s+/g, "");
  if (t.includes("억")) {
    const [a = "", b = ""] = t.split("억");
    const big = korSmall(a) || 1;
    const rest = korSmall(b.replace(/만$/, ""));
    return big * 10000 + rest;
  }
  const v = korSmall(t.replace(/만$/, ""));
  return v > 0 ? v : null;
}
const KOR_RUN = "[일이삼사오육칠팔구십백천]+(?:억[일이삼사오육칠팔구십백천]*)?만?|억[일이삼사오육칠팔구십백천]*만?";
/** 문장 속 한글 금액("이억 오천", "천오백", "팔십")을 "25000만", "1500만", "80만"처럼 숫자로 바꾼다. 단위(천·백·십·억)가 없는 말("이사")은 건드리지 않는다 */
export function koreanMoneyDigits(raw: string): string {
  const re = new RegExp(`(?<![가-힣\\d])((?:${KOR_RUN})(?:\\s+(?:${KOR_RUN}))?)(?=원|에|이하|이상|부터|까지|정도|쯤|으로|[^가-힣]|$)`, "g");
  return raw.replace(re, (m, run: string) => {
    if (!/[천백십억]/.test(run)) return m;
    let r = run;
    // 두 덩어리("일억 이천")는 앞이 억으로 끝날 때만 한 금액으로 합친다
    const parts = r.split(/\s+/);
    if (parts.length === 2 && !/억$|억[일이삼사오육칠팔구십백천]*$/.test(parts[0]!)) r = parts[0]!;
    const v = korAmount(r);
    return v === null ? m : `${v}만${m.slice(r.length)}`;
  });
}

const PAIR_TOK = String.raw`(?:\d[\d,.]*\s*억${EOK_REST}|\d[\d,.]*\s*천(?:\s*\d\s*백)?(?:\s*만\s*원?)?|\d\s*백(?:\s*만\s*원?)?|\d[\d,.]*(?:\s*만\s*원?)?)`;
const PAIR_RENT = String.raw`\d[\d,.]*\s*(?:백\s*(?:만\s*원?)?|만\s*원?|천)?`;
// 앞뒤 금액이 범위("500~1000에 40~50")이면 상한까지 함께 떼어 낸다
const PAIR_ENA = new RegExp(String.raw`(?<![\d.,-]|\d\s*[억천백]\s*)(${PAIR_TOK}(?:\s*(?:~|에서|부터)\s*${PAIR_TOK})?)\s*(?:에(?!서)|\/)\s*(?:월세?)?\s*(${PAIR_RENT}(?:\s*(?:~|-|에서|부터)\s*${PAIR_RENT})?)(?![\d-]|\s*(?:평|호|층|㎡|개|동|번|시|월|일|년|명))`);
const PAIR_SPACE = new RegExp(String.raw`(?<![\d-])(\d{3,4})\s+(\d{2,3})(?![\d-]|\s*(?:평|호|층|㎡|개|동|번|시|월|일|년|명))`);

/** 월세 거래의 보증금·월세 말. "보증금 1000 월세 50", "월세 1000에 50", "1000/50", "보증금 500에 월 45", "월세 1000 50"을 읽는다 */
export function readRentMoney(raw: string): { dep?: string; rent?: string } {
  const t = koreanMoneyDigits(raw);
  const dep = moneyAfter(t, /보증금/);
  const rent = moneyAfter(t, /월세/);
  if (dep && rent) return { dep, rent };
  const sp = dep ? null : t.match(PAIR_SPACE);
  const pair = t.match(PAIR_ENA) ?? (sp && (!rent || sp[1] === rent.replace(/\D/g, "")) ? sp : null);
  if (pair) return { dep: pair[1]!.trim(), rent: pair[2]!.trim() };
  return { dep, rent };
}

const PRICE_STOP = /관리비|월세|보증금|입주|대출|주차|엘리베이터|엘베|보증보험|메모|특이사항|옵션|임차인|임대인|집주인|010/;
/** 전세·매매 금액 말. 거래종류 바로 뒤가 아니어도("전세 투룸 2억", "매매 아파트 5억 5천") 몇 글자 안의 금액을 읽는다. 평수·방 수 같은 숫자는 건너뛴다 */
export function readPriceMoney(raw: string, keyRe: RegExp): string | undefined {
  const t = koreanMoneyDigits(raw);
  const direct = moneyAfter(t, keyRe);
  // "전세 3룸 3억"의 3처럼 금액이 아닌 숫자를 읽었으면 그다음 금액을 찾는다
  if (direct && parseMoneyRange(direct)) return direct;
  const k = t.match(keyRe);
  if (!k || k.index === undefined) return undefined;
  let win = t.slice(k.index + k[0].length, k.index + k[0].length + 24);
  const stop = win.search(PRICE_STOP);
  if (stop >= 0) win = win.slice(0, stop);
  for (const m of win.matchAll(/(?<![\d-])\d[\d,.]*/g)) {
    const after = win.slice(m.index! + m[0].length);
    if (/^\s*(?:룸|평|호|층|개|명|㎡|동|번|시|일|월|년|%|명)/.test(after) && !/^\s*(?:억|천|만)/.test(after)) continue;
    const got = moneyAfter(win.slice(m.index!), /(?:)/);
    if (got && parseMoneyRange(got)) return got;
  }
  return undefined;
}

export function parseMoneyRange(raw: string): { from: number; to?: number } | null {
  const parts = raw.split(/\s*(?:~|-|에서|부터|까지)\s*/).filter((p) => p.trim());
  const one = (s: string): number | null => {
    let t = s.trim().replace(/,/g, "");
    // "2억 5000"은 2억 5000만원이다(억 뒤 단위 없는 숫자는 만원)
    const eok = t.match(/^(\d[\d,.]*)\s*억\s*(\d{3,4})$/);
    if (eok) return Math.round(parseFloat(eok[1]!.replace(/,/g, "")) * 10000) + Number(eok[2]);
    const full = t;
    while (t) {
      // 단위 없는 숫자는 만원으로 본다("월세 50", "보증금 1000"). 너무 작은 숫자는 읽지 않는다
      if (/^\d{2,}$/.test(t)) return Number(t);
      const v = parseMoneyInput(t);
      // 끝을 잘라 읽을 때 잘려 나간 쪽에 숫자가 있으면 금액을 일부만 읽은 것이다. 틀린 값을 넣지 않고 못 읽은 것으로 한다
      if (v !== null) return /\d/.test(full.slice(t.length)) ? null : v;
      t = t.slice(0, -1);
    }
    return null;
  };
  const a = parts[0] ? one(parts[0]) : null;
  if (a === null) return null;
  const b = parts[1] ? one(parts[1]) : null;
  return b !== null && b >= a ? { from: a, to: b } : { from: a };
}

const NEED_KEYS: { re: RegExp; id: CustFieldId }[] = [
  { re: /대출/, id: "custLoan" },
  { re: /보증보험/, id: "custInsurance" },
  { re: /엘리베이터|엘베/, id: "custElevator" },
  { re: /주차/, id: "custParking" },
];

/** 등록 칸 키 → 앱 규칙에 쓰는 고객 칸 */
const KEY_TO_CUST: Partial<Record<CustomerFieldKey, CustFieldId>> = {
  roomCount: "custRoomCount",
  bathroomCount: "custBathCount",
  usableArea: "custArea",
  preferredLocation: "custLocation",
  moveIn: "custMoveIn",
  loan: "custLoan",
  insurance: "custInsurance",
  parking: "custParking",
  elevator: "custElevator",
};

/** 칸 정의(parse·apply·rejects)로 한 칸을 넣는다. 못 읽으면 null, 안 되는 값이면 { error } */
function applyDef(d: CustomerFormDraft, id: CustFieldId, raw: string): CustomerFormDraft | { error: string } | null {
  const def = custFieldDef(id);
  if (!def.parse || !def.apply) return null;
  const v = def.parse(raw);
  if (v === null) return null;
  const why = def.rejects?.(d as unknown as Customer, v);
  if (why) return { error: why };
  const out = def.apply(d as unknown as Customer, v) as unknown as Record<string, unknown>;
  const next = { ...d } as Record<string, unknown>;
  for (const k of Object.keys(d)) if (k in out && out[k] !== undefined) next[k] = out[k];
  return next as unknown as CustomerFormDraft;
}

const isErr = (x: unknown): x is { error: string } => !!x && typeof x === "object" && "error" in (x as object);

function setMoney(d: CustomerFormDraft, key: "deposit" | "monthlyRent", m: { from: number; to?: number }): CustomerFormDraft {
  if (key === "deposit") {
    const base = applyCustomerDepositInput({ ...d, depositSingle: m.to === undefined }, "from", m.from, false);
    return m.to !== undefined ? applyCustomerDepositInput(base, "to", m.to, false) : base;
  }
  return m.to !== undefined
    ? { ...d, monthlyRent: m.from, monthlyRentTo: m.to, monthlyRentSingle: false }
    : { ...d, monthlyRent: m.from, monthlyRentTo: m.from, monthlyRentSingle: true };
}

/** 한 칸에 맞는 대답을 읽는다. null이면 못 읽음, { error }면 안 되는 값 */
export function answerCustField(s: CustRegState, key: CustomerFieldKey | "name", raw: string): CustomerFormDraft | { error: string } | null {
  const d = s.draft;
  const text = raw.trim();
  if (!text) return null;
  switch (key) {
    case "name": {
      const name = text.replace(/\s*(?:고객|손님|님)?\s*(?:이에요|예요|입니다|이요|요)?[.!]*$/g, "").trim();
      return name && name.length <= 20 && !/\d{3,}/.test(name) ? { ...d, name } : null;
    }
    case "phone": {
      const p = parsePhoneInput(text);
      return p ? { ...d, phone: formatPhoneInput(p) } : null;
    }
    case "roomType": {
      const t = parseRoomTypeInput(text);
      return t ? applyCustomerRoomType(d, t, { clearRentOnLandOrBuilding: true }) : null;
    }
    case "buildingKind": {
      const k = parseBuildingKind(text);
      return k ? { ...d, buildingKind: k as BuildingKind } : null;
    }
    case "dealType": {
      const t = parseDealTypeInput(text);
      return t ? applyCustomerDealType(d, t) : null;
    }
    case "deposit": {
      if (d.dealType === "월세" && /보증금?\s*(?:은|이)?\s*없|무보증/.test(text)) {
        return { ...d, deposit: 0, depositTo: 0, depositSingle: true, depositNone: true, depositToNone: true, insuranceNeeded: "" };
      }
      const m = parseMoneyRange(text);
      return m ? setMoney(d, "deposit", m) : null;
    }
    case "depositTo": {
      const m = parseMoneyRange(text);
      return m ? applyCustomerDepositInput({ ...d, depositSingle: false }, "to", m.from, false) : null;
    }
    case "monthlyRent": {
      const m = parseMoneyRange(text);
      return m ? setMoney(d, "monthlyRent", m) : null;
    }
    case "monthlyRentTo": {
      const m = parseMoneyRange(text);
      return m ? { ...d, monthlyRentTo: m.from, monthlyRentSingle: false } : null;
    }
    default: {
      const id = KEY_TO_CUST[key];
      return id ? applyDef(d, id, text) : null;
    }
  }
}

/** 한 문장에서 읽을 수 있는 칸을 모두 채운다(이미 채운 칸은 덮어쓰지 않는다). 읽은 칸 수를 함께 준다 */
export function readCustSentence(s: CustRegState, rawIn: string): { state: CustRegState; filled: string[]; error?: string } {
  const raw = koreanAreaDigits(spokenPhoneDigits(rawIn));
  let d = s.draft;
  const filled: string[] = [];
  let error: string | undefined;
  const put = (label: string, next: CustomerFormDraft | { error: string } | null) => {
    if (isErr(next)) {
      error ??= next.error;
      return;
    }
    if (next) {
      d = next;
      filled.push(label);
    }
  };

  const phone = raw.match(/0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{4}/);
  if (phone && !d.phone) put("전화번호", answerCustField({ ...s, draft: d }, "phone", phone[0]));
  if (!d.name) {
    // 후보를 차례로 보고 이름처럼 보이는 첫 번째를 쓴다("고객 등록해줘"의 "등록해줘"는 이름이 아니다)
    const NOT_NAME = /^(?:새|신규|새로운|내|우리|이번|다음|등록|추가|이름|전화|번호|만들|새로|등록해|추가해|입니다)/;
    const cands = [
      raw.match(/이름(?:은|이)?\s*([가-힣]{2,4})(?![가-힣])/)?.[1],
      raw.match(/([가-힣]{2,4})\s*(?:고객|손님)/)?.[1],
      raw.match(/(?:고객|손님)\s*([가-힣]{2,4})(?![가-힣])/)?.[1],
      raw.match(/(?:^|\s)([가-힣]{2,4})\s*(?:님|씨)?\s*0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{4}/)?.[1],
    ];
    const name = cands.find((c) => c && !parseRoomTypeInput(c) && !parseDealTypeInput(c) && !NOT_NAME.test(c));
    if (name) put("고객명 또는 명칭", { ...d, name });
  }
  if (!d.roomType) {
    const t = parseRoomTypeInput(raw);
    if (t) put("매물 유형", applyCustomerRoomType(d, t, { clearRentOnLandOrBuilding: true }));
  }
  if (d.roomType && d.roomType === "건물" && !d.buildingKind) {
    const k = parseBuildingKind(raw);
    if (k) put("건물 종류", { ...d, buildingKind: k as BuildingKind });
  }
  if (!d.dealType && d.roomType !== "토지" && d.roomType !== "건물") {
    const t = parseDealTypeInput(raw);
    if (t) put("거래종류", applyCustomerDealType(d, t));
  }
  const deal = effectiveCustomerDealType(d);
  if (deal === "월세") {
    const { dep, rent } = readRentMoney(raw);
    if (!d.deposit && /보증금?\s*(?:은|이)?\s*없|무보증/.test(raw)) put("보증금", answerCustField({ ...s, draft: d }, "deposit", "보증금 없음"));
    else if (!d.deposit) {
      const m = dep ? parseMoneyRange(dep) : null;
      if (m) put("보증금", setMoney(d, "deposit", m));
    }
    if (!d.monthlyRent) {
      const m = rent ? parseMoneyRange(rent) : null;
      if (m) put("월세", setMoney(d, "monthlyRent", m));
    }
  } else if (deal === "전세" || deal === "매매") {
    const price = readPriceMoney(raw, new RegExp(`${deal}(?:가)?|예산|보증금`));
    const m = price ? parseMoneyRange(price) : null;
    if (m && !d.deposit) put(deal === "매매" ? "매매가" : "보증금", setMoney(d, "deposit", m));
  }
  // 대출·보증보험·엘리베이터·주차: 키워드 뒤 ~ 다음 키워드 앞까지를 그 칸의 대답으로 읽는다
  const hits = NEED_KEYS.map((k) => ({ ...k, at: raw.search(k.re) })).filter((k) => k.at >= 0).sort((a, b) => a.at - b.at);
  hits.forEach((h, i) => {
    const seg = raw.slice(h.at, hits[i + 1]?.at ?? raw.length);
    const key = h.id === "custLoan" ? "loan" : h.id === "custInsurance" ? "insurance" : h.id === "custElevator" ? "elevator" : "parking";
    const def = custFieldDef(h.id);
    // 이미 채운 칸·이 고객에게 없는 칸은 읽지 않는다
    const has = (d as unknown as Record<string, unknown>)[{ loan: "loanNeeded", insurance: "insuranceNeeded", elevator: "elevatorNeeded", parking: "parkingType" }[key]];
    if ((has === "유" || has === "무") || def.state(d as unknown as Customer) === "noSlot") return;
    put(def.label, applyDef(d, h.id, seg));
  });
  // 말한 구·동 이름이 서울에 없거나 그 구에 속하지 않으면 비슷한 이름을 되묻는다(조용히 바꿔 넣지 않는다)
  const placeFix = !d.preferredDongs.length ? placeHint(raw, { jibun: false }) : null;
  if (placeFix) error ??= placeFix.message;
  else if (!d.preferredDongs.length) put("희망 지역", applyDef(d, "custLocation", raw));
  if (d.roomType !== "토지") {
    const mv = raw.search(/입주/);
    // 입주 말은 다음 조건 말(대출·보증보험·엘리베이터·주차·메모) 앞까지만 본다
    const tail = raw.slice(mv);
    const stop = tail.slice(2).search(/대출|보증보험|엘리베이터|엘베|주차|메모|특이사항|옵션/);
    if (mv >= 0 && !d.moveInFrom && !d.nonOccupancy) put("입주일", applyDef(d, "custMoveIn", stop >= 0 ? tail.slice(0, stop + 2) : tail));
  }
  const py = raw.match(/\d+(?:\.\d+)?\s*(?:평|㎡)/);
  if (py && !d.usableArea && custFieldDef("custArea").state(d as unknown as Customer) === "empty") put("평형", applyDef(d, "custArea", py[0]));
  if (d.roomType === "토지" && !d.landCategory) put("지목", applyDef(d, "custLand", raw));
  if (needsRoomBathCounts(d.roomType)) {
    const rc = raw.match(/방\s*(\d)\s*개?/);
    if (rc) put("방 수", applyDef(d, "custRoomCount", rc[1]!));
    const bc = raw.match(/화장실\s*(\d)\s*개?/);
    if (bc) put("화장실 수", applyDef(d, "custBathCount", bc[1]!));
  }
  // 덧붙이는 내용: 메모(말 끝까지), 희망 옵션
  const memoAt = raw.search(/메모|특이사항/);
  if (memoAt >= 0 && !d.notes.trim()) {
    const body = raw.slice(memoAt).replace(/^(?:메모|특이사항)\s*(?:는|은|:|-)?\s*/, "").replace(/\s*(?:라고|이라고)?\s*(?:적어|남겨|넣어|추가)\s*(?:줘요?|주세요|달라)?[.!]*$/, "").trim();
    if (body) put("메모", applyDef(d, "custMemo", body));
  }
  if (customerCanSelectOptions(d.roomType) && !d.preferredOptions.length) {
    const found = PROPERTY_OPTIONS.filter((o) => raw.includes(o));
    if (found.length && /옵션|필요|원해|있어야|희망/.test(raw)) put("희망 옵션", { ...d, preferredOptions: found, optionsNone: false });
  }
  return { state: { ...s, draft: d }, filled, error };
}

/** 등록폼에서 비어 있는 필수 칸(화면 순서). 이름은 한 번 물어본다 */
export function custRegMissing(s: CustRegState): CustomerFieldKey[] {
  return getMissingCustomerFields(customerValidationInputFromDraft(s.draft, { requireArea: true }));
}

/** 읽은 칸을 알리는 말. 틀리면 안 되는 값(금액·전화번호·주소)은 값까지 되읽어 말로 고치게 한다 */
export function readLead(filled: readonly string[], back: string): string {
  if (!filled.length) return "";
  return `${filled.join("·")}을(를) 읽었어요${back ? ` (${back}). 틀린 것이 있으면 바로 말씀해 주세요` : ""}. `;
}

/** 읽은 칸 중 금액·전화번호·희망 지역의 값을 되읽는 말(없으면 빈 문자열) */
export function custReadBack(d: CustomerFormDraft, filled: readonly string[]): string {
  const out: string[] = [];
  const sale = effectiveCustomerDealType(d) === "매매";
  const range = (a: number, b: number, noun: string) => `${noun} ${formatMoney(a)}원${b > a ? `~${formatMoney(b)}원` : ""}`;
  if (filled.includes("보증금") || filled.includes("매매가")) out.push(range(d.deposit, d.depositTo, sale ? "매매가" : "보증금"));
  if (filled.includes("월세")) out.push(range(d.monthlyRent, d.monthlyRentTo, "월세"));
  if (filled.includes("전화번호")) out.push(`전화 ${formatPhoneInput(d.phone)}`);
  if (filled.includes("희망 지역") && d.preferredDongs.length) out.push(`지역 ${d.preferredDongs.map((x) => x.split("|").reverse().join(" ")).join(", ")}`);
  return out.join(", ");
}

// ── 빠진 칸을 묶음으로 알리기(앱 고객 입력 단계 `customerSteps` 순서) ───────────────
const CUST_GUIDE_GROUPS: { label: string; keys: (CustomerFieldKey | "name")[] }[] = [
  { label: "거래·유형", keys: ["dealType", "roomType", "buildingKind", "roomCount", "bathroomCount", "usableArea"] },
  { label: "금액", keys: ["deposit", "depositTo", "monthlyRent", "monthlyRentTo"] },
  { label: "희망 지역", keys: ["preferredLocation"] },
  { label: "입주·조건", keys: ["moveIn", "loan", "insurance", "parking", "elevator"] },
  { label: "연락처", keys: ["name", "phone"] },
];
const CUST_GUIDE_MAX = 6;
const CUST_GUIDE_ALL = 8;

const custIsSale = (d: CustomerFormDraft) => effectiveCustomerDealType(d) === "매매" || d.roomType === "토지" || d.roomType === "건물";

function custKeyName(d: CustomerFormDraft, k: CustomerFieldKey | "name"): string {
  const names: Partial<Record<CustomerFieldKey | "name", string>> = {
    name: "고객명 또는 명칭(선택)", phone: "전화번호", dealType: "거래종류", roomType: "유형", buildingKind: "건물 종류", roomCount: "방 수", bathroomCount: "화장실 수", usableArea: "평형",
    deposit: custIsSale(d) ? "매매가" : "보증금", depositTo: custIsSale(d) ? "매매가 상한" : "보증금 상한", monthlyRent: "월세", monthlyRentTo: "월세 상한",
    preferredLocation: "희망 지역", moveIn: "입주 희망일", loan: "대출", insurance: "보증보험", parking: "주차", elevator: "엘리베이터",
  };
  return names[k] ?? k;
}

/** 칸 하나를 말하는 예시(이 말을 그대로 해도 `readCustSentence`가 읽는다). 상한 칸은 앞 칸 예시에 포함해 따로 보이지 않는다 */
function custKeyExample(d: CustomerFormDraft, k: CustomerFieldKey | "name"): string {
  switch (k) {
    case "name": return "성내동 손님";
    case "phone": return "010-1234-5678";
    case "dealType": return "월세";
    case "roomType": return "원룸";
    case "buildingKind": return "다세대주택";
    case "roomCount": return "방 1개";
    case "bathroomCount": return "화장실 1개";
    case "usableArea": return "8평";
    case "deposit": return custIsSale(d) ? "매매 5억" : effectiveCustomerDealType(d) === "전세" ? "전세 2억" : "보증금 1000";
    case "monthlyRent": return "월세 50";
    case "preferredLocation": return "강동구 성내동";
    case "moveIn": return "입주 12월 25일";
    case "loan": return "대출 무관";
    case "insurance": return "보증보험 무관";
    case "parking": return "주차 무관";
    case "elevator": return "엘리베이터 무관";
    default: return "";
  }
}

export type CustRegGuide = { single: CustomerFieldKey | "name" | null; shown: (CustomerFieldKey | "name")[]; text: string };

/** 빠진 필수 칸(과 아직 묻지 않은 고객명)을 앱 단계 순서의 묶음으로 알린다. 하나만 남으면 single 로 알려 그 칸의 질문을 쓰게 한다 */
export function custRegGuide(s: CustRegState): CustRegGuide {
  const missing: (CustomerFieldKey | "name")[] = [...custRegMissing(s)];
  if (!s.draft.name.trim() && !s.nameAsked) missing.push("name");
  if (missing.length === 0) return { single: null, shown: [], text: "" };
  if (missing.length === 1) return { single: missing[0]!, shown: missing, text: "" };
  const shown: (CustomerFieldKey | "name")[] = [];
  const parts: string[] = [];
  const examples: string[] = [];
  for (const g of CUST_GUIDE_GROUPS) {
    const ks = g.keys.filter((k) => missing.includes(k));
    if (!ks.length) continue;
    if (shown.length && missing.length > CUST_GUIDE_ALL && shown.length + ks.length > CUST_GUIDE_MAX) break;
    shown.push(...ks);
    parts.push(`${g.label}(${ks.map((k) => custKeyName(s.draft, k)).join("·")})`);
    const ex = ks.map((k) => custKeyExample(s.draft, k)).filter(Boolean).join(" ");
    if (ex) examples.push(ex);
  }
  const rest = missing.length - shown.length;
  const text = `아직 필요한 것: ${parts.join(", ")}\n예) ${examples.join(", ")}${rest > 0 ? "\n나머지는 이어서 알려 드릴게요." : ""}`;
  return { single: null, shown, text };
}

/** 처음에 정보가 하나도 읽히지 않았을 때: 많이 말하도록 예시와 함께 안내 */
export const CUST_REG_OPENING =
  "고객 등록을 시작할게요. 아는 정보를 한 번에 말씀해 주세요. 빠진 것은 제가 다시 알려 드릴게요.\n예) 성내동 손님 010-1234-5678, 월세 원룸 8평, 보증금 1000에 월세 50, 입주 12월 25일";

/** 묻는 순서: 조건 칸들 → 고객명 또는 명칭(선택) → 전화번호. 앱 등록 화면의 연락처 단계(고객명 또는 명칭 → 전화번호)와 같다 */
export function custRegNextKey(s: CustRegState): CustomerFieldKey | "name" | null {
  const missing = custRegMissing(s);
  const rest = missing.filter((k) => k !== "phone");
  if (rest.length) return rest[0]!;
  if (!s.draft.name.trim() && !s.nameAsked) return "name";
  return missing.includes("phone") ? "phone" : null;
}

export function custRegAskText(s: CustRegState, key: CustomerFieldKey | "name"): string {
  const d = s.draft;
  const deal = effectiveCustomerDealType(d);
  switch (key) {
    case "name":
      return "고객명 또는 명칭을 말씀해 주세요. 예) 김철수, 성내동 손님 (없으면 '없음')";
    case "phone":
      return "고객 전화번호를 말씀해 주세요. 예) 010-1234-5678";
    case "roomType":
      return "어떤 유형을 찾나요? 아파트·원룸·투룸·3룸+·오피스텔·상가·사무실·토지·건물 중에서 말씀해 주세요.";
    case "buildingKind":
      return "건물 종류를 말씀해 주세요. 예) 다세대주택, 상가주택(다가구), 단독주택(다중주택), 근생건물";
    case "roomCount":
      return custFieldDef("custRoomCount").ask ?? "방은 몇 개인가요?";
    case "bathroomCount":
      return custFieldDef("custBathCount").ask ?? "화장실은 몇 개인가요?";
    case "usableArea":
      return custFieldDef("custArea").ask ?? "원하는 평형을 말씀해 주세요. 예) 12평";
    case "dealType":
      return "거래종류를 말씀해 주세요. 예) 월세 / 전세 / 매매";
    case "deposit":
      return d.dealType === "월세" ? "보증금은 얼마인가요? 예) 1000만원 (보증금이 없으면 '없음', 범위는 '500~1000만원')" : `${deal === "매매" ? "매매가" : "보증금"}는 얼마인가요? 예) 2억 (범위는 '2억~3억')`;
    case "depositTo":
      return `${deal === "매매" ? "매매가" : "보증금"}의 높은 쪽(까지) 금액을 말씀해 주세요.`;
    case "monthlyRent":
      return "월세는 얼마인가요? 예) 50만원 (범위는 '50~70만원')";
    case "monthlyRentTo":
      return "월세의 높은 쪽(까지) 금액을 말씀해 주세요.";
    case "preferredLocation":
      return custFieldDef("custLocation").ask ?? "희망 지역(동)을 말씀해 주세요. 예) 성내동";
    case "moveIn":
      return custFieldDef("custMoveIn").ask ?? "희망 입주일을 말씀해 주세요.";
    case "loan":
      return custFieldDef("custLoan").ask ?? "대출이 필요한가요?";
    case "insurance":
      return custFieldDef("custInsurance").ask ?? "전세보증보험이 필요한가요?";
    case "parking":
      return custFieldDef("custParking").ask ?? "주차가 필요한가요?";
    case "elevator":
      return custFieldDef("custElevator").ask ?? "엘리베이터가 필요한가요?";
    default:
      return "이 칸을 말씀해 주세요.";
  }
}

export const custRegChoices = (key: CustomerFieldKey | "name"): string[] | undefined => {
  if (key === "roomType") return [...ROOM_TYPES];
  if (key === "dealType") return ["월세", "전세", "매매"];
  if (key === "loan" || key === "insurance" || key === "parking" || key === "elevator") return ["필요해요", "무관해요"];
  if (key === "name") return ["없음"];
  return undefined;
};

/** 저장할 고객(등록 화면과 같은 변환). 필수 칸이 빠졌으면 null */
export function custRegBuild(s: CustRegState, now?: string): Customer | null {
  if (custRegMissing(s).length) return null;
  const d = { ...s.draft, name: s.draft.name.trim() || s.draft.phone };
  return buildCustomerFromDraft(d, { now });
}

const need = (v: unknown) => (v === "유" ? "필요" : v === "무" ? "무관" : null);

/** 확인 단계에 보여 줄 요약 */
export function custRegSummary(s: CustRegState): string {
  const c = custRegBuild(s);
  if (!c) return "";
  const rows: string[] = [`고객명 또는 명칭: ${c.name}`, `전화번호: ${c.phone}`, `유형: ${c.roomType}${c.buildingKind ? `(${c.buildingKind})` : ""}`, `거래: ${c.dealType} ${c.budget || formatDepositRent(c.dealType, c.deposit, c.monthlyRent)}`];
  if (c.roomCount) rows.push(`방 ${c.roomCount}개 · 화장실 ${c.bathroomCount ?? "-"}개`);
  if (c.usableArea) rows.push(`평형: ${c.usableArea}평`);
  if (c.landCategory) rows.push(`지목: ${c.landCategory}`);
  if (c.preferredOptions?.length) rows.push(`희망 옵션: ${c.preferredOptions.join("·")}`);
  if (c.notes) rows.push(`메모: ${c.notes.length > 60 ? `${c.notes.slice(0, 60)}…` : c.notes}`);
  const g = groupDongsByGu(c.preferredDongs ?? []);
  const loc = Object.entries(g).map(([gu, dongs]) => `${gu} ${dongs.join("·")}`).join(", ");
  if (loc) rows.push(`희망 지역: ${loc}`);
  if (c.nonOccupancy) rows.push("입주: 비입주");
  else if (c.moveInFrom) rows.push(`입주: ${c.moveInSingle ? formatDisplayDate(c.moveInFrom) : `${formatDisplayDate(c.moveInFrom)} ~ ${formatDisplayDate(c.moveInTo ?? c.moveInFrom)}`}`);
  for (const [label, v] of [["대출", c.loanNeeded], ["보증보험", c.insuranceNeeded], ["주차", c.parkingType], ["엘리베이터", c.elevatorNeeded]] as const) {
    const t = need(v);
    if (t && custAsked(s, label)) rows.push(`${label}: ${t}`);
  }
  return rows.join("\n");
}

/** 등록 화면이 실제로 묻는 칸만 요약에 넣는다(내부 기본값은 보여 주지 않는다) */
function custAsked(s: CustRegState, label: string): boolean {
  const id = ({ 대출: "custLoan", 보증보험: "custInsurance", 주차: "custParking", 엘리베이터: "custElevator" } as Record<string, CustFieldId>)[label];
  return !!id && custFieldDef(id).state(s.draft as unknown as Customer) !== "noSlot";
}

/** "고객 등록"에 값이 함께 실려 있어 말로 등록을 시작할지 본다(이름·번호·유형·거래·금액·지역 등) */
export function wantsCustomerRegister(raw: string): boolean {
  const t = raw.replace(/\s+/g, "");
  if (!/(?:고객|손님)/.test(t) || !/(?:등록|추가|만들|새로)/.test(t)) return false;
  if (/(?:화면|페이지|이동|열어|가줘|가자|보여)/.test(t)) return false;
  // 이미 등록된 것을 묻는 말("오늘 등록한 전세 매물 몇 개야")은 등록하려는 말이 아니다
  if (/등록한|등록했|등록된|등록돼|몇|있나|있어|알려|찾|검색|조회|누구|언제/.test(t)) return false;
  return /0\d{1,2}[-]?\d{3,4}[-]?\d{4}/.test(t) || !!parseRoomTypeInput(t) || !!parseDealTypeInput(t) || /[가-힣]{2,4}(?:고객|손님)/.test(raw.replace(/(?:새|신규|새로운)\s*(?:고객|손님)/g, ""));
}
