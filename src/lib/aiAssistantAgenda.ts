/**
 * AI 비서 3단계: 일정 만들기. 말한 전체 내용을 규칙(과 AI 서비스가 돌려준 값)으로 읽어 칸을 채우고,
 * 비어 있는 필수 칸을 하나씩 물은 뒤 "이대로 일정을 만들까요?"를 묻는다. 이 파일은 AI를 직접 부르지 않는다(값을 합치기만 한다).
 * 일정 화면의 "대화로 입력"(한 칸씩 묻기, agendaConversation.ts)과는 별개의 흐름이다.
 * 이 파일은 상태 계산만 하고 저장·불러오기는 하지 않는다.
 */
import { parseSpokenDeal } from "./agendaDealSpeech";
import { extractPhone, withoutPhones } from "./aiAssistantAi";
import { parseSpokenRoomType } from "./agendaConversation";
import { formatDepositRent, formatPhone } from "./format";
import { propertyLoadTabs, propertyMatchesQuery } from "./scheduleLoadSheet";
import {
  SCHEDULE_LABEL,
  agendaHasCustomer,
  agendaHasDeal,
  agendaHasJointBrokerage,
  agendaHasUnclearTime,
  agendaOtherTextParts,
  splitOtherTitleNotes,
  cleanJointBrokerageName,
  emptyAgenda,
  parseAgendaText,
  parseContactRole,
  parseJointBrokerage,
  scheduleDate,
  validDate,
  validTime,
  type AgendaContactRole,
  type AgendaDraft,
} from "./scheduleAgenda";
import type { Customer, DealType, ListedProperty, RoomType, ScheduleKind } from "./types";

export type AssistantProp = { address: string; dealType?: DealType; deposit?: number; monthlyRent?: number; roomType?: RoomType; notes: string };

export type AssistantPropEntry = { prop: AssistantProp | null; matched: ListedProperty | null };

export type AssistantAgenda = {
  draft: AgendaDraft;
  prop: AssistantProp | null;
  /** 방문 일정에서 이미 받아 둔 앞선 매물들(지금 받는 매물은 prop·matched) */
  extra: AssistantPropEntry[];
  /** "추가할 매물이 더 있나요?"에 아니라고 했는지 */
  moreDeclined: boolean;
  /** 고객과 매칭된 매물 중 말한 주소와 같은 매물(있으면 직접 입력 대신 이 매물을 넣는다) */
  matched: ListedProperty | null;
  /** 말한 이름의 등록 고객 확인이 끝났는지(불러오기·새로 입력·없음 어느 쪽이든) */
  customerChecked: boolean;
  candidates: Customer[];
  stage: "collect" | "customer" | "propOffer" | "propInput" | "propMore" | "role" | "final" | "past" | "conflict";
  /** 임장: 번호가 누구의 것인지 물었는데 건너뛴 경우 */
  roleDeclined: boolean;
  propDeclined: boolean;
  pastOk: boolean;
  /** 이 일정을 만드는 동안 AI 서비스를 부른 횟수(실패한 호출 포함) */
  aiCalls: number;
  /** 방금 비서가 물은 필수 칸(대답을 그 칸에 넣는다) */
  asked: AskedSlot | null;
  /** 같은 칸을 물었는데 못 읽은 횟수 */
  retries: number;
  /** 방금 물은 필수 칸 묶음(같은 묶음을 다시 물으면 retries를 올린다) */
  askKey: string;
};

export type AskedSlot = "date" | "time" | "customer" | "deal" | "amount" | "address" | "title";

export const newAssistantAgenda = (kind: ScheduleKind = "visit"): AssistantAgenda => ({
  draft: kind === "balance" ? { ...emptyAgenda(kind), jointBrokerage: undefined } : emptyAgenda(kind), prop: null, extra: [], moreDeclined: false, matched: null, customerChecked: false, candidates: [], stage: "collect", propDeclined: false, roleDeclined: false, pastOk: false, aiCalls: 0, asked: null, retries: 0, askKey: "",
});

const KIND_WORDS: readonly [ScheduleKind, RegExp][] = [
  ["contract", /계약서|계약\s*일정|계약\s*(?:잡|등록|추가)|계약\s*(?:하러|하는\s*날|날)/],
  ["balance", /잔금/],
  ["moveIn", /입주|이사\s*(?:들어|날|하는\s*날)/],
  ["outing", /임장|답사|현장\s*(?:확인|답사)/],
  ["visit", /방문|(?:집|매물)\s*보러|(?:집|매물)\s*보여/],
];
const OTHER_KIND_RE = /기타\s*(?:일정|업무|스케줄)|업무\s*(?:일정|스케줄)/;
/** "내일 3시 ○○ 계약 일정 만들어줘"처럼 새로 만들 일정의 종류. 종류를 말하지 않았으면 null(일정 화면으로 이동). */
export function agendaKindFromText(text: string): ScheduleKind | null {
  return agendaKindsFromText(text)[0] ?? null;
}

/** 말 속에 나온 일정 종류들(말한 순서). "기타 일정"이라고 분명히 말했으면 기타 하나만 본다. */
export function agendaKindsFromText(text: string): ScheduleKind[] {
  if (OTHER_KIND_RE.test(text)) return ["other"];
  const found = KIND_WORDS.flatMap(([kind, re]) => {
    const m = re.exec(text);
    return m ? [{ kind, at: m.index }] : [];
  }).sort((a, b) => a.at - b.at);
  return found.map((f) => f.kind);
}

