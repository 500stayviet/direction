/**
 * AI 비서 신규 매물 등록(10단계-2).
 * 말 한 문장을 읽어 칸을 채우고, 빠진 필수 칸을 한 칸씩 묻는다. 필요한 칸·값 규칙은 앱의 등록 규칙
 * (getMissingRequiredFields, propertyUnitError, applyPropertyListingDefaults 등)이 정한다.
 * 저장은 화면과 같은 upsertListedProperty와 같은 중복 확인(findRegistrationDuplicate)만 쓴다. AI는 쓰지 않는다.
 */
import { fieldDef, parseYesNoInput, type FieldId } from "@/lib/aiAssistantFields";
import { koreanAreaDigits } from "@/lib/aiAssistantNormalize";
import { spokenPhoneDigits } from "@/lib/aiAssistantAi";
import { placeHint } from "@/lib/aiAssistantPlaceFix";
import { parseMoneyRange, readPriceMoney, readRentMoney, parseDealTypeInput, parseRoomTypeInput } from "@/lib/aiAssistantRegister";
import {
  PROPERTY_OPTIONS,
  applyPropertyListingDefaults,
  createEmptyProperty,
  isBuildingType,
  isLandType,
  isRoomCountFixed,
  defaultRoomBathCounts,
  listingFieldsForRoomTypeChange,
  needsRoomBathCounts,
  isUnitRoomType,
  skipsResidentialExtras,
} from "@/lib/constants";
import { structuredUnitOf, syncUnitAddress } from "@/lib/duplicateEntity";
import { formatDepositRent, formatMoney, formatPhoneInput, needsJeonseInsurance, onlyDigits } from "@/lib/format";
import { getMissingRequiredFields, type PropertyFieldKey } from "@/lib/propertyValidation";
import { composeUnitAddress, parseUnitFromFree, validateUnitAddress } from "@/lib/propertyRoomNo";
import { propertyUnitError } from "@/lib/registrationReview";
import { canonicalizeDongName, findAllDongsInText, parseJibunDetail, parseSeoulAddress } from "@/lib/seoulRegions";
import { normalizeUnitCounts } from "@/lib/constants";
import { formatDisplayDate } from "@/lib/date";
import { parsePhoneInput } from "@/lib/aiAssistantFields";
import type { ListedProperty, PropertyWithUnit, RoomType } from "@/lib/types";

export type PropRegKey = PropertyFieldKey | "unit";

export type PropRegState = {
  p: PropertyWithUnit;
  /** 확인 단계에서 세부 정보 버튼을 눌러 한 칸씩 묻는 중인 칸 */
  detail?: FieldId | null;
  /** 월세 "보증금 없음"을 말했는지(저장하지 않는 초안 상태) */
  noDeposit: boolean;
  /** 옵션 "없음"을 말했는지 */
  optionsNone: boolean;
  /** 호실이 없는 매물(호실 없음)이라고 답했는지 */
  unitSkipped: boolean;
  /** 연락처 질문에 "공동중개가 아니에요"라고 답했는지 */
  notPartner: boolean;
  asking: PropRegKey | null;
  stage: "ask" | "confirm";
  startedAt: number;
};

export const PROP_REG_TTL_MS = 10 * 60 * 1000;
/** 건물 "상가수 및 주택수" 말(세대수·호실수 포함). 긴 말이 먼저 맞는다 */
const UNIT_KEY = /상가\s*수\s*(?:및|와|과|,)?\s*주택\s*수|방\s*[·,]?\s*상가\s*수|호실\s*수|세대\s*수|몇\s*세대|상가\s*수|주택\s*수/;

export const PROP_REG_SAVE = "저장하기";
export const PROP_REG_CANCEL = "등록 취소";

export const newPropReg = (now = Date.now()): PropRegState => ({
  p: createEmptyProperty() as PropertyWithUnit,
  noDeposit: false,
  optionsNone: false,
  unitSkipped: false,
  notPartner: false,
  asking: null,
  stage: "ask",
  startedAt: now,
});

type Err = { error: string };
const isErr = (x: unknown): x is Err => !!x && typeof x === "object" && "error" in (x as object);

/** 칸 정의(parse·apply·rejects)로 한 칸을 넣는다. 이 매물에 없는 칸이면 null */
/** force: 등록 화면이 지금 이 칸을 필수로 묻는 경우(목록 카드에는 안 보이는 칸이라도) 받는다 */
function applyDef(p: PropertyWithUnit, id: FieldId, raw: string, force = false): PropertyWithUnit | Err | null {
  const def = fieldDef(id);
  if (!def.parse || !def.apply) return null;
  if (!force && def.state?.(p) === "noSlot") return null;
  const v = def.parse(raw);
  if (v === null) return null;
  const why = def.rejects?.(p, v);
  if (why) return { error: why };
  return applyPropertyListingDefaults(def.apply(p, v));
}

/** "강동구 성내동 123-4", "성내동 123번지"를 앱 주소 모양("서울 강동구 성내동 123-4")으로. 번지가 없으면 error */
export function parseAddressInput(raw: string): string | Err | null {
  // 구·동 이름이 서울에 없거나 그 구에 속하지 않으면(받아쓰기 오류) 비슷한 이름을 되묻는다. 조용히 바꿔 넣지 않는다
  const hint = placeHint(raw);
  if (hint) return { error: hint.message };
  return parseAddressExact(raw);
}

