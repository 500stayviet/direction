import { PROPERTY_OPTIONS } from "@/lib/constants";
import { parsePropertyOptionsText } from "@/lib/propertyOptions";

/**
 * 신규 고객 대화 입력의 희망 옵션·고객명 해석(순수·규칙 기반, AI 미사용).
 * 매물 대화 입력과 기존 고객 대화 입력은 이 규칙을 쓰지 않는다.
 */

export type CustomerOptionsAnswer =
  /** `옵션 필요`만 말함 → 어떤 옵션인지 고르는 질문을 연다 */
  | { type: "need" }
  /** 옵션 이름을 말함 → 이미 고른 것에 더하거나 뺀 결과 */
  | { type: "items"; options: string[] };

const NEED_RE =
  /^(?:네|예|응|넵)?(?:희망)?(?:옵션(?:이|은|도)?)?(?:필요(?:해요|합니다|함|요|해|하다|하죠|있어요|있음)?|있어야(?:돼요|해요|합니다|됩니다|돼|해)|있으면좋겠어요|있음|있어요)$/;

/** 옵션 이름 바로 뒤에서 빼 달라고 한 말 */
const REMOVE_AFTER_RE = /^\s*(?:은|는|이|가|을|를)?\s*(?:빼|말고|제외|필요\s*없|불필요|무관|상관\s*없|취소)/;

/** `옵션 무관`·인식하지 못한 말은 null(기존 규칙이 처리한다) */
export function customerOptionsAnswer(
  text: string,
  selected: readonly string[] = []
): CustomerOptionsAnswer | null {
  if (NEED_RE.test(text.replace(/[\s.!?,。！？]/g, ""))) return { type: "need" };
  const parsed = parsePropertyOptionsText(text);
  const removed = new Set<string>(parsed.negated);
  for (const option of parsed.options) {
    const at = text.indexOf(option) + option.length;
    if (REMOVE_AFTER_RE.test(text.slice(at, at + 10))) removed.add(option);
  }
  const added = parsed.options.filter((option) => !removed.has(option));
  if (added.length === 0 && removed.size === 0) return null;
  const next = new Set([...selected, ...added]);
  removed.forEach((option) => next.delete(option));
  return { type: "items", options: PROPERTY_OPTIONS.filter((option) => next.has(option)) };
}

const NAME_LABEL_RE = /^(?:고객명|명칭|이름|성함|성명)(?:은|는)?(?:\s*[.:：]\s*|\s+)/;
/** 이름 뒤에 이어 말한 전화번호의 시작 */
const PHONE_START_RE = /(?:^|\s)0\s*1\s*[016789](?!\s*[가-힣])/;
const PHONE_LABEL_TAIL_RE = /\s*(?:휴대폰|핸드폰|전화)?\s*(?:번호|연락처|전화)(?:는|은)?$/;
const NAME_MAX = 40;

/**
 * 고객명 또는 명칭. `포레온 30평대 전세 고객`처럼 숫자·띄어쓰기가 있는 별칭을 통째로 받는다.
 * 뒤에 이어 말한 전화번호는 이름에 넣지 않는다.
 */
export function customerTalkName(text: string): string | undefined {
  let value = text.replace(/\s+/g, " ").trim();
  const phoneAt = value.search(PHONE_START_RE);
  if (phoneAt >= 0) value = value.slice(0, phoneAt).trim().replace(PHONE_LABEL_TAIL_RE, "");
  value = value
    .replace(NAME_LABEL_RE, "")
    .replace(/[.!?,。！？]+$/, "")
    .replace(/\s*(?:입니다|이에요|예요|이요)$/, "")
    .trim();
  if (value.length < 2 || value.length > NAME_MAX) return undefined;
  if (!/[가-힣A-Za-z]/.test(value)) return undefined;
  if (/^(?:고객명|명칭|이름|성함|성명|필요|불필요|무관|없음)$/.test(value)) return undefined;
  return value;
}