const NAME_STOP = new Set(["내일", "오늘", "모레", "오전", "오후", "방문", "일정", "다음", "이번", "새벽", "아침", "저녁", "고객"]);
const ADDRESS_RE = /([가-힣0-9]{1,15}(?:동|읍|면|로|길)\s*\d+(?:-\d+)?(?:\s*번지)?)(?:\s*(\d{1,4})\s*호)?|([가-힣]{2,10}(?:아파트|빌라|오피스텔|타워|맨션|하우스))(?:\s*(\d+)\s*동)?(?:\s*(\d{1,4})\s*호)?/;
const TIME_WORD = "(?:열\\s*한|열\\s*두|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)";

export type ReadAgenda = Partial<Pick<AgendaDraft, "date" | "time" | "guestName" | "title" | "jointBrokerage" | "jointBrokerageName">> & {
  address?: string; dealType?: DealType; deposit?: number; monthlyRent?: number; roomType?: RoomType; notes?: string; phone?: string; phoneRole?: AgendaContactRole;
};
const COMMAND = /(?:만들어\s*줘|만들어\s*주세요|만들어줘|등록해\s*줘|등록해\s*주세요|등록해줘|잡아\s*줘|잡아\s*주세요|잡아줘|추가해\s*줘|추가해\s*주세요|추가해줘|입력해\s*줘|작성해\s*줘)[.!]?/g;
const OTHER_LABEL = /^(?:업무명|제목)(?:은|는|을|를)?\s*[:：]?\s*/;

/** 말 한 문장에서 읽을 수 있는 것만 읽는다. 모르는 부분은 비워 두고 추가 내용으로 안내한다. */
export function readAgendaText(input: string, kind: ScheduleKind, now = new Date()): ReadAgenda {
  const out: ReadAgenda = {};
  // 전화번호는 먼저 뽑아 연락처로 쓰고, 문장에서는 빼서 금액·날짜로 잘못 읽지 않게 한다
  const phone = extractPhone(input);
  let text = phone ? withoutPhones(input) : input;
  if (phone) out.phone = phone;
  // 임장: "임차인 번호 010…", "집주인 010…"에서 번호의 주인을 읽고, 그 말은 주소로 읽지 않게 뺀다
  if (kind === "outing") {
    const role = parseContactRole(text);
    if (role) {
      out.phoneRole = role;
      text = text.replace(/(?:임차인|세입자|임대인|집주인|건물주|매도인|매도자)(?:\s*(?:분|의|전화번호|전화|번호|연락처))*/g, " ");
    }
  }
  const rules = parseAgendaText(text, now);
  if (rules.date) out.date = rules.date;
  if (rules.time && !agendaHasUnclearTime(text)) out.time = rules.time;
  // "고객명은 김철수로 바꿔줘"처럼 말로 고치는 경우
  const fix = agendaHasCustomer(kind) ? text.match(/(?:고객\s*명|고객\s*이름|이름|명칭)(?:은|는|을|를)?\s*(.+?)\s*(?:으로|로)\s*(?:바꿔|변경|수정|고쳐|해\s*줘|해\s*주세요)/) : null;
  if (fix?.[1]) out.guestName = fix[1].trim();
  const name = text.match(/([가-힣]{2,4})\s*(?:고객님?|손님)/);
  if (agendaHasCustomer(kind) && name && !out.guestName && !NAME_STOP.has(name[1]!)) out.guestName = name[1];
  // "성내 현대아파트 사장님"처럼 사람을 부르는 말(사장님 등)로 끝나는 묶음은 주소 글자가 들어 있어도 고객 명칭이다
  let body = text;
  if (agendaHasCustomer(kind) && !out.guestName) {
    const plain = text.replace(/(?:오늘|내일|모레|\d{4}-\d{2}-\d{2}|\d{1,2}\s*월\s*\d{1,2}\s*일|(?:오전|오후)?\s*\d{1,2}\s*시(?:\s*\d{1,2}\s*분|\s*반)?\s*(?:에|쯤)?)/g, " ");
    const title = plain.match(/((?:[가-힣0-9]+\s+){0,2}[가-힣0-9]*(?:사장님|사모님|대표님|원장님|선생님))/);
    const phrase = title?.[1]?.trim();
    if (phrase && phrase.split(/\s+/).every((w) => !NAME_STOP.has(w) && !/(?:일정|방문|만들어|잡아|등록|추가)/.test(w))) {
      out.guestName = phrase;
      body = text.replace(phrase, " ");
    }
  }
  const addr = ADDRESS_RE.exec(body);
  if (addr) {
    out.address = (addr[1] ? addr[1] + (addr[2] ? ` ${addr[2]}호` : "") : [addr[3], addr[4] ? `${addr[4]}동` : "", addr[5] ? `${addr[5]}호` : ""].filter(Boolean).join(" ")).trim();
  }
  const stripped = text
    .replace(addr?.[0] ?? "", " ")
    .replace(/(?:오전|오후)?\s*\d{1,2}\s*시(?:\s*\d{1,2}\s*분|\s*반)?/g, " ")
    .replace(new RegExp(`(?:오전|오후)?\\s*${TIME_WORD}\\s*시(?:\\s*반)?`, "g"), " ")
    .replace(/\d{1,2}\s*월\s*\d{1,2}\s*일/g, " ")
    .replace(/\d{4}-\d{2}-\d{2}/g, " ");
  const deal = parseSpokenDeal(stripped);
  if (deal.dealType) {
    out.dealType = deal.dealType;
    if (deal.deposit !== undefined) out.deposit = deal.deposit;
    if (deal.dealType === "월세" && deal.monthlyRent !== undefined) out.monthlyRent = deal.monthlyRent;
  }
  const room = parseSpokenRoomType(text);
  if (room) out.roomType = room;
  const memo = text.match(/메모\s*(?:는|:)?\s*(.+)$/);
  if (memo?.[1]) out.notes = memo[1].trim();
  if (agendaHasJointBrokerage(kind)) {
    const joint = parseJointBrokerage(text);
    if (joint !== undefined) out.jointBrokerage = joint;
    const agency = text.match(/([가-힣0-9]{2,20}(?:공인중개사(?:사무소)?|부동산|중개사무소))/);
    if (agency) {
      out.jointBrokerageName = cleanJointBrokerageName(agency[1]);
      out.jointBrokerage = true;
    }
  }
  if (kind === "other") {
    const body = (memo ? text.slice(0, memo.index) : text)
      .replace(/(?:기타\s*업무|(?:기타|업무)?\s*(?:일정|스케줄))(?:을|를)?/g, " ")
      .replace(COMMAND, " ");
    const parts = agendaOtherTextParts(body);
    const titled = parts.find((p) => OTHER_LABEL.test(p));
    if (titled) out.title = titled.replace(OTHER_LABEL, "").trim();
    else if (parts[0]) {
      // 쉼표 없이 한 덩어리로 말해도 명확한 경우만 업무명과 메모로 나눈다
      const split = parts.length === 1 ? splitOtherTitleNotes(parts[0]) : null;
      out.title = split?.title ?? parts[0];
      if (split && !out.notes) out.notes = split.notes;
    }
    const rest = parts.filter((p) => p !== (titled ?? parts[0])).join("\n");
    if (rest && !out.notes) out.notes = rest;
  }
  return out;
}
export const readVisitText = (text: string, now = new Date()): ReadAgenda => readAgendaText(text, "visit", now);

