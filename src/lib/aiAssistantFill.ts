/**
 * 비서의 빈 값 채우기(2단계): 값 묻기에서 "비어 있어요"로 나온 칸을 말로 채운다.
 * - 빈 값만 채우고 덮어쓰지 않는다. 칸 자체가 없는 매물 종류(관리비 항목이 없는 매매·토지·건물 등)는 채우자고 하지 않는다.
 * - 값은 규칙이 읽는다(AI 사용 안 함). 저장은 화면의 [저장하기]를 눌렀을 때만, 기존 저장 경로로 한다.
 * - 일정 안의 매물을 채우고, 원본 매물의 사본이면 원본(내 매물·비공유·같은 칸이 빔)도 함께 채운다.
 * 이 파일은 순수 함수만 둔다(저장·화면 없음).
 */
import { visitMemoFields, visitNotes } from "@/lib/visitPlace";
import { isPrivateOwn } from "@/lib/aiAssistantSchedule";
import { isPrivateItem } from "@/lib/aiAssistantSearch";
import { needsMaintenanceFee } from "@/lib/constants";
import { formatMoney, formatPhone, isTalkPhoneComplete, toKrPhoneDigits } from "@/lib/format";
import type { ListedProperty, Property, Schedule } from "@/lib/types";

export type FillField = "maintenance" | "partnerPhone";

/** 한 칸의 상태: has 값 있음, empty 칸은 있고 비어 있음, noSlot 이 매물 종류에는 칸이 없음, notPartner 공동중개가 아님 */
export type FillState = "has" | "empty" | "noSlot" | "notPartner";

export function fillState(p: Property, field: FillField): FillState {
  if (field === "maintenance") {
    const fee = p.maintenanceFee;
    if (fee !== undefined && fee !== null && !Number.isNaN(fee)) return "has";
    return needsMaintenanceFee(p.dealType, p.roomType) ? "empty" : "noSlot";
  }
  if (!p.hasPartnerAgency) return "notPartner";
  return (p.partnerAgency?.phone ?? "").replace(/\D/g, "").length >= 7 ? "has" : "empty";
}

export const FILL_FIELD_WORD: Record<FillField, string> = { maintenance: "관리비", partnerPhone: "공동중개 전화번호" };

/** 값 묻기가 "비어 있어요"로 답했을 때 함께 내놓는 채우기 제안(대상 매물 하나) */
export type FillOffer = {
  field: FillField;
  /** 일정 안의 매물이면 그 일정과 매물 id, 매물 목록에서 고른 매물이면 listedId 만 */
  scheduleId?: string;
  propertyId?: string;
  listedId?: string;
  /** 말할 때 쓰는 대상("내일 오전 10시 방문 일정 두 번째 매물(주소)") */
  label: string;
};

export const FILL_START = "채우기";
export const FILL_LATER = "나중에";
export const FILL_SAVE = "저장하기";
export const FILL_CANCEL = "취소";
export const FILL_MEMO = "메모에 남기기";
export const FILL_YES = "맞아요";
export const FILL_AGAIN = "다시 말할게요";

/** 관리비가 이 값(만원)을 넘으면 오타일 수 있어 한 번 되묻는다. 이보다 훨씬 큰 값은 읽지 않는다 */
export const FEE_ASK_ABOVE = 100;
export const FEE_MAX = 1000;

export function fillAskText(field: FillField): string {
  return field === "maintenance"
    ? "관리비를 말씀해 주세요. 예) 6만원, 관리비가 없으면 '없어요'"
    : "공동중개 전화번호를 말씀해 주세요. 예) 010-1234-5678";
}

export function fillLaterWord(raw: string): boolean {
  const t = raw.replace(/[\s.!?~]+/g, "");
  return /^(?:나중에|다음에|그만|그만할게요?|됐어요?|괜찮아요?|취소|안할래요?|하지마)$/.test(t);
}

const KOR_DIGIT: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
/** "오백", "삼십오", "육"을 숫자로(만 단위 앞부분) */
function korNumber(t: string): number | null {
  const m = t.match(/^(?:(일|이|삼|사|오|육|칠|팔|구)?백)?(?:(일|이|삼|사|오|육|칠|팔|구)?십)?(일|이|삼|사|오|육|칠|팔|구)?$/);
  if (!m || !m[0]) return null;
  const hundreds = /백/.test(m[0]) ? (m[1] ? KOR_DIGIT[m[1]]! : 1) : 0;
  const tens = /십/.test(m[0]) ? (m[2] ? KOR_DIGIT[m[2]]! : 1) : 0;
  return hundreds * 100 + tens * 10 + (m[3] ? KOR_DIGIT[m[3]]! : 0);
}

