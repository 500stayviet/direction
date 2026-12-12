"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useExternalAlertState } from "@/hooks/useExternalMatchAlerts";
import { useUnreadEvents } from "@/components/InquiryUnreadSync";
import {
  AUTO_HIDE_MS,
  alertsHiddenOnPath,
  buildInAppCandidates,
  canRecordShown,
  classifyGesture,
  dismissAlert,
  visibleAlerts,
  loadShownHistory,
  mergeQueue,
  pruneHistory,
  recordShown,
  saveShownHistory,
  type InAppAlert,
  type InAppAlertTarget,
  type ShownHistory,
} from "@/lib/inAppAlerts";
import { consumeUnreadEvents } from "@/lib/inquiryUnread";
import { getCounterpartNamesRaw, subscribeCounterpartNames } from "@/lib/counterpartNames";
import { getTeamAlertsOwner, getTeamAlertsSnapshot, subscribeTeamAlerts } from "@/lib/teamAlerts";

const EXIT_MS = 240;
const ENTER_MS = 320;

type Motion = "enter" | "idle" | "exit-up" | "exit-right";
type EndReason = "tap" | "close" | "swipe" | "timeout";

function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const sync = () => setVisible(document.visibilityState === "visible");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  return visible;
}

/** 아이콘은 이동 대상, 색은 알림 종류로 통일한다. */
function AlertTargetIcon({ target }: { target: InAppAlertTarget }) {
  return (
    <svg data-alert-icon={target} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0" aria-hidden="true">
      {target === "customer" ? (
        <><circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2"/></>
      ) : target === "property" ? (
        <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-7h6v7"/></>
      ) : target === "schedule" ? (
        <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2m-8 3h2"/></>
      ) : (
        <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-3.7-.8L3 21l1.8-5.3a8.5 8.5 0 1 1 16.2-4.2z"/>
      )}
    </svg>
  );
}

const alertTone: Record<InAppAlert["kind"], string> = {
  share: "text-[#0E7490]",
  match: "text-[#C2410C]",
  newMatch: "text-[#C2410C]",
  external: "text-[#6458A8]",
  chat: "text-[#2563EB]",
};

/** 하나의 정확한 링크. 맨 위 5초 종료는 위로, 우측 쓸기/닫기는 해당 카드만.
 * 표시 이력과 미확인 상태는 별개다. 종료 예약은 부모가 가져 화면 전환에도 끊기지 않는다. */
