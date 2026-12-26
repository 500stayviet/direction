"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { usePathname } from "next/navigation";
import { peekCurrentUser, subscribeAuthChange } from "@/lib/auth";
import {
  AI_DEFAULT_POS,
  AI_HINT_KEY,
  AI_USED_KEY,
  AI_SOUND_KEY,
  parseSoundPref,
  AI_HINT_SHOW_MS,
  AI_HINT_TYPING_MS,
  AI_POS_KEY,
  bubblePlacement,
  buttonRange,
  clampToRange,
  hintIsDue,
  hintMessageAt,
  parseHintStore,
  parsePos,
  pxToRatio,
  ratioToPx,
  snapToSide,
  snapZone,
  type AiPosRatio,
} from "@/lib/aiAssistant";
import { AiAssistantPanel } from "@/components/AiAssistantPanel";
import { speechSupported } from "@/lib/aiAssistantSpeech";

/** 제목 줄(뒤로가기·수정 버튼)을 가리지 않는 위쪽 한계 */
const TOP_LIMIT = 72;
const PANEL_SIDE = 12;
const DRAG_THRESHOLD = 6;

type Geo = { width: number; height: number; barTop: number; floorTop: number | null; btnW: number; btnH: number };

/** 일정 대화·채팅 입력줄처럼 아래쪽 조작을 가리면 안 되는 화면의 표시. */
const AI_FLOOR_SELECTOR = "[data-ai-floor]";
const AWAY_SELECTOR = "[data-agenda-controls],[data-ai-assistant-hide]";

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* 저장이 막힌 환경은 이번 화면에서만 기억한다 */
  }
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function StarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 3c.6 4.6 1.9 7.2 9 9-7.1 1.8-8.4 4.4-9 9-.6-4.6-1.9-7.2-9-9 7.1-1.8 8.4-4.4 9-9z" />
    </svg>
  );
}

/** 로그인한 사용자에게만 보이는 AI 비서 버튼. 켜기·끄기는 AI_ASSISTANT_UI_ENABLED 로 AppShell 에서 결정한다. */
export function AiAssistantButton() {
  const user = useSyncExternalStore(subscribeAuthChange, peekCurrentUser, () => null);
  if (!user?.id) return null;
  return <AiAssistant />;
}

