"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { CustomerTalkView, type CustomerTalkChip } from "@/components/CustomerTalkView";
import { PROPERTY_OPTIONS } from "@/lib/constants";
import { customerOptionsAnswer } from "@/lib/customerTalkAnswers";
import type { DealType } from "@/lib/types";
import type { IntakeKind, IntakeParseResult } from "@/lib/intakeParse";
import { talkRoomBathExplicitInput } from "@/lib/intakeParse";
import { applyDealTypeToMoney, isDealMoneyCleared } from "@/lib/dealTypeMoney";
import { intakeGuideHits } from "@/lib/intakeGuideHits";
import {
  talkGuideSteps,
  allGuideStepsComplete,
  buildIntakeFromSteps,
  flagsStepComplete,
  missingTalkFlagLabels,
  firstUnansweredTalkKey,
  talkInsuranceDepositOf,
  flagsGuideCopy,
  formatFlagsValueLine,
  guideStepComplete,
  talkCardRecognitionDone,
  moneyFieldsComplete,
  moneyStepExample,
  dealTypeStepExample,
  resolveTalkDealType,
  datesStepNeedsHold,
  locationStepNeedsHold,
  restAddressStepNeedsHold,
  restAddressStepReadyToAdvance,
  roomBathStepNeedsHold,
  roomBathStepReadyToAdvance,
  looksLikeTalkBathroomContinuation,
  formatTalkRoomBathLivePreview,
  parseIntakeStep,
  parseIntakeStepChain,
  splitIntakeStepCancel,
  stepPartialsFromRecords,
  talkDasiIsHyphen,
  talkStepUsesStandaloneAnswer,
  type IntakeStepKey,
} from "@/lib/intakeSteps";
import {
  absorbCommitted,
  absorbPhoneSpeech,
  composeTalkText,
  isCompleteInterimMobilePhone,
  readSpeechResultsSince,
} from "@/lib/speechTranscript";
import { useScreenWakeLock } from "@/hooks/useScreenWakeLock";
import { customerAsksParking } from "@/lib/customerParking";
import {
  customerTalkCardOfVoiceKey,
  customerTalkCardMissing,
  customerTalkCards,
  resolveTalkIndexAfterGuideChange,
  type CustomerTalkCard,
  type CustomerTalkCardId,
} from "@/lib/customerTalkCards";
import {
  propertyTalkCardOfVoiceKey,
  propertyTalkCardMissing,
  propertyTalkCards,
  propertyTalkExample,
  resolvePropertyTalkIndexAfterGuideChange,
  TALK_CARD_GUIDE_OPTS,
  type PropertyTalkCard,
  type PropertyTalkCardId,
} from "@/lib/propertyTalkCards";
import {
  applyNotesUtterance,
  TALK_IDLE_MS,
  TALK_FIELD_HOLD_MS,
  TALK_LISTEN_RESTART_MS,
  TALK_ROOM_BATH_HOLD_MS,
  talkLocationHoldMs,
  talkRestAddressHoldMs,
  TALK_ENDED_TITLE,
  TALK_ENDED_MESSAGE,
  TALK_SILENCE_STOP_MESSAGE,
  TALK_SILENCE_STOP_MS,
  TALK_STOP_HINT,
  TALK_RECOGNITION_FAIL,
  TALK_MIC_FAIL,
  isTalkMicError,
  talkPrimaryKind,
  talkPrimaryLabel,
  type TalkPrimaryKind,
  talkStepUsesFieldHold,
  looksLikeTalkJibunUtterance,
  looksLikeTalkRestAddressContinuation,
  TALK_LOCATION_JIBUN_LISTENING,
} from "@/lib/talkSession";

type StepRecord = {
  partial: Partial<IntakeParseResult>;
  display: string;
  skipped?: boolean;
  complete?: boolean;
};

type SpeechRec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((ev: {
        resultIndex?: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  onend: (() => void) | null;
  onerror: ((ev?: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
};

/** 신규 등록 대화 카드(고객·매물 공통 형태). 종류별 카드 규칙은 각 `*TalkCards`가 맡는다. */
type TalkCardView = CustomerTalkCard | PropertyTalkCard;
type TalkPartials = Parameters<typeof customerTalkCards>[0];

/** 신규 등록(카드) 전용 가이드: 매매에서도 임차인(선택) 연락처 질문을 둔다. 구형 가이드는 그대로 둔다. */
function newTalkGuide(
  kind: IntakeKind,
  cards: boolean,
  roomType?: string | null,
  dealType?: IntakeParseResult["dealType"],
  conditionDeposit?: number
) {
  return talkGuideSteps(kind, roomType, dealType, cards ? { ...TALK_CARD_GUIDE_OPTS, conditionDeposit } : undefined);
}

/** 신규 대화에서 자체 침묵 타이머 없이, 브라우저가 곧바로 반복 종료하는 세션만 막는 한도 */
const TALK_FAST_END_MS = 1_000;
const TALK_FAST_END_LIMIT = 3;

function talkCardOfKey(kind: IntakeKind, key: IntakeStepKey): string | null {
  return kind === "property"
    ? propertyTalkCardOfVoiceKey(key)
    : customerTalkCardOfVoiceKey(key);
}

function talkCardsOf(kind: IntakeKind, partials: TalkPartials): TalkCardView[] {
  return kind === "property"
    ? propertyTalkCards(partials)
    : customerTalkCards(partials);
}

function startingTalkQuestion(kind: IntakeKind, cardMode: boolean) {
  const guide = newTalkGuide(kind, cardMode);
  const card = cardMode ? talkCardsOf(kind, {})[0] : undefined;
  const firstKey = card?.voiceKeys[0];
  const index = firstKey ? Math.max(0, guide.findIndex((line) => line.key === firstKey)) : 0;
  return { card, index, key: guide[index]?.key };
}

function talkCardMissingOf(
  kind: IntakeKind,
  partials: TalkPartials,
  cardId: string
): string[] {
  return kind === "property"
    ? propertyTalkCardMissing(partials, cardId as PropertyTalkCardId)
    : customerTalkCardMissing(partials, cardId as CustomerTalkCardId);
}

type PropertyPhoneKey = "tenantPhone" | "landlordPhone";

function isPropertyPhoneKey(key: IntakeStepKey | undefined): key is PropertyPhoneKey {
  return key === "tenantPhone" || key === "landlordPhone";
}

/** 역할 이름만 말한 경우(‘매도인’, ‘임차인이요’)의 연락처 칸. 번호가 섞였거나 다른 말이면 null */
function contactRoleOnlyKey(text: string): PropertyPhoneKey | null {
  const t = text.replace(/[\s.,!?]/g, "");
  const m =
    /^(?:(매도인|임대인|집주인|주인)|(임차인|세입자))(?:은|는|이|가|의|요|이요|이에요|예요|입니다|번호|연락처)*$/.exec(t);
  if (!m) return null;
  return m[1] ? "landlordPhone" : "tenantPhone";
}

function getSpeechRecognition(): SpeechRec | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec })
      .webkitSpeechRecognition ||
    (window as unknown as { SpeechRecognition?: new () => SpeechRec })
      .SpeechRecognition;
  return Ctor ? new Ctor() : null;
}

function activeRowClass(active: boolean, filled: boolean): string {
  const box = "rounded-lg border px-2 py-1 min-h-8";
  if (filled) return `${box} border-green-400 bg-green-50`;
  if (active) return `${box} border-blue-400 bg-blue-50/80`;
  return `${box} border-gray-200 bg-white`;
}

function navStepButtonClass(disabled = false, highlighted = false): string {
  return [
    "inline-flex h-11 box-border items-center justify-center gap-0.5 rounded-xl border px-1.5",
    "text-[12px] font-semibold leading-none active:scale-95 transition-transform",
    highlighted && !disabled ? "border-[#2563eb] bg-[#2563eb] text-white" : "border-gray-200 bg-white text-gray-700",
    disabled ? "opacity-30 active:scale-100" : "",
  ].join(" ");
}

/** 12-a 신규 고객 카드 조작부: 높이 52px 이상, 터치 폭 44px 이상 */
function cardNavButtonClass(disabled = false, highlighted = false): string {
  return [
    "inline-flex min-h-[52px] min-w-11 box-border items-center justify-center gap-0.5 rounded-2xl border px-2",
    "text-[15px] font-semibold leading-none active:scale-95 transition-transform",
    highlighted && !disabled ? "border-[#2563eb] bg-[#2563eb] text-white" : "border-gray-200 bg-white text-gray-800",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1",
    disabled ? "opacity-30 active:scale-100" : "",
  ].join(" ");
}

const MIC_LEVEL_WEIGHTS = [0.35, 0.65, 1, 0.65, 0.35];

function ListeningMicMeter({ live }: { live: string }) {
  const barsRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;
    let tick = 0;
    const talking = live.trim().length > 0;
    const paint = () => {
      tick += talking ? 0.22 : 0.08;
      const pulse = talking
        ? 0.4 + 0.6 * Math.abs(Math.sin(tick))
        : 0.08 + 0.1 * Math.abs(Math.sin(tick));
      const nodes = barsRef.current?.children;
      if (nodes) {
        for (let i = 0; i < nodes.length; i += 1) {
          const el = nodes[i] as HTMLElement;
          const weight = MIC_LEVEL_WEIGHTS[i] ?? 1;
          el.style.height = `${3 + Math.round(pulse * 13 * weight)}px`;
        }
      }
      raf = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(raf);
  }, [live]);

  return (
    <span className="inline-flex items-end gap-1" aria-hidden>
      <svg viewBox="0 0 16 16" className="h-4 w-4 text-red-500" fill="currentColor">
        <path d="M8 1.5a2.25 2.25 0 0 0-2.25 2.25v4a2.25 2.25 0 1 0 4.5 0v-4A2.25 2.25 0 0 0 8 1.5Z" />
        <path d="M4.25 7.25a.75.75 0 0 0-1.5 0 5.25 5.25 0 0 0 4.5 5.196V14h-1.5a.75.75 0 0 0 0 1.5h4.5a.75.75 0 0 0 0-1.5h-1.5v-1.554A5.25 5.25 0 0 0 13.25 7.25a.75.75 0 0 0-1.5 0 3.75 3.75 0 1 1-7.5 0Z" />
      </svg>
      <span
        ref={barsRef}
        className="inline-flex h-4 w-4 items-end justify-center gap-px"
      >
        {MIC_LEVEL_WEIGHTS.map((_, i) => (
          <span
            key={i}
            className="w-[2px] rounded-full bg-red-400"
            style={{ height: 3 }}
          />
        ))}
      </span>
    </span>
  );
}

/** 고객 대화 화면의 가운데 답. 조건은 말한 그대로가 아니라 `대출 필요`처럼 정리된 말로만 보여 준다. */
function customerTalkValue(q: {
  key: IntakeStepKey;
  live: string;
  saved: string;
  notes: string;
  roomBath: string;
  optionsPicked: boolean;
}): string {
  if (q.key === "options") {
    if (!q.live) return q.optionsPicked ? "옵션 필요" : q.saved;
    if (customerOptionsAnswer(q.live)) return "옵션 필요";
    const parsed = parseIntakeStep(q.live, q.key, "customer");
    return parsed.ok ? parsed.display : q.optionsPicked ? "옵션 필요" : q.saved;
  }
  if (customerTalkCardOfVoiceKey(q.key) === "conditions") {
    const parsed = q.live ? parseIntakeStep(q.live, q.key, "customer") : null;
    return parsed?.ok ? parsed.display : q.saved;
  }
  if (q.key === "notes") return q.notes || q.saved;
  if (q.key === "dates") return (q.saved || q.live).replace(" ~ ", " ~\n");
  return (q.key === "roomBath" && q.roomBath) || q.live || q.saved;
}

/** 지금 질문을 뺀 나머지 답과, 지나왔지만 비어 있는 질문 */
function customerTalkChips(
  cards: TalkCardView[],
  guide: readonly { key: IntakeStepKey; name: string }[],
  steps: Partial<Record<IntakeStepKey, StepRecord>>,
  activeCardIndex: number,
  currentKey: IntakeStepKey,
  openedCards: readonly string[]
): CustomerTalkChip[] {
  const partials = stepPartialsFromRecords(steps);
  const chips: CustomerTalkChip[] = [];
  cards.forEach((card, cardIndex) => {
    const active = cardIndex === activeCardIndex;
    // 이미 지나온 질문만 `입력 필요`·`건너뜀`으로 알린다
    const passed = active
      ? card.voiceKeys.slice(0, card.voiceKeys.indexOf(currentKey))
      : cardIndex < activeCardIndex || openedCards.includes(card.id) ? card.voiceKeys : [];
    const missingKey = talkCardMissingOf("customer", partials, card.id).length > 0
      ? firstUnansweredTalkKey("customer", passed, steps, true)
      : undefined;
    const answered = card.voiceKeys.some((k) => steps[k]?.display || steps[k]?.complete);
    const skippedKey = active || missingKey || answered ? undefined : passed[0];
    for (const key of card.voiceKeys) {
      const line = guide.find((l) => l.key === key);
      if (key === currentKey || !line) continue;
      // 같은 해가 두 번 나오는 기간은 뒤의 해를 줄인다
      const display = (steps[key]?.display ?? "").replace(/(\d{4}년)( .+ ~ )\1 /, "$1$2");
      const state = key === missingKey ? "입력 필요" : key === skippedKey ? "건너뜀" : undefined;
      if (!display && !state) continue;
      chips.push({ key, label: display || line.name, state: state && { cardId: card.id, text: state } });
    }
  });
  return chips;
}

