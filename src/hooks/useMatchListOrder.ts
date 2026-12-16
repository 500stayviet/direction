"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { useMatchExcludes } from "@/hooks/useMatchPrefs";
import { getAuthEpoch } from "@/lib/auth";
import {
  externalUnseenSince,
  getExternalAlertsSnapshot,
  getExternalDetailObserved,
  isExternalAlertsReady,
  selectExternalCardUnseenIds,
  subscribeExternalAlerts,
} from "@/lib/externalMatchAlerts";
import { matchFilterKey } from "@/lib/matchAmountFilter";
import { bestUnseenRank, sortByUnseenRank, type UnseenRank } from "@/lib/matchListOrder";
import { filterSignature } from "@/lib/matchNewMatch";
import { networkPairKey } from "@/lib/networkMatchClient";
import {
  internalUnseenSince,
  isInternalMatchOrderReady,
  matchPairKey,
  selectInternalUnseenIds,
  subscribeTeamAlerts,
} from "@/lib/teamAlerts";
import { readMatchFiltersFor } from "@/lib/userUiPrefs";

const READY_INTERNAL = 1;
const READY_EXTERNAL = 2;

/** 준비 상태 원시 비트값 — useSyncExternalStore 가 매번 같은 값을 받도록 객체 대신 숫자로 분리 */
export function getMatchOrderReadyBits(uid: string | null | undefined): number {
  if (!uid) return 0;
  return (isInternalMatchOrderReady(uid) ? READY_INTERNAL : 0) | (isExternalAlertsReady(uid) ? READY_EXTERNAL : 0);
}

/**
 * 미확인 새 매칭이 있는 카드를 앞으로 — 한 카드의 순위는 남은 미확인 중 가장 최근 발생 시각.
 * 순위는 처음 본 시점에 고정하고, 내부·외부 최초 동기화 완료·탭 복귀·resetKey(필터 등) 변경 때만 다시 만든다.
 * 따라서 목록을 보는 중 실시간 수신·읽음으로 순서가 튀지 않는다(배지는 그대로 실시간).
 */
export function useMatchListOrder<T>(
  tab: "customers" | "properties",
  items: readonly T[],
  idsOf: (item: T) => string[],
  resetKey = ""
): T[] {
  const uid = useAuthUserId();
  const { excluded } = useMatchExcludes();
  const excludedRef = useRef(excluded);
  excludedRef.current = excluded;
  const ready = useSyncExternalStore(
    (fn) => {
      const a = subscribeTeamAlerts(fn);
      const b = subscribeExternalAlerts(fn);
      return () => { a(); b(); };
    },
    () => getMatchOrderReadyBits(uid),
    () => 0
  );
  const internalReady = (ready & READY_INTERNAL) !== 0;
  const externalReady = (ready & READY_EXTERNAL) !== 0;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") setTick((t) => t + 1); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const cache = useRef({ key: "", ranks: new Map<string, UnseenRank>() });
  return useMemo(() => {
    const key = `${uid}|${tab}|${ready}|${resetKey}|${tick}`;
    if (cache.current.key !== key) cache.current = { key, ranks: new Map() };
    if (!ready || !uid) return [...items];
    // 내부·외부는 각각 준비된 쪽만 독립 반영 — 한쪽 지연·오류가 다른 쪽 정렬을 막지 않는다
    const { ranks } = cache.current;
    const kind = tab === "customers" ? "customer" : "property";
    const epoch = getAuthEpoch();
    const ext = getExternalAlertsSnapshot(uid);
    const rankOfId = (id: string): UnseenRank => {
      if (ranks.has(id)) return ranks.get(id);
      const sig = filterSignature(readMatchFiltersFor(uid)[matchFilterKey(kind, id)]?.filter ?? null);
      const ex = excludedRef.current;
      const internal = internalReady
        ? selectInternalUnseenIds(tab, id, sig).filter(
            (o) => !ex.has(kind === "customer" ? matchPairKey(id, o) : matchPairKey(o, id))
          )
        : [];
      const external = externalReady
        ? selectExternalCardUnseenIds(
            uid, kind, id, getExternalDetailObserved(uid, kind, id, sig, epoch)
          ).filter((o) => !ex.has(networkPairKey(kind, id, o)))
        : [];
      const since = Math.max(
        internalReady ? internalUnseenSince(tab, id, internal) : 0,
        externalReady ? externalUnseenSince(ext, kind, id, external) : 0
      );
      const r: UnseenRank = internal.length + external.length === 0 ? undefined : since > 0 ? since : null;
      ranks.set(id, r);
      return r;
    };
    return sortByUnseenRank(items, (item) => bestUnseenRank(idsOf(item).map(rankOfId)));
    // idsOf 는 호출부의 인라인 함수 — items 가 바뀔 때만 다시 계산한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, uid, tab, ready, resetKey, tick]);
}