function parseAddressExact(raw: string): string | Err | null {
  const t = raw.replace(/\s+/g, " ");
  let gu = "";
  let dong = "";
  let jibun = "";
  const full = t.match(/(?:서울(?:특별시)?\s*)?([가-힣]+구)\s+([가-힣0-9]+동)\s*(?:산\s*)?(\d+(?:-\d+)?)(?:번지)?/);
  if (full) {
    gu = full[1]!;
    dong = full[2]!;
    jibun = full[3]!;
  } else {
    const hits = findAllDongsInText(t);
    if (hits.length !== 1) return null;
    const h = hits[0]!;
    const c = canonicalizeDongName(h.dong, h.gu);
    if (!c.gu) return { error: `${c.dong}은 여러 구에 있어요. '강남구 ${c.dong} 123-4'처럼 구도 말씀해 주세요.` };
    gu = c.gu;
    dong = c.dong;
    const after = t.slice(h.end).match(/^\s*(?:산\s*)?(\d+(?:-\d+)?)(?:번지)?/);
    if (!after) return { error: `${gu} ${dong}의 번지까지 말씀해 주세요. 예) ${gu} ${dong} 123-4` };
    jibun = after[1]!;
  }
  const addr = `서울 ${gu} ${dong} ${jibun}`;
  const parsed = parseSeoulAddress(addr);
  if (!parsed.gu || !parsed.dong || !parseJibunDetail(parsed.detail).main) return { error: "서울 주소(구·동·번지)를 확인하지 못했어요. 예) 강동구 성내동 123-4" };
  return addr;
}

/** 지하 호실 말("b01호", "비01호", "B-101호")을 "B01호" 모양으로 맞춘다. "관리비 …"·"b동 101호"는 건드리지 않는다 */
export function basementHoText(raw: string): string {
  return raw.replace(/(^|[^가-힣A-Za-z0-9])(?:비|[bB])\s*-?\s*(\d{1,4}\s*호)(?![가-힣])/g, "$1B$2");
}

/** "502호", "101동 502호", "행복빌라 502호", "지하 101호"에서 건물명·호실을 읽는다 */
export function parseUnitInput(raw: string): { buildingName: string; room: string } | null {
  const t = basementHoText(raw.replace(/\s+/g, " ").trim());
  const m = t.match(/((?:[0-9A-Za-z]+\s*동\s*)?(?:지하\s*|B\s*)?\d{1,4}\s*호?)\s*$/i);
  if (!m || !/\d/.test(m[1]!)) return null;
  const room = m[1]!.replace(/\s+/g, " ").trim();
  const name = t.slice(0, m.index).replace(/(?:에|의|입니다|이에요|예요)$/, "").trim();
  return { buildingName: name.length <= 20 ? name : "", room: /호$/.test(room) ? room : `${room}호` };
}

function applyUnit(p: PropertyWithUnit, raw: string): PropertyWithUnit | Err | null {
  const u = parseUnitInput(raw);
  if (!u) return null;
  let unit = parseUnitFromFree(u.buildingName, u.room);
  // 동을 말하지 않았으면 단일 건물(동 없음)로 받는다(묻는 말에서 그렇게 안내한다)
  if (unit.dongMode === "unset") unit = { ...unit, dongMode: "single", dong: "" };
  const bad = validateUnitAddress(unit, { required: true });
  if (bad) return { error: bad };
  const c = composeUnitAddress(unit);
  return { ...p, unitAddress: unit, buildingName: c.buildingName, roomNo: c.roomNo };
}

function setRoomType(p: PropertyWithUnit, roomType: RoomType): PropertyWithUnit {
  const patch: Partial<PropertyWithUnit> = { roomType, ...listingFieldsForRoomTypeChange(p.roomType, roomType) };
  if (roomType === "건물") {
    Object.assign(patch, { dealType: "매매", monthlyRent: 0, roomNo: "", moveInFrom: "", moveInTo: "", moveInSingle: false, moveInVacant: false, moveInNegotiable: false, moveInDate: "", maintenanceIncludes: [], unitAddress: undefined, buildingName: "" });
  } else {
    patch.buildingKind = undefined;
  }
  if (skipsResidentialExtras(roomType)) {
    Object.assign(patch, { maintenanceIncludes: [], options: [], petAllowed: "무", loanAvailable: undefined, insuranceType: undefined });
  }
  if (roomType === "토지") {
    Object.assign(patch, { dealType: "매매", roomNo: "", parkingType: "유", parkingFee: undefined, moveInFrom: "", moveInTo: "", moveInSingle: false, moveInVacant: false, moveInNegotiable: false, moveInDate: "", unitAddress: undefined, buildingName: "" });
  }
  if (needsRoomBathCounts(roomType)) {
    // 신규 등록: 고정 투룸 외에는 방·화장실 수를 확정하지 않고 묻는다
    const d = defaultRoomBathCounts(roomType);
    patch.roomCount = isRoomCountFixed(roomType) ? d.roomCount : undefined;
    patch.bathroomCount = undefined;
  } else {
    patch.roomCount = roomType === "원룸" ? 1 : undefined;
    patch.bathroomCount = undefined;
  }
  if (!isUnitRoomType(roomType)) patch.usableArea = undefined;
  return applyPropertyListingDefaults({ ...p, ...patch });
}

function setDealType(p: PropertyWithUnit, dealType: "매매" | "전세" | "월세"): PropertyWithUnit {
  const next = { ...p, dealType } as PropertyWithUnit;
  if (dealType !== "월세") next.monthlyRent = 0;
  if (!needsJeonseInsurance(next.dealType, next.roomType, next.deposit)) next.insuranceType = undefined;
  return applyPropertyListingDefaults(next);
}

function setDeposit(s: PropRegState, value: number): PropRegState {
  const p = { ...s.p, deposit: value } as PropertyWithUnit;
  if (!needsJeonseInsurance(p.dealType, p.roomType, p.deposit)) p.insuranceType = undefined;
  return { ...s, p: applyPropertyListingDefaults(p), noDeposit: false };
}

/** 공동중개로 등록: 등록 화면과 같이 임차인·임대인 번호는 비우고 상호·동·번호를 받는다 */
function setPartner(p: PropertyWithUnit): PropertyWithUnit {
  if (p.hasPartnerAgency) return p;
  return { ...p, hasPartnerAgency: true, tenantPhone: "", landlordPhone: "", partnerAgency: p.partnerAgency ?? { name: "", phone: "", dong: "" } };
}

