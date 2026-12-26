"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { useAiAssistantVoice } from "@/hooks/useAiAssistantVoice";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useCustomersList, useSchedulesList } from "@/hooks/useEntityList";
import { AI_CALL_SAY, AI_EXAMPLES, AI_GREETING, AI_GREETING_AGAIN, pickAiExamples, AI_HELP_TEXT, AI_NAV_TARGETS, AI_NAVI_SAY, assistantOptionText, navTarget } from "@/lib/aiAssistantActions";
import { normalizeAiText, routeAiText, suggestActions, type SearchAsk } from "@/lib/aiAssistantRouter";
import {
  BRIEF_FAILED,
  BRIEF_LOADING,
  briefReadText,
  briefSummary,
  buildRangeBrief,
  buildScheduleBrief,
  isPrivateOwn,
  type ScheduleBrief,
} from "@/lib/aiAssistantSchedule";
import { SCHEDULE_KINDS, SCHEDULE_LABEL, SCHEDULE_SHORT_LABEL, agendaContactRoleToSave, agendaContactToSave, agendaHasCustomer, AGENDA_CONTACT_ROLES, parseContactRole, scheduleDate, type AgendaContactRole } from "@/lib/scheduleAgenda";
import { visitContacts } from "@/lib/visitScheduleProperties";
import {
  agendaSummary,
  agendaLeftover,
  askAll,
  askFor,
  classifyAgendaReply,
  findCustomerMatches,
  isPastAgenda,
  matchedPropertyFor,
  fillDealFromMatched,
  mergeAiRead,
  mergeVisitText,
  newAssistantAgenda,
  optionalMissing,
  requiredMissing,
  type AssistantAgenda,
  agendaKindsFromText,
} from "@/lib/aiAssistantAgenda";
import { agendaClashes, saveAssistantAgenda } from "@/lib/aiAssistantAgendaSave";
import { AGENDA_AI_MAX_CALLS } from "@/lib/aiAssistantAi";
import { countAssistantEvent, flushAssistantEvents, requestAgendaAi, requestAgendaKindAi, requestAssistantTaskAi } from "@/lib/aiAssistantAiClient";
import { visitConvToProperties } from "@/lib/agendaVisitProperties";
import { applyListedToProperty, listedToScheduleProperty } from "@/components/PropertyLoadPicker";
import { createId } from "@/lib/id";
import { MAX_SCHEDULE_PROPERTIES } from "@/lib/constants";
import { placeHint } from "@/lib/aiAssistantPlaceFix";
import { CUST_REG_CANCEL, CUST_REG_OPENING, CUST_REG_SAVE, CUST_REG_TTL_MS, answerCustField, custRegAskText, custReadBack, custRegBuild, custRegChoices, custRegGuide, custRegNextKey, custRegSummary, newCustReg, readCustSentence, readLead, type CustRegState } from "@/lib/aiAssistantRegister";
import { PROP_REG_CANCEL, PROP_REG_SAVE, PROP_REG_TTL_MS, answerPropDetail, propReadBack, answerPropField, newPropReg, propRegAskText, propRegBuild, propRegChoices, propRegGuide, PROP_REG_OPENING, propRegDetailAsk, propRegDetailChoices, propRegDetailOf, propRegNextKey, propRegSummary, readPropSentence, type PropRegState } from "@/lib/aiAssistantPropRegister";
import { findCustomerBySamePhone, findRegistrationDuplicate } from "@/lib/duplicateEntity";
import { completeCustomerContract, completeListedPropertyContract, deleteSchedule, loadCustomersList, loadPropertyDetail, loadSchedulesList, upsertCustomer, upsertListedProperty, upsertSchedule } from "@/lib/storage";
import { isLockedSchedule, LOCKED_SCHEDULE_MESSAGE } from "@/lib/scheduleReuse";
import { completeShareWarning } from "@/lib/networkShare";
import { listThreads, loadUnread, newRequestId, sendInquiryMessage, type InquiryThread } from "@/lib/inquiryClient";
import { getTeamAlertsSnapshot } from "@/lib/teamAlerts";
import { alertReadText, chatPickLabels, chatReadText, cleanChatBody, findChatTargets, parseChatSend, threadName } from "@/lib/aiAssistantChat";
import { contractLabels, findContractTargets, parseContractRequest, type ContractEntry, type ContractTarget } from "@/lib/aiAssistantContract";
import {
  describeSchedule,
  describeWhen,
  completedSchedule,
  findMoveTargets,
  mergeMoveChange,
  moveChangeEmpty,
  movedSchedule,
  parseMoveChange,
  parseMoveRequest,
  parseMoveTarget,
  pickIndex,
  pickLabels,
  resolveMove,
  type MoveChange,
  type MoveTarget,
} from "@/lib/aiAssistantEdit";
import { agendaConflicts, scheduleKindOf } from "@/lib/scheduleAgenda";
import { conditionsOf, describeCustomer, findCustomersByText, hasCondition } from "@/lib/aiAssistantCustomerPick";
import { describeProperty, findListedByText, hasPropertyCondition, propertyConditionsOf } from "@/lib/aiAssistantPropertyPick";
import type { ListedProperty, Schedule } from "@/lib/types";
import type { Customer, ScheduleKind } from "@/lib/types";
import { AgendaListCardBody } from "@/components/AgendaCardParts";
import { CustomerListCard } from "@/components/CustomerListCard";
import { PropertyListCard } from "@/components/PropertyListCard";
import {
  SEARCH_FAILED,
  SEARCH_LOADING,
  searchCustomers,
  searchListHref,
  searchProperties,
  searchReadText,
  searchSummaryAll,
  type SearchResult,
  type SearchTarget,
} from "@/lib/aiAssistantSearch";
import {
  answerHowTo,
  answerOutingAddress,
  answerCustomerField,
  changeBeforeText,
  answerScheduleField,
  answerPropertyFind,
  answerListedField,
  answerScheduleProperty,
  answerValueFix,
  isValueFix,
  otherEmptyLine,
  parseValueQuestion,
  VALUE_EXAMPLES,
  type LastValue,
  type ValueQuery,
  type ValueReply,
} from "@/lib/aiAssistantValues";
import {
  commitFill,
  fillAskText,
  fillChoices,
  changeConfirmText,
  fillConfirmText,
  fillLaterWord,
  fillOfferAnswer,
  fillMemoLine,
  fillValueText,
  FEE_ASK_ABOVE,
  FILL_AGAIN,
  FILL_FIELD_WORD,
  FILL_LATER,
  FILL_MEMO,
  FILL_CHANGE,
  FILL_SAVE,
  FILL_START,
  FILL_YES,
  parseFillValue,
  planFill,
  planFillMemo,
  type FillOffer,
} from "@/lib/aiAssistantFill";
import { fieldOfText, isHowToText } from "@/lib/aiAssistantFields";
import { isSchedField, scheduleFieldOfText } from "@/lib/aiAssistantScheduleFields";
import { customerFieldOfText, isCustField } from "@/lib/aiAssistantCustomerFields";
import { loadListedPropertiesListForEntry } from "@/lib/storage";
import { liveVisitSchedule } from "@/lib/visitPropertySource";
import { speakText, speechSupported } from "@/lib/aiAssistantSpeech";
import {
  browserKV,
  continuableConversation,
  conversationTitle,
  conversationWhen,
  hasUserMessage,
  loadConversations,
  loadLastTarget,
  saveLastTarget,
  purgeOtherUsers,
  removeConversation,
  restoreMessages,
  saveConversations,
  toStoredMessage,
  upsertConversation,
  type Conversation,
} from "@/lib/aiAssistantHistory";
import { saveOutingRegisterPrefill, type OutingRegisterOffer } from "@/lib/outingRegisterOffer";

type Choice = { targetId: string; label: string; href: string; say?: string };
type Message = {
  id: number;
  who: "bot" | "me";
  text: string;
  choices?: Choice[];
  /** 예시 문장 줄들 */
  lines?: readonly string[];
  /** 오늘·내일·모레 일정 요약 카드 */
  brief?: ScheduleBrief;
  /** 고객·매물 검색 결과 카드 */
  search?: SearchResult[];
  /** 일정 만들기: 눌러서 답하는 버튼(누르면 그 글자를 말한 것과 같다) */
  actions?: string[];
  /** 일정 만들기: 같은 이름의 등록 고객 카드(눌러서 고른다) */
  customerPick?: Customer[];
  /** 값 묻기: 전화 걸기 버튼(누르면 전화 앱이 열린다. 자동으로 걸지 않는다) */
  calls?: { label: string; phone: string }[];
};

const SILENCE_TEXT = "말씀이 없으시네요. 필요하면 마이크를 눌러 주세요.";

