import { customerTalkName } from "@/lib/customerTalkAnswers";
import type { IntakeGuideKey } from "@/lib/intakeGuideHits";
import { formatRoomBathGuide, intakeGuideHits } from "@/lib/intakeGuideHits";
import {
  normalizeIntakeInput,
  parseAllYesNoFields,
  parseIntakeText,
  parseTalkDealTypeField,
  parseTalkLandAreaField,
  parseTalkLandCategoryField,
  parseTalkBuildingKindField,
  parseTalkRoomBathField,
  talkRoomBathExplicitInput,
  TALK_RB_COUNT_CORE,
  parseTalkRoomTypeField,
  lastTalkMobilePhone,
  consumeYesNoField,
  dateRangeLinkTail,
  hasDateRangeWord,
  type IntakeKind,
  type IntakeNormalizeMode,
  type IntakeParseResult,
  type IntakeYesNoField,
  MOVE_IN_IMMEDIATE_RE,
  MOVE_IN_NEGOTIABLE_RE,
  CUSTOMER_E_PAIR_SPAN_RE,
  CUSTOMER_BUTEO_RANGE_SPAN_RE,
} from "@/lib/intakeParse";
import { customerAsksParking } from "@/lib/customerParking";
import {
  availFromYesNo,
  formatCustomerTalkFlagValue,
  formatPhoneInput,
  insuranceDepositOf,
  isTalkPhoneComplete,
  needsJeonseInsurance,
} from "@/lib/format";
import {
  PROPERTY_DEAL_TYPE_EXAMPLE,
  isRoomCountFixed,
  isUnitRoomType,
  needsRoomBathCounts,
  propertySkipsElevatorSelection,
  propertySkipsParkingSelection,
  skipsResidentialExtras,
  needsMaintenanceFee,
} from "@/lib/constants";
import {
  customerMemoPlaceholder,
  propertyNotesPlaceholder,
} from "@/lib/memoPlaceholders";
import {
  restAddressRoomNoHasDongOnly,
  restAddressRoomNoHasHo,
  splitRestAddress,
} from "@/lib/propertyRoomNo";
import {
  findAllDongsInText,
  findLastGuInText,
  resolveGuFromDong,
} from "@/lib/seoulRegions";
import { consumeIntakeAreaPrefix } from "@/lib/landArea";
import { parsePropertyOptionsText } from "@/lib/propertyOptions";

export type IntakeStepKey = IntakeGuideKey;

/** 마이크 칸별 정규화. 메시지·사진용 spoken(전부)과 분리한다. */
export function talkNormalizeModeForStep(
  step: IntakeStepKey
): IntakeNormalizeMode {
  if (step === "location" || step === "restAddress") return "talk-location";
  if (step === "money") return "talk-money";
  if (step === "dates") return "talk-dates";
  if (
    step === "phone" ||
    step === "tenantPhone" ||
    step === "landlordPhone"
  ) {
    return "talk-phone";
  }
  return "talk-plain";
}

function normalizeTalkStep(raw: string, step: IntakeStepKey): string {
  const normalized = normalizeIntakeInput(raw, talkNormalizeModeForStep(step));
  // 음성 엔진이 ‘필요’를 ‘피료’로 보내는 경우(조건 묶음만)
  return isConditionKey(step) || step === "flags" || step === "elevator"
    ? normalized.replace(/피료/g, "필요")
    : normalized;
}

function pickTalkMobilePhone(
  text: string,
  step: "phone" | "tenantPhone" | "landlordPhone"
): string | undefined {
  const digits = digitsOnly(normalizeTalkStep(text, step));
  if (!/^01[016789]/.test(digits)) return undefined;
  if (digits.length === 11) return formatPhoneInput(digits);
  if (digits.length > 11) {
    const tail = digits.slice(-11);
    if (/^01[016789]/.test(tail)) return formatPhoneInput(tail);
  }
  return undefined;
}

function digitsOnly(text: string): string {
  return text.replace(/\D/g, "");
}

function resolveTalkPhoneCandidate(
  text: string,
  step: "phone" | "tenantPhone" | "landlordPhone",
  parsed: IntakeParseResult
): string | undefined {
  const normalized = normalizeTalkStep(text, step);

  if (step === "tenantPhone") {
    const tenant =
      parsed.tenantPhone ?? (!parsed.landlordPhone ? parsed.phone : undefined);
    return tenant && isTalkPhoneComplete(tenant) ? tenant : undefined;
  }

  if (step === "landlordPhone") {
    const landlord =
      parsed.landlordPhone ?? parsed.phone ?? parsed.tenantPhone;
    return landlord && isTalkPhoneComplete(landlord) ? landlord : undefined;
  }

  const last = lastTalkMobilePhone(normalized);
  if (last) return last;

  const mobile = pickTalkMobilePhone(text, step);
  return mobile && isTalkPhoneComplete(mobile) ? mobile : undefined;
}

export type IntakeStepLine = {
  key: IntakeStepKey;
  name: string;
  /** 유/무처럼 제목 옆 작은 안내 */
  nameHint?: string;
  example?: string;
};

const ROOM_TYPE_EXAMPLE = "아파트, 2룸, 3룸, 원룸, 오피스텔, 상가 등";
const DEAL_TYPE_EXAMPLE = PROPERTY_DEAL_TYPE_EXAMPLE;

const ROOM_BATH_LINE: IntakeStepLine = {
  key: "roomBath",
  name: "방 수 · 화장실 수",
  example: "방 3개 화장실 1개 또는 방3 화1",
};

const CUSTOMER_GUIDE_BASE: IntakeStepLine[] = [
  { key: "name", name: "고객명 또는 명칭", example: "홍길동" },
  { key: "phone", name: "전화번호", example: "010-1234-5678" },
  { key: "dealType", name: "거래종류", example: DEAL_TYPE_EXAMPLE },
  { key: "roomType", name: "매물유형", example: ROOM_TYPE_EXAMPLE },
  { key: "money", name: "거래가액", example: "보증금 1억 · 월세 50 · 매매가 3억 5천" },
  { key: "location", name: "선호지역", example: "강동구 성내동" },
  {
    key: "dates",
    name: "입주희망일",
    example: "단일 1월 5일 · 기간 1월 5일부터 1월 10일까지",
  },
  {
    key: "flags",
    name: "대출 · 보증보험 · 주차",
    nameHint: "(필요/무관)",
    example: "대출필요 - 보증보험필요 - 주차필요",
  },
  {
    key: "elevator",
    name: "엘리베이터",
    nameHint: "(필요/무관)",
    example: "엘리베이터 필요 또는 무관",
  },
  { key: "options", name: "희망 옵션", example: "에어컨, 세탁기 또는 옵션 무관" },
  { key: "notes", name: "추가내용", example: "남향 저층" },
];

const PROPERTY_GUIDE_BASE: IntakeStepLine[] = [
  { key: "roomType", name: "매물유형", example: ROOM_TYPE_EXAMPLE },
  { key: "dealType", name: "거래종류", example: DEAL_TYPE_EXAMPLE },
  { key: "money", name: "거래가액", example: "보증금 1억 · 월세 50 · 매매가 3억 5천" },
  { key: "location", name: "주소지", example: "강동구 성내동 111-1" },
  {
    key: "restAddress",
    name: "나머지 주소",
    example: "힐스테이트 ooo동 ooo호",
  },
  {
    key: "dates",
    name: "임대희망일",
    example: "1월 5일 또는 1월 5일부터 1월 10일까지",
  },
  {
    key: "flags",
    name: "대출 · 보증보험 · 주차",
    nameHint: "(가능/불가)",
    example: "대출가능 - 보증보험가능 - 주차불가",
  },
  {
    key: "elevator",
    name: "엘리베이터",
    nameHint: "(유/무)",
    example: "엘리베이터 유",
  },
  {
    key: "options",
    name: "옵션",
    nameHint: "(유/무)",
    example: "옵션 에어컨 세탁기 / 옵션 없음",
  },
  {
    key: "tenantPhone",
    name: "임차인 전화번호",
    example: "010-1234-5678",
  },
  {
    key: "landlordPhone",
    name: "임대인 전화번호",
    example: "010-9876-5432",
  },
  { key: "notes", name: "추가내용", example: "관리비. 남향. 저층 등" },
];

const BUILDING_KIND_LINE: IntakeStepLine = {
  key: "buildingKind",
  name: "건물 종류",
  example: "단독 · 상가주택 · 다세대 · 근생",
};

const LAND_CATEGORY_LINE: IntakeStepLine = {
  key: "landCategory",
  name: "지목",
  example: "대 · 전 · 답 · 임야",
};

const LAND_AREA_LINE: IntakeStepLine = {
  key: "landArea",
  name: "대지면적",
  example: "100평",
};

const USABLE_AREA_LINE: IntakeStepLine = {
  key: "usableArea",
  name: "평형",
  example: "25 또는 25평",
};

const MAINTENANCE_LINE: IntakeStepLine = {
  key: "maintenance",
  name: "관리비",
  example: "15만원 또는 관리비 없음",
};

function talkNotesExample(
  kind: IntakeKind,
  roomType?: string | null,
  dealType?: string
): string {
  const raw =
    kind === "customer"
      ? customerMemoPlaceholder(roomType ?? undefined, dealType)
      : propertyNotesPlaceholder(roomType ?? undefined);
  return raw.replace(/^예\)\s*/, "");
}

function isLandOrBuilding(roomType?: string | null): boolean {
  return roomType === "토지" || roomType === "건물";
}

/** 방·화 칸 적용 유형. 등록·검증의 `needsRoomBathCounts`와 동일하다. */
export function talkNeedsRoomBathStep(roomType?: string | null): boolean {
  return needsRoomBathCounts(roomType);
}

/**
 * 음성 거래가액 칸의 값으로 보험 적용 판정에 쓸 보증금을 구한다.
 * 금액이 아직 없으면 undefined(미확정). 실제 입력된 보증금(0 포함)만 확정으로 본다.
 */
export function talkInsuranceDepositOf(
  money: Partial<IntakeParseResult> | undefined
): number | undefined {
  if (!money || money.deposit === undefined || money.deposit === null) {
    return undefined;
  }
  return insuranceDepositOf(money.deposit, money.depositTo);
}

/**
 * 신규 등록 대화 전용 가이드 옵션.
 * `keepSaleTenant`: 매매에서도 임차인(두 번째 선택 연락처) 질문을 유지한다. 구형 가이드는 매매 임차인을 생략한다.
 * `splitConditions`: 묶어 받던 값을 한 질문씩 나눈다 — 대출·보증보험·주차, 그리고 전세·월세 매물의 관리비(금액 바로 뒤).
 */
export type TalkGuideOptions = { keepSaleTenant?: boolean; splitConditions?: boolean; conditionDeposit?: number };

function skipTalkGuideLine(
  kind: IntakeKind,
  key: IntakeStepKey,
  roomType?: string | null,
  dealType?: IntakeParseResult["dealType"],
  guideOpts?: TalkGuideOptions
): boolean {
  const land = roomType === "토지";
  const building = roomType === "건물";
  if (isLandOrBuilding(roomType) && key === "dealType") return true;
  if (kind === "property" && (land || building) && key === "restAddress") {
    return true;
  }
  if (kind === "property" && (land || building) && key === "dates") return true;
  if (kind === "customer" && land && key === "dates") return true;
  if (land && key === "flags") return true;
  if (kind === "customer" && building && key === "flags") return true;
  // 11-b: 매매 상가·사무실 고객은 물을 flags가 없어 줄 자체를 뺀다
  // (flagFieldsForContext와 같은 결과: 상가·사무실은 주차만 묻는데 매매면 그것도 빠진다)
  if (
    kind === "customer" &&
    key === "flags" &&
    skipsResidentialExtras(roomType) &&
    !customerAsksParking(roomType, dealType)
  ) {
    return true;
  }
  if (land && key === "elevator") return true;
  if (
    kind === "property" &&
    propertySkipsElevatorSelection(roomType) &&
    key === "elevator"
  ) {
    return true;
  }
  if (
    kind === "property" &&
    key === "tenantPhone" &&
    dealType === "매매" &&
    !guideOpts?.keepSaleTenant
  ) {
    return true;
  }
  // 옵션은 주거용만 표시한다. 고객의 희망 옵션은 신규 등록 카드에서 받는다.
  if (
    key === "options" &&
    (land || building || skipsResidentialExtras(roomType) || (kind === "customer" && !guideOpts?.splitConditions))
  ) {
    return true;
  }
  return false;
}

