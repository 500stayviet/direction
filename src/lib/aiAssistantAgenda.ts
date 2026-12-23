/**
 * AI 비서 3단계: 방문 일정 만들기. 말한 전체 내용을 규칙으로 읽어 칸을 채우고,
 * 빠진 것을 한꺼번에 알려 준 뒤 "이대로 일정을 만들까요?"를 묻는다. AI를 부르지 않는다(규칙으로 못 읽는 말은 빠진 내용으로 안내).
 * 일정 화면의 "대화로 입력"(한 칸씩 묻기, agendaConversation.ts)과는 별개의 흐름이다.
 * 이 파일은 상태 계산만 하고 저장·불러오기는 하지 않는다.
 */
import { parseSpokenDeal } from "./agendaDealSpeech";
import { parseSpokenRoomType } from "./agendaConversation";
import { formatDepositRent } from "./format";
import { propertyLoadTabs, propertyMatchesQuery } from "./scheduleLoadSheet";
import { agendaHasUnclearTime, emptyAgenda, parseAgendaText, scheduleDate, validDate, validTime, type AgendaDraft } from "./scheduleAgenda";
import type { Customer, DealType, ListedProperty, RoomType } from "./types";

export type AssistantProp = { address: string; dealType?: DealType; deposit?: number; monthlyRent?: number; roomType?: RoomType; notes: string };

export type AssistantAgenda = {
  draft: AgendaDraft;
  prop: AssistantProp | null;
  /** 고객과 매칭된 매물 중 말한 주소와 같은 매물(있으면 직접 입력 대신 이 매물을 넣는다) */
  matched: ListedProperty | null;
  /** 말한 이름의 등록 고객 확인이 끝났는지(불러오기·새로 입력·없음 어느 쪽이든) */
  customerChecked: boolean;
  candidates: Customer[];
  stage: "collect" | "customer" | "propOffer" | "propInput" | "final" | "past" | "conflict";
  propDeclined: boolean;
  pastOk: boolean;
};

export const newAssistantAgenda = (): AssistantAgenda => ({
  draft: emptyAgenda("visit"), prop: null, matched: null, customerChecked: false, candidates: [], stage: "collect", propDeclined: false, pastOk: false,
});

const NAME_STOP = new Set(["내일", "오늘", "모레", "오전", "오후", "방문", "일정", "다음", "이번", "새벽", "아침", "저녁", "고객"]);
const ADDRESS_RE = /([가-힣0-9]{1,15}(?:동|읍|면|로|길)\s*\d+(?:-\d+)?(?:\s*번지)?)(?:\s*(\d{1,4})\s*호)?|([가-힣]{2,10}(?:아파트|빌라|오피스텔|타워|맨션|하우스))(?:\s*(\d+)\s*동)?(?:\s*(\d{1,4})\s*호)?/;
const TIME_WORD = "(?:열\\s*한|열\\s*두|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)";

export type ReadAgenda = Partial<Pick<AgendaDraft, "date" | "time" | "guestName">> & {
  address?: string; dealType?: DealType; deposit?: number; monthlyRent?: number; roomType?: RoomType; notes?: string;
};

/** 말 한 문장에서 읽을 수 있는 것만 읽는다. 모르는 부분은 비워 두고 빠진 내용으로 안내한다. */
export function readVisitText(text: string, now = new Date()): ReadAgenda {
  const out: ReadAgenda = {};
  const rules = parseAgendaText(text, now);
  if (rules.date) out.date = rules.date;
  if (rules.time && !agendaHasUnclearTime(text)) out.time = rules.time;
  const name = text.match(/([가-힣]{2,4})\s*(?:고객님?|손님)/);
  if (name && !NAME_STOP.has(name[1]!)) out.guestName = name[1];
  const addr = ADDRESS_RE.exec(text);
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
  return out;
}

/** 읽은 내용을 지금까지의 내용에 합친다. 주소·매물 관련 말이 있거나 매물 입력 중이면 거래·금액은 매물 쪽으로 간다. */
export function mergeVisitText(s: AssistantAgenda, text: string, now = new Date()): AssistantAgenda {
  const r = readVisitText(text, now);
  const draft = { ...s.draft };
  if (r.date) draft.date = r.date;
  if (r.time) draft.time = r.time;
  if (r.guestName && !draft.customerId) draft.guestName = r.guestName;
  let prop = s.prop;
  const toProp = Boolean(r.address || prop || s.stage === "propInput");
  if (r.address) prop = { ...(prop ?? { notes: "" }), address: r.address };
  if (toProp && (r.dealType || r.roomType || (r.notes && prop))) {
    prop = { ...(prop ?? { address: "", notes: "" }), ...(r.roomType ? { roomType: r.roomType } : {}) };
    if (r.dealType) prop = { ...prop, dealType: r.dealType, deposit: r.deposit ?? (prop.dealType === r.dealType ? prop.deposit : undefined), monthlyRent: r.dealType === "월세" ? r.monthlyRent ?? (prop.dealType === r.dealType ? prop.monthlyRent : undefined) : undefined };
    if (r.notes) prop = { ...prop, notes: r.notes };
  } else if (r.dealType && !draft.customerId) {
    draft.dealType = r.dealType;
    draft.deposit = r.deposit;
    draft.monthlyRent = r.dealType === "월세" ? r.monthlyRent : undefined;
  } else if (r.notes) draft.notes = r.notes;
  const addressChanged = Boolean(r.address && r.address !== s.prop?.address);
  return { ...s, draft, prop, matched: addressChanged ? null : s.matched, customerChecked: r.guestName && r.guestName !== s.draft.guestName ? false : s.customerChecked, pastOk: false };
}

