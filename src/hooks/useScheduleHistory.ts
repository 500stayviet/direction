"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getAuthEpoch } from "@/lib/auth";
import { getEntityGen, subscribeEntityCache } from "@/lib/entityCache";
import { loadScheduleHistoryPage } from "@/lib/storage";
import { prependHistoryPage, trimRecentHistory, type AgendaHistoryPage } from "@/lib/scheduleAgenda";
import type { Schedule } from "@/lib/types";
import { useAuthUserId } from "@/hooks/useAuthUserId";

const SEARCH_DEBOUNCE_MS = 400;

/** 기존 일정 조회 신선도(15초)와 맞춘다 */
const RECENT_FRESH_MS = 15_000;
type Recent = AgendaHistoryPage & { key: string; today: string; gen: number; at: number };
/** 현재 로그인 세션 메모리에만 두는 최근 7일치 첫 응답. 수정·삭제·숨김·공유 변경(세대)·계정·날짜가 바뀌면 버린다. */
let recent: Recent | null = null;

const cacheKey = (userId: string | null) => `${userId ?? ""}:${getAuthEpoch()}`;

/** 테스트·계정 전환용 */
export function resetScheduleHistoryMemory() {
  recent = null;
}

/**
 * 날짜별 이전 일정 읽기 전용 조회. 표시 여부(펼침·접힘)는 호출하는 화면이 정한다.
 * - open: 첫 페이지(최근 날짜 7개)를 읽고, loadOlder 로 더 오래된 날짜를 위에 붙인다. 닫으면 오래된 페이지를 비운다.
 * - query: 비어 있지 않을 때만 이전 기록 전체를 읽어 검색 대상으로 쓴다(진입만으로 과거를 내려받지 않는다).
 */
