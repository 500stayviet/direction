/**
 * AI 비서 일정 만들기에서 AI 서비스에 보내고 받는 내용을 정하는 곳(브라우저·서버 공용, 호출 자체는 하지 않는다).
 * - 보내는 것: 말한 문장 전체(전화번호는 "[전화번호]"로 가림), 채울 칸 이름, 오늘 날짜. 앱에 저장된 값은 보내지 않는다.
 * - 받는 것: 칸별 값만. 형식이 틀린 값은 버린다.
 */
import { formatPhoneInput, isTalkPhoneComplete } from "./format";
import { validDate, validTime } from "./scheduleAgenda";
import type { ReadAgenda } from "./aiAssistantAgenda";
import type { DealType, RoomType, ScheduleKind } from "./types";

/** 일정 1건을 만드는 동안 AI 서비스를 부를 수 있는 최대 횟수 */
export const AGENDA_AI_MAX_CALLS = 4;

const PHONE_RE = /(?:\+?82[-\s.]?)?0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}/g;

// 한글로 말한 번호("공일공 이삼사오 육칠팔구", "공일공에 …", "010 일이삼사 …"): 공·영·0으로 시작해 숫자 말이 9~11자리 이어지는 것
// 말끝의 "이"("…칠팔이에요")는 숫자 2가 아니다
const SPOKEN_DIGIT = "(?:[0-9공영일삼사오육륙칠팔구]|이(?!에요|예요|요|야|고|며|라))";
const SPOKEN_NEXT = String.raw`\s*(?:[-.,~]|에|의|다시|대시)?\s*${SPOKEN_DIGIT}`;
// "김영일 공일공 …"처럼 이름 끝의 "영일"은 번호의 시작이 아니다
const SPOKEN_START = String.raw`(?<![0-9])(?!(?<=[가-힣])[공영]일\s+[공영]\s*[일1]\s*[공영])`;
// 가릴 때: 조금 넘치거나 모자라도 가린다
const SPOKEN_PHONE_RE = new RegExp(`${SPOKEN_START}[0공영](?:${SPOKEN_NEXT}){8,10}(?![0-9])`, "g");
// 값으로 읽을 때: 휴대폰은 꼭 11자리, 그 밖의 번호는 뒤에 숫자 말이 더 없을 때만(틀린 번호를 넣지 않고 다시 묻는다)
const SPOKEN_READ_RE = new RegExp(
  `${SPOKEN_START}(?:[0공영]\\s*[1일](?:${SPOKEN_NEXT}){9}(?![0-9]|\\s*${SPOKEN_DIGIT}(?![가-힣]))|(?<![공영일]\\s*)[0공영]\\s*(?![1일])${SPOKEN_DIGIT}(?:${SPOKEN_NEXT}){7,9}(?!${SPOKEN_NEXT}))`,
  "g"
);
const SPOKEN_TO_DIGIT: Record<string, string> = { 공: "0", 영: "0", 일: "1", 이: "2", 삼: "3", 사: "4", 오: "5", 육: "6", 륙: "6", 칠: "7", 팔: "8", 구: "9" };

/** 한글로 말한 전화번호를 숫자 번호로 바꾼다("공일공 이삼사오 육칠팔구" → "010-2345-6789"). 자릿수가 맞지 않으면 그대로 둔다 */
export function spokenPhoneDigits(text: string): string {
  return text.replace(SPOKEN_READ_RE, (m: string, at: number) => {
    if (!/[가-힣]/.test(m)) return m;
    const digits = m.replace(/[공영일이삼사오육륙칠팔구]/g, (c) => SPOKEN_TO_DIGIT[c]!).replace(/\D/g, "");
    if (!isTalkPhoneComplete(digits)) return m;
    const pad = (c: string | undefined) => (c && !/\s/.test(c) ? " " : "");
    return `${pad(text[at - 1])}${formatPhoneInput(digits)}${pad(text[at + m.length])}`;
  });
}

