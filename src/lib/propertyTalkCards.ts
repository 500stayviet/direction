import { createEmptyProperty, needsRoomBathCounts } from "@/lib/constants";
import type { IntakeParseResult } from "@/lib/intakeParse";
import {
  buildIntakeFromSteps,
  moneyStepExample,
  resolveTalkDealType,
  talkGuideSteps,
  type IntakeStepKey,
  type TalkGuideOptions,
} from "@/lib/intakeSteps";
import { applyPropertyRegistrationIntake } from "@/lib/registrationIntake";
import { stepOfField } from "@/lib/registrationFlow";
import {
  propertyMissingFields,
  propertySteps,
  stepFieldsOf,
  UNIT_ADDRESS_FIELD,
  type RegistrationStepSpec,
} from "@/lib/registrationReview";
import type { Property } from "@/lib/types";

/**
 * 신규 매물 대화 입력 카드 — 직접 입력 슬라이드(`propertySteps`)와 같은 id·순서·생략 규칙을 쓴다.
 * 카드 안에서 받는 음성 키(`voiceKeys`)는 기존 파서 키(`talkGuideSteps`)를 그대로 쓴다.
 * 파서·저장 필드는 새로 만들지 않는다.
 */
/** 신규 매물 대화 카드 전용 가이드 옵션 — 매매에서도 임차인 역할 질문을 둔다 */
export const TALK_CARD_GUIDE_OPTS: TalkGuideOptions = { keepSaleTenant: true, splitConditions: true };

export type PropertyTalkCardId =
  | "contact"
  | "deal"
  | "type"
  | "money"
  | "address"
  | "moveIn"
  | "conditions"
  | "memo";

export type PropertyTalkStepPartials = Partial<
  Record<IntakeStepKey, Partial<IntakeParseResult> | undefined>
>;

export interface PropertyTalkCard {
  id: PropertyTalkCardId;
  title: string;
  fields: readonly string[];
  voiceKeys: IntakeStepKey[];
}

const VOICE_KEY_CARD: Partial<Record<IntakeStepKey, PropertyTalkCardId>> = {
  tenantPhone: "contact",
  landlordPhone: "contact",
  dealType: "deal",
  roomType: "type",
  roomBath: "type",
  buildingKind: "type",
  landCategory: "type",
  landArea: "type",
  usableArea: "type",
  money: "money",
  location: "address",
  restAddress: "address",
  dates: "moveIn",
  flags: "conditions",
  loan: "conditions",
  insurance: "conditions",
  parking: "conditions",
  elevator: "conditions",
  options: "conditions",
  notes: "memo",
};

export function propertyTalkCardOfVoiceKey(
  key: IntakeStepKey
): PropertyTalkCardId | null {
  return VOICE_KEY_CARD[key] ?? null;
}

/** 이 카드들에서 다음으로 넘어가기 전에 막지 않는 검증 키(확인 화면에서 기존대로 표시·보완) */
const NON_BLOCKING_FIELDS: readonly string[] = [
  "partnerName",
  "partnerDong",
  "partnerPhone",
  UNIT_ADDRESS_FIELD,
];

/**
 * 확정된 음성 기록으로 만든 판정용 매물 초안.
 * 유형을 적용하면서 자동으로 채워지는 방·화장실 기본값은 아직 묻지 않은 값을 대신하지 않는다.
 */
export function propertyTalkDraft(steps: PropertyTalkStepPartials): {
  property: Property;
  noDeposit: boolean;
  optionsNone: boolean;
} {
  // 신규 카드는 매매에서도 임차인(선택) 번호를 보존한다. 구형 가이드는 그대로 생략한다.
  const intake = buildIntakeFromSteps(steps, "property", { keepTenantPhoneOnSale: true, splitConditions: true });
  const property = applyPropertyRegistrationIntake(createEmptyProperty(), intake);
  if (needsRoomBathCounts(property.roomType)) {
    if (intake.roomCount === undefined && property.roomType !== "투룸") {
      property.roomCount = 0;
    }
    if (intake.bathroomCount === undefined) property.bathroomCount = 0;
  }
  return {
    property,
    noDeposit: intake.depositNone === true,
    optionsNone: intake.optionsNone === true && (property.options ?? []).length === 0,
  };
}