export function talkGuideSteps(
  kind: IntakeKind,
  roomType?: string | null,
  dealType?: IntakeParseResult["dealType"],
  guideOpts?: TalkGuideOptions
): IntakeStepLine[] {
  const forcedDeal = isLandOrBuilding(roomType) ? "매매" : dealType;
  const base = kind === "customer" ? CUSTOMER_GUIDE_BASE : PROPERTY_GUIDE_BASE;
  const lines: IntakeStepLine[] = [];
  for (const line of base) {
    if (skipTalkGuideLine(kind, line.key, roomType, forcedDeal, guideOpts)) continue;
    if (line.key === "flags" && guideOpts?.splitConditions) {
      const answer = kind === "customer" ? "필요/무관" : "가능/불가";
      for (const field of flagFieldsForContext(forcedDeal, roomType as IntakeParseResult["roomType"], kind, guideOpts.conditionDeposit)) {
        if (field === "elevator") continue;
        const name = CONDITION_LABELS[field];
        lines.push({ key: field, name, nameHint: "(" + answer + ")", example: name + (kind === "customer" ? " 필요 또는 무관" : " 가능 또는 불가") });
      }
      continue;
    }
    if (line.key === "landlordPhone") {
      lines.push({
        ...line,
        name: forcedDeal === "매매" ? "매도인 전화번호" : line.name,
      });
    } else if (line.key === "notes") {
      lines.push({ ...line, example: talkNotesExample(kind, roomType, forcedDeal) });
    } else if (line.key === "dealType" && isLandOrBuilding(roomType)) {
      lines.push({ ...line, example: "매매" });
    } else {
      lines.push(line);
    }
    if (
      line.key === "money" && kind === "property" && guideOpts?.splitConditions &&
      needsMaintenanceFee(forcedDeal, roomType)
    ) {
      lines.push(MAINTENANCE_LINE);
    }
    if (line.key === "roomType") {
      if (talkNeedsRoomBathStep(roomType)) {
        lines.push(isRoomCountFixed(roomType) ? { ...ROOM_BATH_LINE, example: "화장실 1개" } : ROOM_BATH_LINE);
      }
      if (roomType === "건물") lines.push(BUILDING_KIND_LINE);
      if (roomType === "토지") {
        lines.push(LAND_CATEGORY_LINE);
        if (kind === "property") lines.push(LAND_AREA_LINE);
      } else if (isUnitRoomType(roomType)) {
        lines.push(USABLE_AREA_LINE);
      }
    }
  }
  return lines;
}

/** 기본 목록(유형·거래 모름). 동적 가이드는 talkGuideSteps */
export const INTAKE_GUIDE_STEPS: Record<IntakeKind, IntakeStepLine[]> = {
  customer: talkGuideSteps("customer"),
  property: talkGuideSteps("property"),
};

function guideForTalkState(
  kind: IntakeKind,
  steps?: Partial<Record<IntakeStepKey, Partial<IntakeParseResult> | undefined>>,
  guideOpts?: TalkGuideOptions
): IntakeStepLine[] {
  const room = steps?.roomType?.roomType;
  const deal = isLandOrBuilding(room)
    ? "매매"
    : resolveTalkDealType(steps?.dealType, steps?.money);
  return talkGuideSteps(kind, room, deal, {
    ...guideOpts,
    conditionDeposit: talkInsuranceDepositOf(steps?.money),
  });
}

export type IntakeStepParseOutcome = {
  ok: boolean;
  partial: Partial<IntakeParseResult>;
  display: string;
};

export type IntakeStepCancelSplit = {
  cancel: boolean;
  remainder: string;
};

const CANCEL_STEM =
  "삭제|지워(?:주세요|줘)?|지우기|취소|없애(?:줘|주세요)?|아니(?:야|요|인데)?|틀렸(?:어|어요|습니다)?";

export function talkDasiIsHyphen(
  kind: IntakeKind,
  key: IntakeStepKey
): boolean {
  return (
    kind === "property" && (key === "location" || key === "restAddress")
  );
}

export function splitIntakeStepCancel(
  text: string,
  opts?: { dasiIsHyphen?: boolean }
): IntakeStepCancelSplit {
  const trimmed = text.trim();
  if (!trimmed) return { cancel: false, remainder: "" };
  const dasi = opts?.dasiIsHyphen ? "" : "|다시";
  const prefixed = trimmed.match(
    new RegExp(`^(?:${CANCEL_STEM}${dasi})\\s+(.+)$`)
  );
  if (prefixed?.[1]) {
    return { cancel: true, remainder: prefixed[1].trim() };
  }
  if (new RegExp(`^(?:${CANCEL_STEM}${dasi})$`).test(trimmed)) {
    return { cancel: true, remainder: "" };
  }
  return { cancel: false, remainder: trimmed };
}

const NAME_LABEL_WORD =
  /^(?:고객명|명칭|이름|성함|성명)(?:[:：.]?)$/;

function stripSpeechTail(word: string): string {
  return word.replace(/(?:입니다|습니까|이요|예요|에요|이야|야|요)$/, "");
}

/** 대화 고객명 줄: 단어 첫 번째(라벨이면 그다음)만 칸에 넣는다 */
function parseTalkNameStep(text: string): string | undefined {
  const inline = text.match(
    /^(?:고객명|명칭|이름|성함|성명)\s*[.:：]?\s*([가-힣]{2,6})/
  );
  if (inline?.[1]) return inline[1];

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return undefined;

  const first = stripSpeechTail(words[0].replace(/[:：.]/g, ""));
  if (/^(?:필요|불필요|무관|없음)$/.test(first)) return undefined;
  if (words.length >= 2 && NAME_LABEL_WORD.test(first)) {
    const next = stripSpeechTail(words[1].replace(/[:：.]/g, ""));
    return /^[가-힣]{2,6}$/.test(next) ? next : undefined;
  }

  return /^[가-힣]{2,6}$/.test(first) ? first : undefined;
}

function stepDisplay(
  partial: Partial<IntakeParseResult>,
  kind: IntakeKind,
  key: IntakeStepKey
): string {
  const parsed = {
    options: [],
    notes: "",
    ...partial,
  } as IntakeParseResult;
  return intakeGuideHits(parsed, kind)[key] ?? "";
}

function priorContext(
  prior: Partial<IntakeParseResult> | undefined,
  kind: IntakeKind
): string {
  if (!prior) return "";
  const bits: string[] = [];
  if (prior.roomType) bits.push(prior.roomType);
  if (prior.dealType) bits.push(prior.dealType);
  if (prior.gu && kind === "property") bits.push(prior.gu);
  if (prior.dong) bits.push(prior.dong);
  return bits.join(" ");
}

/** 거래종류 토큰이 단독으로 있는지 (매매가·전세대출 등은 제외) */
function hasStandaloneDealType(
  text: string,
  dealType: IntakeParseResult["dealType"]
): boolean {
  if (!dealType) return false;
  if (dealType === "매매") {
    return /(?:^|\s)매매(?!\s*가)(?:\s|$)/.test(text);
  }
  if (dealType === "전세") {
    return /(?:^|\s)전세(?!대출)(?:\s|$)/.test(text);
  }
  return new RegExp(`(?:^|\\s)${dealType}(?:\\s|$)`).test(text);
}

/** STT가 구·동을 이미 말한 뒤 전체 주소를 다시 보낼 때 prior 접두를 붙이지 않는다 */
function textAlreadyHasPriorStepContext(
  text: string,
  step: IntakeStepKey,
  kind: IntakeKind,
  prior?: Partial<IntakeParseResult>
): boolean {
  if (!prior) return false;
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return false;
  if (step === "location") {
    if (prior.dong && normalized.includes(prior.dong)) return true;
    if (kind === "property" && prior.gu && normalized.includes(prior.gu)) {
      return true;
    }
  }
  return false;
}

/** 본번·부번이 나눠 들어올 때 더 완전한 지번을 유지한다 */
function mergeTalkLocationJibun(
  next?: string,
  keep?: string
): string | undefined {
  if (!next) return keep;
  if (!keep) return next;
  const nextSub = next.split("-")[1]?.trim();
  const keepSub = keep.split("-")[1]?.trim();
  if (nextSub && !keepSub) return next;
  if (keepSub && !nextSub) return keep;
  return next;
}

/** 짧은 답변에만 이전 단계 맥락을 붙인다. 전체 문장을 다시 말하면 중복 매매 등으로 파싱이 깨진다. */
function stepParseInput(
  text: string,
  step: IntakeStepKey,
  kind: IntakeKind,
  prior?: Partial<IntakeParseResult>
): string {
  if (step === "dealType" || step === "roomType") return text;
  const prefix = priorContext(prior, kind);
  if (!prefix) return text;
  if (prior?.dealType && hasStandaloneDealType(text, prior.dealType)) return text;
  if (textAlreadyHasPriorStepContext(text, step, kind, prior)) return text;
  return [prefix, text].filter(Boolean).join(" ");
}

const FLAG_FIELDS: IntakeYesNoField[] = [
  "loan",
  "insurance",
  "parking",
];

const CONDITION_LABELS = { loan: "대출", insurance: "보증보험", parking: "주차" } as const;

function isConditionKey(key: IntakeStepKey): key is keyof typeof CONDITION_LABELS {
  return key === "loan" || key === "insurance" || key === "parking";
}

export function talkStepUsesStandaloneAnswer(key: IntakeStepKey): boolean {
  return key === "usableArea" || key === "maintenance" || isConditionKey(key) || key === "elevator" || key === "options";
}

/** 단독 답 앞의 맞장구(네·예·응)는 값이 아니므로 뗀다 */
const STANDALONE_ACK = /^(?:네|예|응|넵|네네)(?=.)/;

function conditionAnswerWithLabel(text: string, label: string): string {
  const answer = text.replace(/[\s.!?,。！？]/g, "").replace(STANDALONE_ACK, "");
  if (/^(?:필요(?:해요|합니다|함|요|해|하다|하죠)?|가능(?:해요|합니다|함|요|해|하다)?|유|있음|있어요|있습니다)$/.test(answer)) {
    return label + " 가능";
  }
  if (/^(?:불필요(?:해요|합니다|함|요)?|필요없(?:어요|습니다|음|다|어)?|불가(?:해요|합니다|함|요)?|무|없음|없어요|없습니다)$/.test(answer)) {
    return label + " 불가";
  }
  if (/^(?:무관(?:해요|합니다|함|입니다|이요|해|요)?|상관없(?:어요|습니다|음|어|다)?|상관없어도돼요)$/.test(answer)) {
    return label + " 무관";
  }
  return text;
}

const ELEVATOR_FIELD: IntakeYesNoField = "elevator";

function flagFieldsForContext(
  dealType?: IntakeParseResult["dealType"],
  roomType?: IntakeParseResult["roomType"],
  kind: IntakeKind = "property",
  deposit?: number
): IntakeYesNoField[] {
  if (roomType === "건물") {
    // 건물 매수 고객은 대출·보험·주차를 묻지 않는다(고객 검증과 동일).
    return kind === "customer" ? [] : ["loan"];
  }
  let fields: IntakeYesNoField[];
  if (skipsResidentialExtras(roomType)) {
    fields = ["parking"];
  } else if (dealType && !needsJeonseInsurance(dealType, roomType, deposit)) {
    fields = ["loan", "parking"];
  } else {
    fields = FLAG_FIELDS;
  }
  if (
    kind === "property" &&
    propertySkipsParkingSelection(roomType, dealType)
  ) {
    fields = fields.filter((field) => field !== "parking");
  }
  // 11-b: 매매 고객은 주차를 묻지 않는다(직접 입력 `customerConditions`와 같은 판정)
  if (kind === "customer" && !customerAsksParking(roomType, dealType)) {
    fields = fields.filter((field) => field !== "parking");
  }
  return fields;
}

export function flagsGuideCopy(
  kind: IntakeKind,
  dealType?: IntakeParseResult["dealType"],
  roomType?: IntakeParseResult["roomType"],
  deposit?: number
): { name: string; nameHint: string; example: string; valueInline: boolean } {
  const customer = kind === "customer";
  let copy: { name: string; nameHint: string; example: string };
  if (customer && roomType !== "건물" && !customerAsksParking(roomType, dealType)) {
    // 11-b: 매매 고객 — 주차를 빼고 대출만(상가·사무실은 flags 줄 자체가 없다)
    copy = { name: "대출", nameHint: "(필요/무관)", example: "대출필요" };
  } else if (roomType === "건물") {
    copy = {
      name: "대출",
      nameHint: customer ? "(필요/무관)" : "(가능/불가)",
      example: customer ? "대출필요" : "대출가능",
    };
  } else if (skipsResidentialExtras(roomType)) {
    copy = {
      name: "주차",
      nameHint: customer ? "(필요/무관)" : "(가능/불가)",
      example: customer ? "주차필요" : "주차가능",
    };
  } else if (needsJeonseInsurance(dealType, roomType, deposit) || !dealType) {
    copy = {
      name: "대출 · 보증보험 · 주차",
      nameHint: customer ? "(필요/무관)" : "(가능/불가)",
      example: customer
        ? "대출필요 - 보증보험필요 - 주차필요"
        : "대출가능 - 보증보험가능 - 주차불가",
    };
  } else if (propertySkipsParkingSelection(roomType, dealType, kind)) {
    copy = {
      name: "대출",
      nameHint: customer ? "(필요/무관)" : "(가능/불가)",
      example: customer ? "대출필요" : "대출가능",
    };
  } else {
    copy = {
      name: "대출 · 주차",
      nameHint: customer ? "(필요/무관)" : "(가능/불가)",
      example: customer ? "대출필요 - 주차필요" : "대출가능 - 주차불가",
    };
  }
  return {
    ...copy,
    valueInline:
      flagFieldsForContext(dealType, roomType, kind, deposit).length < 3,
  };
}

