/**
 * 비서의 값 묻기(1단계, 읽기만): 앱에 저장된 값을 대화로 알려 준다. 아무것도 저장하지 않고 AI를 부르지 않는다(값은 AI가 말하지 않는다).
 * - 일정의 N번째 매물 값("내일 방문 일정 두 번째 매물 전세가"), 오늘 임장 주소, 값 조건으로 매물 찾기("관리비 6만원인 매물").
 * - 값이 없으면 없다고 말하고, 다른 값으로 대신하지 않는다. 공동중개 번호는 공동중개 매물에 번호가 있을 때만 준다.
 * - 모든 답은 총 건수로 시작하고, 3건 이하는 특징만 브리핑하며, 4건 이상은 목록 안내와 대표 몇 건만 보여 준다.
 * - 답에는 어느 일정·몇 번째 매물인지 함께 말한다(틀렸을 때 사용자가 바로 알도록).
 */
import { agendaKindsFromText } from "@/lib/aiAssistantAgenda";
import { buildScheduleBrief, spokenTime, type BriefEntry } from "@/lib/aiAssistantSchedule";
import { formatUnitCountsLine, isBuildingType, isLandType } from "@/lib/constants";
import { FIELD_DEFS, fieldDef, fieldOfText, isHowToText, type FieldId } from "@/lib/aiAssistantFields";
import { FILL_LATER, FILL_START, type FillOffer } from "@/lib/aiAssistantFill";
import { CUSTOMER_FIELD_DEFS, custFieldDef, customerFieldOfText, isCustField, valueOfCustomer, type CustFieldId } from "@/lib/aiAssistantCustomerFields";
import { describeProperty, hasPropertyCondition, propertyConditionsOf } from "@/lib/aiAssistantPropertyPick";
import { conditionsOf, findCustomersByText, hasCondition, pickPrompt } from "@/lib/aiAssistantCustomerPick";
import { isSchedField, scheduleFieldOfText, schedFieldDef, valueOfSchedule, type SchedFieldId } from "@/lib/aiAssistantScheduleFields";
import { isPrivateItem, propertyEntry, type SearchResult } from "@/lib/aiAssistantSearch";
import { formatBuildingParking, formatMoney, formatParkingFeeText, formatPhone, getPropertyMoveInLabel } from "@/lib/format";
import { matchesPropertyListQuery } from "@/lib/propertyListView";
import { propertyListConditions } from "@/lib/listCardPresentation";
import { propertyAddressView } from "@/lib/propertyRoomNo";
import { agendaCustomerLines, agendaDealLine, parseAgendaText, SCHEDULE_SHORT_LABEL } from "@/lib/scheduleAgenda";
import type { Customer, ListedProperty, Property, PropertyWithUnit, Schedule, ScheduleKind } from "@/lib/types";
import { agendaPlace } from "@/lib/visitPlace";

export type ValueField = FieldId;

export type PropertyFilters = {
  /** 주소·유형 말(동·구·원룸·상가 …): 목록 화면의 글자 검색과 같은 규칙 */
  words: string[];
  deal?: "전세" | "월세" | "매매" | "반전세";
  maintenance?: { op: "eq" | "lte" | "gte" | "lt" | "gt"; value: number };
  /** 등록일 범위(YYYY-MM-DD, 서울 기준) */
  createdOn?: { from: string; to: string; label: string };
};

/** "…로 바꿔줘" 요청: 바꿀 값을 같은 말에서 읽었으면 value (없으면 값을 되묻는다) */
export type ChangeAsk = { value?: string };

export type ValueQuery =
  | { type: "scheduleProperty"; field: ValueField | null; ordinal?: number; date?: string; time?: string; kinds: ScheduleKind[]; change?: ChangeAsk }
  | { type: "outingAddress"; date?: string }
  /** 입력 방법을 묻는 말("관리비 어떻게 입력해"): 방법과 예시를 답한다(저장된 값은 보지 않는다) */
  | { type: "howTo"; field: ValueField }
  /** 일정 자체의 칸(장소·연락처·일정명·메모) 묻기. howTo 이면 입력 방법 답 */
  | { type: "scheduleField"; field: SchedFieldId; date?: string; time?: string; kinds: ScheduleKind[]; howTo?: boolean; change?: ChangeAsk }
  /** 고객 한 명의 칸(희망 입주일·대출·메모 등) 묻기. last4 는 같은 이름 고객을 고를 때 쓰는 번호 뒤 4자리 */
  | { type: "customerField"; field: CustFieldId; name: string; last4?: string; howTo?: boolean; change?: ChangeAsk; id?: string }
  /** 대상(매물·고객)을 말하지 않은 값 묻기·바꾸기: 기억나는 정보를 물어 대상을 찾은 뒤 이어서 처리한다. hint 는 말에 이미 들어 있던 대상 설명 */
  | { type: "pickTarget"; propField: ValueField | null; custField: CustFieldId | null; hint: string; change?: ChangeAsk }
  /** 매물 목록의 매물 한 건의 칸(대상 고르기로 정해진 뒤) */
  | { type: "listedField"; field: ValueField; listedId: string; change?: ChangeAsk }
  | { type: "propertyFind"; field: ValueField | null; filters: PropertyFilters };

/** 앞 답의 대상 기억(10분): 이어 묻기와 정정 말에 쓴다 */
export type LastValue = {
  scheduleId: string;
  /** 다시 말할 때 쓰는 앞머리("내일 오전 10시 방문 일정") */
  prefix: string;
  count: number;
  index: number | null;
  field: ValueField;
  at: number;
};

export type ValueReply = {
  text: string;
  calls?: { label: string; phone: string }[];
  actions?: string[];
  search?: SearchResult[];
  memo?: LastValue;
  /** 비어 있는 칸을 말로 채울 수 있을 때의 제안(화면이 [직접 입력할게요]를 붙인다) */
  fill?: FillOffer;
  /** 바꾸기 요청에서 같은 말에서 읽은 새 값(없으면 화면이 값을 되묻는다) */
  inline?: string;
};

export const VALUE_EXAMPLES = ["내일 방문 일정 두 번째 매물 전세가 얼마야", "오늘 임장할 곳 주소가 뭐야", "관리비 6만원인 매물 뭐야"];

const FIELD_WORD = Object.fromEntries(FIELD_DEFS.map((d) => [d.id, d.label])) as Record<ValueField, string>;
const ORDINAL_WORD = ["", "첫 번째", "두 번째", "세 번째", "네 번째", "다섯 번째", "여섯 번째", "일곱 번째", "여덟 번째", "아홉 번째", "열 번째"];
/** 받침이 있으면 true(은/는 고르기) */
const hasBatchim = (w: string) => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c <= 11171 && c % 28 !== 0;
};
const ordinalWord = (n: number) => ORDINAL_WORD[n] || `${n}번째`;

// ── 묻는 말 읽기 ─────────────────────────────────────────────────────────────

const ORDINAL_MAP: Record<string, number> = { 첫: 1, 한: 1, 일: 1, 두: 2, 이: 2, 세: 3, 삼: 3, 네: 4, 사: 4, 다섯: 5, 오: 5, 여섯: 6, 육: 6, 일곱: 7, 칠: 7, 여덟: 8, 팔: 8, 아홉: 9, 구: 9, 열: 10, 십: 10 };

