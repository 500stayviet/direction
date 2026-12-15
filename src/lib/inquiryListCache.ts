/**
 * 채팅 목록 메모리 캐시 — 앱 메모리에서만 보관(sessionStorage/localStorage 사용 안 함).
 * 목적: 탭 재진입 즉시 표시 + 짧은 TTL 안의 중복 조회 생략/합류.
 * 15초 목록 폴링·5초 미읽음 갱신·5초 열린 방 갱신은 이 캐시와 무관하게 그대로 동작한다(폴링은 강제 조회).
 */
import type { InquiryThread } from "@/lib/inquiryClient";
import { clearThreadCache, removeThreadCache } from "@/lib/inquiryThreadCache";

export const LIST_ENTRY_TTL_MS = 15_000;

type Entry = {
  userId: string;
  threads: InquiryThread[];
  nextCursor: string | null;
  /** 저장 당시 인증 세대 — 로그인/로그아웃 세대가 다르면 읽지 않는다 */
  epoch: number;
  /** 완전한 첫 페이지 조회 성공 시각 — 0 이면 표시는 하되 다음 진입에서 반드시 재조회 */
  fetchedAt: number;
};

let entry: Entry | null = null;
/** 변경(무효화·정리·계정 교체) 때 올린다 — 이전 세대의 진행 중 조회에는 합류도 캐시 쓰기도 하지 않는다 */
let gen = 0;
let inflight: { key: string; promise: Promise<unknown> } | null = null;
let refreshHandler: (() => void) | null = null;

export function getListCache(userId: string | null | undefined, epoch?: number): Entry | null {
  if (!userId || !entry || entry.userId !== userId) return null;
  if (epoch !== undefined && entry.epoch !== epoch) return null;
  return entry;
}

/**
 * 첫 렌더용 읽기 전용 스냅샷 — 공유 상태를 바꾸지 않는다(계정 교체 정리·만료 제거는 effect 몫).
 * 같은 계정·인증 세대의 항목만 돌려주며, 빈 목록도 유효한 적중으로 본다.
 */
export function peekListSnapshot(userId: string | null | undefined, epoch: number): Entry | null {
  return getListCache(userId, epoch);
}

/** 방 페이지 경로 사전 로딩 상한 — 목록 상위 이만큼만 */
export const PREFETCH_MAX_ROOMS = 3;

/**
 * 사전 로딩할 방 페이지 경로 — 화면 순서 상위 PREFETCH_MAX_ROOMS 개 중 아직 요청하지 않은 것만.
 * 페이지 경로만 대상(메시지·전화번호·읽음 API 아님). 4번째 이후 방은 상위가 이미 처리됐어도 대상이 아니다.
 */
export function selectPrefetchPaths(
  threadIds: readonly string[],
  done: ReadonlySet<string>,
  max: number = PREFETCH_MAX_ROOMS
): string[] {
  const out: string[] = [];
  for (const id of threadIds.slice(0, max)) {
    if (!id) continue;
    const path = `/chat/${id}`;
    if (!done.has(path) && !out.includes(path)) out.push(path);
  }
  return out;
}

export function getListGen(): number {
  return gen;
}

/** 완전한 첫 페이지 조회 성공 기록 — startGen 이 현재 세대일 때만 쓴다(무효화된 응답 거부). */
export function setListCache(
  userId: string,
  startGen: number,
  threads: InquiryThread[],
  nextCursor: string | null,
  now: number = Date.now(),
  epoch: number = 0
): boolean {
  if (startGen !== gen) return false;
  entry = { userId, threads, nextCursor, fetchedAt: now, epoch };
  return true;
}

/** 더 보기·로컬 수정 등 부분 반영 — 조회 시각은 건드리지 않는다 */
export function updateListCacheItems(
  userId: string,
  threads: InquiryThread[],
  nextCursor: string | null,
  epoch?: number
) {
  if (!entry || entry.userId !== userId) return;
  if (epoch !== undefined && entry.epoch !== epoch) return; // 다른 인증 세대의 부분 갱신은 쓰지 않는다
  entry = { ...entry, threads, nextCursor };
}

export function removeFromListCache(userId: string, threadId: string) {
  removeThreadCache(threadId);
  if (!entry || entry.userId !== userId) return;
  entry = { ...entry, threads: entry.threads.filter((t) => t.threadId !== threadId) };
  gen += 1;
}

/** 방 ID 만 아는 경로(401/404 응답 처리 등)에서 캐시의 해당 방 제거 — 진행 중 응답 무효화 */
export function removeThreadFromListCache(threadId: string) {
  gen += 1;
  inflight = null;
  if (entry) entry = { ...entry, threads: entry.threads.filter((t) => t.threadId !== threadId) };
  removeThreadCache(threadId); // 목록 쪽에서 발생한 방 404 도 방 캐시를 정리
  emitListEvent({ type: "removed", threadId }); // 열린 목록에서도 즉시 제거
}

