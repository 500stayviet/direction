"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { parseShareView, shareViewParams, type ShareView } from "@/lib/networkShare";

/**
 * URL 의 목록 위치(공유중 세부 / 비공유)를 읽고 쓴다(기본 공유중·모두).
 * 새 값은 `shareTab`(shared|private) + `shareDetail`(network|team), 구 `shareDetail=both`와 `shareTab=shared|team|private`·
 * `shareFilter=...` 링크도 대응 위치로 읽는다. 바꿔도 다른 쿼리(scrollShare 등)는 유지하고 구 `shareFilter` 는 지운다.
 * `useSearchParams` 를 쓰므로 호출하는 페이지는 Suspense 안에서 렌더해야 한다.
 */
export function useShareView(): [ShareView, (view: ShareView) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = parseShareView(
    searchParams.get("shareTab"),
    searchParams.get("shareDetail"),
    searchParams.get("shareFilter")
  );
  const setView = useCallback(
    (next: ShareView) => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("shareFilter");
      const q = shareViewParams(next);
      if (q.shareTab) params.set("shareTab", q.shareTab);
      else params.delete("shareTab");
      if (q.shareDetail) params.set("shareDetail", q.shareDetail);
      else params.delete("shareDetail");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );
  return [view, setView];
}
