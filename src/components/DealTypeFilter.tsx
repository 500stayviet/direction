"use client";

import { useEffect, useRef, useState } from "react";
import {
  DEAL_FILTER_LABEL,
  DEAL_FILTER_ORDER,
  type DealFilter,
} from "@/lib/listDealFilter";

/**
 * 목록 거래종류 필터 — 공유 필터('전체' 탭) 바로 앞의 버튼 하나.
 * 버튼 이름은 항상 "필터"이고, 누르면 전체 거래 / 매매 / 전세 / 월세 중 하나를 고르는 메뉴가 열린다(건수는 검색 전 기준).
 * 필터가 걸려 있으면 버튼 색만 바뀐다.
 */
export function DealTypeFilter({
  value,
  counts,
  onChange,
}: {
  value: DealFilter;
  counts: Record<DealFilter, number>;
  onChange: (next: DealFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = value !== "all";

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`거래종류 필터: ${DEAL_FILTER_LABEL[value]}`}
        data-testid="deal-filter-button"
        onClick={() => setOpen((v) => !v)}
        className={[
          "inline-flex h-full min-h-[39px] items-center gap-1 whitespace-nowrap rounded-[7px] px-1 text-[13px] font-bold tracking-[-0.03em] transition-colors active:scale-[0.98]",
          active
            ? "bg-[#264FBC] text-white"
            : "bg-white text-[#546177]",
        ].join(" ")}
      >
        <svg viewBox="0 0 24 24" className="h-[15px] w-[15px] shrink-0 max-[370px]:hidden" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 7h4m5 0h9M3 17h9m5 0h4" /><circle cx="9.5" cy="7" r="2.5" /><circle cx="14.5" cy="17" r="2.5" /></svg>
        <span>필터</span>
        <span aria-hidden className="text-[10px]">▾</span>
      </button>
      {open ? (
        <ul
          role="menu"
          aria-label="거래종류"
          className="absolute left-0 z-30 mt-1 w-40 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-lg"
        >
          {DEAL_FILTER_ORDER.map((f) => {
            const on = value === f;
            return (
              <li key={f} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  data-testid={`deal-filter-${f}`}
                  onClick={() => {
                    setOpen(false);
                    onChange(f);
                  }}
                  className={[
                    "flex min-h-[44px] w-full items-center justify-between gap-2 px-3 text-left text-[14px]",
                    on ? "bg-[#E9F1FF] font-bold text-[#234CB0]" : "text-gray-700",
                  ].join(" ")}
                >
                  <span>{DEAL_FILTER_LABEL[f]}</span>
                  <span className="text-[12px] font-semibold text-gray-400">{counts[f]}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