/** 같은 이름의 등록 고객(본인 것, 계약 완료 제외). 이름이 정확히 같은 것만 본다. */
export function findCustomerMatches(name: string, customers: readonly Customer[], myId: string | null | undefined): Customer[] {
  const n = name.replace(/\s+/g, "");
  if (!n || !myId) return [];
  return customers.filter((c) => !c.contractCompleted && (c.ownerUserId || c.createdBy) === myId && (c.name ?? "").replace(/\s+/g, "") === n);
}

/** 등록 고객과 매칭된 매물 중 말한 주소와 같은 매물. 없으면 null(받은 내용으로 방문 직접 입력 매물을 만든다). */
export function matchedPropertyFor(address: string, customer: Customer | undefined, properties: ListedProperty[], userId: string | null | undefined): ListedProperty | null {
  if (!customer || !address.trim()) return null;
  const usable = properties.filter((p) => !p.contractCompleted);
  return propertyLoadTabs({ properties: usable, customer, userId }).match.find((p) => propertyMatchesQuery(p, address)) ?? null;
}

export const requiredMissing = (s: AssistantAgenda): string[] => {
  const out: string[] = [];
  if (!validDate(s.draft.date)) out.push("날짜");
  if (!validTime(s.draft.time)) out.push("시간");
  if (!s.draft.customerId && !s.draft.guestName.trim()) out.push("고객명");
  return out;
};

/** 선택 항목 중 비어 있는 것. 고객 쪽과 매물 쪽 전체를 말해 준다. */
export function optionalMissing(s: AssistantAgenda): string[] {
  const out: string[] = [];
  if (!s.draft.customerId) {
    if (!s.draft.dealType) out.push("고객 거래 종류");
    else if (s.draft.deposit === undefined || (s.draft.dealType === "월세" && s.draft.monthlyRent === undefined)) out.push("고객 금액");
  }
  if (s.matched) return out;
  if (!s.prop) return [...out, "방문 매물(주소·거래 종류·금액·유형)"];
  if (!s.prop.address.trim()) out.push("매물 주소");
  if (!s.prop.dealType) out.push("매물 거래 종류");
  else if (s.prop.deposit === undefined || (s.prop.dealType === "월세" && s.prop.monthlyRent === undefined)) out.push("매물 금액");
  if (!s.prop.roomType) out.push("매물 유형");
  return out;
}

const money = (deal: DealType, deposit?: number, rent?: number) => (deposit === undefined ? "" : formatDepositRent(deal, deposit, rent));

/** 읽은 내용을 보여 주는 줄들. 비어 있는 것은 줄 자체를 생략한다. */
export function agendaSummary(s: AssistantAgenda, customerName?: string): string {
  const d = s.draft;
  const lines = ["방문 일정으로 읽었어요."];
  const when = [validDate(d.date) ? d.date.slice(5).replace("-", "월 ") + "일" : "", validTime(d.time) ? d.time : ""].filter(Boolean).join(" ");
  if (when) lines.push(`일시: ${when}`);
  const who = customerName || d.guestName.trim();
  if (who) lines.push(`고객: ${who}${d.customerId ? " (등록 고객)" : ""}`);
  if (!d.customerId && d.dealType) lines.push(`고객 희망: ${[d.dealType, money(d.dealType, d.deposit, d.monthlyRent)].filter(Boolean).join(" · ")}`);
  if (s.matched) lines.push(`방문 매물: ${s.matched.address}${s.matched.roomNo ? " " + s.matched.roomNo : ""} (매칭 매물)`);
  else if (s.prop) {
    const p = s.prop;
    lines.push(`방문 매물: ${[p.address, p.dealType, p.roomType, p.dealType ? money(p.dealType, p.deposit, p.monthlyRent) : "", p.notes ? "메모 " + p.notes : ""].filter(Boolean).join(" · ")}`);
  }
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
  if (/^(?:취소|그만|그만할래|그만해|종료)[.!\s]*$/.test(t)) return "cancel";
  if (/^(?:추가하기|별도의?\s*일정(?:으로)?\s*추가(?:해\s*줘)?)[.!\s]*$/.test(t)) return "addSeparate";
  if (/^(?:시간\s*변경|시간\s*바꾸기|시간\s*바꿀래|시간\s*바꿔\s*줘)[.!\s]*$/.test(t)) return "changeTime";
  if (/^(?:등록\s*고객\s*)?(?:불러오기|불러올게|불러와\s*줘|불러올래)[.!\s]*$/.test(t)) return "load";
  if (/^(?:새로\s*입력|새로\s*입력할게|새로\s*할게|새로\s*만들어\s*줘)[.!\s]*$/.test(t)) return "newInput";
  if (COMPLETE.test(t)) return "complete";
  if (/^(?:빠진\s*내용(?:을)?\s*(?:알려\s*줘|알려\s*주세요|알려)?|빠진\s*거\s*(?:알려\s*줘)?|뭐가\s*빠졌어|알려\s*줘|알려\s*주세요)[.!\s?]*$/.test(t)) return "missing";
  if (YES.test(t)) return "yes";
  if (NO.test(t)) return "no";
  return "other";
}
