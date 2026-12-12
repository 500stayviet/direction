"use client";

import { propertyListBaseAddress } from "@/lib/propertyRoomNo";
import { formatCardAddress } from "@/lib/seoulRegions";

/** 단어/지번/동호수 중간 분리 방지. 한 단어가 화면보다 길 때만 내부에서 줄바꿈한다. */
export function PropertyAddressText({ text }: { text: string }) {
  const tokens = text.match(/(?:산|지하)\s+[^\s]+|[^\s]+/g) ?? [];
  return <>{tokens.map((token, index) => {
    const identifier = /^(?:산\s+|지하\s+)?(?:\d+(?:-\d+)?(?:번지)?|[0-9A-Za-z]+(?:동|호|층))$/.test(token);
    return <span key={index}>{index ? " " : ""}{identifier ? (
      <span className="inline-block max-w-full whitespace-normal align-top [overflow-wrap:anywhere]">{token}</span>
    ) : token}</span>;
  })}</>;
}

/** 인가된 내/팀 목록에서만 사용한다. 비공개 호실을 외부 매칭에 전달하지 않는다. */
export function PropertyListPlace({ place, done = false }: { place: string; done?: boolean }) {
  if (!place) return null;
  return <p data-testid="property-card-place" className={`min-w-0 break-keep text-[12.5px] font-bold leading-[1.2] [overflow-wrap:anywhere] max-[340px]:text-[12px] ${done ? "text-gray-500" : "text-gray-700"}`}><PropertyAddressText text={place}/></p>;
}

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
  const label = formatCardAddress(base || (address ?? "").trim()) || "주소 미입력";
  const textClass = "min-w-0 break-keep text-[16px] font-extrabold leading-[1.2] max-[340px]:text-[15px] [overflow-wrap:anywhere]";
  if (!base || !onNavigate) {
    return <p data-testid="property-card-address" className={`${textClass} ${done ? "text-gray-500" : "text-gray-800"}`}><PropertyAddressText text={label}/></p>;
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
      <span className={textClass}><PropertyAddressText text={label}/></span>
    </button>
  );
}
