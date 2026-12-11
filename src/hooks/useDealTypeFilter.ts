"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { dealFilterParam, parseDealFilter, type DealFilter } from "@/lib/listDealFilter";

/**
 * URL `dealType=sale|jeonse|monthly` 를 읽고 쓴다(없으면 전체 거래).
 * 바꿔도 shareTab/shareDetail/scrollShare 등 다른 쿼리는 유지한다.
 * `useSearchParams` 를 쓰므로 Suspense 안에서 호출해야 한다.
 */
export function useDealTypeFilter(): [DealFilter, (next: DealFilter) => void] {
  const router = useRouter();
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
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );
  return [filter, setFilter];
}