export type ListCacheEvent = { type: "ended" } | { type: "removed"; threadId: string };
const eventListeners = new Set<(e: ListCacheEvent) => void>();

/** 열린 채팅 목록이 현재 계정의 인증 종료·방 접근 종료를 화면에 반영하도록 구독 */
export function subscribeListCache(fn: (e: ListCacheEvent) => void): () => void {
  eventListeners.add(fn);
  return () => {
    eventListeners.delete(fn);
  };
}

function emitListEvent(e: ListCacheEvent) {
  eventListeners.forEach((fn) => {
    try {
      fn(e);
    } catch {
      /* ignore */
    }
  });
}

/** 현재 계정의 인증 종료(401) — 캐시를 비우고 열린 목록도 정리하게 알린다 */
export function endListSession() {
  clearListCache();
  emitListEvent({ type: "ended" });
}

export function isListCacheFresh(
  userId: string | null | undefined,
  now: number = Date.now(),
  ttlMs = LIST_ENTRY_TTL_MS,
  epoch?: number
): boolean {
  const c = getListCache(userId, epoch);
  return !!c && c.fetchedAt > 0 && now - c.fetchedAt >= 0 && now - c.fetchedAt < ttlMs;
}

/** 새 메시지·문의·전송 등 — 표시는 유지하되 다음 진입 조회가 TTL 을 무시하게 하고 진행 중 응답을 무효화 */
export function invalidateListCache() {
  gen += 1;
  inflight = null;
  if (entry) entry = { ...entry, fetchedAt: 0 };
}

/** 로그아웃·계정 변경·401·404 — 이전 내용을 모두 제거 */
export function clearListCache() {
  cancelListRefresh(); // 예약된 갱신은 이전 계정 것이므로 취소
  gen += 1;
  inflight = null;
  entry = null;
  clearThreadCache(); // 방 캐시도 같은 시점에 제거(로그아웃·계정 변경·401)
}

/** 계정이 바뀌었으면 이전 계정의 캐시 제거 */
export function ensureListCacheOwner(userId: string | null | undefined) {
  if (!userId) {
    if (entry) clearListCache();
    return;
  }
  if (entry && entry.userId !== userId) clearListCache();
}

/** 같은 계정·같은 세대의 진행 중 조회에만 합류 */
export function joinListFetch<T>(userId: string, start: () => Promise<T>, epoch: number = 0): Promise<T> {
  const key = `${userId}:${epoch}:${gen}`;
  if (inflight && inflight.key === key) return inflight.promise as Promise<T>;
  const mine = { key, promise: null as unknown as Promise<unknown> };
  mine.promise = start().finally(() => {
    if (inflight === mine) inflight = null;
  });
  inflight = mine;
  return mine.promise as Promise<T>;
}

/** 열린 채팅 목록 화면이 등록 — 새 메시지 감지 시 즉시 갱신 */
export function setListRefreshHandler(fn: (() => void) | null) {
  refreshHandler = fn;
}

export const REFRESH_COALESCE_MS = 300;

/**
 * 갱신 요청 통합 — 창(ms) 안의 여러 신호(새 수신·전송·문의·매칭 변경)를 한 번의 후행 호출로 합친다.
 * 호출된 뒤 진행 중에 생긴 새 요청은 다음 창에 다시 예약되어 누락되지 않는다.
 */
export function createRefreshCoalescer(
  fire: () => void,
  windowMs: number,
  setT: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
  clearT: (h: unknown) => void = (h) => clearTimeout(h as ReturnType<typeof setTimeout>)
) {
  let handle: unknown = null;
  return {
    request() {
      if (handle !== null) return;
      handle = setT(() => {
        handle = null; // 실행 시작과 동시에 해제 — 실행 중 들어온 요청은 새 창으로 예약
        try {
          fire();
        } catch {
          /* ignore */
        }
      }, windowMs);
    },
    cancel() {
      if (handle !== null) clearT(handle);
      handle = null;
    },
  };
}

const coalescer = createRefreshCoalescer(() => refreshHandler?.(), REFRESH_COALESCE_MS);

/** 계정 변경·로그아웃 — 예약된 통합 갱신 취소 */
export function cancelListRefresh() {
  coalescer.cancel();
}

export function requestListRefresh() {
  coalescer.request();
}

/** 미읽음 스냅샷에서 방별 증가(새 수신)가 있었는지 */
export function hasUnreadIncrease(
  prev: Readonly<Record<string, number>> | null | undefined,
  next: Readonly<Record<string, number>>
): boolean {
  if (!prev) return false; // 첫 스냅샷은 기준선
  for (const [id, n] of Object.entries(next)) {
    if (n > (prev[id] ?? 0)) return true;
  }
  return false;
}
