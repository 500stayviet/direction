"use client";

import { AppLoading, RoutePendingNotice } from "@/components/AppLoading";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { SwipeRevealRow } from "@/components/SwipeRevealRow";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useInquiryRealtimeReady } from "@/hooks/useInquiryRealtime";
import { type InquirySync, inquirySyncFailure, inquiryPollInterval } from "@/lib/inquiryRealtime";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { useUnreadByThread } from "@/components/InquiryUnreadSync";
import { getAuthEpoch } from "@/lib/auth";
import {
  clearListCache,
  ensureListCacheOwner,
  getListCache,
  getListGen,
  isListCacheFresh,
  joinListFetch,
  PREFETCH_MAX_ROOMS,
  peekListSnapshot,
  selectPrefetchPaths,
  removeFromListCache,
  setListCache,
  setListRefreshHandler,
  subscribeListCache,
  updateListCacheItems,
} from "@/lib/inquiryListCache";
import { invalidateUnreadFetches, requestUnreadRefresh, settleGoneThread, unreadBadgeText } from "@/lib/inquiryUnread";
import {
  LIST_POLL_MS,
  dropExpiredThreads,
  dropHiddenSince,
  firstClosedThreadId,
  formatChatTime,
  hideAttemptFor,
  hideInquiryThread,
  hideSnapshotOf,
  sortThreadsForList,
  listThreads,
  mergeThreadPages,
  removeAfterHide,
  moreResponseIsCurrent,
  type HideAttempt,
  type InquiryThread,
} from "@/lib/inquiryClient";
import { compactSearch, filterThreadsBySearch, threadMatchLines } from "@/lib/inquiryMatchCards";
import { dealBlockColor } from "@/lib/customerDetailFormat";

/** 검색어 적용 지연(ms) — 입력마다 목록을 다시 거르지 않는다 */
const SEARCH_DEBOUNCE_MS = 250;
/** 한 검색어에서 자동으로 더 불러올 최대 페이지 수(무한 요청 방지) */
const SEARCH_MAX_PAGES = 40;

type Status = "loading" | "ready" | "error" | "auth";

/** 소유 경계(계정+인증 세대)를 key 로 지정 — 바뀌면 목록 상태·refs 를 새로 마운트해 이전 계정·세대의 목록이 보이거나 조작되지 않게 한다 */
export default function ChatListPage() {
  const userId = useAuthUserId(); // 인증 변경 시 다시 렌더된다
  const epoch = getAuthEpoch();
  return <ChatListView key={`${userId ?? "anon"}:${epoch}`} userId={userId} epoch={epoch} />;
}

function ChatEmptyState() {
  return (
    <section
      className="flex min-h-[calc(100svh-12.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col items-center justify-center px-2 pb-[clamp(40px,14svh,135px)] pt-[min(70px,12svh)] text-center tracking-[-0.035em]"
      data-testid="chat-empty"
    >
      <svg className="h-[82px] w-[106px]" viewBox="0 0 106 82" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="chat-empty-sky" x1="0" y1="0" x2=".5" y2="1">
            <stop stopColor="#67adff" />
            <stop offset="1" stopColor="#3182f6" />
          </linearGradient>
        </defs>
        <path d="M40 36Q40 24 53 24H83Q96 24 96 37V54Q96 66 84 66H82L83 74Q83 77 80 75L67 66H53Q40 66 40 53Z" fill="#c9e1ff" />
        <path d="M12 26Q12 12 27 12H58Q73 12 73 27V43Q73 57 58 57H42L27 68Q24 70 24 66L25 57Q12 56 12 43Z" fill="url(#chat-empty-sky)" stroke="#f9fafb" strokeWidth="3" />
        <g fill="white"><circle cx="30" cy="35" r="3.1" /><circle cx="42.5" cy="35" r="3.1" /><circle cx="55" cy="35" r="3.1" /></g>
        <path d="M85 3Q86 10 93 11Q86 12 85 19Q84 12 77 11Q84 10 85 3" fill="#86bcff" />
        <circle cx="6" cy="17" r="2.2" fill="#bad8ff" />
      </svg>
      <h2 className="mb-2 mt-[19px] text-[20px] font-bold leading-[1.4] tracking-[-0.055em] text-[#191f28]">아직 대화가 없어요</h2>
      <p className="m-0 break-keep text-[clamp(14px,3.85vw,15px)] leading-[1.7] text-[#667385]">
        고객·매물 상세에서 매칭된 업체의
        <br />
        <b className="whitespace-nowrap font-bold text-[#246fda]">
          <svg
            viewBox="0 0 24 24"
            className="mr-[3px] inline h-[17px] w-[17px] align-[-3px]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M5 4h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-7l-6 3v-3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z" />
            <circle cx="8" cy="11" r=".8" />
            <circle cx="12" cy="11" r=".8" />
            <circle cx="16" cy="11" r=".8" />
          </svg>
          채팅 문의
        </b>
        를 눌러 대화를 시작해 보세요.
      </p>
    </section>
  );
}

