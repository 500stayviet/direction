/**
 * 비서의 일정 옮기기(날짜·시간 바꾸기). 말에서 "어느 일정"과 "어떻게 바꿀지"를 읽고, 후보를 찾고, 바뀐 일정을 만든다.
 * 규칙으로만 읽는다(AI 0회). 저장은 화면에서 확인을 받은 뒤 upsertSchedule 로 한다.
 * - 본인이 만들었고 공유하지 않은, 아직 끝나지 않은 일정만 옮긴다(공유 일정은 일정 화면에서 직접).
 * - 바꾸는 것은 날짜와 시간뿐이다. 장소·고객·금액·메모는 일정 화면에서 직접 고친다.
 */
import { applyVisitTimeToArriveTimes } from "./arriveTime";
import { agendaKindsFromText } from "./aiAssistantAgenda";
import { isPrivateOwn, spokenTime, dayLabelOf, subjectOf } from "./aiAssistantSchedule";
import { isScheduleEnded } from "./date";
import { buildRouteSummary, savedVisitRoute } from "./distance";
import {
  addAgendaDays,
  agendaHasUnclearTime,
  parseAgendaText,
  scheduleDate,
  scheduleKindOf,
  SCHEDULE_SHORT_LABEL,
  validDate,
  validTime,
} from "./scheduleAgenda";
import type { Customer, Schedule, ScheduleKind } from "./types";
import { assignVisitSlotTimes, visitCanNavigate } from "./visitScheduleProperties";

/** 바꿀 내용. 값이 없는 칸은 그대로 둔다. unclear 는 "4시"처럼 오전·오후를 말하지 않은 시각 */
export type MoveChange = {
  date?: string;
  time?: string;
  unclear?: { hour: number; minute: number };
  /** "한 시간 미뤄줘"처럼 지금 시각에서 더하거나 뺄 분 */
  deltaMinutes?: number;
  /** "하루 미뤄줘"처럼 지금 날짜에서 더하거나 뺄 일 */
  deltaDays?: number;
};

/** 어느 일정인지 알려 주는 단서 */
export type MoveTarget = {
  date?: string;
  time?: string;
  unclear?: { hour: number; minute: number };
  kinds: ScheduleKind[];
  /** 이름·업무명을 찾을 원문(띄어쓰기 없이) */
  text: string;
};

export type MoveRequest = {
  target: MoveTarget;
  change: MoveChange;
  /** 날짜·시간이 아닌 것(장소·고객·금액·메모 등)을 바꾸려는 말 */
  unsupported: boolean;
};

const VERBS = "바꿔|바꾸|바꿀|변경|옮겨|옮기|옮길|수정|고쳐|고치|미뤄|미루|당겨|앞당겨|늦춰|늦추|잡아|해\\s*줘|해\\s*주세요|하자|할게";
const MARKER = new RegExp(`(?:으로|로)\\s*(?:다시\\s*)?(?:${VERBS})`, "g");
const NUM_WORD: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
const DURATION =
  "(?:(\\d+|한|두|세|네|다섯|여섯)\\s*시간(?:\\s*(반|\\d+\\s*분))?|반\\s*시간|(\\d+)\\s*분|하루|이틀|사흘|(\\d+)\\s*일|일주일|한\\s*주일?)";
const DELTA = new RegExp(`${DURATION}\\s*(?:만|씩|정도)?\\s*(?:뒤로|앞으로)?\\s*(?:더\\s*)?(미뤄|미루|늦춰|늦추|당겨|앞당겨)`);
const WHEN_TOKEN =
  /^(?:다음|이번|다다음|주|[월화수목금토일]요일|오늘|내일|모레|\d{1,2}월|\d{1,2}일|\d{1,2}월\d{1,2}일|오전|오후|\d{1,2}시|\d{1,2}시반|\d{1,2}시\d{1,2}분|\d{1,2}분|반|\d{1,2}:\d{2})(?:에|로|으로)?$/;
/** 날짜·시간이 아닌 것을 바꾸려는 말 */
const OTHER_FIELD = /장소|주소|위치|메모|금액|보증금|월세|이름|고객|전화|연락처|매물|업무명|제목|종류/;

function hasValue(c: MoveChange): boolean {
  return Boolean(c.date || c.time || c.unclear || c.deltaMinutes || c.deltaDays);
}
export const moveChangeEmpty = (c: MoveChange): boolean => !hasValue(c);