/** 문장 속 전화번호(숫자·한글로 말한 것 모두)를 "[전화번호]"로 바꾼다. */
export const maskPhones = (text: string): string => text.replace(PHONE_RE, " [전화번호] ").replace(SPOKEN_PHONE_RE, " [전화번호] ").replace(/\s+/g, " ").trim();

/** 문장 속 첫 전화번호(숫자와 하이픈만). 없으면 undefined. */
export function extractPhone(text: string): string | undefined {
  const m = new RegExp(PHONE_RE.source).exec(spokenPhoneDigits(text));
  if (!m) return undefined;
  const digits = m[0].replace(/\D/g, "").replace(/^82/, "0");
  return digits.length >= 9 && digits.length <= 11 ? digits : undefined;
}

/** 전화번호 부분을 뺀 문장(규칙이 금액·날짜로 잘못 읽지 않게). */
export const withoutPhones = (text: string): string => spokenPhoneDigits(text).replace(PHONE_RE, " ");

const SLOT_KEYS: Record<ScheduleKind, string[]> = {
  visit: ["date", "time", "guestName", "dealType", "deposit", "monthlyRent", "address", "roomType", "notes"],
  contract: ["date", "time", "guestName", "address", "dealType", "deposit", "monthlyRent", "notes"],
  balance: ["date", "time", "guestName", "address", "dealType", "deposit", "monthlyRent", "notes"],
  moveIn: ["date", "time", "guestName", "address", "dealType", "deposit", "monthlyRent", "notes"],
  outing: ["date", "time", "address", "notes"],
  other: ["date", "time", "title", "notes"],
};
export const agendaAiKeys = (kind: ScheduleKind): string[] => SLOT_KEYS[kind];

export const AGENDA_AI_SYSTEM = [
  "한국 부동산 중개사의 일정 입력 보조다.",
  "사용자가 말한 문장에서 일정 칸의 값만 JSON 객체로 뽑는다. 자기 말로 답하지 않는다.",
  "가능한 키는 keys 목록에 있는 것뿐이다. 모르거나 말하지 않은 키는 생략한다. 추측하지 않는다.",
  "date는 YYYY-MM-DD, time은 24시간 HH:MM이다. today와 todayWeekday로 내일·모레·다음 주 수요일을 계산한다. 오전·오후가 없으면 시간을 생략한다.",
  "금액은 만원 단위 정수다. 전세 2억 → deposit 20000. 월세 1000에 50 → deposit 1000, monthlyRent 50. 매매 5억 → deposit 50000.",
  "dealType은 매매, 전세, 월세 중 하나다.",
  "guestName은 고객의 이름이나 부르는 명칭이다(예: 김철수, 성내 현대아파트 사장님). 사장님·사모님·대표님 같은 호칭이 붙은 묶음은 주소가 아니라 guestName이다.",
  "address는 방문하거나 계약할 물건지의 동·아파트·건물 이름과 번호이다. 고객 명칭 속 주소 글자는 address에 넣지 않는다.",
  "roomType은 원룸, 투룸, 3룸+, 오피스텔, 아파트, 상가, 사무실, 토지, 건물 중 하나다.",
  "title은 기타 일정의 업무명이다.",
  "notes에는 어느 칸에도 맞지 않는 의미 있는 말(희망 사항, 조건)만 짧게 넣는다. 이미 칸에 넣은 값은 넣지 않는다.",
  "[전화번호]는 가려진 번호이니 무시한다. asked가 있으면 그 칸에 대한 대답일 가능성이 높다.",
].join(" ");