const PARTNER_WORD = /공동\s*중개|타\s*부동산|다른\s*부동산/;

function setRole(p: PropertyWithUnit, said: string): PropertyWithUnit | null {
  const raw = spokenPhoneDigits(said);
  if (p.hasPartnerAgency) return applyDef(p, "partnerPhone", raw) as PropertyWithUnit | null;
  const phone = raw.match(/0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{4}/);
  const digits = phone ? parsePhoneInput(phone[0]) : null;
  if (!digits) return null;
  const f = formatPhoneInput(digits);
  const seller = p.dealType === "매매" || isLandType(p.roomType) || isBuildingType(p.roomType);
  if (/임대인|집주인|매도인|주인|소유주|건물주/.test(raw)) return { ...p, landlordPhone: f };
  if (/임차인|세입자|사는\s*분/.test(raw)) return { ...p, tenantPhone: f };
  return seller ? { ...p, landlordPhone: f } : { ...p, tenantPhone: f };
}

function optionsOf(raw: string): string[] {
  return PROPERTY_OPTIONS.filter((o) => raw.includes(o));
}

const NEED_KEYS: { re: RegExp; id: FieldId }[] = [
  { re: /대출/, id: "loan" },
  { re: /보증보험/, id: "insurance" },
  { re: /엘리베이터|엘베/, id: "elevator" },
  { re: /주차(?!비|료|대수)/, id: "parking" },
];

/** 한 칸에 맞는 대답을 읽는다. null이면 못 읽음, { error }면 안 되는 값 */
export function answerPropField(s: PropRegState, key: PropRegKey, raw: string): PropRegState | Err | null {
  const p = s.p;
  const text = raw.trim();
  if (!text) return null;
  const ok = (r: PropertyWithUnit | Err | null): PropRegState | Err | null => (r === null || isErr(r) ? r : { ...s, p: r });
  switch (key) {
    case "address": {
      const a = parseAddressInput(text);
      if (a === null || isErr(a)) return a;
      return { ...s, p: syncUnitAddress({ ...p, address: a }) };
    }
    case "unit":
      if (/^(?:없|호실\s*없|단독|모름|몰라)/.test(text)) return { ...s, unitSkipped: true };
      return ok(applyUnit(p, text));
    case "roomType": {
      const t = parseRoomTypeInput(text);
      return t ? { ...s, p: syncUnitAddress(setRoomType(p, t)) } : null;
    }
    case "buildingKind":
      return ok(applyDef(p, "buildingKind", text));
    case "roomCount":
      return ok(applyDef(p, "roomCount", text));
    case "bathroomCount":
      return ok(applyDef(p, "bathroomCount", text));
    case "usableArea":
      return ok(applyDef(p, "usableArea", text));
    case "dealType": {
      const t = parseDealTypeInput(text);
      return t ? { ...s, p: setDealType(p, t) } : null;
    }
    case "deposit": {
      if (p.dealType === "월세" && /보증금?\s*(?:은|이)?\s*없|무보증|^없/.test(text)) {
        return { ...s, p: applyPropertyListingDefaults({ ...p, deposit: 0, insuranceType: undefined }), noDeposit: true };
      }
      const m = parseMoneyRange(text);
      return m ? setDeposit(s, m.from) : null;
    }
    case "maintenance":
      return ok(applyDef(p, "maintenance", text));
    case "monthlyRent": {
      const m = parseMoneyRange(text);
      if (!m) return null;
      if (m.from > 3000) return { error: "월세가 너무 커요. 만원 단위로 다시 말씀해 주세요. 예) 50만원" };
      return { ...s, p: { ...p, monthlyRent: m.from } };
    }
    case "loan":
    case "insurance":
    case "elevator":
    case "parking":
      // 등록 화면이 필수로 묻는 칸은 목록 카드에 안 보여도 받는다(매매 상가의 주차 등)
      return ok(applyDef(p, key, text, propRegMissing(s).includes(key)));
    case "options": {
      const found = optionsOf(text);
      if (found.length) return { ...s, p: { ...p, options: found }, optionsNone: false };
      if (/없|안\s*돼|무$|^무/.test(text)) return { ...s, p: { ...p, options: [] }, optionsNone: true };
      return null;
    }
    case "moveIn":
      return ok(applyDef(p, "moveIn", text));
    case "contacts": {
      // 공동중개가 아니라는 대답: 이어서 임차인·임대인 번호를 묻는다
      if (!p.hasPartnerAgency && /^(?:아니|아뇨|아냐|공동중개\s*(?:아니|아냐|가\s*아니))/.test(text)) return { ...s, notPartner: true };
      // 상호·동·번호를 말했거나 공동중개라고 했으면 공동중개 매물로 읽는다
      if (!p.hasPartnerAgency && (PARTNER_WORD.test(text) || (!s.notPartner && /(?:공인중개사?|중개사무소|부동산)/.test(text)))) {
        const on = { ...s, p: setPartner(p) };
        return readPropSentence(on, text).state;
      }
      const r = setRole(p, text);
      return r ? { ...s, p: r } : null;
    }
    case "partnerName": {
      const t = text.replace(/\s*(?:입니다|이에요|예요|이요)$/, "");
      return ok(applyDef(p, "partnerName", t));
    }
    case "partnerDong":
      return ok(applyDef(p, "partnerDong", text));
    case "partnerPhone":
      return ok(applyDef(p, "partnerPhone", text));
    default:
      return null;
  }
}

