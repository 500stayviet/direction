"use client";

import { useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { dealFilterParam, parseDealFilter, type DealFilter } from "@/lib/listDealFilter";

/**
 * URL `dealType=sale|jeonse|monthly` 를 읽고 쓴다(없으면 전체 거래).
 * 바꿔도 shareTab/shareDetail/scrollShare 등 다른 쿼리는 유지한다.
 * `useSearchParams` 를 쓰므로 Suspense 안에서 호출해야 한다.
 */
export function useDealTypeFilter(): [DealFilter, (next: DealFilter) => void] {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filter = parseDealFilter(searchParams.get("dealType"));
  const setFilter = useCallback(
    (next: DealFilter) => {
      // 같은 틱의 다른 replace(공유 탭 전환 등)를 덮어쓰지 않도록 최신 주소 기준으로 합친다
      const base =
        typeof window !== "undefined" ? window.location.search : searchParams.toString();
      const params = new URLSearchParams(base);
      const v = dealFilterParam(next);
      if (v) params.set("dealType", v);
      else params.delete("dealType");
      const qs = params.toString();
      // 새로고침 뒤 router.replace 로 쿼리를 모두 지우면 반영되지 않아 history API 를 쓴다(Next 가 동기화한다)
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname, searchParams]
  );
  return [filter, setFilter];
}
