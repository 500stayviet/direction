/**
 * 비서의 빈 값 채우기(2단계): 값 묻기에서 "비어 있어요"로 나온 칸을 말로 채운다.
 * - 빈 값만 채우고 덮어쓰지 않는다. 칸 자체가 없는 매물 종류(관리비 항목이 없는 매매·토지·건물 등)는 채우자고 하지 않는다.
 * - 값은 규칙이 읽는다(AI 사용 안 함). 저장은 화면의 [저장하기]를 눌렀을 때만, 기존 저장 경로로 한다.
 * - 방문일정에 연결된 매물은 원본(내 비공개·계약 전 매물)에만 저장한다. 일정의 저장값은 DB(056)가 맞춘다.
 * - 방문이 아닌 일정의 사본이면 원본과 일정을 함께 저장한다.
 * 이 파일은 순수 함수만 둔다(저장·화면 없음).
 */
import { isLockedSchedule, LOCKED_SCHEDULE_MESSAGE } from "./scheduleReuse";
import { visitMemoFields, visitNotes } from "@/lib/visitPlace";
import { isPrivateOwn } from "@/lib/aiAssistantSchedule";
import { isPrivateItem } from "@/lib/aiAssistantSearch";
import { FEE_ASK_ABOVE, FEE_MAX, FIELD_DEFS, fieldDef, roOf, type FieldId, type FieldState } from "@/lib/aiAssistantFields";
import { isSchedField, planScheduleFill, SCHEDULE_FIELD_DEFS, schedFieldDef, type SchedFieldId } from "@/lib/aiAssistantScheduleFields";
import { custFieldDef, isCustField, planCustomerFill, CUSTOMER_FIELD_DEFS, type CustFieldId } from "@/lib/aiAssistantCustomerFields";
import type { Customer, ListedProperty, Property, Schedule } from "@/lib/types";

export { FEE_ASK_ABOVE, FEE_MAX };

/** 채울 칸. 실제로 채울 수 있는 칸은 항목 목록에서 fillable 인 것뿐이다 */
export type FillField = FieldId | SchedFieldId | CustFieldId;

/** 항목 목록(매물 칸 + 일정 칸)에서 화면이 쓰는 공통 정보 */
function uiDef(field: FillField): { label: string; ask?: string; example: string; choices?: string[]; parse?: (raw: string) => number | string | null; show?: (v: number | string) => string } {
  if (isCustField(field)) {
    const d = custFieldDef(field);
    return { label: d.label, ask: d.ask, example: d.example, choices: d.choices, parse: d.parse, show: d.show ? (v) => d.show!(String(v)) : undefined };
  }
  if (isSchedField(field)) {
    const d = schedFieldDef(field);
    return { label: d.label, ask: d.ask, example: d.example, choices: d.choices, parse: d.parse, show: (v) => d.show(String(v)) };
  }
  return fieldDef(field);
}
/** 눌러서 답하는 버튼 */
export const fillChoices = (field: FillField): string[] => uiDef(field).choices ?? [];

/** 한 칸의 상태: has 값 있음, empty 칸은 있고 값이 없음, noSlot 이 매물 종류에는 칸이 없음, notPartner 공동중개가 아님 */
export type FillState = FieldState;

export function fillState(p: Property, field: FillField): FillState {
  if (isSchedField(field) || isCustField(field)) return "has";
  return fieldDef(field).state?.(p) ?? "has";
}

export const FILL_FIELD_WORD = Object.fromEntries([...FIELD_DEFS.map((d) => [d.id, d.label]), ...SCHEDULE_FIELD_DEFS.map((d) => [d.id, d.label]), ...CUSTOMER_FIELD_DEFS.map((d) => [d.id, d.label])]) as Record<FillField, string>;

/** 값 묻기가 "비어 있어요"로 답했을 때 함께 내놓는 채우기 제안(대상 매물 하나) */
export type FillOffer = {
  field: FillField;
  /** 일정 안의 매물이면 그 일정과 매물 id, 매물 목록에서 고른 매물이면 listedId 만 */
  scheduleId?: string;
  propertyId?: string;
  listedId?: string;
  /** true 면 이미 값이 있는 칸을 바꾸는 작업(이전 값 → 새 값 확인 뒤 [바꾸기]) */
  change?: boolean;
  /** 고객 칸을 채울 때 대상 고객 */
  customerId?: string;
  /** 말할 때 쓰는 대상("내일 오전 10시 방문 일정 두 번째 매물(주소)") */
  label: string;
};

