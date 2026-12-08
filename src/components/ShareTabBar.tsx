"use client";

import type { ShareTab } from "@/lib/networkShare";

const TABS: { id: ShareTab; label: string }[] = [
  { id: "shared", label: "협업 공유중" },
  { id: "team", label: "팀만 공유중" },
  { id: "private", label: "비공유" },
];

/** 검색창 위 세 탭 — 430px 에서도 라벨과 건수가 읽히도록 줄바꿈을 허용한다 */
export function ShareTabBar({
  value,
  counts,
  onChange,
}: {
  value: ShareTab;
  counts: Record<ShareTab, number>;
  onChange: (tab: ShareTab) => void;
}) {
  return (
    <div role="tablist" aria-label="공유 상태" className="grid grid-cols-3 gap-1.5">
      {TABS.map((t) => {
        const active = value === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={[
              "flex min-h-[44px] flex-col items-center justify-center rounded-xl px-1 py-1 text-center text-[13px] font-semibold leading-tight transition-all duration-150 active:scale-[0.98]",
              active
                ? "bg-[#3182F6] text-white"
                : "border border-gray-200 bg-white text-gray-600",
            ].join(" ")}
          >
            <span>{t.label}</span>
            <span className="text-[12px] font-bold">({counts[t.id]})</span>
          </button>
        );
      })}
    </div>
  );
}
