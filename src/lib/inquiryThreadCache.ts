/**
 * 채팅방 메시지·읽음 메모리 캐시 — 앱 메모리에서만 보관(브라우저 저장소·쿠키·워커 캐시 사용 안 함).
 * 확정(서버가 돌려준) 메시지와 확정된 읽음만 저장한다. 임시 전송분·실패 초안·공개 전화번호는 저장하지 않는다.
 * 캐시 본문은 "잠정" — 재진입 시 최신 조회로 서버가 다시 확인하기 전까지 전송·읽음 저장·번호 노출은 확정으로 보지 않는다.
 */
// 순환 import 방지 — inquiryClient 는 값으로 가져오지 않는다(타입만). reconcileLatest 는 inquiryClient 에 둔다.
import { clearChatReturn } from "@/lib/inquiryOwnCard";
import type { ApiResult, InquiryMessage, InquiryThread, MessagePage } from "@/lib/inquiryClient";
import type { MatchSummaryLine } from "@/lib/inquiryMatchCards";

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** 30일 보관 기간이 지난 메시지를 걸러낸다(읽기·쓰기마다 적용). 변화가 없으면 같은 배열. */
function dropExpired(messages: InquiryMessage[], now: number): InquiryMessage[] {
  const bad = (m: InquiryMessage) => {
    const t = Date.parse(m.createdAt);
    return !Number.isFinite(t) || t < now - RETENTION_MS;
  };
  return messages.some(bad) ? messages.filter((m) => !bad(m)) : messages;
}

/** 방 자체의 30일 보관 만료(lastMessageAt 기준) — 메시지가 없는 유효한 빈 방과 구별한다 */
function roomExpired(thread: InquiryThread, now: number): boolean {
  const t = Date.parse(thread.lastMessageAt);
  return !Number.isFinite(t) || t < now - RETENTION_MS;
}

export const THREAD_CACHE_MAX_ROOMS = 10;
export const THREAD_CACHE_MAX_MESSAGES = 100;
export const THREAD_CACHE_IDLE_MS = 30 * 60 * 1000;

export type ThreadCacheEntry = {
  userId: string;
  epoch: number;
  threadId: string;
  /** 공개 전화번호는 null 로 비운 상태 */
  thread: InquiryThread;
  /** 오름차순, 최신 100개 이하 */
  messages: InquiryMessage[];
  /** 서버가 확정해 준 이전 페이지 커서 — 자르기로 알 수 없게 된 경우 null + olderKnown=false */
  olderCursor: string | null;
  newestCursor?: string | null;
  /** false 면 캐시 앞쪽이 잘려 이전 경계를 알 수 없다 — 커서를 만들어 내지 않고 최신 조회 결과를 쓴다 */
  olderKnown: boolean;
  /** 확정된 읽음(초록) 메시지 ID(소문자) */
  readIds: string[];
  readCheckedAt: number;
  lastAccess: number;
};

const entries = new Map<string, ThreadCacheEntry>();

function purge(now: number) {
  for (const [k, e] of entries) {
    if (now - e.lastAccess >= THREAD_CACHE_IDLE_MS) entries.delete(k);
  }
}

/**
 * 읽기 전용 스냅샷 — 첫 렌더에서 호출해도 공유 Map(접근 기록·만료 제거·불일치 폐기)을 바꾸지 않는다.
 * 소유자·인증 세대·방이 모두 일치하고 유휴 기간 안인 유효한 항목만 돌려준다(메시지가 없는 빈 방도 적중).
 * 실제 접근 기록과 정리는 이후 effect 의 getThreadCache 가 맡는다.
 */
export function peekThreadCache(
  userId: string | null | undefined,
  epoch: number,
  threadId: string,
  now: number = Date.now()
): ThreadCacheEntry | null {
  const e = entries.get(threadId);
  if (!userId || !e) return null;
  if (e.userId !== userId || e.epoch !== epoch) return null;
  if (now - e.lastAccess >= THREAD_CACHE_IDLE_MS) return null;
  if (roomExpired(e.thread, now)) return null; // 보관 기간이 지난 방은 복원하지 않는다(삭제는 get/effect 몫)
  const alive = dropExpired(e.messages, now);
  return {
    ...e,
    messages: alive,
    readIds: e.readIds.filter((id) => alive.some((m) => m.id.toLowerCase() === id)),
  };
}

