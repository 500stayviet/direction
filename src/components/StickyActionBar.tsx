"use client";

import { useEffect, useState } from "react";

interface StickyActionBarProps {
  children: React.ReactNode;
  /** true면 하단 탭바(56px) 위에 올림. 탭 없는 화면은 false */
  aboveTab?: boolean;
  followKeyboard?: boolean;
}

/** 모바일 프레임(430px) 너비에 맞춘 하단 고정 액션바 */
export function StickyActionBar({
  children,
  aboveTab = true,
  followKeyboard = false,
}: StickyActionBarProps) {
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
      data-keyboard-bar={followKeyboard || undefined}
      className="pointer-events-none fixed inset-x-0 z-[45] flex justify-center"
      style={{
        bottom: followKeyboard && keyboardInset > 0
          ? keyboardInset
          : aboveTab
            ? "calc(60px + env(safe-area-inset-bottom))"
            : "env(safe-area-inset-bottom)",
      }}
    >
      <div className="pointer-events-auto w-full max-w-[430px] border-t border-gray-100 bg-white/95 px-4 py-2.5 shadow-[0_-4px_16px_rgba(0,0,0,0.04)] backdrop-blur">
        {children}
      </div>
    </div>
  );
}