const slotOfLabel = (label: string): AskedSlot | null =>
  label === "날짜" ? "date" : label === "시간" ? "time" : label.startsWith("고객명") ? "customer" : label === "거래 종류" ? "deal" : label === "금액" ? "amount" : label === "주소" ? "address" : label === "업무명" ? "title" : null;

/**
 * 비서가 빠진 칸을 콕 집어 물은 뒤의 짧은 대답은 해석하지 않고 그 칸에 그대로 넣는다(AI 없이).
 * 예: "고객명(명칭) 또는 연락처를 말씀해 주세요" → "성내 현대아파트 사장님". 금액은 이미 정한 거래 종류로 읽는다.
 */
function fillAskedSlot(s: AssistantAgenda, text: string, r: ReadAgenda): void {
  const kind = s.draft.kind;
  const clean = withoutPhones(text).trim().replace(/[.!?]+$/, "");
  if (!clean || classifyAgendaReply(text) !== "other") return;
  const missing = requiredMissing(s);
  const slot = s.asked ?? (missing.length === 1 ? slotOfLabel(missing[0]!) : null);
  if (!slot) return;
  if (slot === "amount") {
    const known = s.draft.dealType ?? r.dealType;
    if (known && r.deposit === undefined) {
      const d = parseSpokenDeal(clean, known, { deposit: s.draft.deposit, monthlyRent: s.draft.monthlyRent });
      if (d.deposit !== undefined || d.monthlyRent !== undefined) {
        r.dealType = known;
        if (d.deposit !== undefined) r.deposit = d.deposit;
        if (d.monthlyRent !== undefined) r.monthlyRent = d.monthlyRent;
      }
    }
    return;
  }
  if (r.date || r.time || clean.length > 20) return;
  const isName = /님$|사장|고객|손님|씨$/.test(clean) || !ADDRESS_RE.test(clean);
  if (slot === "customer") {
    if (r.guestName || r.phone) return;
    if (kind === "visit") {
      if (isName) {
        r.guestName = clean;
        delete r.address;
      }
    } else if (kind === "contract" || kind === "balance" || kind === "moveIn") {
      if (isName) {
        r.guestName = clean;
        delete r.address;
      } else if (!r.address) r.address = clean;
    }
  } else if (slot === "address" && (kind === "outing" || kind === "balance") && !r.address) r.address = clean;
  else if (slot === "title" && kind === "other" && !r.title) r.title = clean;
}

/** 어느 칸에도 못 넣은 말(명령·일정 종류 말을 뺀 나머지). 메모에 넣을 글. */
export function agendaLeftover(text: string): string {
  if (classifyAgendaReply(text) !== "other") return "";
  const left = withoutPhones(text)
    .replace(COMMAND, " ")
    .replace(/(?:기타|업무)?\s*(?:일정|스케줄)(?:을|를)?|계약서|방문|계약|잔금|입주|임장|작성|등록|추가|입력|만들어?\s*줘?|잡아\s*줘?/g, " ")
    .replace(/[.,!?\s]+/g, " ")
    .trim();
  return left.length >= 2 ? left : "";
}

