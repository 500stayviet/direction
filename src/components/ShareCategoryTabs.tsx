"use client";

import { SHARE_VIEW_TAB_LABEL, shareViewTab, type ShareView, type ShareViewTab } from "@/lib/networkShare";

/**
 * 고객·매물 목록 상단 두 탭(공유중 / 비공유). 공유중을 누르면 모두, 비공유를 누르면 비공유로 이동한다.
 * 이미 공유중 탭이면 현재 세부 필터를 유지한다. 건수는 원본 단위.
 */
export function ShareCategoryTabs({
  value,
  counts,
  onChange,
}: {
  value: ShareView;
  counts: Record<ShareViewTab, number>;
  onChange: (view: ShareView) => void;
}) {
  const tab = shareViewTab(value);
  const items: ShareViewTab[] = ["shared", "private"];
  return (
    <div role="tablist" aria-label="공유 상태" className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
      {items.map((t) => {
        const active = tab === t;
        return (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              if (!active) onChange(t === "shared" ? "shared" : "private");
            }}
            className={[
              "min-h-[40px] rounded-lg px-2 text-[14px] font-bold transition-colors",
              active ? "bg-white text-[#3182F6] shadow-sm" : "text-gray-500",
            ].join(" ")}
          >
            {SHARE_VIEW_TAB_LABEL[t]}
            <span className="ml-1 text-[12px] font-semibold opacity-70">{counts[t]}</span>
          </button>
        );
      })}
    </div>
  );
}