function formatTalkFlagLabel(
  value: NonNullable<IntakeParseResult["loan"]>,
  kind: IntakeKind
): string {
  return kind === "customer"
    ? formatCustomerTalkFlagValue(value)
    : (availFromYesNo(value) ?? "");
}

export function flagsStepComplete(
  partial: Partial<IntakeParseResult> | undefined,
  dealType?: IntakeParseResult["dealType"],
  roomType?: IntakeParseResult["roomType"],
  kind: IntakeKind = "property",
  deposit?: number
): boolean {
  const deal = dealType ?? partial?.dealType;
  const room = roomType ?? partial?.roomType;
  const fields = flagFieldsForContext(deal, room, kind, deposit);
  if (fields.length === 0) return true;
  if (!partial) return false;
  return fields.every((field) => partial[field]);
}

/** 적용되는 조건 중 아직 답하지 않은 항목 이름만 표시한다. */
export function missingTalkFlagLabels(
  partial: Partial<IntakeParseResult> | undefined,
  dealType: IntakeParseResult["dealType"] | undefined,
  roomType: IntakeParseResult["roomType"] | undefined,
  kind: IntakeKind,
  deposit?: number
): string[] {
  const labels: Partial<Record<IntakeYesNoField, string>> = {
    loan: "대출", insurance: "보증보험", parking: "주차",
  };
  return flagFieldsForContext(dealType, roomType, kind, deposit)
    .filter((field) => !partial?.[field])
    .map((field) => labels[field] ?? field);
}

export function elevatorStepComplete(
  partial: Partial<IntakeParseResult> | undefined
): boolean {
  return Boolean(partial?.elevator);
}

/** 옵션 칸 완료 — 옵션을 말했거나 명시적으로 없음이라고 답한 경우만(미인식·미확인은 미완료) */
export function optionsStepComplete(
  partial: Partial<IntakeParseResult> | undefined
): boolean {
  return Boolean(partial?.optionsNone === true || (partial?.options?.length ?? 0) > 0);
}

/**
 * 음성 옵션 칸 규칙 파서(AI 미사용) — 공통 규칙(propertyOptions)에 옵션 칸의 `없음` 단독 응답을 허용한다.
 * 옵션을 말하지 않고 `옵션 없음`/`없음`이라고만 하면 명시적 없음, `있음`만 말하거나 특정 옵션만 부정하거나
 * 인식하지 못하면 어느 쪽도 아니다(ok:false → 같은 칸에서 다시 묻는다).
 */
export function parseTalkOptionsStep(
  text: string,
  bareNone = true
): { options: string[]; none: boolean } {
  const r = parsePropertyOptionsText(text, { bareNone });
  return { options: r.options, none: r.optionsNone };
}

export type IntakeGuideStepRow = {
  partial?: Partial<IntakeParseResult>;
  display?: string;
  complete?: boolean;
};

export function stripTalkNotesPrefix(text: string): string {
  return text.replace(/^(?:메모|추가\s*내용)\s*[:：.]?\s*/, "").trim();
}

/** 월세는 보증금+월세, 그 외는 금액 하나면 됨 */
export function moneyFieldsComplete(
  partial: Partial<IntakeParseResult> | undefined,
  dealType?: IntakeParseResult["dealType"]
): boolean {
  if (!partial) return false;
  const deal = dealType ?? partial.dealType;
  if (deal === "월세") {
    // 보증금은 양수이거나 `보증금 없음`을 명시해야 한다. 월세액만으로는 보증금 미확정이다.
    return (
      (Boolean(partial.deposit) || partial.depositNone === true) &&
      Boolean(partial.monthlyRent)
    );
  }
  return Boolean(partial.deposit || partial.monthlyRent);
}

export function moneyStepExample(
  dealType?: IntakeParseResult["dealType"]
): string {
  if (dealType === "월세") return "보증금 1억 · 월세 50";
  if (dealType === "매매") return "매매가 3억 5천";
  if (dealType === "전세") return "보증금 1억";
  return "보증금 1억 · 월세 50 · 매매가 3억 5천";
}

/** 거래가액이 먼저 오면 금액으로 거래종류를 짐작한다 */
export function inferDealTypeFromMoney(
  money?: Partial<IntakeParseResult>
): IntakeParseResult["dealType"] | undefined {
  if (!money) return undefined;
  if (money.dealType) return money.dealType;
  if (money.monthlyRent) return "월세";
  if (money.deposit) return "전세";
  return undefined;
}

export function resolveTalkDealType(
  dealPartial?: Partial<IntakeParseResult>,
  moneyPartial?: Partial<IntakeParseResult>
): IntakeParseResult["dealType"] | undefined {
  return dealPartial?.dealType ?? inferDealTypeFromMoney(moneyPartial);
}

export function dealTypeStepExample(
  dealType?: IntakeParseResult["dealType"]
): string {
  if (dealType === "월세") return "월세";
  if (dealType === "매매") return "매매";
  if (dealType === "전세") return "전세";
  return DEAL_TYPE_EXAMPLE;
}

/**
 * 방·화장실 응답이 등록 검증(`needsRoomBathCounts`)과 같은 기준을 만족하는지.
 * 투룸은 방 수 2 고정(화장실만 양수), 3룸+는 방 3 이상, 그 밖에는 방 1 이상. 화장실은 모두 양수.
 */
export function roomBathCountsValid(
  roomType: string | null | undefined,
  roomCount: number | undefined,
  bathroomCount: number | undefined
): boolean {
  if (!(bathroomCount && bathroomCount > 0)) return false;
  if (roomType === "투룸") return true;
  const min = roomType === "3룸+" ? 3 : 1;
  return Boolean(roomCount && roomCount >= min);
}

export function guideStepComplete(
  key: IntakeStepKey,
  row: IntakeGuideStepRow | undefined,
  allSteps?: Partial<Record<IntakeStepKey, IntakeGuideStepRow>>,
  kind: IntakeKind = "property"
): boolean {
  if (isConditionKey(key)) return Boolean(row?.partial?.[key]);
  if (key === "flags") {
    const deal = resolveTalkDealType(
      allSteps?.dealType?.partial,
      allSteps?.money?.partial
    );
    const room = allSteps?.roomType?.partial?.roomType;
    return flagsStepComplete(
      row?.partial,
      deal,
      room,
      kind,
      talkInsuranceDepositOf(allSteps?.money?.partial)
    );
  }
  if (key === "roomBath") {
    return roomBathCountsValid(
      allSteps?.roomType?.partial?.roomType,
      row?.partial?.roomCount,
      row?.partial?.bathroomCount
    );
  }
  if (key === "buildingKind") return Boolean(row?.display || row?.partial?.buildingKind);
  if (key === "landCategory") return Boolean(row?.display || row?.partial?.landCategory);
  if (key === "landArea") return Boolean(row?.partial?.landArea);
  if (key === "usableArea") return Boolean(row?.partial?.usableArea);
  if (key === "elevator") return elevatorStepComplete(row?.partial);
  if (key === "options") return optionsStepComplete(row?.partial);
  /** 선택 칸: 비어도 다음으로 넘어가지만, 대화 UI 초록은 display가 있을 때만 */
  if (key === "restAddress") return !row || Boolean(row?.display);
  if (key === "notes") return Boolean(row?.complete) || Boolean(row?.display);
  if (key === "money") {
    const deal = resolveTalkDealType(
      allSteps?.dealType?.partial,
      row?.partial
    );
    if (row?.partial) return moneyFieldsComplete(row.partial, deal);
    return Boolean(row?.display);
  }
  return Boolean(row?.display);
}

export type TalkCardLeaveCheck = { ok: boolean; message: string };

/**
 * 신규 등록 대화 카드에서 `다음`·`건너뛰기`로 이동해도 되는지 판정한다.
 * 선택 항목(고객명·고객 엘리베이터·나머지 주소·메모, 임차인/임대인 연락처 중 하나)만 비워 둘 수 있다.
 * 필수 카드는 응답이 완전할 때만 이동한다. 미입력은 공통 확인 화면에서 고칠 수 있다.
 */
export function talkCardLeaveCheck(
  kind: IntakeKind,
  key: IntakeStepKey,
  steps: Partial<Record<IntakeStepKey, IntakeGuideStepRow>>
): TalkCardLeaveCheck {
  const ok: TalkCardLeaveCheck = { ok: true, message: "" };
  if (guideStepComplete(key, steps[key], steps, kind)) return ok;
  if (key === "notes" || key === "restAddress") return ok;
  if (kind === "customer" && (key === "name" || key === "options" || key === "landCategory")) return ok;
  if (kind === "property" && key === "tenantPhone") return ok;
  if (kind === "property" && key === "landlordPhone") {
    if (steps.tenantPhone?.display) return ok;
    return {
      ok: false,
      message: "임차인 또는 임대인 연락처 중 하나를 입력해 주세요.",
    };
  }
  return { ok: false, message: "이 항목을 모두 입력해야 다음으로 넘어갈 수 있어요." };
}

/** 적용되는 질문만 대상으로 필수 미입력을 먼저, 그 뒤 선택 미입력을 찾는다. */
export function firstUnansweredTalkKey(
  kind: IntakeKind,
  keys: readonly IntakeStepKey[],
  steps: Partial<Record<IntakeStepKey, IntakeGuideStepRow>>,
  requiredOnly = false
): IntakeStepKey | undefined {
  const required = keys.find((key) => !talkCardLeaveCheck(kind, key, steps).ok);
  return required ?? (requiredOnly ? undefined :
    keys.find((key) => !guideStepComplete(key, steps[key], steps, kind)));
}

/**
 * 현재 카드에 필요한 값이 모두 인식·확정돼 음성 인식을 멈춰도 되는지.
 * 일부 값만 들어온 금액·방/화장실·조건과, 말이 이어질 수 있는 자유 응답·여러 선호지역은 false.
 */
export function talkCardRecognitionDone(
  kind: IntakeKind,
  key: IntakeStepKey,
  steps: Partial<Record<IntakeStepKey, IntakeGuideStepRow>>
): boolean {
  const row = steps[key];
  if (!row) return false;
  if (key === "notes") return false;
  if (!guideStepComplete(key, row, steps, kind)) return false;
  const partial = row.partial;
  if (key === "location") {
    return kind === "property" && !locationStepNeedsHold(partial, kind);
  }
  if (key === "restAddress") return !restAddressStepNeedsHold(partial);
  if (key === "roomBath") return !roomBathStepNeedsHold(partial);
  if (key === "dates") {
    // 시작일만 말해도 moveInTo가 시작일로 채워지므로, 시작일보다 뒤인 종료일이 있는 범위만 확정으로 본다.
    // 단일일은 이어서 말할 수 있어 정지·발화 종료로 확정한다.
    const from = partial?.moveInFrom;
    const to = partial?.moveInTo;
    return Boolean(
      partial?.moveInImmediate ||
        partial?.moveInNegotiable ||
        (from && to && to > from)
    );
  }
  return true;
}

export function allGuideStepsComplete(
  kind: IntakeKind,
  steps: Partial<Record<IntakeStepKey, IntakeGuideStepRow>>,
  opts?: TalkGuideOptions
): boolean {
  const room = steps.roomType?.partial?.roomType;
  const deal = resolveTalkDealType(
    steps.dealType?.partial,
    steps.money?.partial
  );
  return talkGuideSteps(kind, room, deal, { ...opts, conditionDeposit: talkInsuranceDepositOf(steps.money?.partial) }).every((line) =>
    guideStepComplete(line.key, steps[line.key], steps, kind)
  );
}

