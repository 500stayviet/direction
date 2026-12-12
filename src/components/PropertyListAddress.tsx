"use client";

import { propertyListBaseAddress } from "@/lib/propertyRoomNo";
import { formatCardAddress } from "@/lib/seoulRegions";

/** 주소 자체가 네비 버튼이며 별도 아이콘은 표시하지 않는다. */
export function PropertyListAddress({
  address,
  onNavigate,
  done = false,
}: {
  address?: string | null;
  onNavigate?: (baseAddress: string) => void;
  done?: boolean;
}) {
  const base = propertyListBaseAddress(address);
  const label = formatCardAddress(base) || "주소 미입력";
  const textClass = "min-w-0 break-keep text-[17px] font-extrabold leading-snug [overflow-wrap:anywhere]";
  if (!base || !onNavigate) {
    return <p data-testid="property-card-address" className={`${textClass} ${done ? "text-gray-500" : "text-gray-800"}`}>{label}</p>;
  }
  return (
    <button
      type="button"
      data-testid="property-card-address"
      aria-label={`${label} 원터치 네비게이션`}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onNavigate(base);
      }}
      className={`flex w-full min-w-0 items-start rounded-md text-left ${done ? "text-gray-500" : "text-gray-900"} outline-none focus-visible:ring-2 focus-visible:ring-[#2A93A9] active:opacity-70`}
    >
      <span className={textClass}>{label}</span>
    </button>
  );
}

/** 주소 버튼과 같은 목적지로 실행하는 목록용 네비 아이콘. */
export function PropertyListNaviButton({ address, onNavigate }: { address?: string | null; onNavigate?: (baseAddress: string) => void }) {
  const base = propertyListBaseAddress(address);
  if (!base || !onNavigate) return null;
  return (
    <button type="button" data-testid="property-card-navi" aria-label="원터치 네비게이션" title="원터치 네비게이션"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#2A93A9]"
      onClick={(event) => { event.stopPropagation(); onNavigate(base); }}>
      <span className="flex h-9 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#2A93A9] bg-white text-[#2A93A9]">
        <svg viewBox="0 0 20 20" className="h-[22px] w-[22px]" fill="currentColor" aria-hidden>
          <path d="M18 2 11 18l-2.4-6.6L2 9 18 2Z"/>
        </svg>
      </span>
    </button>
  );
}