export type MergeOpts = { memoLeftover?: boolean };

/** 읽은 값(r)을 지금까지의 내용에 합친다. 방문 일정은 주소·매물 관련 말이 있거나 매물 입력 중이면 거래·금액이 매물 쪽으로 간다. */
function mergeRead(s: AssistantAgenda, r: ReadAgenda, text: string, opts: MergeOpts = {}): AssistantAgenda {
  const kind = s.draft.kind;
  const draft = { ...s.draft };
  if (r.date) draft.date = r.date;
  if (r.time) draft.time = r.time;
  if (r.guestName && !draft.customerId) draft.guestName = r.guestName;
  if (agendaHasJointBrokerage(kind)) {
    if (r.jointBrokerage !== undefined) draft.jointBrokerage = r.jointBrokerage;
    if (r.jointBrokerageName) draft.jointBrokerageName = r.jointBrokerageName;
  }
  if (r.phoneRole && kind === "outing") draft.contactRole = r.phoneRole;
  if (r.phone) {
    // 잔금: 공동중개이고 고객 쪽 연락 정보가 이미 있으면 새 전화번호는 공동중개 업체 연락처로 본다
    const customerKnown = Boolean(draft.customerId || draft.guestName.trim() || /\d{7,}/.test(draft.contactPhone ?? ""));
    if (kind === "balance" && draft.jointBrokerage === true && !/\d{7,}/.test(draft.jointBrokeragePhone ?? "") && customerKnown) draft.jointBrokeragePhone = r.phone;
    else if (!draft.customerId) draft.contactPhone = r.phone;
  }
  let prop = s.prop;
  if (kind === "other") {
    if (r.title) {
      if (!draft.title.trim() || OTHER_LABEL.test(text.split(/[,，;；\n]+/).find((p) => OTHER_LABEL.test(p)) ?? "")) {
        draft.title = r.title;
        if (r.notes) draft.notes = [draft.notes, r.notes].filter(Boolean).join("\n");
      }
      else draft.notes = [draft.notes, r.title, r.notes].filter(Boolean).join("\n");
    } else if (r.notes) draft.notes = [draft.notes, r.notes].filter(Boolean).join("\n");
  } else if (kind === "visit" || kind === "moveIn") {
    // 고객 거래 종류·금액을 물은 직후의 대답은 매물이 아니라 고객 쪽 값이다
    const forCustomer = s.asked === "deal" || s.asked === "amount";
    const toProp = !forCustomer && Boolean(r.address || prop || s.stage === "propInput");
    if (r.address) prop = { ...(prop ?? { notes: "" }), address: r.address };
    if (toProp && (r.dealType || r.roomType || (r.notes && prop))) {
      prop = { ...(prop ?? { address: "", notes: "" }), ...(r.roomType ? { roomType: r.roomType } : {}) };
      if (r.dealType) prop = { ...prop, dealType: r.dealType, deposit: r.deposit ?? (prop.dealType === r.dealType ? prop.deposit : undefined), monthlyRent: r.dealType === "월세" ? r.monthlyRent ?? (prop.dealType === r.dealType ? prop.monthlyRent : undefined) : undefined };
      if (r.notes) prop = { ...prop, notes: r.notes };
    } else if (r.dealType && !draft.customerId) {
      const same = draft.dealType === r.dealType;
      draft.dealType = r.dealType;
      draft.deposit = r.deposit ?? (same ? draft.deposit : undefined);
      draft.monthlyRent = r.dealType === "월세" ? r.monthlyRent ?? (same ? draft.monthlyRent : undefined) : undefined;
    } else if (r.notes) draft.notes = [draft.notes, r.notes].filter(Boolean).join("\n");
  } else {
    // 계약·잔금·입주·임장: 주소는 물건지, 거래·금액은 일정 자체의 값
    if (r.address) prop = { address: r.address, notes: "" };
    if (agendaHasDeal(kind) && r.dealType) {
      draft.dealType = r.dealType;
      draft.deposit = r.deposit ?? (draft.dealType === r.dealType ? draft.deposit : undefined);
      draft.monthlyRent = r.dealType === "월세" ? r.monthlyRent : undefined;
    }
    if (r.notes) draft.notes = [draft.notes, r.notes].filter(Boolean).join("\n");
  }
  // 어느 칸으로도 못 읽은 말은 메모에 말한 그대로 넣는다
  if (opts.memoLeftover && Object.keys(r).length === 0) {
    const left = agendaLeftover(text);
    if (left) draft.notes = [draft.notes, left].filter(Boolean).join("\n");
  }
  const addressChanged = Boolean(r.address && r.address !== s.prop?.address);
  return { ...s, draft, prop, matched: addressChanged ? null : s.matched, customerChecked: r.guestName && r.guestName !== s.draft.guestName ? false : s.customerChecked, pastOk: false };
}

/** 말 한 문장을 규칙으로 읽어 지금까지의 내용에 합친다(AI 없음). */
export function mergeVisitText(s: AssistantAgenda, text: string, now = new Date(), opts: MergeOpts = {}): AssistantAgenda {
  const r = readAgendaText(text, s.draft.kind, now);
  fillAskedSlot(s, text, r);
  return mergeRead(s, r, text, opts);
}

