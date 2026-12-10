import { PROPERTY_OPTIONS } from "@/lib/constants";

/**
 * 매물 옵션 문장 해석(순수·규칙 기반, AI 미사용). 음성 옵션 칸·메시지·사진(OCR)·양식이 같은 규칙을 쓴다.
 * - 말한 PROPERTY_OPTIONS 는 있음으로 모으되, 바로 뒤에서 부정한 옵션(`에어컨 없음`)은 제외한다.
 * - `optionsNone` 은 옵션 전체를 없음으로 명시했을 때만 true — `옵션 없음`, 또는 옵션 칸 안에서의 `없음`.
 *   옵션과 무관한 없음(주차 없음·보증금 없음·엘리베이터 없음 등)과 특정 옵션만의 부정은 전체 없음이 아니다.
 * - 아무것도 말하지 않았거나 인식하지 못하면 미확인(options 빈 배열, optionsNone false).
 */
export type ParsedPropertyOptions = {
  options: string[];
  /** 부정된 특정 옵션 — 추가하지 않는다 */
  negated: string[];
  optionsNone: boolean;
};

const NEG = "(?:없|무(?![가-힣])|불가)";
/** 옵션 이름 바로 뒤의 부정 */
const NEGATED_AFTER_RE = new RegExp(`^\\s*(?:은|는|이|가)?\\s*${NEG}`);
/** `옵션 없음`·`옵션은 없어요`·`옵션 전혀 없음`·`옵션: 없음`·`옵션 : 없음`(전각 콜론 포함) */
const OPTIONS_WORD_NONE_RE = new RegExp(
  `옵션\\s*[:：]?\\s*(?:은|는|이|가)?\\s*(?:전혀\\s*)?${NEG}`
);
/** 옵션 칸 안에서 값만 말한 전체 없음 */
const BARE_NONE_RE =
  /^(?:옵션\s*)?(?:없음|없어요?|없습니다|없네요?|없는데요?|없다|무|아니요?|아니오|전혀\s*없(?:음|어요?|습니다))[.!\s]*$/;

export function parsePropertyOptionsText(
  text: string,
  opts: { bareNone?: boolean } = {}
): ParsedPropertyOptions {
  const options: string[] = [];
  const negated: string[] = [];
  for (const opt of PROPERTY_OPTIONS) {
    const idx = text.indexOf(opt);
    if (idx < 0) continue;
    const tail = text.slice(idx + opt.length, idx + opt.length + 6);
    if (NEGATED_AFTER_RE.test(tail)) negated.push(opt);
    else options.push(opt);
  }
  if (options.length > 0) return { options, negated, optionsNone: false };
  const compact = text.trim();
  const none =
    OPTIONS_WORD_NONE_RE.test(compact) ||
    (opts.bareNone === true && BARE_NONE_RE.test(compact));
  return { options: [], negated, optionsNone: none };
}
