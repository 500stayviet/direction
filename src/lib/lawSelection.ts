/**
 * 계약에 필요한 법령 개정 선별. 개정 이유 원문만 사용하고 요약을 만들지 않는다.
 * 고른 항목은 바로 공개한다. 재산세·재개발·정비사업 등 대상이 아닌 것은 고르지 않는다.
 */
export type LawCategory = "중개" | "파는 사람" | "사는 사람" | "매수 지원" | "보증·보호" | "계약서·신고";

export interface SelectedChange {
  category: LawCategory;
  /** 같은 세부 주제를 묶는 키 */
  topicKey: string;
  /** 원문 항목의 머리말 */
  heading: string;
  /** 개정 이유 원문 인용 */
  quote: string;
}

const QUOTE_LIMIT = 1500;

const compact = (value: string) => value.replace(/\s/g, "");

/** 법령 전체가 대상이 아닌 것 */
const EXCLUDED_LAW = /^(농지법|전세사기)/;
const BROKER_LAW = /^공인중개사법/;
/** 다른 법령 안의 중개사 책임·사고 */
const BROKER_LIABILITY = /(개업)?공인중개사.{0,40}(손해|배상|과실|책임)|중개의뢰인.{0,20}(손해|배상)/;
/** 항목 머리말 기준 제외 */
const EXCLUDED_TOPIC =
  /가업|영농|영어상속|저축|금융투자|투자신탁|법인세|법인의|내국법인|산업단지|창업|벤처|중소기업|중견기업|농업|어업|조합|조직|위원회|협회|체류자격|외국인 직업|공공지원|비아파트|국외|사원|주택연금|담보노후|임대관리업|부기등기|60세|기부|연금계좌|복지시설|과태료|차량|분리과세|특정법인|전략투자|비과세 단체|공익법인|기업구조조정|법인 등|사후관리|기업활동|감사인|구분지상권|서식|단기민간임대|회계|지식산업|기업도시|위탁|모니터링|추징|이자율|재개발|정비사업|주식|상장|재산가치 증가|사회복지/;

type Rule = { category: LawCategory; law: RegExp; words: RegExp };

const TAX_LAW = /^(지방세|소득세|종합부동산세|조세특례|상속세)/;
const ESTATE = /주택|부동산|토지|건축물|분양권|입주권|임대사업|상가|증여|상속/;
/** 다루는 세금은 양도·증여·상속·종합부동산·취득세뿐이다 */
/** 세목 이름이 있어야 인정한다. "증여 의제"·"시가인정" 같은 개념어는 다른 세목에도 쓰인다 */
const ALLOWED_TAX = /양도소득|양도세|증여세|상속세|종합부동산세|취득세/;
/** 그 밖의 국세·지방세 전부와 임대·사업 소득 과세 */
const OTHER_TAX =
  /재산세|등록면허세|등록세|지방교육세|지방소득세|지방소비세|주민세|자동차세|레저세|담배소비세|지역자원시설세|법인세|부가가치세|개별소비세|인지세|증권거래세|농어촌특별세|교육세|관세|임대소득|사업소득|근로소득|금융소득|간주임대료|세액공제|소득공제/;
/** 미분양만 다룬 특례는 중개 거래가 아니다. 인구감소지역 특례는 기존 주택도 해당해 남긴다 */
const unsoldOnly = (heading: string) => /미분양/.test(heading) && !/인구감소/.test(heading);
/** 다른 세목만 다룬 항목. "다주택"·"상속" 같은 낱말로 섞여 들어오지 않게 한다 */
const otherTaxOnly = (text: string) => OTHER_TAX.test(text) && !ALLOWED_TAX.test(text);
/** 위에서부터 처음 맞는 분류 하나 */
const RULES: readonly Rule[] = [
  { category: "매수 지원", law: /^지방세특례제한법/, words: /생애\s?최초.{0,30}(주택|취득)/ },
  { category: "매수 지원", law: /^상속세 및 증여세법/, words: /(혼인|출산).{0,20}증여재산\s?공제/ },
  { category: "파는 사람", law: /^(소득세|조세특례)/, words: /양도소득|양도세|1세대\s?1주택|일시적\s?2주택|다주택|주택\s?수/ },
  { category: "파는 사람", law: /^종합부동산세/, words: /주택|토지|종합부동산세|합산배제|납부유예/ },
  { category: "사는 사람", law: /^상속세/, words: /증여|상속/ },
  { category: "사는 사람", law: /^지방세/, words: /취득세|취득|증여\s?의제|시가인정액/ },
  { category: "사는 사람", law: /^(조세특례|소득세)/, words: /취득세|증여|상속|종합부동산세/ },
  { category: "사는 사람", law: /^(부동산 거래신고|국토의 계획)/, words: /토지거래|허가구역/ },
  {
    category: "보증·보호",
    law: /^(주택도시기금법|주택임대차보호법|상가건물|민간임대주택)/,
    words: /보증|임차인|임대차|임대료|관리비|우선변제|갱신/,
  },
  {
    category: "계약서·신고",
    law: /^(부동산 거래신고|주택임대차보호법|상가건물|민간임대주택|부동산등기)/,
    words: /확인.{0,3}설명|신고|계약서|허위정보|거짓|광고/,
  },
  { category: "계약서·신고", law: /^민법/, words: /계약금|해제|하자담보|임대차|전세권|대리/ },
];