/** 한 문장에서 읽을 수 있는 칸을 모두 채운다(이미 채운 칸은 덮어쓰지 않는다) */
export function readPropSentence(s0: PropRegState, rawIn: string): { state: PropRegState; filled: string[]; error?: string } {
  const raw = koreanAreaDigits(spokenPhoneDigits(rawIn));
  let s = s0;
  const filled: string[] = [];
  let error: string | undefined;
  const put = (label: string, r: PropRegState | Err | null) => {
    if (isErr(r)) {
      error ??= r.error;
      return;
    }
    if (r) {
      s = r;
      filled.push(label);
    }
  };
  if (!s.p.address.trim()) put("주소", answerPropField(s, "address", raw));
  if (!s.p.roomType) {
    // "세대수 원룸 8개 투룸 4개"의 원룸·투룸을 매물 유형으로 읽지 않도록 상가수·주택수 말 앞까지만 본다
    const cut = raw.search(UNIT_KEY);
    const typeRaw = cut >= 0 ? raw.slice(0, cut) : raw;
    const t = parseRoomTypeInput(typeRaw);
    if (t) put("매물 유형", answerPropField(s, "roomType", typeRaw));
  }
  if (s.p.roomType === "건물" && !s.p.buildingKind) put("건물 종류", answerPropField(s, "buildingKind", raw));
  // 유형을 아직 말하지 않았어도 "502호"는 호실로 읽는다(토지·건물로 정해지면 아래 유형 처리가 호실을 쓰지 않는다)
  if (!isLandType(s.p.roomType) && !isBuildingType(s.p.roomType) && !s.p.unitAddress?.ho) {
    const u = basementHoText(raw).match(/(?:[가-힣A-Za-z0-9]{2,12}(?:빌라|맨션|타워|하이츠|캐슬|파크|하우스|타운|빌|텔)\s*)?(?:[0-9A-Za-z]+\s*동\s*)?(?:지하\s*|B)?\d{1,4}\s*호(?![가-힣])/);
    if (u) put("호실", answerPropField(s, "unit", u[0]));
  }
  if (!s.p.dealType && !isLandType(s.p.roomType) && !isBuildingType(s.p.roomType)) {
    const d = parseDealTypeInput(raw);
    if (d) put("거래종류", answerPropField(s, "dealType", raw));
  }
  const deal = s.p.dealType;
  if (deal === "월세") {
    const { dep, rent } = readRentMoney(raw);
    if (!s.p.deposit && !s.noDeposit) {
      if (/보증금?\s*(?:은|이)?\s*없|무보증/.test(raw)) put("보증금", answerPropField(s, "deposit", "보증금 없음"));
      else {
        const m = dep ? parseMoneyRange(dep) : null;
        if (m) put("보증금", setDeposit(s, m.from));
      }
    }
    if (!(s.p.monthlyRent ?? 0)) {
      const m = rent ? parseMoneyRange(rent) : null;
      if (m) put("월세", answerPropField(s, "monthlyRent", String(m.from)));
    }
  } else if (deal === "전세" || deal === "매매") {
    const price = readPriceMoney(raw, new RegExp(`${deal}(?:가)?|보증금`));
    const m = price ? parseMoneyRange(price) : null;
    if (m && !s.p.deposit) put(deal === "매매" ? "매매가" : "보증금", setDeposit(s, m.from));
  }
  if (needsRoomBathCounts(s.p.roomType)) {
    const rc = raw.match(/방\s*(\d)\s*개?/);
    if (rc && !s.p.roomCount) put("방 수", answerPropField(s, "roomCount", rc[1]!));
    const bc = raw.match(/화장실\s*(\d)\s*개?/);
    if (bc && !s.p.bathroomCount) put("화장실 수", answerPropField(s, "bathroomCount", bc[1]!));
  }
  const py = raw.match(/\d+(?:\.\d+)?\s*(?:평|㎡)/);
  if (py && !s.p.usableArea && isUnitRoomType(s.p.roomType)) put("면적", answerPropField(s, "usableArea", py[0]));
  // 대출·보증보험·엘리베이터·주차: 키워드 뒤 ~ 다음 키워드 앞까지를 그 칸의 대답으로 읽는다
  const hits = NEED_KEYS.map((k) => ({ ...k, at: raw.search(k.re) })).filter((k) => k.at >= 0).sort((a, b) => a.at - b.at);
  hits.forEach((h, i) => {
    const seg = raw.slice(h.at, hits[i + 1]?.at ?? raw.length);
    const yn = parseYesNoInput(seg.replace(h.re, ""));
    if (!yn) return;
    const st = fieldDef(h.id).state?.(s.p);
    const asked = propRegMissing(s).includes(h.id as PropRegKey);
    // 이 매물 종류에 없는 칸이면 없다고 알린다(말한 값은 넣지 않는다)
    if (st === "noSlot" && !asked) {
      error ??= `이 매물 종류는 ${fieldDef(h.id).label} 항목이 없어요.`;
      return;
    }
    if (st !== "empty" && !asked) return;
    put(fieldDef(h.id).label, answerPropField(s, h.id as PropRegKey, seg.replace(h.re, "")));
  });
  const mv = raw.search(/입주|공실|협의\s*가능/);
  if (mv >= 0 && fieldDef("moveIn").state?.(s.p) === "empty") put("입주일", answerPropField(s, "moveIn", raw.slice(mv)));
  if (/옵션/.test(raw) && !s.p.options.length && !s.optionsNone && !skipsResidentialExtras(s.p.roomType)) put("옵션", answerPropField(s, "options", raw));
  else if (!s.p.options.length && !s.optionsNone && !skipsResidentialExtras(s.p.roomType) && optionsOf(raw).length) put("옵션", answerPropField(s, "options", raw));
  if (PARTNER_WORD.test(raw) && !s.p.hasPartnerAgency && !onlyDigits(s.p.tenantPhone ?? "") && !onlyDigits(s.p.landlordPhone ?? "")) {
    s = { ...s, p: setPartner(s.p) };
    filled.push("공동중개");
  }
  if (s.p.hasPartnerAgency) {
    // "공동중개" 말 뒤만 본다(없으면 대답 전체). 주소의 동과 섞이지 않게 한다
    const pm = raw.match(PARTNER_WORD);
    const seg = pm ? raw.slice((pm.index ?? 0) + pm[0].length) : raw;
    const nm = seg.match(/([가-힣A-Za-z0-9]{1,12}\s*(?:공인중개사사무소|공인중개사|중개사무소|부동산|공인))/);
    if (nm && nm[1]!.replace(/\s+/g, "").length > 2 && !(s.p.partnerAgency?.name ?? "").trim()) put("공동중개 상호", answerPropField(s, "partnerName", nm[1]!.trim()));
    // 소속 지역(동)은 상호 바로 앞이나 바로 뒤에서 읽는다
    const DONG = "([가-힣0-9]{1,10}(?:동|가|읍|면|리))(?![가-힣])";
    const idx = nm ? seg.indexOf(nm[1]!) : -1;
    const before = idx >= 0 ? seg.slice(0, idx).match(new RegExp(`${DONG}\\s*(?:의|에\\s*있는)?\\s*$`)) : seg.match(new RegExp(DONG));
    const after = idx >= 0 ? seg.slice(idx + nm![1]!.length).match(new RegExp(`^\\s*(?:의|에\\s*있는)?\\s*${DONG}`)) : null;
    const dg = before ?? after;
    if (dg && !(s.p.partnerAgency?.dong ?? "").trim()) put("공동중개 소속 지역(동)", answerPropField(s, "partnerDong", dg[1]!));
    const ph = raw.match(/0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{4}/);
    if (ph && !onlyDigits(s.p.partnerAgency?.phone ?? "")) put("공동중개 번호", answerPropField(s, "partnerPhone", ph[0]));
  } else if (!onlyDigits(s.p.tenantPhone ?? "") && !onlyDigits(s.p.landlordPhone ?? "")) {
    const ph = raw.match(/(?:임대인|집주인|매도인|주인|소유주|건물주|임차인|세입자)?\s*0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{4}/);
    if (ph) put("연락처", answerPropField(s, "contacts", ph[0]));
  }
  // 덧붙이는 칸(관리비·주차비·토지/건물 세부·메모): 키워드 뒤 ~ 다음 키워드 앞을 그 칸의 대답으로 읽는다. 이미 값이 있으면 덮어쓰지 않는다
  const extraKeys: { re: RegExp; id: FieldId }[] = [
    { re: /관리비/, id: "maintenance" },
    { re: /주차비|주차료/, id: "parkingFee" },
    { re: /지목/, id: "landCategory" },
    { re: /용도지역/, id: "landUse" },
    { re: /대지면적|토지면적/, id: "landArea" },
    { re: /총\s*층|층수/, id: "floors" },
    { re: UNIT_KEY, id: "unitCounts" },
    { re: /건축면적|건물면적/, id: "buildingArea" },
    { re: /주차\s*대수/, id: "parkingSpaces" },
    { re: /메모|특이사항/, id: "memo" },
  ];
  const ex = extraKeys.map((k) => ({ ...k, at: raw.search(k.re) })).filter((k) => k.at >= 0).sort((a, b) => a.at - b.at);
  ex.forEach((h, i) => {
    const def = fieldDef(h.id);
    if (def.state?.(s.p) !== "empty") return;
    // 메모는 말 끝까지(뒤 키워드가 있어도 메모 안의 말로 본다)
    const end = h.id === "memo" ? raw.length : (ex[i + 1]?.at ?? raw.length);
    const seg = raw.slice(h.at, end).replace(h.re, "").replace(/^\s*(?:는|은|가|이|:|-)?\s*/, "").replace(/\s*(?:라고|이라고)?\s*(?:적어|남겨|넣어|추가)\s*(?:줘요?|주세요|달라)?[.!]*$/, "").trim();
    if (!seg) return;
    const r = applyDef(s.p, h.id, seg);
    put(def.label, r === null || isErr(r) ? r : { ...s, p: r });
  });
  return { state: s, filled, error };
}

