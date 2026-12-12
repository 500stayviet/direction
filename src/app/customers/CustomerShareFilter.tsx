"use client";

import {
  CUSTOMER_SHARE_VIEW_LABEL,
  CUSTOMER_SHARE_VIEW_ORDER,
  type CustomerShareView,
} from "@/lib/networkShare";

/**
 * 고객 목록 전용 단일 필터 — 전체 / 협업공유 / 팀공유 / 비공유 (건수는 검색 전 기준).
 * 매물 목록의 ShareCategoryTabs·ShareFilterControl 과 분리되어 있다.
 */
export function CustomerShareFilter({
  value,
  counts,
  onChange,
}: {
  value: CustomerShareView;
  counts: Record<CustomerShareView, number>;
  onChange: (view: CustomerShareView) => void;
}) {
  return (
    <div role="group" aria-label="고객 공유 필터" className="flex w-full flex-nowrap gap-[3px] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {CUSTOMER_SHARE_VIEW_ORDER.map((v) => {
        const on = value === v;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(v)}
            className={[
              "inline-flex min-h-[34px] min-w-0 flex-1 basis-auto shrink-0 items-center justify-center gap-0.5 whitespace-nowrap rounded-full border px-[1.3cqw] text-[clamp(10px,4cqw,13px)] font-bold transition-colors active:scale-[0.98]",
              on
                ? "border-[#0E7490] bg-[#0E7490] text-white"
                : "border-gray-300 bg-white text-gray-600",
            ].join(" ")}
          >
            <span>{CUSTOMER_SHARE_VIEW_LABEL[v]}</span>
            <span className={on ? "text-white/80" : "text-gray-400"}>{counts[v]}</span>
          </button>
        );
      })}
    </div>
  );
}
