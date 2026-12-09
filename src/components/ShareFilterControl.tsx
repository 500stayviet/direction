"use client";

import { useEffect, useRef, useState } from "react";
import { SHARE_DETAIL_LABEL, SHARE_DETAIL_ORDER, type ShareView } from "@/lib/networkShare";

type Detail = Exclude<ShareView, "private">;

/**
 * 검색칸 오른쪽 필터 버튼 — 공유중 탭에서만 쓰는 세부 필터 — 현재 값이 버튼에 보이고, 누르면 모두·둘 다·협업만·팀만 공유중을 고른다.
 * 좁은 폭(320px)에서도 검색칸이 줄어들도록 버튼은 내용 폭만 차지한다.
 */
export function ShareFilterControl({
  value,
  counts,
  onChange,
}: {
  value: Detail;
  counts: Record<ShareView, number>;
  onChange: (view: Detail) => void;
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

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`공유중 세부 필터: ${SHARE_DETAIL_LABEL[value]}`}
        onClick={() => setOpen((v) => !v)}
        className={[
          "flex min-h-[44px] max-w-[140px] items-center gap-1 rounded-xl border px-2.5 text-[13px] font-semibold transition-all duration-150 active:scale-[0.98]",
          value === "shared"
            ? "border-gray-200 bg-white text-gray-700"
            : "border-[#3182F6] bg-[#3182F6] text-white",
        ].join(" ")}
      >
        <span className="truncate">{SHARE_DETAIL_LABEL[value]}</span>
        <span aria-hidden className="text-[10px]">▾</span>
      </button>
      {open ? (
        <ul
          role="menu"
          aria-label="공유 필터"
          className="absolute right-0 z-30 mt-1 w-44 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-lg"
        >
          {SHARE_DETAIL_ORDER.map((f) => (
            <li key={f} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={value === f}
                onClick={() => {
                  setOpen(false);
                  onChange(f);
                }}
                className={[
                  "flex min-h-[44px] w-full items-center justify-between gap-2 px-3 text-left text-[14px]",
                  value === f ? "bg-blue-50 font-bold text-[#3182F6]" : "text-gray-700",
                ].join(" ")}
              >
                <span>{SHARE_DETAIL_LABEL[f]}</span>
                <span className="text-[12px] font-semibold text-gray-400">{counts[f]}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
