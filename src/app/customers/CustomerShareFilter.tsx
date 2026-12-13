"use client";

import { ListShareFilter } from "@/components/ListShareFilter";
import type { CustomerShareView } from "@/lib/networkShare";

/** 고객 목록의 기존 접근성 이름과 UI를 유지한다. */
export function CustomerShareFilter(props: {
  value: CustomerShareView;
  counts: Record<CustomerShareView, number>;
  onChange: (view: CustomerShareView) => void;
}) {
  return <ListShareFilter {...props} label="고객 공유 필터" />;
}
