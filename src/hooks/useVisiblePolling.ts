"use client";

import { useEffect, useRef } from "react";

/**
 * 화면이 보이는 동안 제한된 주기로 `run`을 부르고, 다시 보이거나 포커스를 받으면 즉시 부른다.
 * 중복 실행은 호출 측에서 진행 중 여부로 막는다(여기서는 겹치지 않게 앞선 호출이 끝난 뒤에만 다음 주기를 예약한다).
 */
export function useVisiblePolling(run: () => Promise<void> | void, intervalMs: number, enabled: boolean) {
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: number | null = null;
    let running = false;

    const visible = () => typeof document === "undefined" || document.visibilityState === "visible";
    const clear = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
    };
    const schedule = () => {
      clear();
      if (stopped) return;
      timer = window.setTimeout(() => void tick(), intervalMs);
    };
    const tick = async () => {
      clear();
      if (stopped || running) return;
      if (!visible()) return; // 숨김 동안은 쉬고, 다시 보일 때 재개한다
      running = true;
      try {
        await runRef.current();
      } catch {
        /* 호출 측이 오류 상태를 다룬다 */
      } finally {
        running = false;
        schedule();
      }
    };
    const onWake = () => {
      if (visible()) void tick();
    };

    schedule();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      stopped = true;
      clear();
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, [intervalMs, enabled]);
}