const ORDER: PropRegKey[] = ["address", "unit", "roomType", "buildingKind", "roomCount", "bathroomCount", "usableArea", "dealType", "deposit", "monthlyRent", "maintenance", "loan", "elevator", "options", "insurance", "parking", "moveIn", "partnerName", "partnerDong", "partnerPhone", "contacts"];

/** 신규 등록에서 비어 있는 필수 칸(묻는 순서) */
export function propRegMissing(s: PropRegState): PropRegKey[] {
  const miss: PropRegKey[] = getMissingRequiredFields(s.p, {
    requireDong: true,
    requireArea: true,
    noDepositConfirmed: s.noDeposit,
    requireOptionsAnswer: true,
    requireMaintenance: true,
    optionsNoneConfirmed: s.optionsNone,
  });
  // 공동중개 매물은 상호·동·번호가 연락처다(임차인·임대인 번호 칸은 쓰지 않는다)
  if (s.p.hasPartnerAgency) {
    const i = miss.indexOf("contacts");
    if (i >= 0) miss.splice(i, 1);
  }
  if (!miss.includes("address") && propertyUnitError(s.p)) miss.push("unit");
  else if (s.p.roomType && !isLandType(s.p.roomType) && !isBuildingType(s.p.roomType) && !s.p.unitAddress?.ho && !s.unitSkipped) miss.push("unit");
  return ORDER.filter((k) => miss.includes(k));
}

export const propRegNextKey = (s: PropRegState): PropRegKey | null => propRegMissing(s)[0] ?? null;

