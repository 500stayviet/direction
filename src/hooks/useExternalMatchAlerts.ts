"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import { getAuthEpoch, subscribeAuthChange } from "@/lib/auth";
import { useMatchExcludes } from "@/hooks/useMatchPrefs";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { fetchNetworkAlertPairs, networkPairKey } from "@/lib/networkMatchClient";
import {
  applyExternalSnapshot,
  clearExternalDetailObservations,
  ensureExternalAlertsUser,
  externalBadgeCounts,
  externalNameMap,
  getExternalAlertsSnapshot,
  getExternalDetailObserved,
  getExternalDetailVersion,
  onExternalRefreshNeeded,
  selectExternalCardUnseenIds,
  subscribeExternalAlerts,
  type ExternalAlertPair,
  type ExternalBaseKind,
} from "@/lib/externalMatchAlerts";
import { subscribeMatchCountsDiscard, subscribeMatchPoolEvents } from "@/lib/matchPoolFreshness";
import { clearCounterpartNames, setCounterpartNames } from "@/lib/counterpartNames";
import { matchFilterKey } from "@/lib/matchAmountFilter";
import { filterSignature } from "@/lib/matchNewMatch";
import { readMatchFiltersFor, subscribeMatchFilters } from "@/lib/userUiPrefs";

export const EXTERNAL_ALERT_POLL_MS = 15_000;

/** 현재 로그인 계정의 상태만 — 저장소가 다른 계정 상태면 빈 상태를 돌려준다 */
export function useExternalAlertState() {
  const uid = useAuthUserId();
  const get = useCallback(() => getExternalAlertsSnapshot(uid), [uid]);
  return useSyncExternalStore(subscribeExternalAlerts, get, get);
}

/** 탭 배지용 외부 알림 수(고객/매물) — 로그아웃이면 0 */
export function useExternalBadgeCounts(userId: string | null) {
  const snap = useExternalAlertState();
  return useMemo(() => (userId ? externalBadgeCounts(snap) : { customers: 0, properties: 0 }), [snap, userId]);
}

/** 한 기준 기록의 미확인 외부 공개 ID */
export function useExternalUnseenFor(kind: ExternalBaseKind, baseId: string, activeSignature?: string): string[] {
  const snap = useExternalAlertState();
  const uid = useAuthUserId();
  const epoch = useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  const savedFilter = useSyncExternalStore(
    subscribeMatchFilters,
    () => readMatchFiltersFor(uid)[matchFilterKey(kind, baseId)]?.filter ?? null,
    () => null
  );
  const signature = activeSignature ?? filterSignature(savedFilter);
  const { excluded } = useMatchExcludes();
  const version = useSyncExternalStore(subscribeExternalAlerts, getExternalDetailVersion, getExternalDetailVersion);
  return useMemo(() => {
    void version;
    const observed = getExternalDetailObserved(uid, kind, baseId, signature, epoch);
    void snap;
    return selectExternalCardUnseenIds(uid, kind, baseId, observed)
      .filter((id) => !excluded.has(networkPairKey(kind, baseId, id)));
  }, [snap, version, uid, kind, baseId, signature, epoch, excluded]);
}

/** 외부 알림 수(기록 단위 합계) */
export function useExternalUnseenTotal(userId: string | null) {
  const counts = useExternalBadgeCounts(userId);
  return counts.customers + counts.properties;
}

/** 리스트 카드용 — 한 기준 기록의 미확인 외부 쌍 수 */
export function useExternalUnseenCount(kind: ExternalBaseKind, baseId: string): number {
  return useExternalUnseenFor(kind, baseId).length;
}

/**
 * 앱 전역 외부 매칭 알림 동기화 — 서버 스냅샷을 활성 화면에서 15초 주기·재포커스·로컬 변경 이벤트로 읽는다.
 * - 계정·세대가 바뀌거나 화면이 사라지면 이전 응답을 버리고, 현재 계정의 최신 성공만 반영한다.
 * - 오류·미로드·인증 실패는 알림 상태(읽음·known 기록)를 건드리지 않는다.
 * - 조회 중에 변경 이벤트가 오면 끝난 직후 한 번 더 읽는다(이벤트를 버리지 않는다).
 * - 제외 저장이 바뀌면 마지막 성공 스냅샷을 다시 판정한다(서버 재조회 없이).
 * - 최초 기준은 서버 설정 병합 뒤에만 잡는다(store 가 보류 후 처리).
 */
