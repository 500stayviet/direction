"use client";

import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import type { ShareView } from "@/lib/networkShare";

function ListScrollShareTargetInner({
  idPrefix,
  targetTab,
  currentTab,
  onSelectTab,
}: {
  idPrefix: "list-customer" | "list-property" | "list-navi";
  targetTab?: ShareView | null;
  currentTab?: ShareView;
  onSelectTab?: (tab: ShareView) => void;
}) {
  const searchParams = useSearchParams();
  const shareId = searchParams.get("scrollShare");
  const tabbed = onSelectTab !== undefined;
  const openedFor = useRef<string | null>(null);

  // 대상이 로드되면 해당 탭을 먼저 연다 (대상별 한 번) — 현재 위치에 대상이 없으면 targetTab(대상의 탭)으로 전환
  useEffect(() => {
    if (!tabbed || !shareId || !targetTab) return;
    if (openedFor.current === shareId) return;
    openedFor.current = shareId;
    if (currentTab !== targetTab) onSelectTab?.(targetTab);
  }, [tabbed, shareId, targetTab, currentTab, onSelectTab]);

  // 필터가 맞고 대상 카드가 DOM 에 생긴 뒤 한 번만 스크롤 — 같은 알림에 대해 반복 자동 이동하지 않는다.
  // (검색 해제·필터 전환 직후 렌더를 기다리도록 짧게 재확인하고, 끝내 없으면 이동 없이 종료한다)
  const scrolledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!shareId || scrolledFor.current === shareId) return;
    if (tabbed && (!targetTab || currentTab !== targetTab)) return;
    let tries = 0;
    let timer: number | null = null;
    const attempt = () => {
      const el = document.getElementById(`${idPrefix}-${shareId}`);
      if (el) {
        scrolledFor.current = shareId;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      tries += 1;
      if (tries >= 20) {
        scrolledFor.current = shareId;
        return;
      }
      timer = window.setTimeout(attempt, 100);
    };
    timer = window.setTimeout(attempt, 100);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [shareId, idPrefix, tabbed, targetTab, currentTab]);

  return null;
}

/**
 * 팀공유 알람 — scrollShare 쿼리로 리스트 카드 위치만 (해제는 카드 탭 시).
 * 공유 탭이 있는 목록은 targetTab·currentTab·onSelectTab 을 넘겨 대상이 속한 탭을 먼저 연다.
 */
export function ListScrollShareTarget(props: {
  idPrefix: "list-customer" | "list-property" | "list-navi";
  /** 대상이 속한 탭 — 대상이 아직 로드되지 않았으면 null */
  targetTab?: ShareView | null;
  currentTab?: ShareView;
  onSelectTab?: (tab: ShareView) => void;
}) {
  return (
    <Suspense fallback={null}>
      <ListScrollShareTargetInner {...props} />
    </Suspense>
  );
}