// ── 빠진 칸을 묶음으로 알리기(앱 입력 단계 `propertySteps` 순서) ─────────────────
const GUIDE_GROUPS: { label: string; keys: PropRegKey[] }[] = [
  { label: "거래·유형", keys: ["dealType", "roomType", "buildingKind", "roomCount", "bathroomCount", "usableArea"] },
  { label: "금액", keys: ["deposit", "monthlyRent", "maintenance"] },
  { label: "주소", keys: ["address", "unit"] },
  { label: "입주·조건", keys: ["moveIn", "loan", "insurance", "parking", "elevator", "options"] },
  { label: "연락처", keys: ["contacts", "partnerName", "partnerDong", "partnerPhone"] },
];
/** 한 번의 안내에 보여 주는 칸 수의 기준. 남은 칸이 GUIDE_ALL개 이하면 한 번에 모두 보여 준다(한두 칸 때문에 한 번 더 묻지 않도록) */
const GUIDE_MAX = 6;
const GUIDE_ALL = 8;

const isSale = (p: PropertyWithUnit) => p.dealType === "매매" || isLandType(p.roomType) || isBuildingType(p.roomType);

function keyName(p: PropertyWithUnit, k: PropRegKey): string {
  const names: Partial<Record<PropRegKey, string>> = {
    dealType: "거래종류", roomType: "유형", buildingKind: "건물 종류", roomCount: "방 수", bathroomCount: "화장실 수", usableArea: "평형",
    deposit: isSale(p) ? "매매가" : "보증금", monthlyRent: "월세", maintenance: "관리비",
    address: "주소", unit: "호실", moveIn: "입주 가능일", loan: "대출", insurance: "보증보험", parking: "주차", elevator: "엘리베이터", options: "옵션",
    contacts: "연락처", partnerName: "공동중개 상호", partnerDong: "소속 동", partnerPhone: "공동중개 번호",
  };
  return names[k] ?? k;
}

/** 칸 하나를 말하는 예시(이 말을 그대로 해도 `readPropSentence`가 읽는다) */
function keyExample(p: PropertyWithUnit, k: PropRegKey): string {
  switch (k) {
    case "dealType": return "월세";
    case "roomType": return "원룸";
    case "buildingKind": return "다세대주택";
    case "roomCount": return "방 1개";
    case "bathroomCount": return "화장실 1개";
    case "usableArea": return "8평";
    case "deposit": return isSale(p) ? "매매가 5억" : p.dealType === "전세" ? "전세 2억" : "보증금 1000";
    case "monthlyRent": return "월세 50";
    case "maintenance": return "관리비 6만원";
    case "address": return "강동구 성내동 123-4";
    case "unit": return "502호";
    case "moveIn": return "협의 가능";
    case "loan": return "대출 가능";
    case "insurance": return "보증보험 불가";
    case "parking": return "주차 가능";
    case "elevator": return "엘리베이터 있음";
    case "options": return "옵션 없음";
    case "contacts": return "임차인 010-1234-5678";
    case "partnerName": return "성내 공인중개사";
    case "partnerDong": return "천호동";
    case "partnerPhone": return "010-1234-5678";
    default: return "";
  }
}

export type PropRegGuide = {
  /** 빠진 칸이 하나뿐이면 그 칸(그 칸의 질문을 그대로 쓴다). 여럿이면 null */
  single: PropRegKey | null;
  /** 이번 안내에 보여 주는 칸 */
  shown: PropRegKey[];
  /** 안내문("아직 필요한 것: … / 예) …") */
  text: string;
};

/**
 * 빠진 필수 칸을 앱 입력 단계 순서의 묶음으로 알린다. 한 번에 보이는 칸은 6개 안팎이며 앞쪽 묶음부터 채운다.
 * 칸이 하나만 남았으면 single 로 알려 그 칸의 질문을 쓰게 한다.
 */
export function propRegGuide(s: PropRegState): PropRegGuide {
  const missing = propRegMissing(s);
  if (missing.length === 0) return { single: null, shown: [], text: "" };
  if (missing.length === 1) return { single: missing[0]!, shown: missing, text: "" };
  const shown: PropRegKey[] = [];
  const parts: string[] = [];
  const examples: string[] = [];
  for (const g of GUIDE_GROUPS) {
    const ks = missing.filter((k) => g.keys.includes(k));
    if (!ks.length) continue;
    if (shown.length && missing.length > GUIDE_ALL && shown.length + ks.length > GUIDE_MAX) break;
    shown.push(...ks);
    parts.push(`${g.label}(${ks.map((k) => keyName(s.p, k)).join("·")})`);
    examples.push(ks.map((k) => keyExample(s.p, k)).join(" "));
  }
  const rest = missing.length - shown.length;
  const text = `아직 필요한 것: ${parts.join(", ")}\n예) ${examples.join(", ")}${rest > 0 ? "\n나머지는 이어서 알려 드릴게요." : ""}`;
  return { single: null, shown, text };
}

/** 처음에 정보가 하나도 읽히지 않았을 때: 많이 말하도록 예시와 함께 안내 */
export const PROP_REG_OPENING =
  "매물 등록을 시작할게요. 아는 정보를 한 번에 말씀해 주세요. 빠진 것은 제가 다시 알려 드릴게요.\n예) 강동구 성내동 123-4 502호 월세 원룸 8평, 보증금 1000에 월세 50, 관리비 6만원";