export function useExternalMatchAlerts(userId: string | null) {
  const { excluded } = useMatchExcludes();
  const excludedRef = useRef(excluded);
  excludedRef.current = excluded;
  const genRef = useRef(0);
  const inFlight = useRef(false);
  const dirty = useRef(false);
  const lastPairs = useRef<{ uid: string; pairs: ExternalAlertPair[] } | null>(null);

  const isExcluded = useCallback(
    (p: ExternalAlertPair) => excludedRef.current.has(networkPairKey(p.baseKind, p.baseId, p.publicId)),
    []
  );

  // 계정 세대 — 이전 계정의 진행 중 응답과 마지막 스냅샷을 버린다. 화면이 사라질 때도 정리한다.
  useEffect(() => {
    genRef.current += 1;
    inFlight.current = false;
    dirty.current = false;
    lastPairs.current = null;
    ensureExternalAlertsUser(userId);
    clearCounterpartNames(); // 계정이 바뀌면 이전 계정의 표시용 상호를 남기지 않는다
    return () => {
      genRef.current += 1;
      inFlight.current = false;
      dirty.current = false;
    };
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!userId) return;
    if (inFlight.current) {
      dirty.current = true; // 조회 중 변경 이벤트 — 끝난 뒤 다시 읽는다
      return;
    }
    inFlight.current = true;
    const gen = genRef.current;
    const epoch = getAuthEpoch();
    const res = await fetchNetworkAlertPairs();
    if (gen !== genRef.current) return;
    inFlight.current = false;
    if (res.ok && epoch === getAuthEpoch()) {
      // 저장되는 알림 상태에는 상호를 넣지 않는다 — 쌍 식별 필드만 넘긴다
      const plainPairs: ExternalAlertPair[] = res.pairs.map((p) => ({
        baseKind: p.baseKind,
        baseId: p.baseId,
        publicId: p.publicId,
      }));
      lastPairs.current = { uid: userId, pairs: plainPairs };
      // 표시 전용 상대 업체명 — 현재 성공 스냅샷으로 통째로 교체(저장 상태에는 넣지 않는다)
      // 키는 알림 카드와 같은 externalPairKey(제외 판정용 networkPairKey 와 다르다)
      setCounterpartNames(userId, "external", externalNameMap(res.pairs));
      applyExternalSnapshot(userId, plainPairs, isExcluded);
    } // 오류·미로드·인증 실패는 기록을 바꾸지 않는다
    if (dirty.current) {
      dirty.current = false;
      void refresh();
    }
  }, [userId, isExcluded]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useVisiblePolling(refresh, EXTERNAL_ALERT_POLL_MS, Boolean(userId));

  // D2 복귀·권한 거절 이후에는 진행 중이던 응답과 제외 재판정용 캐시도 교체한다.
  useEffect(() => {
    if (!userId) return;
    return onExternalRefreshNeeded(userId, () => {
      genRef.current += 1;
      inFlight.current = false;
      dirty.current = false;
      lastPairs.current = null;
      void refresh();
    });
  }, [userId, refresh]);

  // 내 매칭 풀·저장소 변경(로컬 이벤트) 시 서버 스냅샷을 다시 읽는다
  useEffect(() => {
    if (!userId) return;
    const stopPool = subscribeMatchPoolEvents((event) => {
      if (event.type === "removed") clearExternalDetailObservations(userId);
      void refresh();
    });
    const stopDiscard = subscribeMatchCountsDiscard(() => clearExternalDetailObservations(userId));
    return () => { stopPool(); stopDiscard(); };
  }, [userId, refresh]);

  // 제외 저장이 바뀌면 마지막 성공 스냅샷으로 다시 판정한다
  useEffect(() => {
    const last = lastPairs.current;
    if (!userId || !last || last.uid !== userId) return;
    applyExternalSnapshot(userId, last.pairs, isExcluded);
  }, [userId, excluded, isExcluded]);
}
