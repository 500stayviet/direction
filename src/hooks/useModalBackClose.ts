"use client";

import { useCallback, useEffect, useRef } from "react";
import { promoteIntakeModalHistory, pushIntakeModalHistory } from "@/lib/registrationHistory";

export function useModalBackClose(opts: {
  open: boolean;
  onRequestClose: () => boolean;
}) {
  const pushedRef = useRef(false);
  const suppressPopRef = useRef(false);
  const openRef = useRef(opts.open);
  const onRequestCloseRef = useRef(opts.onRequestClose);

  useEffect(() => {
    openRef.current = opts.open;
    onRequestCloseRef.current = opts.onRequestClose;
  }, [opts.open, opts.onRequestClose]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (opts.open && !pushedRef.current) {
      pushIntakeModalHistory(window.history);
      pushedRef.current = true;
      return;
    }
    if (!opts.open && pushedRef.current) {
      if (!window.history.state?.__modalBack) {
        pushedRef.current = false;
        return;
      }
      suppressPopRef.current = true;
      window.history.back();
    }
  }, [opts.open]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      if (suppressPopRef.current) {
        suppressPopRef.current = false;
        pushedRef.current = false;
        // 사용자가 매우 빠르게 모달을 다시 열었다면 새 모달 기록을 복구한다.
        if (openRef.current) {
          pushIntakeModalHistory(window.history);
          pushedRef.current = true;
        }
        return;
      }
      if (!pushedRef.current) return;
      if (!openRef.current) {
        pushedRef.current = false;
        return;
      }
      const closed = onRequestCloseRef.current();
      if (closed) {
        pushedRef.current = false;
        return;
      }
      pushIntakeModalHistory(window.history);
      pushedRef.current = true;
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  // 성공 반영 시 모달 기록 자체를 등록 확인 화면 기록으로 바꾼다.
  // history.back()과 스테퍼 pushState가 같은 렌더에서 경합하지 않는다.
  return useCallback(() => {
    if (!pushedRef.current || suppressPopRef.current) return;
    if (promoteIntakeModalHistory(window.history)) pushedRef.current = false;
  }, []);
}