function AlertCard({
  alert,
  paused,
  onDismiss,
}: {
  alert: InAppAlert;
  paused: boolean;
  onDismiss: (id: string, delayMs: number) => void;
}) {
  const router = useRouter();
  const [motion, setMotion] = useState<Motion>("enter");
  const [dragX, setDragX] = useState(0);
  const [pointerActive, setPointerActive] = useState(false);
  const startRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const gestureRef = useRef<"tap" | "swiped" | null>(null);
  const endingRef = useRef(false);
  const { id, href } = alert;

  const end = useCallback((reason: EndReason) => {
    if (endingRef.current) return;
    endingRef.current = true;
    if (reason === "tap") {
      onDismiss(id, 0); // 경로 전환으로 카드가 먼저 unmount 되어도 종료가 유실되지 않는다
      router.push(href);
      return;
    }
    setMotion(reason === "timeout" ? "exit-up" : "exit-right");
    if (reason !== "swipe") setDragX(0);
    onDismiss(id, EXIT_MS);
  }, [href, id, onDismiss, router]);

  useEffect(() => {
    if (motion !== "enter") return;
    const t = window.setTimeout(() => setMotion((m) => m === "enter" ? "idle" : m), ENTER_MS);
    return () => window.clearTimeout(t);
  }, [motion]);

  // 맨 위만 5초. 하단은 앞으로 올라와야 타이머가 시작된다.
  useEffect(() => {
    if (paused || pointerActive || endingRef.current) return;
    const t = window.setTimeout(() => end("timeout"), AUTO_HIDE_MS);
    return () => window.clearTimeout(t);
  }, [paused, pointerActive, end]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (endingRef.current || !e.isPrimary || e.button !== 0) return;
    startRef.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    gestureRef.current = null;
    setPointerActive(true);
    setMotion("idle");
    // 링크 바깥으로 손가락/마우스가 나가도 pointerup/cancel을 받아 타이머를 다시 켠다.
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const s = startRef.current;
    if (!s || endingRef.current) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) gestureRef.current = "swiped";
    if (dx > 10 && dx > Math.abs(dy)) {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
      setDragX(dx);
    } else setDragX(0);
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const s = startRef.current;
    if (!s) return;
    startRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setPointerActive(false);
    const result = cancelled ? "none" : classifyGesture({ dx: e.clientX - s.x, dy: e.clientY - s.y, elapsedMs: Date.now() - s.t });
    if (result === "dismiss") {
      gestureRef.current = "swiped";
      setDragX(Math.max(0, e.clientX - s.x));
      end("swipe");
    } else {
      if (result !== "tap" || gestureRef.current === "swiped") gestureRef.current = "swiped";
      else gestureRef.current = "tap";
      setDragX(0);
    }
  };

  const exiting = motion === "exit-up" || motion === "exit-right";
  const motionClass = motion === "enter" ? "animate-alert-banner-in" : motion === "exit-up" ? "animate-alert-banner-out" : motion === "exit-right" ? "animate-alert-banner-out-right" : "";
  const dragStyle = motion === "exit-right"
    ? { "--alert-swipe-from": `${dragX}px` } as CSSProperties
    : motion === "idle" && dragX !== 0 ? { transform: `translateX(${dragX}px)` } : undefined;

  return (
    <div className="alert-stack-row" data-exiting={exiting ? "true" : "false"}>
      <div className="min-h-0 overflow-hidden">
        <div className="px-px pt-px pb-1">
          <div
            className={["pointer-events-auto flex w-full min-h-[48px] touch-pan-y select-none items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm", motionClass].join(" ")}
            style={dragStyle}
            data-alert-id={id}
            data-alert-kind={alert.kind}
            data-alert-target={alert.target}
            data-alert-auto={paused ? "off" : "on"}
          >
            <Link
              href={href}
              className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-2.5 pr-1 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3182F6]"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={(e) => onPointerEnd(e, false)}
              onPointerCancel={(e) => onPointerEnd(e, true)}
              onLostPointerCapture={(e) => onPointerEnd(e, true)}
              onClick={(e) => {
                e.preventDefault();
                const g = gestureRef.current;
                gestureRef.current = null;
                if ((g === "swiped" && e.detail !== 0) || endingRef.current) return;
                end("tap");
              }}
            >
              <span className={["shrink-0", alertTone[alert.kind]].join(" ")}><AlertTargetIcon target={alert.target} /></span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={["truncate text-[12px] font-bold leading-[1.15]", alertTone[alert.kind]].join(" ")} data-alert-title title={alert.title}>
                  {alert.title}
                </span>
                <span className="break-keep text-[11.5px] font-medium leading-[1.2] text-slate-600 [overflow-wrap:anywhere]">{alert.text}</span>
              </span>
            </Link>
            <button type="button" aria-label="알림 닫기" onClick={() => end("close")}
              className="flex w-11 shrink-0 items-center justify-center text-slate-400 outline-none active:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3182F6]">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="h-4 w-4" aria-hidden="true"><path d="m6 6 8 8m0-8-8 8"/></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 렌더러는 표시 순서 앞 3개만 그리고, 맨 위에만 자동 타이머를 준다. */
