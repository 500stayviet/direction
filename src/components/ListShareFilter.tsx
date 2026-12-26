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
    <div role="group" aria-label={label} className="flex h-full w-full flex-nowrap gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {LIST_SHARE_VIEW_ORDER.map((v) => {
        const on = value === v;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(v)}
            className={[
              "inline-flex min-h-[39px] min-w-0 flex-1 basis-auto shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-[7px] px-1 text-[13px] font-bold leading-[1.15] tracking-[-0.03em] transition-colors active:scale-[0.98] max-[370px]:gap-0.5 max-[345px]:flex-col max-[345px]:gap-px",
              on
                ? "bg-[#E5EFFF] text-[#154DBC]"
                : "bg-white text-[#546177]",
            ].join(" ")}
          >
            <span>{LIST_SHARE_VIEW_LABEL[v]}</span>
            <span className="text-[12px] tabular-nums">{counts[v]}</span>
          </button>
        );
      })}
    </div>
  );
}
