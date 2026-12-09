"use client";

import { useSyncExternalStore } from "react";
import { getAuthEpoch, peekCurrentUser, subscribeAuthChange } from "@/lib/auth";

/**
 * 현재 로그인 계정 ID — 로그인·로그아웃·계정 전환에 반응한다.
 * 외부 매칭처럼 계정별 결과를 다루는 곳은 이전 agent 정보로 대체하지 않고 이 값을 쓴다.
 */
export function useAuthUserId(): string | null {
  // 에포크가 바뀔 때마다 다시 렌더되어 아래 peek 값이 갱신된다
  useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  return peekCurrentUser()?.id ?? null;
}
