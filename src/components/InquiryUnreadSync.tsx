"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { subscribeMatchPoolEvents } from "@/lib/matchPoolFreshness";
import { getAuthEpoch, subscribeAuthChange } from "@/lib/auth";
import { usePathname } from "next/navigation";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useInquiryRealtimeConnection, useInquiryRealtimeReady, useInquirySignals } from "@/hooks/useInquiryRealtime";
import { inquiryPollInterval } from "@/lib/inquiryRealtime";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { loadUnread, clearPreparedInquiry, prepareIncomingThread } from "@/lib/inquiryClient";
import { setCounterpartNames } from "@/lib/counterpartNames";
import { isDataSaverOn, prefetchChatInbox, resetChatPrefetch } from "@/lib/inquiryPrefetch";
import { clearMatchSummaries } from "@/lib/inquiryThreadCache";
import {
  endListSession,
  ensureListCacheOwner,
  hasUnreadIncrease,
  invalidateListCache,
  requestListRefresh,
} from "@/lib/inquiryListCache";
import {
  UNREAD_POLL_MS,
  applyUnreadSnapshotAtEpoch,
  clearUnread,
  diffUnreadByThread,
  ensureUnreadOwner,
  getUnreadEpoch,
  getUnreadEvents,
  getUnreadSnapshot,
  setUnreadRefreshHandler,
  subscribeUnread,
  type UnreadEvent,
  type UnreadSnapshot,
} from "@/lib/inquiryUnread";

/** 채팅 탭 총 미읽음 메시지 수 — 모르면(첫 응답 전·실패만) 0 으로 표시하되 마지막 성공값은 유지 */
export function useUnreadTotal(): number {
  const uid = useAuthUserId();
  const get = useCallback(() => getUnreadSnapshot(uid), [uid]);
  const snap = useSyncExternalStore(subscribeUnread, get, get);
  return snap?.total ?? 0;
}

/** 방별 미읽음 — 전체 집계 기준(목록 더 보기와 무관) */
export function useUnreadByThread(): UnreadSnapshot["byThread"] {
  const uid = useAuthUserId();
  const get = useCallback(() => getUnreadSnapshot(uid), [uid]);
  const snap = useSyncExternalStore(subscribeUnread, get, get);
  return snap?.byThread ?? EMPTY;
}
/** 카드별 매칭 미읽음 연결도 동일한 계정별 스냅샷을 구독한다. */
export function useUnreadMatchSnapshot(): UnreadSnapshot | null {
  const uid = useAuthUserId();
  const get = useCallback(() => getUnreadSnapshot(uid), [uid]);
  return useSyncExternalStore(subscribeUnread, get, get);
}
/** 아직 카드로 소비되지 않은 방별 증가 사건(앱 내부 알림 큐용) */
export function useUnreadEvents(): readonly UnreadEvent[] {
  const uid = useAuthUserId();
  const get = useCallback(() => getUnreadEvents(uid), [uid]);
  return useSyncExternalStore(subscribeUnread, get, get);
}

const EMPTY: UnreadSnapshot["byThread"] = Object.freeze({});

