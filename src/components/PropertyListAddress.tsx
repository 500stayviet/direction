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
export function PropertyListPlace({ place, done = false, look = "list" }: { place: string; done?: boolean; look?: "list" | "page" }) {
  if (!place) return null;
  if (look === "page") return <p data-testid="property-card-place" className={`mb-[3px] mt-0.5 min-w-0 break-keep text-[13.5px] font-semibold leading-[18px] tracking-[-0.035em] [overflow-wrap:anywhere] ${done ? "text-[#697586]" : "text-[#425974]"}`}><PropertyAddressText text={place}/></p>;
  return <p data-testid="property-card-place" className={`min-w-0 break-keep text-[12.5px] font-bold leading-[1.2] [overflow-wrap:anywhere] max-[340px]:text-[12px] ${done ? "text-gray-500" : "text-gray-700"}`}><PropertyAddressText text={place}/></p>;
}

const ADDRESS_TEXT_CLASS = "min-w-0 break-keep text-[16px] font-extrabold leading-[1.2] max-[340px]:text-[15px] [overflow-wrap:anywhere]";
const ADDRESS_LOOK_CLASS = {
  default: ADDRESS_TEXT_CLASS,
  list: "min-w-0 break-keep text-[17px] font-extrabold leading-[1.15] [overflow-wrap:anywhere]",
  page: "min-w-0 break-keep text-[18px] font-extrabold leading-[21px] tracking-[-0.035em] [overflow-wrap:anywhere]",
};
function addressLabel(address?: string | null) {
  return formatCardAddress(propertyListBaseAddress(address) || (address ?? "").trim()) || "주소 미입력";
}

/** 카드 본문 주소는 표시하고 네비는 별도 액션에서 연다. */
export function PropertyListAddress({
  address,
  done = false,
  inline = false,
  look = "default",
}: {
  address?: string | null;
  done?: boolean;
  inline?: boolean;
  /** list: 이전 목록 카드 · page: 매물리스트 페이지 */
  look?: "default" | "list" | "page";
}) {
  const label = addressLabel(address);
  return (
    <p
      data-testid="property-card-address"
      title={label}
      className={`${ADDRESS_LOOK_CLASS[look]} ${inline ? "inline-block max-w-full align-top" : "block w-full"} ${look === "page" ? (done ? "text-[#697586]" : "text-[#102643]") : done ? "text-gray-500" : "text-gray-900"}`}
    >
      <PropertyAddressText text={label} />
    </p>
  );
}

