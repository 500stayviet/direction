"use client";

import { useEffect, useRef, useState } from "react";
import { inquiryGuide } from "@/lib/inquiryClient";
import {
  GUIDE_AUTO_HIDE_MS,
  readGuideShownAt,
  shouldDismissOnSwipe,
  shouldShowGuide,
  writeGuideShownAt,
} from "@/lib/inquiryGuideNotice";

type Mode = "hidden" | "auto" | "manual" | "leaving";

function localStore() {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * 채팅 안내 — 계정별 하루 한 번 자동으로 내려왔다가 약 5초 뒤 사라지고, 「ⓘ 안내」로 언제든 다시 열 수 있다.
 * - 가려진 화면(탭 숨김)에서는 표시 이력을 소비하지 않고, 보이게 될 때 판단·기록한다.
 * - 수동으로 연 안내는 닫기·위 스와이프 전까지 유지하고 표시 이력은 바꾸지 않는다.
 * - 채팅방 PageHeader의 right 슬롯에서 헤더 아래 오버레이로 표시한다. 본문 레이아웃은 밀지 않는다.
 */
export function InquiryGuideNotice({ userId, compact = false }: { userId: string | null; compact?: boolean }) {
  const [mode, setMode] = useState<Mode>("hidden");
  const decidedFor = useRef<string | null>(null);
  const touchY = useRef<number | null>(null);

  // 계정이 바뀌면 이전 계정의 표시 상태를 비운다
  useEffect(() => {
    decidedFor.current = null;
    setMode("hidden");
  }, [userId]);

  // 보이는 화면에서만 자동 표시 여부를 판단하고 기록한다
  useEffect(() => {
    if (!userId) return;
    const tryShow = () => {
      if (document.visibilityState !== "visible") return;
      if (decidedFor.current === userId) return;
      decidedFor.current = userId;
      const store = localStore();
      const now = Date.now();
      if (!shouldShowGuide(readGuideShownAt(store, userId), now)) return;
      writeGuideShownAt(store, userId, now);
      setMode("auto");
    };
    tryShow();
    document.addEventListener("visibilitychange", tryShow);
    return () => document.removeEventListener("visibilitychange", tryShow);
  }, [userId]);

  // 자동 표시는 5초 뒤 위로 사라진다(수동은 유지)
  useEffect(() => {
    if (mode !== "auto") return;
    const t = window.setTimeout(() => setMode("leaving"), GUIDE_AUTO_HIDE_MS);
    return () => window.clearTimeout(t);
  }, [mode]);

  useEffect(() => {
    if (mode !== "leaving") return;
    const t = window.setTimeout(() => setMode("hidden"), 260);
    return () => window.clearTimeout(t);
  }, [mode]);

  const dismiss = () => setMode((m) => (m === "hidden" ? m : "leaving"));

  return (
    <>
      <button
        type="button"
        onClick={() => setMode("manual")}
        aria-label="채팅 안내 보기"
        className="min-h-[36px] rounded-full px-2 text-[12px] font-semibold text-gray-500 active:scale-95"
      >
        {compact ? "ⓘ" : "ⓘ 안내"}
      </button>
      {mode !== "hidden" ? (
        <div
          role="status"
          onTouchStart={(e) => {
            touchY.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchMove={(e) => {
            const y = e.touches[0]?.clientY;
            if (touchY.current !== null && y !== undefined && shouldDismissOnSwipe(touchY.current, y)) {
              touchY.current = null;
              dismiss();
            }
          }}
          onTouchEnd={() => {
            touchY.current = null;
          }}
          className={[
            "absolute inset-x-4 top-full z-30 flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-[12px] leading-relaxed text-blue-900 shadow-lg",
            mode === "leaving" ? "animate-inquiry-guide-out" : "animate-inquiry-guide-in",
          ].join(" ")}
        >
          <p className="min-w-0 flex-1 break-words">{inquiryGuide()}</p>
          <button
            type="button"
            onClick={dismiss}
            aria-label="안내 닫기"
            className="-my-1 -mr-1 min-h-[36px] min-w-[36px] shrink-0 rounded-full text-[16px] font-bold text-blue-700 active:scale-95"
          >
            ×
          </button>
        </div>
      ) : null}
    </>
  );
}
