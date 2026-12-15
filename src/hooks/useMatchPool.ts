"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { loadMatchPool, peekMatchPoolForCounts } from "@/lib/storage";
import { getAuthEpoch, peekCurrentUser, subscribeAuthChange } from "@/lib/auth";
import { poolForUser } from "@/lib/alertSyncGate";
import {
  createPoolRefresher,
  getMatchPoolAuthLossGen,
  getMatchPoolRevision,
  subscribeMatchCountsDiscard,
  dropIds,
  startPoolPolling,
  subscribeMatchPoolEvents,
  verifyCardFresh,
  type CardCheck,
} from "@/lib/matchPoolFreshness";
import {
  ensureTeamShareHidesUser,
  getHideSnapshot,
  subscribeHideChanges,
} from "@/lib/teamShareHides";
import { filterHiddenFromPool, type HideFilterItem } from "@/lib/teamShareHideGens";
import type { Customer, ListedProperty } from "@/lib/types";

type PoolData = { customers: Customer[]; properties: ListedProperty[]; authLossGen: number };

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
  options?: { poll?: boolean; cachedCounts?: boolean }
) {
  const poll = options?.poll === true;
  const cachedCounts = options?.cachedCounts === true;
  const revision = useSyncExternalStore(subscribeMatchPoolEvents, getMatchPoolRevision, () => 0);
  const authEpoch = useSyncExternalStore(subscribeAuthChange, getAuthEpoch, () => 0);
  const [confirmedRevision, setConfirmedRevision] = useState(-1);
  const [ownerEpoch, setOwnerEpoch] = useState(-1);
  const authEpochRef = useRef(-1);
  const [rawCustomers, setCustomers] = useState<Customer[] | null>(null);
  const [rawProperties, setProperties] = useState<ListedProperty[] | null>(null);
  /** 현재 데이터를 불러온 계정 — 계정 전환 직후 이전 계정의 풀을 쓰지 않기 위함 */
  const [ownerId, setOwnerId] = useState<string | null>(null);
  /** 가장 최근 조회가 서버 오류로 끝났는지 — 목록 매칭 수가 "실패"와 "0건"을 구별하는 데 쓴다 */
  const [lastFailed, setLastFailed] = useState(false);
  // 목록 숫자용: 마지막 성공 이후 확인된 401이 있었으면 이전 풀을 확정값으로 쓰지 않는다(재조회는 하지 않는다).
  const authLossGen = useSyncExternalStore(subscribeMatchCountsDiscard, getMatchPoolAuthLossGen, () => 0);
  const [appliedAuthLossGen, setAppliedAuthLossGen] = useState(getMatchPoolAuthLossGen);
  const aliveRef = useRef(true);
  const userRef = useRef<string | null>(null);
  /** 효과(세션)가 정리될 때마다 올라간다 — 이전 세션의 카드 확인 재시도를 멈춘다 */
  const sessionRef = useRef(0);

  const refresher = useMemo(
    () =>
      createPoolRefresher<PoolData>(
        async (o) => {
          const authLossGen = getMatchPoolAuthLossGen();
          const r = await loadMatchPool(o);
          return r.ok
            ? { ok: true, data: { customers: r.customers, properties: r.properties, authLossGen } }
            : { ok: false };
        },
        (data) => {
          if (!aliveRef.current) return;
          setOwnerId(userRef.current);
          setOwnerEpoch(authEpochRef.current);
          setConfirmedRevision(getMatchPoolRevision());
          setLastFailed(false);
          setAppliedAuthLossGen(data.authLossGen);
          setCustomers(data.customers);
          setProperties(data.properties);
        }
      ),
    []
  );

  useEffect(() => {
    aliveRef.current = true;
    /** 조회 후 최신 세대의 실패만 상태로 남긴다(성공은 apply 에서 해제) */
    const run = async (o?: { force?: boolean }) => {
      const r = await refresher.refresh(o);
      if (aliveRef.current && r.status === "error") setLastFailed(true);
    };
    if (userRef.current !== (userId ?? null) || authEpochRef.current !== authEpoch) {
      // 계정 세대가 바뀌면 진행 중 응답을 무효화하고 이전 계정의 풀을 비운다
      refresher.invalidate();
      userRef.current = userId ?? null;
      authEpochRef.current = authEpoch;
      setConfirmedRevision(-1);
      setOwnerId(null);
      setLastFailed(false);
      setCustomers(null);
      setProperties(null);
    }
    if (!userId) {
      return () => {
        aliveRef.current = false;
      };
    }
    void run();

    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeMatchPoolEvents((e) => {
      // 어떤 변경 이벤트든 이미 시작된 응답이 이전 상태를 최신처럼 반영하지 못하게 세대를 먼저 무효화한다.
      refresher.invalidate();
      if (e.type === "removed") {
        if (e.table === "customers") setCustomers((prev) => (prev ? dropIds(prev, e.id) : prev));
        else setProperties((prev) => (prev ? dropIds(prev, e.id) : prev));
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void run();
      }, REFRESH_DEBOUNCE_MS);
    });

    const stopPolling = poll
      ? startPoolPolling({
          refresh: () => void run({ force: true }),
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
      sessionRef.current += 1;
      refresher.invalidate(); // 폐기된 훅 세션의 진행 중 응답·재시도를 정리한다
      unsubscribe();
      stopPolling?.();
      if (timer) clearTimeout(timer);
    };
  }, [userId, authEpoch, poll, refresher]);

  /** 카드 탭 시 최신 상태 확인 — 세대가 무효화된 응답은 쓰지 않고, 서버 오류는 "error". */
  const verify = useCallback(
    (kind: "customers" | "properties", id: string): Promise<CardCheck> => {
      const session = sessionRef.current;
      const closed = () => sessionRef.current !== session;
      return kind === "customers"
        ? verifyCardFresh(refresher, (d) => filterHiddenFromPool(d.customers, "customers", userRef.current, getHideSnapshot()) as Customer[], id, 3, closed)
        : verifyCardFresh(refresher, (d) => filterHiddenFromPool(d.properties, "properties", userRef.current, getHideSnapshot()) as ListedProperty[], id, 3, closed);
    },
    [refresher]
  );

  // 내가 '내 목록에서 숨긴' 팀 공유 항목은 매칭 후보에서도 뺀다. 숨김 변경은 재요청 없이 즉시 반영하고,
  // 해제하면 보관해 둔 원본 풀에서 바로 복원된다(원본은 그대로 둔다).
  useEffect(() => {
    ensureTeamShareHidesUser(userId ?? null);
  }, [userId]);
  const hides = useSyncExternalStore(subscribeHideChanges, getHideSnapshot, getHideSnapshot);
  const scopedCustomers = poolForUser(ownerId, userId, rawCustomers);
  const scopedProperties = poolForUser(ownerId, userId, rawProperties);
  // 목록 수만 캐시로 시딩한다. 상세의 원본·카드 최신성 검증은 기존 그대로.
  const countScopeValid = cachedCounts && Boolean(userId) && peekCurrentUser()?.id === userId;
  const locallyConfirmed = countScopeValid && ownerEpoch === authEpoch && confirmedRevision === revision;
  const cached = useMemo(
    () => getMatchPoolRevision() === revision && countScopeValid && !locallyConfirmed && !lastFailed && (ownerEpoch !== authEpoch || confirmedRevision === -1)
      ? peekMatchPoolForCounts(userId)
      : null,
    [countScopeValid, locallyConfirmed, lastFailed, userId, authEpoch, ownerEpoch, confirmedRevision, revision]
  );
  const visibleCustomers = cachedCounts ? (locallyConfirmed ? scopedCustomers : cached?.customers ?? null) : scopedCustomers;
  const visibleProperties = cachedCounts ? (locallyConfirmed ? scopedProperties : cached?.properties ?? null) : scopedProperties;
  const customers = useMemo(
    () =>
      visibleCustomers
        ? (filterHiddenFromPool(visibleCustomers, "customers", userId, hides) as Customer[])
        : visibleCustomers,
    [visibleCustomers, userId, hides]
  );
  const properties = useMemo(
    () =>
      visibleProperties
        ? (filterHiddenFromPool(visibleProperties, "properties", userId, hides) as ListedProperty[])
        : visibleProperties,
    [visibleProperties, userId, hides]
  );

  // rawCustomers/rawProperties: 숨김을 적용하기 전 풀 — 알림 기록 보존 판단에만 쓴다
  return {
    customers,
    properties,
    rawCustomers: scopedCustomers,
    rawProperties: scopedProperties,
    verify,
    lastFailed: lastFailed || (cachedCounts && appliedAuthLossGen !== authLossGen),
  };
}

/**
 * 매칭 풀이 준비되기 전 폴백으로 쓰는 목록(캐시 등)에도 현재 숨김을 적용한다.
 * 오래된 목록에 남은 숨긴 항목이 상세 후보·일정 선택에 보이지 않게 한다.
 */
export function useHiddenFiltered<T extends HideFilterItem>(
  items: T[],
  bucket: "customers" | "properties",
  userId: string | null | undefined
): T[] {
  useEffect(() => {
    ensureTeamShareHidesUser(userId ?? null);
  }, [userId]);
  const hides = useSyncExternalStore(subscribeHideChanges, getHideSnapshot, getHideSnapshot);
  return useMemo(
    () => filterHiddenFromPool(items, bucket, userId ?? null, hides) as T[],
    [items, bucket, userId, hides]
  );
}
