"use client";

import { useEffect } from "react";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { getAccessToken, getAuthEpoch, peekCurrentUser } from "@/lib/auth";
import { registerEntityRealtimeExtension } from "@/lib/entityRealtime";
import { ALERT_ACK_ENABLED_KINDS, createAckSync, type AckSync } from "@/lib/alertAcknowledgements";

let current: { uid: string; sync: AckSync } | null = null;

/** localStorage 접근 자체가 예외(차단된 프로필 등)일 수 있다 — 그 경우 저장 없이 메모리로만 동작한다. */
function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

/** 현재 계정의 확인 동기화(활성일 때만) — 표시 경로가 입장 전 확인 여부를 물을 때 쓴다. D0 에서는 항상 null. */
export function getActiveAckSync(uid: string): AckSync | null {
  return current && current.uid === uid ? current.sync : null;
}

/**
 * 계정 수명에 맞춘 알림 확인 동기화 — 2-D0.
 * 실서비스 종류가 모두 꺼져 있으면(ALERT_ACK_ENABLED_KINDS 가 비어 있음) 이 컴포넌트는 구독·요청·저장을 전혀 하지 않는다.
 * 켜진 경우 기존 entity-live 채널(entityRealtime)에 본인 행 INSERT 신호만 덧붙이고, 신호는 "다시 조회" 용도로만 쓴다.
 */
export function AlertAcknowledgementSync() {
  const uid = useAuthUserId();
  useEffect(() => {
    if (ALERT_ACK_ENABLED_KINDS.length === 0 || !uid) return;
    // 계정 세대가 바뀌면(로그아웃·전환) uid 가 달라져 이 effect 가 정리되고, isCurrent 가 진행 중 응답을 버린다.
    const epoch = getAuthEpoch();
    const isCurrent = () => getAuthEpoch() === epoch && peekCurrentUser()?.id === uid;
    let resyncRef: (() => void) | null = null;
    const unregister = registerEntityRealtimeExtension({
      attach(channel, userId) {
        if (userId !== uid) return;
        channel.on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "alert_acknowledgements", filter: `user_id=eq.${userId}` },
          () => resyncRef?.()
        );
      },
      onSubscribed(userId) {
        if (userId === uid) resyncRef?.();
      },
    });
    const sync = createAckSync({
      userId: uid,
      enabledKinds: ALERT_ACK_ENABLED_KINDS,
      getToken: getAccessToken,
      isCurrent,
      storage: safeLocalStorage(),
      subscribe: (onSignal) => {
        resyncRef = onSignal;
        return () => { resyncRef = null; };
      },
      onResume: (cb) => {
        const onVisible = () => { if (document.visibilityState === "visible") cb(); };
        document.addEventListener("visibilitychange", onVisible);
        // bfcache 복원(pageshow)은 visibilitychange 없이 돌아올 수 있다
        const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) cb(); };
        window.addEventListener("online", cb);
        window.addEventListener("pageshow", onPageShow);
        return () => {
          document.removeEventListener("visibilitychange", onVisible);
          window.removeEventListener("online", cb);
          window.removeEventListener("pageshow", onPageShow);
        };
      },
    });
    current = { uid, sync };
    void sync.start();
    return () => {
      unregister();
      sync.stop();
      if (current?.sync === sync) current = null;
    };
  }, [uid]);
  return null;
}
