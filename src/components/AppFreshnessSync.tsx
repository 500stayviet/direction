"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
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
  type RefreshRecord,
} from "@/lib/appFreshness";

/** 문서의 빌드가 달라지면 안전한 시점에 같은 URL을 다시 연다. */

function safeSession(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function readLastRefresh(): RefreshRecord | null {
  const remembered = readRefreshRecord(safeSession());
  const fromHistory = window.history.state?.appFreshnessRefresh as RefreshRecord | undefined;
  return remembered ?? fromHistory ?? null;
}

function rememberRefresh(record: RefreshRecord): boolean {
  if (writeRefreshRecord(safeSession(), record)) return true;
  try {
    window.history.replaceState({ ...window.history.state, appFreshnessRefresh: record }, "");
    return true;
  } catch {
    return false;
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

export function AppFreshnessSync({ buildId }: { buildId: string }) {
  const pathname = usePathname() ?? "/";

  const lastCheckRef = useRef<number | null>(null);
  const inflightRef = useRef<Promise<void> | null>(null);
  const dirtyRef = useRef<Set<Element>>(new Set());
  const reloadingRef = useRef(false);
  const targetRef = useRef<string | null>(null);
  const pathRef = useRef(pathname);

  const refreshWhenSafe = useCallback(() => {
    const target = targetRef.current;
    if (!target || reloadingRef.current || document.visibilityState !== "visible") return;
    const now = Date.now();
    if (!shouldOfferRefresh(buildId, target, readLastRefresh(), now)) return;
    if (getDeferReason(readDeferContext(pathRef.current, hasLiveDirty(dirtyRef.current)))) return;
    if (!rememberRefresh({ from: buildId, to: target, at: now })) return;
    reloadingRef.current = true;
    window.location.reload();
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
          } else if (verdict === "same") {
            // 서버가 현재 버전으로 돌아오면 이전 대상을 지운다.
            targetRef.current = null;
          }
          // 조회 실패(알 수 없음)는 직전 상태를 유지한다.
          refreshWhenSafe();
        })
        .finally(() => {
          inflightRef.current = null;
        });
      inflightRef.current = p;
    },
    [buildId, refreshWhenSafe]
  );

  // 경로가 바뀌면 입력 변경 기록을 초기화하고 보류 조건을 다시 본다.
  useEffect(() => {
    pathRef.current = pathname;
    dirtyRef.current.clear();
    refreshWhenSafe();
  }, [pathname, refreshWhenSafe]);

  useEffect(() => {
    if (!buildId) return;
    check();

    const onVisibility = () => {
      if (document.visibilityState === "visible") check(true);
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) check(true);
    };
    const onInput = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t && e.isTrusted && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) {
        dirtyRef.current.add(t);
      }
    };
    const onOnline = () => check(true);
    const onStateChange = () => refreshWhenSafe();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onVisibility);
    window.addEventListener("online", onOnline);
    document.addEventListener("input", onInput, true);
    document.addEventListener("focusout", onStateChange, true);
    window.addEventListener("popstate", onStateChange);

    // 전경에서만 주기 확인. 새 버전을 찾은 뒤에는 보류 해제 여부를 가볍게 다시 본다.
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") check();
    }, CHECK_INTERVAL_MS);
    const recheck = window.setInterval(() => {
      if (targetRef.current && document.visibilityState === "visible") refreshWhenSafe();
    }, 2000);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onVisibility);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("focusout", onStateChange, true);
      window.removeEventListener("popstate", onStateChange);
      window.clearInterval(interval);
      window.clearInterval(recheck);
    };
  }, [buildId, check, refreshWhenSafe]);

  return null;
}