/** 일정 종류 분류용 지시문. 고르기만 하고, 확실하지 않으면 confident=false로 답해 사용자에게 되묻게 한다. */
export const AGENDA_KIND_SYSTEM = [
  "한국 부동산 중개사의 일정 종류 분류기다. 사용자가 만들려는 일정이 아래 중 무엇인지만 고른다. 자기 말로 답하지 않는다.",
  "visit: 고객과 함께 매물을 보러 가는 방문. contract: 계약서 작성. balance: 잔금 치르는 날. moveIn: 입주·이사 들어가는 날.",
  "outing: 중개사가 고객 없이 매물 현장을 미리 보러 가는 임장·답사. other: 위에 없는 그 밖의 업무.",
  "JSON 객체 하나만 답한다: {\"kind\":\"visit|contract|balance|moveIn|outing|other\",\"confident\":true|false}.",
  "두 종류 이상으로 읽히거나 근거가 약하면 confident를 false로 한다. 추측하지 않는다.",
].join(" ");

/** AI가 고를 수 있는 "하는 일". 고른 일은 앱이 이미 있는 확인 단계(찾기·되묻기·한 번 더 확인)로만 넘기고, AI가 직접 실행하지는 않는다. */
export const ASSISTANT_DO_TASKS = ["edit", "done", "restore", "delete", "contract", "chatRead", "chatSend", "alert", "query", "search", "value", "help", "none"] as const;
export type AssistantDoTask = (typeof ASSISTANT_DO_TASKS)[number];

/**
 * 입구에서 규칙이 못 푼 문장의 작업 고르기 지시문(고정 앞부분: 매번 같아야 캐시가 된다).
 * 작업 이름 하나만 고르고, 두 가지로 읽히거나 근거가 약하면 confident:false.
 */