export function firstIncompleteGuideIndex(
  kind: IntakeKind,
  steps: Partial<Record<IntakeStepKey, IntakeGuideStepRow>>
): number {
  const room = steps.roomType?.partial?.roomType;
  const deal = resolveTalkDealType(
    steps.dealType?.partial,
    steps.money?.partial
  );
  const guide = talkGuideSteps(kind, room, deal);
  const idx = guide.findIndex(
    (line) => !guideStepComplete(line.key, steps[line.key], steps, kind)
  );
  return idx < 0 ? Math.max(0, guide.length - 1) : idx;
}

export function formatFlagsValueLine(
  partial: Partial<IntakeParseResult>,
  kind: IntakeKind,
  dealType?: IntakeParseResult["dealType"],
  roomType?: IntakeParseResult["roomType"],
  deposit?: number
): string {
  const deal = dealType ?? partial.dealType;
  const room = roomType ?? partial.roomType;
  const keep = new Set(flagFieldsForContext(deal, room, kind, deposit));
  const parts: string[] = [];
  if (keep.has("loan") && partial.loan) {
    parts.push(`대출${formatTalkFlagLabel(partial.loan, kind)}`);
  }
  if (keep.has("insurance") && partial.insurance) {
    parts.push(`보증보험${formatTalkFlagLabel(partial.insurance, kind)}`);
  }
  if (keep.has("parking") && partial.parking) {
    parts.push(`주차${formatTalkFlagLabel(partial.parking, kind)}`);
  }
  return parts.join(" - ");
}

function formatElevatorValueLine(
  partial: Partial<IntakeParseResult>,
  kind: IntakeKind
): string {
  if (!partial.elevator) return "";
  const label =
    kind === "customer"
      ? formatCustomerTalkFlagValue(partial.elevator)
      : partial.elevator;
  return `엘리베이터 ${label}`;
}

function mergeFlagsFromText(
  existing: Partial<IntakeParseResult>,
  text: string,
  dealType?: IntakeParseResult["dealType"],
  roomType?: IntakeParseResult["roomType"],
  kind: IntakeKind = "property",
  deposit?: number
): Partial<IntakeParseResult> | null {
  const parsed = parseAllYesNoFields(text, kind);
  const keep = flagFieldsForContext(dealType, roomType, kind, deposit);
  const partial: Partial<IntakeParseResult> = { ...existing, options: [] };
  if (!keep.includes("insurance")) delete partial.insurance;
  if (!keep.includes("loan")) delete partial.loan;
  if (!keep.includes("parking")) delete partial.parking;
  let foundAny = false;
  for (const field of keep) {
    if (partial[field] || !parsed[field]) continue;
    partial[field] = parsed[field];
    foundAny = true;
  }
  return foundAny ? partial : null;
}

function mergeElevatorFromText(
  existing: Partial<IntakeParseResult>,
  text: string,
  kind: IntakeKind = "property"
): Partial<IntakeParseResult> | null {
  if (existing.elevator) return null;
  const parsed = parseAllYesNoFields(text, kind);
  if (!parsed.elevator) return null;
  return { elevator: parsed.elevator, options: [] };
}

function consumeAfterToken(
  text: string,
  token: string,
  preferLast = false
): string {
  const idx = preferLast ? text.lastIndexOf(token) : text.indexOf(token);
  if (idx < 0) return text;
  return text.slice(idx + token.length).replace(/^\s+/, "");
}

function consumeAfterPhoneDigits(text: string, phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const idx = text.replace(/\D/g, "").indexOf(digits);
  if (idx >= 0) {
    let seen = 0;
    for (let i = 0; i < text.length; i += 1) {
      if (/\d/.test(text[i] ?? "")) {
        if (seen === idx) {
          return text.slice(i + digits.length).replace(/^\s+/, "");
        }
        seen += 1;
      }
    }
  }
  return consumeAfterToken(text, phone, true);
}

function locationConsumedRange(
  text: string,
  partial: Partial<IntakeParseResult>,
  kind: IntakeKind
): { start: number; end: number } {
  if (kind === "customer") {
    const hits = findAllDongsInText(text);
    if (hits.length > 0) {
      let start = hits[0]!.start;
      const end = hits[hits.length - 1]!.end;
      for (const hit of hits) {
        const guBefore = findLastGuInText(text.slice(0, hit.start));
        if (guBefore) {
          const idx = text.lastIndexOf(guBefore, hit.start);
          if (idx >= 0 && idx + guBefore.length <= hit.start) {
            start = Math.min(start, idx);
          }
        }
      }
      return { start, end };
    }
  }
  let start = text.length;
  let end = 0;
  const bump = (token?: string) => {
    if (!token) return;
    const idx = text.lastIndexOf(token);
    if (idx < 0) return;
    start = Math.min(start, idx);
    end = Math.max(end, idx + token.length);
  };
  bump(partial.jibun);
  if (partial.jibun) {
    const [main, sub] = partial.jibun.split("-");
    if (main && sub) {
      const spoken = text.match(
        new RegExp(
          `${main}\\s*(?:[-−~]|에|의|에서|다시|대시|하이픈|빼기|내지)\\s*${sub}`
        )
      );
      if (spoken?.index != null) {
        start = Math.min(start, spoken.index);
        end = Math.max(end, spoken.index + spoken[0].length);
      }
    }
  }
  bump(partial.dong);
  if (kind === "property") bump(partial.gu);
  if (kind === "customer") {
    for (const place of partial.places ?? []) {
      bump(place.dong);
      bump(place.gu);
    }
    bump(partial.gu);
    bump(partial.dong);
  }
  if (end <= 0) return { start: 0, end: 0 };
  return { start, end };
}

function restAddressConsumedRange(
  text: string,
  partial: Partial<IntakeParseResult>
): { start: number; end: number } {
  let start = text.length;
  let end = 0;
  const bump = (token?: string) => {
    if (!token) return;
    const idx = text.lastIndexOf(token);
    if (idx < 0) return;
    start = Math.min(start, idx);
    end = Math.max(end, idx + token.length);
  };
  bump(partial.roomNo);
  if (partial.roomNo) bump(partial.roomNo.replace(/\s+/g, ""));
  bump(partial.buildingName);
  if (end <= 0) return { start: 0, end: 0 };
  return { start, end };
}

/** 2억9천·3억6500(만 생략 2~4자리). 5억9처럼 한 자리는 억만 잡힌다 */
const TALK_MONEY_COMPOUND =
  String.raw`\d+(?:\.\d+)?\s*억(?:\s*\d+(?:\.\d+)?\s*천)?(?:\s*\d+(?:\.\d+)?\s*백)?(?:\s*\d+(?:\.\d+)?\s*만|\s*\d{2,4}(?!\d))?`;
const TALK_MONEY_SPAN = new RegExp(
  String.raw`무\s*보증|보증금\s*(?:은|이|도)?\s*(?:없(?:음|이|어|고|는|다|어요)|무|0\s*원?(?![\d.]|\s*[억만천])|영\s*원)|(?:매매(?:가)?|전세(?:가)?|보증금|보증|월세|(?<![가-힣\d])월|거래\s*가액|금\s*액)\s*(?:${TALK_MONEY_COMPOUND}|\d+(?:\.\d+)?\s*만|\d+(?:\.\d+)?\s*/\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?)|(?:^|\s)(${TALK_MONEY_COMPOUND})`,
  "g"
);

function moneyConsumedEnd(text: string): number {
  let end = 0;
  for (const m of text.matchAll(TALK_MONEY_SPAN)) {
    if (m.index != null) end = Math.max(end, m.index + m[0].length);
  }
  // 12-b: `3000에 50`·`2억부터 3억까지`는 쌍·범위 전체를 소비해 월액·상한이 다음 칸으로 넘어가지 않게 한다
  for (const re of [CUSTOMER_E_PAIR_SPAN_RE, CUSTOMER_BUTEO_RANGE_SPAN_RE]) {
    const m = text.match(re);
    if (m && m.index != null) end = Math.max(end, m.index + m[0].length);
  }
  return end;
}

const TALK_DATE_SPAN = new RegExp(
  `(?:${MOVE_IN_NEGOTIABLE_RE.source}|${MOVE_IN_IMMEDIATE_RE.source}|\\d+\\s*월\\s*\\d+\\s*일(?:\\s*(?:부터(?:는)?|까지(?:는)?|에서|와|과|하고|내지))?\\s*[-~～〜∼]?|\\d+\\s*월\\s*\\d+|\\d{2}\\s*[./／.,．]\\s*\\d{1,2}\\s*[./／.,．]\\s*\\d{1,2}|\\d{1,2}\\s*[./／.,．-]\\s*\\d{1,2})`,
  "g"
);

function datesConsumedEnd(text: string): number {
  let end = 0;
  for (const m of text.matchAll(TALK_DATE_SPAN)) {
    if (m.index != null) end = Math.max(end, m.index + m[0].length);
  }
  return end;
}

const NEXT_AFTER_LOCATION =
  /^(?:매매(?:가)?|전세(?:가)?|보증금|월세|거래\s*가액|금\s*액|대출|주차|엘베|엘리베이터|바로\s*입주|즉시|공실|빈방|공가|비어|(?:\d+(?:\.\d+)?\s*(?:억|만))|(?:\d+\s*\/\s*\d+)|\d+\s*월)/;

const NEXT_AFTER_MONEY =
  /^(?:바로\s*입주|즉시\s*입주|공실|빈방|공가|비어|\d+\s*월|\d{1,2}\s*[./／.,．-]|\d{2}\s*[./／.,．]|대출|보증보험|보증\s*보험|주차|엘베|엘리베이터|팀공유|메모|추가\s*내용|임차인|임대인|매도인|주인|세입자|전화|(?:서울)?\s*(?:특별시|시)?\s*\S{1,4}구|\S{1,6}동)/;

const NEXT_AFTER_DATES =
  /^(?:대출|보증|주차|엘베|엘리베이터|팀공유|메모|추가\s*내용|임차인|임대인|매도인|주인|세입자|전화)/;

const NEXT_AFTER_CONTACTS = /^(?:메모|추가\s*내용|내용)/;

function customerPlacesFromPartial(
  partial: Partial<IntakeParseResult> | undefined
): { gu: string; dong: string }[] {
  if (!partial) return [];
  const places = (partial.places ?? []).filter((p) => p.gu && p.dong);
  const seen = new Set<string>();
  const out: { gu: string; dong: string }[] = [];
  const push = (gu: string, dong: string) => {
    const key = `${gu}|${dong}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ gu, dong });
  };
  for (const place of places) push(place.gu, place.dong);
  if (out.length > 0) return out;
  if (!partial.dong) return [];
  const gu = partial.gu || resolveGuFromDong(partial.dong);
  if (gu) push(gu, partial.dong);
  return out;
}

function mergeCustomerPlaces(
  prior: Partial<IntakeParseResult> | undefined,
  parsed: Partial<IntakeParseResult>
): { gu?: string; dong?: string; places: { gu: string; dong: string }[] } {
  const seen = new Set<string>();
  const places: { gu: string; dong: string }[] = [];
  for (const place of [
    ...customerPlacesFromPartial(prior),
    ...customerPlacesFromPartial(parsed),
  ]) {
    const key = `${place.gu}|${place.dong}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push(place);
  }
  const last = places[places.length - 1];
  return {
    places,
    gu: last?.gu ?? parsed.gu,
    dong: last?.dong ?? parsed.dong,
  };
}

function customerLocationDongCount(
  partial: Partial<IntakeParseResult> | undefined
): number {
  return customerPlacesFromPartial(partial).length;
}

/** 시작일 다음에 끝일을 말하면 기간으로 이어 붙인다 */
function mergeTalkDates(
  prior: Partial<IntakeParseResult> | undefined,
  parsed: Partial<IntakeParseResult>
): Partial<IntakeParseResult> {
  if (parsed.moveInNegotiable && !parsed.moveInFrom) {
    return { moveInNegotiable: true };
  }
  if (parsed.moveInImmediate && !parsed.moveInFrom) {
    return { moveInImmediate: true };
  }
  const newFrom = parsed.moveInFrom;
  const newTo = parsed.moveInTo || newFrom;
  if (!newFrom) {
    return {
      moveInFrom: prior?.moveInFrom,
      moveInTo: prior?.moveInTo,
      moveInImmediate: prior?.moveInImmediate,
    };
  }
  if (newFrom !== newTo) {
    return { moveInFrom: newFrom, moveInTo: newTo };
  }
  const priorFrom = prior?.moveInFrom;
  const priorTo = prior?.moveInTo || priorFrom;
  if (!priorFrom || prior?.moveInImmediate) {
    return { moveInFrom: newFrom, moveInTo: newTo };
  }
  if (priorFrom === (priorTo || priorFrom) && priorFrom !== newFrom) {
    const from = priorFrom < newFrom ? priorFrom : newFrom;
    const to = priorFrom < newFrom ? newFrom : priorFrom;
    return { moveInFrom: from, moveInTo: to };
  }
  if (priorFrom !== priorTo) {
    if (newFrom < priorFrom) return { moveInFrom: newFrom, moveInTo: priorTo };
    return { moveInFrom: priorFrom, moveInTo: newFrom };
  }
  return { moveInFrom: newFrom, moveInTo: newTo };
}

