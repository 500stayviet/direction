import type { CustomerFormDraft } from "@/lib/customerFormDraft";
import { createCustomerFormDraft } from "@/lib/customerFormDraft";
import { needsRoomBathCounts } from "@/lib/constants";
import type { IntakeParseResult } from "@/lib/intakeParse";
import { applyIntakeToCustomer } from "@/lib/intakeParse";
import {
  buildIntakeFromSteps,
  resolveTalkDealType,
  talkGuideSteps,
  type IntakeStepKey,
} from "@/lib/intakeSteps";
import { stepOfField, type ConditionId } from "@/lib/registrationFlow";
import { effectiveCustomerDealType } from "@/lib/customerFromDraft";
import { insuranceDepositOf } from "@/lib/format";
import {
  customerConditions,
  customerMissingFields,
  customerSteps,
  visibleCustomerConditions,
  stepFieldsOf,
  type RegistrationStepSpec,
} from "@/lib/registrationReview";

/**
 * 신규 고객 대화 입력 카드 — 직접 입력 슬라이드(`customerSteps`)와 같은 id·순서·생략 규칙을 쓴다.
 * 카드 안에서 받는 음성 키(`voiceKeys`)는 기존 파서 키(`talkGuideSteps`)를 그대로 쓴다.
 */
export type CustomerTalkCardId =
  | "contact"
  | "deal"
  | "type"
  | "money"
  | "location"
  | "moveIn"
  | "conditions"
  | "memo";

export type TalkStepPartials = Partial<
  Record<IntakeStepKey, Partial<IntakeParseResult> | undefined>
>;

export interface CustomerTalkCard {
  id: CustomerTalkCardId;
  title: string;
  /** 이 카드가 책임지는 필수 검증 키(직접 입력 슬라이드와 같다) */
  fields: readonly string[];
  /** 이 카드에서 받는 음성 키(유형·거래에 따라 적용되는 것만, 질문 순서대로) */
  voiceKeys: IntakeStepKey[];
}

/** 음성 키 → 직접 입력 슬라이드 id */
const VOICE_KEY_CARD: Partial<Record<IntakeStepKey, CustomerTalkCardId>> = {
  name: "contact",
  phone: "contact",
  roomType: "type",
  roomBath: "type",
  buildingKind: "type",
  landCategory: "type",
  usableArea: "type",
  dealType: "deal",
  money: "money",
  location: "location",
  dates: "moveIn",
  flags: "conditions",
  elevator: "conditions",
  notes: "memo",
};

export function customerTalkCardOfVoiceKey(
  key: IntakeStepKey
): CustomerTalkCardId | null {
  return VOICE_KEY_CARD[key] ?? null;
}

/**
 * 확정된 음성 기록으로 만든 판정용 고객 초안.
 * 유형을 적용하면서 자동으로 채워지는 방·화장실 기본값은 아직 묻지 않은 값을 대신하지 않도록,
 * 방·화장실 기록이 없으면 0(미입력)으로 되돌린다.
 */
export function customerTalkDraft(steps: TalkStepPartials): CustomerFormDraft {
  const intake = buildIntakeFromSteps(steps, "customer");
  const draft = applyIntakeToCustomer(createCustomerFormDraft(), intake);
  if (needsRoomBathCounts(draft.roomType)) {
    if (intake.roomCount === undefined) draft.roomCount = 0;
    if (intake.bathroomCount === undefined) draft.bathroomCount = 0;
  }
  return draft;
}

/** 지금 유형·거래에서 거치는 카드 목록(직접 입력 슬라이드와 같은 순서·생략). */
export function customerTalkCards(steps: TalkStepPartials): CustomerTalkCard[] {
  const draft = customerTalkDraft(steps);
  const roomType = steps.roomType?.roomType;
  const deal =
    roomType === "토지" || roomType === "건물"
      ? "매매"
      : resolveTalkDealType(steps.dealType, steps.money);
  const guide = talkGuideSteps("customer", roomType, deal);
  const specs: RegistrationStepSpec[] = customerSteps(draft);
  const cards: CustomerTalkCard[] = [];
  for (const spec of specs) {
    const id = spec.id as CustomerTalkCardId;
    const voiceKeys = guide
      .map((l) => l.key)
      .filter((k) => VOICE_KEY_CARD[k] === id);
    // 음성으로 받을 질문이 없는 카드는 거치지 않는다(예: 토지의 조건)
    if (voiceKeys.length === 0) continue;
    cards.push({ id, title: spec.title, fields: spec.fields, voiceKeys });
  }
  return cards;
}

