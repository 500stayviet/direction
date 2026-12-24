/**
 * 비서가 다루는 "일정 자체"의 입력 칸(장소·연락처·연락처 역할·일정명·메모). 매물 칸은 aiAssistantFields.ts.
 * - 칸 유무는 일정 만들기 화면의 규칙을 그대로 쓴다(agendaHasAddress, agendaContactToSave, agendaContactRoleToSave 등).
 * - 값은 규칙이 읽는다(AI 사용 안 함). 저장은 [저장하기]를 눌렀을 때만, 내 일정에만.
 * - 종료 시간(endTime)은 현재 어느 화면에도 입력 칸이 없어 값 칸으로 만들지 않는다. 고객 연결은 신규 등록(10단계)에서 다룬다.
 */
import { isPrivateOwn } from "@/lib/aiAssistantSchedule";
import { parsePhoneInput, type FieldState } from "@/lib/aiAssistantFields";
import type { FillBlocked, FillPlan } from "@/lib/aiAssistantFill";
import { formatPhone } from "@/lib/format";
import { agendaHasAddress, agendaHasCustomer, parseContactRole, scheduleKindOf, SCHEDULE_LABEL } from "@/lib/scheduleAgenda";
import { visitMemoFields, visitNotes } from "@/lib/visitPlace";
import type { Schedule } from "@/lib/types";

export type SchedFieldId = "schedLocation" | "schedContact" | "schedContactRole" | "schedTitle" | "schedMemo";

export type SchedFieldDef = {
  id: SchedFieldId;
  label: string;
  match: RegExp;
  example: string;
  howTo: string;
  state: (s: Schedule) => FieldState;
  /** 칸이 없을 때 이유(일정 종류별) */
  noSlotText: (s: Schedule) => string;
  parse: (raw: string) => string | null;
  apply: (s: Schedule, value: string) => Schedule;
  show: (value: string) => string;
  ask: string;
  choices?: string[];
  rejects?: (s: Schedule, value: string) => string | null;
  /** 이미 값이 있는 칸을 바꿀 때의 값 넣기(없으면 apply). 메모는 덮어쓰지 않고 덧붙인다 */
  change?: (s: Schedule, value: string) => Schedule;
};

const digitsOf = (v: string | undefined) => (v ?? "").replace(/\D/g, "");
const kindWord = (s: Schedule) => SCHEDULE_LABEL[scheduleKindOf(s)];
/** 일정 메모(방문은 장소 줄까지 합친 화면의 메모, 그 밖은 메모 칸) */
const memoOf = (s: Schedule) => (scheduleKindOf(s) === "visit" ? visitNotes(s) : s.notes ?? "");

function parseText(raw: string, max: number): string | null {
  const t = raw.trim().replace(/\s*(?:이에요|예요|입니다|이요|이야|요)[.!]?$/, "").replace(/[.!]+$/, "").trim();
  return t.length >= 1 && t.length <= max ? t : null;
}

