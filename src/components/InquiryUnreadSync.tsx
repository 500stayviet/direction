"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { loadUnread } from "@/lib/inquiryClient";
import {
  UNREAD_POLL_MS,
  applyUnreadSnapshot,
  clearUnread,
  dismissUnreadAlert,
  ensureUnreadOwner,
  getUnreadAlert,
  getUnreadSnapshot,
  setUnreadRefreshHandler,
  subscribeUnread,
  type UnreadAlert,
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
const EMPTY: UnreadSnapshot["byThread"] = Object.freeze({});

const ALERT_SHOW_MS = 6_000;

function threadIdFromPath(pathname: string): string | null {
  const m = /^\/chat\/([^/]+)$/.exec(pathname);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * 앱 전역 채팅 미읽음 동기화 — 계정별 단일 상태를 화면이 보이는 동안 5초 주기·재포커스로 갱신한다.
 * - 계정 전환·로그아웃·401 은 상태를 비우고 이전 응답은 무효. 일시 실패는 마지막 성공 상태를 유지한다.
 * - 첫 스냅샷은 배지만, 다른 방의 미읽음이 늘었을 때만 앱 내부 알림(OS 푸시 아님).
 * - 갱신 중 요청이 오면 끝난 뒤 한 번 더 갱신한다.
 */
export function InquiryUnreadSync() {
  const userId = useAuthUserId();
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
    ensureUnreadOwner(userId);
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
    const res = await loadUnread();
    if (gen !== genRef.current) return; // 계정 변경·정리 — 새 세대가 관리한다
    inFlight.current = false;
    if (!res.ok) {
      if (res.status === 401) clearUnread(userId);
      // 그 외 실패: 마지막 성공 상태를 유지한다(가짜 0 금지)
    } else {
      applyUnreadSnapshot(userId, res.unread, { openThreadId: openRef.current });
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

  useVisiblePolling(refresh, UNREAD_POLL_MS, Boolean(userId));

  return <UnreadToast userId={userId} />;
}

function UnreadToast({ userId }: { userId: string | null }) {
  const get = useCallback(() => getUnreadAlert(userId), [userId]);
  const alert = useSyncExternalStore(subscribeUnread, get, get);
  if (!alert) return null;
  return <ToastBody key={alert.id} alert={alert} />;
}

function ToastBody({ alert }: { alert: UnreadAlert }) {
  useEffect(() => {
    const t = window.setTimeout(() => dismissUnreadAlert(alert.id), ALERT_SHOW_MS);
    return () => window.clearTimeout(t);
  }, [alert.id]);
  const href = alert.threadId ? `/chat/${encodeURIComponent(alert.threadId)}` : "/chat";
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-50 flex justify-center px-3">
      <div
        role="status"
        className="pointer-events-auto flex w-full max-w-[400px] items-center gap-2 rounded-xl bg-gray-900/95 px-3 py-2.5 text-white shadow-lg"
      >
        <p className="min-w-0 flex-1 text-xs font-semibold">새 채팅 메시지 {alert.added}건이 도착했어요.</p>
        <Link
          href={href}
          onClick={() => dismissUnreadAlert(alert.id)}
          className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-gray-900"
        >
          {alert.threadId ? "채팅방 열기" : "채팅 보기"}
        </Link>
        <button
          type="button"
          aria-label="알림 닫기"
          onClick={() => dismissUnreadAlert(alert.id)}
          className="shrink-0 px-1 text-sm text-gray-300"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