const defined = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/**
 * AI 서비스가 돌려준 값(ai)과 규칙이 읽은 값을 합친다.
 * 날짜·시간·전화번호·거래·금액은 규칙이 읽었으면 규칙 값이 우선이고, 이름·주소·메모처럼 헷갈리는 칸은 AI 값을 쓴다.
 */
export function mergeAiRead(s: AssistantAgenda, ai: ReadAgenda | null, text: string, now = new Date(), opts: MergeOpts = {}): AssistantAgenda {
  const rules = readAgendaText(text, s.draft.kind, now);
  fillAskedSlot(s, text, rules);
  if (!ai) return mergeRead(s, rules, text, opts);
  const r: ReadAgenda = { ...ai };
  if (rules.date) r.date = rules.date;
  if (rules.time) r.time = rules.time;
  if (rules.phone) r.phone = rules.phone;
  if (rules.phoneRole) r.phoneRole = rules.phoneRole;
  if (rules.dealType) {
    r.dealType = rules.dealType;
    const same = ai.dealType === rules.dealType;
    r.deposit = rules.deposit ?? (same ? ai.deposit : undefined);
    r.monthlyRent = rules.monthlyRent ?? (same ? ai.monthlyRent : undefined);
  }
  if (rules.roomType) r.roomType = rules.roomType;
  if (rules.jointBrokerage !== undefined) r.jointBrokerage = rules.jointBrokerage;
  if (rules.jointBrokerageName) r.jointBrokerageName = rules.jointBrokerageName;
  r.guestName = ai.guestName ?? rules.guestName;
  r.address = ai.address ?? (ai.guestName ? undefined : rules.address);
  r.title = ai.title ?? rules.title;
  r.notes = rules.notes ?? ai.notes;
  return mergeRead(s, defined(r), text, opts);
}

/** 같은 이름의 등록 고객(본인 것, 계약 완료 제외). 이름이 정확히 같은 것만 본다. */
export function findCustomerMatches(name: string, customers: readonly Customer[], myId: string | null | undefined): Customer[] {
  const n = name.replace(/\s+/g, "");
  if (!n || !myId) return [];
  return customers.filter((c) => !c.contractCompleted && (c.ownerUserId || c.createdBy) === myId && (c.name ?? "").replace(/\s+/g, "") === n);
}

/** 등록 고객과 매칭된 매물 중 말한 주소와 같은 매물. 없으면 null(받은 내용으로 방문 직접 입력 매물을 만든다). */
export function matchedPropertyFor(address: string, customer: Customer | undefined, properties: ListedProperty[], userId: string | null | undefined, ownFallback = false): ListedProperty | null {
  if (!address.trim() || (!customer && !ownFallback)) return null;
  const usable = properties.filter((p) => !p.contractCompleted);
  const tabs = propertyLoadTabs({ properties: usable, customer, userId });
  return (customer ? tabs.match : tabs.mine).find((p) => propertyMatchesQuery(p, address)) ?? null;
}

/** 계약서·잔금: 등록 매물과 연결되면, 말하지 않은 거래 종류·금액을 그 매물의 값으로 채운다. 말한 값은 그대로 둔다. */
export function fillDealFromMatched(s: AssistantAgenda): AssistantAgenda {
  const m = s.matched;
  if ((s.draft.kind !== "contract" && s.draft.kind !== "balance") || !m || s.draft.dealType || !m.dealType) return s;
  return { ...s, draft: { ...s.draft, dealType: m.dealType, deposit: m.deposit, monthlyRent: m.dealType === "월세" ? m.monthlyRent : undefined } };
}

const hasAddress = (s: AssistantAgenda) => Boolean(s.matched || s.prop?.address.trim());
const hasCustomer = (s: AssistantAgenda) => Boolean(s.draft.customerId || s.draft.guestName.trim());

export const requiredMissing = (s: AssistantAgenda): string[] => {
  const k = s.draft.kind;
  const out: string[] = [];
  if (k === "other" && !s.draft.title.trim()) out.push("업무명");
  if (!validDate(s.draft.date)) out.push("날짜");
  if (!validTime(s.draft.time)) out.push("시간");
  if (k === "visit" || k === "moveIn") {
    // 고객명(명칭)이나 연락처 중 하나, 그리고 고객이 원하는 거래 종류·금액(등록 고객이면 고객의 값을 쓴다)
    if (!hasCustomer(s) && !/\d{7,}/.test(s.draft.contactPhone ?? "")) out.push("고객명(명칭) 또는 연락처");
    const d = s.draft;
    if (!d.customerId) {
      if (!d.dealType) out.push("거래 종류");
      else if (d.deposit === undefined || (d.dealType === "월세" && d.monthlyRent === undefined)) out.push("금액");
    }
  }
  if (k === "outing" && !hasAddress(s)) out.push("주소");
  // 계약서는 고객명(명칭) 또는 연락처 중 하나가 필수이고 물건지 주소는 필수가 아니다(2026-12-23). 잔금·입주는 순서가 올 때까지 고객명 또는 주소.
  const phoneOk = /\d{7,}/.test(s.draft.contactPhone ?? "");
  if (k === "contract" && !hasCustomer(s) && !phoneOk) out.push("고객명(명칭) 또는 연락처");
  if (k === "balance") {
    // 잔금(2026-12-23): 고객명(명칭) 또는 연락처, 물건지 주소, 거래 종류, 금액이 필수
    if (!hasCustomer(s) && !phoneOk) out.push("고객명(명칭) 또는 연락처");
    if (!hasAddress(s)) out.push("주소");
    out.push(...dealMissing(s.draft.dealType, s.draft.deposit, s.draft.monthlyRent, ""));
  }
  // 입주(2026-12-23): 입주일·입주시간·고객명(명칭) 또는 연락처·(직접 입력 고객이면) 고객이 원하는 거래 종류·금액이 필수. 물건지 주소·물건지 거래·메모는 준필수
  return out;
};

