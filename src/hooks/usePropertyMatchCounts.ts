"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useMatchPoolEntities } from "@/hooks/useMatchPool";
import { useMatchExcludes } from "@/hooks/useMatchPrefs";
import { startPoolPolling, subscribeMatchPoolEvents } from "@/lib/matchPoolFreshness";
import { matchFilterKey, type MatchFilterPrefs } from "@/lib/matchAmountFilter";
import { fetchPropertyExternalMatchIds } from "@/lib/networkMatchClient";
import { readMatchFiltersFor, subscribeMatchFilters } from "@/lib/userUiPrefs";
import { combineMatchCount } from "@/lib/customerMatchCounts";
import {
  externalCountRequestItem,
  externalCountRequestKey,
  externalValidPropertyMatchIds,
  internalValidPropertyMatchIds,
  isExternalPropertyCountTarget,
} from "@/lib/propertyMatchCounts";
import type { ListedProperty } from "@/lib/types";

const POLL_INTERVAL_MS = 60_000;
const POLL_MIN_GAP_MS = 10_000;
const SERVER_FILTERS: MatchFilterPrefs = {};

type ExternalState = {
  key: string;
  /** 매물 ID → 외부 공개 ID 목록(응답에 없는 매물은 외부 비대상) */
  ids: Record<string, string[]> | null;
  /** 배치 일부가 실패해 확정하지 못한 매물 ID — 숫자를 만들지 않는다 */
  unconfirmed: readonly string[];
};

/** 한 번에 보내는 매물 수 — 서버 비교 상한(기준 수 × 후보 수)을 넘지 않도록 작게 나눈다 */
const BATCH_SIZE = 40;

/**
 * 매물 목록 상위에서 한 번만 호출 — 매물 ID → 유효 매칭 총수(삭제·제외 반영, 내부 + 외부).
 * - 내부: 매칭 풀·제외 목록을 목록 전체에서 한 번씩 읽고 매물별 저장 금액 조건을 상세와 같이 적용한다.
 * - 외부: 일괄 조회 한 번(매물별 요청 없음). 조회 중·실패·인증 문제면 해당 매물 숫자는 undefined(미표시).
 * - 이전 계정·이전 조건의 응답은 키가 달라 반영되지 않는다.
 */
export function usePropertyMatchCounts(
  properties: readonly ListedProperty[],
  userId: string | null | undefined
): ReadonlyMap<string, number | undefined> {
  const pool = useMatchPoolEntities(userId, { poll: true });
  const { excluded } = useMatchExcludes();
  const filters = useSyncExternalStore(
    subscribeMatchFilters,
    () => readMatchFiltersFor(userId ?? null),
    () => SERVER_FILTERS
  );

  const filterOf = (id: string) => filters[matchFilterKey("property", id)]?.filter ?? null;

  // 외부 조회 대상과 요청 본문 — 저장 금액 범위가 같으면 같은 키
  const request = useMemo(() => {
    if (!userId) return null;
    const items = properties
      .filter((p) => isExternalPropertyCountTarget(p, userId))
      .map((p) => externalCountRequestItem(p.id, filters[matchFilterKey("property", p.id)]?.filter ?? null));
    if (items.length === 0) return null;
    return { key: externalCountRequestKey(userId, items), items };
  }, [properties, filters, userId]);

  const [external, setExternal] = useState<ExternalState>({ key: "", ids: null, unconfirmed: [] });
  const requestKey = request?.key ?? "";
  const requestJson = request ? JSON.stringify(request.items) : "";

  useEffect(() => {
    if (!requestKey) return;
    const items = JSON.parse(requestJson) as Parameters<typeof fetchPropertyExternalMatchIds>[0];
    const session = new AbortController();
    // 겹친 조회(포커스 갱신·타이머)에서는 가장 마지막에 시작한 응답만 반영한다
    let latest = 0;
    const load = async () => {
      const mine = ++latest;
      const ids: Record<string, string[]> = {};
      const unconfirmed: string[] = [];
      let anyOk = false;
      for (let i = 0; i < items.length; i += BATCH_SIZE) {
        const batch = items.slice(i, i + BATCH_SIZE);
        const r = await fetchPropertyExternalMatchIds(batch, session.signal);
        if (session.signal.aborted || mine !== latest) return;
        if (r.ok) {
          anyOk = true;
          Object.assign(ids, r.matches);
        } else {
          // 실패한 배치만 미확정 — 이전 성공 값도 쓰지 않는다
          unconfirmed.push(...batch.map((x) => x.id));
        }
      }
      if (mine !== latest) return;
      setExternal({ key: requestKey, ids: anyOk ? ids : null, unconfirmed });
    };
    void load();
    // 삭제·공유 변경 이벤트를 받으면 진행 중 조회를 무효화하고 곧바로 다시 확인한다
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeMatchPoolEvents(() => {
      latest += 1;
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        debounce = null;
        void load();
      }, 400);
    });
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
      if (debounce) clearTimeout(debounce);
      unsubscribe();
      stop();
    };
  }, [requestKey, requestJson]);

  const poolCustomers = pool.customers;
  const internalReady = Boolean(userId) && poolCustomers !== null && !pool.lastFailed;
  const externalIds = external.key === requestKey ? external.ids : null;
  const unconfirmed = useMemo(
    () => new Set(external.key === requestKey ? external.unconfirmed : []),
    [external, requestKey]
  );

  return useMemo(() => {
    const out = new Map<string, number | undefined>();
    for (const p of properties) {
      const applicable = Boolean(userId) && isExternalPropertyCountTarget(p, userId);
      const internalIds =
        internalReady && poolCustomers
          ? internalValidPropertyMatchIds(p, poolCustomers, userId, filterOf(p.id), excluded)
          : [];
      let ext: string[] | undefined;
      if (applicable) {
        ext =
          externalIds === null || unconfirmed.has(p.id)
            ? undefined
            : externalValidPropertyMatchIds(p.id, externalIds[p.id] ?? [], excluded);
      }
      out.set(
        p.id,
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
  }, [properties, userId, internalReady, poolCustomers, filters, excluded, externalIds, unconfirmed]);
}