export interface CustomerTalkOverview {
  cards: CustomerTalkCard[];
  draft: CustomerFormDraft;
  /** 직접 입력과 같은 필수 누락 키 전체 */
  missing: string[];
  /** 카드 id → 그 카드가 막고 있는 누락 키 */
  missingByCard: Record<string, string[]>;
  /** 조건 카드에 적용되는 질문(직접 입력의 `customerConditions`) */
  conditions: ConditionId[];
  /** 아직 답하지 않아 지금 보여줄 조건 질문(직접 입력의 `visibleCustomerConditions`) */
  visibleConditions: ConditionId[];
}

export function customerTalkOverview(steps: TalkStepPartials): CustomerTalkOverview {
  const draft = customerTalkDraft(steps);
  const cards = customerTalkCards(steps);
  const stepFields = stepFieldsOf(
    cards.map((c) => ({ id: c.id, title: c.title, fields: c.fields }))
  );
  const missing = customerMissingFields(draft);
  const missingByCard: Record<string, string[]> = {};
  for (const card of cards) missingByCard[card.id] = [];
  for (const key of missing) {
    const id = stepOfField(key, stepFields);
    if (id) missingByCard[id].push(key);
  }
  const conditions = customerConditions(
    draft.roomType,
    effectiveCustomerDealType(draft),
    insuranceDepositOf(draft.deposit, draft.depositTo)
  ).map((c) => c.id);
  return {
    cards,
    draft,
    missing,
    missingByCard,
    conditions,
    visibleConditions: visibleCustomerConditions(draft),
  };
}

/** 카드의 필수 누락 키. 비어 있으면 이 카드는 다음으로 넘어갈 수 있다. */
export function customerTalkCardMissing(
  steps: TalkStepPartials,
  cardId: CustomerTalkCardId
): string[] {
  return customerTalkOverview(steps).missingByCard[cardId] ?? [];
}

/**
 * 유형·거래가 바뀌어 질문 목록(가이드)이 달라졌을 때 머물 위치.
 * 직전에 보던 질문이 남아 있으면 그 질문, 없어졌으면 같은 카드의 첫 질문, 둘 다 없으면 null(호출부 기본 처리).
 */
export function resolveTalkIndexAfterGuideChange(
  guideKeys: readonly IntakeStepKey[],
  prevKey: IntakeStepKey | undefined
): number | null {
  if (!prevKey) return null;
  const same = guideKeys.indexOf(prevKey);
  if (same >= 0) return same;
  const cardId = customerTalkCardOfVoiceKey(prevKey);
  if (!cardId) return null;
  const inCard = guideKeys.findIndex((k) => customerTalkCardOfVoiceKey(k) === cardId);
  return inCard >= 0 ? inCard : null;
}

/** 9-c: 카드 이동 정책 결과 */
export type CustomerTalkMoveDecision =
  | { action: "stay" }
  | { action: "move" }
  | { action: "hold"; then: "move" | "confirm"; ms: number }
  | { action: "confirm" };

/** 마지막 발화 뒤 이어질 수 있어 잠시 기다리는 카드 */
const HOLD_CARDS: ReadonlySet<CustomerTalkCardId> = new Set([
  "money",
  "location",
  "moveIn",
  "memo",
]);

/**
 * 현재 카드에서 새 최종 인식이 들어온 뒤 어떻게 이동할지 정한다.
 * - 새 최종 인식이 없으면 이동하지 않는다(단순 진입·이전으로 돌아온 값 포함).
 * - 필수 누락이 있으면 대기가 끝나도 이동하지 않는다.
 * - 금액·희망지역·입주희망일·메모 카드는 holdMs 동안 기다린 뒤 이동한다.
 * - 마지막 카드(메모)는 이동 대신 확인 화면 전환(자동 저장 아님)이다.
 */
export function customerTalkMoveDecision(input: {
  steps: TalkStepPartials;
  cardId: CustomerTalkCardId;
  hasNewFinal: boolean;
  isLast: boolean;
  holdMs: number;
}): CustomerTalkMoveDecision {
  const { steps, cardId, hasNewFinal, isLast, holdMs } = input;
  if (!hasNewFinal) return { action: "stay" };
  if (customerTalkCardMissing(steps, cardId).length > 0) return { action: "stay" };
  const then = isLast ? "confirm" : "move";
  if (HOLD_CARDS.has(cardId)) return { action: "hold", then, ms: holdMs };
  return isLast ? { action: "confirm" } : { action: "move" };
}

/** 현재 카드까지(앞 카드 포함) 필수 누락이 있는 첫 카드. 없으면 null. */
export function customerTalkFirstBlockedCard(
  steps: TalkStepPartials,
  uptoCardId: CustomerTalkCardId
): CustomerTalkCard | null {
  const cards = customerTalkCards(steps);
  const end = cards.findIndex((c) => c.id === uptoCardId);
  const limit = end < 0 ? cards.length : end + 1;
  for (const card of cards.slice(0, limit)) {
    if (customerTalkCardMissing(steps, card.id).length > 0) return card;
  }
  return null;
}