export function IntakeTalkModal({
  open,
  kind,
  onClose,
  onApply,
  waitForNext = false,
}: {
  open: boolean;
  kind: IntakeKind;
  onClose: () => void;
  onApply: (parsed: IntakeParseResult) => void;
  /**
   * 신규 등록: 질문을 한 화면에 누적해 펼치고, 정상 최종 인식으로 완성된 질문 뒤에 다음 질문을 열며 계속 듣는다.
   * 수동 이전·다음·행 선택은 듣기를 즉시 멈추고 `다시 말하기`만 대상 값을 비운다.
   */
  waitForNext?: boolean;
}) {
  const [activeIndex, setActiveIndex] = useState(() => startingTalkQuestion(kind, waitForNext).index);
  const [steps, setSteps] = useState<Partial<Record<IntakeStepKey, StepRecord>>>(
    {}
  );
  const [stepLive, setStepLive] = useState("");
  const [listening, setListening] = useState(false);
  const [openRangePending, setOpenRangePending] = useState(false);
  const openRangePendingRef = useRef(false);
  const [talkStarted, setTalkStarted] = useState(false);
  const [showTalkEnded, setShowTalkEnded] = useState(false);
  const [showSilenceStop, setShowSilenceStop] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [retakeKey, setRetakeKey] = useState<IntakeStepKey>();
  const [error, setError] = useState("");
  const [speechSupported, setSpeechSupported] = useState(true);

  const recRef = useRef<SpeechRec | null>(null);
  const stepSpeechRef = useRef("");
  const notesDraftRef = useRef("");
  const processedResultIndexRef = useRef(0);
  const listeningRef = useRef(false);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fieldHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingListenRef = useRef(false);
  const listenRetryRef = useRef(0);
  const listenRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const startFreshRef = useRef<() => void>(() => {});
  const activeIndexRef = useRef(0);
  const stepsRef = useRef(steps);
  const processUtteranceRef = useRef<(raw: string) => boolean>(() => false);
  const processLivePartialStepRef = useRef<(composed: string) => void>(() => {});
  const scheduleFieldHoldRef = useRef<() => void>(() => {});
  const finishTalkingRef = useRef<() => void>(() => {});
  const heardCommittedRef = useRef(false);
  const lastDealTypeRef = useRef<DealType | "">("");
  const stepLiveRef = useRef("");
  const lastSpeechAtRef = useRef(0);
  const silenceAutoStoppedRef = useRef(false);
  /** 신규 등록: 마이크 허용이 확인된 뒤에만 다음 카드에서 자동으로 듣기 시작한다 */
  const autoOkRef = useRef(false);
  const autoStartingRef = useRef(false);
  const haltRef = useRef<() => void>(() => {});
  const startListeningRef = useRef<() => void>(() => {});
  const commitNotesRef = useRef<() => void>(() => {});
  const [cardNotice, setCardNotice] = useState("");
  const applyingRef = useRef(false);

  useScreenWakeLock(open && listening);

  const resetStepSpeech = useCallback(() => {
    setStepLive("");
  }, []);

  const clearStepSpeechBuffer = useCallback(() => {
    stepSpeechRef.current = "";
  }, []);

  const setNotesDraftBoth = useCallback((next: string) => {
    notesDraftRef.current = next;
    setNotesDraft(next);
  }, []);

  useEffect(() => {
    stepsRef.current = steps;
  }, [steps]);

  const resolvedDealForGuide =
    steps.roomType?.partial?.roomType === "토지" ||
    steps.roomType?.partial?.roomType === "건물"
      ? "매매"
      : resolveTalkDealType(
          steps.dealType?.partial,
          steps.money?.partial
        );
  const guide = newTalkGuide(
    kind,
    waitForNext,
    steps.roomType?.partial?.roomType,
    resolvedDealForGuide,
    talkInsuranceDepositOf(steps.money?.partial)
  );
  const guideKeys = guide.map((line) => line.key).join(",");
  /** 신규 고객 대화 입력: 직접 입력 슬라이드와 같은 카드(최대 7장) 단위로 진행한다 */
  const cardMode = waitForNext;
  const propertyCardMode = cardMode && kind === "property";
  /** 신규 고객 대화: 지금 질문 하나만 보여 주고 이전·다음도 질문 하나씩 움직인다 */
  const customerCardMode = cardMode && kind === "customer";
  /** 희망 옵션 질문에서 `옵션 필요` 다음의 고르기 화면인지 */
  const [optionPick, setOptionPick] = useState(false);
  const talkCardsRef = useRef<HTMLDivElement>(null);
  const talkBodyRef = useRef<HTMLDivElement>(null);
  const [openedPropertyRows, setOpenedPropertyRows] = useState<IntakeStepKey[]>([]);
  /** 연락처 카드에서 사용자가 직접 고른(눌러 선택한) 칸 — 이 칸에만 역할 없는 번호를 받는다 */
  const rolelessForRef = useRef<IntakeStepKey | undefined>(undefined);
  const [rolePick, setRolePickState] = useState<IntakeStepKey | undefined>(undefined);
  const passedContactRowsRef = useRef(new Set<PropertyPhoneKey>());
  const setRolePick = useCallback((key: IntakeStepKey | undefined) => {
    rolelessForRef.current = key;
    setRolePickState(key);
  }, []);
  /** 한 화면에 펼쳐 둔 카드 id(열린 순서). 이미 열린 카드는 접지 않고 위치 이동만 한다. */
  const [openedCards, setOpenedCards] = useState<string[]>([]);
  const openedCardsRef = useRef<string[]>([]);
  const openCard = useCallback((id: string | null | undefined) => {
    if (!id || openedCardsRef.current.includes(id)) return;
    openedCardsRef.current = [...openedCardsRef.current, id];
    setOpenedCards(openedCardsRef.current);
  }, []);
  /** 브라우저가 계속 듣기 의사 중에 세션을 곧바로 반복 종료하는 횟수 */
  const endRestartRef = useRef(0);
  const sessionStartedAtRef = useRef(0);

  /** 직전에 보던 질문 키 — 유형·거래 변경으로 가이드가 달라져도 같은 질문(없으면 같은 카드)에 머무르기 위한 기준 */
  const activeKeyRef = useRef<IntakeStepKey | undefined>(undefined);
  useEffect(() => {
    const room = stepsRef.current.roomType?.partial?.roomType;
    const g = newTalkGuide(
      kind,
      waitForNext,
      room,
      room === "토지" || room === "건물"
        ? "매매"
        : resolveTalkDealType(
            stepsRef.current.dealType?.partial,
            stepsRef.current.money?.partial
          ),
      talkInsuranceDepositOf(stepsRef.current.money?.partial)
    );
    if (cardMode && activeKeyRef.current) {
      // 신규 고객 카드: 유형·거래가 바뀌어 질문 목록이 달라져도 보던 질문(없어졌으면 같은 카드의 첫 질문)에 머무른다
      const guideKeyList = g.map((line) => line.key);
      const keep =
        kind === "property"
          ? resolvePropertyTalkIndexAfterGuideChange(guideKeyList, activeKeyRef.current)
          : resolveTalkIndexAfterGuideChange(guideKeyList, activeKeyRef.current);
      if (keep !== null) {
        if (keep !== activeIndexRef.current) {
          activeIndexRef.current = keep;
          setActiveIndex(keep);
        }
        return;
      }
    }
    const currentKey = g[activeIndexRef.current]?.key;
    const idx = currentKey
      ? g.findIndex((line) => line.key === currentKey)
      : -1;
    if (idx >= 0 && idx !== activeIndexRef.current) {
      activeIndexRef.current = idx;
      setActiveIndex(idx);
      return;
    }
    if (idx < 0 && g.length > 0) {
      const fallback = Math.min(activeIndexRef.current, g.length - 1);
      activeIndexRef.current = fallback;
      setActiveIndex(fallback);
    }
  }, [guideKeys, kind, cardMode, waitForNext]);

  useEffect(() => {
    activeKeyRef.current = guideKeys.split(",")[activeIndex] as IntakeStepKey | undefined;
  }, [activeIndex, guideKeys]);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
    resetStepSpeech();
    clearStepSpeechBuffer();
  }, [activeIndex, clearStepSpeechBuffer, resetStepSpeech]);

  const resetWizard = useCallback(() => {
    openRangePendingRef.current = false;
    setOpenRangePending(false);
    // 신규 카드는 첫 카드(거래종류)의 첫 음성 키에서 시작한다(기존 질문 목록의 첫 칸과 다르다)
    const { card, index, key } = startingTalkQuestion(kind, waitForNext);
    openedCardsRef.current = card ? [card.id] : [];
    setOpenedCards(openedCardsRef.current);
    setOpenedPropertyRows([]);
    passedContactRowsRef.current.clear();
    endRestartRef.current = 0;
    activeIndexRef.current = index;
    activeKeyRef.current = key;
    setRolePick(undefined);
    setActiveIndex(index);
    setSteps({});
    setTalkStarted(false);
    setRetakeKey(undefined);
    setShowTalkEnded(false);
    setNotesDraftBoth("");
    stepSpeechRef.current = "";
    processedResultIndexRef.current = 0;
    heardCommittedRef.current = false;
    lastDealTypeRef.current = "";
    resetStepSpeech();
  }, [kind, resetStepSpeech, setNotesDraftBoth, setRolePick, waitForNext]);

  const showTalkEndedDone = useCallback(() => {
    setShowTalkEnded(true);
  }, []);

  useEffect(() => {
    if (!showSilenceStop) return;
    const id = window.setTimeout(
      () => setShowSilenceStop(false),
      TALK_SILENCE_STOP_MS
    );
    return () => window.clearTimeout(id);
  }, [showSilenceStop]);

  const clearFieldHoldTimer = useCallback(() => {
    if (fieldHoldTimerRef.current == null) return;
    clearTimeout(fieldHoldTimerRef.current);
    fieldHoldTimerRef.current = null;
  }, []);

  const openContactQuestion = useCallback(
    (key: PropertyPhoneKey | "notes") => {
      const idx = guideKeys.split(",").indexOf(key);
      if (idx < 0) return false;
      clearFieldHoldTimer();
      clearStepSpeechBuffer();
      stepLiveRef.current = "";
      resetStepSpeech();
      setCardNotice("");
      if (key === "notes") openCard("memo");
      setRolePick(key === "notes" ? undefined : key);
      activeIndexRef.current = idx;
      activeKeyRef.current = key;
      setActiveIndex(idx);
      return true;
    },
    [clearFieldHoldTimer, clearStepSpeechBuffer, guideKeys, openCard, resetStepSpeech, setRolePick]
  );

  const nextPropertyContact = useCallback(
    (key: PropertyPhoneKey) => {
      const other = key === "tenantPhone" ? "landlordPhone" : "tenantPhone";
      const latest = stepsRef.current;
      if (!latest[other]?.display && !passedContactRowsRef.current.has(other)) {
        if (!latest[key]?.display) passedContactRowsRef.current.add(key);
        return openContactQuestion(other);
      }
      if (latest.tenantPhone?.display || latest.landlordPhone?.display) {
        return openContactQuestion("notes");
      }
      setCardNotice("전화번호를 하나 입력해 주세요. ‘다른 역할 선택’에서 역할을 다시 고를 수 있어요.");
      return false;
    },
    [openContactQuestion]
  );

  /**
   * 신규 대화: 최종 인식으로 확정된 칸 뒤의 다음 질문을 연다(듣기는 유지).
   * 같은 카드에 남은 질문이 있으면 그 질문, 없으면 다음 카드를 한 번만 펼친다.
   * 이미 채워진 뒤쪽 카드는 건너뛰고, 이어 받을 곳이 없으면 false(호출부가 판단).
   */
  /** 한 recognition 이벤트를 처리하는 중 자동 진행으로 새 질문이 열렸는지(남은 최종 조각을 새 질문에 쓰지 않기 위함) */
  const advancedRef = useRef(false);
  const advanceAfterComplete = useCallback(
    (
      anchorKey: IntakeStepKey,
      nextSteps: Partial<Record<IntakeStepKey, StepRecord>>
    ): boolean => {
      if (settlingRef.current) return false;
      const room = nextSteps.roomType?.partial?.roomType;
      const deal =
        room === "토지" || room === "건물"
          ? "매매"
          : resolveTalkDealType(nextSteps.dealType?.partial, nextSteps.money?.partial);
      const nextGuide = newTalkGuide(kind, true, room, deal, talkInsuranceDepositOf(nextSteps.money?.partial));
      const cards = talkCardsOf(kind, stepPartialsFromRecords(nextSteps));
      const cardIndex = cards.findIndex((c) => c.voiceKeys.includes(anchorKey));
      const card = cards[cardIndex];
      if (!card) return false;
      let target: IntakeStepKey | undefined;
      let cardToOpen = card;
      let roleForTarget: IntakeStepKey | undefined;
      const rest = card.voiceKeys.slice(card.voiceKeys.indexOf(anchorKey) + 1);
      if (kind === "property" && card.id === "contact") {
        target = card.voiceKeys.find((k) =>
          isPropertyPhoneKey(k) && !nextSteps[k]?.display && !passedContactRowsRef.current.has(k));
        roleForTarget = target;
      } else {
        target =
          firstUnansweredTalkKey(kind, card.voiceKeys, nextSteps, true) ??
          rest.find((k) => !guideStepComplete(k, nextSteps[k], nextSteps, kind));
        if (!target && kind === "property" && card.id === "address") {
          // 지번 뒤에는 같은 카드에서 상세주소(선택)를 이어서 받는다
          target = rest.find((k) => k === "restAddress" && !nextSteps[k]?.display);
        }
      }
      if (!target) {
        const partials = stepPartialsFromRecords(nextSteps);
        for (const later of cards.slice(cardIndex + 1)) {
          const settled =
            openedCardsRef.current.includes(later.id) &&
            talkCardMissingOf(kind, partials, later.id).length === 0 &&
            later.voiceKeys.some((k) => nextSteps[k]?.display || nextSteps[k]?.complete);
          if (settled) continue;
          cardToOpen = later;
          target =
            later.id === "contact"
              ? later.voiceKeys[0]
              : (firstUnansweredTalkKey(kind, later.voiceKeys, nextSteps) ?? later.voiceKeys[0]);
          break;
        }
      }
      if (!target) return false;
      const idx = nextGuide.findIndex((l) => l.key === target);
      if (idx < 0) return false;
      clearFieldHoldTimer();
      clearStepSpeechBuffer();
      resetStepSpeech();
      openCard(cardToOpen.id);
      setRolePick(roleForTarget);
      activeIndexRef.current = idx;
      activeKeyRef.current = target;
      setActiveIndex(idx);
      advancedRef.current = true;
      return true;
    },
    [clearFieldHoldTimer, clearStepSpeechBuffer, kind, openCard, resetStepSpeech, setRolePick]
  );
  const advanceRef = useRef(advanceAfterComplete);
  useEffect(() => {
    advanceRef.current = advanceAfterComplete;
  }, [advanceAfterComplete]);

  const scheduleFieldHoldAdvance = useCallback(() => {
    clearFieldHoldTimer();
    if (!listeningRef.current) return;
    const idx = activeIndexRef.current;
    const key = guide[idx]?.key;
    if (waitForNext) {
      // 자유 응답·단일 날짜는 짧게 이어 말할 여유를 주고, 확정값이 있으면 다음 질문을 연다(듣기는 유지).
      // 명시적인 '부터' 범위 또는 미입력 필수 질문은 계속 듣는다. 이 보류 시간은 정지가 아니라 진행에만 쓴다.
      if (!key || openRangePendingRef.current ||
          !["location", "dates", "restAddress", "roomBath", "notes"].includes(key)) return;
      const row = stepsRef.current[key];
      if (key === "notes") {
        if (!notesDraftRef.current.trim() && !stepLiveRef.current.trim()) return;
      } else {
        if (!row?.display || !guideStepComplete(key, row, stepsRef.current, kind)) return;
        if (key === "location" && kind === "property" && locationStepNeedsHold(row.partial, kind)) return;
        if (key === "roomBath" && roomBathStepNeedsHold(row.partial)) return;
        if (cardMode) {
          const cardId = talkCardOfKey(kind, key);
          if (!cardId || talkCardMissingOf(kind, stepPartialsFromRecords(stepsRef.current), cardId).length > 0) return;
        }
      }
      const holdMs = key === "restAddress" ? talkRestAddressHoldMs(row?.partial) : TALK_FIELD_HOLD_MS;
      fieldHoldTimerRef.current = setTimeout(() => {
        fieldHoldTimerRef.current = null;
        if (!listeningRef.current || guide[activeIndexRef.current]?.key !== key || openRangePendingRef.current) return;
        if (key === "notes") {
          finishNotesRef.current();
          return;
        }
        if (stepLiveRef.current.trim()) {
          scheduleFieldHoldRef.current();
          return;
        }
        advanceRef.current(key, stepsRef.current);
      }, holdMs);
      return;
    }
    if (!talkStepUsesFieldHold(key)) return;
    if (key === "notes") {
      if (!notesDraftRef.current.trim()) return;
    } else {
      const rec = key ? stepsRef.current[key] : undefined;
      if (!rec?.display || rec.skipped) return;
      if (key === "money") {
        const deal = resolveTalkDealType(
          stepsRef.current.dealType?.partial,
          rec.partial
        );
        if (!moneyFieldsComplete(rec.partial, deal)) return;
      }
      if (key === "dates" && !datesStepNeedsHold(rec.partial)) return;
      if (key === "location" && !locationStepNeedsHold(rec.partial, kind)) return;
      if (key === "restAddress" && !restAddressStepNeedsHold(rec.partial)) return;
      if (
        key === "roomBath" &&
        !roomBathStepNeedsHold(rec.partial, stepLiveRef.current) &&
        !guideStepComplete("roomBath", rec, stepsRef.current)
      ) {
        return;
      }
    }
    const holdMs =
      key === "location"
        ? talkLocationHoldMs(kind, stepsRef.current.location?.partial)
        : key === "restAddress"
          ? talkRestAddressHoldMs(stepsRef.current.restAddress?.partial)
          : key === "roomBath" &&
              roomBathStepNeedsHold(
                stepsRef.current.roomBath?.partial,
                stepLiveRef.current
              )
            ? TALK_ROOM_BATH_HOLD_MS
          : TALK_FIELD_HOLD_MS;
    fieldHoldTimerRef.current = setTimeout(() => {
      fieldHoldTimerRef.current = null;
      if (!listeningRef.current) return;
      if (guide[activeIndexRef.current]?.key !== key) return;
      if (key === "notes") {
        if (!notesDraftRef.current.trim()) return;
        finishTalkingRef.current();
        return;
      }
      const held = key ? stepsRef.current[key] : undefined;
      if (!held?.display || held.skipped) return;
      if (key === "money") {
        const deal = resolveTalkDealType(
          stepsRef.current.dealType?.partial,
          held.partial
        );
        if (!moneyFieldsComplete(held.partial, deal)) return;
      }
      if (key === "dates" && !datesStepNeedsHold(held.partial)) return;
      if (key === "location" && !locationStepNeedsHold(held.partial, kind)) return;
      if (key === "restAddress" && !restAddressStepNeedsHold(held.partial)) return;
      if (
        key === "roomBath" &&
        !guideStepComplete("roomBath", held, stepsRef.current)
      ) {
        return;
      }
      if (
        key === "location" &&
        kind === "property" &&
        held.partial.dong &&
        !held.partial.jibun?.includes("-") &&
        looksLikeTalkJibunUtterance(stepLiveRef.current)
      ) {
        scheduleFieldHoldRef.current();
        return;
      }
      if (
        key === "restAddress" &&
        restAddressStepNeedsHold(held.partial) &&
        looksLikeTalkRestAddressContinuation(stepLiveRef.current)
      ) {
        scheduleFieldHoldRef.current();
        return;
      }
      if (
        key === "roomBath" &&
        roomBathStepNeedsHold(held.partial, stepLiveRef.current) &&
        looksLikeTalkBathroomContinuation(stepLiveRef.current)
      ) {
        scheduleFieldHoldRef.current();
        return;
      }
      if (key === "roomBath" && roomBathStepNeedsHold(held.partial)) return;
      if (activeIndexRef.current >= guide.length - 1) return;
      const next = activeIndexRef.current + 1;
      activeIndexRef.current = next;
      setActiveIndex(next);
    }, holdMs);
  }, [clearFieldHoldTimer, guide, kind, waitForNext, cardMode]);

  useEffect(() => {
    scheduleFieldHoldRef.current = scheduleFieldHoldAdvance;
  }, [scheduleFieldHoldAdvance]);

  const finishNotesRef = useRef<() => void>(() => {});
  const settlingRef = useRef(false);
  /** 임대로 말한 거래를 토지·건물 전환 때 매매로 자동 확정했는지(일반 유형으로 돌아오면 다시 묻는다) */
  const autoLandDealRef = useRef(false);
  /** 토지·건물을 한 번 확정한 뒤 유형 칸을 지워도(재녹음·취소) 복귀 판정을 잃지 않게 기억한다 */
  const landSeenRef = useRef(false);

  /**
   * 신규 고객 카드는 인식 뒤 자동으로 넘기지 않는다.
   * 마지막으로 확정된 칸에 머무르고, 완료된 카드는 마이크를 정지한다.
   * 확정된 칸이 있으면 true.
   */
  const stayOnCard = useCallback(
    (
      nextSteps: Partial<Record<IntakeStepKey, StepRecord>>,
      anchorKey: IntakeStepKey | undefined,
      committedKeys: IntakeStepKey[] | undefined,
      lastText: string | undefined
    ): boolean => {
      if (!anchorKey || !committedKeys || committedKeys.length === 0) return false;
      clearFieldHoldTimer();
      if (settlingRef.current) return true;
      const room = nextSteps.roomType?.partial?.roomType;
      const deal =
        room === "토지" || room === "건물"
          ? "매매"
          : resolveTalkDealType(
              nextSteps.dealType?.partial,
              nextSteps.money?.partial
            );
      const anchorIdx = newTalkGuide(kind, true, room, deal, talkInsuranceDepositOf(nextSteps.money?.partial)).findIndex(
        (l) => l.key === anchorKey
      );
      if (anchorIdx >= 0 && activeKeyRef.current !== anchorKey) {
        activeIndexRef.current = anchorIdx;
        activeKeyRef.current = anchorKey;
        setActiveIndex(anchorIdx);
      }
      // "2억부터"처럼 범위가 열려 있으면 이어질 말을 새로 받는다(기존 분할 병합 유지).
      const openRange = /(부터|에서|[~～-])\s*$/.test((lastText ?? "").trim());
      if (openRange) clearStepSpeechBuffer();
      resetStepSpeech();
      return true;
    },
    [clearFieldHoldTimer, clearStepSpeechBuffer, kind, resetStepSpeech]
  );

  const applySteps = useCallback(
    (
      nextSteps: Partial<Record<IntakeStepKey, StepRecord>>,
      requestedIndex: number,
      fromIndex: number,
      committedKeys?: IntakeStepKey[],
      lastText?: string
    ) => {
      // 등록 카드는 확정한 행을 기준으로 아래에서 다음 질문을 결정한다.
      const nextIndex = waitForNext ? fromIndex : requestedIndex;
      stepsRef.current = nextSteps;
      setSteps(nextSteps);
      const fromKey = guide[fromIndex]?.key;
      if (lastText !== undefined) {
        const pending = (fromKey === "dates" || fromKey === "money") &&
          /(부터|에서|[~～-])\s*$/.test(lastText.trim());
        openRangePendingRef.current = pending;
        setOpenRangePending(pending);
      }
      const resolvedRoom = nextSteps.roomType?.partial?.roomType;
      const resolvedDeal =
        resolvedRoom === "토지" || resolvedRoom === "건물"
          ? "매매"
          : resolveTalkDealType(
              nextSteps.dealType?.partial,
              nextSteps.money?.partial
            );
      const flagsDone =
        fromKey === "flags" &&
        flagsStepComplete(
          nextSteps.flags?.partial,
          resolvedDeal,
          resolvedRoom,
          kind,
          talkInsuranceDepositOf(nextSteps.money?.partial)
        );
      if (fromKey === "flags" && !flagsDone) {
        resetStepSpeech();
        return;
      }
      // 신규 고객 카드: 이름 없이 번호만 말한 경우처럼 시작 칸이 아닌 칸이 확정됐다면 마지막으로 확정된 칸을 기준으로 본다
      const anchorKey =
        cardMode && committedKeys && committedKeys.length > 0
          ? committedKeys[committedKeys.length - 1]
          : fromKey;
      if (
        waitForNext &&
        anchorKey &&
        !openRangePendingRef.current &&
        // 중간 결과(committedKeys 없음)는 값만 보여 주고 진행·정지하지 않는다.
        (!cardMode || committedKeys !== undefined) &&
        talkCardRecognitionDone(kind, anchorKey, nextSteps)
      ) {
        // 정상적인 최종 인식으로 완성된 키·카드만 자동으로 다음 질문을 열고 계속 듣는다.
        if (cardMode && advanceAfterComplete(anchorKey, nextSteps)) return;
        if (cardMode) stayOnCard(nextSteps, anchorKey, committedKeys, lastText);
        // 이어 받을 질문이 없거나(수정 끝) 수동 정지 중 확정이면 값만 두고 듣기를 멈춘다.
        clearFieldHoldTimer();
        clearStepSpeechBuffer();
        haltRef.current();
        return;
      }
      // 지역·단일 날짜처럼 인식 완료 조건이 없는 카드도 같은 카드에 머문다.
      if (cardMode && stayOnCard(nextSteps, anchorKey, committedKeys, lastText)) {
        scheduleFieldHoldAdvance();
        return;
      }
      if (nextIndex === fromIndex) {
        if (fromKey !== "location" && fromKey !== "restAddress" && fromKey !== "roomBath") {
        resetStepSpeech();
      }
        if (talkStepUsesFieldHold(fromKey)) {
          scheduleFieldHoldAdvance();
        }
        return;
      }
      clearFieldHoldTimer();
      const nextGuide = newTalkGuide(kind, waitForNext, resolvedRoom, resolvedDeal, talkInsuranceDepositOf(nextSteps.money?.partial));
      const clamped =
        nextIndex >= nextGuide.length ? nextGuide.length - 1 : nextIndex;
      activeIndexRef.current = clamped;
      setActiveIndex(clamped);
      clearStepSpeechBuffer();
      resetStepSpeech();
      const landed = nextGuide[clamped]?.key;
      if (talkStepUsesFieldHold(landed)) {
        scheduleFieldHoldAdvance();
      }
    },
    [
      advanceAfterComplete,
      clearFieldHoldTimer,
      clearStepSpeechBuffer,
      guide,
      kind,
      resetStepSpeech,
      scheduleFieldHoldAdvance,
      stayOnCard,
      waitForNext,
      cardMode,
    ]
  );

  const clearStep = useCallback(
    (key: IntakeStepKey) => {
      if (talkStepUsesFieldHold(key)) {
        clearFieldHoldTimer();
      }
      setSteps((prev) => {
        const next = { ...prev };
        delete next[key];
        stepsRef.current = next;
        return next;
      });
      if (key === "notes") setNotesDraftBoth("");
      setStepLive("");
      clearStepSpeechBuffer();
    },
    [clearFieldHoldTimer, clearStepSpeechBuffer, setNotesDraftBoth]
  );

  /** 고른 옵션 목록을 그대로 저장한다. 하나도 없으면 미입력으로 되돌린다(`옵션 무관`과 구분). */
  const setCustomerOptions = useCallback((options: string[]) => {
    const next = { ...stepsRef.current };
    if (options.length > 0) {
      next.options = { partial: { options }, display: "옵션 " + options.join(" · "), skipped: false };
    } else {
      delete next.options;
    }
    stepsRef.current = next;
    setSteps(next);
  }, []);

  const processUtterance = useCallback(
    (raw: string) => {
      const startIndex = activeIndexRef.current;
      const key = guide[startIndex]?.key;
      if (!key) return false;

      const trimmed = raw.trim();
      if (!trimmed) return false;

      if (key === "notes") {
        const base =
          notesDraftRef.current || stepsRef.current.notes?.display || "";
        const next = applyNotesUtterance(base, trimmed);
        if (next.clear) {
          heardCommittedRef.current = true;
          setNotesDraftBoth("");
          if (guideStepComplete("notes", stepsRef.current.notes)) {
            clearStep(key);
          }
          return true;
        }
        if (next.draft === base && !next.draft) return false;
        heardCommittedRef.current = true;
        setNotesDraftBoth(next.draft);
        // 잠시 조용하면 추가내용을 확정하고 확인 버튼을 표시한다.
        scheduleFieldHoldAdvance();
        return true;
      }

      // 신규 매물 연락처: 역할 이름만 말하면 그 역할의 번호 질문을 열고 계속 듣는다
      if (propertyCardMode && isPropertyPhoneKey(key)) {
        if (rolelessForRef.current && /^없음[.!?\s]*$/.test(trimmed)) {
          heardCommittedRef.current = true;
          if (!settlingRef.current) advancedRef.current = nextPropertyContact(key);
          return true;
        }
        const picked = contactRoleOnlyKey(trimmed);
        if (picked) {
          heardCommittedRef.current = true;
          passedContactRowsRef.current.delete(picked);
          return openContactQuestion(picked);
        }
      }

      const { cancel, remainder } = splitIntakeStepCancel(trimmed, {
        dasiIsHyphen: talkDasiIsHyphen(kind, key),
      });
      if (cancel && !remainder) {
        heardCommittedRef.current = true;
        clearStep(key);
        clearStepSpeechBuffer();
        return true;
      }
      const piece = remainder || trimmed;
      if (customerCardMode && key === "options") {
        const before = cancel ? [] : (stepsRef.current.options?.partial?.options ?? []);
        const answer = customerOptionsAnswer(piece, before);
        if (answer) {
          // `옵션 필요` 또는 옵션 이름: 고르기 화면에서 이어 듣고, 사용자가 `다음`을 누를 때 넘어간다
          heardCommittedRef.current = true;
          setCustomerOptions(answer.type === "items" ? answer.options : before);
          setOptionPick(true);
          clearStepSpeechBuffer();
          resetStepSpeech();
          return true;
        }
      }
      stepSpeechRef.current =
        key === "phone" || key === "tenantPhone" || key === "landlordPhone"
          ? absorbPhoneSpeech(stepSpeechRef.current, piece)
          : talkStepUsesStandaloneAnswer(key)
            ? piece
            : absorbCommitted(stepSpeechRef.current, piece);
      const text = stepSpeechRef.current;
      const chain = parseIntakeStepChain(
        text,
        startIndex,
        kind,
        stepPartialsFromRecords(stepsRef.current),
        new Date(),
        cardMode
          ? {
              skipNameForPhone: true,
              splitConditions: true,
              fullAlias: true,
              ...(kind === "property"
                ? {
                    requireContactRole: true,
                    rolelessFor: rolelessForRef.current,
                    keepSaleTenant: true,
                  }
                : {}),
            }
          : undefined
      );
      if (
        chain.commits.length === 0 &&
        cardMode &&
        kind === "property" &&
        (key === "tenantPhone" || key === "landlordPhone") &&
        /\d{3,}/.test(trimmed.replace(/\s+/g, ""))
      ) {
        // 역할 없이 번호만 말했다면 임의로 배정하지 않고 역할을 직접 고르게 안내한다
        const noticeRoom = stepsRef.current.roomType?.partial?.roomType;
        // 매매(토지·건물 강제 매매 포함)는 임대인 칸이 매도인이다. 임차인도 선택으로 받을 수 있다.
        const sellerDeal =
          noticeRoom === "토지" ||
          noticeRoom === "건물" ||
          resolveTalkDealType(
            stepsRef.current.dealType?.partial,
            stepsRef.current.money?.partial
          ) === "매매";
        setCardNotice(
          sellerDeal
            ? "매도인·임차인 중 누구의 번호인지 함께 말하거나, 해당 항목을 눌러 선택한 뒤 말해 주세요."
            : "임차인·임대인 중 누구의 번호인지 함께 말하거나, 해당 항목을 눌러 선택한 뒤 말해 주세요."
        );
      }
      if (chain.commits.length === 0) return false;

      heardCommittedRef.current = true;
      const nextSteps = { ...stepsRef.current };
      // 신규 카드: 남은 문장을 다른 카드의 칸에 임의로 배정하지 않는다
      const startCard = cardMode ? talkCardOfKey(kind, key) : null;
      const cardCommits = startCard
        ? chain.commits.filter((row) => talkCardOfKey(kind, row.key) === startCard)
        : chain.commits;
      if (cardCommits.length === 0) return false;
      // 직접 고른 역할 칸의 번호가 반영되면 선택은 소진한다
      if (cardCommits.some((row) => row.key === "tenantPhone" || row.key === "landlordPhone")) {
        setRolePick(undefined);
        setCardNotice("");
      }
      for (const row of cardCommits) {
        nextSteps[row.key] = {
          partial: row.partial,
          display: row.display,
          skipped: false,
        };
      }
      // 토지·건물로 바꾸면 이전에 말한 월세·전세 값은 단계 상태에서도 정리한다(유형을 되돌려도 복원되지 않음)
      const roomCommit = cardCommits.find((row) => row.key === "roomType");
      if (
        propertyCardMode && roomCommit?.partial.roomType &&
        roomCommit.partial.roomType !== stepsRef.current.roomType?.partial?.roomType
      ) {
        passedContactRowsRef.current.clear();
        setOpenedPropertyRows((opened) =>
          opened.filter((k) => k === "roomType" || propertyTalkCardOfVoiceKey(k) !== "type")
        );
      }
      // 토지·건물에서 일반 유형으로 돌아오면 자동 확정했던 매매와 그 금액을 지우고 거래종류를 다시 받는다
      const backRoom = roomCommit?.partial.roomType;
      const wasLand =
        landSeenRef.current ||
        stepsRef.current.roomType?.partial?.roomType === "토지" ||
        stepsRef.current.roomType?.partial?.roomType === "건물";
      if (
        cardMode &&
        backRoom &&
        backRoom !== "토지" &&
        backRoom !== "건물" &&
        wasLand &&
        autoLandDealRef.current
      ) {
        delete nextSteps.dealType;
        delete nextSteps.money;
        lastDealTypeRef.current = "";
        autoLandDealRef.current = false;
      }
      if (cardMode && backRoom && backRoom !== "토지" && backRoom !== "건물") {
        landSeenRef.current = false;
      }
      const landRoom = roomCommit?.partial.roomType;
      if (cardMode && (landRoom === "토지" || landRoom === "건물")) {
        landSeenRef.current = true;
        const m = nextSteps.money;
        const priorDeal =
          nextSteps.dealType?.partial?.dealType ?? m?.partial?.dealType;
        if (m?.partial) {
          if (priorDeal === "월세" || priorDeal === "전세") {
            // 임대 거래로 말한 금액은 매매가로 이어받지 않고 새로 받는다(직접 입력과 같은 정책)
            delete nextSteps.money;
          } else {
            const {
              monthlyRent: _mr,
              monthlyRentTo: _mt,
              depositNone: _dn,
              ...rest
            } = m.partial;
            void _mr;
            void _mt;
            void _dn;
            if (rest.deposit) {
              const landMoney: Partial<IntakeParseResult> = {
                ...rest,
                dealType: "매매",
              };
              nextSteps.money = {
                ...m,
                partial: landMoney,
                display:
                  intakeGuideHits(
                    { options: [], notes: "", ...landMoney },
                    kind
                  ).money ?? "",
              };
            } else {
              delete nextSteps.money;
            }
          }
        }
        const d = nextSteps.dealType;
        if (d?.partial && d.partial.dealType && d.partial.dealType !== "매매") {
          autoLandDealRef.current = true;
          nextSteps.dealType = {
            ...d,
            partial: { ...d.partial, dealType: "매매" },
            display: "매매",
          };
          lastDealTypeRef.current = "매매";
        }
      }
      const dealCommit = cardCommits.find((row) => row.key === "dealType");
      if (dealCommit) {
        const prevDeal = lastDealTypeRef.current;
        const nextDeal = dealCommit.partial.dealType ?? "";
        lastDealTypeRef.current = nextDeal;
        if (propertyCardMode && prevDeal !== nextDeal) passedContactRowsRef.current.clear();
        const moneyAlsoCommitted = cardCommits.some((row) => row.key === "money");
        const moneyPartial = nextSteps.money?.partial;
        if (
          !moneyAlsoCommitted &&
          moneyPartial &&
          (moneyPartial.deposit || moneyPartial.monthlyRent)
        ) {
          const money = applyDealTypeToMoney(prevDeal, nextDeal, {
            deposit: moneyPartial.deposit ?? 0,
            depositTo: moneyPartial.depositTo ?? moneyPartial.deposit ?? 0,
            monthlyRent: moneyPartial.monthlyRent ?? 0,
            monthlyRentTo:
              moneyPartial.monthlyRentTo ?? moneyPartial.monthlyRent ?? 0,
          });
          if (isDealMoneyCleared(money)) {
            delete nextSteps.money;
          } else {
            const partial: Partial<IntakeParseResult> = {
              ...moneyPartial,
              deposit: money.deposit || undefined,
              depositTo:
                money.depositTo && money.depositTo !== money.deposit
                  ? money.depositTo
                  : undefined,
              monthlyRent: money.monthlyRent || undefined,
              monthlyRentTo:
                money.monthlyRentTo && money.monthlyRentTo !== money.monthlyRent
                  ? money.monthlyRentTo
                  : undefined,
              dealType: nextDeal || moneyPartial.dealType,
            };
            nextSteps.money = {
              partial,
              display:
                intakeGuideHits(
                  { options: [], notes: "", ...partial },
                  kind
                ).money ?? nextSteps.money?.display ?? "",
              skipped: false,
            };
          }
        }
      }
      // 11-b: 매매 고객은 주차를 묻지 않는다 — 이전에 말한 주차 응답은 지워 임대로 돌아오면 다시 묻는다(대출 등은 유지)
      if (kind === "customer" && nextSteps.flags?.partial?.parking) {
        const room = nextSteps.roomType?.partial?.roomType;
        const deal =
          room === "토지" || room === "건물"
            ? "매매"
            : resolveTalkDealType(
                nextSteps.dealType?.partial,
                nextSteps.money?.partial
              );
        if (!customerAsksParking(room, deal)) {
          const { parking: _p, ...flagsRest } = nextSteps.flags.partial;
          void _p;
          nextSteps.flags = {
            ...nextSteps.flags,
            partial: flagsRest,
            display: formatFlagsValueLine(
              flagsRest,
              kind,
              deal,
              room,
              talkInsuranceDepositOf(nextSteps.money?.partial)
            ),
          };
        }
      }
      applySteps(
        nextSteps,
        chain.nextIndex,
        startIndex,
        cardCommits.map((row) => row.key),
        text
      );
      return true;
    },
    [
      applySteps,
      cardMode,
      clearStep,
      clearStepSpeechBuffer,
      customerCardMode,
      guide,
      kind,
      nextPropertyContact,
      openContactQuestion,
      propertyCardMode,
      resetStepSpeech,
      scheduleFieldHoldAdvance,
      setCustomerOptions,
      setNotesDraftBoth,
      setRolePick,
    ]
  );

  const processNewFinalResults = useCallback(
    (
      results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>,
      start: number
    ) => {
      for (let i = start; i < results.length; i += 1) {
        if (waitForNext && !listeningRef.current) break;
        const row = results[i];
        if (!row?.isFinal) break;
        // 해석이 되지 않은 발화도 해당 세션에서 다시 읽지 않는다.
        processedResultIndexRef.current = i + 1;
        const piece = (row[0]?.transcript ?? "").replace(/\s+/g, " ").trim();
        if (piece) {
          advancedRef.current = false;
          if (processUtteranceRef.current(piece)) {
            if (waitForNext && advancedRef.current) {
              // 새 질문이 열렸다면 같은 이벤트에 남은 최종 조각은 새 질문에 쓰지 않는다(아직 최종이 아닌 조각은 그대로 둔다)
              let last = i;
              for (let j = i + 1; j < results.length; j += 1) {
                if (results[j]?.isFinal) last = j;
              }
              processedResultIndexRef.current = last + 1;
              return true;
            }
          } else {
            scheduleFieldHoldRef.current();
          }
        }
      }
      return false;
    },
    [waitForNext]
  );

  const processLivePartialStep = useCallback(
    (composed: string) => {
      const startIndex = activeIndexRef.current;
      const key = guide[startIndex]?.key;
      if (key !== "location" && key !== "restAddress" && key !== "roomBath") {
        return;
      }
      const trimmed = composed.trim();
      if (!trimmed) return;
      if (key === "roomBath" && !talkRoomBathExplicitInput(trimmed)) {
        return;
      }
      const chain = parseIntakeStepChain(
        trimmed,
        startIndex,
        kind,
        stepPartialsFromRecords(stepsRef.current),
        new Date(),
        waitForNext ? TALK_CARD_GUIDE_OPTS : undefined
      );
      if (key === "location") {
        const loc = chain.commits.find((row) => row.key === "location");
        if (!loc) return;
        const prev = stepsRef.current.location;
        if (
          loc.display === prev?.display &&
          loc.partial.jibun === prev?.partial.jibun &&
          loc.partial.dong === prev?.partial.dong
        ) {
          return;
        }
        heardCommittedRef.current = true;
        const nextSteps = { ...stepsRef.current };
        nextSteps.location = {
          partial: loc.partial,
          display: loc.display,
          skipped: false,
        };
        const hasSub = Boolean(loc.partial.jibun?.split("-")[1]?.trim());
        applySteps(
          nextSteps,
          hasSub ? chain.nextIndex : startIndex,
          startIndex
        );
        return;
      }
      if (key === "restAddress") {
        const rest = chain.commits.find((row) => row.key === "restAddress");
        if (!rest) return;
        const prev = stepsRef.current.restAddress;
        if (
          rest.display === prev?.display &&
          rest.partial.buildingName === prev?.partial.buildingName &&
          rest.partial.roomNo === prev?.partial.roomNo
        ) {
          return;
        }
        heardCommittedRef.current = true;
        const nextSteps = { ...stepsRef.current };
        nextSteps.restAddress = {
          partial: rest.partial,
          display: rest.display,
          skipped: false,
        };
        const ready = restAddressStepReadyToAdvance(trimmed, rest.partial);
        applySteps(nextSteps, ready ? chain.nextIndex : startIndex, startIndex);
        return;
      }
      const roomBath = chain.commits.find((row) => row.key === "roomBath");
      if (!roomBath) return;
      const prevRb = stepsRef.current.roomBath;
      if (
        roomBath.display === prevRb?.display &&
        roomBath.partial.roomCount === prevRb?.partial.roomCount &&
        roomBath.partial.bathroomCount === prevRb?.partial.bathroomCount
      ) {
        return;
      }
      heardCommittedRef.current = true;
      const rbSteps = { ...stepsRef.current };
      rbSteps.roomBath = {
        partial: roomBath.partial,
        display: roomBath.display,
        skipped: false,
      };
      const rbReady = roomBathStepReadyToAdvance(trimmed, roomBath.partial);
      applySteps(rbSteps, rbReady ? chain.nextIndex : startIndex, startIndex);
    },
    [applySteps, guide, kind, waitForNext]
  );

  useEffect(() => {
    processUtteranceRef.current = processUtterance;
  }, [processUtterance]);

  useEffect(() => {
    processLivePartialStepRef.current = processLivePartialStep;
  }, [processLivePartialStep]);

  const setListeningBoth = (next: boolean) => {
    listeningRef.current = next;
    setListening(next);
  };

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current == null) return;
    clearTimeout(idleTimerRef.current);
    idleTimerRef.current = null;
  }, []);

  const clearListenRetryTimer = useCallback(() => {
    if (listenRetryTimerRef.current == null) return;
    clearTimeout(listenRetryTimerRef.current);
    listenRetryTimerRef.current = null;
  }, []);

  const stopRecognition = useCallback(() => {
    pendingListenRef.current = false;
    listenRetryRef.current = 0;
    clearListenRetryTimer();
    const rec = recRef.current;
    recRef.current = null;
    rec?.stop();
  }, [clearListenRetryTimer]);

  const haltListening = useCallback(() => {
    setListeningBoth(false);
    stopRecognition();
    clearIdleTimer();
    clearFieldHoldTimer();
    processedResultIndexRef.current = 0;
    stepLiveRef.current = "";
    resetStepSpeech();
  }, [
    clearIdleTimer,
    clearFieldHoldTimer,
    resetStepSpeech,
    stopRecognition,
  ]);

  const stopCurrentTake = useCallback(() => {
    haltListening();
    // 신규 등록 카드는 정지·이동으로 저장된 응답을 지우지 않는다.
    if (waitForNext) return;
    const key = guide[activeIndexRef.current]?.key;
    if (key) clearStep(key);
  }, [clearStep, guide, haltListening, waitForNext]);

  const bumpIdleTimer = useCallback(() => {
    clearIdleTimer();
    if (!listeningRef.current) return;
    // 신규 대화는 자체 침묵 타이머로 듣기를 멈추지 않는다(정지·수동 이동·오류·닫기로만 끝난다).
    if (waitForNext) return;
    const scheduleNext = () => {
      idleTimerRef.current = setTimeout(() => {
        if (!listeningRef.current) return;
        const idleFor = Date.now() - lastSpeechAtRef.current;
        if (idleFor >= TALK_IDLE_MS) {
          silenceAutoStoppedRef.current = true;
          haltListening();
          if (waitForNext) commitNotesRef.current();
          setShowSilenceStop(true);
          return;
        }
        scheduleNext();
      }, 1_000);
    };
    scheduleNext();
  }, [clearIdleTimer, haltListening, waitForNext]);

  const buildRecognition = useCallback((): SpeechRec | null => {
    const rec = getSpeechRecognition();
    if (!rec) return null;
    rec.lang = "ko-KR";
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (ev) => {
      // 이동·정지로 끝난 인식의 늦은 이벤트가 다른 카드에 반영되지 않게 한다.
      if (waitForNext && recRef.current !== rec) return;
      // Web Speech는 같은 세션의 이전 최종 결과를 매 이벤트에 포함한다.
      processedResultIndexRef.current = Math.min(processedResultIndexRef.current, ev.results.length);
      const start = Math.max(ev.resultIndex ?? 0, processedResultIndexRef.current);
      const spoken = readSpeechResultsSince(ev.results, start);
      if (spoken.sessionFinal || spoken.live) {
        endRestartRef.current = 0;
        silenceAutoStoppedRef.current = false;
        lastSpeechAtRef.current = Date.now();
        bumpIdleTimer();
        scheduleFieldHoldRef.current();
      }
      const previousKey = activeKeyRef.current;
      const advanced = processNewFinalResults(ev.results, start);
      if (waitForNext && !listeningRef.current) return;
      if (advanced || activeKeyRef.current !== previousKey) {
        stepLiveRef.current = "";
        resetStepSpeech();
        return;
      }
      const key = activeKeyRef.current;
      const interimIndex = Math.max(start, processedResultIndexRef.current);
      if (
        waitForNext && (key === "phone" || (isPropertyPhoneKey(key) && rolelessForRef.current === key)) &&
        interimIndex + 1 === ev.results.length && !ev.results[interimIndex]?.isFinal &&
        isCompleteInterimMobilePhone(stepSpeechRef.current, spoken.live) &&
        processUtteranceRef.current(spoken.live)
      ) {
        // 같은 번호의 최종 이벤트가 도착해도 다음 항목으로 넘기지 않는다.
        if (recRef.current === rec) processedResultIndexRef.current = interimIndex + 1;
        stepLiveRef.current = "";
        resetStepSpeech();
        return;
      }
      if (key === "location" || key === "restAddress" || key === "roomBath") {
        const composed = composeTalkText(
          stepSpeechRef.current,
          "",
          spoken.live
        );
        if (composed.trim()) {
          processLivePartialStepRef.current(composed);
        }
      }
      if (waitForNext && !listeningRef.current) return;
      stepLiveRef.current = spoken.live;
      setStepLive(spoken.live);
      if (waitForNext && key === "notes" && spoken.live) scheduleFieldHoldRef.current();
    };
    rec.onend = () => {
      if (pendingListenRef.current) {
        if (recRef.current === rec) recRef.current = null;
        startFreshRef.current();
        return;
      }
      if (recRef.current !== rec) return;
      if (silenceAutoStoppedRef.current) return;
      if (waitForNext && activeKeyRef.current === "notes" && fieldHoldTimerRef.current !== null) return;
      resetStepSpeech();
      processedResultIndexRef.current = 0;
      // 계속 듣기 의사가 활성일 때만, 언어·브라우저가 세션을 끝낸 경우에 이어 받는다.
      if (!listeningRef.current) return;
      if (waitForNext) {
        // 시작 직후 반복해서 끝나는 세션은 무한 재시작하지 않고 직접 입력 인계로 넘긴다.
        if (Date.now() - sessionStartedAtRef.current < TALK_FAST_END_MS) {
          endRestartRef.current += 1;
          if (endRestartRef.current > TALK_FAST_END_LIMIT) {
            recRef.current = null;
            haltListening();
            autoOkRef.current = false;
            setError(TALK_RECOGNITION_FAIL);
            return;
          }
        } else {
          endRestartRef.current = 0;
        }
      }
      recRef.current = null;
      startFreshRef.current();
    };
    rec.onerror = (ev) => {
      if (ev?.error === "aborted" || ev?.error === "no-speech") return;
      if (waitForNext && recRef.current !== rec) return;
      haltListening();
      // 오류 뒤에는 자동으로 다시 듣지 않는다.
      autoOkRef.current = false;
      autoStartingRef.current = false;
      setError(
        isTalkMicError(ev?.error) ? TALK_MIC_FAIL : TALK_RECOGNITION_FAIL
      );
    };
    return rec;
  }, [
    bumpIdleTimer,
    haltListening,
    processNewFinalResults,
    resetStepSpeech,
    waitForNext,
  ]);

  useEffect(() => {
    if (!open) {
      listeningRef.current = false;
      stopRecognition();
      clearIdleTimer();
      clearFieldHoldTimer();
      setShowTalkEnded(false);
      setShowSilenceStop(false);
      setListening(false);
      resetWizard();
      setError("");
      return;
    }
    resetWizard();
    applyingRef.current = false;
    const supported = Boolean(getSpeechRecognition());
    setSpeechSupported(supported);
    if (!supported) {
      setError("이 브라우저에서는 대화를 쓸 수 없습니다. 메시지로 입력해 주세요.");
      return;
    }
    let cancelled = false;
    const permissions = (
      navigator as Navigator & {
        permissions?: {
          query: (desc: { name: string }) => Promise<{ state: string }>;
        };
      }
    ).permissions;
    void permissions
      ?.query({ name: "microphone" })
      .then((status) => {
        if (cancelled) return;
        if (status.state === "denied") {
          setError(TALK_MIC_FAIL);
          return;
        }
        // 12-a: 신규 고객 카드는 권한이 있어도 사용자가 직접 녹화를 시작한다
        if (status.state === "granted" && waitForNext && !cardMode) {
          autoOkRef.current = true;
          if (!listeningRef.current && activeIndexRef.current === 0) {
            autoStartingRef.current = true;
            startListeningRef.current();
          }
        }
      })
      .catch(() => {
        /* Safari 등 permissions 미지원 — 시작 시 오류로 안내 */
      });
    return () => {
      cancelled = true;
    };
  }, [
    open,
    resetWizard,
    resetStepSpeech,
    stopRecognition,
    clearIdleTimer,
    clearFieldHoldTimer,
    waitForNext,
    cardMode,
  ]);

  useEffect(() => {
    const hideMic = () => {
      if (!listeningRef.current) return;
      stopCurrentTake();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hideMic();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", hideMic);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", hideMic);
    };
  }, [stopCurrentTake]);

  useEffect(() => {
    return () => {
      listeningRef.current = false;
      if (idleTimerRef.current != null) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      if (fieldHoldTimerRef.current != null) {
        clearTimeout(fieldHoldTimerRef.current);
        fieldHoldTimerRef.current = null;
      }
      if (listenRetryTimerRef.current != null) {
        clearTimeout(listenRetryTimerRef.current);
        listenRetryTimerRef.current = null;
      }
      pendingListenRef.current = false;
      const rec = recRef.current;
      recRef.current = null;
      rec?.stop();
    };
  }, []);

  const startFreshRecognition = useCallback(() => {
    pendingListenRef.current = false;
    clearListenRetryTimer();
    processedResultIndexRef.current = 0;
    const rec = buildRecognition();
    if (!rec) {
      setListeningBoth(false);
      setError(TALK_MIC_FAIL);
      return;
    }
    recRef.current = rec;
    try {
      rec.start();
      sessionStartedAtRef.current = Date.now();
      listenRetryRef.current = 0;
      if (waitForNext) autoOkRef.current = true;
      autoStartingRef.current = false;
      setListeningBoth(true);
      bumpIdleTimer();
    } catch {
      recRef.current = null;
      if (listenRetryRef.current < 1) {
        listenRetryRef.current += 1;
        pendingListenRef.current = true;
        listenRetryTimerRef.current = setTimeout(() => {
          listenRetryTimerRef.current = null;
          if (pendingListenRef.current) startFreshRef.current();
        }, TALK_LISTEN_RESTART_MS);
        return;
      }
      listenRetryRef.current = 0;
      pendingListenRef.current = false;
      setListeningBoth(false);
      // 자동 시작이 브라우저에서 막히면 오류 없이 `말하기` 버튼으로 이어간다.
      if (autoStartingRef.current) {
        autoStartingRef.current = false;
        autoOkRef.current = false;
      } else {
        setError(TALK_MIC_FAIL);
      }
    }
  }, [buildRecognition, bumpIdleTimer, clearListenRetryTimer, waitForNext]);

  useEffect(() => {
    startFreshRef.current = startFreshRecognition;
  }, [startFreshRecognition]);

  const startListening = (preserveCurrent = false) => {
    openRangePendingRef.current = false;
    setOpenRangePending(false);
    const key = guide[activeIndexRef.current]?.key;
    if (key && !preserveCurrent) clearStep(key);
    setRetakeKey(undefined);
    setError("");
    setShowTalkEnded(false);
    setShowSilenceStop(false);
    silenceAutoStoppedRef.current = false;
    endRestartRef.current = 0;
    lastSpeechAtRef.current = Date.now();
    setTalkStarted(true);
    resetStepSpeech();
    clearStepSpeechBuffer();
    processedResultIndexRef.current = 0;
    heardCommittedRef.current = false;
    pendingListenRef.current = true;
    listenRetryRef.current = 0;
    clearListenRetryTimer();
    const rec = recRef.current;
    if (rec) {
      rec.stop();
      return;
    }
    startFreshRecognition();
  };

  const commitNotesDraft = useCallback(() => {
    const notes = notesDraftRef.current.trim();
    const notesRow = {
      partial: { notes, options: [] as string[] },
      display: notes,
      complete: true,
    };
    // handleApply·continueManually가 같은 이벤트에서 stepsRef를 읽으므로 동기적으로 반영한다.
    stepsRef.current = { ...stepsRef.current, notes: notesRow };
    setSteps((prev) => ({ ...prev, notes: notesRow }));
    clearStepSpeechBuffer();
    resetStepSpeech();
  }, [clearStepSpeechBuffer, resetStepSpeech]);

  const finishTalking = useCallback(() => {
    const wasListening = listeningRef.current;
    setListeningBoth(false);
    stopRecognition();
    clearIdleTimer();
    clearFieldHoldTimer();
    const key = guide[activeIndexRef.current]?.key;
    if (key === "notes" && !guideStepComplete("notes", stepsRef.current.notes)) {
      commitNotesDraft();
    } else if (key === "notes" && notesDraftRef.current.trim()) {
      commitNotesDraft();
    }
    if (wasListening) showTalkEndedDone();
  }, [
    clearIdleTimer,
    clearFieldHoldTimer,
    commitNotesDraft,
    showTalkEndedDone,
    guide,
    stopRecognition,
  ]);

  useEffect(() => {
    finishTalkingRef.current = finishTalking;
  }, [finishTalking]);

  useEffect(() => {
    haltRef.current = haltListening;
    startListeningRef.current = startListening;
    finishNotesRef.current = () => {
      const live = stepLiveRef.current.trim();
      if (live) {
        const next = applyNotesUtterance(notesDraftRef.current, live);
        setNotesDraftBoth(next.draft);
        if (next.clear) {
          clearStep("notes");
          return;
        }
      }
      if (!notesDraftRef.current.trim()) return;
      haltListening();
      commitNotesDraft();
    };
    commitNotesRef.current = () => {
      if (
        guide[activeIndexRef.current]?.key === "notes" &&
        notesDraftRef.current.trim()
      ) {
        commitNotesDraft();
      }
    };
  });

  // 신규 등록: 카드가 바뀌면 안내를 지우고, (매물) 마이크 허용 뒤 미입력 카드에서는 자동으로 듣기 시작한다.
  // 이미 응답이 있는 카드로 돌아오면 자동 재녹음하지 않는다(`다시 말하기`로 수정).
  useEffect(() => {
    if (!waitForNext || !open) return;
    setCardNotice("");
    // 12-a: 신규 고객 카드는 카드가 바뀌어도 자동으로 듣지 않는다
    if (cardMode) return;
    if (!autoOkRef.current || listeningRef.current) return;
    const key = guide[activeIndex]?.key;
    if (!key) return;
    const row = stepsRef.current[key];
    if (row?.display || row?.complete) return;
    autoStartingRef.current = true;
    const id = window.setTimeout(() => startListeningRef.current(), 0);
    return () => window.clearTimeout(id);
    // 카드가 바뀔 때만 판단한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, open, waitForNext]);

  // 신규 대화: 현재 질문이 속한 카드는 항상 펼쳐 둔다(역할·유형 변경으로 위치가 바뀐 경우 포함).
  useEffect(() => {
    if (!cardMode || !open) return;
    const key = guideKeys.split(",")[activeIndex] as IntakeStepKey | undefined;
    if (key) openCard(talkCardOfKey(kind, key));
  }, [activeIndex, cardMode, guideKeys, kind, open, openCard]);

  // 현재 질문을 제목과 하단 조작부 사이의 본문 가운데에 맞춘다.
  useEffect(() => {
    if (!cardMode || !open) return;
    const cards = talkCardsRef.current;
    const body = talkBodyRef.current;
    if (!cards || !body) return;
    let frame = 0;
    const centerQuestion = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const card = cards.querySelector('[data-active="true"]');
        const question = card?.querySelector('[aria-current="step"]') ?? card;
        if (!question || !body.clientHeight) return;
        const rect = question.getBoundingClientRect();
        const previousPaddingTop = parseFloat(cards.style.paddingTop) || 0;
        const previousPaddingBottom = parseFloat(cards.style.paddingBottom) || 0;
        const questionTop = rect.top - body.getBoundingClientRect().top + body.scrollTop - previousPaddingTop;
        const contentHeight = cards.getBoundingClientRect().height - previousPaddingTop - previousPaddingBottom;
        const centerOffset = Math.max(0, (body.clientHeight - rect.height) / 2);
        // 목록 처음과 끝에서도 가운데까지 움직일 수 있는 여백만 추가한다.
        const paddingTop = Math.max(0, Math.ceil(centerOffset - questionTop));
        const paddingBottom = Math.max(0, Math.ceil(questionTop + rect.height + centerOffset - contentHeight));
        cards.style.paddingTop = `${paddingTop}px`;
        cards.style.paddingBottom = `${paddingBottom}px`;
        body.scrollTo({ top: questionTop + paddingTop - centerOffset, behavior: "instant" });
      });
    };
    const observer = new ResizeObserver(centerQuestion);
    observer.observe(body);
    centerQuestion();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [activeIndex, cardMode, guideKeys, open, openedCards.length, rolePick]);

  const allComplete = allGuideStepsComplete(kind, steps, cardMode ? TALK_CARD_GUIDE_OPTS : undefined);
  const talkCards: TalkCardView[] | null = cardMode
    ? talkCardsOf(kind, stepPartialsFromRecords(steps))
    : null;
  const activeKeyNow = guide[activeIndex]?.key;
  const activeCardIndexRaw = talkCards
    ? talkCards.findIndex((c) => Boolean(activeKeyNow) && c.voiceKeys.includes(activeKeyNow as IntakeStepKey))
    : -1;
  const activeCardIndex = activeCardIndexRaw >= 0 ? activeCardIndexRaw : 0;
  const activeCard = talkCards?.[activeCardIndex] ?? null;
  const currentKey = guide[activeIndex]?.key;
  useEffect(() => {
    if (!open || !cardMode || !currentKey) return;
    setOpenedPropertyRows((opened) => opened.includes(currentKey) ? opened : [...opened, currentKey]);
  }, [currentKey, open, cardMode]);
  // 옵션 질문으로 들어올 때: 고른 옵션이 있으면 고르기 화면, 없으면 필요 여부부터 묻는다
  useEffect(() => {
    if (!open || !customerCardMode) return;
    setOptionPick(currentKey === "options" && (stepsRef.current.options?.partial?.options?.length ?? 0) > 0);
  }, [currentKey, customerCardMode, open]);
  const typeVoiceKeys = activeCard && (
    customerCardMode ||
    activeCard.id === "conditions" ||
    (propertyCardMode && activeCard.id === "type")
  ) ? activeCard.voiceKeys : [];
  const typeVoiceIndex = currentKey ? typeVoiceKeys.indexOf(currentKey) : -1;
  const currentRowFilled = Boolean(
    activeCard
      ? activeCard.voiceKeys.some(
          (k) => steps[k]?.display || (k === "notes" && steps.notes?.complete)
        )
      : currentKey &&
          (steps[currentKey]?.display ||
            (currentKey === "notes" && steps.notes?.complete))
  );
  /** 비어 있는 선택 질문(연락처 둘째 역할·상세주소 등)이면 `건너뛰기` — 듣는 중이면 계속 듣는다 */
  const skipAction = Boolean(
    activeCard &&
      activeCard.id !== "contact" &&
      currentKey &&
      !steps[currentKey]?.display &&
      !steps[currentKey]?.complete &&
      ((customerCardMode && currentKey === "options") ||
        talkCardMissingOf(kind, stepPartialsFromRecords(steps), activeCard.id).length === 0)
  );
  const isFirstCard = talkCards ? activeCardIndex === 0 : activeIndex === 0;
  const isLastCard = talkCards
    ? activeCardIndex >= talkCards.length - 1
    : activeIndex >= guide.length - 1;
  const reviewReady = cardMode && isLastCard && !listening && Boolean(steps.notes?.complete);
  const currentCardReady = waitForNext && !listening && !error && !openRangePending && currentRowFilled &&
    (activeCard
      ? talkCardMissingOf(kind, stepPartialsFromRecords(steps), activeCard.id).length === 0
      : Boolean(currentKey && guideStepComplete(currentKey, steps[currentKey], steps, kind) &&
        !(currentKey === "location" && kind === "property" && locationStepNeedsHold(steps.location?.partial, kind))));
  const primaryKind: TalkPrimaryKind = waitForNext
    ? reviewReady
      ? "finish"
      : listening
      ? "stop"
      : "start"
    : talkPrimaryKind({
        talkStarted,
        listening,
        currentKey,
        allComplete,
      });
  const primaryLabel = waitForNext
    ? reviewReady
      ? "입력 내용 확인"
      : listening
      ? "정지"
      : currentKey && (retakeKey === currentKey || steps[currentKey]?.display || steps[currentKey]?.complete)
        ? "다시 말하기"
        : "말하기"
    : talkPrimaryLabel(primaryKind);

  const handlePrimary = () => {
    if (waitForNext) {
      if (reviewReady) handleApply();
      else if (listeningRef.current) settleTake(true);
      else {
        const key = guide[activeIndexRef.current]?.key;
        // 미완료 조건은 이미 답한 대출 등을 지우지 않고 주차 등 남은 항목만 이어서 받는다.
        const preserve =
          (key === "flags" && !guideStepComplete(key, stepsRef.current[key], stepsRef.current, kind)) ||
          // 고른 옵션은 그대로 두고 이어서 더하거나 뺀다
          (customerCardMode && key === "options" && (stepsRef.current.options?.partial?.options?.length ?? 0) > 0);
        startListening(preserve);
      }
      return;
    }
    if (primaryKind === "finish") {
      finishTalking();
      return;
    }
    if (listeningRef.current) {
      stopCurrentTake();
      return;
    }
    startListening();
  };

  const selectGuideRow = (index: number) => {
    if (!speechSupported) return;
    const key = guide[index]?.key;
    if (!key) return;
    // 신규 등록에서 행을 다시 누르면 해당 답만 비우고 말하기를 기다린다.
    settleTake();
    const keepOptions =
      customerCardMode && key === "options" && (stepsRef.current.options?.partial?.options?.length ?? 0) > 0;
    if (customerCardMode && key === "options") setOptionPick(keepOptions);
    if (cardMode && !keepOptions) {
      if (stepsRef.current[key]?.display || stepsRef.current[key]?.complete) setRetakeKey(key);
      clearStep(key);
    }
    openRangePendingRef.current = false;
    setOpenRangePending(false);
    activeIndexRef.current = index;
    activeKeyRef.current = key;
    setActiveIndex(index);
  };

  /**
   * 듣기를 멈춘다(저장된 응답은 지우지 않는다). 메모 초안도 확정한다.
   * 수동 이동은 미확정(중간) 음성을 새 값으로 만들지 않는다. `정지` 버튼만 `commitLive`로 보이는 중간 인식을 확정한다.
   */
  const settleTake = (commitLive = false) => {
    clearFieldHoldTimer();
    const live = stepLiveRef.current.trim();
    if (commitLive && listeningRef.current && live) {
      // 정지 때의 중간 인식은 값만 정리하고 자동 이동은 하지 않는다
      settlingRef.current = true;
      try {
        processUtteranceRef.current(live);
      } finally {
        settlingRef.current = false;
      }
    }
    if (listeningRef.current) haltListening();
    stepLiveRef.current = "";
    commitNotesRef.current();
  };

  const goPrevious = () => {
    clearFieldHoldTimer();
    if (waitForNext) settleTake();
    openRangePendingRef.current = false;
    setOpenRangePending(false);
    setRolePick(undefined);
    if (propertyCardMode && isPropertyPhoneKey(currentKey) && rolePick && !stepsRef.current[currentKey]?.display) {
      const other = currentKey === "tenantPhone" ? "landlordPhone" : "tenantPhone";
      if (stepsRef.current[other]?.display) openContactQuestion(other);
      return;
    }
    if (customerCardMode && currentKey === "options" && optionPick) {
      setOptionPick(false);
      return;
    }
    if (talkCards) {
      const prev = talkCards[Math.max(0, activeCardIndex - 1)];
      const firstKey = typeVoiceKeys[typeVoiceIndex - 1] ??
        (customerCardMode ? prev?.voiceKeys[prev.voiceKeys.length - 1] : prev?.voiceKeys[0]);
      const found = firstKey ? guide.findIndex((l) => l.key === firstKey) : -1;
      const idx = found >= 0 ? found : 0;
      activeIndexRef.current = idx;
      activeKeyRef.current = firstKey;
      setActiveIndex(idx);
      return;
    }
    setActiveIndex((idx) => Math.max(0, idx - 1));
  };

  const skipCurrent = () => {
    clearFieldHoldTimer();
    if (activeIndex < guide.length - 1) {
      setActiveIndex((idx) => idx + 1);
    }
  };

  /**
   * `다음`/`건너뛰기`. 필수 누락이 있어도 위치는 옮길 수 있다(누락은 카드에 `입력 필요`로 남고 확인 화면에서 막는다).
   * 수동 `다음`은 듣기를 즉시 멈추고, 비어 있는 선택 질문의 `건너뛰기`는 듣는 중이면 계속 듣는다.
   */
  const goNextCard = () => {
    const picking = customerCardMode && currentKey === "options" && optionPick;
    // 고객 화면은 말하던 도중에 넘기면 멈춘다 — 늦게 도착한 말이 다음 질문(고객명)에 들어가지 않게 한다
    const keepListening = (skipAction || picking) && listeningRef.current &&
      !(customerCardMode && stepLiveRef.current.trim());
    if (keepListening) {
      clearFieldHoldTimer();
      clearStepSpeechBuffer();
      resetStepSpeech();
    } else {
      settleTake();
    }
    if (!talkCards || !activeCard) return;
    if (
      customerCardMode && currentKey === "options" && !optionPick &&
      (stepsRef.current.options?.partial?.options?.length ?? 0) > 0
    ) {
      setOptionPick(true);
      return;
    }
    if (activeCard.id === "contact") {
      if (propertyCardMode && isPropertyPhoneKey(currentKey)) {
        if (rolePick || stepsRef.current.tenantPhone?.display || stepsRef.current.landlordPhone?.display) {
          nextPropertyContact(currentKey);
        } else {
          setCardNotice("번호를 아는 역할을 먼저 선택해 주세요.");
        }
        return;
      }
      if (currentKey === "phone" && talkCardMissingOf(kind, stepPartialsFromRecords(stepsRef.current), "contact").includes("phone")) {
        setCardNotice("고객 전화번호를 입력해 주세요.");
        return;
      }
    }
    const withinType = typeVoiceIndex >= 0 ? typeVoiceKeys[typeVoiceIndex + 1] : undefined;
    const next = withinType ? activeCard : talkCards[activeCardIndex + 1];
    if (!next) return;
    const nextKey = withinType ?? (
      next.id === "contact"
        ? next.voiceKeys[0]
        : (firstUnansweredTalkKey(kind, next.voiceKeys, stepsRef.current) ?? next.voiceKeys[0]));
    const idx = nextKey ? guide.findIndex((line) => line.key === nextKey) : -1;
    if (!nextKey || idx < 0) return;
    setRolePick(undefined);
    openRangePendingRef.current = false;
    setOpenRangePending(false);
    openCard(next.id);
    activeIndexRef.current = idx;
    activeKeyRef.current = nextKey;
    setActiveIndex(idx);
  };

  const handleApply = () => {
    if (waitForNext) settleTake();
    const latest = waitForNext ? stepsRef.current : steps;
    if (cardMode &&
      talkCardMissingOf(kind, stepPartialsFromRecords(latest), "contact").includes(kind === "customer" ? "phone" : "contacts")) {
      const idx = guide.findIndex((line) => line.key === (kind === "customer" ? "phone" : "tenantPhone"));
      if (idx >= 0) {
        openCard("contact");
        activeIndexRef.current = idx;
        activeKeyRef.current = guide[idx].key;
        setActiveIndex(idx);
        setCardNotice(kind === "customer" ? "고객 전화번호를 입력해 주세요." : "임차인 또는 임대인·매도인 전화번호를 하나 입력해 주세요.");
      }
      return;
    }
    // 12-a: 연타·늦은 이벤트로 확인 화면을 두 번 열지 않는다
    if (cardMode) {
      if (applyingRef.current) return;
      applyingRef.current = true;
      // 모달이 닫히지 않는 경우(취소된 반영 등)에도 다시 누를 수 있게 잠시 뒤 푼다
      window.setTimeout(() => {
        applyingRef.current = false;
      }, 800);
    }
    onApply(
      buildIntakeFromSteps(stepPartialsFromRecords(latest), kind, {
        keepTenantPhoneOnSale: cardMode,
        splitConditions: cardMode,
      })
    );
  };

  /** 마이크 미지원·권한 거부·오류: 인식된 초안을 보존한 채 공통 확인 화면(직접 입력)으로 이어간다 */
  const continueManually = () => {
    settleTake();
    const hasAny = Object.values(stepsRef.current).some(
      (row) => row?.display || row?.complete
    );
    if (hasAny) {
      onApply(
        buildIntakeFromSteps(stepPartialsFromRecords(stepsRef.current), kind, {
          keepTenantPhoneOnSale: cardMode,
        })
      );
      return;
    }
    onClose();
  };

  const hasAnyStep = Object.values(steps).some(
    (row) => row?.display || row?.complete
  );
  const composedLive = stepLive;
  const activeGuideKey = guide[activeIndex]?.key;
  const roomBathListeningComposed =
    activeGuideKey === "roomBath"
      ? composeTalkText(stepSpeechRef.current, "", stepLive)
      : "";
  const roomBathLivePreview =
    activeGuideKey === "roomBath"
      ? formatTalkRoomBathLivePreview(
          roomBathListeningComposed,
          steps.roomBath?.partial
        )
      : "";
  const notesPreview = composeTalkText(notesDraft, "", composedLive);
  const showJibunListening =
    listening &&
    kind === "property" &&
    guide[activeIndex]?.key === "location" &&
    Boolean(steps.location?.partial.dong) &&
    !steps.location?.partial.jibun?.trim() &&
    looksLikeTalkJibunUtterance(composedLive);
  const showRecordIcon = talkStarted && !listening && primaryKind === "stop";
  const primaryButton = (
    <button
      type="button"
      className={[
        cardMode
          ? "inline-flex min-h-[52px] box-border w-full items-center justify-center gap-1 rounded-2xl px-2"
          : "inline-flex h-11 box-border w-full items-center justify-center gap-1 rounded-2xl px-3",
        cardMode ? "text-[15px] font-bold leading-none whitespace-nowrap" : "text-[13px] font-semibold leading-none whitespace-nowrap",
        cardMode
          ? "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1"
          : "",
        "active:scale-95 transition-all duration-150 disabled:opacity-50 disabled:active:scale-100",
        reviewReady
          ? "border border-blue-600 bg-blue-600 text-white hover:bg-blue-700"
          : listening || showRecordIcon
          ? "border border-red-500 bg-white text-red-600"
          : "border border-red-500 bg-red-500 text-white hover:bg-red-600",
      ].join(" ")}
      onClick={handlePrimary}
      disabled={!speechSupported && !reviewReady}
      data-testid={reviewReady ? "intake-talk-apply" : "intake-talk-primary"}
      aria-label={
        showRecordIcon
          ? "말하기"
          : listening && primaryKind === "stop"
            ? "정지"
            : primaryLabel
      }
    >
      {listening && primaryKind === "stop" ? (
        <>
          <span
            className="h-3 w-3 rounded-[2px] bg-red-500"
            aria-hidden
          />
          {primaryLabel}
        </>
      ) : showRecordIcon ? (
        <span className="h-5 w-5 rounded-full bg-red-500" aria-hidden />
      ) : primaryKind === "start" ? (
        <>
          <svg
            viewBox="0 0 16 16"
            className="h-4 w-4 shrink-0"
            fill="currentColor"
            aria-hidden
          >
            <path d="M8 1.5a2.25 2.25 0 0 0-2.25 2.25v4a2.25 2.25 0 1 0 4.5 0v-4A2.25 2.25 0 0 0 8 1.5Z" />
            <path d="M4.25 7.25a.75.75 0 0 0-1.5 0 5.25 5.25 0 0 0 4.5 5.196V14h-1.5a.75.75 0 0 0 0 1.5h4.5a.75.75 0 0 0 0-1.5h-1.5v-1.554A5.25 5.25 0 0 0 13.25 7.25a.75.75 0 0 0-1.5 0 3.75 3.75 0 1 1-7.5 0Z" />
          </svg>
          {primaryLabel}
        </>
      ) : (
        primaryLabel
      )}
    </button>
  );

  /** 조작부 — 신규 고객 카드(12-a)는 카드 바로 아래, 그 밖은 기존 하단 footer */
  const navClass = (disabled = false, highlighted = false) =>
    cardMode ? cardNavButtonClass(disabled, highlighted) : navStepButtonClass(disabled, highlighted);
  const controls = (
        <div className="space-y-1.5">
          {currentCardReady && !cardMode ? (
            <p
              className="min-h-[1.125rem] text-center text-[13px] font-semibold leading-snug text-[#2563eb]"
              role="status"
              data-testid="intake-talk-complete-guide"
            >
              입력 완료! 수정할 내용이 없으면 ‘{isLastCard ? "입력 내용 확인" : "다음"}’을 누르세요.
            </p>
          ) : listening && !cardMode ? (
            <p
              className="flex min-h-[1.125rem] items-center justify-center gap-2 break-words text-[13px] font-medium text-gray-400"
              role="status"
            >
              <ListeningMicMeter live={composedLive} />
              <span>
                {showJibunListening ? TALK_LOCATION_JIBUN_LISTENING : composedLive || "듣는 중…"}
              </span>
            </p>
          ) : listening ? (
            <>
              {composedLive.trim() ? (
                <div className="rounded-xl border border-blue-100 bg-white px-3 py-2.5">
                  <p
                    className="line-clamp-2 break-keep [overflow-wrap:anywhere] text-center text-[16px] font-semibold leading-snug text-green-700"
                    data-testid="intake-talk-transcript"
                  >
                    {composedLive}
                  </p>
                </div>
              ) : null}
              <p
                className="flex min-h-[1.125rem] items-center justify-center gap-2 break-words text-[13px] font-medium text-gray-400"
                role="status"
              >
                <ListeningMicMeter live={composedLive} />
                <span className="min-w-0 truncate">
                  {showJibunListening ? TALK_LOCATION_JIBUN_LISTENING : "듣는 중…"}
                </span>
              </p>
            </>
          ) : cardMode && isLastCard && !reviewReady && !error ? (
            <button
              type="button"
              className="block min-h-11 w-full rounded-xl text-center text-[13px] font-semibold text-gray-600 underline underline-offset-2"
              onClick={handleApply}
              data-testid="intake-talk-memo-empty-review"
            >
              추가내용 없이 확인
            </button>
          ) : (talkStarted || cardMode) && !allComplete && !error && !reviewReady ? (
            <p
              className="min-h-[1.125rem] text-center text-[13px] font-medium leading-snug text-gray-400"
              role="status"
            >
              {TALK_STOP_HINT}
            </p>
          ) : (
            <p className="min-h-[1.125rem]" aria-hidden />
          )}
          {error ? (
            <p className="text-center text-[12px] font-semibold text-red-400" role="alert">
              {error}
            </p>
          ) : null}
          {waitForNext && cardNotice ? (
            <p
              className="text-center text-[12px] font-semibold text-red-400"
              data-testid="intake-talk-notice"
              role="alert"
            >
              {cardNotice}
            </p>
          ) : null}
          {waitForNext && (!speechSupported || error) ? (
            <Button
              variant="secondary"
              fullWidth
              className="!min-h-11 !py-0 !text-[14px]"
              onClick={continueManually}
              data-testid="intake-talk-manual"
            >
              직접 입력으로 이어가기
            </Button>
          ) : null}
          {waitForNext ? (
            <div
              className={[
                "grid grid-cols-[minmax(44px,1fr)_minmax(120px,1.7fr)_minmax(44px,1fr)] items-stretch",
                cardMode ? "gap-2" : "gap-1.5",
              ].join(" ")}
            >
              <button
                type="button"
                disabled={isFirstCard && typeVoiceIndex <= 0}
                onClick={goPrevious}
                className={navClass(isFirstCard && typeVoiceIndex <= 0)}
                data-testid="intake-talk-prev"
              >
                <span className="text-[12px] font-bold leading-none">&lt;</span>
                이전
              </button>
              {primaryButton}
              <button
                type="button"
                disabled={isLastCard}
                onClick={goNextCard}
                className={navClass(isLastCard, currentCardReady)}
                data-testid="intake-talk-next"
              >
                {skipAction && !isLastCard ? "건너뛰기" : "다음"}
                <span className="text-[12px] font-bold leading-none">&gt;</span>
              </button>
            </div>
          ) : talkStarted ? (
            <div className="grid grid-cols-[minmax(44px,1fr)_minmax(120px,1.7fr)_minmax(44px,1fr)] items-stretch gap-1.5">
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={goPrevious}
                className={navStepButtonClass(activeIndex === 0)}
              >
                <span className="text-[12px] font-bold leading-none">&lt;</span>
                이전
              </button>
              {primaryButton}
              <button
                type="button"
                onClick={skipCurrent}
                className={navStepButtonClass()}
              >
                건너뛰기
                <span className="text-[12px] font-bold leading-none">&gt;</span>
              </button>
            </div>
          ) : (
            primaryButton
          )}
          <div
            className={[
              "grid gap-1.5",
              (waitForNext && !isLastCard) || cardMode
                ? "grid-cols-1"
                : "grid-cols-2",
            ].join(" ")}
          >
            <Button
              variant="secondary"
              fullWidth
              className={
                cardMode
                  ? "!min-h-[52px] !py-0 !text-[15px]"
                  : "!min-h-11 !py-0 !text-[14px]"
              }
              onClick={onClose}
              data-testid="intake-talk-cancel"
            >
              취소
            </Button>
            {(!waitForNext || isLastCard) && !cardMode ? (
              <Button
                fullWidth
                className="!min-h-11 !py-0 !text-[14px]"
                disabled={!hasAnyStep}
                onClick={handleApply}
                data-testid="intake-talk-apply"
              >
                {waitForNext ? "입력 내용 확인" : "반영하기"}
              </Button>
            ) : null}
          </div>
        </div>
  );

  const questions = customerCardMode ? null : (
    <>
      {waitForNext
        ? (() => {
            if (activeCard && talkCards) {
              const cardRoom = steps.roomType?.partial?.roomType;
              const cardDeal =
                cardRoom === "토지" || cardRoom === "건물"
                  ? "매매"
                  : resolveTalkDealType(steps.dealType?.partial, steps.money?.partial);
              const cardInsDeposit = talkInsuranceDepositOf(steps.money?.partial);
              const partialsNow = stepPartialsFromRecords(steps);
              // 열어 둔 카드는 접지 않고 위에서부터 모두 보인다(질문 누적)
              const shownCards = talkCards.filter(
                (c) => openedCards.includes(c.id) || c.id === activeCard.id
              );
              return (
                <div ref={talkCardsRef} className="flex shrink-0 flex-col gap-2.5" data-testid="intake-talk-cards">
                {shownCards.map((card) => {
                  const isActiveCard = card.id === activeCard.id;
                  const cardIndex = talkCards.indexOf(card);
                  const cardMissingKeys = talkCardMissingOf(kind, partialsNow, card.id);
                  const cardFilled = card.voiceKeys.some(
                    (vk) => steps[vk]?.display || (vk === "notes" && steps.notes?.complete)
                  );
                  // 지나간 카드의 상태: 필수 누락은 입력 필요(주황), 입력된 카드는 완료(초록)
                  const cardState = isActiveCard
                    ? null
                    : cardMissingKeys.length > 0
                      ? "입력 필요"
                      : cardFilled
                        ? null
                        : "건너뜀";
                  const isContactCard = kind === "property" && card.id === "contact";
                  const contactSaved =
                    isContactCard &&
                    Boolean(steps.tenantPhone?.display || steps.landlordPhone?.display);
                  // 첫 역할을 정하기 전에는 역할 선택지만, 정한 뒤에는 그 역할의 번호 질문만 보인다.
                  // 첫 번호가 완성되면 다른 역할도 열린다.
                  const contactNeedsRole = isContactCard && !contactSaved && !rolePick;
                  const contactRoleOnly = isContactCard && !contactSaved && Boolean(rolePick);
                  const ownerRole = cardDeal === "매매" ? "매도인" : "임대인";
                  return (
                <div
                  key={card.id}
                  className={[
                    "flex scroll-mt-2 flex-col gap-2.5 rounded-2xl px-4 py-4",
                    isActiveCard ? "min-h-[200px] bg-gray-50 ring-1 ring-blue-200" : "bg-gray-50",
                    cardState === "입력 필요" ? "ring-1 ring-orange-300" : "",
                  ].join(" ")}
                  data-testid={`intake-talk-card-${card.id}`}
                  data-active={isActiveCard ? "true" : undefined}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className="text-[12px] font-bold text-blue-700"
                      data-testid={isActiveCard ? "intake-talk-progress" : `intake-talk-progress-${card.id}`}
                    >
                      {cardIndex + 1}/{talkCards.length}
                    </p>
                    {cardState ? (
                      <span
                        className={[
                          "rounded-full px-2 py-0.5 text-[11px] font-bold",
                          cardState === "입력 필요"
                            ? "bg-orange-100 text-orange-600"
                            : "bg-gray-200 text-gray-500",
                        ].join(" ")}
                        data-testid={`intake-talk-card-state-${card.id}`}
                      >
                        {cardState}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[19px] font-bold leading-snug text-gray-900">
                    {card.title}
                  </p>
                  {contactNeedsRole ? (
                    <div
                      className="space-y-2 rounded-xl bg-white px-3 py-2"
                      data-testid="intake-talk-contact-role"
                      aria-current={isActiveCard ? "step" : undefined}
                    >
                      <p
                        className="text-[13px] font-semibold leading-snug text-gray-700"
                        data-testid="intake-talk-contact-role-hint"
                      >
                        ‘임차인’ 또는 ‘{ownerRole}’을 선택한 뒤 전화번호를 입력해 주세요.
                      </p>
                      <p className="text-[12px] text-gray-600">예) ‘임차인’이라고 말하거나 아래에서 선택해 주세요.</p>
                      <div className="grid grid-cols-2 gap-2">
                        {(["tenantPhone", "landlordPhone"] as const).map((key) => (
                          <button
                            key={key}
                            type="button"
                            className="min-h-11 rounded-xl border border-gray-200 px-2 text-[14px] font-semibold text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            data-testid={`intake-talk-role-${key}`}
                            onClick={() => {
                              passedContactRowsRef.current.delete(key);
                              openContactQuestion(key);
                            }}
                          >
                            {key === "tenantPhone" ? "임차인" : ownerRole}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <ul className="space-y-1.5">
                    {card.voiceKeys.map((k) => {
                      const line = guide[guide.findIndex((l) => l.key === k)];
                      if (!line) return null;
                      if (contactNeedsRole || (contactRoleOnly && k !== rolePick)) return null;
                      const row = steps[k];
                      if (
                        (propertyCardMode || card.id === "conditions") && k !== currentKey &&
                        !row?.display && !openedPropertyRows.includes(k)
                      ) return null;
                      const isFlags = k === "flags";
                      const flagsCopy = flagsGuideCopy(
                        kind,
                        cardDeal,
                        cardRoom,
                        cardInsDeposit
                      );
                      const isActive = k === currentKey;
                      const propertyExample =
                        kind === "property"
                          ? propertyTalkExample(k, cardDeal)
                          : undefined;
                      const example =
                        propertyExample ??
                        (k === "money"
                          ? moneyStepExample(cardDeal)
                          : isFlags ? flagsCopy.example : line.example);
                      const saved = isFlags
                        ? formatFlagsValueLine(
                            row?.partial ?? {},
                            kind,
                            cardDeal,
                            cardRoom,
                            cardInsDeposit
                          ) ||
                          row?.display ||
                          ""
                        : row?.display || "";
                      // 조건 행에는 여러 항목이 섞인 음성 원문 대신 정리된 확정값만 표시한다.
                      const live = isActive && card.id !== "conditions"
                        ? k === "notes"
                          ? notesPreview.trim()
                          : k === "roomBath" && roomBathLivePreview
                            ? roomBathLivePreview
                            : composedLive.trim()
                        : "";
                      const shown = k === "dates" && saved ? saved : live || saved;
                      const questionValue = shown ||
                        ((isActive || card.id !== "conditions") && example ? `예) ${example}` : "") ||
                        (isActive ? "마이크 버튼을 눌러 말해 주세요." : "");
                      const missingFlags = isFlags && saved
                        ? missingTalkFlagLabels(row?.partial, cardDeal, cardRoom, kind, cardInsDeposit)
                        : [];
                      const isPhoneRow =
                        kind === "property" && (k === "tenantPhone" || k === "landlordPhone");
                      const canSelect =
                        speechSupported && (!isActive || Boolean(saved) || isPhoneRow);
                      const selectRow = () => {
                        if (!canSelect) return;
                        const gi = guide.findIndex((l) => l.key === k);
                        if (gi < 0) return;
                        if (listeningRef.current) settleTake();
                        activeKeyRef.current = k;
                        // 연락처 카드: 눌러 고른 칸에는 역할 없이 말한 번호도 그 역할로 받는다
                        setRolePick(
                          kind === "property" && (k === "tenantPhone" || k === "landlordPhone")
                            ? k
                            : undefined
                        );
                        selectGuideRow(gi);
                      };
                      return (
                        <li
                          key={k}
                          data-testid={`intake-talk-row-${k}`}
                          aria-current={isActive ? "step" : undefined}
                          aria-pressed={isPhoneRow ? rolePick === k : undefined}
                          role={canSelect ? "button" : undefined}
                          tabIndex={canSelect ? 0 : undefined}
                          onClick={selectRow}
                          onKeyDown={(event) => {
                            if (canSelect && (event.key === "Enter" || event.key === " ")) {
                              event.preventDefault();
                              selectRow();
                            }
                          }}
                          className={[
                            "scroll-mt-2 rounded-xl px-3 py-2",
                            isActive ? "bg-white ring-1 ring-blue-200" : "",
                          ].join(" ")}
                        >
                          <p className="text-[13px] font-bold text-gray-700">
                            {isFlags ? flagsCopy.name : line.name}
                            {card.id !== "conditions" && line.nameHint ? (
                              <span className="ml-1 text-[11px] font-medium text-gray-400">
                                {line.nameHint}
                              </span>
                            ) : null}
                          </p>
                          {questionValue ? (
                            <p
                              className={[
                                "mt-0.5 whitespace-pre-wrap break-words text-[16px] font-semibold leading-snug",
                                live
                                  ? "text-blue-700"
                                  : saved
                                    ? "text-green-700"
                                    : "text-gray-400",
                              ].join(" ")}
                              data-testid={isActive ? "intake-talk-card-value" : undefined}
                            >
                              {questionValue}
                            </p>
                          ) : null}
                          {missingFlags.length > 0 ? (
                            <p className="mt-0.5 text-[12px] font-semibold text-orange-500">
                              미입력: {missingFlags.join(", ")}
                            </p>
                          ) : null}
                          {isPhoneRow && rolePick === k && !saved ? (
                            <p className="mt-0.5 text-[12px] font-semibold text-blue-600">
                              번호를 모르면 ‘없음’이라고 말하거나 ‘다음’을 눌러 주세요.
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                  {contactRoleOnly ? (
                    <button
                      type="button"
                      data-testid="intake-talk-role-reset"
                      className="min-h-11 self-start rounded-xl px-2 text-[13px] font-semibold text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      onClick={() => {
                        if (listeningRef.current) settleTake();
                        setRolePick(undefined);
                        setCardNotice("");
                      }}
                    >
                      다른 역할 선택
                    </button>
                  ) : null}
                  {cardMissingKeys.length > 0 && !isActiveCard ? (
                    <p
                      className="text-[12px] font-semibold text-orange-600"
                      data-testid={`intake-talk-card-missing-${card.id}`}
                    >
                      입력 필요 · 항목을 눌러 이어서 입력하세요.
                    </p>
                  ) : null}
                </div>
                  );
                })}
                </div>
              );
            }
            const line = guide[activeIndex];
            if (!line) return null;
            const row = steps[line.key];
            const isFlags = line.key === "flags";
            const deal = resolveTalkDealType(
              steps.dealType?.partial,
              steps.money?.partial
            );
            const room = steps.roomType?.partial?.roomType;
            const flagsCopy = flagsGuideCopy(
              kind,
              deal,
              room,
              talkInsuranceDepositOf(steps.money?.partial)
            );
            const example =
              line.key === "money"
                ? moneyStepExample(deal)
                : line.key === "dealType"
                  ? dealTypeStepExample(deal)
                  : isFlags
                    ? flagsCopy.example
                    : line.example;
            const saved = isFlags
              ? formatFlagsValueLine(
                  row?.partial ?? {},
                  kind,
                  deal,
                  room,
                  talkInsuranceDepositOf(steps.money?.partial)
                ) ||
                row?.display ||
                ""
              : row?.display || "";
            const live =
              line.key === "flags" || line.key === "elevator"
                ? ""
                : line.key === "notes"
                ? notesPreview.trim()
                : line.key === "roomBath" && roomBathLivePreview
                  ? roomBathLivePreview
                  : composedLive.trim();
            const shown = live || saved;
            const missingFlags = isFlags && saved
              ? missingTalkFlagLabels(row?.partial, deal, room, kind, talkInsuranceDepositOf(steps.money?.partial))
              : [];
            return (
              <div
                className="flex min-h-[200px] flex-col gap-3 rounded-2xl bg-gray-50 px-4 py-5"
                data-testid={`intake-talk-card-${line.key}`}
              >
                <p
                  className="text-[12px] font-bold text-blue-700"
                  data-testid="intake-talk-progress"
                >
                  {activeIndex + 1}/{guide.length}
                </p>
                <p className="text-[20px] font-bold leading-snug text-gray-900">
                  {isFlags ? flagsCopy.name : line.name}
                </p>
                {example ? (
                  <p className="text-[13px] font-medium text-gray-500">
                    예) {example}
                  </p>
                ) : null}
                <p
                  className={[
                    "min-h-[2.5rem] whitespace-pre-wrap break-words text-[17px] font-semibold leading-snug",
                    live ? "text-blue-700" : saved ? "text-green-700" : "text-gray-400",
                  ].join(" ")}
                  data-testid="intake-talk-card-value"
                >
                  {shown || "마이크 버튼을 눌러 말해 주세요."}
                </p>
                {missingFlags.length > 0 ? (
                  <p className="text-[12px] font-semibold text-orange-500">
                    미입력: {missingFlags.join(", ")}
                  </p>
                ) : null}
              </div>
            );
          })()
        : null}
      <ul
        hidden={waitForNext}
        className="-mx-1 space-y-0.5 overflow-x-hidden rounded-2xl bg-gray-50 px-1 py-1"
      >
        {guide.map((line, index) => {
          const row = steps[line.key];
          const isFlags = line.key === "flags";
          const resolvedDeal = resolveTalkDealType(
            steps.dealType?.partial,
            steps.money?.partial
          );
          const resolvedRoom = steps.roomType?.partial?.roomType;
          const flagsCopy = flagsGuideCopy(
            kind,
            resolvedDeal,
            resolvedRoom,
            talkInsuranceDepositOf(steps.money?.partial)
          );
          const stepExample =
            line.key === "money"
              ? moneyStepExample(resolvedDeal)
              : line.key === "dealType"
                ? dealTypeStepExample(resolvedDeal)
                : isFlags
                  ? flagsCopy.example
                  : line.example;
          const flagsValues = isFlags
            ? formatFlagsValueLine(
                row?.partial ?? {},
                kind,
                resolvedDeal,
                resolvedRoom,
                talkInsuranceDepositOf(steps.money?.partial)
              )
            : "";
          const rowDisplay = isFlags
            ? flagsValues || row?.display || ""
            : row?.display || "";
          const hasEnteredValue = Boolean(rowDisplay);
          const filled = isFlags
            ? flagsStepComplete(
                row?.partial,
                resolvedDeal,
                resolvedRoom,
                kind,
                talkInsuranceDepositOf(steps.money?.partial)
              )
            : line.key === "roomBath"
              ? guideStepComplete("roomBath", row, steps)
              : hasEnteredValue ||
                (line.key === "notes" && Boolean(row?.complete));
          const active = index === activeIndex;
          const showColon =
            filled || active || hasEnteredValue || Boolean(stepExample);

          let valueText: string | null = null;
          if (filled) {
            valueText =
              line.key === "notes" && active && notesPreview.trim()
                ? notesPreview
                : rowDisplay || null;
          } else if (active) {
            if (line.key === "notes" && notesPreview.trim()) {
              valueText = notesPreview;
            } else if (line.key === "roomBath" && roomBathLivePreview) {
              valueText = roomBathLivePreview;
            } else if (isFlags) {
              if (flagsValues) {
                valueText = flagsValues;
              } else if (flagsCopy.valueInline && stepExample) {
                valueText = `예) ${stepExample}`;
              } else if (composedLive.trim()) {
                valueText = composedLive;
              } else if (stepExample) {
                valueText = `예) ${stepExample}`;
              }
            } else if (composedLive.trim()) {
              valueText = composedLive;
            } else if (stepExample) {
              valueText = `예) ${stepExample}`;
            }
          } else if (isFlags && hasEnteredValue) {
            valueText = rowDisplay;
          } else if (stepExample) {
            valueText = `예) ${stepExample}`;
          }

          const isNotes = line.key === "notes";
          const flagsValueBelow =
            isFlags && Boolean(valueText) && !flagsCopy.valueInline;
          const notesGrowing =
            isNotes && Boolean(valueText) && valueText !== `예) ${stepExample}`;
          const valueBelow = flagsValueBelow || notesGrowing;
          return (
            <li
              key={line.key}
              data-testid={`intake-guide-row-${line.key}`}
            >
              <button
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => selectGuideRow(index)}
                className={[
                  "flex w-full min-w-0 gap-1 text-left",
                  valueBelow ? "items-start" : "items-baseline",
                  activeRowClass(active, filled),
                ].join(" ")}
              >
              <span
                className={[
                  "w-3 shrink-0 text-center text-[13px] font-bold leading-none",
                  valueBelow ? "mt-0.5" : "",
                  active ? "text-blue-600" : "text-transparent",
                ].join(" ")}
                aria-hidden={!active}
              >
                ▶
              </span>
              <div
                className={[
                  "flex min-w-0 flex-1 gap-1",
                  valueBelow ? "flex-col items-stretch" : "items-baseline",
                ].join(" ")}
              >
                <span
                  className={[
                    "shrink-0 text-[15px] font-bold leading-snug",
                    filled ? "text-green-800" : active ? "text-blue-900" : "text-gray-800",
                  ].join(" ")}
                >
                  {isFlags ? flagsCopy.name : line.name}
                  {(isFlags ? flagsCopy.nameHint : line.nameHint) ? (
                    <span
                      className={[
                        "ml-1 text-[11px] font-medium leading-none",
                        filled
                          ? "text-green-700/70"
                          : active
                            ? "text-blue-700/70"
                            : "text-gray-500",
                      ].join(" ")}
                    >
                      {isFlags ? flagsCopy.nameHint : line.nameHint}
                    </span>
                  ) : null}
                  {showColon ? ":" : ""}
                </span>
                {valueText ? (
                  <span
                    className={[
                      "min-w-0 text-[13px] leading-snug",
                      valueBelow
                        ? "whitespace-pre-wrap break-words"
                        : "truncate",
                      filled || (hasEnteredValue && !active)
                        ? "font-semibold text-green-700"
                        : active
                          ? "font-medium text-blue-700"
                          : "font-medium text-gray-700",
                    ].join(" ")}
                  >
                    {valueText}
                  </span>
                ) : null}
              </div>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );

  const pickedOptions = steps.options?.partial?.options ?? [];
  const customerValue = customerCardMode && currentKey
    ? customerTalkValue({
        key: currentKey,
        live: composedLive.trim(),
        saved: steps[currentKey]?.display ?? "",
        notes: notesPreview.trim(),
        roomBath: roomBathLivePreview,
        optionsPicked: pickedOptions.length > 0,
      })
    : "";
  const customerChips = customerCardMode && talkCards && currentKey
    ? customerTalkChips(talkCards, guide, steps, activeCardIndex, currentKey, openedCards)
    : [];
  const selectChip = (key: IntakeStepKey) => {
    const index = guide.findIndex((line) => line.key === key);
    if (index >= 0) selectGuideRow(index);
  };
  const toggleOption = (option: string) => {
    const now = stepsRef.current.options?.partial?.options ?? [];
    setCustomerOptions(PROPERTY_OPTIONS.filter((o) => (o === option ? !now.includes(o) : now.includes(o))));
  };
  const pickingOptions = currentKey === "options" && optionPick;

  return (
    <>
      {customerCardMode ? (
        activeCard && talkCards && currentKey ? (
          <CustomerTalkView
            hidden={!open}
            cardId={activeCard.id}
            questionKey={currentKey}
            progress={`${activeCardIndex + 1}/${talkCards.length}`}
            title={activeCard.title}
            itemName={guide[activeIndex]?.name ?? ""}
            value={customerValue}
            example={guide[activeIndex]?.example ?? ""}
            roomType={steps.roomType?.partial?.roomType}
            dealType={resolvedDealForGuide}
            chips={customerChips}
            onSelectChip={selectChip}
            pickedOptions={pickingOptions ? pickedOptions : undefined}
            onToggleOption={toggleOption}
            error={error}
            notice={cardNotice}
            listening={listening}
            live={composedLive}
            speechSupported={speechSupported}
            primaryLabel={pickingOptions && !listening ? "말하기" : primaryLabel}
            reviewReady={reviewReady}
            memoEmpty={isLastCard && !listening && !reviewReady}
            prevDisabled={isFirstCard && typeVoiceIndex <= 0}
            nextDisabled={isLastCard}
            nextLabel={skipAction && !isLastCard ? "건너뛰기" : "다음"}
            onPrimary={handlePrimary}
            onPrev={goPrevious}
            onNext={goNextCard}
            onApply={handleApply}
            onManual={continueManually}
            onClose={onClose}
          />
        ) : null
      ) : cardMode ? (
        <section
          hidden={!open}
          className="-mb-[15px] flex h-[calc(100dvh-65px-env(safe-area-inset-bottom)-max(0.5rem,env(safe-area-inset-top)))] flex-col"
          data-testid="intake-talk-page"
        >
          <PageHeader
            title="매물 - 대화로 입력"
            subtitle="말하면 다음 질문이 열려요."
            onBack={onClose}
          />
          <div ref={talkBodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1">
            {questions}
          </div>
          <div className="shrink-0 border-t border-gray-100 pb-1 pt-2" data-testid="intake-talk-controls">
            {controls}
          </div>
        </section>
      ) : (
        <Modal
          open={open}
          onClose={onClose}
          title="대화로 입력"
          description={
            <>
              순서대로 대화로 입력 또는 항목을 선택하여 입력하세요.
              <span className="mt-0.5 block text-[12px] font-medium leading-snug text-orange-400">
                수정 팁: 항목을 선택하면 입력된 내용은 초기화되어 대화를 이어서 입력하시면 됩니다.
              </span>
            </>
          }
          dense
          overlayClassName="z-50 max-sm:!px-0"
          descriptionClassName="text-[13px] leading-snug"
          className="h-[100dvh] !max-h-[100dvh] !pt-3 max-sm:!rounded-none sm:h-auto sm:!max-h-[min(92dvh,800px)]"
          footer={controls}
        >
          {questions}
        </Modal>
      )}
      {open && showTalkEnded ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center px-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="talk-ended-title"
          aria-describedby="talk-ended-desc"
        >
          <div className="absolute inset-0 bg-black/40" aria-hidden />
          <div className="relative w-full max-w-[300px] rounded-2xl bg-white px-6 pb-5 pt-6 text-center shadow-xl">
            <p
              id="talk-ended-title"
              className="text-[22px] font-bold leading-tight tracking-tight text-gray-900"
            >
              {TALK_ENDED_TITLE}
            </p>
            <p
              id="talk-ended-desc"
              className="mt-3 text-[15px] font-medium leading-relaxed text-gray-600"
            >
              {TALK_ENDED_MESSAGE}
            </p>
            <Button
              fullWidth
              className="mt-5"
              onClick={() => setShowTalkEnded(false)}
              data-testid="intake-talk-ended-confirm"
            >
              확인
            </Button>
          </div>
        </div>
      ) : null}
      {open && showSilenceStop && !showTalkEnded ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center px-6"
          role="status"
          aria-live="polite"
          data-testid="intake-talk-silence-stop"
        >
          <div className="absolute inset-0 bg-black/40" aria-hidden />
          <div className="relative w-full max-w-[300px] rounded-2xl bg-white px-6 py-7 text-center shadow-xl">
            <p className="text-[17px] font-bold leading-snug tracking-tight text-gray-900">
              {TALK_SILENCE_STOP_MESSAGE}
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
}
