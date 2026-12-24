/**
 * AI 비서 일정 만들기에서 AI 서비스에 보내고 받는 내용을 정하는 곳(브라우저·서버 공용, 호출 자체는 하지 않는다).
 * - 보내는 것: 말한 문장 전체(전화번호는 "[전화번호]"로 가림), 채울 칸 이름, 오늘 날짜. 앱에 저장된 값은 보내지 않는다.
 * - 받는 것: 칸별 값만. 형식이 틀린 값은 버린다.
 */
import { validDate, validTime } from "./scheduleAgenda";
import type { ReadAgenda } from "./aiAssistantAgenda";
import type { DealType, RoomType, ScheduleKind } from "./types";

/** 일정 1건을 만드는 동안 AI 서비스를 부를 수 있는 최대 횟수 */
export const AGENDA_AI_MAX_CALLS = 4;

const PHONE_RE = /(?:\+?82[-\s.]?)?0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}/g;

/** 문장 속 전화번호를 "[전화번호]"로 바꾼다. */
export const maskPhones = (text: string): string => text.replace(PHONE_RE, " [전화번호] ").replace(/\s+/g, " ").trim();

/** 문장 속 첫 전화번호(숫자와 하이픈만). 없으면 undefined. */
export function extractPhone(text: string): string | undefined {
  const m = new RegExp(PHONE_RE.source).exec(text);
  if (!m) return undefined;
  const digits = m[0].replace(/\D/g, "").replace(/^82/, "0");
  return digits.length >= 9 && digits.length <= 11 ? digits : undefined;
}

/** 전화번호 부분을 뺀 문장(규칙이 금액·날짜로 잘못 읽지 않게). */
export const withoutPhones = (text: string): string => text.replace(PHONE_RE, " ");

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
export const ASSISTANT_DO_TASKS = ["edit", "done", "restore", "delete", "contract", "chatRead", "chatSend", "alert", "query", "search", "help"] as const;
export type AssistantDoTask = (typeof ASSISTANT_DO_TASKS)[number];

/**
 * 입구에서 규칙이 못 푼 문장의 작업 고르기 지시문(고정 앞부분: 매번 같아야 캐시가 된다).
 * 작업 이름 하나만 고르고, 두 가지로 읽히거나 근거가 약하면 confident:false.
 */
export const ASSISTANT_TASK_SYSTEM = [
  "한국 부동산 중개사 앱의 음성 비서 분류기다. 사용자의 한 문장이 아래 작업 중 무엇인지만 고른다. 자기 말로 답하지 않는다.",
  "[화면 열기] go:home 홈, go:customers 고객 목록, go:customers-new 고객 등록 화면, go:properties 매물 목록, go:properties-new 매물 등록 화면,",
  "go:schedules 일정 목록, go:schedules-new 일정 등록 화면, go:news 뉴스, go:legal 시행 법령, go:guide 사용설명, go:chat 채팅 목록, go:about 서비스 소개, go:terms 약관.",
  "[일정 새로 만들기] make:visit 고객 방문, make:contract 계약서 작성, make:balance 잔금, make:moveIn 입주, make:outing 임장·답사, make:other 그 밖의 업무.",
  "[이미 있는 것 다루기] do:edit 일정 날짜·시간 바꾸기·미루기·당기기, do:done 일정 완료·끝남, do:restore 일정 완료 되돌리기, do:delete 일정 하나 취소·삭제,",
  "do:contract 고객·매물 계약완료(계약됐다·끝났다 포함), do:chatRead 채팅·문의 읽기, do:chatSend 채팅·답장 보내기, do:alert 알림 확인,",
  "do:query 일정 조회(언제 뭐 있는지), do:search 고객·매물 찾기·전화번호·주소 묻기, do:help 사용법.",
  "대상을 '그거·방금·아까'처럼 가리키기만 해도 하려는 일이 분명하면 그 do 작업을 고른다(대상은 앱이 따로 묻는다).",
  "unknown: 고객·매물 삭제, 한꺼번에 지우기, 계정·비밀번호·팀·공유·관리자, 일과 관계없는 말, 두 가지 이상으로 읽히는 말.",
  "예) '내일 김철수 약속 없던 걸로 해줘'→do:delete / '그거 4시로'→do:edit / '박영희 계약 끝났대'→do:contract / '방금 만든 거 취소'→do:delete / '성내동 원룸 있나'→do:search / '문의 온 거 봐줘'→do:chatRead.",
  "ctx가 있으면 직전 대화 흐름이다. 현재 문장이 짧거나 대상이 빠졌으면 ctx와 함께 읽는다.",
  "두 가지 이상으로 읽히거나 근거가 약하면 task를 unknown, confident를 false로 하고 ask(사용자에게 되묻는 존댓말 한 문장, 50자 이내)와 options(고를 수 있는 작업 이름 2~3개)를 함께 답한다. ask에서 이미 했다거나 해 드리겠다고 말하지 않고, 위 기능 밖의 일은 약속하지 않는다.",
  "JSON 객체 하나만 답한다: {\"task\":\"위 이름 중 하나 또는 unknown\",\"confident\":true|false,\"ask\":\"되묻는 말(unknown일 때만)\",\"options\":[\"작업 이름\"]}. 근거가 약하면 confident를 false로 한다. 추측하지 않는다.",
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

/** AI가 못 정했을 때 되묻는 말과 고를 작업(버튼). 문장이 이상하거나 약속처럼 들리면 버린다 */
export type AssistantAsk = { text: string; options: AssistantTask[] };
export function sanitizeAssistantAsk(raw: unknown, navIds: readonly string[]): AssistantAsk | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.ask !== "string" || !Array.isArray(o.options)) return null;
  const text = o.ask.replace(/\s+/g, " ").trim();
  if (text.length < 4 || text.length > 60) return null;
  // 링크·이메일, 이미 했다는 말, 해 드리겠다는 약속은 받지 않는다
  if (/https?:|www\.|@|했어요|했습니다|됐어요|되었어요|드릴게|드리겠|해 드|해드/.test(text)) return null;
  const options: AssistantTask[] = [];
  for (const item of o.options.slice(0, 6)) {
    const t = sanitizeAssistantTask({ task: item, confident: true }, navIds);
    if (t && !options.some((x) => JSON.stringify(x) === JSON.stringify(t))) options.push(t);
  }
  return options.length >= 2 ? { text, options: options.slice(0, 3) } : null;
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