/** 문장에서 날짜와 시각을 읽는다. "4시"처럼 오전·오후가 없는 시각은 unclear 로 둔다 */
function readWhen(text: string, now: Date): { date?: string; time?: string; unclear?: { hour: number; minute: number } } {
  const p = parseAgendaText(text, now);
  const out: { date?: string; time?: string; unclear?: { hour: number; minute: number } } = {};
  if (p.date) out.date = p.date;
  else {
    // "29일로 바꿔줘"처럼 날짜만 말하면 이번 달(이미 지났으면 다음 달)의 그날로 본다
    const dm = /(?<![월\d])(\d{1,2})\s*일(?!\s*(?:뒤|후|간|동안|전))/.exec(text);
    if (dm) {
      const day = Number(dm[1]);
      const today = scheduleDate(now);
      const [y, m, d] = today.split("-").map(Number) as [number, number, number];
      const ym = day >= d ? [y, m] : m === 12 ? [y + 1, 1] : [y, m + 1];
      const cand = `${ym[0]}-${String(ym[1]).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      if (validDate(cand)) out.date = cand;
    }
  }
  if (p.time && !agendaHasUnclearTime(text)) out.time = p.time;
  else if (!p.time && agendaHasUnclearTime(text)) {
    const m = /(\d{1,2})\s*시(?:\s*(반|\d{1,2})\s*분?)?/.exec(text);
    if (m) {
      const hour = Number(m[1]);
      const minute = m[2] === "반" ? 30 : Number(m[2] ?? 0);
      if (hour >= 1 && hour <= 12 && minute >= 0 && minute < 60) out.unclear = { hour, minute };
      // "15시"처럼 13시 이후는 24시간 말이라 오전·오후를 묻지 않는다
      else if (hour >= 13 && hour <= 23 && minute >= 0 && minute < 60) out.time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
  }
  return out;
}

function durationMinutesAndDays(m: RegExpExecArray): { minutes?: number; days?: number } | null {
  const whole = m[0];
  const sign = /당겨|앞당겨/.test(m[m.length - 1] ?? "") ? -1 : 1;
  if (/시간/.test(whole)) {
    const raw = m[1] ?? "";
    const hours = /^\d+$/.test(raw) ? Number(raw) : NUM_WORD[raw] ?? 0;
    const extra = m[2] === "반" ? 30 : m[2] ? Number(m[2].replace(/\D/g, "")) : 0;
    return { minutes: sign * (hours * 60 + extra) };
  }
  if (/^반\s*시간/.test(whole)) return { minutes: sign * 30 };
  if (m[3]) return { minutes: sign * Number(m[3]) };
  if (/하루/.test(whole)) return { days: sign };
  if (/이틀/.test(whole)) return { days: sign * 2 };
  if (/사흘/.test(whole)) return { days: sign * 3 };
  if (m[4]) return { days: sign * Number(m[4]) };
  if (/일주일|한\s*주/.test(whole)) return { days: sign * 7 };
  return null;
}

/** 끝에서부터 날짜·시간 말만 떼어 낸다: "김철수 방문 다음 주 화요일 오후 3시" → [앞, "다음 주 화요일 오후 3시"] */
function splitTrailingWhen(text: string): [string, string] {
  const tokens = text.trim().split(/\s+/);
  let i = tokens.length;
  while (i > 0 && WHEN_TOKEN.test(tokens[i - 1]!)) i--;
  return [tokens.slice(0, i).join(" "), tokens.slice(i).join(" ")];
}

/**
 * "내일 9시 일정 4시로 바꿔줘"·"김철수 방문 일정 다음 주 화요일로 옮겨줘"·"내일 3시 일정 한 시간 미뤄줘" 같은 말을
 * 어느 일정(target)과 바꿀 내용(change)으로 나눈다.
 */
export function parseMoveRequest(raw: string, now: Date = new Date()): MoveRequest {
  const text = raw.trim();
  const delta = DELTA.exec(text);
  let targetText = text;
  let newText = "";
  const change: MoveChange = {};
  if (delta) {
    const d = durationMinutesAndDays(delta);
    if (d?.minutes) change.deltaMinutes = d.minutes;
    if (d?.days) change.deltaDays = d.days;
    targetText = text.replace(delta[0], " ");
  } else {
    const all = [...text.matchAll(MARKER)];
    const marker = all[all.length - 1];
    const head = marker ? text.slice(0, marker.index) : text.replace(new RegExp(`(?:${VERBS})[가-힣]*[.!?\\s]*$`), "");
    const words = [...head.matchAll(/(?:일정|스케줄|약속)(?:을|를|은|는|이|가)?/g)];
    const lastWord = words[words.length - 1];
    if (lastWord && head.slice((lastWord.index ?? 0) + lastWord[0].length).trim()) {
      targetText = head.slice(0, lastWord.index);
      newText = head.slice((lastWord.index ?? 0) + lastWord[0].length);
    } else {
      const [before, after] = splitTrailingWhen(head);
      // 날짜·시간이 하나뿐이면(예: "내일 일정 바꿔줘") 바꿀 내용이 아니라 어느 일정인지로 본다
      if (marker && after) {
        targetText = before;
        newText = after;
      } else {
        targetText = head;
      }
    }
    const when = readWhen(newText, now);
    if (when.date) change.date = when.date;
    if (when.time) change.time = when.time;
    if (when.unclear) change.unclear = when.unclear;
  }
  const t = readWhen(targetText, now);
  const target: MoveTarget = {
    kinds: agendaKindsFromText(targetText),
    text: targetText.replace(/\s+/g, ""),
    ...(t.date ? { date: t.date } : {}),
    ...(t.time ? { time: t.time } : {}),
    ...(t.unclear ? { unclear: t.unclear } : {}),
  };
  const unsupported = !hasValue(change) && OTHER_FIELD.test(newText || text.replace(/고객|손님/g, "")) && /장소|주소|위치|메모|금액|보증금|월세|이름|전화|연락처|매물|업무명|제목|종류/.test(text);
  return { target, change, unsupported };
}

/** 바꿀 내용만 말한 대답("내일 오후 4시로", "한 시간 미뤄줘")을 읽는다 */
export function parseMoveChange(raw: string, now: Date = new Date()): MoveChange {
  const text = raw.trim();
  const delta = DELTA.exec(text);
  if (delta) {
    const d = durationMinutesAndDays(delta);
    return { ...(d?.minutes ? { deltaMinutes: d.minutes } : {}), ...(d?.days ? { deltaDays: d.days } : {}) };
  }
  const when = readWhen(text, now);
  return { ...(when.date ? { date: when.date } : {}), ...(when.time ? { time: when.time } : {}), ...(when.unclear ? { unclear: when.unclear } : {}) };
}

/** 이미 정한 내용에 새로 말한 내용을 덧씌운다("모레로"만 말하면 앞서 말한 시간은 그대로 둔다) */
export function mergeMoveChange(old: MoveChange, next: MoveChange): MoveChange {
  const out: MoveChange = { ...old, ...next };
  if (next.time) delete out.unclear;
  if (next.unclear) delete out.time;
  if (next.date) delete out.deltaDays;
  return out;
}

/** 어느 일정인지만 말한 대답("내일 오전 9시 김철수 방문")을 읽는다 */
export function parseMoveTarget(raw: string, now: Date = new Date()): MoveTarget {
  const t = readWhen(raw, now);
  return {
    kinds: agendaKindsFromText(raw),
    text: raw.replace(/\s+/g, ""),
    ...(t.date ? { date: t.date } : {}),
    ...(t.time ? { time: t.time } : {}),
    ...(t.unclear ? { unclear: t.unclear } : {}),
  };
}

const names = (s: Schedule, customer: Customer | undefined): string[] => [s.guestName, customer?.name, s.title].map((v) => (v ?? "").replace(/\s+/g, "")).filter((v) => v.length >= 2);

export type MoveCandidates = {
  /** 옮길 수 있는 일정(본인·비공유·끝나지 않음) */
  editable: Schedule[];
  /** 단서에 맞지만 공유·남의 일정이라 옮길 수 없는 것이 있었는지 */
  sharedOnly: boolean;
  /** 단서가 하나라도 있었는지(없으면 어느 일정인지 되묻는다) */
  hasCriteria: boolean;
};

/** 말한 단서(날짜·시각·종류·이름)에 맞는 일정을 찾는다. 단서가 없으면 hasCriteria=false */
/**
 * move: 옮길 일정(아직 안 끝난 오늘 이후 일정), done: 완료로 바꿀 일정(아직 완료 안 한 모든 일정, 지난 날짜 포함),
 * restore: 복구할 일정(완료한 일정), delete: 삭제할 일정(날짜가 있는 모든 일정)
 */
export type FindMode = "move" | "done" | "restore" | "delete";

export function findMoveTargets(items: readonly Schedule[], customers: readonly Customer[], myId: string | null, target: MoveTarget, now: Date = new Date(), mode: FindMode = "move"): MoveCandidates {
  const today = scheduleDate(now);
  const upcoming =
    mode === "delete"
      ? items.filter((s) => !!s.visitDate)
      : mode === "restore"
      ? items.filter((s) => Boolean(s.visitCompleted) && !!s.visitDate)
      : mode === "done"
        ? items.filter((s) => !isScheduleEnded(s, now) && !!s.visitDate)
        : items.filter((s) => !isScheduleEnded(s, now) && !!s.visitDate && s.visitDate >= today);
  const custOf = (s: Schedule) => (s.customerId ? customers.find((c) => c.id === s.customerId) : undefined);
  const nameHits = upcoming.filter((s) => names(s, custOf(s)).some((n) => target.text.includes(n)));
  const hasName = nameHits.length > 0;
  const hasCriteria = Boolean(target.date || target.time || target.unclear || target.kinds.length || hasName);
  if (!hasCriteria) return { editable: [], sharedOnly: false, hasCriteria };
  const hourOf = (time: string) => ({ hour: Number(time.slice(0, 2)), minute: Number(time.slice(3, 5)) });
  const matched = upcoming.filter((s) => {
    if (target.date && s.visitDate !== target.date) return false;
    if (target.time && s.visitTime !== target.time) return false;
    if (target.unclear) {
      if (!validTime(s.visitTime ?? "")) return false;
      const h = hourOf(s.visitTime!);
      if (h.hour % 12 !== target.unclear.hour % 12 || h.minute !== target.unclear.minute) return false;
    }
    if (target.kinds.length && !target.kinds.includes(scheduleKindOf(s))) return false;
    if (hasName && !nameHits.includes(s)) return false;
    return true;
  });
  const sort = (a: Schedule, b: Schedule) => (a.visitDate || "").localeCompare(b.visitDate || "") || (a.visitTime || "99").localeCompare(b.visitTime || "99") || a.id.localeCompare(b.id);
  const editable = matched.filter((s) => isPrivateOwn(s, myId)).sort(sort);
  return { editable, sharedOnly: editable.length === 0 && matched.length > 0, hasCriteria };
}

/** "12월 24일 목요일 오전 9시 김철수 방문 일정"처럼 한 일정을 말로 */
export function describeSchedule(s: Schedule, customer?: Customer): string {
  const kind = scheduleKindOf(s);
  const date = s.visitDate ? dayLabelOf(99, s.visitDate) : "날짜 미정";
  const time = validTime(s.visitTime ?? "") ? spokenTime(s.visitTime!) : "시간 미정";
  const subject = subjectOf(s, customer);
  const label = SCHEDULE_SHORT_LABEL[kind];
  return `${date} ${time} ${label}${subject && subject !== label ? ` ${subject}` : ""} 일정`;
}

/** 여러 후보 중 고르는 버튼 글. 같은 날이면 날짜는 빼고 번호를 붙인다 */
export function pickLabels(cands: readonly Schedule[], customers: readonly Customer[]): string[] {
  const sameDay = cands.every((s) => s.visitDate === cands[0]?.visitDate);
  return cands.map((s, i) => {
    const full = describeSchedule(s, s.customerId ? customers.find((c) => c.id === s.customerId) : undefined).replace(/ 일정$/, "");
    const text = sameDay ? full.replace(/^\S+ \S+ \S+ /, "") : full;
    return `${i + 1}번 ${text}`;
  });
}

/** "2번", "두 번째", "첫째"처럼 후보 가운데 몇 번째를 골랐는지(0부터). 못 읽으면 -1 */
export function pickIndex(raw: string, labels: readonly string[]): number {
  const t = raw.trim();
  const exact = labels.findIndex((l) => l === t || l.replace(/^\d+번\s*/, "") === t);
  if (exact >= 0) return exact;
  const ordinal: Array<[RegExp, number]> = [[/^(?:첫|첫째|첫번째|첫\s*번째|하나|일)\s*번?째?$/, 0], [/^(?:둘째|두\s*번째|두번째|둘)$/, 1], [/^(?:셋째|세\s*번째|세번째|셋)$/, 2], [/^(?:넷째|네\s*번째|네번째|넷)$/, 3], [/^(?:다섯째|다섯\s*번째|다섯)$/, 4]];
  for (const [re, idx] of ordinal) if (re.test(t)) return idx < labels.length ? idx : -1;
  const n = /^(\d{1,2})\s*번(?:\s*째)?(?:\s*일정)?[.!\s]*$/.exec(t) ?? /^(\d{1,2})[.!\s]*$/.exec(t);
  if (n) {
    const idx = Number(n[1]) - 1;
    return idx >= 0 && idx < labels.length ? idx : -1;
  }
  return -1;
}

export type MoveResolved = { date: string; time: string } | { needAmPm: { hour: number; minute: number } } | { error: string };

const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** 바꿀 내용과 지금 일정으로 새 날짜·시간을 정한다. 오전·오후가 불명하면 ampm 으로 정하게 한다 */
export function resolveMove(existing: Schedule, change: MoveChange, ampm?: "오전" | "오후"): MoveResolved {
  let date = existing.visitDate ?? "";
  let time = existing.visitTime ?? "";
  if (change.date) date = change.date;
  if (change.deltaDays) date = addAgendaDays(date, change.deltaDays);
  if (change.time) time = change.time;
  else if (change.unclear) {
    if (!ampm) return { needAmPm: change.unclear };
    const h = (change.unclear.hour % 12) + (ampm === "오후" ? 12 : 0);
    time = hhmm(h * 60 + change.unclear.minute);
  }
  if (change.deltaMinutes) {
    if (!validTime(existing.visitTime ?? "") && !change.time && !change.unclear) return { error: "시간이 정해지지 않은 일정이라 몇 시간 미루기는 어려워요. 바꿀 시간을 말씀해 주세요." };
    const base = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    let total = base + change.deltaMinutes;
    let dayShift = 0;
    while (total < 0) {
      total += 1440;
      dayShift -= 1;
    }
    while (total >= 1440) {
      total -= 1440;
      dayShift += 1;
    }
    time = hhmm(total);
    if (dayShift) date = addAgendaDays(date, dayShift);
  }
  if (!validDate(date)) return { error: "날짜를 알 수 없어요. 바꿀 날짜를 말씀해 주세요." };
  if (!validTime(time)) return { error: "시간을 알 수 없어요. 바꿀 시간을 말씀해 주세요." };
  return { date, time };
}

/** 완료로 바꾼(또는 완료를 되돌린) 일정. 날짜·시간·고객·매물은 그대로 두고 완료 표시와 수정시각만 바꾼다 */
export function completedSchedule(existing: Schedule, completed: boolean, now: Date = new Date()): Schedule {
  return { ...existing, visitCompleted: completed, updatedAt: now.toISOString() };
}

/** 날짜와 시간만 바꾼 일정. 시간이 바뀌면 방문 슬롯·도착 시간·경로 요약을 일정 화면과 같은 방식으로 다시 계산한다 */
export function movedSchedule(existing: Schedule, to: { date: string; time: string }, now: Date = new Date()): Schedule {
  const kind = scheduleKindOf(existing);
  let properties = existing.properties ?? [];
  let routeSummary = existing.routeSummary;
  if (to.time !== (existing.visitTime ?? "")) {
    const picked = kind === "visit" ? assignVisitSlotTimes(properties, to.time) : applyVisitTimeToArriveTimes(properties, to.time);
    routeSummary =
      kind === "visit"
        ? savedVisitRoute(existing, picked) ?? buildRouteSummary(picked).filter((r) => visitCanNavigate(picked[r.fromIndex]) && visitCanNavigate(picked[r.toIndex]))
        : buildRouteSummary(picked);
    properties = picked;
  }
  return { ...existing, visitDate: to.date, visitTime: to.time, properties, routeSummary, updatedAt: now.toISOString() };
}

/** "12월 24일 목요일 오후 4시" */
export function describeWhen(to: { date: string; time: string }): string {
  return `${dayLabelOf(99, to.date)} ${spokenTime(to.time)}`;
}
