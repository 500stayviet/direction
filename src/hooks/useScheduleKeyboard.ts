"use client";

import { useEffect } from "react";

// 브라우저는 입력칸을 화면 안으로 옮겨도 앱의 고정 헤더와 저장 바 높이는 모른다.
export function useScheduleKeyboard() {
  useEffect(() => {
    const viewport = window.visualViewport;
    let frame = 0;
    let padded: HTMLElement | null = null;
    // 시트 본문은 React가 키보드 여백을 적용한 뒤에 한 번 더 작아질 수 있다.
    const observer = new ResizeObserver(() => queue());
    let observed: HTMLElement | null = null;
    function observeSheet(sheet: HTMLElement | null) {
      if (sheet === observed) return;
      observer.disconnect();
      observed = sheet;
      if (sheet) observer.observe(sheet);
    }
    const clearPadding = () => {
      padded?.style.removeProperty("padding-bottom");
      padded = null;
    };
    function adjust() {
      const field = document.activeElement;
      const root = field?.closest<HTMLElement>("[data-schedule-entry]");
      if (!root || !(field instanceof HTMLTextAreaElement ||
          (field instanceof HTMLInputElement && /^(text|number|tel|email|search|url)$/.test(field.type))) ||
          field.readOnly) {
        observeSheet(null);
        clearPadding();
        return;
      }
      const sheet = field.closest<HTMLElement>(".app-scroll");
      observeSheet(sheet);
      const start = viewport?.offsetTop ?? 0;
      const end = start + (viewport?.height ?? window.innerHeight);
      const inset = Math.max(0, window.innerHeight - end);
      if (padded && (root !== padded || !inset || sheet)) clearPadding();
      if (!sheet && inset && viewport?.scale === 1) {
        // iOS 등 레이아웃 높이를 줄이지 않는 브라우저에서도 마지막 칸까지 스크롤할 공간.
        padded = root;
        root.style.paddingBottom = inset + "px";
      }
      const bounds = sheet?.getBoundingClientRect();
      const header = root.querySelector("header, [data-alert-anchor]");
      const bar = root.querySelector("[data-keyboard-bar]")?.getBoundingClientRect();
      const top = Math.max(start, bounds?.top ?? header?.getBoundingClientRect().bottom ?? start);
      // viewport 변경 시 저장 바가 아직 새 위치에 그려지지 않았더라도 그 높이를 먼저 확보한다.
      const bottom = bounds ? Math.min(end, bounds.bottom) : Math.min(end - (bar?.height ?? 0), bar?.top ?? end);
      const rect = field.getBoundingClientRect();
      if (bottom <= top) return;
      const gap = Math.max(0, Math.min(8, (bottom - top - rect.height) / 2));
      const delta = rect.top < top + gap ? rect.top - top - gap : Math.max(0, rect.bottom - bottom + gap);
      if (Math.abs(delta) >= 1) (sheet ?? window).scrollBy({top:delta,behavior:"instant"});
    }
    function queue() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(adjust);
    }
    document.addEventListener("focusin", queue);
    document.addEventListener("focusout", queue);
    window.addEventListener("resize", queue);
    viewport?.addEventListener("resize", queue);
    viewport?.addEventListener("scroll", queue);
    return () => {
      document.removeEventListener("focusin", queue);
      document.removeEventListener("focusout", queue);
      window.removeEventListener("resize", queue);
      viewport?.removeEventListener("resize", queue);
      viewport?.removeEventListener("scroll", queue);
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearPadding();
    };
  }, []);
}
