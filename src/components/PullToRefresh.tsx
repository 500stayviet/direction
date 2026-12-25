"use client";

import { useEffect, useRef, useState } from "react";
import { PULL_TRIGGER_PX, pullHeight, pullIntent, runPullRefresh, shouldRefresh } from "@/lib/pullToRefresh";

type Phase = "idle" | "pull" | "busy" | "failed";
const REST_PX = 44;
const FAILED_MS = 2500;

/** 입력칸, 확인창, 안에서 따로 스크롤되는 상자에서 시작한 터치는 관여하지 않는다 */
function startsOutside(target: EventTarget | null, main: Element): boolean {
  if (!(target instanceof Element)) return true;
  if (target.closest("input, textarea, select")) return true;
  for (let el: Element | null = target; el && el !== main; el = el.parentElement) {
    const css = getComputedStyle(el);
    // 화면에 떠 있는 것(확인창과 그 배경 등)과 안에서 스크롤되는 상자
    if (css.position === "fixed" || (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(css.overflowY))) return true;
  }
  return false;
}

/**
 * 목록 제목 줄 바로 아래에 둔다. 맨 위에서 아래로 당겼다 놓으면 `load`로 목록만 다시 조회한다.
 * 알림 배너·AI 비서는 <main> 밖이라 영향이 없고, 가로로 시작한 움직임은 카드 밀기에 맡긴다.
 */
export function PullToRefresh({ load, disabled = false }: { load: () => Promise<{ ok: boolean; stale?: boolean }>; disabled?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const loadRef = useRef(load);
  const [phase, setPhase] = useState<Phase>("idle");
  const [height, setHeight] = useState(0);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    const main = root.current?.closest("main");
    if (!main || disabled) return;
    let start: { id: number; x: number; y: number } | null = null;
    let pulling = false;
    let busy = false;
    let alive = true;
    let current = 0;
    let failTimer = 0;

    const show = (next: Phase, px: number) => {
      current = px;
      setPhase(next);
      setHeight(px);
    };
    const cancel = () => {
      start = null;
      if (pulling) show("idle", 0);
      pulling = false;
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return cancel();
      if (busy || window.scrollY > 0 || startsOutside(e.target, main)) return;
      const t = e.touches[0]!;
      start = { id: t.identifier, x: t.clientX, y: t.clientY };
    };
    const onMove = (e: TouchEvent) => {
      const t = start && [...e.touches].find((v) => v.identifier === start!.id);
      if (!start || !t) return;
      const dy = t.clientY - start.y;
      if (!pulling) {
        const intent = pullIntent(t.clientX - start.x, dy);
        if (intent === "wait") return;
        if (intent === "other" || window.scrollY > 0) {
          start = null;
          return;
        }
        pulling = true;
        window.clearTimeout(failTimer);
      }
      if (e.cancelable) e.preventDefault();
      show("pull", pullHeight(dy));
    };
    const onEnd = () => {
      if (!pulling) {
        start = null;
        return;
      }
      if (!shouldRefresh(current)) return cancel();
      start = null;
      pulling = false;
      busy = true;
      show("busy", REST_PX);
      void runPullRefresh(() => loadRef.current()).then((ok) => {
        busy = false;
        if (!alive) return;
        if (ok) return show("idle", 0);
        show("failed", REST_PX);
        failTimer = window.setTimeout(() => show("idle", 0), FAILED_MS);
      });
    };

    main.addEventListener("touchstart", onStart, { passive: true });
    main.addEventListener("touchmove", onMove, { passive: false });
    main.addEventListener("touchend", onEnd);
    main.addEventListener("touchcancel", cancel);
    return () => {
      alive = false;
      window.clearTimeout(failTimer);
      setPhase("idle");
      setHeight(0);
      main.removeEventListener("touchstart", onStart);
      main.removeEventListener("touchmove", onMove);
      main.removeEventListener("touchend", onEnd);
      main.removeEventListener("touchcancel", cancel);
    };
  }, [disabled]);

  const text =
    phase === "busy" ? "새로고침 중…"
    : phase === "failed" ? "새로고침하지 못했어요. 다시 당겨 주세요."
    : phase === "pull" ? (shouldRefresh(height) ? "놓으면 새로고침" : "당겨서 새로고침")
    : "";

  return (
    <div
      ref={root}
      data-testid="pull-to-refresh"
      data-phase={phase}
      className={`flex items-center justify-center gap-2 overflow-hidden text-[13px] font-semibold text-slate-600 ${phase === "pull" ? "" : "transition-[height] duration-200 ease-out motion-reduce:transition-none"}`}
      style={{ height }}
    >
      {phase === "pull" || phase === "busy" ? (
        <span
          aria-hidden
          className={`h-4 w-4 shrink-0 rounded-full border-2 border-sky-200 border-t-[#0E7490] ${phase === "busy" ? "animate-spin" : ""}`}
          style={phase === "pull" ? { transform: `rotate(${Math.round((height / PULL_TRIGGER_PX) * 270)}deg)` } : undefined}
        />
      ) : null}
      <span aria-hidden={phase === "pull"} role="status">{text}</span>
    </div>
  );
}
