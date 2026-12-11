"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useMatchPoolEntities } from "@/hooks/useMatchPool";
import { useMatchExcludes } from "@/hooks/useMatchPrefs";
import { startPoolPolling } from "@/lib/matchPoolFreshness";
import { matchFilterKey, type MatchFilterPrefs } from "@/lib/matchAmountFilter";
import { fetchCustomerExternalMatchIds } from "@/lib/networkMatchClient";
import { readMatchFiltersFor, subscribeMatchFilters } from "@/lib/userUiPrefs";
import {
  combineMatchCount,
  externalCountRequestItem,
  externalCountRequestKey,
  externalValidMatchIds,
  internalValidMatchIds,
  isExternalCountTarget,
} from "@/lib/customerMatchCounts";
import type { Customer } from "@/lib/types";

const POLL_INTERVAL_MS = 60_000;
const POLL_MIN_GAP_MS = 10_000;
const SERVER_FILTERS: MatchFilterPrefs = {};

type ExternalState = {
  key: string;
  /** 고객 ID → 외부 공개 ID 목록(응답에 없는 고객은 외부 비대상) */
  ids: Record<string, string[]> | null;
};

/**
 * 고객 목록 상위에서 한 번만 호출 — 고객 ID → 유효 매칭 총수(삭제·제외 반영, 내부 + 외부).
 * - 내부: 매칭 풀·제외 목록을 목록 전체에서 한 번씩 읽고 고객별 저장 금액 조건을 상세와 같이 적용한다.
 * - 외부: 일괄 조회 한 번(고객별 요청 없음). 조회 중·실패·인증 문제면 해당 고객 숫자는 undefined(미표시).
 * - 이전 계정·이전 조건의 응답은 키가 달라 반영되지 않는다.
 */
export function useCustomerMatchCounts(
  customers: readonly Customer[],
  userId: string | null | undefined
): ReadonlyMap<string, number | undefined> {
  const pool = useMatchPoolEntities(userId, { poll: true });
  const { excluded } = useMatchExcludes();
  const filters = useSyncExternalStore(
    subscribeMatchFilters,
    () => readMatchFiltersFor(userId ?? null),
    () => SERVER_FILTERS
  );

  const filterOf = (id: string) => filters[matchFilterKey("customer", id)]?.filter ?? null;

  // 외부 조회 대상과 요청 본문 — 저장 금액 범위가 같으면 같은 키
  const request = useMemo(() => {
    if (!userId) return null;
    const items = customers
      .filter((c) => isExternalCountTarget(c, userId))
      .map((c) => externalCountRequestItem(c.id, filters[matchFilterKey("customer", c.id)]?.filter ?? null));
    if (items.length === 0) return null;
    return { key: externalCountRequestKey(userId, items), items };
  }, [customers, filters, userId]);

  const [external, setExternal] = useState<ExternalState>({ key: "", ids: null });
  const requestKey = request?.key ?? "";
  const requestJson = request ? JSON.stringify(request.items) : "";

  useEffect(() => {
    if (!requestKey) return;
    const items = JSON.parse(requestJson) as Parameters<typeof fetchCustomerExternalMatchIds>[0];
    const session = new AbortController();
    const load = async () => {
      const r = await fetchCustomerExternalMatchIds(items, session.signal);
      if (session.signal.aborted) return;
      // 실패·인증 문제는 숫자를 만들지 않는다(이전 성공 값도 쓰지 않음 — 키가 같아도 확정 못 한 상태)
      setExternal({ key: requestKey, ids: r.ok ? r.matches : null });
    };
    void load();
    const stop = startPoolPolling({
      refresh: () => void load(),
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
      session.abort();
      stop();
    };
  }, [requestKey, requestJson]);

  const properties = pool.properties;
  const internalReady = Boolean(userId) && properties !== null && !pool.lastFailed;
  const externalIds = external.key === requestKey ? external.ids : null;

  return useMemo(() => {
    const out = new Map<string, number | undefined>();
    for (const c of customers) {
      const applicable = Boolean(userId) && isExternalCountTarget(c, userId);
      const internalIds =
        internalReady && properties
          ? internalValidMatchIds(c, properties, userId, filterOf(c.id), excluded)
          : [];
      let ext: string[] | undefined;
      if (applicable) {
        // 응답에 고객이 없으면 서버가 외부 비대상으로 본 것 — 외부 0건으로 합산
        ext =
          externalIds === null
            ? undefined
            : externalValidMatchIds(c.id, externalIds[c.id] ?? [], excluded);
      }
      out.set(
        c.id,
        combineMatchCount({
          internalReady,
          internalIds,
          externalApplicable: applicable,
          externalIds: ext,
        })
      );
    }
    return out;
    // filterOf 는 filters 로만 결정된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customers, userId, internalReady, properties, filters, excluded, externalIds]);
}
