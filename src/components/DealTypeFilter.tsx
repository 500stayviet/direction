"use client";

import {
  DEAL_FILTER_LABEL,
  DEAL_FILTER_ORDER,
  type DealFilter,
} from "@/lib/listDealFilter";

/** 목록 거래종류 단일 선택 칩 — 전체 거래 / 매매 / 전세 / 월세 (건수는 검색 전 기준) */
export function DealTypeFilter({
  value,
  counts,
  onChange,
}: {
  value: DealFilter;
  counts: Record<DealFilter, number>;
  onChange: (next: DealFilter) => void;
}) {
  return (
    <div role="group" aria-label="거래종류" className="flex flex-wrap gap-1.5">
      {DEAL_FILTER_ORDER.map((f) => {
        const on = value === f;
        return (
          <button
            key={f}
            type="button"
            aria-pressed={on}
            data-testid={`deal-filter-${f}`}
            onClick={() => onChange(f)}
            className={[
              "inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-[13px] font-bold transition-colors active:scale-[0.98]",
              on
                ? "border-sky-600 bg-sky-600 text-white"
                : "border-gray-300 bg-white text-gray-600",
            ].join(" ")}
          >
            <span>{DEAL_FILTER_LABEL[f]}</span>
            <span className={on ? "text-white/80" : "text-gray-400"}>{counts[f]}</span>
          </button>
        );
      })}
    </div>
  );
}