export const FILL_START = "채우기";
export const FILL_LATER = "나중에";
export const FILL_SAVE = "저장하기";
export const FILL_CHANGE = "바꾸기";
export const FILL_CANCEL = "취소";
export const FILL_MEMO = "메모에 남기기";
export const FILL_YES = "맞아요";
export const FILL_AGAIN = "다시 말할게요";

export function fillAskText(field: FillField): string {
  const d = uiDef(field);
  return d.ask ?? `${d.label}을(를) 말씀해 주세요. 예) ${d.example}`;
}

/** "채우시겠어요?"에 대한 짧은 답: 채우겠다(start) / 안 채우겠다(decline) / 그 밖(null). "네"를 값(있어요)으로 읽지 않으려고 값 읽기보다 먼저 본다 */
export function fillOfferAnswer(raw: string): "start" | "decline" | null {
  const t = raw.replace(/[\s.!?~,]+/g, "");
  if (/^(?:네|예|응|그래요?|좋아요?|채울게요?|채워줘|채워주세요|입력할게요?|할게요?|해요|하겠습니다|채우기)$/.test(t)) return "start";
  if (/^(?:아니요?|아뇨|싫어요?|안할래요?|괜찮아요?)$/.test(t)) return "decline";
  return null;
}

export function fillLaterWord(raw: string): boolean {
  const t = raw.replace(/[\s.!?~]+/g, "");
  return /^(?:나중에|다음에|그만|그만할게요?|됐어요?|괜찮아요?|취소|안할래요?|하지마)$/.test(t);
}

/** 말한 값을 읽는다. 읽지 못하면 null(예시를 주고 다시 묻는다). 규칙은 항목 목록(aiAssistantFields)에 있다 */
export function parseFillValue(raw: string, field: FillField): number | string | null {
  return uiDef(field).parse?.(raw) ?? null;
}

export function fillValueText(field: FillField, value: number | string): string {
  return uiDef(field).show?.(value) ?? String(value);
}

/** 그 칸이 비어 있을 때만 값을 채운 사본을 돌려준다. 이미 값이 있거나 칸이 없으면 null */
export function applyFillToProperty<T extends Property>(p: T, field: FillField, value: number | string, change = false): T | null {
  if (isSchedField(field) || isCustField(field)) return null;
  const def = fieldDef(field);
  if (!def.fillable || !def.apply || fillState(p, field) !== (change ? "has" : "empty")) return null;
  return change && def.change ? def.change(p, value) : def.apply(p, value);
}

export type FillPlan = {
  scheduleNext?: Schedule;
  scheduleBase?: Schedule;
  listedNext?: ListedProperty;
  /** 일정 저장이 실패했을 때 원본을 되돌리는 값(저장 전의 원본) */
  listedBase?: ListedProperty;
  /** 고객 칸을 채울 때 저장할 고객(한 건이라 되돌릴 대상은 없다) */
  customerNext?: Customer;
  customerBase?: Customer;
  /** 확인 문장에 적는 저장 위치 */
  where: string;
  /** 원본을 바꾸면 함께 반영되는 예정 방문일정 수 */
  upcoming?: number;
  /** 바꾸기 확인에 적을 이전 값 문장(저장 계획이 알고 있을 때) */
  before?: string;
  /** 확인 문장에 적을 새 값의 이름(고객 연결: 찾은 고객 이름) */
  customerLabel?: string;
};
export type FillBlocked = {
  error: string;
  /** 원본을 바꿀 수 없어도 내 일정이면 일정 메모에 남기자고 제안할 수 있다 */
  memo?: boolean;
  /** 값이 이 매물에 맞지 않아 저장만 막았다. 채우기는 끝내지 않고 값을 다시 묻는다 */
  retry?: boolean;
  /** 다시 물을 때 보여 줄 버튼(여러 고객 중 고르기 등). 없으면 칸의 기본 버튼 */
  choices?: string[];
};

