"use client";

import {
  LIST_SHARE_VIEW_LABEL,
  LIST_SHARE_VIEW_ORDER,
  type ListShareView,
} from "@/lib/networkShare";

/**
 * 고객·매물 목록 단일 공유 필터. 건수는 검색 전 원본 등록 기준.
 */
export function ListShareFilter({
  value,
  counts,
  onChange,
  label,
}: {
  value: ListShareView;
  counts: Record<ListShareView, number>;
  onChange: (view: ListShareView) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex w-full flex-nowrap gap-[3px] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {LIST_SHARE_VIEW_ORDER.map((v) => {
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
            <span>{LIST_SHARE_VIEW_LABEL[v]}</span>
            <span className={on ? "text-white/80" : "text-gray-400"}>{counts[v]}</span>
          </button>
        );
      })}
    </div>
  );
}
