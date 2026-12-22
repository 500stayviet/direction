/**
 * 비서의 "오늘·내일·모레 일정" 조회(2단계). 읽기만 하고 아무것도 저장하지 않는다.
 * - 본인 것이고 팀·협업으로 공유하지 않은 일정만 보여 준다. 공유 일정은 내용도 건수도 말하지 않고 화면 안내만 한다.
 * - 종료된 일정은 뺀다(기존 다가오는 일정과 같은 기준).
 * - 전화번호·주소는 막지 않는다. 카드에 보이고(전화번호는 누르면 전화), "읽어 줘"라고 할 때 소리로 읽는다.
 */
import {
  addAgendaDays,
  agendaCustomerContact,
  agendaHasCustomer,
  agendaListSummary,
  agendaUpcomingItems,
  scheduleKindOf,
  SCHEDULE_SHORT_LABEL,
} from "@/lib/scheduleAgenda";
import type { Customer, Schedule } from "@/lib/types";
import { agendaPlace } from "@/lib/visitPlace";
import { spokenDeal, spokenPhone } from "@/lib/aiAssistantSearch";

export type BriefOffset = 0 | 1 | 2;

export type BriefEntry = {
  id: string;
  /** 화면에 보일 시각("14:30", 없으면 "미정") */
  time: string;
  kindId: string;
  kind: string;
  /** 고객 이름·업무명. 이름이 없으면 빈 글(전화번호로 바꾸지 않고, 화면과 읽기에서 그 줄을 건너뛴다) */
  subject: string;
  /** 화면에만 보이는 장소 */
  place: string;
  /** 거래 종류와 금액(예: "월세 · 보증금 5,000만 / 월세 85만"). 없으면 빈 글 */
  deal: string;
  /** 고객·연락처 전화번호. 없으면 빈 글. 카드에서 누르면 전화가 걸린다 */
  phone: string;
  /** 일정 화면과 같은 카드를 그리기 위한 원본 */
  schedule: Schedule;
  customer?: Customer;
};

export type ScheduleBrief = {
  offset: BriefOffset;
  dayLabel: "오늘" | "내일" | "모레";
  entries: BriefEntry[];
  /** 공유 중이거나 남의 일정이라 뺀 것이 있었는지(건수는 말하지 않는다) */
  hasHidden: boolean;
};

const DAY_LABELS = ["오늘", "내일", "모레"] as const;
const DAY_TOPIC = ["오늘은", "내일은", "모레는"] as const;

export const BRIEF_HIDDEN_NOTE = "공유된 일정은 일정 화면에서 확인해 주세요.";
export const BRIEF_LOADING = "일정을 불러오는 중이에요. 잠시 뒤에 다시 말씀해 주세요.";
export const BRIEF_FAILED = "일정을 불러오지 못했어요. 일정 화면에서 확인해 주세요.";

/** 본인이 만든 것이고 팀·협업으로 공유하지 않은 일정인지 */
export function isPrivateOwn(s: Schedule, myId: string | null): boolean {
  if (!myId) return false;
  if (s.ownerUserId && s.ownerUserId !== myId) return false;
  return !s.workspaceShared && !s.networkBrokerageSource;
}

/** 임장 장소를 동 단위까지만("서울 강동구 성내동 123-4" → "강동구 성내동"). 지번·호실은 뺀다 */
function outingPlace(s: Schedule): string {
  const raw = agendaPlace(s) || (s.properties ?? []).map((p) => p.address).find(Boolean) || "";
  const words = raw.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const end = words.findIndex((w) => /[가-힣](동|읍|면|리|가)$/.test(w));
  const cut = end >= 0 ? words.slice(0, end + 1) : words.filter((w) => !/\d/.test(w)).slice(0, 3);
  return cut.filter((w) => !/^(서울|서울시|서울특별시)$/.test(w)).join(" ");
}

function subjectOf(s: Schedule, customer: Customer | undefined): string {
  const kind = scheduleKindOf(s);
  if (kind === "other") return s.title?.trim() || "기타일정";
  if (kind === "outing") return outingPlace(s) || "임장";
  if (!agendaHasCustomer(kind)) return SCHEDULE_SHORT_LABEL[kind];
  return agendaCustomerContact(s, customer).name;
}

export function buildScheduleBrief(o: {
  items: readonly Schedule[];
  customers: readonly Customer[];
  /** 서울 기준 오늘(YYYY-MM-DD) */
  today: string;
  offset: BriefOffset;
  now: Date;
  myId: string | null;
}): ScheduleBrief {
  const date = addAgendaDays(o.today, o.offset);
  const ofDay = agendaUpcomingItems(o.items, o.today, o.now).filter((s) => s.visitDate === date);
  const mine = ofDay.filter((s) => isPrivateOwn(s, o.myId));
  const entries = mine.map((s): BriefEntry => {
    const kind = scheduleKindOf(s);
    const customer = s.customerId ? o.customers.find((c) => c.id === s.customerId) : undefined;
    const place = [agendaPlace(s), ...(s.properties ?? []).map((p) => p.address)].filter(Boolean)[0] ?? "";
    const sum = agendaListSummary(s, customer);
    const deal = (kind === "visit" ? sum.condition : sum.amount) ?? "";
    return {
      id: s.id,
      time: s.visitTime?.trim() || "미정",
      kindId: kind,
      kind: SCHEDULE_SHORT_LABEL[kind],
      subject: subjectOf(s, customer),
      place,
      deal,
      phone: agendaHasCustomer(kind) ? agendaCustomerContact(s, customer).phone : "",
      schedule: s,
      customer,
    };
  });
  return { offset: o.offset, dayLabel: DAY_LABELS[o.offset], entries, hasHidden: ofDay.length > mine.length };
}

/** "14:30" → "오후 2시 30분". 시각이 없으면 "시간 미정" */
export function spokenTime(time: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  if (!m) return "시간 미정";
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  const part = hour < 12 ? "오전" : "오후";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${part} ${h12}시${minute ? ` ${minute}분` : ""}`;
}

/** 화면에 보이고 기본으로 소리 내는 짧은 요약 */
export function briefSummary(brief: ScheduleBrief): string {
  const base =
    brief.entries.length === 0
      ? `${DAY_TOPIC[brief.offset]} 일정이 없어요.`
      : `${brief.dayLabel} 일정은 ${brief.entries.length}건이에요.`;
  return brief.hasHidden ? `${base} ${BRIEF_HIDDEN_NOTE}` : base;
}

/** "읽어 줘"라고 했을 때만 소리 내는 글: 시각·종류·이름·거래 종류와 금액·주소·전화번호 */
export function briefReadText(brief: ScheduleBrief): string {
  if (brief.entries.length === 0) return briefSummary(brief);
  const lines = brief.entries.map((e) => [spokenTime(e.time === "미정" ? "" : e.time), e.kind, e.subject, e.deal ? spokenDeal(e.deal) : "", e.place, e.phone ? `전화번호 ${spokenPhone(e.phone)}` : ""].filter(Boolean).join(", "));
  const tail = brief.hasHidden ? ` ${BRIEF_HIDDEN_NOTE}` : "";
  return `${briefSummary({ ...brief, hasHidden: false })} ${lines.join(". ")}.${tail}`;
}