function MicIcon({ stroke }: { stroke: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

/**
 * AI 비서 대화창 안쪽. 열리면 소리로 인사하고, 인사가 끝나면 마이크가 켜진다(소리 안내를 끄면 바로 켜짐).
 * 마이크가 켜져 있으면 마이크가 길어지고 입력창은 작아지며, 멈추거나 쓸 수 없으면 글자 입력창이 커진다.
 * 규칙으로 화면 이동만 처리한다. 소리는 짧은 안내와 되묻기만 읽고, 예시 목록이나 값은 읽지 않는다.
 * 대화는 이 컴포넌트의 메모리에만 있고, 부모가 key 를 바꾸면 사라진다.
 */
export function AiAssistantPanel({
  active,
  sound,
  onNavigate,
}: {
  active: boolean;
  /** 소리 안내를 켰는지(머리말의 스피커 버튼) */
  sound: boolean;
  onNavigate: () => void;
}) {
  const router = useRouter();
  const registerOffer = useRef<OutingRegisterOffer | null>(null);
  /** 어떤 일정인지 되물은 뒤 대답을 기다리는 중: 처음 말한 문장과 후보 종류 */
  const kindPick = useRef<{ spoken: string; kinds: ScheduleKind[]; aiUsed: boolean } | null>(null);
  const myId = useAuthUserId();
  const schedules = useSchedulesList();
  const customers = useCustomersList();
  // 인사 바로 다음에 말해 볼 수 있는 예시가 이어서 나온다
  /** AI가 방금 되물었는지(다음 말을 그 답으로 읽는다) */
  const clarifyRef = useRef(false);
  /** 이번 작업 흐름의 AI 호출 횟수·되물은 횟수(잡담도 센다) */
  const aiEpisode = useRef({ calls: 0, asked: 0, at: 0 });
  const resetEpisode = () => {
    aiEpisode.current = { calls: 0, asked: 0, at: 0 };
  };
  /** AI가 되물으며 보여 준 버튼의 말(눌렀을 때는 AI에게 다시 묻지 않고 규칙이 바로 처리한다) */
  const clarifyButtons = useRef<string[]>([]);
  const [messages, setMessages] = useState<Message[]>([
    { id: 0, who: "bot", text: AI_GREETING },
    { id: 1, who: "bot", text: AI_HELP_TEXT, lines: AI_EXAMPLES },
  ]);
  // 대화 보관: 열 때 10분 안이면 이어서, 아니면 새 대화(예시는 매번 다르게). 서버 렌더와 어긋나지 않게 열린 뒤에 정한다.
  const convId = useRef("");
  const convCreated = useRef(0);
  const persistedLastId = useRef(-1);
  const greetRef = useRef(AI_GREETING);
  const resumed = useRef(false);
  const myIdRef = useRef<string | null>(null);
  myIdRef.current = myId;
  const [view, setView] = useState<"chat" | "history">("chat");
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [text, setText] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const nextId = useRef(2);
  // 직전에 "골라 주세요"라고 물은 곳들(다음 말을 그중에서 고른 것으로 해석)
  const pending = useRef<string[]>([]);
  // 방문 일정 만들기 대화(있는 동안은 말을 먼저 이 흐름이 받는다)
  const agenda = useRef<AssistantAgenda | null>(null);
  const agendaBusy = useRef(false);
  // 일정 옮기기 대화(어느 일정 → 바꿀 내용 → 한 번 더 확인 → 저장). 있는 동안은 말을 먼저 이 흐름이 받는다
  type EditStage = "target" | "pick" | "change" | "ampm" | "confirm" | "past" | "clash";
  type EditState = { stage: EditStage; change: MoveChange; cands?: Schedule[]; labels?: string[]; target?: Schedule; to?: { date: string; time: string }; pastOk?: boolean; clashWarned?: boolean; mode?: "done" | "restore" | "delete" };
  const edit = useRef<EditState | null>(null);
  const editBusy = useRef(false);
  // 고객·매물 계약완료 대화(누구 → 한 번 더 확인 → 저장). 복구는 해당 화면으로 안내한다
  type ContractState = { stage: "target" | "pick" | "confirm"; restore: boolean; target: ContractTarget; cands?: ContractEntry[]; labels?: string[]; chosen?: ContractEntry };
  const contract = useRef<ContractState | null>(null);
  const contractBusy = useRef(false);
  // 채팅 보내기 대화(누구에게 → 어떤 글 → 한 번 더 확인 → "보내기"). "보내기"라고 해야만 보낸다
  type ChatSendState = { stage: "who" | "pick" | "body" | "confirm"; threads: InquiryThread[]; cands?: InquiryThread[]; labels?: string[]; thread?: InquiryThread; body?: string };
  const chatSend = useRef<ChatSendState | null>(null);
  const chatBusy = useRef(false);
  // AI 서비스가 문장을 읽는 동안(그사이 들어온 말은 받지 않는다)
  const agendaReading = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wantFocus = useRef(false);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const speech = useRef<{ cancel: () => void; then?: () => void } | null>(null);

  const push = (who: Message["who"], body: string, extra?: Pick<Message, "choices" | "lines" | "brief" | "search" | "actions" | "customerPick" | "calls">) => {
    const id = nextId.current++;
    setMessages((prev) => [...prev, { id, who, text: body, ...extra }]);
  };

  /** 읽던 소리를 멈춘다. runThen 이면 읽은 뒤 하려던 일(마이크 켜기)도 바로 한다. */
  const endSpeech = (runThen: boolean) => {
    const current = speech.current;
    if (!current) return;
    speech.current = null;
    current.cancel();
    setSpeaking(false);
    if (runThen) current.then?.();
  };

  /** 소리 안내가 켜져 있으면 읽고, 끝나면 then 을 한다. 꺼져 있거나 못 읽는 기기면 바로 then. */
  const sayAloud = (line: string, then?: () => void) => {
    endSpeech(false);
    if (!soundRef.current || !speechSupported()) {
      then?.();
      return;
    }
    const entry: { cancel: () => void; then?: () => void } = { cancel: () => {}, then };
    speech.current = entry;
    setSpeaking(true);
    entry.cancel = speakText(line, () => {
      if (speech.current !== entry) return;
      speech.current = null;
      setSpeaking(false);
      entry.then?.();
    });
  };

  const voice = useAiAssistantVoice({
    active,
    autoStart: false,
    onTranscript: (spoken) => handle(spoken),
    onSilence: () => reply(SILENCE_TEXT),
    // 등록 중 여러 칸을 보여 준 안내(묻는 칸이 없음)에 답하는 때는 길게 말하므로 더 기다린다
    multi: () => (propReg.current ? propReg.current.asking == null : custReg.current ? custReg.current.asking == null : false),
  });
  const listening = voice.state === "listening";
  // 안내 소리가 나는 동안에도 마이크 자리는 유지한다(마이크를 쓸 수 있는 기기에서만)
  const micOk = voice.state === "listening" || voice.state === "off";
  const voiceLayout = listening || (speaking && micOk);

  /** 비서의 말을 글자로 보여 주고, 소리 안내가 켜져 있으면 읽는다. 듣던 중이면 읽는 동안 마이크를 잠시 끈다. */
  const reply = (line: string, extra?: Pick<Message, "choices" | "lines" | "brief" | "search" | "actions" | "customerPick" | "calls">, spoken?: string) => {
    push("bot", line, extra);
    if (!soundRef.current || !speechSupported()) return;
    const wasListening = voice.state === "listening";
    if (wasListening) voice.pause();
    sayAloud(spoken ?? line, () => {
      if (wasListening) voice.start();
    });
  };

  /** 방금 다룬 일정(만들기·옮기기·완료)을 10분간 기억해 "그거 4시로 바꿔줘"의 "그거"를 푼다 */
  const rememberTarget = (id: string) => saveLastTarget(browserKV(), myIdRef.current, id, Date.now());
  const recentSchedule = (spoken: string): Schedule | undefined => {
    if (!/그거|그걸|그일정|그스케줄|이거|방금|아까|조금전|좀전/.test(spoken.replace(/\s+/g, ""))) return undefined;
    const id = loadLastTarget(browserKV(), myIdRef.current, Date.now());
    return id ? schedules.items.find((s) => s.id === id && isPrivateOwn(s, myId)) : undefined;
  };

  /** 결과 말풍선 아래의 "일정 보기" 버튼 */
  const seeSchedule = (id: string): Choice => ({ targetId: "schedules", label: "일정 보기", href: `/schedules/${id}?from=schedules`, say: "일정 화면으로 이동했어요." });

  const go = (say: string, href: string) => {
    pending.current = [];
    endSpeech(false);
    push("bot", say.replace(/이동할게요/g, "이동했어요"));
    router.push(href);
    onNavigate();
  };

  /** 고객·매물 검색. 목록 화면의 글자 검색과 같은 규칙으로 찾고, 결과는 작은 카드로 보여 준다. */
  const runSearch = async (target: SearchTarget | "both", words: string[], ask: SearchAsk) => {
    const parts: SearchResult[] = [];
    if (target !== "property") {
      if (customers.loading) return reply(SEARCH_LOADING);
      if (customers.failed) return reply(SEARCH_FAILED);
      parts.push(searchCustomers({ items: customers.items, words, myId }));
    }
    if (target !== "customer") {
      // 매물 목록은 처음 찾을 때만 불러온다(이미 불러왔으면 그대로 쓴다). 덜 불러온 목록은 결과 없음으로 말하지 않는다
      try {
        const loaded = await loadListedPropertiesListForEntry();
        if (!loaded.ok) return reply(SEARCH_FAILED);
        parts.push(searchProperties({ items: loaded.items, words, myId }));
      } catch {
        return reply(SEARCH_FAILED);
      }
    }
    const summary = searchSummaryAll(parts);
    const found = parts.some((r) => r.entries.length > 0);
    // 전화는 자동으로 걸지 않는다. 카드의 전화 버튼을 직접 누르게 안내하고, 네비는 상세 화면의 네비 버튼으로 안내한다
    const hint = !found ? "" : ask.call ? AI_CALL_SAY : ask.navi ? AI_NAVI_SAY : "";
    // 전화번호·주소를 물었을 때만 값을 소리로 읽는다(기본은 짧은 요약만)
    const spoken = found && (ask.phone || ask.address) ? searchReadText(parts) : undefined;
    reply(hint ? `${summary} ${hint}` : summary, { search: parts }, spoken ?? (hint ? `${summary} ${hint}` : undefined));
  };

  /** 앞 값 답의 대상 기억(10분): "두 번째 매물 부동산 전화번호"처럼 날짜 없이 이어 묻거나 "그거 아냐"를 푼다 */
  const lastValue = useRef<LastValue | null>(null);

  /** 대상을 말하지 않은 값 묻기·바꾸기: 기억나는 정보를 물어 내 매물·고객을 찾은 뒤 처음 요청을 이어 처리한다(10분) */
  type PickSt = { query: Extract<ValueQuery, { type: "pickTarget" }>; at: number; cands: { kind: "p" | "c"; id: string; name: string; label: string }[] };
  const pickRef = useRef<PickSt | null>(null);
  const PICK_ASK = "어느 매물이나 고객인가요? 찾으시는 매물이나 고객이 있으면 기억하시는 정보 몇 가지만 말씀해 주세요. 예) 성내동 원룸 월세 50 5층 / 전세 2억 투룸 손님";

  const pickFind = async (st: PickSt, text: string) => {
    const q = st.query;
    let props: ListedProperty[] = [];
    if (q.propField) {
      try {
        const loaded = await loadListedPropertiesListForEntry();
        if (!loaded.ok) return void reply(SEARCH_FAILED);
        props = findListedByText(text, loaded.items, myId);
      } catch {
        return void reply(SEARCH_FAILED);
      }
    }
    let custs: Customer[] = [];
    if (q.custField) {
      if (customers.loading) return void reply(SEARCH_LOADING);
      if (customers.failed) return void reply(SEARCH_FAILED);
      custs = findCustomersByText(text, customers.items, myId);
    }
    const cands: PickSt["cands"] = [
      ...props.map((x) => ({ kind: "p" as const, id: x.id, name: "", label: describeProperty(x) })),
      ...custs.map((c) => ({ kind: "c" as const, id: c.id, name: c.name, label: describeCustomer(c) })),
    ];
    if (cands.length === 0) {
      pickRef.current = { ...st, at: Date.now(), cands: [] };
      return void reply(`찾지 못했어요. 동·거래종류(전세/월세/매매)·금액·유형·층 중 기억나는 걸 더 말씀해 주세요. 내 매물과 내 고객만 찾아요.`, { actions: ["취소"] });
    }
    if (cands.length === 1) return void pickDone(st, cands[0]!);
    pickRef.current = { ...st, at: Date.now(), cands: cands.slice(0, 5) };
    reply(`${cands.length}건 찾았어요. 맞는 것을 눌러 주세요. 아니면 정보를 더 말씀해 주세요.`, { actions: [...cands.slice(0, 5).map((c) => c.label), "취소"] });
  };

  const pickDone = (st: PickSt, c: PickSt["cands"][number]) => {
    pickRef.current = null;
    const q = st.query;
    if (c.kind === "p" && q.propField) return void runValue({ type: "listedField", field: q.propField, listedId: c.id, change: q.change });
    if (c.kind === "c" && q.custField) return void runValue({ type: "customerField", field: q.custField, name: c.name, id: c.id, change: q.change });
  };

  /** 대상 고르는 중의 말. 다른 말이면 풀어 주고 false */
  const handlePick = (say: string): boolean => {
    const st = pickRef.current;
    if (!st) return false;
    if (Date.now() - st.at > 10 * 60 * 1000) return void (pickRef.current = null), false;
    const t = say.trim();
    if (/^(?:취소|그만|아니요?|됐어|안\s*할래)/.test(t)) {
      pickRef.current = null;
      reply("알겠어요. 아무것도 바꾸지 않았어요.");
      return true;
    }
    const exact = st.cands.find((c) => c.label === t);
    if (exact) return void pickDone(st, exact), true;
    if (t.length > 40 || !(hasPropertyCondition(propertyConditionsOf(t)) || hasCondition(conditionsOf(t)) || /^[가-힣A-Za-z0-9 ]{2,}$/.test(t))) {
      pickRef.current = null;
      return false;
    }
    void pickFind(st, t);
    return true;
  };

  /** 비어 있는 값 채우기: offer 제안 → value 값 받기 → (big 큰 값 확인) → confirm [저장하기] / memo 원본을 못 바꿀 때 일정 메모 제안 */
  type FillSt = { stage: "offer" | "value" | "big" | "confirm" | "memo"; offer: FillOffer; value?: number | string; at: number };
  const fill = useRef<FillSt | null>(null);
  /** 새 고객 등록 중인 대화(말로 칸을 채우고, 저장 전에 요약을 보여 준다) */
  const custReg = useRef<CustRegState | null>(null);
  const custRegBusy = useRef(false);
  const custRegAsk = (s: CustRegState, lead = "") => {
    const key = custRegNextKey(s);
    if (!key) {
      custReg.current = { ...s, asking: null, stage: "confirm", startedAt: Date.now() };
      return void reply(`${lead}[고객 등록 중] 이대로 등록할까요?\n${custRegSummary(s)}\n공유하지 않고 저장해요. 팀원에게는 이름·번호 없이 조건만 매칭돼요. 메모·희망 옵션을 더 넣거나 고치려면 말씀해 주세요.`, { actions: [CUST_REG_SAVE, CUST_REG_CANCEL] });
    }
    // 빠진 칸이 여럿이면 묶음으로 한꺼번에 알리고(순서 없이 말해도 됨), 하나뿐이면 그 칸의 질문을 쓴다. 안내에 보인 고객명은 물은 것으로 본다
    const guide = custRegGuide(s);
    if (!guide.single) {
      custReg.current = { ...s, asking: null, stage: "ask", nameAsked: s.nameAsked || guide.shown.includes("name"), startedAt: Date.now() };
      return void reply(`${lead}[고객 등록 중] ${guide.text}`, { actions: [...takePlaceFixes(), CUST_REG_CANCEL] });
    }
    custReg.current = { ...s, asking: key, stage: "ask", nameAsked: s.nameAsked || key === "name", startedAt: Date.now() };
    const choices = custRegChoices(key);
    reply(`${lead}[고객 등록 중] ${custRegAskText(s, key)}`, { actions: [...takePlaceFixes(), ...(choices ?? []), CUST_REG_CANCEL] });
  };
  const startCustReg = (spoken: string) => {
    const read = readCustSentence(newCustReg(), spoken);
    // 정보가 하나도 읽히지 않았으면 예시와 함께 많이 말하게 안내한다
    if (!read.filled.length && !read.error) {
      custReg.current = { ...read.state, asking: null, stage: "ask", startedAt: Date.now() };
      return void reply(`[고객 등록 중] ${CUST_REG_OPENING}`, { actions: [CUST_REG_CANCEL] });
    }
    const lead = readLead(read.filled, custReadBack(read.state.draft, read.filled));
    setPlaceFixes(spoken, !!read.error);
    custRegAsk(read.state, `${read.error ? `${read.error} ` : ""}${lead}`);
  };
  const custRegSave = async (s: CustRegState) => {
    if (custRegBusy.current) return;
    custRegBusy.current = true;
    try {
      const built = custRegBuild(s);
      if (!built) return void custRegAsk(s);
      const list = await loadCustomersList();
      if (!list.ok) return void reply("고객 목록을 확인하지 못해 저장하지 않았어요. 잠시 뒤에 다시 시도해 주세요.");
      if (findCustomerBySamePhone(built.phone, list.items)) {
        custReg.current = null;
        return void reply("같은 전화번호로 이미 등록된 고객이 있어서 등록하지 않았어요. 고객 목록에서 확인해 주세요.");
      }
      try {
        await upsertCustomer({ ...built, workspaceShared: false, networkShared: false });
      } catch (e) {
        return void reply(`저장하지 못했어요.${e instanceof Error && e.message ? ` ${e.message}` : ""} 입력은 그대로 두었어요. 다시 [${CUST_REG_SAVE}]를 눌러 주세요.`, { actions: [CUST_REG_SAVE, CUST_REG_CANCEL] });
      }
      custReg.current = null;
      reply(`${built.name || "고객"} 고객을 등록했어요. 공유하지 않은 고객으로 저장했어요.`, { choices: [{ targetId: "customers", label: "고객 보기", href: "/customers", say: "고객 화면으로 이동했어요." }] });
    } finally {
      custRegBusy.current = false;
    }
  };
  /** 새 매물 등록 중인 대화(말로 칸을 채우고, 저장 전에 요약을 보여 준다) */
  const propReg = useRef<PropRegState | null>(null);
  const propRegBusy = useRef(false);
  /** 구·동 이름을 잘못 받아쓴 것 같을 때 눌러 고를 후보(주소 부분만 고친 말). 다음 안내 한 번에만 붙인다 */
  const placeFixes = useRef<string[]>([]);
  const takePlaceFixes = (): string[] => {
    const f = placeFixes.current;
    placeFixes.current = [];
    return f;
  };
  const setPlaceFixes = (spoken: string, hadError: boolean) => {
    placeFixes.current = hadError ? (placeHint(spoken, { jibun: false })?.fixes ?? []).slice(0, 3) : [];
  };
  const propRegAsk = (s: PropRegState, lead = "") => {
    const key = propRegNextKey(s);
    if (!key) {
      propReg.current = { ...s, asking: null, stage: "confirm", startedAt: Date.now() };
      const more = propRegDetailChoices(s);
      return void reply(`${lead}[매물 등록 중] 이대로 등록할까요?\n${propRegSummary(s)}\n공유하지 않고 저장해요. 팀원에게는 정확한 주소·번호 없이 조건만 매칭돼요.${more.length ? " 더 넣을 항목이 있으면 아래 버튼을 눌러 주세요." : ""}`, { actions: [...more, PROP_REG_SAVE, PROP_REG_CANCEL] });
    }
    // 빠진 칸이 여럿이면 묶음으로 한꺼번에 알리고(순서 없이 말해도 됨), 하나뿐이면 그 칸의 질문을 쓴다
    const guide = propRegGuide(s);
    if (!guide.single) {
      propReg.current = { ...s, asking: null, stage: "ask", startedAt: Date.now() };
      return void reply(`${lead}[매물 등록 중] ${guide.text}`, { actions: [...takePlaceFixes(), PROP_REG_CANCEL] });
    }
    propReg.current = { ...s, asking: key, stage: "ask", startedAt: Date.now() };
    reply(`${lead}[매물 등록 중] ${propRegAskText(s, key)}`, { actions: [...takePlaceFixes(), ...(propRegChoices(s, key) ?? []), PROP_REG_CANCEL] });
  };
  const startPropReg = (spoken: string) => {
    const read = readPropSentence(newPropReg(), spoken);
    // 정보가 하나도 읽히지 않았으면 예시와 함께 많이 말하게 안내한다
    if (!read.filled.length && !read.error) {
      propReg.current = { ...read.state, asking: null, stage: "ask", startedAt: Date.now() };
      return void reply(`[매물 등록 중] ${PROP_REG_OPENING}`, { actions: [PROP_REG_CANCEL] });
    }
    setPlaceFixes(spoken, !!read.error);
    propRegAsk(read.state, `${read.error ? `${read.error} ` : ""}${readLead(read.filled, propReadBack(read.state.p, read.filled))}`);
  };
  const propRegSave = async (s: PropRegState) => {
    if (propRegBusy.current) return;
    propRegBusy.current = true;
    try {
      const built = propRegBuild(s);
      if (!built) return void propRegAsk(s);
      const list = await loadListedPropertiesListForEntry();
      if (!list.ok) return void reply("매물 목록을 확인하지 못해 저장하지 않았어요. 잠시 뒤에 다시 시도해 주세요.");
      if (findRegistrationDuplicate(s.p, list.items)) {
        propReg.current = null;
        return void reply("같은 주소·호실로 이미 등록된 매물이 있어서 등록하지 않았어요. 매물 목록에서 확인해 주세요.");
      }
      try {
        await upsertListedProperty(built);
      } catch (e) {
        return void reply(`저장하지 못했어요.${e instanceof Error && e.message ? ` ${e.message}` : ""} 입력은 그대로 두었어요. 다시 [${PROP_REG_SAVE}]를 눌러 주세요.`, { actions: [PROP_REG_SAVE, PROP_REG_CANCEL] });
      }
      propReg.current = null;
      reply("매물을 등록했어요. 공유하지 않은 매물로 저장했어요.", { choices: [{ targetId: "properties", label: "매물 보기", href: "/properties", say: "매물 화면으로 이동했어요." }] });
    } finally {
      propRegBusy.current = false;
    }
  };
  const handlePropReg = (spoken: string) => {
    const s = propReg.current!;
    const t = spoken.trim();
    if (Date.now() - s.startedAt > PROP_REG_TTL_MS) {
      propReg.current = null;
      return false;
    }
    if (/^(?:등록\s*)?(?:취소|그만|그만할게요?|안\s*할래요?|됐어요?)$/.test(t)) {
      propReg.current = null;
      reply("매물 등록을 취소했어요. 저장된 것은 없어요.");
      return true;
    }
    // 세부 정보 버튼을 눌러 한 칸씩 받는 중
    if (s.stage === "confirm" && s.detail) {
      const id = s.detail;
      if (/^(?:건너뛰기|건너뛸게요?|나중에|그만)$/.test(t)) return void propRegAsk({ ...s, detail: null }), true;
      const ans = answerPropDetail(s, id, t);
      if (ans && "error" in ans) return void reply(`[매물 등록 중] ${ans.error} ${propRegDetailAsk(id)}`, { actions: ["건너뛰기"] }), true;
      if (ans) return void propRegAsk(ans, "반영했어요. "), true;
      return void reply(`[매물 등록 중] 못 알아들었어요. ${propRegDetailAsk(id)}`, { actions: ["건너뛰기"] }), true;
    }
    if (s.stage === "confirm") {
      if (/^(?:저장하기|저장|네|예|응|좋아요?|등록|등록하기|이대로)$/.test(t)) {
        void propRegSave(s);
        return true;
      }
      const detailId = propRegDetailOf(s, t);
      if (detailId) {
        propReg.current = { ...s, detail: detailId };
        return void reply(`[매물 등록 중] ${propRegDetailAsk(detailId)}`, { actions: ["건너뛰기"] }), true;
      }
      const fix = readPropSentence({ ...s, stage: "ask" }, t);
      if (fix.filled.length) return void propRegAsk(fix.state, readLead(fix.filled, propReadBack(fix.state.p, fix.filled))), true;
      reply("[매물 등록 중] 저장하려면 [저장하기], 그만두려면 [등록 취소]를 눌러 주세요.", { actions: [...propRegDetailChoices(s), PROP_REG_SAVE, PROP_REG_CANCEL] });
      return true;
    }
    const key = s.asking;
    if (key) {
      const ans = answerPropField(s, key, t);
      if (ans && "error" in ans) return void reply(`[매물 등록 중] ${ans.error} ${propRegAskText(s, key)}`, { actions: placeHint(t, { jibun: false })?.fixes.slice(0, 3) }), true;
      if (ans) return void propRegAsk(ans), true;
    }
    const read = readPropSentence(s, t);
    if (read.filled.length || read.error) {
      setPlaceFixes(t, !!read.error);
      propRegAsk(read.state, `${read.error ? `${read.error} ` : ""}${readLead(read.filled, propReadBack(read.state.p, read.filled))}`);
      return true;
    }
    // 칸을 하나 묻고 있지 않을 때는 어느 칸인지 모르는 말(예: 숫자만)이다. 칸 이름과 함께 말하게 한다
    if (!key) {
      reply(`[매물 등록 중] 어느 칸인지 못 읽었어요. 칸 이름과 함께 말씀해 주세요.\n${propRegGuide(s).text}`, { actions: [PROP_REG_CANCEL] });
      return true;
    }
    reply(`[매물 등록 중] 못 알아들었어요. ${propRegAskText(s, key)}`, { actions: [...(propRegChoices(s, key) ?? []), PROP_REG_CANCEL] });
    return true;
  };
  const handleCustReg = (spoken: string) => {
    const s = custReg.current!;
    const t = spoken.trim();
    if (Date.now() - s.startedAt > CUST_REG_TTL_MS) {
      custReg.current = null;
      return false;
    }
    if (/^(?:등록\s*)?(?:취소|그만|그만할게요?|안\s*할래요?|됐어요?)$/.test(t)) {
      custReg.current = null;
      reply("고객 등록을 취소했어요. 저장된 것은 없어요.");
      return true;
    }
    if (s.stage === "confirm") {
      if (/^(?:저장하기|저장|네|예|응|좋아요?|등록|등록하기|이대로)$/.test(t)) {
        void custRegSave(s);
        return true;
      }
      // 확인 단계에서 새 내용을 말하면 고쳐 읽고 다시 확인한다
      const fix = readCustSentence({ ...s, stage: "ask" }, t);
      if (fix.filled.length) return void custRegAsk(fix.state, readLead(fix.filled, custReadBack(fix.state.draft, fix.filled))), true;
      reply("[고객 등록 중] 저장하려면 [저장하기], 그만두려면 [등록 취소]를 눌러 주세요.", { actions: [CUST_REG_SAVE, CUST_REG_CANCEL] });
      return true;
    }
    const key = s.asking;
    if (key) {
      if (key === "name" && /^(?:없음|없어요|몰라요?|모름|건너뛰기|패스)$/.test(t)) return void custRegAsk({ ...s, nameAsked: true }), true;
      const ans = answerCustField(s, key, t);
      if (ans && "error" in ans) return void reply(`[고객 등록 중] ${ans.error} ${custRegAskText(s, key)}`), true;
      if (ans) return void custRegAsk({ ...s, draft: ans, nameAsked: s.nameAsked || key === "name" }), true;
    }
    // 묻는 칸의 대답이 아니면 한 문장에서 다른 칸이라도 읽는다
    const read = readCustSentence(s, t);
    if (read.filled.length || read.error) {
      setPlaceFixes(t, !!read.error);
      custRegAsk(read.state, `${read.error ? `${read.error} ` : ""}${readLead(read.filled, custReadBack(read.state.draft, read.filled))}`);
      return true;
    }
    // 칸을 하나 묻고 있지 않을 때는 어느 칸인지 모르는 말(예: 숫자만)이다. 칸 이름과 함께 말하게 한다
    if (!key) {
      reply(`[고객 등록 중] 어느 칸인지 못 읽었어요. 칸 이름과 함께 말씀해 주세요.\n${custRegGuide(s).text}`, { actions: [CUST_REG_CANCEL] });
      return true;
    }
    reply(`[고객 등록 중] 못 알아들었어요. ${custRegAskText(s, key)}`, { actions: [...(custRegChoices(key) ?? []), CUST_REG_CANCEL] });
    return true;
  };
  const fillBusy = useRef(false);
  const fillTag = (st: FillSt) => `[${FILL_FIELD_WORD[st.offer.field]} ${st.offer.change ? "바꾸는" : "채우는"} 중]`;
  const fillData = async () => {
    const [sl, ll, cl] = await Promise.all([loadSchedulesList(), loadListedPropertiesListForEntry(), loadCustomersList()]);
    return sl.ok && ll.ok && cl.ok ? { schedules: sl.items, listed: ll.items, customers: cl.items } : null;
  };
  const fillConfirm = async (st: FillSt, value: number | string) => {
    try {
      const data = await fillData();
      if (!data) {
        fill.current = null;
        return void reply("값을 확인하지 못했어요. 잠시 뒤에 다시 말씀해 주세요.");
      }
      const plan = planFill({ offer: st.offer, value, ...data, myId });
      if ("error" in plan) {
        if (plan.memo) {
          fill.current = { ...st, stage: "memo", value, at: Date.now() };
          return void reply(`${fillTag(st)} ${plan.error}`, { actions: [FILL_MEMO, "취소"] });
        }
        if (plan.retry) {
          fill.current = { ...st, stage: "value", value: undefined, at: Date.now() };
          return void reply(`${fillTag(st)} ${plan.error}${plan.choices ? "" : ` ${fillAskText(st.offer.field)}`}`, { actions: [...(plan.choices ?? fillChoices(st.offer.field)), "취소"] });
        }
        fill.current = null;
        return void reply(plan.error);
      }
      fill.current = { ...st, stage: "confirm", value, at: Date.now() };
      const confirmText = st.offer.change ? changeConfirmText(st.offer, value, plan.where, changeBeforeText(st.offer, plan), plan.upcoming) : fillConfirmText(st.offer, value, plan.where, plan.upcoming);
      reply(`${fillTag(st)} ${confirmText}`, { actions: [st.offer.change ? FILL_CHANGE : FILL_SAVE, "취소"] });
    } catch {
      fill.current = null;
      reply("값을 확인하지 못했어요. 잠시 뒤에 다시 말씀해 주세요.");
    }
  };
  const fillSave = async (st: FillSt) => {
    if (fillBusy.current || st.value === undefined) return;
    fillBusy.current = true;
    try {
      // 저장 직전에 최신 값을 다시 읽어 그사이 채워졌으면 저장하지 않는다
      const data = await fillData();
      if (!data) return void reply("값을 확인하지 못해 저장하지 않았어요. 잠시 뒤에 다시 말씀해 주세요.");
      const plan = planFill({ offer: st.offer, value: st.value, ...data, myId });
      if ("error" in plan) return void reply(plan.error);
      // 원본(기준 값)을 먼저 저장하고, 일정 저장이 실패하면 원본을 되돌려 값이 서로 달라지지 않게 한다
      const done = await commitFill(plan, {
        saveListed: (p) => upsertListedProperty(p),
        saveCustomer: (c) => upsertCustomer(c),
        saveSchedule: (next, base) => upsertSchedule(next, undefined, base),
        onRevert: () => void reply("저장 중 문제가 생겨 원래대로 되돌리는 중이에요."),
      });
      if (!done.ok) {
        const why = done.why ? ` ${done.why}` : "";
        if (done.state === "clean") return void reply(`저장하지 못했어요.${why} 아무것도 바뀌지 않았어요. 다시 시도하거나 매물 화면에서 직접 입력해 주세요.`);
        if (done.state === "reverted") return void reply("원래대로 되돌렸어요. 아무것도 바뀌지 않았어요. 잠시 뒤에 다시 시도해 주세요.");
        return void reply("변경 중 오류가 생겼어요. 일정과 원본 매물의 값이 다를 수 있으니 매물 화면에서 직접 확인해 주세요.");
      }
      reply(`${st.offer.change ? "바꿨어요." : "저장했어요."} ${st.offer.label}의 ${FILL_FIELD_WORD[st.offer.field]}: ${fillValueText(st.offer.field, st.value)}${plan.listedNext && plan.scheduleNext ? " (원본 매물에도 반영했어요)" : plan.listedNext && st.offer.scheduleId ? " (원본 매물에 저장했어요)" : ""}${otherEmptyLine({ listed: plan.listedNext, customer: plan.customerNext }, FILL_FIELD_WORD[st.offer.field], st.offer.label)}`);
    } finally {
      fill.current = null;
      fillBusy.current = false;
    }
  };
  /** 원본을 바꿀 수 없을 때, 내 일정이면 일정 메모 끝에 한 줄만 남긴다(값 칸은 건드리지 않는다) */
  const fillMemoSave = async (st: FillSt) => {
    if (fillBusy.current || st.value === undefined) return;
    fillBusy.current = true;
    try {
      const sl = await loadSchedulesList();
      if (!sl.ok) return void reply("일정을 확인하지 못해 메모를 남기지 못했어요. 잠시 뒤에 다시 시도해 주세요.");
      const plan = planFillMemo({ offer: st.offer, value: st.value, schedules: sl.items, myId });
      if ("error" in plan) return void reply(plan.error);
      try {
        await upsertSchedule(plan.scheduleNext, undefined, plan.scheduleBase);
      } catch (e) {
        return void reply(`메모를 남기지 못했어요.${e instanceof Error && e.message ? ` ${e.message}` : ""}`);
      }
      reply(`일정 메모에 남겼어요. ${fillMemoLine(st.offer, st.value)}`);
    } finally {
      fill.current = null;
      fillBusy.current = false;
    }
  };
  /** 채우는 중에는 채우기가 먼저다: 들어온 말은 모두 여기서 받고, 값이 아니면 무엇을 기다리는지 알려 준다(끝내려면 [취소]·"나중에") */
  const fillStep = (spoken: string): boolean => {
    const st = fill.current;
    if (!st) return false;
    if (Date.now() - st.at > 10 * 60_000) {
      fill.current = null;
      return false;
    }
    const say = spoken.trim();
    const field = st.offer.field;
    const tag = fillTag(st);
    if (fillLaterWord(say)) {
      fill.current = null;
      reply("알겠어요. 아무것도 저장하지 않았어요.");
      return true;
    }
    // 채우는 중에도 입력 방법은 물어볼 수 있다. 답한 뒤 채우기는 그대로 이어진다
    const spokenKey = normalizeAiText(say);
    if (isHowToText(spokenKey)) {
      const asked = isCustField(field) ? customerFieldOfText(spokenKey) ?? field : isSchedField(field) ? scheduleFieldOfText(spokenKey) ?? field : fieldOfText(spokenKey) ?? field;
      reply(`${answerHowTo(asked).text}\n${tag} 이어서 값을 말씀해 주세요. 그만하려면 [취소]를 눌러 주세요.`, { actions: ["취소"] });
      return true;
    }
    const ask = () => {
      fill.current = { ...st, stage: "value", at: Date.now() };
      reply(`${tag} ${fillAskText(field)}`, { actions: [...fillChoices(field), "취소"] });
    };
    const take = (value: number | string) => {
      if (field === "maintenance" && parseFloat(String(value)) > FEE_ASK_ABOVE && st.stage !== "big") {
        fill.current = { ...st, stage: "big", value, at: Date.now() };
        reply(`${tag} ${fillValueText(field, value)}이 맞나요?`, { actions: [FILL_YES, FILL_AGAIN, "취소"] });
      } else void fillConfirm(st, value);
    };
    if (st.stage === "confirm") {
      const yes = st.offer.change ? FILL_CHANGE : FILL_SAVE;
      if (say === yes || say === FILL_SAVE) void fillSave(st);
      else reply(`${tag} ${st.offer.change ? "바꾸려면 [바꾸기]" : "저장하려면 [저장하기]"}, 그만하려면 [취소]를 눌러 주세요.`, { actions: [yes, "취소"] });
      return true;
    }
    if (st.stage === "memo") {
      if (say === FILL_MEMO) void fillMemoSave(st);
      else reply(`${tag} 일정 메모에 남기려면 [메모에 남기기], 그만하려면 [취소]를 눌러 주세요.`, { actions: [FILL_MEMO, "취소"] });
      return true;
    }
    if (st.stage === "big") {
      if (say === FILL_YES && st.value !== undefined) return void fillConfirm({ ...st, stage: "value" }, st.value), true;
      if (say === FILL_AGAIN) return ask(), true;
    }
    if (st.stage === "offer") {
      const answer = say === FILL_START ? "start" : fillOfferAnswer(say);
      if (answer === "start") return ask(), true;
      if (answer === "decline") {
        fill.current = null;
        reply("알겠어요. 아무것도 저장하지 않았어요.");
        return true;
      }
    }
    const value = parseFillValue(say, field);
    if (value !== null) return take(value), true;
    if (st.stage === "offer") reply(`${tag} 빈칸을 채우시겠어요? [채우기]를 누르거나 값을 바로 말씀해 주세요. 그만하려면 [나중에]를 눌러 주세요.`, { actions: [FILL_START, FILL_LATER] });
    else reply(`${tag} 값을 알아듣지 못했어요. ${fillAskText(field)}${field === "maintenance" ? " (너무 큰 값은 읽지 못해요)" : ""}`, { actions: [...fillChoices(field), "취소"] });
    return true;
  };

  /** 방문일정의 연결 매물을 원본 최신값으로 바꾼 일정(답변용). 원본 목록을 못 읽으면 저장해 둔 값을 쓴다 */
  const liveSchedules = async (now: Date) => {
    if (!schedules.items.some((s) => s.properties?.some((p) => p.listedFromId))) return schedules.items;
    try {
      const loaded = await loadListedPropertiesListForEntry();
      return loaded.ok ? schedules.items.map((s) => liveVisitSchedule(s, loaded.items, myId, now)) : schedules.items;
    } catch {
      return schedules.items;
    }
  };

  /** 저장된 값 묻기(읽기만). 값은 저장된 데이터에서 읽고 AI에 보내지 않는다 */
  const runValue = async (query: ValueQuery) => {
    const now = new Date();
    let out: ValueReply;
    if (query.type === "howTo" || ((query.type === "scheduleField" || query.type === "customerField") && query.howTo)) {
      fill.current = null;
      return void reply(answerHowTo(query.field).text);
    }
    if (query.type === "pickTarget") {
      const st: PickSt = { query, at: Date.now(), cands: [] };
      fill.current = null;
      const hint = query.hint.trim();
      if (hint && (hasPropertyCondition(propertyConditionsOf(hint)) || hasCondition(conditionsOf(hint)))) return void pickFind(st, hint);
      pickRef.current = st;
      return void reply(PICK_ASK, { actions: ["취소"] });
    }
    if (query.type === "listedField") {
      try {
        const loaded = await loadListedPropertiesListForEntry();
        if (!loaded.ok) return void reply(SEARCH_FAILED);
        out = answerListedField(query, { items: loaded.items, myId });
      } catch {
        return void reply(SEARCH_FAILED);
      }
    } else if (query.type === "propertyFind") {
      try {
        const loaded = await loadListedPropertiesListForEntry();
        if (!loaded.ok) return void reply(SEARCH_FAILED);
        out = answerPropertyFind(query, { items: loaded.items, myId });
      } catch {
        return void reply(SEARCH_FAILED);
      }
    } else if (query.type === "customerField") {
      if (customers.loading) return void reply(SEARCH_LOADING);
      if (customers.failed) return void reply(SEARCH_FAILED);
      out = answerCustomerField(query, { customers: customers.items, myId });
    } else {
      if (schedules.loading) return void reply(BRIEF_LOADING);
      if (schedules.failed) return void reply(BRIEF_FAILED);
      const base = { items: await liveSchedules(now), customers: customers.items, today: scheduleDate(now), now, myId };
      out = query.type === "outingAddress" ? answerOutingAddress(query, base) : query.type === "scheduleField" ? answerScheduleField(query, base) : answerScheduleProperty(query, { ...base, last: lastValue.current });
    }
    if (out.memo) lastValue.current = out.memo;
    fill.current = out.fill ? { stage: out.fill.change ? "value" : "offer", offer: out.fill, at: Date.now() } : null;
    // 바꾸기 요청에서(칸이 비어 있어도) 새 값을 같은 말에서 읽었으면 값을 되묻지 않고 바로 확인으로 간다
    if (out.fill && out.inline !== undefined) return void fillStep(out.inline);
    reply(out.text, { actions: out.actions, calls: out.calls, search: out.search });
  };

  /** 방문 일정 만들기: 지금 상태에서 다음에 할 말을 정해 보여 준다. */
  const agendaNext = async (start: AssistantAgenda) => {
    let s = start;
    const finish = (next: AssistantAgenda, line: string, extra?: Pick<Message, "actions" | "customerPick" | "calls">, spoken?: string) => {
      agenda.current = next;
      reply(line, extra, spoken);
    };
    // 같은 이름의 등록 고객이 있는지 먼저 확인한다(없으면 말없이 직접 입력 고객으로 넘어간다). 질문을 했으면 true
    const checkCustomer = (): boolean => {
      if (!(agendaHasCustomer(s.draft.kind) && s.draft.guestName.trim() && !s.draft.customerId && !s.customerChecked)) return false;
      if (customers.loading) {
        finish(s, SEARCH_LOADING);
        return true;
      }
      const found = customers.failed ? [] : findCustomerMatches(s.draft.guestName, customers.items, myId);
      if (found.length === 0) {
        s = { ...s, customerChecked: true };
        return false;
      }
      s = { ...s, stage: "customer", candidates: found };
      if (found.length === 1) finish(s, `등록된 ${found[0]!.name} 고객이 있어요. 해당 리스트의 고객으로 일정을 만들까요?`, { customerPick: found, actions: ["리스트 고객으로", "신규 고객으로"] }, "등록된 같은 이름의 고객이 있어요. 해당 리스트의 고객으로 일정을 만들까요?");
      else finish(s, `같은 이름의 등록 고객이 ${found.length}명 있어요. 일정에 쓸 리스트 고객을 눌러 주세요. 리스트에 없는 사람이면 "신규 고객으로"를 눌러 주세요.`, { customerPick: found, actions: ["신규 고객으로"] }, `같은 이름의 등록 고객이 ${found.length}명 있어요. 일정에 쓸 고객을 눌러 주세요.`);
      return true;
    };
    if (checkCustomer()) return;
    // 비어 있는 필수 칸: AI를 쓰는 동안(4번 이내)은 남은 것을 한꺼번에, 그 뒤에는 하나씩 예시와 함께 묻는다
    const needs = requiredMissing(s);
    if (needs.length) {
      const key = needs.join("|");
      const base: AssistantAgenda = { ...s, stage: "collect", askKey: key, retries: s.askKey === key ? s.retries + 1 : 0 };
      const a = base.aiCalls < AGENDA_AI_MAX_CALLS ? askAll(base, needs) : askFor(base, needs[0]!);
      const next: AssistantAgenda = { ...base, asked: a.slot };
      const hasAny = next.draft.date || next.draft.time || next.draft.guestName || next.draft.customerId || next.draft.contactPhone || next.draft.dealType;
      return finish(next, hasAny ? `${agendaSummary(next)}\n${a.say}` : a.say, { actions: ["취소"] }, a.spoken);
    }
    if (s.asked || s.retries || s.askKey) s = { ...s, asked: null, retries: 0, askKey: "" };
    // 등록 고객과 매칭된 매물 중에 말한 주소가 있으면 그 매물을 쓴다
    if (s.prop?.address && !s.matched && (s.draft.kind !== "visit" || s.draft.customerId)) {
      try {
        const loaded = await loadListedPropertiesListForEntry();
        const customer = customers.items.find((c) => c.id === s.draft.customerId);
        const hit = loaded.ok ? matchedPropertyFor(s.prop.address, customer, loaded.items, myId, s.draft.kind !== "visit") : null;
        if (hit) s = fillDealFromMatched({ ...s, matched: hit });
      } catch {
        /* 못 찾으면 받은 내용으로 직접 입력 매물을 만든다 */
      }
    }
    // 임장: 등록 매물과 연결되고 번호를 말하지 않았으면 매물의 번호와 누구의 번호인지를 채운다
    if (s.draft.kind === "outing" && s.matched && !/\d{7,}/.test(s.draft.contactPhone ?? "")) {
      const first = visitContacts(s.matched)[0];
      if (first) {
        const role = (AGENDA_CONTACT_ROLES as readonly string[]).includes(first.label) ? (first.label as AgendaContactRole) : undefined;
        s = { ...s, draft: { ...s.draft, contactPhone: first.phone.replace(/\D/g, ""), contactRole: role } };
      }
    }
    const name = customers.items.find((c) => c.id === s.draft.customerId)?.name;
    const summary = agendaSummary(s, name);
    // 임장: 번호가 있는데 누구의 번호인지 모르면 한 번 묻는다
    if (s.draft.kind === "outing" && /\d{7,}/.test(s.draft.contactPhone ?? "") && !s.draft.contactRole && !s.roleDeclined) {
      s = { ...s, stage: "role" };
      const q = "이 번호는 누구의 번호인가요?";
      return finish(s, `${summary}\n${q}`, { actions: [...AGENDA_CONTACT_ROLES] }, q);
    }
    // 방문 매물을 한 건 받았으면 더 추가할지 묻는다
    if (s.draft.kind === "visit" && (s.prop || s.matched) && !s.moreDeclined && s.extra.length + 1 < MAX_SCHEDULE_PROPERTIES) {
      s = { ...s, stage: "propMore" };
      return finish(s, `${summary}\n추가할 매물이 더 있나요? 아니면 이대로 진행할까요?`, { actions: ["매물 추가", "이대로 진행"] }, "추가할 매물이 더 있나요? 아니면 이대로 진행할까요?");
    }
    // 방문은 방문 매물(준필수)을 입력할지 한 번 묻는다. 계약서·임장·기타는 추가 내용을 마무리 질문의 "추가 내용 알려줘"에서 한꺼번에 알려 준다.
    const offerKind = s.draft.kind === "visit" ? "방문 매물 정보" : s.draft.kind === "contract" || s.draft.kind === "balance" || s.draft.kind === "moveIn" || s.draft.kind === "outing" || s.draft.kind === "other" ? "" : "매물 주소";
    if (offerKind && !s.prop && !s.matched && !s.propDeclined) {
      s = { ...s, stage: "propOffer" };
      const q = `${offerKind}도 입력할까요? 아니면 이대로 일정을 만들까요?`;
      return finish(s, `${summary}\n${q}`, { actions: [offerKind === "매물 주소" ? "주소 입력" : "매물 입력", "이대로 만들기"] }, q);
    }
    s = { ...s, stage: "final" };
    // 잔금: 공동중개라고 했는데 업체 연락처가 없으면 알려 달라고 한다
    if (s.draft.kind === "balance" && s.draft.jointBrokerage && !/\d{7,}/.test(s.draft.jointBrokeragePhone ?? "")) {
      const q = "공동중개 업체 연락처를 알려주세요. 이대로 만들려면 \"일정 만들어 줘\"라고 말씀해 주세요.";
      return finish(s, `${summary}\n${q}`, { actions: ["일정 만들기"] }, q);
    }
    // 준필수가 메모만 남았으면 "추가 내용"이 아니라 메모할 내용이 있는지 묻는다
    const left = optionalMissing(s);
    if (left.length === 1 && left[0] === "메모") {
      const q = "이대로 일정을 만들까요? 추가 메모하실 내용이 있으신가요?";
      return finish(s, `${summary}\n${q}`, { actions: ["일정 만들기", "메모 추가"] }, q);
    }
    // 기타: 말한 내용을 업무명·메모로 나눠 적었으면 어디에 적었는지 알리고 더 추가할지 묻는다
    if (s.draft.kind === "other" && !left.length) {
      const q = `업무명은 '${s.draft.title.trim()}', 메모는 '${s.draft.notes.trim().replace(/\s*\n\s*/g, ", ")}'(으)로 적었어요. 더 추가할 내용이 있으면 메모로 말씀해 주세요. 없으면 일정 만들기를 눌러 주세요.`;
      return finish(s, `${summary}\n${q}`, { actions: ["일정 만들기"] }, q);
    }
    if (!left.length) return finish(s, `${summary}\n이대로 일정을 만들까요?`, { actions: ["일정 만들기"] }, "이대로 일정을 만들까요?");
    return finish(s, `${summary}\n이대로 일정을 만들까요? 추가 내용을 알려드릴까요?`, { actions: ["일정 만들기", "추가 내용 알려줘"] }, "이대로 일정을 만들까요? 추가 내용을 알려드릴까요?");
  };

  /** 만들기 직전 확인(지난 시간·같은 시간 일정)을 거쳐 저장한다. */
  const agendaCreate = async (start: AssistantAgenda, confirmed: { past?: boolean; clash?: boolean } = {}) => {
    let s = start;
    if (requiredMissing(s).length) return agendaNext(s);
    if (!confirmed.past && !s.pastOk && isPastAgenda(s.draft)) {
      s = { ...s, stage: "past" };
      agenda.current = s;
      return reply("이미 지난 시간이에요. 그래도 만들까요?", { actions: ["그래도 만들기", "시간 다시 말하기"] });
    }
    if (agendaBusy.current) return;
    agendaBusy.current = true;
    try {
      if (!confirmed.clash) {
        const clashes = await agendaClashes(s.draft);
        if (clashes === null) return reply("일정을 확인하지 못했어요. 잠시 뒤에 다시 말씀해 주세요.");
        if (clashes.length) {
          s = { ...s, stage: "conflict" };
          agenda.current = s;
          return reply("그 시간에 다른 일정이 있어요. 별도의 일정으로 추가할까요?", { actions: ["추가하기", "시간 바꾸기"] });
        }
      }
      const uid = myId;
      const visit = s.draft.kind === "visit";
      const entries = [...s.extra, { prop: s.prop, matched: s.matched }];
      const props = (
        await Promise.all(
          entries.map(async (e) => {
            if (e.matched) {
              const fresh = uid ? await loadPropertyDetail(e.matched.id, uid) : undefined;
              if (!fresh || fresh.contractCompleted) throw new Error("선택한 매물을 확인할 수 없어요.");
              return visit ? [{ ...applyListedToProperty(createId("prop"), fresh, ""), visitManualTime: false }] : [listedToScheduleProperty(fresh)];
            }
            return visit && e.prop?.address.trim() ? visitConvToProperties([{ id: createId("prop"), ...e.prop, address: e.prop.address, notes: e.prop.notes }]) : [];
          })
        )
      ).flat();
      // 방문 외에는 등록 매물이 없으면 말한 주소를 일정의 물건지로 저장한다
      const location = !visit && !s.matched ? s.prop?.address.trim() ?? "" : "";
      // 입주: 비서가 받은 거래·금액은 고객이 원하는 값이고, 물건지의 거래·금액은 연결된 매물 또는 말한 물건지 값이다
      const place = s.matched ?? s.prop;
      const base = s.draft.kind === "moveIn"
        ? {
            ...s.draft,
            customerDealType: s.draft.customerId ? undefined : s.draft.dealType,
            customerDeposit: s.draft.customerId ? undefined : s.draft.deposit,
            customerMonthlyRent: s.draft.customerId ? undefined : s.draft.monthlyRent,
            dealType: place?.dealType,
            deposit: place?.deposit,
            monthlyRent: place?.monthlyRent,
          }
        : s.draft;
      const saved = await saveAssistantAgenda({ ...base, location, propertyIds: props.map((p) => p.id) }, props);
      agenda.current = null;
      // 임장을 직접 말한 주소로 만들었으면 내 매물로도 등록할지 묻는다(등록 매물을 연결한 경우는 묻지 않는다)
      const offerAddress = s.draft.kind === "outing" && !s.matched ? s.prop?.address.trim() ?? "" : "";
      rememberTarget(saved.id);
      const showSchedule = [{ targetId: "schedules", label: "일정 보기", href: `/schedules/${saved.id}?from=schedules`, say: "일정 화면으로 이동했어요." }];
      if (offerAddress) {
        registerOffer.current = {
          address: offerAddress,
          phone: agendaContactToSave(base) ?? "",
          role: agendaContactRoleToSave(base),
        };
        reply("일정을 만들었어요. 내 매물에도 등록할까요?", { choices: showSchedule, actions: ["등록하기", "나중에"] });
        return;
      }
      reply("일정을 만들었어요. 일정 화면에서 확인할 수 있어요.", { choices: showSchedule });
    } catch (error) {
      reply(error instanceof Error && error.message ? error.message : "일정을 만들지 못했어요. 다시 말씀해 주세요.");
    } finally {
      agendaBusy.current = false;
    }
  };

  /**
   * 한 문장을 읽어 일정 내용에 합친다. 규칙이 먼저 읽고, 첫 문장이거나 규칙이 아무것도 못 읽었으면 AI 서비스에 보낸다.
   * AI 호출은 일정 1건당 AGENDA_AI_MAX_CALLS 번까지이고, 넘으면 규칙으로만 읽는다(못 읽은 말은 메모).
   */
  const readAgendaSentence = async (s: AssistantAgenda, spoken: string, first: boolean): Promise<AssistantAgenda> => {
    const now = new Date();
    const memoLeftover = !first && ["collect", "propInput", "final"].includes(s.stage);
    const rulesOnly = mergeVisitText(s, spoken, now, { memoLeftover });
    const changed = JSON.stringify([rulesOnly.draft, rulesOnly.prop]) !== JSON.stringify([s.draft, s.prop]);
    // 첫 문장은 항상, 이후에는 규칙이 못 읽었거나 필수가 아직 남았을 때(짧은 대답·버튼 말은 제외)
    // 단, "방문 일정 만들어줘"처럼 일정 종류와 만들기 말뿐이라 읽을 내용이 없는 첫 문장은 AI를 건너뛰고 바로 묻는다
    const wantsAi =
      spoken.trim().length >= 2 &&
      (first ? changed || agendaLeftover(spoken) !== "" : classifyAgendaReply(spoken) === "other" && (!changed || requiredMissing(rulesOnly).length > 0));
    if (!wantsAi || s.aiCalls >= AGENDA_AI_MAX_CALLS) return rulesOnly;
    const keyOf: Record<string, string> = { date: "date", time: "time", customer: "guestName", deal: "dealType", amount: "deposit", address: "address", title: "title" };
    const empty = requiredMissing(s).map((l) => (l === "날짜" ? "date" : l === "시간" ? "time" : l.startsWith("고객명") ? "guestName" : l === "거래 종류" ? "dealType" : l === "금액" ? "deposit" : l === "주소" ? "address" : "title"));
    const ai = await requestAgendaAi({ text: spoken, kind: s.draft.kind, today: scheduleDate(now), asked: s.asked ? keyOf[s.asked] : undefined, empty });
    return { ...mergeAiRead(s, ai, spoken, now, { memoLeftover }), aiCalls: s.aiCalls + 1 };
  };

  /** 처음 한 문장으로 일정 만들기를 시작한다. */
  const startAgenda = async (kind: ScheduleKind, spoken: string, aiUsed = false) => {
    agendaReading.current = true;
    try {
      // 종류를 AI로 정했으면 그 호출도 일정당 4회에 센다
      const base = newAssistantAgenda(kind);
      const s = await readAgendaSentence(aiUsed ? { ...base, aiCalls: 1 } : base, spoken, true);
      await agendaNext(s);
    } finally {
      agendaReading.current = false;
    }
  };

  /** 어떤 일정인지 되묻는다. 버튼으로 고르면 처음 말한 내용을 그대로 가지고 그 종류로 시작한다. */
  const askKind = (spoken: string, kinds: ScheduleKind[], aiUsed: boolean, say: string) => {
    kindPick.current = { spoken, kinds, aiUsed };
    reply(say, { actions: kinds.map((k) => SCHEDULE_LABEL[k]) });
  };

  /** 종류 말이 없는 만들기 문장: AI가 확신하면 그 종류로, 아니면 여섯 종류 중에서 고르게 한다. */
  const classifyAndStart = async (spoken: string) => {
    agendaReading.current = true;
    let picked: ScheduleKind | null = null;
    try {
      picked = await requestAgendaKindAi(spoken);
    } finally {
      agendaReading.current = false;
    }
    if (picked) return void startAgenda(picked, spoken, true);
    askKind(spoken, [...SCHEDULE_KINDS], true, "어떤 일정인지 잘 모르겠어요. 아래에서 골라 주세요.");
  };

  /** 규칙이 못 푼 일 문장: AI에게 작업 종류만 한 번 묻는다. 화면 이동이면 이동, 일정 만들기면 그 종류로 시작, 모르면 다시 말해 달라고 한다. */
  const runAiTask = async (spoken: string) => {
    // 한 작업 흐름에서 AI를 부르는 횟수는 일정 만들기와 같이 4회까지다(잡담·되묻기도 센다). 10분 넘게 쉬면 새 흐름이다
    const ep = aiEpisode.current;
    if (Date.now() - ep.at > 10 * 60_000) aiEpisode.current = { calls: 0, asked: 0, at: Date.now() };
    if (aiEpisode.current.calls >= AGENDA_AI_MAX_CALLS) {
      clarifyRef.current = false;
      countAssistantEvent("rule_ask");
      return void reply("여기까지 도와드렸어요. 필요한 작업을 아래 예시처럼 말씀해 주세요.", { actions: suggestActions(spoken) });
    }
    agendaReading.current = true;
    let answer: Awaited<ReturnType<typeof requestAssistantTaskAi>> = null;
    try {
      // 직전 대화 4줄을 함께 보내 "그거"·짧은 답을 이어서 읽게 한다(전화번호는 보내기 전에 가린다)
      const ctx = messages
        .filter((m) => m.text.trim())
        .slice(-4)
        .map((m) => `${m.who === "me" ? "사용자" : "비서"}: ${m.text}`);
      answer = await requestAssistantTaskAi(spoken, ctx, { left: AGENDA_AI_MAX_CALLS - aiEpisode.current.calls, asked: aiEpisode.current.asked });
    } finally {
      agendaReading.current = false;
    }
    aiEpisode.current = { ...aiEpisode.current, calls: aiEpisode.current.calls + 1, at: Date.now() };
    clarifyRef.current = false;
    countAssistantEvent(answer ? ("ask" in answer ? "ai_ask" : "chat" in answer ? "ai_chat" : "ai_task") : "ai_unknown");
    if (answer && "chat" in answer) {
      // 일과 관계없는 말에 AI가 짧게 답한다(사용자 말 길이에 맞춘 길이는 지시문이 정한다)
      return void reply(answer.chat.text);
    }
    if (answer && "ask" in answer) {
      // AI가 못 정했을 때: 되묻는 말과 고를 버튼(없으면 열린 질문). 버튼을 누르면 분명한 문장으로 처리된다
      const buttons = answer.ask.options.map((o) => assistantOptionText(o));
      aiEpisode.current = { ...aiEpisode.current, asked: aiEpisode.current.asked + 1 };
      clarifyRef.current = true;
      clarifyButtons.current = buttons;
      return void reply(answer.ask.text, { actions: buttons.length === 1 ? [...buttons, "아니요"] : buttons });
    }
    resetEpisode();
    const task = answer && "task" in answer ? answer.task : null;
    if (task?.type === "go") {
      const target = navTarget(task.id);
      if (target) return void go(target.say, target.href);
    }
    if (task?.type === "make") return void startAgenda(task.kind, spoken, true);
    if (task?.type === "do") {
      // AI는 하려는 일의 이름만 고른다. 대상 찾기·되묻기·한 번 더 확인은 이미 있는 단계가 맡는다
      switch (task.id) {
        case "edit":
          return void startEdit(spoken);
        case "done":
          return void startDone(spoken, false);
        case "restore":
          return void startDone(spoken, true);
        case "delete":
          return void startDelete(spoken);
        case "contract":
          return void startContract(spoken, false);
        case "chatRead":
          return void runChatRead();
        case "chatSend":
          return void startChatSend(spoken);
        case "alert":
          return void runAlertRead();
        case "value": {
          const query = parseValueQuestion(spoken);
          if (query) return void runValue(query);
          return void reply("어떤 값을 알려드릴까요? 이렇게 물어보세요.", { actions: [...VALUE_EXAMPLES] });
        }
        case "none":
          return void reply("알겠어요. 아무것도 바꾸지 않았어요.");
        case "help":
          return void reply(AI_HELP_TEXT, { lines: AI_EXAMPLES });
        case "query":
          return void reply("언제 일정을 알려드릴까요? 날짜와 함께 말씀해 주세요.", { actions: ["오늘 일정 알려줘", "내일 일정 알려줘", "이번 주 일정 알려줘"] });
        case "search":
          return void reply("누구(또는 어느 동네 매물)를 찾을까요? 이름이나 동네를 함께 말씀해 주세요. 예) 김철수 전화번호 알려줘", { actions: suggestActions(spoken) });
      }
    }
    reply("죄송해요, 어떤 작업을 원하시는지 정확히 알아듣지 못했어요. 다시 말씀해 주시겠어요? 이런 말씀을 해 보세요.", { actions: suggestActions(spoken) });
  };

  // ───── 일정 옮기기: 기존 일정을 찾고, 여러 개면 묻고, 바뀔 내용을 한 번 더 확인한 뒤 저장한다 ─────
  const customerOf = (s: Schedule) => (s.customerId ? customers.items.find((c) => c.id === s.customerId) : undefined);

  const editCancel = (say = "일정 옮기기를 취소했어요.") => {
    edit.current = null;
    reply(say);
  };

  /** 옮길 일정이 정해졌다: 바꿀 내용이 있으면 확인으로, 없으면 물어본다 */
  const editWithTarget = (target: Schedule, change: MoveChange) => {
    const st: EditState = { stage: "change", change, target };
    edit.current = st;
    if (moveChangeEmpty(change)) {
      return reply(`${describeSchedule(target, customerOf(target))}을 어떻게 바꿀까요? 날짜나 시간을 말씀해 주세요. 예) 내일 오후 4시로`, { actions: ["취소"] });
    }
    editResolve(st, undefined);
  };

  /** 바뀔 날짜·시간을 정해 "이대로 옮길까요?"를 묻는다 */
  const editResolve = (st: EditState, ampm?: "오전" | "오후") => {
    const target = st.target!;
    const r = resolveMove(target, st.change, ampm);
    if ("needAmPm" in r) {
      edit.current = { ...st, stage: "ampm" };
      const { hour, minute } = r.needAmPm;
      const clock = `${hour}시${minute ? ` ${minute}분` : ""}`;
      return reply(`오전 ${clock}인가요, 오후 ${clock}인가요?`, { actions: [`오전 ${clock}`, `오후 ${clock}`, "취소"] });
    }
    if ("error" in r) {
      edit.current = { ...st, stage: "change", change: {} };
      return reply(r.error, { actions: ["취소"] });
    }
    if (r.date === target.visitDate && r.time === (target.visitTime ?? "")) {
      edit.current = { ...st, stage: "change", change: {} };
      return reply("이미 그 날짜와 시간이에요. 다른 날짜나 시간을 말씀해 주세요.", { actions: ["취소"] });
    }
    // 같은 시간에 다른 일정이 있으면 확인 질문에서 바로 알려 준다
    const clashes = agendaConflicts(schedules.items, r, target.id);
    const move = `${describeSchedule(target, customerOf(target))}을 ${describeWhen(r)}로 옮길까요?`;
    if (clashes.length) {
      edit.current = { ...st, stage: "confirm", to: r, clashWarned: true };
      const names = clashes.map((c) => describeSchedule(c, customerOf(c)).replace(/^\S+ \S+ \S+ /, "")).join(", ");
      return reply(`그 시간에 다른 일정이 있어요. ${names}. ${move}`, { actions: ["그래도 옮기기", "시간 다시 말하기", "취소"] });
    }
    edit.current = { ...st, stage: "confirm", to: r, clashWarned: false };
    reply(move, { actions: ["옮기기", "취소"] });
  };

  /** 말한 단서로 옮길 일정을 찾는다. 하나면 진행, 여러 개면 고르게 하고, 없으면 다시 말하게 한다 */
  const editFind = (target: MoveTarget, change: MoveChange) => {
    const found = findMoveTargets(schedules.items, customers.items, myId, target, new Date());
    if (!found.hasCriteria) {
      edit.current = { stage: "target", change };
      return reply("어느 일정을 바꿀까요? 날짜나 시간, 이름을 말씀해 주세요. 예) 내일 오전 9시 김철수 방문", { actions: ["취소"] });
    }
    if (found.editable.length === 0) {
      if (found.sharedOnly) {
        edit.current = null;
        return reply("공유된 일정이에요. 공유된 일정은 일정 화면에서 직접 고쳐 주세요.");
      }
      edit.current = { stage: "target", change };
      return reply("말씀하신 일정을 찾지 못했어요. 날짜나 시간, 이름을 다시 말씀해 주세요.", { actions: ["취소"] });
    }
    if (found.editable.length === 1) return editWithTarget(found.editable[0]!, change);
    const labels = pickLabels(found.editable, customers.items);
    edit.current = { stage: "pick", change, cands: found.editable, labels };
    const spoken = `맞는 일정이 ${found.editable.length}건 있어요. ${labels.join(", ")}. 어느 일정인가요?`;
    reply(`맞는 일정이 ${found.editable.length}건 있어요. 어느 일정을 바꿀까요?`, { actions: [...labels, "취소"] }, spoken);
  };

  /** "4시로 바꿔줘"처럼 처음 한 문장으로 일정 옮기기를 시작한다 */
  const startEdit = (spoken: string) => {
    if (schedules.loading) return reply(BRIEF_LOADING);
    if (schedules.failed) return reply(BRIEF_FAILED);
    const req = parseMoveRequest(spoken, new Date());
    if (req.unsupported) {
      return reply("일정에서 바꿀 수 있는 것은 날짜와 시간이에요. 장소·고객·금액·메모는 일정 화면에서 직접 고쳐 주세요.", { actions: ["일정 화면 열어줘"] });
    }
    // "그거 4시로 바꿔줘": 방금 다룬 일정이 있으면 그 일정으로(한 번 더 확인은 그대로 거친다)
    const recent = recentSchedule(spoken);
    if (recent) return editWithTarget(recent, req.change);
    editFind(req.target, req.change);
  };

  /** 확인을 받은 뒤 같은 시간 일정과 지난 시간을 확인하고 저장한다 */
  const editSave = async (st: EditState, ok: { past?: boolean; clash?: boolean } = {}) => {
    const target = st.target!;
    const to = st.to!;
    const now = new Date();
    if (isLockedSchedule(target, now)) {
      edit.current = null;
      return reply(LOCKED_SCHEDULE_MESSAGE);
    }
    if (!ok.past && !st.pastOk && isPastAgenda({ date: to.date, time: to.time }, now)) {
      edit.current = { ...st, stage: "past" };
      return reply("이미 지난 시간이에요. 그래도 옮길까요?", { actions: ["그래도 옮기기", "시간 다시 말하기", "취소"] });
    }
    if (editBusy.current) return;
    editBusy.current = true;
    try {
      if (!ok.clash) {
        const list = await loadSchedulesList();
        if (!list.ok) return reply("일정을 확인하지 못했어요. 잠시 뒤에 다시 말씀해 주세요.");
        const clashes = agendaConflicts(list.items, to, target.id);
        if (clashes.length) {
          edit.current = { ...st, stage: "clash", pastOk: true };
          const names = clashes.map((c) => describeSchedule(c, customerOf(c)).replace(/^\S+ \S+ \S+ /, "")).join(", ");
          return reply(`그 시간에 다른 일정이 있어요. ${names}. 그래도 옮길까요?`, { actions: ["그래도 옮기기", "시간 다시 말하기", "취소"] });
        }
      }
      const moved = movedSchedule(target, to, now);
      await upsertSchedule(moved, undefined, target);
      edit.current = null;
      rememberTarget(moved.id);
      reply(`일정을 옮겼어요. ${describeSchedule(moved, customerOf(moved))}이에요.`, { choices: [seeSchedule(moved.id)] });
    } catch (e) {
      edit.current = null;
      reply(e instanceof Error && e.message ? `일정을 옮기지 못했어요. ${e.message}` : "일정을 옮기지 못했어요. 일정 화면에서 확인해 주세요.");
    } finally {
      editBusy.current = false;
    }
  };

  // ───── 일정 완료·복구: 그 일정만 완료로 바꾸거나 되돌린다(고객·매물은 건드리지 않는다) ─────
  const doneConfirm = (mode: "done" | "restore" | "delete", target: Schedule) => {
    if (mode === "restore" && scheduleKindOf(target) === "visit") {
      edit.current = null;
      return reply("방문 일정은 완료를 되돌릴 수 없어요. 필요하면 새 일정으로 만들어 주세요.");
    }
    if (mode === "delete" && isLockedSchedule(target)) {
      edit.current = null;
      return reply(LOCKED_SCHEDULE_MESSAGE);
    }
    edit.current = { stage: "confirm", change: {}, target, mode };
    const what = describeSchedule(target, customerOf(target));
    if (mode === "delete") {
      return reply(`${what}을 삭제할까요? 삭제하면 되돌릴 수 없어요.`, { actions: ["삭제하기", "취소"] });
    }
    reply(mode === "done" ? `${what}을 완료로 바꿀까요?` : `${what}의 완료를 되돌릴까요?`, { actions: [mode === "done" ? "완료하기" : "되돌리기", "취소"] });
  };

  const doneFind = (target: MoveTarget, mode: "done" | "restore" | "delete") => {
    const found = findMoveTargets(schedules.items, customers.items, myId, target, new Date(), mode);
    const word = mode === "done" ? "완료할" : mode === "delete" ? "삭제할" : "되돌릴";
    if (!found.hasCriteria) {
      edit.current = { stage: "target", change: {}, mode };
      return reply(`어느 일정을 ${word} 건가요? 날짜나 시간, 이름을 말씀해 주세요. 예) 어제 오전 9시 김철수 방문`, { actions: ["취소"] });
    }
    if (found.editable.length === 0) {
      if (found.sharedOnly) {
        edit.current = null;
        return reply("공유된 일정이에요. 공유된 일정은 일정 화면에서 직접 해 주세요.");
      }
      edit.current = { stage: "target", change: {}, mode };
      return reply(mode === "restore" ? "완료된 일정 중에서 찾지 못했어요. 날짜나 시간, 이름을 다시 말씀해 주세요." : mode === "delete" ? "삭제할 일정을 찾지 못했어요. 날짜나 시간, 이름을 다시 말씀해 주세요." : "완료할 일정을 찾지 못했어요. 날짜나 시간, 이름을 다시 말씀해 주세요.", { actions: ["취소"] });
    }
    if (found.editable.length === 1) return doneConfirm(mode, found.editable[0]!);
    const labels = pickLabels(found.editable, customers.items);
    edit.current = { stage: "pick", change: {}, cands: found.editable, labels, mode };
    reply(`맞는 일정이 ${found.editable.length}건 있어요. 어느 일정인가요?`, { actions: [...labels, "취소"] }, `맞는 일정이 ${found.editable.length}건 있어요. ${labels.join(", ")}. 어느 일정인가요?`);
  };

  const startDone = (spoken: string, restore: boolean) => {
    if (schedules.loading) return reply(BRIEF_LOADING);
    if (schedules.failed) return reply(BRIEF_FAILED);
    const recent = recentSchedule(spoken);
    if (recent) return doneConfirm(restore ? "restore" : "done", recent);
    doneFind(parseMoveTarget(spoken, new Date()), restore ? "restore" : "done");
  };

  const startDelete = (spoken: string) => {
    if (schedules.loading) return reply(BRIEF_LOADING);
    if (schedules.failed) return reply(BRIEF_FAILED);
    const recent = recentSchedule(spoken);
    if (recent) return doneConfirm("delete", recent);
    doneFind(parseMoveTarget(spoken, new Date()), "delete");
  };

  const doneSave = async (st: EditState) => {
    const target = st.target!;
    if (editBusy.current) return;
    editBusy.current = true;
    try {
      if (st.mode === "delete") {
        await deleteSchedule(target.id);
        edit.current = null;
        return reply(`일정을 삭제했어요. ${describeSchedule(target, customerOf(target))}이에요.`);
      }
      const next = completedSchedule(target, st.mode === "done", new Date());
      await upsertSchedule(next, undefined, target);
      edit.current = null;
      rememberTarget(next.id);
      reply(st.mode === "done" ? `일정을 완료로 바꿨어요. ${describeSchedule(next, customerOf(next))}이에요.` : `일정의 완료를 되돌렸어요. ${describeSchedule(next, customerOf(next))}이에요.`, { choices: [seeSchedule(next.id)] });
    } catch (e) {
      edit.current = null;
      reply(e instanceof Error && e.message ? `바꾸지 못했어요. ${e.message}` : "바꾸지 못했어요. 일정 화면에서 확인해 주세요.");
    } finally {
      editBusy.current = false;
    }
  };

  const handleDone = (st: EditState, spoken: string) => {
    const kind = classifyAgendaReply(spoken);
    const mode = st.mode!;
    if (kind === "cancel" || /^(?:안\s*할래|그만)/.test(spoken.trim())) return editCancel("알겠어요. 바꾸지 않을게요.");
    switch (st.stage) {
      case "target":
        return doneFind(parseMoveTarget(spoken, new Date()), mode);
      case "pick": {
        const idx = pickIndex(spoken, st.labels ?? []);
        if (idx < 0) return reply("몇 번 일정인지 눌러 주시거나 번호로 말씀해 주세요. 예) 1번", { actions: [...(st.labels ?? []), "취소"] });
        return doneConfirm(mode, st.cands![idx]!);
      }
      default:
        // 지우는 일은 "삭제하기"라고 말하거나 버튼을 눌렀을 때만 한다("네"·"응"은 지우지 않는다)
        if (mode === "delete") {
          if (/^(?:삭제하기|삭제\s*해\s*줘|삭제|지워\s*줘)[.!\s]*$/.test(spoken.trim())) return void doneSave(st);
          if (kind === "no") return editCancel("알겠어요. 삭제하지 않을게요.");
          return reply("삭제하려면 '삭제하기', 그만두려면 '취소'라고 말씀해 주세요.", { actions: ["삭제하기", "취소"] });
        }
        if (kind === "yes" || kind === "complete" || /^(?:완료하기|되돌리기|복구하기|완료해\s*줘|복구해\s*줘|그대로)[.!\s]*$/.test(spoken.trim())) return void doneSave(st);
        if (kind === "no") return editCancel("알겠어요. 바꾸지 않을게요.");
        return reply(mode === "done" ? "이대로 완료할까요? '완료하기' 또는 '취소'라고 말씀해 주세요." : "이대로 되돌릴까요? '되돌리기' 또는 '취소'라고 말씀해 주세요.", { actions: [mode === "done" ? "완료하기" : "되돌리기", "취소"] });
    }
  };

  // ───── 채팅·알림 읽기, 채팅 보내기 ─────
  /** 채팅 목록을 불러온다. 실패하면 안내하고 null */
  const loadChatThreads = async (): Promise<InquiryThread[] | null> => {
    const r = await listThreads();
    if (!r.ok) {
      reply(r.status === 401 ? "로그인이 필요해요." : "채팅을 불러오지 못했어요. 채팅 화면에서 확인해 주세요.");
      return null;
    }
    return r.threads;
  };

  /** 채팅 읽기: 안 읽은 대화의 상대 이름과 마지막 말을 말해 준다(읽음 처리는 하지 않는다. 전화번호는 말하지 않는다) */
  const runChatRead = async () => {
    agendaReading.current = true;
    try {
      const threads = await loadChatThreads();
      if (!threads) return;
      const r = chatReadText(threads);
      reply(r.text, { actions: ["채팅 열어줘"] }, r.spoken);
    } finally {
      agendaReading.current = false;
    }
  };

  /** 알림 읽기: 알림 상태의 개수와 읽지 않은 문의 수만 말한다(읽음·확인 처리는 하지 않는다) */
  const runAlertRead = async () => {
    agendaReading.current = true;
    try {
      const r = await loadUnread();
      reply(alertReadText(getTeamAlertsSnapshot(), r.ok ? r.unread.total : null), { actions: ["채팅 열어줘", "고객 목록 보여줘", "매물 목록 보여줘"] });
    } finally {
      agendaReading.current = false;
    }
  };

  const chatCancel = (say = "알겠어요. 보내지 않을게요.") => {
    chatSend.current = null;
    reply(say);
  };

  /** 보낼 글을 한 번 더 보여 주고(소리로도 다시 읽는다) "보내기"를 기다린다 */
  const chatConfirm = (st: ChatSendState, thread: InquiryThread, body: string) => {
    chatSend.current = { ...st, stage: "confirm", thread, body };
    const name = threadName(thread);
    reply(`${name}에게 이렇게 보낼까요?\n“${body}”`, { actions: ["보내기", "다시 쓰기", "취소"] }, `${name}에게 이렇게 보낼까요? ${body}. 보내려면 보내기라고 말씀해 주세요.`);
  };

  const chatWithThread = (st: ChatSendState, thread: InquiryThread, body: string) => {
    if (body) return chatConfirm(st, thread, body);
    chatSend.current = { ...st, stage: "body", thread };
    reply(`${threadName(thread)}에게 보낼 내용을 말씀해 주세요.`, { actions: ["취소"] });
  };

  const chatFind = (st: ChatSendState, recipient: string, body: string) => {
    const found = findChatTargets(st.threads, recipient);
    if (found.open.length === 0) {
      if (recipient && found.closedOnly) {
        chatSend.current = null;
        return reply("거래가 끝난 문의라 새 글을 보낼 수 없어요.");
      }
      if (recipient) {
        chatSend.current = { ...st, stage: "who" };
        return reply("말씀하신 상대의 채팅을 찾지 못했어요. 업체 이름을 다시 말씀해 주세요.", { actions: ["취소"] });
      }
      chatSend.current = null;
      return reply("보낼 수 있는 채팅이 없어요. 새 채팅은 매물 상세 화면의 문의하기에서 시작해요.");
    }
    if (found.open.length === 1) return chatWithThread(st, found.open[0]!, body);
    const labels = chatPickLabels(found.open);
    chatSend.current = { ...st, stage: "pick", cands: found.open, labels, body };
    reply("누구에게 보낼까요?", { actions: [...labels, "취소"] }, `누구에게 보낼까요? ${labels.join(", ")}`);
  };

  const startChatSend = async (spoken: string) => {
    agendaReading.current = true;
    let threads: InquiryThread[] | null = null;
    try {
      threads = await loadChatThreads();
    } finally {
      agendaReading.current = false;
    }
    if (!threads) return;
    const req = parseChatSend(spoken);
    chatFind({ stage: "who", threads }, req.recipient, req.body);
  };

  const chatDoSend = async (st: ChatSendState) => {
    if (chatBusy.current) return;
    chatBusy.current = true;
    try {
      const r = await sendInquiryMessage(st.thread!.threadId, st.body!, newRequestId());
      chatSend.current = null;
      reply(r.ok ? `${threadName(st.thread!)}에게 보냈어요.` : `보내지 못했어요. ${r.message}`);
    } catch {
      chatSend.current = null;
      reply("보내지 못했어요. 채팅 화면에서 확인해 주세요.");
    } finally {
      chatBusy.current = false;
    }
  };

  const handleChatSend = (spoken: string) => {
    const st = chatSend.current!;
    const kind = classifyAgendaReply(spoken);
    if (kind === "cancel" || /^(?:안\s*할래|그만|보내지\s*마)/.test(spoken.trim())) return chatCancel();
    switch (st.stage) {
      case "who": {
        const req = parseChatSend(spoken);
        return chatFind(st, req.recipient || spoken.trim(), req.body);
      }
      case "pick": {
        const idx = pickIndex(spoken, st.labels ?? []);
        if (idx < 0) return reply("몇 번인지 눌러 주시거나 번호로 말씀해 주세요. 예) 1번", { actions: [...(st.labels ?? []), "취소"] });
        return chatWithThread(st, st.cands![idx]!, st.body ?? "");
      }
      case "body": {
        const body = cleanChatBody(spoken);
        if (!body) return reply("보낼 내용을 말씀해 주세요.", { actions: ["취소"] });
        return chatConfirm(st, st.thread!, body);
      }
      default:
        // 보내는 일은 "보내기"라고 말하거나 버튼을 눌렀을 때만 한다("네"·"응"은 보내지 않는다)
        if (/^(?:보내기|보내\s*줘|전송하기|전송\s*해\s*줘|전송)[.!\s]*$/.test(spoken.trim())) return void chatDoSend(st);
        if (/^(?:다시\s*쓰기|다시\s*쓸래|다시\s*말할래|수정)[.!\s]*$/.test(spoken.trim()) || kind === "no") {
          chatSend.current = { ...st, stage: "body" };
          return reply(`${threadName(st.thread!)}에게 보낼 내용을 다시 말씀해 주세요.`, { actions: ["취소"] });
        }
        return reply("보내려면 '보내기', 고치려면 '다시 쓰기', 그만두려면 '취소'라고 말씀해 주세요.", { actions: ["보내기", "다시 쓰기", "취소"] });
    }
  };

  // ───── 고객·매물 계약완료: 대상을 찾고, 여러 명이면 묻고, 한 번 더 확인한 뒤 카드의 계약완료와 같은 방식으로 저장한다 ─────
  const contractConfirm = (st: ContractState, entry: ContractEntry) => {
    if (st.restore) {
      // 복구는 카드의 "복구/수정"처럼 상세 화면에서 내용을 확인하고 저장해야 한다
      contract.current = null;
      return go(`${entry.label}의 계약완료 복구는 내용을 확인하고 저장해야 해요. 해당 화면을 열게요.`, entry.restoreHref);
    }
    contract.current = { ...st, stage: "confirm", chosen: entry };
    const warn = completeShareWarning((entry.customer ?? entry.property)!);
    reply(`${entry.label}을(를) 계약완료로 바꿀까요? 비공유 목록 하단으로 이동해요.${warn ? ` ${warn}.` : ""}`, { actions: ["계약완료하기", "취소"] });
  };

  const contractFind = async (target: ContractTarget, words: string[], restore: boolean) => {
    const word = restore ? "계약완료를 되돌릴" : "계약완료로 바꿀";
    if (words.length === 0) {
      contract.current = { stage: "target", restore, target };
      return reply(`누구(어느 매물)를 ${word} 건가요? 이름이나 주소를 말씀해 주세요. 예) 김철수, 성내동 매물`, { actions: ["취소"] });
    }
    let properties: ListedProperty[] = [];
    if (target !== "property") {
      if (customers.loading) return reply(SEARCH_LOADING);
      if (customers.failed) return reply(SEARCH_FAILED);
    }
    if (target !== "customer") {
      try {
        const loaded = await loadListedPropertiesListForEntry();
        if (!loaded.ok) return reply(SEARCH_FAILED);
        properties = loaded.items;
      } catch {
        return reply(SEARCH_FAILED);
      }
    }
    const found = findContractTargets({ customers: target === "property" ? [] : customers.items, properties, target, words, myId, restore });
    if (found.entries.length === 0) {
      contract.current = { stage: "target", restore, target };
      if (found.alreadyDone) return reply("이미 계약완료예요. 되돌리려면 '복구해줘'라고 말씀해 주세요.", { actions: ["취소"] });
      if (found.blocked) {
        contract.current = null;
        return reply(restore ? "계약완료 항목이 아니거나, 팀원이 등록하거나 공유받은 항목이에요. 목록 화면에서 확인해 주세요." : "팀원이 등록했거나 공유받은 항목이에요. 계약완료는 등록한 사람만 할 수 있어요. 목록 화면에서 확인해 주세요.");
      }
      return reply("말씀하신 고객이나 매물을 찾지 못했어요. 이름이나 주소를 다시 말씀해 주세요.", { actions: ["취소"] });
    }
    const st: ContractState = { stage: "target", restore, target };
    if (found.entries.length === 1) return contractConfirm(st, found.entries[0]!);
    const labels = contractLabels(found.entries);
    contract.current = { ...st, stage: "pick", cands: found.entries, labels };
    reply(`맞는 항목이 ${found.entries.length}건 있어요. 어느 쪽인가요?`, { actions: [...labels, "취소"] }, `맞는 항목이 ${found.entries.length}건 있어요. ${labels.join(", ")}. 어느 쪽인가요?`);
  };

  const startContract = (spoken: string, restore: boolean) => {
    const req = parseContractRequest(spoken);
    void contractFind(req.target, req.words, restore);
  };

  const contractSave = async (st: ContractState) => {
    const entry = st.chosen!;
    if (contractBusy.current) return;
    contractBusy.current = true;
    try {
      if (entry.kind === "customer") await completeCustomerContract(entry.id);
      else await completeListedPropertyContract(entry.id);
      contract.current = null;
      reply(`${entry.label}을(를) 계약완료로 바꿨어요.`, {
        choices: [
          entry.kind === "customer"
            ? { targetId: "customers", label: "고객 보기", href: `/customers/${entry.id}`, say: "고객 화면으로 이동했어요." }
            : { targetId: "properties", label: "매물 보기", href: `/properties/${entry.id}`, say: "매물 화면으로 이동했어요." },
        ],
      });
    } catch (e) {
      contract.current = null;
      reply(e instanceof Error && e.message ? `바꾸지 못했어요. ${e.message}` : "바꾸지 못했어요. 목록 화면에서 확인해 주세요.");
    } finally {
      contractBusy.current = false;
    }
  };

  const handleContract = (spoken: string) => {
    const st = contract.current!;
    const kind = classifyAgendaReply(spoken);
    if (kind === "cancel" || /^(?:안\s*할래|그만)/.test(spoken.trim())) {
      contract.current = null;
      return reply("알겠어요. 바꾸지 않을게요.");
    }
    switch (st.stage) {
      case "target": {
        const req = parseContractRequest(spoken);
        return void contractFind(st.target === "both" ? req.target : st.target, req.words, st.restore);
      }
      case "pick": {
        const idx = pickIndex(spoken, st.labels ?? []);
        if (idx < 0) return reply("몇 번인지 눌러 주시거나 번호로 말씀해 주세요. 예) 1번", { actions: [...(st.labels ?? []), "취소"] });
        return contractConfirm(st, st.cands![idx]!);
      }
      default:
        if (kind === "yes" || kind === "complete" || /^(?:계약완료\s*하기|계약완료\s*해\s*줘|그대로)[.!\s]*$/.test(spoken.trim())) return void contractSave(st);
        if (kind === "no") {
          contract.current = null;
          return reply("알겠어요. 바꾸지 않을게요.");
        }
        return reply("이대로 계약완료로 바꿀까요? '계약완료하기' 또는 '취소'라고 말씀해 주세요.", { actions: ["계약완료하기", "취소"] });
    }
  };

  /** 일정 옮기기 대화 중의 말 */
  const handleEdit = (spoken: string) => {
    const st = edit.current!;
    if (st.mode) return handleDone(st, spoken);
    const kind = classifyAgendaReply(spoken);
    if (kind === "cancel" || /^(?:안\s*할래|그만)/.test(spoken.trim())) return editCancel();
    const now = new Date();
    switch (st.stage) {
      case "target":
        return editFind(parseMoveTarget(spoken, now), st.change);
      case "pick": {
        const idx = pickIndex(spoken, st.labels ?? []);
        if (idx < 0) return reply("몇 번 일정인지 눌러 주시거나 번호로 말씀해 주세요. 예) 1번", { actions: [...(st.labels ?? []), "취소"] });
        return editWithTarget(st.cands![idx]!, st.change);
      }
      case "change": {
        const change = parseMoveChange(spoken, now);
        if (moveChangeEmpty(change)) return reply("바꿀 날짜나 시간을 말씀해 주세요. 예) 내일 오후 4시로, 한 시간 미뤄줘", { actions: ["취소"] });
        return editResolve({ ...st, change }, undefined);
      }
      case "ampm": {
        const pm = /오후|pm/i.test(spoken);
        const am = /오전|am/i.test(spoken);
        if (pm === am) {
          const change = parseMoveChange(spoken, now);
          return moveChangeEmpty(change) ? reply("오전인지 오후인지 눌러 주세요.", { actions: ["오전", "오후", "취소"] }) : editResolve({ ...st, change }, undefined);
        }
        return editResolve(st, pm ? "오후" : "오전");
      }
      case "confirm": {
        if (kind === "yes" || kind === "complete" || /^(?:그래도\s*)?(?:옮기기|바꾸기|변경하기|옮겨\s*줘|바꿔\s*줘|그대로)[.!\s]*$/.test(spoken.trim())) return void editSave(st, { clash: st.clashWarned });
        if (kind === "no") return editCancel("알겠어요. 일정을 옮기지 않을게요.");
        const change = parseMoveChange(spoken, now);
        if (!moveChangeEmpty(change)) return editResolve({ ...st, change: mergeMoveChange(st.change, change) }, undefined);
        return reply("이대로 옮길까요? '옮기기' 또는 '취소'라고 말씀해 주세요.", { actions: ["옮기기", "취소"] });
      }
      case "past":
      case "clash": {
        if (kind === "yes" || kind === "complete" || /^그래도\s*옮기기/.test(spoken.trim())) return void editSave(st, { past: true, clash: st.stage === "clash" });
        if (kind === "no") return editCancel("알겠어요. 일정을 옮기지 않을게요.");
        edit.current = { ...st, stage: "change", change: {}, pastOk: false };
        const change = parseMoveChange(spoken, now);
        if (!moveChangeEmpty(change)) return editResolve({ ...st, change: mergeMoveChange(st.change, change), pastOk: false }, undefined);
        return reply("바꿀 날짜나 시간을 말씀해 주세요.", { actions: ["취소"] });
      }
    }
  };

  const linkCustomer = (s: AssistantAgenda, c: Customer) => {
    void agendaNext({ ...s, draft: { ...s.draft, customerId: c.id, guestName: "" }, customerChecked: true, candidates: [] });
  };

  /** 일정 만들기 대화 중의 말. 질문에 대한 짧은 대답이면 그 질문의 답으로, 아니면 내용으로 읽어 칸을 채운다. */
  const handleAgenda = (spoken: string) => {
    const s = agenda.current!;
    const kind = classifyAgendaReply(spoken);
    if (kind === "cancel") {
      agenda.current = null;
      reply("일정 만들기를 취소했어요.");
      return;
    }
    const fill = () => {
      agendaReading.current = true;
      void readAgendaSentence(s, spoken, false)
        .then((next) => agendaNext(next))
        .finally(() => {
          agendaReading.current = false;
        });
    };
    switch (s.stage) {
      case "customer":
        if ((kind === "load" || kind === "yes") && s.candidates.length === 1) return linkCustomer(s, s.candidates[0]!);
        if (kind === "load" || kind === "yes") return reply("불러올 고객을 눌러 주세요.", { customerPick: s.candidates });
        if (kind === "newInput" || kind === "no") return void agendaNext({ ...s, customerChecked: true, candidates: [] });
        return fill();
      case "propOffer":
        if (kind === "yes" || /^(?:매물|주소)\s*입력/.test(spoken.trim())) {
          agenda.current = { ...s, stage: "propInput" };
          return reply(s.draft.kind === "visit" ? "방문 매물 정보를 말씀해 주세요. 주소, 거래 종류, 금액, 유형, 메모를 말씀하시면 돼요." : "매물 주소를 말씀해 주세요. 거래 종류와 금액도 함께 말씀하셔도 돼요.");
        }
        if (kind === "complete") return void agendaCreate({ ...s, propDeclined: true });
        if (kind === "no") return void agendaNext({ ...s, propDeclined: true });
        return fill();
      case "propMore":
        if (kind === "yes" || /^매물\s*추가/.test(spoken.trim())) {
          agenda.current = { ...s, extra: [...s.extra, { prop: s.prop, matched: s.matched }], prop: null, matched: null, moreDeclined: false, stage: "propInput" };
          return reply("추가할 매물 정보를 말씀해 주세요. 주소, 거래 종류, 금액, 유형, 메모를 말씀하시면 돼요.");
        }
        if (kind === "no" || kind === "complete" || /^이대로\s*진행/.test(spoken.trim())) return void agendaNext({ ...s, moreDeclined: true });
        return fill();
      case "role": {
        const role = parseContactRole(spoken);
        if (role) return void agendaNext({ ...s, draft: { ...s.draft, contactRole: role } });
        if (kind === "no" || /모르|건너|패스|괜찮|상관/.test(spoken)) {
          // 모르겠다고 하면 임차인 번호로 등록한다고 알리고 그렇게 저장한다
          reply("모르시면 임차인 번호로 등록할게요.");
          return void agendaNext({ ...s, roleDeclined: true, draft: { ...s.draft, contactRole: "임차인" } });
        }
        // "주인 번호"처럼 애매하면 임대인인지 매도인인지 다시 묻는다
        if (/주인|소유주|오너|사장|사모님|어르신|관리인|관리소장|관리실/.test(spoken)) return reply("임대인 번호인가요, 매도인 번호인가요?", { actions: ["임대인", "매도인"] });
        return fill();
      }
      case "propInput":
        if (kind === "no") return void agendaNext({ ...s, propDeclined: true });
        return fill();
      case "final": {
        // 메모만 남은 마무리 질문("추가 메모하실 내용이 있으신가요?")에서는 "네"가 메모를 말하겠다는 뜻이고 "아니요"가 이대로 만들기다
        const left = optionalMissing(s);
        if (left.length === 1 && left[0] === "메모") {
          if (kind === "complete" || kind === "no") return void agendaCreate(s);
          if (kind === "yes" || /^메모\s*(?:추가|입력|할게(?:요)?|있어(?:요)?)[.!\s]*$/.test(spoken.trim())) {
            agenda.current = s;
            return reply("메모할 내용을 말씀해 주세요.");
          }
        }
        if (kind === "complete" || kind === "yes") return void agendaCreate(s);
        // 기타: 더 추가할 내용이 있으면 말하라는 질문에 "아니요"는 이대로 만들기다
        if (kind === "no" && s.draft.kind === "other" && !optionalMissing(s).length) return void agendaCreate(s);
        if (kind === "missing") {
          const left = optionalMissing(s);
          agenda.current = s;
          return reply(
            left.length ? `추가할 수 있는 내용은 ${left.join(", ")}이에요. 채울 내용을 말씀해 주세요. 이대로 만들려면 "일정 만들어 줘"라고 말씀해 주세요.` : "추가할 내용이 없어요. 이대로 일정을 만들까요?",
            { actions: ["일정 만들기"] }
          );
        }
        if (kind === "no") return reply("고치거나 추가할 내용을 말씀해 주세요.");
        return fill();
      }
      case "past":
        if (kind === "complete" || kind === "yes" || /^그래도\s*만들기/.test(spoken.trim())) return void agendaCreate({ ...s, pastOk: true }, { past: true });
        return void agendaNext({ ...s, draft: { ...s.draft, date: "", time: "" }, pastOk: false });
      case "conflict":
        if (kind === "addSeparate" || kind === "yes" || kind === "complete") return void agendaCreate(s, { clash: true, past: true });
        return void agendaNext({ ...s, draft: { ...s.draft, time: "" } });
      default:
        if (kind === "complete") return void agendaNext(s);
        return fill();
    }
  };

  function handle(spoken: string) {
    push("me", spoken);
    if (agendaReading.current) return;
    if (kindPick.current) {
      const wait = kindPick.current;
      kindPick.current = null;
      const answered = wait.kinds.find((k) => spoken.trim() === SCHEDULE_LABEL[k] || spoken.trim() === SCHEDULE_SHORT_LABEL[k]) ?? agendaKindsFromText(spoken).find((k) => wait.kinds.includes(k));
      if (answered) {
        void startAgenda(answered, wait.spoken, wait.aiUsed);
        return;
      }
      if (/취소|그만|아니|됐/.test(spoken)) {
        reply("일정 만들기를 취소했어요.");
        return;
      }
    }
    if (registerOffer.current) {
      const offer = registerOffer.current;
      registerOffer.current = null;
      // 짧은 대답만 답으로 본다 — "방문 일정 등록해줘" 같은 새 요청은 답으로 읽지 않는다
      if (/^\s*(등록\s*(하기|할게요?|해\s*줘요?|해요)?|네|예|응|어|좋아요?|그래요?|할게요?)\s*[.!]?\s*$/.test(spoken)) {
        saveOutingRegisterPrefill(offer);
        go("매물 등록 화면으로 이동할게요. 주소와 전화번호는 미리 넣어 둘게요.", "/properties/new");
        return;
      }
      if (/나중|아니|싫|안\s*할|괜찮|됐/.test(spoken)) {
        reply("알겠어요. 매물 등록은 하지 않을게요.");
        return;
      }
    }
    if (chatSend.current) {
      pending.current = [];
      handleChatSend(spoken);
      return;
    }
    if (contract.current) {
      pending.current = [];
      handleContract(spoken);
      return;
    }
    if (edit.current) {
      pending.current = [];
      handleEdit(spoken);
      return;
    }
    if (agenda.current) {
      pending.current = [];
      handleAgenda(spoken);
      return;
    }
    if (pickRef.current && handlePick(spoken)) return;
    if (custReg.current && handleCustReg(spoken)) return;
    if (propReg.current && handlePropReg(spoken)) return;
    if (fill.current && fillStep(spoken)) return;
    // 방금 값을 알려 준 뒤의 정정 말("그거 아냐")은 앞뒤 매물을 제안한다
    if (lastValue.current && isValueFix(spoken)) {
      resetEpisode();
      countAssistantEvent("rule");
      const fix = answerValueFix(lastValue.current);
      reply(fix.text, { actions: fix.actions });
      return;
    }
    const result = routeAiText(spoken, pending.current);
    if (result.kind === "empty") return;
    // AI가 방금 되물었다면 짧은 답("일정", "첫 번째")도 그 질문의 답이다. 거절·사용법·번호 고르기만 규칙이 먼저 맡는다
    if (clarifyRef.current && clarifyButtons.current.includes(spoken.trim())) {
      clarifyRef.current = false;
      resetEpisode();
      countAssistantEvent("ask_button");
    }
    if (clarifyRef.current && result.kind !== "refuse" && result.kind !== "help" && result.kind !== "choose") {
      countAssistantEvent("ask_typed");
      void runAiTask(spoken);
      return;
    }
    clarifyRef.current = false;
    // 규칙이 처리한 말(AI를 부르지 않음)을 센다. 규칙이 AI로 넘긴 말은 runAiTask 에서 결과로 센다
    if (result.kind !== "aiTask") countAssistantEvent(result.kind === "ask" ? "rule_ask" : result.kind === "refuse" ? "rule_refuse" : "rule");
    // 규칙이 분명한 작업으로 처리하면 새 흐름이다
    if (result.kind !== "aiTask" && result.kind !== "ask" && result.kind !== "refuse" && result.kind !== "choose") resetEpisode();
    if (result.kind === "navigate") {
      go(result.say, result.href);
      return;
    }
    pending.current = [];
    if (result.kind === "registerProperty") {
      startPropReg(spoken);
      return;
    }
    if (result.kind === "registerCustomer") {
      startCustReg(spoken);
      return;
    }
    if (result.kind === "agenda") {
      void startAgenda(result.agendaKind, spoken);
      return;
    }
    if (result.kind === "agendaPick") {
      askKind(spoken, result.kinds, false, "어떤 일정인가요? 아래에서 골라 주세요.");
      return;
    }
    if (result.kind === "agendaClassify") {
      void classifyAndStart(spoken);
      return;
    }
    if (result.kind === "scheduleEdit") {
      startEdit(spoken);
      return;
    }
    if (result.kind === "chatRead") {
      void runChatRead();
      return;
    }
    if (result.kind === "chatSend") {
      void startChatSend(spoken);
      return;
    }
    if (result.kind === "alertRead") {
      void runAlertRead();
      return;
    }
    if (result.kind === "scheduleDelete") {
      startDelete(spoken);
      return;
    }
    if (result.kind === "contractDone") {
      startContract(spoken, result.restore);
      return;
    }
    if (result.kind === "scheduleDone") {
      startDone(spoken, result.restore);
      return;
    }
    if (result.kind === "aiTask") {
      void runAiTask(spoken);
      return;
    }
    if (result.kind === "valueAsk") {
      void runValue(result.query);
      return;
    }
    if (result.kind === "search") {
      void runSearch(result.target, result.words, result.ask);
      return;
    }
    if (result.kind === "schedule") {
      if (schedules.loading) {
        reply(BRIEF_LOADING);
        return;
      }
      if (schedules.failed) {
        reply(BRIEF_FAILED);
        return;
      }
      const now = new Date();
      void liveSchedules(now).then((items) => {
        const base = { items, customers: customers.items, today: scheduleDate(now), now, myId };
        const brief = result.span
          ? buildRangeBrief({ ...base, from: result.offset, days: result.span.days, label: result.span.label })
          : buildScheduleBrief({ ...base, offset: result.offset });
        // 값은 "읽어 줘"라고 한 때만 소리 내고, 아니면 짧은 요약만 읽는다
        reply(briefSummary(brief), { brief }, result.read ? briefReadText(brief) : undefined);
      });
      return;
    }
    pending.current = result.kind === "choose" ? result.choices.map((c) => c.targetId) : [];
    reply(
      result.say,
      result.kind === "choose"
        ? { choices: result.choices }
        : result.kind === "help"
          ? { lines: AI_EXAMPLES }
          : result.kind === "ask" && result.actions
            ? { actions: result.actions }
            : undefined
    );
  }

  /** 진행 중이던 대화 단계(확인 대기 포함)를 모두 비운다 */
  const resetFlows = () => {
    resetEpisode();
    flushAssistantEvents();
    clarifyRef.current = false;
    agenda.current = null;
    edit.current = null;
    contract.current = null;
    chatSend.current = null;
    kindPick.current = null;
    registerOffer.current = null;
    pending.current = [];
  };

  /** 새 대화로 시작: 인사와 이번에 보여 줄 예시를 놓는다 */
  const freshConversation = (hasHistory: boolean) => {
    const greet = hasHistory ? AI_GREETING_AGAIN : AI_GREETING;
    greetRef.current = greet;
    resumed.current = false;
    resetFlows();
    setMessages([
      { id: 0, who: "bot", text: greet },
      { id: 1, who: "bot", text: AI_HELP_TEXT, lines: pickAiExamples() },
    ]);
    nextId.current = 2;
    convId.current = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    convCreated.current = Date.now();
    persistedLastId.current = -1;
    setView("chat");
  };

  /** 보관한 대화 하나를 현재 대화로 불러온다(확인 대기 단계는 이어지지 않는다) */
  const loadConversation = (conv: Conversation) => {
    const r = restoreMessages(conv);
    resetFlows();
    setMessages(r.messages as Message[]);
    nextId.current = r.nextId;
    convId.current = conv.id;
    convCreated.current = conv.createdAt;
    persistedLastId.current = r.messages[r.messages.length - 1]?.id ?? -1;
    resumed.current = true;
    setView("chat");
  };

  /** 열 때: 마지막 대화 뒤 10분 안이면 이어서, 아니면 새 대화 */
  const beginConversation = () => {
    const kv = browserKV();
    const now = Date.now();
    purgeOtherUsers(kv, myIdRef.current);
    const list = loadConversations(kv, myIdRef.current, now);
    const cont = continuableConversation(list, now);
    if (cont) loadConversation(cont);
    else freshConversation(list.length > 0);
  };

  // 열리면 (이어서 보여 주거나 새로 시작한 뒤) 인사를 읽고 마이크를 켠다. 닫히면 소리를 멈춘다.
  useEffect(() => {
    if (active) {
      beginConversation();
      if (resumed.current) voice.start();
      else sayAloud(greetRef.current, () => voice.start());
    } else endSpeech(false);
    return () => endSpeech(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // 대화가 바뀔 때마다 이 기기에 보관한다(말한 것이 있는 대화만). 연 것만으로는 시간을 늘리지 않는다.
  useEffect(() => {
    const last = messages[messages.length - 1];
    const userId = myIdRef.current;
    if (!last || !userId || !convId.current || last.id === persistedLastId.current) return;
    if (!hasUserMessage(messages)) return;
    const kv = browserKV();
    const now = Date.now();
    const list = loadConversations(kv, userId, now);
    const conv: Conversation = { id: convId.current, createdAt: convCreated.current || now, updatedAt: now, messages: messages.map(toStoredMessage) };
    saveConversations(kv, userId, upsertConversation(list, conv, now));
    persistedLastId.current = last.id;
  }, [messages]);

  const openHistory = () => {
    endSpeech(false);
    setConvs(loadConversations(browserKV(), myIdRef.current, Date.now()));
    setView("history");
  };
  const deleteConversation = (id: string) => {
    const kv = browserKV();
    const next = removeConversation(loadConversations(kv, myIdRef.current, Date.now()), id);
    saveConversations(kv, myIdRef.current, next);
    setConvs(next);
  };
  const clearConversations = () => {
    saveConversations(browserKV(), myIdRef.current, []);
    setConvs([]);
  };
  const newConversation = () => {
    endSpeech(false);
    freshConversation(true);
  };

  // 소리 안내를 끄면 읽던 소리를 멈추고 바로 마이크를 켠다
  useEffect(() => {
    if (!sound) endSpeech(true);
  }, [sound]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, voiceLayout]);

  // 마이크 크기로 줄었던 입력창을 눌러 마이크를 멈추면, 입력창이 커진 뒤 바로 글자를 쓸 수 있게 한다
  useEffect(() => {
    if (!voiceLayout && wantFocus.current) {
      wantFocus.current = false;
      inputRef.current?.focus();
    }
  }, [voiceLayout]);

  const pick = (choice: Choice) => {
    registerOffer.current = null;
    kindPick.current = null;
    endSpeech(false);
    push("me", choice.label);
    const target = AI_NAV_TARGETS.find((t) => t.id === choice.targetId);
    go(choice.say ?? target?.say ?? "이동할게요.", choice.href);
  };

  /** 카드를 누르면 상세로 간다. 카드 안의 전화·버튼·링크는 그대로 동작한다 */
  const openCard = (event: MouseEvent<HTMLElement>, say: string, href: string) => {
    if ((event.target as HTMLElement).closest("a,button")) return;
    go(say, href);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const spoken = text.trim();
    if (!spoken) return;
    setText("");
    handle(spoken);
  };

  const onMicClick = () => {
    if (speaking) {
      // 안내 소리를 끊고 바로 듣는다
      endSpeech(false);
      voice.start();
    } else if (listening) {
      // 말한 것이 기다리는 중이면 기다리지 않고 바로 보낸다. 없으면 마이크를 끈다
      if (voice.pending) voice.flush();
      else voice.stop();
    } else {
      voice.start();
    }
  };

  return (
    <>
      <div className="aiasst-bar">
        {view === "history" ? (
          <button type="button" className="aiasst-bb" onClick={() => setView("chat")}>
            ← 돌아가기
          </button>
        ) : (
          <>
            <button type="button" className="aiasst-bb" onClick={openHistory}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden width="18" height="18">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              이전 대화
            </button>
            <button type="button" className="aiasst-bb" onClick={newConversation}>
              ＋ 새 대화
            </button>
          </>
        )}
      </div>

      {view === "history" ? (
        <div className="aiasst-pb">
          {convs.length > 0 ? (
            <div className="aiasst-hl">
              {convs.map((c) => (
                <div key={c.id} className="aiasst-hi">
                  <button
                    type="button"
                    className="aiasst-ht"
                    onClick={() => loadConversation(c)}
                  >
                    <span className="aiasst-h1">{conversationTitle(c)}</span>
                    <span className="aiasst-h2">{conversationWhen(c.updatedAt, Date.now())}</span>
                  </button>
                  <button type="button" className="aiasst-hx" aria-label="이 대화 지우기" onClick={() => deleteConversation(c.id)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden width="18" height="18">
                      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="aiasst-hn">보관된 대화가 없어요.</div>
          )}
          <div className="aiasst-hn">대화는 이 기기에만 7일 동안 보관돼요. 로그아웃하면 모두 지워져요.</div>
          {convs.length > 0 ? (
            <button type="button" className="aiasst-hd" onClick={clearConversations}>
              전체 삭제
            </button>
          ) : null}
        </div>
      ) : null}

      <div ref={bodyRef} className="aiasst-pb" aria-live="polite" hidden={view === "history"}>
        {messages.map((m, index) => (
          <Fragment key={m.id}>
            <div className="aiasst-m" data-me={m.who === "me" ? "1" : undefined}>
              {m.text}
              {m.lines?.map((line) => (
                <div key={line} className="aiasst-eg">
                  “{line}”
                </div>
              ))}
              {m.brief && m.brief.entries.length > 0 ? (
                <div className="aiasst-br">
                  {m.brief.entries.map((e) => (
                    <div
                      key={e.id}
                      className="aiasst-card"
                      onClick={(ev) => openCard(ev, "일정 화면으로 이동할게요.", `/schedules/${e.id}?from=schedules`)}
                    >
                      <AgendaListCardBody s={e.schedule} customer={e.customer} />
                    </div>
                  ))}
                </div>
              ) : null}
              {m.search?.map((part) => (
                <div key={part.target} className="aiasst-sg">
                  {part.entries.map((e) => (
                    <div
                      key={e.id}
                      className="aiasst-card aiasst-card-list"
                      onClick={(ev) => openCard(ev, part.target === "customer" ? "고객 화면으로 이동할게요." : "매물 화면으로 이동할게요.", e.href)}
                    >
                      {e.customer ? (
                        <CustomerListCard customer={e.customer} variant="list" showDeadline={false} showListAlerts={false} />
                      ) : e.property ? (
                        <PropertyListCard property={e.property} variant="list" showListAlerts={false} />
                      ) : null}
                    </div>
                  ))}
                  {part.total > part.entries.length ? (
                    <button type="button" className="aiasst-sm" onClick={() => go("목록 화면으로 이동할게요.", searchListHref(part.target))}>
                      {part.target === "customer" ? "고객" : "매물"} 목록에서 더 보기
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
            {m.customerPick && index === messages.length - 1 ? (
              <div className="aiasst-sg">
                {m.customerPick.map((c) => (
                  <div
                    key={c.id}
                    className="aiasst-card aiasst-card-list"
                    onClick={(ev) => {
                      if ((ev.target as HTMLElement).closest("a,button")) return;
                      push("me", `${c.name} 고객 불러오기`);
                      if (agenda.current) linkCustomer(agenda.current, c);
                    }}
                  >
                    <CustomerListCard customer={c} variant="list" showDeadline={false} showListAlerts={false} />
                  </div>
                ))}
              </div>
            ) : null}
            {m.calls ? (
              <div className="aiasst-ch">
                {m.calls.map((c) => (
                  <a key={c.phone} className="aiasst-chb" href={`tel:${c.phone}`}>
                    {c.label}
                  </a>
                ))}
              </div>
            ) : null}
            {m.actions && index === messages.length - 1 ? (
              <div className="aiasst-ch">
                {m.actions.map((label) => (
                  <button key={label} type="button" className="aiasst-chb" onClick={() => handle(label)}>
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
            {m.choices && index === messages.length - 1 ? (
              <div className="aiasst-ch">
                {m.choices.map((c) => (
                  <button key={c.targetId} type="button" className="aiasst-chb" onClick={() => pick(c)}>
                    {c.label}
                  </button>
                ))}
              </div>
            ) : null}
          </Fragment>
        ))}
      </div>

      <form className="aiasst-pf" data-mode={voiceLayout ? "voice" : micOk ? "text" : "nomic"} onSubmit={submit} hidden={view === "history"}>
        {voiceLayout ? (
          // 듣는 동안 글자 입력창은 마이크 크기로 줄어든다. 누르면 마이크를 멈추고 입력창이 다시 커진다
          <button
            type="button"
            className="aiasst-kb"
            aria-label="글자로 입력"
            onClick={() => {
              wantFocus.current = true;
              endSpeech(false);
              voice.stop();
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="#7B45E6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="2" y="6" width="20" height="12" rx="2" />
              <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
            </svg>
          </button>
        ) : (
          <input
            ref={inputRef}
            className="aiasst-in"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="입력하세요"
            aria-label="메시지 입력"
            enterKeyHint="send"
            autoComplete="off"
            maxLength={200}
          />
        )}
        {micOk ? (
          <button
            type="button"
            className="aiasst-mic"
            data-on={voiceLayout && !speaking ? "1" : undefined}
            aria-label={speaking ? "안내를 멈추고 말하기" : voice.pending ? "말한 것 바로 보내기" : voiceLayout ? "마이크 끄기" : "마이크 켜기"}
            onClick={onMicClick}
          >
            <MicIcon stroke="#fff" />
            {voiceLayout ? (
              <span className="aiasst-ml" role="status">
                {speaking ? "안내 중이에요" : voice.pending || voice.interim ? `“${[voice.pending, voice.interim].filter(Boolean).join(" ")}”` : "듣고 있어요"}
              </span>
            ) : null}
          </button>
        ) : null}
        <button type="submit" className="aiasst-ic aiasst-send" disabled={!text.trim()} aria-label="보내기">
          <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12h13M12 5l7 7-7 7" />
          </svg>
        </button>
      </form>
    </>
  );
}