/** "가. 나." 단위의 주요내용. 번호가 없으면 "한편"으로 이어 붙인 내용을 나눈다 */
export function splitReason(reason: string): string[] {
  const parts = reason
    .split(/(?:^|\s)(?=[가-하]\.\s)/)
    .map((part) => part.trim())
    .filter((part) => /^[가-하]\.\s/.test(part));
  if (parts.length) return parts;
  return reason.split(/(?<=한편),?\s+/).map((part) => part.trim()).filter(Boolean);
}

function headingOf(item: string): string {
  const text = item
    .replace(/^\[[^\]]+\]\s*/, "")
    .replace(/^◇\s*[^ ]+(\s및\s주요내용)?\s*/, "")
    .replace(/^[가-하]\.\s*/, "")
    .split(/\((?:안 )?제\d|\.\s|\s1\)\s/)[0]
    .trim();
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
}

const quoteOf = (item: string) => {
  const text = item
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\[[^\]]+\]\s*/, "")
    .replace(/^◇\s*개정이유( 및 주요내용)?\s*/, "");
  return text.length > QUOTE_LIMIT ? `${text.slice(0, QUOTE_LIMIT)}…` : text;
};

/** 머리말이 같은 개정만 같은 주제로 본다. 낱말로 묶으면 서로 다른 내용이 사라진다 */
const topicKeyOf = (lawName: string, heading: string) =>
  `${compact(lawName.replace(/ (시행령|시행규칙)$/, ""))}:${compact(heading).slice(0, 40)}`;

/** 타법개정의 이유는 원인 법률의 것이라 쓰지 않는다 */
export function isOwnAmendment(changeType: string): boolean {
  return changeType !== "타법개정";
}

export function isExcludedLaw(lawName: string): boolean {
  return EXCLUDED_LAW.test(lawName);
}

export function selectLawChanges(lawName: string, reason: string): SelectedChange[] {
  if (isExcludedLaw(lawName) || !reason.trim()) return [];
  const pick = (category: LawCategory, item: string): SelectedChange => {
    const heading = headingOf(item);
    return { category, heading, quote: quoteOf(item), topicKey: topicKeyOf(lawName, heading) };
  };
  if (BROKER_LAW.test(lawName)) {
    const whole = pick("중개", reason.trim());
    // 시행령·시행규칙은 법률과 이유가 같아도 따로 둔다
    return [{ ...whole, topicKey: `${compact(lawName)}:${compact(whole.heading).slice(0, 40)}` }];
  }
  const parts = splitReason(reason);
  const numbered = parts.every((part) => /^[가-하]\.\s/.test(part));
  // 중개사 책임은 후보로, 같은 개정의 다른 내용(임차인 보호 등)은 따로 고른다
  const liable = parts.filter((part) => BROKER_LIABILITY.test(part));
  const broker: SelectedChange[] = BROKER_LIABILITY.test(reason)
    ? [{
        ...pick("중개", liable.join(" ") || reason.trim()),
        topicKey: `${compact(lawName.replace(/ (시행령|시행규칙)$/, ""))}:중개사책임`,
      }]
    : [];
  const rest = broker.length ? (liable.length ? parts.filter((part) => !liable.includes(part)) : []) : parts;
  const selected = rest.flatMap((item) => {
    const head = item.slice(0, 160);
    // 번호가 없는 개정 이유는 머리말이 잘려 있어 첫 절("~하고," 앞)로 판정한다. 덧붙여 언급한 것만으로는 빼지 않는다
    if (unsoldOnly(numbered ? headingOf(item) : item.split(/(?<=하고|하며),\s|(?<=[함음임])\.\s/)[0])) return [];
    // 번호가 없는 문장은 머리말만으로 주제를 가릴 수 없어 전체에서 제외어를 본다
    if (EXCLUDED_TOPIC.test(numbered ? headingOf(item) : item)) return [];
    // 본문의 "부담부증여" 같은 낱말에 끌리지 않게 머리말로도 판정한다
    if (TAX_LAW.test(lawName) && (!ESTATE.test(head) || otherTaxOnly(head) || otherTaxOnly(headingOf(item)))) return [];
    const rule = RULES.find((entry) => entry.law.test(lawName) && entry.words.test(head));
    return rule ? [pick(rule.category, item)] : [];
  });
  return [...broker, ...new Map(selected.map((change) => [change.topicKey, change])).values()];
}