export const SCHEDULE_FIELD_DEFS: readonly SchedFieldDef[] = [
  {
    id: "schedContactRole",
    label: "연락처 역할",
    match: /역할|누구번호|누구의번호|누구연락처/,
    example: "임차인 / 임대인 / 매도인",
    howTo: "임장 일정에 번호가 있을 때 누구의 번호인지 '임차인', '임대인', '매도인' 중에서 말씀하세요.",
    state: (s) => (scheduleKindOf(s) !== "outing" || digitsOf(s.contactPhone).length < 7 ? "noSlot" : s.contactRole ? "has" : "empty"),
    noSlotText: (s) => (scheduleKindOf(s) !== "outing" ? `${kindWord(s)}에는 연락처 역할 칸이 없어요. 임장 일정에만 있어요.` : "먼저 연락처 번호가 있어야 누구의 번호인지 입력할 수 있어요."),
    parse: (raw) => parseContactRole(raw) ?? null,
    apply: (s, v) => ({ ...s, contactRole: v as Schedule["contactRole"] }),
    show: (v) => v,
    ask: "이 번호는 누구의 번호인가요? 예) 임차인, 임대인, 매도인",
    choices: ["임차인", "임대인", "매도인"],
  },
  {
    id: "schedContact",
    label: "연락처",
    match: /연락처|전화번호|전화|번호/,
    example: "010-1234-5678 (임장 일정은 '임차인 010-1234-5678'처럼 누구의 번호인지도)",
    howTo: "번호를 숫자로 말씀하세요. 임장 일정은 '임차인 010-1234-5678'처럼 누구의 번호인지도 같이 말씀해 주세요. 등록 고객을 연결한 일정은 고객 정보의 번호를 써서 따로 입력하지 않아요.",
    state: (s) => (agendaHasCustomer(scheduleKindOf(s)) && s.customerId ? "noSlot" : digitsOf(s.contactPhone).length > 0 ? "has" : "empty"),
    noSlotText: () => "등록 고객이 연결된 일정이라 고객 정보의 번호를 써요. 일정에는 따로 입력하지 않아요.",
    parse: (raw) => {
      const phone = parsePhoneInput(raw);
      return phone ? `${phone}|${parseContactRole(raw) ?? ""}` : null;
    },
    apply: (s, v) => {
      const [phone, role] = v.split("|");
      return { ...s, contactPhone: phone, contactRole: scheduleKindOf(s) === "outing" && role ? (role as Schedule["contactRole"]) : s.contactRole };
    },
    show: (v) => {
      const [phone, role] = v.split("|");
      return `${role ? `${role} ` : ""}${formatPhone(phone!)}`;
    },
    ask: "연락처 번호를 말씀해 주세요. 예) 010-1234-5678 (임장 일정은 '임차인 010-1234-5678')",
    rejects: (s, v) => (scheduleKindOf(s) === "outing" && !v.split("|")[1] && !s.contactRole ? "임장 일정은 번호가 누구의 번호인지도 필요해요. '임차인 010-1234-5678'처럼 말씀해 주세요." : null),
  },
  {
    id: "schedLocation",
    label: "장소",
    match: /장소|만날곳|어디서/,
    example: "강동구 성내동 123-4 / 강남역 2번 출구",
    howTo: "계약서·잔금·입주·임장 일정의 장소를 주소나 이름으로 말씀하세요. 방문 일정은 장소 칸 대신 방문 매물의 주소를 써요.",
    state: (s) => (!agendaHasAddress(scheduleKindOf(s)) ? "noSlot" : (s.location ?? "").trim() ? "has" : "empty"),
    noSlotText: (s) => `${kindWord(s)}에는 장소 칸이 없어요. 방문 일정은 방문 매물의 주소를 써요.`,
    parse: (raw) => parseText(raw, 100),
    apply: (s, v) => ({ ...s, location: v.trim() }),
    show: (v) => v,
    ask: "장소를 말씀해 주세요. 예) 강동구 성내동 123-4, 강남역 2번 출구",
  },
  {
    id: "schedTitle",
    label: "일정명",
    match: /일정명|일정이름|제목|업무명/,
    example: "세무사 미팅",
    howTo: "기타 일정의 이름을 '세무사 미팅'처럼 말씀하세요. 다른 종류의 일정은 고객 이름이나 주소가 일정 이름 역할을 해서 일정명 칸이 없어요.",
    state: (s) => (scheduleKindOf(s) !== "other" ? "noSlot" : (s.title ?? "").trim() ? "has" : "empty"),
    noSlotText: (s) => `${kindWord(s)}에는 일정명 칸이 없어요. 기타 일정에만 있어요.`,
    parse: (raw) => parseText(raw, 50),
    apply: (s, v) => ({ ...s, title: v.trim() }),
    show: (v) => v,
    ask: "일정명을 말씀해 주세요. 예) 세무사 미팅",
  },
  {
    id: "schedMemo",
    label: "메모",
    match: /메모|추가내용|특이사항/,
    example: "공동현관 비밀번호 1234 / 서류 챙기기",
    howTo: "일정 메모에 적을 내용을 그대로 말씀하세요. 이미 메모가 있으면 덮어쓰지 않아요.",
    state: (s) => (memoOf(s).trim() ? "has" : "empty"),
    noSlotText: () => "",
    parse: (raw) => {
      const t = raw.trim();
      return t.length >= 1 && t.length <= 500 ? t : null;
    },
    // 방문 일정은 화면과 같은 메모 규칙(장소 줄 보존), 그 밖은 메모 칸에 그대로
    apply: (s, v) => (scheduleKindOf(s) === "visit" ? { ...s, ...visitMemoFields(s, v.trim()) } : { ...s, notes: v.trim() }),
    change: (s, v) => {
      const next = [memoOf(s).trim(), v.trim()].filter(Boolean).join("\n");
      return scheduleKindOf(s) === "visit" ? { ...s, ...visitMemoFields(s, next) } : { ...s, notes: next };
    },
    show: (v) => v.trim(),
    ask: "메모에 적을 내용을 말씀해 주세요. 예) 공동현관 비밀번호 1234",
  },
];

