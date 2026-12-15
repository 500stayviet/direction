"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  createPoolRefresher,
  startPoolPolling,
  subscribeMatchPoolEvents,
  type CardCheck,
} from "@/lib/matchPoolFreshness";
import {
  fetchNetworkMatches,
  verifyNetworkCard,
  type NetworkBaseKind,
  type NetworkMatchItem,
} from "@/lib/networkMatchClient";
import { filterSignature } from "@/lib/matchNewMatch";
import type { MatchAmountFilter } from "@/lib/matchAmountFilter";
import { getAuthEpoch, subscribeAuthChange } from "@/lib/auth";
import {
  clearNetworkMatchSnapshots,
  networkMatchSnapshotKey,
  readNetworkMatchSnapshot,
  reconcileNetworkMatchSnapshot,
  removeNetworkMatchSnapshot,
  saveNetworkMatchSnapshot,
} from "@/lib/networkMatchSnapshot";

const POLL_INTERVAL_MS = 15_000;
const POLL_MIN_GAP_MS = 5_000;
const CHANGE_DEBOUNCE_MS = 250;

/**
 * loading: 첫 조회 중 · refreshing: 직전 목록을 표시하며 재조회 · ready: 최신 결과
 * error: 일시 오류(동일 조건의 검증된 기존 카드 유지)
 * gone: 기준 기록 없음(404, 카드 전체 제거) · auth: 인증 실패(이전 결과 노출 중단)
 * idle: 조회 대상이 아님(계정 없음·비대상 화면)
 */
export type NetworkMatchStatus = "idle" | "loading" | "refreshing" | "ready" | "error" | "gone" | "auth";

type State<T> = {
  key: string;
  matches: T[] | null;
  fromSnapshot: boolean;
  failed: "error" | "gone" | "auth" | null;
};

const EMPTY = { key: "", matches: null, fromSnapshot: false, failed: null } as const;

/**
 * 외부 협력업체 매칭 조회 — 최신 응답만 반영한다.
 * - 조회 키에 현재 계정·기준 기록·금액 범위가 모두 들어가며, 하나라도 바뀌거나 비대상이 되면 이전 결과를 쓰지 않는다.
 * - 이 앱의 저장 신호, 활성 화면의 주기·재포커스 때 다시 읽는다.
 * - 취소됐거나 세대가 지난 응답(성공·실패 모두)은 상태를 바꾸지 않는다.
 * - 일시 오류만 기존 카드를 유지하고, 404 는 카드를 비우며 인증 실패는 이전 결과 노출을 멈춘다.
 */
