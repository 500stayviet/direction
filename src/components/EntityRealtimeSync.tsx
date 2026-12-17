"use client";

import { useEffect } from "react";
import { getAuthEpoch, getSessionUserId, subscribeAuthChange } from "@/lib/auth";
import { invalidateUiPrefsReadiness } from "@/lib/userUiPrefs";
import {
  startEntityRealtime,
  stopEntityRealtime,
} from "@/lib/entityRealtime";
import {
  refreshEntityListsOnResume,
  subscribeWorkspaceIdCache,
} from "@/lib/storage";

/** 로그인 후, 앱이 앞에 있을 때만 고객·매물·네비 캐시를 실시간으로 맞춤 */
export function EntityRealtimeSync() {
  useEffect(() => {
    let cancelled = false;
    let userId: string | null = null;

    const sync = () => {
      if (cancelled || !userId) return;
      if (document.visibilityState === "visible") {
        void startEntityRealtime(userId);
      } else {
        void stopEntityRealtime();
      }
    };

    const unsubWorkspace = subscribeWorkspaceIdCache(() => {
      if (!cancelled && userId && document.visibilityState === "visible") {
        void startEntityRealtime(userId);
      }
    });

    // 재포커스·pageshow: 구독 복구 + 보이는 목록 즉시 갱신(동시 발생은 한 번으로 통합)
    const resume = () => {
      if (userId && document.visibilityState !== "hidden") invalidateUiPrefsReadiness();
      sync();
      if (!cancelled && userId && document.visibilityState === "visible") {
        void refreshEntityListsOnResume();
      }
    };

    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);

    const resolveUser = () =>
      getSessionUserId().then((id) => {
        if (cancelled) return;
        userId = id;
        sync();
      });
    void resolveUser();

    // 계정 변경/로그아웃: 이전 계정 구독 정리 후 새 계정으로 다시 구독
    let lastEpoch = getAuthEpoch();
    const unsubAuth = subscribeAuthChange(() => {
      const epoch = getAuthEpoch();
      if (epoch === lastEpoch || cancelled) return;
      lastEpoch = epoch;
      userId = null;
      void stopEntityRealtime({ resetUser: true }).then(() => {
        if (!cancelled) void resolveUser();
      });
    });

    return () => {
      cancelled = true;
      unsubWorkspace();
      unsubAuth();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
      void stopEntityRealtime();
    };
  }, []);

  return null;
}
