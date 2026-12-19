"use client";

import { useMemo, useSyncExternalStore } from "react";
import { getInternalAckVersion, isInternalAckReady, isInternalD1Active, subscribeInternalAck } from "@/lib/matchDeviceSync";

/**
 * 내부 매칭 기기 간 확인(D1)의 활성·준비 상태 — 서버 확인과 맞춘 뒤(ready)에만 배너 입장을 허용하는 근거.
 * D1 이 꺼져 있으면 항상 { active: false, ready: false } 이고 구독도 아무 일을 하지 않는다.
 */
export function useDeviceMatchBanners(uid: string | null): { active: boolean; ready: boolean } {
  const version = useSyncExternalStore(subscribeInternalAck, getInternalAckVersion, () => 0);
  return useMemo(
    () => {
      void version;
      return { active: isInternalD1Active(uid), ready: isInternalAckReady(uid) };
    },
    [uid, version]
  );
}