export function propRegAskText(s: PropRegState, key: PropRegKey): string {
  const p = s.p;
  const fo = (id: FieldId) => fieldDef(id).ask ?? "값을 말씀해 주세요.";
  switch (key) {
    case "address":
      return "매물 주소(구·동·번지)를 말씀해 주세요. 예) 강동구 성내동 123-4";
    case "unit":
      return "호실을 말씀해 주세요. 예) 502호 (호실이 없으면 '없음', 건물명이 있으면 '행복빌라 502호', 동이 있는 단지면 '101동 502호')";
    case "roomType":
      return "어떤 유형인가요? 아파트·원룸·투룸·3룸+·오피스텔·상가·사무실·토지·건물 중에서 말씀해 주세요.";
    case "buildingKind":
      return "건물 종류를 말씀해 주세요. 예) 다세대주택, 상가주택(다가구), 단독주택(다중주택), 근생건물";
    case "roomCount":
      return fo("roomCount");
    case "bathroomCount":
      return fo("bathroomCount");
    case "usableArea":
      return fo("usableArea");
    case "dealType":
      return "거래종류를 말씀해 주세요. 예) 월세 / 전세 / 매매";
    case "deposit":
      return p.dealType === "월세" ? "보증금은 얼마인가요? 예) 1000만원 (보증금이 없으면 '없음')" : `${p.dealType === "매매" || isLandType(p.roomType) || isBuildingType(p.roomType) ? "매매가" : "보증금"}는 얼마인가요? 예) 2억, 5천만원`;
    case "monthlyRent":
      return "월세는 얼마인가요? 예) 50만원";
    case "maintenance":
      return fieldDef("maintenance").ask ?? "관리비를 말씀해 주세요.";
    case "loan":
      return fo("loan");
    case "elevator":
      return fo("elevator");
    case "options":
      return `옵션이 있나요? 있으면 ${PROPERTY_OPTIONS.join("·")} 중에서 말씀해 주세요. 없으면 '없음'.`;
    case "insurance":
      return fo("insurance");
    case "parking":
      return fo("parking");
    case "moveIn":
      return fo("moveIn");
    case "contacts":
      return s.notPartner
        ? "임차인 번호인가요, 임대인(매도인) 번호인가요? 번호와 함께 말씀해 주세요. 예) 임차인 010-1234-5678"
        : "공동중개 매물이면 소속 지역(동), 부동산 이름(공인중개사사무소), 전화번호 순으로 말씀해 주세요(소속 지역은 몰라도 돼요). 예) 천호동 성내 공인중개사 010-1234-5678. 공동중개가 아니면 '아니요'라고 해 주세요.";
    case "partnerName":
      return "공동중개 부동산 이름(상호)을 말씀해 주세요. 예) 성내 공인중개사 (소속 지역(동)을 아시면 함께 말씀해 주세요. 예) 천호동 성내 공인중개사)";
    case "partnerDong":
      return fo("partnerDong");
    case "partnerPhone":
      return fo("partnerPhone");
    default:
      return "이 칸을 말씀해 주세요.";
  }
}

export function propRegChoices(s: PropRegState, key: PropRegKey): string[] | undefined {
  if (key === "roomType") return ["아파트", "원룸", "투룸", "3룸+", "오피스텔", "상가", "사무실", "토지", "건물"];
  if (key === "dealType") return ["월세", "전세", "매매"];
  if (key === "options") return ["없음", ...PROPERTY_OPTIONS];
  if (key === "deposit" && s.p.dealType === "월세") return ["없음"];
  if (key === "maintenance") return ["없어요"];
  if (key === "loan" || key === "insurance" || key === "parking") return ["가능해요", "불가해요"];
  if (key === "elevator") return ["있어요", "없어요"];
  if (key === "moveIn") return ["협의가능", "공실"];
  if (key === "contacts") return s.notPartner ? undefined : ["아니요"];
  if (key === "roomCount" || key === "bathroomCount") return fieldDef(key).choices;
  return undefined;
}

/** 저장할 매물(등록 화면과 같은 변환). 필수 칸이 빠졌으면 null */
export function propRegBuild(s: PropRegState, now = new Date().toISOString()): ListedProperty | null {
  if (propRegMissing(s).length) return null;
  const p = s.p;
  return {
    ...p,
    unitAddress: structuredUnitOf(p),
    workspaceShared: false,
    networkShared: false,
    address: p.address.trim(),
    createdAt: now,
    updatedAt: now,
  } as ListedProperty;
}

/** 확인 단계에 보여 줄 요약 */
/** 읽은 칸 중 금액·전화번호·주소의 값을 되읽는 말(없으면 빈 문자열) */
export function propReadBack(p: PropertyWithUnit, filled: readonly string[]): string {
  const out: string[] = [];
  if (filled.includes("주소") && p.address) out.push(`주소 ${p.address}`);
  if (filled.includes("보증금") || filled.includes("매매가")) out.push(`${filled.includes("매매가") ? "매매가" : "보증금"} ${formatMoney(p.deposit)}원`);
  if (filled.includes("월세")) out.push(`월세 ${formatMoney(p.monthlyRent ?? 0)}원`);
  if (filled.includes("관리비")) out.push(`관리비 ${formatMoney(p.maintenanceFee ?? 0)}원`);
  if (filled.includes("연락처")) {
    const ph = p.tenantPhone || p.landlordPhone;
    if (ph) out.push(`${p.tenantPhone ? "임차인" : "임대인"} ${formatPhoneInput(ph)}`);
  }
  return out.join(", ");
}