const DAY_WORDS: Record<ScheduleKind, [string, string]> = {
  visit: ["방문일", "방문시간"], contract: ["계약일", "계약시간"], balance: ["잔금일", "잔금시간"],
  moveIn: ["입주일", "입주시간"], outing: ["임장일", "임장시간"], other: ["날짜", "시간"],
};
const DAY_EXAMPLE: Record<ScheduleKind, string> = {
  visit: "내일", contract: "다음 주 월요일", balance: "12월 28일", moveIn: "모레", outing: "금요일", other: "내일",
};
const KIND_TITLE: Record<ScheduleKind, string> = {
  visit: "방문 일정", contract: "계약서 작성 일정", balance: "잔금 일정", moveIn: "입주 일정", outing: "임장 일정", other: "기타 일정",
};
const HINT_AFTER_RETRY = '\n자세히 입력하려면 일정 화면의 "대화로 입력"을 쓰실 수 있어요.';

/** 받침이 있으면 "을", 없으면 "를" */
const eulReul = (w: string): string => {
  const last = [...w.replace(/[^가-힣]+$/, "")].pop();
  if (!last) return "을";
  return (last.charCodeAt(0) - 0xac00) % 28 === 0 ? "를" : "을";
};

type NeedItem = { rank: number; label: string; spoken: string; example: string };
function needItem(s: AssistantAgenda, need: string): NeedItem | null {
  const k = s.draft.kind;
  const [dayL, timeL] = DAY_WORDS[k];
  const rent = s.draft.dealType === "월세";
  if (need === "날짜") return { rank: 0, label: dayL, spoken: dayL, example: DAY_EXAMPLE[k] };
  if (need === "시간") return { rank: 1, label: timeL, spoken: timeL, example: "오후 3시" };
  if (need === "업무명") return { rank: 2, label: "업무명", spoken: "업무명", example: "은행 방문" };
  if (need === "주소") return k === "balance" ? { rank: 3, label: "매물 주소", spoken: "매물 주소", example: "성내동 101-3" } : { rank: 2, label: "주소", spoken: "주소", example: "성내동 101-3" };
  if (need.startsWith("고객명")) {
    if (k === "visit") return { rank: 2, label: "고객명(또는 명칭) 또는 연락처", spoken: "고객명이나 연락처", example: "김철수 고객" };
    if (k === "contract" || k === "balance" || k === "moveIn") return { rank: 2, label: "고객명(또는 명칭) 또는 연락처", spoken: "고객명이나 연락처", example: "김철수 고객" };
    return { rank: 2, label: "고객명(또는 명칭) 또는 매물 주소 중 하나", spoken: "고객명이나 매물 주소", example: "김철수 고객" };
  }
  if (k === "balance" && need === "거래 종류") return { rank: 4, label: "거래 종류와 금액", spoken: "거래 종류와 금액", example: "전세 2억" };
  if (k === "balance" && need === "금액") return { rank: 4, label: rent ? "보증금과 월세" : "금액", spoken: rent ? "보증금과 월세" : "금액", example: rent ? "1000에 50" : "2억" };
  if (need === "거래 종류") return { rank: 3, label: "고객이 원하는 거래 종류와 금액", spoken: "거래 종류와 금액", example: "전세 2억" };
  if (need === "금액") return { rank: 3, label: rent ? "보증금과 월세" : "고객이 원하는 금액", spoken: rent ? "보증금과 월세" : "금액", example: rent ? "1000에 50" : "2억" };
  return null;
}

/** 비어 있는 필수 칸을 한 가지만 물을 때의 말(예시 포함)과 소리로 읽을 말. */
export function askFor(s: AssistantAgenda, label: string): { slot: AskedSlot | null; say: string; spoken: string } {
  const slot = slotOfLabel(label);
  const item = needItem(s, label);
  const say = item ? `${item.label}${eulReul(item.label)} 말씀해 주세요. 예: ${item.example}` : `${label}${eulReul(label)} 말씀해 주세요.`;
  const spoken = item ? `${item.spoken}${eulReul(item.spoken)} 말씀해 주세요.` : say;
  return { slot, say: s.retries >= 2 ? say + HINT_AFTER_RETRY : say, spoken };
}

