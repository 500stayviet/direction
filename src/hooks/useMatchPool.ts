"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadMatchPool } from "@/lib/storage";
import {
  createPoolRefresher,
  dropIds,
  startPoolPolling,
  subscribeMatchPoolEvents,
  verifyCardFresh,
  type CardCheck,
} from "@/lib/matchPoolFreshness";
import type { Customer, ListedProperty } from "@/lib/types";

type PoolData = { customers: Customer[]; properties: ListedProperty[] };

const REFRESH_DEBOUNCE_MS = 250;
/** 상대 원본 이벤트를 RLS로 못 받아도 열린 상세가 인증된 풀을 확인하는 주기 */
const POLL_INTERVAL_MS = 30_000;
const POLL_MIN_GAP_MS = 5_000;

/**
 * 매칭 풀(내 항목 + 접근 가능한 상대 항목).
 * - 처음 열 때와 상태 변경 이벤트가 있을 때 다시 읽고, 삭제·계약완료는 재조회 전에도 즉시 뺀다.
 * - poll: 상세처럼 열려 있는 동안 활성 상태에서 제한된 주기로 확인하고 다시 보이면 갱신한다.
 * - 가장 마지막 세대의 응답만 반영하며 서버 오류는 기존 목록을 지우지 않는다.
 */
export function useMatchPoolEntities(
  userId: string | null | undefined,
  options?: { poll?: boolean }
) {
  const poll = options?.poll === true;
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [properties, setProperties] = useState<ListedProperty[] | null>(null);
  const aliveRef = useRef(true);

  const refresher = useMemo(
    () =>
      createPoolRefresher<PoolData>(
        async (o) => {
          const r = await loadMatchPool(o);
          return r.ok
            ? { ok: true, data: { customers: r.customers, properties: r.properties } }
            : { ok: false };
        },
        (data) => {
          if (!aliveRef.current) return;
          setCustomers(data.customers);
          setProperties(data.properties);
        }
      ),
    []
  );

  useEffect(() => {
    aliveRef.current = true;
    if (!userId) {
      refresher.invalidate(); // 진행 중 응답 무효화
      setCustomers(null);
      setProperties(null);
      return () => {
        aliveRef.current = false;
      };
    }
    void refresher.refresh();

    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeMatchPoolEvents((e) => {
      if (e.type === "removed") {
        // 이미 시작된 응답이 이 항목을 되살리지 못하게 세대를 먼저 무효화한다.
        refresher.invalidate();
        if (e.table === "customers") setCustomers((prev) => (prev ? dropIds(prev, e.id) : prev));
        else setProperties((prev) => (prev ? dropIds(prev, e.id) : prev));
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void refresher.refresh();
      }, REFRESH_DEBOUNCE_MS);
    });

    const stopPolling = poll
      ? startPoolPolling({
          refresh: () => void refresher.refresh({ force: true }),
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
        })
      : null;

    return () => {
      aliveRef.current = false;
      unsubscribe();
      stopPolling?.();
      if (timer) clearTimeout(timer);
    };
  }, [userId, poll, refresher]);

  /** 카드 탭 시 최신 상태 확인 — 세대가 무효화된 응답은 쓰지 않고, 서버 오류는 "error". */
  const verify = useCallback(
    (kind: "customers" | "properties", id: string): Promise<CardCheck> =>
      kind === "customers"
        ? verifyCardFresh(refresher, (d) => d.customers, id)
        : verifyCardFresh(refresher, (d) => d.properties, id),
    [refresher]
  );

  return { customers, properties, verify };
}