function propertyJibunHasMainAndSub(jibun?: string): boolean {
  if (!jibun) return false;
  const sub = jibun.split("-")[1]?.trim();
  return Boolean(sub);
}

/** 선호지역·주소지: 말이 끊긴 뒤 머문다.
 *  매물 주소지: 본번·부번이면 바로, 본번만 있으면 2초, 구·동만 있으면 4초. */
export function locationStepNeedsHold(
  partial: Partial<IntakeParseResult> | undefined,
  kind: IntakeKind
): boolean {
  if (!partial) return false;
  if (kind === "customer") {
    return customerLocationDongCount(partial) >= 1;
  }
  if (propertyJibunHasMainAndSub(partial.jibun)) return false;
  return Boolean(partial.dong || partial.jibun);
}

export function restAddressStepNeedsHold(
  partial: Partial<IntakeParseResult> | undefined
): boolean {
  if (!partial) return false;
  if (restAddressRoomNoHasHo(partial.roomNo)) return false;
  return Boolean(partial.buildingName || partial.roomNo);
}

/** 고객 선호지역: 동이 있어야 하고, 다른 구·동을 더 고를 수 있으면 넘기지 않는다.
 *  매물 주소지: 본번·부번이면 바로 다음 칸. 아니면 말이 끊긴 뒤 홀드. */
export function locationStepReadyToAdvance(
  text: string,
  partial: Partial<IntakeParseResult>,
  kind: IntakeKind
): boolean {
  const normalized = normalizeTalkStep(text, "location");
  if (kind === "property") {
    if (!partial.dong) return false;
    const remainder = extractTalkStepRemainder(
      normalized,
      "location",
      partial,
      kind
    );
    if (propertyJibunHasMainAndSub(partial.jibun)) return true;
    if (!remainder) return false;
    return NEXT_AFTER_LOCATION.test(remainder);
  }
  const dongs = customerLocationDongCount(partial);
  if (dongs < 1) return false;
  const remainder = extractTalkStepRemainder(
    normalized,
    "location",
    partial,
    kind
  );
  if (
    /(?:그리고|또는|아니면|이랑|랑|하고|와|과|또|,)\s*$/.test(normalized)
  ) {
    return false;
  }
  if (!remainder) return false;
  if (/^(?:그리고|또는|아니면|이랑|랑|하고|와|과|또|,)/.test(remainder)) {
    return false;
  }
  return NEXT_AFTER_LOCATION.test(remainder);
}

/** 마이크 roomBath 칸: STT 중간 문자열 대신 파싱된 방·화 미리보기 */
export function formatTalkRoomBathLivePreview(
  text: string,
  prior?: { roomCount?: number; bathroomCount?: number }
): string {
  if (!talkRoomBathExplicitInput(text)) return "";
  const bath = parseTalkRoomBathField(text, prior);
  if (!bath.roomCount) return "";
  return formatRoomBathGuide({
    options: [],
    notes: "",
    roomCount: bath.roomCount,
    bathroomCount: bath.bathroomCount,
  } as IntakeParseResult);
}

/** 방 뒤 화장실·숫자가 이어지는 중이면 홀드를 미룬다 */
export function looksLikeTalkBathroomContinuation(text: string): boolean {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return false;
  if (/화장실\s*$/.test(t)) return true;
  if (/화장실\s+(?:하|하나|한|일|이|삼|사|[1-8])\s*$/.test(t)) return true;
  if (/장실/.test(t)) return true;
  if (/방\s*[1-8]\s*개?\s+화/.test(t)) return true;
  if (/방\s*[1-8]\s*개?\s+(?:[1-8]|하나|한|둘|두|셋|세|넷|네)/.test(t)) {
    return true;
  }
  return /화\s*(?:[1-8]|하나|한|둘|두|셋|세|넷|네)\s*개?/.test(t);
}

export function roomBathStepNeedsHold(
  partial: Partial<IntakeParseResult> | undefined,
  text?: string
): boolean {
  if (!partial?.roomCount) return false;
  const normalized = text ? normalizeTalkStep(text, "roomBath") : "";
  if (normalized) {
    const parsed = parseTalkRoomBathField(normalized, partial);
    if (parsed.roomCount && !parsed.bathroomCount) return true;
  }
  return !partial.bathroomCount;
}

export function roomBathStepReadyToAdvance(
  text: string,
  partial: Partial<IntakeParseResult>
): boolean {
  if (!partial.roomCount || !partial.bathroomCount) return false;
  const normalized = normalizeTalkStep(text, "roomBath");
  const parsed = parseTalkRoomBathField(normalized, {
    roomCount: partial.roomCount,
    bathroomCount: partial.bathroomCount,
  });
  const countsMatch =
    parsed.roomCount === partial.roomCount &&
    parsed.bathroomCount === partial.bathroomCount &&
    parsed.bathroomCount != null;
  if (countsMatch) return true;
  if (looksLikeTalkBathroomContinuation(normalized)) return false;
  return true;
}

export function restAddressStepReadyToAdvance(
  text: string,
  partial: Partial<IntakeParseResult>
): boolean {
  if (!partial.buildingName && !partial.roomNo) return false;
  const normalized = normalizeTalkStep(text, "restAddress");
  const remainder = extractTalkStepRemainder(
    normalized,
    "restAddress",
    partial,
    "property"
  );
  if (remainder && NEXT_AFTER_LOCATION.test(remainder)) return true;
  if (restAddressRoomNoHasHo(partial.roomNo)) return !remainder;
  if (partial.buildingName && !partial.roomNo) return false;
  if (restAddressRoomNoHasDongOnly(partial.roomNo)) return false;
  return false;
}

/** 금액만 있고 다음 칸 말이 없으면 잠시 머문다. 다음 내용이 보이면 바로 넘긴다.
 *  월세는 보증금·월세가 둘 다 있어야 다음으로 간다. */
export function moneyStepReadyToAdvance(
  text: string,
  partial: Partial<IntakeParseResult>,
  dealType?: IntakeParseResult["dealType"]
): boolean {
  if (!moneyFieldsComplete(partial, dealType)) return false;
  const normalized = normalizeTalkStep(text, "money");
  const end = moneyConsumedEnd(normalized);
  const rest = (end > 0 ? normalized.slice(end) : "").trim();
  if (!rest) return false;
  return NEXT_AFTER_MONEY.test(rest);
}

/** 날짜가 채워져도 다음 칸 말이 없으면 2초를 기다린다 */
export function datesStepReadyToAdvance(
  text: string,
  partial: Partial<IntakeParseResult>
): boolean {
  if (!partial.moveInFrom && !partial.moveInImmediate && !partial.moveInNegotiable) {
    return false;
  }

  const normalized = normalizeTalkStep(text, "dates");
  const end = datesConsumedEnd(normalized);
  const rest = (end > 0 ? normalized.slice(end) : "").trim();
  if (partial.moveInNegotiable || partial.moveInImmediate) {
    return Boolean(rest) && NEXT_AFTER_DATES.test(rest);
  }
  if (dateRangeLinkTail(normalized)) return false;
  if (hasDateRangeWord(normalized) && !NEXT_AFTER_DATES.test(rest)) return false;
  if (!rest) return false;
  return true;
}

/** 임대·입주희망일이 있으면 2초 홀드 (다음 칸 말이 없을 때) */
export function datesStepNeedsHold(
  partial: Partial<IntakeParseResult> | undefined
): boolean {
  if (!partial) return false;
  return Boolean(
    partial.moveInFrom || partial.moveInImmediate || partial.moveInNegotiable
  );
}

export function contactPhoneStepReadyToAdvance(
  text: string,
  step: "tenantPhone" | "landlordPhone",
  partial: Partial<IntakeParseResult>
): boolean {
  const phone =
    step === "tenantPhone" ? partial.tenantPhone : partial.landlordPhone;
  if (!phone) return false;
  const remainder = extractTalkStepRemainder(text, step, partial, "property");
  if (!remainder) return false;
  return NEXT_AFTER_CONTACTS.test(remainder);
}

/** 한 발화에서 현재 단계를 채운 뒤, 남은 글을 다음 단계 입력으로 넘긴다 */
export function extractTalkStepRemainder(
  raw: string,
  step: IntakeStepKey,
  partial: Partial<IntakeParseResult>,
  kind: IntakeKind
): string {
  const text = normalizeTalkStep(raw, step);
  if (!text) return "";

  if (step === "name" && partial.name) {
    return consumeAfterToken(text, partial.name);
  }
  if (step === "phone" && partial.phone) {
    return consumeAfterPhoneDigits(text, partial.phone);
  }
  if (step === "roomType" && partial.roomType) {
    return consumeAfterToken(text, partial.roomType);
  }
  if (step === "buildingKind" && partial.buildingKind) {
    return consumeAfterToken(text, partial.buildingKind);
  }
  if (step === "landCategory" && partial.landCategory) {
    return consumeAfterToken(text, partial.landCategory);
  }
  if (step === "landArea" && partial.landArea != null) {
    return consumeIntakeAreaPrefix(text);
  }
  if (step === "usableArea" && partial.usableArea != null) {
    return consumeIntakeAreaPrefix(text);
  }
  if (step === "roomBath" && (partial.roomCount || partial.bathroomCount)) {
    const bathHit =
      text.match(new RegExp(`화장실\\s*(?:${TALK_RB_COUNT_CORE})\\s*개?`)) ??
      text.match(new RegExp(`화\\s*(?:${TALK_RB_COUNT_CORE})\\s*개?`));
    const roomHit =
      text.match(new RegExp(`방\\s*(?:${TALK_RB_COUNT_CORE})\\s*개?`)) ??
      text.match(/(?<!\d)[1-8]\s*룸/);
    let end = 0;
    if (roomHit?.index != null) end = Math.max(end, roomHit.index + roomHit[0].length);
    if (bathHit?.index != null) end = Math.max(end, bathHit.index + bathHit[0].length);
    if (partial.roomType) {
      const t = consumeAfterToken(text, partial.roomType);
      if (t !== text) return t;
    }
    return end > 0 ? text.slice(end).replace(/^\s+/, "") : "";
  }
  if (step === "dealType" && partial.dealType) {
    return consumeAfterToken(text, partial.dealType);
  }
  if (step === "location") {
    const { start, end } = locationConsumedRange(text, partial, kind);
    if (end <= 0) return "";
    const before = text.slice(0, start).trim();
    const after = text.slice(end).replace(/^\s+/, "");
    return [before, after].filter(Boolean).join(" ");
  }
  if (step === "restAddress") {
    const { start, end } = restAddressConsumedRange(text, partial);
    if (end <= 0) return "";
    const before = text.slice(0, start).trim();
    const after = text.slice(end).replace(/^\s+/, "");
    return [before, after].filter(Boolean).join(" ");
  }
  if (
    step === "money" &&
    (partial.deposit || partial.monthlyRent || partial.depositNone)
  ) {
    const end = moneyConsumedEnd(text);
    return end > 0 ? text.slice(end).replace(/^\s+/, "") : "";
  }
  if (
    step === "dates" &&
    (partial.moveInFrom || partial.moveInImmediate || partial.moveInNegotiable)
  ) {
    const end = datesConsumedEnd(text);
    return end > 0 ? text.slice(end).replace(/^\s+/, "") : "";
  }
  if (step === "flags") {
    let remainder = text;
    const parsed = parseAllYesNoFields(text, kind);
    for (const field of FLAG_FIELDS) {
      if (!partial[field] && !parsed[field]) continue;
      const hit = consumeYesNoField(remainder, field, kind);
      if (hit) remainder = hit.remainder;
    }
    return remainder;
  }
  if (isConditionKey(step)) return consumeYesNoField(text, step, kind)?.remainder ?? "";
  if (step === "elevator" && partial.elevator) {
    const hit = consumeYesNoField(text, ELEVATOR_FIELD, kind);
    return hit ? hit.remainder : "";
  }
  if (step === "tenantPhone" && partial.tenantPhone) {
    return consumeAfterPhoneDigits(text, partial.tenantPhone);
  }
  if (step === "landlordPhone" && partial.landlordPhone) {
    return consumeAfterPhoneDigits(text, partial.landlordPhone);
  }
  if (step === "share" && partial.workspaceShared) {
    return consumeAfterToken(text, `팀공유 ${partial.workspaceShared}`, true);
  }
  return "";
}

