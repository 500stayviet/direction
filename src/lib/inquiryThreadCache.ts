/**
 * 채팅방 메시지·읽음 메모리 캐시 — 앱 메모리에서만 보관(브라우저 저장소·쿠키·워커 캐시 사용 안 함).
 * 확정(서버가 돌려준) 메시지와 확정된 읽음만 저장한다. 임시 전송분·실패 초안·공개 전화번호는 저장하지 않는다.
 * 캐시 본문은 "잠정" — 재진입 시 최신 조회로 서버가 다시 확인하기 전까지 전송·읽음 저장·번호 노출은 확정으로 보지 않는다.
 */
// 순환 import 방지 — inquiryClient 는 값으로 가져오지 않는다(타입만). reconcileLatest 는 inquiryClient 에 둔다.
import { clearChatReturn } from "@/lib/inquiryOwnCard";
import type { ApiResult, InquiryMessage, InquiryThread, MessagePage } from "@/lib/inquiryClient";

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

export function removeThreadCache(threadId: string) {
  entries.delete(threadId);
  latest.delete(threadId);
  warming.delete(threadId);
}

export function clearThreadCache() {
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
  load: (cached: ThreadCacheEntry | null) => Promise<Parameters<typeof setThreadCache>[0] | null>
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
      const result = await load(peekThreadCache(owner.userId, owner.epoch, threadId));
      if (!result || warming.get(threadId) !== job || !active() || snapshot !== entries.get(threadId)) return;
      setThreadCache(result);
    } while (job.dirty);
  } finally {
    if (warming.get(threadId) === job) warming.delete(threadId);
  }
}