/** 지금 유형·거래에서 거치는 카드 목록(직접 입력 슬라이드와 같은 순서·생략). */
export function propertyTalkCards(steps: PropertyTalkStepPartials): PropertyTalkCard[] {
  const { property } = propertyTalkDraft(steps);
  const roomType = steps.roomType?.roomType;
  const deal =
    roomType === "토지" || roomType === "건물"
      ? "매매"
      : resolveTalkDealType(steps.dealType, steps.money);
  const guide = talkGuideSteps("property", roomType, deal, { ...TALK_CARD_GUIDE_OPTS, conditionDeposit: property.deposit });
  const specs: RegistrationStepSpec[] = propertySteps(property);
  const cards: PropertyTalkCard[] = [];
  for (const spec of specs) {
    const id = spec.id as PropertyTalkCardId;
    const voiceKeys = guide
      .map((l) => l.key)
      .filter((k) => VOICE_KEY_CARD[k] === id);
    // 음성으로 받을 질문이 없는 카드(건물 정보 등)는 거치지 않는다 — 직접 입력/확인 화면에서 편집한다
    if (voiceKeys.length === 0) continue;
    // 연락처 카드는 임차인 → 임대인(매도인) 순으로 묻는다
    if (id === "contact") {
      voiceKeys.sort(
        (a, b) => Number(b === "tenantPhone") - Number(a === "tenantPhone")
      );
    }
    cards.push({ id, title: spec.title, fields: spec.fields, voiceKeys });
  }
  return cards;
}

export interface PropertyTalkOverview {
  cards: PropertyTalkCard[];
  property: Property;
  missing: string[];
  missingByCard: Record<string, string[]>;
}

export function propertyTalkOverview(steps: PropertyTalkStepPartials): PropertyTalkOverview {
  const { property, noDeposit, optionsNone } = propertyTalkDraft(steps);
  const cards = propertyTalkCards(steps);
  const stepFields = stepFieldsOf(
    cards.map((c) => ({ id: c.id, title: c.title, fields: c.fields }))
  );
  // 주소 카드의 필수 검증은 `address`까지만 막고 구조 주소 누락은 확인 화면에서 기존대로 표시한다
  const all = propertyMissingFields(property, { noDeposit, optionsNone });
  const missing = all.filter((k) => !NON_BLOCKING_FIELDS.includes(k));
  const missingByCard: Record<string, string[]> = {};
  for (const card of cards) missingByCard[card.id] = [];
  for (const key of missing) {
    const id = stepOfField(key, stepFields);
    if (id) missingByCard[id].push(key);
  }
  return { cards, property, missing, missingByCard };
}

export function propertyTalkCardMissing(
  steps: PropertyTalkStepPartials,
  cardId: PropertyTalkCardId
): string[] {
  return propertyTalkOverview(steps).missingByCard[cardId] ?? [];
}

/** 현재 카드까지(앞 카드 포함) 필수 누락이 있는 첫 카드. 없으면 null. */
export function propertyTalkFirstBlockedCard(
  steps: PropertyTalkStepPartials,
  uptoCardId: PropertyTalkCardId
): PropertyTalkCard | null {
  const overview = propertyTalkOverview(steps);
  const end = overview.cards.findIndex((c) => c.id === uptoCardId);
  const limit = end < 0 ? overview.cards.length : end + 1;
  for (const card of overview.cards.slice(0, limit)) {
    if ((overview.missingByCard[card.id] ?? []).length > 0) return card;
  }
  return null;
}

/** 신규 매물 카드의 짧은 예시. 없으면 기존 가이드 예시를 쓴다. */
export function propertyTalkExample(
  key: IntakeStepKey,
  deal?: IntakeParseResult["dealType"],
  roomType?: string | null
): string | undefined {
  switch (key) {
    case "tenantPhone":
      return "010-1234-5678";
    case "landlordPhone":
      return "010-9876-5432";
    case "loan":
      return "대출 가능 또는 불가";
    case "insurance":
      return "보증보험 가능 또는 불가";
    case "parking":
      return "주차 가능 또는 불가";
    case "elevator":
      return "엘리베이터 유 또는 무";
    case "options":
      return "에어컨, 세탁기 또는 옵션 없음";
    case "dealType":
      return deal ?? "전세";
    case "roomType":
      return roomType ? undefined : "투룸 · 화장실 한 개 · 18평";
    case "money":
      return deal === "월세" || !deal ? "보증금 3000 · 월세 50" : moneyStepExample(deal);
    case "location":
      return "강동구 성내동 111-1";
    case "restAddress":
      return "101동 1203호";
    default:
      return undefined;
  }
}

/**
 * 유형·거래가 바뀌어 질문 목록이 달라졌을 때 머물 위치. 고객 카드와 같은 규칙.
 */
export function resolvePropertyTalkIndexAfterGuideChange(
  guideKeys: readonly IntakeStepKey[],
  prevKey: IntakeStepKey | undefined
): number | null {
  if (!prevKey) return null;
  const same = guideKeys.indexOf(prevKey);
  if (same >= 0) return same;
  const cardId = propertyTalkCardOfVoiceKey(prevKey);
  if (!cardId) return null;
  const inCard = guideKeys.findIndex((k) => propertyTalkCardOfVoiceKey(k) === cardId);
  return inCard >= 0 ? inCard : null;
}