export type IntakeStepChainResult = {
  commits: Array<{
    key: IntakeStepKey;
    partial: Partial<IntakeParseResult>;
    display: string;
  }>;
  nextIndex: number;
  leftover: string;
};

/** 현재 줄부터 연속으로 맞는 칸을 채운다. 메모 줄은 자동으로 넘기지 않는다 */
/** 12-b: 평형 칸 단독 답의 숫자만(`25`·`25.5`·`25 평`은 기존 경로). 0 이하·1000 초과는 버린다. */
const BARE_AREA_MAX_PYEONG = 1000;
/** 현재 평형 질문에 한해 음성 전사의 정수·소수·한글 수사를 평으로 읽는다. */
function parseBareAreaNumber(text: string): number | undefined {
  const n = parseBareNumber(
    text.normalize("NFKC").trim()
      .replace(/[.,!?。！？]+$/g, "")
      .replace(/(?:평형|평)?\s*요$/, "")
      .replace(/\s*(?:평형|평)$/, "")
      .trim()
  );
  return n === undefined || n > BARE_AREA_MAX_PYEONG ? undefined : n;
}

/** 정수·소수·한글 수사로만 된 양수 */
function parseBareNumber(cleaned: string): number | undefined {
  let n: number;
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    n = Number(cleaned);
  } else {
    const word = cleaned.replace(/\s+/g, "");
    const digits: Record<string, number> = {
      일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9,
    };
    const sino = word.match(/^(?:([일이삼사오육륙칠팔구]?)천)?(?:([일이삼사오육륙칠팔구]?)백)?(?:([일이삼사오육륙칠팔구]?)십)?([일이삼사오육륙칠팔구])?$/);
    if (sino && word) {
      const part = (value: string | undefined, unit: number) =>
        value === undefined ? 0 : (digits[value] ?? 1) * unit;
      n = part(sino[1], 1000) + part(sino[2], 100) + part(sino[3], 10) + (digits[sino[4]] ?? 0);
    } else {
      const ones: Record<string, number> = {
        하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4,
        다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9,
      };
      const tens: Record<string, number> = {
        열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40,
        쉰: 50, 예순: 60, 일흔: 70, 여든: 80, 아흔: 90,
      };
      const native = word.match(/^(열|스물|스무|서른|마흔|쉰|예순|일흔|여든|아흔)?(하나|한|둘|두|셋|세|넷|네|다섯|여섯|일곱|여덟|아홉)?$/);
      if (!native || !word) return undefined;
      n = (tens[native[1]] ?? 0) + (ones[native[2]] ?? 0);
    }
  }
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n;
}

/**
 * 관리비 답을 만원 단위로 읽는다(`없음`은 0). 직접 입력과 같이 만원 단위 정수로 맞춘다.
 * `standalone`이 아니면 `관리비`라고 말한 부분만 받는다.
 */
export function parseTalkMaintenanceFee(text: string, standalone = true): number | undefined {
  const at = text.lastIndexOf("관리비");
  if (at < 0 && !standalone) return undefined;
  const answer = (at < 0 ? text : text.slice(at + 3))
    .normalize("NFKC")
    .replace(/[\s,.!?。！？](?!\d)|,|\s/g, "")
    .replace(/^(?:은|는|이|가|도)/, "")
    .replace(STANDALONE_ACK, "")
    .replace(/^(?:(?:한달에?|매달|매월|월|약|대략)(?=.))+/, "");
  if (/^(?:없|안(?:내|받|나)|무료|공짜|무$|0(?:만?원)?(?:이?요|입니다)?$|영원)/.test(answer)) return 0;
  const m = answer.match(/^([\d.]+|[일이삼사오육륙칠팔구십백]+)?(만)?(?:([\d]|[일이삼사오육륙칠팔구])?천)?(원)?/);
  if (!m?.[0] || (!m[1] && !m[2])) return undefined;
  // 붙어 온 뒷말이 다른 값(예: 억)이면 관리비로 보지 않는다
  if (/^(?:\d|억|월|일|호|층|평|개|대|번|동)/.test(answer.slice(m[0].length))) return undefined;
  let fee = m[1] ? parseBareNumber(m[1]) : 1;
  if (fee === undefined) return undefined;
  if (m[2]) {
    if (m[0].includes("천")) fee += (m[3] ? (parseBareNumber(m[3]) ?? 0) : 1) / 10;
  } else if (m[0].includes("천")) {
    return undefined;
  } else if (m[4] || fee >= 10000) {
    // `150000원`처럼 원 단위로 들어온 경우. `15원`은 만원을 빠뜨린 말로 본다
    if (fee >= 1000) fee /= 10000;
  }
  fee = Math.round(fee);
  return fee >= 1 && fee <= 999 ? fee : undefined;
}

export function parseIntakeStepChain(
  raw: string,
  startIndex: number,
  kind: IntakeKind,
  existingSteps: Partial<Record<IntakeStepKey, Partial<IntakeParseResult>>>,
  today: Date = new Date(),
  opts?: {
    skipNameForPhone?: boolean;
    /** 신규 매물 연락처 카드: 역할이 명시된 번호만 임차인·임대인 칸에 반영한다 */
    requireContactRole?: boolean;
    /** 사용자가 직접 고른 칸에는 역할 없는 번호도 받는다 */
    rolelessFor?: IntakeStepKey;
    /** 신규 매물 카드: 매매에서도 임차인(선택) 연락처 질문을 유지한다 */
    keepSaleTenant?: boolean;
    splitConditions?: boolean;
    /** 신규 고객 카드: 숫자·띄어쓰기가 있는 명칭을 통째로 받는다 */
    fullAlias?: boolean;
  }
): IntakeStepChainResult {
  const steps = { ...existingSteps };
  const commits: IntakeStepChainResult["commits"] = [];
  let text = raw.replace(/\s+/g, " ").trim();
  const guideOpts: TalkGuideOptions = { keepSaleTenant: opts?.keepSaleTenant, splitConditions: opts?.splitConditions };
  const currentGuide = () => guideForTalkState(kind, steps, guideOpts);
  let guide = currentGuide();
  let index = startIndex;

  while (index < guide.length && text) {
    guide = currentGuide();
    if (index >= guide.length) break;
    const key = guide[index]?.key;
    if (!key || key === "notes") break;

    const { cancel, remainder: cancelText } = splitIntakeStepCancel(text, {
      dasiIsHyphen: talkDasiIsHyphen(kind, key),
    });
    if (cancel && !cancelText) break;
    if (cancelText) text = cancelText;

    const prior = priorStepsMerged(steps, kind, index, guideOpts);
    const mergedPrior =
      key === "flags" && steps.flags
        ? { ...prior, ...steps.flags }
        : key === "elevator" && steps.elevator
          ? { ...prior, ...steps.elevator }
          : key === "location" && steps.location
            ? { ...prior, ...steps.location }
            : key === "restAddress" && steps.restAddress
              ? { ...prior, ...steps.restAddress }
              : key === "dates" && steps.dates
              ? { ...prior, ...steps.dates }
              : key === "money" && steps.money
                ? { ...prior, ...steps.money }
                : key === "roomBath" && steps.roomBath
                  ? { ...prior, ...steps.roomBath }
                : key === "buildingKind" && steps.buildingKind
                  ? { ...prior, ...steps.buildingKind }
                : key === "landCategory" && steps.landCategory
                  ? { ...prior, ...steps.landCategory }
                : key === "landArea" && steps.landArea
                  ? { ...prior, ...steps.landArea }
                : key === "usableArea" && steps.usableArea
                  ? { ...prior, ...steps.usableArea }
                : key === "tenantPhone" && steps.tenantPhone
                  ? { ...prior, ...steps.tenantPhone }
                  : key === "landlordPhone" && steps.landlordPhone
                    ? { ...prior, ...steps.landlordPhone }
                    : prior;
    const standaloneAnswer = index === startIndex && commits.length === 0;
    const parsed = parseIntakeStep(text, key, kind, mergedPrior, today, {
      // 평형 칸에서 그 칸만 단독으로 답한 경우에만 단위 없는 숫자를 평으로 받는다
      bareAreaNumber: key === "usableArea" && standaloneAnswer,
      standaloneAnswer,
      requireContactRole: opts?.requireContactRole,
      rolelessFor: opts?.rolelessFor,
      fullAlias: opts?.fullAlias,
    });
    if (kind === "customer" && key === "flags" && guide[index + 1]?.key === "elevator") {
      // 고객 조건 카드의 여러 항목을 한 번에 말하면 각각의 행에 보관한다.
      // 대출/주차 등 필수 항목이 아직 미완료여도 명시한 엘리베이터 답을 잃지 않는다.
      const flagsComplete = flagsStepComplete(
        parsed.ok ? parsed.partial : steps.flags,
        resolveTalkDealType(steps.dealType, steps.money),
        steps.roomType?.roomType,
        kind,
        talkInsuranceDepositOf(steps.money)
      );
      // 원문에서 독립적으로 찾는다. 먼저 말한 엘리베이터가 대출 토큰 소비로 사라지지 않게 한다.
      const elevator = parseIntakeStep(text, "elevator", kind, steps.elevator, today);
      if (elevator.ok) {
        if (parsed.ok) commits.push({ key, partial: parsed.partial, display: parsed.display });
        commits.push({ key: "elevator", partial: elevator.partial, display: elevator.display });
        const remaining = parsed.ok
          ? extractTalkStepRemainder(text, key, parsed.partial, kind)
          : text;
        return {
          commits,
          nextIndex: flagsComplete ? index + 2 : index,
          leftover: extractTalkStepRemainder(remaining, "elevator", elevator.partial, kind).trim(),
        };
      }
    }
    if (!parsed.ok) {
      // 고객명은 선택 — 이름 없이 전화번호만 말하면 고객명 칸을 건너뛰고 전화번호로 받는다
      if (opts?.skipNameForPhone && kind === "customer" && key === "name") {
        const phoneProbe = parseIntakeStep(text, "phone", kind, mergedPrior, today);
        if (phoneProbe.ok) {
          index += 1;
          continue;
        }
      }
      // 임대인(매도인) 번호만 말했다면 임차인 칸을 건너뛰고 임대인 칸으로 받는다
      if (opts?.requireContactRole && kind === "property" && key === "tenantPhone") {
        const landlordProbe = parseIntakeStep(text, "landlordPhone", kind, mergedPrior, today, {
          requireContactRole: true,
          rolelessFor: opts.rolelessFor,
        });
        if (landlordProbe.ok) {
          index = guide.findIndex((line) => line.key === "landlordPhone");
          if (index >= 0) continue;
          break;
        }
      }
      if (
        key === "restAddress" &&
        kind === "property" &&
        steps.location?.dong &&
        !steps.location.jibun
      ) {
        const locParsed = parseIntakeStep(
          text,
          "location",
          kind,
          steps.location,
          today
        );
        if (locParsed.ok && locParsed.partial.jibun) {
          commits.push({
            key: "location",
            partial: locParsed.partial,
            display: locParsed.display,
          });
          steps.location = locParsed.partial;
          text = extractTalkStepRemainder(
            text,
            "location",
            locParsed.partial,
            kind
          );
          continue;
        }
      }
      if (
        key === "restAddress" &&
        NEXT_AFTER_LOCATION.test(normalizeTalkStep(text, "restAddress").trim())
      ) {
        index += 1;
        continue;
      }
      break;
    }

    if (key === "money" && guide[index + 1]?.key === "maintenance") {
      // 관리비를 따로 묻는 화면: 금액과 함께 말한 관리비는 관리비 질문의 답으로 옮긴다
      const spoken = parsed.partial.maintenanceFee;
      const fee = parseTalkMaintenanceFee(normalizeTalkStep(text, "maintenance"), false) ?? (spoken || undefined);
      delete parsed.partial.maintenanceFee;
      parsed.display = stepDisplay({ ...prior, ...parsed.partial, maintenanceFee: undefined }, kind, key);
      if (fee !== undefined) {
        const row = maintenanceOutcome(fee);
        commits.push({ key: "maintenance", partial: row.partial, display: row.display });
        steps.maintenance = row.partial;
      }
    }
    commits.push({
      key,
      partial: parsed.partial,
      display: parsed.display,
    });
    steps[key] = parsed.partial;
    guide = currentGuide();
    if (key === "dates" && !datesStepReadyToAdvance(text, parsed.partial)) {
      break;
    }
    if (
      key === "location" &&
      !locationStepReadyToAdvance(text, parsed.partial, kind)
    ) {
      break;
    }
    if (
      key === "restAddress" &&
      !restAddressStepReadyToAdvance(text, parsed.partial)
    ) {
      break;
    }
    if (
      key === "money" &&
      !moneyStepReadyToAdvance(
        text,
        parsed.partial,
        prior.dealType ?? steps.dealType?.dealType ?? parsed.partial.dealType
      )
    ) {
      break;
    }
    if (
      key === "roomBath" &&
      !roomBathStepReadyToAdvance(text, parsed.partial)
    ) {
      break;
    }
    text = extractTalkStepRemainder(text, key, parsed.partial, kind);
    if (
      key === "flags" &&
      !flagsStepComplete(
        parsed.partial,
        resolveTalkDealType(steps.dealType, steps.money),
        steps.roomType?.roomType,
        kind,
        talkInsuranceDepositOf(steps.money)
      )
    ) {
      continue;
    }
    const sameKeyIndex = guide.findIndex((line) => line.key === key);
    index = sameKeyIndex >= 0 ? sameKeyIndex + 1 : index + 1;
  }

  return { commits, nextIndex: index, leftover: text.trim() };
}

