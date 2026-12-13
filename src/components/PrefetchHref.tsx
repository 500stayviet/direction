"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** 목록 전체가 아니라 화면 가까운 카드의 경로만 미리 받는다. */
export function PrefetchHref({ href }: { href: string }) {
  const router = useRouter();
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!marker.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      router.prefetch(href);
    }, {rootMargin:"200px"});
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [href, router]);
  return <span ref={marker} aria-hidden className="absolute h-px w-px pointer-events-none"/>;
}
