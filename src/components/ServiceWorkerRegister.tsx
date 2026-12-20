"use client";

import { isAlertD1ActiveInBrowser } from "@/lib/alertAcknowledgements";
import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  getCurrentUser,
  getAuthEpoch,
  peekCurrentUser,
  subscribeAuthChange,
} from "@/lib/auth";
import { isStandalonePwa, pushEnvReady } from "@/lib/pwaDetect";
import {
  NOTIFICATION_MESSAGE_TYPE,
  NOTIFICATION_NAV_EVENT,
  NOTIFICATION_STATUS_TYPE,
  createNotificationRestorer,
} from "@/lib/notificationNavigation";
import {
  registerAppServiceWorker,
  syncWebPushSubscription,
} from "@/lib/pushClient";

function useAuthUserId(): string | null {
  const epoch = useSyncExternalStore(
    subscribeAuthChange,
    getAuthEpoch,
    () => 0
  );
  return peekCurrentUser()?.id ?? null;
}

/** 부팅 중에는 저장된 세션 복원을 짧게 기다려 로그인 여부를 확정한다(타임아웃이면 현재 값). */
async function resolveUser(timeoutMs = 3000) {
  const now = peekCurrentUser();
  if (now) return now;
  try {
    return await Promise.race([
      getCurrentUser(),
      new Promise<null>((r) => setTimeout(() => r(null), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

/** Service Worker 등록 + 허용된 push 구독 동기화 */
export function ServiceWorkerRegister() {
  const userId = useAuthUserId();
  const router = useRouter();

  // 알림 클릭 이동 — 단일 복원 흐름(보관 → 인증 확인 → 최신 목적지 이동 → 도착 확인 시 제거)
  useEffect(() => {
    const restorer = createNotificationRestorer({
      resolveUser,
      push: (path) => router.push(path),
      toLogin: () => {
        if (window.location.pathname !== "/login") router.replace("/login");
      },
      location: () => `${window.location.pathname}${window.location.search}`,
      origin: window.location.origin,
    });
    const onEvent = (e: Event) => void restorer.handle((e as CustomEvent<{ path?: unknown }>).detail?.path);
    const onMessage = (e: MessageEvent) => {
      // 같은 origin 의 Service Worker 가 보낸 것만 받는다
      if (e.origin && e.origin !== window.location.origin) return;
      const d = e.data as { type?: unknown; path?: unknown } | null;
      if (!d || typeof d !== "object") return;
      if (d.type === NOTIFICATION_MESSAGE_TYPE) {
        restorer.handle(d.path);
      } else if (d.type === NOTIFICATION_STATUS_TYPE) {
        // 상태 질의에는 설치 앱 여부·로그인 여부(불리언)만 답한다
        const port = e.ports[0];
        void resolveUser(700).then((user) => port?.postMessage({ standalone: isStandalonePwa(), loggedIn: Boolean(user) }));
      }
    };
    window.addEventListener(NOTIFICATION_NAV_EVENT, onEvent);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    restorer.resume(); // 세션 키 변경 등으로 다시 마운트돼도 끊긴 이동을 이어간다
    return () => {
      restorer.dispose();
      window.removeEventListener(NOTIFICATION_NAV_EVENT, onEvent);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [router]);

  useEffect(() => {
    if (!pushEnvReady() && !isAlertD1ActiveInBrowser()) return;
    void registerAppServiceWorker();
  }, []);

  useEffect(() => {
    if (!userId || !pushEnvReady()) return;
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "granted") return;
    void syncWebPushSubscription(userId);
  }, [userId]);

  return null;
}