function maintenanceOutcome(fee: number): IntakeStepParseOutcome {
  return {
    ok: true,
    partial: { maintenanceFee: fee, options: [] },
    display: fee > 0 ? `관리비 ${fee}만원` : "관리비 없음",
  };
}

export function parseIntakeStep(
  raw: string,
  step: IntakeStepKey,
  kind: IntakeKind,
  prior?: Partial<IntakeParseResult>,
  today: Date = new Date(),
  opts?: {
    /** 12-b: 고객·매물 평형 칸 단독 답 — `25`·`25.5`처럼 단위 없는 숫자를 평으로 받는다 */
    bareAreaNumber?: boolean;
    /** 연속 발화에서 다음 질문으로 넘어갈 때는 항목명이 있는 답만 받는다. */
    standaloneAnswer?: boolean;
    /**
     * 신규 매물 연락처 카드: 임차인·임대인 역할을 말하지 않은 번호는 자동으로 배정하지 않는다.
     * `rolelessFor`로 사용자가 직접 고른 칸에만 역할 없는 번호를 받는다.
     */
    requireContactRole?: boolean;
    rolelessFor?: IntakeStepKey;
    /** 신규 고객 카드: 숫자·띄어쓰기가 있는 명칭을 통째로 받는다 */
    fullAlias?: boolean;
  }
): IntakeStepParseOutcome {
  const mode = talkNormalizeModeForStep(step);
  const text = normalizeTalkStep(raw, step);
  if (!text) return { ok: false, partial: {}, display: "" };

  if (step === "notes") {
    const notes = stripTalkNotesPrefix(text);
    if (!notes) return { ok: false, partial: {}, display: "" };
    const partial: Partial<IntakeParseResult> = { notes, options: [] };
    return { ok: true, partial, display: notes };
  }

  if (step === "name") {
    const name =
      kind === "customer" && opts?.fullAlias ? customerTalkName(text) : parseTalkNameStep(text);
    if (!name) return { ok: false, partial: {}, display: "" };
    const partial: Partial<IntakeParseResult> = {
      name,
      nameLabeled: true,
      options: [],
    };
    return {
      ok: true,
      partial,
      display: name,
    };
  }

  if (step === "flags") {
    const deal = prior?.dealType;
    const room = prior?.roomType;
    const existing: Partial<IntakeParseResult> = {
      loan: prior?.loan,
      insurance: prior?.insurance,
      parking: prior?.parking,
      options: [],
    };
    const flagsDeposit =
      prior?.deposit === undefined
        ? undefined
        : insuranceDepositOf(prior.deposit, prior.depositTo);
    if (flagsStepComplete(existing, deal, room, kind, flagsDeposit)) {
      return { ok: false, partial: {}, display: "" };
    }
    const merged = mergeFlagsFromText(existing, text, deal, room, kind, flagsDeposit);
    if (!merged) return { ok: false, partial: {}, display: "" };
    return {
      ok: true,
      partial: merged,
      display: formatFlagsValueLine(merged, kind, deal, room, flagsDeposit),
    };
  }

  if (isConditionKey(step)) {
    const label = CONDITION_LABELS[step];
    const answer = opts?.standaloneAnswer !== false ? conditionAnswerWithLabel(text, label) : text;
    const value = parseAllYesNoFields(answer, kind)[step];
    if (!value) return { ok: false, partial: {}, display: "" };
    return {
      ok: true,
      partial: { [step]: value },
      display: label + " " + formatTalkFlagLabel(value, kind),
    };
  }

  if (step === "maintenance") {
    const fee = parseTalkMaintenanceFee(text, opts?.standaloneAnswer !== false);
    return fee === undefined ? { ok: false, partial: {}, display: "" } : maintenanceOutcome(fee);
  }

  if (step === "elevator") {
    const existing: Partial<IntakeParseResult> = {
      elevator: prior?.elevator,
      options: [],
    };
    if (elevatorStepComplete(existing)) {
      return { ok: false, partial: {}, display: "" };
    }
    const answer = opts?.standaloneAnswer !== false ? conditionAnswerWithLabel(text, "엘리베이터") : text;
    const merged = mergeElevatorFromText(existing, answer, kind);
    if (!merged) return { ok: false, partial: {}, display: "" };
    return {
      ok: true,
      partial: merged,
      display: formatElevatorValueLine(merged, kind),
    };
  }

  if (step === "options") {
    const standalone = opts?.standaloneAnswer !== false;
    const optionAnswer = text.replace(/[\s.!?,。！？]/g, "").replace(STANDALONE_ACK, "");
    // 고객 옵션 무관: 무관·불필요·필요 없어요·상관없어요(맞장구·말끝 변형 포함)
    const optionIrrelevant = "(?:무관(?:합니다|입니다|해요|이요|해|요)?|불필요(?:합니다|해요|요)?|필요없(?:어요|습니다|음|어|다)?|상관없(?:어요|습니다|음|어|다)?)";
    const irrelevant = kind === "customer" && (
      new RegExp(`^(?:희망)?옵션${optionIrrelevant}$`).test(optionAnswer) ||
      (standalone && new RegExp(`^${optionIrrelevant}$`).test(optionAnswer))
    );
    const found = parseTalkOptionsStep(irrelevant ? "옵션 없음" : text, standalone);
    if (found.options.length === 0 && !found.none) {
      return { ok: false, partial: {}, display: "" };
    }
    const partial: Partial<IntakeParseResult> =
      found.options.length > 0
        ? { options: found.options }
        : { options: [], optionsNone: true };
    return { ok: true, partial, display: found.none ? (kind === "customer" ? "옵션 무관" : "옵션 없음") : "옵션 " + found.options.join(" · ") };
  }

  if (step === "share") {
    const shared = parseIntakeText(text, kind, today, mode).workspaceShared;
    if (!shared) return { ok: false, partial: {}, display: "" };
    const partial: Partial<IntakeParseResult> = {
      workspaceShared: shared,
      options: [],
    };
    return {
      ok: true,
      partial,
      display: stepDisplay(partial, kind, step),
    };
  }

  if (step === "roomType") {
    const room = parseTalkRoomTypeField(text);
    if (!room.roomType) return { ok: false, partial: {}, display: "" };
    const skipCounts = talkNeedsRoomBathStep(room.roomType);
    const partial: Partial<IntakeParseResult> = {
      roomType: room.roomType,
      roomCount: skipCounts
        ? room.roomType === "투룸"
          ? 2
          : undefined
        : room.roomCount,
      bathroomCount: skipCounts ? undefined : room.bathroomCount,
      ...(isLandOrBuilding(room.roomType) ? { dealType: "매매" as const } : {}),
      options: [],
    };
    return {
      ok: true,
      partial,
      display: stepDisplay(partial, kind, step),
    };
  }

  if (step === "roomBath") {
    const bath = parseTalkRoomBathField(text, {
      roomCount: prior?.roomCount,
      bathroomCount: prior?.bathroomCount,
    });
    // 투룸은 방 수 2 고정. 3룸+는 방 3 미만을 받지 않는다.
    const roomCount =
      prior?.roomType === "투룸" ? 2 : (bath.roomCount ?? prior?.roomCount);
    if (prior?.roomType === "3룸+" && roomCount != null && roomCount < 3) {
      return { ok: false, partial: {}, display: "" };
    }
    let bathroomCount = bath.bathroomCount;
    if (bathroomCount == null && (/화장실/.test(text) || /화\s*$/.test(text))) {
      bathroomCount = undefined;
    } else if (bathroomCount == null) {
      bathroomCount = prior?.bathroomCount;
    }
    if (!roomCount) return { ok: false, partial: {}, display: "" };
    const partial: Partial<IntakeParseResult> = {
      roomCount,
      bathroomCount,
      options: [],
    };
    return {
      ok: true,
      partial,
      display: stepDisplay(
        { options: [], notes: "", roomType: prior?.roomType, ...partial },
        kind,
        step
      ),
    };
  }

  if (step === "buildingKind") {
    const buildingKind = parseTalkBuildingKindField(text);
    if (!buildingKind) return { ok: false, partial: {}, display: "" };
    const partial: Partial<IntakeParseResult> = { buildingKind, options: [] };
    return { ok: true, partial, display: buildingKind };
  }

  if (step === "landCategory") {
    const landCategory = parseTalkLandCategoryField(text);
    if (!landCategory) return { ok: false, partial: {}, display: "" };
    const partial: Partial<IntakeParseResult> = { landCategory, options: [] };
    return { ok: true, partial, display: landCategory };
  }

  if (step === "landArea") {
    const landArea = parseTalkLandAreaField(text);
    if (landArea == null) return { ok: false, partial: {}, display: "" };
    const partial: Partial<IntakeParseResult> = { landArea, options: [] };
    return { ok: true, partial, display: `${landArea}평` };
  }

  if (step === "usableArea") {
    const usableArea =
      parseTalkLandAreaField(text) ??
      (opts?.bareAreaNumber ? parseBareAreaNumber(text) : undefined);
    if (usableArea == null) return { ok: false, partial: {}, display: "" };
    const partial: Partial<IntakeParseResult> = { usableArea, options: [] };
    return { ok: true, partial, display: `${usableArea}평` };
  }

  if (step === "dealType") {
    const dealType = parseTalkDealTypeField(text);
    if (!dealType) return { ok: false, partial: {}, display: "" };
    const partial: Partial<IntakeParseResult> = {
      dealType,
      options: [],
    };
    return {
      ok: true,
      partial,
      display: dealType,
    };
  }

  // 주소·금액·날짜·전화: 칸 모드로 정규화한 뒤 해당 칸 필드만 커밋
  const scoped = stepParseInput(raw, step, kind, prior);
  const parsed = parseIntakeText(scoped, kind, today, mode);

  if (step === "phone") {
    const phone = resolveTalkPhoneCandidate(scoped, "phone", parsed);
    if (!phone) {
      return { ok: false, partial: {}, display: "" };
    }
    const partial: Partial<IntakeParseResult> = { phone, options: [] };
    return {
      ok: true,
      partial,
      display: stepDisplay(partial, kind, step),
    };
  }

  if (step === "location") {
    const mergedPlaces =
      kind === "customer" ? mergeCustomerPlaces(prior, parsed) : null;
    const hasCustomerLoc =
      kind === "customer" && (mergedPlaces?.places.length ?? 0) > 0;
    const hasPropertyLoc =
      kind === "property" && (parsed.dong || parsed.jibun);
    if (!hasCustomerLoc && !hasPropertyLoc) {
      return { ok: false, partial: {}, display: "" };
    }
    const partial: Partial<IntakeParseResult> = {
      gu: mergedPlaces?.gu ?? parsed.gu ?? prior?.gu,
      dong: mergedPlaces?.dong ?? parsed.dong ?? prior?.dong,
      jibun: mergeTalkLocationJibun(parsed.jibun, prior?.jibun),
      places: mergedPlaces?.places ?? parsed.places,
      options: [],
    };
    return {
      ok: true,
      partial,
      display: stepDisplay(partial, kind, step),
    };
  }

  if (step === "restAddress") {
    let buildingName = parsed.buildingName;
    let roomNo = parsed.roomNo;
    if (!buildingName && !roomNo) {
      const rest = splitRestAddress(text);
      const name = rest.buildingName;
      const looksLikeNextField =
        /^(?:매매|전세|월세|보증금|대출|주차|원룸|투룸|쓰리룸|오피스텔|아파트|상가|건물|토지)/.test(
          (name ?? "").replace(/\s+/g, "")
        );
      const looksLikeSpokenNumber = (name ?? "")
        .trim()
        .split(/\s+/)
        .every(
          (part) =>
            /^(?:영|공|일|이|삼|사|오|육|륙|칠|팔|구|십|백|천|만|억|하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열|스물)/.test(
              part
            ) || /^\d+$/.test(part)
        );
      const looksLikeDate = /\d+\s*월|\d+\s*일/.test(name ?? "");
      if (
        name &&
        /[가-힣A-Za-z]/.test(name) &&
        !looksLikeNextField &&
        !looksLikeSpokenNumber &&
        !looksLikeDate
      ) {
        buildingName = name;
        roomNo = rest.roomNo || undefined;
      }
    }
    if (!buildingName && !roomNo) {
      return { ok: false, partial: {}, display: "" };
    }
    const partial: Partial<IntakeParseResult> = {
      buildingName: buildingName ?? prior?.buildingName,
      roomNo: roomNo ?? prior?.roomNo,
      options: [],
    };
    return {
      ok: true,
      partial,
      display: stepDisplay(
        { options: [], notes: "", ...prior, ...partial },
        kind,
        step
      ),
    };
  }

  if (step === "money") {
    let deposit = parsed.deposit ?? prior?.deposit;
    let monthlyRent = parsed.monthlyRent ?? prior?.monthlyRent;
    let depositTo = parsed.depositTo ?? prior?.depositTo;
    let monthlyRentTo = parsed.monthlyRentTo ?? prior?.monthlyRentTo;
    // 고객 분할 발화: "2억부터" 다음 "3억까지"는 기존 하한을 유지하고 상한으로 합친다.
    if (kind === "customer" && /까지/.test(text)) {
      if (
        parsed.deposit &&
        !parsed.depositTo &&
        prior?.deposit &&
        !prior.depositTo &&
        parsed.deposit > prior.deposit
      ) {
        depositTo = parsed.deposit;
        deposit = prior.deposit;
      }
      if (
        parsed.monthlyRent &&
        !parsed.monthlyRentTo &&
        prior?.monthlyRent &&
        !prior.monthlyRentTo &&
        parsed.monthlyRent > prior.monthlyRent
      ) {
        monthlyRentTo = parsed.monthlyRent;
        monthlyRent = prior.monthlyRent;
      }
    }
    // 양수 보증금이 있으면 무보증 표시는 버린다. 월세액만 말하면 보증금은 미확정으로 둔다.
    const depositNone =
      !deposit && (parsed.depositNone === true || prior?.depositNone === true);
    if (!deposit && !monthlyRent && !depositNone) {
      return { ok: false, partial: {}, display: "" };
    }
    const dealType =
      parsed.dealType ?? prior?.dealType ?? (depositNone ? "월세" : undefined);
    const partial: Partial<IntakeParseResult> = {
      ...(depositNone ? { depositNone: true } : {}),
      deposit: depositNone ? 0 : deposit,
      depositTo,
      monthlyRent,
      monthlyRentTo,
      maintenanceFee: parsed.maintenanceFee ?? prior?.maintenanceFee,
      dealType,
      options: [],
    };
    return {
      ok: true,
      partial,
      display: stepDisplay(
        { ...prior, ...partial, dealType },
        kind,
        step
      ),
    };
  }

  if (step === "dates") {
    if (!parsed.moveInFrom && !parsed.moveInImmediate && !parsed.moveInNegotiable) {
      return { ok: false, partial: {}, display: "" };
    }
    const merged = mergeTalkDates(prior, parsed);
    const partial: Partial<IntakeParseResult> = {
      moveInFrom: merged.moveInFrom,
      moveInTo: merged.moveInTo,
      moveInImmediate: merged.moveInImmediate,
      moveInNegotiable: merged.moveInNegotiable,
      options: [],
    };
    return {
      ok: true,
      partial,
      display: stepDisplay(partial, kind, step),
    };
  }

  if (step === "tenantPhone") {
    if (prior?.tenantPhone) {
      return { ok: false, partial: {}, display: "" };
    }
    if (
      opts?.requireContactRole &&
      opts.rolelessFor !== "tenantPhone" &&
      (!parsed.tenantPhone ||
        !/세입자|임차인|(?<![가-힣])세(?![가-힣])/.test(scoped))
    ) {
      return { ok: false, partial: {}, display: "" };
    }
    const tenant = resolveTalkPhoneCandidate(scoped, "tenantPhone", parsed);
    if (!tenant) {
      return { ok: false, partial: {}, display: "" };
    }
    const partial: Partial<IntakeParseResult> = {
      tenantPhone: tenant,
      options: [],
    };
    return {
      ok: true,
      partial,
      display: stepDisplay(partial, kind, step),
    };
  }

  if (step === "landlordPhone") {
    if (prior?.landlordPhone) {
      return { ok: false, partial: {}, display: "" };
    }
    let landlord = parsed.landlordPhone;
    if (
      opts?.requireContactRole &&
      opts.rolelessFor !== "landlordPhone" &&
      (!landlord ||
        !/매도인|임대인|(?<![가-힣])임(?![가-힣])|주인/.test(scoped))
    ) {
      return { ok: false, partial: {}, display: "" };
    }
    if (!landlord) {
      const hasTenantLabel =
        /세입자|(?<![현전])임차인|(?<![가-힣])세(?![가-힣])/.test(text);
      const hasLandlordLabel =
        /매도인|임대인|(?<![가-힣])임(?![가-힣])|주인/.test(text);
      if (hasTenantLabel && !hasLandlordLabel) {
        return { ok: false, partial: {}, display: "" };
      }
      landlord = parsed.phone ?? parsed.tenantPhone;
    }
    landlord = resolveTalkPhoneCandidate(scoped, "landlordPhone", {
      ...parsed,
      landlordPhone: landlord,
    });
    if (!landlord || !isTalkPhoneComplete(landlord)) {
      return { ok: false, partial: {}, display: "" };
    }
    if (prior?.tenantPhone && landlord === prior.tenantPhone) {
      return { ok: false, partial: {}, display: "" };
    }
    const partial: Partial<IntakeParseResult> = {
      landlordPhone: landlord,
      options: [],
    };
    return {
      ok: true,
      partial,
      display: stepDisplay(partial, kind, step),
    };
  }

  return { ok: false, partial: {}, display: "" };
}