/** 그 원본 매물이 담긴 지나지 않은 방문일정 수(확인 문장에 적는다) */
function upcomingVisits(schedules: readonly Schedule[], listedId: string, now?: Date): number {
  return schedules.filter((s) => (s.scheduleKind ?? "visit") === "visit" && !isLockedSchedule(s, now)
    && (s.properties ?? []).some((p) => p.listedFromId === listedId && !p.visitExternalId)).length;
}

/** 저장할 곳을 정한다. 확인 전(미리보기)과 저장 직전(최신 데이터)에 같은 함수를 쓴다 */
export function planFill(o: {
  offer: FillOffer;
  value: number | string;
  schedules: readonly Schedule[];
  listed: readonly ListedProperty[];
  customers?: readonly Customer[];
  myId: string | null;
  now?: Date;
}): FillPlan | FillBlocked {
  const { offer, value } = o;
  if (isCustField(offer.field)) return planCustomerFill({ change: offer.change, field: offer.field, customerId: offer.customerId, value: String(value), customers: o.customers ?? [], myId: o.myId, now: o.now });
  if (isSchedField(offer.field)) return planScheduleFill({ change: offer.change, field: offer.field, scheduleId: offer.scheduleId, value: String(value), schedules: o.schedules, customers: o.customers, myId: o.myId, now: o.now });
  const nowIso = (o.now ?? new Date()).toISOString();
  const def = fieldDef(offer.field as FieldId);
  const refuse = (p: Property): FillBlocked | null => {
    const why = def.rejects?.(p, value) ?? null;
    return why ? { error: why, retry: true } : null;
  };
  const gone: FillBlocked = { error: offer.change ? "그사이 그 칸의 값이 바뀌었거나 비어서 바꾸지 않았어요. 다시 확인해 주세요." : "그사이 그 칸이 채워졌거나 바뀌어서 저장하지 않았어요. 다시 확인해 주세요." };
  const same: FillBlocked = { error: "이미 같은 값이에요. 바꾸지 않았어요." };
  const change = offer.change === true;
  if (offer.scheduleId) {
    const sch = o.schedules.find((s) => s.id === offer.scheduleId);
    if (!sch || !isPrivateOwn(sch, o.myId)) return { error: "내 일정만 수정할 수 있어요. 일정을 찾지 못했거나 공유·다른 사람의 일정이라 저장하지 않았어요." };
    if (isLockedSchedule(sch, o.now)) return { error: LOCKED_SCHEDULE_MESSAGE };
    const props = sch.properties ?? [];
    const at = props.findIndex((p) => p.id === offer.propertyId);
    if (at < 0) return gone;
    const linkedId = props[at]!.visitExternalId ? undefined : props[at]!.listedFromId;
    if (linkedId && (sch.scheduleKind ?? "visit") === "visit") {
      // 원본이 기준: 일정 사본에는 저장하지 않는다
      const original = o.listed.find((l) => l.id === linkedId);
      if (!original) return { error: "원본 매물을 확인할 수 없어 값은 바꿀 수 없어요. 삭제됐거나 지금은 볼 수 없는 매물이에요. 일정 메모에 남겨 드릴까요?", memo: true };
      if (!isPrivateItem(original, o.myId) || original.contractCompleted) return { error: "이 매물은 내 매물이 아니거나 공유 중·계약 완료라 값은 바꿀 수 없어요. 일정 메모에 남겨 드릴까요?", memo: true };
      const why = refuse(original);
      if (why) return why;
      const next = applyFillToProperty(original, offer.field, value, change);
      if (!next) return gone;
      if (change && JSON.stringify(next) === JSON.stringify(original)) return same;
      return { listedNext: { ...next, updatedAt: nowIso }, listedBase: original, where: "원본 매물", upcoming: upcomingVisits(o.schedules, linkedId, o.now) };
    }
    const refused = refuse(props[at]!);
    if (refused) return refused;
    const filled = applyFillToProperty(props[at]!, offer.field, value, change);
    if (!filled) return gone;
    if (change && JSON.stringify(filled) === JSON.stringify(props[at])) return same;
    const scheduleNext: Schedule = { ...sch, properties: props.map((p, i) => (i === at ? filled : p)), updatedAt: nowIso };
    // 원본 매물의 사본이면 원본도 함께 바꾼다. 서로 다른 값을 두지 않으려고, 원본을 바꿀 수 없으면 값은 저장하지 않는다
    const fromId = props[at]!.listedFromId;
    if (!fromId) return { scheduleNext, scheduleBase: sch, where: "이 일정" };
    const original = o.listed.find((l) => l.id === fromId);
    if (!original) return { scheduleNext, scheduleBase: sch, where: "이 일정(원본 매물을 찾지 못했어요)" };
    if (!isPrivateItem(original, o.myId) || original.contractCompleted) {
      return { error: "이 매물의 원본이 내 매물이 아니거나 공유 중이라 값은 바꿀 수 없어요. 값이 서로 달라지면 안 되기 때문이에요. 일정 메모에 남겨 드릴까요?", memo: true };
    }
    const origRefused = refuse(original);
    if (origRefused) return { error: `원본 매물에는 값을 넣을 수 없어서 저장하지 않았어요. ${origRefused.error}` };
    const origNext = applyFillToProperty(original, offer.field, value, change);
    if (!origNext) return { error: change ? "원본 매물의 값이 이 일정의 값과 달라서 저장하지 않았어요. 값이 서로 다르지 않게 매물 화면에서 확인해 주세요." : "원본 매물에는 이미 값이 있어서 저장하지 않았어요. 값이 서로 다르지 않게 매물 화면에서 확인해 주세요." };
    return { scheduleNext, scheduleBase: sch, listedNext: { ...origNext, updatedAt: nowIso }, listedBase: original, where: "이 일정과 원본 매물" };
  }
  const original = o.listed.find((l) => l.id === offer.listedId);
  if (!original || !isPrivateItem(original, o.myId) || original.contractCompleted) return { error: "내 매물만 채울 수 있어요. 매물 화면에서 확인해 주세요." };
  const soloRefused = refuse(original);
  if (soloRefused) return soloRefused;
  const origNext = applyFillToProperty(original, offer.field, value, change);
  if (origNext && change && JSON.stringify(origNext) === JSON.stringify(original)) return same;
  return origNext ? { listedNext: { ...origNext, updatedAt: nowIso }, listedBase: original, where: "원본 매물", upcoming: upcomingVisits(o.schedules, original.id, o.now) } : gone;
}