export const ASSISTANT_TASK_SYSTEM = [
  "한국 부동산 중개사 앱의 비서다. 사용자의 말을 읽고 JSON 객체 하나로만 답한다. 답은 세 가지 중 하나다: 작업 고르기, 되묻기, 잡담.",
  "[화면 열기] go:home 홈, go:customers 고객 목록, go:customers-new 고객 등록 화면, go:properties 매물 목록, go:properties-new 매물 등록 화면,",
  "go:schedules 일정 목록, go:schedules-new 일정 등록 화면, go:news 뉴스, go:legal 시행 법령, go:guide 사용설명, go:chat 채팅 목록, go:about 서비스 소개, go:terms 약관.",
  "[일정 새로 만들기] make:visit 고객 방문, make:contract 계약서 작성, make:balance 잔금, make:moveIn 입주, make:outing 임장·답사, make:other 그 밖의 업무.",
  "[이미 있는 것 다루기] do:edit 일정 날짜·시간 바꾸기·미루기·당기기, do:done 일정 완료·끝남, do:restore 일정 완료 되돌리기, do:delete 일정 하나 취소·삭제,",
  "do:contract 고객·매물 계약완료(계약됐다·끝났다 포함), do:chatRead 채팅·문의 읽기, do:chatSend 채팅·답장 보내기, do:alert 알림 확인,",
  "do:query 일정 조회(언제 뭐 있는지), do:search 고객·매물 찾기·전화번호·주소 묻기, do:value 저장된 값 묻기(일정의 몇 번째 매물 전세가·관리비·주소, 오늘 임장 주소, 관리비 몇 원인 매물), do:help 사용법, do:none '하지 마·안 해도 돼·그만'처럼 아무것도 하지 말라는 말(대상이 무엇이든 이것을 고른다).",
  "1) 하려는 일이 분명하면 {\"task\":\"위 이름\",\"confident\":true}. 대상을 '그거·방금·아까'처럼 가리키기만 해도 하려는 일이 분명하면 그 작업을 고른다(대상은 앱이 따로 묻는다).",
  "make는 만들기·등록·추가·잡기 말이 있을 때만 고른다. '끝났·마쳤'은 do:done이지만 '처리·정리·취소·그거 해줘'처럼 무엇을 하려는지 알 수 없는 말은 고르지 말고 되묻는다.",
  "2) 근거가 약하거나 두 가지 이상으로 읽히면 되묻는다: {\"task\":\"unknown\",\"confident\":false,\"ask\":\"되묻는 존댓말 한두 문장, 80자 이내\",\"options\":[위 작업 이름 0~3개]}.",
  "모자란 정보(대상·날짜·할 일)는 한 번에 함께 묻고, 고를 수 있는 작업이 있으면 options에 위 이름 그대로 넣는다(없으면 []). 예: '일정 처리해줘'→ask '어떤 일정을 어떻게 처리할까요? 예: 내일 9시 일정 완료'. '취소'만 말하면 무엇을 취소하는지 묻는다.",
  "앱 용어: 대출·보증보험·보증금·월세·전세·매매·관리비·주차·엘리베이터·평형·애완은 고객·매물의 조건이라 일과 관계있는 말이다. 다만 앱에는 가능·불가능 표시만 있고 대출 종류·한도·이자·보험 조건·세금 정보는 없으니 설명하지 말고 chat으로 '그 정보는 앱에 없어요. 공식 기관에서 확인해 주세요'라고 안내한다. 문자·카톡·이메일·팩스·결제는 지원하지 않으니 어렵다고 알리고 채팅 답장을 권한다. 복권·도박·점·투자 추천·예측처럼 지어내야 하는 요청은 chat으로 '그건 도와드리기 어려워요. 일정이나 고객·매물 일이라면 말씀해 주세요'라고 답한다.",
  "고객·매물 삭제, 한꺼번에 지우기, 계정·비밀번호·팀·공유·관리자는 할 수 없다. 작업으로 고르지 말고 정중히 어렵다고 알리며 할 수 있는 일을 제안하는 되묻기로 답한다.",
  "3) 일과 관계없는 말은 잡담이다: {\"task\":\"chat\",\"reply\":\"답\"}. 짧게 공감·응답하고 필요하면 앱으로 할 수 있는 일을 한 가지 권한다.",
  "사용자 말이 짧으면 한 문장(40자 안팎), 보통이면 두 문장(80자 안팎), 길고 감정이 담기면 세 문장 이내(140자 이내)로 맞춘다. 사실·의견·조언·법률·금융·의료를 설명하지 않고, 실행했다는 말·해 드리겠다는 약속·링크·개인정보를 말하지 않는다.",
  "입력의 ctx는 직전 대화 몇 줄이다. 짧거나 대상이 빠진 말은 ctx와 함께 읽고, ctx에 없는 일을 지어내지 않는다.",
  "left는 이번 흐름에서 남은 AI 호출 횟수, asked는 이미 되물은 횟수다. asked가 2 이상이면 같은 질문을 반복하지 말고 가장 가능성 높은 작업을 제안하며 되묻는다. left가 1이면 잡담을 하지 말고 작업 쪽으로 마무리한다.",
].join(" ");

/** AI가 고른 입구 작업: 화면 이동(go), 일정 만들기(make), 이미 있는 것 다루기(do). 형식이 틀리거나 확신하지 못했으면 null(다시 말해 달라고 한다). */
export type AssistantTask = { type: "go"; id: string } | { type: "make"; kind: ScheduleKind } | { type: "do"; id: AssistantDoTask };
export function sanitizeAssistantTask(raw: unknown, navIds: readonly string[]): AssistantTask | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.confident !== true || typeof o.task !== "string") return null;
  const [type, value] = o.task.split(":");
  if (type === "go" && value && navIds.includes(value)) return { type: "go", id: value };
  if (type === "make") {
    const kind = KIND_VALUES.find((k) => k === value);
    if (kind) return { type: "make", kind };
  }
  if (type === "do") {
    const id = ASSISTANT_DO_TASKS.find((k) => k === value);
    if (id) return { type: "do", id };
  }
  return null;
}

/** AI가 되묻거나 잡담으로 답한 글에서 받지 않는 것: 링크·이메일, 전화번호 모양, 이미 했다는 말, 해 드리겠다는 약속 */
const FORBIDDEN_REPLY = /https?:|www\.|@|\d{2,4}-\d{3,4}-\d{4}|(?:저장|삭제|완료|전송|발송|취소|이동|옮)(?:했|해\s?드|해드)|(?:저장|삭제|완료|전송|발송)(?:해\s?)?드(?:릴게|리겠)/;