export function getThreadCache(
  userId: string | null | undefined,
  epoch: number,
  threadId: string,
  now: number = Date.now()
): ThreadCacheEntry | null {
  purge(now);
  const e = entries.get(threadId);
  if (!userId || !e) return null;
  if (e.userId !== userId || e.epoch !== epoch) {
    entries.delete(threadId); // 다른 계정·인증 세대의 것은 즉시 폐기
    return null;
  }
  if (roomExpired(e.thread, now)) {
    entries.delete(threadId); // 보관 기간이 지난 방은 복원하지 않고 정리
    return null;
  }
  const alive = dropExpired(e.messages, now);
  const next: ThreadCacheEntry = {
    ...e,
    messages: alive,
    readIds: e.readIds.filter((id) => alive.some((m) => m.id.toLowerCase() === id)),
    lastAccess: now,
  };
  entries.set(threadId, next);
  return next;
}

export function setThreadCache(
  input: {
    userId: string;
    epoch: number;
    threadId: string;
    thread: InquiryThread;
    messages: InquiryMessage[];
    olderCursor: string | null;
    newestCursor?: string | null;
    olderKnown?: boolean; // 최초 전송 응답처럼 앞 페이지를 확인하지 않은 경우 false
    readIds: Iterable<string>;
    readCheckedAt: number;
  },
  now: number = Date.now()
) {
  purge(now);
  const live = dropExpired(input.messages, now);
  const trimmed = live.length > THREAD_CACHE_MAX_MESSAGES;
  const messages = trimmed ? live.slice(live.length - THREAD_CACHE_MAX_MESSAGES) : live;
  const ids = new Set(messages.map((m) => m.id.toLowerCase()));
  entries.delete(input.threadId);
  entries.set(input.threadId, {
    userId: input.userId,
    epoch: input.epoch,
    threadId: input.threadId,
    thread: { ...input.thread, counterpartPhone: null, unreadCount: undefined, ownRecord: undefined, matchCards: undefined },
    messages,
    olderCursor: trimmed ? null : input.olderCursor,
    newestCursor: input.newestCursor ?? null,
    olderKnown: !trimmed && input.olderKnown !== false,
    readIds: [...input.readIds].map((s) => s.toLowerCase()).filter((id) => ids.has(id)),
    readCheckedAt: input.readCheckedAt,
    lastAccess: now,
  });
  // LRU — 가장 오래 접근한 방부터 제거
  while (entries.size > THREAD_CACHE_MAX_ROOMS) {
    let oldestKey: string | null = null;
    let oldest = Infinity;
    for (const [k, e] of entries) {
      if (e.lastAccess < oldest) {
        oldest = e.lastAccess;
        oldestKey = k;
      }
    }
    if (oldestKey === null) break;
    entries.delete(oldestKey);
  }
}

/** 재입장 첫 대기 중 비활성으로만 보여 주는 매칭 요약 보관 시간 */
export const MATCH_SUMMARY_TTL_MS = 5 * 60 * 1000;
const MATCH_SUMMARY_MAX = 20;
/** lines 가 null 이면 "그 시각에 철회·보강 실패를 확인함" — 더 오래된 목록 요약이 되살아나지 않게 막는 표식 */
type SummaryEntry = { userId: string; epoch: number; lines: MatchSummaryLine[] | null; at: number };
const summaries = new Map<string, SummaryEntry>();
/** clearMatchSummaries 마다 증가 — 그 전에 시작한 사전 준비의 늦은 요약 저장을 막는다 */
let summaryGeneration = 0;