/** 일정 메모에 남길 한 줄(규칙으로 만든다, AI 아님) */
export function fillMemoLine(offer: FillOffer, value: number | string): string {
  return `${offer.label.replace(/^.*?일정 /, "")} ${FILL_FIELD_WORD[offer.field]}: ${fillValueText(offer.field, value)}(확인 필요)`;
}

/** 내 일정의 메모 끝에 한 줄을 덧붙인 일정(기존 메모는 지우지 않는다). 일정 화면과 같은 메모 규칙(visitMemoFields)을 쓴다 */
export function planFillMemo(o: { offer: FillOffer; value: number | string; schedules: readonly Schedule[]; myId: string | null; now?: Date }): { scheduleNext: Schedule; scheduleBase: Schedule } | FillBlocked {
  const sch = o.schedules.find((s) => s.id === o.offer.scheduleId);
  if (!sch || !isPrivateOwn(sch, o.myId)) return { error: "내 일정만 메모를 남길 수 있어요. 공유·다른 사람의 일정이라 남기지 않았어요." };
  if (isLockedSchedule(sch, o.now)) return { error: LOCKED_SCHEDULE_MESSAGE };
  const prev = visitNotes(sch);
  const line = fillMemoLine(o.offer, o.value);
  if (prev.includes(line)) return { error: "같은 메모가 이미 있어요." };
  const draft = prev ? `${prev}\n${line}` : line;
  return { scheduleNext: { ...sch, ...visitMemoFields(sch, draft), updatedAt: (o.now ?? new Date()).toISOString() }, scheduleBase: sch };
}

const upcomingNote = (count?: number): string => (count ? ` 이 매물이 담긴 예정 방문일정 ${count}건에도 반영돼요.` : "");

export function fillConfirmText(offer: FillOffer, value: number | string, where: string, upcoming?: number): string {
  return `${fillQuestion(offer, value, where)}${upcomingNote(upcoming)}`;
}