export function useNetworkMatches<T extends NetworkMatchItem>(
  kind: NetworkBaseKind,
  baseId: string,
  filter: MatchAmountFilter | null,
  enabled: boolean,
  userId: string | null | undefined,
  reuseRecent = false
) {
  const sig = filterSignature(filter);
  const active = enabled && Boolean(baseId) && Boolean(userId);
  const epoch = useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  const snapshotKey = networkMatchSnapshotKey(userId ?? "", kind, baseId, sig);
  const requestKey = `${epoch}|${snapshotKey}`;
  const [state, setState] = useState<State<T>>(EMPTY);
  const filterJson = JSON.stringify(filter ?? null);
  const verifyRef = useRef<(id: string) => Promise<CardCheck>>(async () => "error");

  useEffect(() => {
    if (!active) {
      verifyRef.current = async () => "error";
      setState(EMPTY); // 로그아웃·비대상 화면 — 이전 결과 정리
      return;
    }
    const activeFilter = JSON.parse(filterJson) as MatchAmountFilter | null;
    let storage: Storage | null = null;
    if (reuseRecent) {
      try {
        storage = window.sessionStorage;
      } catch {
        // 저장소 접근이 제한된 브라우저에서도 서버 조회는 계속한다.
      }
    }
    const cached = storage ? readNetworkMatchSnapshot(storage, snapshotKey) as T[] | null : null;
    if (cached) {
      setState((prev) => prev.key === requestKey
        ? prev
        : { key: requestKey, matches: cached, fromSnapshot: true, failed: null });
    }
    // 이 효과의 조회 세션 — 정리되면 진행 중 요청을 끊고 이후 갱신·재시도를 모두 막는다
    const session = new AbortController();
    const closed = () => session.signal.aborted || getAuthEpoch() !== epoch;
    const refresher = createPoolRefresher<T[]>(
      async () => {
        const r = await fetchNetworkMatches<T>(kind, baseId, activeFilter, session.signal);
        return r.ok ? { ok: true, data: r.matches } : { ok: false, reason: r.reason };
      },
      (data) => {
        if (closed()) return;
        if (storage) saveNetworkMatchSnapshot(storage, snapshotKey, data);
        setState((prev) => {
          const matches = reconcileNetworkMatchSnapshot(prev.key === requestKey ? prev.matches : null, data);
          if (prev.key === requestKey && !prev.fromSnapshot && !prev.failed && prev.matches === matches) return prev;
          return { key: requestKey, matches, fromSnapshot: false, failed: null };
        });
      }
    );
    const refreshOnce = async (force: boolean) => {
      if (closed()) return { status: "stale" } as const;
      const r = await refresher.refresh({ force });
      if (closed()) return { status: "stale" } as const;
      if (r.status === "error") {
        const reason = r.reason === "gone" || r.reason === "auth" ? r.reason : "error";
        if (storage && reason === "gone") removeNetworkMatchSnapshot(storage, snapshotKey);
        if (storage && reason === "auth") clearNetworkMatchSnapshots(storage);
        setState((prev) => ({
          key: requestKey,
          matches: reason === "error" && prev.key === requestKey ? prev.matches : null,
          fromSnapshot: reason === "error" && prev.key === requestKey && prev.fromSnapshot,
          failed: reason,
        }));
      }
      return r;
    };
    verifyRef.current = (publicId) =>
      verifyNetworkCard(
        {
          refresh: (o) => refreshOnce(o?.force === true),
        },
        publicId,
        3,
        closed
      );
    void refreshOnce(true);
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeMatchPoolEvents(() => {
      if (document.visibilityState !== "visible") return;
      refresher.invalidate();
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => void refreshOnce(true), CHANGE_DEBOUNCE_MS);
    });
    const stop = startPoolPolling({
      refresh: () => void refreshOnce(true),
      intervalMs: POLL_INTERVAL_MS,
      minGapMs: POLL_MIN_GAP_MS,
      now: () => Date.now(),
      isActive: () => document.visibilityState === "visible",
      setTimer: (fn, ms) => {
        const id = setInterval(fn, ms);
        return () => clearInterval(id);
      },
      onResume: (fn) => {
        document.addEventListener("visibilitychange", fn);
        window.addEventListener("focus", fn);
        return () => {
          document.removeEventListener("visibilitychange", fn);
          window.removeEventListener("focus", fn);
        };
      },
    });
    return () => {
      session.abort(); // 폐기된 조회 세션 종료 — 진행 중 카드 확인도 새 요청을 시작하지 않는다
      refresher.invalidate(); // 진행 중 응답이 다른 조건·계정에 반영되지 않게
      verifyRef.current = async () => "error";
      clearTimeout(refreshTimer);
      unsubscribe();
      stop();
    };
  }, [active, kind, baseId, filterJson, requestKey, snapshotKey, epoch, reuseRecent]);

  const verify = useCallback((id: string) => verifyRef.current(id), []);

  return useMemo(() => {
    const current = active && state.key === requestKey;
    const matches = current ? state.matches : null;
    const failed = current ? state.failed : null;
    const status: NetworkMatchStatus = !active
      ? "idle"
      : failed ?? (matches ? (state.fromSnapshot ? "refreshing" : "ready") : "loading");
    return { matches, status, sig, verify, sessionKey: `${active}|${requestKey}` };
  }, [state, requestKey, active, sig, verify]);
}