function ChatListView({ userId, epoch }: { userId: string | null; epoch: number }) {
  const router = useRouter();
  const [routePending, startRoute] = useTransition();
  // 방별 숫자는 서버의 전체 집계 기준 — 더 보기 여부와 무관
  const unreadByThread = useUnreadByThread();
  // 첫 렌더 스냅샷 — 같은 계정·인증 세대의 메모리 캐시가 있으면 첫 화면부터 표시(읽기 전용, 공유 상태 변경 없음).
  // 메모리 전용 캐시라 새로고침 직후(SSR hydration)에는 항상 비어 있어 서버 HTML 과 어긋나지 않는다.
  const [initial] = useState(() => {
    const c = peekListSnapshot(userId, epoch);
    return c ? { threads: dropExpiredThreads(c.threads), nextCursor: c.nextCursor } : null;
  });
  const [threads, setThreads] = useState<InquiryThread[]>(initial?.threads ?? []);
  const [nextCursor, setNextCursor] = useState<string | null>(initial?.nextCursor ?? null);
  const [sync, setSync] = useState<InquirySync>("ok");
  const [status, setStatus] = useState<Status>(initial ? "ready" : "loading");
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const genRef = useRef(0);
  const inFlight = useRef(false);
  // 숨기기 — 확인 모달에서 고른 목록 스냅샷, 재시도용 요청 ID, 진행 중 조회가 숨긴 방을 되살리지 않게 하는 카운터
  const [pendingHide, setPendingHide] = useState<InquiryThread | null>(null);
  const [hideBusy, setHideBusy] = useState(false);
  const [hideNotice, setHideNotice] = useState<string | null>(null);
  const hideAttempt = useRef<HideAttempt | null>(null);
  const hideCounter = useRef(0);
  const hiddenAt = useRef(new Map<string, number>());
  const stateRef = useRef({ threads, nextCursor });
  stateRef.current = { threads, nextCursor };
  // 보관 기간이 지난 방은 서버 정리·응답 전에도 목록 캐시에서 빼기 위해 1분마다 다시 판정한다
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => {
      setClock(Date.now());
      // 만료된 방은 캐시에서도 제거(조회 시각은 유지)
      if (userId) {
        const st = stateRef.current;
        const kept = dropExpiredThreads(st.threads);
        if (kept.length !== st.threads.length) updateListCacheItems(userId, kept, st.nextCursor);
      }
    }, 60_000);
    return () => window.clearInterval(t);
  }, [userId]);
  const alive = useMemo(() => dropExpiredThreads(threads, new Date(clock)), [threads, clock]);

  // 검색 — 입력 값(query)은 바로 보이고, 적용 값(applied)은 한글 조합이 끝난 뒤 디바운스로 반영한다
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const composing = useRef(false);
  const searchPages = useRef(0);
  const applyTimer = useRef<number | null>(null);
  const lastSearchCursor = useRef<string | null>(null);
  const [searchHalt, setSearchHalt] = useState(false);
  const clearApplyTimer = () => {
    if (applyTimer.current !== null) { window.clearTimeout(applyTimer.current); applyTimer.current = null; }
  };
  const scheduleApply = (value: string) => {
    clearApplyTimer();
    applyTimer.current = window.setTimeout(() => {
      applyTimer.current = null;
      searchPages.current = 0; // 새 검색어 — 자동 더 보기 횟수 초기화
      lastSearchCursor.current = null;
      setSearchHalt(false);
      setApplied(value);
    }, SEARCH_DEBOUNCE_MS);
  };
  useEffect(() => () => { if (applyTimer.current !== null) window.clearTimeout(applyTimer.current); }, []);
  const searching = compactSearch(applied).length > 0;
  const shown = useMemo(() => filterThreadsBySearch(alive, applied), [alive, applied]);
  const closedStart = firstClosedThreadId(shown);

  // 방 페이지 경로 사전 로딩 — 정상 목록의 상위 3개만, 여유 시간·화면 가시 상태에서 한 번씩(페이지 경로만, API 호출 없음).
  // 목록은 계정+세대 key 로 재마운트되므로 기록(ref)도 계정·세대가 바뀌면 함께 초기화된다.
  const prefetched = useRef(new Set<string>());
  const topIds = shown.slice(0, PREFETCH_MAX_ROOMS).map((t) => t.threadId).join(",");
  useEffect(() => {
    if (!userId || status !== "ready" || !topIds) return;
    const paths = selectPrefetchPaths(topIds.split(","), prefetched.current);
    if (paths.length === 0) return; // 폴링·재렌더로 같은 경로를 다시 요청하지 않는다
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      handle = null;
      if (document.visibilityState === "hidden") {
        document.addEventListener("visibilitychange", onVisible); // 비가시 상태면 건너뛰고 다시 보일 때 시도
        return;
      }
      document.removeEventListener("visibilitychange", onVisible);
      for (const p of paths) {
        if (prefetched.current.has(p)) continue;
        prefetched.current.add(p);
        try {
          router.prefetch(p);
        } catch {
          /* 사전 로딩 실패는 이동에 영향 없음 */
        }
      }
    };
    const onVisible = () => schedule();
    let handle: number | null = null;
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
      .requestIdleCallback;
    const schedule = () => {
      if (cancelled || document.visibilityState === "hidden") return;
      if (handle !== null) return;
      handle = idle ? idle(run, { timeout: 2000 }) : window.setTimeout(run, 300);
    };
    if (document.visibilityState === "hidden") document.addEventListener("visibilitychange", onVisible);
    else schedule();
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (handle !== null) {
        const cancelIdle = (window as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback;
        if (idle && cancelIdle) cancelIdle(handle);
        else window.clearTimeout(handle);
      }
    };
  }, [userId, status, topIds, router]);

  // 계정이 바뀌면 이전 계정의 목록과 진행 중 응답을 버린다
  useEffect(() => {
    genRef.current += 1;
    inFlight.current = false;
    hiddenAt.current = new Map();
    hideAttempt.current = null;
    setPendingHide(null);
    setHideBusy(false);
    setHideNotice(null);
    // 같은 계정의 최근 성공 목록(앱 메모리)이 있으면 즉시 표시하고 뒤에서 최신 조회 — 다른 계정이면 비운다
    ensureListCacheOwner(userId);
    const cached = getListCache(userId, getAuthEpoch());
    const cachedKept = cached ? dropExpiredThreads(cached.threads) : [];
    // 만료된 방은 메모리에서도 정리
    if (cached && cachedKept.length !== cached.threads.length) updateListCacheItems(userId!, cachedKept, cached.nextCursor);
    setThreads(cachedKept);
    setNextCursor(cached ? cached.nextCursor : null);
    setMoreBusy(false);
    setMoreError(false);
    setStatus(userId ? (cached ? "ready" : "loading") : "auth");
  }, [userId]);

  // 화면을 떠난 뒤 도착하는 응답은 상태에 반영하지 않는다
  useEffect(
    () => () => {
      genRef.current += 1;
      inFlight.current = false;
    },
    []
  );

  /** 인증 실패 — 기존 목록과 커서를 모두 정리한다 */
  const clearAuth = useCallback(() => {
    genRef.current += 1; // 진행 중인 갱신·더 보기·숨김 응답이 목록·UI 를 다시 건드리지 못하게 한다
    inFlight.current = false;
    // 진행 중이던 숨김 요청의 늦은 응답은 세대 불일치로 버려지므로, 모달·busy·재시도 상태를 여기서 함께 정리한다
    hiddenAt.current = new Map();
    hideAttempt.current = null;
    setPendingHide(null);
    setHideBusy(false);
    setHideNotice(null);
    clearListCache(); // 401 — 이전 카드가 다시 보이지 않게 캐시도 제거
    setThreads([]);
    setNextCursor(null);
    setMoreBusy(false);
    setMoreError(false);
    setStatus("auth");
  }, []);

  const dirtyRef = useRef(false);
  const runRefresh = useCallback(async (staleRetries = 0): Promise<void> => {
    if (!userId) return;
    if (inFlight.current) {
      dirtyRef.current = true; // 진행 중 새 갱신 요청은 유실하지 않고 끝난 뒤 한 번 더 조회
      return;
    }
    inFlight.current = true;
    const gen = genRef.current;
    const startedAt = hideCounter.current;
    const cacheGen = getListGen();
    const epoch = getAuthEpoch(); // 조회 시작 당시 인증 세대
    const res = await joinListFetch(userId, () => listThreads(), epoch);
    if (gen !== genRef.current) return; // 오래된 응답(계정 변경)은 버린다 — inFlight 는 새 세대가 관리
    inFlight.current = false;
    if (epoch !== getAuthEpoch()) {
      // 같은 계정 재로그인 등 인증 세대가 바뀜 — 이 응답은 화면·캐시에 반영하지 않고 새 세대로 다시 조회
      dirtyRef.current = false;
      void runRefresh();
      return;
    }
    const rerun = dirtyRef.current;
    dirtyRef.current = false;
    // 조회 중 무효화(새 수신·전송·숨김·404·정리)된 응답은 화면에도 적용하지 않고 최신 조회를 예약한다(연속 3회까지)
    if (cacheGen !== getListGen() && res.ok) {
      if (staleRetries < 3) void runRefresh(staleRetries + 1);
      return;
    }
    if (!res.ok) {
      if (res.status === 401) {
        clearAuth();
      } else {
        setSync(prev => inquirySyncFailure(prev, res.status));
        setStatus("error");
        if (rerun) void runRefresh();
      }
      return;
    }
    // 이 조회가 시작된 뒤 숨김이 성공한 방은 낡은 응답으로 되살리지 않는다
    const merged = mergeThreadPages(
      stateRef.current.threads,
      dropHiddenSince(res.threads, hiddenAt.current, startedAt),
      res.nextCursor,
      stateRef.current.nextCursor
    );
    // 서버 정렬(진행 중 → 종료)을 유지하고 만료된 방은 뺀다
    // 카드 보강이 빠진 최신 전체 응답은 이전 상대 카드로 채우지 않는다(표시·검색에서 제외)
    const nextThreads = sortThreadsForList(dropExpiredThreads(merged.threads));
    setThreads(nextThreads);
    setNextCursor(merged.nextCursor);
    setSync("ok");
    setStatus("ready");
    // 조회 중 무효화(전송·숨기기 등)된 세대의 응답은 캐시에 쓰지 않는다
    setListCache(userId, cacheGen, nextThreads, merged.nextCursor, Date.now(), getAuthEpoch());
    if (rerun) void runRefresh();
  }, [userId, clearAuth]);

  /** 폴링·새 메시지 감지·숨기기 후 — TTL 과 무관하게 항상 조회 */
  const refresh = runRefresh;

  // 화면 진입: 캐시가 15초 안이면 요청 생략, 아니면(없음·만료) 표시를 유지한 채 백그라운드 조회
  useEffect(() => {
    const c = userId ? getListCache(userId, getAuthEpoch()) : null;
    // 만료된 방이 남아 있으면 TTL 과 무관하게 재조회
    const hasExpired = !!c && dropExpiredThreads(c.threads).length !== c.threads.length;
    if (userId && isListCacheFresh(userId, Date.now(), undefined, getAuthEpoch()) && !hasExpired) return;
    void runRefresh();
  }, [userId, runRefresh]);

  // 현재 계정의 인증 종료·방 접근 종료(404)를 열린 목록에도 즉시 반영 — 늦은 응답은 세대 확인으로 무시된다
  useEffect(
    () =>
      subscribeListCache((e) => {
        if (e.type === "ended") {
          clearAuth();
        } else {
          hiddenAt.current.set(e.threadId, ++hideCounter.current);
          setThreads((prev) => prev.filter((t) => t.threadId !== e.threadId));
          if (userId) settleGoneThread(userId, e.threadId);
        }
      }),
    [clearAuth, userId]
  );

  // 새 메시지 감지 시 열린 목록 즉시 갱신
  useEffect(() => {
    setListRefreshHandler(() => void runRefresh());
    return () => setListRefreshHandler(null);
  }, [runRefresh]);

  const realtimeReady = useInquiryRealtimeReady(userId);
  useVisiblePolling(refresh, inquiryPollInterval(realtimeReady, LIST_POLL_MS, sync), Boolean(userId));

  const loadMore = async () => {
    const cursor = nextCursor;
    if (!cursor || moreBusy) return;
    const gen = genRef.current;
    const startedAt = hideCounter.current;
    const moreGen = getListGen();
    const moreEpoch = getAuthEpoch();
    setMoreBusy(true);
    setMoreError(false);
    const res = await listThreads(cursor);
    if (gen !== genRef.current) return; // 계정 변경·화면 이탈 — 초기화 쪽이 상태를 관리한다
    setMoreBusy(false);
    if (moreEpoch !== getAuthEpoch()) {
      void runRefresh(); // 인증 세대가 바뀐 뒤의 더 보기 응답은 버리고 첫 페이지부터 다시
      return;
    }
    if (!res.ok) {
      if (res.status === 401) clearAuth();
      else setMoreError(true);
      return;
    }
    // 그사이 목록 갱신으로 커서가 바뀌었다면 이 응답은 일관되지 않으므로 버린다
    if (!moreResponseIsCurrent(cursor, stateRef.current.nextCursor)) return;
    // 무효화된 세대의 더 보기 응답은 화면·캐시에 적용하지 않고 최신 첫 페이지 조회를 예약한다
    if (moreGen !== getListGen()) {
      void runRefresh();
      return;
    }
    const seen = new Set(stateRef.current.threads.map((t) => t.threadId));
    const grown = sortThreadsForList(
      dropExpiredThreads([
        ...stateRef.current.threads,
        ...dropHiddenSince(res.threads, hiddenAt.current, startedAt).filter((t) => !seen.has(t.threadId)),
      ])
    );
    setThreads(grown);
    setNextCursor(res.nextCursor);
    if (userId) updateListCacheItems(userId, grown, res.nextCursor, moreEpoch);
  };

  // 검색 중에는 기존 더 보기 커서로 아직 읽지 않은 페이지까지 한 페이지씩 이어서 찾는다.
  // 진행 중·오류·페이지 상한에서 멈추고, 검색어를 지우면(searching=false) 더 이상 요청하지 않는다.
  const loadMoreRef = useRef(loadMore);
  loadMoreRef.current = loadMore;
  useEffect(() => {
    if (!searching || !nextCursor || moreBusy || moreError || status !== "ready") return;
    if (searchPages.current >= SEARCH_MAX_PAGES) { setSearchHalt(true); return; } // 상한 — 결과 없음으로 확정하지 않고 이어서 찾기 제공
    if (lastSearchCursor.current === nextCursor) { setSearchHalt(true); return; } // 같은 커서 반복 — 중단
    lastSearchCursor.current = nextCursor;
    searchPages.current += 1;
    void loadMoreRef.current();
  }, [searching, applied, nextCursor, moreBusy, moreError, status, searchHalt]);

  /** 검색 중단(상한·반복 커서·오류) 뒤 사용자가 직접 이어서 찾기/재시도 */
  const continueSearch = () => {
    searchPages.current = 0;
    lastSearchCursor.current = null;
    setSearchHalt(false);
    if (moreError) void loadMoreRef.current();
  };

  /**
   * 숨기기 확인 — 모달을 연 시점의 스냅샷(마지막 메시지 ID, 빈 방이면 null)을 경계로 보낸다.
   * 실패 후 같은 스냅샷으로 다시 누르면 같은 요청 ID 를 재사용한다.
   */
  const confirmHide = async () => {
    const target = pendingHide;
    if (!target || hideBusy || !userId) return;
    const gen = genRef.current;
    const attempt = hideAttemptFor(hideAttempt.current, target.threadId, hideSnapshotOf(target));
    hideAttempt.current = attempt;
    setHideBusy(true);
    setHideNotice(null);
    const hideEpoch = getAuthEpoch();
    const res = await hideInquiryThread(attempt.threadId, attempt.lastMessageId, attempt.id);
    if (gen !== genRef.current) return; // 계정 변경·화면 이탈
    setHideBusy(false);
    if (hideEpoch !== getAuthEpoch()) {
      // 인증 세대가 바뀐 뒤의 응답은 화면·캐시에 반영하지 않는다 — 서버 상태로 다시 맞춘다
      setPendingHide(null);
      void refresh();
      return;
    }
    if (!res.ok) {
      if (res.status === 401) {
        clearAuth();
      } else if (res.status === 404) {
        // 이미 없어졌거나 만료된 방 — 오래된 카드·배지·대기 알림을 정리하고 새로 조회한다(조회가 실패하면 기존 상태 유지)
        setPendingHide(null);
        hideAttempt.current = null;
        hideCounter.current += 1;
        hiddenAt.current.set(attempt.threadId, hideCounter.current);
        setThreads((prev) => prev.filter((t) => t.threadId !== attempt.threadId));
        removeFromListCache(userId, attempt.threadId);
        settleGoneThread(userId, attempt.threadId);
        setHideNotice("이미 사라졌거나 찾을 수 없는 대화예요.");
        void refresh();
        requestUnreadRefresh();
      } else {
        // 원래 상태 유지 — 모달을 닫고 안내만 띄운다(다시 누르면 같은 요청 ID 로 재시도)
        setPendingHide(null);
        setHideNotice("대화를 숨기지 못했어요. 잠시 후 다시 시도해 주세요.");
      }
      return;
    }
    setPendingHide(null);
    hideAttempt.current = null; // 처리 끝 — 다음 숨기기는 새 요청
    if (removeAfterHide(res)) {
      hideCounter.current += 1;
      hiddenAt.current.set(attempt.threadId, hideCounter.current);
      setThreads((prev) => prev.filter((t) => t.threadId !== attempt.threadId));
      removeFromListCache(userId, attempt.threadId);
      // 오래된 배지·대기 중인 이 방의 채팅 알림을 정리하고, 성공 전에 시작한 전역 집계 응답은 무효화한다
      settleGoneThread(userId, attempt.threadId);
    } else {
      // 숨기는 사이 새 메시지가 도착했다 — 경계 뒤 미읽음은 지우지 않는다. 진행 중이던 집계 응답만 무효화하고
      // 서버의 최신 집계로 다시 맞춘다(새 수신 알림은 그 조회의 정상 비교에서 생긴다).
      invalidateUnreadFetches();
      setHideNotice("새 메시지가 있어 숨기지 않았어요.");
      void refresh();
    }
    requestUnreadRefresh();
  };

  return (
    <div className="pb-4" data-testid="chat-list">
      {/* 헤더와 검색을 하나의 sticky 블록으로 — 서로 겹치지 않고 safe-area 는 헤더가 포함한다 */}
      <div className="sticky top-0 z-20" data-testid="chat-sticky">
      <PageHeader title="채팅" />
      <div className="-mx-4 bg-[#F9FAFB] px-4 pb-2" data-testid="chat-search">
        <label className="relative block">
          <span className="sr-only">채팅 검색</span>
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7" /><path d="M15 15l6 6" /></svg>
          <input
            type="search"
            value={query}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="search"
            aria-label="채팅 검색"
            placeholder="상호 · 고객명 · 주소 검색"
            onChange={(e) => {
              setQuery(e.target.value);
              // 한글 조합 중에는 적용을 미룬다 — 조합이 끝나면 compositionEnd 에서 반영
              if (!composing.current) scheduleApply(e.target.value);
            }}
            onCompositionStart={() => { composing.current = true; clearApplyTimer(); }}
            onCompositionEnd={(e) => { composing.current = false; scheduleApply(e.currentTarget.value); }}
            className="h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-[15px] outline-none focus:border-[#3182F6]"
          />
        </label>
      </div>
      </div>
      {routePending ? <RoutePendingNotice/> : null}
      {status === "error" && sync === "failed" ? (
        <p role="status" className="mb-2 px-1 text-xs font-semibold text-amber-700">
          채팅을 새로 불러오지 못했어요. 연결 상태를 확인해 주세요.
        </p>
      ) : null}
      {hideNotice ? (
        <p role="status" className="mb-2 px-1 text-xs font-semibold text-amber-700">
          {hideNotice}
        </p>
      ) : null}
      {status === "auth" ? (
        <Card className="!p-3">
          <p className="text-sm text-gray-500">로그인이 필요해요.</p>
        </Card>
      ) : (status === "loading" || (status === "error" && sync !== "failed")) && threads.length === 0 ? (
        <AppLoading label="채팅 목록을 불러오는 중입니다."/>
      ) : shown.length === 0 && status === "ready" ? (
        searching ? (
          <Card className="!p-3">
            <p role="status" className="py-6 text-center text-sm text-gray-500" data-testid="chat-search-empty">
              {!nextCursor ? "검색 결과가 없어요." : moreError || searchHalt ? "아직 다 찾지 못했어요." : "더 찾는 중이에요..."}
            </p>
          </Card>
        ) : (
          <ChatEmptyState />
        )
      ) : (
        <ul className="space-y-1">
          {shown.map((t) => {
            const last = t.lastMessage;
            const lines = threadMatchLines(t);
            const unread = unreadByThread[t.threadId] ?? 0;
            return (
              <li key={t.threadId}>
                {closedStart === t.threadId ? (
                  <p className="mb-1 mt-3 px-1 text-[11px] font-bold text-gray-400">거래가 종료된 대화</p>
                ) : null}
                <SwipeRevealRow
                  revealActionsOnDrag
                  onTap={() => { if (!routePending) startRoute(() => router.push(`/chat/${t.threadId}`)); }}
                  leftActionLabel="숨기기"
                  rightActionLabel="숨기기"
                  leftActionClassName="bg-gray-500"
                  rightActionClassName="bg-gray-500"
                  onSwipeLeft={() => setPendingHide(t)}
                  onSwipeRight={() => setPendingHide(t)}
                >
                  <div
                    role="link"
                    tabIndex={0}
                    aria-label={`${t.counterpartName} 대화 열기`}
                    className="block cursor-pointer"
                    onKeyDown={(e) => {
                      // 안쪽 버튼의 키 입력은 이동으로 처리하지 않는다
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        router.push(`/chat/${t.threadId}`);
                      } else if (e.key === "Delete") {
                        e.preventDefault();
                        setPendingHide(t);
                      }
                    }}
                  >
                  <Card className={`!px-3 !py-1.5 text-left ${t.closed ? "opacity-70" : ""}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="flex min-w-0 items-center text-[15px] font-bold leading-5 text-gray-900">
                        <span className="truncate">{t.counterpartName}</span>
                        {t.closed ? (
                          <span className="ml-1.5 shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold leading-4 text-gray-500">
                            거래 종료
                          </span>
                        ) : null}
                      </p>
                      <span className="shrink-0 text-[11px] text-gray-400">{formatChatTime(t.lastMessageAt)}</span>
                    </div>
                    {lines.map((l) => (
                      <div key={l.owner} data-testid={`chat-line-${l.owner}`} className="mt-0.5 flex min-w-0 items-center gap-2 text-[13px] font-bold leading-[18px] tabular-nums">
                        <span className={`w-16 shrink-0 rounded-md py-0.5 text-center text-[11.5px] font-bold leading-4 ${l.owner === "mine" ? "bg-[#425873] text-white" : "bg-[#EEF2F6] text-[#47586B]"}`}>{l.label}</span>
                        {l.state === "ok" ? (
                          <span className="min-w-0 truncate text-gray-800">
                            <b className="mr-1.5 text-xs font-bold" style={{ color: dealBlockColor(l.dealType) }}>{l.dealType}</b>
                            {l.amount}
                          </span>
                        ) : (
                          <span className="min-w-0 truncate text-xs font-semibold text-gray-400">
                            {l.state === "gone" ? "공개되지 않거나 확인할 수 없어요" : "확인 중이에요"}
                          </span>
                        )}
                      </div>
                    ))}
                    <div className="mt-0.5 flex items-center gap-2 leading-[18px]">
                      <p className={`flex min-w-0 flex-1 items-baseline justify-end text-right text-[13px] ${unread > 0 ? "font-semibold text-gray-900" : "text-gray-500"}`}>
                        {last ? (
                          <>
                            <span className="max-w-[45%] shrink-0 truncate text-left">{last.mine ? "나" : t.counterpartName}</span>
                            <span className="shrink-0 whitespace-pre">{" : "}</span>
                            <span className="min-w-0 truncate text-left">{last.body}</span>
                          </>
                        ) : (
                          <span className="min-w-0 truncate">대화를 시작해 보세요.</span>
                        )}
                      </p>
                      {unread > 0 ? (
                        <span
                          className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-extrabold leading-none text-white"
                          aria-label={`읽지 않은 메시지 ${unreadBadgeText(unread)}건`}
                        >
                          {unreadBadgeText(unread)}
                        </span>
                      ) : null}
                    </div>
                  </Card>
                  </div>
                </SwipeRevealRow>
              </li>
            );
          })}
        </ul>
      )}
      <Modal
        open={pendingHide !== null}
        title="이 대화를 내 목록에서 숨길까요?"
        description="상대방의 목록과 대화 기록은 그대로 남아요. 새 메시지가 오거나 새로 문의하면 다시 표시돼요."
        onClose={() => {
          if (!hideBusy) setPendingHide(null);
        }}
        position="center"
        dense
      >
        <div className="flex gap-2">
          <Button fullWidth variant="secondary" disabled={hideBusy} onClick={() => setPendingHide(null)}>
            취소
          </Button>
          <Button fullWidth disabled={hideBusy} onClick={() => void confirmHide()}>
            {hideBusy ? "숨기는 중..." : "숨기기"}
          </Button>
        </div>
      </Modal>
      {nextCursor && searching && (moreError || searchHalt) ? (
        // 검색이 멈춘 경우(실패·상한·반복 커서) — 결과가 일부 있어도 없어도 이어서 찾기/재시도 버튼 하나만 둔다
        <div className="mt-2 text-center">
          <button type="button" onClick={continueSearch} className="rounded-full bg-gray-100 px-4 py-2 text-xs font-semibold text-[#3182F6]" data-testid="chat-search-continue">
            {moreError ? "다시 시도" : "이어서 찾기"}
          </button>
          <p role="status" className="mt-1 text-xs font-semibold text-amber-700">
            아직 다 찾지 못했어요.
          </p>
        </div>
      ) : nextCursor ? (
        <div className="mt-2 text-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={moreBusy}
            className="rounded-full bg-gray-100 px-4 py-2 text-xs font-semibold text-gray-600 disabled:opacity-60"
          >
            {moreBusy ? "불러오는 중..." : "더 보기"}
          </button>
          {moreError ? (
            <p role="status" className="mt-1 text-xs font-semibold text-amber-700">
              더 불러오지 못했어요. 다시 시도해 주세요.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