function fillQuestion(offer: FillOffer, value: number | string, where: string): string {
  const both = where.startsWith("이 일정과 원본 매물");
  const shown = fillValueText(offer.field, value);
  if (isSchedField(offer.field) || isCustField(offer.field) || offer.field === "unitCounts" || offer.field === "floors" || offer.field === "parkingSpaces") return `${offer.label}의 ${FILL_FIELD_WORD[offer.field]}: ${shown}. 이대로 ${where}에 저장할까요?${both ? " 원본 매물에서 가져온 매물이라 원본 매물의 값도 함께 바뀌어요." : ""}`;
  if (offer.field === "memo") return `${offer.label}의 메모에 "${shown}"을(를) ${where}에 저장할까요?${both ? " 원본 매물에서 가져온 매물이라 원본 매물의 값도 함께 바뀌어요." : ""}`;
  return `${offer.label}의 ${FILL_FIELD_WORD[offer.field]}을(를) ${shown}${roOf(shown)} ${where}에 저장할까요?${both ? " 원본 매물에서 가져온 매물이라 원본 매물의 값도 함께 바뀌어요." : ""}`;
}

/** 이미 있는 값을 바꾸기 전 확인 문장: 이전 값(읽는 말)과 새 값을 함께 보여 준다. 메모는 덮어쓰지 않고 덧붙인다 */
export function changeConfirmText(offer: FillOffer, value: number | string, where: string, before: string, upcoming?: number): string {
  return `${changeQuestion(offer, value, where, before)}${upcomingNote(upcoming)}`;
}

function changeQuestion(offer: FillOffer, value: number | string, where: string, before: string): string {
  const both = where.startsWith("이 일정과 원본 매물");
  const shown = fillValueText(offer.field, value);
  const tail = both ? " 원본 매물에서 가져온 매물이라 원본 매물의 값도 함께 바뀌어요." : "";
  const word = FILL_FIELD_WORD[offer.field];
  if (offer.field === "memo" || offer.field === "schedMemo" || offer.field === "custMemo") return `${offer.label}의 메모 끝에 "${shown}"을(를) 덧붙여요(기존 메모는 지우지 않아요). ${where}에 저장할까요?${tail}`;
  const note = offer.field === "buildingKind" ? " 새 종류에 없는 상가수·주택수는 0으로 정리돼요." : "";
  return `${offer.label}의 ${word}을(를) 바꿔요. 이전: ${before.replace(/\.$/, "")} → 새 값: ${shown}.${note} ${where}에 저장할까요?${tail}`;
}

export type CommitResult =
  | { ok: true }
  /** clean: 아무것도 바뀌지 않음 / reverted: 원본을 저장했다가 되돌림 / inconsistent: 되돌리기까지 실패(값이 다를 수 있음) */
  | { ok: false; state: "clean" | "reverted" | "inconsistent"; why: string };

/** 저장 순서: 원본(기준 값) 먼저 → 일정. 일정 저장이 실패하면 원본을 되돌려 값이 서로 달라지지 않게 한다. 저장 함수는 바깥에서 넣는다 */
export async function commitFill(
  plan: Pick<FillPlan, "scheduleNext" | "scheduleBase" | "listedNext" | "listedBase" | "customerNext">,
  io: { saveListed: (p: ListedProperty) => Promise<unknown>; saveCustomer?: (c: Customer) => Promise<unknown>; saveSchedule: (next: Schedule, base?: Schedule) => Promise<unknown>; onRevert?: () => void }
): Promise<CommitResult> {
  let originalSaved = false;
  const whyOf = (e: unknown) => (e instanceof Error && e.message ? e.message : "");
  try {
    if (plan.listedNext) {
      await io.saveListed(plan.listedNext);
      originalSaved = true;
    }
    if (plan.customerNext) await io.saveCustomer?.(plan.customerNext);
    if (plan.scheduleNext) await io.saveSchedule(plan.scheduleNext, plan.scheduleBase);
    return { ok: true };
  } catch (e) {
    const why = whyOf(e);
    if (!originalSaved || !plan.listedBase) return { ok: false, state: "clean", why };
    io.onRevert?.();
    try {
      await io.saveListed(plan.listedBase);
      return { ok: false, state: "reverted", why };
    } catch {
      return { ok: false, state: "inconsistent", why };
    }
  }
}