function AiAssistant() {
  const pathname = usePathname();
  const frameRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);

  const [geo, setGeo] = useState<Geo | null>(null);
  const [ratio, setRatio] = useState<AiPosRatio>(AI_DEFAULT_POS);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [open, setOpen] = useState(false);
  // 대화 내용은 닫으면 지운다(창이 열려 있는 동안만 기억): 값이 바뀌면 대화창 안쪽이 새로 만들어진다
  const [session, setSession] = useState(0);
  // 소리 안내(인사·되묻기를 읽어 줌) 켜짐 여부. 기기에 기억한다
  const [sound, setSound] = useState(true);
  const canSpeak = typeof window !== "undefined" && speechSupported();
  // 아래에 입력줄(마이크·보내기)이 있는 화면에서는 버튼이 가리지 않도록 잠시 숨긴다
  const [away, setAway] = useState(false);
  const [hint, setHint] = useState<{ id: number; text: string } | null>(null);
  const [phase, setPhase] = useState<"typing" | "text">("typing");
  const [typed, setTyped] = useState(0);
  const [placement, setPlacement] = useState({ below: false, left: false });

  const drag = useRef<{ ox: number; oy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const lastDragPos = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const lastActivity = useRef(Date.now());
  const sinceMs = useRef(0);
  const hintIndex = useRef(0);
  const hintId = useRef(0);
  const stateRef = useRef({ open: false, dragging: false, hint: false, ready: false });

  // 사용자가 옮겨 둔 자리는 모든 화면에서 같다. 하단 버튼이 있는 화면에서 그 버튼과 겹칠 때만 바로 위로 올린다
  const homeRange = geo
    ? buttonRange({
        width: geo.width,
        height: geo.height,
        btnW: geo.btnW,
        btnH: geo.btnH,
        top: TOP_LIMIT,
        bottom: geo.height - geo.barTop + 8,
      })
    : null;
  const range = geo && homeRange
    ? geo.floorTop === null
      ? homeRange
      : { ...homeRange, maxY: Math.min(homeRange.maxY, Math.max(homeRange.minY, geo.floorTop - 9 - geo.btnH)) }
    : null;
  const px = range && homeRange
    ? (dragPos ?? clampToRange(ratioToPx(ratio, homeRange), range))
    : { x: 0, y: 0 };

  const hasRange = range !== null;

  useEffect(() => {
    stateRef.current = {
      open,
      dragging: dragPos !== null,
      hint: hint !== null,
      ready: geo !== null,
    };
  });

  const measure = useCallback(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const r = frame.getBoundingClientRect();
    const bar = document.querySelector("[data-bottom-tab-bar]");
    const barTop = bar ? bar.getBoundingClientRect().top - r.top : r.height - 16;
    const floor = document.querySelector(AI_FLOOR_SELECTOR);
    const btn = btnRef.current;
    setGeo({
      width: r.width,
      height: r.height,
      barTop,
      floorTop: floor ? floor.getBoundingClientRect().top - r.top : null,
      btnW: btn?.offsetWidth || 112,
      btnH: btn?.offsetHeight || 40,
    });
  }, []);

  useLayoutEffect(() => {
    setSound(parseSoundPref(readStorage(AI_SOUND_KEY)));
    setRatio(parsePos(readStorage(AI_POS_KEY)));
    measure();
  }, [measure]);

  useEffect(() => {
    measure();
  }, [pathname, measure]);

  useEffect(() => {
    const viewport = window.visualViewport;
    let frame = 0;
    // 하단 버튼이 키보드를 따라 움직인 뒤의 자리로 한 번 더 잰다
    const onResize = () => {
      measure();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(measure);
      });
    };
    window.addEventListener("resize", onResize);
    viewport?.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
      viewport?.removeEventListener("resize", onResize);
    };
  }, [measure]);

  useEffect(() => {
    let floor: Element | null = null;
    // `건너뛰기`처럼 줄이 늘어 하단 버튼 묶음의 높이가 바뀌어도 자리를 다시 잰다
    const size = new ResizeObserver(() => measure());
    const check = () => {
      setAway(document.querySelector(AWAY_SELECTOR) !== null);
      const next = document.querySelector(AI_FLOOR_SELECTOR);
      if (next === floor) return;
      floor = next;
      size.disconnect();
      if (next) size.observe(next);
      measure();
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      size.disconnect();
    };
  }, [measure]);

  // ----- 안내 말풍선: 사용 시간이 쌓이고 화면이 멈췄을 때만 -----
  const persistHint = useCallback(() => {
    writeStorage(
      AI_HINT_KEY,
      JSON.stringify({ sinceMs: sinceMs.current, index: hintIndex.current })
    );
  }, []);

  useEffect(() => {
    const stored = parseHintStore(readStorage(AI_HINT_KEY));
    sinceMs.current = stored.sinceMs;
    hintIndex.current = stored.index;
    let ticks = 0;
    const blockedNow = () => {
      const s = stateRef.current;
      if (!s.ready || s.open || s.dragging || s.hint) return true;
      if (document.querySelector(AWAY_SELECTOR)) return true;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return true;
      return document.querySelector('[aria-modal="true"]') !== null;
    };
    const id = window.setInterval(() => {
      ticks += 1;
      if (document.visibilityState === "visible") sinceMs.current += 1000;
      if (ticks % 10 === 0) persistHint();
      if (
        hintIsDue({
          sinceMs: sinceMs.current,
          idleMs: Date.now() - lastActivity.current,
          blocked: blockedNow(),
          used: readStorage(AI_USED_KEY) === "1",
        })
      ) {
        const text = hintMessageAt(hintIndex.current);
        hintIndex.current += 1;
        sinceMs.current = 0;
        persistHint();
        hintId.current += 1;
        setHint({ id: hintId.current, text });
      }
    }, 1000);
    const flush = () => persistHint();
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
      persistHint();
    };
  }, [persistHint]);

  // 어디든 만지면 안내를 닫고 "멈춘 시간"을 다시 센다
  useEffect(() => {
    const mark = (event: Event) => {
      lastActivity.current = Date.now();
      const target = event.target as Node | null;
      if (target && bubbleRef.current?.contains(target)) return;
      setHint(null);
    };
    const events = ["pointerdown", "keydown", "touchstart", "wheel", "scroll"];
    for (const name of events) window.addEventListener(name, mark, { passive: true, capture: true });
    return () => {
      for (const name of events) window.removeEventListener(name, mark, { capture: true });
    };
  }, []);

  // 안내 한 번의 진행: 점 세 개 → 한 글자씩 → 저절로 사라짐
  useEffect(() => {
    if (!hint) return;
    const full = hint.text.length;
    if (reducedMotion()) {
      setPhase("text");
      setTyped(full);
    } else {
      setPhase("typing");
      setTyped(0);
    }
    let typing: number | undefined;
    const toText = window.setTimeout(() => {
      setPhase("text");
      let n = 0;
      typing = window.setInterval(() => {
        n += 1;
        setTyped(n);
        if (n >= full) window.clearInterval(typing);
      }, 60);
    }, reducedMotion() ? 0 : AI_HINT_TYPING_MS);
    const hide = window.setTimeout(() => setHint(null), AI_HINT_SHOW_MS);
    return () => {
      window.clearTimeout(toText);
      window.clearTimeout(hide);
      if (typing) window.clearInterval(typing);
    };
  }, [hint]);

  useLayoutEffect(() => {
    if (!hint || !geo || !hasRange) return;
    const bubbleH = bubbleRef.current?.offsetHeight || 48;
    const bubbleW = (measureRef.current?.offsetWidth ?? 220) + 47;
    const next = bubblePlacement({
      btnX: px.x,
      btnY: px.y,
      btnW: geo.btnW,
      bubbleW,
      bubbleH,
      containerW: geo.width,
    });
    // 같은 값이면 상태를 바꾸지 않아 다시 그리기가 끝없이 이어지지 않게 한다
    setPlacement((prev) =>
      prev && prev.below === next.below && prev.left === next.left ? prev : next
    );
  }, [hint, geo, hasRange, px.x, px.y]);

  // ----- 열기·닫기 -----
  const close = useCallback(() => {
    setOpen(false);
    // 닫히는 동안은 내용이 보이게 두었다가 지운다
    window.setTimeout(() => setSession((n) => n + 1), 450);
    // 버튼이 다시 나타난 뒤에 포커스를 돌려준다
    window.requestAnimationFrame(() => btnRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    const frame = window.requestAnimationFrame(() => closeRef.current?.focus());
    return () => {
      window.removeEventListener("keydown", onKey);
      window.cancelAnimationFrame(frame);
    };
  }, [open, close]);

  // ----- 끌어서 옮기기: 6px 넘게 움직이면 바로 따라오고, 거의 안 움직이면 클릭 -----
  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!range) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      ox: event.clientX - px.x,
      oy: event.clientY - px.y,
      sx: event.clientX,
      sy: event.clientY,
      moved: false,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || !range) return;
    if (!d.moved) {
      if (Math.hypot(event.clientX - d.sx, event.clientY - d.sy) < DRAG_THRESHOLD) return;
      d.moved = true;
      setHint(null);
    }
    const next = clampToRange({ x: event.clientX - d.ox, y: event.clientY - d.oy }, range);
    lastDragPos.current = next;
    setDragPos(next);
  };

  const endDrag = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved || !range || !homeRange || !geo) {
      setDragPos(null);
      return;
    }
    const last = lastDragPos.current ?? px;
    const snapped = { x: snapToSide(last.x, range, snapZone(geo.width)), y: last.y };
    const nextRatio = pxToRatio(snapped, homeRange);
    setRatio(nextRatio);
    writeStorage(AI_POS_KEY, JSON.stringify(nextRatio));
    setDragPos(null);
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
  };

  const onClick = () => {
    if (suppressClick.current) return;
    setHint(null);
    if (open) close();
    else {
      writeStorage(AI_USED_KEY, "1");
      setOpen(true);
    }
  };

  // 대화창이 버튼 자리에서 커지도록 버튼 중심을 기준점으로 쓴다
  const panelBottom = geo ? geo.height - geo.barTop + 12 : 0;
  const panelHeight = geo ? Math.min(560, Math.max(280, geo.barTop - 12 - 64)) : 0;
  const panelTop = geo ? geo.height - panelBottom - panelHeight : 0;
  const originX = geo ? px.x + geo.btnW / 2 - PANEL_SIDE : 0;
  const originY = geo ? px.y + geo.btnH / 2 - panelTop : 0;

  const dragging = dragPos !== null;

  return (
    <div
      ref={frameRef}
      className="aiasst pointer-events-none fixed inset-x-0 top-0 z-[41] mx-auto h-[100dvh] max-w-[430px]"
      style={{ visibility: geo ? "visible" : "hidden", zIndex: geo && geo.floorTop !== null ? 46 : undefined }}
    >
      <style>{CSS}</style>

      <div
        className="aiasst-dim"
        data-open={open ? "1" : undefined}
        aria-hidden
        onClick={close}
      />

      <section
        className="aiasst-panel"
        role="dialog"
        aria-modal={open ? "true" : undefined}
        aria-label="AI 비서 대화"
        data-open={open ? "1" : undefined}
        inert={!open}
        style={{
          left: PANEL_SIDE,
          right: PANEL_SIDE,
          bottom: panelBottom,
          height: panelHeight,
          transformOrigin: `${originX}px ${originY}px`,
        }}
      >
        <header className="aiasst-ph">
          <span className="aiasst-pt">
            <StarIcon className="h-[18px] w-[18px]" />
            AI 비서
          </span>
          <span className="aiasst-hr">
            {canSpeak ? (
              <button
                type="button"
                className="aiasst-px"
                aria-label={sound ? "소리 끄기" : "소리 켜기"}
                aria-pressed={sound}
                onClick={() => {
                  const next = !sound;
                  setSound(next);
                  writeStorage(AI_SOUND_KEY, next ? "1" : "0");
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="aiasst-spk">
                  <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="#fff" />
                  {sound ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
                </svg>
              </button>
            ) : null}
            <button ref={closeRef} type="button" className="aiasst-px" aria-label="AI 비서 닫기" onClick={close}>
              ✕
            </button>
          </span>
        </header>
        <AiAssistantPanel key={session} active={open} sound={sound} onNavigate={close} />
      </section>

      <div
        className="aiasst-pill"
        data-drag={dragging ? "1" : undefined}
        data-hint={hint ? "1" : undefined}
        data-open={open || away ? "1" : undefined}
        inert={open || away}
        style={{ left: px.x, top: px.y }}
      >
        {hint ? (
          <div
            ref={bubbleRef}
            className="aiasst-bubble"
            role="status"
            data-phase={phase}
            data-below={placement.below ? "1" : undefined}
            data-left={placement.left ? "1" : undefined}
          >
            <span className="aiasst-who">
              <StarIcon className="h-[13px] w-[13px]" />
              AI 비서
            </span>
            <button type="button" className="aiasst-x" aria-label="안내 닫기" onClick={() => setHint(null)}>
              ✕
            </button>
            <div className="aiasst-dots" aria-hidden>
              <s />
              <s />
              <s />
            </div>
            <div className="aiasst-msg">
              <b data-full={hint.text}>{hint.text.slice(0, typed)}</b>
            </div>
            <span ref={measureRef} className="aiasst-measure" aria-hidden>
              {hint.text}
            </span>
          </div>
        ) : null}
        <button
          ref={btnRef}
          type="button"
          className="aiasst-btn"
          aria-label="AI 비서"
          aria-haspopup="dialog"
          aria-expanded={open}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClick={onClick}
        >
          <span className="aiasst-layer" aria-hidden>
            <span className="aiasst-base" />
            <span className="aiasst-blob aiasst-b1" />
            <span className="aiasst-blob aiasst-b2" />
            <span className="aiasst-blob aiasst-b3" />
            <span className="aiasst-blob aiasst-b4" />
            <span className="aiasst-blob aiasst-b5" />
            <span className="aiasst-blob aiasst-b6" />
            <span className="aiasst-blob aiasst-b7" />
            <span className="aiasst-streak" />
            <span className="aiasst-streak aiasst-s2" />
            <span className="aiasst-streak aiasst-s3" />
            <span className="aiasst-streak aiasst-s4" />
          </span>
          <span className="aiasst-shine" aria-hidden />
          <StarIcon className="aiasst-star" />
          <span className="aiasst-t">AI 비서</span>
        </button>
      </div>
    </div>
  );
}

const CSS = `
.aiasst{--k:.9;--t1:3.8s;--t2:4.4s;--t3:3.2s;--hue:3.5s;--glow:2.4s;--sw:3.6s;--os:.75;--o2:.85;--o4:.8;--o5:.55;--o6:.7;--s1:#4A7BF4;--s2:#7B45E6;--c1:#A55CEF;--c2:#5E8EFF;--c3:#9068F5}
.aiasst *{box-sizing:border-box}
.aiasst-dim{position:absolute;inset:0;z-index:1;background:rgba(20,16,50,.4);opacity:0;pointer-events:none;transition:opacity .3s}
.aiasst-dim[data-open]{opacity:1;pointer-events:auto}
.aiasst-panel{position:absolute;z-index:2;display:flex;flex-direction:column;overflow:hidden;border-radius:22px;background:#fff;box-shadow:0 12px 40px rgba(30,20,90,.3);pointer-events:none;opacity:0;transform:scale(.12);transition:transform .38s cubic-bezier(.22,1,.36,1),opacity .25s}
.aiasst-panel[data-open]{pointer-events:auto;opacity:1;transform:none}
.aiasst-ph{display:flex;align-items:center;justify-content:space-between;padding:13px 14px;color:#fff;font-size:17px;font-weight:800;background:linear-gradient(120deg,#4A7BF4,#7B45E6)}
.aiasst-pt{display:flex;align-items:center;gap:6px}
.aiasst-hr{display:flex;align-items:center;gap:6px}
.aiasst-spk{width:22px;height:22px;margin:auto}
.aiasst-px{display:flex;align-items:center;justify-content:center;width:44px;height:44px;margin:-4px -4px -4px 0;border:0;border-radius:50%;background:rgba(255,255,255,.24);color:#fff;font-size:20px;line-height:1;cursor:pointer}
.aiasst-pb{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#f7f5ff}
.aiasst-pb[hidden],.aiasst-pf[hidden]{display:none}
.aiasst-bar{display:flex;gap:8px;padding:8px 12px;background:#fff;border-bottom:1px solid #ece6ff}
.aiasst-bb{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 12px;border:1.5px solid #d6cbff;border-radius:999px;background:#fff;color:#5B3BD6;font-size:14.5px;font-weight:700;cursor:pointer}
.aiasst-bb:active{background:#f1ecff}
.aiasst-hl{background:#fff;border:1px solid #e6defc;border-radius:12px;overflow:hidden}
.aiasst-hi{display:flex;align-items:center;border-bottom:1px solid #f1edff}
.aiasst-hi:last-child{border-bottom:0}
.aiasst-ht{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:1px;min-height:56px;padding:8px 6px 8px 12px;border:0;background:transparent;text-align:left;font:inherit;cursor:pointer}
.aiasst-ht:active{background:#f6f2ff}
.aiasst-h1{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#2b2160;font-size:15px;font-weight:700}
.aiasst-h2{color:#6a5fa8;font-size:12.5px;font-weight:500}
.aiasst-hx{flex:none;display:flex;align-items:center;justify-content:center;width:44px;height:44px;border:0;background:transparent;color:#a39bd0;cursor:pointer}
.aiasst-hn{padding:2px 4px;color:#6a5fa8;font-size:12.5px;line-height:1.45}
.aiasst-hd{margin-top:auto;min-height:44px;border:1.5px solid #f0c9d0;border-radius:999px;background:#fff;color:#c0394f;font-size:14.5px;font-weight:700;cursor:pointer}
.aiasst-m{align-self:flex-start;max-width:86%;padding:10px 13px;border:1px solid #e3dcff;border-radius:16px;border-top-left-radius:6px;background:#fff;color:#2b2160;font-size:15px;font-weight:600;line-height:1.5}
.aiasst-m[data-me]{align-self:flex-end;border-color:transparent;border-radius:16px;border-top-right-radius:6px;background:linear-gradient(135deg,#4A7BF4,#7B45E6);color:#fff}
.aiasst-ch{display:flex;flex-wrap:wrap;gap:8px}
.aiasst-chb{min-height:44px;padding:0 16px;border:1.5px solid #d6cbff;border-radius:999px;background:#fff;color:#5B3BD6;font-size:15px;font-weight:700;cursor:pointer}
.aiasst-chb:active{background:#f1ecff}
.aiasst-br{margin-top:8px;border-top:1px solid #ece6ff}
.aiasst-bro{display:flex;align-items:flex-start;gap:8px;padding:8px 0;border-bottom:1px solid #f1edff;font-size:14px;line-height:1.35}
.aiasst-bro:last-child{border-bottom:0;padding-bottom:0}
.aiasst-brt{flex:none;width:42px;font-weight:800;font-variant-numeric:tabular-nums;color:#243B56}
.aiasst-brc{flex:none;display:inline-flex;align-items:center;justify-content:center;height:20px;min-width:34px;padding:0 6px;border-radius:5px;font-size:11px;font-weight:800}
.aiasst-brs{min-width:0;flex:1;font-weight:700;overflow-wrap:anywhere}
.aiasst-card{margin-top:8px;padding:8px 10px;background:#fff;border:1px solid #e4defc;border-radius:12px;cursor:pointer}
.aiasst-card-list{padding:0;overflow:hidden}
.aiasst-card>.aiasst-tel{flex:0 0 100%;min-height:44px;padding:0 0 0 2px;font-size:14px}
.aiasst-tel span{white-space:nowrap}
.aiasst-brp{display:block;margin-top:2px;font-size:12.5px;font-weight:500;color:#6a5fa8}
.aiasst-sg{margin-top:8px;display:flex;flex-direction:column;gap:6px}
.aiasst-so{display:flex;flex-direction:column;width:100%;border:1px solid #e6defc;border-radius:12px;background:#fff;overflow:hidden}
.aiasst-sb{display:flex;align-items:flex-start;gap:8px;width:100%;min-height:44px;padding:8px 10px;border:0;background:transparent;text-align:left;cursor:pointer;font:inherit;color:inherit}
.aiasst-sb:active{background:#f6f2ff}
.aiasst-tel{min-height:44px;padding:0 10px 0 52px;font-size:14px}
.aiasst-sk{flex:none;display:inline-flex;align-items:center;justify-content:center;height:20px;min-width:34px;padding:0 6px;border-radius:5px;background:#efe9ff;color:#5B3BD6;font-size:11px;font-weight:800}
.aiasst-ss{min-width:0;flex:1}
.aiasst-st{display:block;font-size:15px;font-weight:700;line-height:1.35;overflow-wrap:anywhere}
.aiasst-sp{display:block;margin-top:1px;font-size:12.5px;font-weight:500;line-height:1.35;color:#6a5fa8;overflow-wrap:anywhere}
.aiasst-sm{align-self:flex-start;min-height:44px;padding:0 14px;border:1.5px solid #d6cbff;border-radius:999px;background:#fff;color:#5B3BD6;font-size:14px;font-weight:700;cursor:pointer}
.aiasst-eg{margin-top:6px;color:#5B3BD6;font-weight:700}
.aiasst-pf{display:grid;grid-template-columns:minmax(0,1fr) 46px 46px;gap:8px;align-items:center;padding:8px 12px 12px;background:#f7f5ff;transition:grid-template-columns .32s cubic-bezier(.22,1,.36,1)}
.aiasst-pf[data-mode="voice"]{grid-template-columns:46px minmax(0,1fr) 46px}
.aiasst-pf[data-mode="nomic"]{grid-template-columns:minmax(0,1fr) 46px}
.aiasst-in{width:100%;min-width:0;height:46px;padding:0 16px;border:1.5px solid #d6cbff;border-radius:999px;background:#fff;color:#2b2160;font-size:16px;outline:none}
.aiasst-in:focus{border-color:#a98af5;box-shadow:0 0 0 3px rgba(169,138,245,.25)}
.aiasst-kb{display:flex;align-items:center;justify-content:center;width:46px;height:46px;border:1.5px solid #d6cbff;border-radius:50%;background:#fff;cursor:pointer}
.aiasst-kb svg{width:22px;height:22px}
.aiasst-mic{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-width:0;height:46px;padding:0;overflow:hidden;border:0;border-radius:999px;background:linear-gradient(135deg,#B48AF2,#E08FE0);color:#fff;cursor:pointer}
.aiasst-mic svg{flex:none;width:22px;height:22px}
.aiasst-mic[data-on]{padding:0 16px;background:linear-gradient(135deg,#A06CF0,#D872DB);animation:aiasst-micglow 1.6s ease-in-out infinite}
.aiasst-ml{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px;font-weight:800}
.aiasst-ic{display:flex;align-items:center;justify-content:center;width:46px;height:46px;border:0;border-radius:50%;cursor:pointer}
.aiasst-ic:disabled{opacity:.5;cursor:default}
.aiasst-ic svg{width:22px;height:22px}
.aiasst-send{background:linear-gradient(135deg,#7F9EF7,#A07CEE)}
.aiasst-pill{position:absolute;z-index:3;width:max-content;pointer-events:none;transition:left .28s cubic-bezier(.22,1,.36,1),top .28s cubic-bezier(.22,1,.36,1)}
.aiasst-pill{transition:left .28s cubic-bezier(.22,1,.36,1),top .28s cubic-bezier(.22,1,.36,1),opacity .2s .2s,transform .2s .2s}
.aiasst-pill[data-drag]{transition:none}
.aiasst-pill[data-open]{opacity:0;transform:scale(.5);visibility:hidden;pointer-events:none;transition:opacity .15s,transform .15s,visibility 0s .15s}
.aiasst-pill[data-hint]{animation:aiasst-sway 1.5s ease-in-out infinite}
.aiasst-btn{position:relative;display:flex;align-items:center;gap:5px;height:40px;padding:0 13px 0 10px;overflow:hidden;border:2px solid #fff;border-radius:999px;color:#fff;font-size:15px;font-weight:900;touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab;pointer-events:auto;animation:aiasst-glow var(--glow) ease-in-out infinite;box-shadow:0 0 0 1px rgba(15,23,42,.12),0 6px 16px rgba(76,63,208,.45);transition:transform .15s}
.aiasst-pill[data-drag] .aiasst-btn{transform:scale(1.07);cursor:grabbing}
.aiasst-layer{position:absolute;inset:0;animation:aiasst-hue var(--hue) ease-in-out infinite alternate}
.aiasst-base{position:absolute;inset:0;background:linear-gradient(135deg,var(--s1),var(--s2))}
.aiasst-blob{position:absolute;border-radius:50%;filter:blur(14px)}
.aiasst-b1{left:-6px;top:2px;width:40px;height:40px;background:var(--c1);opacity:.85;animation:aiasst-a var(--t1) ease-in-out infinite}
.aiasst-b2{right:-8px;top:-4px;width:38px;height:38px;background:var(--c2);opacity:var(--o2);animation:aiasst-b var(--t2) ease-in-out infinite}
.aiasst-b3{left:10px;top:16px;width:34px;height:34px;background:var(--c3);opacity:.95;animation:aiasst-c var(--t3) ease-in-out infinite}
.aiasst-b4{left:18px;top:-10px;width:50px;height:50px;background:#A855F7;opacity:var(--o4);animation:aiasst-b var(--t3) ease-in-out infinite reverse}
.aiasst-b5{left:44px;top:14px;width:36px;height:36px;background:#3B0A8C;opacity:var(--o5);animation:aiasst-d var(--t1) linear infinite}
.aiasst-b6{left:-8px;top:18px;width:34px;height:30px;background:#F59BDA;opacity:var(--o6);animation:aiasst-e var(--t1) linear infinite}
.aiasst-b7{right:-6px;top:14px;width:30px;height:30px;background:#E983D2;opacity:var(--o6);animation:aiasst-d var(--t2) linear infinite reverse}
.aiasst-b6::after,.aiasst-b7::after{content:"";position:absolute;inset:-16px -8px;border-radius:50%;background:#8A55F0;opacity:.7;z-index:-1}
.aiasst-streak{position:absolute;left:-40%;top:-30%;width:60%;height:170%;opacity:var(--os);background:linear-gradient(90deg,transparent,rgba(235,150,255,.5),rgba(170,100,255,.6),transparent);filter:blur(7px);--ang:18deg;transform:rotate(var(--ang));animation:aiasst-sweep var(--sw) ease-in-out infinite}
.aiasst-s2{animation-delay:calc(var(--sw)/-2);opacity:calc(var(--os)*.7);background:linear-gradient(90deg,transparent,rgba(120,90,255,.6),rgba(255,140,215,.5),transparent)}
.aiasst-s3{--ang:-38deg;animation-direction:reverse;animation-duration:calc(var(--sw)*1.25);animation-delay:calc(var(--sw)/-3);opacity:calc(var(--os)*.8);background:linear-gradient(90deg,transparent,rgba(150,90,255,.65),rgba(240,140,255,.45),transparent)}
.aiasst-s4{--ang:74deg;left:-60%;top:-40%;animation-duration:calc(var(--sw)*1.5);animation-delay:calc(var(--sw)/-1.4);opacity:calc(var(--os)*.75);background:linear-gradient(90deg,transparent,rgba(120,70,235,.7),rgba(255,150,225,.4),transparent)}
.aiasst-shine{position:absolute;inset:0;border-radius:999px;background:radial-gradient(circle at 20% 20%,rgba(255,255,255,.3),transparent 55%)}
.aiasst-star,.aiasst-t{position:relative;filter:drop-shadow(0 1px 2px rgba(30,20,120,.6))}
.aiasst-star{width:18px;height:18px}
.aiasst-bubble{position:absolute;bottom:calc(100% + 12px);right:0;width:max-content;max-width:330px;padding:15px 30px 10px 14px;border:1.5px solid transparent;border-radius:16px;background:linear-gradient(135deg,#fff,#f5f0ff) padding-box,linear-gradient(120deg,#4A7BF4,#9333EA,#F59BDA,#4A7BF4) border-box;background-size:100% 100%,300% 100%;color:#2b2160;font-size:14px;font-weight:700;line-height:1.5;box-shadow:0 8px 24px rgba(108,70,230,.3),0 0 18px rgba(147,51,234,.2);transform-origin:calc(100% - 56px) 100%;pointer-events:auto;animation:aiasst-bflow 4s linear infinite,aiasst-pop .25s ease-out}
.aiasst-bubble[data-left]{right:auto;left:0;transform-origin:56px 100%}
.aiasst-bubble[data-below]{bottom:auto;top:calc(100% + 12px)}
.aiasst-bubble::before,.aiasst-bubble::after{content:"";position:absolute;top:100%;pointer-events:none}
.aiasst-bubble::before{margin-top:1.5px;right:46px;width:20px;height:9px;background:#a98af5;clip-path:path('M0 0C4 0 5.9 1.4 6.8 4.2Q10 10.4 13.2 4.2C14.1 1.4 16 0 20 0Z')}
.aiasst-bubble::after{margin-top:-1px;right:47.5px;width:17px;height:9px;background:#f6f2ff;clip-path:path('M0 0C3.4 0 5 1.2 5.8 3.8Q8.5 10.6 11.2 3.8C12 1.2 13.6 0 17 0Z')}
.aiasst-bubble[data-left]::before{right:auto;left:46px}
.aiasst-bubble[data-left]::after{right:auto;left:47.5px}
.aiasst-bubble[data-below]::before,.aiasst-bubble[data-below]::after{top:auto;bottom:100%;transform:scaleY(-1)}
.aiasst-bubble[data-below]::before{margin:0 0 1.5px}
.aiasst-bubble[data-below]::after{margin:0 0 -1px}
.aiasst-bubble[data-phase="typing"]{width:60px;padding:12px 17px 10px;right:auto;left:calc(50% - 30px)}
.aiasst-bubble[data-phase="typing"]::before{right:auto;left:20px}
.aiasst-bubble[data-phase="typing"]::after{right:auto;left:21.5px}
.aiasst-who{display:none;position:absolute;top:-12px;left:12px;align-items:center;gap:4px;padding:3px 10px 3px 7px;border-radius:999px;background:linear-gradient(120deg,#4A7BF4,#8B3FE8);color:#fff;font-size:10.5px;font-weight:800;letter-spacing:.2px;box-shadow:0 2px 6px rgba(108,70,230,.35)}
.aiasst-bubble[data-phase="text"] .aiasst-who{display:flex}
.aiasst-x{display:none;position:absolute;top:7px;right:7px;width:22px;height:22px;border:0;border-radius:50%;background:#efe9ff;color:#6a4fd0;font-size:11px;line-height:22px;cursor:pointer}
.aiasst-bubble[data-phase="text"] .aiasst-x{display:block}
.aiasst-dots{display:none;gap:4px;padding:8px 0 6px}
.aiasst-dots s{width:6px;height:6px;border-radius:50%;background:#9068F5;text-decoration:none;animation:aiasst-dot 1s infinite}
.aiasst-dots s:nth-child(2){animation-delay:.15s}
.aiasst-dots s:nth-child(3){animation-delay:.3s}
.aiasst-bubble[data-phase="typing"] .aiasst-dots{display:flex;justify-content:center}
.aiasst-bubble[data-phase="typing"] .aiasst-msg{display:none}
.aiasst-msg{white-space:nowrap}
.aiasst-msg b{display:inline-block;color:#5B3BD6;font-weight:800}
.aiasst-msg b::after{content:attr(data-full);display:block;height:0;overflow:hidden;visibility:hidden;white-space:nowrap}
.aiasst-measure{position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;font-size:14px;font-weight:800}
@keyframes aiasst-a{0%{transform:translate(calc(-14px*var(--k)),calc(10px*var(--k))) scale(1)}33%{transform:translate(calc(14px*var(--k)),calc(-8px*var(--k))) scale(calc(1 + .25*var(--k)))}66%{transform:translate(calc(6px*var(--k)),calc(14px*var(--k))) scale(calc(1 - .1*var(--k)))}100%{transform:translate(calc(-14px*var(--k)),calc(10px*var(--k))) scale(1)}}
@keyframes aiasst-b{0%{transform:translate(calc(14px*var(--k)),calc(-12px*var(--k))) scale(1.1)}33%{transform:translate(calc(-12px*var(--k)),calc(8px*var(--k))) scale(calc(1 - .15*var(--k)))}66%{transform:translate(calc(-4px*var(--k)),calc(-14px*var(--k))) scale(calc(1 + .2*var(--k)))}100%{transform:translate(calc(14px*var(--k)),calc(-12px*var(--k))) scale(1.1)}}
@keyframes aiasst-c{0%{transform:translate(0,calc(14px*var(--k))) scale(.9)}50%{transform:translate(0,calc(-14px*var(--k))) scale(calc(1 + .3*var(--k)))}100%{transform:translate(0,calc(14px*var(--k))) scale(.9)}}
@keyframes aiasst-d{0%{transform:translate(12px,12px) scale(1)}25%{transform:translate(-12px,10px) scale(1.2)}50%{transform:translate(-10px,-12px) scale(.9)}75%{transform:translate(12px,-10px) scale(1.15)}100%{transform:translate(12px,12px) scale(1)}}
@keyframes aiasst-e{0%{transform:translate(-16px,-6px) rotate(0)}50%{transform:translate(16px,6px) rotate(180deg) scale(1.2)}100%{transform:translate(-16px,-6px) rotate(360deg)}}
@keyframes aiasst-hue{0%{filter:hue-rotate(0deg)}100%{filter:hue-rotate(calc(40deg*var(--k)))}}
@keyframes aiasst-glow{0%,100%{box-shadow:0 0 0 1px rgba(15,23,42,.12),0 6px 16px rgba(76,63,208,.4)}50%{box-shadow:0 0 0 1px rgba(15,23,42,.12),0 8px 22px rgba(108,92,231,.6),0 0 18px rgba(200,85,232,.55)}}
@keyframes aiasst-sweep{0%{transform:translateX(-30%) rotate(var(--ang))}100%{transform:translateX(330%) rotate(var(--ang))}}
@keyframes aiasst-micglow{0%,100%{box-shadow:0 0 0 0 rgba(139,63,232,.5)}50%{box-shadow:0 0 0 7px rgba(139,63,232,0)}}
@keyframes aiasst-sway{0%,100%{translate:0 0}25%{translate:-4px 0}75%{translate:4px 0}}
@keyframes aiasst-bflow{to{background-position:0 0,300% 0}}
@keyframes aiasst-pop{0%{opacity:0;transform:translateY(8px) scale(.9)}100%{opacity:1;transform:none}}
@keyframes aiasst-dot{0%,100%{transform:translateY(0);opacity:.4}50%{transform:translateY(-4px);opacity:1}}
@media (prefers-reduced-motion:reduce){
  .aiasst *,.aiasst-pill{animation:none!important}
  .aiasst-panel,.aiasst-dim,.aiasst-pill{transition:none!important}
}
`;