/** 말한 값을 읽는다. 읽지 못하면 null(예시를 주고 다시 묻는다). 관리비는 만원 단위 숫자, 번호는 숫자만.
 *  "한 6만원쯤", "육만 원 정도"처럼 군더더기가 붙어도 읽는다. 너무 큰 값(FEE_MAX 초과)은 읽지 않는다 */
export function parseFillValue(raw: string, field: FillField): number | string | null {
  const t = raw.replace(/[\s,]+/g, "").replace(/(?:정도|쯤|가량|대략|약|한|이요|이에요|예요|입니다|요)+/g, "");
  if (!t) return null;
  if (field === "partnerPhone") {
    if (!/\d/.test(t)) return null;
    const digits = toKrPhoneDigits(t);
    return isTalkPhoneComplete(digits) ? digits : null;
  }
  if (/^(?:관리비)?(?:없어|없음|없는데|없습니다|무료|0원?|영원|0만원?)$/.test(t)) return 0;
  const cap = (n: number) => (n <= FEE_MAX ? n : null);
  const manCheon = t.match(/(\d+)만(\d)천/);
  if (manCheon) return cap(Number(manCheon[1]) + Number(manCheon[2]) / 10);
  if (/천/.test(t)) return null;
  const man = t.match(/(\d+(?:\.\d+)?)만원?/);
  if (man) return cap(Number(man[1]));
  const won = t.match(/(\d{4,})원/);
  if (won) return cap(Number(won[1]) / 10000);
  const kor = t.match(/([일이삼사오육칠팔구십백]+)만원?/);
  if (kor) {
    const n = korNumber(kor[1]!);
    return n === null || n === 0 ? null : cap(n);
  }
  return null; // 단위가 없는 숫자("6")는 만원인지 원인지 모르니 다시 묻는다
}

export function fillValueText(field: FillField, value: number | string): string {
  return field === "maintenance" ? (value === 0 ? "0원(관리비 없음)" : `${formatMoney(Number(value))}원`) : formatPhone(String(value));
}

/** 그 칸이 비어 있을 때만 값을 채운 사본을 돌려준다. 이미 값이 있거나 칸이 없으면 null */
export function applyFillToProperty<T extends Property>(p: T, field: FillField, value: number | string): T | null {
  if (fillState(p, field) !== "empty") return null;
  if (field === "maintenance") return { ...p, maintenanceFee: Number(value) };
  return { ...p, partnerAgency: { name: p.partnerAgency?.name ?? "", dong: p.partnerAgency?.dong ?? "", phone: String(value) } };
}

export type FillPlan = {
  scheduleNext?: Schedule;
  scheduleBase?: Schedule;
  listedNext?: ListedProperty;
  /** 일정 저장이 실패했을 때 원본을 되돌리는 값(저장 전의 원본) */
  listedBase?: ListedProperty;
  /** 확인 문장에 적는 저장 위치 */
  where: string;
};
export type FillBlocked = {
  error: string;
  /** 원본을 바꿀 수 없어도 내 일정이면 일정 메모에 남기자고 제안할 수 있다 */
  memo?: boolean;
};