export function useScheduleHistory({
  open,
  today,
  query,
}: {
  open: boolean;
  today: string;
  query: string;
}) {
  const userId = useAuthUserId();
  const [records, setRecords] = useState<Schedule[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [searchRecords, setSearchRecords] = useState<Schedule[]>([]);
  const [searching, setSearching] = useState(false);
  const [finishedQuery, setFinishedQuery] = useState("");
  const [searchFailed, setSearchFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [searchTick, setSearchTick] = useState(0);
  const nextBefore = useRef(today);
  const requestToken = useRef(0);
  const pageBusy = useRef(false);
  const scope = `${cacheKey(userId)}:${today}`;

  // 접힘·계정·날짜 변경: 진행 중 응답을 무시하고 상태를 비운다(최근 7일 메모리는 유지)
  useEffect(() => {
    if (open) return;
    requestToken.current += 1;
    pageBusy.current = false;
    setRecords([]);
    setHasMore(false);
    setLoading(false);
    setFailed(false);
  }, [open, scope]);

  // 열릴 때 첫 페이지 — 같은 세대의 최근 7일 응답이 있으면 재사용
  useEffect(() => {
    if (!open || !userId) return;
    const token = ++requestToken.current;
    const key = cacheKey(userId);
    const gen = getEntityGen("schedules");
    if (recent && (!recent.hasMore || recent.items.length > 0) && recent.key === key && recent.today === today && recent.gen === gen && Date.now() - recent.at < RECENT_FRESH_MS) {
      pageBusy.current = false;
      setRecords(recent.items);
      setHasMore(recent.hasMore);
      setLoading(false);
      nextBefore.current = recent.nextBefore;
      setFailed(false);
      return;
    }
    recent = null;
    pageBusy.current = true;
    setLoading(true);
    setFailed(false);
    void (async () => {
      const page = await loadScheduleHistoryPage(today);
      if (token !== requestToken.current) return;
      pageBusy.current = false;
      setLoading(false);
      if (!page.ok) {
        setFailed(true);
        return;
      }
      setRecords(page.items);
      setHasMore(page.hasMore);
      nextBefore.current = page.nextBefore;
      // 응답 중 일정이 바뀌었으면 재사용하지 않는다
      if (getEntityGen("schedules") === gen) {
        recent = { ...trimRecentHistory({ items: page.items, hasMore: page.hasMore, nextBefore: page.nextBefore }, today), key, today, gen, at: Date.now() };
      }
    })();
    return () => {
      requestToken.current += 1;
    };
  }, [open, userId, today, scope, retryTick]);

  // 일정이 바뀌면(수정·삭제·숨김·복구·공유) 열린 기록을 다시 읽는다
  const version = useSyncExternalStore(
    subscribeEntityCache,
    () => getEntityGen("schedules"),
    () => 0
  );
  const lastVersion = useRef(version);
  const recordsRef = useRef<Schedule[]>([]);
  recordsRef.current = records;
  const hasMoreRef = useRef(false);
  hasMoreRef.current = hasMore;
  useEffect(() => {
    if (lastVersion.current === version) return;
    lastVersion.current = version;
    recent = null;
    if (!open || !userId) return;
    const token = ++requestToken.current;
    // 이미 읽은 가장 오래된 날짜까지 다시 읽어 범위를 유지한다
    const oldest = recordsRef.current
      .map((s) => s.visitDate ?? "")
      .filter((d) => d && d < today)
      .sort()[0];
    pageBusy.current = true;
    setLoading(true);
    void (async () => {
      let all: Schedule[] = [];
      let before = today;
      let more = false;
      for (;;) {
        const page = await loadScheduleHistoryPage(before);
        if (token !== requestToken.current) return;
        if (!page.ok || (page.hasMore && page.nextBefore >= before)) {
          pageBusy.current = false;
          setLoading(false);
          setFailed(true);
          return;
        }
        all = prependHistoryPage(all, page.items);
        more = page.hasMore;
        before = page.nextBefore;
        if (!more || !oldest || before <= oldest) break;
      }
      pageBusy.current = false;
      setLoading(false);
      setFailed(false);
      setRecords(all);
      setHasMore(more);
      nextBefore.current = before;
    })();
  }, [version, open, userId, today]);

  /** 동기 판정: 지금 더 오래된 날짜를 요청할 수 있는지(중복 요청이면 앵커를 건드리지 않도록 호출부가 먼저 확인) */
  const canLoadOlder = useCallback(
    () => open && hasMoreRef.current && !pageBusy.current,
    [open]
  );

  /** 더 오래된 날짜를 위에 붙인다. 이미 요청 중이면 무시(중복 요청 방지). */
  const loadOlder = useCallback(async (): Promise<boolean> => {
    if (!open || !hasMoreRef.current || pageBusy.current) return false;
    const token = requestToken.current;
    pageBusy.current = true;
    setLoading(true);
    const page = await loadScheduleHistoryPage(nextBefore.current);
    if (token !== requestToken.current) return false;
    pageBusy.current = false;
    setLoading(false);
    if (!page.ok) {
      setFailed(true);
      return false;
    }
    setFailed(false);
    setRecords((prev) => prependHistoryPage(prev, page.items));
    setHasMore(page.hasMore);
    nextBefore.current = page.nextBefore;
    return true;
  }, [open]);

  // 검색: 입력했을 때만 이전 기록 전체를 이어서 읽는다
  const trimmed = query.trim();
  useEffect(() => {
    if (!trimmed || !userId) {
      setSearchRecords([]);
      setFinishedQuery("");
      setSearching(false);
      setSearchFailed(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        setSearching(true);
        setSearchFailed(false);
        let all: Schedule[] = [];
        let before = today;
        for (;;) {
          const page = await loadScheduleHistoryPage(before);
          if (cancelled) return;
          if (!page.ok || (page.hasMore && page.nextBefore >= before)) {
            setSearchFailed(true);
            break;
          }
          all = prependHistoryPage(all, page.items);
          setSearchRecords(all);
          if (!page.hasMore) break;
          before = page.nextBefore;
        }
        if (!cancelled) {
          setFinishedQuery(trimmed);
          setSearching(false);
        }
      })();
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmed, userId, today, version, searchTick]);

  const retry = useCallback(() => setRetryTick((n) => n + 1), []);
  const retrySearch = useCallback(() => setSearchTick((n) => n + 1), []);
  return { records, hasMore, loading, failed, loadOlder, canLoadOlder, retry, retrySearch, searchRecords, searching, searchFailed, searchReady: finishedQuery === trimmed };
}