/**
 * 최신 확인이 끝난 방의 공개 매칭 요약(거래종류·금액·지역)만 짧게 기억한다 — 이름·주소·전화·메시지는 넣지 않는다.
 * lines 가 null/빈 배열이면(철회·보강 실패) 기존 요약을 지우고 철회 확인 시각만 같은 TTL로 남긴다.
 * 브라우저 저장소에는 쓰지 않는다.
 */
export function rememberMatchSummary(
  owner: { userId: string; epoch: number }, threadId: string, lines: MatchSummaryLine[] | null, now: number = Date.now()
) {
  summaries.delete(threadId);
  const kept = lines && lines.length > 0 ? lines.map((l) => ({ ...l })) : null;
  summaries.set(threadId, { userId: owner.userId, epoch: owner.epoch, lines: kept, at: now });
  while (summaries.size > MATCH_SUMMARY_MAX) {
    const oldest = summaries.keys().next().value;
    if (oldest === undefined) break;
    summaries.delete(oldest);
  }
}

/** 같은 계정·인증 세대의 짧은 요약만 읽기 전용으로 돌려준다(다르거나 오래되면 null) */
export function peekMatchSummary(
  userId: string | null | undefined, epoch: number, threadId: string, now: number = Date.now()
): MatchSummaryLine[] | null {
  return peekMatchSummaryAt(userId, epoch, threadId, now)?.lines ?? null;
}

/** 요약과 확인 시각 — 목록 쪽 요약과 최신 여부를 비교할 때 쓴다 */
export function peekMatchSummaryAt(
  userId: string | null | undefined, epoch: number, threadId: string, now: number = Date.now()
): { lines: MatchSummaryLine[] | null; at: number } | null {
  const e = summaries.get(threadId);
  if (!userId || !e || e.userId !== userId || e.epoch !== epoch) return null;
  if (now - e.at < 0 || now - e.at >= MATCH_SUMMARY_TTL_MS) return null;
  return { lines: e.lines ? e.lines.map((l) => ({ ...l })) : null, at: e.at };
}

/**
 * 목록과 방 중 더 나중에 확인된 요약만 쓴다(최대 5분은 각 조회 함수가 이미 제한).
 * lines 가 null 이면 최신 확인에서 철회·보강 누락·실패라는 뜻이라 더 오래된 쪽 요약보다 우선한다(목록·방 양방향).
 * 시각이 같으면 어느 쪽이든 null 이 있으면 null(철회 우선).
 */
export function newestMatchSummary(
  list: { at: number; lines: MatchSummaryLine[] | null } | null,
  room: { at: number; lines: MatchSummaryLine[] | null } | null
): MatchSummaryLine[] | null {
  if (!list) return room ? room.lines : null;
  if (!room) return list.lines;
  if (list.at > room.at) return list.lines;
  if (room.at > list.at) return room.lines;
  return list.lines && room.lines ? list.lines : null;
}

export function forgetMatchSummary(threadId: string) {
  summaries.delete(threadId);
}

/** 매칭 변경(계약완료·삭제·공유 변경) 신호 — 모든 방의 낡은 요약 제거 */
export function clearMatchSummaries() {
  summaryGeneration++;
  summaries.clear();
}

/** 이전 대화를 읽다 나간 위치 — 보이던 첫 메시지 ID 와 스크롤 영역 위쪽으로부터의 거리(px). 본문은 저장하지 않는다. */
export type ScrollAnchor = { messageId: string; offset: number };
const SCROLL_ANCHOR_MAX = 20;
const anchors = new Map<string, Owner0 & { anchor: ScrollAnchor; at: number }>();
type Owner0 = { userId: string; epoch: number };

/** anchor 가 null 이면(하단에 있었음) 기존 기록을 지운다 */
export function rememberScrollAnchor(owner: Owner0, threadId: string, anchor: ScrollAnchor | null, now: number = Date.now()) {
  anchors.delete(threadId);
  if (!anchor || !anchor.messageId || !Number.isFinite(anchor.offset)) return;
  anchors.set(threadId, { ...owner, anchor: { ...anchor }, at: now });
  while (anchors.size > SCROLL_ANCHOR_MAX) {
    const oldest = anchors.keys().next().value;
    if (oldest === undefined) break;
    anchors.delete(oldest);
  }
}

