"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createPoolRefresher,
  startPoolPolling,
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

const POLL_INTERVAL_MS = 30_000;
const POLL_MIN_GAP_MS = 5_000;

/**
 * loading: 첫 조회 중 · ready: 최신 결과 · error: 일시 오류(동일 조건의 기존 카드 유지)
 * gone: 기준 기록 없음(404, 카드 전체 제거) · auth: 인증 실패(이전 결과 노출 중단)
 * idle: 조회 대상이 아님(계정 없음·비대상 화면)
 */
export type NetworkMatchStatus = "idle" | "loading" | "ready" | "error" | "gone" | "auth";

type State<T> = {
  key: string;
  matches: T[] | null;
  failed: "error" | "gone" | "auth" | null;
};

const EMPTY = { key: "", matches: null, failed: null } as const;

/**
 * 외부 협력업체 매칭 조회 — 최신 응답만 반영한다.
 * - 조회 키에 현재 계정·기준 기록·금액 범위가 모두 들어가며, 하나라도 바뀌거나 비대상이 되면 이전 결과를 쓰지 않는다.
 * - 열려 있는 동안 제한된 주기·재포커스 때 다시 읽는다.
 * - 취소됐거나 세대가 지난 응답(성공·실패 모두)은 상태를 바꾸지 않는다.
 * - 일시 오류만 기존 카드를 유지하고, 404 는 카드를 비우며 인증 실패는 이전 결과 노출을 멈춘다.
 */
export function useNetworkMatches<T extends NetworkMatchItem>(
  kind: NetworkBaseKind,
  baseId: string,
  filter: MatchAmountFilter | null,
  enabled: boolean,
  userId: string | null | undefined
) {
  const sig = filterSignature(filter);
  const active = enabled && Boolean(baseId) && Boolean(userId);
  const requestKey = `${userId ?? ""}|${kind}:${baseId}:${sig}`;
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
    // 이 효과의 조회 세션 — 정리되면 진행 중 요청을 끊고 이후 갱신·재시도를 모두 막는다
    const session = new AbortController();
    const closed = () => session.signal.aborted;
    const refresher = createPoolRefresher<T[]>(
      async () => {
        const r = await fetchNetworkMatches<T>(kind, baseId, activeFilter, session.signal);
        return r.ok ? { ok: true, data: r.matches } : { ok: false, reason: r.reason };
      },
      (data) => setState({ key: requestKey, matches: data, failed: null })
    );
    const refreshOnce = async (force: boolean) => {
      if (closed()) return { status: "stale" } as const;
      const r = await refresher.refresh({ force });
      if (closed()) return { status: "stale" } as const;
      if (r.status === "error") {
        const reason = r.reason === "gone" || r.reason === "auth" ? r.reason : "error";
        setState((prev) => ({
          key: requestKey,
          // 일시 오류만 같은 조건의 기존 카드를 유지한다
          matches: reason === "error" && prev.key === requestKey ? prev.matches : null,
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
      stop();
    };
  }, [active, kind, baseId, filterJson, requestKey]);

  const verify = useCallback((id: string) => verifyRef.current(id), []);

  return useMemo(() => {
    const current = active && state.key === requestKey;
    const matches = current && state.failed !== "gone" && state.failed !== "auth" ? state.matches : null;
    const failed = current ? state.failed : null;
    const status: NetworkMatchStatus = !active
      ? "idle"
      : failed ?? (matches ? "ready" : "loading");
    return { matches, status, sig, verify, sessionKey: `${active}|${requestKey}` };
  }, [state, requestKey, active, sig, verify]);
}
