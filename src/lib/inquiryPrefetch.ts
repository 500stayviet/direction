/**
 * 채팅 사전 준비 — 로그인된 홈 표시 뒤 유휴 시간에 목록 첫 페이지와 최근 방 최대 3개를 앱 메모리로만 미리 받아 둔다.
 * - GET 전용: 전송·읽음 저장·알림 소비·숨김 변경을 하지 않는다. 최신 확인 전에는 전화·상세·읽음·전송이 열리지 않는다
 *   (방 화면이 캐시를 "잠정"으로 다루는 기존 규칙 그대로).
 * - 사용자·인증 세대별로 한 번만 시도하고, 신선한 목록은 재사용한다. 여러 페이지를 이미 불러온 목록은 줄이지 않는다.
 * - 401/404 정리는 inquiryClient 의 call() 이 이미 수행한다(목록·방 캐시 제거).
 */
import {
  endListSession,
  getListCache,
  getListGen,
  isListCacheFresh,
  joinListFetch,
  setListCache,
} from "@/lib/inquiryListCache";
import { peekThreadCache, type ThreadCacheEntry } from "@/lib/inquiryThreadCache";
import {
  dropExpiredThreads,
  listThreads,
  prepareIncomingThread,
  sortThreadsForList,
  type ApiResult,
  type InquiryThread,
} from "@/lib/inquiryClient";

/** 서버 목록 첫 페이지 크기(listThreads limit) — 이보다 많이 들고 있으면 다페이지 목록으로 본다 */
export const LIST_FIRST_PAGE_SIZE = 30;
/** 미리 준비하는 최근 방 수 */
export const PREFETCH_ROOM_MAX = 3;

type ListResult = ApiResult<{ threads: InquiryThread[]; nextCursor: string | null }>;

export type PrefetchEnv = {
  userId: string;
  /** 시작 시점의 인증 세대 */
  epoch: number;
  /** 현재 인증 세대 — 시작과 다르면 중단 */
  getEpoch: () => number;
  /** 화면이 보이고 홈에 있으며 데이터 절약이 아닌 동안만 true */
  active: () => boolean;
  now?: () => number;
  fetchList?: () => Promise<ListResult>;
  prepareRoom?: (threadId: string, userId: string, epoch: number, active: () => boolean) => Promise<unknown>;
};

export type PrefetchOutcome = {
  list: "skipped" | "reused" | "fetched" | "stale" | "failed";
  rooms: string[];
};

const attempted = new Set<string>();

/** 로그아웃·계정 변경 — 시도 기록을 비워 새 사용자·세대가 다시 준비할 수 있게 한다 */
export function resetChatPrefetch() {
  attempted.clear();
}

const keyOf = (userId: string, epoch: number) => `${userId}:${epoch}`;

/** 데이터 절약 모드(Save-Data)·2g 회선이면 사전 조회하지 않는다 */
export function isDataSaverOn(nav: unknown = typeof navigator === "undefined" ? undefined : navigator): boolean {
  const c = (nav as { connection?: { saveData?: boolean; effectiveType?: string } } | undefined)?.connection;
  if (!c) return false;
  return c.saveData === true || c.effectiveType === "slow-2g" || c.effectiveType === "2g";
}

/** 화면 순서 상위의 유효한(진행 중·보관 기간 안) 방 최대 max 개 */
export function selectPrefetchRooms(threads: readonly InquiryThread[], max: number = PREFETCH_ROOM_MAX, now: Date = new Date()): InquiryThread[] {
  const seen = new Set<string>();
  const out: InquiryThread[] = [];
  for (const t of dropExpiredThreads([...threads], now)) {
    if (out.length >= max) break;
    if (!t.threadId || t.closed || seen.has(t.threadId)) continue;
    seen.add(t.threadId);
    out.push(t);
  }
  return out;
}

/** 방 캐시가 없거나 최신 메시지가 목록과 다를 때만 준비한다 */
export function roomNeedsPrefetch(cached: Pick<ThreadCacheEntry, "thread"> | null, t: Pick<InquiryThread, "lastMessage">): boolean {
  if (!cached) return true;
  return (cached.thread.lastMessage?.id ?? null) !== (t.lastMessage?.id ?? null);
}

export async function prefetchChatInbox(env: PrefetchEnv): Promise<PrefetchOutcome> {
  const { userId, epoch } = env;
  const now = env.now ?? Date.now;
  const outcome: PrefetchOutcome = { list: "skipped", rooms: [] };
  const alive = () => env.active() && env.getEpoch() === epoch;
  if (!userId || !alive()) return outcome;
  const key = keyOf(userId, epoch);
  if (attempted.has(key)) return outcome;
  attempted.add(key);

  const cached = getListCache(userId, epoch);
  const keepCached = !!cached && (cached.threads.length > LIST_FIRST_PAGE_SIZE || isListCacheFresh(userId, now(), undefined, epoch));
  let threads: InquiryThread[];
  if (keepCached && cached) {
    outcome.list = "reused";
    threads = cached.threads;
  } else {
    const startGen = getListGen();
    const res = await joinListFetch(userId, () => (env.fetchList ?? (() => listThreads()))(), epoch);
    if (!alive()) {
      attempted.delete(key); // 화면 이동·숨김·인증 변경 — 늦은 응답은 버리고 다음 기회에 다시 시도
      return outcome;
    }
    if (!res.ok) {
      if (res.status === 401) endListSession();
      else attempted.delete(key);
      outcome.list = "failed";
      return outcome;
    }
    threads = sortThreadsForList(dropExpiredThreads(res.threads));
    if (!setListCache(userId, startGen, threads, res.nextCursor, now(), epoch)) {
      attempted.delete(key); // 조회 중 무효화됨 — 낡은 응답은 쓰지 않는다
      outcome.list = "stale";
      return outcome;
    }
    outcome.list = "fetched";
  }

  const prepare = env.prepareRoom ?? prepareIncomingThread;
  // 목록 세대 — 무효화·401/404 정리·계정 교체가 일어나면 방 준비 전후 모두 중단한다
  const gen0 = getListGen();
  const listAlive = () => alive() && getListGen() === gen0;
  for (const t of selectPrefetchRooms(threads, PREFETCH_ROOM_MAX, new Date(now()))) {
    if (!listAlive()) break;
    if (!roomNeedsPrefetch(peekThreadCache(userId, epoch, t.threadId, now()), t)) continue;
    await prepare(t.threadId, userId, epoch, listAlive);
    if (!listAlive()) break;
    outcome.rooms.push(t.threadId);
  }
  return outcome;
}