/** 첫 렌더용 읽기 전용 조회 — 공유 상태를 바꾸지 않는다 */
export function peekScrollAnchor(
  userId: string | null | undefined, epoch: number, threadId: string, now: number = Date.now()
): ScrollAnchor | null {
  const e = anchors.get(threadId);
  if (!userId || !e || e.userId !== userId || e.epoch !== epoch) return null;
  if (now - e.at < 0 || now - e.at >= THREAD_CACHE_IDLE_MS) return null;
  return e.anchor;
}

/** 같은 계정·인증 세대의 위치만 한 번 꺼낸다(재입장 복원 뒤에는 남기지 않는다) */
export function takeScrollAnchor(
  userId: string | null | undefined, epoch: number, threadId: string, now: number = Date.now()
): ScrollAnchor | null {
  const found = peekScrollAnchor(userId, epoch, threadId, now);
  anchors.delete(threadId);
  return found;
}

export function removeThreadCache(threadId: string) {
  entries.delete(threadId);
  latest.delete(threadId);
  warming.delete(threadId);
  summaries.delete(threadId);
  anchors.delete(threadId);
}

export function clearThreadCache() {
  summaryGeneration++;
  anchors.clear();
  summaries.clear();
  entries.clear();
  latest.clear();
  warming.clear();
  clearChatReturn();
}

type Owner = { userId: string; epoch: number };
const latest = new Map<string, Owner & { task: Promise<ApiResult<MessagePage>> }>();
const warming = new Map<string, Owner & { dirty: boolean }>();

/** 알림을 누른 순간 진행 중인 최초 조회만 합류한다. 완료 응답은 재사용하지 않는다. */
export function joinLatest(
  threadId: string, owner: Owner, start: () => Promise<ApiResult<MessagePage>>
) {
  const prev = latest.get(threadId);
  if (prev && prev.userId === owner.userId && prev.epoch === owner.epoch) return prev.task;
  const task = start().finally(() => {
    if (latest.get(threadId)?.task === task) latest.delete(threadId);
  });
  latest.set(threadId, { ...owner, task });
  return task;
}

/** 수신 폭주 시 최대 두 방만 준비. 여분은 미리 받지 않고 진입 시 정상 조회한다. */
export async function warmThread(
  threadId: string, owner: Owner, active: () => boolean,
  load: (cached: ThreadCacheEntry | null) => Promise<(Parameters<typeof setThreadCache>[0] & {
    /** 유효성이 확인된 전체 응답에서만 채운다(delta 는 undefined — 요약을 건드리지 않음). null 이면 철회·보강 실패 */
    matchSummary?: MatchSummaryLine[] | null;
}) | null>
) {
  const prev = warming.get(threadId);
  if (prev && prev.userId === owner.userId && prev.epoch === owner.epoch) {
    prev.dirty = true;
    return;
  }
  if (warming.size >= 2 || !active()) return;
  const job = { ...owner, dirty: false };
  warming.set(threadId, job);
  try {
    do {
      job.dirty = false;
      const snapshot = entries.get(threadId);
      const generation = summaryGeneration;
      const result = await load(peekThreadCache(owner.userId, owner.epoch, threadId));
      if (!result || warming.get(threadId) !== job || !active() || snapshot !== entries.get(threadId)) return;
      // 조회 도중 매칭 풀이 바뀌었으면(clearMatchSummaries) 늦은 요약은 저장하지 않는다 — 메시지 준비는 그대로
      if (result.matchSummary !== undefined && generation === summaryGeneration) {
        rememberMatchSummary(owner, threadId, result.matchSummary);
      }
      setThreadCache(result);
    } while (job.dirty);
  } finally {
    if (warming.get(threadId) === job) warming.delete(threadId);
  }
}