const BY_ID = new Map<string, SchedFieldDef>(SCHEDULE_FIELD_DEFS.map((d) => [d.id, d]));
export const isSchedField = (id: string): id is SchedFieldId => BY_ID.has(id);
export const schedFieldDef = (id: SchedFieldId): SchedFieldDef => BY_ID.get(id)!;
export function scheduleFieldOfText(n: string): SchedFieldId | null {
  for (const d of SCHEDULE_FIELD_DEFS) if (d.match.test(n)) return d.id;
  return null;
}

/** 일정 한 건의 칸 하나를 읽은 결과 */
export function valueOfSchedule(s: Schedule, id: SchedFieldId): { state: FieldState; text: string; phone?: string } {
  const def = schedFieldDef(id);
  const state = def.state(s);
  if (state === "noSlot") return { state, text: def.noSlotText(s) };
  if (state === "empty") return { state, text: `${def.label} 값이 들어 있지 않아요.` };
  if (id === "schedContact") {
    const phone = digitsOf(s.contactPhone);
    return { state, text: `연락처는 ${s.contactRole ? `${s.contactRole} ` : ""}${formatPhone(phone)}예요.`, phone };
  }
  if (id === "schedContactRole") return { state, text: `연락처는 ${s.contactRole}의 번호예요.` };
  if (id === "schedLocation") return { state, text: `장소는 ${(s.location ?? "").trim()}이에요.` };
  if (id === "schedTitle") return { state, text: `일정명은 ${(s.title ?? "").trim()}이에요.` };
  const memo = memoOf(s).trim();
  return { state, text: `메모: ${memo.length > 200 ? `${memo.slice(0, 200)}…(이하 일정 화면에서 확인)` : memo}` };
}

/** 일정의 비어 있는 칸을 채울 저장 계획. 내 일정만, 비어 있을 때만. 저장 직전에도 같은 함수로 다시 확인한다 */
export function planScheduleFill(o: { change?: boolean; field: SchedFieldId; scheduleId?: string; value: string; schedules: readonly Schedule[]; myId: string | null; now?: Date }): FillPlan | FillBlocked {
  const sch = o.schedules.find((s) => s.id === o.scheduleId);
  if (!sch || !isPrivateOwn(sch, o.myId)) return { error: "내 일정만 수정할 수 있어요. 일정을 찾지 못했거나 공유·다른 사람의 일정이라 저장하지 않았어요." };
  const def = schedFieldDef(o.field);
  if (def.state(sch) !== (o.change ? "has" : "empty")) return { error: "그사이 그 칸이 채워졌거나 바뀌어서 저장하지 않았어요. 다시 확인해 주세요." };
  const why = def.rejects?.(sch, o.value) ?? null;
  if (why) return { error: why, retry: true };
  const next = o.change && def.change ? def.change(sch, o.value) : def.apply(sch, o.value);
  if (o.change && JSON.stringify(next) === JSON.stringify(sch)) return { error: "이미 같은 값이에요. 바꾸지 않았어요." };
  return { scheduleNext: { ...next, updatedAt: (o.now ?? new Date()).toISOString() }, scheduleBase: sch, where: "이 일정" };
}
