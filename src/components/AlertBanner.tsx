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
import { canAdmitExternalBanner, externalBannerCandidates, markExternalPairSeenNow } from "@/lib/externalMatchAlerts";
import { parseExternalEventKey } from "@/lib/externalMatchAck";
import { useUnreadEvents } from "@/components/InquiryUnreadSync";
import {
  AUTO_HIDE_MS,
  ALERT_STACK_TOP,
  EMPTY_ALERT_ADMISSION,
  admittedAlerts,
  admitNextAlert,
  nextAlertAdmission,
  alertsHiddenOnPath,
  buildInAppCandidates,
  canRecordShown,
  classifyGesture,
  alertSwipeDirection,
  TAP_SLOP_PX,
  type AlertSwipeDirection,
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
import { loadUnread } from "@/lib/inquiryClient";
import { reserveChatBatch } from "@/lib/chatAck";
import { consumeUnreadEvents, getUnreadEvents, requestUnreadRefresh } from "@/lib/inquiryUnread";
import { isShareHistoryAbsent } from "@/lib/alertSyncGate";
import { useTeamPropertyPairs } from "@/components/TeamAlertsSync";
import { isEntityServerVerified, peekCustomers, peekProperties, peekSchedules, subscribeEntityCache } from "@/lib/entityCache";
import { legacyShownBannerKeys } from "@/lib/matchBannerHistory";
import {
  claimMatchBanner,
  retryMatchBanner,
  readMatchBannerShown,
  isUiPrefsReady,
  seedMatchBannerShown,
  subscribeMatchBanner,
  subscribeUiPrefsReady,
  type MatchBannerClaim,
} from "@/lib/userUiPrefs";
import { getCounterpartNamesRaw, subscribeCounterpartNames } from "@/lib/counterpartNames";
import {
  confirmShareEvent,
  getShareBannerEvents,
  getShareClaimMeta,
  getTeamAlertsOwner,
  getTeamAlertsSnapshot,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";
import {
  bannerClaimKey,
  claimServerBanner,
  createClaimErrorTracker,
  decideClaimRetry,
  pruneClaimErrorTracker,
  trackerForEpoch,
  type ClaimErrorTracker,
  type ServerClaimResult,
} from "@/lib/inAppBannerClaim";
import { hasShownShare } from "@/lib/shareAck";
import { getAuthEpoch } from "@/lib/auth";
import { emitAlertEnd, type AlertEndReason, type InternalAckKind } from "@/lib/alertAcknowledgements";
import { useDeviceMatchBanners } from "@/hooks/useDeviceMatchBanners";
import { decideInternalAdmission, hasLocalShownForPair, isInternalAckCard } from "@/lib/internalMatchAck";
import {
  confirmInternalMatchCard,
  deviceEventKeyOf,
  getDeviceHistory,
  getInternalAckSync,
  isInternalAckReady,
  isInternalPairAcknowledged,
  subscribeDeviceHistory,
} from "@/lib/matchDeviceSync";

const CLAIM_RETRY_MS = 5_000;
/** 다른 탭이 입장 중이라 예약하지 못했을 때 다시 시도하는 간격 */
const D1_BUSY_RETRY_MS = 500;

/**
 * D1~D3 매칭·공유 입장 제어 — 기기별 예약·확정과 서버 확인을 쓴다.
 * 이 객체가 null 이면(D1 꺼짐: 기본·운영) 기존 선점 경로가 그대로 동작한다.
 */
type DeviceAdmissionControl = {
  isCard: (alert: InAppAlert) => boolean;
  /** drop: 표시하지 않고 거둔다 / wait: 서버와 맞춘 뒤 다시 판단 / proceed: 예약·입장 진행 */
  check: (alert: InAppAlert) => "drop" | "wait" | "proceed";
  reserve: (alert: InAppAlert) => Promise<"reserved" | "shown" | "busy">;
  release: (alert: InAppAlert) => void;
};

/** 선점 판정 결과 — recovered: 선점 오류 뒤 같은 사건의 재시도에서 유효한 lost 를 받아 이 기기에서도 한 번 표시 */
type BannerClaimOutcome = MatchBannerClaim | "recovered";

/** 같은 사건 키 — 채팅·공유는 선점 요청 키(방·위치·메시지 / 종류·소유자·항목·세대), 매칭은 pair:/ext: 키 */
function claimEventKey(alert: InAppAlert): string | null {
  if (alert.serverClaim) return bannerClaimKey(alert.serverClaim);
  return alert.bannerKey ? `match|${alert.bannerKey}` : null;
}
const EXIT_MS = 240;
const ENTER_MS = 320;

type Motion = "enter" | "idle" | "exit-up" | "exit-right" | "exit-left";
type EndReason = AlertEndReason;
/** 카드 종료 알림 — 사유(수동/자동 구분용)는 선택 인자라 기존 호출부·구현은 그대로 동작한다 */
type DismissHandler = (id: string, delayMs: number, reason?: AlertEndReason) => void;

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

/** 하나의 정확한 링크. 맨 위 5초 종료는 위로, 좌·우·위 쓸기/닫기는 해당 카드만.
 * 표시 이력과 미확인 상태는 별개다. 종료 예약은 부모가 가져 화면 전환에도 끊기지 않는다. */
function AlertCard({
  alert,
  paused,
  onDismiss,
}: {
  alert: InAppAlert;
  paused: boolean;
  onDismiss: DismissHandler;
}) {
  const router = useRouter();
  const [motion, setMotion] = useState<Motion>("enter");
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [pointerActive, setPointerActive] = useState(false);
  const startRef = useRef<{ x: number; y: number; t: number; pointerId: number } | null>(null);
  const gestureRef = useRef<"tap" | "swiped" | null>(null);
  const endingRef = useRef(false);
  const { id, href } = alert;

  const end = useCallback((reason: EndReason, direction?: AlertSwipeDirection) => {
    if (endingRef.current) return;
    endingRef.current = true;
    if (reason === "tap") {
      onDismiss(id, 0, reason); // 경로 전환으로 카드가 먼저 unmount 되어도 종료가 유실되지 않는다
      router.push(href);
      return;
    }
    setMotion(reason === "timeout" || direction === "up" ? "exit-up" : direction === "left" ? "exit-left" : "exit-right");
    if (reason !== "swipe") setDrag({ x: 0, y: 0 });
    onDismiss(id, EXIT_MS, reason);
  }, [href, id, onDismiss, router]);

  useEffect(() => {
    if (motion !== "enter") return;
    const t = window.setTimeout(() => setMotion((m) => m === "enter" ? "idle" : m), ENTER_MS);
    return () => window.clearTimeout(t);
  }, [motion]);

  // 맨 위만 5초. 하단은 앞으로 올라와야 타이머가 시작된다.
  useEffect(() => {
    if (paused || pointerActive || endingRef.current) return;
    const t = window.setTimeout(() => {
      if (document.visibilityState === "visible") end("timeout");
    }, AUTO_HIDE_MS);
    return () => window.clearTimeout(t);
  }, [paused, pointerActive, end]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (endingRef.current || startRef.current || !e.isPrimary || e.button !== 0) return;
    startRef.current = { x: e.clientX, y: e.clientY, t: Date.now(), pointerId: e.pointerId };
    gestureRef.current = null;
    setPointerActive(true);
    setMotion("idle");
    // 링크 바깥으로 손가락/마우스가 나가도 pointerup/cancel을 받아 타이머를 다시 켠다.
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const s = startRef.current;
    if (!s || s.pointerId !== e.pointerId || endingRef.current) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    const moved = Math.abs(dx) > TAP_SLOP_PX || Math.abs(dy) > TAP_SLOP_PX;
    if (moved) gestureRef.current = "swiped";
    const direction = moved ? alertSwipeDirection(dx, dy) : null;
    setDrag(direction === "up" ? { x: 0, y: dy } : direction ? { x: dx, y: 0 } : { x: 0, y: 0 });
  };

  const onPointerEnd = (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const s = startRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    startRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setPointerActive(false);
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    const result = cancelled ? "none" : classifyGesture({ dx, dy, elapsedMs: Date.now() - s.t });
    const direction = alertSwipeDirection(dx, dy);
    if (result === "dismiss" && direction) {
      gestureRef.current = "swiped";
      setDrag(direction === "up" ? { x: 0, y: dy } : { x: dx, y: 0 });
      end("swipe", direction);
    } else {
      if (result !== "tap" || gestureRef.current === "swiped") gestureRef.current = "swiped";
      else gestureRef.current = "tap";
      setDrag({ x: 0, y: 0 });
    }
  };

  const exiting = motion.startsWith("exit-");
  const motionClass = motion === "enter" ? "animate-alert-banner-in" : motion === "exit-up" ? "animate-alert-banner-out" : motion === "exit-left" ? "animate-alert-banner-out-left" : motion === "exit-right" ? "animate-alert-banner-out-right" : "";
  const dragStyle = exiting
    ? { "--alert-swipe-from": `${drag.x}px`, "--alert-swipe-y": `${drag.y}px` } as CSSProperties
    : motion === "idle" && (drag.x !== 0 || drag.y !== 0) ? { transform: `translate(${drag.x}px, ${drag.y}px)` } : undefined;
  const pointerHandlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => onPointerEnd(e, false),
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => onPointerEnd(e, true),
    onLostPointerCapture: (e: ReactPointerEvent<HTMLElement>) => onPointerEnd(e, true),
    onDragStart: (e: React.DragEvent<HTMLElement>) => e.preventDefault(),
    // 키보드 조작은 이전 드래그 상태의 영향을 받지 않는다.
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => { if (e.key === "Enter" || e.key === " ") gestureRef.current = null; },
  };
  const clickAllowed = () => {
    const g = gestureRef.current;
    gestureRef.current = null;
    return g !== "swiped" && !endingRef.current;
  };

  return (
    <div className="alert-stack-row" data-exiting={exiting ? "true" : "false"}>
      <div className="min-h-0 overflow-hidden">
        <div className="px-px pt-px pb-1">
          <div
            className={["pointer-events-auto flex w-full min-h-[48px] touch-none select-none items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm", motionClass].join(" ")}
            style={dragStyle}
            data-alert-id={id}
            data-alert-kind={alert.kind}
            data-alert-target={alert.target}
            data-alert-auto={paused ? "off" : "on"}
          >
            <Link
              href={href}
              className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-2.5 pr-1 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3182F6]"
              {...pointerHandlers}
              onClick={(e) => {
                e.preventDefault();
                if (clickAllowed()) end("tap");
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
            <button type="button" aria-label="알림 닫기" {...pointerHandlers} onClick={() => { if (clickAllowed()) end("close"); }}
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
export function InAppAlertStack({ alerts, onDismiss, paused = false }: {
  alerts: readonly InAppAlert[];
  onDismiss: DismissHandler;
  /** 백그라운드 탭에서 새 입장 및 자동 종료를 중지한다. */
  paused?: boolean;
}) {
  return (
    <div data-alert-stack className="w-full max-w-[430px]" role="status" aria-live="polite">
      {visibleAlerts(alerts).map((card, index) => (
        <AlertCard key={card.id} alert={card} paused={paused || index !== 0} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

/** 실제 입장 예약은 화면 경로가 아닌 활성 상태와 큐에만 묶는다.
 * 보통 페이지 전환에는 입장/자동 종료 중인 기존 카드를 그대로 유지한다.
 */
function useAlertAdmission(
  queue: readonly InAppAlert[],
  eligible: boolean,
  matchReady: boolean,
  claim: (alert: InAppAlert) => Promise<BannerClaimOutcome>,
  onLost: (id: string) => void,
  onDefer: (id: string) => void,
  /** 오류 뒤 복구 카드의 입장 직전 최종 검사(후보 유효·미표시·같은 인증 세대) */
  canAdmitRecovered: (alert: InAppAlert) => boolean,
  /** D1·D2 매칭 입장 제어 — null 이면 기존 경로 그대로 */
  d1: DeviceAdmissionControl | null,
  /** D1 서버 확인 동기화 준비 여부 — 바뀌면 대기 중인 입장 판단을 다시 한다 */
  d1Ready: boolean
): InAppAlert[] {
  const [admission, setAdmission] = useState(EMPTY_ALERT_ADMISSION);
  const [tick, setTick] = useState(0);
  const latestRef = useRef({ queue, eligible, admission, matchReady });
  latestRef.current = { queue, eligible, admission, matchReady };
  const callbacksRef = useRef({ claim, onLost, onDefer, canAdmitRecovered, d1 });
  callbacksRef.current = { claim, onLost, onDefer, canAdmitRecovered, d1 };
  /** D1: 이 기기에서 예약에 성공했지만 아직 입장하지 못한 카드 — 숨김·큐 이탈·계정 변경 때 예약을 풀어 준다 */
  const reservedRef = useRef(new Map<string, InAppAlert>());
  const d1Active = d1 !== null;
  /** 오류 뒤 재시도에서 lost 를 받아 복구 표시하기로 한 ID — 입장 직전에 다시 검사한다 */
  const recoveredRef = useRef(new Set<string>());
  const aliveRef = useRef(true);
  /** 선점 요청 중인 ID(중복 요청 방지) / 선점에 성공했지만 아직 입장하지 못한 ID / 오류 후 재시도 가능 시각 */
  const claimingRef = useRef(new Set<string>());
  const wonRef = useRef(new Set<string>());
  const cooldownRef = useRef(new Map<string, number>());
  useEffect(() => {
    aliveRef.current = true;
    const reserved = reservedRef.current;
    return () => {
      aliveRef.current = false;
      // 마운트가 끝나면(계정 전환·로그아웃 포함) 잡고 있던 예약을 풀어 다른 탭이 기다리지 않게 한다
      for (const card of reserved.values()) callbacksRef.current.d1?.release(card);
      reserved.clear();
    };
  }, []);

  // 후보가 큐에서 사라졌거나 인증 세대가 바뀌면 승리·복구·재시도 대기 상태를 남기지 않는다
  const epochRef = useRef(getAuthEpoch());
  useEffect(() => {
    const epoch = getAuthEpoch();
    const changed = epochRef.current !== epoch;
    epochRef.current = epoch;
    const ids = new Set(queue.map((a) => a.id));
    for (const set of [wonRef.current, recoveredRef.current]) {
      for (const id of [...set]) if (changed || !ids.has(id)) set.delete(id);
    }
    for (const id of [...cooldownRef.current.keys()]) if (changed || !ids.has(id)) cooldownRef.current.delete(id);
    // 후보가 사라진 예약(다른 기기의 확인·읽음·해제)은 표시 이력을 만들지 않고 풀어 준다
    for (const [id, card] of [...reservedRef.current]) {
      if (changed || !ids.has(id)) {
        reservedRef.current.delete(id);
        callbacksRef.current.d1?.release(card);
      }
    }
  }, [queue, tick]);

  // 화면이 가려지거나 입장할 수 없는 동안에는 예약을 쥐고 있지 않는다(다른 탭이 입장할 수 있게)
  useEffect(() => {
    if (eligible) return;
    // DOM 확정 직전 가려진 채팅 카드는 복귀 후 최신 미읽음 검증과 예약을 다시 거친다.
    const chat = latestRef.current.queue.filter(c => c.chatKeys && latestRef.current.admission.ids.includes(c.id));
    if (chat.length) {
      for (const card of chat) callbacksRef.current.d1?.release(card);
      setAdmission(prev => ({ ...prev, ids: prev.ids.filter(id => !chat.some(c => c.id === id)) }));
    }
    for (const card of reservedRef.current.values()) callbacksRef.current.d1?.release(card);
    reservedRef.current.clear();
  }, [eligible]);

  // 같은 프로필의 다른 탭이 표시를 확정하거나 예약을 풀면 대기 중인 입장 판단을 다시 한다
  useEffect(() => {
    if (!d1Active) return;
    return subscribeDeviceHistory(() => { if (aliveRef.current) setTick((n) => n + 1); });
  }, [d1Active]);

  useEffect(() => {
    if (queue.length === 0) {
      setAdmission(EMPTY_ALERT_ADMISSION);
      return;
    }
    const next = nextAlertAdmission(queue, admission, performance.now(), eligible);
    if (!next) return;
    let timer: number;
    const showNext = () => {
      // 타이머를 기다리는 사이 숨김/계정 변경/큐 변경이 일어나도 대기 건을 소비하지 않는다.
      const latest = latestRef.current;
      if (!latest.eligible || document.visibilityState !== "visible") return;
      const now = performance.now();
      const due = nextAlertAdmission(latest.queue, latest.admission, now, true);
      if (!due) return;
      if (due.delayMs > 0) {
        timer = window.setTimeout(showNext, due.delayMs);
        return;
      }
      const card = latest.queue.find((a) => a.id === due.id);
      const ctl = callbacksRef.current.d1;
      if (card && ctl?.isCard(card)) {
        // 내부·협업 매칭과 팀 공유는 확인 동기화 → 기기 예약 → 입장 직전 재확인 → 입장 후 확정 순서로 처리한다.
        if (!reservedRef.current.has(card.id)) {
          const verdict = ctl.check(card);
          if (verdict === "wait") return; // 서버와 맞추기 전·복귀 중 — 준비되면 effect 가 다시 판단한다(오래된 입장 차단)
          if (verdict === "drop") {
            callbacksRef.current.onLost(card.id);
            return;
          }
          const wait = (cooldownRef.current.get(card.id) ?? 0) - Date.now();
          if (wait > 0) {
            timer = window.setTimeout(showNext, wait);
            return;
          }
          if (claimingRef.current.has(card.id)) return;
          claimingRef.current.add(card.id);
          const target = card;
          void ctl.reserve(target).then((result) => {
            claimingRef.current.delete(target.id);
            if (!aliveRef.current) {
              if (result === "reserved") ctl.release(target);
              return;
            }
            if (result === "reserved") {
              if (latestRef.current.eligible && latestRef.current.queue.some((a) => a.id === target.id)) reservedRef.current.set(target.id, target);
              else ctl.release(target);
            } else if (result === "shown") {
              // 이 기기에서 이미 표시함(다른 탭 포함) — 표시 이력·확인은 만들지 않고 거둔다
              callbacksRef.current.onLost(target.id);
            } else {
              // 다른 탭이 입장 중 — 잠시 뒤 다시 시도(그 탭이 확정하면 shown, 해제하면 예약 가능)
              cooldownRef.current.set(target.id, Date.now() + D1_BUSY_RETRY_MS);
              window.setTimeout(() => { if (aliveRef.current) setTick((n) => n + 1); }, D1_BUSY_RETRY_MS);
            }
            setTick((n) => n + 1);
          });
          return;
        }
        // 예약을 쥔 상태 — 입장 직전에 후보·확인·준비 상태를 한 번 더 확인한다
        reservedRef.current.delete(card.id);
        const finalVerdict = ctl.check(card);
        if (finalVerdict !== "proceed") {
          ctl.release(card);
          if (finalVerdict === "drop") callbacksRef.current.onLost(card.id);
          return;
        }
        setAdmission((prev) => admitNextAlert(latest.queue, prev, due.id, now));
        return;
      }
      if (card?.bannerKey && !latest.matchReady) return;
      if ((card?.bannerKey || card?.serverClaim) && !wonRef.current.has(card.id)) {
        // 매칭·공유·채팅(세대/위치가 있는 건)은 실제 입장 직전에 계정 단위로 선점한 승자만 표시한다(대기 건은 선점하지 않는다).
        const wait = (cooldownRef.current.get(card.id) ?? 0) - Date.now();
        if (wait > 0) {
          timer = window.setTimeout(showNext, wait);
          return;
        }
        if (claimingRef.current.has(card.id)) return;
        claimingRef.current.add(card.id);
        const id = card.id;
        void callbacksRef.current.claim(card).then((result) => {
          claimingRef.current.delete(id);
          if (!aliveRef.current) return;
          if (result === "won" || result === "recovered") {
            // 응답을 기다리는 사이 후보가 사라졌다면(읽음·해제·새 세대로 교체) 이 승리는 쓰지 않는다 — 새 후보가 자기 선점을 한다
            if (latestRef.current.queue.some((a) => a.id === id)) {
              wonRef.current.add(id);
              if (result === "recovered") recoveredRef.current.add(id);
            }
          } else if (result === "lost") {
            callbacksRef.current.onLost(id);
          } else {
            // 확정하지 못함 — 표시하지 않고 뒤로 미뤄 채팅·공유를 막지 않으며, 잠시 뒤 다시 시도
            cooldownRef.current.set(id, Date.now() + CLAIM_RETRY_MS);
            callbacksRef.current.onDefer(id);
            window.setTimeout(() => { if (aliveRef.current) setTick((n) => n + 1); }, CLAIM_RETRY_MS);
          }
          setTick((n) => n + 1);
        });
        return;
      }
      if (recoveredRef.current.delete(due.id) && card && !callbacksRef.current.canAdmitRecovered(card)) {
        // 응답을 기다리는 사이 후보·인증 세대·표시 여부가 달라졌다 — 되살리지 않고 정리
        wonRef.current.delete(due.id);
        callbacksRef.current.onLost(due.id);
        return;
      }
      wonRef.current.delete(due.id);
      setAdmission((prev) => admitNextAlert(latest.queue, prev, due.id, now));
    };
    timer = window.setTimeout(showNext, next.delayMs);
    return () => window.clearTimeout(timer);
  }, [queue, eligible, admission, tick, matchReady, d1Ready]);

  return useMemo(() => admittedAlerts(queue, admission), [queue, admission]);
}

function isDeviceBanner(card: InAppAlert): boolean {
  return !!card.chatKeys || card.kind === "share" || card.kind === "external" || isInternalAckCard(card);
}

function deviceKey(card: InAppAlert) {
  return !!card.chatKeys || card.kind === "share" || card.kind === "external" ? card.bannerKey : deviceEventKeyOf(card.bannerKey);
}

/** 계정 하나의 알림 큐 — 계정이 바뀌면(key) 통째로 새로 시작해 이전 계정 알림이 섞이지 않는다 */
function AlertQueueHost({ uid }: { uid: string }) {
  const pathname = usePathname();
  const team = useSyncExternalStore(subscribeTeamAlerts, getTeamAlertsSnapshot, getTeamAlertsSnapshot);
  const external = useExternalAlertState();
  const chatEvents = useUnreadEvents();
  const teamPropertyPairs = useTeamPropertyPairs(uid);
  const namesSnap = useSyncExternalStore(subscribeCounterpartNames, getCounterpartNamesRaw, getCounterpartNamesRaw);
  const visible = useDocumentVisible();
  // 내부·협업 매칭과 팀 공유, 채팅은 같은 D1 게이트와 확인 동기화를 사용한다.
  const d1 = useDeviceMatchBanners(uid);
  const d1Ref = useRef(d1);
  d1Ref.current = d1;
  const [queue, setQueue] = useState<InAppAlert[]>([]);
  const historyRef = useRef<ShownHistory | null>(null);
  // 서버 전체 목록 갱신 때 공유 이력 정리를 다시 판단한다(요청을 늘리지 않고 기존 캐시 구독만 사용)
  const cachedCustomers = useSyncExternalStore(subscribeEntityCache, peekCustomers, () => null);
  const cachedProperties = useSyncExternalStore(subscribeEntityCache, peekProperties, () => null);
  const cachedSchedules = useSyncExternalStore(subscribeEntityCache, peekSchedules, () => null);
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
    // 공유 선점 메타(소유자·서버 세대)는 이번 세션 전체 목록 동기화 뒤에만 채워진다 — 현재 계정일 때만 쓴다
    const shareMeta = getTeamAlertsOwner() === uid ? getShareClaimMeta() : undefined;
    const alerts = buildInAppCandidates({
      team: teamForUser, external: d1.active ? externalBannerCandidates(uid, external) : external,
      chatEvents: chatEvents.filter(e => !!e.groupKey === d1.active), now: Date.now(), names, shareMeta, teamPropertyPairs,
      shareEvents: d1.active ? getShareBannerEvents(uid) : undefined,
    });
    // 원격 병합으로 since가 앞당겨져도 표시 중인 같은 쌍의 DOM·타이머는 유지한다.
    return d1.active ? alerts.map((a) => a.kind === "external" && a.bannerKey ? { ...a, id: a.bannerKey } : a) : alerts;
  }, [team, external, chatEvents, uid, namesSnap, teamPropertyPairs, d1.active]);

  // 계정별 매칭 표시 기록(서버 동기화) — 같은 쌍은 최초 1회만 상단에 표시한다
  const bannerShown = useSyncExternalStore(
    subscribeMatchBanner,
    () => readMatchBannerShown(uid),
    () => readMatchBannerShown(uid)
  );

  // 현재 사용자·인증 세대의 첫 서버 설정 병합 완료 여부 — 준비 전에는 매칭(bannerKey) 신규 합류만 보류한다
  const prefsReady = useSyncExternalStore(
    subscribeUiPrefsReady,
    () => isUiPrefsReady(uid),
    () => false
  );

  // 기존 로컬 표시 이력(발생 시각 포함 ID)을 쌍 키로 변환해 재표시를 막는다
  // D1·D2에서는 이 기기의 노출 이력을 로컬에서 직접 승계한다.
  const d1Active = d1.active;
  const d1Ready = d1.ready;
  useEffect(() => {
    if (d1Active) return;
    const seed = legacyShownBannerKeys(getHistory());
    if (Object.keys(seed).length > 0) seedMatchBannerShown(uid, seed);
  }, [getHistory, uid, d1Active]);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const hidden = alertsHiddenOnPath(pathname);
  const eligible = mounted && !hidden && visible;
  // 선점 오류 추적(메모리 전용) — 같은 사건 + 인증 세대별. 탭 간 공유·서버 기록 없음. 큐 재정렬·화면 숨김으로 잊지 않는다.
  const claimTrackRef = useRef<ClaimErrorTracker | null>(null);
  /** 표시 이력과 분리한 세션 내 재합류 억제(첫 lost·거절) — 저장하지 않는다 */
  const suppressedRef = useRef(new Set<string>());
  const candidatesRef = useRef<InAppAlert[]>([]);
  /** 선점·복구가 확정됐지만 아직 입장하지 못한 카드 ID */
  const awaitingAdmitRef = useRef(new Set<string>());
  const claimBanner = useCallback(
    async (alert: InAppAlert): Promise<BannerClaimOutcome> => {
      const eventKey = claimEventKey(alert);
      if (!eventKey) return "won";
      // 설정 준비 대기는 선점 시도가 아니므로 오류로 세지 않는다
      if (!alert.serverClaim && !isUiPrefsReady(uid)) return "error";
      const epoch = getAuthEpoch();
      const tracker = (claimTrackRef.current = trackerForEpoch(claimTrackRef.current ?? createClaimErrorTracker(epoch), epoch));
      const entry = tracker.events.get(eventKey) ?? { errored: false };
      tracker.events.set(eventKey, entry); // 요청 진행 중에도 추적(원격 기록 선도착이 후보를 지우지 않게)
      const erroredBefore = entry.errored;
      let result: ServerClaimResult;
      if (alert.serverClaim) {
        // 공유·채팅 — 서버가 권한·세대/위치를 확인해 승인한다. 오프라인·응답 손실·미적용은 로컬 승인으로 대신하지 않는다.
        result = await claimServerBanner(uid, alert.serverClaim, epoch);
      } else if (erroredBefore) {
        const r = await retryMatchBanner(uid, alert.bannerKey!);
        // 읽음·타 조건의 lost 는 rejected 와 같이 복구하지 않는다
        result = r === "recoverable" ? "lost" : r === "lost" ? "rejected" : r;
      } else {
        result = await claimMatchBanner(uid, alert.bannerKey!);
      }
      // 응답 사이 인증 세대가 바뀌었거나 추적이 폐기됐다면 이전 응답을 쓰지 않는다
      if (getAuthEpoch() !== epoch || claimTrackRef.current !== tracker || tracker.events.get(eventKey) !== entry) {
        return result === "error" || getAuthEpoch() !== epoch ? "error" : "lost";
      }
      const decision = decideClaimRetry(erroredBefore, result);
      if (decision.errored) entry.errored = true;
      else tracker.events.delete(eventKey);
      switch (decision.action) {
        case "admit":
        case "recover":
          // 입장 판정이 끝날 때까지 원격 기록이 먼저 도착해도 이 후보를 병합에서 제거하지 않는다
          awaitingAdmitRef.current.add(alert.id);
          return decision.action === "admit" ? "won" : "recovered";
        case "defer": return "error";
        default: return "lost"; // 첫 lost·rejected: 표시 없이 정리
      }
    },
    [uid]
  );
  // 입장 직전 최종 검사 — 후보가 여전히 유효(읽음·해제·교체 없음)하고, 이 기기에서 미표시이며, 같은 인증 세대일 때만
  const canAdmitRecovered = useCallback((alert: InAppAlert): boolean => {
    if (!candidatesRef.current.some((c) => c.id === alert.id)) return false;
    if (Object.prototype.hasOwnProperty.call(getHistory(), alert.id)) return false;
    const tracker = claimTrackRef.current;
    return !tracker || tracker.epoch === getAuthEpoch();
  }, [getHistory]);
  // 선점에서 지거나 거절된 건: 표시하지 않고 큐에서 제거한다. 신규 표시 이력은 남기지 않는다(실제 입장 카드만 기록).
  const dropLost = useCallback((id: string) => {
    const target = queueRef.current.find((a) => a.id === id);
    awaitingAdmitRef.current.delete(id);
    // 같은 후보가 다시 합류하지 않게 세션 내 억제 목록에만 넣는다(표시 이력과 분리, 저장하지 않음)
    if (target) suppressedRef.current.add(id);
    // 채팅은 이 카드가 묶은 사건만 소비한다. 그 뒤 생긴 새 위치·새 세대는 별도 카드(새 ID)가 되어 유실되지 않고, 읽음·배지는 건드리지 않는다.
    if (target?.serverClaim && target.eventIds?.length) consumeUnreadEvents(uid, target.eventIds);
    queueRef.current = dismissAlert(queueRef.current, id);
    setQueue((q) => dismissAlert(q, id));
    setRefill((n) => n + 1);
  }, [uid]);

  // 선점을 확정하지 못한 건: 표시하지 않고 큐 뒤로 보내 채팅·공유 알림을 막지 않는다
  const deferAlert = useCallback((id: string) => {
    const move = (q: InAppAlert[]) => {
      const target = q.find((a) => a.id === id);
      return target && q[q.length - 1] !== target ? [...q.filter((a) => a.id !== id), target] : q;
    };
    queueRef.current = move(queueRef.current);
    setQueue(move);
  }, []);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const mountEpochRef = useRef(getAuthEpoch());
  const cardsRef = useRef<InAppAlert[]>([]);
  const d1Control = useMemo<DeviceAdmissionControl | null>(() => {
    if (!d1Active) return null;
    // 내부 pair:와 협업 ext:는 독립된 사건이다. uid는 deviceBannerHistory가 분리한다.
    const keyOf = (a: InAppAlert) => deviceKey(a) ?? `invalid:${a.id}`;
    return {
      isCard: isDeviceBanner,
      check: (a) => {
        // 복귀 신호와 React 렌더 사이에는 동기화 상태가 먼저 바뀔 수 있다. 미준비는 보류한다.
        // 내부 매칭은 계정 설정(다른 기기의 읽음)도 받은 뒤에 띄운다. 전환 전에 읽은 매칭이 다시 뜨지 않게 한다.
        const ready = d1Ref.current.ready && isInternalAckReady(uid) && (!isInternalAckCard(a) || isUiPrefsReady(uid));
        if (a.chatKeys) {
          if (getAuthEpoch() !== mountEpochRef.current) return "drop";
          const sync = getInternalAckSync(uid);
          const live = new Set(getUnreadEvents(uid).map(e => e.id));
          return ready && sync && a.chatKeys.every(k => live.has(k) && sync.canAdmit("chat", k)) ? "proceed" : "wait";
        }
        return decideInternalAdmission({
          ready,
          acked: a.kind === "share"
            ? !getShareBannerEvents(uid).some((e) => e.key === keyOf(a))
            : a.kind === "external"
            ? ready && !canAdmitExternalBanner(uid, keyOf(a))
            : isInternalPairAcknowledged(uid, a.kind as InternalAckKind, a.bannerKey!),
          stillCandidate: candidatesRef.current.some((c) => c.id === a.id),
          sameEpoch: getAuthEpoch() === mountEpochRef.current,
          // 이 기기(2-C 이전 포함)에서 실제 표시했던 같은 쌍만 승계한다 — 계정 공통 선점 기록은 노출 이력으로 보지 않는다
          shownOnDevice: a.kind === "share"
            ? hasShownShare(getHistory(), keyOf(a))
            : hasLocalShownForPair(getHistory(), a.bannerKey!),
          // 같은 탭에서 같은 쌍의 다른 종류 카드가 이미 입장했거나 확정됐다면 두 번째는 거둔다
          duplicateInTab: cardsRef.current.some((c) => c.id !== a.id && c.bannerKey === a.bannerKey && isDeviceBanner(c)),
        });
      },
      reserve: async (a) => {
        if (a.chatKeys) {
          // 049 선점 대신 입장 직전에 참여·숨김·읽음·위치를 다시 조회한다. 실패는 보류한다.
          const res = await loadUnread();
          if (!res.ok || !res.unread.keysByThread || getAuthEpoch() !== mountEpochRef.current) return "busy";
          const live = new Set(Object.values(res.unread.keysByThread).flat());
          if (!a.chatKeys.every(k => live.has(k))) {
            requestUnreadRefresh();
            return "busy";
          }
          return reserveChatBatch(getDeviceHistory(), uid, a.chatKeys, getHistory(), shown => {
            if (getAuthEpoch() === mountEpochRef.current) consumeUnreadEvents(uid, shown);
          });
        }
        if (a.kind === "share") {
          // 대기 중 해제·탈퇴·원격 확인이 있었을 수 있다. 선점 없이 같은 사건을 다시 검증한다.
          const sync = getInternalAckSync(uid);
          if (!sync) return "busy";
          await sync.resync();
          if (!sync.canAdmit("share", keyOf(a)) || !getShareBannerEvents(uid).some((e) => e.key === keyOf(a))) return "busy";
        }
        return getDeviceHistory().reserve(uid, keyOf(a));
      },
      release: (a) => {
        for (const key of a.chatKeys ?? [keyOf(a)]) void getDeviceHistory().release(uid, key);
      },
    };
  }, [d1Active, uid, getHistory]);
  const cards = useAlertAdmission(queue, eligible, prefsReady, claimBanner, dropLost, deferAlert, canAdmitRecovered, d1Control, d1.ready);
  cardsRef.current = cards;

  // D1: 카드가 실제 DOM 에 들어온 뒤에만 이 기기의 표시를 확정한다. 중복·분실(다른 탭이 먼저 확정·예약 만료)이면 거둔다.
  const confirmedShownRef = useRef(new Set<string>());
  const confirmingRef = useRef(new Set<string>());
  const [confirmTick, setConfirmTick] = useState(0);
  useEffect(() => {
    if (!d1Active) return;
    if (!canRecordShown({ hasHead: cards.length > 0, mounted, hiddenPath: hidden, docVisible: visible && document.visibilityState === "visible" })) return;
    for (const card of cards) {
      if (!isDeviceBanner(card) || confirmedShownRef.current.has(card.id) || confirmingRef.current.has(card.id)) continue;
      confirmingRef.current.add(card.id);
      const eventKey = deviceKey(card);
      if (!eventKey) {
        confirmingRef.current.delete(card.id);
        continue;
      }
      window.requestAnimationFrame(() => {
        const inDom = document.querySelector(`[data-alert-id="${card.id.replace(/["\\]/g, "\\$&")}"]`) !== null;
        if (!inDom || document.visibilityState !== "visible") {
          confirmingRef.current.delete(card.id); // 아직 그려지지 않음 — 확정하지 않고 잠시 뒤 다시 본다
          window.setTimeout(() => setConfirmTick((n) => n + 1), 100);
          return;
        }
        let keys = card.chatKeys ?? [eventKey];
        if (card.chatKeys) {
          const live = new Set(getUnreadEvents(uid).map(e => e.id));
          const current = getAuthEpoch() === mountEpochRef.current;
          for (const k of keys) if (!current || !live.has(k)) void getDeviceHistory().release(uid, k);
          keys = current ? keys.filter(k => live.has(k)) : [];
          if (!keys.length) {
            confirmingRef.current.delete(card.id);
            return;
          }
        }
        void Promise.all(keys.map(key => getDeviceHistory().confirm(uid, key))).then((results) => {
          confirmingRef.current.delete(card.id);
          if (results.every(result => result === "confirmed")) {
            confirmedShownRef.current.add(card.id);
            setConfirmTick((n) => n + 1);
          } else {
            // DOM 입장 후 다른 탭이 먼저 확정했거나 예약이 만료된 경우 재확정 루프를 만들지 않는다.
            if (card.chatKeys && getAuthEpoch() === mountEpochRef.current) consumeUnreadEvents(uid, keys);
            dropLost(card.id);
          }
        });
      });
    }
  }, [d1Active, cards, mounted, hidden, visible, uid, dropLost, confirmTick]);

  // 후보 → 큐 합류(이미 보여 준 알림 제외, 사라진 대기 알림 제거)
  // 엔티티 캐시 변화는 의존성에 넣지 않는다 — 캐시만 바뀔 때 setQueue를 예약하면 대량 삭제 통지가 중첩 갱신 한도(#185)를 넘긴다.
  useEffect(() => {
    candidatesRef.current = candidates;
    // 종결된 항목 정리 — 활성 후보의 사건만 추적·억제한다(읽음·해제·새 위치/세대로 사라지면 오류 상태도 폐기)
    const activeKeys = new Set<string>();
    const activeIds = new Set<string>();
    for (const c of candidates) {
      activeIds.add(c.id);
      const k = claimEventKey(c);
      if (k) activeKeys.add(k);
    }
    if (claimTrackRef.current) pruneClaimErrorTracker(claimTrackRef.current, activeKeys);
    for (const id of [...suppressedRef.current]) if (!activeIds.has(id)) suppressedRef.current.delete(id);
    for (const id of [...awaitingAdmitRef.current]) {
      if (!activeIds.has(id) || cards.some((card) => card.id === id)) awaitingAdmitRef.current.delete(id);
    }
    const compute = (q: InAppAlert[]): InAppAlert[] => {
      const hist = getHistory();
      const shown = new Set(Object.keys(hist));
      for (const c of candidates) {
        // 선점 오류를 겪었거나 요청 중인 매칭은 원격 기록이 먼저 도착해도(내 기록일 수 있음) 그 이유만으로 제거하지 않는다
        // — 재시도에서 최신 설정(읽음 여부)을 다시 읽어 판정한다
        const tracked =
          !!c.bannerKey &&
          (claimTrackRef.current?.events.has(`match|${c.bannerKey}`) === true || awaitingAdmitRef.current.has(c.id));
        // 내부·협업 매칭과 팀 공유의 기기별 표시에는 계정 선점 기록을 적용하지 않는다.
        const perDevice = d1Active && isDeviceBanner(c);
        if (!perDevice && c.bannerKey && bannerShown[c.bannerKey] !== undefined && !tracked) shown.add(c.id);
        // 소유자·세대가 없던 구 이력은 로컬에만 보존 — 같은 건의 새 카드를 첫 화면에서 다시 재생하지 않는다
        if (c.legacyId && hist[c.legacyId] !== undefined) shown.add(c.id);
      }
      // 준비 전에는 이미 입장한 매칭만 유지한다. 남은 매칭은 설정이 도착한 뒤 다시 합류한다.
      // 내부·협업 매칭과 팀 공유는 서버 확인 동기화가 준비된 뒤에 합류한다.
      const joinable =
        prefsReady && !d1Active
          ? candidates
          : candidates.filter(
              (c) =>
                !c.bannerKey ||
                (d1Active && isDeviceBanner(c) ? d1Ready && (!isInternalAckCard(c) || prefsReady) : prefsReady) ||
                cards.some((card) => card.id === c.id)
            );
      // D1: 닫는 애니메이션 중인 카드는 확인으로 후보가 먼저 사라져도 끝까지 그린다(타이머가 정리한다)
      const exiting = d1Active
        ? q.filter((a) => pendingTimers.current.has(a.id) && !joinable.some((j) => j.id === a.id))
        : [];
      return mergeQueue(
        q,
        exiting.length > 0 ? [...joinable, ...exiting] : joinable,
        shown,
        new Set(visibleAlerts(q).map((a) => a.id)),
        suppressedRef.current
      );
    };
    // 현재 큐 기준으로 먼저 병합해 보고, 같은 참조(변화 없음)면 setQueue 자체를 예약하지 않는다.
    const current = queueRef.current;
    const merged = compute(current);
    if (merged === current) return;
    // 실제 변화: 함수형 갱신으로 앞선 대기 업데이트를 보존한다. 그 사이 큐가 달라졌으면 최신 q 기준으로 다시 병합한다.
    setQueue((q) => (q === current ? merged : compute(q)));
  }, [candidates, getHistory, refill, bannerShown, prefsReady, cards, d1Active, d1Ready]);

  // 표시 이력 정리 — 병합 effect 뒤에 실행해 기존 순서를 유지하고, 캐시 변화에도 다시 판단한다(큐는 건드리지 않음)
  useEffect(() => {
    const history = getHistory();
    // 현재 후보뿐 아니라 대기·표시 중 카드도 보호한다. 공유는 서버 전체 조회 성공본에서 없다고 확인된 것만 정리.
    const present = new Set(candidates.map((c) => c.id));
    for (const c of candidates) if (c.legacyId) present.add(c.legacyId);
    for (const q of queueRef.current) present.add(q.id);
    const pruned = pruneHistory(history, present, Date.now(), {
      shareAbsent: (tab, itemId) => {
        const bucket = tab === "navi" ? "schedules" : tab;
        const list = bucket === "customers" ? peekCustomers() : bucket === "properties" ? peekProperties() : peekSchedules();
        return isShareHistoryAbsent(isEntityServerVerified(bucket, uid), list, itemId);
      },
    });
    if (pruned !== history) {
      historyRef.current = pruned;
      saveShownHistory(uid, pruned);
    }
  }, [candidates, getHistory, uid, refill, bannerShown, prefsReady, cards, cachedCustomers, cachedProperties, cachedSchedules]);

  // 실제 입장한 카드만 표시 이력에 기록. 앞 3자리에 있더라도 입장 대기 중이면 미표시다.
  useEffect(() => {
    if (!canRecordShown({ hasHead: cards.length > 0, mounted, hiddenPath: hidden, docVisible: visible && document.visibilityState === "visible" })) return;
    const history = getHistory();
    let next = history;
    for (const card of cards) {
      // 내부·협업 매칭과 팀 공유는 실제 DOM 입장 후 확정한 카드만 로컬 표시 이력에 남긴다.
      if (d1Active && isDeviceBanner(card) && !confirmedShownRef.current.has(card.id)) continue;
      for (const key of card.chatKeys ?? [card.id]) next = recordShown(next, key, Date.now());
    }
    if (next !== history) {
      historyRef.current = next;
      saveShownHistory(uid, next);
    }
  }, [cards, mounted, hidden, visible, getHistory, uid, d1Active, confirmTick]);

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

  const onDismiss = useCallback<DismissHandler>((id, delayMs, reason) => {
    if (pendingTimers.current.has(id) || !queueRef.current.some((a) => a.id === id)) return;
    // 수동(tap·X·스와이프)/자동(timeout) 구분을 구독자에게만 알린다 — D0 에는 구독자가 없어 동작 변화 없음
    if (reason) emitAlertEnd(id, reason);
    // 내부·협업 매칭과 팀 공유에서 탭·X·완료된 스와이프만 직접 확인이다.
    // 이 쌍만 이 기기에서 먼저 정리하고 서버 확인을 요청한다. 닫는 애니메이션은 compute 의 exiting 보호로 끝까지 그린다.
    if (reason && reason !== "timeout" && d1Ref.current.active) {
      const target = queueRef.current.find((a) => a.id === id);
      if (target && isInternalAckCard(target)) confirmInternalMatchCard(target);
      if (target?.chatKeys && getAuthEpoch() === mountEpochRef.current) {
        getInternalAckSync(uid)?.acknowledgeChat(target.chatKeys);
      }
      if (target?.kind === "share" && target.bannerKey && getAuthEpoch() === mountEpochRef.current) {
        confirmShareEvent(uid, target.bannerKey);
      }
      if (target?.kind === "external" && getAuthEpoch() === mountEpochRef.current) {
        const pair = parseExternalEventKey(target.bannerKey);
        if (pair) markExternalPairSeenNow(uid, pair.baseKind, pair.baseId, pair.publicId);
      }
    }
    // 실제 보이는 카드의 탭/닫기와 표시 effect가 겹쳐도 중복 표시하지 않는다.
    const history = getHistory();
    let next = history;
    const shownKeys = queueRef.current.find(a => a.id === id)?.chatKeys ?? [id];
    for (const key of shownKeys) next = recordShown(next, key, Date.now());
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
      if (Object.prototype.hasOwnProperty.call(history, card.id) ||
          card.chatKeys?.every(k => Object.hasOwn(history, k))) finish(card.id);
    }
  }, [hidden, cards, getHistory, finish]);

  // 이미 표시한 매칭 카드는 백그라운드로 가면 종료한다(복귀 때 다시 나타나지 않는다)
  useEffect(() => {
    if (visible) return;
    for (const card of cards) {
      if (card.chatKeys && !confirmedShownRef.current.has(card.id)) continue;
      if (card.bannerKey) finish(card.id);
    }
  }, [visible, cards, finish]);

  if (!mounted || hidden || cards.length === 0) return null;

  return createPortal(
    <div data-alert-overlay className="pointer-events-none fixed inset-x-0 z-[80] flex justify-center px-3" style={{ top: ALERT_STACK_TOP }}>
      <InAppAlertStack alerts={cards} onDismiss={onDismiss} paused={!visible} />
    </div>,
    document.body
  );
}

/** 앱 내부 알림 — 현재 로그인 계정의 도착 순서대로 최대 3장, 맨 위 자동 종료 및 좌·우·위 스와이프 */
export function AlertBanner() {
  const uid = useAuthUserId();
  if (!uid) return null;
  // useAuthUserId 가 인증 변경에 반응하므로 세대까지 key 에 넣어 이전 상태·억제·응답을 통째로 무효화한다
  return <AlertQueueHost key={`${uid}:${getAuthEpoch()}`} uid={uid} />;
}