/** 남은 필수 칸을 한꺼번에 알려 주는 말(AI를 쓰는 동안). 한 가지만 남았으면 askFor와 같다. */
export function askAll(s: AssistantAgenda, needs: string[]): { slot: AskedSlot | null; say: string; spoken: string } {
  const items = needs.map((n) => needItem(s, n)).filter((i): i is NeedItem => Boolean(i)).sort((a, b) => a.rank - b.rank);
  if (items.length < 2) return askFor(s, needs[0] ?? "");
  const say = `${KIND_TITLE[s.draft.kind]}을 만들려면 아래 내용이 필요해요.\n${items.map((i) => `• ${i.label}`).join("\n")}\n한 번에 말씀하셔도 돼요. 예) ${items.map((i) => i.example).join(" ")}`;
  const spokenJoined = items.map((i) => i.spoken).join(", ");
  const spoken = `${spokenJoined}${eulReul(spokenJoined)} 말씀해 주세요.`;
  return { slot: null, say: s.retries >= 2 ? say + HINT_AFTER_RETRY : say, spoken };
}

const dealMissing = (deal: DealType | undefined, deposit: number | undefined, rent: number | undefined, label: string): string[] =>
  !deal ? [`${label}거래 종류`] : deposit === undefined || (deal === "월세" && rent === undefined) ? [`${label}금액`] : [];

/** 선택 항목 중 비어 있는 것. 고객 쪽과 매물(물건지) 쪽 전체를 말해 준다. */
export function optionalMissing(s: AssistantAgenda): string[] {
  const k = s.draft.kind;
  const d = s.draft;
  if (k === "other") return d.notes.trim() ? [] : ["메모"];
  if (k === "outing") return [...(/\d{7,}/.test(d.contactPhone ?? "") ? [] : ["전화번호"]), ...(d.notes.trim() ? [] : ["메모"])];
  if (k === "moveIn") {
    const out: string[] = d.notes.trim() ? [] : ["메모"];
    if (s.matched) return out;
    if (!s.prop?.address.trim()) out.push("매물 주소");
    out.push(...dealMissing(s.prop?.dealType, s.prop?.deposit, s.prop?.monthlyRent, "매물 "));
    return out;
  }
  if (k === "balance") return [...(d.jointBrokerage === undefined ? ["공동중개 여부"] : d.jointBrokerage && !/\d{7,}/.test(d.jointBrokeragePhone ?? "") ? ["공동중개 연락처"] : []), ...(d.notes.trim() ? [] : ["메모"])];
  if (k !== "visit") {
    const out: string[] = [];
    if (!hasCustomer(s) && !(k === "contract" && /\d{7,}/.test(d.contactPhone ?? ""))) out.push("고객명 또는 명칭");
    if (!hasAddress(s)) out.push("매물 주소");
    out.push(...dealMissing(d.dealType, d.deposit, d.monthlyRent, ""));
    return out;
  }
  const out: string[] = [];
  if (s.matched) return out;
  if (!s.prop) return s.extra.length ? out : [...out, "방문 매물(주소·거래 종류·금액·유형·메모)"];
  if (!s.prop.address.trim()) out.push("매물 주소");
  out.push(...dealMissing(s.prop.dealType, s.prop.deposit, s.prop.monthlyRent, "매물 "));
  if (!s.prop.roomType) out.push("매물 유형");
  if (!s.prop.notes.trim()) out.push("매물 메모");
  return out;
}

const money = (deal: DealType, deposit?: number, rent?: number) => (deposit === undefined ? "" : formatDepositRent(deal, deposit, rent));

/** 읽은 내용을 보여 주는 줄들. 비어 있는 것은 줄 자체를 생략한다. */
export function agendaSummary(s: AssistantAgenda, customerName?: string): string {
  const d = s.draft;
  const k = d.kind;
  const lines = [k === "visit" ? "방문 일정으로 읽었어요." : `${SCHEDULE_LABEL[k]}으로 읽었어요.`];
  const when = [validDate(d.date) ? d.date.slice(5).replace("-", "월 ") + "일" : "", validTime(d.time) ? d.time : ""].filter(Boolean).join(" ");
  if (when) lines.push(`일시: ${when}`);
  if (k === "other" && d.title.trim()) lines.push(`업무명: ${d.title.trim()}`);
  const who = customerName || d.guestName.trim();
  if (agendaHasCustomer(k) && who) lines.push(`고객: ${who}${d.customerId ? " (등록 고객)" : ""}`);
  if (agendaHasCustomer(k) && !d.customerId && /\d{7,}/.test(d.contactPhone ?? "")) lines.push(`연락처: ${formatPhone(d.contactPhone ?? "")}`);
  if (k === "visit" || k === "moveIn") {
    if (!d.customerId && d.dealType) lines.push(`고객 희망: ${[d.dealType, money(d.dealType, d.deposit, d.monthlyRent)].filter(Boolean).join(" · ")}`);
    const entries = [...s.extra, { prop: s.prop, matched: s.matched }].filter((e) => e.matched || e.prop);
    entries.forEach((e, i) => {
      const label = k === "moveIn" ? "매물" : entries.length > 1 ? `방문 매물 ${i + 1}` : "방문 매물";
      if (e.matched) {
        const m = e.matched;
        lines.push(`${label}: ${[m.address + (m.roomNo ? " " + m.roomNo : ""), k === "moveIn" && m.dealType ? [m.dealType, money(m.dealType, m.deposit, m.monthlyRent)].filter(Boolean).join(" ") : ""].filter(Boolean).join(" · ")} (${k === "moveIn" ? "등록 매물" : "매칭 매물"})`);
      }
      else if (e.prop) {
        const p = e.prop;
        lines.push(`${label}: ${[p.address, p.dealType, p.roomType, p.dealType ? money(p.dealType, p.deposit, p.monthlyRent) : "", p.notes ? "메모 " + p.notes : ""].filter(Boolean).join(" · ")}`);
      }
    });
    if (d.notes.trim()) lines.push(`메모: ${d.notes.trim().replace(/\n/g, " / ")}`);
    return lines.join("\n");
  }
  if (s.matched) lines.push(`${k === "outing" ? "주소" : "매물"}: ${s.matched.address}${s.matched.roomNo ? " " + s.matched.roomNo : ""} (등록 매물)`);
  else if (s.prop?.address.trim()) lines.push(`${k === "outing" ? "주소" : "매물"}: ${s.prop.address.trim()}`);
  if (k === "outing" && /\d{7,}/.test(d.contactPhone ?? "")) lines.push(`연락처: ${[d.contactRole, formatPhone(d.contactPhone ?? "")].filter(Boolean).join(" ")}`);
  if (agendaHasDeal(k) && d.dealType) lines.push(`거래: ${[d.dealType, money(d.dealType, d.deposit, d.monthlyRent)].filter(Boolean).join(" · ")}`);
  if (agendaHasJointBrokerage(k) && d.jointBrokerage) lines.push(`공동중개: ${[cleanJointBrokerageName(d.jointBrokerageName) || "예", /\d{7,}/.test(d.jointBrokeragePhone ?? "") ? formatPhone(d.jointBrokeragePhone ?? "") : ""].filter(Boolean).join(" · ")}`);
  if (d.notes.trim()) lines.push(`메모: ${d.notes.trim().replace(/\n/g, " / ")}`);
  return lines.join("\n");
}

