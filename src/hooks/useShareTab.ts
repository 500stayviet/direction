"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  listShareViewParams,
  parseListShareView,
  parseShareView,
  shareViewParams,
  type ListShareView,
  type ShareView,
} from "@/lib/networkShare";

/**
 * 고객·매물 단일 공유 필터 — URL 의 단일 필터(전체/협업공유/팀공유/비공유)를 읽고 쓴다(기본 전체).
 * 구 링크(`shareTab=shared|team|private`, `shareDetail`, `shareFilter`)도 읽고, 바꿔도 다른 쿼리는 유지한다.
 */
export function useListShareView(): [
  ListShareView,
  (view: ListShareView, opts?: { clearDeal?: boolean }) => void,
] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = parseListShareView(
    searchParams.get("shareTab"),
    searchParams.get("shareDetail"),
    searchParams.get("shareFilter")
  );
  const setView = useCallback(
    (next: ListShareView, opts?: { clearDeal?: boolean }) => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("shareFilter");
      // 알림 대상이 거래종류 필터에 가려질 때 탭 전환과 같은 한 번의 갱신으로 해제한다
      if (opts?.clearDeal) params.delete("dealType");
      const q = listShareViewParams(next);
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

/** 기존 고객 목록 호출부 호환. */
export const useCustomerShareView = useListShareView;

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