/** 저장할 곳을 정한다. 확인 전(미리보기)과 저장 직전(최신 데이터)에 같은 함수를 쓴다 */
export function planFill(o: {
  offer: FillOffer;
  value: number | string;
  schedules: readonly Schedule[];
  listed: readonly ListedProperty[];
  myId: string | null;
  now?: Date;
}): FillPlan | FillBlocked {
  const { offer, value } = o;
  const nowIso = (o.now ?? new Date()).toISOString();
  const gone: FillBlocked = { error: "그사이 그 칸이 채워졌거나 바뀌어서 저장하지 않았어요. 다시 확인해 주세요." };
  if (offer.scheduleId) {
    const sch = o.schedules.find((s) => s.id === offer.scheduleId);
    if (!sch || !isPrivateOwn(sch, o.myId)) return { error: "내 일정만 수정할 수 있어요. 일정을 찾지 못했거나 공유·다른 사람의 일정이라 저장하지 않았어요." };
    const props = sch.properties ?? [];
    const at = props.findIndex((p) => p.id === offer.propertyId);
    if (at < 0) return gone;
    const filled = applyFillToProperty(props[at]!, offer.field, value);
    if (!filled) return gone;
    const scheduleNext: Schedule = { ...sch, properties: props.map((p, i) => (i === at ? filled : p)), updatedAt: nowIso };
    // 원본 매물의 사본이면 원본도 함께 바꾼다. 서로 다른 값을 두지 않으려고, 원본을 바꿀 수 없으면 값은 저장하지 않는다
    const fromId = props[at]!.listedFromId;
    if (!fromId) return { scheduleNext, scheduleBase: sch, where: "이 일정" };
    const original = o.listed.find((l) => l.id === fromId);
    if (!original) return { scheduleNext, scheduleBase: sch, where: "이 일정(원본 매물을 찾지 못했어요)" };
    if (!isPrivateItem(original, o.myId) || original.contractCompleted) {
      return { error: "이 매물의 원본이 내 매물이 아니거나 공유 중이라 값은 바꿀 수 없어요. 값이 서로 달라지면 안 되기 때문이에요. 일정 메모에 남겨 드릴까요?", memo: true };
    }
    const origNext = applyFillToProperty(original, offer.field, value);
    if (!origNext) return { error: "원본 매물에는 이미 값이 있어서 저장하지 않았어요. 값이 서로 다르지 않게 매물 화면에서 확인해 주세요." };
    return { scheduleNext, scheduleBase: sch, listedNext: { ...origNext, updatedAt: nowIso }, listedBase: original, where: "이 일정과 원본 매물" };
  }
  const original = o.listed.find((l) => l.id === offer.listedId);
  if (!original || !isPrivateItem(original, o.myId) || original.contractCompleted) return { error: "내 매물만 채울 수 있어요. 매물 화면에서 확인해 주세요." };
  const origNext = applyFillToProperty(original, offer.field, value);
  return origNext ? { listedNext: { ...origNext, updatedAt: nowIso }, listedBase: original, where: "원본 매물" } : gone;
}

/** 일정 메모에 남길 한 줄(규칙으로 만든다, AI 아님) */
export function fillMemoLine(offer: FillOffer, value: number | string): string {
  return `${offer.label.replace(/^.*?일정 /, "")} ${FILL_FIELD_WORD[offer.field]}: ${fillValueText(offer.field, value)}(확인 필요)`;
}

/** 내 일정의 메모 끝에 한 줄을 덧붙인 일정(기존 메모는 지우지 않는다). 일정 화면과 같은 메모 규칙(visitMemoFields)을 쓴다 */
export function planFillMemo(o: { offer: FillOffer; value: number | string; schedules: readonly Schedule[]; myId: string | null; now?: Date }): { scheduleNext: Schedule; scheduleBase: Schedule } | FillBlocked {
  const sch = o.schedules.find((s) => s.id === o.offer.scheduleId);
  if (!sch || !isPrivateOwn(sch, o.myId)) return { error: "내 일정만 메모를 남길 수 있어요. 공유·다른 사람의 일정이라 남기지 않았어요." };
  const prev = visitNotes(sch);
  const line = fillMemoLine(o.offer, o.value);
  if (prev.includes(line)) return { error: "같은 메모가 이미 있어요." };
  const draft = prev ? `${prev}\n${line}` : line;
  return { scheduleNext: { ...sch, ...visitMemoFields(sch, draft), updatedAt: (o.now ?? new Date()).toISOString() }, scheduleBase: sch };
}

export function fillConfirmText(offer: FillOffer, value: number | string, where: string): string {
  const both = where.startsWith("이 일정과 원본 매물");
  return `${offer.label}의 ${FILL_FIELD_WORD[offer.field]}을(를) ${fillValueText(offer.field, value)}으로 ${where}에 저장할까요?${both ? " 원본 매물에서 가져온 매물이라 원본 매물의 값도 함께 바뀌어요." : ""}`;
}

export type CommitResult =
  | { ok: true }
  /** clean: 아무것도 바뀌지 않음 / reverted: 원본을 저장했다가 되돌림 / inconsistent: 되돌리기까지 실패(값이 다를 수 있음) */
  | { ok: false; state: "clean" | "reverted" | "inconsistent"; why: string };

/** 저장 순서: 원본(기준 값) 먼저 → 일정. 일정 저장이 실패하면 원본을 되돌려 값이 서로 달라지지 않게 한다. 저장 함수는 바깥에서 넣는다 */
export async function commitFill(
  plan: Pick<FillPlan, "scheduleNext" | "scheduleBase" | "listedNext" | "listedBase">,
  io: { saveListed: (p: ListedProperty) => Promise<unknown>; saveSchedule: (next: Schedule, base?: Schedule) => Promise<unknown>; onRevert?: () => void }
): Promise<CommitResult> {
  let originalSaved = false;
  const whyOf = (e: unknown) => (e instanceof Error && e.message ? e.message : "");
  try {
    if (plan.listedNext) {
      await io.saveListed(plan.listedNext);
      originalSaved = true;
    }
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