export function InAppAlertStack({ alerts, onDismiss }: {
  alerts: readonly InAppAlert[];
  onDismiss: (id: string, delayMs: number) => void;
}) {
  return (
    <div data-alert-stack className="w-full max-w-[430px]" role="status" aria-live="polite">
      {visibleAlerts(alerts).map((card, index) => (
        <AlertCard key={card.id} alert={card} paused={index !== 0} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

/**
 * 실제 헤더 아래 기준선 — [data-alert-anchor](PageHeader·홈 상단)의 화면상 하단.
 * 고정 높이를 가정하지 않고 스크롤·크기 변경·화면 전환 때 다시 잰다. 없으면 3.5rem.
 */
function useHeaderBottom(pathname: string, active: boolean): string | null {
  // null = 아직 측정 전 — 이때는 카드를 그리지 않아 버튼 위로 잠시 나타나는 일이 없다
  const [measured, setMeasured] = useState<{ path: string; top: string } | null>(null);
  const setTop = (v: string | null) => setMeasured(v === null ? null : { path: pathname, top: v });
  useEffect(() => {
    if (!active) {
      setTop(null);
      return;
    }
    let raf = 0;
    const measure = () => {
      raf = 0;
      let bottom = 0;
      let found = false;
      document.querySelectorAll<HTMLElement>("[data-alert-anchor]").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.height <= 0 || r.bottom <= 0 || r.top >= window.innerHeight) return;
        found = true;
        bottom = Math.max(bottom, r.bottom);
      });
      // 못 찾으면 safe-area + 기본 헤더 높이(3.5rem) 모두 반영
      const next = found
        ? `calc(max(env(safe-area-inset-top, 0px), ${Math.round(bottom)}px) + 4px)`
        : "calc(env(safe-area-inset-top, 0px) + 3.5rem + 4px)";
      setMeasured((p) => (p && p.path === pathname && p.top === next ? p : { path: pathname, top: next }));
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };
    setTop(null);
    schedule();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    document.querySelectorAll("[data-alert-anchor]").forEach((el) => ro?.observe(el));
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, { capture: true });
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, active]);
  // 다른 경로에서 잰 값은 쓰지 않는다 — 화면 전환 직후엔 다시 잴 때까지 null
  return active && measured && measured.path === pathname ? measured.top : null;
}

/** 계정 하나의 알림 큐 — 계정이 바뀌면(key) 통째로 새로 시작해 이전 계정 알림이 섞이지 않는다 */
function AlertQueueHost({ uid }: { uid: string }) {
  const pathname = usePathname();
  const team = useSyncExternalStore(subscribeTeamAlerts, getTeamAlertsSnapshot, getTeamAlertsSnapshot);
  const external = useExternalAlertState();
  const chatEvents = useUnreadEvents();
  const namesSnap = useSyncExternalStore(subscribeCounterpartNames, getCounterpartNamesRaw, getCounterpartNamesRaw);
  const visible = useDocumentVisible();
  const [queue, setQueue] = useState<InAppAlert[]>([]);
  const historyRef = useRef<ShownHistory | null>(null);
  // 앞 카드가 끝날 때마다 올려 한도(MAX_QUEUE) 밖에 있던 대기 후보를 다시 합류시킨다
  const [refill, setRefill] = useState(0);

  const getHistory = useCallback((): ShownHistory => {
    if (historyRef.current === null) historyRef.current = loadShownHistory(uid);
    return historyRef.current;
  }, [uid]);

  const candidates = useMemo(() => {
    // 현재 계정으로 초기화된 팀 알림 상태만 후보로 쓴다(계정 전환 직후 이전 상태 차단)
    const teamForUser =
      getTeamAlertsOwner() === uid
        ? team
        : { ...team, matchSeeded: false, newMatchSeeded: false, shareSeeded: { customers: false, properties: false, navi: false } };
    // 현재 계정의 표시용 상대 업체명만(다른 계정 값은 빈 값)
    const names = uid && namesSnap.uid === uid ? namesSnap : undefined;
    return buildInAppCandidates({ team: teamForUser, external, chatEvents, now: Date.now(), names });
  }, [team, external, chatEvents, uid, namesSnap]);

  // 후보 → 큐 합류(이미 보여 준 알림 제외, 사라진 대기 알림 제거) + 이력 정리
  useEffect(() => {
    const history = getHistory();
    setQueue((q) => {
      const shown = new Set(Object.keys(getHistory()));
      return mergeQueue(q, candidates, shown, new Set(visibleAlerts(q).map((a) => a.id)));
    });
    const pruned = pruneHistory(history, new Set(candidates.map((c) => c.id)), Date.now());
    if (pruned !== history) {
      historyRef.current = pruned;
      saveShownHistory(uid, pruned);
    }
  }, [candidates, getHistory, uid, refill]);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const hidden = alertsHiddenOnPath(pathname);
  const cards = useMemo(() => visibleAlerts(queue), [queue]);
  const eligible = mounted && !hidden && visible;
  const top = useHeaderBottom(pathname, cards.length > 0 && eligible);

  // 실제 화면에 그려진 앞 3개만 표시 이력에 기록. 대기 카드는 아직 미표시다.
  useEffect(() => {
    if (!canRecordShown({ hasHead: cards.length > 0, mounted, hiddenPath: hidden, docVisible: visible, headerMeasured: top !== null })) return;
    const history = getHistory();
    let next = history;
    for (const card of cards) next = recordShown(next, card.id, Date.now());
    if (next !== history) {
      historyRef.current = next;
      saveShownHistory(uid, next);
    }
  }, [cards, mounted, hidden, visible, top, getHistory, uid]);

  const queueRef = useRef(queue);
  queueRef.current = queue;
  const pendingTimers = useRef(new Map<string, number>());

  const finish = useCallback((id: string) => {
    const timer = pendingTimers.current.get(id);
    if (timer !== undefined) window.clearTimeout(timer);
    pendingTimers.current.delete(id);
    const target = queueRef.current.find((a) => a.id === id);
    if (!target) return;
    queueRef.current = dismissAlert(queueRef.current, id);
    // 표시한 그 카드에 포함된 채팅 증가 사건만 소비 — 읽음/미확인 상태 자체는 바꾸지 않는다.
    if (target.eventIds?.length) consumeUnreadEvents(uid, target.eventIds);
    setQueue((q) => dismissAlert(q, id));
    setRefill((n) => n + 1);
  }, [uid]);

  const onDismiss = useCallback((id: string, delayMs: number) => {
    if (pendingTimers.current.has(id) || !queueRef.current.some((a) => a.id === id)) return;
    // 실제 보이는 카드의 탭/닫기와 표시 effect가 겹쳐도 중복 표시하지 않는다.
    const history = getHistory();
    const next = recordShown(history, id, Date.now());
    if (next !== history) {
      historyRef.current = next;
      saveShownHistory(uid, next);
    }
    if (delayMs === 0) finish(id);
    else pendingTimers.current.set(id, window.setTimeout(() => finish(id), delayMs));
  }, [finish, getHistory, uid]);

  useEffect(() => {
    const timers = pendingTimers.current;
    return () => { for (const timer of timers.values()) window.clearTimeout(timer); timers.clear(); };
  }, []);

  // 관리자/로그인 등의 숨김 경로에서 이미 표시한 알림만 정리한다. 대기 건은 유지.
  useEffect(() => {
    if (!hidden) return;
    const history = getHistory();
    for (const card of cards) {
      if (Object.prototype.hasOwnProperty.call(history, card.id)) finish(card.id);
    }
  }, [hidden, cards, getHistory, finish]);

  if (!eligible || cards.length === 0 || top === null) return null;

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 z-[80] flex justify-center px-3" style={{ top }}>
      <InAppAlertStack alerts={cards} onDismiss={onDismiss} />
    </div>,
    document.body
  );
}

/** 앱 내부 알림 — 현재 로그인 계정의 도착 순서대로 최대 3장, 맨 위 자동 종료 및 우측 스와이프 */
export function AlertBanner() {
  const uid = useAuthUserId();
  if (!uid) return null;
  return <AlertQueueHost key={uid} uid={uid} />;
}
