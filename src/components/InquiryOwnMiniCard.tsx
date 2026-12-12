"use client";
import { dealBlockColor } from "@/lib/customerDetailFormat";
import { PropertyAddressText } from "@/components/PropertyListAddress";
import { PhoneHandsetIcon } from "@/components/PhoneLink";
import { InquiryGuideNotice } from "@/components/InquiryGuideNotice";
import type { OwnInquiryCard } from "@/lib/inquiryOwnCard";

export function InquiryHeaderActions({ userId, phone }: { userId: string | null; phone: string | null }) {
  return <div className="flex shrink-0 items-center gap-1">
    {phone && /^[0-9]{8,11}$/.test(phone) ? <a href={`tel:${phone}`} aria-label="원터치 전화걸기" data-testid="chat-phone"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"><span className="flex h-9 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#2A93A9] bg-white text-[#2A93A9]"><PhoneHandsetIcon className="h-[22px] w-[22px]"/></span></a> : null}
    <InquiryGuideNotice userId={userId} compact />
  </div>;
}

export function InquiryOwnMiniCard({ record, initiatorKind, onOpen }: {
  record: OwnInquiryCard | null; initiatorKind: "customer" | "property"; onOpen?: () => void;
}) {
  const label = initiatorKind === "customer" ? "매물 문의" : "고객 문의";
  return <div className="mb-1.5 shrink-0" data-testid="inquiry-own-mini">
    <p className={`mb-0.5 px-0.5 text-[14px] font-bold leading-tight ${initiatorKind === "customer" ? "text-[#2F6F9F]" : "text-[#2D7A6E]"}`}>{label}</p>
    {record ? <button type="button" disabled={!onOpen} onClick={onOpen}
      className="flex w-full min-w-0 items-stretch overflow-hidden rounded-xl border border-gray-200 bg-white text-left outline-none focus-visible:ring-2 focus-visible:ring-[#0E7490]"
      aria-label={`${record.primary} 상세보기`}>
      <span style={{ backgroundColor: dealBlockColor(record.dealType) }} className="flex w-[54px] shrink-0 flex-col items-center justify-center gap-1 px-1 py-1.5 text-center text-white">
        <span className="text-[16px] font-extrabold leading-none">{record.dealType}</span>
        <span className="max-w-full break-words text-[11px] font-bold leading-tight">{record.typeText !== "-" ? record.typeText : ""}</span>
      </span>
      <div className="min-w-0 flex-1 px-2 py-1.5">
        <p className="break-keep text-[14px] font-bold leading-tight text-gray-900 [overflow-wrap:anywhere]"><PropertyAddressText text={record.primary}/></p>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-end gap-x-1 gap-y-px">
          {record.secondary && <p className="max-w-full break-keep text-[12px] font-semibold leading-tight text-gray-600 [overflow-wrap:anywhere]"><PropertyAddressText text={record.secondary}/></p>}
          {record.amount && <p className="ml-auto max-w-full break-keep text-right text-[17px] font-extrabold leading-tight tracking-tight text-gray-900 [overflow-wrap:anywhere]">{record.amount}</p>}
        </div>
      </div>
      {onOpen && <span className="flex shrink-0 items-center pr-2 text-gray-400" aria-hidden="true">›</span>}
    </button> : <p className="rounded-xl border border-gray-200 bg-white px-2 py-2 text-xs text-gray-500">등록 건을 확인할 수 없습니다.</p>}
  </div>;
}
