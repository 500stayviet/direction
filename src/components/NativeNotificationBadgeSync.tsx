"use client";

import { closeConfirmedShares } from "@/lib/resharePush";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import {
  getAuthEpoch,
  getAuthResolution,
  peekCurrentUser,
  subscribeAuthChange,
  subscribeAuthResolution,
} from "@/lib/auth";
import {
  getSeenEvents,
  getTeamAlertsOwner,
  getTeamAlertsSnapshot,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";
import {
  externalUnseenTotal,
  getExternalAlertsSnapshot,
  isExternalAlertsReady,
  subscribeExternalAlerts,
} from "@/lib/externalMatchAlerts";
import { getUnreadSnapshot, subscribeUnread } from "@/lib/inquiryUnread";
import {
  withNotificationCenter,
  advanceBadgeSession,
  computeBadgeCount,
  getSharedBadgeWriter,
  markSignedOutHandled,
  pushAccountKey,
  shouldClearForConfirmedSignedOut,
  selectNotificationsToClose,
  type BadgeApi,
} from "@/lib/notificationBadgeSync";
import { forgetPageNotificationsExcept, listPageNotifications } from "@/lib/webNotifications";

/**
 * 앱의 확인 상태를 OS 알림센터·홈 화면 배지에 맞춘다.
 * - 사용자가 실제로 확인한 사건(markShareSeen/markMatchSeen) 이전에 표시된 같은 계정의 알림만 닫는다.
 *   목록에서 사라진 것(공유 철회·매칭 소멸)이나 확인 뒤 도착한 같은 태그의 후속 알림은 건드리지 않는다.
 * - 배지는 내부 매칭·팀 공유·외부 매칭·채팅 미읽음의 기존 집계 합. 팀 상태가 현재 계정의 것이고 외부 목록이
 *   서버 조회로 검증되고 채팅 집계가 있을 때만 갱신한다. 쓰기는 직렬화하고 계정·세대 전환 때 이전 값은 먼저 지운다.
 * - 기존 스냅샷만 쓴다(서버 조회 추가 없음). 앱 내부 카드 닫기·자동 숨김은 읽음이 아니다.
 */
export function NativeNotificationBadgeSync() {
  const epoch = useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  const userId = peekCurrentUser()?.id ?? null;
  // 기존 인증 확인(AuthGate 의 세션 조회)이 남긴 확정 상태만 구독한다 — 배지 쪽 추가 인증 요청 없음
  const resolution = useSyncExternalStore(subscribeAuthResolution, getAuthResolution, () => "unknown" as const);
  const team = useSyncExternalStore(subscribeTeamAlerts, getTeamAlertsSnapshot, getTeamAlertsSnapshot);
  const teamOwner = useSyncExternalStore(subscribeTeamAlerts, getTeamAlertsOwner, () => null);
  const seenEvents = useSyncExternalStore(subscribeTeamAlerts, getSeenEvents, getSeenEvents);
  const getExt = useCallback(() => getExternalAlertsSnapshot(userId), [userId]);
  const external = useSyncExternalStore(subscribeExternalAlerts, getExt, getExt);
  const getExtReady = useCallback(() => isExternalAlertsReady(userId), [userId]);
  const externalReady = useSyncExternalStore(subscribeExternalAlerts, getExtReady, () => false);
  const getUnread = useCallback(() => getUnreadSnapshot(userId), [userId]);
  const unread = useSyncExternalStore(subscribeUnread, getUnread, getUnread);

  const latest = useRef({ team, teamOwner, seenEvents, external, externalReady, unread, userId, resolution });
  latest.current = { team, teamOwner, seenEvents, external, externalReady, unread, userId, resolution };

  const mounted = useRef(true);
  const runRef = useRef(0);

  // writer 와 세션 기록은 모듈(문서 전역)에 있다 — 재마운트·StrictMode 에도 이전 호출과 새 요청이 순서대로 직렬화된다.
  // 여기서는 늦은 계산 결과만 언마운트 뒤에 적용하지 않도록 막는다.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async () => {
    const id = (runRef.current += 1);
    const cur = latest.current;
    const startEpoch = getAuthEpoch();
    const stale = () =>
      !mounted.current || id !== runRef.current || startEpoch !== getAuthEpoch() || (peekCurrentUser()?.id ?? null) !== cur.userId;
    const writer = getSharedBadgeWriter(typeof navigator === "undefined" ? null : (navigator as unknown as BadgeApi));

    // 계정·인증 세대가 바뀌면(로그아웃, A→B 직접 전환 포함) 이전 값부터 지운다 — 새 값은 준비되는 대로 덮어쓴다.
    // 부팅 첫 실행(이전 세션 없음)은 인증 미확정이므로 0 으로 지우지 않는다.
    const session = cur.userId ? `${cur.userId}:${startEpoch}` : "";
    if (advanceBadgeSession(session).clearPrevious) writer.request(0);
    forgetPageNotificationsExcept(cur.userId);
    if (!cur.userId) {
      // 인증이 정상 조회로 비로그인 확정된 경우에만 남은 배지를 한 번 정리한다(타임아웃·오류·진행 중은 미확정 — 건드리지 않음)
      if (cur.resolution === "signedOut" && shouldClearForConfirmedSignedOut() && !stale()) {
        writer.request(0);
        markSignedOutHandled();
      }
      return;
    }

    // 현재 계정의 팀 상태일 때만 사용 — 계정 전환 직후의 이전 계정 상태는 쓰지 않는다
    const teamValid = cur.teamOwner === cur.userId;

    // 1) 실제 확인된 OS 알림만 닫기
    if (teamValid && cur.seenEvents.length > 0) {
      const account = await pushAccountKey(cur.userId);
      if (stale()) return;
      try {
        const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
        const swList = reg ? await withNotificationCenter(() => reg.getNotifications()) : [];
        if (stale()) return;
        const items = swList.filter(n => !n.data?.v).map((n) => ({
          tag: n.tag,
          timestamp: (n as Notification & { timestamp?: number }).timestamp,
          account: ((n.data as { account?: unknown } | null)?.account as string | undefined) ?? null,
          close: () => n.close(),
        }));
        if (account && swList.some(n => n.tag.startsWith("rs2:"))) {
          const through = new Map<string, number>();
          await Promise.all(cur.seenEvents.map(async event => {
            if (!event.share || event.uid !== cur.userId) return;
            const key = await pushAccountKey(event.share.scope);
            if (key) through.set(key, Math.max(through.get(key) ?? -1, event.share.generation));
          }));
          if (stale()) return;
          closeConfirmedShares(swList, account, through);
        }
        const page = listPageNotifications().map((p) => ({
          tag: p.tag,
          timestamp: p.timestamp,
          account: p.userId === cur.userId ? account : null,
          close: p.close,
        }));
        for (const n of selectNotificationsToClose({
          notifications: [...items, ...page],
          account,
          uid: cur.userId,
          events: cur.seenEvents,
        })) {
          n.close();
        }
      } catch {
        /* 알림 조회·닫기 미지원/실패 — 아무것도 지우지 않는다 */
      }
    }

    // 2) 홈 화면 배지 — 모든 집계가 확정된 경우에만 갱신(직렬화된 최신 값 기록)
    if (stale() || !teamValid) return;
    const count = computeBadgeCount({
      team: cur.team,
      externalReady: cur.externalReady,
      externalTotal: externalUnseenTotal(cur.external),
      unreadTotal: cur.unread ? cur.unread.total : null,
    });
    writer.request(count);
  }, []);

  // 확인 상태 변경(팀 알림·외부 매칭·채팅 미읽음)·계정/세대 변경 시 기존 스냅샷으로 재계산
  useEffect(() => {
    void run();
  }, [run, team, teamOwner, seenEvents, external, externalReady, unread, userId, epoch, resolution]);

  // 앱 복귀·Service Worker 준비 시에도 같은 스냅샷으로 재계산(서버 조회 없음)
  useEffect(() => {
    const onWake = () => {
      if (document.visibilityState !== "hidden") void run();
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("pageshow", onWake);
    let off = false;
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.ready.then(
        () => {
          if (!off) void run();
        },
        () => undefined
      );
    }
    return () => {
      off = true;
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("pageshow", onWake);
    };
  }, [run]);

  return null;
}