function mergePartial(
  target: IntakeParseResult,
  partial: Partial<IntakeParseResult>
) {
  if (partial.name) {
    target.name = partial.name;
    if (partial.nameLabeled) target.nameLabeled = true;
  }
  if (partial.phone) target.phone = partial.phone;
  if (partial.tenantPhone) target.tenantPhone = partial.tenantPhone;
  if (partial.landlordPhone) target.landlordPhone = partial.landlordPhone;
  if (partial.roomType) {
    target.roomType = partial.roomType;
    if (partial.roomCount != null) target.roomCount = partial.roomCount;
    if (partial.bathroomCount != null) target.bathroomCount = partial.bathroomCount;
  }
  if (!partial.roomType) {
    if (partial.roomCount != null) target.roomCount = partial.roomCount;
    if (partial.bathroomCount != null) {
      target.bathroomCount = partial.bathroomCount;
    }
  }
  if (partial.dealType) target.dealType = partial.dealType;
  if (partial.buildingKind) target.buildingKind = partial.buildingKind;
  if (partial.landCategory) target.landCategory = partial.landCategory;
  if (partial.landArea != null) target.landArea = partial.landArea;
  if (partial.usableArea != null) target.usableArea = partial.usableArea;
  if (partial.deposit) {
    target.deposit = partial.deposit;
    // 양수 보증금이 들어오면 이전의 `보증금 없음`은 취소된다.
    delete target.depositNone;
  } else if (partial.depositNone) {
    target.deposit = 0;
    target.depositNone = true;
  }
  if (partial.depositTo) target.depositTo = partial.depositTo;
  if (partial.monthlyRent) target.monthlyRent = partial.monthlyRent;
  if (partial.monthlyRentTo) target.monthlyRentTo = partial.monthlyRentTo;
  if (
    partial.maintenanceFee != null &&
    needsMaintenanceFee(target.dealType, target.roomType)
  ) {
    target.maintenanceFee = partial.maintenanceFee;
  }
  if (partial.places?.length) {
    const merged = mergeCustomerPlaces(
      { places: target.places, gu: target.gu, dong: target.dong },
      { places: partial.places, gu: partial.gu, dong: partial.dong }
    );
    target.places = merged.places;
    if (merged.gu) target.gu = merged.gu;
    if (merged.dong) target.dong = merged.dong;
  } else if (partial.gu) {
    target.gu = partial.gu;
  } else if (partial.dong) {
    target.dong = partial.dong;
  }
  if (partial.jibun) target.jibun = partial.jibun;
  if (partial.buildingName) target.buildingName = partial.buildingName;
  if (partial.roomNo) target.roomNo = partial.roomNo;
  if (partial.moveInFrom) {
    target.moveInFrom = partial.moveInFrom;
    target.moveInTo = partial.moveInTo ?? partial.moveInFrom;
  }
  if (partial.moveInImmediate) target.moveInImmediate = true;
  if (partial.moveInNegotiable) target.moveInNegotiable = true;
  if (partial.loan) target.loan = partial.loan;
  if (partial.insurance) target.insurance = partial.insurance;
  if (partial.parking) target.parking = partial.parking;
  if (partial.elevator) target.elevator = partial.elevator;
  if (partial.workspaceShared) target.workspaceShared = partial.workspaceShared;
  if (partial.notes) target.notes = partial.notes;
  if (partial.options?.length) {
    target.options = [...new Set([...target.options, ...partial.options])];
    delete target.optionsNone; // 옵션을 고르면 명시적 없음은 취소
  } else if (partial.optionsNone === true) {
    target.optionsNone = true;
    target.options = [];
  }
}

export function buildIntakeFromSteps(
  steps: Partial<Record<IntakeStepKey, Partial<IntakeParseResult>>>,
  kind: IntakeKind,
  opts?: { keepTenantPhoneOnSale?: boolean; splitConditions?: boolean }
): IntakeParseResult {
  const result: IntakeParseResult = { options: [], notes: "" };
  for (const line of guideForTalkState(
    kind,
    steps,
    { keepSaleTenant: opts?.keepTenantPhoneOnSale, splitConditions: opts?.splitConditions }
  )) {
    const fallback = isConditionKey(line.key) && steps.flags?.[line.key];
    const partial = steps[line.key] ?? (fallback ? { [line.key]: fallback } : undefined);
    if (!partial) continue;
    mergePartial(result, partial);
  }
  // 신규 매물 대화: 거래종류보다 먼저 받은 임차인 번호는 매매로 바뀌어 칸이 생략돼도 확인 화면에 넘긴다.
  if (
    opts?.keepTenantPhoneOnSale &&
    kind === "property" &&
    !result.tenantPhone &&
    steps.tenantPhone?.tenantPhone
  ) {
    result.tenantPhone = steps.tenantPhone.tenantPhone;
  }
  // 고객 토지·건물은 매매만 가능하다. 유형을 바꾸기 전에 말한 월세·전세 값은 직접 입력과 같이 정리한다.
  if (kind === "customer" && (result.roomType === "토지" || result.roomType === "건물")) {
    // 거래종류 칸이 생략되는 유형이므로 기록이 없어도 매매로 명시한다.
    result.dealType = "매매";
    // 임대(월세·전세)로 말한 뒤 토지·건물로 바뀌었다면 그때의 금액은 매매가로 이어받지 않는다.
    const spokenDeal = steps.dealType?.dealType;
    if (spokenDeal === "월세" || spokenDeal === "전세") {
      delete result.deposit;
      delete result.depositTo;
    }
    delete result.monthlyRent;
    delete result.monthlyRentTo;
    delete result.depositNone;
  }
  return result;
}

export function priorStepsMerged(
  steps: Partial<Record<IntakeStepKey, Partial<IntakeParseResult>>>,
  kind: IntakeKind,
  beforeIndex: number,
  guideOpts?: TalkGuideOptions
): Partial<IntakeParseResult> {
  const lines = guideForTalkState(kind, steps, guideOpts);
  const merged: Partial<IntakeParseResult> = { options: [] };
  for (let i = 0; i < beforeIndex; i += 1) {
    const key = lines[i]?.key;
    if (!key || !steps[key]) continue;
    mergePartial(merged as IntakeParseResult, steps[key]!);
  }
  return merged;
}

export function stepPartialsFromRecords(
  steps: Partial<
    Record<
      IntakeStepKey,
      { partial?: Partial<IntakeParseResult>; display?: string }
    >
  >
): Partial<Record<IntakeStepKey, Partial<IntakeParseResult>>> {
  return Object.fromEntries(
    Object.entries(steps)
      .filter(([, row]) => row?.partial)
      .map(([key, row]) => [key, row!.partial!])
  ) as Partial<Record<IntakeStepKey, Partial<IntakeParseResult>>>;
}
