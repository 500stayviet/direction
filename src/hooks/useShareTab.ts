"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { parseShareTab, type ShareTab } from "@/lib/networkShare";

/**
 * URL `shareTab` 을 읽고 쓴다 (기본 비공유). 탭을 바꿔도 다른 쿼리는 유지한다.
 * `useSearchParams` 를 쓰므로 호출하는 페이지는 Suspense 안에서 렌더해야 한다.
 */
export function useShareTab(): [ShareTab, (tab: ShareTab) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = parseShareTab(searchParams.get("shareTab"));
  const setTab = useCallback(
    (next: ShareTab) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("shareTab", next);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams]
  );
  return [tab, setTab];
}