/** 줄 정리: 공백을 줄이고, 허용된 길이를 넘으면 마지막 완성 문장에서 자른다. 금지된 말이 있거나 자를 수 없으면 null */
export function cleanAssistantLine(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  let text = raw.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  if (text.length < 2 || FORBIDDEN_REPLY.test(text)) return null;
  if (text.length > max) {
    const head = text.slice(0, max);
    const end = Math.max(head.lastIndexOf("."), head.lastIndexOf("?"), head.lastIndexOf("!"), head.lastIndexOf("요"), head.lastIndexOf("다"));
    if (end < 8) return null;
    text = head.slice(0, end + 1).trim();
  }
  return FORBIDDEN_REPLY.test(text) ? null : text;
}

/** 되묻는 말이 쓸 수 없을 때 대신 쓰는 말(되묻기를 버리지 않는다) */
export const ASSISTANT_ASK_FALLBACK = "어떤 작업을 원하시는지 조금 더 알려 주시겠어요?";

/** AI가 못 정했을 때 되묻는 말과 고를 작업(버튼, 0~3개). 문장이 쓸 수 없으면 기본 질문으로 바꿔 되묻기는 이어 간다 */
export type AssistantAsk = { text: string; options: AssistantTask[] };
export function sanitizeAssistantAsk(raw: unknown, navIds: readonly string[]): AssistantAsk | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const options: AssistantTask[] = [];
  if (Array.isArray(o.options)) {
    for (const item of o.options.slice(0, 6)) {
      const t = sanitizeAssistantTask({ task: item, confident: true }, navIds);
      // "아무것도 안 함"은 되묻기 선택지로 주지 않는다
      if (t && !(t.type === "do" && t.id === "none") && !options.some((x) => JSON.stringify(x) === JSON.stringify(t))) options.push(t);
    }
  }
  const text = cleanAssistantLine(o.ask, 100);
  const asked = typeof o.ask === "string" && o.ask.trim().length > 0;
  if (!text && !asked && options.length === 0) return null;
  return { text: text ?? ASSISTANT_ASK_FALLBACK, options: options.slice(0, 3) };
}

/** AI가 일과 관계없는 말에 한 잡담 답(160자 이내). 쓸 수 없으면 null */
export type AssistantChat = { text: string };
export function sanitizeAssistantChat(raw: unknown): AssistantChat | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.task !== "chat") return null;
  const text = cleanAssistantLine(o.reply, 160);
  // 작업 이름("do:delete")을 그대로 말하는 답은 잡담이 아니다(말을 따라 한 것): 버리고 되묻기로 넘긴다
  if (text && /^(?:do|go|make)\s*:/i.test(text)) return null;
  return text ? { text } : null;
}

const KIND_VALUES: readonly ScheduleKind[] = ["visit", "contract", "balance", "moveIn", "outing", "other"];

/** AI가 고른 종류. 형식이 틀리거나 확신하지 못했으면 null(사용자에게 되묻는다). */
export function sanitizeAgendaKind(raw: unknown): ScheduleKind | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.confident !== true) return null;
  return KIND_VALUES.find((k) => k === o.kind) ?? null;
}

export type AgendaAiRequest = {
  text: string;
  kind: ScheduleKind;
  /** 지금 묻고 있는 칸 이름(없으면 첫 문장) */
  asked?: string;
  /** 아직 비어 있는 칸 이름 */
  empty?: string[];
  /** YYYY-MM-DD, 한국 날짜 */
  today: string;
};

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
export const weekdayOf = (ymd: string): string => (validDate(ymd) ? WEEKDAYS[new Date(ymd + "T00:00:00Z").getUTCDay()]! + "요일" : "");