function threadIdFromPath(pathname: string): string | null {
  const m = /^\/chat\/([^/]+)$/.exec(pathname);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * 앱 전역 채팅 미읽음 동기화 — 계정별 단일 상태를 화면이 보이는 동안 5초 주기·재포커스로 갱신한다.
 * - 계정 전환·로그아웃·401 은 상태를 비우고 이전 응답은 무효. 일시 실패는 마지막 성공 상태를 유지한다.
 * - 첫 스냅샷은 배지만, 다른 방의 미읽음이 늘면 방별 사건만 기록한다(카드는 AlertBanner 큐가 표시).
 * - 갱신 중 요청이 오면 끝난 뒤 한 번 더 갱신한다.
 */
export function InquiryUnreadSync() {
  const userId = useAuthUserId();
  useInquiryRealtimeConnection(userId);
  const realtimeReady = useInquiryRealtimeReady(userId);
  const pathname = usePathname();
  const openRef = useRef<string | null>(null);
  openRef.current = threadIdFromPath(pathname);
  const genRef = useRef(0);
  const inFlight = useRef(false);
  const dirty = useRef(false);

  // 계정이 바뀌면 이전 계정 상태·진행 중 응답을 버린다
  useEffect(() => {
    genRef.current += 1;
    inFlight.current = false;
    dirty.current = false;
    resetChatPrefetch();
    ensureUnreadOwner(userId);
    ensureListCacheOwner(userId); // 앱 전역: 채팅 화면 밖에서도 계정 변경·로그아웃 시 이전 목록 제거
    return () => {
      genRef.current += 1;
      inFlight.current = false;
    };
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!userId) return;
    if (inFlight.current) {
      dirty.current = true;
      return;
    }
    inFlight.current = true;
    const gen = genRef.current;
    const epoch = getUnreadEpoch();
    const authEpoch = getAuthEpoch();
    const res = await loadUnread();
    if (gen !== genRef.current) return; // 계정 변경·정리 — 새 세대가 관리한다
    inFlight.current = false;
    if (epoch !== getUnreadEpoch() || authEpoch !== getAuthEpoch()) {
      // 조회 도중 숨기기 등 로컬 확정이 있었다 — 이 응답은 방 건수·알림 사건을 되살릴 수 있으므로 버리고 바로 다시 조회한다
      dirty.current = false;
      void refresh();
      return;
    }
    if (!res.ok) {
      if (res.status === 401) {
        clearUnread(userId); // 채팅 집계·사건과 함께 채팅 업체명만 비운다(협업 업체명은 유지)
        endListSession();
      }
      // 그 외 실패: 마지막 성공 상태를 유지한다(가짜 0 금지)
    } else {
      const before = getUnreadSnapshot(userId);
      const applied =
        applyUnreadSnapshotAtEpoch(userId, res.unread, epoch, { openThreadId: openRef.current }) === "applied";
      if (applied) {
        // 표시 전용 상대 업체명 — 적용된 성공 응답의 미읽음 방에 대해서만 통째로 교체(채팅 캐시·로컬 이력·푸시에는 넣지 않는다)
        const live = new Map<string, string>();
        for (const [threadId, name] of res.counterpartNames) {
          if (res.unread.byThread[threadId] !== undefined) live.set(threadId, name);
        }
        setCounterpartNames(userId, "chat", live);
      }
      // 새 수신(방별 미읽음 증가) — 목록 캐시를 무효화하고 열려 있는 채팅 목록은 바로 다시 조회
      // 개수 증가뿐 아니라 같은 개수에서 마지막 수신 메시지 위치가 전진한 경우(다른 기기 읽음 1건 + 새 수신 1건)도 새 수신이다
      const effective = res.unread.keysByThread ? getUnreadSnapshot(userId) ?? res.unread : res.unread;
      const advanced = applied && before ? new Set(diffUnreadByThread(before, effective, null).map((g) => g.threadId)) : null;
      if (applied && before && (hasUnreadIncrease(before.byThread, effective.byThread) || (advanced && advanced.size > 0))) {
        invalidateListCache();
        requestListRefresh();
        for (const id of Object.keys(effective.byThread)) {
          if (!advanced?.has(id) || id === openRef.current) continue;
          void prepareIncomingThread(id, userId, authEpoch, () =>
            gen === genRef.current && authEpoch === getAuthEpoch() &&
            document.visibilityState === "visible" && id !== openRef.current &&
            (getUnreadSnapshot(userId)?.byThread[id] ?? 0) > 0
          );
        }
      }
    }
    if (dirty.current) {
      dirty.current = false;
      void refresh();
    }
  }, [userId]);

  useEffect(() => {
    setUnreadRefreshHandler(() => void refresh());
    void refresh();
    return () => setUnreadRefreshHandler(null);
  }, [refresh]);

  // 인증 세대 변경(로그인/로그아웃): 예약된 통합 갱신은 정리되었으므로 열린 목록이 새 세대로 한 번 다시 조회하게 요청
  useEffect(() => subscribeAuthChange(() => { clearPreparedInquiry(); resetChatPrefetch(); requestListRefresh(); }), []);

  // 계약완료·삭제·공유 변경 등(내부 변경 신호) — 방의 종료 상태가 바뀔 수 있으므로 목록 캐시 무효화, 열린 목록은 갱신
  useEffect(
    () =>
      subscribeMatchPoolEvents(() => {
        clearMatchSummaries(); // 철회·종료된 매칭의 낡은 요약이 재입장 때 보이지 않게 한다
        invalidateListCache();
        requestListRefresh();
      }),
    []
  );

  // 로그인된 홈(/) 표시 뒤 유휴 시간에 목록 첫 페이지와 최근 방 최대 3개를 GET 으로만 미리 준비한다.
  // 홈을 벗어나거나 화면이 숨겨지거나 데이터 절약·인증 변경이 있으면 응답을 버리고, 같은 사용자·세대는 한 번만 시도한다.
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const onHome = pathname === "/";
  useEffect(() => {
    if (!userId || !onHome) return;
    const epoch = getAuthEpoch();
    const active = () =>
      pathRef.current === "/" && document.visibilityState === "visible" && !isDataSaverOn();
    let cancelled = false;
    let handle: number | null = null;
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
      .requestIdleCallback;
    const run = () => {
      handle = null;
      if (cancelled) return;
      if (!active()) {
        document.addEventListener("visibilitychange", onVisible); // 숨김이면 다시 보일 때 시도
        return;
      }
      document.removeEventListener("visibilitychange", onVisible);
      void prefetchChatInbox({ userId, epoch, getEpoch: getAuthEpoch, active: () => !cancelled && active() });
    };
    const onVisible = () => {
      if (cancelled || handle !== null || document.visibilityState !== "visible") return;
      handle = idle ? idle(run, { timeout: 4000 }) : window.setTimeout(run, 1500);
    };
    handle = idle ? idle(run, { timeout: 4000 }) : window.setTimeout(run, 1500);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (handle !== null) {
        const cancelIdle = (window as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback;
        if (idle && cancelIdle) cancelIdle(handle);
        else window.clearTimeout(handle);
      }
    };
  }, [userId, onHome]);

  useInquirySignals(userId, (batch) => {
    if (batch.all || batch.signals.some(s => s.kind !== "read")) {
      invalidateListCache();
      requestListRefresh();
    }
    void refresh();
  });
  useVisiblePolling(refresh, inquiryPollInterval(realtimeReady, UNREAD_POLL_MS), Boolean(userId));
  useEffect(() => {
    const online = () => {
      if (document.visibilityState !== "visible") return;
      requestListRefresh();
      void refresh();
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [refresh]);

  return null;
}