function ordinalOf(n: string): number | undefined {
  const digit = n.match(/(\d{1,2})번째?(?:방문|임장|계약|잔금|입주|기타)?(?:매물|집|물건)/);
  if (digit) return Number(digit[1]);
  const word = n.match(/(첫|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(?:번째|째)\s*(?:방문|임장|계약|잔금|입주|기타)?\s*(?:매물|집|물건)/);
  return word ? ORDINAL_MAP[word[1]!] : undefined;
}

const fieldOf = (n: string): ValueField | null => fieldOfText(n);

/** "6만원"·"6만"·"60000원" → 만원 단위 숫자 */
export function parseManwon(n: string): number | undefined {
  const man = n.match(/(\d+(?:\.\d+)?)\s*만\s*원?/);
  if (man) return Number(man[1]);
  const kor = n.match(/(일|이|삼|사|오|육|칠|팔|구|십)\s*만\s*원?/);
  if (kor) return ORDINAL_MAP[kor[1]!]!;
  const won = n.match(/(\d{4,})\s*원/);
  if (won) return Number(won[1]) / 10000;
  return undefined;
}

const addDays = (ymd: string, d: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

function createdRange(n: string, today: string): PropertyFilters["createdOn"] {
  if (!/(등록|올린|입력|추가|만든)/.test(n)) return undefined;
  if (/그제|엊그제/.test(n)) return { from: addDays(today, -2), to: addDays(today, -2), label: "그제" };
  if (/어제/.test(n)) return { from: addDays(today, -1), to: addDays(today, -1), label: "어제" };
  if (/오늘/.test(n)) return { from: today, to: today, label: "오늘" };
  if (/이번주/.test(n)) return { from: addDays(today, -6), to: today, label: "이번 주" };
  return undefined;
}

/** 값을 묻는 말이면 읽은 결과, 아니면 null. 일정·고객 조회나 매물 찾기 같은 기존 말은 가로채지 않는다 */
const CUSTOMER_STOP = new Set(["내", "그", "이", "저", "새", "신규", "등록", "우리", "해당", "모든", "전체", "방문", "기존", "다른", "어떤", "무슨", "각", "한", "두"]);

const NORM_RE = /[\s.,!?~…'"“”]+/g;
const CHANGE_TAIL = /(?:\s*(?:으로|로))?\s*(?:바꿔|바꾸|바꿀|바꿨|변경|수정|고쳐|고치|정정|연결해|연결하|연결\s*시켜|지정해|지정하)\S*\s*$/;
/** 공백·기호를 뺀 글 n 의 위치를 원래 글의 위치로 */
function rawIndexOfNorm(raw: string, normEnd: number): number {
  let count = 0;
  for (let i = 0; i < raw.length; i++) {
    if (count >= normEnd) return i;
    if (!new RegExp(NORM_RE.source).test(raw[i]!)) count++;
  }
  return raw.length;
}
const fieldMatchOf = (q: ValueQuery): RegExp | null => {
  if (q.type === "scheduleProperty" && q.field) return fieldDef(q.field).match;
  if (q.type === "scheduleField") return schedFieldDef(q.field).match;
  if (q.type === "customerField") return custFieldDef(q.field).match;
  if (q.type === "pickTarget") {
    const parts = [q.propField ? fieldDef(q.propField).match.source : "", q.custField ? custFieldDef(q.custField).match.source : ""].filter(Boolean);
    return parts.length ? new RegExp(parts.join("|")) : null;
  }
  return null;
};

/**
 * 값 묻기 말, 또는 "…로 바꿔줘" 바꾸기 요청. 바꾸기는 문장 끝의 바꿔줘 말을 떼고 같은 규칙으로 대상 칸을 읽은 뒤,
 * 칸 이름 뒤의 말을 새 값으로 본다("두 번째 매물 관리비 8만원으로 바꿔줘" → 관리비, 8만원). 대상과 새 값을 나눈 뒤 대상을 다시 읽어 값 속 날짜가 일정 날짜로 읽히지 않게 한다
 */
export function parseValueQuestion(raw: string, now: Date = new Date()): ValueQuery | null {
  const cm = raw.match(CHANGE_TAIL);
  if (!cm || cm.index === undefined) return parseValueBase(raw, now);
  const body = raw.slice(0, cm.index).trim();
  if (!body) return null;
  const first = parseValueBase(body, now, true);
  const re = first ? fieldMatchOf(first) : null;
  if (!first || !re) return null;
  const n = body.replace(NORM_RE, "");
  const m = re.exec(n);
  if (!m) return null;
  const cut = rawIndexOfNorm(body, m.index + m[0].length);
  const target = parseValueBase(body.slice(0, cut), now, true);
  if (!target || target.type !== first.type) return null;
  const value = body.slice(cut).replace(/^\s*(?:은|는|을|를|이|가|도|만)\s*/, "").replace(/\s*(?:인\s*걸로|걸로|으로|로|라고|이라고|인)\s*$/, "").trim();
  if (target.type !== "scheduleProperty" && target.type !== "scheduleField" && target.type !== "customerField" && target.type !== "pickTarget") return null;
  // 고객 칸 바꾸기의 새 값은 고객을 가리키는 말(이름·명칭·거래종류·금액·유형)뿐이다. 날짜·시간 말이면 일정 옮기기이므로 맡지 않는다
  if (target.type === "scheduleField" && target.field === "schedCustomer" && value && (schedFieldDef("schedCustomer").parse(value) === null || /날짜|시간|오전|오후|모레|내일|오늘|다음|이번|요일|일정|스케줄/.test(value))) return null;
  // "김철수 고객 연결해줘", "일정에 전세 2억 투룸 손님 연결해줘"처럼 고객 말 앞에 있으면 그 말이 새 값이다
  if (target.type === "scheduleField" && target.field === "schedCustomer" && !value) {
    const between = body.match(/(?:일정|스케줄)\s*(?:에|에게)?\s*(.+?)\s*(?:고객|손님)\s*$/)?.[1]?.trim();
    const nm = body.match(/([가-힣]{2,4})(?:\((\d{4})\))?\s*(?:고객|손님)/);
    const guess = between && schedFieldDef("schedCustomer").parse(between) !== null ? between : nm && !CUSTOMER_STOP.has(nm[1]!) && !/일정|스케줄|계약|방문|임장|잔금|입주|기타|업무|이번|다음/.test(nm[1]!) ? `${nm[1]}${nm[2] ? ` ${nm[2]}` : ""}` : "";
    if (guess) return { ...target, change: { value: guess } } as ValueQuery;
  }
  return { ...target, change: { value: value || undefined } } as ValueQuery;
}

function parseValueBase(raw: string, now: Date = new Date(), changing = false): ValueQuery | null {
  const n = raw.replace(/[\s.,!?~…'"“”]+/g, "");
  if (!n) return null;
  const field = fieldOf(n);
  if (field && isHowToText(n) && !/고객|손님/.test(n)) return { type: "howTo", field };
  const ordinal = ordinalOf(n);
  const hasProperty = /매물|집|물건|공동중개/.test(n.replace(/집주인|집합|집계/g, ""));
  const today = new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
  const when = parseAgendaText(raw, now);

  // 일정의 N번째 매물(또는 일정 매물의 값): 일정 말과 값 말, 또는 몇 번째 매물이 있어야 한다
  if (ordinal !== undefined && hasProperty) {
    return { type: "scheduleProperty", field, ordinal, date: when.date, time: when.time, kinds: agendaKindsFromText(n) };
  }
  if (/일정|스케줄/.test(n) && hasProperty && field) {
    return { type: "scheduleProperty", field, date: when.date, time: when.time, kinds: agendaKindsFromText(n) };
  }
  // "방금 그 집 엘리베이터 있어?": 직전에 다룬 일정의 매물을 이어서 쓴다(앞 답이 없으면 어느 일정인지 되묻는다)
  if (field && hasProperty && /(?:그|이)(?:집|매물|물건)|방금|아까/.test(n) && !/일정|스케줄|고객|손님/.test(n)) {
    return { type: "scheduleProperty", field, kinds: [] };
  }
  // 고객 한 명의 칸: "김철수 고객 희망 입주일", "박민수 손님 대출" (이름과 고객·손님 말이 있어야 한다)
  let nameHit = raw.match(/([가-힣]{2,4})(?:\((\d{4})\))?\s*(?:고객|손님)/);
  // 이름 대신 "전세 2억 투룸 손님"처럼 거래종류·금액·유형으로 말한 고객: 고객·손님 말 앞 전체를 찾는 말로 쓴다
  const pre = raw.match(/^(.{1,40}?)\s*(?:고객|손님)/)?.[1]?.trim();
  // "월세 원룸 찾는 고객"처럼 조건 뒤에 찾는다는 말이 붙으면 칸을 묻는 말이 아니라 찾는 말이다
  const findingPre = !!pre && /(?:찾는|구하는|원하는|알아보는)$/.test(pre);
  if (pre && !findingPre && !/일정|스케줄|매물|집/.test(pre) && hasCondition(conditionsOf(pre))) nameHit = [raw, pre] as unknown as RegExpMatchArray;
  const custField = customerFieldOfText(n.replace(/([가-힣]{2,4})(?:\(\d{4}\))?(?:고객|손님)/, ""));
  if (findingPre && nameHit && nameHit[1] !== pre) nameHit = null;
  if (nameHit && custField && !CUSTOMER_STOP.has(nameHit[1]!) && !hasProperty && !/(만들|등록|추가|잡아|넣어|적어|남겨|저장|바꿔|바꾸|수정|변경|옮겨|삭제|지워|취소|완료|전화걸|걸어|연락해|채팅|카톡|문자|알림|계약|찾아|검색|일정|스케줄|전화번호)/.test(n)) {
    if (isHowToText(n)) return { type: "customerField", field: custField, name: nameHit[1]!, howTo: true };
    return { type: "customerField", field: custField, name: nameHit[1]!, last4: nameHit[2] };
  }
  // 일정 자체의 칸(매물을 말하지 않고 일정을 말했을 때): "내일 방문 일정 메모", "오늘 계약서 일정 장소"
  const schedField = scheduleFieldOfText(n);
  const scheduleWord = /일정|스케줄|임장|계약|잔금|입주|방문|업무/.test(n);
  // 고객 칸 자체를 묻는 말("일정 고객 누구야")은 "고객" 말이 있어도 일정 칸 묻기다
  // (다른 말을 가로채지 않도록 읽기는 "고객 누구/이름", 바꾸기는 바꾸기 요청일 때만)
  const custAsk = schedField !== "schedCustomer" || changing || /고객(?:이|은|의)?(?:누구|누군|이름|명|누가)|연결된고객|손님(?:이|은)?(?:누구|이름)/.test(n);
  const stripped = schedField === "schedCustomer" ? n.replace(/고객|손님/g, "") : n.replace(/고객방문/g, "");
  if (schedField && custAsk && scheduleWord && !hasProperty && !/(만들|등록|추가|잡아|넣어|적어|남겨|저장|바꿔|바꾸|수정|변경|옮겨|삭제|지워|취소|완료|전화걸|걸어|고객|손님|채팅|카톡|알림)/.test(stripped)) {
    if (isHowToText(n)) return { type: "scheduleField", field: schedField, kinds: [], howTo: true };
    return { type: "scheduleField", field: schedField, date: when.date, time: when.time, kinds: agendaKindsFromText(n) };
  }
  // 임장 주소
  if (/임장/.test(n) && /(주소|어디|곳|위치)/.test(n) && !/(만들|등록|추가|잡아|넣어)/.test(n)) {
    return { type: "outingAddress", date: when.date };
  }
  // 값 조건·값 묻기로 매물 찾기: 값 말이 있고 매물을 말했을 때만(그냥 "성내동 원룸 찾아줘"는 기존 검색이 한다)
  const maintenanceValue = /관리비/.test(n) ? parseManwon(n) : undefined;
  const createdAsk = createdRange(n, today);
  const wantsFind = maintenanceValue !== undefined || !!createdAsk || (field === "maintenance" && /[가-힣]{1,6}동|상가|원룸|투룸|빌라|아파트|오피스텔/.test(n)) || (field === "price" && !!createdAsk);
  if (!changing && !/일정|스케줄|채팅|고객|손님|변경|수정|바꿔|네비|길안내|전화|걸어/.test(n) && (hasProperty || /[가-힣]{1,6}동/.test(n)) && wantsFind) {
    const words: string[] = [];
    const dong = n.match(/([가-힣]{1,6}(?:동|읍|면))/);
    const gu = n.match(/([가-힣]{1,4}구)/);
    if (dong && !/(전세가|매매가|월세가)/.test(dong[1]!)) words.push(dong[1]!);
    else if (gu) words.push(gu[1]!);
    const type = n.match(/원룸|투룸|쓰리룸|상가|사무실|빌라|아파트|오피스텔|주택|건물|토지|다가구/);
    if (type) words.push(type[0]);
    const filters: PropertyFilters = { words };
    const deal = n.replace(/전세가|매매가|월세가/g, "").match(/반전세|전세|월세|매매/);
    if (deal) filters.deal = deal[0] as PropertyFilters["deal"];
    if (maintenanceValue !== undefined) {
      const op = /이하|밑|아래/.test(n) ? "lte" : /미만/.test(n) ? "lt" : /이상/.test(n) ? "gte" : /초과|넘는|넘어/.test(n) ? "gt" : "eq";
      filters.maintenance = { op, value: maintenanceValue };
    }
    const created = createdRange(n, today);
    if (created) filters.createdOn = created;
    return { type: "propertyFind", field: maintenanceValue !== undefined && !field ? null : field === "maintenance" && maintenanceValue !== undefined ? null : field, filters };
  }
  // 대상을 말하지 않은 값 묻기·바꾸기("관리비 8만원으로 바꿔줘", "엘리베이터 있어?"): 대상을 물어 이어서 처리한다
  const propField = field;
  const custKey = propField ? null : customerFieldOfText(n);
  if ((propField || custKey) && !/(일정|스케줄|채팅|카톡|문자|알림|네비|길안내|전화걸|걸어|만들|등록|추가|삭제|지워|취소|완료|계약|고객|손님|그집|이집|방금|아까|비밀번호|계정|공유|팀|관리자|권한|탈퇴|로그인|매물|가격|변경)/.test(n) && !isHowToText(n)) {
    const question = /(?:알려(?:줘|주세요|줄래)?|얼마(?:야|예요|에요|지|인가요|였(?:지|어|더라|죠|나)|더라|라고|죠)?|뭐(?:야|였(?:지|어|더라|죠|나)|더라|지|죠|라고|예요)|뭔지|있어|없어|가능|몇|어때|어떻게돼|어떤가)[요?]*$/.test(n);
    const re = fieldMatchOf({ type: "pickTarget", propField, custField: custKey, hint: "" });
    const m = re ? re.exec(n) : null;
    const hint = m ? raw.slice(0, rawIndexOfNorm(raw, m.index)).trim() : "";
    // 바꾸기는 말투가 분명해 대상이 없어도 받는다. 묻기는 다른 질문("시세 알려줘", "집주인 전화번호")을 가로채지 않도록 대상 정보가 말에 있을 때만 받는다
    if (changing || (question && !/시세|이자|보험|세금|취득세|조건|수수료|금리/.test(n) && (hasPropertyCondition(propertyConditionsOf(hint)) || hasCondition(conditionsOf(hint))))) {
      return { type: "pickTarget", propField, custField: custKey, hint };
    }
  }
  return null;
}

/** 앞 답이 틀렸다는 말("아니", "그거 아냐", "다른 거") */
export function isValueFix(raw: string): boolean {
  const n = raw.replace(/[\s.,!?~…]+/g, "");
  return n.length <= 10 && /^(?:아니요?|아냐|그거아냐|그게아냐|그거말고|다른거|틀렸|잘못|아닌데)/.test(n);
}

// ── 값 읽기 ─────────────────────────────────────────────────────────────────

type OneValue = { state: "value" | "empty" | "notPartner" | "noSlot"; text: string; phone?: string };

function addressText(p: Property): string {
  const view = propertyAddressView(p as PropertyWithUnit);
  return [view.base || view.display, view.detail].filter(Boolean).join(" ").trim();
}

function dealLine(p: Property): string {
  if (!p.dealType) return "";
  return agendaDealLine({ dealType: p.dealType, terms: agendaCustomerLines(p).terms }) ?? "";
}

/** 값이 없을 때의 말: 비어 있으면 "값이 들어 있지 않아요", 그 종류에 칸이 없으면 "항목이 없어요" */
function depositWord(p: Property): string {
  return p.dealType === "매매" || isBuildingType(p.roomType) || isLandType(p.roomType) ? "매매가" : "보증금";
}

function missingText(p: Property, field: ValueField, state: "empty" | "noSlot"): string {
  const word = field === "deposit" ? depositWord(p) : FIELD_WORD[field];
  if (state === "empty") return `${word} 값이 들어 있지 않아요.`;
  if (field === "parkingFee" && p.parkingType === "무") return "주차가 불가해서 주차비가 없어요.";
  if (field === "landUse" && isLandType(p.roomType) && !(p.landCategory ?? "").trim()) return "지목을 먼저 입력해야 용도지역을 입력할 수 있어요.";
  if ((field === "tenantPhone" || field === "landlordPhone") && p.hasPartnerAgency) return `공동중개 매물은 ${word} 칸이 없어요.`;
  return `이 매물 종류는 ${word} 항목이 없어요.`;
}

/** 값을 알려 준 뒤 다음에 할 말의 예시 한 줄(바꿀 수 있는 칸만) */
const changeTip = (who: string, label: string): string => `\n바꾸려면 "${who} ${label} 바꿔줘"라고 말씀해 주세요.`;

/** 채우기를 마친 뒤, 같은 대상에서 비어 있는 다른 칸을 한 줄로 알린다(없으면 빈 문자열). 원하면 이어서 채우게 한다 */
export function otherEmptyLine(o: { listed?: Property; customer?: Customer }, exceptLabel: string, who: string): string {
  const labels: string[] = [];
  if (o.listed) {
    for (const d of FIELD_DEFS) if (d.fillable && d.label !== exceptLabel && valueOfProperty(o.listed, d.id).state === "empty") labels.push(d.label);
  } else if (o.customer) {
    for (const d of CUSTOMER_FIELD_DEFS) if (d.fillable && d.label !== exceptLabel && valueOfCustomer(o.customer, d.id).state === "empty") labels.push(d.label);
  }
  if (!labels.length) return "";
  const shown = labels.slice(0, 3);
  return `\n${shown.join("·")}${labels.length > 3 ? " 등" : ""}도 비어 있어요. 이어서 채우려면 "${who} ${shown[0]} 바꿔줘"라고 말씀해 주세요.`;
}

/** 한 매물의 값 하나. 없는 값은 없다고 말하고 다른 값으로 대신하지 않는다 */
export function valueOfProperty(p: Property, field: ValueField): OneValue {
  const def = fieldDef(field);
  const state = def.state?.(p);
  if (state === "notPartner") return { state: "notPartner", text: "이 매물은 공동중개가 아니라 내 매물이에요." };
  if (state === "empty" || state === "noSlot") return { state, text: field === "partnerPhone" ? "공동중개로 등록되어 있지만 전화번호 값이 들어 있지 않아요." : missingText(p, field, state) };
  if (field === "maintenance") {
    const fee = p.maintenanceFee!;
    const inc = (p.maintenanceIncludes ?? []).length ? ` 포함 내역: ${p.maintenanceIncludes.join("·")}.` : "";
    return { state: "value", text: fee === 0 ? "관리비는 0원(없음)으로 등록되어 있어요." : `관리비는 ${formatMoney(fee)}원이에요.${inc}` };
  }
  if (field === "tenantPhone" || field === "landlordPhone") {
    const phone = (p[field] ?? "").replace(/\D/g, "");
    return { state: "value", text: `${FIELD_WORD[field]}는 ${formatPhone(phone)}예요.`, phone };
  }
  if (field === "landCategory") return { state: "value", text: `지목은 ${p.landCategory}이에요.` };
  if (field === "landUse") return { state: "value", text: `용도지역은 ${p.landUse}이에요.` };
  if (field === "landArea") return { state: "value", text: `${isBuildingType(p.roomType) ? "토지면적" : "대지면적"}은 ${p.landArea}평이에요.` };
  if (field === "buildingKind") return { state: "value", text: `건물 종류는 ${p.buildingKind}이에요.` };
  if (field === "floors") return { state: "value", text: `${(p.floorsBasement ?? 0) > 0 ? `지하 ${p.floorsBasement}층, ` : ""}지상 ${p.floorsAbove}층이에요.` };
  if (field === "buildingArea") return { state: "value", text: `건축면적은 ${p.buildingArea}평이에요.` };
  if (field === "unitCounts") return { state: "value", text: `건물 안 상가수 및 주택수는 ${formatUnitCountsLine(p.unitCounts, p.buildingKind).replace(/ · /g, ", ")}이에요.` };
  if (field === "parkingSpaces") {
    const text = formatBuildingParking(p.parkingSpacesAbove, p.parkingSpacesBasement, p.parkingSpaces);
    return { state: "value", text: text ? `주차 가능 대수는 ${text}예요.` : "주차는 불가(0대)로 등록되어 있어요." };
  }
  if (field === "partnerName") return { state: "value", text: `공동중개 상호는 ${p.partnerAgency!.name.trim()}이에요.` };
  if (field === "partnerDong") return { state: "value", text: `공동중개 소속 지역(동)은 ${p.partnerAgency!.dong.trim()}이에요.` };
  if (field === "memo") {
    const note = (p.notes ?? "").trim();
    return { state: "value", text: `메모: ${note.length > 200 ? `${note.slice(0, 200)}…(이하 매물 화면에서 확인)` : note}` };
  }
  if (field === "partnerPhone") {
    const phone = (p.partnerAgency?.phone ?? "").replace(/\D/g, "");
    const name = p.partnerAgency?.name?.trim();
    return { state: "value", text: `${name ? `${name} ` : "공동중개 "}전화번호는 ${formatPhone(phone)}예요.`, phone };
  }
  if (field === "deposit") {
    const word = depositWord(p);
    return { state: "value", text: p.deposit === 0 ? `${word}은 0원(없음)으로 등록되어 있어요.` : `${word}는 ${formatMoney(p.deposit)}원이에요.` };
  }
  if (field === "monthlyRent") return { state: "value", text: `월세는 ${formatMoney(p.monthlyRent!)}원이에요.` };
  if (field === "usableArea") return { state: "value", text: `면적은 ${p.usableArea}평이에요.` };
  if (field === "roomCount") return { state: "value", text: `방은 ${p.roomCount}개예요.` };
  if (field === "bathroomCount") return { state: "value", text: `화장실은 ${p.bathroomCount}개예요.` };
  if (field === "parkingFee") return { state: "value", text: `주차비는 ${formatParkingFeeText(p)}이에요.` };
  if (field === "elevator" || field === "parking" || field === "loan" || field === "insurance") {
    const label = { elevator: "엘베", parking: "주차", loan: "대출", insurance: "보증보험" }[field];
    const word = FIELD_WORD[field];
    const row = propertyListConditions(p as ListedProperty).flat().find((c) => c.label === label)!;
    const yes = row.value === "유" || row.value === "가능";
    return { state: "value", text: field === "elevator" ? `엘리베이터가 ${yes ? "있어요" : "없어요"}.` : `${word}${hasBatchim(word) ? "은" : "는"} ${yes ? "가능해요" : "불가해요"}.` };
  }
  if (field === "address") {
    const a = addressText(p);
    return a ? { state: "value", text: `주소는 ${a}예요.` } : { state: "empty", text: "주소 값이 들어 있지 않아요." };
  }
  if (field === "moveIn") {
    const label = getPropertyMoveInLabel(p);
    return label && label !== "-" ? { state: "value", text: `입주는 ${label}이에요.` } : { state: "empty", text: "입주일 값이 들어 있지 않아요." };
  }
  const line = dealLine(p);
  return line ? { state: "value", text: `${line}으로 등록되어 있어요.` } : { state: "empty", text: "금액 값이 들어 있지 않아요." };
}

/** 입력 방법 답 */
export function answerHowTo(field: ValueField | SchedFieldId | CustFieldId): ValueReply {
  if (isCustField(field)) {
    const d = custFieldDef(field);
    return { text: `${d.label} 입력 방법: ${d.howTo} 예) ${d.example}` };
  }
  if (isSchedField(field)) {
    const d = schedFieldDef(field);
    return { text: `${d.label} 입력 방법: ${d.howTo} 예) ${d.example}` };
  }
  const def = fieldDef(field);
  return { text: `${def.label} 입력 방법: ${def.howTo} 예) ${def.example}` };
}

function shortValue(p: Property, field: ValueField): string {
  const v = valueOfProperty(p, field);
  if (v.state !== "value") return v.state === "notPartner" ? "공동중개 아님(내 매물)" : "값 없음";
  if (field === "price") return dealLine(p);
  if (field === "maintenance") return `관리비 ${formatMoney(p.maintenanceFee)}원`;
  if (field === "partnerPhone" || field === "tenantPhone" || field === "landlordPhone") return formatPhone(v.phone ?? "");
  if (field === "address") return addressText(p);
  return v.text.replace(/\.$/, "");
}

const otherFields = (field: ValueField): ValueField[] => (["address", "price", "maintenance"] as ValueField[]).filter((f) => f !== field).slice(0, 2);

// ── 일정의 N번째 매물 ────────────────────────────────────────────────────────

type ScheduleData = { items: readonly Schedule[]; customers: readonly Customer[]; today: string; now: Date; myId: string | null };

function canonical(prefix: string, index: number, field: ValueField): string {
  return `${prefix} ${ordinalWord(index)} 매물 ${FIELD_WORD[field]}`;
}

/** 바꾸기 요청에 대한 답: 값이 있으면 새 값을 받는다(말에서 읽었으면 바로 확인으로), 비어 있으면 채우기, 비서가 못 바꾸는 칸이면 화면 안내 */
function changeReply(a: { who: string; state: string; text: string; fillable: boolean; example: string; offer: FillOffer; value?: string; memo?: LastValue }): ValueReply {
  if (a.state === "value" && !a.fillable) return { text: `${a.who}: ${a.text} 이 값은 비서로 바꿀 수 없어요. 화면에서 바꿔 주세요.`, memo: a.memo };
  if (a.state === "empty" && a.fillable) return { text: `${a.who}: ${a.text} 채우시겠어요? 입력 예) ${a.example}`, actions: [FILL_START, FILL_LATER], fill: a.offer, inline: a.value, memo: a.memo };
  if (a.state !== "value") return { text: `${a.who}: ${a.text}`, memo: a.memo };
  return { text: `${a.who}: ${a.text} 어떤 값으로 바꿀까요? 입력 예) ${a.example}`, actions: ["취소"], fill: { ...a.offer, change: true }, inline: a.value, memo: a.memo };
}

/** 바꾸기 확인 문장에 쓸 이전 값(읽는 말). 저장 계획의 이전 상태에서 읽는다 */
export function changeBeforeText(offer: FillOffer, plan: { scheduleBase?: Schedule; listedBase?: ListedProperty; customerBase?: Customer; before?: string }): string {
  if (plan.before) return plan.before;
  if (isCustField(offer.field)) return plan.customerBase ? valueOfCustomer(plan.customerBase, offer.field).text : "";
  if (isSchedField(offer.field)) return plan.scheduleBase ? valueOfSchedule(plan.scheduleBase, offer.field).text : "";
  // 원본만 바꾸는 계획에는 일정이 없다
  const p = offer.scheduleId && plan.scheduleBase ? plan.scheduleBase.properties?.find((x) => x.id === offer.propertyId) : plan.listedBase;
  return p ? valueOfProperty(p, offer.field as ValueField).text : "";
}

function answerOneSchedule(entry: BriefEntry, q: Extract<ValueQuery, { type: "scheduleProperty" }>, prefix: string): ValueReply {
  const props = entry.schedule.properties ?? [];
  const field = q.field ?? "price";
  if (props.length === 0) return { text: `${prefix}에는 매물이 없어요.` };
  if (q.ordinal === undefined) {
    // 몇 번째인지 말하지 않았다: 매물이 3개 이하면 하나씩 브리핑하고, 그 이상이면 번호를 골라 달라고 한다
    const head = `${prefix}에는 매물이 ${props.length}개 있어요.`;
    if (props.length <= 3) {
      const lines = props.map((p, i) => `${ordinalWord(i + 1)}: ${addressText(p) || "주소 없음"} · ${shortValue(p, field)}`);
      return { text: `${head} ${FIELD_WORD[field]}을 알려 드릴게요. ${lines.join(" / ")}`, memo: { scheduleId: entry.id, prefix, count: props.length, index: null, field, at: Date.now() } };
    }
    return { text: `${head} 몇 번째 매물인지 말씀해 주세요.`, actions: props.slice(0, 5).map((_, i) => canonical(prefix, i + 1, field)) };
  }
  if (q.ordinal < 1 || q.ordinal > props.length) {
    return { text: `${prefix}의 매물은 ${props.length}개예요. 몇 번째인지 다시 말씀해 주세요.`, actions: props.slice(0, 5).map((_, i) => canonical(prefix, i + 1, field)) };
  }
  const p = props[q.ordinal - 1]!;
  const who = `${prefix} ${ordinalWord(q.ordinal)} 매물(${addressText(p) || "주소 미입력"})`;
  const v = valueOfProperty(p, field);
  const memo: LastValue = { scheduleId: entry.id, prefix, count: props.length, index: q.ordinal, field, at: Date.now() };
  if (q.change) {
    const offer: FillOffer = { field, scheduleId: entry.id, propertyId: p.id, label: `${prefix} ${ordinalWord(q.ordinal)} 매물(${addressText(p) || "주소 미입력"})` };
    return changeReply({ who, state: v.state, text: v.text, fillable: fieldDef(field).fillable, example: fieldDef(field).example, offer, value: q.change.value, memo });
  }
  if (v.state === "value") {
    const text = ["partnerPhone", "partnerName", "partnerDong", "tenantPhone", "landlordPhone", "memo", "landCategory", "landUse", "landArea", "buildingKind", "floors", "buildingArea", "unitCounts", "parkingSpaces"].includes(field) ? `${who}의 ${v.text}` : `${who}은(는) ${v.text}`;
    return { text, calls: v.phone ? [{ label: `전화 걸기 ${formatPhone(v.phone)}`, phone: v.phone }] : undefined, memo };
  }
  // 비어 있는 칸(채울 수 있는 값)이면 말로 채우자고 제안한다. 칸이 없거나 공동중개가 아니면 사실만 말하고 같은 매물의 다른 값을 제안한다
  if (v.state === "empty" && fieldDef(field).fillable) {
    return { text: `${who}: ${v.text} 채우시겠어요? 입력 예) ${fieldDef(field).example}`, actions: [FILL_START, FILL_LATER], fill: { field, scheduleId: entry.id, propertyId: p.id, label: `${prefix} ${ordinalWord(q.ordinal)} 매물(${addressText(p) || "주소 미입력"})` }, memo };
  }
  return { text: `${who}: ${v.text}`, actions: otherFields(field).map((f) => canonical(prefix, q.ordinal!, f)), memo };
}

/** 일정의 N번째 매물 값. 같은 조건의 일정이 여럿이면 시각·순서로 구분해 말한다 */
export function answerScheduleProperty(q: Extract<ValueQuery, { type: "scheduleProperty" }>, o: ScheduleData & { last?: LastValue | null }): ValueReply {
  const field = q.field ?? "price";
  // 날짜 말이 없으면 직전에 다룬 일정을 이어서 쓴다
  if (!q.date && o.last && Date.now() - o.last.at < 10 * 60_000) {
    const hit = o.items.find((s) => s.id === o.last!.scheduleId);
    if (hit) {
      if (q.ordinal === undefined && o.last.index) q = { ...q, ordinal: o.last.index };
      const entry: BriefEntry = { id: hit.id, date: hit.visitDate ?? "", time: hit.visitTime ?? "미정", kindId: "visit", kind: "", subject: "", place: "", deal: "", phone: "", schedule: hit };
      return answerOneSchedule(entry, q, o.last.prefix);
    }
  }
  if (!q.date) {
    const base = { type: "scheduleProperty" as const, field, ordinal: q.ordinal, kinds: q.kinds };
    return {
      text: "어느 날의 일정인가요? 날짜와 함께 말씀해 주세요.",
      actions: ["오늘", "내일", "모레"].map((d) => `${d} ${base.kinds.length ? SCHEDULE_SHORT_LABEL[base.kinds[0]!] : "방문"} 일정 ${q.ordinal ? ordinalWord(q.ordinal) + " 매물" : "매물"} ${FIELD_WORD[field]}`),
    };
  }
  const offset = dayDiff(q.date, o.today);
  const brief = buildScheduleBrief({ items: o.items, customers: o.customers, today: o.today, now: o.now, myId: o.myId, offset });
  const day = brief.dayLabel;
  const kindWord = q.kinds.length === 1 ? SCHEDULE_SHORT_LABEL[q.kinds[0]!] : "";
  let entries = q.kinds.length ? brief.entries.filter((e) => q.kinds.includes(e.kindId as ScheduleKind)) : brief.entries.filter((e) => (e.schedule.properties ?? []).length > 0);
  if (q.time) entries = entries.filter((e) => e.time === q.time);
  const label = `${day}${q.time ? ` ${spokenTime(q.time)}` : ""} ${kindWord || "매물이 있는"} 일정`.replace(/\s+/g, " ").trim();
  if (entries.length === 0) return { text: `${label}이 없어요.` };

  const prefixOf = (e: BriefEntry) => `${day} ${spokenTime(e.time)} ${e.kind || "방문"} 일정`;
  if (entries.length === 1) return answerOneSchedule(entries[0]!, q, prefixOf(entries[0]!));
  if (q.change) return { text: `${label}이 ${entries.length}건이에요. 시각을 넣어 다시 말씀해 주세요. 예) ${prefixOf(entries[0]!)} ${q.ordinal ? `${ordinalWord(q.ordinal)} 매물` : "첫 번째 매물"} ${FIELD_WORD[field]} 바꿔줘` };

  const sameTime = entries.every((e) => e.time === entries[0]!.time);
  if (!sameTime || entries.length > 3) {
    // 시각이 다르면 번호를 붙여 보여 주고 고르게 한다(시각으로 말하면 그 일정으로 읽는다)
    const lines = entries.slice(0, 5).map((e, i) => `${i + 1}) ${spokenTime(e.time)}${e.subject ? ` ${e.subject}` : ""}`);
    return {
      text: `${label}이 ${entries.length}건이에요. ${lines.join(", ")}. 어느 일정인지 골라 주세요.${entries.length > 5 ? " 나머지는 일정 화면에서 확인해 주세요." : ""}`,
      actions: entries.slice(0, 5).map((e) => `${day} ${spokenTime(e.time)} ${e.kind || "방문"} 일정 ${q.ordinal ? ordinalWord(q.ordinal) + " 매물" : "매물"} ${FIELD_WORD[field]}`),
    };
  }
  // 같은 시각의 같은 조건 일정이 3건 이하: 구분되는 정보(고객·첫 매물 주소)를 붙여 건별로 모두 답한다
  const parts = entries.map((e, i) => {
    const props = e.schedule.properties ?? [];
    const who = [e.subject, props[0] ? addressText(props[0]) : ""].filter(Boolean).join(" · ") || `${i + 1}번째 일정`;
    if (q.ordinal === undefined) return `${i + 1}번째(${who}): 매물 ${props.length}개`;
    const p = props[q.ordinal - 1];
    if (!p) return `${i + 1}번째(${who}): 매물이 ${props.length}개뿐이에요`;
    return `${i + 1}번째(${who}): ${shortValue(p, field)}`;
  });
  const first = entries[0]!;
  return { text: `${label}이 ${entries.length}건이에요. ${q.ordinal ? `${ordinalWord(q.ordinal)} 매물의 ${FIELD_WORD[field]}` : "매물 수"}: ${parts.join(" / ")}`, memo: { scheduleId: first.id, prefix: prefixOf(first), count: (first.schedule.properties ?? []).length, index: q.ordinal ?? null, field, at: Date.now() } };
}

// ── 고객 한 명의 칸 ─────────────────────────────────────────────────────────

/** 이름으로 내 고객을 찾아 칸 하나를 읽는다. 같은 이름이 여럿이면 번호 뒤 4자리로 고르게 한다. 비어 있으면 채우자고 제안한다 */
export function answerCustomerField(q: Extract<ValueQuery, { type: "customerField" }>, o: { customers: readonly Customer[]; myId: string | null }): ValueReply {
  const def = custFieldDef(q.field);
  const word = `'${q.name}${q.last4 ? ` ${q.last4}` : ""}'`;
  const found = q.id ? o.customers.filter((c) => c.id === q.id && !c.contractCompleted && (c.ownerUserId || c.createdBy) === o.myId) : findCustomersByText(`${q.name}${q.last4 ? ` ${q.last4}` : ""}`, o.customers, o.myId);
  if (found.length === 0) return { text: `내 고객 중에서 ${word}에 맞는 고객을 찾지 못했어요. 이름이나 '전세 2억 투룸'처럼 거래종류·금액·유형으로 말씀해 주세요. 계약이 끝났거나 공유받은 고객은 찾지 않아요.` };
  if (found.length > 1) {
    const pick = pickPrompt(found, word);
    return { text: pick.text, actions: pick.choices.map((l) => `${l} 고객 ${def.label}`) };
  }
  const c = found[0]!;
  const who = `${c.name} 고객`;
  const v = valueOfCustomer(c, q.field);
  if (q.change) return changeReply({ who, state: v.state === "has" ? "value" : v.state, text: v.text, fillable: def.fillable, example: def.example, offer: { field: q.field, customerId: c.id, label: who }, value: q.change.value });
  if (v.state === "has") return { text: `${who}의 ${v.text}${def.fillable ? changeTip(who, def.label) : ""}` };
  if (v.state === "empty" && def.fillable) return { text: `${who}: ${v.text} 채우시겠어요? 입력 예) ${def.example}`, actions: [FILL_START, FILL_LATER], fill: { field: q.field, customerId: c.id, label: who } };
  return { text: `${who}: ${v.text}` };
}

// ── 일정 자체의 칸 ──────────────────────────────────────────────────────────

/** 일정의 장소·연락처·일정명·메모 값. 날짜(시각)로 일정을 찾고, 여럿이면 골라 달라고 한다. 비어 있으면 채우자고 제안한다 */
export function answerScheduleField(q: Extract<ValueQuery, { type: "scheduleField" }>, o: ScheduleData): ValueReply {
  const word = schedFieldDef(q.field).label;
  if (!q.date) {
    return { text: "어느 날의 일정인가요? 날짜와 함께 말씀해 주세요.", actions: ["오늘", "내일", "모레"].map((d) => `${d} ${q.kinds.length ? SCHEDULE_SHORT_LABEL[q.kinds[0]!] : "방문"} 일정 ${word}`) };
  }
  const brief = buildScheduleBrief({ items: o.items, customers: o.customers, today: o.today, now: o.now, myId: o.myId, offset: dayDiff(q.date, o.today) });
  const day = brief.dayLabel;
  let entries = q.kinds.length ? brief.entries.filter((e) => q.kinds.includes(e.kindId as ScheduleKind)) : brief.entries;
  if (q.time) entries = entries.filter((e) => e.time === q.time);
  const kindWord = q.kinds.length === 1 ? SCHEDULE_SHORT_LABEL[q.kinds[0]!] : "";
  const label = `${day}${q.time ? ` ${spokenTime(q.time)}` : ""} ${kindWord} 일정`.replace(/\s+/g, " ").trim();
  if (entries.length === 0) return { text: `${label}이 없어요.` };
  const prefixOf = (e: BriefEntry) => `${day} ${spokenTime(e.time)} ${e.kind || "방문"} 일정`;
  if (entries.length > 1 && q.change) return { text: `${label}이 ${entries.length}건이에요. 시각을 넣어 다시 말씀해 주세요. 예) ${day} ${spokenTime(entries[0]!.time)} ${entries[0]!.kind || "방문"} 일정 ${word} 바꿔줘` };
  if (entries.length > 1) {
    const lines = entries.slice(0, 5).map((e, i) => `${i + 1}) ${spokenTime(e.time)} ${e.kind || "방문"}${e.subject ? ` ${e.subject}` : ""}`);
    return { text: `${label}이 ${entries.length}건이에요. ${lines.join(", ")}. 어느 일정인지 골라 주세요.${entries.length > 5 ? " 나머지는 일정 화면에서 확인해 주세요." : ""}`, actions: entries.slice(0, 5).map((e) => `${prefixOf(e)} ${word}`) };
  }
  const e = entries[0]!;
  const prefix = prefixOf(e);
  const v = valueOfSchedule(e.schedule, q.field, o.customers);
  if (q.change) return changeReply({ who: prefix, state: v.state === "has" ? "value" : v.state, text: v.text, fillable: true, example: schedFieldDef(q.field).example, offer: { field: q.field, scheduleId: e.id, label: prefix }, value: q.change.value });
  if (v.state === "has") return { text: `${prefix}의 ${v.text}`, calls: v.phone ? [{ label: `전화 걸기 ${formatPhone(v.phone)}`, phone: v.phone }] : undefined };
  if (v.state === "empty") return { text: `${prefix}: ${v.text} 채우시겠어요? 입력 예) ${schedFieldDef(q.field).example}`, actions: [FILL_START, FILL_LATER], fill: { field: q.field, scheduleId: e.id, label: prefix } };
  return { text: `${prefix}: ${v.text}` };
}

// ── 매물 목록의 매물 한 건 ───────────────────────────────────────────────────

/** 대상 고르기로 정해진 내 매물의 칸 하나를 읽거나(비어 있으면 채우기 제안) 바꾼다 */
export function answerListedField(q: Extract<ValueQuery, { type: "listedField" }>, o: { items: readonly ListedProperty[]; myId: string | null }): ValueReply {
  const p = o.items.find((x) => x.id === q.listedId);
  if (!p || !isPrivateItem(p, o.myId) || p.contractCompleted) return { text: "내 매물만 다룰 수 있어요. 매물을 찾지 못했거나 공유·계약 완료된 매물이에요." };
  const who = `${describeProperty(p).split(" · ")[0] || "주소 미입력"} 매물`;
  const v = valueOfProperty(p, q.field);
  const def = fieldDef(q.field);
  if (q.change) return changeReply({ who, state: v.state, text: v.text, fillable: def.fillable, example: def.example, offer: { field: q.field, listedId: p.id, label: who }, value: q.change.value });
  if (v.state === "value") return { text: `${who}의 ${v.text}${def.fillable ? changeTip(who, def.label) : ""}`, calls: v.phone ? [{ label: `전화 걸기 ${formatPhone(v.phone)}`, phone: v.phone }] : undefined };
  if (v.state === "empty" && def.fillable) return { text: `${who}: ${v.text} 채우시겠어요? 입력 예) ${def.example}`, actions: [FILL_START, FILL_LATER], fill: { field: q.field, listedId: p.id, label: who } };
  return { text: `${who}: ${v.text}` };
}

// ── 임장 주소 ───────────────────────────────────────────────────────────────

export function answerOutingAddress(q: Extract<ValueQuery, { type: "outingAddress" }>, o: ScheduleData): ValueReply {
  const date = q.date || o.today;
  const brief = buildScheduleBrief({ items: o.items, customers: o.customers, today: o.today, now: o.now, myId: o.myId, offset: dayDiff(date, o.today) });
  const outings = brief.entries.filter((e) => e.kindId === "outing");
  const day = brief.dayLabel;
  if (outings.length === 0) return { text: `${day}은 임장 일정이 없어요.` };
  const lines = outings.slice(0, 5).map((e) => {
    const place = agendaPlace(e.schedule) || (e.schedule.properties ?? []).map((p) => addressText(p)).find(Boolean) || "";
    return `${spokenTime(e.time)} ${place || "장소가 등록되어 있지 않아요"}`;
  });
  const head = `${day} 임장 일정은 ${outings.length}건이에요.`;
  return { text: `${head} ${lines.join(" / ")}${outings.length > 5 ? " 나머지는 일정 화면에서 확인해 주세요." : ""}` };
}

// ── 값 조건으로 매물 찾기 ────────────────────────────────────────────────────

const seoulDate = (iso: string): string => new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

function matchesFilters(p: ListedProperty, f: PropertyFilters): boolean {
  if (!f.words.every((w) => matchesPropertyListQuery(p, w))) return false;
  if (f.deal && p.dealType !== f.deal) return false;
  if (f.maintenance) {
    const fee = p.maintenanceFee;
    if (fee === undefined || fee === null) return false; // 값 없음은 0원이 아니다
    const v = f.maintenance.value;
    const ok = { eq: fee === v, lte: fee <= v, gte: fee >= v, lt: fee < v, gt: fee > v }[f.maintenance.op];
    if (!ok) return false;
  }
  if (f.createdOn) {
    if (!p.createdAt) return false;
    const d = seoulDate(p.createdAt);
    if (d < f.createdOn.from || d > f.createdOn.to) return false;
  }
  return true;
}

const OP_WORD = { eq: "", lte: " 이하", gte: " 이상", lt: " 미만", gt: " 초과" } as const;

/** 값 조건으로 내 매물 찾기: 총 건수로 시작하고, 3건 이하는 서로 다른 특징만 브리핑하며, 4건 이상은 대표 몇 건과 목록 안내 */
export function answerPropertyFind(q: Extract<ValueQuery, { type: "propertyFind" }>, o: { items: readonly ListedProperty[]; myId: string | null }): ValueReply {
  const mine = o.items.filter((p) => isPrivateItem(p, o.myId) && !p.contractCompleted);
  const found = mine.filter((p) => matchesFilters(p, q.filters));
  const f = q.filters;
  const cond = [
    ...f.words,
    f.createdOn ? `${f.createdOn.label} 등록한` : "",
    f.deal ?? "",
    f.maintenance ? `관리비 ${formatMoney(f.maintenance.value)}원${OP_WORD[f.maintenance.op]}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const subject = `${cond ? `${cond} ` : ""}매물`;
  if (found.length === 0) return { text: `${subject}은 없어요. 동·월세/전세·금액으로 다시 말씀해 주세요. 예) 성내동 월세 매물` };

  const field = q.field;
  // 하나뿐이고 값을 물었으면 그 값을 바로 말한다
  if (found.length === 1 && field) {
    const p = found[0]!;
    const v = valueOfProperty(p, field);
    const text = `${subject}은 1건이에요. ${addressText(p) || "주소 미입력"}: ${v.text}`;
    if (v.state === "empty" && fieldDef(field).fillable) {
      return { text: `${subject}은 1건이에요. ${addressText(p) || "주소 미입력"}: ${v.text} 채우시겠어요? 입력 예) ${fieldDef(field).example}`, actions: [FILL_START, FILL_LATER], fill: { field, listedId: p.id, label: `${addressText(p) || "주소 미입력"} 매물` } };
    }
    return v.state === "value"
      ? { text, calls: v.phone ? [{ label: `전화 걸기 ${formatPhone(v.phone)}`, phone: v.phone }] : undefined }
      : { text, actions: otherFields(field).map((x) => `${addressText(p)} ${FIELD_WORD[x]}`.trim()) };
  }
  const head = `${subject}은 ${found.length}건이에요.`;
  if (found.length <= 3) {
    // 서로 다른 특징만: 모두 같은 값이면 머리말에서 한 번만 말한다
    const attrs = found.map((p) => ({ addr: addressText(p) || "주소 미입력", deal: dealLine(p), partner: p.hasPartnerAgency ? "공동중개" : "내 매물", fee: p.maintenanceFee, date: p.createdAt ? seoulDate(p.createdAt).slice(5).replace("-", "/") : "" }));
    const same = (k: "deal" | "partner" | "date") => attrs.every((a) => a[k] === attrs[0]![k]);
    const common = [same("deal") && attrs[0]!.deal && !f.deal ? attrs[0]!.deal : "", same("partner") ? attrs[0]!.partner : ""].filter(Boolean);
    const lines = attrs.map((a, i) => {
      const parts = [a.addr, same("deal") ? "" : a.deal, same("partner") ? "" : a.partner, f.createdOn || same("date") ? "" : a.date ? `등록 ${a.date}` : "", field === "maintenance" || f.maintenance ? (a.fee === undefined ? "관리비 값 없음" : `관리비 ${formatMoney(a.fee)}원`) : "", field && field !== "maintenance" ? shortValue(found[i]!, field) : ""].filter(Boolean);
      return parts.join(" · ");
    });
    return { text: `${head}${common.length ? ` 모두 ${common.join(", ")}이에요.` : ""} ${lines.join(" / ")}` };
  }
  const shown: SearchResult = { target: "property", entries: found.slice(0, 5).map(propertyEntry), total: found.length, hasHidden: false };
  return { text: `${head} 매물 목록 화면에서 전체를 확인해 주세요. 대표 ${shown.entries.length}건만 보여 드려요.\n좁히려면 동·월세/전세·금액을 더 말씀해 주세요. 예) 성내동 월세 매물 관리비 6만원`, search: [shown] };
}

// ── 정정 말 ─────────────────────────────────────────────────────────────────

/** "그거 아냐": 바로 앞 답의 앞뒤 매물을 제안한다 */
export function answerValueFix(last: LastValue | null): ValueReply {
  if (!last || Date.now() - last.at > 10 * 60_000) return { text: "어느 답을 말씀하시는지 모르겠어요. 다시 한 번 물어봐 주세요." };
  const idx = last.index;
  const near = idx ? [idx - 1, idx + 1].filter((i) => i >= 1 && i <= last.count) : Array.from({ length: Math.min(last.count, 3) }, (_, i) => i + 1);
  if (near.length === 0) return { text: `${last.prefix}의 매물은 ${last.count}개예요. 어떤 점이 다른지 말씀해 주세요.` };
  const names = near.map(ordinalWord).join(", ");
  return {
    text: idx ? `${ordinalWord(idx)} 매물이 아니었군요. ${names} 매물이랑 헷갈리셨나요?` : `어느 매물인지 골라 주세요. ${names} 매물이 있어요.`,
    actions: near.map((i) => canonical(last.prefix, i, last.field)),
  };
}
