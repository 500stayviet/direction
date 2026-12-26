"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFoldOnScroll } from "@/components/DetailPageSheet";

interface StickyActionBarProps {
  children: React.ReactNode;
  /** true면 하단 탭바(56px) 위에 올림. 탭 없는 화면은 false */
  aboveTab?: boolean;
  followKeyboard?: boolean;
  /** 고객 상세 전용 — 화면을 움직이는 동안 접었다가 멈추면 다시 올린다. AI 비서는 이 바 위에 머문다 */
  foldOnScroll?: boolean;
  /** 고객 등록·수정 — AI 비서가 이 바에 가려지지 않게 바로 위까지만 내려온다 */
  aiFloor?: boolean;
}

/** 모바일 프레임(430px) 너비에 맞춘 하단 고정 액션바 */
export function StickyActionBar({
  children,
  aboveTab = true,
  followKeyboard = false,
  foldOnScroll = false,
  aiFloor = false,
}: StickyActionBarProps) {
  const root = useRef<HTMLDivElement>(null);
  const hasFocus = useCallback(() => Boolean(root.current?.contains(document.activeElement)), []);
  const folded = useFoldOnScroll(foldOnScroll, hasFocus);
  const [keyboardInset, setKeyboardInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!followKeyboard || !viewport) return;
    const sync = () => {
      setKeyboardInset(
        viewport.scale === 1
          ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
          : 0
      );
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [followKeyboard]);

  return (
    <div
      ref={root}
      data-keyboard-bar={followKeyboard || undefined}
      data-ai-floor={foldOnScroll || aiFloor || undefined}
      data-folded={folded || undefined}
      className="pointer-events-none fixed inset-x-0 z-[45] flex justify-center"
      style={{
        // 접히는 동안 하단 탭 위로 그려지지 않게 자른다
        clipPath: foldOnScroll ? "inset(-24px 0 0 0)" : undefined,
        bottom: followKeyboard && keyboardInset > 0
          ? keyboardInset
          : aboveTab
            ? "calc(60px + env(safe-area-inset-bottom))"
            : "env(safe-area-inset-bottom)",
      }}
    >
      <div className={foldOnScroll
        ? `w-full max-w-[430px] border-t border-gray-100 bg-white px-3 pb-2.5 pt-[7px] shadow-[0_-4px_16px_rgba(0,0,0,0.04)] motion-reduce:transition-none ${folded
          ? "pointer-events-none translate-y-full opacity-0 transition-[transform,opacity] duration-[160ms] ease-in"
          : "pointer-events-auto transition-[transform,opacity] duration-[280ms] ease-out"}`
        : aiFloor
          ? "pointer-events-auto w-full max-w-[430px] border-t border-[#E3E9F1] bg-white px-3 py-2.5 shadow-[0_-4px_16px_rgba(0,0,0,0.04)]"
          : "pointer-events-auto w-full max-w-[430px] border-t border-gray-100 bg-white/95 px-4 py-2.5 shadow-[0_-4px_16px_rgba(0,0,0,0.04)] backdrop-blur"}>
        {children}
      </div>
    </div>
  );
}