export function propRegSummary(s: PropRegState): string {
  const p = s.p;
  const rows: string[] = [`주소: ${p.address}${p.buildingName || p.roomNo ? ` ${[p.buildingName, p.roomNo].filter(Boolean).join(" ")}` : ""}`];
  rows.push(`유형: ${p.roomType}${p.buildingKind ? `(${p.buildingKind})` : ""}`);
  if (needsRoomBathCounts(p.roomType)) rows.push(`방 ${p.roomCount ?? "-"}개 · 화장실 ${p.bathroomCount ?? "-"}개`);
  if (p.usableArea) rows.push(`면적: ${p.usableArea}평`);
  rows.push(`거래: ${p.dealType} ${p.dealType === "월세" && s.noDeposit ? `보증금 없음 / 월세 ${formatMoney(p.monthlyRent ?? 0)}원` : formatDepositRent(p.dealType ?? "", p.deposit, p.monthlyRent)}`);
  if (p.loanAvailable) rows.push(`대출: ${p.loanAvailable === "유" ? "가능" : "불가"}`);
  if (p.insuranceType === "유" || p.insuranceType === "무") rows.push(`보증보험: ${p.insuranceType === "유" ? "가능" : "불가"}`);
  if (typeof p.elevator === "boolean" && !isLandType(p.roomType)) rows.push(`엘리베이터: ${p.elevator ? "있음" : "없음"}`);
  if (!isBuildingType(p.roomType) && !isLandType(p.roomType) && (p.parkingType === "유" || p.parkingType === "무")) rows.push(`주차: ${p.parkingType === "유" ? "가능" : "불가"}`);
  if (!skipsResidentialExtras(p.roomType) && !isLandType(p.roomType) && !isBuildingType(p.roomType)) rows.push(`옵션: ${p.options.length ? p.options.join("·") : "없음"}`);
  if (p.moveInVacant) rows.push("입주: 공실");
  else if (p.moveInNegotiable) rows.push("입주: 협의가능");
  else if (p.moveInFrom) rows.push(`입주: ${p.moveInSingle ? formatDisplayDate(p.moveInFrom) : `${formatDisplayDate(p.moveInFrom)} ~ ${formatDisplayDate(p.moveInTo || p.moveInFrom)}`}`);
  if ((p.maintenanceFee ?? -1) >= 0 && p.maintenanceFee !== undefined) rows.push(`관리비: ${p.maintenanceFee === 0 ? "없음" : `${formatMoney(p.maintenanceFee)}원${(p.maintenanceIncludes ?? []).length ? ` (포함: ${p.maintenanceIncludes.join("·")})` : ""}`}`);
  if (p.parkingFee) rows.push(`주차비: 월 ${formatMoney(p.parkingFee)}원`);
  if (p.landCategory) rows.push(`지목: ${p.landCategory}`);
  if (p.landUse) rows.push(`용도지역: ${p.landUse}`);
  if (p.landArea) rows.push(`대지면적: ${p.landArea}평`);
  if (p.floorsAbove || p.floorsBasement) rows.push(`총층: 지하 ${p.floorsBasement ?? 0}층 · 지상 ${p.floorsAbove ?? 0}층`);
  if (p.buildingArea) rows.push(`건축면적: ${p.buildingArea}평`);
  const unitRow = p.roomType === "건물" ? Object.entries(normalizeUnitCounts(p.unitCounts)).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}개`).join(" · ") : "";
  if (unitRow) rows.push(`상가수 및 주택수: ${unitRow}`);
  if (p.notes?.trim()) rows.push(`메모: ${p.notes.length > 60 ? `${p.notes.slice(0, 60)}…` : p.notes}`);
  if (p.hasPartnerAgency) rows.push(`공동중개: ${[p.partnerAgency?.dong, p.partnerAgency?.name, p.partnerAgency?.phone && formatPhoneInput(p.partnerAgency.phone)].filter(Boolean).join(" · ")}`);
  const phones = p.hasPartnerAgency ? [] : [p.tenantPhone && `임차인 ${formatPhoneInput(p.tenantPhone)}`, p.landlordPhone && `${p.dealType === "매매" ? "매도인" : "임대인"} ${formatPhoneInput(p.landlordPhone)}`].filter(Boolean);
  if (phones.length) rows.push(`연락처: ${phones.join(" · ")}`);
  return rows.join("\n");
}

/** "매물 등록"에 값이 함께 실려 있어 말로 등록을 시작할지 본다(주소·유형·거래·금액 등) */
export function wantsPropertyRegister(raw: string): boolean {
  const t = raw.replace(/\s+/g, "");
  if (!/매물|집|방/.test(t) || !/(?:등록|추가|만들|새로)/.test(t)) return false;
  if (/(?:화면|페이지|이동|열어|가줘|가자|보여|고객|손님|일정)/.test(t)) return false;
  // 이미 등록된 것을 묻는 말("오늘 등록한 전세 매물 몇 개야")은 등록하려는 말이 아니다
  if (/등록한|등록했|등록된|등록돼|몇|있나|있어|알려|찾|검색|조회|누구|언제/.test(t)) return false;
  return !!parseAddressInput(raw) || !!parseRoomTypeInput(t) || !!parseDealTypeInput(t);
}


// ── 세부 정보(확인 단계에서 칸별 버튼으로 하나씩 덧붙이기) ───────────────────────────

/** 이 매물 종류에서 덧붙일 수 있는 칸(토지는 주차비·관리비가 없다) */
const DETAIL_IDS = (p: PropertyWithUnit): FieldId[] =>
  p.roomType === "건물" ? ["floors", "unitCounts", "parkingSpaces", "buildingArea", "memo"] : p.roomType === "토지" ? ["landCategory", "landUse", "landArea", "memo"] : ["maintenance", "parkingFee", "memo"];

/** 아직 비어 있는 세부 칸의 버튼 글자(칸 이름) */
export function propRegDetailChoices(s: PropRegState): string[] {
  return DETAIL_IDS(s.p).filter((id) => fieldDef(id).state?.(s.p) === "empty").map((id) => fieldDef(id).label);
}

/** 버튼 글자·칸 이름 말을 칸으로(비어 있는 칸만) */
export function propRegDetailOf(s: PropRegState, text: string): FieldId | null {
  const t = text.replace(/\s+/g, "");
  return DETAIL_IDS(s.p).find((id) => fieldDef(id).state?.(s.p) === "empty" && fieldDef(id).label.replace(/\s+/g, "") === t) ?? null;
}

export function propRegDetailAsk(id: FieldId): string {
  const d = fieldDef(id);
  return `${d.ask ?? `${d.label}을(를) 말씀해 주세요. 예) ${d.example}`} (그만두려면 '건너뛰기')`;
}

/** 세부 칸 하나의 답을 읽는다. 못 읽으면 null, 안 맞으면 error */
export function answerPropDetail(s: PropRegState, id: FieldId, raw: string): PropRegState | Err | null {
  const r = applyDef(s.p, id, raw);
  if (r === null || isErr(r)) return r;
  return { ...s, p: r, detail: null };
}