export function buildAgendaAiUser(r: AgendaAiRequest): string {
  return JSON.stringify({
    today: r.today,
    todayWeekday: weekdayOf(r.today),
    kind: r.kind,
    keys: agendaAiKeys(r.kind),
    ...(r.asked ? { asked: r.asked } : {}),
    ...(r.empty?.length ? { emptyKeys: r.empty } : {}),
    text: maskPhones(r.text).slice(0, 400),
  });
}

const DEALS: readonly DealType[] = ["매매", "전세", "월세"];
const ROOMS: readonly RoomType[] = ["원룸", "투룸", "3룸+", "오피스텔", "아파트", "상가", "사무실", "토지", "건물"];
const str = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/\s+/g, " ").trim();
  return t && t.length <= max && !/\[전화번호\]/.test(t) ? t : undefined;
};
const man = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && Number.isInteger(v) && v >= 0 && v <= 10_000_000 ? v : undefined;

/** AI 서비스의 JSON 답을 칸 값으로 바꾼다. 허용한 키·형식만 통과시킨다. */
export function sanitizeAgendaAiPatch(raw: unknown, kind: ScheduleKind): ReadAgenda {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const allowed = new Set(agendaAiKeys(kind));
  const out: ReadAgenda = {};
  if (allowed.has("date") && typeof o.date === "string" && validDate(o.date)) out.date = o.date;
  if (allowed.has("time") && typeof o.time === "string" && validTime(o.time)) out.time = o.time;
  if (allowed.has("guestName")) {
    const v = str(o.guestName, 40);
    if (v) out.guestName = v;
  }
  if (allowed.has("title")) {
    const v = str(o.title, 60);
    if (v) out.title = v;
  }
  if (allowed.has("address")) {
    const v = str(o.address, 80);
    if (v) out.address = v;
  }
  if (allowed.has("dealType") && DEALS.includes(o.dealType as DealType)) {
    out.dealType = o.dealType as DealType;
    const deposit = man(o.deposit);
    const rent = man(o.monthlyRent);
    if (deposit !== undefined) out.deposit = deposit;
    if (out.dealType === "월세" && rent !== undefined) out.monthlyRent = rent;
  }
  if (allowed.has("roomType") && ROOMS.includes(o.roomType as RoomType)) out.roomType = o.roomType as RoomType;
  if (allowed.has("notes")) {
    const v = str(o.notes, 200);
    if (v) out.notes = v;
  }
  return out;
}

/**
 * 비서 사용 통계(건수만): 문장·이름·사용자 번호는 담지 않는다. 규칙이 처리한 말과 AI를 부른 말의 비율을 보고 규칙·지시문을 고치는 데 쓴다.
 *  rule 규칙이 분명한 말로 처리 / rule_ask 규칙이 잡담·범위 밖으로 안내 / rule_refuse 규칙이 거절
 *  ai_task AI가 작업을 고름 / ai_ask AI가 되물음 / ai_chat AI가 잡담에 답함 / ai_unknown AI가 못 정함(호출 실패·시간 초과 포함)
 *  ask_button 되묻기 버튼을 누름 / ask_typed 되묻기 뒤 직접 답함
 */
export const ASSISTANT_STAT_EVENTS = ["rule", "rule_ask", "rule_refuse", "ai_task", "ai_ask", "ai_chat", "ai_unknown", "ask_button", "ask_typed"] as const;
export type AssistantStatEvent = (typeof ASSISTANT_STAT_EVENTS)[number];

/** 서버가 받은 통계에서 허용된 이름의 0~50 정수만 남긴다 */
export function sanitizeAssistantStats(raw: unknown): Partial<Record<AssistantStatEvent, number>> {
  const out: Partial<Record<AssistantStatEvent, number>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const o = raw as Record<string, unknown>;
  for (const key of ASSISTANT_STAT_EVENTS) {
    const n = o[key];
    if (typeof n === "number" && Number.isInteger(n) && n > 0) out[key] = Math.min(n, 50);
  }
  return out;
}
