"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { useAiAssistantVoice } from "@/hooks/useAiAssistantVoice";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useCustomersList, useSchedulesList } from "@/hooks/useEntityList";
import { AI_CALL_SAY, AI_EXAMPLES, AI_GREETING, AI_HELP_TEXT, AI_NAV_TARGETS, AI_NAVI_SAY } from "@/lib/aiAssistantActions";
import { routeAiText, type SearchAsk } from "@/lib/aiAssistantRouter";
import {
  BRIEF_FAILED,
  BRIEF_LOADING,
  briefReadText,
  briefSummary,
  buildScheduleBrief,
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
import { requestAgendaAi, requestAgendaKindAi } from "@/lib/aiAssistantAiClient";
import { visitConvToProperties } from "@/lib/agendaVisitProperties";
import { applyListedToProperty, listedToScheduleProperty } from "@/components/PropertyLoadPicker";
import { createId } from "@/lib/id";
import { MAX_SCHEDULE_PROPERTIES } from "@/lib/constants";
import { loadPropertyDetail } from "@/lib/storage";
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
import { loadListedPropertiesListForEntry } from "@/lib/storage";
import { speakText, speechSupported } from "@/lib/aiAssistantSpeech";
import { saveOutingRegisterPrefill, type OutingRegisterOffer } from "@/lib/outingRegisterOffer";

type Choice = { targetId: string; label: string; href: string };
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
  const [messages, setMessages] = useState<Message[]>([
    { id: 0, who: "bot", text: AI_GREETING },
    { id: 1, who: "bot", text: AI_HELP_TEXT, lines: AI_EXAMPLES },
  ]);
  const [text, setText] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const nextId = useRef(2);
  // 직전에 "골라 주세요"라고 물은 곳들(다음 말을 그중에서 고른 것으로 해석)
  const pending = useRef<string[]>([]);
  // 방문 일정 만들기 대화(있는 동안은 말을 먼저 이 흐름이 받는다)
  const agenda = useRef<AssistantAgenda | null>(null);
  const agendaBusy = useRef(false);
  // AI 서비스가 문장을 읽는 동안(그사이 들어온 말은 받지 않는다)
  const agendaReading = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wantFocus = useRef(false);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const speech = useRef<{ cancel: () => void; then?: () => void } | null>(null);

  const push = (who: Message["who"], body: string, extra?: Pick<Message, "choices" | "lines" | "brief" | "search" | "actions" | "customerPick">) => {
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
  });
  const listening = voice.state === "listening";
  // 안내 소리가 나는 동안에도 마이크 자리는 유지한다(마이크를 쓸 수 있는 기기에서만)
  const micOk = voice.state === "listening" || voice.state === "off";
  const voiceLayout = listening || (speaking && micOk);

  /** 비서의 말을 글자로 보여 주고, 소리 안내가 켜져 있으면 읽는다. 듣던 중이면 읽는 동안 마이크를 잠시 끈다. */
  const reply = (line: string, extra?: Pick<Message, "choices" | "lines" | "brief" | "search" | "actions" | "customerPick">, spoken?: string) => {
    push("bot", line, extra);
    if (!soundRef.current || !speechSupported()) return;
    const wasListening = voice.state === "listening";
    if (wasListening) voice.pause();
    sayAloud(spoken ?? line, () => {
      if (wasListening) voice.start();
    });
  };

  const go = (say: string, href: string) => {
    pending.current = [];
    endSpeech(false);
    push("bot", say);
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

  /** 방문 일정 만들기: 지금 상태에서 다음에 할 말을 정해 보여 준다. */
  const agendaNext = async (start: AssistantAgenda) => {
    let s = start;
    const finish = (next: AssistantAgenda, line: string, extra?: Pick<Message, "actions" | "customerPick">, spoken?: string) => {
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
      const showSchedule = [{ targetId: "schedules", label: "일정 보기", href: `/schedules/${saved.id}?from=schedules` }];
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
    if (agenda.current) {
      pending.current = [];
      handleAgenda(spoken);
      return;
    }
    const result = routeAiText(spoken, pending.current);
    if (result.kind === "empty") return;
    if (result.kind === "navigate") {
      go(result.say, result.href);
      return;
    }
    pending.current = [];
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
      const brief = buildScheduleBrief({
        items: schedules.items,
        customers: customers.items,
        today: scheduleDate(now),
        offset: result.offset,
        now,
        myId,
      });
      // 값은 "읽어 줘"라고 한 때만 소리 내고, 아니면 짧은 요약만 읽는다
      reply(briefSummary(brief), { brief }, result.read ? briefReadText(brief) : undefined);
      return;
    }
    pending.current = result.kind === "choose" ? result.choices.map((c) => c.targetId) : [];
    reply(
      result.say,
      result.kind === "choose" ? { choices: result.choices } : result.kind === "help" ? { lines: AI_EXAMPLES } : undefined
    );
  }

  // 열리면 인사를 읽고 마이크를 켠다. 닫히면 소리를 멈춘다.
  useEffect(() => {
    if (active) sayAloud(AI_GREETING, () => voice.start());
    else endSpeech(false);
    return () => endSpeech(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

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
    go(target?.say ?? "이동할게요.", choice.href);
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
      voice.stop();
    } else {
      voice.start();
    }
  };

  return (
    <>
      <div ref={bodyRef} className="aiasst-pb" aria-live="polite">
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

      <form className="aiasst-pf" data-mode={voiceLayout ? "voice" : micOk ? "text" : "nomic"} onSubmit={submit}>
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
            aria-label={speaking ? "안내를 멈추고 말하기" : voiceLayout ? "마이크 끄기" : "마이크 켜기"}
            onClick={onMicClick}
          >
            <MicIcon stroke="#fff" />
            {voiceLayout ? (
              <span className="aiasst-ml" role="status">
                {speaking ? "안내 중이에요" : voice.interim ? `“${voice.interim}”` : "듣고 있어요"}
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
