"use client";

import { propertyListBaseAddress } from "@/lib/propertyRoomNo";
import { formatCardAddress } from "@/lib/seoulRegions";

/** 주소 자체는 기존 네비 버튼으로 유지하되 아이콘은 독립 액션으로 이동한다. */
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
  const textClass = "min-w-0 break-keep text-[17px] font-extrabold leading-[1.15] [overflow-wrap:anywhere]";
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
      className={`flex w-full min-w-0 items-start gap-1 rounded-md text-left ${done ? "text-gray-500" : "text-gray-900"} outline-none focus-visible:ring-2 focus-visible:ring-[#2A93A9] active:opacity-70`}
    >
      <span className={textClass}>{label}</span>
    </button>
  );
}
