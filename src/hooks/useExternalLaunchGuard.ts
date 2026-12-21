"use client";

import { useCallback, useEffect } from "react";

const MARK = "agendaExternalGuard";

type GuardState = Record<string, unknown> | null;
const hasGuard = () => Boolean((window.history.state as GuardState)?.[MARK]);

/**
 * 전화·네비 앱으로 나갔다가 뒤로가기로 돌아올 때 목록으로 밀려나지 않도록,
 * 나가기 직전에 같은 주소의 기록 한 칸을 더 쌓아 둔다.
 * 뒤로가기는 그 한 칸만 지우므로 상세에 그대로 남고, 그냥 돌아온 경우에는 화면이 다시 보일 때 그 칸을 치운다.
 */
export function useExternalLaunchGuard() {
  const arm = useCallback(() => {
    if (typeof window === "undefined" || hasGuard()) return;
    window.history.pushState({ ...(window.history.state as object | null), [MARK]: true }, "", window.location.href);
  }, []);

  useEffect(() => {
    let left = false;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        left = true;
        return;
      }
      if (left && hasGuard()) window.history.back();
      left = false;
    };
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a[href^='tel:']");
      if (anchor) arm();
    };
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("click", onClick, true);
    };
  }, [arm]);

  return arm;
}
