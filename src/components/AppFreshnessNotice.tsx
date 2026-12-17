"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { peekPendingNotification } from "@/lib/notificationNavigation";
import { isAnyModalOpen, regNav } from "@/lib/registrationHistory";
import {
  CHECK_INTERVAL_MS,
  canCheckNow,
  compareVersions,
  fetchServerBuildId,
  getDeferReason,
  readRefreshRecord,
  shouldOfferRefresh,
  writeRefreshRecord,
  type DeferContext,
} from "@/lib/appFreshness";

/** 문서가 서버에서 렌더될 때 고정된 버전을 받아, 새 배포가 생기면 작은 안내만 띄운다. */

function safeSession(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function isEditableFocused(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/** 변경 입력이 있었던 요소 중 아직 화면에 남은 것이 있는지. 사라진 요소는 정리한다. */
function hasLiveDirty(set: Set<Element>): boolean {
  for (const el of Array.from(set)) {
    if (!el.isConnected) set.delete(el);
  }
  return set.size > 0;
}

function readDeferContext(pathname: string, dirtyForm: boolean): DeferContext {
  const state = (window.history.state ?? {}) as { regStepper?: unknown; __modalBack?: unknown };
  return {
    pathname,
    search: window.location.search,
    editingMarker: Boolean(document.querySelector('[data-app-editing="true"]')),
    inputFocused: isEditableFocused(),
    dirtyForm,
    regStepper: Boolean(state.regStepper),
    modalBack: Boolean(state.__modalBack),
    regLeaving: regNav.leaving,
    modalOpen: isAnyModalOpen(),
    pendingNotification: peekPendingNotification() != null,
  };
}

export function AppFreshnessNotice({ buildId }: { buildId: string }) {
  const pathname = usePathname() ?? "/";
  const [target, setTarget] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  const lastCheckRef = useRef<number | null>(null);
  const inflightRef = useRef<Promise<void> | null>(null);
  const dirtyRef = useRef<Set<Element>>(new Set());
  const reloadingRef = useRef(false);
  const targetRef = useRef<string | null>(null);
  const pathRef = useRef(pathname);

  const evaluateVisibility = useCallback(() => {
    const t = targetRef.current;
    if (!t || reloadingRef.current) {
      setVisible(false);
      return;
    }
    const record = readRefreshRecord(safeSession());
    if (!shouldOfferRefresh(buildId, t, record, Date.now())) {
      setVisible(false);
      return;
    }
    setVisible(getDeferReason(readDeferContext(pathRef.current, hasLiveDirty(dirtyRef.current))) == null);
  }, [buildId]);

  const check = useCallback(
    (force = false) => {
      if (!buildId) return;
      if (document.visibilityState === "hidden") return;
      if (inflightRef.current) return;
      const now = Date.now();
      if (!force && !canCheckNow(lastCheckRef.current, now)) return;
      lastCheckRef.current = now;
      const p = fetchServerBuildId((input, init) => fetch(input, init))
        .then((serverId) => {
          const verdict = compareVersions(buildId, serverId);
          if (verdict === "different") {
            targetRef.current = serverId;
            setTarget(serverId);
          } else if (verdict === "same") {
            // 서버가 현재 버전으로 돌아오면 이전 대상을 지운다.
            targetRef.current = null;
            setTarget(null);
          }
          // 조회 실패(알 수 없음)는 직전 상태를 유지한다.
          evaluateVisibility();
        })
        .finally(() => {
          inflightRef.current = null;
        });
      inflightRef.current = p;
    },
    [buildId, evaluateVisibility]
  );

  // 경로가 바뀌면 입력 변경 기록을 초기화하고 보류 조건을 다시 본다.
  useEffect(() => {
    pathRef.current = pathname;
    dirtyRef.current.clear();
    evaluateVisibility();
  }, [pathname, evaluateVisibility]);

  useEffect(() => {
    if (!buildId) return;
    check();

    const onVisibility = () => {
      if (document.visibilityState === "visible") check();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) check();
    };
    const onInput = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t && e.isTrusted && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) {
        dirtyRef.current.add(t);
        setVisible(false);
      }
    };
    const onStateChange = () => evaluateVisibility();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("input", onInput, true);
    document.addEventListener("focusout", onStateChange, true);
    window.addEventListener("popstate", onStateChange);

    // 전경에서만 주기 확인. 새 버전을 찾은 뒤에는 보류 해제 여부를 가볍게 다시 본다.
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") check();
    }, CHECK_INTERVAL_MS);
    const recheck = window.setInterval(() => {
      if (targetRef.current && document.visibilityState === "visible") evaluateVisibility();
    }, 2000);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("focusout", onStateChange, true);
      window.removeEventListener("popstate", onStateChange);
      window.clearInterval(interval);
      window.clearInterval(recheck);
    };
  }, [buildId, check, evaluateVisibility]);

  const onRefresh = useCallback(() => {
    const t = targetRef.current;
    if (!t || reloadingRef.current) return;
    // 누르는 순간 안전 조건을 다시 읽는다.
    if (getDeferReason(readDeferContext(pathRef.current, hasLiveDirty(dirtyRef.current)))) {
      setVisible(false);
      return;
    }
    reloadingRef.current = true;
    setVisible(false);
    writeRefreshRecord(safeSession(), { from: buildId, to: t, at: Date.now() });
    window.location.reload();
  }, [buildId]);

  if (!visible || !target) return null;

  return (
    <div
      data-app-freshness-notice
      role="status"
      className="pointer-events-none fixed inset-x-0 z-30 flex justify-center px-3"
      style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 84px)" }}
    >
      <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-gray-200 bg-white py-1 pl-4 pr-1 shadow-md">
        <span className="min-w-0 truncate text-[13px] font-medium text-gray-800">새 버전이 있어요</span>
        <button
          type="button"
          onClick={onRefresh}
          className="min-h-[44px] shrink-0 rounded-full bg-blue-600 px-4 text-[13px] font-semibold text-white"
        >
          새로고침
        </button>
      </div>
    </div>
  );
}
