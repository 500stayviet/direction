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
  dismissHead,
  loadShownHistory,
  mergeQueue,
  pruneHistory,
  recordShown,
  saveShownHistory,
  type InAppAlert,
  type ShownHistory,
} from "@/lib/inAppAlerts";
import { consumeUnreadEvents } from "@/lib/inquiryUnread";
import { getCounterpartNamesRaw, subscribeCounterpartNames } from "@/lib/counterpartNames";
import { getTeamAlertsOwner, getTeamAlertsSnapshot, subscribeTeamAlerts } from "@/lib/teamAlerts";

const EXIT_MS = 220;
const ENTER_MS = 320;

type Motion = "enter" | "idle" | "exit";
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

/**
 * 앱 내부 알림 카드 한 장 — 알림 하나(= 한 개의 정확한 링크)만 담당한다.
 * 탭: 이 카드의 링크로만 이동 / 위로 쓸기·닫기·5초: 표시만 끝(읽음·미확인·배지는 그대로).
 */
function AlertCard({
  alert,
  position,
  total,
  paused,
  onEnd,
}: {
  alert: InAppAlert;
  position: number;
  total: number;
  paused: boolean;
  onEnd: (id: string) => void;
}) {
  const router = useRouter();
  const [motion, setMotion] = useState<Motion>("enter");
  const [dragY, setDragY] = useState(0);
  const startRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const dyRef = useRef(0);
  const dxRef = useRef(0);
  const gestureRef = useRef<"tap" | "swiped" | null>(null);
  const endingRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const { id, href } = alert;

  const end = useCallback(
    (reason: EndReason) => {
      if (endingRef.current) return;
      endingRef.current = true;
      setMotion("exit");
      setDragY(0);
      if (reason === "tap") router.push(href); // 이 카드의 링크만
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        onEnd(id);
      }, EXIT_MS);
    },
    [href, id, onEnd, router]
  );

  // 타이머 정리 — 카드가 사라지면 남은 타이머를 모두 끊는다
  useEffect(
    () => () => {
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
    },
    []
  );

  useEffect(() => {
    if (motion !== "enter") return;
    const t = window.setTimeout(() => setMotion((m) => (m === "enter" ? "idle" : m)), ENTER_MS);
    return () => window.clearTimeout(t);
  }, [motion]);

  // 5초 자동 종료 — 화면이 가려져 있으면(탭 숨김) 세지 않고, 다시 보이면 처음부터
  useEffect(() => {
    if (paused || endingRef.current) return;
    const t = window.setTimeout(() => end("timeout"), AUTO_HIDE_MS);
    return () => window.clearTimeout(t);
  }, [paused, end]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (endingRef.current) return;
    startRef.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    dyRef.current = 0;
    dxRef.current = 0;
    gestureRef.current = null;
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const s = startRef.current;
    if (!s || endingRef.current) return;
    const dy = Math.min(0, e.clientY - s.y);
    const dx = e.clientX - s.x;
    dyRef.current = dy;
    dxRef.current = dx;
    // 가로가 우세한 움직임은 쓸기로 보지 않는다(드래그 이동·캡처 없음)
    if (Math.abs(dx) > Math.abs(e.clientY - s.y) && Math.abs(dx) > 10) {
      gestureRef.current = "swiped";
      setDragY(0);
      return;
    }
    if (Math.abs(dy) > 10) {
      gestureRef.current = "swiped";
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDragY(dy);
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const s = startRef.current;
    if (!s) return;
    startRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const result = cancelled ? "none" : classifyGesture({ dy: dyRef.current, dx: dxRef.current, elapsedMs: Date.now() - s.t });
    dyRef.current = 0;
    dxRef.current = 0;
    setDragY(0);
    if (result === "dismiss") {
      gestureRef.current = "swiped";
      end("swipe");
    } else if (result === "tap") {
      gestureRef.current = "tap";
    } else {
      gestureRef.current = "swiped"; // 끌다 놓음 — 이동하지 않는다
    }
  };

  const motionClass = motion === "enter" ? "animate-alert-banner-in" : motion === "exit" ? "animate-alert-banner-out" : "";
  const dragStyle = motion === "idle" && dragY !== 0 ? { transform: `translateY(${dragY}px)` } : undefined;

  return (
    <div
      className={["pointer-events-auto flex w-full max-w-[430px] touch-none select-none items-stretch overflow-hidden rounded-2xl bg-[#3182F6] shadow-[0_12px_32px_rgba(15,23,42,0.28)] ring-1 ring-black/5", motionClass].join(" ")}
      style={dragStyle}
      data-alert-id={id}
      data-alert-kind={alert.kind}
    >
      <Link
        href={href}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2.5 pl-3.5 pr-1 text-[13px] font-bold leading-snug text-white"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => onPointerEnd(e, false)}
        onPointerCancel={(e) => onPointerEnd(e, true)}
        onClick={(e) => {
          e.preventDefault();
          // 쓸어 올리거나 끌다 놓은 뒤의 click 은 이동하지 않는다(키보드 click 은 제스처 없음 → 이동)
          const g = gestureRef.current;
          gestureRef.current = null;
          if (g === "swiped") return;
          end("tap");
        }}
      >
        <span className="shrink-0 text-[15px]" aria-hidden>
          🔔
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[12px] font-semibold text-white/85" data-alert-title>
            {alert.title}
          </span>
          <span className="break-keep">{alert.text}</span>
        </span>
        {total > 1 ? (
          <span className="shrink-0 rounded-full bg-white/20 px-1.5 text-[11px] font-semibold tabular-nums" aria-label={`${total}건 중 ${position}번째`}>
            {position}/{total}
          </span>
        ) : null}
      </Link>
      <button
        type="button"
        aria-label="알림 닫기"
        onClick={() => end("close")}
        className="flex w-11 shrink-0 items-center justify-center text-[15px] text-white/90 active:bg-white/10"
      >
        <span aria-hidden>✕</span>
      </button>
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
        ? `calc(max(env(safe-area-inset-top, 0px), ${Math.round(bottom)}px) + 8px)`
        : "calc(env(safe-area-inset-top, 0px) + 3.5rem + 8px)";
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
      const shown = new Set(Object.keys(history));
      if (q[0]) shown.delete(q[0].id); // 지금 표시 중인 카드는 유지
      return mergeQueue(q, candidates, shown);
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
  const head = queue[0] ?? null;
  // 마운트 전·가려진 화면·숨김 경로에서는 표시하지도, 표시 이력을 남기지도 않는다
  const eligible = mounted && !hidden && visible;
  const top = useHeaderBottom(pathname, Boolean(head) && eligible);

  // 한 묶음(큐가 비기 전까지)의 순번 — 1/2 → 2/2 로 일관되게
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (queue.length === 0) setDone(0);
  }, [queue.length]);

  // 실제로 카드가 화면에 표시되는 순간 이력에 기록한다(대기 중·가려진 알림은 소비하지 않는다)
  const headId = head?.id ?? null;
  useEffect(() => {
    if (!canRecordShown({ hasHead: Boolean(headId), mounted, hiddenPath: hidden, docVisible: visible, headerMeasured: top !== null }) || !headId) return;
    const history = getHistory();
    const next = recordShown(history, headId, Date.now());
    if (next !== history) {
      historyRef.current = next;
      saveShownHistory(uid, next);
    }
  }, [headId, mounted, hidden, visible, top, getHistory, uid]);

  const queueRef = useRef(queue);
  queueRef.current = queue;
  const onEnd = useCallback(
    (id: string) => {
      const done = queueRef.current[0];
      // 끝낸 채팅 카드의 사건만 소비한다(그 뒤 생긴 새 사건은 남아 다음 카드가 된다)
      if (done && done.id === id && done.eventIds?.length) consumeUnreadEvents(uid, done.eventIds);
      setQueue((q) => dismissHead(q, id));
      setDone((n) => n + 1);
      setRefill((n) => n + 1);
    },
    [uid]
  );

  // 이미 표시한 카드가 숨김 경로 진입으로 사라졌다면 끝난 것으로 정리한다(돌아와도 재표시 금지).
  // 아직 표시하지 않은 대기 건은 그대로 둔다.
  const headIdForHidden = head?.id ?? null;
  useEffect(() => {
    if (!hidden || !headIdForHidden) return;
    if (Object.prototype.hasOwnProperty.call(getHistory(), headIdForHidden)) onEnd(headIdForHidden);
  }, [hidden, headIdForHidden, getHistory, onEnd]);

  if (!mounted || hidden || !head || top === null) return null;

  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-0 z-[80] flex justify-center px-4"
      style={{ top }}
      role="status"
      aria-live="polite"
    >
      <AlertCard key={head.id} alert={head} position={done + 1} total={done + queue.length} paused={!eligible} onEnd={onEnd} />
    </div>,
    document.body
  );
}

/** 앱 내부 알림 — 로그인한 계정의 알림만, 한 번에 한 장씩 위에서 내려왔다 5초·쓸기·닫기로 올라간다 */
export function AlertBanner() {
  const uid = useAuthUserId();
  if (!uid) return null;
  return <AlertQueueHost key={uid} uid={uid} />;
}