export function isPastAgenda(d: Pick<AgendaDraft, "date" | "time">, now = new Date()): boolean {
  if (!validDate(d.date)) return false;
  const today = scheduleDate(now);
  if (d.date < today) return true;
  return d.date === today && validTime(d.time) && d.time < new Date(now.getTime() + 9 * 3600000).toISOString().slice(11, 16);
}

export type AgendaReply = "complete" | "yes" | "no" | "missing" | "load" | "newInput" | "addSeparate" | "changeTime" | "cancel" | "other";
const COMPLETE = /^(?:이대로\s*)?(?:저장|확정|완료|만들어\s*(?:줘|주세요)?|등록(?:해\s*(?:줘|주세요))?|저장해\s*(?:줘|주세요)?|일정\s*만들어\s*(?:줘|주세요)?|이대로(?:\s*(?:해\s*줘|해\s*주세요|만들어\s*줘))?|일정\s*만들기|이대로\s*만들기)[.!\s]*$/;
const YES = /^(?:네|예|응|그래|그래요|좋아|좋아요|맞아|맞아요|그렇게\s*해\s*(?:줘|주세요)?|그렇게\s*할게(?:요)?|해\s*줘|해\s*주세요|오케이|ok)[.!\s]*$/i;
const NO = /^(?:아니|아니요|아니오|아니에요|아냐|괜찮아|괜찮아요|됐어|됐어요|없어|없어요|안\s*할래|싫어)[.!\s]*$/;
/** 비서 질문에 대한 짧은 대답 분류. 긴 문장은 other(내용 입력)로 본다. */
export function classifyAgendaReply(raw: string): AgendaReply {
  const t = raw.trim();
  if (/^(?:매물\s*추가|추가할게(?:요)?|더\s*있어(?:요)?)[.!\s]*$/.test(t)) return "yes";
  if (/^(?:취소|그만|그만할래|그만해|종료)[.!\s]*$/.test(t)) return "cancel";
  if (/^(?:추가하기|별도의?\s*일정(?:으로)?\s*추가(?:해\s*줘)?)[.!\s]*$/.test(t)) return "addSeparate";
  if (/^(?:시간\s*변경|시간\s*바꾸기|시간\s*바꿀래|시간\s*바꿔\s*줘)[.!\s]*$/.test(t)) return "changeTime";
  if (/^(?:등록\s*고객\s*)?(?:불러오기|불러올게|불러와\s*줘|불러올래)[.!\s]*$/.test(t) || /^(?:해당\s*)?리스트\s*고객(?:으로)?(?:\s*(?:만들기|만들어\s*줘|할게요?))?[.!\s]*$/.test(t)) return "load";
  if (/^(?:새로\s*입력|새로\s*입력할게|새로\s*할게|새로\s*만들어\s*줘)[.!\s]*$/.test(t) || /^(?:신규\s*고객(?:으로)?|신규로|신규\s*입력)(?:\s*(?:만들기|만들어\s*줘|할게요?))?[.!\s]*$/.test(t)) return "newInput";
  if (COMPLETE.test(t)) return "complete";
  if (/^(?:(?:빠진|추가)\s*내용(?:을)?\s*(?:알려\s*줘|알려\s*주세요|알려)?|빠진\s*거\s*(?:알려\s*줘)?|뭐가\s*빠졌어|알려\s*줘|알려\s*주세요)[.!\s?]*$/.test(t)) return "missing";
  if (YES.test(t)) return "yes";
  if (NO.test(t)) return "no";
  return "other";
}
