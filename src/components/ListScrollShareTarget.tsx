"use client";

import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import type { ShareTab } from "@/lib/networkShare";

function ListScrollShareTargetInner({
  idPrefix,
  targetTab,
  currentTab,
  onSelectTab,
}: {
  idPrefix: "list-customer" | "list-property" | "list-navi";
  targetTab?: ShareTab | null;
  currentTab?: ShareTab;
  onSelectTab?: (tab: ShareTab) => void;
}) {
  const searchParams = useSearchParams();
  const shareId = searchParams.get("scrollShare");
  const tabbed = onSelectTab !== undefined;
  const openedFor = useRef<string | null>(null);

  // 대상이 로드되면 해당 탭을 먼저 연다 (대상별 한 번)
  useEffect(() => {
    if (!tabbed || !shareId || !targetTab) return;
    if (openedFor.current === shareId) return;
    openedFor.current = shareId;
    if (currentTab !== targetTab) onSelectTab?.(targetTab);
  }, [tabbed, shareId, targetTab, currentTab, onSelectTab]);

  // 탭이 맞고 카드가 렌더된 뒤 스크롤
  useEffect(() => {
    if (!shareId) return;
    if (tabbed && (!targetTab || currentTab !== targetTab)) return;
    const t = window.setTimeout(() => {
      document
        .getElementById(`${idPrefix}-${shareId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
    return () => window.clearTimeout(t);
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
  targetTab?: ShareTab | null;
  currentTab?: ShareTab;
  onSelectTab?: (tab: ShareTab) => void;
}) {
  return (
    <Suspense fallback={null}>
      <ListScrollShareTargetInner {...props} />
    </Suspense>
  );
}
